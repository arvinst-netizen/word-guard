import { buildMicroStory } from '../core/content/stories';
import { petState } from '../core/rewards';
import { track } from './analytics';
import { ctx } from './context';
import { isDialogOpen } from './ui/dialog';

let open = false;

/**
 * 60-second interactive adventure micro-story modal.
 * Uses the player's pet name + unit/recent vocabulary with audio playback and 2 mini-quiz questions.
 */
export function openMicroStoryDialog(wordIds: string[], onBonus?: (xp: number) => void): void {
  if (open || isDialogOpen()) return;
  open = true;

  const pet = petState(ctx().engine);
  const story = buildMicroStory(wordIds, pet?.name ?? ctx().activeProfile.name);
  let showZh = false;
  let solved = 0;
  let claimed = false;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string) => {
    const node = document.createElement(tag);
    node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  };

  const shade = el(
    'div',
    'position:fixed;inset:0;z-index:1100;background:rgba(58,40,24,.58);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;',
  );
  const box = el(
    'div',
    'background:#fff4dc;border:4px solid #4a3426;border-radius:18px;max-width:580px;width:100%;max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:18px;box-sizing:border-box;color:#4a3426;',
  );

  const head = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:8px;');
  head.appendChild(el('div', 'font-size:21px;font-weight:700;', `📖 ${story.title}`));
  const zhBtn = el(
    'button',
    'font-size:13px;padding:5px 10px;border-radius:10px;border:2px solid #4a3426;background:#fff;color:#4a3426;cursor:pointer;font-weight:600;',
    '显示中文翻译',
  );
  zhBtn.type = 'button';
  head.appendChild(zhBtn);
  box.appendChild(head);

  box.appendChild(
    el(
      'div',
      'font-size:13px;color:#7a5a40;',
      `本篇关键词：${story.keywords.map((w) => w.en).join(' · ')}（点击任意英文句子可朗读）`,
    ),
  );

  const zhNodes: HTMLElement[] = [];
  const storyBox = el('div', 'background:#fff;border:2px solid #d4c5ab;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px;');
  for (const line of story.lines) {
    const p = el('div', 'cursor:pointer;padding:6px 8px;border-radius:8px;background:#fffbf2;border:1px solid #f0e4cc;');
    p.appendChild(el('div', 'font-size:16px;line-height:1.5;font-weight:600;color:#2b2118;', `🔊 ${line.en}`));
    const zh = el('div', 'font-size:13px;color:#7a5a40;margin-top:3px;display:none;', line.zh);
    zhNodes.push(zh);
    p.appendChild(zh);
    p.addEventListener('click', () => {
      ctx().platform.speech.say(line.en, { interrupt: true });
    });
    storyBox.appendChild(p);
  }
  box.appendChild(storyBox);

  zhBtn.addEventListener('click', () => {
    showZh = !showZh;
    zhBtn.textContent = showZh ? '隐藏中文翻译' : '显示中文翻译';
    zhNodes.forEach((n) => (n.style.display = showZh ? 'block' : 'none'));
  });

  // 2 Interactive comprehension questions
  const quizTitle = el('div', 'font-size:16px;font-weight:700;margin-top:4px;', '🎯 读懂故事答对 2 题，领 +150 经验宝箱！');
  box.appendChild(quizTitle);

  const rewardBanner = el('div', 'font-size:15px;font-weight:700;color:#2fa866;min-height:22px;', '');

  story.questions.forEach((q, qi) => {
    const qBox = el('div', 'background:#fffdf7;border:2px solid #d4c5ab;border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px;');
    qBox.appendChild(el('div', 'font-size:15px;font-weight:600;', `${qi + 1}. ${q.prompt}`));
    const row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    const tip = el('div', 'font-size:13px;color:#7a5a40;display:none;', q.tip);
    let done = false;

    q.options.forEach((opt, oi) => {
      const b = el(
        'button',
        'font-size:15px;padding:7px 14px;border-radius:10px;border:2px solid #4a3426;background:#fff;color:#4a3426;cursor:pointer;font-weight:600;',
        opt,
      );
      b.type = 'button';
      b.addEventListener('click', () => {
        if (done) return;
        done = true;
        const ok = oi === q.answer;
        b.style.background = ok ? '#2fa866' : '#e0484d';
        b.style.color = '#fff';
        tip.style.display = 'block';
        tip.style.color = ok ? '#2fa866' : '#c0392b';
        tip.textContent = (ok ? '✓ 答对了！' : '✗ 没关系，') + q.tip;
        ctx().platform.sfx.play(ok ? 'correct' : 'wrong');
        if (ok) solved++;
        if (solved >= story.questions.length && !claimed) {
          claimed = true;
          ctx().engine.addXp(150);
          void ctx().save();
          ctx().platform.sfx.play('win');
          track('micro_story_complete', { words: story.keywords.length });
          rewardBanner.textContent = '🎉 冒险通关！已领取 +150 经验宝箱！';
          onBonus?.(150);
        }
      });
      row.appendChild(b);
    });
    qBox.append(row, tip);
    box.appendChild(qBox);
  });

  box.appendChild(rewardBanner);

  const closeRow = el('div', 'display:flex;justify-content:flex-end;');
  const closeBtn = el(
    'button',
    'font-size:16px;padding:9px 20px;border-radius:12px;border:3px solid #4a3426;cursor:pointer;background:#f08a3c;color:#fff;font-weight:700;',
    '完成阅读',
  );
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => {
    open = false;
    shade.remove();
  });
  closeRow.appendChild(closeBtn);
  box.appendChild(closeRow);
  shade.appendChild(box);
  document.body.appendChild(shade);
}
