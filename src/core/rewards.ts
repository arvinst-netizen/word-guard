import { unitLevels } from './content/levels';
import type { LearningEngine, Mastery } from './learning/engine';

export const OUTFITS = [
  '小红帽',
  '蝴蝶结',
  '小花',
  '墨镜',
  '魔法帽',
  '耳机',
  '皇冠',
  '围巾',
  '小犄角',
  '宇航头盔',
] as const;

export function knownWordCount(engine: LearningEngine): number {
  return engine.seenWordIds().filter((id) => {
    const m = engine.mastery(id, 'recognize');
    return m === 'familiar' || m === 'mastered';
  }).length;
}

export function unlockedOutfitCount(known: number): number {
  return Math.min(OUTFITS.length, Math.floor(known / 50));
}

export function wordsToNextOutfit(known: number): number {
  const n = unlockedOutfitCount(known);
  return n >= OUTFITS.length ? 0 : (n + 1) * 50 - known;
}

const DAY_MS = 86_400_000;
const dayKey = (ts: number): string => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

function activeDaySet(engine: LearningEngine): Set<string> {
  const days = new Set<string>();
  for (const s of engine.data.sessions ?? []) {
    if (s.answers >= 3) days.add(dayKey(s.at));
  }
  return days;
}

export interface StreakInfo {
  days: number;
  today: boolean;
  freezes: number;
  usedFreezeYesterday: boolean;
}

const MAX_FREEZES = 2;

export function syncStreakFreeze(engine: LearningEngine, now: number): boolean {
  const days = activeDaySet(engine);
  const frozen = new Set(engine.data.frozenDays ?? []);
  const yestKey = dayKey(now - DAY_MS);
  const twoDaysAgoKey = dayKey(now - 2 * DAY_MS);
  let changed = false;

  // 若昨天漏签但前天有打卡/护签，且背包有护签盾，自动消耗 1 张保住连胜
  if (
    !days.has(yestKey) &&
    !frozen.has(yestKey) &&
    (days.has(twoDaysAgoKey) || frozen.has(twoDaysAgoKey)) &&
    (engine.data.freezes ?? 0) > 0
  ) {
    engine.data.freezes = Math.max(0, (engine.data.freezes ?? 0) - 1);
    frozen.add(yestKey);
    engine.data.frozenDays = [...frozen].slice(-60);
    changed = true;
  }

  // 计算当前连胜并按每满 3 天自动奖励 1 张护签盾（最多存 2 张）
  const today = days.has(dayKey(now));
  let count = 0;
  for (let ts = today ? now : now - DAY_MS; days.has(dayKey(ts)) || frozen.has(dayKey(ts)); ts -= DAY_MS) {
    count++;
  }
  const activeCount = [...days].length;
  const milestone = Math.floor(count / 3);
  const prevMilestone = engine.data.freezeMilestone ?? 0;
  if (activeCount >= 3 && milestone > prevMilestone) {
    const cur = engine.data.freezes ?? 0;
    if (cur < MAX_FREEZES) {
      engine.data.freezes = Math.min(MAX_FREEZES, cur + (milestone - prevMilestone));
    }
    engine.data.freezeMilestone = milestone;
    changed = true;
  } else if (count < 3 && prevMilestone > 0) {
    engine.data.freezeMilestone = 0;
    changed = true;
  }
  return changed;
}

export function streakInfo(engine: LearningEngine, now: number): StreakInfo {
  syncStreakFreeze(engine, now);
  const days = activeDaySet(engine);
  const frozen = new Set(engine.data.frozenDays ?? []);
  const today = days.has(dayKey(now));
  const yestKey = dayKey(now - DAY_MS);
  let count = 0;
  for (let ts = today ? now : now - DAY_MS; days.has(dayKey(ts)) || frozen.has(dayKey(ts)); ts -= DAY_MS) {
    count++;
  }
  return {
    days: count,
    today,
    freezes: engine.data.freezes ?? 0,
    usedFreezeYesterday: !days.has(yestKey) && frozen.has(yestKey),
  };
}

export function isUnitCompleted(engine: LearningEngine, courseId: string, unit: number): boolean {
  const lvls = unitLevels(courseId, unit);
  return lvls.length > 0 && lvls.every((l) => engine.levelStars(l.id) > 0);
}

const isKnown = (m: Mastery): boolean => m === 'familiar' || m === 'mastered';

export type CardState = 'none' | 'lit' | 'gold';

export function wordCardState(engine: LearningEngine, wordId: string): CardState {
  if (isKnown(engine.mastery(wordId, 'spell'))) return 'gold';
  if (isKnown(engine.mastery(wordId, 'recognize'))) return 'lit';
  return 'none';
}

export function collectionCounts(engine: LearningEngine): { lit: number; gold: number } {
  let lit = 0;
  let gold = 0;
  for (const id of engine.seenWordIds()) {
    const st = wordCardState(engine, id);
    if (st !== 'none') lit++;
    if (st === 'gold') gold++;
  }
  return { lit, gold };
}

export const RANKS = [
  { xp: 0, title: '见习守卫' },
  { xp: 1500, title: '小卫兵' },
  { xp: 4000, title: '卫兵' },
  { xp: 9000, title: '骑士' },
  { xp: 18000, title: '大骑士' },
  { xp: 32000, title: '队长' },
  { xp: 55000, title: '将军' },
  { xp: 90000, title: '英雄' },
  { xp: 140000, title: '传奇守卫' },
  { xp: 220000, title: '守卫之王' },
] as const;

export interface RankInfo {
  index: number;
  title: string;
  have: number;
  need: number;
  progress: number;
  nextTitle?: string;
}

export function rankForXp(xp: number): RankInfo {
  let idx = 0;
  while (idx + 1 < RANKS.length && xp >= RANKS[idx + 1].xp) idx++;
  const next = RANKS[idx + 1];
  const have = xp - RANKS[idx].xp;
  const need = next ? next.xp - RANKS[idx].xp : 0;
  return {
    index: idx,
    title: RANKS[idx].title,
    have,
    need,
    progress: need ? Math.min(1, have / need) : 1,
    nextTitle: next?.title,
  };
}

export const CASTLE_NAMES = ['小木屋', '带旗子的木屋', '石头塔楼', '城堡', '金顶大城堡'] as const;

export function castleTier(rankIndex: number): number {
  return Math.min(CASTLE_NAMES.length - 1, Math.floor(rankIndex / 2));
}

export interface DailyTask {
  id: 'win' | 'perfect' | 'combo';
  label: string;
  have: number;
  goal: number;
  done: boolean;
}

export interface DailyStatus {
  tasks: DailyTask[];
  allDone: boolean;
  claimed: boolean;
}

export function dailyStatus(engine: LearningEngine, now: number): DailyStatus {
  const today = dayKey(now);
  const sessions = (engine.data.sessions ?? []).filter((s) => dayKey(s.at) === today);
  const wins = sessions.filter((s) => s.result === 'win').length;
  const perfects = sessions.reduce((sum, s) => sum + s.perfect, 0);
  const maxCombo = sessions.reduce((best, s) => Math.max(best, s.combo ?? 0), 0);
  const mk = (id: DailyTask['id'], label: string, val: number, goal: number): DailyTask => ({
    id,
    label,
    have: Math.min(val, goal),
    goal,
    done: val >= goal,
  });
  const tasks = [
    mk('win', '守住一关', wins, 1),
    mk('perfect', '一次答对 20 题', perfects, 20),
    mk('combo', '打出一次 5 连击', maxCombo, 5),
  ];
  return {
    tasks,
    allDone: tasks.every((t) => t.done),
    claimed: engine.data.daily?.day === today && engine.data.daily.claimed,
  };
}

export function claimDailyChest(engine: LearningEngine, now: number): number {
  const st = dailyStatus(engine, now);
  if (!st.allDone || st.claimed) return 0;
  engine.data.daily = { day: dayKey(now), claimed: true };
  engine.addXp(300);
  return 300;
}

export const PET_KINDS = [
  { id: 'dragon', name: '小龙', egg: '绿色的蛋' },
  { id: 'fox', name: '小狐', egg: '橙色的蛋' },
  { id: 'owl', name: '小猫头鹰', egg: '蓝色的蛋' },
] as const;

export const PET_STAGES = [
  { points: 0, title: '蛋' },
  { points: 3, title: '宝宝' },
  { points: 30, title: '小不点' },
  { points: 100, title: '少年' },
  { points: 250, title: '大伙伴' },
  { points: 600, title: '传说伙伴' },
] as const;

export interface PetState {
  kind: number;
  name: string;
  named: boolean;
  outfit: number;
  stage: number;
  title: string;
  points: number;
  toNext: number;
  progress: number;
  nextTitle: string | null;
}

export function petPoints(engine: LearningEngine): number {
  const c = collectionCounts(engine);
  return c.lit + c.gold;
}

export function petStageForPoints(points: number): number {
  let st = 0;
  for (let i = 0; i < PET_STAGES.length; i++) {
    if (points >= PET_STAGES[i].points) st = i;
  }
  return st;
}

export function petState(engine: LearningEngine): PetState | null {
  const pet = engine.data.pet;
  if (!pet) return null;
  const pts = petPoints(engine);
  const stage = petStageForPoints(pts);
  const cur = PET_STAGES[stage];
  const next = PET_STAGES[stage + 1];
  return {
    kind: pet.kind,
    name: pet.name || PET_KINDS[pet.kind].name,
    named: !!pet.name,
    outfit: pet.outfit ?? -1,
    stage,
    title: cur.title,
    points: pts,
    toNext: next ? next.points - pts : 0,
    progress: next ? (pts - cur.points) / (next.points - cur.points) : 1,
    nextTitle: next ? next.title : null,
  };
}

export function unlockedPetOutfits(engine: LearningEngine): number {
  const known = knownWordCount(engine);
  const base = unlockedOutfitCount(known);
  const st = petState(engine)?.stage ?? 0;
  return st >= 1 ? Math.max(1, base) : base;
}

export interface PetPerk {
  energy: number;
  freeze: number;
  bonusShield: number;
  scoreBoost: boolean;
  extraSpellChance: number;
  text: string;
}

export function petPerk(stage: number, kind?: number): PetPerk {
  const energy = stage >= 5 ? 3 : stage >= 3 ? 2 : stage >= 2 ? 1 : 0;
  if (kind === 0) {
    // 小龙：烈焰龙息（放技能附带 8 秒 1.5× 得分狂热）
    const scoreBoost = stage >= 3;
    const freeze = stage >= 4 ? 2 : 0;
    const parts: string[] = [];
    if (energy) parts.push(`开局带 ${energy} 能量`);
    if (scoreBoost) parts.push('放技能享 1.5 倍得分狂热');
    if (freeze) parts.push(`冰冻 +${freeze} 秒`);
    return { energy, freeze, bonusShield: 0, scoreBoost, extraSpellChance: 0, text: parts.join('，') };
  }
  if (kind === 1) {
    // 小狐：灵巧闪避（开局自带 1 面免费护盾）
    const bonusShield = stage >= 3 ? 1 : 0;
    const freeze = stage >= 5 ? 2 : 0;
    const parts: string[] = [];
    if (energy) parts.push(`开局带 ${energy} 能量`);
    if (bonusShield) parts.push('开局自带 1 面免费护盾');
    if (freeze) parts.push(`冰冻 +${freeze} 秒`);
    return { energy, freeze, bonusShield, scoreBoost: false, extraSpellChance: 0, text: parts.join('，') };
  }
  if (kind === 2) {
    // 小猫头鹰：智慧夜视（冰冻更久 + 拼写多 1 次机会）
    const freeze = stage >= 4 ? 3 : stage >= 2 ? 2 : 0;
    const extraSpellChance = stage >= 3 ? 1 : 0;
    const parts: string[] = [];
    if (energy) parts.push(`开局带 ${energy} 能量`);
    if (freeze) parts.push(`冰冻 +${freeze} 秒`);
    if (extraSpellChance) parts.push('拼写多 1 次容错机会');
    return { energy, freeze, bonusShield: 0, scoreBoost: false, extraSpellChance, text: parts.join('，') };
  }
  // 默认兼容
  const freeze = stage >= 4 ? 2 : 0;
  const text = energy
    ? `开局带 ${energy} 点能量${freeze ? `，冰冻多 ${freeze} 秒` : ''}`
    : '';
  return { energy, freeze, bonusShield: 0, scoreBoost: false, extraSpellChance: 0, text };
}

/** 解锁第 2 只助战小伙伴条件：主宠物已领养且成长至小不点（stage >= 2） */
export function canAdoptSecondPet(engine: LearningEngine): boolean {
  const main = petState(engine);
  return !!main && main.stage >= 2 && !engine.data.secondPet;
}

export function secondPetState(engine: LearningEngine): PetState | null {
  const sp = engine.data.secondPet;
  if (!sp) return null;
  const pts = Math.floor(petPoints(engine) * 0.6);
  const stage = Math.max(1, petStageForPoints(pts));
  const cur = PET_STAGES[stage];
  const next = PET_STAGES[stage + 1];
  return {
    kind: sp.kind,
    name: sp.name || PET_KINDS[sp.kind].name,
    named: !!sp.name,
    outfit: sp.outfit ?? -1,
    stage,
    title: cur.title,
    points: pts,
    toNext: next ? next.points - pts : 0,
    progress: next ? (pts - cur.points) / (next.points - cur.points) : 1,
    nextTitle: next ? next.title : null,
  };
}

/** 融合主宠与第 2 只助战宠的战斗本领（双宠助战） */
export function combinedPetPerk(engine: LearningEngine): PetPerk {
  const main = petState(engine);
  const base = petPerk(main?.stage ?? 0, main?.kind);
  const sub = secondPetState(engine);
  if (!sub) return base;
  const extraParts: string[] = base.text ? [base.text] : [];
  let bonusShield = base.bonusShield;
  let scoreBoost = base.scoreBoost;
  let extraSpellChance = base.extraSpellChance;
  let freeze = base.freeze;
  if (sub.kind === 0 && !scoreBoost) {
    scoreBoost = true;
    extraParts.push('助战小龙：技能 1.5× 狂热');
  } else if (sub.kind === 1) {
    bonusShield += 1;
    extraParts.push('助战小狐：开局 +1 护盾');
  } else if (sub.kind === 2) {
    extraSpellChance += 1;
    freeze += 1;
    extraParts.push('助战猫头鹰：冰冻 +1s & 拼写 +1 机会');
  }
  return {
    energy: base.energy,
    freeze,
    bonusShield,
    scoreBoost,
    extraSpellChance,
    text: extraParts.join(' · '),
  };
}

export interface DefenseTowers {
  frost: boolean;
  beacon: boolean;
  crystal: boolean;
  count: number;
  summary: string;
}

/** Gold cards (mastered spelling) unlock passive castle fortifications. */
export function defenseTowers(engine: LearningEngine): DefenseTowers {
  const { gold } = collectionCounts(engine);
  const frost = gold >= 10;
  const beacon = gold >= 30;
  const crystal = gold >= 60;
  const parts: string[] = [];
  if (frost) parts.push('冰霜减速塔');
  if (beacon) parts.push('驱雾灯塔');
  if (crystal) parts.push('共鸣水晶');
  return {
    frost,
    beacon,
    crystal,
    count: parts.length,
    summary: parts.length ? parts.join(' · ') : `还差 ${Math.max(0, 10 - gold)} 张金卡解锁首座冰霜塔`,
  };
}
