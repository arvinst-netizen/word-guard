import { KET_SENTENCES } from '../content/ket-sentences';
import { wordById } from '../content/words';
import type { LearningEngine } from '../learning/engine';
import { shuffle, type Rng } from '../rng';

export interface FirstLetterQuestion {
  wordId: string;
  answer: string; // lowercase target word
  firstLetter: string;
  sentenceMasked: string; // e.g. "The sky is b____ today."
  fullSentence: string;
  zh: string;
  length: number;
}

/** 构造上海中考 / KET 风格「首字母填空」题目（基于 3,000+ 真题例句） */
export function buildFirstLetterQuestions(
  engine: LearningEngine,
  rng: Rng,
  count = 10,
): FirstLetterQuestion[] {
  const seen = new Set(engine.seenWordIds());
  const candidates: { wordId: string; answer: string; tpl: string; priority: number }[] = [];
  const used = new Set<string>();

  const tryAdd = (wordId: string, tpl: string, prio: number) => {
    try {
      const w = wordById(wordId);
      const clean = w.en.trim();
      if (!/^[a-zA-Z]{3,14}$/.test(clean)) return;
      const ans = clean.toLowerCase();
      if (used.has(ans) || !tpl.includes('___')) return;
      used.add(ans);
      candidates.push({ wordId, answer: ans, tpl, priority: prio + (seen.has(wordId) ? 2 : 0) });
    } catch {
      // ignore missing word
    }
  };

  for (const wid of seen) {
    try {
      const w = wordById(wid);
      if (w.sentence) tryAdd(wid, w.sentence, 3);
      else if (KET_SENTENCES[wid]) tryAdd(wid, KET_SENTENCES[wid], 2);
    } catch {
      // ignore
    }
  }

  for (const wid of shuffle(Object.keys(KET_SENTENCES), rng)) {
    if (candidates.length >= 80) break;
    tryAdd(wid, KET_SENTENCES[wid], 1);
  }

  const high = shuffle(candidates.filter((c) => c.priority >= 3), rng);
  const mid = shuffle(candidates.filter((c) => c.priority === 2), rng);
  const low = shuffle(candidates.filter((c) => c.priority <= 1), rng);
  const picked = [...high, ...mid, ...low].slice(0, count);

  return picked.map((item) => {
    const w = wordById(item.wordId);
    const first = item.answer[0];
    const blanks = '_'.repeat(Math.max(1, item.answer.length - 1));
    const masked = item.tpl.replace(/___/g, `${first}${blanks}`);
    const full = item.tpl.replace(/___/g, item.answer);
    return {
      wordId: item.wordId,
      answer: item.answer,
      firstLetter: first,
      sentenceMasked: masked,
      fullSentence: full,
      zh: w.short,
      length: item.answer.length,
    };
  });
}

export function checkFirstLetterAnswer(input: string, q: FirstLetterQuestion): boolean {
  const clean = input.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return false;
  return clean === q.answer || `${q.firstLetter}${clean}` === q.answer;
}
