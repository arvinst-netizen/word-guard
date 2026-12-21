import {
  maxSpellWrongs,
  nextBlankIndex,
  type LevelDef,
  type LevelMode,
} from '../content/levels';
import { wordFamily } from '../content/word-families';
import type { Outcome, Skill } from '../learning/engine';
import { pickWeighted, shuffle, type Rng } from '../rng';
import { FlowDirector, type FlowZone } from './director';

export type MonsterVariant = 'normal' | 'fast' | 'big' | 'gold' | 'bomb' | 'ghost' | 'summoner';
export type StartSkill = 'freeze' | 'reveal' | 'heart';
export type RelicSchool = 'thunder' | 'frost' | 'holy' | 'arcane';

export type RelicId =
  | 'lightning'
  | 'overdrive'
  | 'thunderhammer'
  | 'mire'
  | 'permafrost'
  | 'icearmor'
  | 'shield'
  | 'heal'
  | 'sanctuary'
  | 'lens'
  | 'frenzy'
  | 'hourglass';

export interface RelicDef {
  id: RelicId;
  school: RelicSchool;
  name: string;
  desc: string;
}

export interface SynergyDef {
  school: RelicSchool;
  name: string;
  need: number;
  desc: string;
}

export const SCHOOL_LABELS: Record<RelicSchool, string> = {
  thunder: '⚡ 雷霆流',
  frost: '❄️ 极寒流',
  holy: '☀️ 圣光流',
  arcane: '🔮 奥术流',
};

export const SYNERGY_DEFS: readonly SynergyDef[] = [
  { school: 'thunder', name: '⚡ 雷神降世', need: 2, desc: '每次暴击额外 +50 分' },
  { school: 'frost', name: '❄️ 绝对零度', need: 2, desc: '全场小怪速度额外 -15%' },
  { school: 'holy', name: '☀️ 圣光庇护', need: 2, desc: '圣光护盾格挡/回血时 +60 分并 +1 能量' },
  { school: 'arcane', name: '🔮 奥术涌流', need: 2, desc: '本局所有得分额外 ×1.25' },
];

export const RELIC_DEFS: readonly RelicDef[] = [
  { id: 'lightning', school: 'thunder', name: '⚡ 连锁闪电', desc: '每 3 连击自动劈走场上 1 只诱饵怪并 +30 分' },
  { id: 'overdrive', school: 'thunder', name: '💥 超载暴击', desc: '暴击判定放宽至 2.4 秒内，暴击倍率升至 ×1.8' },
  { id: 'thunderhammer', school: 'thunder', name: '🔨 雷神之锤', desc: '每次暴击震退全场小怪，争取更多反应时间' },
  { id: 'mire', school: 'frost', name: '❄️ 寒冰泥沼', desc: '全场小怪前进速度永久降低 22%' },
  { id: 'permafrost', school: 'frost', name: '🧊 极寒领域', desc: '冰冻技能持续时间额外 +3 秒' },
  { id: 'icearmor', school: 'frost', name: '💠 冰晶护甲', desc: '每击败 5 只小怪自动补充 1 面护盾（最多 2 面）' },
  { id: 'shield', school: 'holy', name: '🛡️ 圣光护盾', desc: '立刻获得 +1 面城堡护盾抵挡失误' },
  { id: 'heal', school: 'holy', name: '❤️ 生命泉水', desc: '立刻恢复 +1 颗城堡红心（不超过上限）' },
  { id: 'sanctuary', school: 'holy', name: '🌟 圣愈回响', desc: '每达 8 连击自动恢复 +0.5 颗红心并 +80 分' },
  { id: 'lens', school: 'arcane', name: '🔍 洞察透镜', desc: '本局后续所有得分额外 +20%' },
  { id: 'frenzy', school: 'arcane', name: '🔥 战意充能', desc: '立刻充满技能能量，且冰冻技能多 +2 秒' },
  { id: 'hourglass', school: 'arcane', name: '⏳ 时空沙漏', desc: '每次精准答对额外 +1 能量，且全分 +15%' },
];

export interface MonsterState {
  id: number;
  lane: number;
  x: number;
  speed: number;
  wordId: string;
  kind: number;
  variant?: MonsterVariant;
  armored?: boolean;
  mist?: boolean;
  retry?: boolean;
  decoy?: boolean;
  summoned?: boolean;
}

export interface SpellTile {
  ch: string;
  used: boolean;
}

export interface ActiveCall {
  monsterId: number;
  wordId: string;
  wrongs: number;
  hinted: boolean;
  revealed?: boolean;
  tiles: SpellTile[];
  progress: number;
  blank: boolean[];
  maxWrongs: number;
  startedAt: number;
  retry: boolean;
}

export interface BattleAnswer {
  wordId: string;
  outcome: Outcome;
  retry?: boolean;
}

export interface DefeatGain {
  points: number;
  combo: number;
  fast: boolean;
  bonus?: number;
  crit?: boolean;
  critMult?: number;
  voiceCast?: boolean;
}

export type BattleEvent =
  | { type: 'spawn'; monster: MonsterState }
  | { type: 'call'; monsterId: number; wordId: string }
  | { type: 'defeat'; monsterId: number; wordId: string; outcome: Outcome; gain: DefeatGain }
  | { type: 'armorBreak'; monsterId: number; wordId: string; gain: DefeatGain }
  | { type: 'bombBlast'; monsterId: number; knocked: number; clearedDecoyId?: number }
  | { type: 'summon'; summonerId: number; monster: MonsterState }
  | { type: 'familyResonance'; words: [string, string]; bonus: number; knocked: number }
  | { type: 'finalWave' }
  | { type: 'bossMist'; monsterId: number }
  | { type: 'mistClear'; monsterId: number }
  | { type: 'bossAffix'; affix: 'split' | 'phantom' }
  | { type: 'scoreBoost'; seconds: number }
  | { type: 'relicOffer'; wave: number; choices: RelicDef[] }
  | { type: 'relicTrigger'; relic: RelicId; text: string }
  | {
      type: 'wrongTap';
      monsterId: number;
      tappedWordId: string;
      targetId: number;
      wordId: string;
      hearts: number;
      shielded?: boolean;
    }
  | { type: 'spellLetter'; tileIndex: number; progress: number }
  | { type: 'spellWrong'; tileIndex: number; left: number }
  | {
      type: 'spellFail';
      monsterId: number;
      wordId: string;
      hearts: number;
      shielded?: boolean;
    }
  | { type: 'hint'; monsterId: number; tileIndex?: number }
  | {
      type: 'leak';
      monsterId: number;
      wordId: string;
      wasTarget: boolean;
      hearts: number;
      shielded?: boolean;
    }
  | { type: 'flee'; monsterId: number }
  | { type: 'freeze'; seconds: number }
  | { type: 'reveal'; monsterId: number; tileIndex?: number; filled?: number }
  | { type: 'enrage' }
  | { type: 'end'; result: 'win' | 'lose' };

export interface BattleDeps {
  rng: Rng;
  pickWord: (onScreen: Set<string>, recent: string[]) => string | null;
  canSpawn?: (wordId: string, onScreen: Set<string>) => boolean;
  onAnswer: (wordId: string, skill: Skill, outcome: Outcome, reactSec?: number) => void;
  shield?: number;
  startEnergy?: number;
  freezeBonus?: number;
  scoreBoost?: boolean;
  extraSpellChance?: number;
  towers?: { frost: boolean; beacon: boolean; crystal: boolean };
}

export interface BattleSummary {
  battle: number;
  hearts: number;
  flawless: number;
  total: number;
  bestCombo: number;
  defeated: number;
}

interface RetryEntry {
  wordId: string;
  kind: number;
  at: number;
  minAt: number;
}

export const WRONG_COST = 0.5;
export const RULES = { retryWrongCost: 0.5, minChoices: 3 };
export const TAP_STUN = 1.6;
export const SPELL_STUN = 2.4;

export const SCORING = {
  perfect: 100,
  recovered: 50,
  fast: 50,
  comboStep: 10,
  comboCap: 10,
  heart: 100,
  flawless: 300,
};

export const BOSS_ENRAGE_SPEED = 1.3;

export const PACE = {
  min: 0.78,
  max: 1.24,
  up: 0.06,
  down: 0.1,
  window: 4,
};

export const VARIANTS: Record<MonsterVariant, { speed: number; bonus: number }> = {
  normal: { speed: 1, bonus: 0 },
  fast: { speed: 1.32, bonus: 40 },
  big: { speed: 0.8, bonus: 0 },
  gold: { speed: 1.1, bonus: 200 },
  bomb: { speed: 0.92, bonus: 100 },
  ghost: { speed: 1.06, bonus: 120 },
  summoner: { speed: 0.76, bonus: 140 },
};

const CALL_DELAY = 0.5;
const DANGER_X = 0.3;
const DECOY_FLEE_X = 0.14;

export class Battle {
  level: LevelDef;
  deps: BattleDeps;
  mode: LevelMode;
  time = 0;
  hearts = 3;
  monsters: MonsterState[] = [];
  call: ActiveCall | null = null;
  spawned = 0;
  result: 'win' | 'lose' | null = null;
  answers: BattleAnswer[] = [];
  stunUntil = 0;
  reactions: number[] = [];
  wrongTaps = 0;
  score = 0;
  combo = 0;
  bestCombo = 0;
  energy = 0;
  startSkill: StartSkill = 'freeze';
  private bonusHearts = 0;
  freezeUntil = 0;
  shield = 0;
  enraged = false;
  finalWave = false;
  scoreBoostUntil = 0;
  relics: RelicId[] = [];
  pendingRelics: RelicDef[] | null = null;
  private nextRelicAt = 6;
  private extraFreeze = 0;
  private beaconMistTimer = 0;
  pace = 1;
  private director = new FlowDirector();
  private form: number[] = [];
  private nextId = 1;
  private nextSpawnAt = 1;
  private nextCallAt = 0;
  private recent: string[] = [];
  private lastCleanWordId: string | null = null;
  private events: BattleEvent[] = [];
  private retries: RetryEntry[] = [];
  private decoyDry = false;

  constructor(level: LevelDef, deps: BattleDeps) {
    this.level = level;
    this.deps = deps;
    this.mode = level.mode;
    this.hearts = level.hearts ?? 3;
    this.shield = deps.shield ?? 0;
    this.energy = Math.min(5, deps.startEnergy ?? 0);
  }

  get flowZone(): FlowZone {
    return this.director.zone;
  }

  get frozen(): boolean {
    return this.time < this.freezeUntil;
  }

  get scoreBoosted(): boolean {
    return this.time < this.scoreBoostUntil;
  }

  selectSkill(skill: StartSkill): void {
    if (this.time > 0 || this.answers.length > 0) return;
    this.startSkill = skill;
    this.bonusHearts = skill === 'heart' ? 1 : 0;
    this.hearts = this.maxHearts;
  }

  get skillReady(): boolean {
    if (this.result || this.startSkill === 'heart' || this.energy < 5) return false;
    if (this.startSkill === 'reveal') return this.call !== null;
    return true;
  }

  useSkill(): void {
    if (!this.skillReady) return;
    this.energy = 0;
    if (this.deps.scoreBoost) {
      this.scoreBoostUntil = this.time + 8;
      this.events.push({ type: 'scoreBoost', seconds: 8 });
    }
    if (this.startSkill === 'reveal') {
      const c = this.call!;
      c.revealed = true;
      if (this.mode === 'spell') {
        let filled = 0;
        for (let k = 0; k < 2 && c.progress < c.wordId.length; k++) {
          const idx = this.nextTileIndex();
          if (idx < 0) break;
          c.tiles[idx].used = true;
          c.progress = nextBlankIndex(c.blank, c.progress + 1);
          filled++;
        }
        this.events.push({ type: 'reveal', monsterId: c.monsterId, filled });
        if (c.progress >= c.wordId.length) {
          const m = this.monsters.find((x) => x.id === c.monsterId);
          if (m) this.resolveHit(m);
        }
        return;
      }
      this.events.push({
        type: 'reveal',
        monsterId: c.monsterId,
      });
      return;
    }
    const seconds = 6 + (this.deps.freezeBonus ?? 0) + this.extraFreeze;
    this.freezeUntil = this.time + seconds;
    this.events.push({ type: 'freeze', seconds });
  }

  activeSynergies(): RelicSchool[] {
    const counts: Record<RelicSchool, number> = { thunder: 0, frost: 0, holy: 0, arcane: 0 };
    for (const rid of this.relics) {
      const def = RELIC_DEFS.find((r) => r.id === rid);
      if (def) counts[def.school] += 1;
    }
    return (Object.keys(counts) as RelicSchool[]).filter((s) => counts[s] >= 2);
  }

  schoolCount(school: RelicSchool): number {
    return this.relics.filter((rid) => RELIC_DEFS.find((r) => r.id === rid)?.school === school).length;
  }

  pickRelic(id: RelicId): boolean {
    if (!this.pendingRelics || !this.pendingRelics.some((r) => r.id === id)) return false;
    const prevSyn = new Set(this.activeSynergies());
    this.pendingRelics = null;
    this.relics.push(id);
    if (id === 'shield') {
      this.shield += 1;
    } else if (id === 'heal') {
      this.hearts = Math.min(this.maxHearts, this.hearts + 1);
      if (this.activeSynergies().includes('holy')) {
        this.score += 60;
        this.energy = Math.min(5, this.energy + 1);
      }
    } else if (id === 'frenzy') {
      this.energy = 5;
      this.extraFreeze += 2;
    } else if (id === 'permafrost') {
      this.extraFreeze += 3;
    }
    const def = RELIC_DEFS.find((r) => r.id === id);
    const newly = this.activeSynergies().find((s) => !prevSyn.has(s));
    const synDef = newly ? SYNERGY_DEFS.find((x) => x.school === newly) : undefined;
    const text = synDef ? `${def?.name ?? id} · 激活羁绊【${synDef.name}】！` : (def?.name ?? id);
    this.events.push({ type: 'relicTrigger', relic: id, text });
    return true;
  }

  get bossHp(): number {
    return this.level.boss
      ? Math.max(0, this.level.monsters - this.answers.filter((a) => a.outcome !== 'missed').length)
      : 0;
  }

  private loseHearts(amount: number): boolean {
    if (this.shield > 0) {
      --this.shield;
      if (this.activeSynergies().includes('holy')) {
        this.score += 60;
        this.energy = Math.min(5, this.energy + 1);
      }
      return true;
    }
    this.hearts = Math.max(0, this.hearts - amount);
    return false;
  }

  get maxHearts(): number {
    return (this.level.hearts ?? 3) + this.bonusHearts;
  }

  get skill(): Skill {
    return this.mode === 'spell' ? 'spell' : 'recognize';
  }

  get stunned(): boolean {
    return this.time < this.stunUntil;
  }

  get minChoices(): number {
    return Math.max(2, Math.min(RULES.minChoices, this.level.maxOnScreen));
  }

  get pendingRetries(): number {
    return this.retries.length;
  }

  get timeLeft(): number | null {
    return this.level.timeLimitSec ? Math.max(0, this.level.timeLimitSec - this.time) : null;
  }

  get accuracy(): number {
    const firstTries = this.answers.filter((a) => !a.retry);
    if (firstTries.length === 0) return 0;
    return firstTries.filter((a) => a.outcome === 'perfect').length / firstTries.length;
  }

  get stars(): number {
    if (this.result !== 'win') return 0;
    const acc = this.accuracy;
    const [t1, t2] = this.mode === 'spell' ? [0.3, 0.6] : [0.6, 0.85];
    return 1 + +(acc >= t1) + +(acc >= t2 && this.hearts >= 2);
  }

  get summary(): BattleSummary {
    const won = this.result === 'win';
    const firstTries = this.answers.filter((a) => !a.retry);
    const hearts = won ? Math.round(this.hearts * 2) * (SCORING.heart / 2) : 0;
    const flawless =
      won && firstTries.length > 0 && firstTries.every((a) => a.outcome === 'perfect')
        ? SCORING.flawless
        : 0;
    return {
      battle: this.score,
      hearts,
      flawless,
      total: this.score + hearts + flawless,
      bestCombo: this.bestCombo,
      defeated: this.answers.filter((a) => a.outcome !== 'missed').length,
    };
  }

  drainEvents(): BattleEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  update(dt: number): void {
    if (this.result || this.pendingRelics) return;
    dt = Math.min(dt, 0.1);
    this.time += dt;

    // 驱雾灯塔：金卡 >= 30 时，Boss 冰雾 3 秒后自动驱散
    if (this.deps.towers?.beacon) {
      const misted = this.monsters.find((m) => m.mist);
      if (misted) {
        this.beaconMistTimer += dt;
        if (this.beaconMistTimer >= 3) {
          this.beaconMistTimer = 0;
          this.clearMist(misted.id);
        }
      } else {
        this.beaconMistTimer = 0;
      }
    }

    if (this.level.timeLimitSec) {
      // 挑战赛随时间平滑提速（最高 1.45×），增加冲分爽感
      const ramp = 1 + Math.min(0.35, (this.time / this.level.timeLimitSec) * 0.35);
      this.pace = Math.max(this.pace, Math.min(1.45, ramp));
      if (this.time >= this.level.timeLimitSec) {
        for (const m of [...this.monsters]) this.flee(m);
        this.finish('win');
        return;
      }
    }

    if (!this.frozen) {
      const frostMult = this.deps.towers?.frost ? 0.88 : 1;
      const mireMult = this.relics.includes('mire') ? 0.78 : 1;
      const frostSynMult = this.activeSynergies().includes('frost') ? 0.85 : 1;
      const spdMult = frostMult * mireMult * frostSynMult;
      for (const m of this.monsters) {
        // 幽灵怪带轻微相位漂移速度波动
        const ghostPulse = m.variant === 'ghost' ? 1 + Math.sin(this.time * 4 + m.id) * 0.16 : 1;
        m.x -= m.speed * spdMult * ghostPulse * dt;
      }

      // 召唤师怪：走到中段 (x <= 0.58) 召唤 1 只快跑干扰怪（每只限 1 次）
      for (const m of [...this.monsters]) {
        if (
          m.variant === 'summoner' &&
          !m.summoned &&
          !m.decoy &&
          m.x <= 0.58 &&
          m.x > 0.2 &&
          this.mode !== 'spell'
        ) {
          m.summoned = true;
          if (this.monsters.length < this.level.maxOnScreen + 1) {
            const onScreen = new Set(this.monsters.map((x) => x.wordId));
            const extraWord = this.deps.pickWord(onScreen, this.recent);
            if (extraWord) {
              const adj = [m.lane + 1, m.lane - 1, 0, 1, 2, 3].find((l) => l >= 0 && l < 4 && l !== m.lane) ?? 0;
              const minion: MonsterState = {
                id: this.nextId++,
                lane: adj,
                x: Math.min(0.95, m.x + 0.12),
                speed: this.baseSpeed('fast') * 0.92,
                wordId: extraWord,
                kind: Math.floor(this.deps.rng() * 4),
                variant: 'fast',
                decoy: true,
              };
              this.monsters.push(minion);
              this.events.push({ type: 'spawn', monster: { ...minion } });
              this.events.push({ type: 'summon', summonerId: m.id, monster: { ...minion } });
            }
          }
        }
      }
    }

    for (const m of this.monsters.filter((m) => m.decoy && m.x <= DECOY_FLEE_X)) {
      this.flee(m);
    }

    for (const m of this.monsters.filter((m) => m.x <= 0)) {
      this.leak(m);
      if (this.result) return;
    }

    this.trySpawn();
    this.tryCall();

    if (
      this.spawned >= this.level.monsters &&
      this.retries.length === 0 &&
      this.monsters.every((m) => m.decoy)
    ) {
      for (const m of [...this.monsters]) this.flee(m);
      this.finish('win');
    }
  }

  private flee(m: MonsterState): void {
    this.removeMonster(m.id);
    this.events.push({ type: 'flee', monsterId: m.id });
  }

  clearMist(monsterId: number): boolean {
    const m = this.monsters.find((x) => x.id === monsterId);
    if (!m || !m.mist) return false;
    m.mist = false;
    this.events.push({ type: 'mistClear', monsterId });
    return true;
  }

  tapMonster(monsterId: number): void {
    if (this.result || this.mode === 'spell') return;
    const m = this.monsters.find((x) => x.id === monsterId);
    if (!m) return;
    if (m.mist) {
      this.clearMist(monsterId);
      return;
    }
    if (!this.call || this.stunned) return;
    if (m.wordId === this.call.wordId) {
      this.resolveHit(m);
      return;
    }
    const call = this.call;
    this.wrongTaps += 1;
    const shielded = this.failCall(TAP_STUN);
    this.events.push({
      type: 'wrongTap',
      monsterId,
      tappedWordId: m.wordId,
      targetId: call.monsterId,
      wordId: call.wordId,
      hearts: this.hearts,
      ...(shielded ? { shielded } : {}),
    });
    if (this.hearts <= 0) this.finish('lose');
  }

  tapTile(tileIndex: number): void {
    if (this.result || this.mode !== 'spell' || !this.call || this.stunned) return;
    const call = this.call;
    const tile = call.tiles[tileIndex];
    if (!tile || tile.used) return;
    const expected = call.wordId[call.progress];
    if (tile.ch === expected) {
      tile.used = true;
      call.progress = nextBlankIndex(call.blank, call.progress + 1);
      this.events.push({ type: 'spellLetter', tileIndex, progress: call.progress });
      if (call.progress >= call.wordId.length) {
        const m = this.monsters.find((x) => x.id === call.monsterId);
        if (m) this.resolveHit(m);
      }
    } else {
      call.wrongs += 1;
      this.wrongTaps += 1;
      this.combo = 0;
      this.events.push({
        type: 'spellWrong',
        tileIndex,
        left: Math.max(0, call.maxWrongs - call.wrongs),
      });
      if (call.wrongs >= call.maxWrongs) {
        const shielded = this.failCall(SPELL_STUN);
        this.events.push({
          type: 'spellFail',
          monsterId: call.monsterId,
          wordId: call.wordId,
          hearts: this.hearts,
          ...(shielded ? { shielded } : {}),
        });
        if (this.hearts <= 0) this.finish('lose');
      }
    }
  }

  get canHint(): boolean {
    const c = this.call;
    return !!c && !this.result && this.mode === 'spell' && !this.stunned && c.wrongs < c.maxWrongs - 1;
  }

  hint(): void {
    const c = this.call;
    if (!c || !this.canHint) return;
    c.hinted = true;
    c.wrongs += 1;
    this.combo = 0;
    const idx = this.nextTileIndex();
    this.events.push({
      type: 'hint',
      monsterId: c.monsterId,
      tileIndex: idx >= 0 ? idx : undefined,
    });
  }

  nextTileIndex(): number {
    const c = this.call;
    if (!c) return -1;
    const ch = c.wordId[c.progress];
    return c.tiles.findIndex((t) => !t.used && t.ch === ch);
  }

  private failCall(stunSeconds: number): boolean {
    const c = this.call!;
    const m = this.monsters.find((x) => x.id === c.monsterId);
    this.combo = 0;
    const shielded = this.loseHearts(c.retry ? RULES.retryWrongCost : WRONG_COST);
    this.answers.push({ wordId: c.wordId, outcome: 'missed', retry: c.retry || undefined });
    this.deps.onAnswer(c.wordId, this.skill, 'missed');
    if (m) {
      this.removeMonster(m.id);
      this.retries.push({
        wordId: c.wordId,
        kind: m.kind,
        at: this.time + Math.max(6, stunSeconds + 1),
        minAt: this.time + stunSeconds + 1,
      });
    }
    this.call = null;
    this.adapt(-1, 5);
    this.stunUntil = this.time + stunSeconds;
    this.nextCallAt = this.time + stunSeconds + 0.3;
    return shielded;
  }

  /** 开口施法：玩家直接读出当前目标英文单词命中 */
  voiceCast(): boolean {
    if (this.result || !this.call || this.stunned) return false;
    const m = this.monsters.find((x) => x.id === this.call!.monsterId);
    if (!m) return false;
    if (m.mist) this.clearMist(m.id);
    if (this.mode === 'spell') {
      for (const t of this.call.tiles) t.used = true;
      this.call.progress = this.call.wordId.length;
    }
    this.resolveHit(m, true);
    return true;
  }

  private resolveHit(m: MonsterState, voiceCast = false): void {
    const c = this.call!;
    const clean = c.wrongs === 0 && !c.hinted;
    const elapsed = this.time - c.startedAt;
    const synergies = this.activeSynergies();
    const mult =
      (this.finalWave ? 1.5 : 1) *
      (this.scoreBoosted ? 1.5 : 1) *
      (this.relics.includes('lens') ? 1.2 : 1) *
      (this.relics.includes('hourglass') ? 1.15 : 1) *
      (synergies.includes('arcane') ? 1.25 : 1) *
      (voiceCast ? 1.3 : 1);

    // 精英护盾怪：首次命中震碎护盾并击退，保留到后续再次击破
    if (m.armored && this.mode !== 'spell') {
      m.armored = false;
      m.x = Math.max(m.x, Math.min(0.98, m.x + 0.22));
      this.call = null;
      this.nextCallAt = this.time + CALL_DELAY;
      this.combo = clean ? this.combo + 1 : 0;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      if (clean) this.energy = Math.min(5, this.energy + 1);
      const crit = clean && (voiceCast || elapsed <= 1.65 || (this.combo > 0 && this.combo % 5 === 0));
      const points = Math.round(50 * mult * (crit ? 1.5 : 1));
      this.score += points;
      this.events.push({
        type: 'armorBreak',
        monsterId: m.id,
        wordId: m.wordId,
        gain: {
          points,
          combo: this.combo,
          fast: elapsed <= 3,
          ...(crit ? { crit: true, critMult: 1.5 } : {}),
          ...(voiceCast ? { voiceCast: true } : {}),
        },
      });
      return;
    }

    const outcome: Outcome = clean && !c.retry ? 'perfect' : 'recovered';
    this.reactions.push(elapsed);
    this.removeMonster(m.id);
    this.call = null;
    this.nextCallAt = this.time + CALL_DELAY;
    this.answers.push({ wordId: m.wordId, outcome, retry: c.retry || undefined });
    this.deps.onAnswer(m.wordId, this.skill, outcome, elapsed);

    this.combo = clean ? this.combo + 1 : 0;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (clean) {
      const crystalExtra = this.deps.towers?.crystal && this.combo > 0 && this.combo % 5 === 0 ? 1 : 0;
      const hourglassExtra = this.relics.includes('hourglass') ? 1 : 0;
      this.energy = Math.min(5, this.energy + 1 + crystalExtra + hourglassExtra);
    }

    const fast = clean && this.mode !== 'spell' && elapsed <= 3;
    const critWindow = this.relics.includes('overdrive') ? 2.4 : 1.65;
    const crit =
      clean &&
      (voiceCast ||
        (this.mode !== 'spell' ? elapsed <= critWindow : elapsed <= 5.5) ||
        (this.combo > 0 && this.combo % 5 === 0));
    const critMult = crit ? (this.relics.includes('overdrive') ? 1.8 : 1.5) : 1;
    const base = outcome === 'perfect' ? SCORING.perfect : SCORING.recovered;
    const rawCombo = clean
      ? Math.min(Math.max(0, this.combo - 1), SCORING.comboCap) * SCORING.comboStep
      : 0;
    const comboPts = this.deps.towers?.crystal ? Math.round(rawCombo * 1.2) : rawCombo;
    const beaconBonus = clean && this.deps.towers?.beacon ? 10 : 0;
    const interruptSummonBonus = m.variant === 'summoner' && !m.summoned && outcome === 'perfect' ? 60 : 0;
    const thunderSynBonus = crit && synergies.includes('thunder') ? 50 : 0;
    const bonus = (outcome === 'perfect' ? VARIANTS[m.variant ?? 'normal'].bonus : 0) + interruptSummonBonus;
    const points =
      Math.round((base + comboPts + (fast ? SCORING.fast : 0) + bonus + beaconBonus) * mult * critMult) +
      thunderSynBonus;
    this.score += points;

    // 雷神之锤：每次暴击震退全场小怪
    if (crit && this.relics.includes('thunderhammer') && this.monsters.length > 0) {
      for (const other of this.monsters) other.x = Math.min(0.98, other.x + 0.08);
    }

    // 冰晶护甲：每击败 5 只小怪自动补充 1 面护盾（上限 2）
    const defeatedTotal = this.answers.filter((a) => a.outcome !== 'missed').length;
    if (this.relics.includes('icearmor') && defeatedTotal > 0 && defeatedTotal % 5 === 0 && this.shield < 2) {
      this.shield += 1;
      this.events.push({ type: 'relicTrigger', relic: 'icearmor', text: '💠 冰晶护甲凝结 +1 护盾' });
    }

    // 圣愈回响：每达 8 连击回复 +0.5 颗红心并 +80 分
    if (clean && this.combo > 0 && this.combo % 8 === 0 && this.relics.includes('sanctuary')) {
      this.hearts = Math.min(this.maxHearts, this.hearts + 0.5);
      this.score += 80;
      this.events.push({ type: 'relicTrigger', relic: 'sanctuary', text: '🌟 圣愈回响 +0.5 心 +80 分' });
    }

    // 词族连携技：连续干净击倒同词族词（或同首3字母词根）触发共振清屏击退
    if (clean && this.lastCleanWordId && this.lastCleanWordId !== m.wordId) {
      const prev = this.lastCleanWordId;
      const inFam = wordFamily(prev).some((w) => w.id === m.wordId);
      const sameRoot =
        prev.length >= 4 &&
        m.wordId.length >= 4 &&
        prev.slice(0, 4).toLowerCase() === m.wordId.slice(0, 4).toLowerCase();
      if (inFam || sameRoot) {
        let knocked = 0;
        for (const other of this.monsters) {
          other.x = Math.min(0.98, other.x + 0.16);
          knocked++;
        }
        const decoy = this.monsters.find((x) => x.decoy);
        if (decoy) this.flee(decoy);
        this.score += 120;
        this.events.push({ type: 'familyResonance', words: [prev, m.wordId], bonus: 120, knocked });
      }
    }
    this.lastCleanWordId = clean ? m.wordId : null;

    // 炸弹怪被精准击倒时触发范围爆破：震退全场小怪并清掉 1 只诱饵怪
    if (m.variant === 'bomb' && clean) {
      let knocked = 0;
      for (const other of this.monsters) {
        other.x = Math.min(0.98, other.x + 0.18);
        knocked++;
      }
      let clearedDecoyId: number | undefined;
      const decoy = this.monsters.find((x) => x.decoy);
      if (decoy) {
        clearedDecoyId = decoy.id;
        this.flee(decoy);
      }
      this.events.push({
        type: 'bombBlast',
        monsterId: m.id,
        knocked,
        ...(clearedDecoyId !== undefined ? { clearedDecoyId } : {}),
      });
    }

    // 连锁闪电遗物：每 3 连击自动劈走场上 1 只诱饵怪
    if (clean && this.combo > 0 && this.combo % 3 === 0 && this.relics.includes('lightning')) {
      const decoy = this.monsters.find((x) => x.decoy);
      if (decoy) {
        this.flee(decoy);
        this.score += 30;
        this.events.push({ type: 'relicTrigger', relic: 'lightning', text: '⚡ 连锁闪电劈走诱饵怪 +30' });
      }
    }

    this.adapt(+(outcome === 'perfect' && (this.mode === 'spell' ? elapsed <= 12 : elapsed <= 3)), elapsed);

    this.events.push({
      type: 'defeat',
      monsterId: m.id,
      wordId: m.wordId,
      outcome,
      gain: {
        points,
        combo: this.combo,
        fast,
        ...(bonus ? { bonus } : {}),
        ...(crit ? { crit: true, critMult } : {}),
        ...(voiceCast ? { voiceCast: true } : {}),
      },
    });

    if (this.level.boss && !this.enraged && this.bossHp > 0 && this.bossHp <= this.level.monsters / 2) {
      this.enraged = true;
      this.events.push({ type: 'enrage' });
      const affix =
        this.level.bossAffix ??
        (['mist', 'split', 'phantom'][(this.level.unit ?? 0) % 3] as 'mist' | 'split' | 'phantom');
      if (affix === 'mist') {
        const mistTarget = this.monsters.find((x) => !x.decoy && !x.mist);
        if (mistTarget) {
          mistTarget.mist = true;
          this.events.push({ type: 'bossMist', monsterId: mistTarget.id });
        }
      } else if (affix === 'split' || affix === 'phantom') {
        const onScreen = new Set(this.monsters.map((x) => x.wordId));
        const extraWord = this.deps.pickWord(onScreen, this.recent);
        if (extraWord) {
          const usedLanes = new Set(this.monsters.map((x) => x.lane));
          const lane = [0, 1, 2, 3].find((l) => !usedLanes.has(l)) ?? 0;
          const extra: MonsterState = {
            id: this.nextId++,
            lane,
            x: 0.94,
            speed: (1 / this.level.crossSeconds) * (affix === 'split' ? 1.25 : 1.05),
            wordId: extraWord,
            kind: Math.floor(this.deps.rng() * 4),
            variant: affix === 'split' ? 'fast' : 'normal',
            decoy: true,
          };
          this.monsters.push(extra);
          this.events.push({ type: 'spawn', monster: { ...extra } });
          this.events.push({ type: 'bossAffix', affix });
        }
      }
    }

    // 轻肉鸽远征模式：每击败 6 只小怪弹出 3 选 1 战术祝福
    if (this.level.expedition) {
      const defeatedCount = this.answers.filter((a) => a.outcome !== 'missed').length;
      if (defeatedCount >= this.nextRelicAt && defeatedCount < this.level.monsters) {
        this.nextRelicAt += 6;
        const pool = RELIC_DEFS.filter((r) => r.id === 'shield' || r.id === 'heal' || !this.relics.includes(r.id));
        const choices = shuffle([...(pool.length >= 3 ? pool : RELIC_DEFS)], this.deps.rng).slice(0, 3);
        this.pendingRelics = choices;
        this.events.push({ type: 'relicOffer', wave: Math.floor(defeatedCount / 6), choices });
      }
    }
  }

  private leak(m: MonsterState): void {
    const wasTarget = this.call?.monsterId === m.id;
    this.removeMonster(m.id);
    const dmg = m.variant === 'bomb' ? 1.5 : 1;
    const shielded = this.loseHearts(dmg);
    this.combo = 0;
    this.adapt(-1, 6);
    if (wasTarget && this.call) {
      const retry = this.call.retry;
      this.call = null;
      this.nextCallAt = this.time + CALL_DELAY;
      this.answers.push({ wordId: m.wordId, outcome: 'missed', retry: retry || undefined });
      this.deps.onAnswer(m.wordId, this.skill, 'missed');
    }
    this.events.push({
      type: 'leak',
      monsterId: m.id,
      wordId: m.wordId,
      wasTarget,
      hearts: this.hearts,
      ...(shielded ? { shielded } : {}),
    });
    if (this.hearts <= 0) this.finish('lose');
  }

  private adapt(delta: number, reactSec = 3): void {
    const snap = this.director.observe(delta >= 0, reactSec, this.hearts / Math.max(1, this.maxHearts));
    this.form = [...this.form, delta].slice(-PACE.window);
    if (delta < 0) {
      this.pace = Math.max(PACE.min, Math.min(this.pace - PACE.down, snap.speedMult));
      this.rescale();
    } else if (this.form.length >= PACE.window && this.form.every((v) => v > 0)) {
      this.pace = Math.min(PACE.max, Math.max(this.pace + PACE.up, snap.speedMult));
      this.form = this.form.slice(1);
    } else {
      // 平滑贴近心流 AI 导演建议速度
      this.pace = Math.max(PACE.min, Math.min(PACE.max, this.pace * 0.7 + snap.speedMult * 0.3));
    }
  }

  private rescale(): void {
    for (const m of this.monsters) {
      m.speed = Math.min(m.speed, this.baseSpeed(m.variant) * 1.1);
    }
  }

  private baseSpeed(variant: MonsterVariant = 'normal'): number {
    return (1 / this.level.crossSeconds) * this.pace * VARIANTS[variant].speed * (this.enraged ? BOSS_ENRAGE_SPEED : 1);
  }

  private pickVariant(): MonsterVariant {
    const lvl = this.level;
    if (lvl.theme === 'unit' && lvl.stage === 1) return 'normal';
    const snap = this.director.snapshot();
    const r = this.deps.rng();
    const goldChance = snap.boostGold ? 0.1 : 0.06;
    if (this.mode === 'spell') return r < goldChance ? 'gold' : r < 0.14 && !snap.suppressSpecial ? 'bomb' : 'normal';
    if (r < goldChance) return 'gold';
    if (snap.suppressSpecial) return r < 0.25 ? 'big' : 'normal';
    const allowSpecial = lvl.stage >= 2 || !!lvl.expedition || lvl.theme === 'mixed' || !!lvl.boss;
    if (allowSpecial) {
      if (r < 0.15) return 'bomb';
      if (r < 0.23) return 'ghost';
      if ((lvl.stage >= 3 || !!lvl.expedition || !!lvl.boss) && r < 0.29) return 'summoner';
    }
    if (r < 0.42) return 'fast';
    if (r < 0.54) return 'big';
    return 'normal';
  }

  private removeMonster(id: number): void {
    this.monsters = this.monsters.filter((m) => m.id !== id);
  }

  private finish(result: 'win' | 'lose'): void {
    if (this.result) return;
    this.result = result;
    this.call = null;
    this.events.push({ type: 'end', result });
  }

  private trySpawn(): void {
    const lvl = this.level;
    const moreReal = this.spawned < lvl.monsters;
    const realOnScreen = this.monsters.filter((m) => !m.decoy).length;
    const needDecoy =
      this.mode !== 'spell' &&
      !moreReal &&
      !this.decoyDry &&
      this.monsters.length < this.minChoices &&
      (realOnScreen > 0 || this.retries.length > 0);

    if (!moreReal && this.retries.length === 0 && !needDecoy) return;

    const minNeeded = this.mode === 'spell' ? 1 : this.minChoices;
    if (this.monsters.length < minNeeded) {
      this.nextSpawnAt = Math.min(this.nextSpawnAt, this.time + 0.6);
      if (!moreReal) {
        for (const r of this.retries) {
          r.at = Math.max(r.minAt, Math.min(r.at, this.time + 0.6));
        }
      }
    }

    if (this.time < this.nextSpawnAt || this.monsters.length >= lvl.maxOnScreen) return;

    const onScreen = new Set(this.monsters.map((m) => m.wordId));
    const rng = this.deps.rng;
    const excludeSet = () => new Set([...onScreen, ...this.retries.map((r) => r.wordId)]);

    const retryIdx = this.retries.findIndex(
      (r) => this.time >= r.at && !onScreen.has(r.wordId) && (this.deps.canSpawn?.(r.wordId, onScreen) ?? true),
    );

    let wordId: string;
    let kind: number;
    let extra: Partial<MonsterState> = {};
    let variant: MonsterVariant = 'normal';

    if (retryIdx >= 0) {
      const entry = this.retries.splice(retryIdx, 1)[0];
      wordId = entry.wordId;
      kind = entry.kind;
      extra = { retry: true };
    } else if (moreReal) {
      const picked = this.deps.pickWord(excludeSet(), this.recent);
      if (!picked) {
        this.nextSpawnAt = this.time + 0.5;
        return;
      }
      wordId = picked;
      kind = Math.floor(rng() * 4);
      variant = this.pickVariant();
      if (
        this.mode !== 'spell' &&
        !lvl.timeLimitSec &&
        !lvl.eachOnce &&
        lvl.stage >= 2 &&
        (variant === 'normal' || variant === 'big') &&
        rng() < 0.12
      ) {
        extra = { armored: true };
      }
      this.spawned += 1;
      if (!lvl.timeLimitSec && lvl.monsters >= 8 && !this.finalWave && this.spawned === lvl.monsters - 3) {
        this.finalWave = true;
        this.events.push({ type: 'finalWave' });
      }
    } else if (needDecoy) {
      const picked = this.deps.pickWord(excludeSet(), this.recent);
      if (!picked) {
        this.decoyDry = true;
        return;
      }
      wordId = picked;
      kind = Math.floor(rng() * 4);
      extra = { decoy: true };
    } else {
      return;
    }

    const lane = this.pickLane();
    const monster: MonsterState = {
      id: this.nextId++,
      lane,
      x: 1,
      speed: this.baseSpeed(variant) * (0.9 + rng() * 0.2),
      wordId,
      kind,
      ...(variant === 'normal' ? {} : { variant }),
      ...extra,
    };
    this.monsters.push(monster);
    this.recent = [wordId, ...this.recent].slice(0, 2);
    const [gMin, gMax] = lvl.spawnGap;
    const gapMult = this.director.snapshot().spawnGapMult;
    this.nextSpawnAt = this.time + ((gMin + rng() * (gMax - gMin)) * gapMult) / this.pace;
    this.events.push({ type: 'spawn', monster: { ...monster } });
  }

  private pickLane(): number {
    const rng = this.deps.rng;
    const weights: number[] = [];
    for (let lane = 0; lane < 4; lane++) {
      const inLane = this.monsters.filter((m) => m.lane === lane);
      const crowded = inLane.some((m) => m.x > 0.8);
      weights.push(crowded ? 0.05 : 1 / (1 + inLane.length));
    }
    const idx = pickWeighted(weights, rng);
    return idx < 0 ? Math.floor(rng() * 4) : idx;
  }

  private tryCall(): void {
    if (this.call || this.time < this.nextCallAt) return;
    const real = this.monsters.filter((m) => !m.decoy);
    if (
      real.length === 0 ||
      (this.mode !== 'spell' &&
        this.monsters.length < this.minChoices &&
        (this.spawned < this.level.monsters || this.retries.length > 0 || !this.decoyDry) &&
        real.every((m) => m.x > DANGER_X))
    ) {
      return;
    }
    const target = this.mode === 'spell' ? this.nearest() : this.pickListenTarget(real);
    if (!target) return;
    const blank = this.mode === 'spell' ? this.pickBlanks(target.wordId) : [];
    const blankCount = blank.filter(Boolean).length;
    this.call = {
      monsterId: target.id,
      wordId: target.wordId,
      wrongs: 0,
      hinted: false,
      tiles: this.mode === 'spell' ? this.makeTiles(target.wordId, blank) : [],
      progress: this.mode === 'spell' ? nextBlankIndex(blank, 0) : 0,
      blank,
      maxWrongs: this.mode === 'spell' ? maxSpellWrongs(blankCount) + (this.deps.extraSpellChance ?? 0) : 1,
      startedAt: this.time,
      retry: !!target.retry,
    };
    this.events.push({ type: 'call', monsterId: target.id, wordId: target.wordId });
  }

  private nearest(): MonsterState | undefined {
    return this.monsters.reduce<MonsterState | undefined>(
      (best, m) => (!best || m.x < best.x ? m : best),
      undefined,
    );
  }

  private pickListenTarget(real: MonsterState[]): MonsterState | undefined {
    const idx = pickWeighted(
      real.map((m) => (m.x < DANGER_X ? 6 : 1 + (1 - m.x) * 2)),
      this.deps.rng,
    );
    return idx >= 0 ? real[idx] : undefined;
  }

  private pickBlanks(word: string): boolean[] {
    const len = word.length;
    const ratio = this.level.blanks;
    if (ratio === undefined || ratio >= 1) return Array<boolean>(len).fill(true);
    const count = Math.min(len, Math.max(1, Math.round(len * ratio)));
    const indices = shuffle(
      Array.from({ length: len }, (_, i) => i).filter((i) => i > 0 || count >= len),
      this.deps.rng,
    ).slice(0, count);
    const out = Array<boolean>(len).fill(false);
    for (const i of indices) out[i] = true;
    return out;
  }

  private makeTiles(word: string, blank: boolean[]): SpellTile[] {
    const rng = this.deps.rng;
    const needed = word.split('').filter((_, i) => blank[i]);
    const extraTarget = Math.max(needed.length <= 2 ? 3 : 2, 7 - needed.length);
    const extraCount = Math.max(0, Math.min(extraTarget, 9 - needed.length));
    const neededSet = new Set(needed);
    const confusableMap: Readonly<Record<string, string>> = {
      a: 'eio',
      e: 'aiy',
      i: 'eyl',
      o: 'au',
      u: 'oa',
      b: 'dp',
      d: 'bp',
      p: 'bd',
      m: 'nw',
      n: 'mr',
      c: 'ks',
      k: 'cg',
      s: 'cz',
      f: 'vp',
      v: 'fw',
      g: 'jk',
      j: 'gy',
      l: 'ir',
      r: 'nl',
      t: 'df',
      w: 'vm',
    };
    const confusablePool = shuffle(
      [
        ...new Set(
          needed.flatMap((c) => (confusableMap[c] ?? '').split('')).filter((c) => c && !neededSet.has(c)),
        ),
      ],
      rng,
    );
    const gentle = this.level.blanks !== undefined && this.level.blanks < 0.5;
    const confusableLimit = gentle ? Math.min(1, extraCount) : Math.ceil(extraCount / 2);
    const distractors: string[] = confusablePool.slice(0, confusableLimit);
    const usedDist = new Set([...neededSet, ...distractors]);
    const commonPool = shuffle(
      'etaoinshrdlcumwfgypb'.split('').filter((c) => !usedDist.has(c)),
      rng,
    );
    for (const c of commonPool) {
      if (distractors.length >= extraCount) break;
      distractors.push(c);
      usedDist.add(c);
    }
    if (distractors.length < extraCount) {
      const rest = shuffle(
        'abcdefghijklmnopqrstuvwxyz'.split('').filter((c) => !usedDist.has(c)),
        rng,
      );
      distractors.push(...rest.slice(0, extraCount - distractors.length));
    }
    return shuffle([...needed, ...distractors], rng).map((ch) => ({ ch, used: false }));
  }
}
