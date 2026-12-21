import { KET_SENTENCES } from '../content/ket-sentences';
import { WORDS, wordById } from '../content/words';
import type { LearningEngine } from '../learning/engine';
import { shuffle, type Rng } from '../rng';

export interface RadioTrack {
  wordId: string;
  en: string;
  zh: string;
  sentence?: string;
}

/** 构造「随车 / 睡前护眼磨耳朵」音频电台歌单：优先弱词 & 到期复习词，其次已学词 */
export function buildAudioRadioPlaylist(
  engine: LearningEngine,
  now: number,
  rng: Rng,
  limit = 20,
): RadioTrack[] {
  const due = engine.dueWordIds('recognize', now);
  const weak = engine
    .seenWordIds()
    .filter((id) => ((engine.stat(id, 'recognize')?.missed ?? 0) + (engine.stat(id, 'spell')?.missed ?? 0)) > 0);
  const seen = shuffle([...engine.seenWordIds()], rng);

  const ordered: string[] = [];
  const added = new Set<string>();
  for (const id of [...weak, ...due, ...seen]) {
    if (added.has(id)) continue;
    added.add(id);
    ordered.push(id);
    if (ordered.length >= limit) break;
  }

  if (ordered.length < 10) {
    const starter = shuffle(
      WORDS.filter((w) => w.set === 'yle-starters' || w.set === 'sh-1a').map((w) => w.id),
      rng,
    );
    for (const id of starter) {
      if (!added.has(id)) {
        added.add(id);
        ordered.push(id);
      }
      if (ordered.length >= limit) break;
    }
  }

  return ordered.map((id) => {
    const w = wordById(id);
    const tpl = w.sentence ?? KET_SENTENCES[id];
    return {
      wordId: w.id,
      en: w.en,
      zh: w.zh,
      sentence: tpl ? tpl.replace(/___/g, w.en) : undefined,
    };
  });
}
