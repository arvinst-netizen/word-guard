import { chaptersForRoute, getCourse } from '../../core/content/levels';
import { wordById } from '../../core/content/words';
import { applyPlacementAnswers, PlacementTest } from '../../core/placement';
import { createRng } from '../../core/rng';
import { track } from '../analytics';
import { ctx } from '../context';
import { el } from '../ui/dom';

/**
 * 原生 DOM 5 分钟智能水平测试（支持双皮肤、键盘 1–4 速答与一键进入推荐关卡）。
 */
export function renderPlacementView(
  host: HTMLElement,
  onBack: () => void,
  onStartLevel: (levelId: string) => void,
): () => void {
  const test = new PlacementTest(createRng((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0));
  let phase: 'intro' | 'quiz' | 'result' = 'intro';
  let busy = false;
  let picked: number | null | undefined = undefined;
  let timer = 0;

  ctx().platform.music.setMood('calm');

  const choose = (choice: number | null) => {
    if (busy || phase !== 'quiz') return;
    busy = true;
    picked = choice;
    const ans = test.answer(choice);
    ctx().platform.sfx.play(ans.correct ? 'correct' : 'wrong');
    render();
    timer = window.setTimeout(() => {
      busy = false;
      picked = undefined;
      if (test.done) phase = 'result';
      render();
    }, ans.correct ? 550 : 1050);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (phase !== 'quiz' || busy) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key >= '1' && e.key <= '4') {
      const idx = Number(e.key) - 1;
      if (idx < test.current.options.length) {
        e.preventDefault();
        choose(idx);
      }
    } else if (e.key === '0') {
      e.preventDefault();
      choose(null);
    } else if (e.key === ' ') {
      e.preventDefault();
      ctx().platform.speech.say(wordById(test.current.wordId).en, { interrupt: true });
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const render = () => {
    host.innerHTML = '';
    const wrap = el('div', { className: 'wg-container' });

    const head = el(
      'div',
      { className: 'wg-page-head' },
      el('button', { className: 'wg-btn wg-btn-sm', text: '← 返回', attrs: { type: 'button' } }),
      el('div', { className: 'wg-page-title', text: '🧭 5 分钟智能水平测试' }),
      el('span', {
        className: 'wg-pill-badge',
        css: 'font-size:12px;padding:4px 10px;',
        text: phase === 'quiz' ? `第 ${test.index + 1} / 24 题` : '剑桥五级自适应定级',
      }),
    );
    (head.firstChild as HTMLButtonElement).addEventListener('click', onBack);
    wrap.appendChild(head);

    if (phase === 'intro') {
      const card = el('div', {
        className: 'wg-card',
        css: 'text-align:center;padding:28px 20px;display:flex;flex-direction:column;gap:14px;align-items:center;',
      });
      card.append(
        el('div', { css: 'font-size:24px;font-weight:900;', text: '快速定位孩子的英语词汇段位' }),
        el('div', {
          css: 'font-size:15px;color:var(--wg-ink-soft);line-height:1.8;max-width:460px;',
          html: '• 一共 <b>24 道题</b>，大约 3–5 分钟<br/>• 看（听）英文单词，选出正确的中文意思<br/>• 遇到不认识直接点「不认识」，不要盲猜<br/>• 系统会动态调整难度，做错非常正常',
        }),
      );
      const startBtn = el('button', {
        className: 'wg-btn wg-btn-primary',
        css: 'min-width:220px;font-size:18px;padding:12px 24px;',
        text: '开始水平测试 →',
        attrs: { type: 'button' },
      });
      startBtn.addEventListener('click', () => {
        phase = 'quiz';
        render();
      });
      card.appendChild(startBtn);
      wrap.appendChild(card);
      host.appendChild(wrap);
      return;
    }

    if (phase === 'result') {
      const c = ctx();
      const res = test.result(c.platform.now());
      applyPlacementAnswers(c.engine, test.answers, res.band, res.at);
      c.engine.data.placement = {
        band: res.band,
        course: res.course,
        unit: res.unit,
        at: res.at,
      };
      void c.save();
      track('placement_done', { band: res.band, course: res.course, unit: res.unit + 1 });

      const course = getCourse(res.course);
      const targetChapter = chaptersForRoute('cambridge').find(
        (ch) => ch.course === res.course && ch.units.includes(res.unit),
      );
      const startLevelId = targetChapter?.levels[0]?.id;

      const card = el('div', {
        className: 'wg-card',
        css: 'text-align:center;padding:28px 20px;display:flex;flex-direction:column;gap:14px;align-items:center;',
      });
      card.append(
        el('div', { css: 'font-size:16px;font-weight:700;color:var(--wg-ink-soft);', text: '测试完成！推荐起步段位' }),
        el('div', { css: 'font-size:32px;font-weight:900;color:var(--wg-accent);', text: res.label }),
        el('div', {
          css: 'font-size:15px;color:var(--wg-ink-soft);max-width:460px;line-height:1.6;',
          text: `已为孩子定位至「${course.title} · 第 ${res.unit + 1} 单元」，前面已掌握的单元已自动解锁，直接从最合适的难度出发！`,
        }),
      );
      const btns = el('div', { className: 'wg-row', css: 'justify-content:center;margin-top:6px;' });
      if (startLevelId) {
        const goBtn = el('button', {
          className: 'wg-btn wg-btn-primary',
          text: '⚔️ 立刻从推荐关卡开始',
          attrs: { type: 'button' },
        });
        goBtn.addEventListener('click', () => onStartLevel(startLevelId));
        btns.appendChild(goBtn);
      }
      const backBtn = el('button', { className: 'wg-btn', text: '返回特训中心', attrs: { type: 'button' } });
      backBtn.addEventListener('click', onBack);
      btns.appendChild(backBtn);
      card.appendChild(btns);
      wrap.appendChild(card);
      host.appendChild(wrap);
      return;
    }

    const item = test.current;
    const word = wordById(item.wordId);
    const card = el('div', { className: 'wg-card', css: 'display:flex;flex-direction:column;gap:16px;' });

    // 进度条
    const pBar = el('div', { css: 'height:8px;border-radius:999px;background:var(--wg-surface-soft);overflow:hidden;' });
    pBar.appendChild(
      el('div', {
        css: `height:100%;width:${Math.round((test.index / 24) * 100)}%;background:var(--wg-accent);transition:width 200ms ease;`,
      }),
    );
    card.appendChild(pBar);

    // 单词与发音区
    const wordRow = el('div', {
      css: 'display:flex;align-items:center;justify-content:center;gap:14px;padding:12px 0;',
    });
    const spk = el('button', {
      className: 'wg-btn wg-btn-sun',
      css: 'width:52px;height:52px;padding:0;border-radius:50%;font-size:22px;flex-shrink:0;',
      text: '🔊',
      attrs: { type: 'button', title: '重听发音（空格键）' },
    });
    spk.addEventListener('click', () => ctx().platform.speech.say(word.en, { interrupt: true }));
    wordRow.append(
      spk,
      el('div', {
        css: 'font-family:var(--wg-font-en);font-size:clamp(34px,7vw,52px);font-weight:900;letter-spacing:0.5px;',
        text: word.en,
      }),
    );
    card.appendChild(wordRow);
    if (!busy) ctx().platform.speech.say(word.en, { interrupt: true });

    // 4 选项网格
    const grid = el('div', { className: 'wg-drill-grid' });
    item.options.forEach((opt, idx) => {
      let state = '';
      if (busy) {
        if (idx === item.answer) state = 'correct';
        else if (picked === idx) state = 'wrong';
      }
      const btn = el(
        'button',
        {
          className: 'wg-drill-opt',
          css: 'font-family:inherit;font-size:17px;',
          attrs: { type: 'button', ...(state ? { 'data-state': state } : {}) },
        },
        el('span', { css: 'opacity:0.55;font-family:var(--wg-font-en);font-weight:800;', text: `${idx + 1}.` }),
        el('span', { text: opt }),
      );
      btn.addEventListener('click', () => choose(idx));
      grid.appendChild(btn);
    });
    card.appendChild(grid);

    const skipWrap = el('div', { css: 'display:flex;justify-content:center;' });
    const skipBtn = el('button', {
      className: 'wg-btn',
      css: 'min-width:160px;',
      text: '不认识（按 0）',
      attrs: { type: 'button', ...(busy ? { disabled: 'true' } : {}) },
    });
    skipBtn.addEventListener('click', () => choose(null));
    skipWrap.appendChild(skipBtn);
    card.appendChild(skipWrap);

    wrap.appendChild(card);
    host.appendChild(wrap);
  };

  render();

  return () => {
    clearTimeout(timer);
    window.removeEventListener('keydown', onKeyDown);
  };
}
