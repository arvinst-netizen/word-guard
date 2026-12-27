import {
  cambridgeUnitIndex,
  chaptersForRoute,
  getCourse,
  getLevel,
  registerTempLevel,
  unitLevelId,
  unitLevels,
  type LevelDef,
  type RouteId,
} from './content/levels';
import { WORDS } from './content/words';
import type { LearningEngine, PlacementRecord } from './learning/engine';
import { schoolNextLevel } from './parent';

export const REVIEW_LEVEL_ID = 'daily-review';
export const WEAK_PRACTICE_LEVEL_ID = 'weak-practice';
export const CHALLENGE_LEVEL_ID = 'challenge-90s';
export const EXPEDITION_LEVEL_ID = 'roguelite-expedition';
const MIN_REVIEW_WORDS = 8;

export function placementGlobalUnit(pl?: PlacementRecord): number {
  if (!pl) return -1;
  const course = pl.course ?? 'ket';
  return pl.unit < 0 ? 0 : cambridgeUnitIndex(course, pl.unit);
}

export function isLevelUnlocked(level: LevelDef, engine: LearningEngine): boolean {
  if (level.unit === undefined || engine.levelStars(level.id) > 0) return true;
  const unit = level.unit;
  const course = getCourse(level.course);
  const plIdx = placementGlobalUnit(engine.data.placement);
  if (course.route === 'cambridge' && plIdx >= 0 && cambridgeUnitIndex(level.course, unit) < plIdx) {
    return true;
  }
  if (level.stage > 1) {
    const prev = unitLevels(level.course, unit).filter((l) => l.stage < level.stage);
    return prev.length === 0 || engine.levelStars(prev[prev.length - 1].id) > 0;
  }
  return (
    course.route !== 'cambridge' ||
    unit === 0 ||
    (plIdx >= 0 && cambridgeUnitIndex(level.course, unit) === plIdx) ||
    engine.levelStars(unitLevelId(level.course, unit - 1, 2)) > 0
  );
}

export function isUnitUnlocked(courseId: string, unit: number, engine: LearningEngine): boolean {
  const first = unitLevels(courseId, unit)[0];
  return !!first && isLevelUnlocked(first, engine);
}

export function nextPlayableLevel(engine: LearningEngine, route: RouteId = 'cambridge'): LevelDef {
  const all = chaptersForRoute(route).flatMap((c) => c.levels);
  if (route !== 'cambridge') {
    const played = all.filter((l) => engine.levelStars(l.id) > 0);
    const last = played[played.length - 1];
    const pool = last ? all.filter((l) => l.course === last.course) : all;
    return pool.find((l) => engine.levelStars(l.id) === 0) ?? pool[pool.length - 1];
  }
  const plIdx = placementGlobalUnit(engine.data.placement);
  return (
    all.find(
      (l) =>
        cambridgeUnitIndex(l.course, l.unit ?? 0) >= plIdx &&
        isLevelUnlocked(l, engine) &&
        engine.levelStars(l.id) === 0,
    ) ?? all[all.length - 1]
  );
}

export function activeChapterIndex(engine: LearningEngine, route: RouteId = 'cambridge'): number {
  const ch = nextPlayableLevel(engine, route).chapter;
  return Math.max(
    0,
    chaptersForRoute(route).findIndex((c) => c.id === ch),
  );
}

function dueReviewEntries(engine: LearningEngine, now: number): { id: string; box: number; due: number }[] {
  const seen = new Set(engine.seenWordIds());
  const out: { id: string; box: number; due: number }[] = [];
  for (const w of WORDS) {
    if (!seen.has(w.id)) continue;
    const rec = engine.stat(w.id, 'recognize');
    const spl = engine.stat(w.id, 'spell');
    const recDue = !!rec && now >= rec.due;
    const splDue = !!spl && now >= spl.due;
    if (!recDue && !splDue) continue;
    const box = Math.min(recDue ? rec.box : 99, splDue ? spl.box : 99);
    const due = Math.min(recDue ? rec.due : Infinity, splDue ? spl.due : Infinity);
    out.push({ id: w.id, box, due });
  }
  out.sort((a, b) => a.box - b.box || a.due - b.due);
  return out;
}

function reviewDifficulty(engine: LearningEngine): {
  hearts: number;
  maxOnScreen: number;
  crossSeconds: number;
  spawnGap: [number, number];
  minMonsters: number;
  maxMonsters: number;
} {
  let courseId: string | undefined;
  const sessions = engine.data.sessions ?? [];
  for (let i = sessions.length - 1; i >= 0; i--) {
    try {
      const lvl = getLevel(sessions[i].level);
      if (lvl.unit !== undefined) {
        courseId = lvl.course;
        break;
      }
    } catch {
      // ignore obsolete level id
    }
  }
  if (!courseId && engine.data.placement?.course) {
    courseId = engine.data.placement.course;
  }
  if (courseId) {
    try {
      const course = getCourse(courseId);
      if (course.hearts >= 4) {
        return { hearts: 4, maxOnScreen: 3, crossSeconds: 26, spawnGap: [2.8, 4.2], minMonsters: 8, maxMonsters: 12 };
      }
      if (course.stages.some((s) => s.blanks)) {
        return { hearts: 3, maxOnScreen: 4, crossSeconds: 24, spawnGap: [2.6, 3.8], minMonsters: 10, maxMonsters: 14 };
      }
      return { hearts: 3, maxOnScreen: 4, crossSeconds: 22, spawnGap: [2.6, 3.8], minMonsters: 10, maxMonsters: 14 };
    } catch {
      // fall back to starter-friendly pacing
    }
  }
  return { hearts: 4, maxOnScreen: 3, crossSeconds: 26, spawnGap: [2.8, 4.2], minMonsters: 8, maxMonsters: 12 };
}

export function buildReviewLevel(engine: LearningEngine, now: number): LevelDef | null {
  const due = dueReviewEntries(engine, now).map((x) => x.id);

  if (due.length < MIN_REVIEW_WORDS) return null;

  const diff = reviewDifficulty(engine);
  const lvl: LevelDef = {
    id: REVIEW_LEVEL_ID,
    course: 'review',
    chapter: 'review',
    stage: 1,
    theme: 'mixed',
    title: '今日复习',
    tip: '这些词该复习了，最容易忘的先来！',
    mode: 'listen',
    showText: false,
    hearts: diff.hearts,
    monsters: Math.min(diff.maxMonsters, Math.max(diff.minMonsters, due.length)),
    maxOnScreen: diff.maxOnScreen,
    crossSeconds: diff.crossSeconds,
    spawnGap: diff.spawnGap,
    wordIds: due.slice(0, 30),
  };
  registerTempLevel(lvl);
  return lvl;
}

export function reviewCandidateCount(engine: LearningEngine, now: number): number {
  return dueReviewEntries(engine, now).length;
}

export function buildWeakWordsLevel(engine: LearningEngine, wordIds: string[]): LevelDef | null {
  const unique = [...new Set(wordIds)];
  if (unique.length < 4) return null;
  const diff = reviewDifficulty(engine);
  const words = unique.slice(0, 16);
  const lvl: LevelDef = {
    id: WEAK_PRACTICE_LEVEL_ID,
    course: 'review',
    chapter: 'review',
    stage: 1,
    theme: 'mixed',
    title: '常错词专练',
    tip: '专门攻克最容易错的词，听声音找到它们！',
    mode: 'listen',
    showText: false,
    hearts: diff.hearts,
    monsters: Math.min(diff.maxMonsters, Math.max(diff.minMonsters, words.length)),
    maxOnScreen: Math.min(diff.maxOnScreen, words.length),
    crossSeconds: diff.crossSeconds,
    spawnGap: diff.spawnGap,
    wordIds: words,
  };
  registerTempLevel(lvl);
  return lvl;
}

export const PRESCRIPTION_LEVEL_ID = 'diagnosis-prescription';

export function buildPrescriptionLevel(
  engine: LearningEngine,
  wordIds: string[],
  patternTitle = '拼写错因专属处方',
): LevelDef | null {
  const unique = [...new Set(wordIds)];
  if (unique.length < 2) return null;
  const diff = reviewDifficulty(engine);
  const words = unique.slice(0, 12);
  const lvl: LevelDef = {
    id: PRESCRIPTION_LEVEL_ID,
    course: 'review',
    chapter: 'review',
    stage: 1,
    theme: 'mixed',
    title: `🩺 ${patternTitle}`,
    tip: '精准攻克你的拼写薄弱点，稳扎稳打一次拼对！',
    mode: 'spell',
    showText: true,
    hearts: Math.max(3, diff.hearts),
    monsters: Math.min(12, Math.max(words.length, 6)),
    maxOnScreen: Math.min(3, words.length),
    crossSeconds: Math.max(24, diff.crossSeconds),
    spawnGap: [2.8, 4.0],
    wordIds: words,
  };
  registerTempLevel(lvl);
  return lvl;
}

export function buildChallengeLevel(engine: LearningEngine): LevelDef {
  const seen = engine.seenWordIds().filter((id) => {
    try {
      return !!WORDS.find((w) => w.id === id);
    } catch {
      return false;
    }
  });
  let pool = [...seen];
  if (pool.length < 18) {
    const starterWords = getCourse('yle-starters').units.flatMap((u) => u.words);
    for (const w of starterWords) {
      if (!pool.includes(w)) pool.push(w);
      if (pool.length >= 24) break;
    }
  }
  const diff = reviewDifficulty(engine);
  const lvl: LevelDef = {
    id: CHALLENGE_LEVEL_ID,
    course: 'review',
    chapter: 'review',
    stage: 1,
    theme: 'mixed',
    title: '90 秒守卫挑战赛',
    tip: '90 秒内守住城堡，答得越快连击越高，冲本周最高分！',
    mode: 'listen',
    showText: false,
    timeLimitSec: 90,
    hearts: 3,
    monsters: 999,
    maxOnScreen: Math.min(4, Math.max(3, diff.maxOnScreen)),
    crossSeconds: Math.min(22, diff.crossSeconds),
    spawnGap: [1.8, 2.8],
    wordIds: pool.slice(0, 80),
  };
  registerTempLevel(lvl);
  return lvl;
}

export function buildExpeditionLevel(engine: LearningEngine): LevelDef {
  const seen = engine.seenWordIds();
  const pool =
    seen.length >= 16
      ? seen.slice(0, 60)
      : WORDS.filter((w) => w.set === 'yle-starters' || w.set === 'sh-1a').map((w) => w.id).slice(0, 48);
  const lvl: LevelDef = {
    id: EXPEDITION_LEVEL_ID,
    course: 'expedition',
    chapter: 'expedition',
    stage: 2,
    theme: 'mixed',
    title: '无尽守卫远征',
    tip: '每守住 6 只小怪，三选一战术祝福！打造你的最强守城流派',
    mode: 'listen',
    showText: false,
    expedition: true,
    hearts: 3,
    monsters: 24,
    maxOnScreen: 4,
    crossSeconds: 20,
    spawnGap: [1.5, 2.3],
    wordIds: pool,
  };
  registerTempLevel(lvl);
  return lvl;
}

export const QUICK_3MIN_LEVEL_ID = 'quick-3min';

/** 首页「⚡ 3 分钟速通」短平快 8 词局：优先抽今日到期词与近期薄弱词，适合上学前/睡前快速保连胜 */
export function buildQuick3MinLevel(engine: LearningEngine, now: number): LevelDef {
  const due = engine.dueWordIds('recognize', now);
  const weak = engine
    .seenWordIds()
    .filter((id) => (engine.stat(id, 'recognize')?.missed ?? 0) > 0);
  const seen = engine.seenWordIds();
  const pool = [...new Set([...due, ...weak, ...seen])];
  if (pool.length < 10) {
    const starter = getCourse('yle-starters').units.flatMap((u) => u.words);
    for (const w of starter) {
      if (!pool.includes(w)) pool.push(w);
      if (pool.length >= 16) break;
    }
  }
  const diff = reviewDifficulty(engine);
  const lvl: LevelDef = {
    id: QUICK_3MIN_LEVEL_ID,
    course: 'review',
    chapter: 'review',
    stage: 1,
    theme: 'mixed',
    title: '⚡ 今日 3 分钟速通',
    tip: '8 只精选词快速守城，3 分钟完成今日打卡保连胜！',
    mode: 'listen',
    showText: false,
    hearts: diff.hearts,
    monsters: 8,
    maxOnScreen: Math.min(3, diff.maxOnScreen),
    crossSeconds: diff.crossSeconds,
    spawnGap: [1.6, 2.4],
    wordIds: pool.slice(0, 16),
  };
  registerTempLevel(lvl);
  return lvl;
}

export function continueTarget(
  engine: LearningEngine,
  now: number,
): { level: LevelDef; review: boolean } | null {
  const sessions = engine.data.sessions ?? [];
  if (sessions.length === 0 && !engine.data.placement) return null;

  const today = new Date(now).toDateString();
  if (
    !sessions.some(
      (s) => s.level === REVIEW_LEVEL_ID && new Date(s.at).toDateString() === today,
    )
  ) {
    const rev = buildReviewLevel(engine, now);
    if (rev) return { level: rev, review: true };
  }

  const school = schoolNextLevel(engine);
  if (school) return { level: school, review: false };

  let route: RouteId = 'cambridge';
  let lastUnitLevel: LevelDef | undefined;
  for (let i = sessions.length - 1; i >= 0; i--) {
    try {
      const lvl = getLevel(sessions[i].level);
      if (lvl.unit === undefined) continue;
      route = getCourse(lvl.course).route;
      lastUnitLevel = lvl;
      break;
    } catch {
      // ignore obsolete level id
    }
  }

  if (lastUnitLevel && (route !== 'cambridge' || !engine.data.placement)) {
    const all = chaptersForRoute(route).flatMap((c) => c.levels);
    const pool = route !== 'cambridge' ? all.filter((l) => l.course === lastUnitLevel!.course) : all;
    const idx = pool.findIndex(
      (l) => l.course === lastUnitLevel!.course && l.unit === lastUnitLevel!.unit,
    );
    const next = pool
      .slice(Math.max(0, idx))
      .find((l) => engine.levelStars(l.id) === 0 && isLevelUnlocked(l, engine));
    if (next) return { level: next, review: false };
  }

  return { level: nextPlayableLevel(engine, route), review: false };
}
