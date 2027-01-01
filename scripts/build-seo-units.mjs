#!/usr/bin/env node
/**
 * Programmatic SEO (pSEO) static unit word-list page generator for Word Guard (playwordguard.com).
 *
 * Reads live curriculum, vocabulary, phonics syllable breaks, word families, and dictation share
 * encoding directly from `src/core/` (bundled in-memory via esbuild — zero extra dependencies).
 *
 * Usage:
 *   node scripts/build-seo-units.mjs --sample          # Generate 3 preview sample pages only (no sitemap change)
 *   node scripts/build-seo-units.mjs --all             # Generate all 743 unit pages + /words/index.html + sitemap.xml
 *   node scripts/build-seo-units.mjs --all --dry-run   # Print stats without writing files
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const WORDS_OUT_DIR = path.join(PUBLIC_DIR, 'words');
const SITE_ORIGIN = 'https://playwordguard.com';
const TODAY = new Date().toISOString().slice(0, 10);

const SAMPLE_SLUGS = new Set(['pep-7a-u1', 'sh-5a-u1', 'ket-u1']);

const ROUTE_META = {
  pep: {
    name: '全国人教版 PEP 3–9 年级',
    topicPath: '../pep-english.html',
    topicUrl: `${SITE_ORIGIN}/pep-english.html`,
    topicTitle: '全国人教版 PEP 3–9 年级同步听写',
    accentLabel: '美音 / 英音双真人发音',
  },
  shanghai: {
    name: '上海沪教版 1–9 年级与中考',
    topicPath: '../shanghai-hujiao.html',
    topicUrl: `${SITE_ORIGIN}/shanghai-hujiao.html`,
    topicTitle: '上海沪教版与中考 1771 词专题',
    accentLabel: '英音 / 美音双真人发音',
  },
  cambridge: {
    name: '剑桥英语 5 级词库与定级',
    topicPath: '../cambridge-test.html',
    topicUrl: `${SITE_ORIGIN}/cambridge-test.html`,
    topicTitle: '剑桥 5 级水平测试与词库',
    accentLabel: '英音 / 美音双真人发音（剑桥考纲适配）',
  },
};

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escJson(obj) {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

const UNIT_CSS = `:root{--sky:#c9f0ee;--cream:#fffaf0;--card:#fffdf7;--ink:#4a2f1b;--ink-soft:#755337;--orange:#ff7a33;--orange-dark:#e65c17;--teal:#0f766e;--gold:#ffe066}
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif;color:var(--ink);background:linear-gradient(180deg,var(--sky) 0%,#e7f8f5 240px,var(--cream) 480px);line-height:1.68}
.wrap{max-width:940px;margin:0 auto;padding:20px 16px 56px}
.crumb{font-size:13.5px;color:var(--ink-soft);margin-bottom:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.crumb a{color:var(--teal);font-weight:700;text-decoration:none}
.hero{background:var(--card);border:3px solid var(--ink);border-radius:24px;padding:24px 22px;box-shadow:0 8px 0 rgba(74,47,27,.14);text-align:center}
.badge{display:inline-block;background:var(--gold);border:2px solid var(--ink);border-radius:999px;padding:3px 13px;font-size:12.5px;font-weight:800}
h1{margin:12px 0 8px;font-size:clamp(22px,4.4vw,32px);line-height:1.28}
.lead{margin:0 auto 16px;max-width:680px;color:var(--ink-soft);font-size:15px}
.meta-row{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-bottom:18px}
.pill{background:#eefaf7;border:1.5px solid #99d5cc;color:var(--teal);border-radius:999px;padding:3px 11px;font-size:13px;font-weight:700}
.cta-row{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
.cta{display:inline-block;background:var(--orange);color:#fff;text-decoration:none;font-weight:900;font-size:16px;padding:12px 24px;border-radius:15px;border:2.5px solid var(--ink);box-shadow:0 4px 0 var(--orange-dark)}
.cta-sub{display:inline-block;background:#fff;color:var(--ink);text-decoration:none;font-weight:800;font-size:15px;padding:12px 18px;border-radius:15px;border:2px solid var(--ink)}
section{margin-top:22px;background:var(--card);border:2px solid #e6d8c3;border-radius:20px;padding:20px}
h2{margin:0 0 12px;font-size:20px;color:var(--ink)}
.tbl-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{width:100%;border-collapse:collapse;font-size:14.5px;min-width:580px}
th,td{border:1px solid #eadcc6;padding:10px;text-align:left;vertical-align:top}
thead th{background:#eefaf7;color:var(--teal);font-weight:800;white-space:nowrap}
tbody tr:nth-child(even){background:#fffbf2}
td.num{width:42px;color:var(--ink-soft);font-weight:700;text-align:center}
td.en{width:150px;font-size:16px;color:#1f2937;white-space:nowrap}
td.syl{width:150px;color:var(--teal);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:13.5px;white-space:nowrap}
td.zh{min-width:130px;font-weight:600}
td.note{font-size:13.5px;color:var(--ink-soft)}
.sent{margin-bottom:4px;color:var(--ink)}
.sent strong{color:var(--teal)}
.fam{display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:12.5px}
.fam span{background:#f3efe6;border:1px solid #e2d3bc;border-radius:6px;padding:1px 6px;color:var(--ink);font-weight:600}
.muted{color:#9a8067;font-size:13px}
.tips{margin:0;padding-left:20px}
.tips li{margin:6px 0}
details{border-top:1px dashed #e2d3bc;padding:10px 0}
details:first-of-type{border-top:0;padding-top:0}
summary{cursor:pointer;font-weight:800;color:var(--ink)}
details p{margin:8px 0 0;color:var(--ink-soft);font-size:14.5px}
.pager{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:20px}
.pager-card{display:block;background:var(--card);border:2px solid #e2d3bc;border-radius:16px;padding:14px 16px;text-decoration:none;color:var(--ink)}
.pager-card:hover{border-color:var(--teal)}
.pager-dir{display:block;font-size:12.5px;color:var(--teal);font-weight:800;margin-bottom:4px}
.bottom-cta{text-align:center;background:#eefaf7;border-color:#99d5cc}
.site-nav{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:22px;font-size:13.5px}
.site-nav a{color:var(--teal);font-weight:700;text-decoration:none;background:#fff;border:1.5px solid #cde8e3;border-radius:999px;padding:5px 12px}
footer{text-align:center;margin-top:18px;color:var(--ink-soft);font-size:13px}
@media print{body{background:#fff}.crumb,.cta-row,.pager,.bottom-cta,.site-nav,footer{display:none!important}.hero,section{border:1px solid #ccc;box-shadow:none;padding:12px}}
`;

async function loadCoreModules() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wg-seo-units-'));
  const entryPath = path.join(tmpDir, 'entry.ts');
  const outPath = path.join(tmpDir, 'bundle.mjs');

  const levelsImport = path.join(ROOT, 'src/core/content/levels.ts').replace(/\\/g, '/');
  const wordsImport = path.join(ROOT, 'src/core/content/words.ts').replace(/\\/g, '/');
  const phonicsImport = path.join(ROOT, 'src/core/phonics.ts').replace(/\\/g, '/');
  const familiesImport = path.join(ROOT, 'src/core/content/word-families.ts').replace(/\\/g, '/');
  const shareImport = path.join(ROOT, 'src/core/share.ts').replace(/\\/g, '/');

  fs.writeFileSync(
    entryPath,
    [
      `export { COURSES } from '${levelsImport}';`,
      `export { wordById } from '${wordsImport}';`,
      `export { syllableBreakIndices } from '${phonicsImport}';`,
      `export { wordFamily } from '${familiesImport}';`,
      `export { encodeDictationShare } from '${shareImport}';`,
    ].join('\n'),
    'utf8',
  );

  try {
    await build({
      entryPoints: [entryPath],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: outPath,
      logLevel: 'silent',
    });
    return await import(pathToFileURL(outPath).href);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Derive a deterministic, SEO-friendly ASCII unit slug.
 * Examples:
 *   pep-7a Starter 1 -> pep-7a-s1
 *   pep-7a Unit 1 You and Me -> pep-7a-u1
 *   pep-9b Unit 1A -> pep-9b-u1a
 *   sh-5a Module 1 (1) -> sh-5a-u1
 *   ket 第 1 单元 -> ket-u1
 */
function buildUnitSlug(course, unitIndex) {
  const unit = course.units[unitIndex];
  const title = unit.title || '';

  if (course.id === 'pep-7a') {
    const starter = title.match(/^Starter\s+(\d+)/i);
    if (starter) return `${course.id}-s${starter[1]}`;
    const u = title.match(/^Unit\s+(\d+)/i);
    if (u) return `${course.id}-u${u[1]}`;
  }

  if (course.id === 'pep-9b') {
    const u = title.match(/^Unit\s+(\d+[A-Za-z])/i);
    if (u) return `${course.id}-u${u[1].toLowerCase()}`;
  }

  return `${course.id}-u${unitIndex + 1}`;
}

function formatCourseFullName(course) {
  if (course.route === 'shanghai') {
    if (course.id === 'sh-zhongkao') return '上海中考核心词汇 1771 词';
    const editionLabel = course.edition === 'new' ? '（新版）' : '';
    return `上海沪教版${course.title}${editionLabel}`;
  }
  if (course.route === 'pep') {
    const cleanTitle = course.title.replace(/^人教新版\s*/, '人教版').replace(/\s+/g, '');
    if (course.edition === 'new') {
      const year = course.source.match(/202\d/)?.[0];
      return year ? `${year} 新版${cleanTitle}` : cleanTitle;
    }
    return cleanTitle;
  }
  return course.title;
}

function formatUnitDisplayLabel(course, unit, unitIndex) {
  if (course.id === 'ket' || course.id === 'pet' || course.id === 'sh-zhongkao') {
    return `Unit ${unitIndex + 1}（${unit.title}）`;
  }
  if (course.id.startsWith('yle-')) {
    return `Unit ${unitIndex + 1} ${unit.title}`;
  }
  return unit.title;
}

function formatSyllables(en, syllableBreakIndices) {
  if (!/^[a-zA-Z]+$/.test(en)) return '—';
  const breaks = syllableBreakIndices(en);
  if (!breaks || breaks.size === 0) return en;
  let out = '';
  for (let i = 0; i < en.length; i++) {
    if (breaks.has(i)) out += '·';
    out += en[i];
  }
  return out;
}

function formatSentenceHtml(word) {
  const raw = word.sentence || word.context;
  if (!raw) return '';
  if (raw.includes('___')) {
    return escHtml(raw).replace(/___/g, `<strong>${escHtml(word.en)}</strong>`);
  }
  const re = new RegExp(`\\b(${word.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\b`, 'i');
  return escHtml(raw).replace(re, '<strong>$1</strong>');
}

function buildDictationHref(course, unit, slug, words, encodeDictationShare) {
  const spellable = words
    .filter((w) => w.spellable && /^[a-zA-Z]{2,16}$/.test(w.en))
    .slice(0, 30)
    .map((w) => ({ word: w.en.toLowerCase(), zh: w.short }));

  const utm = `utm_source=seo&utm_medium=unit&utm_content=${encodeURIComponent(slug)}`;
  if (spellable.length < 1) {
    return `${SITE_ORIGIN}/?${utm}`;
  }
  const compactUnit = unit.title
    .replace(/^Module\s+(\d+)[^（(]*([（(]\d+[）)])?.*$/i, (_, m, part) => `M${m}${part || ''}`)
    .replace(/^(Unit\s+\d+[A-Za-z]?)\s+.+$/i, '$1')
    .replace(/^(Starter\s+\d+)\s+.+$/i, '$1');
  const courseTag = course.route === 'shanghai' && course.id !== 'sh-zhongkao' ? `沪教${course.short}` : course.short;
  const shortTitle = `${courseTag} ${compactUnit}`.slice(0, 20);
  const token = encodeDictationShare({
    title: shortTitle,
    words: spellable,
    blanks: course.stages?.find((s) => s.mode === 'spell')?.blanks,
  });
  return `${SITE_ORIGIN}/?${utm}#dict=${token}`;
}

function renderUnitHtml({
  course,
  unit,
  unitIndex,
  slug,
  words,
  prevEntry,
  nextEntry,
  generatedSlugs,
  syllableBreakIndices,
  wordFamily,
  encodeDictationShare,
}) {
  const routeMeta = ROUTE_META[course.route];
  const courseFullName = formatCourseFullName(course);
  const unitLabel = formatUnitDisplayLabel(course, unit, unitIndex);
  const pageUrl = `${SITE_ORIGIN}/words/${slug}.html`;
  const dictHref = buildDictationHref(course, unit, slug, words, encodeDictationShare);
  const wbHref = `${SITE_ORIGIN}/?utm_source=seo&utm_medium=unit&utm_content=${encodeURIComponent(slug)}-wb#workbench`;

  const title = `${courseFullName} ${unitLabel} 英语单词表｜免费英美音在线听写与打印·单词守卫`;
  const previewWords = words
    .slice(0, 6)
    .map((w) => w.en)
    .join('、');
  const description = `${courseFullName} ${unitLabel} 完整英语单词表（共 ${words.length} 词，含 ${previewWords} 等），提供自然拼读音节拆分、中文释义与同根词族，点击即可在《单词守卫》免费开启美/英双真人发音听写并打印 A4 错词默写卷。`;
  const keywords = [
    `${courseFullName}单词表`,
    `${course.short} ${unit.title}英语单词`,
    `${course.short}听写`,
    routeMeta.name,
    '免费英语听写',
    'A4单词默写卷',
    '单词守卫',
  ].join(',');

  const spellableCount = words.filter((w) => w.spellable).length;
  const sentenceCount = words.filter((w) => Boolean(w.sentence || w.context)).length;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '单词守卫首页', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: routeMeta.topicTitle, item: routeMeta.topicUrl },
          { '@type': 'ListItem', position: 3, name: `${courseFullName} ${unitLabel}`, item: pageUrl },
        ],
      },
      {
        '@type': 'LearningResource',
        name: `${courseFullName} ${unitLabel} 英语单词表`,
        url: pageUrl,
        inLanguage: ['zh-CN', 'en-US', 'en-GB'],
        isAccessibleForFree: true,
        educationalUse: ['vocabulary practice', 'dictation', 'spelling'],
        description,
        isPartOf: {
          '@type': 'WebSite',
          name: '单词守卫 Word Guard',
          url: `${SITE_ORIGIN}/`,
        },
        about: {
          '@type': 'DefinedTermSet',
          name: `${courseFullName} ${unitLabel} 核心词汇（${words.length} 词）`,
          hasDefinedTerm: words.map((w) => ({
            '@type': 'DefinedTerm',
            name: w.en,
            description: w.zh,
          })),
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: `${courseFullName} ${unitLabel} 一共有多少个重点词？怎么用免费听写？`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `本单元共收录 ${words.length} 个核心词汇（其中 ${spellableCount} 个支持纯拼写/补字母听写）。点击页面顶部或底部的「一键免费听写本单元」按钮，即可免下载、免登录直接在《单词守卫》中以美音/英音真人发音自动听写本单元。`,
            },
          },
          {
            '@type': 'Question',
            name: `如何把 ${course.short} ${unit.title} 单词表打印成纸质默写卷？`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: '你可以直接使用浏览器打印本页作为速查词表；或先在《单词守卫》完成一次本单元听写，系统会自动记录错词与拼写错因，并在成长中心一键导出带音节拆分、语境例句与家长折页答案区的 A4 专属错词默写卷。',
            },
          },
        ],
      },
    ],
  };

  const FALSE_STEM_PAIRS = new Set(['both:bother', 'bother:both', 'show:shower', 'shower:show', 'flow:flower', 'flower:flow', 'corn:corner', 'corner:corn', 'cent:center', 'center:cent']);
  const rowsHtml = words
    .map((w, idx) => {
      const syl = formatSyllables(w.en, syllableBreakIndices);
      const sentHtml = formatSentenceHtml(w);
      const fam = wordFamily(w.id)
        .filter((f) => !FALSE_STEM_PAIRS.has(`${w.en.toLowerCase()}:${f.en.toLowerCase()}`))
        .slice(0, 3);
      const famHtml = fam.length
        ? `<div class="fam">词族：${fam.map((f) => `<span>${escHtml(f.en)}</span>`).join('')}</div>`
        : '';
      const noteHtml =
        sentHtml || famHtml
          ? `${sentHtml ? `<div class="sent">${sentHtml}</div>` : ''}${famHtml}`
          : '<span class="muted">支持美/英双真人发音听写</span>';
      return `          <tr>
            <td class="num">${idx + 1}</td>
            <td class="en"><strong>${escHtml(w.en)}</strong></td>
            <td class="syl">${escHtml(syl)}</td>
            <td class="zh">${escHtml(w.zh)}</td>
            <td class="note">${noteHtml}</td>
          </tr>`;
    })
    .join('\n');

  const renderSiblingLink = (entry, dirLabel) => {
    if (!entry) {
      return `<a class="pager-card" href="${routeMeta.topicPath}"><span class="pager-dir">${dirLabel}</span><strong>返回 ${escHtml(routeMeta.topicTitle)}</strong></a>`;
    }
    const isBuilt = generatedSlugs.has(entry.slug);
    const href = isBuilt ? `./${entry.slug}.html` : routeMeta.topicPath;
    const sub = isBuilt ? '' : '（查看完整分册目录）';
    return `<a class="pager-card" href="${href}"><span class="pager-dir">${dirLabel}</span><strong>${escHtml(entry.unitLabel)}${sub}</strong></a>`;
  };

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escHtml(title)}</title>
    <meta name="description" content="${escHtml(description)}" />
    <meta name="keywords" content="${escHtml(keywords)}" />
    <link rel="canonical" href="${pageUrl}" />
    <link rel="icon" type="image/png" href="../icon-192.png" />
    <link rel="apple-touch-icon" href="../icon-180.png" />
    <meta name="theme-color" content="#c9f0ee" />

    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="单词守卫 Word Guard" />
    <meta property="og:title" content="${escHtml(title)}" />
    <meta property="og:description" content="${escHtml(description)}" />
    <meta property="og:url" content="${pageUrl}" />
    <meta property="og:image" content="${SITE_ORIGIN}/og-cover.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />

    <script type="application/ld+json">${escJson(jsonLd)}</script>
    <link rel="stylesheet" href="./unit.css" />
  </head>
  <body>
    <main class="wrap">
      <nav class="crumb" aria-label="面包屑导航">
        <a href="../">单词守卫首页</a>
        <span>›</span>
        <a href="${routeMeta.topicPath}">${escHtml(routeMeta.topicTitle)}</a>
        <span>›</span>
        <span>${escHtml(courseFullName)} · ${escHtml(unitLabel)}</span>
      </nav>

      <header class="hero">
        <span class="badge">${escHtml(course.source || routeMeta.name)}</span>
        <h1>${escHtml(courseFullName)} ${escHtml(unitLabel)} 英语单词表</h1>
        <p class="lead">
          本单元共收录 <strong>${words.length} 个核心词汇</strong>，提供自然拼读音节拆分与中文释义。点击下方按钮即可免安装、零广告进入《单词守卫》开启本单元真人发音听写。
        </p>
        <div class="meta-row">
          <span class="pill">共 ${words.length} 词</span>
          <span class="pill">${escHtml(routeMeta.accentLabel)}</span>
          <span class="pill">${sentenceCount > 0 ? `含 ${sentenceCount} 条语境例句` : 'FSRS 抗遗忘自动复习'}</span>
          <span class="pill">免费 · 0 广告 · 支持 A4 打印</span>
        </div>
        <div class="cta-row">
          <a class="cta" href="${escHtml(dictHref)}">🎧 一键免费听写本单元</a>
          <a class="cta-sub" href="${escHtml(wbHref)}">🖨️ 班群布置 / 打印 A4 默写卷</a>
        </div>
      </header>

      <section aria-labelledby="wordlist-heading">
        <h2 id="wordlist-heading">一、${escHtml(unitLabel)} 完整核心单词表（共 ${words.length} 词）</h2>
        <div class="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>英文单词</th>
                <th>自然拼读拆分</th>
                <th>中文释义</th>
                <th>语境例句 / 同根词族</th>
              </tr>
            </thead>
            <tbody>
${rowsHtml}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="study-heading">
        <h2 id="study-heading">二、3 步高效吃透本单元（适合家庭自测与考前复习）</h2>
        <ol class="tips">
          <li><strong>听音识义（2 分钟）：</strong>点击上方「一键免费听写本单元」，先听美音/英音真人发音建立音义连接，遇到卡壳可随时 0.8x 慢速重听。</li>
          <li><strong>自然拼读拆词拼写（3 分钟）：</strong>对照表格中的音节拆分（如长词按音节记忆），避免逐字母死记硬背；错词会自动进入 FSRS 抗遗忘复习队列。</li>
          <li><strong>错词纸笔落实（2 分钟）：</strong>听写结束后在成长中心生成《专属消灭错词默写卷》，一键打印 A4 纸质卷并用折页答案区自批。</li>
        </ol>
      </section>

      <section aria-labelledby="faq-heading">
        <h2 id="faq-heading">三、本单元常见问题</h2>
        <details open>
          <summary>${escHtml(courseFullName)} ${escHtml(unitLabel)} 支持手机和平板免费听写吗？</summary>
          <p>完全支持。手机、iPad 与电脑浏览器直接打开 <strong>playwordguard.com</strong> 即可使用，无需下载 App、无需注册手机号，也支持离线 PWA 与 6 位口令多端云同步。</p>
        </details>
        <details>
          <summary>孩子听写错的单词会自动汇总吗？老师能发给全班吗？</summary>
          <p>会自动汇总并分析拼写错因（漏字母、颠倒、形近混淆等），自动生成专属处方关。老师或家委会也可在「班群工作台」一键分享本单元听写超短链，自动查看匿名全班共性错词雷达 Top 6。</p>
        </details>
      </section>

      <nav class="pager" aria-label="相邻单元切换">
        ${renderSiblingLink(prevEntry, '← 上一单元')}
        ${renderSiblingLink(nextEntry, '下一单元 →')}
      </nav>

      <section class="bottom-cta">
        <h2>准备好了吗？现在就听写 ${escHtml(course.short)} ${escHtml(unit.title)}</h2>
        <p class="lead" style="margin-bottom:14px;">美英双真人发音 · 免费无广告 · 与全站 4,109 词 FSRS 记忆库进度互通</p>
        <a class="cta" href="${escHtml(dictHref)}">🚀 立即开始本单元免费听写</a>
      </section>

      <nav class="site-nav" aria-label="站内专题导航">
        <a href="../">🏠 返回首页</a>
        <a href="../guide.html">📘 v8.0 家长指南</a>
        <a href="../pep-english.html">📗 人教版 3–9 年级</a>
        <a href="../shanghai-hujiao.html">📙 上海沪教版与中考</a>
        <a href="../cambridge-test.html">🎯 剑桥 5 级词库</a>
        <a href="../photo-dictation.html">📷 拍照听写与 A4 卷</a>
      </nav>

      <footer>
        单词守卫 Word Guard v8.0（playwordguard.com）· 免费无广告中小学英语听写工具 · 更新日期 ${TODAY}
      </footer>
    </main>
  </body>
</html>
`;
}

function renderWordsIndexHtml(entries) {
  const byRoute = { pep: [], shanghai: [], cambridge: [] };
  const byCourse = new Map();
  for (const e of entries) {
    if (!byCourse.has(e.course.id)) {
      const group = { course: e.course, items: [] };
      byCourse.set(e.course.id, group);
      byRoute[e.course.route].push(group);
    }
    byCourse.get(e.course.id).items.push(e);
  }

  const sectionsHtml = ['pep', 'shanghai', 'cambridge']
    .map((route) => {
      const groups = byRoute[route];
      if (!groups.length) return '';
      const meta = ROUTE_META[route];
      const blocks = groups
        .map(
          ({ course, items }) => `        <div class="book">
          <h3>${escHtml(formatCourseFullName(course))}（${items.length} 单元）</h3>
          <div class="links">
${items.map((it) => `            <a href="./${it.slug}.html">${escHtml(it.unitLabel)}</a>`).join('\n')}
          </div>
        </div>`,
        )
        .join('\n');
      return `      <section>
        <h2>${escHtml(meta.name)}</h2>
${blocks}
      </section>`;
    })
    .join('\n');

  const pageUrl = `${SITE_ORIGIN}/words/index.html`;
  const title = '中小学与剑桥英语分单元单词表大全（人教版/沪教版/剑桥5级）｜单词守卫';
  const description = `单词守卫 v8.0 全部 ${entries.length} 个分单元英语单词表总目录：覆盖全国人教版 PEP 3–9 年级、上海沪教版 1–9 年级与中考 1771 词、剑桥 Starters/Movers/Flyers/KET/PET，全部支持免费真人发音在线听写与 A4 错词卷打印。`;
  const indexJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '单词守卫首页', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: '全部分单元英语单词表索引', item: pageUrl },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: title,
        url: pageUrl,
        inLanguage: 'zh-CN',
        description,
        isPartOf: {
          '@type': 'WebSite',
          name: '单词守卫 Word Guard',
          url: `${SITE_ORIGIN}/`,
        },
        numberOfItems: entries.length,
      },
    ],
  };

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escHtml(title)}</title>
    <meta name="description" content="${escHtml(description)}" />
    <meta name="keywords" content="中小学英语单词表大全,人教版英语单词表,上海沪教版英语单词表,上海中考1771词,剑桥KET单词表,免费英语听写,单词守卫" />
    <link rel="canonical" href="${pageUrl}" />
    <link rel="icon" type="image/png" href="../icon-192.png" />
    <link rel="apple-touch-icon" href="../icon-180.png" />
    <meta name="theme-color" content="#c9f0ee" />

    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="单词守卫 Word Guard" />
    <meta property="og:title" content="${escHtml(title)}" />
    <meta property="og:description" content="${escHtml(description)}" />
    <meta property="og:url" content="${pageUrl}" />
    <meta property="og:image" content="${SITE_ORIGIN}/og-cover.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />

    <script type="application/ld+json">${escJson(indexJsonLd)}</script>
    <style>
      body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; color: #4a2f1b; background: linear-gradient(180deg, #c9f0ee 0%, #e7f8f5 220px, #fffaf0 420px); line-height: 1.65; }
      .wrap { max-width: 980px; margin: 0 auto; padding: 24px 16px 60px; }
      .hero { background: #fffdf7; border: 3px solid #4a2f1b; border-radius: 22px; padding: 22px 20px; box-shadow: 0 7px 0 rgba(74,47,27,.14); }
      h1 { margin: 8px 0; font-size: clamp(22px, 4vw, 29px); }
      section { margin-top: 22px; background: #fffdf7; border: 2px solid #e6d8c3; border-radius: 18px; padding: 18px; }
      h2 { margin: 0 0 12px; color: #0f766e; font-size: 20px; }
      .book { margin-top: 14px; }
      .book h3 { margin: 0 0 8px; font-size: 16px; }
      .links { display: flex; flex-wrap: wrap; gap: 8px; }
      .links a { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #eefaf7; border: 1px solid #b8e2db; color: #0f766e; font-size: 13px; font-weight: 700; text-decoration: none; }
      .links a:hover { border-color: #0f766e; background: #dff5f0; }
      .site-nav { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 24px; font-size: 13.5px; }
      .site-nav a { color: #0f766e; font-weight: 700; text-decoration: none; background: #fff; border: 1.5px solid #cde8e3; border-radius: 999px; padding: 5px 12px; }
      footer { text-align: center; margin-top: 18px; color: #755337; font-size: 13px; }
    </style>
  </head>
  <body>
    <main class="wrap">
      <div class="hero">
        <p style="margin:0 0 6px;"><a href="../" style="color:#0f766e;font-weight:700;text-decoration:none;">← 返回单词守卫首页</a></p>
        <h1>《单词守卫》v8.0 全部分单元英语单词表索引（共 ${entries.length} 单元）</h1>
        <p style="margin:0;color:#755337;">点击任意单元即可查看完整单词表、自然拼读音节拆分与中文释义，并一键开启美英双真人发音免费听写与 A4 错词卷打印。</p>
      </div>
${sectionsHtml}
      <nav class="site-nav" aria-label="站内专题导航">
        <a href="../">🏠 返回首页</a>
        <a href="../guide.html">📘 v8.0 家长指南</a>
        <a href="../pep-english.html">📗 人教版 3–9 年级</a>
        <a href="../shanghai-hujiao.html">📙 上海沪教版与中考</a>
        <a href="../cambridge-test.html">🎯 剑桥 5 级词库</a>
        <a href="../photo-dictation.html">📷 拍照听写与 A4 卷</a>
      </nav>
      <footer>单词守卫 Word Guard v8.0（playwordguard.com）· 免费无广告中小学英语听写工具</footer>
    </main>
  </body>
</html>
`;
}

function buildSitemapXml(unitEntries) {
  const coreUrls = [
    { loc: `${SITE_ORIGIN}/`, changefreq: 'weekly', priority: '1.0' },
    { loc: `${SITE_ORIGIN}/guide.html`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${SITE_ORIGIN}/pep-english.html`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${SITE_ORIGIN}/shanghai-hujiao.html`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${SITE_ORIGIN}/cambridge-test.html`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${SITE_ORIGIN}/photo-dictation.html`, changefreq: 'weekly', priority: '0.9' },
    { loc: `${SITE_ORIGIN}/words/index.html`, changefreq: 'weekly', priority: '0.8' },
  ];
  const all = [
    ...coreUrls,
    ...unitEntries.map((e) => ({
      loc: `${SITE_ORIGIN}/words/${e.slug}.html`,
      changefreq: 'monthly',
      priority: '0.7',
    })),
  ];
  const body = all
    .map(
      (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isIndexOnly = args.has('--index-only');
  const isAll = args.has('--all');
  const isSample = !isAll && !isIndexOnly;
  const isDryRun = args.has('--dry-run');

  const { COURSES, wordById, syllableBreakIndices, wordFamily, encodeDictationShare } = await loadCoreModules();

  const allEntries = [];
  const seenSlugs = new Set();

  for (const course of COURSES) {
    for (let u = 0; u < course.units.length; u++) {
      const unit = course.units[u];
      const slug = buildUnitSlug(course, u);
      if (seenSlugs.has(slug)) {
        throw new Error(`Duplicate unit slug detected: ${slug}`);
      }
      seenSlugs.add(slug);
      allEntries.push({
        course,
        unit,
        unitIndex: u,
        slug,
        unitLabel: formatUnitDisplayLabel(course, unit, u),
      });
    }
  }

  // Link prev/next within each course
  for (let i = 0; i < allEntries.length; i++) {
    const cur = allEntries[i];
    cur.prevEntry = i > 0 && allEntries[i - 1].course.id === cur.course.id ? allEntries[i - 1] : null;
    cur.nextEntry =
      i + 1 < allEntries.length && allEntries[i + 1].course.id === cur.course.id ? allEntries[i + 1] : null;
  }

  if (isIndexOnly) {
    if (!isDryRun) {
      fs.mkdirSync(WORDS_OUT_DIR, { recursive: true });
      const indexHtml = renderWordsIndexHtml(allEntries);
      fs.writeFileSync(path.join(WORDS_OUT_DIR, 'index.html'), indexHtml, 'utf8');
      console.log(`Updated public/words/index.html (${allEntries.length} units, ${(Buffer.byteLength(indexHtml, 'utf8') / 1024).toFixed(1)} KB)`);
    }
    return;
  }

  const targetEntries = isSample ? allEntries.filter((e) => SAMPLE_SLUGS.has(e.slug)) : allEntries;
  const generatedSlugs = new Set(targetEntries.map((e) => e.slug));

  if (!isDryRun) {
    fs.mkdirSync(WORDS_OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(WORDS_OUT_DIR, 'unit.css'), UNIT_CSS, 'utf8');
  }

  let totalBytes = 0;
  const stats = [];

  for (const entry of targetEntries) {
    const words = entry.unit.words.map((id) => wordById(id));
    const html = renderUnitHtml({
      ...entry,
      words,
      generatedSlugs,
      syllableBreakIndices,
      wordFamily,
      encodeDictationShare,
    });
    const bytes = Buffer.byteLength(html, 'utf8');
    totalBytes += bytes;
    stats.push({ slug: entry.slug, words: words.length, bytes });
    if (!isDryRun) {
      fs.writeFileSync(path.join(WORDS_OUT_DIR, `${entry.slug}.html`), html, 'utf8');
    }
  }

  if (!isSample && !isDryRun) {
    const indexHtml = renderWordsIndexHtml(targetEntries);
    fs.writeFileSync(path.join(WORDS_OUT_DIR, 'index.html'), indexHtml, 'utf8');
    const sitemapXml = buildSitemapXml(targetEntries);
    fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), sitemapXml, 'utf8');
  }

  console.log(`Mode: ${isSample ? 'SAMPLE (3 preview pages)' : 'ALL (full pSEO build)'}${isDryRun ? ' [DRY RUN]' : ''}`);
  console.log(`Total catalog units discovered: ${allEntries.length} across ${COURSES.length} books`);
  console.log(`Generated pages: ${targetEntries.length} | Total raw HTML: ${(totalBytes / 1024).toFixed(1)} KB`);
  for (const s of stats.slice(0, 10)) {
    console.log(`  - public/words/${s.slug}.html (${s.words} words, ${(s.bytes / 1024).toFixed(2)} KB)`);
  }
  if (!isSample && !isDryRun) {
    const smBytes = fs.statSync(path.join(PUBLIC_DIR, 'sitemap.xml')).size;
    console.log(`Updated public/words/index.html & public/sitemap.xml (${(smBytes / 1024).toFixed(1)} KB)`);
  } else if (isSample) {
    console.log('Note: --sample mode did NOT modify public/sitemap.xml.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
