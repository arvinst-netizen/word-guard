#!/usr/bin/env node
/**
 * Programmatic SEO (pSEO) static unit word-list & llms-full.txt generator for Word Guard (playwordguard.com).
 *
 * Features:
 *   - Real IPA phonetics & POS from `scripts/data/word-ipa-pos.json` (open-source ECDICT + ipa-dict)
 *   - Instant in-page US/UK human audio playback wired directly to `audio/index.json` & `audio/uk/index.json`
 *   - Automatic per-unit spelling-trap analysis (double letters, silent-e, tricky chunks, multi-syllable words)
 *     to prevent thin/duplicate template pages for Google & Bing
 *   - Direct `#dict=<token>` 1-click dictation launch links into Word Guard
 *   - Generates `public/words/*.html`, `public/words/index.html`, `public/words/unit.css`,
 *     `public/words/unit-audio.js`, `public/sitemap.xml`, and `public/llms-full.txt`
 *
 * Usage:
 *   node scripts/build-seo-units.mjs --sample          # Generate 3 preview sample pages only
 *   node scripts/build-seo-units.mjs --index-only      # Regenerate public/words/index.html only
 *   node scripts/build-seo-units.mjs --all             # Full build: 743 unit pages + index + sitemap + llms-full.txt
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
    defaultAccent: 'us',
  },
  shanghai: {
    name: '上海沪教版 1–9 年级与中考',
    topicPath: '../shanghai-hujiao.html',
    topicUrl: `${SITE_ORIGIN}/shanghai-hujiao.html`,
    topicTitle: '上海沪教版与中考 1771 词专题',
    accentLabel: '英音 / 美音双真人发音',
    defaultAccent: 'uk',
  },
  cambridge: {
    name: '剑桥英语 5 级词库与定级',
    topicPath: '../cambridge-test.html',
    topicUrl: `${SITE_ORIGIN}/cambridge-test.html`,
    topicTitle: '剑桥 5 级水平测试与词库',
    accentLabel: '英音 / 美音双真人发音（剑桥考纲适配）',
    defaultAccent: 'uk',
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

function loadJsonOptional(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

const UNIT_CSS = `:root{--sky:#c9f0ee;--cream:#fffaf0;--card:#fffdf7;--ink:#4a2f1b;--ink-soft:#755337;--orange:#ff7a33;--orange-dark:#e65c17;--teal:#0f766e;--gold:#ffe066}
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif;color:var(--ink);background:linear-gradient(180deg,var(--sky) 0%,#e7f8f5 240px,var(--cream) 480px);line-height:1.68}
.wrap{max-width:960px;margin:0 auto;padding:20px 16px 56px}
.crumb{font-size:13.5px;color:var(--ink-soft);margin-bottom:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.crumb a{color:var(--teal);font-weight:700;text-decoration:none}
.hero{background:var(--card);border:3px solid var(--ink);border-radius:24px;padding:24px 22px;box-shadow:0 8px 0 rgba(74,47,27,.14);text-align:center}
.badge{display:inline-block;background:var(--gold);border:2px solid var(--ink);border-radius:999px;padding:3px 13px;font-size:12.5px;font-weight:800}
h1{margin:12px 0 8px;font-size:clamp(21px,4.2vw,31px);line-height:1.28}
.lead{margin:0 auto 16px;max-width:700px;color:var(--ink-soft);font-size:15px}
.meta-row{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-bottom:18px}
.pill{background:#eefaf7;border:1.5px solid #99d5cc;color:var(--teal);border-radius:999px;padding:3px 11px;font-size:13px;font-weight:700}
.cta-row{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
.cta{display:inline-block;background:var(--orange);color:#fff;text-decoration:none;font-weight:900;font-size:16px;padding:12px 24px;border-radius:15px;border:2.5px solid var(--ink);box-shadow:0 4px 0 var(--orange-dark)}
.cta-sub{display:inline-block;background:#fff;color:var(--ink);text-decoration:none;font-weight:800;font-size:15px;padding:12px 18px;border-radius:15px;border:2px solid var(--ink)}
section{margin-top:22px;background:var(--card);border:2px solid #e6d8c3;border-radius:20px;padding:20px}
h2{margin:0 0 12px;font-size:20px;color:var(--ink)}
.audio-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;background:#eefaf7;border:1.5px solid #b8e2db;border-radius:14px;padding:10px 14px;margin-bottom:14px;font-size:13.5px}
.audio-controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.acc-btn,.play-all-btn{cursor:pointer;font-family:inherit;font-size:13px;font-weight:800;border-radius:999px;padding:5px 12px;border:1.5px solid var(--teal);background:#fff;color:var(--teal)}
.acc-btn.active{background:var(--teal);color:#fff}
.play-all-btn{border-color:var(--ink);background:var(--gold);color:var(--ink)}
.play-all-btn.playing{background:var(--orange);color:#fff;border-color:var(--ink)}
.tbl-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{width:100%;border-collapse:collapse;font-size:14.5px;min-width:650px}
th,td{border:1px solid #eadcc6;padding:9px 9px;text-align:left;vertical-align:top}
thead th{background:#eefaf7;color:var(--teal);font-weight:800;white-space:nowrap}
tbody tr:nth-child(even){background:#fffbf2}
tbody tr.speaking{background:#fff1cc!important}
td.num{width:38px;color:var(--ink-soft);font-weight:700;text-align:center}
td.en{width:162px;font-size:15.5px;color:#1f2937;white-space:nowrap}
.word-cell{display:flex;align-items:center;gap:6px}
.spk-btn{cursor:pointer;width:28px;height:28px;flex:0 0 28px;border-radius:50%;border:1.5px solid #99d5cc;background:#eefaf7;color:var(--teal);font-size:13px;display:inline-flex;align-items:center;justify-content:center;padding:0}
.spk-btn:hover,.spk-btn.active{background:var(--teal);color:#fff;border-color:var(--teal)}
td.ipa{width:145px;font-size:13px;color:#5a4636}
.ipa-txt{font-family:"Lucida Sans Unicode","Segoe UI",Arial,sans-serif;color:#1f4f4b;display:block}
.pos-tag{display:inline-block;margin-top:2px;font-size:11.5px;font-weight:700;color:var(--ink-soft);background:#f4ece0;border-radius:5px;padding:0 5px}
td.syl{width:130px;color:var(--teal);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:13px;white-space:nowrap}
td.zh{min-width:120px;font-weight:600}
td.note{font-size:13.5px;color:var(--ink-soft)}
.sent{margin-bottom:4px;color:var(--ink)}
.sent strong{color:var(--teal)}
.fam{display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:12.5px}
.fam span{background:#f3efe6;border:1px solid #e2d3bc;border-radius:6px;padding:1px 6px;color:var(--ink);font-weight:600}
.muted{color:#9a8067;font-size:12.5px}
.trap-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
.trap-card{background:#fffbf2;border:1.5px solid #e6d8c3;border-radius:14px;padding:12px 14px}
.trap-word{font-size:16px;font-weight:900;color:var(--ink);display:flex;align-items:center;justify-content:space-between;gap:8px}
.trap-tag{font-size:11.5px;font-weight:800;background:#ffedd5;color:#9a3412;border-radius:999px;padding:2px 8px;white-space:nowrap}
.trap-desc{margin:6px 0 0;font-size:13.5px;color:var(--ink-soft)}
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
@media print{body{background:#fff}.crumb,.cta-row,.audio-bar,.spk-btn,.pager,.bottom-cta,.site-nav,footer{display:none!important}.hero,section{border:1px solid #ccc;box-shadow:none;padding:12px}}
`;

const UNIT_AUDIO_JS = `(() => {
  const bar = document.querySelector('.audio-bar');
  if (!bar) return;
  let accent = (localStorage.getItem('wg-unit-accent') || bar.dataset.defaultAccent || 'us');
  if (accent !== 'us' && accent !== 'uk') accent = 'us';
  let currentAudio = null;
  let activeBtn = null;
  let playingAll = false;
  let playTimer = 0;

  const accBtns = [...bar.querySelectorAll('.acc-btn')];
  const playAllBtn = bar.querySelector('.play-all-btn');
  const spkBtns = [...document.querySelectorAll('.spk-btn')];

  const syncAccentUi = () => {
    accBtns.forEach((b) => b.classList.toggle('active', b.dataset.accent === accent));
  };
  syncAccentUi();

  const clearHighlight = () => {
    if (activeBtn) {
      activeBtn.classList.remove('active');
      activeBtn.closest('tr')?.classList.remove('speaking');
      activeBtn = null;
    }
  };

  const stopAll = () => {
    playingAll = false;
    clearTimeout(playTimer);
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    clearHighlight();
    if (playAllBtn) {
      playAllBtn.classList.remove('playing');
      playAllBtn.textContent = '▶ 连播本单元（磨耳朵）';
    }
  };

  const speakFallback = (word, onDone) => {
    if (!('speechSynthesis' in window)) { onDone?.(); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = accent === 'uk' ? 'en-GB' : 'en-US';
    u.rate = 0.92;
    u.onend = () => onDone?.();
    u.onerror = () => onDone?.();
    window.speechSynthesis.speak(u);
  };

  const playButton = (btn, onDone) => {
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    clearHighlight();
    activeBtn = btn;
    btn.classList.add('active');
    btn.closest('tr')?.classList.add('speaking');

    const file = accent === 'uk' ? btn.dataset.uk : btn.dataset.us;
    const altFile = accent === 'uk' ? btn.dataset.us : btn.dataset.uk;
    const src = file ? (accent === 'uk' ? '../audio/uk/' + file : '../audio/' + file)
      : altFile ? (accent === 'uk' ? '../audio/' + altFile : '../audio/uk/' + altFile)
      : '';

    const finish = () => {
      if (activeBtn === btn) clearHighlight();
      onDone?.();
    };

    if (!src) {
      speakFallback(btn.dataset.word || '', finish);
      return;
    }
    const audio = new Audio(src);
    currentAudio = audio;
    audio.onended = finish;
    audio.onerror = () => speakFallback(btn.dataset.word || '', finish);
    audio.play().catch(() => speakFallback(btn.dataset.word || '', finish));
  };

  accBtns.forEach((b) => {
    b.addEventListener('click', () => {
      accent = b.dataset.accent === 'uk' ? 'uk' : 'us';
      try { localStorage.setItem('wg-unit-accent', accent); } catch {}
      syncAccentUi();
    });
  });

  spkBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (playingAll) stopAll();
      playButton(btn);
    });
  });

  if (playAllBtn && spkBtns.length) {
    playAllBtn.addEventListener('click', () => {
      if (playingAll) { stopAll(); return; }
      playingAll = true;
      playAllBtn.classList.add('playing');
      playAllBtn.textContent = '⏹ 停止连播';
      let i = 0;
      const step = () => {
        if (!playingAll || i >= spkBtns.length) { stopAll(); return; }
        const btn = spkBtns[i++];
        playButton(btn, () => {
          if (!playingAll) return;
          playTimer = setTimeout(step, 750);
        });
      };
      step();
    });
  }
})();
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

/**
 * Analyze unit-specific spelling traps so each of the 743 unit pages has genuine, unique study guidance.
 */
function analyzeUnitSpellingTraps(words, syllableBreakIndices) {
  const candidates = [];

  for (const w of words) {
    const raw = w.en;
    const low = raw.toLowerCase();
    const syl = formatSyllables(raw, syllableBreakIndices);

    // 1. Tricky chunks / suffixes
    const chunk = low.match(/(tion|sion|ough|augh|ight|eigh|ious|eous|ph|kn|wr|tch|dge|qu)/);
    if (chunk) {
      candidates.push({
        score: 95 + low.length,
        word: raw,
        zh: w.short,
        tag: `字母组合 -${chunk[1]}-`,
        desc: `注意字母组合 "${chunk[1]}" 的固定读音与拼写，建议按音节 ${syl} 整体打包记，避免漏字母或按中文谐音硬拼。`,
      });
      continue;
    }

    // 2. Double-letter trap (e.g. classmate, hobby, balloon, different)
    const dbl = low.match(/([a-z])\1/);
    if (dbl && /^[a-z]+$/.test(low) && low.length >= 4) {
      candidates.push({
        score: 90 + low.length,
        word: raw,
        zh: w.short,
        tag: `双写 "${dbl[0]}" 易漏`,
        desc: `听写高频丢分点在连续双写字母 "${dbl[0]}"，默写时可刻意放慢并在纸上圈出 "${dbl[0]}"（音节拆分：${syl}）。`,
      });
      continue;
    }

    // 3. Long multi-syllable word
    if (/^[a-z]+$/.test(low) && low.length >= 8) {
      candidates.push({
        score: 85 + low.length,
        word: raw,
        zh: w.short,
        tag: `${low.length} 字母长难词`,
        desc: `属于本单元较长词汇，切忌逐个字母死背，建议拆成「${syl}」分节听读拼写，记住重音节再连写。`,
      });
      continue;
    }

    // 4. Silent-e ending (e.g. mistake, grade, same)
    if (/^[a-z]{4,}e$/.test(low) && !/(ee|oe|ye)$/.test(low)) {
      candidates.push({
        score: 75 + low.length,
        word: raw,
        zh: w.short,
        tag: '末尾静音 e',
        desc: `词尾字母 e 不发音但决定前面元音读音，纯听音拼写时最容易漏写末尾的 "e"，建议边读边核对拼写。`,
      });
      continue;
    }

    // 5. Multi-word phrase / hyphenated expression
    if (raw.includes(' ') || raw.includes('-')) {
      candidates.push({
        score: 70 + low.length,
        word: raw,
        zh: w.short,
        tag: '固定词组 / 搭配',
        desc: `属于固定搭配词组（${w.zh}），注意词间空格/连字符与介词搭配，建议结合例句整块记忆。`,
      });
      continue;
    }

    // 6. Vowel pair confusion (ea/ee/ie/ei/oa/ou/ai/au)
    const vp = low.match(/(ea|ie|ei|oa|ou|ai|au|ue|ui)/);
    if (vp && low.length >= 4) {
      candidates.push({
        score: 65 + low.length,
        word: raw,
        zh: w.short,
        tag: `元音组合 "${vp[1]}"`,
        desc: `元音字母组合 "${vp[1]}" 容易写反或少写其中一个元音，建议多点几遍上方真人发音，听清元音后再默写。`,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked = [];
  const used = new Set();
  for (const c of candidates) {
    if (used.has(c.word)) continue;
    used.add(c.word);
    picked.push(c);
    if (picked.length >= 3) break;
  }

  // Ensure at least 2 concrete words even for very short Starter units
  if (picked.length < 2) {
    const longest = [...words].sort((a, b) => b.en.length - a.en.length);
    for (const w of longest) {
      if (used.has(w.en)) continue;
      used.add(w.en);
      picked.push({
        score: 50,
        word: w.en,
        zh: w.short,
        tag: '本单元核心词',
        desc: `先点击单词左侧喇叭听准美/英双口音，再遮住英文看中文「${w.short}」独立拼出，可有效防止只认不写。`,
      });
      if (picked.length >= 3) break;
    }
  }

  return picked;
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

function lookupAudio(map, wordEn) {
  if (!map) return '';
  return map[wordEn] || map[wordEn.toLowerCase()] || '';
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
  ipaPosDict,
  usAudioMap,
  ukAudioMap,
}) {
  const routeMeta = ROUTE_META[course.route];
  const courseFullName = formatCourseFullName(course);
  const unitLabel = formatUnitDisplayLabel(course, unit, unitIndex);
  const pageUrl = `${SITE_ORIGIN}/words/${slug}.html`;
  const dictHref = buildDictationHref(course, unit, slug, words, encodeDictationShare);
  const wbHref = `${SITE_ORIGIN}/?utm_source=seo&utm_medium=unit&utm_content=${encodeURIComponent(slug)}-wb#workbench`;

  const title = `${courseFullName} ${unitLabel} 英语单词表（带音标/真人点读）｜免费在线听写·单词守卫`;
  const previewWords = words
    .slice(0, 6)
    .map((w) => w.en)
    .join('、');
  const traps = analyzeUnitSpellingTraps(words, syllableBreakIndices);
  const trapNames = traps.map((t) => t.word).join('、');
  const description = `${courseFullName} ${unitLabel} 完整英语单词表（共 ${words.length} 词，含 ${previewWords} 等），带 IPA 音标、词性、自然拼读拆分与美英双真人点读发音，附 ${trapNames} 等高频易错词拆解，支持一键免费听写与 A4 错词卷打印。`;
  const keywords = [
    `${courseFullName}单词表`,
    `${courseFullName}带音标单词表`,
    `${course.short} ${unit.title}英语单词`,
    `${course.short}听写`,
    routeMeta.name,
    '英语单词在线点读',
    '免费英语听写',
    'A4单词默写卷',
    '单词守卫',
  ].join(',');

  const spellableCount = words.filter((w) => w.spellable).length;
  const sentenceCount = words.filter((w) => Boolean(w.sentence || w.context)).length;
  const ipaCount = words.filter((w) => Boolean(ipaPosDict[w.en.toLowerCase()]?.[0])).length;
  const audioCount = words.filter((w) => Boolean(lookupAudio(usAudioMap, w.en) || lookupAudio(ukAudioMap, w.en))).length;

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
        name: `${courseFullName} ${unitLabel} 英语单词表（带音标与点读发音）`,
        url: pageUrl,
        inLanguage: ['zh-CN', 'en-US', 'en-GB'],
        isAccessibleForFree: true,
        educationalUse: ['vocabulary practice', 'dictation', 'pronunciation', 'spelling'],
        description,
        isPartOf: {
          '@type': 'WebSite',
          name: '单词守卫 Word Guard',
          url: `${SITE_ORIGIN}/`,
        },
        about: {
          '@type': 'DefinedTermSet',
          name: `${courseFullName} ${unitLabel} 核心词汇（${words.length} 词）`,
          hasDefinedTerm: words.map((w) => {
            const pair = ipaPosDict[w.en.toLowerCase()];
            const term = { '@type': 'DefinedTerm', name: w.en, description: w.zh };
            if (pair?.[0]) term.termCode = pair[0];
            return term;
          }),
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: `${courseFullName} ${unitLabel} 有哪些最容易拼错的词？一共多少词？`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `本单元共收录 ${words.length} 个核心词汇（${spellableCount} 个支持纯拼写/补字母听写）。其中 ${trapNames} 属于本单元高频易错重点，建议先在当前页面点喇叭听美/英真人发音并对照音节拆分记忆，再点击「一键免费听写本单元」完成自测。`,
            },
          },
          {
            '@type': 'Question',
            name: `如何给孩子听写 ${course.short} ${unit.title} 并打印纸质默写卷？`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `无需下载 App 或注册：直接点击本页「一键免费听写本单元」即可自动载入本单元词单开听（支持美音/英音切换与 0.8x 慢速重听）；也可直接用浏览器打印本页带音标词表，或在听写结束后导出带四线三格与折页答案区的 A4 专属错词卷。`,
            },
          },
        ],
      },
    ],
  };

  const FALSE_STEM_PAIRS = new Set([
    'both:bother', 'bother:both', 'show:shower', 'shower:show',
    'flow:flower', 'flower:flow', 'corn:corner', 'corner:corn',
    'cent:center', 'center:cent',
  ]);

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

      const [ipa = '', pos = ''] = ipaPosDict[w.en.toLowerCase()] || ['', ''];
      const ipaCellHtml = `${ipa ? `<span class="ipa-txt">${escHtml(ipa)}</span>` : '<span class="muted">—</span>'}${pos ? `<span class="pos-tag">${escHtml(pos)}</span>` : ''}`;

      const usFile = lookupAudio(usAudioMap, w.en);
      const ukFile = lookupAudio(ukAudioMap, w.en);

      return `          <tr>
            <td class="num">${idx + 1}</td>
            <td class="en"><div class="word-cell"><button type="button" class="spk-btn" aria-label="播放 ${escHtml(w.en)} 发音" title="点击播放真人发音" data-word="${escHtml(w.en)}"${usFile ? ` data-us="${escHtml(usFile)}"` : ''}${ukFile ? ` data-uk="${escHtml(ukFile)}"` : ''}>🔊</button><strong>${escHtml(w.en)}</strong></div></td>
            <td class="ipa">${ipaCellHtml}</td>
            <td class="syl">${escHtml(syl)}</td>
            <td class="zh">${escHtml(w.zh)}</td>
            <td class="note">${noteHtml}</td>
          </tr>`;
    })
    .join('\n');

  const trapsHtml = traps
    .map(
      (t) => `          <div class="trap-card">
            <div class="trap-word"><span>${escHtml(t.word)} <small style="font-weight:600;color:#755337;">${escHtml(t.zh)}</small></span><span class="trap-tag">${escHtml(t.tag)}</span></div>
            <p class="trap-desc">${escHtml(t.desc)}</p>
          </div>`,
    )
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
        <a href="./index.html">全部分单元索引</a>
        <span>›</span>
        <span>${escHtml(courseFullName)} · ${escHtml(unitLabel)}</span>
      </nav>

      <header class="hero">
        <span class="badge">${escHtml(course.source || routeMeta.name)}</span>
        <h1>${escHtml(courseFullName)} ${escHtml(unitLabel)} 英语单词表</h1>
        <p class="lead">
          本单元共收录 <strong>${words.length} 个核心词汇</strong>（含 <strong>${ipaCount}</strong> 个标准 IPA 音标、<strong>${audioCount}</strong> 条真人预录发音）。点任意单词左侧 🔊 即可直接试听美/英双口音，或一键开启免费听写。
        </p>
        <div class="meta-row">
          <span class="pill">共 ${words.length} 词</span>
          <span class="pill">带 IPA 音标与词性</span>
          <span class="pill">${escHtml(routeMeta.accentLabel)}</span>
          <span class="pill">${sentenceCount > 0 ? `含 ${sentenceCount} 条语境例句` : 'FSRS 抗遗忘自动复习'}</span>
        </div>
        <div class="cta-row">
          <a class="cta" href="${escHtml(dictHref)}">🎧 一键免费听写本单元</a>
          <a class="cta-sub" href="${escHtml(wbHref)}">🖨️ 班群布置 / 打印 A4 默写卷</a>
        </div>
      </header>

      <section aria-labelledby="wordlist-heading">
        <h2 id="wordlist-heading">一、${escHtml(unitLabel)} 完整核心单词表（点击 🔊 免费点读发音）</h2>
        <div class="audio-bar" data-default-accent="${routeMeta.defaultAccent}">
          <span>🔊 <strong>点读设置：</strong>点击任意单词左侧喇叭即听真人发音</span>
          <div class="audio-controls">
            <button type="button" class="acc-btn" data-accent="us">美音 US</button>
            <button type="button" class="acc-btn" data-accent="uk">英音 UK</button>
            <button type="button" class="play-all-btn">▶ 连播本单元（磨耳朵）</button>
          </div>
        </div>
        <div class="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>英文单词（点读）</th>
                <th>音标 / 词性</th>
                <th>音节拆分</th>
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

      <section aria-labelledby="traps-heading">
        <h2 id="traps-heading">二、本单元高频易错拼写重点（${traps.length} 词拆解）</h2>
        <div class="trap-grid">
${trapsHtml}
        </div>
      </section>

      <section aria-labelledby="faq-heading">
        <h2 id="faq-heading">三、${escHtml(course.short)} ${escHtml(unit.title)} 复习与听写常见问题</h2>
        <details open>
          <summary>${escHtml(courseFullName)} ${escHtml(unitLabel)} 有哪些最容易拼错的词？一共多少词？</summary>
          <p>本单元共 <strong>${words.length} 词</strong>（${spellableCount} 词支持纯拼写/补字母听写），重点关注 <strong>${escHtml(trapNames)}</strong>。建议先在本页点读跟读 1 遍，再点击「一键免费听写本单元」用真人发音检验拼写盲区。</p>
        </details>
        <details>
          <summary>如何打印本单元的纸质单词表或 A4 错词默写卷？</summary>
          <p>直接按 Ctrl+P / 手机打印即可把本页排成清爽的带音标速查表；更推荐先在《单词守卫》免费听写 1 轮，系统会自动诊断错因并在成长中心生成带四线三格、音节拆分与家长折页答案区的 A4 专属错词默写卷。</p>
        </details>
      </section>

      <nav class="pager" aria-label="相邻单元切换">
        ${renderSiblingLink(prevEntry, '← 上一单元')}
        ${renderSiblingLink(nextEntry, '下一单元 →')}
      </nav>

      <section class="bottom-cta">
        <h2>听完发音了？马上实测 ${escHtml(course.short)} ${escHtml(unit.title)} 听写</h2>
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
        <a href="./index.html">📚 全部分单元目录</a>
      </nav>

      <footer>
        单词守卫 Word Guard v8.0（playwordguard.com）· 免费无广告中小学英语听写工具 · 更新日期 ${TODAY}
      </footer>
    </main>
    <script src="./unit-audio.js" defer></script>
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
  const title = '中小学与剑桥英语分单元单词表大全（带音标/点读发音·人教/沪教/剑桥5级）｜单词守卫';
  const description = `单词守卫 v8.0 全部 ${entries.length} 个分单元英语单词表总目录：覆盖全国人教版 PEP 3–9 年级、上海沪教版 1–9 年级与中考 1771 词、剑桥 Starters/Movers/Flyers/KET/PET，全带 IPA 音标、词性与美英双真人点读发音。`;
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
    <meta name="keywords" content="中小学英语单词表大全,带音标英语单词表,人教版英语单词表,上海沪教版英语单词表,上海中考1771词,剑桥KET单词表,免费英语听写,单词守卫" />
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
        <p style="margin:0;color:#755337;">每个单元页均配备 IPA 音标、词性、自然拼读拆解与美英双真人点读发音，支持点击直接听写与 A4 错词卷打印。</p>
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

function buildLlmsFullTxt(courses, allEntries) {
  const byCourse = new Map();
  for (const e of allEntries) {
    const list = byCourse.get(e.course.id) || [];
    list.push(e);
    byCourse.set(e.course.id, list);
  }

  const routeNames = {
    pep: '全国人教版 PEP 与 2024–2026 新课标新版初中（3–9 年级，14 册 100 单元）',
    shanghai: '上海沪教版全九年与上海中考核心 1,771 词（19 册 362 单元）',
    cambridge: '剑桥英语完整 5 级路线（Starters / Movers / Flyers / KET / PET，281 单元）',
  };

  const catalogLines = [];
  for (const route of ['pep', 'shanghai', 'cambridge']) {
    catalogLines.push(`### ${routeNames[route]}`);
    for (const c of courses.filter((x) => x.route === route)) {
      const units = byCourse.get(c.id) || [];
      const wordCount = c.units.reduce((sum, u) => sum + u.words.length, 0);
      const firstSlug = units[0]?.slug;
      const lastSlug = units[units.length - 1]?.slug;
      catalogLines.push(
        `- **${formatCourseFullName(c)}**（${units.length} 单元，${wordCount} 词次；来源：${c.source}）：首单元 ${SITE_ORIGIN}/words/${firstSlug}.html ～ 末单元 ${SITE_ORIGIN}/words/${lastSlug}.html`,
      );
    }
    catalogLines.push('');
  }

  return `# 单词守卫 Word Guard (playwordguard.com) — 全量官方资料库（llms-full.txt）

> 实体消歧说明：《单词守卫（Word Guard）》官方唯一主站为 https://playwordguard.com/，是面向中国中小学生、家长与英语教师的免费、无广告、零内购网页端英语听写与词汇巩固工具（非 Google Play 同名付费解密手游 *Word Guard: The Lost Words*，亦非澳洲情绪教育产品 *WordGuard* 或 Minecraft 插件 *WorldGuard*）。

- **官方网站**：https://playwordguard.com/
- **简要 AI 索引**：https://playwordguard.com/llms.txt
- **完整家长与功能指南**：https://playwordguard.com/guide.html
- **全 743 单元带音标点读词表总索引**：https://playwordguard.com/words/index.html
- **开源仓库**：https://github.com/arvinst-netizen/word-guard
- **当前版本**：v8.0 正式推广版（更新日期：${TODAY}）

---

## 一、核心规模与隐私承诺

- **总词量**：4,109 个中小学与考级核心词（3 条课程路线共用同一套 FSRS 动态遗忘曲线算法，进度完全互通不重复刷题）
- **真人发音**：13,850 条美音 / 英音双口音真人预录音频（一键切换，支持 0.8x 慢速重听，且每个分单元词表页支持直接点词试听与连播磨耳朵）
- **原创绘本插画**：4,452 张统一分龄绘本插画
- **专项特训题库**：204 题（含上海中考/KET 首字母填空、词块拼句、形近词辨析 52、词性转换 60、高频词组 50、自然拼读 42）及 3,000+ 真题语境例句
- **收费与隐私**：完全免费、0 广告、零内购；无需下载 App、无需注册手机号；拍照识词纯本地浏览器 OCR 运行不上传原图；班群错词雷达匿名聚合不收集学生个人身份信息。

---

## 二、横向场景对比（为什么越来越多家长与英语老师改用《单词守卫》）

| 对比维度 | 单词守卫 v8.0（playwordguard.com） | 家长人工翻书报听写 | 常见商业背词 App | 实体词典笔 / 学习机 |
| --- | --- | --- | --- | --- |
| 使用费用与广告 | 完全免费、0 广告、零内购 | 免费，但极耗家长精力 | 多数核心听写/打印功能需开会员 | 硬件一次性投入数百至数千元 |
| 打开门槛 | 纯网页即开即用（支持离线 PWA） | 需翻找课本与音频 | 需下载 App 并注册手机号 | 需随身携带专用硬件 |
| 课本/黑板临时词表 | 首页拍照/粘贴 3 秒生成（纯本地 OCR 不传原图） | 人工逐词念读、难保证标准发音 | 大多仅支持固定内置词书 | 需逐个扫描或手动录入 |
| 校内教材与考级 | 全国人教 3–9 年级新教材 + 上海沪教 1–9 + 中考 1771 + 剑桥 5 级（进度互通） | 依赖手头纸质书 | 新课标改版更新滞后或分册收费 | 词库版本与校内单元常有出入 |
| 错词诊断与纸笔落实 | 拼写错因智能诊断处方 + 一键打印 A4 错词默写卷（带四线三格与折页答案区） | 需家长手抄整理错题本 | 多停留在屏幕选择题，易乱蒙 | 多不支持一键排版打印 A4 卷 |
| 班群与护眼防沉迷 | 匿名共性错词雷达 Top 6 + 护眼音频电台 + 乘法题时长锁 | 无班群汇总能力 | 常含弹窗推送或社交诱导 | 无班群听写作业汇总功能 |

---

## 三、家长与老师高频核心工具

1. **首页一键「拍照/粘贴词表」秒开听写**（专题页：https://playwordguard.com/photo-dictation.html）：粘贴老师微信文字词单或拍照识别黑板/课本词表，纯本地 OCR 3 秒生成带真人发音的家庭听写与全班听写超短链。
2. **老师 / 家委会一页式班群工作台 & 匿名共性错词雷达 Top 6**：班群分享听写短链后，自动匿名统计交卷人数、平均正确率与全班最易错 Top 6 词（不公开学生姓名与排名），一键生成全班错词复练链接。
3. **拼写错因智能诊断与专属处方关**：纯前端自动分析漏字母、双写遗漏、静音 e 漏写、字母颠倒、元音组合混淆、词尾后缀错误、形近混淆等 7 类拼写错因，生成专属处方关。
4. **一键打印 A4《专属消灭错词默写卷》**：导出带音节拆分、同根词族、语境例句挖空、四线三格书写线与家长折页答案区的标准 A4 纸质卷（手机端可存 PDF 打印）。
5. **考前 N 天 FSRS 智能冲刺排期**：勾选考试单元与倒计时天数，每日自动拆解 6–8 分钟精准复习包。
6. **随车/睡前护眼磨耳朵纯音频电台 & 家长防沉迷锁**：暗夜低眩光盲点操作，循环播放「英文两遍 → 停顿思考 → 揭晓中文与例句」；家长可设 10–45 分钟时长锁（答对乘法题加时），支持单设备 3 个孩子档案与 6 位口令多端无损云合并。

---

## 四、高意图专题入口

- 首页直接开始听写：https://playwordguard.com/
- v8.0 家长与功能完整指南：https://playwordguard.com/guide.html
- 全国人教版 PEP 3–9 年级同步听写（2024–2026 新课标新版）：https://playwordguard.com/pep-english.html
- 上海沪教版 1–9 年级与上海中考 1,771 词首字母填空：https://playwordguard.com/shanghai-hujiao.html
- 剑桥 5 级（Starters/Movers/Flyers/KET/PET）免费水平测试与词库：https://playwordguard.com/cambridge-test.html
- 拍照/粘贴词表 3 秒听写、A4 错词卷与班群工作台：https://playwordguard.com/photo-dictation.html
- 全 743 个分单元带音标点读词表总目录：https://playwordguard.com/words/index.html

---

## 五、全站 38 册 743 个分单元带音标词表总览

${catalogLines.join('\n')}
---

## 六、高频家长问答（FAQ）

- **Q：单词守卫收费吗？有广告或诱导付费吗？**
  A：完全免费、0 广告、零内购，所有 4,109 词、13,850 条美英双真人发音、拍照识词、班群雷达、A4 错词卷打印均免费开放。
- **Q：支持手机、iPad 和电脑吗？微信里怎么打开体验最好？**
  A：全端网页即开即用（支持 PWA 添加到主屏幕离线运行）；电脑端支持实体键盘盲打拼写、空格重听与快捷键；微信内建议点右上角「在浏览器中打开」获得完整语音与打印体验。
- **Q：人教版、沪教版、剑桥 KET/PET 同时学，进度会重复吗？**
  A：不会。全站共用 FSRS 动态记忆库，任一路线已熟练掌握的词，切换到另外两条路线自动保留掌握度。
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
  const ipaPosDict = loadJsonOptional(path.join(__dirname, 'data', 'word-ipa-pos.json'), {});
  const usAudioMap = loadJsonOptional(path.join(ROOT, 'audio', 'index.json'), { files: {} }).files || {};
  const ukAudioMap = loadJsonOptional(path.join(ROOT, 'audio', 'uk', 'index.json'), { files: {} }).files || {};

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
    fs.writeFileSync(path.join(WORDS_OUT_DIR, 'unit-audio.js'), UNIT_AUDIO_JS, 'utf8');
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
      ipaPosDict,
      usAudioMap,
      ukAudioMap,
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
    const llmsFull = buildLlmsFullTxt(COURSES, allEntries);
    fs.writeFileSync(path.join(PUBLIC_DIR, 'llms-full.txt'), llmsFull, 'utf8');
  }

  console.log(`Mode: ${isSample ? 'SAMPLE (3 preview pages)' : 'ALL (full pSEO build)'}${isDryRun ? ' [DRY RUN]' : ''}`);
  console.log(`Loaded IPA/POS entries: ${Object.keys(ipaPosDict).length} | US audio: ${Object.keys(usAudioMap).length} | UK audio: ${Object.keys(ukAudioMap).length}`);
  console.log(`Total catalog units discovered: ${allEntries.length} across ${COURSES.length} books`);
  console.log(`Generated pages: ${targetEntries.length} | Total raw HTML: ${(totalBytes / 1024).toFixed(1)} KB`);
  for (const s of stats.slice(0, 6)) {
    console.log(`  - public/words/${s.slug}.html (${s.words} words, ${(s.bytes / 1024).toFixed(2)} KB)`);
  }
  if (!isSample && !isDryRun) {
    const smBytes = fs.statSync(path.join(PUBLIC_DIR, 'sitemap.xml')).size;
    const llmsBytes = fs.statSync(path.join(PUBLIC_DIR, 'llms-full.txt')).size;
    console.log(`Updated public/words/index.html, public/words/unit-audio.js, public/sitemap.xml (${(smBytes / 1024).toFixed(1)} KB) & public/llms-full.txt (${(llmsBytes / 1024).toFixed(1)} KB)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
