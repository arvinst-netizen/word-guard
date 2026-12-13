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

let modalOpen = false;

export function openCloudSyncDialog(onRestored: () => void): void {
  if (modalOpen || isDialogOpen()) return;
  modalOpen = true;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string) => {
    const node = document.createElement(tag);
    node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  };

  const shade = el(
    'div',
    'position:fixed;inset:0;z-index:1100;background:rgba(58,40,24,.55);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;',
  );
  const box = el(
    'div',
    'background:#fff4dc;border:4px solid #4a3426;border-radius:18px;max-width:520px;width:100%;max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:18px;box-sizing:border-box;color:#4a3426;',
  );

  box.appendChild(el('div', 'font-size:22px;font-weight:700;', '☁️ 多端云同步（Oracle 自建云）'));
  box.appendChild(
    el(
      'div',
      'font-size:13px;color:#7a5a40;line-height:1.5;',
      '填好你的云端服务地址与 6 位家庭守护口令后，手机、iPad 和电脑会自动同步当前小守卫的进度（当前档案：' +
        ctx().activeProfile.name +
        '）。',
    ),
  );

  const cur = readCloudSyncConfig();
  const inputCss =
    'width:100%;font-size:15px;border:2px solid #c9b99c;border-radius:10px;padding:9px;box-sizing:border-box;background:#fff;color:#4a3426;font-family:inherit;';

  box.appendChild(el('div', 'font-size:14px;font-weight:700;', '云端服务地址（已默认指向官方云端，也可填自建地址）'));
  const apiInput = el('input', inputCss);
  apiInput.placeholder = '例如：https://playwordguard.com';
  apiInput.value = cur?.apiBase ?? 'https://playwordguard.com';
  box.appendChild(apiInput);

  box.appendChild(el('div', 'font-size:14px;font-weight:700;', '6 位家庭守护口令（多设备填同一个）'));
  const codeRow = el('div', 'display:flex;gap:8px;');
  const codeInput = el('input', inputCss + 'flex:1;text-transform:uppercase;letter-spacing:2px;font-weight:700;');
  codeInput.maxLength = 12;
  codeInput.placeholder = '例如：WG8K3P';
  codeInput.value = cur?.code ?? generateGuardCode();
  const genBtn = el(
    'button',
    'font-size:14px;padding:0 12px;border-radius:10px;border:2px solid #4a3426;background:#fff;color:#4a3426;cursor:pointer;font-weight:600;white-space:nowrap;',
    '随机生成',
  );
  genBtn.type = 'button';
  genBtn.addEventListener('click', () => {
    codeInput.value = generateGuardCode();
  });
  const copyBtn = el(
    'button',
    'font-size:14px;padding:0 12px;border-radius:10px;border:2px solid #4a3426;background:#ffe4cc;color:#4a3426;cursor:pointer;font-weight:600;white-space:nowrap;',
    '复制',
  );
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', async () => {
    const ok = await copyText(codeInput.value.trim().toUpperCase());
    status.style.color = ok ? '#2fa866' : '#c0392b';
    status.textContent = ok ? '口令已复制，可在另一台设备粘贴' : '复制失败，请手动选中复制';
  });
  codeRow.append(codeInput, genBtn, copyBtn);
  box.appendChild(codeRow);

  const status = el(
    'div',
    'font-size:13px;min-height:20px;color:#7a5a40;',
    cur?.lastSyncAt ? `上次同步：${new Date(cur.lastSyncAt).toLocaleString()}` : '未连接云端时仍会安全保存在本机',
  );
  box.appendChild(status);

  const readForm = (): CloudSyncConfig | null => {
    const apiBase = apiInput.value.trim().replace(/\/+$/, '');
    const code = codeInput.value.trim().toUpperCase();
    if (!/^https?:\/\/.+/.test(apiBase)) {
      status.style.color = '#c0392b';
      status.textContent = '请输入以 https:// 或 http:// 开头的服务地址';
      return null;
    }
    if (code.length < 4) {
      status.style.color = '#c0392b';
      status.textContent = '守护口令至少 4 位字符';
      return null;
    }
    return { apiBase, code };
  };

  const btnStyle = (bg: string, fg = '#4a3426') =>
    `font-size:15px;padding:9px 14px;border-radius:12px;border:3px solid #4a3426;cursor:pointer;background:${bg};color:${fg};font-weight:700;`;

  const actionRow = el('div', 'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:4px;');
  const pushBtn = el('button', btnStyle('#f08a3c', '#fff'), '上传本机进度');
  const pullBtn = el('button', btnStyle('#5b8def', '#fff'), '拉取云端进度');
  const clearBtn = el('button', btnStyle('#fff'), '断开');
  const closeBtn = el('button', btnStyle('#fff'), '关闭');
  [pushBtn, pullBtn, clearBtn, closeBtn].forEach((b) => (b.type = 'button'));

  const close = () => {
    modalOpen = false;
    shade.remove();
  };

  pushBtn.addEventListener('click', async () => {
    const cfg = readForm();
    if (!cfg) return;
    status.style.color = '#7a5a40';
    status.textContent = '正在上传到云端……';
    const r = await pushCloudData(cfg, ctx().activeProfile.id, ctx().engine.data);
    status.style.color = r.ok ? '#2fa866' : '#c0392b';
    status.textContent = r.message;
  });

  pullBtn.addEventListener('click', async () => {
    const cfg = readForm();
    if (!cfg) return;
    status.style.color = '#7a5a40';
    status.textContent = '正在从云端拉取并智能合并……';
    const r = await pullCloudData(cfg, ctx().activeProfile.id);
    status.style.color = r.ok ? '#2fa866' : '#c0392b';
    status.textContent = r.message;
    if (r.ok && r.data) {
      ctx().engine.data = mergeLearnerData(ctx().engine.data, r.data);
      await ctx().save();
      close();
      onRestored();
    }
  });

  clearBtn.addEventListener('click', () => {
    saveCloudSyncConfig(null);
    apiInput.value = '';
    status.style.color = '#7a5a40';
    status.textContent = '已断开云同步（本机存档不受影响）';
  });
  closeBtn.addEventListener('click', close);

  actionRow.append(clearBtn, pullBtn, pushBtn, closeBtn);
  box.appendChild(actionRow);
  shade.appendChild(box);
  document.body.appendChild(shade);
}
