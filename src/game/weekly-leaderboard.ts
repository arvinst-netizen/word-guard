import { currentWeekKey } from '../core/weekly';
import { readCloudSyncConfig } from './cloud-sync';
import { ctx } from './context';
import { openCustomModal } from './ui/dialog';

const DEFAULT_API = 'https://playwordguard.com';
const apiBase = () => readCloudSyncConfig()?.apiBase || DEFAULT_API;

export interface WeeklyRankEntry {
  profileId: string;
  name: string;
  score: number;
  combo: number;
  school?: string;
  at: number;
}

const LOCAL_LB_PREFIX = 'word-guard:weekly-lb:';

function readLocalBoard(week: string): WeeklyRankEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_LB_PREFIX + week);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeLocalBoard(week: string, list: WeeklyRankEntry[]): void {
  try {
    localStorage.setItem(LOCAL_LB_PREFIX + week, JSON.stringify(list.slice(0, 25)));
  } catch {
    // ignore
  }
}

function upsertEntry(list: WeeklyRankEntry[], entry: WeeklyRankEntry): WeeklyRankEntry[] {
  const map = new Map<string, WeeklyRankEntry>();
  for (const e of list) map.set(e.profileId, e);
  const prev = map.get(entry.profileId);
  if (!prev || entry.score > prev.score) map.set(entry.profileId, entry);
  return [...map.values()].sort((a, b) => b.score - a.score || b.combo - a.combo).slice(0, 25);
}

export async function fetchWeeklyLeaderboard(
  week = currentWeekKey(ctx().platform.now()),
): Promise<{ entries: WeeklyRankEntry[]; online: boolean }> {
  const base = apiBase();
  if (base) {
    try {
      const res = await fetch(`${base}/api/leaderboard/${encodeURIComponent(week)}`, {
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; entries?: WeeklyRankEntry[] };
        if (json.ok && Array.isArray(json.entries)) {
          writeLocalBoard(week, json.entries);
          return { entries: json.entries, online: true };
        }
      }
    } catch {
      // fallback to local cache
    }
  }
  return { entries: readLocalBoard(week), online: false };
}

export async function submitWeeklyScore(
  week: string,
  score: number,
  combo: number,
  school?: string,
): Promise<{ rank: number; entries: WeeklyRankEntry[]; online: boolean }> {
  const c = ctx();
  const entry: WeeklyRankEntry = {
    profileId: `${c.activeProfile.id}_${(c.engine.data.createdAt || 0).toString(36).slice(-4)}`,
    name: c.activeProfile.name || '小守卫',
    score: Math.round(score),
    combo,
    ...(school ? { school } : {}),
    at: c.platform.now(),
  };

  // Always update local board immediately
  const localUpdated = upsertEntry(readLocalBoard(week), entry);
  writeLocalBoard(week, localUpdated);

  const base = apiBase();
  if (base) {
    try {
      const res = await fetch(`${base}/api/leaderboard/${encodeURIComponent(week)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; rank?: number; entries?: WeeklyRankEntry[] };
        if (json.ok && Array.isArray(json.entries)) {
          writeLocalBoard(week, json.entries);
          return { rank: json.rank ?? 1, entries: json.entries, online: true };
        }
      }
    } catch {
      // fallback to local
    }
  }
  const rank = localUpdated.findIndex((e) => e.profileId === entry.profileId) + 1;
  return { rank: rank || 1, entries: localUpdated, online: false };
}

export function openWeeklyLeaderboardDialog(onPlayWeekly: (week: string) => void): void {
  const week = currentWeekKey(ctx().platform.now());
  openCustomModal({
    title: `🏆 每周同种子排行榜（${week}）`,
    render: (body, close) => {
      const tip = document.createElement('p');
      tip.style.cssText = 'margin:0 0 10px;font-size:13px;color:#6c584c;line-height:1.5;';
      tip.textContent =
        '全网守卫使用完全相同的词序、小怪与肉鸽遗物种子同场竞技！每周一 00:00 自动刷新。';
      body.appendChild(tip);

      const listBox = document.createElement('div');
      listBox.style.cssText =
        'max-height:260px;overflow:auto;border:2px solid #e5d7be;border-radius:14px;background:#fffdf7;padding:8px;margin-bottom:12px;';
      listBox.innerHTML = '<div style="text-align:center;color:#9a8570;padding:18px;font-size:14px;">正在加载本周排行榜…</div>';
      body.appendChild(listBox);

      const status = document.createElement('div');
      status.style.cssText = 'font-size:12px;color:#8a745d;margin-bottom:12px;';
      body.appendChild(status);

      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;gap:10px;justify-content:center;';
      const playBtn = document.createElement('button');
      playBtn.textContent = '⚔️ 立即冲击本周榜';
      playBtn.style.cssText =
        'flex:1;padding:12px 14px;border-radius:14px;border:3px solid #2b2118;background:#f28c28;color:#fff;font-size:16px;font-weight:700;cursor:pointer;';
      playBtn.onclick = () => {
        close();
        onPlayWeekly(week);
      };
      const closeBtn = document.createElement('button');
      closeBtn.textContent = '关闭';
      closeBtn.style.cssText =
        'padding:12px 18px;border-radius:14px;border:3px solid #2b2118;background:#fff4dc;color:#2b2118;font-size:15px;font-weight:700;cursor:pointer;';
      closeBtn.onclick = close;
      btnRow.appendChild(playBtn);
      btnRow.appendChild(closeBtn);
      body.appendChild(btnRow);

      void fetchWeeklyLeaderboard(week).then(({ entries, online }) => {
        status.textContent = online
          ? `🌐 已连接 playwordguard.com 全网榜单 · 共 ${entries.length} 位上榜守卫`
          : '📱 当前离线模式，展示本机本周纪录（联网后自动同步全网榜）';
        if (!entries.length) {
          listBox.innerHTML =
            '<div style="text-align:center;color:#9a8570;padding:24px;font-size:14px;">本周虚位以待，快来拿下全网第一名吧！</div>';
          return;
        }
        listBox.innerHTML = entries
          .map((e, idx) => {
            const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
            const schoolBadge = e.school
              ? `<span style="font-size:11px;background:#fef3c7;color:#b45309;padding:2px 6px;border-radius:8px;margin-left:6px;">${e.school}</span>`
              : '';
            return `<div style="display:flex;align-items:center;justify-content:space-between;padding:7px 8px;border-bottom:1px dashed #efe4d0;font-size:14px;">
              <div><strong style="display:inline-block;width:30px;">${medal}</strong><strong>${e.name.replace(/</g, '&lt;')}</strong>${schoolBadge}</div>
              <div style="font-weight:700;color:#c26210;">${e.score} 分 <span style="font-size:12px;color:#7a6a58;font-weight:400;">(${e.combo}连)</span></div>
            </div>`;
          })
          .join('');
      });
    },
  });
}
