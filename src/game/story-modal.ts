import { buildMicroStory } from '../core/content/stories';
import { petState } from '../core/rewards';
import { track } from './analytics';
import { ctx } from './context';
import { isDialogOpen } from './ui/dialog';
import { createModal } from './ui/modal';
import { uiArtUrl } from './ui-art';

export function openMicroStoryDialog(wordIds: string[], onBonus?: (xp: number) => void): void {
  if (isDialogOpen()) return;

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

  const modal = createModal({
    title: story.title,
    iconUrl: uiArtUrl('icon-book') ?? uiArtUrl('icon-chest') ?? undefined,
    size: 'wide',
  });
  const box = modal.body;

  const head = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;');
  head.appendChild(
    el(
      'div',
      'font-size:13px;color:var(--wg-ink-soft);',
      `本篇关键词：${story.keywords.map((w) => w.en).join(' · ')}（点击英文句子可朗读）`,
    ),
  );
  const zhBtn = el('button', '', '显示中文翻译');
  zhBtn.className = 'wg-btn wg-btn-sm';
  zhBtn.type = 'button';
  head.appendChild(zhBtn);
  box.appendChild(head);

  const zhNodes: HTMLElement[] = [];
  const storyBox = el(
    'div',
    'background:var(--wg-surface-alt);border:2px solid var(--wg-border-soft);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;',
  );
  for (const line of story.lines) {
    const p = el(
      'div',
      'cursor:pointer;padding:8px 10px;border-radius:10px;background:var(--wg-surface-soft);border:1px solid var(--wg-border-soft);',
    );
    p.appendChild(el('div', 'font-size:16px;line-height:1.5;font-weight:600;color:var(--wg-ink);', `🔊 ${line.en}`));
    const zh = el('div', 'font-size:13px;color:var(--wg-ink-soft);margin-top:3px;display:none;', line.zh);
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

  const quizTitle = el('div', 'font-size:16px;font-weight:700;margin-top:2px;', '🎯 读懂故事答对 2 题，领 +150 经验宝箱！');
  box.appendChild(quizTitle);

  const rewardBanner = el('div', 'font-size:15px;font-weight:700;color:var(--wg-green);min-height:22px;', '');

  story.questions.forEach((q, qi) => {
    const qBox = el(
      'div',
      'background:var(--wg-surface-alt);border:2px solid var(--wg-border-soft);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;',
    );
    qBox.appendChild(el('div', 'font-size:15px;font-weight:600;', `${qi + 1}. ${q.prompt}`));
    const row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;');
    const tip = el('div', 'font-size:13px;color:var(--wg-ink-soft);display:none;', q.tip);
    let done = false;

    q.options.forEach((opt, oi) => {
      const b = el('button', '', opt);
      b.className = 'wg-btn wg-btn-sm';
      b.type = 'button';
      b.addEventListener('click', () => {
        if (done) return;
        done = true;
        const ok = oi === q.answer;
        b.style.background = ok ? 'var(--wg-green)' : 'var(--wg-bad)';
        b.style.color = '#fff';
        tip.style.display = 'block';
        tip.style.color = ok ? 'var(--wg-green)' : 'var(--wg-bad)';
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

  const closeBtn = el('button', '', '完成阅读');
  closeBtn.className = 'wg-btn wg-btn-primary';
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => modal.close());
  modal.foot.appendChild(closeBtn);
}
