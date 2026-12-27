import { customDictationLevel, parseCustomWordList } from '../core/content/levels';
import { findWordByText } from '../core/content/words';
import { encodeDictationShare } from '../core/share';
import { track } from './analytics';
import { openClassRadarDialog, setActiveClassRadar } from './class-radar';
import { createShortShareLink } from './cloud-sync';
import { ctx } from './context';
import { copyText, isDialogOpen } from './ui/dialog';
import { el } from './ui/dom';
import { createModal } from './ui/modal';
import { uiArtUrl } from './ui-art';
import { saveClassAssignment } from './views/workbench-view';
import { recognizeWordsFromImage } from './word-ocr';

export function openCustomDictationDialog(onStart: (levelId: string) => void): void {
  if (isDialogOpen()) return;

  const modal = createModal({
    title: '粘贴词表 · 秒开听写',
    subtitle: '粘贴老师发的单词清单，或直接拍照/选图本地识别黑板与单词表（纯本地识别不上传原图），最多 30 个词！',
    iconUrl: uiArtUrl('icon-camera') ?? uiArtUrl('icon-pencil') ?? undefined,
    size: 'wide',
  });
  const box = modal.body;

  // 拍照 / 选图本地识词 + 一键粘贴
  const ocrRow = el('div', { className: 'wg-row' });
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.style.display = 'none';
  const ocrBtn = el('button', {
    className: 'wg-btn wg-btn-sm wg-btn-sun',
    text: '📷 拍照 / 选图识词',
    attrs: { type: 'button' },
  });
  ocrBtn.addEventListener('click', () => fileInput.click());
  const pasteBtn = el('button', {
    className: 'wg-btn wg-btn-sm',
    text: '📋 一键粘贴剪贴板',
    attrs: { type: 'button' },
  });
  ocrRow.append(
    pasteBtn,
    ocrBtn,
    fileInput,
    el('span', { css: 'font-size:12px;color:var(--wg-ink-muted);', text: '支持微信词单、黑板照片、课本截图' }),
  );
  box.appendChild(ocrRow);

  const textarea = el('textarea', {
    className: 'wg-textarea',
    css: 'min-height:146px;',
    attrs: { id: 'wg-dictation-input', name: 'dictationWords' },
  });
  textarea.autocomplete = 'off';
  textarea.autocapitalize = 'off';
  textarea.spellcheck = false;
  textarea.placeholder = '例如：\napple 苹果\nbanana 香蕉\n或直接贴：hospital, library, museum';
  box.appendChild(textarea);

  const modeRow = el('div', { className: 'wg-row' });
  modeRow.appendChild(el('span', { css: 'font-size:15px;font-weight:700;', text: '难度：' }));
  let blankMode: 'full' | 'half' = 'full';
  const fullBtn = el('button', { className: 'wg-btn wg-btn-sm wg-btn-primary', text: '整词听写', attrs: { type: 'button' } });
  const halfBtn = el('button', { className: 'wg-btn wg-btn-sm', text: '补字母听写（低龄）', attrs: { type: 'button' } });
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
  modeRow.append(fullBtn, halfBtn);
  box.appendChild(modeRow);

  const preview = el('div', { className: 'wg-status', css: 'color:var(--wg-ink-soft);' });
  box.appendChild(preview);

  const updatePreview = () => {
    const parsed = parseCustomWordList(textarea.value);
    if (!parsed.length) {
      preview.style.color = 'var(--wg-ink-soft)';
      preview.textContent = '';
      return;
    }
    let inBank = 0;
    let recorded = 0;
    const speech = ctx().platform.speech;
    for (const item of parsed) {
      const hit = findWordByText(item.word);
      if (hit) inBank++;
      if (speech.has?.(hit?.en ?? item.word)) recorded++;
    }
    const sys = parsed.length - recorded;
    preview.style.color = 'var(--wg-green)';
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
        preview.style.color = 'var(--wg-ink-soft)';
        preview.textContent = '剪贴板里还没有文字，请直接长按下方输入框粘贴';
        textarea.focus();
      }
    } catch {
      preview.style.color = 'var(--wg-ink-soft)';
      preview.textContent = '浏览器未授权读取剪贴板，请直接长按下方输入框点「粘贴」';
      textarea.focus();
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    ocrBtn.disabled = true;
    preview.style.color = 'var(--wg-ink-soft)';
    try {
      const words = await recognizeWordsFromImage(file, (msg) => {
        preview.textContent = msg;
      });
      if (!words.length) {
        preview.style.color = 'var(--wg-bad)';
        preview.textContent = '图片里未识别到清晰英文单词，请换更清晰的正面照片或手动粘贴';
      } else {
        textarea.value = words.join('\n');
        updatePreview();
        track('dictation_ocr', { words: words.length });
      }
    } catch {
      preview.style.color = 'var(--wg-bad)';
      preview.textContent = '本地识词加载失败（请检查网络），可直接粘贴文字词单';
    } finally {
      ocrBtn.disabled = false;
    }
  });

  let lastRadarId: string | null = null;
  const radarBtn = el('button', {
    className: 'wg-btn wg-btn-sm wg-btn-green',
    css: 'display:none;',
    text: '📊 查看本班错词雷达',
    attrs: { type: 'button' },
  });
  radarBtn.addEventListener('click', () => {
    if (!lastRadarId) return;
    modal.close();
    openClassRadarDialog(lastRadarId, onStart);
  });
  ocrRow.appendChild(radarBtn);

  const shareBtn = el('button', {
    className: 'wg-btn wg-btn-blue',
    text: '复制全班听写链接',
    attrs: { type: 'button' },
  });
  shareBtn.addEventListener('click', async () => {
    const parsed = parseCustomWordList(textarea.value);
    if (!parsed.length) {
      preview.style.color = 'var(--wg-bad)';
      preview.textContent = '请先粘贴至少 1 个英文单词，再生成班级分享链接';
      textarea.focus();
      return;
    }
    const token = encodeDictationShare({
      words: parsed,
      blanks: blankMode === 'half' ? 0.45 : undefined,
    });
    preview.style.color = 'var(--wg-ink-soft)';
    preview.textContent = '正在生成全班听写短链……';
    const url = await createShortShareLink('dict', token);
    const shortId = url.match(/#s=([a-zA-Z0-9_-]+)/)?.[1] ?? token.slice(0, 12);
    lastRadarId = shortId;
    setActiveClassRadar(shortId);
    saveClassAssignment({
      id: shortId,
      radarId: shortId,
      title: `粘贴听写 · ${new Date().getMonth() + 1}月${new Date().getDate()}日 (${parsed.length}词)`,
      url,
      words: parsed,
      blanks: blankMode === 'half' ? 0.45 : undefined,
      createdAt: Date.now(),
    });
    radarBtn.style.display = 'inline-flex';
    const ok = await copyText(url);
    preview.style.color = ok ? 'var(--wg-green)' : 'var(--wg-bad)';
    preview.textContent = ok
      ? `✅ 全班听写链接已复制（${parsed.length} 词）！发到班级群后可点上方「查看本班错词雷达」`
      : `请手动复制链接：${url}`;
    track('dictation_share', { words: parsed.length });
  });

  const startBtn = el('button', { className: 'wg-btn wg-btn-primary', text: '开始听写！', attrs: { type: 'button' } });
  const cancelBtn = el('button', { className: 'wg-btn', text: '关闭', attrs: { type: 'button' } });

  startBtn.addEventListener('click', () => {
    const parsed = parseCustomWordList(textarea.value);
    const lvl = customDictationLevel(parsed, { blanks: blankMode === 'half' ? 0.45 : undefined });
    if (!lvl) {
      preview.style.color = 'var(--wg-bad)';
      preview.textContent = '还没有识别到有效英文单词，请粘贴至少 1 个英文单词';
      textarea.focus();
      return;
    }
    track('dictation_start', { course: 'custom', words: lvl.wordIds.length, blanks: blankMode });
    modal.close();
    onStart(lvl.id);
  });
  cancelBtn.addEventListener('click', () => modal.close());

  modal.foot.append(shareBtn, startBtn, cancelBtn);
  setTimeout(() => textarea.focus(), 50);
}
