import { sendOracleTelemetry } from './cloud-sync';

const ANALYTICS_KEY = 'phc_pXbMQ3veLCS3ULZgJGorFnXbN56b7zachURAcjyT3VrN';
const ANALYTICS_HOST = 'https://us.i.posthog.com';
const TESTER_KEY = 'word-guard:tester';
const OPT_OUT_KEY = 'word-guard:stats-off';
const QUEUE_KEY = 'word-guard:stats-queue';
const FIRST_DAY_KEY = 'word-guard:first-day';
const UTM_KEY = 'word-guard:utm-v1';
const PRACTICE_COUNT_KEY = 'word-guard:practice-count';
declare const __BUILD_ID__: string | undefined;
export const APP_VERSION = '7.0';
export const BUILD_ID = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';

export interface UtmInfo {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
}

const PRACTICE_END_EVENTS = new Set([
  'level_end',
  'speed_match_end',
  'sentence_builder_end',
  'first_letter_end',
  'audio_radio_end',
]);

/** 捕获并持久化首次/当前会话 UTM 渠道参数（用于统计首练与复练转化） */
export function captureUtm(): UtmInfo {
  const fromUrl: UtmInfo = {};
  try {
    if (typeof window !== 'undefined' && window.location?.search) {
      const sp = new URLSearchParams(window.location.search);
      for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const) {
        const v = sp.get(k)?.trim().slice(0, 64);
        if (v) fromUrl[k] = v;
      }
    }
    if (Object.keys(fromUrl).length > 0) {
      try {
        sessionStorage.setItem(UTM_KEY, JSON.stringify(fromUrl));
      } catch {
        // ignore
      }
      if (!readLS(UTM_KEY)) writeLS(UTM_KEY, JSON.stringify(fromUrl));
      return fromUrl;
    }
    const sess = sessionStorage.getItem(UTM_KEY);
    if (sess) return JSON.parse(sess) as UtmInfo;
    const saved = readLS(UTM_KEY);
    if (saved) return JSON.parse(saved) as UtmInfo;
  } catch {
    // ignore
  }
  return {};
}

function readLS(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLS(key: string, val: string | null): void {
  try {
    if (val === null) localStorage.removeItem(key);
    else localStorage.setItem(key, val);
  } catch {
    // ignore storage errors
  }
}

export function testerId(): string {
  let id = readLS(TESTER_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 8);
    writeLS(TESTER_KEY, id);
  }
  return readLS(TESTER_KEY) ?? 'unknown';
}

export function isAnalyticsOff(): boolean {
  return readLS(OPT_OUT_KEY) === '1';
}

export function setAnalyticsOff(off: boolean): void {
  writeLS(OPT_OUT_KEY, off ? '1' : null);
  if (off) writeLS(QUEUE_KEY, null);
}

function isProdOrigin(): boolean {
  try {
    return location.protocol === 'https:' && window.top === window.self;
  } catch {
    return false;
  }
}

function enabled(): boolean {
  return isProdOrigin() && !isAnalyticsOff();
}

function localDay(ts: number): number {
  const d = new Date(ts);
  return Math.floor((ts - d.getTimezoneOffset() * 60_000) / 86_400_000);
}

function dayIndex(): number {
  const today = localDay(Date.now());
  const first = Number(readLS(FIRST_DAY_KEY));
  if (first) return Math.max(0, today - first);
  writeLS(FIRST_DAY_KEY, String(today));
  return 0;
}

interface QueuedEvent {
  event: string;
  timestamp: string;
  properties: Record<string, unknown>;
}

function readQueue(): QueuedEvent[] {
  try {
    const parsed = JSON.parse(readLS(QUEUE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

let flushing = false;
let flushTimer: number | undefined;

async function flush(): Promise<void> {
  if (flushing || !enabled()) return;
  const batch = readQueue();
  if (!batch.length) return;
  flushing = true;
  sendOracleTelemetry(batch);
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 10_000);
    const res = await fetch(`${ANALYTICS_HOST}/batch/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: ANALYTICS_KEY, batch }),
      keepalive: true,
      signal: ctrl.signal,
    });
    window.clearTimeout(timer);
    if (res.ok) writeLS(QUEUE_KEY, JSON.stringify(readQueue().slice(batch.length)));
  } catch {
    // keep in queue for retry
  } finally {
    flushing = false;
  }
}

export function track(event: string, props: Record<string, unknown> = {}): void {
  if (!enabled()) return;
  const utm = captureUtm();
  const queue = readQueue();
  const baseProps = {
    ...utm,
    ...props,
    distinct_id: testerId(),
    day_n: dayIndex(),
    version: APP_VERSION,
    build: BUILD_ID,
    $process_person_profile: false,
    $geoip_disable: true,
  };
  queue.push({
    event,
    timestamp: new Date().toISOString(),
    properties: baseProps,
  });

  // 自动补发首练 (first_practice) / 复练 (repeat_practice) 转化事件
  if (PRACTICE_END_EVENTS.has(event)) {
    const prev = Number(readLS(PRACTICE_COUNT_KEY)) || 0;
    const next = prev + 1;
    writeLS(PRACTICE_COUNT_KEY, String(next));
    queue.push({
      event: next === 1 ? 'first_practice' : 'repeat_practice',
      timestamp: new Date().toISOString(),
      properties: { ...baseProps, practice_n: next, source_event: event },
    });
  }

  writeLS(QUEUE_KEY, JSON.stringify(queue.slice(-200)));
  window.clearTimeout(flushTimer);
  flushTimer = window.setTimeout(() => void flush(), 3000);
}

export function trackAppOpen(extra: Record<string, unknown> = {}): void {
  if (!enabled()) return;
  const ua = navigator.userAgent;
  track('app_open', {
    ...extra,
    os: /iPhone|iPad|iPod/.test(ua)
      ? 'iOS'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X/.test(ua)
            ? 'Mac'
            : 'other',
    wechat: /MicroMessenger/.test(ua),
    portrait: window.innerHeight > window.innerWidth,
    installed: !!window.matchMedia?.('(display-mode: fullscreen), (display-mode: standalone)').matches,
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
  void flush();
}
