import { KET_SENTENCES } from '../content/ket-sentences';
import { wordById } from '../content/words';
import type { LearningEngine } from '../learning/engine';
import { shuffle, type Rng } from '../rng';

export interface SentencePuzzle {
  wordId: string;
  keywordEn: string;
  keywordZh: string;
  fullSentence: string;
  chunks: string[];
  scrambled: string[];
}

const GLUE_WORDS = new Set([
  'a', 'an', 'the', 'to', 'in', 'on', 'at', 'of', 'for', 'with', 'from', 'by', 'into', 'about',
  'my', 'your', 'his', 'her', 'our', 'their', 'this', 'that', 'these', 'those', 'some', 'any',
  'is', 'am', 'are', 'was', 'were', 'be', 'do', 'does', 'did', 'can', 'will', 'would', 'not',
  'very', 'too', 'so', 'and', 'but', 'or', 'if',
]);

/** 将英文整句按自然意群切分为 4–7 个词块，避免单字过碎 */
export function chunkSentence(sentence: string): string[] {
  const tokens = sentence.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (tokens.length <= 4) return tokens;

  const chunks: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const cur = tokens[i];
    const low = cur.toLowerCase().replace(/[^a-z']/g, '');
    const remaining = tokens.length - i;
    if (remaining >= 2 && GLUE_WORDS.has(low) && chunks.length < 6) {
      // 将冠词/介词/系动词与后续词合并为词块
      const next = tokens[i + 1];
      const nextLow = next.toLowerCase().replace(/[^a-z']/g, '');
      if (remaining >= 3 && GLUE_WORDS.has(nextLow) && tokens.length >= 7) {
        chunks.push(`${cur} ${next} ${tokens[i + 2]}`);
        i += 3;
      } else {
        chunks.push(`${cur} ${next}`);
        i += 2;
      }
    } else {
      chunks.push(cur);
      i += 1;
    }
  }

  // 若词块仍超过 7 个，把最短的相邻词块两两合并直到 <= 7
  while (chunks.length > 7) {
    let bestIdx = 0;
    let bestLen = Infinity;
    for (let k = 0; k < chunks.length - 1; k++) {
      const len = chunks[k].length + chunks[k + 1].length;
      if (len < bestLen) {
        bestLen = len;
        bestIdx = k;
      }
    }
    chunks.splice(bestIdx, 2, `${chunks[bestIdx]} ${chunks[bestIdx + 1]}`);
  }
  return chunks;
}

function scrambleDifferent(chunks: string[], rng: Rng): string[] {
  if (chunks.length <= 1) return [...chunks];
  for (let attempt = 0; attempt < 8; attempt++) {
    const s = shuffle([...chunks], rng);
    if (s.some((c, i) => c !== chunks[i])) return s;
  }
  return [...chunks.slice(1), chunks[0]];
}

export function buildSentencePuzzles(engine: LearningEngine, rng: Rng, count = 8): SentencePuzzle[] {
  const seen = new Set(engine.seenWordIds());
  const candidates: { wordId: string; full: string; priority: number }[] = [];
  const usedSentences = new Set<string>();

  const tryAdd = (wordId: string, template: string, basePriority: number) => {
    try {
      const w = wordById(wordId);
      const full = template.replace(/___/g, w.en).replace(/\s+/g, ' ').trim();
      const wordCount = full.split(' ').length;
      if (wordCount < 5 || wordCount > 12 || usedSentences.has(full)) return;
      usedSentences.add(full);
      candidates.push({ wordId, full, priority: basePriority + (seen.has(wordId) ? 2 : 0) });
    } catch {
      // ignore missing word
    }
  };

  // 1) 优先从已学词的例句抽取
  for (const wid of seen) {
    try {
      const w = wordById(wid);
      if (w.sentence) tryAdd(wid, w.sentence, 3);
      else if (KET_SENTENCES[wid]) tryAdd(wid, KET_SENTENCES[wid], 2);
    } catch {
      // ignore
    }
  }

  // 2) 补充 KET 精选日常例句
  const ketKeys = shuffle(Object.keys(KET_SENTENCES), rng);
  for (const wid of ketKeys) {
    if (candidates.length >= 60) break;
    tryAdd(wid, KET_SENTENCES[wid], 1);
  }

  // 按优先级分桶后随机抽取
  const high = shuffle(candidates.filter((c) => c.priority >= 3), rng);
  const mid = shuffle(candidates.filter((c) => c.priority === 2), rng);
  const low = shuffle(candidates.filter((c) => c.priority <= 1), rng);
  const picked = [...high, ...mid, ...low].slice(0, count);

  return picked.map((item) => {
    const w = wordById(item.wordId);
    const chunks = chunkSentence(item.full);
    return {
      wordId: item.wordId,
      keywordEn: w.en,
      keywordZh: w.short,
      fullSentence: item.full,
      chunks,
      scrambled: scrambleDifferent(chunks, rng),
    };
  });
}

export function isSentenceSolved(placed: string[], puzzle: SentencePuzzle): boolean {
  if (placed.length !== puzzle.chunks.length) return false;
  return placed.join(' ').trim() === puzzle.fullSentence.trim();
}
