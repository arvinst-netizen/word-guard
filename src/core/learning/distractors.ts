import { wordById } from '../content/words';
import type { LearningEngine, Skill } from './engine';
import { pickWeighted, type Rng } from '../rng';

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[m][n];
}

/** 计算两个英文单词的拼写形近度（0–1），综合编辑距离、首尾字母与词长 */
export function orthographicSimilarity(a: string, b: string): number {
  const x = a.toLowerCase().replace(/[^a-z]/g, '');
  const y = b.toLowerCase().replace(/[^a-z]/g, '');
  if (!x || !y) return 0;
  if (x === y) return 1;
  const maxLen = Math.max(x.length, y.length);
  const editSim = 1 - levenshtein(x, y) / maxLen;
  const prefixBonus = x[0] === y[0] ? 0.14 : 0;
  const suffixBonus = x.length >= 3 && y.length >= 3 && x.slice(-2) === y.slice(-2) ? 0.12 : 0;
  return Math.min(1, Math.max(0, editSim * 0.78 + prefixBonus + suffixBonus));
}

export type DistractorTier = 'gentle' | 'balanced' | 'lookalike';

/** 按当前在屏词的平均熟练度分档决定干扰策略 */
export function distractorTierForBox(avgBox: number): DistractorTier {
  if (avgBox < 1.5) return 'gentle';
  if (avgBox < 3.2) return 'balanced';
  return 'lookalike';
}

/**
 * 阶梯形近干扰项加权挑词：
 * - 初学（Box 0–1 / gentle）：刻意避开高形近词，先帮孩子建立清晰音形锚点
 * - 熟悉（Box 2–3 / balanced）：均衡混入轻度同首字母干扰
 * - 精通/冲刺（Box 4–5 / lookalike）：主动拉高形近词权重（如 quiet/quite, adapt/adopt），练就中考火眼金睛
 */
export function pickTieredCandidate(
  candidates: string[],
  onScreen: Set<string>,
  engine: LearningEngine,
  skill: Skill,
  rng: Rng,
  enableLookalike: boolean,
): string | null {
  if (candidates.length === 0) return null;
  if (!enableLookalike || onScreen.size === 0) return null;

  const anchorIds = [...onScreen];
  const avgBox =
    anchorIds.reduce((sum, id) => sum + (engine.stat(id, skill)?.box ?? 0), 0) / anchorIds.length;
  const tier = distractorTierForBox(avgBox);

  const weights = candidates.map((cid) => {
    const en = wordById(cid).en;
    let maxSim = 0;
    for (const aid of anchorIds) {
      const sim = orthographicSimilarity(en, wordById(aid).en);
      if (sim > maxSim) maxSim = sim;
    }
    if (tier === 'gentle') {
      // 初学避开高形近词
      return maxSim >= 0.55 ? 0.18 : 1.0;
    }
    if (tier === 'balanced') {
      return maxSim >= 0.42 && maxSim <= 0.75 ? 1.8 : 1.0;
    }
    // lookalike 冲刺档：强烈偏向高形近干扰词
    return maxSim >= 0.5 ? 4.2 : maxSim >= 0.36 ? 1.8 : 0.6;
  });

  const idx = pickWeighted(weights, rng);
  return idx >= 0 ? candidates[idx] : null;
}
