export type FlowZone = 'warmup' | 'flow' | 'push' | 'rescue';

export interface FlowSnapshot {
  zone: FlowZone;
  speedMult: number;
  spawnGapMult: number;
  suppressSpecial: boolean;
  boostGold: boolean;
}

interface Sample {
  hit: boolean;
  fast: boolean;
}

/**
 * 动态心流 AI 导演：
 * 结合近期正确率、反应时间、连错次数与剩余血量，将局内节奏自动归入：
 * - warmup（前 2 题热身）
 * - rescue（挫折保护：减速、拉长出怪间隔、暂停高压怪）
 * - flow（平稳心流）
 * - push（高能冲刺：平滑提速并提高金色怪/特殊怪奖励密度）
 */
export class FlowDirector {
  private samples: Sample[] = [];
  private missStreak = 0;
  private hitStreak = 0;
  private total = 0;
  zone: FlowZone = 'warmup';

  observe(hit: boolean, reactSec: number, heartsRatio: number): FlowSnapshot {
    this.total += 1;
    const fast = hit && reactSec <= 2.4;
    this.samples = [...this.samples, { hit, fast }].slice(-6);
    if (hit) {
      this.hitStreak += 1;
      this.missStreak = 0;
    } else {
      this.missStreak += 1;
      this.hitStreak = 0;
    }
    this.zone = this.classify(heartsRatio);
    return this.snapshot();
  }

  private classify(heartsRatio: number): FlowZone {
    if (this.missStreak >= 2 || heartsRatio <= 0.34) return 'rescue';
    if (this.samples.length >= 4) {
      const acc = this.samples.filter((s) => s.hit).length / this.samples.length;
      if (acc < 0.55) return 'rescue';
    }
    if (this.total < 2) return 'warmup';
    const last4 = this.samples.slice(-4);
    if (
      this.hitStreak >= 5 ||
      (last4.length >= 4 && last4.every((s) => s.hit) && last4.filter((s) => s.fast).length >= 3)
    ) {
      return 'push';
    }
    return 'flow';
  }

  snapshot(): FlowSnapshot {
    switch (this.zone) {
      case 'warmup':
        return { zone: 'warmup', speedMult: 0.92, spawnGapMult: 1.08, suppressSpecial: true, boostGold: false };
      case 'rescue':
        return { zone: 'rescue', speedMult: 0.8, spawnGapMult: 1.24, suppressSpecial: true, boostGold: false };
      case 'push':
        return { zone: 'push', speedMult: 1.16, spawnGapMult: 0.9, suppressSpecial: false, boostGold: true };
      case 'flow':
      default:
        return { zone: 'flow', speedMult: 1, spawnGapMult: 1, suppressSpecial: false, boostGold: false };
    }
  }
}
