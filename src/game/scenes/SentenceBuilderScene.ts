import Phaser from 'phaser';
import {
  buildSentencePuzzles,
  isSentenceSolved,
  type SentencePuzzle,
} from '../../core/modes/sentence-builder';
import { syncStreakFreeze } from '../../core/rewards';
import { createRng } from '../../core/rng';
import { track } from '../analytics';
import { ctx } from '../context';
import {
  drawBackdrop,
  drawBoard,
  FONT_EN,
  FONT_PLAIN,
  isPortrait,
  isTeenSkin,
  PALETTE,
  setupCamera,
  textStyle,
  viewH,
  viewW,
} from '../theme';
import { makeButton, makeSpeakerButton } from '../ui/widgets';

const ROUND_COUNT = 8;

export class SentenceBuilderScene extends Phaser.Scene {
  private puzzles: SentencePuzzle[] = [];
  private index = 0;
  private placedIdx: number[] = [];
  private score = 0;
  private solvedCount = 0;
  private combo = 0;
  private bestCombo = 0;
  private wrongs = 0;
  private locked = false;
  private startedAt = 0;
  private contentLayer!: Phaser.GameObjects.Container;
  private headerText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;

  constructor() {
    super('sentence-builder');
  }

  create(): void {
    setupCamera(this);
    drawBackdrop(this);
    ctx().platform.music.setMood('calm');

    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    this.puzzles = buildSentencePuzzles(ctx().engine, createRng(seed), ROUND_COUNT);
    this.index = 0;
    this.placedIdx = [];
    this.score = 0;
    this.solvedCount = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.wrongs = 0;
    this.locked = false;
    this.startedAt = ctx().platform.now();

    const W = viewW(this);
    const portrait = isPortrait(this);

    makeButton(this, 68, 44, 108, 44, '返回', () => this.scene.start('menu'), {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 19,
    });
    this.headerText = this.add
      .text(W / 2, 42, '', textStyle(portrait ? 28 : 30, isTeenSkin() ? 0xf1f5f9 : PALETTE.ink))
      .setOrigin(0.5);
    this.scoreText = this.add
      .text(W - 30, 42, '0 分', textStyle(24, isTeenSkin() ? 0xfbbf24 : PALETTE.carrotDark, FONT_EN))
      .setOrigin(1, 0.5);

    this.contentLayer = this.add.container(0, 0);
    this.renderPuzzle();
  }

  private renderPuzzle(): void {
    this.contentLayer.removeAll(true);
    if (this.index >= this.puzzles.length) {
      this.showSummary();
      return;
    }

    const p = this.puzzles[this.index];
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    this.headerText.setText(`🧩 词块拼句  ${this.index + 1}/${this.puzzles.length}`);
    this.scoreText.setText(`${this.score} 分`);

    const pw = Math.min(W - 32, portrait ? 660 : 900);
    const ph = H - 118;
    const x0 = W / 2 - pw / 2;
    const y0 = 92;
    const bg = this.add.graphics();
    drawBoard(bg, x0, y0, pw, ph, 24);
    this.contentLayer.add(bg);

    // 顶部提示与整句听音支架
    const spk = makeSpeakerButton(this, x0 + 62, y0 + 58, 62, () => {
      ctx().platform.speech.say(p.fullSentence, { interrupt: true });
    });
    this.contentLayer.add(spk);

    this.contentLayer.add(
      this.add
        .text(
          x0 + 112,
          y0 + 44,
          `核心词：${p.keywordEn}（${p.keywordZh}）`,
          textStyle(portrait ? 24 : 26, PALETTE.carrotDark, FONT_EN),
        )
        .setOrigin(0, 0.5),
    );
    this.contentLayer.add(
      this.add
        .text(
          x0 + 112,
          y0 + 76,
          '按语序点击下方词块拼出完整英文句子（可点喇叭听整句）',
          textStyle(16, PALETTE.inkSoft, FONT_PLAIN),
        )
        .setOrigin(0, 0.5),
    );

    // 答题槽区域
    const trayX = x0 + 26;
    const trayY = y0 + 116;
    const trayW = pw - 52;
    const trayH = portrait ? 240 : 150;
    const trayG = this.add.graphics();
    trayG.fillStyle(0xfefbf3, 1);
    trayG.fillRoundedRect(trayX, trayY, trayW, trayH, 18);
    trayG.lineStyle(3, 0xd9c8a9, 1);
    trayG.strokeRoundedRect(trayX, trayY, trayW, trayH, 18);
    this.contentLayer.add(trayG);

    if (this.placedIdx.length === 0) {
      this.contentLayer.add(
        this.add
          .text(W / 2, trayY + trayH / 2, '点击下方词块放入这里……', textStyle(22, 0xb8a88c))
          .setOrigin(0.5),
      );
    } else {
      this.layoutChips(
        this.placedIdx.map((idx, pos) => ({
          label: p.scrambled[idx],
          fill: 0xdff7e5,
          onClick: () => {
            if (this.locked) return;
            ctx().platform.sfx.play('tap');
            this.placedIdx.splice(pos, 1);
            this.renderPuzzle();
          },
        })),
        trayX + 18,
        trayY + 20,
        trayW - 36,
      );
    }

    // 词块库区域
    const bankY = trayY + trayH + 28;
    const usedSet = new Set(this.placedIdx);
    this.layoutChips(
      p.scrambled.map((chunk, idx) => ({
        label: chunk,
        fill: usedSet.has(idx) ? 0xe5dcc9 : PALETTE.white,
        disabled: usedSet.has(idx),
        onClick: () => {
          if (this.locked || usedSet.has(idx)) return;
          ctx().platform.sfx.play('letter', 1 + this.placedIdx.length * 0.05);
          this.placedIdx.push(idx);
          this.renderPuzzle();
        },
      })),
      trayX + 12,
      bankY,
      trayW - 24,
    );

    // 底部操作按钮：提示 / 清空 / 检查提交
    const btnY = y0 + ph - 52;
    const allPlaced = this.placedIdx.length === p.chunks.length;
    this.contentLayer.add(
      makeButton(
        this,
        W / 2 - (portrait ? 186 : 210),
        btnY,
        portrait ? 150 : 168,
        52,
        '💡 提示一块',
        () => this.giveHint(p),
        { fill: PALETTE.sun, textColor: PALETTE.ink, fontSize: 20 },
      ),
    );
    this.contentLayer.add(
      makeButton(
        this,
        W / 2,
        btnY,
        portrait ? 132 : 148,
        52,
        '重排清空',
        () => {
          if (this.locked) return;
          this.placedIdx = [];
          this.renderPuzzle();
        },
        { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 20 },
      ),
    );
    this.contentLayer.add(
      makeButton(
        this,
        W / 2 + (portrait ? 186 : 210),
        btnY,
        portrait ? 172 : 196,
        52,
        '确认拼句 ✓',
        () => this.checkAnswer(p),
        {
          fill: allPlaced ? PALETTE.good : 0xd9cdb0,
          textColor: allPlaced ? PALETTE.white : PALETTE.inkSoft,
          fontSize: 21,
          disabled: !allPlaced,
        },
      ),
    );
  }

  private layoutChips(
    items: { label: string; fill: number; disabled?: boolean; onClick: () => void }[],
    startX: number,
    startY: number,
    maxW: number,
  ): void {
    const gapX = 12;
    const gapY = 14;
    const chipH = 54;
    let cx = startX;
    let cy = startY + chipH / 2;

    for (const item of items) {
      const estW = Math.min(maxW, Math.max(88, item.label.length * 14 + 34));
      if (cx + estW > startX + maxW && cx > startX) {
        cx = startX;
        cy += chipH + gapY;
      }
      const btn = makeButton(this, cx + estW / 2, cy, estW, chipH, item.label, item.onClick, {
        fill: item.fill,
        textColor: item.disabled ? 0xb4a488 : PALETTE.ink,
        fontSize: 22,
        disabled: item.disabled,
        radius: 14,
      });
      this.contentLayer.add(btn);
      cx += estW + gapX;
    }
  }

  private giveHint(p: SentencePuzzle): void {
    if (this.locked) return;
    // 保留正确前缀，自动放下一块正确词块
    const validPrefix: number[] = [];
    for (let i = 0; i < this.placedIdx.length; i++) {
      if (p.scrambled[this.placedIdx[i]] === p.chunks[i]) validPrefix.push(this.placedIdx[i]);
      else break;
    }
    const nextPos = validPrefix.length;
    if (nextPos < p.chunks.length) {
      const need = p.chunks[nextPos];
      const used = new Set(validPrefix);
      const found = p.scrambled.findIndex((c, idx) => !used.has(idx) && c === need);
      if (found >= 0) validPrefix.push(found);
    }
    this.placedIdx = validPrefix;
    this.combo = 0;
    ctx().platform.sfx.play('card');
    this.renderPuzzle();
  }

  private checkAnswer(p: SentencePuzzle): void {
    if (this.locked) return;
    const placedText = this.placedIdx.map((i) => p.scrambled[i]);
    if (isSentenceSolved(placedText, p)) {
      this.locked = true;
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.solvedCount += 1;
      const gain = 120 + Math.min(5, this.combo - 1) * 20;
      this.score += gain;
      ctx().platform.sfx.play(this.combo >= 3 ? 'crit' : 'correct');
      ctx().platform.speech.say(p.fullSentence, { interrupt: true });
      ctx().engine.record(p.wordId, 'recognize', 'perfect', ctx().platform.now(), 3);

      const banner = this.add
        .text(
          viewW(this) / 2,
          viewH(this) * 0.44,
          `✨ 拼句完美！+${gain} 分`,
          textStyle(36, PALETTE.good, undefined, { stroke: '#ffffff', strokeThickness: 9 }),
        )
        .setOrigin(0.5)
        .setDepth(80);
      this.tweens.add({ targets: banner, y: banner.y - 44, alpha: 0, delay: 750, duration: 350, onComplete: () => banner.destroy() });

      this.time.delayedCall(1250, () => {
        this.index += 1;
        this.placedIdx = [];
        this.locked = false;
        this.renderPuzzle();
      });
    } else {
      this.wrongs += 1;
      this.combo = 0;
      ctx().platform.sfx.play('wrong');
      ctx().platform.haptic([30, 30]);
      const msg = this.add
        .text(
          viewW(this) / 2,
          viewH(this) * 0.44,
          '语序差一点点，点词块调整或用「提示一块」',
          textStyle(24, PALETTE.bad, undefined, { stroke: '#ffffff', strokeThickness: 7 }),
        )
        .setOrigin(0.5)
        .setDepth(80);
      this.tweens.add({ targets: msg, y: msg.y - 30, alpha: 0, delay: 900, duration: 300, onComplete: () => msg.destroy() });
    }
  }

  private showSummary(): void {
    ctx().platform.sfx.play('win');
    const engine = ctx().engine;
    const now = ctx().platform.now();
    const xp = Math.min(400, 80 + this.solvedCount * 30);
    const stars = this.wrongs === 0 ? 3 : this.wrongs <= 3 ? 2 : 1;
    engine.addXp(xp);
    engine.saveLevel('sentence-builder', stars, this.score);
    engine.logSession({
      level: 'sentence-builder',
      at: now,
      result: 'win',
      stars,
      secs: Math.max(1, Math.round((now - this.startedAt) / 1000)),
      answers: this.solvedCount,
      perfect: Math.max(0, this.solvedCount - this.wrongs),
      missed: this.wrongs,
      wrong: this.wrongs,
      reactMs: 4000,
      combo: this.bestCombo,
      score: this.score,
    });
    syncStreakFreeze(engine, now);
    ctx().save();
    track('sentence_builder_end', { score: this.score, solved: this.solvedCount, wrongs: this.wrongs });

    const W = viewW(this);
    const H = viewH(this);
    const pw = Math.min(W - 36, 520);
    const ph = 380;
    const x0 = W / 2 - pw / 2;
    const y0 = H / 2 - ph / 2;
    const g = this.add.graphics();
    drawBoard(g, x0, y0, pw, ph, 26);
    this.contentLayer.add(g);

    this.contentLayer.add(this.add.text(W / 2, y0 + 50, '🧩 词块拼句通关！', textStyle(34, PALETTE.good)).setOrigin(0.5));
    this.contentLayer.add(this.add.text(W / 2, y0 + 114, `${this.score} 分`, textStyle(54, PALETTE.ink, FONT_EN)).setOrigin(0.5));
    this.contentLayer.add(
      this.add
        .text(W / 2, y0 + 178, `完成 ${this.solvedCount} 句 · 最高连击 ×${this.bestCombo} · 获得 +${xp} 经验`, textStyle(20, PALETTE.inkSoft))
        .setOrigin(0.5),
    );
    this.contentLayer.add(
      makeButton(this, W / 2 - 104, y0 + ph - 58, 186, 54, '再来一组', () => this.scene.restart(), {
        fill: PALETTE.carrot,
        fontSize: 22,
      }),
    );
    this.contentLayer.add(
      makeButton(this, W / 2 + 104, y0 + ph - 58, 186, 54, '回首页', () => this.scene.start('menu'), {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 22,
      }),
    );
  }
}
