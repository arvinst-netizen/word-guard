import {
  buildFirstLetterQuestions,
  checkFirstLetterAnswer,
  type FirstLetterQuestion,
} from '../../core/modes/first-letter';
import { syncStreakFreeze } from '../../core/rewards';
import { createRng } from '../../core/rng';
import { track } from '../analytics';
import { ctx } from '../context';
import { el } from '../ui/dom';

const ROUND_SIZE = 10;
const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

/**
 * 原生 DOM 首字母填空战（支持实体键盘 + 移动端防误触软键盘 + 自动记录真实错拼供错因体检）。
 */
export function renderFirstLetterView(host: HTMLElement, onBack: () => void): () => void {
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  const questions: FirstLetterQuestion[] = buildFirstLetterQuestions(ctx().engine, createRng(seed), ROUND_SIZE);
  let index = 0;
  let typed = '';
  let score = 0;
  let correct = 0;
  let combo = 0;
  let bestCombo = 0;
  let locked = false;
  let feedbackText = '';
  let feedbackColor = '';
  const startedAt = ctx().platform.now();
  let timer = 0;

  ctx().platform.music.setMood('calm');

  const pushChar = (ch: string) => {
    if (locked || index >= questions.length) return;
    const q = questions[index];
    if (typed.length >= q.length - 1) return;
    typed += ch;
    feedbackText = '';
    ctx().platform.sfx.play('letter', 1 + typed.length * 0.04);
    render();
  };

  const backspace = () => {
    if (locked || !typed.length) return;
    typed = typed.slice(0, -1);
    ctx().platform.sfx.play('tap');
    render();
  };

  const giveHint = () => {
    if (locked || index >= questions.length) return;
    const q = questions[index];
    const rest = q.answer.slice(1);
    let prefix = '';
    for (let i = 0; i < typed.length && i < rest.length; i++) {
      if (typed[i] === rest[i]) prefix += rest[i];
      else break;
    }
    if (prefix.length < rest.length) prefix += rest[prefix.length];
    typed = prefix;
    combo = 0;
    ctx().platform.sfx.play('card');
    render();
  };

  const submit = () => {
    if (locked || index >= questions.length) return;
    const q = questions[index];
    const fullGuess = `${q.firstLetter}${typed}`;
    const now = ctx().platform.now();
    if (checkFirstLetterAnswer(fullGuess, q)) {
      locked = true;
      correct += 1;
      combo += 1;
      bestCombo = Math.max(bestCombo, combo);
      const gain = 120 + Math.min(5, combo - 1) * 20;
      score += gain;
      ctx().platform.sfx.play(combo >= 3 ? 'crit' : 'correct');
      ctx().platform.speech.say(q.fullSentence, { interrupt: true });
      ctx().engine.record(q.wordId, 'spell', 'perfect', now, 4);
      void ctx().save();
      feedbackText = `✅ ${q.answer}（${q.zh}）+${gain} 分`;
      feedbackColor = 'var(--wg-green)';
      render();
      timer = window.setTimeout(() => {
        index += 1;
        typed = '';
        locked = false;
        feedbackText = '';
        render();
      }, 1100);
    } else {
      combo = 0;
      ctx().platform.sfx.play('wrong');
      ctx().platform.haptic([25, 25]);
      ctx().engine.record(q.wordId, 'spell', 'missed', now);
      ctx().engine.recordMistake(q.wordId, q.answer, fullGuess, now);
      void ctx().save();
      feedbackText = `再检查一下！共 ${q.length} 个字母（提示：${q.zh}）`;
      feedbackColor = 'var(--wg-bad)';
      render();
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (locked || index >= questions.length) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (/^[a-zA-Z]$/.test(e.key)) {
      e.preventDefault();
      pushChar(e.key.toLowerCase());
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      backspace();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    } else if (e.key === ' ') {
      e.preventDefault();
      ctx().platform.speech.say(questions[index].fullSentence, { interrupt: true });
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const render = () => {
    host.innerHTML = '';
    const wrap = el('div', { className: 'wg-container' });

    const head = el(
      'div',
      { className: 'wg-page-head' },
      el('button', { className: 'wg-btn wg-btn-sm', text: '← 返回特训', attrs: { type: 'button' } }),
      el('div', {
        className: 'wg-page-title',
        text: index < questions.length ? `📝 首字母填空战 ${index + 1}/${questions.length}` : '📝 首字母填空结算',
      }),
      el('span', { className: 'wg-pill-badge', css: 'font-size:13px;padding:4px 10px;', text: `${score} 分` }),
    );
    (head.firstChild as HTMLButtonElement).addEventListener('click', onBack);
    wrap.appendChild(head);

    if (index >= questions.length) {
      const c = ctx();
      const now = c.platform.now();
      const secs = Math.max(5, Math.round((now - startedAt) / 1000));
      const xpGain = Math.max(50, Math.round(score / 6));
      c.engine.addXp(xpGain);
      c.engine.logSession({
        level: 'first-letter',
        at: now,
        result: correct >= Math.ceil(questions.length * 0.6) ? 'win' : 'lose',
        stars: correct >= 9 ? 3 : correct >= 7 ? 2 : 1,
        secs,
        answers: questions.length,
        perfect: correct,
        missed: Math.max(0, questions.length - correct),
        wrong: Math.max(0, questions.length - correct),
        reactMs: Math.round((secs * 1000) / Math.max(1, questions.length)),
        combo: bestCombo,
        score,
      });
      syncStreakFreeze(c.engine, now);
      void c.save();
      track('first_letter_end', { score, correct, total: questions.length, bestCombo });

      const sumCard = el('div', {
        className: 'wg-card',
        css: 'text-align:center;padding:28px 20px;display:flex;flex-direction:column;gap:12px;align-items:center;',
      });
      sumCard.append(
        el('div', { css: 'font-size:28px;font-weight:900;color:var(--wg-green);', text: '🎉 首字母填空战完成！' }),
        el('div', {
          css: 'font-size:17px;font-weight:700;',
          text: `共完成 ${correct} / ${questions.length} 题 · 总分 ${score} · 最高连击 ×${bestCombo}`,
        }),
        el('div', { css: 'font-size:14px;color:var(--wg-accent);font-weight:700;', text: `获得经验 +${xpGain}（错拼已同步纳入错因体检）` }),
      );
      const btns = el('div', { className: 'wg-row', css: 'justify-content:center;margin-top:8px;' });
      const againBtn = el('button', { className: 'wg-btn wg-btn-primary', text: '再来 10 题', attrs: { type: 'button' } });
      againBtn.addEventListener('click', () => {
        window.removeEventListener('keydown', onKeyDown);
        renderFirstLetterView(host, onBack);
      });
      const backBtn = el('button', { className: 'wg-btn', text: '返回特训中心', attrs: { type: 'button' } });
      backBtn.addEventListener('click', onBack);
      btns.append(againBtn, backBtn);
      sumCard.appendChild(btns);
      wrap.appendChild(sumCard);
      host.appendChild(wrap);
      return;
    }

    const q = questions[index];
    const card = el('div', { className: 'wg-card', css: 'display:flex;flex-direction:column;gap:14px;' });

    // 语境例句区
    const sentBox = el('div', {
      css: 'background:var(--wg-surface-alt);border:2px solid var(--wg-border-soft);border-radius:16px;padding:16px;display:flex;align-items:center;gap:14px;',
    });
    const spkBtn = el('button', {
      className: 'wg-btn wg-btn-sun',
      css: 'width:50px;height:50px;padding:0;border-radius:50%;flex-shrink:0;font-size:22px;',
      text: '🔊',
      attrs: { type: 'button', title: '朗读整句（空格键）' },
    });
    spkBtn.addEventListener('click', () => ctx().platform.speech.say(q.fullSentence, { interrupt: true }));
    sentBox.append(
      spkBtn,
      el(
        'div',
        { css: 'flex:1;' },
        el('div', {
          css: 'font-family:var(--wg-font-en);font-size:clamp(19px,3vw,24px);font-weight:800;line-height:1.45;',
          text: q.sentenceMasked,
        }),
        el('div', {
          css: 'font-size:14px;color:var(--wg-accent);font-weight:700;margin-top:6px;',
          text: `中文提示：${q.zh} · 首字母 ${q.firstLetter.toUpperCase()}（共 ${q.length} 个字母）`,
        }),
      ),
    );
    card.appendChild(sentBox);

    // 字母槽
    const slots = el('div', { css: 'display:flex;justify-content:center;gap:6px;flex-wrap:wrap;padding:6px 0;' });
    for (let i = 0; i < q.length; i++) {
      const ch = i === 0 ? q.firstLetter : typed[i - 1] ?? '';
      const active = i === typed.length + 1;
      const box = el('div', {
        css: `width:clamp(30px,7vw,42px);height:48px;border-radius:10px;display:grid;place-items:center;font-family:var(--wg-font-en);font-size:24px;font-weight:800;border:2.5px solid ${
          i === 0 ? 'var(--wg-accent)' : active ? 'var(--wg-blue)' : 'var(--wg-border-soft)'
        };background:${i === 0 ? 'var(--wg-sun-soft)' : 'var(--wg-surface-alt)'};color:${
          i === 0 ? 'var(--wg-accent)' : 'var(--wg-ink)'
        };`,
        text: ch,
      });
      slots.appendChild(box);
    }
    card.appendChild(slots);

    // 反馈提示
    const fb = el('div', {
      css: `min-height:24px;text-align:center;font-size:15px;font-weight:800;color:${feedbackColor || 'var(--wg-ink-soft)'};`,
      text: feedbackText || '可直接用电脑键盘输入，或点击下方字母键（空格重听）',
    });
    card.appendChild(fb);

    // 软键盘
    const kb = el('div', { css: 'display:flex;flex-direction:column;gap:6px;align-items:center;' });
    for (const row of KEY_ROWS) {
      const rDiv = el('div', { css: 'display:flex;gap:4px;justify-content:center;width:100%;max-width:560px;' });
      for (const ch of row) {
        const k = el('button', {
          className: 'wg-kbd-key',
          text: ch,
          attrs: { type: 'button' },
        });
        k.addEventListener('click', () => pushChar(ch));
        rDiv.appendChild(k);
      }
      kb.appendChild(rDiv);
    }
    card.appendChild(kb);

    // 底部操作条
    const ops = el('div', { className: 'wg-row', css: 'justify-content:center;margin-top:4px;' });
    const hintBtn = el('button', { className: 'wg-btn wg-btn-sun', text: '💡 提示一格', attrs: { type: 'button' } });
    hintBtn.addEventListener('click', giveHint);
    const delBtn = el('button', { className: 'wg-btn', text: '⌫ 退格', attrs: { type: 'button' } });
    delBtn.addEventListener('click', backspace);
    const subBtn = el('button', {
      className: 'wg-btn wg-btn-green',
      text: '确认提交 ✓',
      attrs: { type: 'button', ...(typed.length === 0 ? { disabled: 'true' } : {}) },
    });
    subBtn.addEventListener('click', submit);
    ops.append(hintBtn, delBtn, subBtn);
    card.appendChild(ops);

    wrap.appendChild(card);
    host.appendChild(wrap);
  };

  render();

  return () => {
    clearTimeout(timer);
    window.removeEventListener('keydown', onKeyDown);
  };
}
