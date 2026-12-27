import { registerTempLevel, type LevelDef } from './content/levels';
import { WORDS } from './content/words';
import { createRng, shuffle } from './rng';
import { currentWeekKey, weeklySeedFor } from './weekly';

export const WORLD_BOSS_PREFIX = 'world-boss-';

export interface WorldBossDef {
  id: string;
  name: string;
  emoji: string;
  title: string;
  maxHp: number;
  badge: string;
}

export const WORLD_BOSSES: readonly WorldBossDef[] = [
  { id: 'frost-dragon', name: '寒冰错词巨龙', emoji: '🐉', title: '用精准发音融化它的冰甲！', maxHp: 50_000, badge: '❄️ 屠龙徽章' },
  { id: 'obsidian-golem', name: '拼写黑曜巨像', emoji: '🗿', title: '连击暴击击碎黑曜护盾！', maxHp: 50_000, badge: '🛡️ 破岩徽章' },
  { id: 'shadow-lord', name: '暗影词根领主', emoji: '🔮', title: '阻断召唤师与暗影幻象！', maxHp: 50_000, badge: '🔮 驱影徽章' },
  { id: 'storm-titan', name: '风暴语法泰坦', emoji: '⚡', title: '极速作答掀起雷霆反击！', maxHp: 50_000, badge: '⚡ 驭雷徽章' },
];

export function worldBossForWeek(weekKey: string): WorldBossDef {
  const seed = weeklySeedFor(weekKey);
  return WORLD_BOSSES[seed % WORLD_BOSSES.length];
}

export function isWorldBossLevelId(levelId: string): boolean {
  return levelId.startsWith(WORLD_BOSS_PREFIX);
}

export function calcWorldBossDamage(score: number, bestCombo: number): number {
  return Math.max(80, Math.round(score / 4) + bestCombo * 15);
}

export function buildWorldBossLevel(now: number): { level: LevelDef; week: string; boss: WorldBossDef; seed: number } {
  const week = currentWeekKey(now);
  const boss = worldBossForWeek(week);
  const seed = (weeklySeedFor(week) ^ 0x5f3759df) >>> 0;
  const rng = createRng(seed);
  const pool = shuffle(
    WORDS.filter((w) => w.en.length <= 10 && (w.set === 'yle-starters' || w.set === 'yle-movers' || w.set === 'yle-flyers' || w.set === 'ket')).map((w) => w.id),
    rng,
  ).slice(0, 40);

  const lvl: LevelDef = {
    id: `${WORLD_BOSS_PREFIX}${week}`,
    course: 'expedition',
    chapter: 'world-boss',
    stage: 4,
    theme: 'mixed',
    title: `${boss.emoji} 世界 Boss · ${boss.name}`,
    tip: `${boss.title} 每次通关与暴击都会削减全服 Boss 血条！`,
    mode: 'listen',
    showText: false,
    boss: true,
    expedition: true,
    hearts: 4,
    monsters: 18,
    maxOnScreen: 4,
    crossSeconds: 20,
    spawnGap: [1.5, 2.2],
    wordIds: pool,
  };
  registerTempLevel(lvl);
  return { level: lvl, week, boss, seed };
}
