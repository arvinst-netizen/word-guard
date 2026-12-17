import Phaser from 'phaser';
import { buildMatchPool, SpeedMatchSession } from '../../core/modes/speed-match';
import { syncStreakFreeze } from '../../core/rewards';
import { createRng } from '../../core/rng';
import { track } from '../analytics';
import { ctx } from '../context';
import {
  drawBackdrop,
  drawBoard,
  FONT_EN,
  FONT_PLAIN,
  hex,
  isPortrait,
  isTeenSkin,
  PALETTE,
  setupCamera,
  textStyle,
  viewH,
  viewW,
} from '../theme';
import { makeButton, makePicture } from '../ui/widgets';

export class SpeedMatchScene extends Phaser.Scene {
  private session!: SpeedMatchSession;
  private selectedLeft: string | null = null;
  private selectedRight: string | null = null;
  private boardLayer!: Phaser.GameObjects.Container;
  private timerText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private leftCards = new Map<string, Phaser.GameObjects.Container>();
  private rightCards = new Map<string, Phaser.GameObjects.Container>();
  private finished = false;
  private startedAt = 0;

  constructor() {
    super('speed-match');
  }

  create(): void {
    setupCamera(this);
    drawBackdrop(this);
    ctx().platform.music.setMood('battle');

    const engine = ctx().engine;
    this.startedAt = ctx().platform.now();
    this.finished = false;
    this.selectedLeft = null;
    this.selectedRight = null;
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    this.session = new SpeedMatchSession(buildMatchPool(engine), createRng(seed));

    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);

    // 顶栏
    makeButton(this, 68, 44, 108, 44, '返回', () => this.scene.start('menu'), {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 19,
    });

    this.add
      .text(W / 2, 34, '⚡ 60秒极速配对', textStyle(portrait ? 30 : 32, isTeenSkin() ? 0xf1f5f9 : PALETTE.ink))
      .setOrigin(0.5);

    this.timerText = this.add
      .text(W - 30, 34, '⏱ 60s', textStyle(28, PALETTE.carrotDark, FONT_EN))
      .setOrigin(1, 0.5);

    // 状态条
    const subY = portrait ? 86 : 82;
    this.scoreText = this.add
      .text(W / 2 - 120, subY, '0 分', textStyle(26, isTeenSkin() ? 0xfbbf24 : PALETTE.carrotDark, FONT_EN))
      .setOrigin(0.5);
    this.comboText = this.add
      .text(W / 2 + 110, subY, '配对 0 对', textStyle(22, isTeenSkin() ? 0x93c5fd : PALETTE.inkSoft))
      .setOrigin(0.5);

    // 提示语
    this.add
      .text(
        W / 2,
        subY + 34,
        '左右各点一个配对英文和中文；每清满 5 对奖励 +3秒 与 +100 分！',
        textStyle(portrait ? 16 : 18, isTeenSkin() ? 0xcbd5e1 : PALETTE.inkSoft),
      )
      .setOrigin(0.5);

    // 主板区域
    const bw = Math.min(W - 32, portrait ? 660 : 880);
    const bh = H - (subY + 84);
    const bx = W / 2 - bw / 2;
    const by = subY + 62;
    const bg = this.add.graphics();
    drawBoard(bg, bx, by, bw, bh, 24);

    this.boardLayer = this.add.container(0, 0);
    this.renderBoard(bx, by, bw, bh);
  }

  override update(_time: number, delta: number): void {
    if (this.finished) return;
    this.session.tick(delta / 1000);
    const sec = Math.ceil(this.session.timeLeft);
    this.timerText.setText(`⏱ ${sec}s`);
    this.timerText.setColor(sec <= 10 ? hex(PALETTE.bad) : hex(PALETTE.carrotDark));
    ctx().platform.music.setMood(sec <= 10 ? 'danger' : this.session.fever ? 'combo' : 'battle');
    if (this.session.ended) {
      this.finish();
    }
  }

  private renderBoard(bx: number, by: number, bw: number, bh: number): void {
    this.boardLayer.removeAll(true);
    this.leftCards.clear();
    this.rightCards.clear();
    this.selectedLeft = null;
    this.selectedRight = null;

    const portrait = isPortrait(this);
    const padX = portrait ? 20 : 34;
    const colGap = portrait ? 22 : 44;
    const cardW = (bw - padX * 2 - colGap) / 2;
    const rows = this.session.board.left.length;
    const gapY = portrait ? 16 : 12;
    const padY = portrait ? 28 : 20;
    const cardH = Math.min(portrait ? 130 : 82, Math.floor((bh - padY * 2 - gapY * (rows - 1)) / rows));
    const totalH = rows * cardH + (rows - 1) * gapY;
    const startY = by + (bh - totalH) / 2;

    const leftX = bx + padX + cardW / 2;
    const rightX = bx + bw - padX - cardW / 2;

    const buildCard = (
      side: 'left' | 'right',
      wordId: string,
      label: string,
      x: number,
      y: number,
      picture?: string,
    ) => {
      const c = this.add.container(x, y);
      const g = this.add.graphics();
      const drawBg = (state: 'idle' | 'selected' | 'wrong' | 'done') => {
        g.clear();
        if (state === 'done') return;
        const fill =
          state === 'selected'
            ? 0xffe8a3
            : state === 'wrong'
              ? 0xffd6d6
              : side === 'left'
                ? PALETTE.white
                : 0xf0f9ff;
        const border =
          state === 'selected'
            ? PALETTE.carrot
            : state === 'wrong'
              ? PALETTE.bad
              : this.session.fever
                ? 0xf59e0b
                : PALETTE.ink;
        g.fillStyle(PALETTE.shadow, 0.16);
        g.fillRoundedRect(-cardW / 2, -cardH / 2 + 4, cardW, cardH, 16);
        g.fillStyle(fill, 1);
        g.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 16);
        g.lineStyle(state === 'selected' ? 4.5 : 3, border, 1);
        g.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 16);
      };
      drawBg('idle');
      c.add(g);

      let textX = 0;
      if (side === 'right' && picture) {
        const picSz = Math.min(48, cardH - 18);
        c.add(makePicture(this, -cardW / 2 + picSz / 2 + 14, 0, picture, picSz));
        textX = picSz / 2 + 6;
      }
      const fs = side === 'left' ? (portrait ? 30 : 28) : portrait ? 26 : 24;
      const txt = this.add
        .text(textX, 0, label, textStyle(fs, PALETTE.ink, side === 'left' ? FONT_EN : FONT_PLAIN))
        .setOrigin(0.5);
      const maxTW = cardW - (side === 'right' && picture ? 74 : 26);
      if (txt.width > maxTW) txt.setScale(maxTW / txt.width);
      c.add(txt);

      c.setSize(cardW, cardH);
      c.setInteractive({ useHandCursor: true });
      c.setData('drawBg', drawBg);
      c.on('pointerdown', () => {
        if (this.finished || this.session.board.matched.has(wordId)) return;
        ctx().platform.sfx.play('tap');
        if (side === 'left') {
          ctx().platform.speech.say(label, { interrupt: true });
          if (this.selectedLeft && this.selectedLeft !== wordId) {
            (this.leftCards.get(this.selectedLeft)?.getData('drawBg') as ((s: string) => void) | undefined)?.('idle');
          }
          this.selectedLeft = wordId;
          drawBg('selected');
        } else {
          if (this.selectedRight && this.selectedRight !== wordId) {
            (this.rightCards.get(this.selectedRight)?.getData('drawBg') as ((s: string) => void) | undefined)?.('idle');
          }
          this.selectedRight = wordId;
          drawBg('selected');
        }
        this.checkPair(bx, by, bw, bh);
      });

      this.boardLayer.add(c);
      if (side === 'left') this.leftCards.set(wordId, c);
      else this.rightCards.set(wordId, c);

      c.setScale(0.86).setAlpha(0);
      this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 170, ease: 'Back.easeOut' });
    };

    this.session.board.left.forEach((p, i) => {
      buildCard('left', p.wordId, p.en, leftX, startY + i * (cardH + gapY) + cardH / 2);
    });
    this.session.board.right.forEach((p, i) => {
      buildCard('right', p.wordId, p.zh, rightX, startY + i * (cardH + gapY) + cardH / 2, p.picture);
    });
  }

  private checkPair(bx: number, by: number, bw: number, bh: number): void {
    if (!this.selectedLeft || !this.selectedRight) return;
    const lid = this.selectedLeft;
    const rid = this.selectedRight;
    this.selectedLeft = null;
    this.selectedRight = null;

    const lCard = this.leftCards.get(lid);
    const rCard = this.rightCards.get(rid);
    const res = this.session.tryMatch(lid, rid);

    if (res.matched) {
      ctx().platform.sfx.play(res.fever ? 'crit' : 'correct', 1 + Math.min(8, res.combo) * 0.05);
      ctx().platform.haptic(14);
      ctx().engine.record(lid, 'recognize', 'perfect', ctx().platform.now(), 1.5);
      for (const card of [lCard, rCard]) {
        if (!card) continue;
        card.disableInteractive();
        this.tweens.add({
          targets: card,
          scale: 1.12,
          alpha: 0,
          duration: 210,
          ease: 'Quad.easeOut',
        });
      }
      this.scoreText.setText(`${this.session.score} 分`);
      this.comboText.setText(
        res.fever ? `🔥 狂热 ×${res.combo} · 1.5×` : `连击 ×${res.combo} · 配对 ${this.session.pairsCleared}`,
      );
      this.comboText.setColor(res.fever ? '#ea580c' : hex(PALETTE.good));
      this.popMsg(
        viewW(this) / 2,
        by + 28,
        res.boardCleared ? `✨ 完美清盘！+${res.points} 分 · +${res.timeBonus}秒` : `+${res.points}${res.fever ? ' 🔥' : ''}`,
        res.boardCleared ? 0xd97706 : PALETTE.good,
      );
      if (res.boardCleared) {
        ctx().platform.sfx.play('streak', 1.2);
        this.time.delayedCall(240, () => {
          if (!this.finished) this.renderBoard(bx, by, bw, bh);
        });
      }
    } else {
      ctx().platform.sfx.play('wrong');
      ctx().platform.haptic([25, 25]);
      for (const card of [lCard, rCard]) {
        if (!card) continue;
        (card.getData('drawBg') as ((s: string) => void) | undefined)?.('wrong');
        const ox = card.x;
        this.tweens.add({
          targets: card,
          x: ox + 8,
          duration: 45,
          yoyo: true,
          repeat: 2,
          onComplete: () => {
            card.setX(ox);
            (card.getData('drawBg') as ((s: string) => void) | undefined)?.('idle');
          },
        });
      }
      this.comboText.setText(`配对 ${this.session.pairsCleared} · -1秒`);
      this.comboText.setColor(hex(PALETTE.bad));
    }
  }

  private popMsg(x: number, y: number, text: string, color: number): void {
    const t = this.add
      .text(x, y, text, textStyle(26, color, undefined, { stroke: '#ffffff', strokeThickness: 7 }))
      .setOrigin(0.5)
      .setDepth(60);
    this.tweens.add({ targets: t, y: y - 34, alpha: 0, duration: 760, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    ctx().platform.music.setMood('calm');
    ctx().platform.sfx.play('win');

    const engine = ctx().engine;
    const now = ctx().platform.now();
    const xp = this.session.xpReward;
    const stars = this.session.stars;
    const prevBest = engine.levelBest('speed-match-60');
    const isRecord = this.session.score > prevBest && this.session.score > 0;
    engine.addXp(xp);
    engine.saveLevel('speed-match-60', stars, this.session.score);
    engine.logSession({
      level: 'speed-match-60',
      at: now,
      result: stars > 0 ? 'win' : 'lose',
      stars,
      secs: Math.max(1, Math.round((now - this.startedAt) / 1000)),
      answers: this.session.pairsCleared + this.session.wrongCount,
      perfect: this.session.pairsCleared,
      missed: this.session.wrongCount,
      wrong: this.session.wrongCount,
      reactMs: this.session.pairsCleared > 0 ? Math.round((60_000) / this.session.pairsCleared) : 0,
      combo: this.session.bestCombo,
      score: this.session.score,
    });
    syncStreakFreeze(engine, now);
    ctx().save();
    track('speed_match_end', { score: this.session.score, pairs: this.session.pairsCleared, boards: this.session.boardsCleared });

    const W = viewW(this);
    const H = viewH(this);
    const layer = this.add.container(0, 0).setDepth(200);
    layer.add(this.add.rectangle(W / 2, H / 2, W, H, 0, 0.48).setInteractive());
    const pw = Math.min(W - 36, 520);
    const ph = 400;
    const x0 = W / 2 - pw / 2;
    const y0 = H / 2 - ph / 2;
    const g = this.add.graphics();
    drawBoard(g, x0, y0, pw, ph, 26);
    layer.add(g);

    layer.add(this.add.text(W / 2, y0 + 48, isRecord ? '🏆 极速配对新纪录！' : '⚡ 60 秒极速配对结算', textStyle(32, PALETTE.carrotDark)).setOrigin(0.5));
    layer.add(this.add.text(W / 2, y0 + 114, `${this.session.score} 分`, textStyle(56, PALETTE.ink, FONT_EN)).setOrigin(0.5));
    layer.add(
      this.add
        .text(
          W / 2,
          y0 + 180,
          `配对成功 ${this.session.pairsCleared} 对 · 清盘 ${this.session.boardsCleared} 轮 · 最高连击 ×${this.session.bestCombo}`,
          textStyle(19, PALETTE.inkSoft),
        )
        .setOrigin(0.5),
    );
    layer.add(
      this.add
        .text(W / 2, y0 + 224, `获得 +${xp} 守卫经验${prevBest > 0 ? ` · 历史最高 ${Math.max(prevBest, this.session.score)} 分` : ''}`, textStyle(21, PALETTE.good))
        .setOrigin(0.5),
    );

    layer.add(
      makeButton(this, W / 2 - 108, y0 + ph - 58, 190, 56, '再来一局', () => this.scene.restart(), {
        fill: PALETTE.carrot,
        fontSize: 22,
      }),
    );
    layer.add(
      makeButton(this, W / 2 + 108, y0 + ph - 58, 190, 56, '回首页', () => this.scene.start('menu'), {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 22,
      }),
    );
  }
}
