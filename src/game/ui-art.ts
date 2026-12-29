import Phaser from 'phaser';
import { fetchJsonFast } from './net';

const UI_ART_BASE = 'art/ui/';
let gameRef: Phaser.Game | undefined;
const loadedImages = new Map<string, HTMLImageElement>();
const uiArtFiles = new Map<string, string>();

export function uiArtKey(name: string): string | null {
  const key = 'ui:' + name;
  return gameRef?.textures.exists(key) ? key : null;
}

export function uiArtUrl(name: string): string | null {
  const file = uiArtFiles.get(name);
  return file ? UI_ART_BASE + file : null;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(url));
    img.src = url;
  });
}

function registerTexture(name: string): void {
  const img = loadedImages.get(name);
  if (gameRef && img) {
    try {
      if (!gameRef.textures.exists('ui:' + name)) {
        gameRef.textures.addImage('ui:' + name, img);
      }
    } catch {
      // ignore
    }
  }
}

export interface PreloadUiArtOptions {
  timeoutMs?: number;
  priority?: string[];
  onManifestReady?: () => void;
}

const DEFAULT_PRIORITY = [
  'icon-castle',
  'icon-map',
  'icon-shield',
  'icon-book',
  'icon-star',
  'icon-camera',
  'icon-worksheet',
  'icon-headphones',
  'icon-swords',
  'icon-radar',
];

async function loadEntriesBatch(entries: [string, string][], concurrency = 4): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, entries.length) }, async () => {
    while (cursor < entries.length) {
      const [name, file] = entries[cursor++];
      if (name === 'app-icon' || loadedImages.has(name)) continue;
      try {
        loadedImages.set(name, await loadImage(UI_ART_BASE + file));
        registerTexture(name);
      } catch {
        // ignore
      }
    }
  });
  await Promise.all(workers);
}

export async function preloadUiArt(opts: number | PreloadUiArtOptions = {}): Promise<number> {
  if (location.protocol === 'file:') return 0;
  const options: PreloadUiArtOptions = typeof opts === 'number' ? { timeoutMs: opts } : opts;
  const timeoutMs = options.timeoutMs ?? 1200;
  const prioritySet = new Set([...DEFAULT_PRIORITY, ...(options.priority ?? [])]);

  const task = (async () => {
    const manifest = await fetchJsonFast<{ files?: Record<string, string> }>(
      UI_ART_BASE + 'index.json',
      1500,
      (fresh) => {
        if (fresh?.files) {
          for (const [name, file] of Object.entries(fresh.files)) uiArtFiles.set(name, file);
          options.onManifestReady?.();
        }
      },
    );
    const files = manifest?.files ?? {};
    for (const [name, file] of Object.entries(files)) uiArtFiles.set(name, file);
    options.onManifestReady?.();

    const allEntries = Object.entries(files).filter(([name]) => name !== 'app-icon');
    const priorityEntries = allEntries.filter(([name]) => prioritySet.has(name));
    const restEntries = allEntries.filter(([name]) => !prioritySet.has(name));

    // 首屏仅并发加载最核心的导航图标与当前城堡/宠物，其余 35+ 张大图延迟空闲分批拉取，不抢占首屏 5G 带宽
    await loadEntriesBatch(priorityEntries, 4);
    if (restEntries.length > 0) {
      const runRest = () => void loadEntriesBatch(restEntries, 3);
      const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void })
        .requestIdleCallback;
      if (ric) ric(runRest, { timeout: 2500 });
      else window.setTimeout(runRest, 1800);
    }
  })().catch(() => undefined);

  await Promise.race([task, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
  return loadedImages.size;
}

export function bindUiArtGame(game: Phaser.Game): void {
  gameRef = game;
  const sync = () => loadedImages.forEach((_, name) => registerTexture(name));
  sync();
  game.events.once('ready', sync);
}
