import { findWordByText } from '../core/content/words';

const STOP_WORDS = new Set([
  'unit', 'lesson', 'page', 'word', 'words', 'list', 'english', 'chinese', 'name', 'class',
  'date', 'score', 'grade', 'test', 'dictation', 'homework', 'module', 'section', 'part',
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one',
  'our', 'out', 'has', 'his', 'how', 'man', 'new', 'now', 'old', 'see', 'two', 'way', 'who',
]);

/** 从 OCR 原始识别文本中提取干净的英文单词（优先匹配内置 3,900 词库） */
export function extractEnglishWordsFromOcr(rawText: string, maxWords = 30): string[] {
  const matches = rawText.match(/[A-Za-z]{2,18}/g) ?? [];
  const inBank: string[] = [];
  const other: string[] = [];
  const seen = new Set<string>();

  for (const m of matches) {
    const low = m.toLowerCase();
    if (seen.has(low) || STOP_WORDS.has(low)) continue;
    seen.add(low);
    if (findWordByText(low)) inBank.push(low);
    else if (low.length >= 3) other.push(low);
  }
  return [...inBank, ...other].slice(0, maxWords);
}

async function preprocessImage(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('IMAGE_LOAD_FAILED'));
      i.src = url;
    });
    const maxW = 1400;
    const scale = img.width > maxW ? maxW / img.width : 1;
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext('2d')!;
    c.drawImage(img, 0, 0, w, h);
    // 灰度与对比度增强，提升黑板/纸质单词表识别率
    const idata = c.getImageData(0, 0, w, h);
    const d = idata.data;
    for (let i = 0; i < d.length; i += 4) {
      const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const boosted = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 128));
      d[i] = d[i + 1] = d[i + 2] = boosted;
    }
    c.putImageData(idata, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface TesseractLike {
  recognize(
    image: HTMLCanvasElement,
    lang: string,
    opts?: { logger?: (m: { status?: string; progress?: number }) => void },
  ): Promise<{ data?: { text?: string } }>;
}

let tesseractPromise: Promise<TesseractLike> | null = null;

function loadTesseract(): Promise<TesseractLike> {
  if (!tesseractPromise) {
    tesseractPromise = new Promise<TesseractLike>((resolve, reject) => {
      const w = window as unknown as { Tesseract?: TesseractLike };
      if (w.Tesseract) {
        resolve(w.Tesseract);
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.async = true;
      s.onload = () => {
        if (w.Tesseract) resolve(w.Tesseract);
        else reject(new Error('OCR_LOAD_FAILED'));
      };
      s.onerror = () => reject(new Error('OCR_NETWORK_ERROR'));
      document.head.appendChild(s);
    });
    tesseractPromise.catch(() => {
      tesseractPromise = null;
    });
  }
  return tesseractPromise;
}

/** 纯前端本地图片识词（图片不上传服务器，零隐私风险） */
export async function recognizeWordsFromImage(
  file: File,
  onProgress?: (msg: string) => void,
): Promise<string[]> {
  onProgress?.('正在优化图片清晰度……');
  const canvas = await preprocessImage(file);

  // 1) 优先尝试浏览器原生 TextDetector API（秒级离线）
  const win = window as unknown as {
    TextDetector?: new () => { detect(img: HTMLCanvasElement): Promise<{ rawValue?: string }[]> };
  };
  if (win.TextDetector) {
    try {
      onProgress?.('正在使用系统本地引擎识别英文单词……');
      const det = new win.TextDetector();
      const blocks = await det.detect(canvas);
      const text = blocks.map((b) => b.rawValue ?? '').join(' ');
      const words = extractEnglishWordsFromOcr(text);
      if (words.length > 0) return words;
    } catch {
      // fallback to Tesseract.js
    }
  }

  // 2) 按需懒加载前端 Tesseract.js（纯浏览器内运行，不传原图）
  onProgress?.('正在加载本地识词引擎（首次约 3–5 秒）……');
  const tess = await loadTesseract();
  const res = await tess.recognize(canvas, 'eng', {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(`正在识别图片中的英文单词… ${Math.round(m.progress * 100)}%`);
      }
    },
  });
  return extractEnglishWordsFromOcr(res?.data?.text ?? '');
}
