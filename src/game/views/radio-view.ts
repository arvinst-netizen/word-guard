import { WORDS, type Word } from '../../core/content/words';
import { track } from '../analytics';
import { ctx } from '../context';
import { el } from '../ui/dom';

type RadioPool = 'weak' | 'seen' | 'all';

export function renderRadioView(host: HTMLElement, onBack: () => void): () => void {
  let pool: RadioPool = 'weak';
  let playing = false;
  let index = 0;
  let step: 0 | 1 | 2 = 0; // 0: en1, 1: en2, 2: zh+sentence
  let timer = 0;
  let words: Word[] = [];

  const loadPool = () => {
    const engine = ctx().engine;
    const now = ctx().platform.now();
    const seenIds = engine.seenWordIds();
    if (pool === 'weak') {
      const weak = seenIds.filter((id) => {
        const r = engine.stat(id, 'recognize');
        const s = engine.stat(id, 'spell');
        return !!((r && (r.missed > 0 || now >= r.due)) || (s && (s.missed > 0 || now >= s.due)));
      });
      words = (weak.length >= 4 ? weak : seenIds.length >= 4 ? seenIds : WORDS.slice(0, 40).map((w) => w.id))
        .map((id) => WORDS.find((w) => w.id === id))
        .filter((x): x is Word => !!x);
    } else if (pool === 'seen') {
      words = (seenIds.length >= 4 ? seenIds : WORDS.slice(0, 40).map((w) => w.id))
        .map((id) => WORDS.find((w) => w.id === id))
        .filter((x): x is Word => !!x);
    } else {
      words = [...WORDS].slice(0, 200);
    }
    index = 0;
    step = 0;
  };
  loadPool();

  const stopTimer = () => {
    window.clearTimeout(timer);
    timer = 0;
  };

  const render = () => {
    const w = words[index % Math.max(1, words.length)] ?? WORDS[0];
    host.innerHTML = '';

    const wrap = el('div', {
      className: 'wg-container',
      css: 'max-width:640px;background:#070b14;color:#e2e8f0;border:3px solid #1e293b;border-radius:24px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,.45);',
    });

    const head = el('div', { className: 'wg-page-head' });
    const backBtn = el('button', {
      className: 'wg-btn wg-btn-sm',
      css: 'background:#1e293b;color:#e2e8f0;border-color:#334155;',
      text: '← 退出电台',
      attrs: { type: 'button' },
    });
    backBtn.addEventListener('click', () => {
      stopTimer();
      playing = false;
      onBack();
    });

    const accent = ctx().platform.speech.accent === 'uk' ? 'uk' : 'us';
    const accBtn = el('button', {
      className: 'wg-btn wg-btn-sm',
      css: 'background:#1e293b;color:#fde68a;border-color:#334155;',
      text: accent === 'uk' ? 'GB 英音 (真人)' : 'US 美音 (真人)',
      attrs: { type: 'button' },
    });
    accBtn.addEventListener('click', () => {
      const next = accent === 'uk' ? 'us' : 'uk';
      ctx().platform.speech.setAccent?.(next);
      render();
    });
    head.append(backBtn, el('div', { css: 'font-size:17px;font-weight:800;color:#fde68a;', text: '🎧 护眼磨耳朵电台' }), accBtn);
    wrap.appendChild(head);

    const poolRow = el('div', { className: 'wg-chip-row', css: 'justify-content:center;' });
    const pools: { id: RadioPool; label: string }[] = [
      { id: 'weak', label: '到期错词优先' },
      { id: 'seen', label: '已学词汇' },
      { id: 'all', label: '全库漫游' },
    ];
    for (const p of pools) {
      const c = el('button', {
        className: 'wg-chip',
        css:
          pool === p.id
            ? 'background:#f59e0b;color:#0f172a;border-color:#fbbf24;'
            : 'background:#111827;color:#94a3b8;border-color:#334155;',
        text: p.label,
        attrs: { type: 'button' },
      });
      c.addEventListener('click', () => {
        stopTimer();
        pool = p.id;
        loadPool();
        render();
        if (playing) scheduleTick();
      });
      poolRow.appendChild(c);
    }
    wrap.appendChild(poolRow);

    const stage = el('div', {
      css: 'min-height:220px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:24px 12px;background:#0b1220;border:2px solid #1e293b;border-radius:20px;',
    });
    stage.append(
      el('div', { css: 'font-size:13px;color:#64748b;', text: `第 ${index + 1} / ${words.length} 词 · 暗夜低蓝光模式` }),
      el('div', {
        css: 'font-family:var(--wg-font-en);font-size:clamp(34px,6vw,48px);font-weight:800;color:#fef3c7;letter-spacing:1px;',
        text: w.en,
      }),
      el('div', {
        css: `font-size:22px;font-weight:700;color:#93c5fd;min-height:30px;opacity:${step >= 2 || !playing ? '1' : '0.25'};transition:opacity 250ms;`,
        text: w.zh,
      }),
    );
    if (w.sentence) {
      stage.appendChild(
        el('div', {
          css: 'font-family:var(--wg-font-en);font-size:15px;color:#94a3b8;max-width:480px;line-height:1.5;',
          text: w.sentence.replace(/___/g, w.en),
        }),
      );
    }
    wrap.appendChild(stage);

    const ctrlRow = el('div', { css: 'display:grid;grid-template-columns:1fr 2fr 1fr;gap:10px;' });
    const prevBtn = el('button', {
      className: 'wg-btn',
      css: 'min-height:62px;background:#111827;color:#cbd5e1;border-color:#334155;font-size:18px;',
      text: '⏮ 上一词',
      attrs: { type: 'button' },
    });
    const playBtn = el('button', {
      className: 'wg-btn',
      css: `min-height:62px;background:${playing ? '#f59e0b' : '#2563eb'};color:${playing ? '#0f172a' : '#fff'};border-color:#475569;font-size:20px;`,
      text: playing ? '⏸ 暂停播放' : '▶ 开始磨耳朵',
      attrs: { type: 'button' },
    });
    const nextBtn = el('button', {
      className: 'wg-btn',
      css: 'min-height:62px;background:#111827;color:#cbd5e1;border-color:#334155;font-size:18px;',
      text: '⏭ 下一词',
      attrs: { type: 'button' },
    });

    prevBtn.addEventListener('click', () => {
      stopTimer();
      index = (index - 1 + words.length) % words.length;
      step = 0;
      render();
      if (playing) scheduleTick();
    });
    nextBtn.addEventListener('click', () => {
      stopTimer();
      index = (index + 1) % words.length;
      step = 0;
      render();
      if (playing) scheduleTick();
    });
    playBtn.addEventListener('click', () => {
      playing = !playing;
      stopTimer();
      if (playing) {
        track('audio_radio_start', { pool });
        step = 0;
        render();
        scheduleTick();
      } else {
        render();
      }
    });

    ctrlRow.append(prevBtn, playBtn, nextBtn);
    wrap.appendChild(ctrlRow);
    host.appendChild(wrap);
  };

  const scheduleTick = () => {
    if (!playing) return;
    const w = words[index % Math.max(1, words.length)] ?? WORDS[0];
    if (step === 0) {
      ctx().platform.speech.say(w.en, { interrupt: true });
      timer = window.setTimeout(() => {
        step = 1;
        scheduleTick();
      }, 1600);
    } else if (step === 1) {
      ctx().platform.speech.say(w.en, { interrupt: true, rate: 0.85 });
      timer = window.setTimeout(() => {
        step = 2;
        render();
        scheduleTick();
      }, 2000);
    } else {
      if (w.sentence) ctx().platform.speech.say(w.sentence.replace(/___/g, w.en), { interrupt: true });
      timer = window.setTimeout(() => {
        index = (index + 1) % words.length;
        step = 0;
        render();
        scheduleTick();
      }, w.sentence ? 3200 : 2000);
    }
  };

  render();
  return () => {
    playing = false;
    stopTimer();
  };
}
