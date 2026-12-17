// 浏览器原生语音识别（跟读试说）：不支持的设备自动隐藏入口，不阻塞主流程

interface SpeechRecognitionAlt {
  transcript: string;
}

interface SpeechRecognitionResultItem {
  length: number;
  [idx: number]: SpeechRecognitionAlt;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [idx: number]: SpeechRecognitionResultItem;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecCtor = new () => SpeechRecognitionLike;

function getSpeechRecCtor(): SpeechRecCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecCtor;
    webkitSpeechRecognition?: SpeechRecCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecSupported(): boolean {
  return getSpeechRecCtor() !== null;
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[m][n];
}

export function matchesSpokenWord(expected: string, heardList: string[]): boolean {
  const target = norm(expected);
  if (!target) return false;
  for (const raw of heardList) {
    const h = norm(raw);
    if (!h) continue;
    if (h === target || h.split(' ').includes(target) || h.includes(target)) return true;
    // 允许长词 1 个字符的口音误差
    if (target.length >= 5) {
      for (const tok of h.split(' ')) {
        if (Math.abs(tok.length - target.length) <= 1 && editDistance(tok, target) <= 1) return true;
      }
    }
  }
  return false;
}

let activeRec: SpeechRecognitionLike | null = null;

export function stopSpeechRec(): void {
  if (activeRec) {
    try {
      activeRec.abort();
    } catch {
      // ignore
    }
    activeRec = null;
  }
}

export function listenForWord(
  expected: string,
  cb: {
    lang?: string;
    onStart?: () => void;
    onResult: (ok: boolean, heard: string) => void;
    onError?: (msg: string) => void;
  },
): void {
  const Ctor = getSpeechRecCtor();
  if (!Ctor) {
    cb.onError?.('当前浏览器不支持跟读识别');
    return;
  }
  stopSpeechRec();

  const rec = new Ctor();
  rec.lang = cb.lang || 'en-US';
  rec.interimResults = false;
  rec.maxAlternatives = 5;
  rec.continuous = false;
  activeRec = rec;

  let finished = false;
  const timer = window.setTimeout(() => {
    if (finished) return;
    finished = true;
    stopSpeechRec();
    cb.onError?.('没听到声音，点一下再试');
  }, 5500);

  const cleanup = () => {
    window.clearTimeout(timer);
    if (activeRec === rec) activeRec = null;
  };

  rec.onresult = (ev) => {
    if (finished) return;
    finished = true;
    cleanup();
    const alts: string[] = [];
    for (let i = 0; i < ev.results.length; i++) {
      const item = ev.results[i];
      for (let j = 0; j < item.length; j++) {
        if (item[j]?.transcript) alts.push(item[j].transcript);
      }
    }
    const ok = matchesSpokenWord(expected, alts);
    cb.onResult(ok, alts[0] ?? '');
  };

  rec.onerror = (ev) => {
    if (finished) return;
    finished = true;
    cleanup();
    const err = ev.error ?? '';
    const msg =
      err === 'not-allowed' || err === 'service-not-allowed'
        ? '请允许浏览器使用麦克风'
        : err === 'no-speech'
          ? '没听到声音，再大声读一遍试试'
          : '识别没成功，请再试一次';
    cb.onError?.(msg);
  };

  rec.onend = () => {
    if (!finished) {
      finished = true;
      cleanup();
      cb.onError?.('没听到声音，点一下再试');
    }
  };

  try {
    cb.onStart?.();
    rec.start();
  } catch {
    finished = true;
    cleanup();
    cb.onError?.('无法启动麦克风');
  }
}
