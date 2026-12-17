import type { LearningEngine } from './learning/engine';
import { collectionCounts, defenseTowers } from './rewards';

export type CastleBuildingId = 'keep' | 'frost' | 'beacon' | 'crystal' | 'garden';

export interface CastleBuildingDef {
  id: CastleBuildingId;
  name: string;
  emoji: string;
  baseLevel: number;
  maxLevel: number;
  costs: readonly number[];
  desc: string;
  effectText: (level: number) => string;
}

export const CASTLE_BUILDINGS: readonly CastleBuildingDef[] = [
  {
    id: 'keep',
    name: '主城塔楼',
    emoji: '🏰',
    baseLevel: 1,
    maxLevel: 5,
    costs: [0, 4, 8, 14, 22],
    desc: '城堡的心脏！升级让主城更气派并提高每局经验收益',
    effectText: (lv) => (lv <= 1 ? '基础主城（升级享额外经验加成）' : `通关经验额外 +${(lv - 1) * 8}%`),
  },
  {
    id: 'frost',
    name: '冰霜魔法塔',
    emoji: '❄️',
    baseLevel: 0,
    maxLevel: 3,
    costs: [3, 6, 12],
    desc: '散发寒霜气息，让所有进攻小怪步伐变慢',
    effectText: (lv) => (lv <= 0 ? '未建造（建好后减速小怪 8%）' : `全场小怪减速 ${6 + lv * 3}%`),
  },
  {
    id: 'beacon',
    name: '驱雾圣光塔',
    emoji: '💡',
    baseLevel: 0,
    maxLevel: 3,
    costs: [4, 8, 14],
    desc: '驱散 Boss 冰雾，并在一次答对时赐予圣光加分',
    effectText: (lv) => (lv <= 0 ? '未建造（建好后自动驱雾并加分）' : `自动驱散冰雾 + 每次精准答对 +${lv * 10} 分`),
  },
  {
    id: 'crystal',
    name: '共鸣水晶阵',
    emoji: '💎',
    baseLevel: 0,
    maxLevel: 3,
    costs: [5, 10, 16],
    desc: '放大连击共鸣威力，并更快充能大招',
    effectText: (lv) => (lv <= 0 ? '未建造（建好后强化连击与技能充能）' : `连击加分 +${lv * 15}% · 每5连额外充能`),
  },
  {
    id: 'garden',
    name: '伙伴星光园',
    emoji: '🌸',
    baseLevel: 0,
    maxLevel: 3,
    costs: [3, 7, 12],
    desc: '小伙伴的秘密花园，提升开局护盾与初始能量',
    effectText: (lv) =>
      lv <= 0
        ? '未建造（建好后开局送能量或护盾）'
        : lv === 1
          ? '开局自带 +1 技能能量'
          : lv === 2
            ? '开局自带 +1 技能能量 & +1 护盾'
            : '开局自带 +2 技能能量 & +1 护盾',
  },
];

export function buildingDef(id: CastleBuildingId): CastleBuildingDef {
  return CASTLE_BUILDINGS.find((b) => b.id === id)!;
}

export function buildingLevel(engine: LearningEngine, id: CastleBuildingId): number {
  const def = buildingDef(id);
  const raw = engine.data.castle?.[id];
  return Math.min(def.maxLevel, Math.max(def.baseLevel, typeof raw === 'number' ? raw : def.baseLevel));
}

/** 玩家累计获得的城堡建造星：关卡总星数 + 金卡×2 + 通关局数 + 初始赠送 5 颗启动星 */
export function totalEarnedCastleStars(engine: LearningEngine): number {
  let levelStars = 0;
  for (const lp of Object.values(engine.data.levels)) {
    levelStars += lp.stars;
  }
  const { gold } = collectionCounts(engine);
  const wins = (engine.data.sessions ?? []).filter((s) => s.result === 'win').length;
  return 5 + levelStars + gold * 2 + Math.floor(wins / 2);
}

export function spentCastleStars(engine: LearningEngine): number {
  let spent = 0;
  for (const def of CASTLE_BUILDINGS) {
    const lv = buildingLevel(engine, def.id);
    for (let k = def.baseLevel; k < lv; k++) {
      spent += def.costs[k] ?? 0;
    }
  }
  return spent;
}

export function availableCastleStars(engine: LearningEngine): number {
  return Math.max(0, totalEarnedCastleStars(engine) - spentCastleStars(engine));
}

export function nextUpgradeCost(engine: LearningEngine, id: CastleBuildingId): number | null {
  const def = buildingDef(id);
  const lv = buildingLevel(engine, id);
  if (lv >= def.maxLevel) return null;
  return def.costs[lv] ?? null;
}

export function upgradeBuilding(
  engine: LearningEngine,
  id: CastleBuildingId,
): { ok: boolean; newLevel: number; cost: number } {
  const lv = buildingLevel(engine, id);
  const cost = nextUpgradeCost(engine, id);
  if (cost === null) return { ok: false, newLevel: lv, cost: 0 };
  if (availableCastleStars(engine) < cost) return { ok: false, newLevel: lv, cost };
  engine.data.castle = { ...(engine.data.castle ?? {}), [id]: lv + 1 };
  return { ok: true, newLevel: lv + 1, cost };
}

export interface CastlePassives {
  frost: boolean;
  beacon: boolean;
  crystal: boolean;
  extraShield: number;
  extraEnergy: number;
  xpBonusMult: number;
}

/** 综合金卡防御工事与可视化城堡建设等级，生成战斗生效被动 */
export function castlePassives(engine: LearningEngine): CastlePassives {
  const legacy = defenseTowers(engine);
  const keepLv = buildingLevel(engine, 'keep');
  const frostLv = buildingLevel(engine, 'frost');
  const beaconLv = buildingLevel(engine, 'beacon');
  const crystalLv = buildingLevel(engine, 'crystal');
  const gardenLv = buildingLevel(engine, 'garden');

  return {
    frost: legacy.frost || frostLv >= 1,
    beacon: legacy.beacon || beaconLv >= 1,
    crystal: legacy.crystal || crystalLv >= 1,
    extraShield: gardenLv >= 2 ? 1 : 0,
    extraEnergy: gardenLv >= 3 ? 2 : gardenLv >= 1 ? 1 : 0,
    xpBonusMult: 1 + (keepLv - 1) * 0.08,
  };
}
