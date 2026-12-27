import {
  COURSES,
  customDictationLevel,
  parseCustomWordList,
  unitLevels,
  type CustomWordEntry,
} from '../../core/content/levels';
import { findWordByText, wordById } from '../../core/content/words';
import { encodeDictationShare } from '../../core/share';
import { track } from '../analytics';
import { fetchClassRadar, setActiveClassRadar, type ClassRadarData } from '../class-radar';
import { createShortShareLink } from '../cloud-sync';
import { ctx } from '../context';
import { copyText } from '../ui/dialog';
import { el } from '../ui/dom';
import { recognizeWordsFromImage } from '../word-ocr';
import { openCustomPrintableWorksheet } from '../worksheet';

export interface ClassAssignmentRecord {
  id: string;
  radarId: string;
  title: string;
  url: string;
  words: CustomWordEntry[];
  blanks?: number;
  createdAt: number;
}

const STORAGE_KEY = 'word-guard:class-workbench-v8';

export function readClassAssignments(): ClassAssignmentRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function saveClassAssignment(entry: ClassAssignmentRecord): void {
  try {
    const prev = readClassAssignments().filter((x) => x.radarId !== entry.radarId);
    const next = [entry, ...prev].slice(0, 20);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function removeClassAssignment(radarId: string): void {
  try {
    const next = readClassAssignments().filter((x) => x.radarId !== radarId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function formatGroupMessage(title: string, wordCount: number, url: string): string {
  return `【英语听写通知】${title}（共 ${wordCount} 词，真人美英双音 + 自动批改）\n点开直接听写：${url}`;
}

export function renderWorkbenchView(
  host: HTMLElement,
  onBack: () => void,
  onStartBattle: (levelId: string) => void,
): void {
  let blankMode: 'full' | 'half' = 'full';
  let selectedCourseId = COURSES.find((c) => c.id === 'pep-3a')?.id ?? COURSES[0].id;
  let selectedUnit = 0;

  const rerender = () => {
    host.innerHTML = '';
    const wrap = el('div', { className: 'wg-container' });

    const head = el(
      'div',
      { className: 'wg-page-head' },
      el('button', { className: 'wg-btn wg-btn-sm', text: '← 返回', attrs: { type: 'button' } }),
      el('div', { className: 'wg-page-title', text: '👩‍🏫 班群听写工作台' }),
      el('span', { className: 'wg-pill-badge', css: 'font-size:12px;padding:4px 10px;', text: '免登录 · 老师/家委会专用' }),
    );
    (head.firstChild as HTMLButtonElement).addEventListener('click', onBack);
    wrap.appendChild(head);

    // 1. 布置本周听写卡片
    const composer = el('div', { className: 'wg-card', css: 'display:flex;flex-direction:column;gap:10px;' });
    composer.appendChild(
      el(
        'div',
        {},
        el('div', { css: 'font-size:16px;font-weight:800;', text: '① 快速布置班群听写（支持教材一键取词 / 粘贴 / 黑板拍照）' }),
        el('div', {
          className: 'wg-sub',
          css: 'margin-top:2px;',
          text: '生成超短链直接发微信群，自动匿名统计全班完成人数与高频错词，也可一键打印 A4 默写卷。',
        }),
      ),
    );

    const titleInput = el('input', {
      className: 'wg-input',
      attrs: {
        id: 'wg-wb-title',
        name: 'workbenchTitle',
        placeholder: '听写标题（选填，如：五年级 Unit 3 周五听写）',
      },
    });
    composer.appendChild(titleInput);

    // 教材一键取词快捷条
    const pickRow = el('div', { className: 'wg-row' });
    const courseSel = el('select', {
      className: 'wg-select',
      css: 'flex:1 1 200px;min-width:190px;padding-right:28px;',
      attrs: { id: 'wg-wb-course', name: 'workbenchCourse', 'aria-label': '选择教材' },
    });
    for (const c of COURSES) {
      courseSel.appendChild(el('option', { text: c.title, attrs: { value: c.id } }));
    }
    courseSel.value = selectedCourseId;

    const unitSel = el('select', {
      className: 'wg-select',
      css: 'flex:1 1 190px;min-width:185px;padding-right:28px;',
      attrs: { id: 'wg-wb-unit', name: 'workbenchUnit', 'aria-label': '选择单元' },
    });
    const fillUnits = () => {
      unitSel.innerHTML = '';
      const course = COURSES.find((c) => c.id === selectedCourseId) ?? COURSES[0];
      for (let u = 0; u < course.units.length; u++) {
        unitSel.appendChild(el('option', { text: `U${u + 1} ${course.units[u].title.slice(0, 10)}`, attrs: { value: String(u) } }));
      }
      selectedUnit = Math.min(selectedUnit, Math.max(0, course.units.length - 1));
      unitSel.value = String(selectedUnit);
    };
    fillUnits();
    courseSel.addEventListener('change', () => {
      selectedCourseId = courseSel.value;
      selectedUnit = 0;
      fillUnits();
    });
    unitSel.addEventListener('change', () => {
      selectedUnit = Number(unitSel.value) || 0;
    });

    const loadUnitBtn = el('button', {
      className: 'wg-btn wg-btn-sm wg-btn-sun',
      text: '⚡ 填入本单元词',
      attrs: { type: 'button' },
    });
    pickRow.append(courseSel, unitSel, loadUnitBtn);
    composer.appendChild(pickRow);

    // 粘贴 + 拍照识词工具栏
    const toolRow = el('div', { className: 'wg-row' });
    const pasteBtn = el('button', { className: 'wg-btn wg-btn-sm', text: '📋 粘贴剪贴板', attrs: { type: 'button' } });
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.style.display = 'none';
    const ocrBtn = el('button', { className: 'wg-btn wg-btn-sm', text: '📷 拍照/选图识词', attrs: { type: 'button' } });
    ocrBtn.addEventListener('click', () => fileInput.click());

    const fullBtn = el('button', {
      className: `wg-btn wg-btn-sm${blankMode === 'full' ? ' wg-btn-primary' : ''}`,
      text: '整词听写',
      attrs: { type: 'button' },
    });
    const halfBtn = el('button', {
      className: `wg-btn wg-btn-sm${blankMode === 'half' ? ' wg-btn-primary' : ''}`,
      text: '补字母(低龄)',
      attrs: { type: 'button' },
    });
    const syncMode = () => {
      fullBtn.className = `wg-btn wg-btn-sm${blankMode === 'full' ? ' wg-btn-primary' : ''}`;
      halfBtn.className = `wg-btn wg-btn-sm${blankMode === 'half' ? ' wg-btn-primary' : ''}`;
    };
    fullBtn.addEventListener('click', () => {
      blankMode = 'full';
      syncMode();
    });
    halfBtn.addEventListener('click', () => {
      blankMode = 'half';
      syncMode();
    });
    toolRow.append(pasteBtn, ocrBtn, fileInput, fullBtn, halfBtn);
    composer.appendChild(toolRow);

    const textarea = el('textarea', {
      className: 'wg-textarea',
      css: 'min-height:112px;',
      attrs: {
        id: 'wg-wb-words',
        name: 'workbenchWords',
        placeholder: '每行一个词，或粘贴微信词单（最多 30 词），例如：\napple 苹果\nlibrary 图书馆',
      },
    });
    textarea.autocomplete = 'off';
    textarea.autocapitalize = 'off';
    textarea.spellcheck = false;
    composer.appendChild(textarea);

    const status = el('div', { className: 'wg-status', css: 'color:var(--wg-ink-soft);' });
    composer.appendChild(status);

    const updatePreview = () => {
      const parsed = parseCustomWordList(textarea.value);
      if (!parsed.length) {
        status.textContent = '';
        return;
      }
      let recorded = 0;
      const speech = ctx().platform.speech;
      for (const item of parsed) {
        const hit = findWordByText(item.word);
        if (speech.has?.(hit?.en ?? item.word)) recorded++;
      }
      status.style.color = 'var(--wg-green)';
      status.textContent = `已识别 ${parsed.length} 词（真人录音 ${recorded} 词${parsed.length > recorded ? `，系统朗读兜底 ${parsed.length - recorded} 词` : ''}）`;
    };
    textarea.addEventListener('input', updatePreview);

    loadUnitBtn.addEventListener('click', () => {
      const course = COURSES.find((c) => c.id === selectedCourseId);
      if (!course) return;
      const lvls = unitLevels(course.id, selectedUnit);
      const wordIds = [...new Set(lvls.flatMap((l) => l.wordIds))]
        .filter((id) => wordById(id).spellable)
        .slice(0, 30);
      const lines = wordIds.map((id) => {
        const w = wordById(id);
        return `${w.en} ${w.short}`;
      });
      textarea.value = lines.join('\n');
      if (!titleInput.value.trim()) {
        titleInput.value = `${course.short} U${selectedUnit + 1} ${course.units[selectedUnit]?.title ?? ''}`.trim();
      }
      updatePreview();
    });

    pasteBtn.addEventListener('click', async () => {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip.trim()) {
          textarea.value = clip.trim();
          updatePreview();
        }
      } catch {
        status.style.color = 'var(--wg-ink-soft)';
        status.textContent = '请直接长按上方输入框粘贴词单';
        textarea.focus();
      }
    });

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      ocrBtn.disabled = true;
      status.style.color = 'var(--wg-ink-soft)';
      try {
        const words = await recognizeWordsFromImage(file, (msg) => {
          status.textContent = msg;
        });
        if (words.length) {
          textarea.value = words.join('\n');
          updatePreview();
        } else {
          status.style.color = 'var(--wg-bad)';
          status.textContent = '未识别到清晰英文单词，请重试或手动粘贴';
        }
      } catch {
        status.style.color = 'var(--wg-bad)';
        status.textContent = '本地识词加载失败，请手动粘贴词单';
      } finally {
        ocrBtn.disabled = false;
      }
    });

    const actRow = el('div', { className: 'wg-row' });
    const publishBtn = el('button', {
      className: 'wg-btn wg-btn-primary',
      text: '🚀 发布并复制群听写短链',
      attrs: { type: 'button' },
    });
    const printBtn = el('button', {
      className: 'wg-btn wg-btn-blue',
      text: '🖨️ 打印本份 A4 默写卷',
      attrs: { type: 'button' },
    });
    const testBtn = el('button', {
      className: 'wg-btn',
      text: '▶ 立即试练',
      attrs: { type: 'button' },
    });

    publishBtn.addEventListener('click', async () => {
      const parsed = parseCustomWordList(textarea.value);
      if (!parsed.length) {
        status.style.color = 'var(--wg-bad)';
        status.textContent = '请先填入或粘贴至少 1 个英文单词';
        textarea.focus();
        return;
      }
      const title =
        titleInput.value.trim() ||
        `班群听写 · ${new Date().getMonth() + 1}月${new Date().getDate()}日 (${parsed.length}词)`;
      const blanks = blankMode === 'half' ? 0.45 : undefined;
      publishBtn.disabled = true;
      status.style.color = 'var(--wg-ink-soft)';
      status.textContent = '正在生成班级超短链与错词雷达……';
      try {
        const token = encodeDictationShare({ words: parsed, blanks });
        const url = await createShortShareLink('dict', token);
        const shortMatch = url.match(/#s=([a-zA-Z0-9_-]+)/);
        const radarId = shortMatch ? shortMatch[1] : `loc_${Date.now().toString(36)}`;
        setActiveClassRadar(radarId);
        saveClassAssignment({
          id: radarId,
          radarId,
          title,
          url,
          words: parsed,
          blanks,
          createdAt: Date.now(),
        });
        const msg = formatGroupMessage(title, parsed.length, url);
        const copied = await copyText(msg);
        track('workbench_publish', { words: parsed.length });
        status.style.color = 'var(--wg-green)';
        status.textContent = copied
          ? '✅ 已发布并复制微信群通知 + 短链！直接粘贴到家长群即可。'
          : `✅ 已发布！短链：${url}`;
        renderHistory();
      } finally {
        publishBtn.disabled = false;
      }
    });

    printBtn.addEventListener('click', () => {
      const parsed = parseCustomWordList(textarea.value);
      if (!parsed.length) {
        status.style.color = 'var(--wg-bad)';
        status.textContent = '请先填入单词再打印 A4 默写卷';
        return;
      }
      openCustomPrintableWorksheet(titleInput.value.trim() || '班群听写默写卷', parsed);
    });

    testBtn.addEventListener('click', () => {
      const parsed = parseCustomWordList(textarea.value);
      if (!parsed.length) {
        status.style.color = 'var(--wg-bad)';
        status.textContent = '请先填入单词再开始试练';
        return;
      }
      const lvl = customDictationLevel(parsed, { blanks: blankMode === 'half' ? 0.45 : undefined });
      if (lvl) onStartBattle(lvl.id);
    });

    actRow.append(publishBtn, printBtn, testBtn);
    composer.appendChild(actRow);
    wrap.appendChild(composer);

    // 2. 历次布置看板与实时错词雷达
    const histSection = el('div', { css: 'display:flex;flex-direction:column;gap:10px;' });
    wrap.appendChild(histSection);

    const renderHistory = () => {
      histSection.innerHTML = '';
      const list = readClassAssignments();
      histSection.appendChild(
        el(
          'div',
          { css: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;' },
          el('div', { className: 'wg-section-title', text: `② 历次班群听写与实时错词雷达（${list.length} 份）` }),
          el('button', { className: 'wg-btn wg-btn-sm', text: '🔄 刷新交卷数据', attrs: { type: 'button' } }),
        ),
      );
      const refBtn = histSection.querySelector('button') as HTMLButtonElement;
      refBtn.addEventListener('click', () => renderHistory());

      if (!list.length) {
        histSection.appendChild(
          el('div', {
            className: 'wg-card',
            css: 'text-align:center;color:var(--wg-ink-soft);padding:24px;',
            text: '还没有发布过班群听写。在上方选单元或粘贴词单，点「发布并复制群听写短链」即可实时追踪全班交卷与高频错词！',
          }),
        );
        return;
      }

      for (const item of list) {
        const dt = new Date(item.createdAt);
        const dtStr = `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        const card = el('div', { className: 'wg-card', css: 'display:flex;flex-direction:column;gap:8px;' });
        const top = el(
          'div',
          { css: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;' },
          el(
            'div',
            {},
            el('div', { css: 'font-size:15px;font-weight:800;', text: item.title }),
            el('div', {
              css: 'font-size:12px;color:var(--wg-ink-muted);',
              text: `${dtStr} · 共 ${item.words.length} 词 · ${item.blanks ? '补字母模式' : '整词听写'}`,
            }),
          ),
          el('span', { className: 'wg-pill-badge', text: '正在拉取交卷…' }),
        );
        const badge = top.lastChild as HTMLSpanElement;
        const radarBox = el('div', { css: 'display:flex;flex-direction:column;gap:6px;' });
        const btnRow = el('div', { className: 'wg-row' });

        const copyBtn = el('button', { className: 'wg-btn wg-btn-sm wg-btn-blue', text: '📋 复制群通知', attrs: { type: 'button' } });
        copyBtn.addEventListener('click', async () => {
          const ok = await copyText(formatGroupMessage(item.title, item.words.length, item.url));
          copyBtn.textContent = ok ? '✅ 已复制！' : '复制失败';
          setTimeout(() => (copyBtn.textContent = '📋 复制群通知'), 2000);
        });

        const playBtn = el('button', { className: 'wg-btn wg-btn-sm', text: '▶ 试练', attrs: { type: 'button' } });
        playBtn.addEventListener('click', () => {
          setActiveClassRadar(item.radarId);
          const lvl = customDictationLevel(item.words, { blanks: item.blanks });
          if (lvl) onStartBattle(lvl.id);
        });

        const sheetBtn = el('button', { className: 'wg-btn wg-btn-sm', text: '🖨️ 打印原卷', attrs: { type: 'button' } });
        sheetBtn.addEventListener('click', () => openCustomPrintableWorksheet(item.title, item.words));

        const delBtn = el('button', { className: 'wg-btn wg-btn-sm wg-btn-danger', text: '删', attrs: { type: 'button' } });
        delBtn.addEventListener('click', () => {
          removeClassAssignment(item.radarId);
          renderHistory();
        });

        btnRow.append(copyBtn, playBtn, sheetBtn, delBtn);
        card.append(top, radarBox, btnRow);
        histSection.appendChild(card);

        // 异步拉取班级错词雷达
        void fetchClassRadar(item.radarId).then((data: ClassRadarData) => {
          if (!badge.isConnected) return;
          if (!data.participants) {
            badge.textContent = '待同学交卷';
            radarBox.innerHTML =
              '<div style="font-size:12px;color:var(--wg-ink-muted);">把短链发进微信群后，同学交卷将自动在这里匿名汇总高频错词。</div>';
            return;
          }
          badge.textContent = `👥 ${data.participants} 人已交 · 🎯 均分 ${data.avgAcc}%`;
          if (data.topMissed.length > 0) {
            const chips = el('div', { className: 'wg-chip-row' });
            for (const m of data.topMissed.slice(0, 6)) {
              const ch = el('button', {
                className: 'wg-chip',
                text: `🔥 ${m.word} (错${m.count}人)`,
                attrs: { type: 'button' },
              });
              ch.addEventListener('click', () => ctx().platform.speech.say(m.word, { interrupt: true }));
              chips.appendChild(ch);
            }
            radarBox.appendChild(chips);

            const drillWords = data.topMissed.slice(0, 12).map((m) => ({ word: m.word }));
            const drillLinkBtn = el('button', {
              className: 'wg-btn wg-btn-sm wg-btn-primary',
              text: `🔥 发全班错词巩固短链 (${drillWords.length}词)`,
              attrs: { type: 'button' },
            });
            drillLinkBtn.addEventListener('click', async () => {
              const token = encodeDictationShare({ words: drillWords, blanks: item.blanks });
              const u = await createShortShareLink('dict', token);
              const ok = await copyText(formatGroupMessage(`${item.title} · 高频错词巩固`, drillWords.length, u));
              drillLinkBtn.textContent = ok ? '✅ 巩固短链已复制！' : '复制失败';
            });
            const drillPrintBtn = el('button', {
              className: 'wg-btn wg-btn-sm wg-btn-green',
              text: '🖨️ 打印全班错词 A4 卷',
              attrs: { type: 'button' },
            });
            drillPrintBtn.addEventListener('click', () =>
              openCustomPrintableWorksheet(`${item.title} · 高频错词巩固卷`, drillWords),
            );
            btnRow.prepend(drillLinkBtn, drillPrintBtn);
          } else {
            radarBox.innerHTML = '<div style="font-size:13px;color:var(--wg-green);font-weight:700;">🎉 全班目前零错词！</div>';
          }
        });
      }
    };

    renderHistory();
    host.appendChild(wrap);
  };

  rerender();
}
