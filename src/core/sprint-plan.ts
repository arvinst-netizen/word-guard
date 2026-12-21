import { getCourse, registerTempLevel, type LevelDef } from './content/levels';
import type { LearningEngine, SprintPlanRecord } from './learning/engine';

const DAY_MS = 86_400_000;

export interface SprintStatus {
  plan: SprintPlanRecord;
  daysLeft: number;
  expired: boolean;
  totalWords: number;
  masteredWords: number;
  todayQuota: number;
  todayWords: string[];
  phase: 'recognize' | 'fill' | 'dictation';
  phaseLabel: string;
}

export function createSprintPlan(
  courseId: string,
  unitStart: number,
  unitEnd: number,
  days: number,
  title: string,
  now: number,
): SprintPlanRecord {
  const course = getCourse(courseId);
  const u0 = Math.max(0, Math.min(course.units.length - 1, unitStart));
  const u1 = Math.max(u0, Math.min(course.units.length - 1, unitEnd));
  const wordIds = [...new Set(course.units.slice(u0, u1 + 1).flatMap((u) => u.words))];
  const clampedDays = Math.max(1, Math.min(21, Math.round(days)));
  return {
    title: title.trim().slice(0, 24) || `${course.short} U${u0 + 1}–${u1 + 1} 冲刺`,
    courseId,
    unitStart: u0,
    unitEnd: u1,
    wordIds,
    createdAt: now,
    examAt: now + clampedDays * DAY_MS,
  };
}

export function sprintStatus(engine: LearningEngine, now: number): SprintStatus | null {
  const plan = engine.data.sprint;
  if (!plan || !plan.wordIds.length) return null;

  const daysLeft = Math.max(0, Math.ceil((plan.examAt - now) / DAY_MS));
  const expired = now > plan.examAt + DAY_MS;

  const isMastered = (wid: string) => {
    const r = engine.mastery(wid, 'recognize');
    const s = engine.mastery(wid, 'spell');
    return (s === 'familiar' || s === 'mastered') || (r === 'mastered');
  };

  const masteredWords = plan.wordIds.filter(isMastered).length;
  const remaining = plan.wordIds.filter((wid) => !isMastered(wid));
  const totalSpan = Math.max(1, Math.round((plan.examAt - plan.createdAt) / DAY_MS));
  const progressFrac = 1 - daysLeft / totalSpan;

  // 前 40% 时间认词，中间 35% 补字母，最后 25% 或考前 2 天内整词听写
  const phase: SprintStatus['phase'] =
    daysLeft <= 1 || progressFrac >= 0.72
      ? 'dictation'
      : progressFrac >= 0.38
        ? 'fill'
        : 'recognize';

  const phaseLabel =
    phase === 'recognize' ? '第1阶段·听音速认' : phase === 'fill' ? '第2阶段·补字母巩固' : '终极阶段·整词听写';

  // 按剩余天数动态拆分每日必练词数（上限 14 词保持每局 5-8 分钟不疲劳）
  const activePool = remaining.length > 0 ? remaining : plan.wordIds;
  const dailyNeed = Math.min(14, Math.max(6, Math.ceil(activePool.length / Math.max(1, daysLeft))));

  // 优先抽遗忘风险高 / 未学过的词
  const sorted = [...activePool].sort((a, b) => {
    const sa = engine.stat(a, phase === 'recognize' ? 'recognize' : 'spell');
    const sb = engine.stat(b, phase === 'recognize' ? 'recognize' : 'spell');
    const boxDiff = (sa?.box ?? -1) - (sb?.box ?? -1);
    if (boxDiff !== 0) return boxDiff;
    return (sa?.due ?? 0) - (sb?.due ?? 0);
  });

  return {
    plan,
    daysLeft,
    expired,
    totalWords: plan.wordIds.length,
    masteredWords,
    todayQuota: Math.min(dailyNeed, sorted.length),
    todayWords: sorted.slice(0, dailyNeed),
    phase,
    phaseLabel,
  };
}

export function buildSprintTodayLevel(status: SprintStatus): LevelDef {
  const mode = status.phase === 'recognize' ? 'listen' : 'spell';
  const lvl: LevelDef = {
    id: `sprint-${status.plan.courseId}-${status.phase}`,
    course: status.plan.courseId,
    chapter: 'sprint',
    stage: status.phase === 'recognize' ? 1 : status.phase === 'fill' ? 3 : 5,
    theme: 'mixed',
    title: `📅 ${status.plan.title} · ${status.phaseLabel}`,
    tip: `距考试还剩 ${status.daysLeft} 天！今日冲刺 ${status.todayWords.length} 个重点词`,
    mode,
    showText: false,
    eachOnce: true,
    dictation: status.phase === 'dictation',
    blanks: status.phase === 'fill' ? 0.45 : undefined,
    hearts: 4,
    monsters: status.todayWords.length,
    maxOnScreen: mode === 'spell' ? 1 : 3,
    crossSeconds: mode === 'spell' ? 30 : 22,
    spawnGap: [1.8, 2.6],
    wordIds: status.todayWords,
  };
  registerTempLevel(lvl);
  return lvl;
}
