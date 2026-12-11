// 轻量自然拼读 / 音节拆分辅助（用于拼写关槽位分组与元音高亮）

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);
const DIGRAPHS = new Set([
  'ch',
  'sh',
  'th',
  'ph',
  'wh',
  'ck',
  'ng',
  'qu',
  'bl',
  'br',
  'cl',
  'cr',
  'dr',
  'fl',
  'fr',
  'gl',
  'gr',
  'pl',
  'pr',
  'sc',
  'sk',
  'sl',
  'sm',
  'sn',
  'sp',
  'st',
  'sw',
  'tr',
  'tw',
]);

export function isVowelSlot(word: string, index: number): boolean {
  const ch = word[index]?.toLowerCase();
  if (!ch) return false;
  if (VOWELS.has(ch)) return true;
  if (ch === 'y' && index > 0 && !VOWELS.has(word[index - 1]?.toLowerCase() ?? '')) return true;
  return false;
}

/**
 * 将英文单词切分为音节边界下标集合（表示在该下标前加音节间隔）。
 * 对 4 字母及以下短词返回空集合，保持视觉简洁。
 */
export function syllableBreakIndices(word: string): Set<number> {
  const w = word.toLowerCase();
  const breaks = new Set<number>();
  if (w.length < 5 || !/^[a-z]+$/.test(w)) return breaks;

  // 找出所有元音核（连续元音视为一个核，忽略末尾静音 e）
  const cores: { start: number; end: number }[] = [];
  let i = 0;
  while (i < w.length) {
    if (isVowelSlot(w, i)) {
      const start = i;
      while (i < w.length && isVowelSlot(w, i)) i++;
      cores.push({ start, end: i - 1 });
    } else {
      i++;
    }
  }

  // 末尾静音 e（如 apple, table, bike, make，排除 -le 结尾如 ap-ple/ta-ble）
  if (cores.length > 1) {
    const last = cores[cores.length - 1];
    if (last.start === w.length - 1 && w[last.start] === 'e') {
      const isConsonantLe = w.length >= 3 && w[w.length - 2] === 'l' && !isVowelSlot(w, w.length - 3);
      if (!isConsonantLe) cores.pop();
    }
  }

  if (cores.length <= 1) return breaks;

  for (let c = 0; c < cores.length - 1; c++) {
    const leftEnd = cores[c].end;
    const rightStart = cores[c + 1].start;
    const gap = rightStart - leftEnd - 1;
    if (gap <= 0) continue;
    let splitAt: number;
    if (gap === 1) {
      // V-CV (e.g., ba-na-na, ti-ger)
      splitAt = rightStart - 1;
    } else if (gap === 2) {
      const pair = w.slice(leftEnd + 1, rightStart);
      // 辅音组合（如 ch/sh/th/tr/pl）归入后一音节，否则 VC-CV
      splitAt = DIGRAPHS.has(pair) ? leftEnd + 1 : leftEnd + 2;
    } else {
      const tail2 = w.slice(rightStart - 2, rightStart);
      splitAt = DIGRAPHS.has(tail2) ? rightStart - 2 : leftEnd + 2;
    }
    if (splitAt >= 2 && splitAt <= w.length - 2) {
      breaks.add(splitAt);
    }
  }

  return breaks;
}

export function splitSyllables(word: string): string[] {
  const breaks = syllableBreakIndices(word);
  if (breaks.size === 0) return [word];
  const out: string[] = [];
  let start = 0;
  for (let i = 1; i < word.length; i++) {
    if (breaks.has(i)) {
      out.push(word.slice(start, i));
      start = i;
    }
  }
  out.push(word.slice(start));
  return out;
}
