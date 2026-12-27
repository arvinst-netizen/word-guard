import Phaser from 'phaser';
import { getCourse } from '../../core/content/levels';
import { wordById, WORDS, type Word } from '../../core/content/words';
import { createRng, shuffle } from '../../core/rng';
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

type DuelPool = 'seen' | 'yle-starters' | 'yle-movers' | 'yle-flyers' | 'ket' | 'sh-zhongkao';

interface DuelQuestion {
  word: Word;
  options: string[];
  answer: number;
}

const POOL_OPTIONS: { id: DuelPool; label: string }[] = [
  { id: 'seen', label: '已学过的词' },
  { id: 'yle-starters', label: 'Starters' },
  { id: 'yle-movers', label: 'Movers' },
  { id: 'yle-flyers', label: 'Flyers' },
  { id: 'ket', label: 'KET' },
  { id: 'sh-zhongkao', label: '上海中考' },
];

export class DuelScene extends Phaser.Scene {
  private pool: DuelPool = 'seen';
  private totalRounds = 10;
  private handicap = true;
  private layer!: Phaser.GameObjects.Container;
  private questions: DuelQuestion[] = [];
  private round = 0;
  private scores: [number, number] = [0, 0];
  private locked: [boolean, boolean] = [false, false];
  private roundDone = false;
  private onKeyDown?: (e: KeyboardEvent) => void;
  private currentPick?: (player: 0 | 1, optIdx: number) => void;

  constructor() {
    super('duel');
  }

  create(): void {
    setupCamera(this);
    drawBackdrop(this);
    ctx().platform.music.setMood('calm');
    this.layer = this.add.container(0, 0);
    this.currentPick = undefined;

    this.onKeyDown = (e: KeyboardEvent) => {
      if (!this.currentPick || e.ctrlKey || e.metaKey || e.altKey) return;
      const p1Idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (p1Idx >= 0) {
        e.preventDefault();
        this.currentPick(0, p1Idx);
        return;
      }
      const p2Idx = ['7', '8', '9', '0'].indexOf(e.key);
      if (p2Idx >= 0) {
        e.preventDefault();
        this.currentPick(1, p2Idx);
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.onKeyDown) {
        window.removeEventListener('keydown', this.onKeyDown);
        this.onKeyDown = undefined;
      }
    });

    this.showSetup();
  }

  private resolvePoolWords(): Word[] {
    const engine = ctx().engine;
    let ids: string[];
    if (this.pool === 'seen') {
      ids = engine.seenWordIds().filter((id) => WORDS.some((w) => w.id === id));
      if (ids.length < 12) {
        const pad = getCourse('yle-starters').units.flatMap((u) => u.words);
        ids = [...new Set([...ids, ...pad])];
      }
    } else {
      ids = [...new Set(getCourse(this.pool).units.flatMap((u) => u.words))];
    }
    return ids.map((id) => wordById(id));
  }

  private buildQuestions(): DuelQuestion[] {
    const rng = createRng((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    const words = shuffle(this.resolvePoolWords(), rng);
    const picked = words.slice(0, Math.min(this.totalRounds, words.length));
    return picked.map((word) => {
      const usedMeanings = new Set(word.meanings);
      const distractors: string[] = [];
      for (const other of shuffle(words, rng)) {
        if (other.id === word.id) continue;
        if (other.meanings.some((m) => usedMeanings.has(m)) || distractors.includes(other.short)) continue;
        distractors.push(other.short);
        for (const m of other.meanings) usedMeanings.add(m);
        if (distractors.length === 3) break;
      }
      const options = shuffle([word.short, ...distractors], rng);
      return { word, options, answer: options.indexOf(word.short) };
    });
  }

  private showSetup(): void {
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    this.layer.removeAll(true);
    this.currentPick = undefined;

    makeButton(this, 72, portrait ? 56 : 44, 112, 52, '返回', () => this.scene.start('menu'), {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 22,
    });

    const pw = Math.min(W - 36, 680);
    const ph = portrait ? 620 : 570;
    const x0 = W / 2 - pw / 2;
    const y0 = H / 2 - ph / 2 + (portrait ? 16 : 10);
    const g = this.add.graphics();
    drawBoard(g, x0, y0, pw, ph, 26);
    this.layer.add(g);

    this.layer.add(this.add.text(W / 2, y0 + 46, '同屏亲子 / 双人抢答 PK', textStyle(36)).setOrigin(0.5));
    this.layer.add(
      this.add
        .text(
          W / 2,
          y0 + 88,
          portrait ? '手机/平板上下分屏抢答，谁先点对得分！' : '电脑左右分屏抢答（孩子键 1-4，家长键 7-0，也支持点击）',
          textStyle(17, PALETTE.inkSoft, undefined, { wordWrap: { width: pw - 40 }, align: 'center' }),
        )
        .setOrigin(0.5),
    );

    this.layer.add(this.add.text(x0 + 30, y0 + 138, '选词库', textStyle(22)).setOrigin(0, 0.5));
    const pCols = 3;
    const pBtnW = Math.floor((pw - 60 - (pCols - 1) * 10) / pCols);
    POOL_OPTIONS.forEach((opt, i) => {
      const col = i % pCols;
      const row = Math.floor(i / pCols);
      const bx = x0 + 30 + col * (pBtnW + 10) + pBtnW / 2;
      const by = y0 + 184 + row * 56;
      const active = this.pool === opt.id;
      this.layer.add(
        makeButton(
          this,
          bx,
          by,
          pBtnW,
          46,
          opt.label,
          () => {
            this.pool = opt.id;
            this.showSetup();
          },
          { fill: active ? PALETTE.carrot : PALETTE.board, textColor: active ? PALETTE.white : PALETTE.ink, fontSize: 18 },
        ),
      );
    });

    const secY = y0 + 308;
    this.layer.add(this.add.text(x0 + 30, secY, '题数', textStyle(22)).setOrigin(0, 0.5));
    [10, 15].forEach((n, i) => {
      const active = this.totalRounds === n;
      this.layer.add(
        makeButton(
          this,
          x0 + 160 + i * 136,
          secY,
          120,
          46,
          `${n} 题`,
          () => {
            this.totalRounds = n;
            this.showSetup();
          },
          { fill: active ? PALETTE.carrot : PALETTE.board, textColor: active ? PALETTE.white : PALETTE.ink, fontSize: 20 },
        ),
      );
    });

    const handY = secY + 74;
    this.layer.add(this.add.text(x0 + 30, handY, '亲子让步', textStyle(22)).setOrigin(0, 0.5));
    [
      { val: true, label: '家长晚 1 秒出牌' },
      { val: false, label: '公平同时抢答' },
    ].forEach((opt, i) => {
      const active = this.handicap === opt.val;
      const bw = Math.min(220, (pw - 160) / 2);
      this.layer.add(
        makeButton(
          this,
          x0 + 150 + bw / 2 + i * (bw + 12),
          handY,
          bw,
          48,
          opt.label,
          () => {
            this.handicap = opt.val;
            this.showSetup();
          },
          { fill: active ? 0x5b8def : PALETTE.board, textColor: active ? PALETTE.white : PALETTE.ink, fontSize: 18 },
        ),
      );
    });

    this.layer.add(
      makeButton(
        this,
        W / 2,
        y0 + ph - 58,
        280,
        74,
        '开始双人 PK！',
        () => {
          this.questions = this.buildQuestions();
          this.round = 0;
          this.scores = [0, 0];
          track('duel_start', { pool: this.pool, rounds: this.totalRounds, handicap: this.handicap });
          this.showRound();
        },
        { fontSize: 32 },
      ),
    );
  }

  private showRound(): void {
    if (this.round >= this.questions.length) {
      this.showResult();
      return;
    }
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    const teen = isTeenSkin();
    this.layer.removeAll(true);
    this.locked = [false, this.handicap];
    this.roundDone = false;

    const q = this.questions[this.round];
    const headerCol = teen ? PALETTE.white : PALETTE.ink;

    // Top bar
    const topY = portrait ? 48 : 38;
    this.layer.add(
      makeButton(this, 68, topY, 102, 46, '退出', () => this.showSetup(), {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 20,
      }),
    );
    this.layer.add(
      this.add.text(W / 2, topY, `第 ${this.round + 1} / ${this.questions.length} 题`, textStyle(26, headerCol)).setOrigin(0.5),
    );

    // Center prompt board
    const qW = portrait ? W - 40 : Math.min(600, W - 260);
    const qH = portrait ? 136 : 120;
    const qY = portrait ? H * 0.44 : 138;
    const qg = this.add.graphics();
    drawBoard(qg, W / 2 - qW / 2, qY - qH / 2, qW, qH, 22);
    this.layer.add(qg);

    const enTxt = this.add.text(W / 2 + 28, qY, q.word.en, textStyle(portrait ? 58 : 54, PALETTE.ink, FONT_EN)).setOrigin(0.5);
    if (enTxt.width > qW - 140) enTxt.setScale((qW - 140) / enTxt.width);
    this.layer.add(enTxt);
    this.layer.add(
      makeSpeakerButton(this, enTxt.x - enTxt.displayWidth / 2 - 48, qY, 62, () =>
        ctx().platform.speech.say(q.word.en, { interrupt: true }),
      ),
    );
    ctx().platform.speech.say(q.word.en, { interrupt: true });

    const playerBtns: [Phaser.GameObjects.Container[], Phaser.GameObjects.Container[]] = [[], []];
    const statusTexts: [Phaser.GameObjects.Text, Phaser.GameObjects.Text] = [
      this.add.text(0, 0, ''),
      this.add.text(0, 0, ''),
    ];

    const renderPlayerZone = (p: 0 | 1) => {
      const isP1 = p === 0;
      const accent = isP1 ? PALETTE.carrot : 0x5b8def;
      const name = isP1 ? '孩子 (P1)' : '家长 / 对手 (P2)';
      const zx = portrait ? 20 : isP1 ? 24 : W / 2 + 12;
      const zw = portrait ? W - 40 : W / 2 - 36;
      const zy = portrait ? (isP1 ? H * 0.56 : 86) : 226;
      const zh = portrait ? H * 0.4 : H - 252;

      const bg = this.add.graphics();
      drawBoard(bg, zx, zy, zw, zh, 22, isP1 ? 0xfff5e6 : 0xeef6ff);
      bg.lineStyle(5, accent, 1);
      bg.strokeRoundedRect(zx, zy, zw, zh, 22);
      this.layer.add(bg);

      this.layer.add(
        this.add.text(zx + 22, zy + 28, `${name}  ·  ${this.scores[p]} 分`, textStyle(22, accent)).setOrigin(0, 0.5),
      );
      const st = this.add
        .text(
          zx + zw - 22,
          zy + 28,
          !isP1 && this.handicap ? '让步 1 秒…' : portrait ? '抢答！' : isP1 ? '按键 1-4' : '按键 7-0',
          textStyle(17, PALETTE.inkSoft),
        )
        .setOrigin(1, 0.5);
      this.layer.add(st);
      statusTexts[p] = st;

      const cols = 2;
      const bw = Math.floor((zw - 42) / cols);
      const bh = Math.min(92, Math.floor((zh - 94) / 2));
      const startY = zy + 62;

      q.options.forEach((opt, idx) => {
        const bx = zx + 14 + (idx % 2) * (bw + 14) + bw / 2;
        const by = startY + Math.floor(idx / 2) * (bh + 14) + bh / 2;
        const keyHint = !portrait ? `${isP1 ? idx + 1 : idx === 3 ? 0 : idx + 7}. ` : '';
        const btn = makeButton(this, bx, by, bw, bh, `${keyHint}${opt}`, () => handlePick(p, idx), {
          fill: PALETTE.white,
          textColor: PALETTE.ink,
          fontSize: portrait ? 24 : 26,
          family: FONT_PLAIN,
        });
        if (!isP1 && this.handicap) btn.setAlpha(0.5);
        playerBtns[p].push(btn);
        this.layer.add(btn);
      });
    };

    const handlePick = (p: 0 | 1, optIdx: number) => {
      if (this.roundDone || this.locked[p]) return;
      if (optIdx < 0 || optIdx >= q.options.length) return;
      const btn = playerBtns[p][optIdx];
      if (optIdx === q.answer) {
        this.roundDone = true;
        this.scores[p] += 100;
        ctx().platform.sfx.play('correct');
        statusTexts[p].setText('抢答成功 +100！').setColor('#2fa866');
        const g = this.add.graphics();
        g.lineStyle(8, PALETTE.good, 1);
        g.strokeRoundedRect(btn.x - btn.width / 2 - 4, btn.y - (btn.height - 6) / 2 - 4, btn.width + 8, btn.height + 2, 20);
        this.layer.add(g);
        this.time.delayedCall(950, () => {
          this.round++;
          this.showRound();
        });
      } else {
        this.locked[p] = true;
        ctx().platform.sfx.play('wrong');
        statusTexts[p].setText('选错了，本轮锁定').setColor('#e0484d');
        playerBtns[p].forEach((b) => b.setAlpha(0.45));
        const g = this.add.graphics();
        g.lineStyle(6, PALETTE.bad, 1);
        g.strokeRoundedRect(btn.x - btn.width / 2 - 3, btn.y - (btn.height - 6) / 2 - 3, btn.width + 6, btn.height, 20);
        this.layer.add(g);
        if (this.locked[0] && this.locked[1]) {
          this.roundDone = true;
          this.layer.add(
            this.add
              .text(W / 2, qY + qH / 2 + 22, `正确答案：${q.word.short}`, textStyle(24, PALETTE.good, FONT_PLAIN, { stroke: '#ffffff', strokeThickness: 6 }))
              .setOrigin(0.5),
          );
          this.time.delayedCall(1250, () => {
            this.round++;
            this.showRound();
          });
        }
      }
    };

    renderPlayerZone(0);
    renderPlayerZone(1);
    this.currentPick = handlePick;

    if (this.handicap) {
      this.time.delayedCall(1000, () => {
        if (this.roundDone) return;
        this.locked[1] = false;
        playerBtns[1].forEach((b) => b.setAlpha(1));
        statusTexts[1].setText(portrait ? '可以抢答！' : '按键 7-0');
      });
    }
  }

  private showResult(): void {
    const W = viewW(this);
    const H = viewH(this);
    this.layer.removeAll(true);
    this.currentPick = undefined;
    ctx().platform.sfx.play('win');

    const pw = Math.min(W - 40, 600);
    const ph = 420;
    const x0 = W / 2 - pw / 2;
    const y0 = H / 2 - ph / 2;
    const g = this.add.graphics();
    drawBoard(g, x0, y0, pw, ph, 26);
    this.layer.add(g);

    const [s1, s2] = this.scores;
    const headline = s1 > s2 ? '孩子获胜啦！' : s2 > s1 ? '家长 / 对手获胜！' : '势均力敌 · 平局！';
    this.layer.add(this.add.text(W / 2, y0 + 62, headline, textStyle(42, PALETTE.carrotDark)).setOrigin(0.5));
    this.layer.add(this.add.text(W / 2, y0 + 148, `孩子 (P1)：${s1} 分`, textStyle(32, PALETTE.carrot)).setOrigin(0.5));
    this.layer.add(this.add.text(W / 2, y0 + 206, `家长 / 对手 (P2)：${s2} 分`, textStyle(32, 0x5b8def)).setOrigin(0.5));
    this.layer.add(
      this.add.text(W / 2, y0 + 266, `共抢答 ${this.questions.length} 题 · 太精彩了！`, textStyle(20, PALETTE.inkSoft)).setOrigin(0.5),
    );

    const by = y0 + ph - 58;
    this.layer.add(
      makeButton(this, W / 2 - 170, by, 150, 62, '回首页', () => this.scene.start('menu'), {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 24,
      }),
    );
    this.layer.add(
      makeButton(this, W / 2, by, 150, 62, '换设置', () => this.showSetup(), {
        fill: PALETTE.sun,
        textColor: PALETTE.ink,
        fontSize: 24,
      }),
    );
    this.layer.add(
      makeButton(
        this,
        W / 2 + 170,
        by,
        150,
        62,
        '再来一局',
        () => {
          this.questions = this.buildQuestions();
          this.round = 0;
          this.scores = [0, 0];
          this.showRound();
        },
        { fontSize: 24 },
      ),
    );
  }
}
