import { BOOK_ENTRIES, type AlbumThemeId } from './content/themes';
import type { LearningEngine } from './learning/engine';
import { collectionCounts, wordCardState } from './rewards';

export interface CastleSkinDef {
  id: string;
  name: string;
  emoji: string;
  hillA: number;
  hillB: number;
  pathFill: number;
  pathStroke: number;
  unlockDesc: string;
  themeReq?: { theme: AlbumThemeId; need: number };
  goldReq?: number;
}

export const CASTLE_SKINS: readonly CastleSkinDef[] = [
  {
    id: 'classic',
    name: '晨光草坪',
    emoji: '🌿',
    hillA: 0x7bc96f,
    hillB: 0x99db7d,
    pathFill: 0xe8dcc4,
    pathStroke: 0xcab998,
    unlockDesc: '默认拥有',
  },
  {
    id: 'forest',
    name: '森林树屋',
    emoji: '🌲',
    hillA: 0x2d6a4f,
    hillB: 0x40916c,
    pathFill: 0xd8b48a,
    pathStroke: 0x9c6644,
    unlockDesc: '「动物世界」图鉴点亮 15 词解锁',
    themeReq: { theme: 'animals', need: 15 },
  },
  {
    id: 'candy',
    name: '糖果城堡',
    emoji: '🍬',
    hillA: 0xf9a8d4,
    hillB: 0xfbcfe8,
    pathFill: 0xfef3c7,
    pathStroke: 0xf472b6,
    unlockDesc: '「美食餐桌」图鉴点亮 15 词解锁',
    themeReq: { theme: 'food', need: 15 },
  },
  {
    id: 'ocean',
    name: '蔚蓝海堡',
    emoji: '🌊',
    hillA: 0x38bdf8,
    hillB: 0x7dd3fc,
    pathFill: 0xfef9c3,
    pathStroke: 0x0284c7,
    unlockDesc: '「自然天气」图鉴点亮 15 词解锁',
    themeReq: { theme: 'nature', need: 15 },
  },
  {
    id: 'starlight',
    name: '星空学院',
    emoji: '🚀',
    hillA: 0x1e1b4b,
    hillB: 0x312e81,
    pathFill: 0x4c1d95,
    pathStroke: 0xa78bfa,
    unlockDesc: '图鉴金卡满 20 张解锁',
    goldReq: 20,
  },
];

export function themeLitCounts(engine: LearningEngine): Record<AlbumThemeId, number> {
  const counts: Record<AlbumThemeId, number> = {
    animals: 0,
    food: 0,
    nature: 0,
    body: 0,
    family: 0,
    home: 0,
    school: 0,
    travel: 0,
    sport: 0,
    basics: 0,
  };
  for (const entry of BOOK_ENTRIES) {
    if (wordCardState(engine, entry.w.id) !== 'none') {
      counts[entry.theme] += 1;
    }
  }
  return counts;
}

export function isCastleSkinUnlocked(engine: LearningEngine, skin: CastleSkinDef): boolean {
  if (!skin.themeReq && !skin.goldReq) return true;
  if (skin.goldReq && collectionCounts(engine).gold >= skin.goldReq) return true;
  if (skin.themeReq) {
    const counts = themeLitCounts(engine);
    return counts[skin.themeReq.theme] >= skin.themeReq.need;
  }
  return false;
}

export function activeCastleSkin(engine: LearningEngine): CastleSkinDef {
  const id = engine.data.castleSkin;
  const found = CASTLE_SKINS.find((s) => s.id === id);
  if (found && isCastleSkinUnlocked(engine, found)) return found;
  return CASTLE_SKINS[0];
}
