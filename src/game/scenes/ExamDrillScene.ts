import Phaser from 'phaser';
import { pickExamDrills, type ExamDrillItem, type ExamDrillMode } from '../../core/content/exam-drills';
import { syncStreakFreeze } from '../../core/rewards';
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

const ROUND_SIZE = 10;

export interface ExamDrillSceneData {
  mode?: ExamDrillMode;
}

export class ExamDrillScene extends Phaser.Scene {
  private mode: ExamDrillMode | null = null;
  private items: ExamDrillItem[] = [];
  private index = 0;
  private correct = 0;
  private answered = false;
  private startedAt = 0;
  private onKeyDown?: (e: KeyboardEvent) => void;
  private layer?: Phaser.GameObjects.Container;

  constructor() {
    super('exam-drill');
  }

  create(data?: ExamDrillSceneData): void {
    setupCamera(this);
    drawBackdrop(this);
    ctx().platform.music.setMood('calm');

    this.mode = data?.mode ?? null;
    this.items = [];
    this.index = 0;
    this.correct = 0;
    this.answered = false;
    this.startedAt = ctx().platform.now();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.onKeyDown) {
        window.removeEventListener('keydown', this.onKeyDown);
        this.onKeyDown = undefined;
      }
    });

    const W = viewW(this);
    const portrait = isPortrait(this);
    const topY = portrait ? 56 : 44;
    const teen = isTeenSkin();

    makeButton(this, 70, topY, 108, 52, '返回', () => this.scene.start('menu'), {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 22,
    });
    this.add
      .text(W / 2, topY, '专项特训中心', textStyle(portrait ? 34 : 38, teen ? PALETTE.white : PALETTE.ink))
      .setOrigin(0.5);

    this.layer = this.add.container(0, 0);

    if (this.mode) {
      this.startMode(this.mode);
    } else {
      this.renderModePicker();
    }
  }

  private clearLayer(): void {
    this.layer?.removeAll(true);
    if (this.onKeyDown) {
      window.removeEventListener('keydown', this.onKeyDown);
      this.onKeyDown = undefined;
    }
  }

  private renderModePicker(): void {
    this.clearLayer();
    const layer = this.layer!;
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    const teen = isTeenSkin();

    layer.add(
      this.add
        .text(
          W / 2,
          portrait ? 124 : 102,
          '覆盖低龄自然拼读到上海中考高频考点 · 每轮 10 题 · 支持键盘 1–4 快捷作答',
          textStyle(portrait ? 19 : 20, teen ? 0xcbd5e1 : PALETTE.inkSoft, FONT_PLAIN, { align: 'center', wordWrap: { width: W - 60 } }),
        )
        .setOrigin(0.5),
    );

    const cards: { mode: ExamDrillMode; title: string; sub: string; sample: string; fill: number }[] = [
      {
        mode: 'confusable',
        title: '形近 / 易混词辨析',
        sub: 'quiet vs quite · borrow vs lend · affect vs effect',
        sample: '32 组上海中考高频辨析，带速记口诀',
        fill: 0xffe4cc,
      },
      {
        mode: 'wordform',
        title: '词性转换填空',
        sub: 'able → ability · polite → impolite · die → death',
        sample: '38 题仿真“用所给词适当形式填空”',
        fill: 0xe4f3ff,
      },
      {
        mode: 'phrases',
        title: '高频词组搭配',
        sub: 'look forward to · be proud of · depend on',
        sample: '30 组上海小升初 & 中考必考语块',
        fill: 0xe6f7ed,
      },
      {
        mode: 'phonics',
        title: '自然拼读音素',
        sub: 'sh / ch / th · ee / oo / ai · Magic E',
        sample: '24 题听音辨音素，低龄拼读启蒙神器',
        fill: 0xf3e8ff,
      },
    ];

    const cols = portrait ? 1 : 2;
    const gapX = 20;
    const gapY = portrait ? 16 : 20;
    const cw = portrait ? W - 48 : Math.min(540, (W - 76) / 2);
    const ch = portrait ? 210 : 238;
    const totalH = Math.ceil(cards.length / cols) * ch + (Math.ceil(cards.length / cols) - 1) * gapY;
    const startY = (portrait ? 160 : 136) + Math.max(0, (H - (portrait ? 190 : 160) - totalH) / 2);

    cards.forEach((c, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = portrait ? W / 2 : W / 2 + (col === 0 ? -(cw / 2 + gapX / 2) : cw / 2 + gapX / 2);
      const cy = startY + row * (ch + gapY) + ch / 2;
      const g = this.add.graphics();
      drawBoard(g, cx - cw / 2, cy - ch / 2, cw, ch, 22, c.fill);
      layer.add(g);

      layer.add(this.add.text(cx, cy - ch / 2 + 40, c.title, textStyle(28, PALETTE.ink)).setOrigin(0.5));
      layer.add(
        this.add
          .text(cx, cy - 14, c.sub, textStyle(17, PALETTE.inkSoft, FONT_EN, { align: 'center', wordWrap: { width: cw - 40 } }))
          .setOrigin(0.5),
      );
      layer.add(
        this.add
          .text(cx, cy + 24, c.sample, textStyle(16, PALETTE.ink, FONT_PLAIN, { align: 'center', wordWrap: { width: cw - 40 } }))
          .setOrigin(0.5),
      );
      layer.add(
        makeButton(this, cx, cy + ch / 2 - 36, 200, 48, '开始 10 题训练', () => this.startMode(c.mode), {
          fill: PALETTE.carrot,
          fontSize: 20,
        }),
      );
    });
  }

  private startMode(mode: ExamDrillMode): void {
    this.mode = mode;
    this.items = pickExamDrills(mode, ROUND_SIZE, Math.random);
    this.index = 0;
    this.correct = 0;
    this.startedAt = ctx().platform.now();
    track('exam_drill_start', { mode });
    this.renderQuestion();
  }

  private renderQuestion(): void {
    this.clearLayer();
    const layer = this.layer!;
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    const item = this.items[this.index];
    this.answered = false;

    const pw = Math.min(W - 36, portrait ? 680 : 920);
    const ph = portrait ? Math.min(H - 180, 960) : Math.min(H - 130, 560);
    const x0 = W / 2 - pw / 2;
    const y0 = (portrait ? 110 : 96) + (H - (portrait ? 140 : 120) - ph) / 2;

    const bg = this.add.graphics();
    drawBoard(bg, x0, y0, pw, ph, 24);
    layer.add(bg);

    const modeTitle =
      this.mode === 'confusable'
        ? '形近 / 易混词辨析'
        : this.mode === 'wordform'
          ? '词性转换填空'
          : this.mode === 'phrases'
            ? '高频词组搭配'
            : '自然拼读音素';
    layer.add(
      this.add
        .text(x0 + 28, y0 + 34, `${modeTitle} · 第 ${this.index + 1} / ${this.items.length} 题`, textStyle(21, PALETTE.inkSoft))
        .setOrigin(0, 0.5),
    );
    layer.add(
      this.add
        .text(x0 + pw - 28, y0 + 34, `已答对 ${this.correct}`, textStyle(21, PALETTE.good))
        .setOrigin(1, 0.5),
    );

    // Progress bar
    const barW = pw - 56;
    const barG = this.add.graphics();
    barG.fillStyle(0xe6dccb, 1);
    barG.fillRoundedRect(x0 + 28, y0 + 58, barW, 12, 6);
    barG.fillStyle(PALETTE.carrot, 1);
    barG.fillRoundedRect(x0 + 28, y0 + 58, Math.max(12, barW * ((this.index + 1) / this.items.length)), 12, 6);
    layer.add(barG);

    // Cue pill for wordform
    let qY = y0 + (portrait ? 168 : 138);
    if (item.cue) {
      const cueG = this.add.graphics();
      cueG.fillStyle(0xffe8b6, 1);
      cueG.fillRoundedRect(W / 2 - 148, y0 + 84, 296, 38, 14);
      cueG.lineStyle(2.5, PALETTE.carrotDark, 1);
      cueG.strokeRoundedRect(W / 2 - 148, y0 + 84, 296, 38, 14);
      layer.add(cueG);
      layer.add(
        this.add
          .text(W / 2, y0 + 103, `所给原词：( ${item.cue} )`, textStyle(21, PALETTE.carrotDark, FONT_EN))
          .setOrigin(0.5),
      );
      qY += 32;
    }

    const hasSpeaker = Boolean(item.word);
    const promptX = hasSpeaker ? W / 2 - (portrait ? 28 : 24) : W / 2;
    const promptWrapW = pw - (hasSpeaker ? (portrait ? 148 : 164) : 76);
    const promptFontSize = portrait ? (item.prompt.length > 44 ? 30 : 33) : 32;
    const promptText = this.add
      .text(
        promptX,
        qY,
        item.prompt.replace(/___/g, ' ______ '),
        textStyle(promptFontSize, PALETTE.ink, FONT_EN, {
          align: 'center',
          wordWrap: { width: promptWrapW, useAdvancedWrap: true },
        }),
      )
      .setOrigin(0.5);
    layer.add(promptText);

    if (item.word) {
      const spk = makeSpeakerButton(this, x0 + pw - 50, qY, 50, () => {
        ctx().platform.speech.say(item.word!, { interrupt: true });
      });
      layer.add(spk);
      if (this.mode === 'phonics') {
        this.time.delayedCall(120, () => ctx().platform.speech.say(item.word!, { interrupt: true }));
      }
    }

    // 4 Option buttons (2x2 grid on landscape, 1x4 on portrait)
    const tipBoxY = y0 + ph - (portrait ? 166 : 118);
    const optTop = qY + Math.max(66, promptText.displayHeight / 2 + 34);
    const optButtons: Phaser.GameObjects.Container[] = [];

    const choose = (choice: number) => {
      if (this.answered) return;
      this.answered = true;
      const ok = choice === item.answer;
      if (ok) {
        this.correct++;
        ctx().platform.sfx.play('correct');
      } else {
        ctx().platform.sfx.play('wrong');
      }
      if (item.word) ctx().platform.speech.say(item.word, { interrupt: true });

      // Highlight correct / chosen buttons
      optButtons.forEach((btn, idx) => {
        const ring = this.add.graphics();
        const bw = portrait ? pw - 64 : (pw - 84) / 2;
        const bh = portrait ? 68 : 66;
        if (idx === item.answer) {
          ring.lineStyle(5, PALETTE.good, 1);
          ring.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 18);
        } else if (idx === choice && !ok) {
          ring.lineStyle(5, PALETTE.bad, 1);
          ring.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 18);
        }
        btn.add(ring);
      });

      // Explanation card
      const eg = this.add.graphics();
      eg.fillStyle(ok ? 0xdff7e3 : 0xffe4e4, 1);
      eg.fillRoundedRect(x0 + 28, tipBoxY - 38, pw - 56, portrait ? 102 : 76, 16);
      eg.lineStyle(2.5, ok ? PALETTE.good : PALETTE.bad, 1);
      eg.strokeRoundedRect(x0 + 28, tipBoxY - 38, pw - 56, portrait ? 102 : 76, 16);
      layer.add(eg);

      const prefix = ok ? '✓ 答对了！' : `✗ 正确答案：${item.options[item.answer]} · `;
      layer.add(
        this.add
          .text(x0 + 44, tipBoxY + (portrait ? 12 : 0), `${prefix}${item.tip}`, textStyle(portrait ? 20 : 19, PALETTE.ink, FONT_PLAIN, { wordWrap: { width: pw - (portrait ? 92 : 250) } }))
          .setOrigin(0, 0.5),
      );

      const isLast = this.index >= this.items.length - 1;
      const nextAction = () => {
        if (isLast) this.finishRound();
        else {
          this.index++;
          this.renderQuestion();
        }
      };

      const nextBtn = makeButton(
        this,
        portrait ? W / 2 : x0 + pw - 118,
        portrait ? y0 + ph - 38 : tipBoxY,
        portrait ? 240 : 168,
        52,
        isLast ? '看成绩' : '下一题',
        nextAction,
        { fill: PALETTE.carrot, fontSize: 22 },
      );
      layer.add(nextBtn);
    };

    item.options.forEach((opt, i) => {
      const bw = portrait ? pw - 64 : (pw - 84) / 2;
      const bh = portrait ? 68 : 66;
      const col = portrait ? 0 : i % 2;
      const row = portrait ? i : Math.floor(i / 2);
      const bx = portrait ? W / 2 : x0 + 32 + bw / 2 + col * (bw + 20);
      const by = optTop + row * (bh + 16) + bh / 2;
      const btn = makeButton(this, bx, by, bw, bh, `${i + 1}.  ${opt}`, () => choose(i), {
        fill: PALETTE.white,
        textColor: PALETTE.ink,
        fontSize: 24,
      });
      optButtons.push(btn);
      layer.add(btn);
    });

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!this.answered && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        choose(Number(e.key) - 1);
      } else if (this.answered && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        if (this.index >= this.items.length - 1) this.finishRound();
        else {
          this.index++;
          this.renderQuestion();
        }
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
  }

  private finishRound(): void {
    this.clearLayer();
    const layer = this.layer!;
    const W = viewW(this);
    const H = viewH(this);
    const engine = ctx().engine;
    const now = ctx().platform.now();
    const secs = Math.max(5, Math.round((now - this.startedAt) / 1000));
    const xpGain = this.correct * 20 + (this.correct >= 8 ? 50 : 0);
    const win = this.correct >= 6;
    const levelId =
      this.mode === 'confusable'
        ? 'exam-confusable'
        : this.mode === 'wordform'
          ? 'exam-wordform'
          : this.mode === 'phrases'
            ? 'exam-phrases'
            : 'exam-phonics';

    engine.addXp(xpGain);
    engine.logSession({
      at: now,
      level: levelId,
      result: win ? 'win' : 'lose',
      stars: this.correct >= 9 ? 3 : this.correct >= 7 ? 2 : win ? 1 : 0,
      secs,
      answers: this.items.length,
      perfect: this.correct,
      missed: 0,
      wrong: this.items.length - this.correct,
      reactMs: Math.round((secs * 1000) / Math.max(1, this.items.length)),
      combo: this.correct,
      score: xpGain,
    });
    syncStreakFreeze(engine, now);
    ctx().save();
    track('exam_drill_end', { mode: this.mode, correct: this.correct, total: this.items.length });
    ctx().platform.sfx.play(win ? 'win' : 'card');

    const pw = Math.min(W - 40, 560);
    const ph = 400;
    const x0 = W / 2 - pw / 2;
    const y0 = H / 2 - ph / 2;
    const g = this.add.graphics();
    drawBoard(g, x0, y0, pw, ph, 26);
    layer.add(g);

    const headline = this.correct === this.items.length ? '满分通关！中考稳了！' : this.correct >= 8 ? '非常出色！' : win ? '练得不错！' : '多练两轮就熟啦';
    layer.add(this.add.text(W / 2, y0 + 62, headline, textStyle(36, win ? PALETTE.good : PALETTE.carrotDark)).setOrigin(0.5));
    layer.add(
      this.add
        .text(W / 2, y0 + 148, `${this.correct} / ${this.items.length}`, textStyle(72, PALETTE.ink, FONT_EN))
        .setOrigin(0.5),
    );
    layer.add(
      this.add
        .text(W / 2, y0 + 216, `获得 +${xpGain} 经验 · 用时 ${secs} 秒`, textStyle(22, PALETTE.carrotDark))
        .setOrigin(0.5),
    );

    layer.add(
      makeButton(this, W / 2 - 120, y0 + ph - 64, 200, 58, '再来 10 题', () => this.startMode(this.mode!), {
        fill: PALETTE.carrot,
        fontSize: 22,
      }),
    );
    layer.add(
      makeButton(this, W / 2 + 120, y0 + ph - 64, 200, 58, '切换题型', () => this.renderModePicker(), {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 22,
      }),
    );
  }
}
