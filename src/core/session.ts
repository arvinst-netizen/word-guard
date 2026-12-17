import { Battle } from './battle/battle';
import type { LevelDef } from './content/levels';
import { pictureGroup, wordById, wordVisualGroup } from './content/words';
import { pickTieredCandidate } from './learning/distractors';
import type { LearningEngine } from './learning/engine';
import { castlePassives } from './castle-builder';
import { petPerk, petState } from './rewards';
import { shuffle, type Rng } from './rng';

const MAX_REVIEW_EXTRAS = 4;

export function reviewExtras(level: LevelDef, engine: LearningEngine, now: number): string[] {
  if (level.theme !== 'unit' || level.stage < 2 || level.mode === 'spell') return [];
  const inUnit = new Set(level.wordIds);
  return engine
    .dueWordIds('recognize', now)
    .filter((id) => !inUnit.has(id))
    .map((id) => ({ id, box: engine.stat(id, 'recognize')?.box ?? 0 }))
    .sort((a, b) => a.box - b.box)
    .slice(0, MAX_REVIEW_EXTRAS)
    .map((x) => x.id);
}

export function createBattleSession(
  level: LevelDef,
  engine: LearningEngine,
  rng: Rng,
  now: () => number,
  opts: { shield?: number } = {},
): Battle {
  const pet = petState(engine);
  const perk = petPerk(pet?.stage ?? 0, pet?.kind);
  const cp = castlePassives(engine);
  const towers = { frost: cp.frost, beacon: cp.beacon, crystal: cp.crystal };
  const onceQueue = level.eachOnce ? shuffle([...level.wordIds], rng) : null;
  const skill = level.mode === 'spell' ? 'spell' : 'recognize';

  let pool = level.wordIds;
  if (level.theme === 'mixed') {
    const seen = engine.seenWordIds().filter((id) => level.wordIds.includes(id));
    pool = seen.length >= level.maxOnScreen + 3 ? seen : level.wordIds;
  }

  const extras = reviewExtras(level, engine, now());

  const makeConflictFilter = (onScreen: Set<string>) => {
    const used = new Set<string>();
    for (const id of onScreen) {
      const w = wordById(id);
      for (const m of w.meanings) used.add('zh:' + m);
      if (w.picture) used.add('pic:' + pictureGroup(w.picture));
      if (w.basePicture) used.add('pic:' + pictureGroup(w.basePicture));
      const vg = wordVisualGroup(id);
      if (vg) used.add('vis:' + vg);
    }
    return (id: string) => {
      const w = wordById(id);
      const vg = wordVisualGroup(id);
      return (
        !onScreen.has(id) &&
        !w.meanings.some((m) => used.has('zh:' + m)) &&
        !(w.picture && used.has('pic:' + pictureGroup(w.picture))) &&
        !(w.basePicture && used.has('pic:' + pictureGroup(w.basePicture))) &&
        !(vg && used.has('vis:' + vg))
      );
    };
  };

  return new Battle(level, {
    rng,
    pickWord: (onScreen, recent) => {
      const ok = makeConflictFilter(onScreen);
      if (onceQueue) {
        const idx = onceQueue.findIndex(ok);
        return idx >= 0 ? onceQueue.splice(idx, 1)[0] : null;
      }
      const due = extras.filter(ok);
      if (due.length && rng() < 0.2) {
        const picked = engine.pick(due, skill, now(), rng, onScreen, recent);
        if (picked) return picked;
      }
      const avail = pool.filter(ok);
      // 阶梯形近干扰项：看中文/例句选英文关按掌握度自动调优形近词比例
      if (level.mode === 'reverse' && onScreen.size > 0 && rng() < 0.65) {
        const tiered = pickTieredCandidate(
          avail.filter((id) => !recent.includes(id)),
          onScreen,
          engine,
          skill,
          rng,
          true,
        );
        if (tiered) return tiered;
      }
      return engine.pick(avail, skill, now(), rng, onScreen, recent);
    },
    canSpawn: (wordId, onScreen) => makeConflictFilter(onScreen)(wordId),
    onAnswer: (wordId, sk, outcome, reactSec) => engine.record(wordId, sk, outcome, now(), reactSec),
    shield: (opts.shield ?? 0) + perk.bonusShield + cp.extraShield,
    startEnergy: perk.energy + cp.extraEnergy,
    freezeBonus: perk.freeze,
    scoreBoost: perk.scoreBoost,
    extraSpellChance: perk.extraSpellChance,
    towers,
  });
}
