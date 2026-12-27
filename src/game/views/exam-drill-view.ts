import {
  CONFUSABLE_DRILLS,
  pickExamDrills,
  WORDFORM_DRILLS,
  type ExamDrillItem,
  type ExamDrillMode,
} from '../../core/content/exam-drills';
import { PHONICS_DRILLS, PHRASE_DRILLS } from '../../core/content/phrases-phonics';
import { track } from '../analytics';
import { ctx } from '../context';
import { uiArtUrl } from '../ui-art';
import { el } from '../ui/dom';

const ROUND_SIZE = 10;

const MODES: { id: ExamDrillMode; title: string; count: number; desc: string; icon: string }[] = [
  { id: 'confusable', title: '形近 / 易混词辨析', count: CONFUSABLE_DRILLS.length, desc: 'quiet/quite、borrow/lend、affect/effect 等高频陷阱 + 速记口诀', icon: 'icon-tasks' },
  { id: 'wordform', title: '词性转换填空', count: WORDFORM_DRILLS.length, desc: '仿真上海中考“用括号内词适当形式填空”高频必考词根', icon: 'icon-pencil' },
  { id: 'phrases', title: '高频词组搭配', count: PHRASE_DRILLS.length, desc: '小升初/中考/KET 核心介词与动词短语固定搭配', icon: 'icon-book' },
  { id: 'phonics', title: '自然拼读音素听辨', count: PHONICS_DRILLS.length, desc: '低龄听音补全字母组合、r 控元音、辅音连缀与不发音字母', icon: 'icon-headphones' },
];

export function renderExamDrillView(host: HTMLElement, onBack: () => void): () => void {
  let mode: ExamDrillMode | null = null;
  let items: ExamDrillItem[] = [];
  let idx = 0;
  let correct = 0;
  let answered = false;
  let startedAt = 0;

  let pickHandler: ((i: number) => void) | null = null;
  let nextHandler: (() => void) | null = null;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && nextHandler) {
      e.preventDefault();
      nextHandler();
      return;
    }
    const k = ['1', '2', '3', '4'].indexOf(e.key);
    if (k >= 0 && pickHandler) {
      e.preventDefault();
      pickHandler(k);
    }
  };
  window.addEventListener('keydown', onKey);

  const renderHub = () => {
    pickHandler = null;
    nextHandler = null;
    host.innerHTML = '';
    const wrap = el('div', { className: 'wg-container' });
    const head = el(
      'div',
      { className: 'wg-page-head' },
      el('div', { className: 'wg-page-title', text: '专项特训中心（204 题）' }),
      (() => {
        const b = el('button', { className: 'wg-btn wg-btn-sm', text: '← 返回玩法中心', attrs: { type: 'button' } });
        b.addEventListener('click', onBack);
        return b;
      })(),
    );
    wrap.appendChild(head);
    wrap.appendChild(
      el('div', {
        className: 'wg-sub',
        text: '每轮精选 10 题，即时中文语法点拨，电脑支持键盘 1–4 速答 + Enter 下一题。',
      }),
    );

    const grid = el('div', { className: 'wg-grid-cards' });
    for (const m of MODES) {
      const iconWrap = el('div', { className: 'wg-hub-icon-wrap' });
      const u = uiArtUrl(m.icon);
      if (u) iconWrap.appendChild(el('img', { attrs: { src: u, alt: '' } }));
      const card = el(
        'button',
        { className: 'wg-hub-card', attrs: { type: 'button' } },
        iconWrap,
        el(
          'div',
          { className: 'wg-hub-card-body' },
          el('div', { className: 'wg-hub-card-title' }, m.title, el('span', { className: 'wg-pill-badge', text: `${m.count} 题` })),
          el('div', { className: 'wg-hub-card-desc', text: m.desc }),
        ),
      );
      card.addEventListener('click', () => {
        ctx().platform.sfx.play('tap');
        mode = m.id;
        items = pickExamDrills(m.id, ROUND_SIZE, Math.random);
        idx = 0;
        correct = 0;
        startedAt = ctx().platform.now();
        track('exam_drill_start', { mode: m.id });
        renderQuestion();
      });
      grid.appendChild(card);
    }
    wrap.appendChild(grid);
    host.appendChild(wrap);
  };

  const renderQuestion = () => {
    const item = items[idx];
    answered = false;
    nextHandler = null;
    host.innerHTML = '';

    const wrap = el('div', { className: 'wg-container', css: 'max-width:740px;' });
    const modeInfo = MODES.find((m) => m.id === mode)!;

    const top = el('div', { className: 'wg-page-head' });
    const backBtn = el('button', { className: 'wg-btn wg-btn-sm', text: '← 换板块', attrs: { type: 'button' } });
    backBtn.addEventListener('click', renderHub);
    const scoreEl = el('div', { css: 'font-size:15px;font-weight:800;color:var(--wg-green);', text: `答对 ${correct}` });
    top.append(
      backBtn,
      el('div', { css: 'font-size:15px;font-weight:800;', text: `${modeInfo.title} · ${idx + 1} / ${items.length}` }),
      scoreEl,
    );
    wrap.appendChild(top);

    // Progress bar
    const progTrack = el('div', {
      css: 'height:10px;border-radius:99px;background:var(--wg-surface-soft);border:2px solid var(--wg-border-soft);overflow:hidden;',
    });
    progTrack.appendChild(
      el('div', {
        css: `height:100%;width:${Math.round(((idx + 1) / items.length) * 100)}%;background:var(--wg-accent);transition:width 180ms ease;`,
      }),
    );
    wrap.appendChild(progTrack);

    const card = el('div', { className: 'wg-card', css: 'display:flex;flex-direction:column;gap:14px;' });
    if (item.cue) {
      card.appendChild(
        el('div', {
          className: 'wg-pill-badge',
          css: 'align-self:center;font-size:16px;padding:6px 16px;font-family:var(--wg-font-en);',
          text: `所给原词：( ${item.cue} )`,
        }),
      );
    }

    const qRow = el('div', { css: 'display:flex;align-items:center;justify-content:space-between;gap:12px;' });
    const promptEl = el('div', {
      css: 'flex:1;font-family:var(--wg-font-en);font-size:clamp(20px,3.2vw,26px);font-weight:800;line-height:1.45;color:var(--wg-ink);word-break:break-word;',
      text: item.prompt.replace(/___/g, ' ______ '),
    });
    qRow.appendChild(promptEl);
    if (item.word) {
      const spk = el('button', {
        className: 'wg-btn wg-btn-sun',
        css: 'width:48px;height:48px;padding:0;border-radius:50%;flex-shrink:0;font-size:20px;',
        text: '🔊',
        attrs: { type: 'button', 'aria-label': '朗读例词' },
      });
      spk.addEventListener('click', () => ctx().platform.speech.say(item.word!, { interrupt: true }));
      qRow.appendChild(spk);
      if (mode === 'phonics') {
        setTimeout(() => ctx().platform.speech.say(item.word!, { interrupt: true }), 120);
      }
    }
    card.appendChild(qRow);

    const optGrid = el('div', { className: 'wg-drill-grid' });
    const optBtns: HTMLButtonElement[] = [];

    const tipBox = el('div', {
      css: 'display:none;padding:12px 14px;border-radius:12px;border:2px solid var(--wg-border-soft);background:var(--wg-surface-soft);font-size:14px;line-height:1.55;',
    });
    const nextRow = el('div', { css: 'display:none;justify-content:flex-end;' });
    const nextBtn = el('button', {
      className: 'wg-btn wg-btn-primary',
      text: idx + 1 < items.length ? '下一题 →' : '查看本轮成绩 →',
      attrs: { type: 'button' },
    });
    const goNext = () => {
      if (idx + 1 < items.length) {
        idx += 1;
        renderQuestion();
      } else {
        renderDone();
      }
    };
    nextBtn.addEventListener('click', goNext);
    nextRow.appendChild(nextBtn);

    const choose = (choice: number) => {
      if (answered) return;
      answered = true;
      const ok = choice === item.answer;
      if (ok) {
        correct += 1;
        scoreEl.textContent = `答对 ${correct}`;
      }
      ctx().platform.sfx.play(ok ? 'correct' : 'wrong');
      if (item.word) ctx().platform.speech.say(item.word, { interrupt: true });

      optBtns.forEach((b, oi) => {
        b.disabled = true;
        if (oi === item.answer) b.dataset.state = 'correct';
        else if (oi === choice && !ok) b.dataset.state = 'wrong';
      });
      tipBox.style.display = 'block';
      tipBox.innerHTML = `<strong style="color:${ok ? 'var(--wg-green)' : 'var(--wg-bad)'};">${ok ? '✓ 回答正确！' : `✗ 正确答案：${item.options[item.answer]}`}</strong><div style="margin-top:4px;color:var(--wg-ink-soft);">${item.tip}</div>`;
      nextRow.style.display = 'flex';
      nextHandler = goNext;
    };
    pickHandler = choose;

    item.options.forEach((opt, oi) => {
      const b = el(
        'button',
        { className: 'wg-drill-opt', attrs: { type: 'button' } },
        el('span', { className: 'wg-pill-badge', text: String(oi + 1) }),
        el('span', { text: opt }),
      );
      b.addEventListener('click', () => choose(oi));
      optBtns.push(b);
      optGrid.appendChild(b);
    });

    card.append(optGrid, tipBox, nextRow);
    wrap.appendChild(card);
    host.appendChild(wrap);
  };

  const renderDone = () => {
    pickHandler = null;
    nextHandler = null;
    const secs = Math.max(5, Math.round((ctx().platform.now() - startedAt) / 1000));
    const acc = Math.round((correct / Math.max(1, items.length)) * 100);
    const xp = correct * 25 + (acc >= 80 ? 60 : 0);
    ctx().engine.addXp(xp);
    ctx().engine.logSession({
      at: ctx().platform.now(),
      level: `exam-${mode}`,
      result: acc >= 60 ? 'win' : 'lose',
      stars: acc >= 90 ? 3 : acc >= 70 ? 2 : acc >= 50 ? 1 : 0,
      secs,
      answers: items.length,
      perfect: correct,
      missed: items.length - correct,
      wrong: items.length - correct,
      reactMs: Math.round((secs * 1000) / Math.max(1, items.length)),
    });
    void ctx().save();
    ctx().platform.sfx.play(acc >= 60 ? 'win' : 'lose');
    track('exam_drill_end', { mode, acc, correct, total: items.length });

    host.innerHTML = '';
    const wrap = el('div', { className: 'wg-container', css: 'max-width:560px;' });
    const card = el('div', {
      className: 'wg-card',
      css: 'text-align:center;display:flex;flex-direction:column;gap:12px;padding:24px;',
    });
    card.append(
      el('div', { css: 'font-size:44px;', text: acc >= 80 ? '🏆' : '💪' }),
      el('div', { css: 'font-size:24px;font-weight:800;', text: `本轮答对 ${correct} / ${items.length} 题（${acc}%）` }),
      el('div', { className: 'wg-sub', text: `用时 ${secs} 秒 · 获得 +${xp} 守卫经验` }),
    );
    const row = el('div', { className: 'wg-row', css: 'justify-content:center;margin-top:6px;' });
    const againBtn = el('button', { className: 'wg-btn wg-btn-primary', text: '再来 10 题', attrs: { type: 'button' } });
    againBtn.addEventListener('click', () => {
      items = pickExamDrills(mode!, ROUND_SIZE, Math.random);
      idx = 0;
      correct = 0;
      startedAt = ctx().platform.now();
      renderQuestion();
    });
    const hubBtn = el('button', { className: 'wg-btn', text: '返回板块选择', attrs: { type: 'button' } });
    hubBtn.addEventListener('click', renderHub);
    row.append(againBtn, hubBtn);
    card.appendChild(row);
    wrap.appendChild(card);
    host.appendChild(wrap);
  };

  renderHub();
  return () => window.removeEventListener('keydown', onKey);
}
