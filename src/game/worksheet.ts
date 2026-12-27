import { wordFamily } from '../core/content/word-families';
import { findWordByText, wordById, WORDS } from '../core/content/words';
import { splitSyllables } from '../core/phonics';
import { computeStats } from '../core/stats';
import { APP_VERSION } from './analytics';
import { ctx } from './context';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

export interface PrintableWordItem {
  en: string;
  zh: string;
  sentence?: string;
  family?: string;
}

function renderAndOpenWorksheet(title: string, subtitle: string, items: PrintableWordItem[]): void {
  if (!items.length) return;
  const rows = items
    .map((item, idx) => {
      const syl = splitSyllables(item.en).join(' · ');
      const clue = item.sentence ? `<div class="sent">${esc(item.sentence)}</div>` : '';
      const famHtml = item.family ? `<span class="fam">词族：${esc(item.family)}</span>` : '';
      return `
      <tr>
        <td class="num">${idx + 1}</td>
        <td class="zh">
          <div class="meaning">${esc(item.zh || '（请根据读音或首字母提示默写）')}</div>
          <div class="meta">音节提示：${esc(syl)} ${famHtml}</div>
          ${clue}
        </td>
        <td class="write">
          <div class="lines"></div>
        </td>
        <td class="write">
          <div class="lines"></div>
        </td>
      </tr>`;
    })
    .join('');

  const answerKey = items
    .map((item, i) => `<span>${i + 1}. <b>${esc(item.en)}</b></span>`)
    .join('');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>单词守卫 · ${esc(title)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  body { font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; color: #2b2118; margin: 0; padding: 16px; background: #fff; }
  .bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 2px solid #4a3426; }
  .bar h1 { margin: 0; font-size: 20px; }
  .bar .sub { font-size: 12px; color: #6d5846; margin-top: 3px; }
  .actions { display: flex; gap: 8px; }
  .btn { padding: 7px 14px; border: 2px solid #4a3426; border-radius: 8px; background: #f08a3c; color: #fff; font-weight: 700; cursor: pointer; font-size: 14px; }
  .btn.sec { background: #fff; color: #4a3426; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid #c9b99c; padding: 6px 8px; vertical-align: middle; }
  th { background: #fff4dc; text-align: left; font-size: 12px; }
  .num { width: 28px; text-align: center; font-weight: 700; color: #7a5a40; }
  .zh { width: 44%; }
  .meaning { font-size: 14px; font-weight: 700; }
  .meta { font-size: 11px; color: #7a5a40; margin-top: 2px; }
  .fam { color: #2563eb; margin-left: 6px; }
  .sent { font-size: 11px; color: #4a3426; margin-top: 2px; font-style: italic; }
  .write { width: 26%; }
  .lines { height: 24px; border-top: 1px dashed #d4c5ab; border-bottom: 1.5px solid #9e8c72; background: linear-gradient(to bottom, transparent 48%, #e8dec9 48%, #e8dec9 52%, transparent 52%); }
  .key { margin-top: 14px; padding-top: 8px; border-top: 1.5px dashed #c9b99c; font-size: 11px; color: #6d5846; line-height: 1.8; }
  .key span { display: inline-block; margin-right: 12px; }
  .foot { margin-top: 10px; padding-top: 6px; border-top: 1px solid #e5dac6; display: flex; justify-content: space-between; font-size: 10px; color: #8a745d; }
  @media print { .actions { display: none; } body { padding: 0; } }
</style>
</head>
<body>
  <div class="bar">
    <div>
      <h1>🛡️ 单词守卫 v${esc(APP_VERSION)} · ${esc(title)}</h1>
      <div class="sub">${esc(subtitle)}</div>
    </div>
    <div class="actions">
      <button class="btn" onclick="window.print()">🖨️ 立即打印 / 存为 PDF</button>
      <button class="btn sec" onclick="window.close()">关闭</button>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>中文释义 / 音节与例句提示</th>
        <th>第一次默写</th>
        <th>订正 / 复写</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="key"><b>家长/老师核对答案区（可沿虚线折起）：</b><br/>${answerKey}</div>
  <div class="foot">
    <span>🛡️ 单词守卫 Word Guard v${esc(APP_VERSION)} · 免费无广告中小学英语听写与词汇巩固</span>
    <span>playwordguard.com</span>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
}

/**
 * Print an A4 dictation sheet for any custom/class word list (used by Class Workbench & Radar).
 */
export function openCustomPrintableWorksheet(
  title: string,
  words: { word: string; zh?: string }[],
): void {
  const now = new Date(ctx().platform.now());
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const items: PrintableWordItem[] = words.slice(0, 30).map((it) => {
    const hit = findWordByText(it.word);
    return {
      en: hit?.en ?? it.word,
      zh: it.zh || hit?.zh || '',
      sentence: hit?.sentence,
      family: hit
        ? wordFamily(hit.id)
            .slice(0, 3)
            .map((f) => f.en)
            .join(', ')
        : undefined,
    };
  });
  renderAndOpenWorksheet(
    title || '班级英语听写默写卷',
    `日期：${dateStr}  |  共 ${items.length} 词  |  姓名：____________  |  得分：______ / ${items.length}`,
    items,
  );
}

/**
 * Open a crisp, print-ready A4 Weak-Words & Ebbinghaus Dictation Worksheet in a new tab/window.
 */
export function openPrintableWorksheet(): void {
  const engine = ctx().engine;
  const now = ctx().platform.now();
  const stats = computeStats(engine, now);
  const profileName = ctx().activeProfile.name;

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const w of stats.weakWords) {
    if (ids.length >= 20) break;
    ids.push(w.id);
    seen.add(w.id);
  }
  if (ids.length < 16) {
    for (const id of engine.seenWordIds()) {
      if (ids.length >= 20) break;
      if (!seen.has(id)) {
        try {
          wordById(id);
          ids.push(id);
          seen.add(id);
        } catch {
          // 跳过已失效的跨会话自定义临时词
        }
      }
    }
  }
  if (ids.length < 10) {
    for (const w of WORDS.slice(0, 16)) {
      if (ids.length >= 16) break;
      if (!seen.has(w.id)) {
        ids.push(w.id);
        seen.add(w.id);
      }
    }
  }

  const today = new Date(now);
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const items: PrintableWordItem[] = ids.map((id) => {
    const w = wordById(id);
    return {
      en: w.en,
      zh: w.zh,
      sentence: w.sentence,
      family: wordFamily(w.id)
        .slice(0, 3)
        .map((f) => f.en)
        .join(', '),
    };
  });

  renderAndOpenWorksheet(
    '专属消灭错词默写卷',
    `小守卫：${profileName}  |  日期：${dateStr}  |  共 ${items.length} 词  |  得分：______ / ${items.length}`,
    items,
  );
}
