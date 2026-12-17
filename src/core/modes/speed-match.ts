import { WORDS, wordById } from '../content/words';
import type { LearningEngine } from '../learning/engine';
import { shuffle, type Rng } from '../rng';

export interface MatchPair {
  wordId: string;
  en: string;
  zh: string;
  picture?: string;
}

export interface MatchBoard {
  left: MatchPair[];
  right: MatchPair[];
  matched: Set<string>;
}

export interface MatchResult {
  matched: boolean;
  points: number;
  combo: number;
  fever: boolean;
  boardCleared: boolean;
  timeBonus: number;
}

export const SPEED_MATCH_SECONDS = 60;
export const BOARD_SIZE = 5;

export function buildMatchPool(engine: LearningEngine): string[] {
  const seen = engine.seenWordIds().filter((id) => {
    try {
      const w = wordById(id);
      return !!w.en && !!w.short;
    } catch {
      return false;
    }
  });
  if (seen.length >= 15) return seen;
  const fallback = WORDS.filter((w) => w.en.length <= 12 && w.short.length > 0).map((w) => w.id);
  return [...new Set([...seen, ...fallback.slice(0, 60)])];
}

export class SpeedMatchSession {
  readonly pool: string[];
  readonly rng: Rng;
  timeLeft = SPEED_MATCH_SECONDS;
  score = 0;
  combo = 0;
  bestCombo = 0;
  pairsCleared = 0;
  boardsCleared = 0;
  wrongCount = 0;
  ended = false;
  board: MatchBoard;
  private recent: string[] = [];

  constructor(pool: string[], rng: Rng) {
    this.pool = pool.length >= BOARD_SIZE ? pool : WORDS.slice(0, 30).map((w) => w.id);
    this.rng = rng;
    this.board = this.dealBoard();
  }

  get fever(): boolean {
    return this.combo >= 5;
  }

  tick(dt: number): void {
    if (this.ended) return;
    this.timeLeft = Math.max(0, this.timeLeft - Math.min(dt, 0.2));
    if (this.timeLeft <= 0) this.ended = true;
  }

  tryMatch(leftWordId: string, rightWordId: string): MatchResult {
    if (this.ended) {
      return { matched: false, points: 0, combo: this.combo, fever: this.fever, boardCleared: false, timeBonus: 0 };
    }
    if (leftWordId === rightWordId && !this.board.matched.has(leftWordId)) {
      this.board.matched.add(leftWordId);
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.pairsCleared += 1;
      const fever = this.fever;
      const base = 60 + Math.min(10, this.combo - 1) * 10;
      let points = fever ? Math.round(base * 1.5) : base;
      let boardCleared = false;
      let timeBonus = 0;
      if (this.board.matched.size >= this.board.left.length) {
        boardCleared = true;
        this.boardsCleared += 1;
        timeBonus = 3;
        this.timeLeft = Math.min(SPEED_MATCH_SECONDS + 15, this.timeLeft + timeBonus);
        points += 100;
        this.board = this.dealBoard();
      }
      this.score += points;
      return { matched: true, points, combo: this.combo, fever, boardCleared, timeBonus };
    }
    this.combo = 0;
    this.wrongCount += 1;
    this.timeLeft = Math.max(0, this.timeLeft - 1);
    if (this.timeLeft <= 0) this.ended = true;
    return { matched: false, points: 0, combo: 0, fever: false, boardCleared: false, timeBonus: 0 };
  }

  get stars(): number {
    if (this.pairsCleared >= 22) return 3;
    if (this.pairsCleared >= 12) return 2;
    return this.pairsCleared >= 5 ? 1 : 0;
  }

  get xpReward(): number {
    return Math.min(450, Math.max(40, Math.round(this.score / 12)));
  }

  private dealBoard(): MatchBoard {
    const recentSet = new Set(this.recent);
    const fresh = shuffle(
      this.pool.filter((id) => !recentSet.has(id)),
      this.rng,
    );
    const all = fresh.length >= BOARD_SIZE ? fresh : shuffle([...this.pool], this.rng);
    const chosen: MatchPair[] = [];
    const usedZh = new Set<string>();
    for (const id of all) {
      if (chosen.length >= BOARD_SIZE) break;
      const w = wordById(id);
      if (usedZh.has(w.short)) continue;
      usedZh.add(w.short);
      chosen.push({ wordId: w.id, en: w.en, zh: w.short, picture: w.picture });
    }
    this.recent = [...chosen.map((p) => p.wordId), ...this.recent].slice(0, 12);
    return {
      left: shuffle([...chosen], this.rng),
      right: shuffle([...chosen], this.rng),
      matched: new Set(),
    };
  }
}
