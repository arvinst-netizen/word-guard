import type { LearnerData, LevelProgress, SessionLog, WordSkillStat } from './engine';

function mergeSkillStat(a?: WordSkillStat, b?: WordSkillStat): WordSkillStat | undefined {
  if (!a) return b ? { ...b } : undefined;
  if (!b) return { ...a };
  // Pick the fresher record as base, while preserving cumulative mastery
  const aNewer = a.lastSeen !== b.lastSeen ? a.lastSeen >= b.lastSeen : a.due >= b.due;
  const newer = aNewer ? a : b;
  const older = aNewer ? b : a;
  const first =
    a.first !== undefined && b.first !== undefined
      ? Math.min(a.first, b.first)
      : a.first ?? b.first;
  return {
    box: Math.max(a.box, b.box),
    seen: Math.max(a.seen, b.seen),
    perfect: Math.max(a.perfect, b.perfect),
    missed: Math.max(a.missed, b.missed),
    lastSeen: Math.max(a.lastSeen, b.lastSeen),
    due: Math.max(a.due, b.due),
    ...(first !== undefined ? { first } : {}),
    ...(newer.stab !== undefined || older.stab !== undefined
      ? { stab: Math.max(newer.stab ?? 0, older.stab ?? 0) }
      : {}),
    ...(newer.diff !== undefined ? { diff: newer.diff } : older.diff !== undefined ? { diff: older.diff } : {}),
  };
}

function mergeLevel(a?: LevelProgress, b?: LevelProgress): LevelProgress {
  if (!a) return { ...b! };
  if (!b) return { ...a };
  return {
    stars: Math.max(a.stars, b.stars),
    plays: Math.max(a.plays, b.plays),
    ...(a.best !== undefined || b.best !== undefined ? { best: Math.max(a.best ?? 0, b.best ?? 0) } : {}),
  };
}

function mergeSessions(a?: SessionLog[], b?: SessionLog[]): SessionLog[] | undefined {
  const listA = a ?? [];
  const listB = b ?? [];
  if (!listA.length && !listB.length) return undefined;
  const map = new Map<string, SessionLog>();
  for (const s of [...listA, ...listB]) {
    const key = `${s.at}:${s.level}`;
    const prev = map.get(key);
    if (!prev || s.answers > prev.answers) map.set(key, { ...s });
  }
  return [...map.values()].sort((x, y) => x.at - y.at).slice(-200);
}

/**
 * Conflict-free union merge for two LearnerData snapshots from different devices
 * (e.g. mom's phone + child's iPad). Never loses learned words, higher stars, or sessions.
 */
export function mergeLearnerData(local: LearnerData, remote: LearnerData): LearnerData {
  const words: LearnerData['words'] = {};
  const allWordIds = new Set([...Object.keys(local.words), ...Object.keys(remote.words)]);
  for (const id of allWordIds) {
    const lw = local.words[id];
    const rw = remote.words[id];
    const recognize = mergeSkillStat(lw?.recognize, rw?.recognize);
    const spell = mergeSkillStat(lw?.spell, rw?.spell);
    if (recognize || spell) {
      words[id] = {
        ...(recognize ? { recognize } : {}),
        ...(spell ? { spell } : {}),
      };
    }
  }

  const levels: LearnerData['levels'] = {};
  const allLevelIds = new Set([...Object.keys(local.levels), ...Object.keys(remote.levels)]);
  for (const id of allLevelIds) {
    levels[id] = mergeLevel(local.levels[id], remote.levels[id]);
  }

  const sessions = mergeSessions(local.sessions, remote.sessions);
  const frozenDays = [...new Set([...(local.frozenDays ?? []), ...(remote.frozenDays ?? [])])].sort().slice(-60);

  const placement =
    local.placement && remote.placement
      ? local.placement.at >= remote.placement.at
        ? { ...local.placement }
        : { ...remote.placement }
      : local.placement
        ? { ...local.placement }
        : remote.placement
          ? { ...remote.placement }
          : undefined;

  const pet =
    local.pet && remote.pet
      ? {
          kind: local.pet.at <= remote.pet.at ? local.pet.kind : remote.pet.kind,
          at: Math.min(local.pet.at, remote.pet.at),
          ...(local.pet.name || remote.pet.name ? { name: local.pet.name || remote.pet.name } : {}),
          ...(local.pet.outfit !== undefined
            ? { outfit: local.pet.outfit }
            : remote.pet.outfit !== undefined
              ? { outfit: remote.pet.outfit }
              : {}),
        }
      : local.pet
        ? { ...local.pet }
        : remote.pet
          ? { ...remote.pet }
          : undefined;

  const goal =
    local.goal && remote.goal
      ? local.goal.createdAt >= remote.goal.createdAt
        ? { ...local.goal, claimed: Boolean(local.goal.claimed || remote.goal.claimed) }
        : { ...remote.goal, claimed: Boolean(local.goal.claimed || remote.goal.claimed) }
      : local.goal
        ? { ...local.goal }
        : remote.goal
          ? { ...remote.goal }
          : undefined;

  const daily =
    local.daily && remote.daily
      ? local.daily.day > remote.daily.day
        ? { ...local.daily }
        : remote.daily.day > local.daily.day
          ? { ...remote.daily }
          : { day: local.daily.day, claimed: Boolean(local.daily.claimed || remote.daily.claimed) }
      : local.daily
        ? { ...local.daily }
        : remote.daily
          ? { ...remote.daily }
          : undefined;

  return {
    version: 1,
    createdAt: Math.min(local.createdAt, remote.createdAt),
    words,
    levels,
    ...(sessions ? { sessions } : {}),
    ...(placement ? { placement } : {}),
    ...(Math.max(local.xp ?? 0, remote.xp ?? 0) > 0 ? { xp: Math.max(local.xp ?? 0, remote.xp ?? 0) } : {}),
    ...(daily ? { daily } : {}),
    ...(pet ? { pet } : {}),
    ...(local.limit || remote.limit ? { limit: local.limit ?? remote.limit } : {}),
    ...(local.school || remote.school ? { school: local.school ?? remote.school } : {}),
    ...(Math.max(local.freezes ?? 0, remote.freezes ?? 0) > 0
      ? { freezes: Math.max(local.freezes ?? 0, remote.freezes ?? 0) }
      : {}),
    ...(frozenDays.length ? { frozenDays } : {}),
    ...(Math.max(local.freezeMilestone ?? 0, remote.freezeMilestone ?? 0) > 0
      ? { freezeMilestone: Math.max(local.freezeMilestone ?? 0, remote.freezeMilestone ?? 0) }
      : {}),
    ...(goal ? { goal } : {}),
    ...(local.castle || remote.castle
      ? {
          castle: (['keep', 'frost', 'beacon', 'crystal', 'garden'] as const).reduce<
            Partial<Record<'keep' | 'frost' | 'beacon' | 'crystal' | 'garden', number>>
          >((acc, k) => {
            const v = Math.max(local.castle?.[k] ?? 0, remote.castle?.[k] ?? 0);
            if (v > 0) acc[k] = v;
            return acc;
          }, {}),
        }
      : {}),
    ...(local.castleSkin || remote.castleSkin ? { castleSkin: local.castleSkin ?? remote.castleSkin } : {}),
    ...(local.secondPet || remote.secondPet ? { secondPet: local.secondPet ?? remote.secondPet } : {}),
    ...(local.sprint || remote.sprint
      ? {
          sprint:
            local.sprint && remote.sprint
              ? local.sprint.createdAt >= remote.sprint.createdAt
                ? { ...local.sprint }
                : { ...remote.sprint }
              : { ...(local.sprint ?? remote.sprint)! },
        }
      : {}),
    ...(local.bossBadges?.length || remote.bossBadges?.length
      ? { bossBadges: [...new Set([...(local.bossBadges ?? []), ...(remote.bossBadges ?? [])])].slice(-30) }
      : {}),
    ...(local.mistakes?.length || remote.mistakes?.length
      ? {
          mistakes: (() => {
            const seen = new Set<string>();
            const all = [...(local.mistakes ?? []), ...(remote.mistakes ?? [])].sort((a, b) => a.at - b.at);
            const dedup = [];
            for (const m of all) {
              const k = `${m.wordId}|${m.typed}|${m.at}`;
              if (!seen.has(k)) {
                seen.add(k);
                dedup.push(m);
              }
            }
            return dedup.slice(-120);
          })(),
        }
      : {}),
  };
}
