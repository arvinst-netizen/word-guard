import { currentWeekKey } from '../core/weekly';
import { worldBossForWeek, type WorldBossDef } from '../core/world-boss';
import { readCloudSyncConfig } from './cloud-sync';
import { ctx } from './context';
import { openCustomModal } from './ui/dialog';

export interface WorldBossState {
  week: string;
  boss: WorldBossDef;
  hp: number;
  maxHp: number;
  hits: number;
  defeated: boolean;
  topHeroes: { name: string; damage: number }[];
  online: boolean;
}

const DEFAULT_API = 'https://playwordguard.com';
const LOCAL_KEY = (w: string) => `word-guard:world-boss:${w}`;
const apiBase = () => readCloudSyncConfig()?.apiBase || DEFAULT_API;

function readLocal(week: string): { dmg: number; hits: number } {
  try {
    const raw = localStorage.getItem(LOCAL_KEY(week));
    if (!raw) return { dmg: 0, hits: 0 };
    const p = JSON.parse(raw);
    return { dmg: Number(p?.dmg) || 0, hits: Number(p?.hits) || 0 };
  } catch {
    return { dmg: 0, hits: 0 };
  }
}

export async function fetchWorldBoss(now = ctx().platform.now()): Promise<WorldBossState> {
  const week = currentWeekKey(now);
  const boss = worldBossForWeek(week);
  try {
    const res = await fetch(`${apiBase()}/api/world-boss?week=${encodeURIComponent(week)}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        ok?: boolean;
        hp?: number;
        maxHp?: number;
        hits?: number;
        topHeroes?: { name: string; damage: number }[];
      };
      if (json.ok && typeof json.hp === 'number') {
        const maxHp = json.maxHp || boss.maxHp;
        return {
          week,
          boss,
          hp: Math.max(0, json.hp),
          maxHp,
          hits: json.hits || 0,
          defeated: json.hp <= 0,
          topHeroes: Array.isArray(json.topHeroes) ? json.topHeroes : [],
          online: true,
        };
      }
    }
  } catch {
    // offline fallback
  }
  const loc = readLocal(week);
  const hp = Math.max(0, boss.maxHp - loc.dmg);
  return {
    week,
    boss,
    hp,
    maxHp: boss.maxHp,
    hits: loc.hits,
    defeated: hp <= 0,
    topHeroes: loc.dmg > 0 ? [{ name: ctx().activeProfile.name, damage: loc.dmg }] : [],
    online: false,
  };
}

export async function reportWorldBossHit(damage: number, now = ctx().platform.now()): Promise<WorldBossState> {
  const week = currentWeekKey(now);
  const boss = worldBossForWeek(week);
  const cleanDmg = Math.max(20, Math.min(5000, Math.round(damage)));

  const loc = readLocal(week);
  const nextLoc = { dmg: loc.dmg + cleanDmg, hits: loc.hits + 1 };
  try {
    localStorage.setItem(LOCAL_KEY(week), JSON.stringify(nextLoc));
  } catch {
    // ignore
  }

  // 达成讨伐贡献即颁发本周 Boss 徽章
  const engine = ctx().engine;
  const badgeKey = `${week}:${boss.badge}`;
  if (nextLoc.dmg >= 600 && !(engine.data.bossBadges ?? []).includes(badgeKey)) {
    engine.data.bossBadges = [...(engine.data.bossBadges ?? []), badgeKey].slice(-30);
    void ctx().save();
  }

  try {
    const res = await fetch(`${apiBase()}/api/world-boss/hit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        week,
        bossId: boss.id,
        maxHp: boss.maxHp,
        damage: cleanDmg,
        profileId: ctx().activeProfile.id,
        name: ctx().activeProfile.name || '小守卫',
      }),
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        ok?: boolean;
        hp?: number;
        maxHp?: number;
        hits?: number;
        topHeroes?: { name: string; damage: number }[];
      };
      if (json.ok && typeof json.hp === 'number') {
        if (json.hp <= 0 && !(engine.data.bossBadges ?? []).includes(badgeKey)) {
          engine.data.bossBadges = [...(engine.data.bossBadges ?? []), badgeKey].slice(-30);
          void ctx().save();
        }
        return {
          week,
          boss,
          hp: Math.max(0, json.hp),
          maxHp: json.maxHp || boss.maxHp,
          hits: json.hits || 1,
          defeated: json.hp <= 0,
          topHeroes: Array.isArray(json.topHeroes) ? json.topHeroes : [],
          online: true,
        };
      }
    }
  } catch {
    // fallback
  }

  return fetchWorldBoss(now);
}

export function openWorldBossDialog(onStartRaid: () => void): void {
  const week = currentWeekKey(ctx().platform.now());
  const boss = worldBossForWeek(week);
  openCustomModal({
    title: `${boss.emoji} 全服共斗 · ${boss.name}`,
    render: (body, close) => {
      const box = document.createElement('div');
      box.style.cssText = 'font-size:14px;color:#5c4534;line-height:1.6;';
      box.innerHTML = `<div style="margin-bottom:8px;">${boss.title} 全网小守卫每答对一局都会实时削减全服 Boss 共享血条！</div>
        <div id="wb-status" style="padding:12px;border-radius:14px;background:#fffdf7;border:2px solid #e5d7be;margin-bottom:10px;text-align:center;">正在读取全服 Boss 实时战况……</div>`;
      body.appendChild(box);

      const badges = ctx().engine.data.bossBadges ?? [];
      if (badges.length > 0) {
        const bDiv = document.createElement('div');
        bDiv.style.cssText = 'font-size:13px;color:#2fa866;margin-bottom:10px;';
        bDiv.textContent = `🏅 已获讨伐勋章：${badges.slice(-4).map((b) => b.split(':')[1] ?? b).join(' · ')}`;
        body.appendChild(bDiv);
      }

      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:10px;';
      const raidBtn = document.createElement('button');
      raidBtn.textContent = '⚔️ 立即出征讨伐！';
      raidBtn.style.cssText =
        'flex:1;padding:12px;border-radius:14px;border:3px solid #4a3426;background:#e0484d;color:#fff;font-size:16px;font-weight:700;cursor:pointer;';
      raidBtn.onclick = () => {
        close();
        onStartRaid();
      };
      const closeBtn = document.createElement('button');
      closeBtn.textContent = '关闭';
      closeBtn.style.cssText =
        'padding:12px 18px;border-radius:14px;border:3px solid #4a3426;background:#fff;color:#4a3426;font-size:15px;font-weight:700;cursor:pointer;';
      closeBtn.onclick = close;
      row.append(raidBtn, closeBtn);
      body.appendChild(row);

      void fetchWorldBoss().then((st) => {
        const el = box.querySelector('#wb-status');
        if (!el) return;
        const pct = Math.round((st.hp / Math.max(1, st.maxHp)) * 100);
        const heroes = st.topHeroes
          .slice(0, 5)
          .map((h, i) => `${i + 1}. ${h.name.replace(/</g, '&lt;')}（${h.damage} 伤害）`)
          .join(' · ');
        el.innerHTML = `
          <div style="font-weight:700;font-size:16px;color:${st.defeated ? '#2fa866' : '#c0392b'};margin-bottom:6px;">
            ${st.defeated ? '🎉 全服已击倒本周大魔王！仍可继续冲榜' : `❤️ 剩余血量：${st.hp.toLocaleString()} / ${st.maxHp.toLocaleString()} (${pct}%)`}
          </div>
          <div style="height:14px;background:#e5dcc9;border-radius:99px;overflow:hidden;border:2px solid #4a3426;margin-bottom:8px;">
            <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#ef4444,#f97316);"></div>
          </div>
          <div style="font-size:12px;color:#7a5a40;">${st.online ? `🌐 全网累计出击 ${st.hits} 次` : '📱 离线模式（本机累计贡献）'} · 奖励勋章：${st.boss.badge}</div>
          ${heroes ? `<div style="font-size:12px;color:#4a3426;margin-top:6px;">🔥 讨伐先锋：${heroes}</div>` : ''}
        `;
      });
    },
  });
}
