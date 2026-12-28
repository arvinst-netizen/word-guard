import { availableCastleStars, buildingLevel, CASTLE_BUILDINGS } from '../../core/castle-builder';
import { ALBUM_THEMES, BOOK_ENTRIES, entriesForTheme, type AlbumThemeId, type BookEntry } from '../../core/content/themes';
import { wordFamily } from '../../core/content/word-families';
import { splitSyllables } from '../../core/phonics';
import { diagnoseSpellingErrors } from '../../core/diagnosis';
import { LIMIT_PRESETS, setDailyLimit } from '../../core/parent';
import { buildPrescriptionLevel, buildWeakWordsLevel } from '../../core/progress';
import { collectionCounts, petState, rankForXp, streakInfo, wordCardState } from '../../core/rewards';
import { computeHeatmap, computeStats } from '../../core/stats';
import { exportBackupCode, importBackupCode } from '../backup';
import { openCloudSyncDialog } from '../cloud-sync';
import { ctx } from '../context';
import { openFeedbackDialog } from '../feedback';
import { openParentGoalDialog } from '../parent-goal';
import { openWeeklyPosterDialog } from '../poster';
import { isSpeechRecSupported, listenForWord, stopSpeechRec } from '../speech-rec';
import { getSkin, setSkin } from '../theme';
import { uiArtUrl } from '../ui-art';
import { navigateDomView } from '../ui/app-shell';
import { copyText, openCustomModal, openTextDialog } from '../ui/dialog';
import { el, syncDocumentSkin } from '../ui/dom';
import { createModal } from '../ui/modal';
import { openPrintableWorksheet } from '../worksheet';

export type GrowthSubTab = 'wordbook' | 'stats' | 'castle';

export interface GrowthActions {
  startBattle: (levelId: string) => void;
  startScene: (sceneKey: string, data?: object) => void;
  onSkinChanged: () => void;
  onProfileChanged: () => void;
}

function openWordDetailModal(entry: BookEntry): void {
  const w = entry.w;
  const engine = ctx().engine;
  const st = wordCardState(engine, w.id);
  const syllables = splitSyllables(w.en);
  const fam = wordFamily(w.id).slice(0, 6);

  const modal = createModal({
    title: w.en,
    subtitle: `${entry.from} · ${st === 'gold' ? '★ 金卡（会拼写）' : st === 'lit' ? '✓ 已点亮（认得）' : '未点亮'}`,
    size: 'compact',
    onClose: () => stopSpeechRec(),
  });

  const hero = el('div', {
    css: 'background:var(--wg-surface-alt);border:2px solid var(--wg-border-soft);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:8px;align-items:center;text-align:center;',
  });

  if (w.picture.startsWith('art:')) {
    hero.appendChild(
      el('img', {
        attrs: { src: 'art/' + w.picture.slice(4), alt: w.en },
        css: 'width:110px;height:110px;object-fit:contain;',
      }),
    );
  }
  hero.appendChild(
    el('div', {
      css: 'font-family:var(--wg-font-en);font-size:32px;font-weight:800;color:var(--wg-ink);letter-spacing:1px;',
      text: syllables.length > 1 ? syllables.join(' · ') : w.en,
    }),
  );
  hero.appendChild(el('div', { css: 'font-size:18px;font-weight:700;color:var(--wg-ink-soft);', text: w.zh }));

  if (w.sentence) {
    hero.appendChild(
      el('div', {
        css: 'font-family:var(--wg-font-en);font-size:14px;color:var(--wg-ink-soft);background:var(--wg-surface-soft);padding:8px 10px;border-radius:10px;width:100%;box-sizing:border-box;',
        text: w.sentence.replace(/___/g, w.en),
      }),
    );
  }
  modal.body.appendChild(hero);

  let lastPlayAt = 0;
  const playRow = el('div', { className: 'wg-row', css: 'justify-content:center;' });
  const listenBtn = el('button', { className: 'wg-btn wg-btn-primary', text: '🔊 听真人发音', attrs: { type: 'button' } });
  listenBtn.addEventListener('click', () => {
    const now = Date.now();
    const slow = now - lastPlayAt < 3500;
    lastPlayAt = now;
    ctx().platform.speech.say(w.en, { interrupt: true, rate: slow ? 0.8 : 1 });
    listenBtn.textContent = slow ? '🐢 0.8× 慢速朗读中' : '🔊 再点可 0.8× 慢读';
  });
  playRow.appendChild(listenBtn);

  const micStatus = el('div', { className: 'wg-status', css: 'text-align:center;' });
  if (isSpeechRecSupported()) {
    const micBtn = el('button', { className: 'wg-btn wg-btn-blue', text: '🎤 跟读试说', attrs: { type: 'button' } });
    micBtn.addEventListener('click', () => {
      micStatus.style.color = 'var(--wg-ink-soft)';
      micStatus.textContent = `请大声读出：${w.en} …`;
      listenForWord(w.en, {
        lang: ctx().platform.speech.accent === 'uk' ? 'en-GB' : 'en-US',
        onResult: (ok, heard) => {
          if (ok) {
            ctx().platform.sfx.play('correct');
            micStatus.style.color = 'var(--wg-green)';
            micStatus.textContent = `✨ 读得很棒！（识别：${heard || w.en}）`;
          } else {
            micStatus.style.color = 'var(--wg-accent)';
            micStatus.textContent = `听到“${heard || '未听清'}”，再试一次吧`;
          }
        },
        onError: (err) => {
          micStatus.style.color = 'var(--wg-bad)';
          micStatus.textContent = err;
        },
      });
    });
    playRow.appendChild(micBtn);
  }
  modal.body.append(playRow, micStatus);

  if (fam.length > 0) {
    modal.body.appendChild(el('div', { css: 'font-size:13px;font-weight:700;color:var(--wg-ink-soft);', text: '🔗 词族联想' }));
    const famRow = el('div', { className: 'wg-chip-row' });
    for (const fw of fam) {
      const chip = el('button', {
        className: 'wg-chip',
        text: `${fw.en} · ${fw.short}`,
        attrs: { type: 'button' },
      });
      chip.addEventListener('click', () => ctx().platform.speech.say(fw.en, { interrupt: true }));
      famRow.appendChild(chip);
    }
    modal.body.appendChild(famRow);
  }

  const closeBtn = el('button', { className: 'wg-btn', text: '关闭', attrs: { type: 'button' } });
  closeBtn.addEventListener('click', () => modal.close());
  modal.foot.appendChild(closeBtn);
  ctx().platform.speech.say(w.en, { interrupt: true });
}

function openProfilesModal(onChanged: () => void): void {
  const c = ctx();
  openCustomModal({
    title: '切换小守卫档案',
    size: 'compact',
    render: (body, close, foot) => {
      body.appendChild(el('div', { className: 'wg-sub', text: '一台设备最多支持 3 个独立儿童档案（二胎/兄妹进度互不干扰）。' }));
      for (const p of c.profiles) {
        const active = p.id === c.activeProfile.id;
        const row = el('div', { className: 'wg-row', css: 'justify-content:space-between;' });
        const sw = el('button', {
          className: `wg-btn wg-btn-sm${active ? ' wg-btn-primary' : ''}`,
          css: 'flex:1;',
          text: `${active ? '✓ ' : ''}${p.name}`,
          attrs: { type: 'button' },
        });
        sw.addEventListener('click', async () => {
          if (!active) {
            await c.switchProfile(p.id);
            close();
            onChanged();
          }
        });
        const ren = el('button', { className: 'wg-btn wg-btn-sm wg-btn-sun', text: '改名', attrs: { type: 'button' } });
        ren.addEventListener('click', () => {
          close();
          openTextDialog({
            title: '修改小守卫昵称',
            message: '最多 12 字：',
            text: p.name,
            readOnly: false,
            short: true,
            buttons: [
              {
                label: '保存',
                primary: true,
                onClick: async (val) => {
                  await c.renameProfile(p.id, val);
                  onChanged();
                  return true;
                },
              },
            ],
          });
        });
        row.append(sw, ren);
        if (p.id !== 'default') {
          const del = el('button', { className: 'wg-btn wg-btn-sm wg-btn-danger', text: '删', attrs: { type: 'button' } });
          del.addEventListener('click', async () => {
            await c.deleteProfile(p.id);
            close();
            onChanged();
          });
          row.appendChild(del);
        }
        body.appendChild(row);
      }
      if (c.profiles.length < 3) {
        const addBtn = el('button', { className: 'wg-btn wg-btn-green', text: '+ 新增小守卫档案', attrs: { type: 'button' } });
        addBtn.addEventListener('click', async () => {
          await c.addProfile(`小守卫 ${c.profiles.length + 1}`);
          close();
          onChanged();
        });
        foot.appendChild(addBtn);
      }
      const closeBtn = el('button', { className: 'wg-btn', text: '关闭', attrs: { type: 'button' } });
      closeBtn.addEventListener('click', close);
      foot.appendChild(closeBtn);
    },
  });
}

function openDailyLimitModal(onChanged: () => void): void {
  const engine = ctx().engine;
  const cur = engine.data.limit?.minutes ?? 0;
  openCustomModal({
    title: '家长防沉迷 · 每日时长上限',
    size: 'compact',
    render: (body, close, foot) => {
      body.appendChild(el('div', { className: 'wg-sub', text: '到点后不再开启新局（家长答对一道乘法题可临时加 10 分钟）。' }));
      const row = el('div', { className: 'wg-row' });
      for (const mins of LIMIT_PRESETS) {
        const b = el('button', {
          className: `wg-btn wg-btn-sm${cur === mins ? ' wg-btn-primary' : ''}`,
          text: mins === 0 ? '不限制' : `${mins} 分钟/天`,
          attrs: { type: 'button' },
        });
        b.addEventListener('click', async () => {
          setDailyLimit(engine, mins);
          await ctx().save();
          close();
          onChanged();
        });
        row.appendChild(b);
      }
      body.appendChild(row);
      const closeBtn = el('button', { className: 'wg-btn', text: '关闭', attrs: { type: 'button' } });
      closeBtn.addEventListener('click', close);
      foot.appendChild(closeBtn);
    },
  });
}

export function renderGrowthView(
  host: HTMLElement,
  actions: GrowthActions,
  initialSub: GrowthSubTab = 'wordbook',
): void {
  let activeSub: GrowthSubTab = initialSub;
  let wbTheme: AlbumThemeId | 'all' = 'all';
  let wbFilter: 'all' | 'lit' | 'gold' | 'weak' = 'all';
  let wbQuery = '';
  let wbLimit = 60;

  const rerender = () => {
    host.innerHTML = '';
    const engine = ctx().engine;
    const now = ctx().platform.now();
    const wrap = el('div', { className: 'wg-container' });

    const head = el(
      'div',
      { className: 'wg-page-head' },
      el('div', { className: 'wg-page-title', text: '图鉴与成长中心' }),
      el('div', {
        className: 'wg-pill-badge',
        css: 'font-size:12px;padding:4px 10px;',
        text: `${ctx().activeProfile.name} · ${rankForXp(engine.xp).title}`,
      }),
    );
    wrap.appendChild(head);

    const seg = el('div', { className: 'wg-seg-bar' });
    const subTabs: { id: GrowthSubTab; label: string }[] = [
      { id: 'wordbook', label: '📚 单词图鉴' },
      { id: 'stats', label: '📊 学习与家长' },
      { id: 'castle', label: '🏰 城堡双宠' },
    ];
    for (const st of subTabs) {
      const btn = el('button', {
        className: 'wg-seg-btn',
        text: st.label,
        attrs: { type: 'button', 'data-active': st.id === activeSub ? 'true' : 'false' },
      });
      btn.addEventListener('click', () => {
        activeSub = st.id;
        rerender();
      });
      seg.appendChild(btn);
    }
    wrap.appendChild(seg);

    if (activeSub === 'wordbook') {
      const col = collectionCounts(engine);
      const isWeak = (id: string) => {
        const r = engine.stat(id, 'recognize');
        const s = engine.stat(id, 'spell');
        return !!((r && (r.missed > 0 || now >= r.due)) || (s && (s.missed > 0 || now >= s.due)));
      };

      const searchRow = el('div', { className: 'wg-row' });
      const searchInput = el('input', {
        className: 'wg-input',
        css: 'flex:1;min-width:200px;',
        attrs: { id: 'wg-wordbook-search', name: 'wordbookSearch', type: 'search', placeholder: `搜索 ${BOOK_ENTRIES.length} 个中英文单词…` },
      });
      searchInput.value = wbQuery;
      searchInput.addEventListener('input', () => {
        wbQuery = searchInput.value.trim().toLowerCase();
        wbLimit = 60;
        renderGrid();
      });
      searchRow.append(
        searchInput,
        el('div', {
          className: 'wg-pill-badge',
          css: 'font-size:12px;padding:6px 10px;',
          text: `已点亮 ${col.lit} · 金卡 ${col.gold}`,
        }),
      );
      wrap.appendChild(searchRow);

      const filterRow = el('div', { className: 'wg-chip-row' });
      const filters: { id: typeof wbFilter; label: string }[] = [
        { id: 'all', label: '全部词' },
        { id: 'lit', label: '已点亮' },
        { id: 'gold', label: '★ 金卡' },
        { id: 'weak', label: '常错 / 待复习' },
      ];
      for (const f of filters) {
        const c = el('button', {
          className: 'wg-chip',
          text: f.label,
          attrs: { type: 'button', 'data-active': wbFilter === f.id ? 'true' : 'false' },
        });
        c.addEventListener('click', () => {
          wbFilter = f.id;
          wbLimit = 60;
          rerender();
        });
        filterRow.appendChild(c);
      }
      wrap.appendChild(filterRow);

      const themeRow = el('div', { className: 'wg-chip-row' });
      const allChip = el('button', {
        className: 'wg-chip',
        text: '全部分册',
        attrs: { type: 'button', 'data-active': wbTheme === 'all' ? 'true' : 'false' },
      });
      allChip.addEventListener('click', () => {
        wbTheme = 'all';
        wbLimit = 60;
        rerender();
      });
      themeRow.appendChild(allChip);
      for (const t of ALBUM_THEMES) {
        const tc = el('button', {
          className: 'wg-chip',
          text: t.title,
          attrs: { type: 'button', 'data-active': wbTheme === t.id ? 'true' : 'false' },
        });
        tc.addEventListener('click', () => {
          wbTheme = t.id;
          wbLimit = 60;
          rerender();
        });
        themeRow.appendChild(tc);
      }
      wrap.appendChild(themeRow);

      const gridHost = el('div', { css: 'display:flex;flex-direction:column;gap:12px;' });
      wrap.appendChild(gridHost);

      const renderGrid = () => {
        gridHost.innerHTML = '';
        const base: readonly BookEntry[] = wbTheme === 'all' ? BOOK_ENTRIES : entriesForTheme(wbTheme);
        const matched = base.filter((entry) => {
          const st = wordCardState(engine, entry.w.id);
          if (wbFilter === 'lit' && st === 'none') return false;
          if (wbFilter === 'gold' && st !== 'gold') return false;
          if (wbFilter === 'weak' && !isWeak(entry.w.id)) return false;
          if (wbQuery && !entry.w.en.toLowerCase().includes(wbQuery) && !entry.w.zh.toLowerCase().includes(wbQuery)) {
            return false;
          }
          return true;
        });

        if (!matched.length) {
          gridHost.appendChild(
            el('div', {
              className: 'wg-card',
              css: 'text-align:center;padding:28px;color:var(--wg-ink-soft);',
              text: '没有符合条件的单词，换个筛选条件或关键词试试吧。',
            }),
          );
          return;
        }

        const grid = el('div', { className: 'wg-word-grid' });
        const slice = matched.slice(0, wbLimit);
        for (const entry of slice) {
          const st = wordCardState(engine, entry.w.id);
          const card = el(
            'button',
            {
              className: 'wg-word-card',
              attrs: { type: 'button', 'data-state': st },
            },
            el(
              'div',
              { css: 'display:flex;justify-content:space-between;align-items:center;gap:4px;' },
              el('span', { className: 'wg-word-en', text: entry.w.en }),
              el('span', { css: 'font-size:13px;', text: st === 'gold' ? '★' : st === 'lit' ? '✓' : '' }),
            ),
            el('div', { className: 'wg-word-zh', text: entry.w.short }),
          );
          card.addEventListener('click', () => openWordDetailModal(entry));
          grid.appendChild(card);
        }
        gridHost.appendChild(grid);

        if (matched.length > wbLimit) {
          const moreBtn = el('button', {
            className: 'wg-btn',
            css: 'align-self:center;min-width:200px;',
            text: `加载更多（已显示 ${slice.length} / ${matched.length}）`,
            attrs: { type: 'button' },
          });
          moreBtn.addEventListener('click', () => {
            wbLimit += 60;
            renderGrid();
          });
          gridHost.appendChild(moreBtn);
        }
      };
      renderGrid();
    } else if (activeSub === 'stats') {
      const stats = computeStats(engine, now);
      const streak = streakInfo(engine, now);
      const col = collectionCounts(engine);
      const heat = computeHeatmap(engine, now, 12);

      const kpi = el('div', { className: 'wg-kpi-grid' });
      const addKpi = (val: string, label: string) =>
        kpi.appendChild(el('div', { className: 'wg-kpi' }, el('div', { className: 'wg-kpi-val', text: val }), el('div', { className: 'wg-kpi-label', text: label })));
      addKpi(`${stats.totalMinutes} 分钟`, `累计学习（${stats.totalSessions} 局）`);
      addKpi(`${col.lit} / ${col.gold}`, '已点亮词 / 金卡拼写');
      addKpi(`${streak.days} 天`, `连续打卡 · 护签盾 ${streak.freezes} 张`);
      addKpi(`${stats.wordsMastered}`, '深度掌握词汇数');
      wrap.appendChild(kpi);

      // 90-day heatmap card
      const heatCard = el('div', { className: 'wg-card' });
      heatCard.appendChild(
        el(
          'div',
          { css: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap;' },
          el('div', { css: 'font-size:15px;font-weight:800;', text: '近 12 周（84 天）打卡热力图' }),
          el('div', { css: 'font-size:12px;color:var(--wg-ink-muted);', text: '绿格=当日刷词量 · 蓝格=护签盾保签' }),
        ),
      );
      const hGrid = el('div', { className: 'wg-heat-grid' });
      for (let w = 0; w < 12; w++) {
        const colDiv = el('div', { className: 'wg-heat-col' });
        for (let d = 0; d < 7; d++) {
          const cell = heat[w * 7 + d];
          const lvl = cell ? (cell.level >= 3 ? '3' : String(cell.level)) : '0';
          colDiv.appendChild(
            el('div', {
              className: 'wg-heat-cell',
              attrs: {
                'data-lvl': lvl,
                'data-freeze': cell?.frozen ? '1' : '0',
                title: cell ? `${cell.key}: ${cell.answers} 题 (${cell.minutes} 分钟)${cell.frozen ? ' [护签盾]' : ''}` : '',
              },
            }),
          );
        }
        hGrid.appendChild(colDiv);
      }
      heatCard.appendChild(hGrid);
      wrap.appendChild(heatCard);

      // v8.0 拼写错因智能体检 & 专属处方
      const diag = diagnoseSpellingErrors(engine);
      const diagCard = el('div', { className: 'wg-card' });
      const dHead = el('div', {
        css: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap;',
      });
      dHead.appendChild(
        el(
          'div',
          {},
          el('div', { css: 'font-size:15px;font-weight:800;', text: '🩺 拼写错因智能体检 & 专属处方' }),
          el('div', {
            css: 'font-size:12px;color:var(--wg-ink-muted);margin-top:2px;',
            text:
              diag.totalAnalyzed > 0
                ? `已分析 ${diag.totalAnalyzed} 个错词${diag.hasTypedSamples ? '（含真实拼写错例）' : ''} · ${diag.summaryLine}`
                : '完成几局听写或拼写后，系统将自动识别孩子的拼写薄弱规律并生成专属处方关。',
          }),
        ),
      );
      if (diag.prescriptionWordIds.length >= 2) {
        const rxBtn = el('button', {
          className: 'wg-btn wg-btn-sm wg-btn-primary',
          text: `⚔️ 一键开练处方关 (${diag.prescriptionWordIds.length}词)`,
          attrs: { type: 'button' },
        });
        rxBtn.addEventListener('click', () => {
          const lvl = buildPrescriptionLevel(
            engine,
            diag.prescriptionWordIds,
            diag.patterns[0]?.title || '拼写错因处方',
          );
          if (lvl) actions.startBattle(lvl.id);
        });
        dHead.appendChild(rxBtn);
      }
      diagCard.appendChild(dHead);

      if (diag.patterns.length > 0) {
        const maxCnt = Math.max(1, diag.patterns[0].count);
        const list = el('div', { css: 'display:flex;flex-direction:column;gap:10px;margin-top:8px;' });
        for (const pat of diag.patterns) {
          const pct = Math.max(18, Math.round((pat.count / maxCnt) * 100));
          const pBox = el('div', {
            css: 'background:var(--wg-surface-alt);border:2px solid var(--wg-border-soft);border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;',
          });
          const top = el(
            'div',
            { css: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;' },
            el('div', { css: 'font-size:14px;font-weight:800;', text: `${pat.icon} ${pat.title}` }),
            el('div', { css: 'font-size:12px;font-weight:700;color:var(--wg-accent);', text: `涉及 ${pat.wordIds.length} 词` }),
          );
          const barWrap = el('div', {
            css: 'height:7px;border-radius:999px;background:var(--wg-surface-soft);overflow:hidden;',
          });
          barWrap.appendChild(
            el('div', { css: `height:100%;width:${pct}%;background:var(--wg-accent);border-radius:999px;` }),
          );
          const tip = el('div', { css: 'font-size:12px;color:var(--wg-ink-soft);line-height:1.45;', text: `💡 ${pat.tip}` });
          const exRow = el('div', { className: 'wg-chip-row' });
          for (const ex of pat.examples.slice(0, 5)) {
            const cleanZh = ex.zh.slice(0, 7).replace(/[;；、，,\s]+$/, '');
            const label = ex.typed ? `${ex.en} (曾拼 ${ex.typed})` : `${ex.en} · ${cleanZh}`;
            const chip = el('button', { className: 'wg-chip', text: label, attrs: { type: 'button' } });
            chip.addEventListener('click', () => ctx().platform.speech.say(ex.en, { interrupt: true }));
            exRow.appendChild(chip);
          }
          if (pat.wordIds.length >= 2) {
            const subRx = el('button', {
              className: 'wg-chip',
              css: 'background:var(--wg-sun-soft);color:var(--wg-ink);border-color:var(--wg-border);',
              text: '▶ 专攻此项',
              attrs: { type: 'button' },
            });
            subRx.addEventListener('click', () => {
              const lvl = buildPrescriptionLevel(engine, pat.wordIds, pat.title);
              if (lvl) actions.startBattle(lvl.id);
            });
            exRow.appendChild(subRx);
          }
          pBox.append(top, barWrap, tip, exRow);
          list.appendChild(pBox);
        }
        diagCard.appendChild(list);
      }
      wrap.appendChild(diagCard);

      // Parent & Tools Action Bar
      const toolsCard = el('div', { className: 'wg-card' });
      toolsCard.appendChild(el('div', { css: 'font-size:15px;font-weight:800;margin-bottom:10px;', text: '家长工具与设备设置' }));
      const btnRow = el('div', { className: 'wg-row' });
      const addTool = (label: string, cls: string, onClick: () => void) => {
        const b = el('button', { className: `wg-btn wg-btn-sm ${cls}`, text: label, attrs: { type: 'button' } });
        b.addEventListener('click', onClick);
        btnRow.appendChild(b);
      };
      addTool('👩‍🏫 班群听写工作台', 'wg-btn-green', () => navigateDomView('workbench'));
      addTool('🖨️ 打印 A4 错词卷', 'wg-btn-primary', () => openPrintableWorksheet());
      addTool('🖼️ 每周战报 PNG', 'wg-btn-sun', () => openWeeklyPosterDialog());
      addTool('🎯 亲子约定目标', '', () => openParentGoalDialog(() => rerender()));
      addTool('☁️ Oracle 云同步', 'wg-btn-blue', () => openCloudSyncDialog(() => actions.onProfileChanged()));
      addTool('👤 切换孩子档案', '', () => openProfilesModal(() => actions.onProfileChanged()));
      addTool(`⏱️ 每日上限 (${engine.data.limit?.minutes || '不限'})`, '', () => openDailyLimitModal(() => rerender()));
      addTool(getSkin() === 'teen' ? '☀️ 切回童趣绘本风' : '🌙 切换少年星空风', '', () => {
        const next = getSkin() === 'teen' ? 'kid' : 'teen';
        setSkin(next);
        syncDocumentSkin(next);
        actions.onSkinChanged();
        rerender();
      });
      addTool('📦 备份 / 恢复存档', '', async () => {
        const code = await exportBackupCode(engine.data);
        openTextDialog({
          title: '备份或恢复学习进度',
          message: '复制下方备份码保存，或粘贴之前的备份码点「恢复」：',
          text: code,
          readOnly: false,
          buttons: [
            {
              label: '复制备份码',
              primary: true,
              onClick: async (v, setSt) => {
                const ok = await copyText(v);
                setSt(ok ? '✅ 已复制备份码' : '请手动全选复制');
                return false;
              },
            },
            {
              label: '导入恢复',
              onClick: async (v, setSt) => {
                const parsed = await importBackupCode(v.trim());
                if (!parsed) {
                  setSt('备份码格式无效，请检查是否完整');
                  return false;
                }
                ctx().engine.data = parsed;
                await ctx().save();
                actions.onProfileChanged();
                return true;
              },
            },
          ],
        });
      });
      addTool('💬 反馈问题或建议', '', () => openFeedbackDialog());
      const guideLink = el('a', {
        className: 'wg-btn wg-btn-sm',
        css: 'text-decoration:none;',
        text: '📖 家长与使用指南',
        attrs: { href: './guide.html', target: '_blank', rel: 'noopener' },
      });
      btnRow.appendChild(guideLink);
      toolsCard.appendChild(btnRow);
      wrap.appendChild(toolsCard);

      // Weak words & Hard levels
      if (stats.weakWords.length > 0) {
        const weakCard = el('div', { className: 'wg-card' });
        const wHead = el('div', { css: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap;' });
        wHead.appendChild(el('div', { css: 'font-size:15px;font-weight:800;', text: `常错词 Top ${Math.min(12, stats.weakWords.length)}（点词可听读）` }));
        const weakLvl = buildWeakWordsLevel(engine, stats.weakWords.map((w) => w.id));
        if (weakLvl) {
          const goWeak = el('button', { className: 'wg-btn wg-btn-sm wg-btn-primary', text: '⚔️ 专练常错词', attrs: { type: 'button' } });
          goWeak.addEventListener('click', () => actions.startBattle(weakLvl.id));
          wHead.appendChild(goWeak);
        }
        weakCard.appendChild(wHead);
        const wRow = el('div', { className: 'wg-chip-row' });
        for (const ww of stats.weakWords.slice(0, 12)) {
          const ch = el('button', { className: 'wg-chip', text: `${ww.en} · ${ww.zh.slice(0, 8)} (错${ww.missed})`, attrs: { type: 'button' } });
          ch.addEventListener('click', () => ctx().platform.speech.say(ww.en, { interrupt: true }));
          wRow.appendChild(ch);
        }
        weakCard.appendChild(wRow);
        wrap.appendChild(weakCard);
      }

      if (stats.hardLevels.length > 0) {
        const hardCard = el('div', { className: 'wg-card' });
        hardCard.appendChild(el('div', { css: 'font-size:15px;font-weight:800;margin-bottom:8px;', text: '卡住的关（点击直接重练）' }));
        const hRow = el('div', { className: 'wg-chip-row' });
        for (const hl of stats.hardLevels.slice(0, 6)) {
          const b = el('button', { className: 'wg-chip', text: `${hl.title}（未过 ${hl.fails} 次）`, attrs: { type: 'button' } });
          b.addEventListener('click', () => actions.startBattle(hl.id));
          hRow.appendChild(b);
        }
        hardCard.appendChild(hRow);
        wrap.appendChild(hardCard);
      }
    } else {
      // Castle & Pets summary + 1-click jump into interactive Phaser CastleScene
      const pet = petState(engine);
      const stars = availableCastleStars(engine);
      const heroCard = el('div', {
        className: 'wg-card',
        css: 'display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;',
      });
      const left = el('div', { css: 'display:flex;align-items:center;gap:14px;' });
      const cImg = uiArtUrl('icon-castle');
      if (cImg) left.appendChild(el('img', { attrs: { src: cImg, alt: '' }, css: 'width:58px;height:58px;object-fit:contain;' }));
      left.appendChild(
        el(
          'div',
          {},
          el('div', { css: 'font-size:19px;font-weight:800;', text: '我的守卫城堡 & 星光园' }),
          el('div', {
            className: 'wg-sub',
            text: `可用建造星 ⭐ ${stars} · 主宠：${pet ? `${pet.name}（${pet.title}）` : '待领养'}`,
          }),
        ),
      );
      const enterBtn = el('button', { className: 'wg-btn wg-btn-primary', text: '进入互动城堡庭院 →', attrs: { type: 'button' } });
      enterBtn.addEventListener('click', () => actions.startScene('castle'));
      heroCard.append(left, enterBtn);
      wrap.appendChild(heroCard);

      const bGrid = el('div', { className: 'wg-grid-cards' });
      for (const b of CASTLE_BUILDINGS) {
        const lv = buildingLevel(engine, b.id);
        bGrid.appendChild(
          el(
            'div',
            { className: 'wg-card' },
            el('div', { css: 'font-size:16px;font-weight:800;', text: `${b.emoji} ${b.name} · Lv.${lv}/${b.maxLevel}` }),
            el('div', { className: 'wg-sub', css: 'margin-top:4px;', text: b.effectText(lv) }),
          ),
        );
      }
      wrap.appendChild(bGrid);
    }

    host.appendChild(wrap);
  };

  rerender();
}
