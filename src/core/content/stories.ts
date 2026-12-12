import { wordById, type Word } from './words';

export interface StoryQuestion {
  prompt: string;
  options: [string, string, string];
  answer: number;
  tip: string;
}

export interface MicroStory {
  title: string;
  lines: { en: string; zh: string }[];
  keywords: Word[];
  questions: StoryQuestion[];
}

/**
 * Build a 60-second interactive adventure micro-story using words the player just practiced
 * plus their pet's name, turning isolated word recall into comprehensible reading (i+1).
 */
export function buildMicroStory(wordIds: string[], petName = '小守卫'): MicroStory {
  const unique = [...new Set(wordIds)]
    .map((id) => {
      try {
        return wordById(id);
      } catch {
        return null;
      }
    })
    .filter((w): w is Word => !!w);

  const picked = unique.slice(0, 4);
  while (picked.length < 4) {
    const fallback = ['apple', 'star', 'friend', 'happy'][picked.length];
    picked.push(wordById(fallback));
  }

  const [w0, w1, w2, w3] = picked;
  const hero = petName.trim() || '小守卫';

  const lines: { en: string; zh: string }[] = [
    {
      en: `One sunny morning, ${hero} opened the castle gate and found a glowing note about "${w0.en}".`,
      zh: `一个阳光明媚的早晨，${hero}打开城堡大门，发现一张写着“${w0.short}”的发光纸条。`,
    },
    {
      en: `"Look! The clue points to ${w1.en} near the magic garden!" ${hero} shouted happily.`,
      zh: `“快看！线索指向魔法花园附近的 ${w1.short}！”${hero}开心地喊道。`,
    },
    {
      en: `On the way, a little monster tried to hide "${w2.en}", but ${hero} spoke it aloud clearly.`,
      zh: `路上，一只小怪想把“${w2.short}”藏起来，但${hero}大声清晰地读出了它。`,
    },
    {
      en: `Finally, "${w3.en}" unlocked the golden chest, and the whole English Castle cheered!`,
      zh: `最后，“${w3.short}”打开了金色宝箱，整座英语城堡欢呼起来！`,
    },
  ];

  const questions: StoryQuestion[] = [
    {
      prompt: `故事里，发光纸条上写的是哪个意思？（"${w0.en}"）`,
      options: [w0.short, w1.short === w0.short ? '月亮' : w1.short, w2.short === w0.short ? '彩虹' : w2.short],
      answer: 0,
      tip: `纸条上的关键词是 ${w0.en}（${w0.zh}）。`,
    },
    {
      prompt: `最后是什么打开了金色宝箱？（"${w3.en}"）`,
      options: [w2.short === w3.short ? '钥匙' : w2.short, w3.short, w0.short === w3.short ? '星星' : w0.short],
      answer: 1,
      tip: `最后一句提到 "${w3.en}"（${w3.zh}）unlocked the golden chest！`,
    },
  ];

  return {
    title: `${hero}的 60 秒冒险微故事`,
    lines,
    keywords: picked,
    questions,
  };
}
