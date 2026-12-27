import { registerTempLevel, type LevelDef } from './content/levels';
import { WORDS } from './content/words';
import { createRng, shuffle } from './rng';

export const WEEKLY_LEVEL_PREFIX = 'weekly-';

/** 按北京时间 (UTC+8) 计算 ISO 周标识，例如 2026-W51 */
export function currentWeekKey(now: number): string {
  const d = new Date(now + 8 * 3600_000);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** 确定性 FNV-1a 32位种子：保证全网玩家同周出词、怪种、遗物顺序完全一致 */
export function weeklySeedFor(weekKey: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < weekKey.length; i++) {
    h ^= weekKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

export function isWeeklyLevelId(levelId: string): boolean {
  return levelId.startsWith(WEEKLY_LEVEL_PREFIX);
}

/** 生成全网统一的每周同种子肉鸽远征关卡 */
export function buildWeeklyLevel(weekKey: string): { level: LevelDef; seed: number } {
  const seed = weeklySeedFor(weekKey);
  const rng = createRng(seed);
  // 精选全年龄友好且含丰富插画的高频词库，按同种子洗牌出 48 词池
  const corePool = WORDS.filter(
    (w) => (w.set === 'yle-starters' || w.set === 'yle-movers' || w.set === 'yle-flyers' || w.set === 'ket') && w.en.length <= 10,
  ).map((w) => w.id);
  const picked = shuffle([...corePool], rng).slice(0, 48);

  const lvl: LevelDef = {
    id: `${WEEKLY_LEVEL_PREFIX}${weekKey}`,
    course: 'expedition',
    chapter: 'expedition',
    stage: 3,
    theme: 'mixed',
    title: `🏆 每周同种子挑战 (${weekKey})`,
    tip: '全网同种子同词序同遗物！冲进本周守卫排行榜 Top 20',
    mode: 'listen',
    showText: false,
    expedition: true,
    hearts: 3,
    monsters: 24,
    maxOnScreen: 4,
    crossSeconds: 19,
    spawnGap: [1.45, 2.2],
    wordIds: picked,
  };
  registerTempLevel(lvl);
  return { level: lvl, seed };
}
