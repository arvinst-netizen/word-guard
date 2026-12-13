import type { CustomWordEntry } from './content/levels';

export interface SharedDictationPayload {
  title?: string;
  words: CustomWordEntry[];
  blanks?: number;
}

export interface SharedGhostPayload {
  /** Challenger display name (max 12 chars). */
  name: string;
  /** Final score in 90s challenge. */
  score: number;
  /** Monsters defeated. */
  defeated: number;
  /** RNG seed so both players face the same word sequence. */
  seed: number;
  /** Cumulative score at 10s, 20s, ..., 90s (length 9). */
  checkpoints: number[];
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string | null {
  try {
    const pad = encoded.length % 4 === 0 ? '' : '='.repeat(4 - (encoded.length % 4));
    const bin = atob(encoded.replace(/-/g, '+').replace(/_/g, '/') + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function encodeDictationShare(payload: SharedDictationPayload): string {
  const compact = {
    t: payload.title?.trim().slice(0, 20) || undefined,
    b: payload.blanks,
    w: payload.words.slice(0, 30).map((item) => (item.zh ? [item.word, item.zh] : item.word)),
  };
  return toBase64Url(JSON.stringify(compact));
}

export function decodeDictationShare(token: string): SharedDictationPayload | null {
  const raw = fromBase64Url(token.trim());
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as { t?: unknown; b?: unknown; w?: unknown };
    if (!Array.isArray(obj.w) || obj.w.length === 0) return null;
    const words: CustomWordEntry[] = [];
    for (const entry of obj.w.slice(0, 30)) {
      if (typeof entry === 'string' && /^[a-zA-Z]{2,16}$/.test(entry)) {
        words.push({ word: entry.toLowerCase() });
      } else if (
        Array.isArray(entry) &&
        typeof entry[0] === 'string' &&
        /^[a-zA-Z]{2,16}$/.test(entry[0])
      ) {
        words.push({
          word: entry[0].toLowerCase(),
          zh: typeof entry[1] === 'string' ? entry[1].slice(0, 24) : undefined,
        });
      }
    }
    if (!words.length) return null;
    const blanks = typeof obj.b === 'number' && obj.b > 0 && obj.b < 1 ? obj.b : undefined;
    const title = typeof obj.t === 'string' && obj.t.trim() ? obj.t.trim().slice(0, 20) : undefined;
    return { title, words, blanks };
  } catch {
    return null;
  }
}

export function encodeGhostShare(payload: SharedGhostPayload): string {
  const compact = {
    n: payload.name.trim().slice(0, 12) || '好友',
    s: Math.max(0, Math.round(payload.score)),
    d: Math.max(0, Math.round(payload.defeated)),
    r: Math.max(1, Math.round(payload.seed)),
    c: payload.checkpoints.slice(0, 9).map((v) => Math.max(0, Math.round(v))),
  };
  return toBase64Url(JSON.stringify(compact));
}

export function decodeGhostShare(token: string): SharedGhostPayload | null {
  const raw = fromBase64Url(token.trim());
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as { n?: unknown; s?: unknown; d?: unknown; r?: unknown; c?: unknown };
    if (typeof obj.s !== 'number' || typeof obj.r !== 'number') return null;
    const checkpoints = Array.isArray(obj.c)
      ? obj.c.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).slice(0, 9)
      : [];
    return {
      name: typeof obj.n === 'string' && obj.n.trim() ? obj.n.trim().slice(0, 12) : '好友',
      score: Math.max(0, Math.round(obj.s)),
      defeated: typeof obj.d === 'number' ? Math.max(0, Math.round(obj.d)) : 0,
      seed: Math.max(1, Math.round(obj.r)),
      checkpoints,
    };
  } catch {
    return null;
  }
}

/** Estimate challenger's live score at elapsedSec (0..90) by linear interpolation of 10s checkpoints. */
export function ghostScoreAt(ghost: SharedGhostPayload, elapsedSec: number): number {
  const t = Math.max(0, Math.min(90, elapsedSec));
  if (!ghost.checkpoints.length) return Math.round((ghost.score * t) / 90);
  const seg = t / 10;
  const idx = Math.floor(seg);
  const prev = idx === 0 ? 0 : (ghost.checkpoints[Math.min(idx - 1, ghost.checkpoints.length - 1)] ?? 0);
  const next = ghost.checkpoints[Math.min(idx, ghost.checkpoints.length - 1)] ?? ghost.score;
  const frac = seg - idx;
  return Math.round(prev + (next - prev) * frac);
}

export function buildShareUrl(kind: 'dict' | 'ghost' | 's', token: string): string {
  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://playwordguard.com/';
  return `${base}#${kind}=${token}`;
}

export function parseLocationShare():
  | { kind: 'dict'; payload: SharedDictationPayload }
  | { kind: 'ghost'; payload: SharedGhostPayload }
  | { kind: 'short'; id: string }
  | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  if (hash.startsWith('s=')) {
    const id = hash.slice(2).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
    return id.length >= 4 ? { kind: 'short', id } : null;
  }
  if (hash.startsWith('dict=')) {
    const payload = decodeDictationShare(hash.slice(5));
    return payload ? { kind: 'dict', payload } : null;
  }
  if (hash.startsWith('ghost=')) {
    const payload = decodeGhostShare(hash.slice(6));
    return payload ? { kind: 'ghost', payload } : null;
  }
  return null;
}

export function clearLocationShare(): void {
  if (typeof window === 'undefined') return;
  if (
    window.location.hash.startsWith('#dict=') ||
    window.location.hash.startsWith('#ghost=') ||
    window.location.hash.startsWith('#s=')
  ) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}
