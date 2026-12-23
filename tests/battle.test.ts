import { describe, expect, it } from 'vitest';
import {
  availableCastleStars,
  buildingLevel,
  castlePassives,
  upgradeBuilding,
} from '../src/core/castle-builder';
import { activeCastleSkin, CASTLE_SKINS, isCastleSkinUnlocked } from '../src/core/castle-skins';
import { Battle, RELIC_DEFS, type BattleEvent } from '../src/core/battle/battle';
import { FlowDirector } from '../src/core/battle/director';
import { distractorTierForBox, orthographicSimilarity, pickTieredCandidate } from '../src/core/learning/distractors';
import { buildAudioRadioPlaylist } from '../src/core/modes/audio-radio';
import { buildFirstLetterQuestions, checkFirstLetterAnswer } from '../src/core/modes/first-letter';
import { buildSprintTodayLevel, createSprintPlan, sprintStatus } from '../src/core/sprint-plan';
import { buildWeeklyLevel, currentWeekKey, isWeeklyLevelId, weeklySeedFor } from '../src/core/weekly';
import { buildWorldBossLevel, calcWorldBossDamage, isWorldBossLevelId, worldBossForWeek } from '../src/core/world-boss';
import { extractEnglishWordsFromOcr } from '../src/game/word-ocr';
import { buildMatchPool, SpeedMatchSession } from '../src/core/modes/speed-match';
import { buildSentencePuzzles, chunkSentence, isSentenceSolved } from '../src/core/modes/sentence-builder';
import { LEVELS, customDictationLevel, dictationLevel, getCourse, parseCustomWordList, type LevelDef } from '../src/core/content/levels';
import { pickExamDrills } from '../src/core/content/exam-drills';
import { buildMicroStory } from '../src/core/content/stories';
import { wordFamily } from '../src/core/content/word-families';
import { WORD_LOOKALIKE, wordById, wordVisualGroup } from '../src/core/content/words';
import { claimParentGoal, parentGoalProgress, setParentGoal } from '../src/core/parent';
import { isVowelSlot, splitSyllables } from '../src/core/phonics';
import { applyPlacementAnswers, type PlacementAnswer } from '../src/core/placement';
import {
  buildChallengeLevel,
  buildExpeditionLevel,
  buildQuick3MinLevel,
  buildReviewLevel,
  buildWeakWordsLevel,
  reviewCandidateCount,
} from '../src/core/progress';
import { LearningEngine, emptyLearnerData, parseLearnerData } from '../src/core/learning/engine';
import { mergeLearnerData } from '../src/core/learning/merge';
import {
  canAdoptSecondPet,
  combinedPetPerk,
  defenseTowers,
  petPerk,
  petState,
  secondPetState,
  streakInfo,
  syncStreakFreeze,
  unlockedPetOutfits,
} from '../src/core/rewards';
import {
  decodeDictationShare,
  decodeGhostShare,
  encodeDictationShare,
  encodeGhostShare,
  ghostScoreAt,
} from '../src/core/share';
import { computeHeatmap } from '../src/core/stats';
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

describe('一二梯队升级：FSRS、护签盾、热力图、亲子约定、塔防机制与中考辨析', () => {
  const DAY = 86_400_000;

  it('轻量 FSRS：秒答比慢答增长更高稳定性，遗忘后保留残余稳定度，可提取率随时间下降', () => {
    const e = new LearningEngine(emptyLearnerData(NOW));
    const fast = e.record('apple', 'recognize', 'perfect', NOW, 1.1);
    const slow = e.record('banana', 'recognize', 'perfect', NOW, 5.2);
    expect(fast.stab).toBeGreaterThan(slow.stab!);
    expect(fast.due).toBeGreaterThan(slow.due);

    const rNow = e.retrievability('apple', 'recognize', NOW);
    const rLater = e.retrievability('apple', 'recognize', NOW + 5 * DAY);
    expect(rNow).toBeCloseTo(1, 2);
    expect(rLater).toBeLessThan(rNow);

    // 多次答对后再遗忘，稳定性不会直接归零（防 ease hell）
    for (let i = 1; i <= 3; i++) e.record('apple', 'recognize', 'perfect', NOW + i * DAY, 1.5);
    const beforeMiss = e.stat('apple', 'recognize')!.stab!;
    const afterMiss = e.record('apple', 'recognize', 'missed', NOW + 6 * DAY);
    expect(afterMiss.box).toBe(0);
    expect(afterMiss.stab!).toBeGreaterThan(0.2);
    expect(afterMiss.stab!).toBeLessThan(beforeMiss);
  });

  it('连胜护签盾：连学 3 天自动获盾，昨天漏签自动消耗保住连胜，90 天热力图标记保护日', () => {
    const e = new LearningEngine(emptyLearnerData(NOW));
    // 在 5、4、3、2 天前打卡（昨天漏签）
    for (const d of [5, 4, 3, 2]) {
      e.logSession({
        at: NOW - d * DAY,
        level: 'yle-starters-u1-1',
        result: 'win',
        stars: 3,
        secs: 60,
        answers: 10,
        perfect: 9,
        missed: 0,
        wrong: 1,
        reactMs: 2000,
        combo: 5,
        score: 300,
      });
    }
    // 第 2 天前结束时同步，满 3 天获得 1 张护签盾
    expect(syncStreakFreeze(e, NOW - 2 * DAY)).toBe(true);
    expect(e.data.freezes).toBe(1);

    // 今天打开：昨天漏签但前天有打卡，自动消耗 1 张护签盾保住连胜
    const st = streakInfo(e, NOW);
    expect(st.usedFreezeYesterday).toBe(true);
    expect(st.freezes).toBe(0);
    expect(st.days).toBe(5);

    const heat = computeHeatmap(e, NOW, 12);
    expect(heat.length).toBe(84);
    expect(heat.some((c) => c.frozen)).toBe(true);
    expect(heat.filter((c) => c.answers > 0).length).toBe(4);
  });

  it('亲子约定目标：实时统计进度、支持持久化与确认兑现', () => {
    const e = new LearningEngine(emptyLearnerData(NOW));
    setParentGoal(e, 'sessions', 2, '周末看电影', NOW);
    expect(parentGoalProgress(e)?.done).toBe(false);
    e.logSession({
      at: NOW + 1000,
      level: 'yle-starters-u1-1',
      result: 'win',
      stars: 3,
      secs: 50,
      answers: 8,
      perfect: 8,
      missed: 0,
      wrong: 0,
      reactMs: 1800,
      combo: 8,
      score: 400,
    });
    e.logSession({
      at: NOW + 2000,
      level: 'yle-starters-u1-2',
      result: 'win',
      stars: 3,
      secs: 50,
      answers: 8,
      perfect: 8,
      missed: 0,
      wrong: 0,
      reactMs: 1800,
      combo: 8,
      score: 400,
    });
    const prog = parentGoalProgress(e)!;
    expect(prog.have).toBe(2);
    expect(prog.done).toBe(true);
    expect(prog.reward).toBe('周末看电影');

    const back = new LearningEngine(parseLearnerData(e.serialize())!);
    expect(parentGoalProgress(back)?.done).toBe(true);
    expect(claimParentGoal(back)).toBe(true);
    expect(parentGoalProgress(back)?.claimed).toBe(true);
  });

  it('塔防深化：最后一波警报、护甲精英两段击破、Boss 冰雾驱散、宠物三物种专属本领', () => {
    // 1. 三物种专属本领
    expect(petPerk(5, 0).scoreBoost).toBe(true); // 小龙 1.5× 狂热
    expect(petPerk(3, 1).bonusShield).toBe(1); // 小狐 开局护盾
    expect(petPerk(3, 2).extraSpellChance).toBe(1); // 小猫头鹰 拼写多 1 次机会
    expect(petPerk(5, 2).freeze).toBeGreaterThan(petPerk(5, 0).freeze);

    // 2. 最后一波事件（普通听音关最后 3 怪触发 finalWave）
    const lvl = LEVELS.find((l) => l.id === 'yle-starters-u1-1')!;
    const { battle } = makeBattle(lvl, 3);
    let sawFinalWave = false;
    for (let i = 0; i < 400 && !battle.result; i++) {
      battle.update(0.1);
      for (const ev of battle.drainEvents()) {
        if (ev.type === 'finalWave') sawFinalWave = true;
      }
      if (battle.call) battle.tapMonster(battle.call.monsterId);
    }
    expect(sawFinalWave).toBe(true);

    // 3. 护甲精英两段击破 + 击退
    const s2 = LEVELS.find((l) => l.stage === 2 && l.mode === 'listen')!;
    const { battle: b2 } = makeBattle(s2, 4);
    const call2 = runUntilCall(b2);
    const target2 = b2.monsters.find((m) => m.id === call2.monsterId)!;
    target2.armored = true;
    target2.x = 0.6;
    const xBefore = target2.x;
    b2.tapMonster(target2.id);
    const evs2 = b2.drainEvents();
    expect(evs2.some((e) => e.type === 'armorBreak' && e.monsterId === target2.id)).toBe(true);
    expect(target2.armored).toBe(false);
    expect(target2.x).toBeGreaterThan(xBefore);
    // 等待下一次点名该怪后第二击击败
    let defeated2 = false;
    for (let i = 0; i < 200 && !defeated2; i++) {
      b2.update(0.1);
      if (b2.call) {
        const cid = b2.call.monsterId;
        b2.tapMonster(cid);
        if (b2.drainEvents().some((e) => e.type === 'defeat' && e.monsterId === target2.id)) {
          defeated2 = true;
        }
      }
    }
    expect(defeated2).toBe(true);

    // 4. Boss 冰雾：点带冰雾的小怪先驱散不扣血
    const bossLvl = LEVELS.find((l) => l.boss)!;
    const { battle: b3 } = makeBattle(bossLvl, 7);
    const call3 = runUntilCall(b3);
    const m3 = b3.monsters.find((m) => m.id === call3.monsterId)!;
    m3.mist = true;
    const hBefore = b3.hearts;
    b3.tapMonster(m3.id);
    expect(b3.drainEvents().some((e) => e.type === 'mistClear' && e.monsterId === m3.id)).toBe(true);
    expect(m3.mist).toBe(false);
    expect(b3.hearts).toBe(hBefore);
  });

  it('词族联想索引与上海中考专项辨析/词性转换题库', () => {
    const fam = wordFamily('act');
    expect(fam.length).toBeGreaterThanOrEqual(2);
    expect(fam.some((w) => w.en === 'active' || w.en === 'actor' || w.en === 'action')).toBe(true);

    const rng = createRng(42);
    const conf = pickExamDrills('confusable', 10, rng);
    const wf = pickExamDrills('wordform', 10, rng);
    expect(conf.length).toBe(10);
    expect(wf.length).toBe(10);
    for (const item of [...conf, ...wf]) {
      expect(item.options.length).toBe(4);
      expect(new Set(item.options).size).toBe(4);
      expect(item.answer).toBeGreaterThanOrEqual(0);
      expect(item.answer).toBeLessThan(4);
      expect(item.tip.length).toBeGreaterThan(4);
    }
  });
});

describe('单词守卫 4.0：轻肉鸽远征、金卡工事、词组/拼读、微故事与分享编解码', () => {
  it('无尽守卫远征每击退 6 怪触发 3 选 1 战术祝福且选后立刻生效', () => {
    const e = new LearningEngine(emptyLearnerData(NOW));
    const lvl = buildExpeditionLevel(e);
    expect(lvl.expedition).toBe(true);
    const { battle } = makeBattle(lvl, 9);
    let offered = false;
    for (let i = 0; i < 600 && !offered && !battle.result; i++) {
      battle.update(0.1);
      for (const ev of battle.drainEvents()) {
        if (ev.type === 'relicOffer') {
          offered = true;
          expect(ev.choices.length).toBe(3);
          const pick = ev.choices[0].id;
          expect(battle.pickRelic(pick)).toBe(true);
          expect(battle.relics).toContain(pick);
        }
      }
      if (!offered && battle.call) battle.tapMonster(battle.call.monsterId);
    }
    expect(offered).toBe(true);
  });

  it('金卡防御工事按金卡数解锁（10 冰霜塔 / 30 驱雾灯塔 / 60 共鸣水晶）', () => {
    const e = new LearningEngine(emptyLearnerData(NOW));
    expect(defenseTowers(e).count).toBe(0);
    const ids = ['apple', 'banana', 'cat', 'dog', 'bird', 'fish', 'milk', 'egg', 'cake', 'book'];
    for (const id of ids) {
      e.record(id, 'spell', 'perfect', NOW);
      e.record(id, 'spell', 'perfect', NOW);
      e.record(id, 'spell', 'perfect', NOW);
    }
    expect(defenseTowers(e).frost).toBe(true);
    expect(defenseTowers(e).beacon).toBe(false);
  });

  it('高频词组搭配与自然拼读音素题库可正常抽题且格式完整', () => {
    const rng = createRng(17);
    const phrases = pickExamDrills('phrases', 10, rng);
    const phonics = pickExamDrills('phonics', 10, rng);
    expect(phrases.length).toBe(10);
    expect(phonics.length).toBe(10);
    for (const item of [...phrases, ...phonics]) {
      expect(item.options.length).toBe(4);
      expect(new Set(item.options).size).toBe(4);
      expect(item.answer).toBeGreaterThanOrEqual(0);
      expect(item.answer).toBeLessThan(4);
    }
  });

  it('60 秒微故事生成器结合宠物名与本单元词生成 4 句剧情与 2 道理解题', () => {
    const story = buildMicroStory(['apple', 'star', 'friend', 'happy'], '小火龙');
    expect(story.title).toContain('小火龙');
    expect(story.lines.length).toBe(4);
    expect(story.questions.length).toBe(2);
    expect(story.lines[0].en).toContain('apple');
  });

  it('班级听写分享链接与影子 PK 战绩码编解码无损', () => {
    const dTok = encodeDictationShare({
      words: [
        { word: 'apple', zh: '苹果' },
        { word: 'umbrella' },
      ],
      blanks: 0.45,
    });
    const dBack = decodeDictationShare(dTok)!;
    expect(dBack).not.toBeNull();
    expect(dBack.words).toEqual([
      { word: 'apple', zh: '苹果' },
      { word: 'umbrella' },
    ]);
    expect(dBack.blanks).toBe(0.45);

    const gTok = encodeGhostShare({
      name: '乐乐',
      score: 1200,
      defeated: 18,
      seed: 12345,
      checkpoints: [100, 250, 400, 550, 700, 850, 950, 1100, 1200],
    });
    const gBack = decodeGhostShare(gTok)!;
    expect(gBack.name).toBe('乐乐');
    expect(gBack.score).toBe(1200);
    expect(gBack.seed).toBe(12345);
    expect(ghostScoreAt(gBack, 0)).toBe(0);
    expect(ghostScoreAt(gBack, 90)).toBe(1200);
    expect(ghostScoreAt(gBack, 15)).toBe(175);
  });

  it('v4.1 多端云同步无损合并：保留双端新学单词、最高星级、去重对局与护签盾', () => {
    const a = new LearningEngine(emptyLearnerData(NOW));
    const b = new LearningEngine(emptyLearnerData(NOW + 1000));
    a.record('apple', 'recognize', 'perfect', NOW, 1.5);
    a.saveLevel('yle-starters-u1-1', 2, 400);
    a.addXp(300);
    a.data.frozenDays = ['2026-12-10'];
    a.logSession({
      at: NOW + 100,
      level: 'yle-starters-u1-1',
      result: 'win',
      stars: 2,
      secs: 40,
      answers: 8,
      perfect: 7,
      missed: 0,
      wrong: 1,
      reactMs: 2000,
      combo: 4,
      score: 400,
    });

    b.record('banana', 'spell', 'perfect', NOW + 500, 2.0);
    b.saveLevel('yle-starters-u1-1', 3, 620);
    b.saveLevel('yle-starters-u1-2', 3, 500);
    b.addXp(550);
    b.data.frozenDays = ['2026-12-11'];
    b.logSession({
      at: NOW + 500,
      level: 'yle-starters-u1-2',
      result: 'win',
      stars: 3,
      secs: 35,
      answers: 8,
      perfect: 8,
      missed: 0,
      wrong: 0,
      reactMs: 1800,
      combo: 8,
      score: 500,
    });

    const merged = mergeLearnerData(a.data, b.data);
    expect(merged.words.apple?.recognize?.box).toBe(1);
    expect(merged.words.banana?.spell?.box).toBe(1);
    expect(merged.levels['yle-starters-u1-1'].stars).toBe(3);
    expect(merged.levels['yle-starters-u1-1'].best).toBe(620);
    expect(merged.levels['yle-starters-u1-2'].stars).toBe(3);
    expect(merged.xp).toBe(550);
    expect(merged.sessions?.length).toBe(2);
    expect(merged.frozenDays).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('上海初中 6A–9B 全部 8 册分年级课程与中考总复习并存且词条有效', () => {
    const shIds = ['sh-6a', 'sh-6b', 'sh-7a', 'sh-7b', 'sh-8a', 'sh-8b', 'sh-9a', 'sh-9b', 'sh-zhongkao'];
    let totalRefs = 0;
    for (const id of shIds) {
      const course = getCourse(id);
      expect(course.route).toBe('shanghai');
      expect(course.units.length).toBeGreaterThanOrEqual(15);
      expect(course.stages.length).toBe(5);
      for (const u of course.units) {
        expect(u.words.length).toBeGreaterThan(0);
        for (const wid of u.words) {
          const w = wordById(wid);
          expect(w.zh.length).toBeGreaterThan(0);
        }
        if (id !== 'sh-zhongkao') totalRefs += u.words.length;
      }
    }
    expect(totalRefs).toBeGreaterThan(1500);
  });
});

describe('v5.0 Phase 1: 暴击、炸弹/幽灵/召唤师怪与开口施法', () => {
  const level = LEVELS.find((l) => l.mode === 'listen' && l.stage >= 2) ?? LEVELS.find((l) => l.mode === 'listen')!;

  it('快速作答触发暴击（crit=true 且 1.5× 倍率）', () => {
    const { battle } = makeBattle(level, 11);
    const call = runUntilCall(battle);
    battle.tapMonster(call.monsterId);
    const defeat = battle.drainEvents().find((e) => e.type === 'defeat');
    expect(defeat && defeat.type === 'defeat' && defeat.gain.crit).toBe(true);
    expect(defeat && defeat.type === 'defeat' && defeat.gain.critMult).toBe(1.5);
  });

  it('炸弹怪被精准击倒时震退全场并清除诱饵怪，漏掉扣 1.5 颗心', () => {
    const { battle } = makeBattle(level, 12);
    for (let t = 0; t < 20 && battle.monsters.length < 3; t += 0.05) battle.update(0.05);
    const call = runUntilCall(battle);
    const target = battle.monsters.find((m) => m.id === call.monsterId)!;
    target.variant = 'bomb';
    const other = battle.monsters.find((m) => m.id !== target.id)!;
    other.x = 0.4;
    const decoy = battle.monsters.find((m) => m.id !== target.id && m.id !== other.id);
    if (decoy) decoy.decoy = true;
    battle.tapMonster(target.id);
    const evs = battle.drainEvents();
    const blast = evs.find((e) => e.type === 'bombBlast');
    expect(blast).toBeDefined();
    expect(other.x).toBeGreaterThan(0.55);

    // 验证炸弹怪漏掉扣 1.5 心
    const b2 = makeBattle(level, 13).battle;
    b2.hearts = 3;
    runUntilCall(b2);
    const bm = b2.monsters[0];
    bm.variant = 'bomb';
    bm.x = 0.001;
    b2.update(0.1);
    expect(b2.hearts).toBe(1.5);
  });

  it('召唤师怪走到中段自动召唤 1 只快跑干扰怪且只触发一次', () => {
    const { battle } = makeBattle(level, 14);
    runUntilCall(battle);
    const sm = battle.monsters[0];
    sm.variant = 'summoner';
    sm.decoy = false;
    sm.x = 0.57;
    battle.update(0.05);
    const evs = battle.drainEvents();
    const sumEv = evs.find((e) => e.type === 'summon');
    expect(sumEv).toBeDefined();
    expect(sm.summoned).toBe(true);
    battle.update(0.05);
    expect(battle.drainEvents().some((e) => e.type === 'summon')).toBe(false);
  });

  it('开口施法直接击倒当前目标并附带 voiceCast 与暴击加成', () => {
    const { battle } = makeBattle(level, 15);
    const call = runUntilCall(battle);
    expect(battle.voiceCast()).toBe(true);
    const defeat = battle.drainEvents().find((e) => e.type === 'defeat');
    expect(defeat && defeat.type === 'defeat' && defeat.monsterId).toBe(call.monsterId);
    expect(defeat && defeat.type === 'defeat' && defeat.gain.voiceCast).toBe(true);
    expect(defeat && defeat.type === 'defeat' && defeat.gain.crit).toBe(true);
  });
});

describe('v5.0 Phase 2: 60 秒极速配对与词块拼句', () => {
  it('60 秒极速配对：配满 5 对触发清盘时间奖励与狂热连击', () => {
    const engine = new LearningEngine(emptyLearnerData(NOW));
    const sm = new SpeedMatchSession(buildMatchPool(engine), createRng(21));
    expect(sm.board.left.length).toBe(5);
    let cleared = false;
    for (let i = 0; i < 5; i++) {
      const p = sm.board.left[i];
      const res = sm.tryMatch(p.wordId, p.wordId);
      expect(res.matched).toBe(true);
      if (i === 4) {
        cleared = res.boardCleared;
        expect(res.fever).toBe(true);
        expect(res.timeBonus).toBe(3);
      }
    }
    expect(cleared).toBe(true);
    expect(sm.boardsCleared).toBe(1);
    expect(sm.pairsCleared).toBe(5);
    expect(sm.score).toBeGreaterThan(400);
  });

  it('词块拼句：按自然意群切分 4–7 块且打乱后可准确判对', () => {
    const chunks = chunkSentence('I am reading a book about animals in the park.');
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    expect(chunks.length).toBeLessThanOrEqual(7);
    expect(chunks.join(' ')).toBe('I am reading a book about animals in the park.');

    const engine = new LearningEngine(emptyLearnerData(NOW));
    const puzzles = buildSentencePuzzles(engine, createRng(22), 6);
    expect(puzzles.length).toBe(6);
    for (const p of puzzles) {
      expect(p.chunks.length).toBeGreaterThanOrEqual(3);
      expect(p.chunks.length).toBeLessThanOrEqual(7);
      expect(isSentenceSolved(p.chunks, p)).toBe(true);
      expect(isSentenceSolved([...p.chunks].reverse(), p)).toBe(false);
    }
  });
});

describe('v5.0 Phase 3: 可视化城堡建设与多端合并', () => {
  it('城堡建造星计算、升级建造与被动生效正确，且多端合并保留最高等级', () => {
    const engine = new LearningEngine(emptyLearnerData(NOW));
    expect(availableCastleStars(engine)).toBe(5);
    expect(buildingLevel(engine, 'frost')).toBe(0);
    const up = upgradeBuilding(engine, 'frost');
    expect(up.ok).toBe(true);
    expect(up.newLevel).toBe(1);
    expect(availableCastleStars(engine)).toBe(2);
    expect(castlePassives(engine).frost).toBe(true);

    // 余额不足时拒绝升级
    expect(upgradeBuilding(engine, 'beacon').ok).toBe(false);

    // 持久化与多端无损合并
    const parsed = parseLearnerData(engine.serialize());
    expect(parsed?.castle?.frost).toBe(1);
    const remote = emptyLearnerData(NOW);
    remote.castle = { frost: 2, garden: 2 };
    const merged = mergeLearnerData(engine.data, remote);
    expect(merged.castle?.frost).toBe(2);
    expect(merged.castle?.garden).toBe(2);
  });
});

describe('v5.0 Phase 4: 12 遗物 4 大流派羁绊与每周同种子', () => {
  it('12 个遗物覆盖 4 大流派，凑齐 2 件同流派自动激活流派羁绊', () => {
    expect(RELIC_DEFS.length).toBe(12);
    const schools = new Set(RELIC_DEFS.map((r) => r.school));
    expect(schools.size).toBe(4);

    const engine = new LearningEngine(emptyLearnerData(NOW));
    const lvl = buildExpeditionLevel(engine);
    const battle = createBattleSession(lvl, engine, createRng(31), () => NOW);
    const thunderPair = RELIC_DEFS.filter((r) => r.school === 'thunder').slice(0, 2);
    battle.pendingRelics = thunderPair;
    expect(battle.pickRelic(thunderPair[0].id)).toBe(true);
    expect(battle.activeSynergies()).toEqual([]);
    battle.pendingRelics = thunderPair;
    expect(battle.pickRelic(thunderPair[1].id)).toBe(true);
    expect(battle.activeSynergies()).toContain('thunder');
    const ev = battle.drainEvents().find((e) => e.type === 'relicTrigger' && e.text.includes('雷神降世'));
    expect(ev).toBeDefined();
  });

  it('每周同种子确定性生成完全相同的关卡与词序', () => {
    const wk = currentWeekKey(Date.UTC(2026, 11, 17, 13, 0, 0));
    expect(wk).toMatch(/^2026-W\d{2}$/);
    const a = buildWeeklyLevel(wk);
    const b = buildWeeklyLevel(wk);
    expect(a.seed).toBe(weeklySeedFor(wk));
    expect(a.seed).toBe(b.seed);
    expect(a.level.wordIds).toEqual(b.level.wordIds);
    expect(isWeeklyLevelId(a.level.id)).toBe(true);
  });
});

describe('v5.0 Phase 5: 动态心流 AI 导演与阶梯形近干扰项', () => {
  it('心流 AI 导演在连错/低血量时进入 rescue 减速保护，连快全对进入 push 冲刺', () => {
    const dir = new FlowDirector();
    expect(dir.zone).toBe('warmup');
    dir.observe(false, 4, 0.8);
    const r = dir.observe(false, 4, 0.6);
    expect(r.zone).toBe('rescue');
    expect(r.speedMult).toBeLessThan(0.9);
    expect(r.suppressSpecial).toBe(true);

    const dir2 = new FlowDirector();
    for (let i = 0; i < 5; i++) dir2.observe(true, 1.4, 1);
    const p = dir2.snapshot();
    expect(p.zone).toBe('push');
    expect(p.speedMult).toBeGreaterThan(1.1);
    expect(p.boostGold).toBe(true);
  });

  it('阶梯形近干扰项按掌握度分层：初学避形近、高熟冲刺优先拉形近词', () => {
    expect(orthographicSimilarity('quiet', 'quite')).toBeGreaterThan(0.6);
    expect(orthographicSimilarity('apple', 'zebra')).toBeLessThan(0.35);
    expect(distractorTierForBox(0.5)).toBe('gentle');
    expect(distractorTierForBox(2.2)).toBe('balanced');
    expect(distractorTierForBox(4.0)).toBe('lookalike');

    const engine = new LearningEngine(emptyLearnerData(NOW));
    // 让 cat 达到 Box 4 精通状态
    engine.data.words.cat = {
      recognize: { box: 4, seen: 10, perfect: 10, missed: 0, lastSeen: NOW, due: NOW },
    };
    let nearHits = 0;
    const rng = createRng(99);
    for (let i = 0; i < 40; i++) {
      const picked = pickTieredCandidate(['car', 'elephant', 'umbrella'], new Set(['cat']), engine, 'recognize', rng, true);
      if (picked === 'car') nearHits++;
    }
    expect(nearHits).toBeGreaterThan(22);
  });
});

describe('v6.0 全套 12 项升级核心单测', () => {
  it('首字母填空：正确生成首字母掩码例句并兼容含/不含首字母输入', () => {
    const engine = new LearningEngine(emptyLearnerData(NOW));
    const qs = buildFirstLetterQuestions(engine, createRng(61), 8);
    expect(qs.length).toBe(8);
    const q = qs[0];
    expect(q.sentenceMasked).toContain(q.firstLetter + '_');
    expect(checkFirstLetterAnswer(q.answer, q)).toBe(true);
    expect(checkFirstLetterAnswer(q.answer.slice(1), q)).toBe(true);
    expect(checkFirstLetterAnswer('zzzzzz', q)).toBe(false);
  });

  it('考前 N 天冲刺排期：自动拆解每日配额与阶段，且持久化与多端合并无损', () => {
    const engine = new LearningEngine(emptyLearnerData(NOW));
    const plan = createSprintPlan('yle-starters', 0, 1, 5, '期中冲刺', NOW);
    engine.data.sprint = plan;
    const st = sprintStatus(engine, NOW);
    expect(st).not.toBeNull();
    expect(st!.daysLeft).toBe(5);
    expect(st!.todayWords.length).toBeGreaterThan(0);
    const lvl = buildSprintTodayLevel(st!);
    expect(lvl.wordIds.length).toBe(st!.todayWords.length);

    const parsed = parseLearnerData(engine.serialize());
    expect(parsed?.sprint?.title).toBe('期中冲刺');
    const merged = mergeLearnerData(emptyLearnerData(NOW), engine.data);
    expect(merged.sprint?.courseId).toBe('yle-starters');
  });

  it('护眼磨耳朵歌单 & 3 分钟速通局均可对新用户无报错生成', () => {
    const engine = new LearningEngine(emptyLearnerData(NOW));
    const tracks = buildAudioRadioPlaylist(engine, NOW, createRng(62), 15);
    expect(tracks.length).toBeGreaterThanOrEqual(10);
    const q3 = buildQuick3MinLevel(engine, NOW);
    expect(q3.monsters).toBe(8);
    expect(q3.wordIds.length).toBeGreaterThanOrEqual(8);
  });

  it('周末世界 Boss、城堡主题皮肤、双宠助战与拍照 OCR 词表提取正常', () => {
    const wb = buildWorldBossLevel(NOW);
    expect(isWorldBossLevelId(wb.level.id)).toBe(true);
    expect(wb.boss.id).toBe(worldBossForWeek(wb.week).id);
    expect(calcWorldBossDamage(1200, 10)).toBe(450);

    const engine = new LearningEngine(emptyLearnerData(NOW));
    expect(CASTLE_SKINS.length).toBe(5);
    expect(isCastleSkinUnlocked(engine, CASTLE_SKINS[0])).toBe(true);
    expect(activeCastleSkin(engine).id).toBe('classic');

    engine.data.pet = { kind: 0, at: NOW };
    for (let i = 0; i < 32; i++) {
      engine.data.words[`w${i}`] = { recognize: { box: 3, seen: 5, perfect: 5, missed: 0, lastSeen: NOW, due: NOW } };
    }
    expect(canAdoptSecondPet(engine)).toBe(true);
    engine.data.secondPet = { kind: 1, at: NOW };
    expect(secondPetState(engine)?.kind).toBe(1);
    const perk = combinedPetPerk(engine);
    expect(perk.bonusShield).toBeGreaterThanOrEqual(1);

    const ocrWords = extractEnglishWordsFromOcr('Unit 1 Word List: apple, banana 123 hospital! museum??');
    expect(ocrWords).toContain('apple');
    expect(ocrWords).toContain('hospital');
    expect(ocrWords).not.toContain('unit');

    // 粘贴词表支持一行多条带编号英汉词单
    const inlineList = parseCustomWordList('1. apple 苹果 2. banana 香蕉 3. museum 博物馆');
    expect(inlineList.map((x) => x.word)).toEqual(['apple', 'banana', 'museum']);
    expect(inlineList[1].zh).toBe('香蕉');
  });

  it('肉鸽词族连携技：连续击倒同词族单词触发 familyResonance 震退加分', () => {
    const lvl = LEVELS.find((l) => l.mode === 'listen')!;
    const { battle } = makeBattle(lvl, 63);
    for (let t = 0; t < 20 && battle.monsters.length < 3; t += 0.05) battle.update(0.05);
    const c1 = runUntilCall(battle);
    const m1 = battle.monsters.find((m) => m.id === c1.monsterId)!;
    m1.wordId = 'happy';
    c1.wordId = 'happy';
    battle.tapMonster(m1.id);
    battle.drainEvents();

    const c2 = runUntilCall(battle);
    const m2 = battle.monsters.find((m) => m.id === c2.monsterId)!;
    m2.wordId = 'happiness';
    c2.wordId = 'happiness';
    battle.tapMonster(m2.id);
    const evs = battle.drainEvents();
    const res = evs.find((e) => e.type === 'familyResonance');
    expect(res).toBeDefined();
    expect(res && res.type === 'familyResonance' && res.bonus).toBe(120);
  });
});
