import Phaser from 'phaser';
import { fetchJsonFast, warmCacheUrls } from './net';
import { FONT_EMOJI, FONT_EN, PALETTE, textStyle } from './theme';

export const isIconPic = (pic: string): boolean => pic.startsWith('icon:');
export const isTextPic = (pic: string): boolean => pic.startsWith('txt:');
export const isArtPic = (pic: string): boolean => pic.startsWith('art:');

const ICON_COLORS = [0xe05a5a, 0x3a7bd5, 0x7b5ba9, 0xd24a7a, 0x1f8e76, 0xc97b24];

function colorForKey(key: string): number {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ICON_COLORS[h % ICON_COLORS.length];
}

export function hasIconLoaded(_pic: string): boolean {
  return false;
}

const ART_BASE = 'art/';
const ART_SIZE = 256;
const artPromises = new Map<string, Promise<HTMLImageElement>>();

export async function loadArtManifest(
  apply: (files: Record<string, string>, rejected: Set<string>, complete: boolean) => number,
): Promise<number> {
  if (typeof fetch === 'undefined' || location.protocol === 'file:') return 0;
  try {
    let rejectedSet = new Set<string>();
    const [index, reject] = await Promise.all([
      fetchJsonFast<{ files?: Record<string, string>; complete?: boolean }>(
        'art/index.json',
        2500,
        (fresh) => {
          if (fresh?.files) apply(fresh.files, rejectedSet, fresh.complete === true);
        },
      ),
      fetchJsonFast<string[]>('art/reject.json', 2500, (fresh) => {
        rejectedSet = new Set(fresh ?? []);
      }),
    ]);
    rejectedSet = new Set(reject ?? []);
    return index?.files ? apply(index.files, rejectedSet, index.complete === true) : 0;
  } catch {
    return 0;
  }
}

function loadArtImage(file: string): Promise<HTMLImageElement> {
  let p = artPromises.get(file);
  if (!p) {
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(file));
      img.src = ART_BASE + file;
    });
    p.catch(() => artPromises.delete(file));
    artPromises.set(file, p);
  }
  return p;
}

export function prefetchArtPictures(pictures: string[]): void {
  for (const pic of pictures) {
    if (isArtPic(pic)) loadArtImage(pic.slice(4)).catch(() => undefined);
  }
}

export function addPicture(
  scene: Phaser.Scene,
  x: number,
  y: number,
  pic: string,
  size: number,
): Phaser.GameObjects.GameObject {
  if (isArtPic(pic)) {
    const file = pic.slice(4);
    const key = 'art:' + file;
    const scale = (size * 1.2) / ART_SIZE;
    if (scene.textures.exists(key)) {
      return scene.add.image(x, y, key).setScale(scale);
    }
    if (!scene.textures.exists('__art_blank')) {
      const c = document.createElement('canvas');
      c.width = c.height = 2;
      scene.textures.addCanvas('__art_blank', c);
    }
    const placeholder = scene.add.image(x, y, '__art_blank');
    loadArtImage(file)
      .then((img) => {
        if (!scene.textures.exists(key)) scene.textures.addImage(key, img);
        if (placeholder.active) placeholder.setTexture(key).setScale(scale);
      })
      .catch(() => undefined);
    return placeholder;
  }

  if (isTextPic(pic)) {
    const text = pic.slice(4);
    const fontSize = Math.round(size * (text.length <= 2 ? 1 : text.length === 3 ? 0.8 : 0.66));
    return scene.add
      .text(
        x,
        y,
        text,
        textStyle(fontSize, colorForKey(text), FONT_EN, {
          stroke: '#ffffff',
          strokeThickness: Math.max(3, fontSize / 8),
        }),
      )
      .setOrigin(0.5);
  }

  return scene.add
    .text(x, y, pic, textStyle(size, PALETTE.ink, FONT_EMOJI, { padding: { x: 4, y: 8 } }))
    .setOrigin(0.5);
}

export function warmArtFiles(files: string[]): void {
  warmCacheUrls(files.map((f) => ART_BASE + f));
}
