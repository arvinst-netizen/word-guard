import type { BattleAnswer } from '../core/battle/battle';
import { customDictationLevel } from '../core/content/levels';
import { wordById } from '../core/content/words';
import { encodeDictationShare } from '../core/share';
import { createShortShareLink, readCloudSyncConfig } from './cloud-sync';
import { copyText, openCustomModal } from './ui/dialog';

export interface ClassRadarData {
  id: string;
  participants: number;
  avgAcc: number;
  topMissed: { word: string; count: number }[];
  online: boolean;
}

const DEFAULT_API = 'https://playwordguard.com';
const apiBase = () => readCloudSyncConfig()?.apiBase || DEFAULT_API;
const LOCAL_KEY = (id: string) => `word-guard:class-radar:${id}`;

let activeRadarId: string | null = null;

export function setActiveClassRadar(id: string | null): void {
  activeRadarId = id ? id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) : null;
}

export function getActiveClassRadar(): string | null {
  return activeRadarId;
}

function readLocalRadar(id: string): { participants: number; totalAcc: number; misses: Record<string, number> } {
  try {
    const raw = localStorage.getItem(LOCAL_KEY(id));
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { participants: 0, totalAcc: 0, misses: {} };
}

export async function reportClassRadar(radarId: string, answers: BattleAnswer[]): Promise<void> {
  const firstTries = answers.filter((a) => !a.retry);
  if (!firstTries.length) return;
  const perfect = firstTries.filter((a) => a.outcome === 'perfect').length;
  const accuracy = perfect / firstTries.length;
  const missedWords = [...new Set(firstTries.filter((a) => a.outcome !== 'perfect').map((a) => wordById(a.wordId).en))];

  const loc = readLocalRadar(radarId);
  loc.participants += 1;
  loc.totalAcc += accuracy;
  for (const w of missedWords) loc.misses[w] = (loc.misses[w] || 0) + 1;
  try {
    localStorage.setItem(LOCAL_KEY(radarId), JSON.stringify(loc));
  } catch {
    // ignore
  }

  try {
    await fetch(`${apiBase()}/api/class-radar/${encodeURIComponent(radarId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accuracy, missedWords }),
      signal: AbortSignal.timeout(4500),
    });
  } catch {
    // offline fallback already saved locally
  }
}

export async function fetchClassRadar(radarId: string): Promise<ClassRadarData> {
  try {
    const res = await fetch(`${apiBase()}/api/class-radar/${encodeURIComponent(radarId)}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        ok?: boolean;
        participants?: number;
        avgAcc?: number;
        topMissed?: { word: string; count: number }[];
      };
      if (json.ok) {
        return {
          id: radarId,
          participants: json.participants || 0,
          avgAcc: json.avgAcc || 0,
          topMissed: Array.isArray(json.topMissed) ? json.topMissed : [],
          online: true,
        };
      }
    }
  } catch {
    // fallback
  }
  const loc = readLocalRadar(radarId);
  const topMissed = Object.entries(loc.misses)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word, count]) => ({ word, count }));
  return {
    id: radarId,
    participants: loc.participants,
    avgAcc: loc.participants > 0 ? Math.round((loc.totalAcc / loc.participants) * 100) : 0,
    topMissed,
    online: false,
  };
}

export function openClassRadarDialog(radarId: string, onStartReview: (levelId: string) => void): void {
  openCustomModal({
    title: '📊 班级听写共性错词雷达',
    render: (body, close) => {
      const tip = document.createElement('div');
      tip.style.cssText = 'font-size:13px;color:#7a5a40;margin-bottom:10px;line-height:1.5;';
      tip.textContent = '隐私友好匿名聚合：不展示个人排名，只统计全班完成人数、平均正确率与最容易拼错的高频词。';
      body.appendChild(tip);

      const content = document.createElement('div');
      content.style.cssText =
        'background:#fffdf7;border:2px solid #e5d7be;border-radius:14px;padding:12px;margin-bottom:12px;font-size:14px;';
      content.textContent = '正在汇总班级听写数据……';
      body.appendChild(content);

      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;';
      const closeBtn = document.createElement('button');
      closeBtn.textContent = '关闭';
      closeBtn.style.cssText =
        'padding:10px 16px;border-radius:12px;border:3px solid #4a3426;background:#fff;color:#4a3426;font-size:15px;font-weight:600;cursor:pointer;';
      closeBtn.onclick = close;
      btnRow.appendChild(closeBtn);
      body.appendChild(btnRow);

      void fetchClassRadar(radarId).then((data) => {
        if (!data.participants) {
          content.innerHTML =
            '<div style="text-align:center;color:#8a745d;padding:14px;">暂时还没有同学交卷哦，快把班级听写短链发进群里吧！</div>';
          return;
        }
        const rows = data.topMissed.length
          ? data.topMissed
              .slice(0, 6)
              .map(
                (m, i) =>
                  `<div style="display:flex;justify-content:space-between;padding:5px 4px;border-bottom:1px dashed #efe4d0;">
                    <span><strong>#${i + 1} ${m.word.replace(/</g, '&lt;')}</strong></span>
                    <span style="color:#c0392b;font-weight:700;">错 ${m.count} 人次</span>
                  </div>`,
              )
              .join('')
          : '<div style="color:#2fa866;padding:8px 0;">🎉 太棒了！全班目前零错词！</div>';

        content.innerHTML = `
          <div style="display:flex;justify-content:space-between;margin-bottom:10px;font-weight:700;font-size:15px;">
            <span>👥 已交卷：${data.participants} 人</span>
            <span style="color:#2fa866;">🎯 全班平均正确率：${data.avgAcc}%</span>
          </div>
          <div style="font-size:13px;color:#7a5a40;margin-bottom:4px;">全班高频错词 Top ${Math.min(6, data.topMissed.length)}：</div>
          ${rows}
        `;

        if (data.topMissed.length > 0) {
          const words = data.topMissed.map((m) => ({ word: m.word }));
          const practiceBtn = document.createElement('button');
          practiceBtn.textContent = '⚔️ 专练这些高频错词';
          practiceBtn.style.cssText =
            'padding:10px 14px;border-radius:12px;border:3px solid #4a3426;background:#f08a3c;color:#fff;font-size:15px;font-weight:700;cursor:pointer;';
          practiceBtn.onclick = () => {
            const lvl = customDictationLevel(words);
            if (!lvl) return;
            close();
            onStartReview(lvl.id);
          };

          const copyBtn = document.createElement('button');
          copyBtn.textContent = '📤 复制错词复练链接';
          copyBtn.style.cssText =
            'padding:10px 14px;border-radius:12px;border:3px solid #4a3426;background:#e8f3ff;color:#4a3426;font-size:14px;font-weight:700;cursor:pointer;';
          copyBtn.onclick = async () => {
            const token = encodeDictationShare({ words });
            const url = await createShortShareLink('dict', token);
            const ok = await copyText(url);
            copyBtn.textContent = ok ? '✅ 复练链接已复制！' : '复制失败';
          };
          btnRow.prepend(practiceBtn, copyBtn);
        }
      });
    },
  });
}
