import Phaser from 'phaser';
import { buildAudioRadioPlaylist, type RadioTrack } from '../../core/modes/audio-radio';
import { syncStreakFreeze } from '../../core/rewards';
import { createRng } from '../../core/rng';
import { track } from '../analytics';
import { ctx } from '../context';
import {
  FONT_EN,
  FONT_PLAIN,
  isPortrait,
  PALETTE,
  setupCamera,
  textStyle,
  viewH,
  viewW,
} from '../theme';
import { makeButton } from '../ui/widgets';

/**
 * 随车 / 睡前护眼磨耳朵纯音频电台：
 * 暗夜暖光低眩光界面 + 超大盲点按钮，自动循环：
 * 英文朗读两遍 → 2.2秒思考停顿 → 揭晓中文与例句 → 自动下一词
 */
export class AudioRadioScene extends Phaser.Scene {
  private tracks: RadioTrack[] = [];
  private index = 0;
  private playing = true;
  private autoPlay = true;
  private knownCount = 0;
  private timers: Phaser.Time.TimerEvent[] = [];
  private stageText!: Phaser.GameObjects.Text;
  private wordText!: Phaser.GameObjects.Text;
  private zhText!: Phaser.GameObjects.Text;
  private sentText!: Phaser.GameObjects.Text;
  private progressText!: Phaser.GameObjects.Text;
  private playBtn?: Phaser.GameObjects.Container;
  private autoBtn?: Phaser.GameObjects.Container;

  constructor() {
    super('audio-radio');
  }

  create(): void {
    setupCamera(this);
    ctx().platform.music.setMood('off'); // 磨耳朵模式关闭背景乐，突出纯正人声

    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    this.tracks = buildAudioRadioPlaylist(ctx().engine, ctx().platform.now(), createRng(seed), 20);
    this.index = 0;
    this.playing = true;
    this.autoPlay = true;
    this.knownCount = 0;
    this.clearTimers();

    // 护眼暗夜暖光背景（降低蓝光与刺眼白底）
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x0f172a, 0x0f172a, 0x1e293b, 0x1e293b, 1);
    bg.fillRect(0, 0, W, H);
    for (let i = 0; i < 24; i++) {
      bg.fillStyle(0xfef08a, 0.25 + (i % 3) * 0.15);
      bg.fillCircle((i * 193) % W, (i * 107) % Math.round(H * 0.65), 1.5 + (i % 2));
    }

    makeButton(this, 68, 44, 108, 44, '退出', () => this.exitRadio(), {
      fill: 0x334155,
      textColor: 0xf1f5f9,
      fontSize: 19,
    });

    this.add.text(W / 2, 42, '🎧 护眼磨耳朵电台', textStyle(portrait ? 28 : 30, 0xfef08a)).setOrigin(0.5);
    this.progressText = this.add
      .text(W - 28, 42, '', textStyle(20, 0x94a3b8, FONT_EN))
      .setOrigin(1, 0.5);

    // 中央柔和暗卡
    const cw = Math.min(W - 36, 620);
    const ch = portrait ? 380 : 270;
    const cy = portrait ? H * 0.36 : H * 0.42;
    const card = this.add.graphics();
    card.fillStyle(0x1e293b, 0.92);
    card.fillRoundedRect(W / 2 - cw / 2, cy - ch / 2, cw, ch, 26);
    card.lineStyle(3, 0x475569, 0.9);
    card.strokeRoundedRect(W / 2 - cw / 2, cy - ch / 2, cw, ch, 26);

    this.stageText = this.add.text(W / 2, cy - ch / 2 + 36, '🌙 闭眼听发音，脑海里想中文……', textStyle(19, 0x93c5fd)).setOrigin(0.5);
    this.wordText = this.add.text(W / 2, cy - 30, '', textStyle(portrait ? 58 : 54, 0xfef3c7, FONT_EN)).setOrigin(0.5);
    this.zhText = this.add.text(W / 2, cy + 44, '', textStyle(30, 0x86efac, FONT_PLAIN)).setOrigin(0.5);
    this.sentText = this.add
      .text(W / 2, cy + ch / 2 - 44, '', textStyle(18, 0xcbd5e1, FONT_EN, { align: 'center', wordWrap: { width: cw - 48 } }))
      .setOrigin(0.5);

    // 超大护眼盲点操作区（坐车不看屏也能盲按）
    const actY = portrait ? H * 0.68 : H * 0.78;
    const bigW = portrait ? (W - 56) / 2 : 250;
    const bigH = portrait ? 116 : 86;
    makeButton(this, W / 2 - bigW / 2 - 10, actY, bigW, bigH, '🔁 再听一遍', () => this.playCurrentTrack(), {
      fill: 0x334155,
      textColor: 0xfef3c7,
      fontSize: 25,
      radius: 22,
    });
    makeButton(this, W / 2 + bigW / 2 + 10, actY, bigW, bigH, '✅ 记住了 → 下一词', () => this.markKnownAndNext(), {
      fill: 0x15803d,
      textColor: PALETTE.white,
      fontSize: 23,
      radius: 22,
    });

    this.renderFooterControls();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.clearTimers());
    this.playCurrentTrack();
  }

  private renderFooterControls(): void {
    this.playBtn?.destroy();
    this.autoBtn?.destroy();
    const W = viewW(this);
    const H = viewH(this);
    const y = H - 54;
    this.playBtn = makeButton(
      this,
      W / 2 - 110,
      y,
      196,
      48,
      this.playing ? '⏸️ 暂停电台' : '▶️ 继续播放',
      () => {
        this.playing = !this.playing;
        this.clearTimers();
        this.renderFooterControls();
        if (this.playing) this.playCurrentTrack();
      },
      { fill: 0x475569, textColor: 0xf8fafc, fontSize: 19 },
    );
    this.autoBtn = makeButton(
      this,
      W / 2 + 110,
      y,
      196,
      48,
      this.autoPlay ? '🔄 自动切词：开' : '🔄 自动切词：关',
      () => {
        this.autoPlay = !this.autoPlay;
        this.renderFooterControls();
      },
      { fill: this.autoPlay ? 0x2563eb : 0x334155, textColor: 0xf8fafc, fontSize: 19 },
    );
  }

  private clearTimers(): void {
    for (const t of this.timers) t.remove(false);
    this.timers = [];
  }

  private speakZh(zh: string): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance(zh);
        u.lang = 'zh-CN';
        u.rate = 0.95;
        window.speechSynthesis.speak(u);
      }
    } catch {
      // ignore if browser has no zh TTS
    }
  }

  private playCurrentTrack(): void {
    this.clearTimers();
    if (!this.tracks.length) return;
    const t = this.tracks[this.index % this.tracks.length];
    this.progressText.setText(`${(this.index % this.tracks.length) + 1}/${this.tracks.length} · 已听 ${this.knownCount}`);
    this.stageText.setText('🔊 听发音，先在脑海里回想中文意思……');
    this.wordText.setText(t.en);
    this.zhText.setText('• • •');
    this.sentText.setText('');

    ctx().platform.speech.say(t.en, { interrupt: true, rate: 0.92 });

    // 第 2 遍慢速重读
    this.timers.push(
      this.time.delayedCall(1500, () => {
        if (!this.playing) return;
        ctx().platform.speech.say(t.en, { interrupt: false, rate: 0.8 });
      }),
    );

    // 停顿思考后揭晓中文 + 朗读例句
    this.timers.push(
      this.time.delayedCall(3400, () => {
        if (!this.playing) return;
        this.stageText.setText('✨ 揭晓释义与例句');
        this.zhText.setText(t.zh);
        this.speakZh(t.zh.split(/[；;，,]/)[0]);
        if (t.sentence) {
          this.sentText.setText(t.sentence);
          this.timers.push(
            this.time.delayedCall(1500, () => {
              if (!this.playing) return;
              ctx().platform.speech.say(t.sentence!, { interrupt: false, rate: 0.92 });
            }),
          );
        }
      }),
    );

    // 自动切下一词
    this.timers.push(
      this.time.delayedCall(t.sentence ? 8400 : 5800, () => {
        if (!this.playing || !this.autoPlay) return;
        this.knownCount += 1;
        this.index = (this.index + 1) % this.tracks.length;
        this.playCurrentTrack();
      }),
    );
  }

  private markKnownAndNext(): void {
    const t = this.tracks[this.index % this.tracks.length];
    if (t) ctx().engine.record(t.wordId, 'recognize', 'perfect', ctx().platform.now(), 2.5);
    this.knownCount += 1;
    ctx().platform.sfx.play('correct');
    this.index = (this.index + 1) % this.tracks.length;
    this.playing = true;
    this.renderFooterControls();
    this.playCurrentTrack();
  }

  private exitRadio(): void {
    this.clearTimers();
    if (this.knownCount >= 3) {
      const xp = Math.min(200, this.knownCount * 15);
      ctx().engine.addXp(xp);
      syncStreakFreeze(ctx().engine, ctx().platform.now());
      ctx().save();
      track('audio_radio_end', { count: this.knownCount, xp });
    }
    this.scene.start('menu');
  }
}
