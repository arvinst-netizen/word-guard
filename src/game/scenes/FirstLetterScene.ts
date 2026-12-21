import Phaser from 'phaser';
import {
  buildFirstLetterQuestions,
  checkFirstLetterAnswer,
  type FirstLetterQuestion,
} from '../../core/modes/first-letter';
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

const ROUND_SIZE = 10;
const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

export class FirstLetterScene extends Phaser.Scene {
  private questions: FirstLetterQuestion[] = [];
  private index = 0;
  private typed = '';
  private score = 0;
  private correct = 0;
  private combo = 0;
  private bestCombo = 0;
  private locked = false;
  private startedAt = 0;
  private layer!: Phaser.GameObjects.Container;
  private headText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private onKeyDown?: (e: KeyboardEvent) => void;

  constructor() {
    super('first-letter');
  }

  create(): void {
    setupCamera(this);
    drawBackdrop(this);
    ctx().platform.music.setMood('calm');

    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    this.questions = buildFirstLetterQuestions(ctx().engine, createRng(seed), ROUND_SIZE);
    this.index = 0;
    this.typed = '';
    this.score = 0;
    this.correct = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.locked = false;
    this.startedAt = ctx().platform.now();

    const W = viewW(this);
    const portrait = isPortrait(this);
    makeButton(this, 68, 44, 108, 44, '返回', () => this.scene.start('menu'), {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 19,
    });
    this.headText = this.add
      .text(W / 2, 42, '', textStyle(portrait ? 26 : 30, isTeenSkin() ? 0xf1f5f9 : PALETTE.ink))
      .setOrigin(0.5);
    this.scoreText = this.add
      .text(W - 30, 42, '0 分', textStyle(24, isTeenSkin() ? 0xfbbf24 : PALETTE.carrotDark, FONT_EN))
      .setOrigin(1, 0.5);

    this.layer = this.add.container(0, 0);

    this.onKeyDown = (e: KeyboardEvent) => {
      if (this.locked || this.index >= this.questions.length) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        this.pushChar(e.key.toLowerCase());
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        this.backspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.submit();
      } else if (e.key === ' ') {
        e.preventDefault();
        ctx().platform.speech.say(this.questions[this.index].fullSentence, { interrupt: true });
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.onKeyDown) {
        window.removeEventListener('keydown', this.onKeyDown);
        this.onKeyDown = undefined;
      }
    });

    this.renderQuestion();
  }

  private currentQ(): FirstLetterQuestion {
    return this.questions[this.index];
  }

  private pushChar(ch: string): void {
    const q = this.currentQ();
    if (this.typed.length >= q.length - 1) return;
    this.typed += ch;
    ctx().platform.sfx.play('letter', 1 + this.typed.length * 0.04);
    this.renderQuestion();
  }

  private backspace(): void {
    if (!this.typed.length) return;
    this.typed = this.typed.slice(0, -1);
    ctx().platform.sfx.play('tap');
    this.renderQuestion();
  }

  private giveHint(): void {
    if (this.locked) return;
    const q = this.currentQ();
    const rest = q.answer.slice(1);
    let prefix = '';
    for (let i = 0; i < this.typed.length && i < rest.length; i++) {
      if (this.typed[i] === rest[i]) prefix += rest[i];
      else break;
    }
    if (prefix.length < rest.length) prefix += rest[prefix.length];
    this.typed = prefix;
    this.combo = 0;
    ctx().platform.sfx.play('card');
    this.renderQuestion();
  }

  private submit(): void {
    if (this.locked) return;
    const q = this.currentQ();
    const fullGuess = `${q.firstLetter}${this.typed}`;
    if (checkFirstLetterAnswer(fullGuess, q)) {
      this.locked = true;
      this.correct += 1;
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      const gain = 120 + Math.min(5, this.combo - 1) * 20;
      this.score += gain;
      ctx().platform.sfx.play(this.combo >= 3 ? 'crit' : 'correct');
      ctx().platform.speech.say(q.fullSentence, { interrupt: true });
      ctx().engine.record(q.wordId, 'spell', 'perfect', ctx().platform.now(), 4);
      this.flashBanner(`✅ ${q.answer}（${q.zh}）+${gain}`, PALETTE.good);
      this.time.delayedCall(1200, () => {
        this.index += 1;
        this.typed = '';
        this.locked = false;
        this.renderQuestion();
      });
    } else {
      this.combo = 0;
      ctx().platform.sfx.play('wrong');
      ctx().platform.haptic([25, 25]);
      ctx().engine.record(q.wordId, 'spell', 'missed', ctx().platform.now());
      this.flashBanner(`再检查一下！共 ${q.length} 个字母（提示：${q.zh}）`, PALETTE.bad);
    }
  }

  private flashBanner(text: string, color: number): void {
    const b = this.add
      .text(viewW(this) / 2, viewH(this) * 0.42, text, textStyle(28, color, undefined, { stroke: '#ffffff', strokeThickness: 8 }))
      .setOrigin(0.5)
      .setDepth(90);
    this.tweens.add({ targets: b, y: b.y - 38, alpha: 0, delay: 750, duration: 300, onComplete: () => b.destroy() });
  }

  private renderQuestion(): void {
    this.layer.removeAll(true);
    if (this.index >= this.questions.length) {
      this.showSummary();
      return;
    }

    const q = this.currentQ();
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    this.headText.setText(`📝 首字母填空战  ${this.index + 1}/${this.questions.length}`);
    this.scoreText.setText(`${this.score} 分`);

    const pw = Math.min(W - 28, portrait ? 670 : 920);
    const ph = H - 112;
    const x0 = W / 2 - pw / 2;
    const y0 = 88;
    const bg = this.add.graphics();
    drawBoard(bg, x0, y0, pw, ph, 24);
    this.layer.add(bg);

    // 语境例句展示卡
    const cardY = y0 + 22;
    const cardH = portrait ? 210 : 146;
    const cg = this.add.graphics();
    cg.fillStyle(0xfefbf3, 1);
    cg.fillRoundedRect(x0 + 22, cardY, pw - 44, cardH, 18);
    cg.lineStyle(3, 0xd8c7a7, 1);
    cg.strokeRoundedRect(x0 + 22, cardY, pw - 44, cardH, 18);
    this.layer.add(cg);

    const spk = makeSpeakerButton(this, x0 + 62, cardY + cardH / 2, 56, () => {
      ctx().platform.speech.say(q.fullSentence, { interrupt: true });
    });
    this.layer.add(spk);

    const sentTxt = this.add
      .text(
        W / 2 + 24,
        cardY + cardH / 2 - 18,
        q.sentenceMasked,
        textStyle(portrait ? 30 : 32, PALETTE.ink, FONT_EN, {
          align: 'center',
          wordWrap: { width: pw - 150 },
        }),
      )
      .setOrigin(0.5);
    this.layer.add(sentTxt);

    this.layer.add(
      this.add
        .text(
          W / 2 + 24,
          cardY + cardH - 26,
          `中文提示：${q.zh}  ·  首字母 ${q.firstLetter.toUpperCase()}（共 ${q.length} 字母）`,
          textStyle(18, PALETTE.carrotDark, FONT_PLAIN),
        )
        .setOrigin(0.5),
    );

    // 字母槽展示（第 1 槽锁定首字母）
    const slotY = cardY + cardH + (portrait ? 58 : 44);
    const boxW = Math.min(48, Math.floor((pw - 70) / q.length) - 6);
    const gap = 6;
    const totalW = q.length * boxW + (q.length - 1) * gap;
    let sx = W / 2 - totalW / 2;
    const sg = this.add.graphics();
    this.layer.add(sg);
    for (let i = 0; i < q.length; i++) {
      const ch = i === 0 ? q.firstLetter : this.typed[i - 1] ?? '';
      const isCur = i === this.typed.length + 1;
      sg.fillStyle(i === 0 ? 0xffedd5 : ch ? 0xdff7e5 : 0xf6efe0, 1);
      sg.fillRoundedRect(sx, slotY - 26, boxW, 52, 10);
      sg.lineStyle(isCur ? 3.5 : 2, isCur ? PALETTE.carrot : i === 0 ? PALETTE.carrotDark : 0xbca98b, 1);
      sg.strokeRoundedRect(sx, slotY - 26, boxW, 52, 10);
      if (ch) {
        this.layer.add(
          this.add.text(sx + boxW / 2, slotY, ch, textStyle(30, i === 0 ? PALETTE.carrotDark : PALETTE.ink, FONT_EN)).setOrigin(0.5),
        );
      }
      sx += boxW + gap;
    }

    // 软键盘（同时支持实体键盘）
    const kbTop = slotY + (portrait ? 64 : 50);
    const keyW = Math.min(portrait ? 58 : 66, Math.floor((pw - 44 - 9 * 6) / 10));
    const keyH = portrait ? 62 : 48;
    const keyGap = 6;
    KEY_ROWS.forEach((row, rIdx) => {
      const rowW = row.length * keyW + (row.length - 1) * keyGap;
      const rx0 = W / 2 - rowW / 2;
      const ry = kbTop + rIdx * (keyH + 8) + keyH / 2;
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        this.layer.add(
          makeButton(this, rx0 + c * (keyW + keyGap) + keyW / 2, ry, keyW, keyH, ch, () => this.pushChar(ch), {
            fill: PALETTE.white,
            textColor: PALETTE.ink,
            fontSize: portrait ? 28 : 24,
            radius: 10,
          }),
        );
      }
    });

    // 底部操作条
    const btnY = y0 + ph - 44;
    this.layer.add(
      makeButton(this, W / 2 - 210, btnY, 150, 50, '💡 提示字母', () => this.giveHint(), {
        fill: PALETTE.sun,
        textColor: PALETTE.ink,
        fontSize: 19,
      }),
    );
    this.layer.add(
      makeButton(this, W / 2 - 42, btnY, 130, 50, '⌫ 退格', () => this.backspace(), {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 19,
      }),
    );
    this.layer.add(
      makeButton(this, W / 2 + 160, btnY, 210, 50, '确认提交 ↵', () => this.submit(), {
        fill: this.typed.length === q.length - 1 ? PALETTE.good : PALETTE.carrot,
        fontSize: 21,
      }),
    );
  }

  private showSummary(): void {
    ctx().platform.sfx.play('win');
    const engine = ctx().engine;
    const now = ctx().platform.now();
    const xp = Math.min(420, 80 + this.correct * 28);
    const stars = this.correct >= 9 ? 3 : this.correct >= 6 ? 2 : 1;
    engine.addXp(xp);
    engine.saveLevel('first-letter-cloze', stars, this.score);
    engine.logSession({
      level: 'first-letter-cloze',
      at: now,
      result: 'win',
      stars,
      secs: Math.max(1, Math.round((now - this.startedAt) / 1000)),
      answers: this.questions.length,
      perfect: this.correct,
      missed: this.questions.length - this.correct,
      wrong: this.questions.length - this.correct,
      reactMs: 4500,
      combo: this.bestCombo,
      score: this.score,
    });
    syncStreakFreeze(engine, now);
    ctx().save();
    track('first_letter_end', { score: this.score, correct: this.correct });

    const W = viewW(this);
    const H = viewH(this);
    const pw = Math.min(W - 36, 520);
    const ph = 370;
    const x0 = W / 2 - pw / 2;
    const y0 = H / 2 - ph / 2;
    const g = this.add.graphics();
    drawBoard(g, x0, y0, pw, ph, 26);
    this.layer.add(g);

    this.layer.add(this.add.text(W / 2, y0 + 50, '📝 首字母填空战通关！', textStyle(32, PALETTE.good)).setOrigin(0.5));
    this.layer.add(this.add.text(W / 2, y0 + 114, `${this.score} 分`, textStyle(52, PALETTE.ink, FONT_EN)).setOrigin(0.5));
    this.layer.add(
      this.add
        .text(W / 2, y0 + 176, `完成 ${this.correct}/${this.questions.length} 题 · 最高连击 ×${this.bestCombo} · +${xp} 经验`, textStyle(19, PALETTE.inkSoft))
        .setOrigin(0.5),
    );
    this.layer.add(
      makeButton(this, W / 2 - 104, y0 + ph - 58, 186, 54, '再刷 10 题', () => this.scene.restart(), {
        fill: PALETTE.carrot,
        fontSize: 21,
      }),
    );
    this.layer.add(
      makeButton(this, W / 2 + 104, y0 + ph - 58, 186, 54, '回首页', () => this.scene.start('menu'), {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 21,
      }),
    );
  }
}
