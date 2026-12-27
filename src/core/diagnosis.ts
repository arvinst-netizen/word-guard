import { wordById, WORDS } from './content/words';
import type { LearningEngine, SpellingMistakeRecord } from './learning/engine';
import { splitSyllables } from './phonics';

export type DiagnosisCategoryId =
  | 'transposition'
  | 'double-letter'
  | 'vowel-team'
  | 'silent-letter'
  | 'suffix-ending'
  | 'phonetic-cgs'
  | 'long-syllable';

export interface DiagnosisExample {
  wordId: string;
  en: string;
  zh: string;
  typed?: string;
}

export interface DiagnosisPattern {
  id: DiagnosisCategoryId;
  title: string;
  icon: string;
  count: number;
  tip: string;
  examples: DiagnosisExample[];
  wordIds: string[];
}

export interface DiagnosisReport {
  totalAnalyzed: number;
  hasTypedSamples: boolean;
  patterns: DiagnosisPattern[];
  prescriptionWordIds: string[];
  summaryLine: string;
}

interface RuleMeta {
  title: string;
  icon: string;
  tip: string;
}

const RULE_META: Record<DiagnosisCategoryId, RuleMeta> = {
  transposition: {
    title: '相邻字母顺序颠倒',
    icon: '🔀',
    tip: '拼写时放慢半拍，按音节默念顺序（如 ie/ei、er/re），写完顺手回读一遍。',
  },
  'double-letter': {
    title: '双写字母漏写或多写',
    icon: '👯',
    tip: '重读闭音节或常见前缀常出现双写（pp/tt/ll/ss/rr/cc），记词时把双字母圈出来强调。',
  },
  'vowel-team': {
    title: '元音组合易混（ea/ee/ou…）',
    icon: '🎵',
    tip: '对比同音元音组合（ea/ee、ai/ay、ou/ow、ie/ei），按读音归类记忆更不容易写串。',
  },
  'silent-letter': {
    title: '不发音字母陷阱',
    icon: '👻',
    tip: '留意 kn/wr/gh/mb/bt/wh/tch 与词尾哑音 e，拼读时可以故意夸大读一下帮助记住。',
  },
  'suffix-ending': {
    title: '词尾与派生后缀混淆',
    icon: '🧩',
    tip: '把词根和后缀（-tion/-sion/-ment/-ful/-able/-ous/-ture）拆开记，一次记住一整串同族词。',
  },
  'phonetic-cgs': {
    title: '软硬辅音与特殊拼合（c/k/ph/ch…）',
    icon: '🔤',
    tip: '记住 c 在 e/i/y 前发 /s/、ph 发 /f/、qu 总是成对出现，遇到就条件反射不错拼。',
  },
  'long-syllable': {
    title: '多音节长词漏音节',
    icon: '📏',
    tip: '8 个字母以上的长词千万不要死背字母串！先按音节拍手拆成 3–4 块，逐块拼写。',
  },
};

const VOWEL_TEAM_RE = /(ea|ee|ie|ei|oa|oo|ou|ow|ai|ay|au|aw|oi|oy|ui|ue)/i;
const DOUBLE_LETTER_RE = /([a-z])\1/i;
const SILENT_LETTER_RE = /(^kn|^wr|^ps|^gn|gh|mb$|bt|mn$|tch|dge|wh|sc[ei]|isl|stle$|sten$|wedn)/i;
const SUFFIX_RE = /(tion|sion|ment|ful|less|able|ible|ance|ence|ious|eous|ous|ture|sure|ness|ship|ally|ily)$/i;
const PHONETIC_CGS_RE = /(ph|qu|ck|ch|sh|th|c[eiy]|g[eiy]|x)/i;

function isSingleTransposition(a: string, b: string): boolean {
  if (a.length !== b.length || a.length < 3) return false;
  const diffs: number[] = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diffs.push(i);
    if (diffs.length > 2) return false;
  }
  if (diffs.length !== 2) return false;
  const [i, j] = diffs;
  return j === i + 1 && a[i] === b[j] && a[j] === b[i];
}

function classifyTypedDiff(targetRaw: string, typedRaw: string): DiagnosisCategoryId[] {
  const target = targetRaw.toLowerCase().replace(/[^a-z]/g, '');
  const typed = typedRaw.toLowerCase().replace(/[^a-z]/g, '');
  if (!target || !typed || target === typed) return [];

  const hits: DiagnosisCategoryId[] = [];
  if (isSingleTransposition(target, typed)) {
    hits.push('transposition');
  }
  const tDouble = DOUBLE_LETTER_RE.test(target);
  const gDouble = DOUBLE_LETTER_RE.test(typed);
  if (tDouble !== gDouble || (tDouble && target.replace(/([a-z])\1/g, '$1') === typed.replace(/([a-z])\1/g, '$1'))) {
    hits.push('double-letter');
  }
  // Check vowel skeleton match -> vowel-team confusion
  const tNoV = target.replace(/[aeiouy]/g, '');
  const gNoV = typed.replace(/[aeiouy]/g, '');
  if (tNoV === gNoV && target !== typed) {
    hits.push('vowel-team');
  }
  if (SILENT_LETTER_RE.test(target) && typed.length < target.length) {
    hits.push('silent-letter');
  }
  if (SUFFIX_RE.test(target) && target.slice(0, 3) === typed.slice(0, 3) && target.slice(-3) !== typed.slice(-3)) {
    hits.push('suffix-ending');
  }
  if (PHONETIC_CGS_RE.test(target) && target.length >= 4 && hits.length === 0) {
    hits.push('phonetic-cgs');
  }
  if (target.length >= 8 && Math.abs(target.length - typed.length) >= 2) {
    hits.push('long-syllable');
  }
  return hits;
}

export function classifyWordStructure(word: string): DiagnosisCategoryId[] {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (clean.length < 3) return [];
  const hits: DiagnosisCategoryId[] = [];
  if (SILENT_LETTER_RE.test(clean)) hits.push('silent-letter');
  if (DOUBLE_LETTER_RE.test(clean)) hits.push('double-letter');
  if (SUFFIX_RE.test(clean)) hits.push('suffix-ending');
  if (VOWEL_TEAM_RE.test(clean)) hits.push('vowel-team');
  if (clean.length >= 8 || splitSyllables(clean).length >= 3) hits.push('long-syllable');
  if (hits.length === 0 && PHONETIC_CGS_RE.test(clean)) hits.push('phonetic-cgs');
  return hits;
}

/**
 * 基于孩子的真实拼写错例（mistakes）+ 历史高频错词（words[*].spell/recognize.missed），
 * 纯本地零成本生成「拼写错因智能体检与专属处方」。
 */
export function diagnoseSpellingErrors(engine: LearningEngine): DiagnosisReport {
  const buckets = new Map<
    DiagnosisCategoryId,
    { score: number; examples: Map<string, DiagnosisExample> }
  >();

  const addHit = (cat: DiagnosisCategoryId, weight: number, ex: DiagnosisExample) => {
    let b = buckets.get(cat);
    if (!b) {
      b = { score: 0, examples: new Map() };
      buckets.set(cat, b);
    }
    b.score += weight;
    const prev = b.examples.get(ex.wordId);
    if (!prev || (!prev.typed && ex.typed)) {
      b.examples.set(ex.wordId, ex);
    }
  };

  const wordSet = new Set(WORDS.map((w) => w.id));
  const analyzedIds = new Set<string>();
  const mistakes: SpellingMistakeRecord[] = engine.data.mistakes ?? [];
  let hasTypedSamples = false;

  // 1. 优先分析真实输入过的拼写错例（权重更高）
  for (const m of mistakes) {
    if (!wordSet.has(m.wordId)) continue;
    const w = wordById(m.wordId);
    analyzedIds.add(w.id);
    const typedClean = (m.typed || '').trim();
    let cats: DiagnosisCategoryId[] = [];
    if (typedClean && typedClean.toLowerCase() !== w.en.toLowerCase()) {
      hasTypedSamples = true;
      cats = classifyTypedDiff(w.en, typedClean);
    }
    if (cats.length === 0) cats = classifyWordStructure(w.en).slice(0, 2);
    for (const c of cats) {
      addHit(c, typedClean ? 2 : 1, {
        wordId: w.id,
        en: w.en,
        zh: w.short,
        typed: typedClean || undefined,
      });
    }
  }

  // 2. 补充分析历史拼写/听音高频错词（让老用户第一天就能看到体检画像）
  for (const [id, rec] of Object.entries(engine.data.words)) {
    if (!wordSet.has(id)) continue;
    const spellMissed = rec.spell?.missed ?? 0;
    const recMissed = rec.recognize?.missed ?? 0;
    const totalMiss = spellMissed * 2 + recMissed;
    if (totalMiss <= 0) continue;
    const w = wordById(id);
    analyzedIds.add(id);
    const cats = classifyWordStructure(w.en).slice(0, 2);
    for (const c of cats) {
      addHit(c, Math.min(4, totalMiss), {
        wordId: w.id,
        en: w.en,
        zh: w.short,
      });
    }
  }

  const patterns: DiagnosisPattern[] = [...buckets.entries()]
    .map(([id, b]) => {
      const meta = RULE_META[id];
      const examples = [...b.examples.values()].slice(0, 6);
      const wordIds = [...b.examples.keys()];
      return {
        id,
        title: meta.title,
        icon: meta.icon,
        count: Math.round(b.score),
        tip: meta.tip,
        examples,
        wordIds,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  // 合并处方词单（按最薄弱模式优先取 8-12 词）
  const presc: string[] = [];
  const seenP = new Set<string>();
  for (const p of patterns) {
    for (const wid of p.wordIds) {
      if (!seenP.has(wid)) {
        seenP.add(wid);
        presc.push(wid);
        if (presc.length >= 12) break;
      }
    }
    if (presc.length >= 12) break;
  }

  const summaryLine =
    patterns.length > 0
      ? `头号失分点：${patterns[0].icon} ${patterns[0].title}（涉及 ${patterns[0].wordIds.length} 词）`
      : '目前暂无拼写失分模式，继续保持！';

  return {
    totalAnalyzed: analyzedIds.size,
    hasTypedSamples,
    patterns,
    prescriptionWordIds: presc,
    summaryLine,
  };
}
