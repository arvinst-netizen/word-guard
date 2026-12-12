import { shuffle, type Rng } from '../rng';
import { PHONICS_DRILLS, PHRASE_DRILLS } from './phrases-phonics';

export type ExamDrillMode = 'confusable' | 'wordform' | 'phrases' | 'phonics';

export interface ExamDrillItem {
  /** Sentence with ___ blank. */
  prompt: string;
  /** Optional base word cue (for wordform transformation drills). */
  cue?: string;
  /** Four candidate choices. */
  options: [string, string, string, string];
  /** Index 0..3 of the correct option. */
  answer: number;
  /** Short Chinese explanation shown after answering. */
  tip: string;
  /** Optional English word to pronounce. */
  word?: string;
}

/**
 * Curated Shanghai Zhongkao high-frequency confusable pairs/groups (形近/近义易混词辨析).
 */
export const CONFUSABLE_DRILLS: readonly ExamDrillItem[] = [
  {
    prompt: 'Please keep ___ in the library.',
    options: ['quiet', 'quite', 'quick', 'quit'],
    answer: 0,
    tip: 'quiet 形容词“安静的”；quite 副词“相当、非常”。',
    word: 'quiet',
  },
  {
    prompt: 'The movie is ___ interesting. I want to see it again.',
    options: ['quite', 'quiet', 'quick', 'queen'],
    answer: 0,
    tip: 'quite 修饰形容词表示“相当、很”；quiet 是“安静的”。',
    word: 'quite',
  },
  {
    prompt: 'Can I ___ your dictionary for a minute?',
    options: ['borrow', 'lend', 'keep', 'return'],
    answer: 0,
    tip: 'borrow“借入”（主语借进）；lend“借出”（lend sth to sb）。',
    word: 'borrow',
  },
  {
    prompt: 'Could you ___ me your umbrella? It is raining.',
    options: ['lend', 'borrow', 'use', 'bring'],
    answer: 0,
    tip: 'lend sb sth“把某物借给某人”；borrow 是“向别人借”。',
    word: 'lend',
  },
  {
    prompt: 'Bad weather may ___ our plan for the school trip.',
    options: ['affect', 'effect', 'effort', 'afford'],
    answer: 0,
    tip: 'affect 动词“影响”；effect 名词“效果/影响”；effort“努力”。',
    word: 'affect',
  },
  {
    prompt: 'The new rule has a good ___ on students.',
    options: ['effect', 'affect', 'effort', 'offer'],
    answer: 0,
    tip: 'have an effect on 固定搭配“对……有影响”（effect 为名词）。',
    word: 'effect',
  },
  {
    prompt: 'Everyone passed the exam ___ Tom, because he was ill.',
    options: ['except', 'accept', 'expect', 'besides'],
    answer: 0,
    tip: 'except“除……之外（不包括）”；accept 动词“接受”；expect“期待”。',
    word: 'except',
  },
  {
    prompt: 'She was happy to ___ the invitation to the party.',
    options: ['accept', 'except', 'expect', 'respect'],
    answer: 0,
    tip: 'accept 动词“欣然接受”；except 介词“除了”。',
    word: 'accept',
  },
  {
    prompt: 'The old man lives ___, but he never feels ___.',
    options: ['alone; lonely', 'lonely; alone', 'alone; alone', 'lonely; lonely'],
    answer: 0,
    tip: 'alone 侧重客观“独自一人”；lonely 侧重内心“孤独、寂寞”。',
    word: 'lonely',
  },
  {
    prompt: 'Please ___ your hand if you know the answer.',
    options: ['raise', 'rise', 'lift', 'arise'],
    answer: 0,
    tip: 'raise 及物动词“举起（手）/筹集”；rise 不及物“上升（太阳、价格）”。',
    word: 'raise',
  },
  {
    prompt: 'The sun ___ in the east and sets in the west.',
    options: ['rises', 'raises', 'lifts', 'grows'],
    answer: 0,
    tip: 'rise 不及物动词，主语自己上升；raise 后必须接宾语。',
    word: 'rise',
  },
  {
    prompt: 'I ___ two hours finishing my homework yesterday.',
    options: ['spent', 'cost', 'took', 'paid'],
    answer: 0,
    tip: '人 + spend + 时间 + doing；It takes sb + 时间 + to do；物 + cost + 钱。',
    word: 'spend',
  },
  {
    prompt: 'This new bike ___ my father 1,200 yuan.',
    options: ['cost', 'spent', 'paid', 'took'],
    answer: 0,
    tip: '物作主语表示“花费金钱”用 cost（过去式仍为 cost）。',
    word: 'cost',
  },
  {
    prompt: 'My teacher gave me some useful ___ on learning English.',
    options: ['advice', 'advise', 'advices', 'suggest'],
    answer: 0,
    tip: 'advice 不可数名词“建议”（不能加 s）；advise 是动词。',
    word: 'advice',
  },
  {
    prompt: 'Doctors ___ us to drink more water every day.',
    options: ['advise', 'advice', 'suggest', 'notice'],
    answer: 0,
    tip: 'advise sb to do sth“建议某人做某事”；suggest 不能接 sb to do。',
    word: 'advise',
  },
  {
    prompt: 'We walked ___ the forest and saw a small lake.',
    options: ['through', 'though', 'thought', 'across'],
    answer: 0,
    tip: 'through 介词“从内部穿过（森林/隧道）”；though 连词“虽然”；across“从表面横过”。',
    word: 'through',
  },
  {
    prompt: '___ it was raining heavily, they kept playing football.',
    options: ['Though', 'Through', 'Thought', 'Because'],
    answer: 0,
    tip: 'Though 引导让步状语从句“虽然、尽管”（不能与 but 连用）。',
    word: 'though',
  },
  {
    prompt: 'Can you tell me ___ it will rain tomorrow?',
    options: ['whether', 'weather', 'where', 'what'],
    answer: 0,
    tip: 'whether 连词“是否”；weather 名词“天气”。',
    word: 'whether',
  },
  {
    prompt: 'What would you like for ___ after dinner, cake or ice cream?',
    options: ['dessert', 'desert', 'dish', 'diet'],
    answer: 0,
    tip: 'dessert（两个 s）“甜点”；desert（一个 s）“沙漠”。',
    word: 'dessert',
  },
  {
    prompt: 'She keeps a ___ every night to record her school life.',
    options: ['diary', 'dairy', 'daily', 'delay'],
    answer: 0,
    tip: 'keep a diary“写日记”；dairy“乳制品的”；daily“每日的”。',
    word: 'diary',
  },
  {
    prompt: 'It is important to ___ to the new school quickly.',
    options: ['adapt', 'adopt', 'adult', 'admit'],
    answer: 0,
    tip: 'adapt to“适应”；adopt“收养/采纳”；admit“承认”。',
    word: 'adapt',
  },
  {
    prompt: 'Edison ___ the electric light bulb in 1879.',
    options: ['invented', 'discovered', 'found', 'created'],
    answer: 0,
    tip: 'invent“发明原本不存在的东西”；discover“发现原本已存在的事物”。',
    word: 'invent',
  },
  {
    prompt: 'Class Two ___ our team in the basketball match yesterday.',
    options: ['beat', 'won', 'hit', 'lost'],
    answer: 0,
    tip: 'beat + 对手/队伍“打败”；win + 比赛/奖牌“赢得”。',
    word: 'beat',
  },
  {
    prompt: 'He studies very ___, so he ___ ever fails a test.',
    options: ['hard; hardly', 'hardly; hard', 'hard; hard', 'hardly; hardly'],
    answer: 0,
    tip: 'hard 副词“努力地”；hardly 否定副词“几乎不”。',
    word: 'hardly',
  },
  {
    prompt: 'Please read the poem ___ so that everyone can hear you.',
    options: ['aloud', 'loudly', 'noise', 'noisy'],
    answer: 0,
    tip: 'read aloud“大声朗读（出声）”；loudly 侧重声音响亮、有时带喧闹感。',
    word: 'aloud',
  },
  {
    prompt: 'Shanghai is famous ___ the Oriental Pearl Tower.',
    options: ['for', 'as', 'with', 'to'],
    answer: 0,
    tip: 'be famous for“因……而闻名（特产/地标）”；be famous as“作为……闻名（身份）”。',
    word: 'famous',
  },
  {
    prompt: 'Sit ___ me and let us share this textbook.',
    options: ['beside', 'besides', 'behind', 'between'],
    answer: 0,
    tip: 'beside 介词“在……旁边”；besides“除……之外（还有）”。',
    word: 'beside',
  },
  {
    prompt: 'The secret is just ___ you and me.',
    options: ['between', 'among', 'beside', 'during'],
    answer: 0,
    tip: 'between 用于两者之间（between A and B）；among 用于三者或以上之间。',
    word: 'between',
  },
  {
    prompt: 'I ___ if you could help me carry this box.',
    options: ['wonder', 'wander', 'wait', 'warn'],
    answer: 0,
    tip: 'wonder“想知道/纳闷”；wander“漫步、闲逛”。',
    word: 'wonder',
  },
  {
    prompt: 'Remember to ___ your homework to school tomorrow.',
    options: ['bring', 'take', 'carry', 'fetch'],
    answer: 0,
    tip: 'bring“带来（朝说话人方向）”；take“带走（远离说话人）”。',
    word: 'bring',
  },
  {
    prompt: 'He plans to study ___ in London next year.',
    options: ['abroad', 'aboard', 'broad', 'board'],
    answer: 0,
    tip: 'abroad“在国外/出国”；aboard“在船/飞机上”；broad“宽阔的”。',
    word: 'abroad',
  },
  {
    prompt: 'My father will ___ an important meeting tomorrow morning.',
    options: ['attend', 'join', 'take', 'enter'],
    answer: 0,
    tip: 'attend + 会议/婚礼/课程“出席”；join + 组织/人“加入”。',
    word: 'attend',
  },
];

/**
 * Curated Shanghai Zhongkao "用所给单词的适当形式填空" (词性转换填空) drills.
 */
export const WORDFORM_DRILLS: readonly ExamDrillItem[] = [
  {
    prompt: 'We should improve our ___ to solve problems by ourselves.',
    cue: 'able',
    options: ['ability', 'able', 'unable', 'ably'],
    answer: 0,
    tip: '形容词性物主代词 our 后接名词：able → ability（能力）。',
    word: 'ability',
  },
  {
    prompt: 'Students take part in many after-school ___ every Friday.',
    cue: 'act',
    options: ['activities', 'active', 'action', 'actor'],
    answer: 0,
    tip: 'many 后接可数名词复数：act → activity → activities（活动）。',
    word: 'activity',
  },
  {
    prompt: 'After a long talk, they finally made a wise ___.',
    cue: 'decide',
    options: ['decision', 'decide', 'decided', 'decisive'],
    answer: 0,
    tip: 'make a decision 固定搭配，形容词 wise 后接名词 decision。',
    word: 'decision',
  },
  {
    prompt: 'Work hard and you will be ___ in the end.',
    cue: 'succeed',
    options: ['successful', 'success', 'successfully', 'succeed'],
    answer: 0,
    tip: 'be 动词后作表语用形容词：succeed → successful（成功的）。',
    word: 'successful',
  },
  {
    prompt: 'The smartphone is one of the greatest ___ of modern times.',
    cue: 'invent',
    options: ['inventions', 'inventors', 'invent', 'invented'],
    answer: 0,
    tip: 'one of the + 最高级 + 名词复数；指“发明物”用 inventions（inventor 是发明家）。',
    word: 'invention',
  },
  {
    prompt: 'Yuan Longping was a world-famous ___.',
    cue: 'science',
    options: ['scientist', 'scientific', 'science', 'scientists'],
    answer: 0,
    tip: '不定冠词 a 后接单数职业名词：science → scientist（科学家）。',
    word: 'scientist',
  },
  {
    prompt: 'You must drive ___ on rainy days.',
    cue: 'care',
    options: ['carefully', 'careful', 'careless', 'care'],
    answer: 0,
    tip: '修饰动词 drive 用副词，结合句意“雨天应小心驾驶”→ carefully。',
    word: 'carefully',
  },
  {
    prompt: 'He made a ___ mistake and lost five points in the test.',
    cue: 'care',
    options: ['careless', 'careful', 'carefully', 'care'],
    answer: 0,
    tip: '修饰名词 mistake 且导致丢分，应用否定形容词 careless（粗心的）。',
    word: 'careless',
  },
  {
    prompt: 'Eating more vegetables is good for your ___.',
    cue: 'healthy',
    options: ['health', 'healthy', 'unhealthy', 'healthily'],
    answer: 0,
    tip: '形容词性物主代词 your 后接不可数名词 health（健康）。',
    word: 'health',
  },
  {
    prompt: 'Air ___ is a serious problem in many big cities.',
    cue: 'pollute',
    options: ['pollution', 'pollute', 'polluted', 'polluting'],
    answer: 0,
    tip: '作主语表示“空气污染”，需名词形式 pollution。',
    word: 'pollution',
  },
  {
    prompt: 'The children are playing ___ in the park.',
    cue: 'happy',
    options: ['happily', 'happy', 'happiness', 'unhappy'],
    answer: 0,
    tip: '修饰动词 playing 用副词：happy 变 y 为 i 加 ly → happily。',
    word: 'happily',
  },
  {
    prompt: 'Reading books can give us a lot of ___.',
    cue: 'know',
    options: ['knowledge', 'known', 'knowing', 'know'],
    answer: 0,
    tip: 'a lot of 后接名词：know → knowledge（不可数名词“知识”）。',
    word: 'knowledge',
  },
  {
    prompt: 'Always tell the ___, and people will trust you.',
    cue: 'true',
    options: ['truth', 'truly', 'true', 'trust'],
    answer: 0,
    tip: 'tell the truth 固定搭配“说实话”（the 后接名词 truth）。',
    word: 'truth',
  },
  {
    prompt: 'Do you know the exact ___ of the Shanghai Tower?',
    cue: 'high',
    options: ['height', 'high', 'highly', 'higher'],
    answer: 0,
    tip: 'the + 形容词 exact 后接名词：high → height（高度）。',
    word: 'height',
  },
  {
    prompt: 'She exercises every day to control her ___.',
    cue: 'weigh',
    options: ['weight', 'weigh', 'heavy', 'weights'],
    answer: 0,
    tip: 'her 后接名词：weigh（动词称重）→ weight（名词体重）。',
    word: 'weight',
  },
  {
    prompt: 'Can you tell the ___ between these two pictures?',
    cue: 'different',
    options: ['difference', 'different', 'differently', 'differ'],
    answer: 0,
    tip: '冠词 the 后接名词：different → difference（差异）。',
    word: 'difference',
  },
  {
    prompt: 'Everyone should know the ___ of protecting the earth.',
    cue: 'important',
    options: ['importance', 'important', 'importantly', 'unimportant'],
    answer: 0,
    tip: 'the importance of“……的重要性”，用名词 importance。',
    word: 'importance',
  },
  {
    prompt: 'Road ___ comes first when we cross the street.',
    cue: 'safe',
    options: ['safety', 'safe', 'safely', 'save'],
    answer: 0,
    tip: 'road safety“道路安全”，作主语用名词 safety。',
    word: 'safety',
  },
  {
    prompt: 'Thank you for your ___. I will never forget it.',
    cue: 'kind',
    options: ['kindness', 'kind', 'kindly', 'unkind'],
    answer: 0,
    tip: 'your 后接名词：kind → kindness（善良/好意）。',
    word: 'kindness',
  },
  {
    prompt: 'It is ___ to talk with your mouth full of food.',
    cue: 'polite',
    options: ['impolite', 'polite', 'politely', 'politeness'],
    answer: 0,
    tip: '嘴里塞满食物说话是“不礼貌的”，加否定前缀 im- → impolite。',
    word: 'impolite',
  },
  {
    prompt: 'He spoke ___ to the old lady and helped her carry the bag.',
    cue: 'polite',
    options: ['politely', 'polite', 'impolite', 'politeness'],
    answer: 0,
    tip: '修饰动词 spoke 用副词：polite → politely（有礼貌地）。',
    word: 'politely',
  },
  {
    prompt: 'Nothing is ___ if you put your heart into it.',
    cue: 'possible',
    options: ['impossible', 'possible', 'possibly', 'possibility'],
    answer: 0,
    tip: '句意“世上无难事（没有什么是做不到的）”，用反义形容词 impossible。',
    word: 'impossible',
  },
  {
    prompt: 'We should speak ___ to our parents and teachers.',
    cue: 'patient',
    options: ['patiently', 'patient', 'patience', 'impatient'],
    answer: 0,
    tip: '修饰动词 speak 用副词 patiently（耐心地）。',
    word: 'patiently',
  },
  {
    prompt: 'Teaching young children requires a lot of ___.',
    cue: 'patient',
    options: ['patience', 'patient', 'patiently', 'impatient'],
    answer: 0,
    tip: 'a lot of 后接名词：patient → patience（耐心）。',
    word: 'patience',
  },
  {
    prompt: 'Mid-Autumn Festival is a ___ Chinese festival.',
    cue: 'tradition',
    options: ['traditional', 'tradition', 'traditionally', 'traditions'],
    answer: 0,
    tip: '修饰名词 festival 用形容词：tradition → traditional（传统的）。',
    word: 'traditional',
  },
  {
    prompt: 'Shanghai is a modern ___ city with visitors from all over the world.',
    cue: 'nation',
    options: ['international', 'national', 'nation', 'nationality'],
    answer: 0,
    tip: '结合后文“来自世界各地的游客”，用形容词 international（国际化的）。',
    word: 'international',
  },
  {
    prompt: 'Mozart was a great ___ who wrote hundreds of pieces of music.',
    cue: 'music',
    options: ['musician', 'musical', 'music', 'musicians'],
    answer: 0,
    tip: 'a great 后接单数职业名词：music → musician（音乐家）。',
    word: 'musician',
  },
  {
    prompt: 'The ___ of the dog made the little boy very sad.',
    cue: 'die',
    options: ['death', 'dead', 'die', 'dying'],
    answer: 0,
    tip: 'the + 名词 + of：die → death（死亡）。',
    word: 'death',
  },
  {
    prompt: 'We were all ___ to hear the ___ news.',
    cue: 'excite',
    options: ['excited; exciting', 'exciting; excited', 'excited; excited', 'exciting; exciting'],
    answer: 0,
    tip: '修饰人感到兴奋用 excited；修饰物令人兴奋用 exciting。',
    word: 'excited',
  },
  {
    prompt: 'You have no ___ but to try your best.',
    cue: 'choose',
    options: ['choice', 'choose', 'chosen', 'chose'],
    answer: 0,
    tip: 'have no choice but to do“别无选择只能做……”，名词 choice。',
    word: 'choice',
  },
  {
    prompt: 'He is a ___ boy and always thinks of new ideas.',
    cue: 'create',
    options: ['creative', 'create', 'creation', 'creator'],
    answer: 0,
    tip: '修饰名词 boy 用形容词 creative（有创造力的）。',
    word: 'creative',
  },
  {
    prompt: 'The ___ between the two countries has grown stronger.',
    cue: 'friend',
    options: ['friendship', 'friendly', 'friend', 'unfriendly'],
    answer: 0,
    tip: 'the 后接抽象名词：friend → friendship（友谊）。',
    word: 'friendship',
  },
  {
    prompt: '___, nobody was hurt in the traffic accident.',
    cue: 'luck',
    options: ['Luckily', 'Lucky', 'Unlucky', 'Unluckily'],
    answer: 0,
    tip: '位于句首修饰整个句子用副词，且“没人受伤”是好事 → Luckily（幸运地）。',
    word: 'luckily',
  },
  {
    prompt: 'With the rapid ___ of AI, our life is changing fast.',
    cue: 'develop',
    options: ['development', 'develop', 'developing', 'developed'],
    answer: 0,
    tip: 'with the development of“随着……的发展”，用名词 development。',
    word: 'development',
  },
  {
    prompt: 'It is ___ to bring a map when you visit a new city.',
    cue: 'use',
    options: ['useful', 'useless', 'use', 'used'],
    answer: 0,
    tip: 'it is + 形容词 + to do，带地图是“有用的” → useful。',
    word: 'useful',
  },
  {
    prompt: 'Good ___ between parents and children is very important.',
    cue: 'communicate',
    options: ['communication', 'communicate', 'communicating', 'communicated'],
    answer: 0,
    tip: '形容词 good 后作主语需名词：communicate → communication（沟通）。',
    word: 'communication',
  },
  {
    prompt: 'Be careful! The ice on the lake is ___ to walk on.',
    cue: 'danger',
    options: ['dangerous', 'danger', 'dangerously', 'endanger'],
    answer: 0,
    tip: 'be 动词后作表语用形容词 dangerous（危险的）。',
    word: 'dangerous',
  },
  {
    prompt: 'We should take action to solve ___ problems.',
    cue: 'environment',
    options: ['environmental', 'environment', 'environments', 'environmentally'],
    answer: 0,
    tip: '修饰名词 problems 用形容词 environmental（环境的）。',
    word: 'environmental',
  },
];

/** Pick N drills in shuffled order, with each item's 4 options also shuffled cleanly. */
export function pickExamDrills(mode: ExamDrillMode, count: number, rng: Rng): ExamDrillItem[] {
  const pool =
    mode === 'confusable'
      ? CONFUSABLE_DRILLS
      : mode === 'wordform'
        ? WORDFORM_DRILLS
        : mode === 'phrases'
          ? PHRASE_DRILLS
          : PHONICS_DRILLS;
  const picked = shuffle([...pool], rng).slice(0, Math.min(count, pool.length));
  return picked.map((item) => {
    const indices = shuffle([0, 1, 2, 3], rng);
    const options = indices.map((i) => item.options[i]) as [string, string, string, string];
    const answer = indices.indexOf(item.answer);
    return { ...item, options, answer };
  });
}
