import {
  buildSentencePuzzles,
  isSentenceSolved,
  type SentencePuzzle,
} from '../../core/modes/sentence-builder';
import { syncStreakFreeze } from '../../core/rewards';
import { createRng } from '../../core/rng';
import { track } from '../analytics';
import { ctx } from '../context';
import { el } from '../ui/dom';

const ROUND_COUNT = 8;

/**
 * 原生 DOM 意群词块拼句工坊（自动换行的灵动词块排版，全面适配手机/iPad/电脑与双皮肤）。
 */
export function renderSentenceBuilderView(host: HTMLElement, onBack: () => void): () => void {
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  const puzzles: SentencePuzzle[] = buildSentencePuzzles(ctx().engine, createRng(seed), ROUND_COUNT);
  let index = 0;
  let placedIdx: number[] = [];
  let score = 0;
  let solvedCount = 0;
  let combo = 0;
  let bestCombo = 0;
  let wrongs = 0;
  let locked = false;
  let feedbackText = '';
  let feedbackColor = '';
  const startedAt = ctx().platform.now();
  let timer = 0;

  ctx().platform.music.setMood('calm');

  const render = () => {
    host.innerHTML = '';
    const wrap = el('div', { className: 'wg-container' });

    const head = el(
      'div',
      { className: 'wg-page-head' },
      el('button', { className: 'wg-btn wg-btn-sm', text: '← 返回特训', attrs: { type: 'button' } }),
      el('div', {
        className: 'wg-page-title',
        text: index < puzzles.length ? `🧩 词块拼句 ${index + 1}/${puzzles.length}` : '🧩 词块拼句结算',
      }),
      el('span', { className: 'wg-pill-badge', css: 'font-size:13px;padding:4px 10px;', text: `${score} 分` }),
    );
    (head.firstChild as HTMLButtonElement).addEventListener('click', onBack);
    wrap.appendChild(head);

    if (index >= puzzles.length) {
      const c = ctx();
      const now = c.platform.now();
      const secs = Math.max(5, Math.round((now - startedAt) / 1000));
      const xpGain = Math.max(40, Math.round(score / 6));
      c.engine.addXp(xpGain);
      c.engine.logSession({
        level: 'sentence-builder',
        at: now,
        result: solvedCount >= Math.ceil(puzzles.length * 0.6) ? 'win' : 'lose',
        stars: solvedCount >= puzzles.length ? 3 : solvedCount >= 6 ? 2 : 1,
        secs,
        answers: puzzles.length,
        perfect: solvedCount,
        missed: Math.max(0, puzzles.length - solvedCount),
        wrong: wrongs,
        reactMs: Math.round((secs * 1000) / Math.max(1, puzzles.length)),
        combo: bestCombo,
        score,
      });
      syncStreakFreeze(c.engine, now);
      void c.save();
      track('sentence_builder_end', { score, solved: solvedCount, total: puzzles.length, bestCombo });

      const sum = el('div', {
        className: 'wg-card',
        css: 'text-align:center;padding:28px 20px;display:flex;flex-direction:column;gap:12px;align-items:center;',
      });
      sum.append(
        el('div', { css: 'font-size:28px;font-weight:900;color:var(--wg-green);', text: '🎉 词块拼句工坊完成！' }),
        el('div', {
          css: 'font-size:17px;font-weight:700;',
          text: `成功拼出 ${solvedCount} / ${puzzles.length} 句 · 总分 ${score} · 最高连击 ×${bestCombo}`,
        }),
        el('div', { css: 'font-size:14px;color:var(--wg-accent);font-weight:700;', text: `获得经验 +${xpGain}` }),
      );
      const btns = el('div', { className: 'wg-row', css: 'justify-content:center;margin-top:8px;' });
      const again = el('button', { className: 'wg-btn wg-btn-primary', text: '再拼一组', attrs: { type: 'button' } });
      again.addEventListener('click', () => renderSentenceBuilderView(host, onBack));
      const back = el('button', { className: 'wg-btn', text: '返回特训中心', attrs: { type: 'button' } });
      back.addEventListener('click', onBack);
      btns.append(again, back);
      sum.appendChild(btns);
      wrap.appendChild(sum);
      host.appendChild(wrap);
      return;
    }

    const p = puzzles[index];
    const card = el('div', { className: 'wg-card', css: 'display:flex;flex-direction:column;gap:14px;' });

    const topRow = el('div', {
      css: 'display:flex;align-items:center;gap:12px;background:var(--wg-surface-alt);border:2px solid var(--wg-border-soft);border-radius:16px;padding:12px 14px;',
    });
    const spkBtn = el('button', {
      className: 'wg-btn wg-btn-sun',
      css: 'width:48px;height:48px;padding:0;border-radius:50%;flex-shrink:0;font-size:20px;',
      text: '🔊',
      attrs: { type: 'button', title: '听整句发音' },
    });
    spkBtn.addEventListener('click', () => ctx().platform.speech.say(p.fullSentence, { interrupt: true }));
    topRow.append(
      spkBtn,
      el(
        'div',
        {},
        el('div', {
          css: 'font-family:var(--wg-font-en);font-size:20px;font-weight:800;color:var(--wg-accent);',
          text: `核心词：${p.keywordEn}（${p.keywordZh}）`,
        }),
        el('div', {
          css: 'font-size:13px;color:var(--wg-ink-soft);margin-top:2px;',
          text: '按正确语序点击下方词块拼出英文句子（点喇叭可先听整句）',
        }),
      ),
    );
    card.appendChild(topRow);

    // 答题槽
    const tray = el('div', {
      css: 'min-height:92px;background:var(--wg-surface-alt);border:2.5px dashed var(--wg-border-soft);border-radius:16px;padding:12px;display:flex;flex-wrap:wrap;gap:8px;align-content:flex-start;',
    });
    if (placedIdx.length === 0) {
      tray.appendChild(
        el('div', {
          css: 'width:100%;text-align:center;color:var(--wg-ink-muted);padding:20px 0;font-size:15px;',
          text: '点击下方词块放入这里……',
        }),
      );
    } else {
      placedIdx.forEach((idx, pos) => {
        const chip = el('button', {
          className: 'wg-btn wg-btn-sm wg-btn-green',
          css: 'font-family:var(--wg-font-en);font-size:17px;',
          text: p.scrambled[idx],
          attrs: { type: 'button' },
        });
        chip.addEventListener('click', () => {
          if (locked) return;
          ctx().platform.sfx.play('tap');
          placedIdx.splice(pos, 1);
          feedbackText = '';
          render();
        });
        tray.appendChild(chip);
      });
    }
    card.appendChild(tray);

    // 词块库
    const used = new Set(placedIdx);
    const bank = el('div', { css: 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:4px 0;' });
    p.scrambled.forEach((chunk, idx) => {
      const chip = el('button', {
        className: 'wg-btn',
        css: `font-family:var(--wg-font-en);font-size:17px;${used.has(idx) ? 'opacity:0.35;' : ''}`,
        text: chunk,
        attrs: { type: 'button', ...(used.has(idx) ? { disabled: 'true' } : {}) },
      });
      chip.addEventListener('click', () => {
        if (locked || used.has(idx)) return;
        ctx().platform.sfx.play('letter', 1 + placedIdx.length * 0.05);
        placedIdx.push(idx);
        feedbackText = '';
        render();
      });
      bank.appendChild(chip);
    });
    card.appendChild(bank);

    if (feedbackText) {
      card.appendChild(
        el('div', {
          css: `text-align:center;font-size:15px;font-weight:800;color:${feedbackColor};`,
          text: feedbackText,
        }),
      );
    }

    // 底部按钮
    const allPlaced = placedIdx.length === p.chunks.length;
    const ops = el('div', { className: 'wg-row', css: 'justify-content:center;' });
    const hintBtn = el('button', { className: 'wg-btn wg-btn-sun', text: '💡 提示一块', attrs: { type: 'button' } });
    hintBtn.addEventListener('click', () => {
      if (locked) return;
      const nextPos = placedIdx.length;
      if (nextPos >= p.chunks.length) return;
      const targetChunk = p.chunks[nextPos];
      const matchIdx = p.scrambled.findIndex((c, i) => c === targetChunk && !placedIdx.includes(i));
      if (matchIdx >= 0) {
        ctx().platform.sfx.play('card');
        placedIdx.push(matchIdx);
        combo = 0;
        render();
      }
    });
    const clearBtn = el('button', { className: 'wg-btn', text: '重排清空', attrs: { type: 'button' } });
    clearBtn.addEventListener('click', () => {
      if (locked) return;
      placedIdx = [];
      feedbackText = '';
      render();
    });
    const okBtn = el('button', {
      className: 'wg-btn wg-btn-green',
      text: '确认拼句 ✓',
      attrs: { type: 'button', ...(!allPlaced ? { disabled: 'true' } : {}) },
    });
    okBtn.addEventListener('click', () => {
      if (locked || !allPlaced) return;
      const candidate = placedIdx.map((i) => p.scrambled[i]);
      if (isSentenceSolved(candidate, p)) {
        locked = true;
        solvedCount += 1;
        combo += 1;
        bestCombo = Math.max(bestCombo, combo);
        const gain = 140 + Math.min(5, combo - 1) * 25;
        score += gain;
        ctx().platform.sfx.play(combo >= 3 ? 'crit' : 'correct');
        ctx().platform.speech.say(p.fullSentence, { interrupt: true });
        feedbackText = `✅ 完美拼句！+${gain} 分`;
        feedbackColor = 'var(--wg-green)';
        render();
        timer = window.setTimeout(() => {
          index += 1;
          placedIdx = [];
          locked = false;
          feedbackText = '';
          render();
        }, 1200);
      } else {
        wrongs += 1;
        combo = 0;
        ctx().platform.sfx.play('wrong');
        ctx().platform.haptic([25, 25]);
        feedbackText = '语序还差一点点，点喇叭听一听再调整！';
        feedbackColor = 'var(--wg-bad)';
        render();
      }
    });
    ops.append(hintBtn, clearBtn, okBtn);
    card.appendChild(ops);

    wrap.appendChild(card);
    host.appendChild(wrap);
  };

  render();

  return () => {
    clearTimeout(timer);
  };
}
