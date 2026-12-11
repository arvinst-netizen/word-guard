import { WORDS, type Word } from './words';

/**
 * Curated morphological word families (high-frequency + Shanghai Zhongkao irregulars).
 * Automatic suffix stemming supplements these for regular derivatives.
 */
const CURATED_FAMILIES: readonly (readonly string[])[] = [
  ['able', 'ability', 'unable', 'enable'],
  ['act', 'active', 'activity', 'action', 'actor', 'actress'],
  ['add', 'addition', 'additional'],
  ['advise', 'advice'],
  ['agree', 'agreement', 'disagree'],
  ['amaze', 'amazed', 'amazing'],
  ['angry', 'anger', 'angrily'],
  ['appear', 'appearance', 'disappear'],
  ['art', 'artist', 'artistic'],
  ['attract', 'attractive', 'attraction'],
  ['beauty', 'beautiful', 'beautifully'],
  ['believe', 'belief', 'believable'],
  ['bore', 'bored', 'boring'],
  ['brave', 'bravely', 'bravery'],
  ['breath', 'breathe'],
  ['bright', 'brightly', 'brighten'],
  ['build', 'building', 'builder'],
  ['care', 'careful', 'carefully', 'careless', 'carelessly'],
  ['celebrate', 'celebration'],
  ['center', 'centre', 'central'],
  ['certain', 'certainly', 'uncertain'],
  ['change', 'changeable', 'exchange'],
  ['cheer', 'cheerful', 'cheerfully'],
  ['child', 'children', 'childhood'],
  ['choose', 'choice'],
  ['clear', 'clearly', 'unclear'],
  ['cloud', 'cloudy'],
  ['collect', 'collection', 'collector'],
  ['color', 'colour', 'colorful', 'colourful'],
  ['comfort', 'comfortable', 'uncomfortable', 'comfortably'],
  ['communicate', 'communication'],
  ['compete', 'competition', 'competitor'],
  ['complete', 'completely', 'incomplete'],
  ['confident', 'confidence', 'confidently'],
  ['connect', 'connection'],
  ['consider', 'consideration', 'considerate'],
  ['cook', 'cooker', 'cookie'],
  ['correct', 'correctly', 'incorrect', 'correction'],
  ['courage', 'encourage', 'encouragement'],
  ['create', 'creative', 'creation', 'creator'],
  ['crowd', 'crowded'],
  ['culture', 'cultural'],
  ['danger', 'dangerous', 'endanger'],
  ['dark', 'darkness'],
  ['decide', 'decision'],
  ['deep', 'deeply', 'depth'],
  ['depend', 'dependent', 'independent', 'independence'],
  ['describe', 'description'],
  ['develop', 'development', 'developing', 'developed'],
  ['die', 'dead', 'death', 'dying'],
  ['different', 'difference', 'differently'],
  ['difficult', 'difficulty'],
  ['direct', 'direction', 'director', 'directly'],
  ['discover', 'discovery'],
  ['discuss', 'discussion'],
  ['drive', 'driver'],
  ['easy', 'easily', 'uneasy'],
  ['educate', 'education', 'educational'],
  ['effect', 'effective', 'effectively'],
  ['electric', 'electricity', 'electronic'],
  ['employ', 'employee', 'employer', 'employment'],
  ['energy', 'energetic'],
  ['enjoy', 'enjoyable', 'enjoyment'],
  ['enter', 'entrance'],
  ['environment', 'environmental'],
  ['equal', 'equally', 'equality'],
  ['exact', 'exactly'],
  ['excite', 'excited', 'exciting', 'excitement'],
  ['expect', 'expectation', 'unexpected'],
  ['expense', 'expensive', 'inexpensive'],
  ['experience', 'experienced'],
  ['explain', 'explanation'],
  ['express', 'expression'],
  ['fail', 'failure'],
  ['fair', 'fairly', 'unfair', 'fairness'],
  ['fame', 'famous'],
  ['farm', 'farmer', 'farming'],
  ['feel', 'feeling'],
  ['final', 'finally'],
  ['fly', 'flight'],
  ['fog', 'foggy'],
  ['follow', 'following', 'follower'],
  ['fool', 'foolish'],
  ['foreign', 'foreigner'],
  ['forget', 'forgetful', 'unforgettable'],
  ['fortune', 'fortunate', 'fortunately', 'unfortunate', 'unfortunately'],
  ['free', 'freedom', 'freely'],
  ['freeze', 'freezing', 'frozen'],
  ['friend', 'friendly', 'unfriendly', 'friendship'],
  ['frighten', 'frightened', 'frightening'],
  ['fun', 'funny'],
  ['garden', 'gardener', 'gardening'],
  ['gentle', 'gently', 'gentleman'],
  ['gold', 'golden'],
  ['govern', 'government'],
  ['graduate', 'graduation'],
  ['great', 'greatly', 'greatness'],
  ['grow', 'growth'],
  ['happy', 'happily', 'happiness', 'unhappy'],
  ['harm', 'harmful', 'harmless'],
  ['health', 'healthy', 'unhealthy', 'healthily'],
  ['hear', 'hearing'],
  ['heavy', 'heavily'],
  ['help', 'helpful', 'helpless', 'helper'],
  ['hero', 'heroic'],
  ['high', 'highly', 'height'],
  ['history', 'historical', 'historian'],
  ['home', 'homeless', 'homework', 'hometown'],
  ['honest', 'honestly', 'honesty', 'dishonest'],
  ['hope', 'hopeful', 'hopeless'],
  ['hot', 'heat'],
  ['humor', 'humour', 'humorous'],
  ['hungry', 'hunger'],
  ['ice', 'icy'],
  ['ill', 'illness'],
  ['imagine', 'imagination', 'imaginative'],
  ['important', 'importance', 'unimportant'],
  ['improve', 'improvement'],
  ['include', 'including'],
  ['inform', 'information'],
  ['injure', 'injured', 'injury'],
  ['instruct', 'instruction', 'instructor'],
  ['interest', 'interested', 'interesting'],
  ['interview', 'interviewer'],
  ['introduce', 'introduction'],
  ['invent', 'invention', 'inventor'],
  ['invite', 'invitation'],
  ['kind', 'kindly', 'kindness', 'unkind'],
  ['know', 'knowledge', 'known', 'unknown'],
  ['late', 'later', 'lately', 'latest'],
  ['laugh', 'laughter'],
  ['law', 'lawyer'],
  ['lazy', 'laziness', 'lazily'],
  ['lead', 'leader', 'leadership'],
  ['learn', 'learner', 'learning'],
  ['length', 'long'],
  ['library', 'librarian'],
  ['live', 'life', 'alive', 'lively', 'living'],
  ['locate', 'location', 'local'],
  ['lone', 'lonely', 'alone'],
  ['loud', 'loudly', 'aloud'],
  ['love', 'lovely', 'lover'],
  ['luck', 'lucky', 'luckily', 'unlucky', 'unluckily'],
  ['magic', 'magical', 'magician'],
  ['main', 'mainly'],
  ['manage', 'manager', 'management'],
  ['marry', 'married', 'marriage'],
  ['mean', 'meaning', 'meaningful', 'meaningless'],
  ['medicine', 'medical'],
  ['meet', 'meeting'],
  ['memory', 'memorize', 'memorable'],
  ['mix', 'mixture'],
  ['month', 'monthly'],
  ['move', 'movement', 'moving', 'moved'],
  ['music', 'musical', 'musician'],
  ['nation', 'national', 'international', 'nationality'],
  ['nature', 'natural', 'naturally'],
  ['near', 'nearly', 'nearby'],
  ['necessary', 'unnecessary', 'necessarily'],
  ['need', 'needy', 'needless'],
  ['neighbor', 'neighbour', 'neighborhood', 'neighbourhood'],
  ['nervous', 'nervously'],
  ['noise', 'noisy', 'noisily'],
  ['north', 'northern'],
  ['office', 'officer', 'official'],
  ['open', 'opening', 'openly'],
  ['operate', 'operation', 'operator'],
  ['organize', 'organise', 'organization', 'organisation'],
  ['own', 'owner', 'ownership'],
  ['pain', 'painful', 'painless'],
  ['paint', 'painter', 'painting'],
  ['patient', 'patience', 'impatient', 'patiently'],
  ['peace', 'peaceful', 'peacefully'],
  ['perform', 'performance', 'performer'],
  ['person', 'personal', 'personally', 'personality'],
  ['photo', 'photograph', 'photographer', 'photography'],
  ['physics', 'physical', 'physicist'],
  ['piano', 'pianist'],
  ['please', 'pleased', 'pleasant', 'pleasure'],
  ['poem', 'poet', 'poetry'],
  ['polite', 'politely', 'impolite', 'politeness'],
  ['pollute', 'pollution', 'polluted'],
  ['poor', 'poverty'],
  ['popular', 'popularity', 'unpopular'],
  ['possible', 'possibly', 'impossible', 'possibility'],
  ['power', 'powerful', 'powerless'],
  ['practice', 'practise', 'practical'],
  ['predict', 'prediction'],
  ['prefer', 'preference'],
  ['prepare', 'preparation'],
  ['present', 'presentation'],
  ['press', 'pressure'],
  ['pride', 'proud', 'proudly'],
  ['print', 'printer', 'printing'],
  ['prison', 'prisoner'],
  ['probable', 'probably'],
  ['produce', 'product', 'production', 'producer'],
  ['profession', 'professional'],
  ['program', 'programme', 'programmer'],
  ['pronounce', 'pronunciation'],
  ['proper', 'properly'],
  ['protect', 'protection', 'protective'],
  ['public', 'publicly'],
  ['punish', 'punishment'],
  ['quick', 'quickly'],
  ['quiet', 'quietly'],
  ['rain', 'rainy'],
  ['read', 'reader', 'reading'],
  ['real', 'really', 'realize', 'realise', 'reality'],
  ['reason', 'reasonable'],
  ['recent', 'recently'],
  ['record', 'recorder', 'recording'],
  ['recycle', 'recycling'],
  ['regular', 'regularly'],
  ['relate', 'relation', 'relationship', 'relative'],
  ['relax', 'relaxed', 'relaxing'],
  ['rely', 'reliable'],
  ['report', 'reporter'],
  ['require', 'requirement'],
  ['research', 'researcher'],
  ['respect', 'respectful'],
  ['respond', 'response', 'responsible', 'responsibility'],
  ['review', 'reviewer'],
  ['rich', 'enrich'],
  ['ride', 'rider'],
  ['rob', 'robber', 'robbery'],
  ['run', 'runner', 'running'],
  ['sad', 'sadly', 'sadness'],
  ['safe', 'safely', 'safety', 'unsafe'],
  ['sail', 'sailor', 'sailing'],
  ['sale', 'sell', 'seller'],
  ['salt', 'salty'],
  ['satisfy', 'satisfied', 'satisfying', 'satisfaction'],
  ['save', 'saving', 'savings'],
  ['say', 'saying'],
  ['science', 'scientist', 'scientific'],
  ['second', 'secondary', 'secondly'],
  ['secret', 'secretly'],
  ['select', 'selection'],
  ['self', 'selfish', 'selfless'],
  ['sense', 'sensible', 'sensitive'],
  ['separate', 'separately', 'separation'],
  ['serious', 'seriously'],
  ['serve', 'service', 'servant'],
  ['settle', 'settler', 'settlement'],
  ['shine', 'shiny'],
  ['shop', 'shopper', 'shopping'],
  ['short', 'shortly', 'shorten', 'shortage'],
  ['shy', 'shyness'],
  ['sick', 'sickness'],
  ['sign', 'signature'],
  ['silent', 'silence', 'silently'],
  ['similar', 'similarity', 'similarly'],
  ['simple', 'simply', 'simplify'],
  ['sing', 'singer', 'singing', 'song'],
  ['skill', 'skilled', 'skillful'],
  ['sleep', 'sleepy', 'asleep'],
  ['slow', 'slowly'],
  ['smile', 'smiling'],
  ['smoke', 'smoker', 'smoking'],
  ['snow', 'snowy'],
  ['social', 'society'],
  ['soft', 'softly'],
  ['solve', 'solution'],
  ['south', 'southern'],
  ['speak', 'speaker', 'speech'],
  ['special', 'specially', 'especial', 'especially'],
  ['spell', 'spelling'],
  ['sport', 'sporty'],
  ['strange', 'stranger', 'strangely'],
  ['strong', 'strongly', 'strength'],
  ['study', 'student'],
  ['succeed', 'success', 'successful', 'successfully'],
  ['sudden', 'suddenly'],
  ['suggest', 'suggestion'],
  ['suit', 'suitable'],
  ['sun', 'sunny', 'sunshine', 'sunlight'],
  ['support', 'supporter'],
  ['sure', 'surely', 'ensure'],
  ['surprise', 'surprised', 'surprising', 'surprisingly'],
  ['survive', 'survival', 'survivor'],
  ['swim', 'swimmer', 'swimming'],
  ['taste', 'tasty'],
  ['teach', 'teacher', 'teaching'],
  ['technology', 'technological'],
  ['terrible', 'terribly'],
  ['thank', 'thankful', 'thanks'],
  ['think', 'thought', 'thoughtful', 'thinker'],
  ['thirst', 'thirsty'],
  ['tire', 'tired', 'tiring'],
  ['tour', 'tourist', 'tourism'],
  ['tradition', 'traditional', 'traditionally'],
  ['train', 'trainer', 'training'],
  ['translate', 'translation', 'translator'],
  ['transport', 'transportation'],
  ['travel', 'traveler', 'traveller'],
  ['treat', 'treatment'],
  ['true', 'truly', 'truth'],
  ['type', 'typical', 'typist'],
  ['understand', 'understanding', 'misunderstand'],
  ['use', 'useful', 'useless', 'user', 'reuse', 'used'],
  ['usual', 'usually', 'unusual'],
  ['value', 'valuable'],
  ['vary', 'various', 'variety'],
  ['violin', 'violinist'],
  ['visit', 'visitor'],
  ['volunteer', 'voluntary'],
  ['wait', 'waiter', 'waitress'],
  ['wake', 'awake'],
  ['warm', 'warmth', 'warmly'],
  ['warn', 'warning'],
  ['water', 'watery'],
  ['weak', 'weakness', 'weakly'],
  ['wealth', 'wealthy'],
  ['week', 'weekly', 'weekend', 'weekday'],
  ['weigh', 'weight'],
  ['west', 'western'],
  ['wide', 'widely', 'width'],
  ['win', 'winner'],
  ['wind', 'windy'],
  ['wise', 'wisely', 'wisdom'],
  ['wonder', 'wonderful', 'wonderfully'],
  ['wood', 'wooden'],
  ['wool', 'woolen', 'woollen'],
  ['work', 'worker', 'working', 'homework', 'housework'],
  ['worry', 'worried', 'worrying'],
  ['worth', 'worthy'],
  ['write', 'writer', 'writing'],
  ['year', 'yearly'],
  ['young', 'youth'],
];

const SUFFIXES = [
  'isation', 'ization', 'fulness', 'lessness', 'atively', 'ically', 'ously', 'fully', 'lessly',
  'ation', 'ition', 'ment', 'ness', 'ship', 'hood', 'able', 'ible', 'less', 'ward', 'ence', 'ance',
  'tion', 'sion', 'tive', 'sive', 'ical', 'ious', 'eous', 'ing', 'ful', 'ity', 'ist', 'ism', 'ive',
  'ous', 'ish', 'ize', 'ise', 'ify', 'ery', 'ary', 'ory', 'al', 'ic', 'er', 'or', 'ly', 'en', 'th', 'y',
];

function stemWord(en: string): string {
  let s = en.toLowerCase();
  if (!/^[a-z]{4,}$/.test(s)) return s;
  for (const suf of SUFFIXES) {
    if (s.endsWith(suf) && s.length - suf.length >= 3) {
      s = s.slice(0, -suf.length);
      if (s.endsWith('i') && s.length >= 4) s = s.slice(0, -1) + 'y';
      break;
    }
  }
  return s;
}

let familyIndex: Map<string, Word[]> | null = null;

function buildIndex(): Map<string, Word[]> {
  const byEn = new Map<string, Word>();
  for (const w of WORDS) {
    const key = w.en.toLowerCase();
    if (!byEn.has(key)) byEn.set(key, w);
  }

  const adj = new Map<string, Set<string>>();
  const linkGroup = (ens: readonly string[]) => {
    const valid = ens.map((e) => e.toLowerCase()).filter((e) => byEn.has(e));
    if (valid.length < 2) return;
    for (const a of valid) {
      let set = adj.get(a);
      if (!set) {
        set = new Set();
        adj.set(a, set);
      }
      for (const b of valid) {
        if (b !== a) set.add(b);
      }
    }
  };

  for (const group of CURATED_FAMILIES) {
    linkGroup(group);
  }

  // Supplement with conservative automatic suffix stemming (stem >= 4 chars)
  const byStem = new Map<string, string[]>();
  for (const key of byEn.keys()) {
    if (!/^[a-z]{4,}$/.test(key)) continue;
    const stem = stemWord(key);
    if (stem.length < 4) continue;
    const list = byStem.get(stem) ?? [];
    list.push(key);
    byStem.set(stem, list);
  }
  for (const [stem, list] of byStem) {
    if (list.length < 2 || list.length > 8) continue;
    // Require the stem itself (or stem + 'e') to be a known word, avoiding false collisions
    if (!byEn.has(stem) && !byEn.has(stem + 'e')) continue;
    linkGroup(list);
  }

  const out = new Map<string, Word[]>();
  for (const [en, peers] of adj) {
    const w = byEn.get(en);
    if (!w) continue;
    const list = [...peers]
      .map((p) => byEn.get(p)!)
      .filter((p) => p.id !== w.id)
      .sort((a, b) => a.en.length - b.en.length)
      .slice(0, 6);
    if (list.length) out.set(w.id, list);
  }
  return out;
}

/** Return up to 6 related words in the same morphological word family (excluding the word itself). */
export function wordFamily(wordId: string): Word[] {
  if (!familyIndex) familyIndex = buildIndex();
  return familyIndex.get(wordId) ?? [];
}
