import { parseLearnerData, type LearnerData } from '../core/learning/engine';
import { mergeLearnerData } from '../core/learning/merge';
import {
  buildShareUrl,
  decodeDictationShare,
  decodeGhostShare,
  type SharedDictationPayload,
  type SharedGhostPayload,
} from '../core/share';
import { ctx } from './context';
import { copyText, isDialogOpen } from './ui/dialog';
import { el } from './ui/dom';
import { createModal } from './ui/modal';

const DEFAULT_API_BASE = 'https://playwordguard.com';
const SYNC_CFG_KEY = 'word-guard:cloud-sync-v1';

export interface CloudSyncConfig {
  /** Oracle server base URL, e.g. https://wg.yourdomain.com */
  apiBase: string;
  /** 6-char guard code shared across family devices, e.g. WG8K3P */
  code: string;
  lastSyncAt?: number;
}

export function readCloudSyncConfig(): CloudSyncConfig | null {
  try {
    const raw = localStorage.getItem(SYNC_CFG_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw) as Partial<CloudSyncConfig>;
    if (typeof obj.apiBase !== 'string' || !obj.apiBase.trim()) return null;
    if (typeof obj.code !== 'string' || obj.code.trim().length < 4) return null;
    return {
      apiBase: obj.apiBase.trim().replace(/\/+$/, ''),
      code: obj.code.trim().toUpperCase(),
      lastSyncAt: typeof obj.lastSyncAt === 'number' ? obj.lastSyncAt : undefined,
    };
  } catch {
    return null;
  }
}

export function saveCloudSyncConfig(cfg: CloudSyncConfig | null): void {
  try {
    if (!cfg) localStorage.removeItem(SYNC_CFG_KEY);
    else localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export function generateGuardCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

let pushTimer = 0;

/** Debounced background push to Oracle Cloud server after local save. */
export function scheduleCloudPush(profileId: string, data: LearnerData): void {
  const cfg = readCloudSyncConfig();
  if (!cfg) return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => {
    void pushCloudData(cfg, profileId, data);
  }, 1500);
}

export async function pushCloudData(
  cfg: CloudSyncConfig,
  profileId: string,
  data: LearnerData,
): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch(`${cfg.apiBase}/api/sync/${encodeURIComponent(cfg.code)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profileId,
        updatedAt: Date.now(),
        xp: data.xp ?? 0,
        sessions: (data.sessions ?? []).length,
        data,
      }),
    });
    if (!res.ok) return { ok: false, message: `服务器返回 ${res.status}` };
    saveCloudSyncConfig({ ...cfg, lastSyncAt: Date.now() });
    return { ok: true, message: '已同步到云端' };
  } catch (err) {
    return { ok: false, message: `连接失败：${err instanceof Error ? err.message : '网络不可达'}` };
  }
}

export async function pullCloudData(
  cfg: CloudSyncConfig,
  profileId: string,
): Promise<{ ok: boolean; data?: LearnerData; message: string }> {
  try {
    const res = await fetch(
      `${cfg.apiBase}/api/sync/${encodeURIComponent(cfg.code)}?profileId=${encodeURIComponent(profileId)}`,
    );
    if (res.status === 404) return { ok: false, message: '云端还没有这个口令的存档，请先在旧设备点“上传”' };
    if (!res.ok) return { ok: false, message: `服务器返回 ${res.status}` };
    const json = (await res.json()) as { data?: unknown };
    const parsed = parseLearnerData(JSON.stringify(json.data));
    if (!parsed) return { ok: false, message: '云端存档格式校验失败' };
    saveCloudSyncConfig({ ...cfg, lastSyncAt: Date.now() });
    return { ok: true, data: parsed, message: '已从云端拉取最新进度！' };
  } catch (err) {
    return { ok: false, message: `连接失败：${err instanceof Error ? err.message : '网络不可达'}` };
  }
}

/** Forward anonymized analytics events to self-hosted Oracle tracker (respects opt-out in analytics.ts). */
export function sendOracleTelemetry(events: unknown[]): void {
  if (!events.length) return;
  const base = readCloudSyncConfig()?.apiBase ?? DEFAULT_API_BASE;
  fetch(`${base}/api/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events }),
    keepalive: true,
  }).catch(() => undefined);
}

/**
 * Automatically pull and conflict-free merge cloud progress on app boot when cloud sync is configured.
 * Returns true if local data was updated.
 */
export async function autoSyncOnBoot(): Promise<boolean> {
  const cfg = readCloudSyncConfig();
  if (!cfg) return false;
  const c = ctx();
  const res = await pullCloudData(cfg, c.activeProfile.id);
  if (!res.ok || !res.data) return false;
  const before = c.engine.serialize();
  const merged = mergeLearnerData(c.engine.data, res.data);
  c.engine.data = merged;
  const after = c.engine.serialize();
  if (after !== before) {
    await c.save();
    return true;
  }
  return false;
}

/**
 * Create a clean short link (#s=K8P3) via Oracle /api/share, falling back seamlessly to #dict= / #ghost=.
 */
export async function createShortShareLink(kind: 'dict' | 'ghost', token: string): Promise<string> {
  const base = readCloudSyncConfig()?.apiBase ?? DEFAULT_API_BASE;
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(`${base}/api/share`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, token }),
      signal: ctrl.signal,
    });
    window.clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as { ok?: boolean; id?: string };
      if (json.ok && json.id) return buildShareUrl('s', json.id);
    }
  } catch {
    // offline or API unreachable -> fall back cleanly to zero-backend hash link
  }
  return buildShareUrl(kind, token);
}

/** Resolve a #s=<id> short share link via Oracle /api/share/:id. */
export async function resolveShortShare(
  id: string,
): Promise<{ kind: 'dict'; payload: SharedDictationPayload } | { kind: 'ghost'; payload: SharedGhostPayload } | null> {
  const base = readCloudSyncConfig()?.apiBase ?? DEFAULT_API_BASE;
  try {
    const res = await fetch(`${base}/api/share/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { payload?: { kind?: string; token?: string } };
    const kind = json.payload?.kind;
    const token = json.payload?.token;
    if (typeof token !== 'string') return null;
    if (kind === 'dict') {
      const payload = decodeDictationShare(token);
      return payload ? { kind: 'dict', payload } : null;
    }
    if (kind === 'ghost') {
      const payload = decodeGhostShare(token);
      return payload ? { kind: 'ghost', payload } : null;
    }
  } catch {
    // ignore network error
  }
  return null;
}

export function openCloudSyncDialog(onRestored: () => void): void {
  if (isDialogOpen()) return;

  const modal = createModal({
    title: '☁️ 多端云同步（Oracle 自建云）',
    subtitle:
      '填好你的云端服务地址与 6 位家庭守护口令后，手机、iPad 和电脑会自动同步当前小守卫的进度（当前档案：' +
      ctx().activeProfile.name +
      '）。',
  });
  const box = modal.body;

  const cur = readCloudSyncConfig();

  box.appendChild(el('div', { css: 'font-size:14px;font-weight:700;', text: '云端服务地址（已默认指向官方云端，也可填自建地址）' }));
  const apiInput = el('input', { className: 'wg-input' });
  apiInput.placeholder = '例如：https://playwordguard.com';
  apiInput.value = cur?.apiBase ?? 'https://playwordguard.com';
  box.appendChild(apiInput);

  box.appendChild(el('div', { css: 'font-size:14px;font-weight:700;', text: '6 位家庭守护口令（多设备填同一个）' }));
  const codeRow = el('div', { css: 'display:flex;gap:8px;align-items:center;' });
  const codeInput = el('input', {
    className: 'wg-input',
    css: 'flex:1;text-transform:uppercase;letter-spacing:2px;font-weight:700;',
    attrs: { maxlength: '12' },
  });
  codeInput.placeholder = '例如：WG8K3P';
  codeInput.value = cur?.code ?? generateGuardCode();
  const genBtn = el('button', { className: 'wg-btn wg-btn-sm', text: '随机生成', attrs: { type: 'button' } });
  genBtn.addEventListener('click', () => {
    codeInput.value = generateGuardCode();
  });
  const copyBtn = el('button', { className: 'wg-btn wg-btn-sm wg-btn-sun', text: '复制', attrs: { type: 'button' } });
  copyBtn.addEventListener('click', async () => {
    const ok = await copyText(codeInput.value.trim().toUpperCase());
    status.style.color = ok ? 'var(--wg-green)' : 'var(--wg-bad)';
    status.textContent = ok ? '口令已复制，可在另一台设备粘贴' : '复制失败，请手动选中复制';
  });
  codeRow.append(codeInput, genBtn, copyBtn);
  box.appendChild(codeRow);

  const status = el('div', {
    className: 'wg-status',
    css: 'color:var(--wg-ink-soft);',
    text: cur?.lastSyncAt ? `上次同步：${new Date(cur.lastSyncAt).toLocaleString()}` : '未连接云端时仍会安全保存在本机',
  });
  box.appendChild(status);

  const readForm = (): CloudSyncConfig | null => {
    const apiBase = apiInput.value.trim().replace(/\/+$/, '');
    const code = codeInput.value.trim().toUpperCase();
    if (!/^https?:\/\/.+/.test(apiBase)) {
      status.style.color = 'var(--wg-bad)';
      status.textContent = '请输入以 https:// 或 http:// 开头的服务地址';
      return null;
    }
    if (code.length < 4) {
      status.style.color = 'var(--wg-bad)';
      status.textContent = '守护口令至少 4 位字符';
      return null;
    }
    return { apiBase, code };
  };

  const pushBtn = el('button', { className: 'wg-btn wg-btn-primary', text: '上传本机进度', attrs: { type: 'button' } });
  const pullBtn = el('button', { className: 'wg-btn wg-btn-blue', text: '拉取云端进度', attrs: { type: 'button' } });
  const clearBtn = el('button', { className: 'wg-btn', text: '断开', attrs: { type: 'button' } });
  const closeBtn = el('button', { className: 'wg-btn', text: '关闭', attrs: { type: 'button' } });

  pushBtn.addEventListener('click', async () => {
    const cfg = readForm();
    if (!cfg) return;
    status.style.color = 'var(--wg-ink-soft)';
    status.textContent = '正在上传到云端……';
    const r = await pushCloudData(cfg, ctx().activeProfile.id, ctx().engine.data);
    status.style.color = r.ok ? 'var(--wg-green)' : 'var(--wg-bad)';
    status.textContent = r.message;
  });

  pullBtn.addEventListener('click', async () => {
    const cfg = readForm();
    if (!cfg) return;
    status.style.color = 'var(--wg-ink-soft)';
    status.textContent = '正在从云端拉取并智能合并……';
    const r = await pullCloudData(cfg, ctx().activeProfile.id);
    status.style.color = r.ok ? 'var(--wg-green)' : 'var(--wg-bad)';
    status.textContent = r.message;
    if (r.ok && r.data) {
      ctx().engine.data = mergeLearnerData(ctx().engine.data, r.data);
      await ctx().save();
      modal.close();
      onRestored();
    }
  });

  clearBtn.addEventListener('click', () => {
    saveCloudSyncConfig(null);
    apiInput.value = '';
    status.style.color = 'var(--wg-ink-soft)';
    status.textContent = '已断开云同步（本机存档不受影响）';
  });
  closeBtn.addEventListener('click', () => modal.close());

  modal.foot.append(clearBtn, pullBtn, pushBtn, closeBtn);
}
