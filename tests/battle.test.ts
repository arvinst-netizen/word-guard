import { describe, expect, it } from 'vitest';
import { Battle, type BattleEvent } from '../src/core/battle/battle';
import { LEVELS, customDictationLevel, dictationLevel, getCourse, parseCustomWordList, type LevelDef } from '../src/core/content/levels';
import { WORD_LOOKALIKE, wordById, wordVisualGroup } from '../src/core/content/words';
import { isVowelSlot, splitSyllables } from '../src/core/phonics';
import { applyPlacementAnswers, type PlacementAnswer } from '../src/core/placement';
import { buildChallengeLevel, buildReviewLevel, buildWeakWordsLevel, reviewCandidateCount } from '../src/core/progress';
import { LearningEngine, emptyLearnerData, parseLearnerData } from '../src/core/learning/engine';
import { petState, unlockedPetOutfits } from '../src/core/rewards';
import { matchesSpokenWord } from '../src/game/speech-rec';
import { createRng } from '../src/core/rng';
import { createBattleSession } from '../src/core/session';

const NOW = 1_700_000_000_000;

function makeBattle(level: LevelDef, seed = 1) {
  const engine = new LearningEngine(emptyLearnerData(NOW));
  const battle = createBattleSession(level, engine, createRng(seed), () => NOW);
  return { engine, battle };
}

function runUntilCall(b: Battle, limit = 30) {
  for (let t = 0; t < limit && !b.call; t += 0.05) b.update(0.05);
  expect(b.call).not.toBeNull();
  return b.call!;
}

describe('听音模式', () => {
  const level = LEVELS.find((l) => l.mode === 'listen')!;

  it('点对：怪物消失，记为一次就对', () => {
    const { battle, engine } = makeBattle(level);
    const call = runUntilCall(battle);
    battle.tapMonster(call.monsterId);
    const ev = battle.drainEvents();
    expect(ev.some((e) => e.type === 'defeat' && e.outcome === 'perfect')).toBe(true);
    expect(battle.monsters.find((m) => m.id === call.monsterId)).toBeUndefined();
    expect(engine.stat(call.wordId, 'recognize')!.box).toBe(1);
  });

  it('点错：触发错误事件并进入冷却，扣半颗心', () => {
    const { battle } = makeBattle(level, 5);
    for (let t = 0; t < 30 && battle.monsters.length < 2; t += 0.05) battle.update(0.05);
    const call = runUntilCall(battle);
    const startHearts = battle.hearts;
    const wrong = battle.monsters.find((m) => m.id !== call.monsterId)!;
    battle.tapMonster(wrong.id);
    expect(battle.stunned).toBe(true);
    expect(battle.hearts).toBeLessThan(startHearts);
    expect(battle.drainEvents().some((e) => e.type === 'wrongTap')).toBe(true);
  });

  it('不答题：怪物走到家门扣心，扣完就输', () => {
    const { battle, engine } = makeBattle(level, 2);
    const events: BattleEvent[] = [];
    for (let t = 0; t < 200 && !battle.result; t += 0.05) {
      battle.update(0.05);
      events.push(...battle.drainEvents());
    }
    expect(battle.result).toBe('lose');
    expect(battle.hearts).toBe(0);
    expect(events.filter((e) => e.type === 'leak').length).toBeGreaterThan(0);
    const missed = battle.answers.filter((a) => a.outcome === 'missed');
    expect(missed.length).toBeGreaterThan(0);
    for (const a of missed) expect(engine.stat(a.wordId, 'recognize')!.missed).toBeGreaterThan(0);
  });
});

describe('拼写模式', () => {
  const level = LEVELS.find((l) => l.mode === 'spell')!;

  it('字母块包含待拼写字母，按顺序点完就打倒', () => {
    const { battle } = makeBattle(level, 9);
    const call = runUntilCall(battle);
    const letters = call.tiles.map((t) => t.ch);
    const target = call.wordId.replace(/[^a-z]/gi, '').toLowerCase();
    const remaining = target.slice(call.progress);
    for (const ch of remaining) expect(letters).toContain(ch);
    for (let i = 0; i < remaining.length; i++) battle.tapTile(battle.nextTileIndex());
    expect(battle.answers.at(-1)).toEqual({ wordId: call.wordId, outcome: 'perfect' });
  });

  it('点错字母不前进，允许提示后用提示就不算一次就对', () => {
    const { battle } = makeBattle(level, 4);
    const call = runUntilCall(battle);
    const target = call.wordId.replace(/[^a-z]/gi, '').toLowerCase();
    const startProgress = call.progress;
    const nextCh = target[startProgress];
    const wrongIndex = call.tiles.findIndex((t) => t.ch !== nextCh);
    if (wrongIndex >= 0) {
      battle.tapTile(wrongIndex);
      expect(call.progress).toBe(startProgress);
    }
    for (let t = 0; t < 20 && !battle.canHint; t += 0.1) battle.update(0.1);
    if (battle.canHint) {
      battle.hint();
      const hintEv = battle.drainEvents().find((e) => e.type === 'hint');
      expect(hintEv && hintEv.type === 'hint' && call.tiles[hintEv.tileIndex!].ch).toBe(nextCh);
    }
    const remaining = target.length - call.progress;
    for (let i = 0; i < remaining; i++) battle.tapTile(battle.nextTileIndex());
    expect(battle.answers.at(-1)!.outcome).toBe('recovered');
  });
});

describe('开局三选一技能', () => {
  const level = LEVELS.find((l) => l.mode === 'listen')!;

  it('多一颗心：开局血量上限与当前血量 +1，且无主动技能按钮', () => {
    const { battle } = makeBattle(level, 3);
    const baseMax = battle.maxHearts;
    battle.selectSkill('heart');
    expect(battle.maxHearts).toBe(baseMax + 1);
    expect(battle.hearts).toBe(baseMax + 1);
    battle.energy = 5;
    expect(battle.skillReady).toBe(false);
  });

  it('提示一只：满 5 能量可免费揭示正确答案，不断连击且仍算一次就对', () => {
    const { battle } = makeBattle(level, 7);
    battle.selectSkill('reveal');
    const call = runUntilCall(battle);
    battle.energy = 5;
    battle.combo = 5;
    expect(battle.skillReady).toBe(true);
    battle.useSkill();
    const ev = battle.drainEvents().find((e) => e.type === 'reveal');
    expect(ev && ev.type === 'reveal' && ev.monsterId).toBe(call.monsterId);
    expect(battle.energy).toBe(0);
    expect(battle.combo).toBe(5);
    expect(call.revealed).toBe(true);
    battle.tapMonster(call.monsterId);
    expect(battle.answers.at(-1)).toEqual({ wordId: call.wordId, outcome: 'perfect' });
  });

  it('冰冻：满 5 能量可停住全场小怪', () => {
    const { battle } = makeBattle(level, 8);
    battle.selectSkill('freeze');
    battle.energy = 5;
    expect(battle.skillReady).toBe(true);
    battle.useSkill();
    expect(battle.frozen).toBe(true);
    expect(battle.drainEvents().some((e) => e.type === 'freeze')).toBe(true);
  });
});

describe('听写难度与易混词隔离', () => {
  it('听写练习按课程自动匹配补字母比例', () => {
    expect(dictationLevel('yle-starters', 0)?.blanks).toBe(0.34);
    expect(dictationLevel('sh-1a', 0)?.blanks).toBe(0.34);
    expect(dictationLevel('yle-movers', 0)?.blanks).toBe(0.5);
    expect(dictationLevel('ket', 0)?.blanks).toBeUndefined();
  });

  it('易混词组（smile/mouth/face、clap/hand/wave）不会同屏出现', () => {
    const u1 = LEVELS.find((l) => l.id === 'yle-starters-u1-1')!;
    const u2 = LEVELS.find((l) => l.id === 'yle-starters-u2-1')!;
    for (const lvl of [u1, u2]) {
      for (let seed = 1; seed <= 10; seed++) {
        const { battle } = makeBattle(lvl, seed);
        for (let t = 0; t < 30 && !battle.result; t += 0.2) {
          battle.update(0.2);
          const groups = battle.monsters.map((m) => wordVisualGroup(m.wordId)).filter(Boolean);
          expect(new Set(groups).size).toBe(groups.length);
          if (battle.call) battle.tapMonster(battle.call.monsterId);
        }
      }
    }
    expect(WORD_LOOKALIKE.length).toBeGreaterThanOrEqual(2);
  });

  it('拼写关使用提示一只技能：免费自动填入字母且不断连击', () => {
    const spellLvl = LEVELS.find((l) => l.mode === 'spell')!;
    const { battle } = makeBattle(spellLvl, 9);
    battle.selectSkill('reveal');
    const call = runUntilCall(battle);
    const startProgress = call.progress;
    battle.energy = 5;
    battle.combo = 5;
    battle.useSkill();
    const events = battle.drainEvents();
    const rev = events.find((e) => e.type === 'reveal');
    expect(rev && rev.type === 'reveal' && (rev.filled ?? 0)).toBeGreaterThanOrEqual(1);
    expect(battle.combo).toBeGreaterThanOrEqual(5);
    if (battle.call) {
      expect(battle.call.progress).toBeGreaterThan(startProgress);
      expect(battle.call.wrongs).toBe(0);
    } else {
      expect(battle.answers.at(-1)).toEqual({ wordId: call.wordId, outcome: 'perfect' });
    }
  });

  it('今日复习按阶段自适应难度，并纳入到期拼写词', () => {
    const eStarter = new LearningEngine(emptyLearnerData(NOW));
    const starterWords = ['apple', 'banana', 'pear', 'orange', 'grape', 'dog', 'cat', 'pig'];
    for (const w of starterWords) eStarter.record(w, 'spell', 'missed', NOW - 1000);
    expect(reviewCandidateCount(eStarter, NOW)).toBe(8);
    const revStarter = buildReviewLevel(eStarter, NOW)!;
    expect(revStarter).not.toBeNull();
    expect(revStarter.hearts).toBe(4);
    expect(revStarter.maxOnScreen).toBe(3);
    expect(revStarter.crossSeconds).toBe(26);

    const eKet = new LearningEngine(emptyLearnerData(NOW));
    eKet.data.placement = { band: 4, course: 'ket', unit: 10, at: NOW };
    for (const w of starterWords) eKet.record(w, 'recognize', 'missed', NOW - 1000);
    const revKet = buildReviewLevel(eKet, NOW)!;
    expect(revKet.hearts).toBe(3);
    expect(revKet.maxOnScreen).toBe(4);
    expect(revKet.crossSeconds).toBe(22);
  });

  it('水平测试只记录不高于最终段位的错词，超纲探测词不污染复习池', () => {
    const e = new LearningEngine(emptyLearnerData(NOW));
    const mkAns = (wordId: string, band: number, correct: boolean): PlacementAnswer => ({
      item: { wordId, band, options: ['a', 'b', 'c', 'd'], answer: 0 },
      choice: correct ? 0 : null,
      correct,
    });
    applyPlacementAnswers(
      e,
      [mkAns('apple', 0, true), mkAns('banana', 0, false), mkAns('ability', 4, false), mkAns('achieve', 7, false)],
      0,
      NOW,
    );
    expect(e.stat('apple', 'recognize')?.box).toBe(1);
    expect(e.stat('banana', 'recognize')?.missed).toBe(1);
    expect(e.stat('ability', 'recognize')).toBeUndefined();
    expect(e.stat('achieve', 'recognize')).toBeUndefined();
  });

  it('常错词专练关卡满 4 词可生成且自适应低龄难度', () => {
    const e = new LearningEngine(emptyLearnerData(NOW));
    expect(buildWeakWordsLevel(e, ['apple', 'cat', 'dog'])).toBeNull();
    const lvl = buildWeakWordsLevel(e, ['apple', 'cat', 'dog', 'bird', 'apple'])!;
    expect(lvl).not.toBeNull();
    expect(lvl.wordIds).toEqual(['apple', 'cat', 'dog', 'bird']);
    expect(lvl.hearts).toBe(4);
  });
});

describe('新功能：上海中考路线、自定义听写、自然拼读、挑战赛、宠物衣柜与跟读匹配', () => {
  it('上海中考核心词课程完整挂入沪教版路线且含例句', () => {
    const zk = getCourse('sh-zhongkao');
    expect(zk.route).toBe('shanghai');
    expect(zk.units.length).toBeGreaterThan(100);
    const total = zk.units.reduce((a, u) => a + u.words.length, 0);
    expect(total).toBeGreaterThan(1700);
    expect(wordById('ability').sentence).toContain('___');
  });

  it('粘贴词表解析支持多种格式并生成自定义听写关', () => {
    const list = parseCustomWordList('1. apple 苹果\nbanana, umbrella\n2. nonexistentword 测试词');
    expect(list.map((x) => x.word)).toEqual(['apple', 'banana', 'umbrella', 'nonexistentword']);
    expect(list[3].zh).toBe('测试词');
    const lvl = customDictationLevel(list, { blanks: 0.45 })!;
    expect(lvl).not.toBeNull();
    expect(lvl.dictation).toBe(true);
    expect(lvl.blanks).toBe(0.45);
    expect(lvl.wordIds.length).toBe(4);
    expect(wordById('nonexistentword').zh).toBe('测试词');
  });

  it('自然拼读音节切分与元音识别', () => {
    expect(splitSyllables('cat')).toEqual(['cat']);
    expect(splitSyllables('banana').length).toBeGreaterThanOrEqual(2);
    expect(splitSyllables('umbrella').length).toBeGreaterThanOrEqual(2);
    expect(isVowelSlot('apple', 0)).toBe(true);
    expect(isVowelSlot('apple', 1)).toBe(false);
    expect(isVowelSlot('happy', 4)).toBe(true);
  });

  it('90 秒守卫挑战赛倒计时到点正常结算过关', () => {
    const e = new LearningEngine(emptyLearnerData(NOW));
    const lvl = buildChallengeLevel(e);
    expect(lvl.timeLimitSec).toBe(90);
    const { battle } = makeBattle(lvl, 12);
    battle.hearts = 99;
    for (let i = 0; i < 950 && !battle.result; i++) {
      battle.update(0.1);
      if (battle.call) battle.tapMonster(battle.call.monsterId);
    }
    expect(battle.result).toBe('win');
    expect(battle.timeLeft).toBe(0);
  });

  it('宠物衣柜装扮可持久化并在孵化后至少解锁 1 件', () => {
    const e = new LearningEngine(emptyLearnerData(NOW));
    e.data.pet = { kind: 0, at: NOW, outfit: 3 };
    for (const w of ['apple', 'banana', 'cat']) {
      e.record(w, 'recognize', 'perfect', NOW);
      e.record(w, 'recognize', 'perfect', NOW);
    }
    expect(unlockedPetOutfits(e)).toBeGreaterThanOrEqual(1);
    const parsed = parseLearnerData(e.serialize())!;
    expect(parsed.pet?.outfit).toBe(3);
    expect(petState(new LearningEngine(parsed))?.outfit).toBe(3);
  });

  it('跟读语音匹配支持精确与长词轻微口音容错', () => {
    expect(matchesSpokenWord('apple', ['Apple!'])).toBe(true);
    expect(matchesSpokenWord('umbrella', ['umbrela'])).toBe(true);
    expect(matchesSpokenWord('cat', ['dog'])).toBe(false);
  });
});
