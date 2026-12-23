import { customDictationLevel, parseCustomWordList } from '../core/content/levels';
import { findWordByText } from '../core/content/words';
import { encodeDictationShare } from '../core/share';
import { track } from './analytics';
import { openClassRadarDialog, setActiveClassRadar } from './class-radar';
import { createShortShareLink } from './cloud-sync';
import { ctx } from './context';
import { copyText, isDialogOpen } from './ui/dialog';
import { recognizeWordsFromImage } from './word-ocr';

let open = false;

export function openCustomDictationDialog(onStart: (levelId: string) => void): void {
  if (open || isDialogOpen()) return;
  open = true;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string) => {
    const node = document.createElement(tag);
    node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  };

  const shade = el(
    'div',
    'position:fixed;inset:0;z-index:1000;background:rgba(58,40,24,.55);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;',
  );
  const box = el(
    'div',
    'background:#fff4dc;border:4px solid #4a3426;border-radius:18px;max-width:560px;width:100%;max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:18px;box-sizing:border-box;color:#4a3426;',
  );

  box.appendChild(el('div', 'font-size:22px;font-weight:700;', '粘贴词表 · 秒开听写'));
  box.appendChild(
    el(
      'div',
      'font-size:14px;color:#7a5a40;line-height:1.5;',
      '粘贴老师发的单词清单，或直接拍照/选图自动识别黑板与单词表（纯本地识别不上传原图），最多 30 个词！',
    ),
  );

  // 拍照 / 选图本地识词按钮
  const ocrRow = el('div', 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;');
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.style.display = 'none';
  const ocrBtn = el(
    'button',
    'font-size:14px;padding:7px 12px;border-radius:10px;border:2.5px solid #4a3426;cursor:pointer;background:#fef3c7;color:#4a3426;font-weight:700;',
    '📷 拍照 / 选图识词',
  );
  ocrBtn.type = 'button';
  ocrBtn.addEventListener('click', () => fileInput.click());
  const pasteBtn = el(
    'button',
    'font-size:14px;padding:7px 12px;border-radius:10px;border:2.5px solid #4a3426;cursor:pointer;background:#fff;color:#4a3426;font-weight:700;',
    '📋 一键粘贴剪贴板',
  );
  pasteBtn.type = 'button';
  ocrRow.append(pasteBtn, ocrBtn, fileInput, el('span', 'font-size:12px;color:#8a745d;', '支持微信词单、黑板照片、课本截图'));
  box.appendChild(ocrRow);

  const textarea = el(
    'textarea',
    'width:100%;min-height:130px;font-size:16px;border:2px solid #c9b99c;border-radius:10px;padding:10px;box-sizing:border-box;background:#fff;color:#4a3426;font-family:inherit;resize:vertical;-webkit-user-select:text;user-select:text;',
  );
  textarea.autocomplete = 'off';
  textarea.autocapitalize = 'off';
  textarea.spellcheck = false;
  textarea.placeholder = '例如：\napple 苹果\nbanana 香蕉\numbrella 雨伞\n或者直接贴一串：hospital, library, museum, science';
  box.appendChild(textarea);

  const modeRow = el('div', 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;');
  modeRow.appendChild(el('span', 'font-size:15px;font-weight:600;', '难度：'));
  let blankMode: 'full' | 'half' = 'full';
  const btnCss = (active: boolean) =>
    `font-size:15px;padding:6px 14px;border-radius:10px;border:3px solid #4a3426;cursor:pointer;font-weight:600;background:${active ? '#f08a3c' : '#fff'};color:${active ? '#fff' : '#4a3426'};`;
  const fullBtn = el('button', btnCss(true), '整词听写');
  fullBtn.type = 'button';
  const halfBtn = el('button', btnCss(false), '补字母听写（低龄）');
  halfBtn.type = 'button';
  const syncMode = () => {
    fullBtn.style.cssText = btnCss(blankMode === 'full');
    halfBtn.style.cssText = btnCss(blankMode === 'half');
  };
  fullBtn.addEventListener('click', () => {
    blankMode = 'full';
    syncMode();
  });
  halfBtn.addEventListener('click', () => {
    blankMode = 'half';
    syncMode();
  });
  modeRow.append(fullBtn, halfBtn);
  box.appendChild(modeRow);

  const preview = el('div', 'font-size:14px;min-height:22px;color:#2fa866;line-height:1.5;', '粘贴单词后会实时显示识别结果');
  box.appendChild(preview);

  const updatePreview = () => {
    const parsed = parseCustomWordList(textarea.value);
    if (!parsed.length) {
      preview.style.color = '#7a5a40';
      preview.textContent = '粘贴英文单词后即可开始（2–16 个字母的纯英文词）';
      return;
    }
    const speech = ctx().platform.speech;
    let inBank = 0;
    let recorded = 0;
    for (const item of parsed) {
      const w = findWordByText(item.word);
      if (w) inBank++;
      if (speech.has?.(w?.en ?? item.word)) recorded++;
    }
    const sys = parsed.length - recorded;
    preview.style.color = '#2fa866';
    preview.textContent = `已识别 ${parsed.length} 个词（词库匹配 ${inBank} 个；真人录音 ${recorded} 个${sys > 0 ? `，系统朗读兜底 ${sys} 个` : ''}）`;
  };
  textarea.addEventListener('input', updatePreview);

  pasteBtn.addEventListener('click', async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip && clip.trim()) {
        textarea.value = clip.trim();
        updatePreview();
      } else {
        preview.style.color = '#7a5a40';
        preview.textContent = '剪贴板里还没有文字，请直接长按下方输入框粘贴';
        textarea.focus();
      }
    } catch {
      preview.style.color = '#7a5a40';
      preview.textContent = '浏览器未授权读取剪贴板，请直接长按下方输入框点「粘贴」';
      textarea.focus();
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    ocrBtn.disabled = true;
    preview.style.color = '#7a5a40';
    try {
      const words = await recognizeWordsFromImage(file, (msg) => {
        preview.textContent = msg;
      });
      if (!words.length) {
        preview.style.color = '#c0392b';
        preview.textContent = '图片里未识别到清晰英文单词，请换更清晰的正面照片或手动粘贴';
      } else {
        textarea.value = words.join('\n');
        updatePreview();
        track('dictation_ocr', { words: words.length });
      }
    } catch {
      preview.style.color = '#c0392b';
      preview.textContent = '本地识词加载失败（请检查网络），可直接粘贴文字词单';
    } finally {
      ocrBtn.disabled = false;
    }
  });

  let lastRadarId: string | null = null;
  const radarBtn = el(
    'button',
    'display:none;font-size:14px;padding:8px 12px;border-radius:10px;border:2.5px solid #4a3426;cursor:pointer;background:#e6f7ed;color:#15803d;font-weight:700;',
    '📊 查看本班错词雷达',
  );
  radarBtn.type = 'button';
  radarBtn.addEventListener('click', () => {
    if (!lastRadarId) return;
    close();
    openClassRadarDialog(lastRadarId, onStart);
  });
  ocrRow.appendChild(radarBtn);

  const btnRow = el('div', 'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:4px;');
  const close = () => {
    open = false;
    shade.remove();
  };
  const shareBtn = el(
    'button',
    'font-size:16px;padding:10px 14px;border-radius:12px;border:3px solid #4a3426;cursor:pointer;background:#e8f3ff;color:#4a3426;font-weight:700;',
    '📤 复制全班听写链接',
  );
  shareBtn.type = 'button';
  shareBtn.addEventListener('click', async () => {
    const parsed = parseCustomWordList(textarea.value);
    if (!parsed.length) {
      preview.style.color = '#c0392b';
      preview.textContent = '请先粘贴至少 1 个英文单词，再生成班级分享链接';
      textarea.focus();
      return;
    }
    const token = encodeDictationShare({
      words: parsed,
      blanks: blankMode === 'half' ? 0.45 : undefined,
    });
    preview.style.color = '#7a5a40';
    preview.textContent = '正在生成全班听写短链……';
    const url = await createShortShareLink('dict', token);
    const shortId = url.match(/#s=([a-zA-Z0-9_-]+)/)?.[1] ?? token.slice(0, 12);
    lastRadarId = shortId;
    setActiveClassRadar(shortId);
    radarBtn.style.display = 'inline-block';
    const ok = await copyText(url);
    preview.style.color = ok ? '#2fa866' : '#c0392b';
    preview.textContent = ok
      ? `✅ 全班听写链接已复制（${parsed.length} 词）！发到班级群后可点上方「查看本班错词雷达」`
      : `请手动复制链接：${url}`;
    track('dictation_share', { words: parsed.length });
  });

  const startBtn = el(
    'button',
    'font-size:17px;padding:10px 20px;border-radius:12px;border:3px solid #4a3426;cursor:pointer;background:#f08a3c;color:#fff;font-weight:700;',
    '开始听写！',
  );
  const cancelBtn = el(
    'button',
    'font-size:17px;padding:10px 18px;border-radius:12px;border:3px solid #4a3426;cursor:pointer;background:#fff;color:#4a3426;font-weight:600;',
    '关闭',
  );
  startBtn.type = 'button';
  cancelBtn.type = 'button';

  startBtn.addEventListener('click', () => {
    const parsed = parseCustomWordList(textarea.value);
    const lvl = customDictationLevel(parsed, { blanks: blankMode === 'half' ? 0.45 : undefined });
    if (!lvl) {
      preview.style.color = '#c0392b';
      preview.textContent = '还没有识别到有效英文单词，请粘贴至少 1 个英文单词';
      textarea.focus();
      return;
    }
    track('dictation_start', { course: 'custom', words: lvl.wordIds.length, blanks: blankMode });
    close();
    onStart(lvl.id);
  });
  cancelBtn.addEventListener('click', close);

  btnRow.append(startBtn, shareBtn, cancelBtn);
  box.appendChild(btnRow);
  shade.appendChild(box);

  for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click']) {
    shade.addEventListener(ev, (e) => e.stopPropagation());
  }
  document.body.appendChild(shade);
  textarea.focus();
}
