import Phaser from 'phaser';
import {
  availableCastleStars,
  buildingDef,
  buildingLevel,
  CASTLE_BUILDINGS,
  nextUpgradeCost,
  totalEarnedCastleStars,
  upgradeBuilding,
  type CastleBuildingId,
} from '../../core/castle-builder';
import {
  activeCastleSkin,
  CASTLE_SKINS,
  isCastleSkinUnlocked,
} from '../../core/castle-skins';
import {
  canAdoptSecondPet,
  castleTier,
  PET_KINDS,
  petState,
  rankForXp,
  secondPetState,
} from '../../core/rewards';
import { track } from '../analytics';
import { ctx } from '../context';
import {
  drawBackdrop,
  drawBoard,
  FONT_EN,
  isPortrait,
  isTeenSkin,
  PALETTE,
  setupCamera,
  textStyle,
  viewH,
  viewW,
} from '../theme';
import { makeCastle } from '../ui/castle';
import { PetView } from '../ui/pet';
import { makeButton } from '../ui/widgets';

export class CastleScene extends Phaser.Scene {
  private selected: CastleBuildingId = 'keep';
  private stageLayer!: Phaser.GameObjects.Container;
  private inspectorLayer!: Phaser.GameObjects.Container;
  private starBadgeText!: Phaser.GameObjects.Text;

  constructor() {
    super('castle');
  }

  create(): void {
    setupCamera(this);
    drawBackdrop(this);
    ctx().platform.music.setMood('calm');

    const W = viewW(this);
    const portrait = isPortrait(this);

    makeButton(this, 68, 44, 108, 46, '返回', () => this.scene.start('menu'), {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 20,
    });
    makeButton(this, portrait ? 186 : 194, 44, 114, 44, '🎨 换皮肤', () => this.showSkinPicker(), {
      fill: 0xfde68a,
      textColor: PALETTE.ink,
      fontSize: 17,
    });

    this.add
      .text(W / 2, 42, '🏰 我的守卫城堡', textStyle(portrait ? 30 : 34, isTeenSkin() ? 0xf1f5f9 : PALETTE.ink))
      .setOrigin(0.5);

    const badgeBg = this.add.graphics();
    badgeBg.fillStyle(PALETTE.ink, 1);
    badgeBg.fillRoundedRect(W - 210, 21, 190, 44, 16);
    badgeBg.fillStyle(PALETTE.sun, 1);
    badgeBg.fillRoundedRect(W - 207, 24, 184, 38, 13);
    this.starBadgeText = this.add
      .text(W - 115, 43, '', textStyle(20, PALETTE.ink, FONT_EN))
      .setOrigin(0.5);

    this.stageLayer = this.add.container(0, 0);
    this.inspectorLayer = this.add.container(0, 0).setDepth(30);

    this.renderAll();
  }

  private renderAll(): void {
    const engine = ctx().engine;
    const avail = availableCastleStars(engine);
    const total = totalEarnedCastleStars(engine);
    this.starBadgeText.setText(`⭐ ${avail} 星 (共${total})`);
    this.renderCourtyard();
    this.renderInspector();
  }

  private renderCourtyard(): void {
    this.stageLayer.removeAll(true);
    const engine = ctx().engine;
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);

    const groundY = portrait ? H * 0.45 : H * 0.47;
    const skin = activeCastleSkin(engine);
    // 城堡庭院山坡与石板路（随图鉴主题皮肤变色！）
    const g = this.add.graphics();
    g.fillStyle(isTeenSkin() && skin.id === 'classic' ? 0x1e293b : skin.hillA, 1);
    g.fillEllipse(W / 2, groundY + 110, W * 1.15, portrait ? 380 : 280);
    g.fillStyle(isTeenSkin() && skin.id === 'classic' ? 0x334155 : skin.hillB, 1);
    g.fillEllipse(W / 2, groundY + 75, W * 0.88, portrait ? 240 : 185);
    // 庭院中央石板路
    g.fillStyle(skin.pathFill, 0.92);
    g.fillEllipse(W / 2, groundY + 40, portrait ? 380 : 480, portrait ? 130 : 100);
    g.lineStyle(3, skin.pathStroke, 0.9);
    g.strokeEllipse(W / 2, groundY + 40, portrait ? 380 : 480, portrait ? 130 : 100);
    this.stageLayer.add(g);

    const slots: { id: CastleBuildingId; x: number; y: number }[] = portrait
      ? [
          { id: 'keep', x: W * 0.5, y: groundY - 62 },
          { id: 'frost', x: W * 0.2, y: groundY - 12 },
          { id: 'beacon', x: W * 0.8, y: groundY - 12 },
          { id: 'crystal', x: W * 0.26, y: groundY + 112 },
          { id: 'garden', x: W * 0.74, y: groundY + 112 },
        ]
      : [
          { id: 'keep', x: W * 0.5, y: groundY - 46 },
          { id: 'frost', x: W * 0.22, y: groundY - 18 },
          { id: 'beacon', x: W * 0.78, y: groundY - 18 },
          { id: 'crystal', x: W * 0.31, y: groundY + 74 },
          { id: 'garden', x: W * 0.69, y: groundY + 74 },
        ];

    for (const s of slots) {
      const def = buildingDef(s.id);
      const lv = buildingLevel(engine, s.id);
      const active = this.selected === s.id;
      const c = this.add.container(s.x, s.y);

      // 选中光环
      if (active) {
        const ring = this.add.graphics();
        ring.lineStyle(5, PALETTE.sun, 1);
        ring.strokeEllipse(0, 34, 150, 56);
        ring.fillStyle(PALETTE.sun, 0.22);
        ring.fillEllipse(0, 34, 146, 52);
        c.add(ring);
        this.tweens.add({ targets: ring, alpha: 0.45, duration: 520, yoyo: true, repeat: -1 });
      }

      if (s.id === 'keep') {
        const visualTier = Math.min(4, Math.max(castleTier(rankForXp(engine.xp).index), lv - 1));
        c.add(makeCastle(this, 0, -18, portrait ? 0.92 : 0.84, visualTier));
      } else {
        this.drawBuildingArt(c, s.id, lv);
      }

      // 名称与等级铭牌
      const tagW = 148;
      const tagG = this.add.graphics();
      tagG.fillStyle(PALETTE.ink, 1);
      tagG.fillRoundedRect(-tagW / 2 - 2, 46, tagW + 4, 30, 12);
      tagG.fillStyle(active ? PALETTE.carrot : lv > 0 ? PALETTE.white : 0xe5dcc9, 1);
      tagG.fillRoundedRect(-tagW / 2, 48, tagW, 26, 10);
      c.add(tagG);
      const label = lv > 0 ? `${def.emoji} ${def.name} Lv.${lv}` : `${def.emoji} ${def.name} (未建)`;
      const t = this.add.text(0, 61, label, textStyle(14, active ? PALETTE.white : PALETTE.ink)).setOrigin(0.5);
      if (t.width > tagW - 10) t.setScale((tagW - 10) / t.width);
      c.add(t);

      // 可升级红点/星标提醒
      const cost = nextUpgradeCost(engine, s.id);
      if (cost !== null && availableCastleStars(engine) >= cost) {
        const dot = this.add.circle(tagW / 2 - 4, 48, 10, PALETTE.good).setStrokeStyle(2, PALETTE.white);
        c.add(dot);
        this.tweens.add({ targets: dot, scale: 1.25, duration: 480, yoyo: true, repeat: -1 });
      }

      c.setSize(160, 150).setInteractive({ useHandCursor: true });
      c.on('pointerup', () => {
        ctx().platform.sfx.play('tap');
        this.selected = s.id;
        this.renderAll();
      });
      this.stageLayer.add(c);
    }
  }

  private drawBuildingArt(c: Phaser.GameObjects.Container, id: CastleBuildingId, lv: number): void {
    const g = this.add.graphics();
    if (lv <= 0) {
      // 施工蓝图地基
      g.fillStyle(0xd9cdb0, 0.85);
      g.fillEllipse(0, 26, 98, 36);
      g.lineStyle(3, 0x8d7b60, 0.9);
      g.strokeEllipse(0, 26, 98, 36);
      g.lineStyle(3, 0x8d7b60, 1);
      g.strokeRoundedRect(-28, -22, 56, 48, 8);
      c.add(g);
      c.add(this.add.text(0, 2, '🔨', textStyle(30)).setOrigin(0.5));
      return;
    }

    if (id === 'frost') {
      // 冰霜魔法塔
      const h = 58 + lv * 12;
      g.fillStyle(PALETTE.ink, 1);
      g.fillRoundedRect(-24, 34 - h, 48, h, 8);
      g.fillStyle(0x93c5fd, 1);
      g.fillRoundedRect(-20, 38 - h, 40, h - 6, 6);
      g.fillStyle(PALETTE.ink, 1);
      g.fillTriangle(-32, 38 - h, 32, 38 - h, 0, -h + 4);
      g.fillStyle(0x38bdf8, 1);
      g.fillTriangle(-26, 36 - h, 26, 36 - h, 0, -h + 10);
      c.add(g);
      const crystal = this.add.star(0, -h - 6, 6, 6, 14 + lv * 2, 0xe0f2fe).setStrokeStyle(2, 0x0284c7);
      c.add(crystal);
      this.tweens.add({ targets: crystal, y: crystal.y - 7, angle: 180, duration: 1200, yoyo: true, repeat: -1 });
    } else if (id === 'beacon') {
      // 驱雾圣光灯塔
      const h = 62 + lv * 10;
      g.fillStyle(PALETTE.ink, 1);
      g.fillRoundedRect(-22, 34 - h, 44, h, 8);
      g.fillStyle(0xfef3c7, 1);
      g.fillRoundedRect(-18, 38 - h, 36, h - 6, 6);
      g.fillStyle(0xf59e0b, 1);
      g.fillRect(-18, 38 - h + 16, 36, 12);
      g.fillStyle(0xfde047, 0.35);
      g.fillTriangle(0, 28 - h, -58, 10 - h, 58, 10 - h);
      c.add(g);
      const lamp = this.add.circle(0, 26 - h, 13 + lv * 2, 0xfef08a).setStrokeStyle(3, 0xd97706);
      c.add(lamp);
      this.tweens.add({ targets: lamp, scale: 1.18, alpha: 0.75, duration: 700, yoyo: true, repeat: -1 });
    } else if (id === 'crystal') {
      // 共鸣水晶阵
      g.fillStyle(0x7c3aed, 0.25);
      g.fillEllipse(0, 28, 108, 38);
      g.lineStyle(3, 0xa855f7, 0.9);
      g.strokeEllipse(0, 28, 108, 38);
      c.add(g);
      const gem = this.add.graphics();
      const s = 18 + lv * 5;
      gem.fillStyle(PALETTE.ink, 1);
      gem.beginPath();
      gem.moveTo(0, -s - 6);
      gem.lineTo(s * 0.75, 0);
      gem.lineTo(0, s + 4);
      gem.lineTo(-s * 0.75, 0);
      gem.closePath();
      gem.fillPath();
      gem.fillStyle(0xc084fc, 1);
      gem.beginPath();
      gem.moveTo(0, -s - 2);
      gem.lineTo(s * 0.62, 0);
      gem.lineTo(0, s);
      gem.lineTo(-s * 0.62, 0);
      gem.closePath();
      gem.fillPath();
      gem.setPosition(0, -10);
      c.add(gem);
      this.tweens.add({ targets: gem, y: -22, duration: 950, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else if (id === 'garden') {
      // 伙伴星光花园 + 宠物实景
      g.fillStyle(0x4ade80, 0.9);
      g.fillEllipse(0, 26, 114, 42);
      g.lineStyle(3, 0x16a34a, 1);
      g.strokeEllipse(0, 26, 114, 42);
      const colors = [0xf472b6, 0xfbbf24, 0x60a5fa, 0xfb7185];
      for (let i = 0; i < 3 + lv * 2; i++) {
        const a = (i / (3 + lv * 2)) * Math.PI * 2;
        g.fillStyle(colors[i % colors.length], 1);
        g.fillCircle(Math.cos(a) * 38, 22 + Math.sin(a) * 12, 6);
      }
      c.add(g);
      const pet = petState(ctx().engine);
      const sub = secondPetState(ctx().engine);
      if (pet && sub) {
        c.add(new PetView(this, -24, 18, pet.kind, pet.stage, 0.48, { outfit: pet.outfit }));
        c.add(new PetView(this, 26, 20, sub.kind, sub.stage, 0.44, { outfit: sub.outfit }));
      } else if (pet) {
        c.add(new PetView(this, 0, 18, pet.kind, pet.stage, 0.56, { outfit: pet.outfit }));
      } else {
        c.add(this.add.text(0, 0, '🌸', textStyle(34)).setOrigin(0.5));
      }
    }
  }

  private renderInspector(): void {
    this.inspectorLayer.removeAll(true);
    const engine = ctx().engine;
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    const def = buildingDef(this.selected);
    const lv = buildingLevel(engine, this.selected);
    const cost = nextUpgradeCost(engine, this.selected);
    const avail = availableCastleStars(engine);
    const canAfford = cost !== null && avail >= cost;

    const pw = Math.min(W - 32, portrait ? 660 : 880);
    const ph = portrait ? 270 : 184;
    const x0 = W / 2 - pw / 2;
    const y0 = H - ph - 18;

    const bg = this.add.graphics();
    drawBoard(bg, x0, y0, pw, ph, 24);
    this.inspectorLayer.add(bg);

    // 快速切换标签条
    const tabW = (pw - 40 - (CASTLE_BUILDINGS.length - 1) * 8) / CASTLE_BUILDINGS.length;
    CASTLE_BUILDINGS.forEach((b, i) => {
      const tx = x0 + 20 + i * (tabW + 8) + tabW / 2;
      const isSel = b.id === this.selected;
      this.inspectorLayer.add(
        makeButton(
          this,
          tx,
          y0 + 30,
          tabW,
          38,
          `${b.emoji}${portrait ? '' : ' ' + b.name.slice(0, 4)}`,
          () => {
            this.selected = b.id;
            this.renderAll();
          },
          {
            fill: isSel ? PALETTE.carrot : 0xf4ecda,
            textColor: isSel ? PALETTE.white : PALETTE.ink,
            fontSize: portrait ? 18 : 16,
            radius: 12,
          },
        ),
      );
    });

    const infoX = x0 + 28;
    const infoY = y0 + 76;
    this.inspectorLayer.add(
      this.add.text(infoX, infoY, `${def.emoji} ${def.name}  Lv.${lv}/${def.maxLevel}`, textStyle(26, PALETTE.ink)).setOrigin(0, 0.5),
    );
    this.inspectorLayer.add(
      this.add
        .text(infoX, infoY + 34, def.desc, textStyle(16, PALETTE.inkSoft, undefined, { wordWrap: { width: pw - (portrait ? 56 : 290) } }))
        .setOrigin(0, 0.5),
    );
    this.inspectorLayer.add(
      this.add
        .text(infoX, infoY + (portrait ? 74 : 68), `当前效果：${def.effectText(lv)}`, textStyle(18, PALETTE.good))
        .setOrigin(0, 0.5),
    );
    if (cost !== null) {
      this.inspectorLayer.add(
        this.add
          .text(infoX, infoY + (portrait ? 104 : 94), `下一级：${def.effectText(lv + 1)}`, textStyle(16, PALETTE.carrotDark))
          .setOrigin(0, 0.5),
      );
    }

    const btnX = portrait ? W / 2 : x0 + pw - 134;
    const btnY = portrait ? y0 + ph - 38 : y0 + ph / 2 + 22;
    const btnLabel =
      cost === null
        ? '✨ 已满级'
        : lv === 0
          ? `🔨 建造 (⭐${cost})`
          : `⬆️ 升级 (⭐${cost})`;

    if (this.selected === 'garden' && canAdoptSecondPet(engine)) {
      this.inspectorLayer.add(
        makeButton(
          this,
          portrait ? W / 2 : x0 + pw - 362,
          btnY,
          portrait ? 240 : 200,
          46,
          '🥚 领养助战二宠',
          () => this.showAdoptSecondPet(),
          { fill: PALETTE.sun, textColor: PALETTE.ink, fontSize: 18 },
        ),
      );
    }

    this.inspectorLayer.add(
      makeButton(
        this,
        btnX,
        portrait && this.selected === 'garden' && canAdoptSecondPet(engine) ? btnY - 56 : btnY,
        portrait ? 260 : 210,
        56,
        btnLabel,
        () => {
          const res = upgradeBuilding(engine, this.selected);
          if (!res.ok) return;
          ctx().save();
          ctx().platform.sfx.play('record');
          ctx().platform.haptic([20, 20, 40]);
          track('castle_upgrade', { building: this.selected, level: res.newLevel });
          const pop = this.add
            .text(W / 2, H * 0.4, `🎉 ${def.name} 升到 Lv.${res.newLevel}！`, textStyle(34, PALETTE.carrotDark, undefined, { stroke: '#ffffff', strokeThickness: 9 }))
            .setOrigin(0.5)
            .setDepth(120);
          this.tweens.add({ targets: pop, y: pop.y - 54, alpha: 0, duration: 950, onComplete: () => pop.destroy() });
          this.renderAll();
        },
        {
          fill: cost === null ? 0xd9cdb0 : canAfford ? PALETTE.good : 0xe5dcc9,
          textColor: canAfford ? PALETTE.white : PALETTE.inkSoft,
          fontSize: 21,
          disabled: !canAfford,
        },
      ),
    );
  }

  private showSkinPicker(): void {
    const engine = ctx().engine;
    const cur = activeCastleSkin(engine);
    const W = viewW(this);
    const H = viewH(this);
    const layer = this.add.container(0, 0).setDepth(200);
    layer.add(this.add.rectangle(W / 2, H / 2, W, H, 0, 0.45).setInteractive());
    const pw = Math.min(W - 28, 560);
    const ph = 460;
    const x0 = W / 2 - pw / 2;
    const y0 = H / 2 - ph / 2;
    const bg = this.add.graphics();
    drawBoard(bg, x0, y0, pw, ph, 24);
    layer.add(bg);
    layer.add(this.add.text(W / 2, y0 + 40, '🎨 图鉴主题城堡皮肤', textStyle(28, PALETTE.ink)).setOrigin(0.5));
    layer.add(
      this.add.text(W / 2, y0 + 74, '点亮对应图鉴主题分册即可免费解锁限定城堡装扮！', textStyle(15, PALETTE.inkSoft)).setOrigin(0.5),
    );

    CASTLE_SKINS.forEach((skin, idx) => {
      const unlocked = isCastleSkinUnlocked(engine, skin);
      const active = cur.id === skin.id;
      const ry = y0 + 124 + idx * 56;
      layer.add(
        makeButton(
          this,
          W / 2,
          ry,
          pw - 44,
          48,
          `${skin.emoji} ${skin.name} · ${active ? '✓ 使用中' : unlocked ? '点击切换' : skin.unlockDesc}`,
          () => {
            if (!unlocked) return;
            engine.data.castleSkin = skin.id;
            ctx().save();
            ctx().platform.sfx.play('win');
            layer.destroy();
            this.renderAll();
          },
          {
            fill: active ? PALETTE.carrot : unlocked ? PALETTE.white : 0xe5dcc9,
            textColor: active ? PALETTE.white : unlocked ? PALETTE.ink : PALETTE.inkSoft,
            fontSize: 17,
            disabled: !unlocked,
          },
        ),
      );
    });

    layer.add(makeButton(this, W / 2, y0 + ph - 36, 140, 46, '关闭', () => layer.destroy(), { fill: PALETTE.carrot, fontSize: 20 }));
  }

  private showAdoptSecondPet(): void {
    const engine = ctx().engine;
    const mainKind = engine.data.pet?.kind ?? 0;
    const W = viewW(this);
    const H = viewH(this);
    const layer = this.add.container(0, 0).setDepth(210);
    layer.add(this.add.rectangle(W / 2, H / 2, W, H, 0, 0.48).setInteractive());
    const pw = Math.min(W - 28, 560);
    const ph = 360;
    const x0 = W / 2 - pw / 2;
    const y0 = H / 2 - ph / 2;
    const bg = this.add.graphics();
    drawBoard(bg, x0, y0, pw, ph, 24);
    layer.add(bg);
    layer.add(this.add.text(W / 2, y0 + 42, '🥚 领养第 2 只助战小伙伴', textStyle(28, PALETTE.ink)).setOrigin(0.5));
    layer.add(
      this.add.text(W / 2, y0 + 78, '双宠并肩出战，同时享受两只小伙伴的专属本领！', textStyle(16, PALETTE.inkSoft)).setOrigin(0.5),
    );
    const perks = ['助战：放技能 1.5× 得分狂热', '助战：开局自带 +1 护盾', '助战：冰冻 +1s & 拼写 +1 机会'];
    const choices = [0, 1, 2].filter((k) => k !== mainKind);
    choices.forEach((kind, idx) => {
      const cx = W / 2 + (idx === 0 ? -125 : 125);
      const cy = y0 + 188;
      layer.add(new PetView(this, cx, cy, kind, 1, 0.85));
      layer.add(this.add.text(cx, cy + 24, PET_KINDS[kind].name, textStyle(20, PALETTE.ink)).setOrigin(0.5));
      layer.add(this.add.text(cx, cy + 48, perks[kind], textStyle(13, PALETTE.carrotDark)).setOrigin(0.5));
      layer.add(
        makeButton(
          this,
          cx,
          cy + 86,
          170,
          44,
          '邀它助战！',
          () => {
            engine.data.secondPet = { kind, at: ctx().platform.now() };
            ctx().save();
            ctx().platform.sfx.play('record');
            track('second_pet_adopt', { kind });
            layer.destroy();
            this.renderAll();
          },
          { fill: PALETTE.good, fontSize: 18 },
        ),
      );
    });
    layer.add(makeButton(this, W / 2, y0 + ph - 32, 130, 42, '再想想', () => layer.destroy(), { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 18 }));
  }
}
