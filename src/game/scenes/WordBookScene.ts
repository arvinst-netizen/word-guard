import Phaser from 'phaser';
import { setArtStage } from '../../core/content/art';
import {
  ALBUM_THEMES,
  BOOK_ENTRIES,
  entriesForTheme,
  themeDef,
  type AlbumThemeId,
} from '../../core/content/themes';
import { wordFamily } from '../../core/content/word-families';
import { speakTexts, wordById } from '../../core/content/words';
import type { Mastery } from '../../core/learning/engine';
import { collectionCounts, wordCardState } from '../../core/rewards';
import { ctx } from '../context';
import { ICON_CREDITS } from '../pictures';
import { isSpeechRecSupported, listenForWord, stopSpeechRec } from '../speech-rec';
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
import { openTextDialog } from '../ui/dialog';
import { makeIcon } from '../ui/icons';
import { makeButton, makePicture } from '../ui/widgets';

const MASTERY_BADGE: Record<Mastery, [string, number]> = {
  new: ['没见过', 0xb7a88c],
  learning: ['在学', PALETTE.carrot],
  familiar: ['眼熟', 0x5b8def],
  mastered: ['会了', PALETTE.good],
};

const PAGE_KEY = 'wordbook:page';
const FILTER_KEY = 'wordbook:filter';
const QUERY_KEY = 'wordbook:query';
const THEME_KEY = 'wordbook:theme';
const SPEAK_KEY = 'wordbook:speakMode';
const PAGE_SIZE = 32;

type BookView = 'shelf' | 'all' | AlbumThemeId;
type BookFilter = 'all' | 'seen' | 'weak';

const FILTER_LABELS: Record<BookFilter, string> = {
  all: '筛选：全部',
  seen: '筛选：学过的',
  weak: '筛选：常错/待复习',
};

const FILTER_ORDER: BookFilter[] = ['all', 'seen', 'weak'];

export class WordBookScene extends Phaser.Scene {
  private confirmReset = false;

  constructor() {
    super('wordbook');
  }

  create(): void {
    setupCamera(this);
    setArtStage(null);
    this.confirmReset = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => stopSpeechRec());

    const view = ((this.registry.get(THEME_KEY) as BookView | undefined) ?? 'shelf') as BookView;
    if (view === 'shelf') {
      this.renderShelf();
    } else {
      this.renderVolume(view);
    }
  }

  private renderShelf(): void {
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    const engine = ctx().engine;
    drawBackdrop(this);
    ctx().platform.music.setMood('calm');

    const topY = portrait ? 60 : 44;
    makeButton(this, 74, topY, 116, 54, '返回', () => this.scene.start('menu'), {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 24,
    });
    const teen = isTeenSkin();
    this.add.text(W / 2, topY, '图鉴书架', textStyle(40, teen ? PALETTE.white : PALETTE.ink)).setOrigin(0.5);

    makeButton(
      this,
      W - (portrait ? 96 : 108),
      topY,
      portrait ? 150 : 170,
      50,
      '看全部词',
      () => {
        this.registry.set(THEME_KEY, 'all');
        this.registry.set(FILTER_KEY, 'all');
        this.registry.set(QUERY_KEY, '');
        this.registry.set(PAGE_KEY, 0);
        this.scene.restart();
      },
      { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 20 },
    );

    const now = ctx().platform.now();
    const weakCount = BOOK_ENTRIES.filter(({ w }) => this.isWeakOrDue(w.id, now)).length;
    const col = collectionCounts(engine);
    this.add
      .text(
        W / 2,
        portrait ? 108 : 80,
        `共 10 个主题分册 · 已收集 ${col.lit} / ${BOOK_ENTRIES.length} 张 · 金卡 ${col.gold} 张`,
        textStyle(20, teen ? 0xcbd5e1 : PALETTE.inkSoft),
      )
      .setOrigin(0.5);

    const barY = portrait ? 148 : 114;
    makeButton(
      this,
      W / 2 - (portrait ? 112 : 120),
      barY,
      portrait ? 210 : 220,
      44,
      `常错 / 待复习（${weakCount}）`,
      () => {
        this.registry.set(THEME_KEY, 'all');
        this.registry.set(FILTER_KEY, 'weak');
        this.registry.set(QUERY_KEY, '');
        this.registry.set(PAGE_KEY, 0);
        this.scene.restart();
      },
      { fill: weakCount > 0 ? 0xffe4cc : PALETTE.board, textColor: PALETTE.ink, fontSize: 18 },
    );
    makeButton(
      this,
      W / 2 + (portrait ? 112 : 120),
      barY,
      portrait ? 180 : 190,
      44,
      '搜索单词',
      () => this.openSearch(true),
      { fill: 0xe8f3ff, textColor: PALETTE.ink, fontSize: 18 },
    );

    const cols = portrait ? 2 : 5;
    const cw = portrait ? 320 : 230;
    const ch = portrait ? 138 : 194;
    const gapX = portrait ? 18 : 16;
    const gapY = portrait ? 14 : 14;
    const gridW = cols * cw + (cols - 1) * gapX;
    const x0 = (W - gridW) / 2;
    const y0 = portrait ? 184 : 148;

    ALBUM_THEMES.forEach((t, idx) => {
      const colIdx = idx % cols;
      const rowIdx = Math.floor(idx / cols);
      const cx = x0 + colIdx * (cw + gapX);
      const cy = y0 + rowIdx * (ch + gapY);

      const items = entriesForTheme(t.id);
      let lit = 0;
      let gold = 0;
      for (const { w } of items) {
        const st = wordCardState(engine, w.id);
        if (st !== 'none') lit++;
        if (st === 'gold') gold++;
      }

      const card = this.add.container(cx, cy);
      const g = this.add.graphics();
      drawBoard(g, 0, 0, cw, ch, 18, PALETTE.board);
      // Colored top/left book spine strip
      g.fillStyle(t.accent, 1);
      if (portrait) {
        g.fillRoundedRect(4, 4, 14, ch - 8, { tl: 14, bl: 14, tr: 0, br: 0 });
      } else {
        g.fillRoundedRect(4, 4, cw - 8, 16, { tl: 14, tr: 14, bl: 0, br: 0 });
      }
      card.add(g);

      const coverWord = wordById(t.coverWordId);
      const picX = portrait ? 68 : cw / 2;
      const picY = portrait ? ch / 2 : 64;
      const picSize = portrait ? 68 : 66;
      if (coverWord.picture) {
        card.add(makePicture(this, picX, picY, coverWord.picture, picSize));
      } else {
        card.add(makeIcon(this, 'star', picX, picY, 44, t.accent));
      }

      const titleX = portrait ? 116 : cw / 2;
      const titleY = portrait ? 40 : 118;
      card.add(
        this.add
          .text(titleX, titleY, t.title, textStyle(portrait ? 26 : 24, PALETTE.ink))
          .setOrigin(portrait ? 0 : 0.5, 0.5),
      );

      const statText = `已收 ${lit} / ${items.length}  ·  ★ ${gold}`;
      card.add(
        this.add
          .text(titleX, portrait ? 76 : 148, statText, textStyle(portrait ? 17 : 15, PALETTE.inkSoft, FONT_PLAIN))
          .setOrigin(portrait ? 0 : 0.5, 0.5),
      );

      // Progress bar
      const barX = portrait ? 116 : 20;
      const barY = portrait ? 104 : 172;
      const barW = portrait ? cw - 134 : cw - 40;
      const barH = 14;
      const pct = items.length ? Math.min(1, lit / items.length) : 0;
      const bg = this.add.graphics();
      bg.fillStyle(0xe2d7be, 1);
      bg.fillRoundedRect(barX, barY, barW, barH, 7);
      if (pct > 0) {
        bg.fillStyle(t.accent, 1);
        bg.fillRoundedRect(barX, barY, Math.max(12, barW * pct), barH, 7);
      }
      card.add(bg);

      card.setSize(cw, ch);
      card.setInteractive(new Phaser.Geom.Rectangle(0, 0, cw, ch), Phaser.Geom.Rectangle.Contains);
      card.on('pointerdown', () => {
        ctx().platform.sfx.play('tap');
        this.registry.set(THEME_KEY, t.id);
        this.registry.set(QUERY_KEY, '');
        this.registry.set(PAGE_KEY, 0);
        this.scene.restart();
      });
    });

    const rows = Math.ceil(ALBUM_THEMES.length / cols);
    const bottomY = y0 + rows * (ch + gapY) + 12;
    this.renderFooter(W, H, portrait, x0, gridW, bottomY);
  }

  private renderVolume(view: 'all' | AlbumThemeId): void {
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    const engine = ctx().engine;
    drawBackdrop(this);
    ctx().platform.music.setMood('calm');

    const topY = portrait ? 60 : 44;
    makeButton(
      this,
      78,
      topY,
      126,
      54,
      '‹ 书架',
      () => {
        this.registry.set(THEME_KEY, 'shelf');
        this.registry.set(PAGE_KEY, 0);
        this.scene.restart();
      },
      { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 22 },
    );

    const volumeEntries = entriesForTheme(view);
    const titleStr = view === 'all' ? '全部图鉴' : themeDef(view).title;
    this.add.text(W / 2, topY, titleStr, textStyle(38, isTeenSkin() ? PALETTE.white : PALETTE.ink)).setOrigin(0.5);

    let volLit = 0;
    let volGold = 0;
    let volLearning = 0;
    for (const { w } of volumeEntries) {
      const st = wordCardState(engine, w.id);
      if (st !== 'none') volLit++;
      if (st === 'gold') volGold++;
      if (engine.mastery(w.id, 'recognize') === 'learning') volLearning++;
    }
    this.add
      .text(
        W / 2,
        portrait ? 112 : 84,
        `已收集 ${volLit} / ${volumeEntries.length} 张 · 其中金卡 ${volGold} 张 · 在学 ${volLearning}`,
        textStyle(20, isTeenSkin() ? 0xcbd5e1 : PALETTE.inkSoft),
      )
      .setOrigin(0.5);

    const now = ctx().platform.now();
    const filter = ((this.registry.get(FILTER_KEY) as BookFilter | undefined) ?? 'all') as BookFilter;
    const query = ((this.registry.get(QUERY_KEY) as string | undefined) ?? '').trim();
    const qLower = query.toLowerCase();

    let filtered = volumeEntries;
    if (filter === 'seen') {
      filtered = filtered.filter(
        ({ w }) => engine.mastery(w.id, 'recognize') !== 'new' || engine.mastery(w.id, 'spell') !== 'new',
      );
    } else if (filter === 'weak') {
      filtered = filtered
        .filter(({ w }) => this.isWeakOrDue(w.id, now))
        .sort((a, b) => this.weakScore(b.w.id) - this.weakScore(a.w.id));
    }
    if (qLower) {
      filtered = filtered.filter(
        ({ w }) => w.en.toLowerCase().includes(qLower) || w.zh.includes(query),
      );
    }
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const page = Math.min(totalPages - 1, Math.max(0, (this.registry.get(PAGE_KEY) as number | undefined) ?? 0));
    this.registry.set(PAGE_KEY, page);

    const slice = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const navY = portrait ? 160 : 124;
    const emptyMsg = qLower
      ? `没找到包含"${query}"的词`
      : filter === 'weak'
        ? '目前没有常错或待复习的词，继续保持！'
        : '这一册还没有学过的词';
    const rangeLabel = slice.length
      ? qLower
        ? `搜索"${query}"：共 ${filtered.length} 个`
        : filter === 'weak'
          ? `常错 / 待复习：共 ${filtered.length} 个`
          : slice[0].from === slice[slice.length - 1].from
            ? slice[0].from
            : `${slice[0].from} – ${slice[slice.length - 1].from}`
      : emptyMsg;
    const litOnPage = slice.filter(({ w }) => wordCardState(engine, w.id) !== 'none').length;
    const navText = this.add
      .text(W / 2, navY, `${rangeLabel}   第 ${page + 1} / ${totalPages} 页 · 本页 ${litOnPage}/${slice.length}`, textStyle(20, PALETTE.ink))
      .setOrigin(0.5);
    const maxNavW = (portrait ? 300 : 330) * 2 - 100;
    if (navText.width > maxNavW) navText.setScale(maxNavW / navText.width);

    const turn = (delta: number) => {
      this.registry.set(PAGE_KEY, Math.max(0, Math.min(totalPages - 1, page + delta)));
      this.scene.restart();
    };

    makeButton(this, W / 2 - (portrait ? 300 : 330), navY, 70, 46, '‹', () => turn(-1), {
      fill: page > 0 ? PALETTE.carrot : 0xd9cdb0,
      fontSize: 30,
      disabled: page === 0,
    });
    makeButton(this, W / 2 + (portrait ? 300 : 330), navY, 70, 46, '›', () => turn(1), {
      fill: page < totalPages - 1 ? PALETTE.carrot : 0xd9cdb0,
      fontSize: 30,
      disabled: page >= totalPages - 1,
    });
    makeButton(
      this,
      W - (portrait ? 100 : 108),
      topY,
      portrait ? 176 : 186,
      50,
      FILTER_LABELS[filter],
      () => {
        const next = FILTER_ORDER[(FILTER_ORDER.indexOf(filter) + 1) % FILTER_ORDER.length];
        this.registry.set(FILTER_KEY, next);
        this.registry.set(PAGE_KEY, 0);
        this.scene.restart();
      },
      { fill: filter === 'weak' ? 0xffe4cc : PALETTE.board, textColor: PALETTE.ink, fontSize: 18 },
    );
    makeButton(
      this,
      W - (portrait ? 236 : 254),
      topY,
      86,
      50,
      query ? '清搜索' : '搜词',
      () => {
        if (query) {
          this.registry.set(QUERY_KEY, '');
          this.registry.set(PAGE_KEY, 0);
          this.scene.restart();
        } else {
          this.openSearch(false);
        }
      },
      { fill: query ? 0xffd6d6 : 0xe8f3ff, textColor: PALETTE.ink, fontSize: 18 },
    );

    const speakMode = isSpeechRecSupported() && this.registry.get(SPEAK_KEY) === true;
    const speakStatus = this.add
      .text(W / 2, H - (portrait ? 120 : 88), '', textStyle(22, PALETTE.white, FONT_PLAIN, { backgroundColor: '#4a2f1be6', padding: { x: 16, y: 8 } }))
      .setOrigin(0.5)
      .setDepth(80)
      .setVisible(false);

    if (isSpeechRecSupported()) {
      makeButton(
        this,
        portrait ? 186 : 210,
        topY,
        portrait ? 114 : 124,
        50,
        speakMode ? '🎤 跟读开' : '🎤 跟读',
        () => {
          stopSpeechRec();
          this.registry.set(SPEAK_KEY, !speakMode);
          this.scene.restart();
        },
        { fill: speakMode ? PALETTE.good : PALETTE.board, textColor: speakMode ? PALETTE.white : PALETTE.ink, fontSize: 18 },
      );
    }

    const cols = portrait ? 4 : 8;
    const cw = portrait ? 162 : 146;
    const ch = portrait ? 108 : 110;
    const gap = portrait ? 10 : 8;
    const gridW = cols * cw + (cols - 1) * gap;
    const x0 = (W - gridW) / 2;
    let y0 = navY + 32;

    slice.forEach(({ w }, idx) => {
      const colIdx = idx % cols;
      const rowIdx = Math.floor(idx / cols);
      const cx = x0 + colIdx * (cw + gap);
      const cy = y0 + rowIdx * (ch + gap);
      const rec = engine.mastery(w.id, 'recognize');
      const spl = engine.mastery(w.id, 'spell');
      const card = this.add.container(cx, cy);
      const g = this.add.graphics();
      const state = wordCardState(engine, w.id);

      drawBoard(g, 0, 0, cw, ch, 14, state === 'gold' ? 0xffe998 : state === 'lit' ? PALETTE.board : 0xe9e1ca);
      if (state === 'gold') {
        g.lineStyle(5, PALETTE.sun, 1);
        g.strokeRoundedRect(3, 3, cw - 6, ch - 6, 12);
      }
      if (state !== 'none') {
        g.fillStyle(PALETTE.ink, 1);
        g.fillCircle(cw - 16, 16, 13);
        g.fillStyle(state === 'gold' ? PALETTE.sun : PALETTE.good, 1);
        g.fillCircle(cw - 16, 16, 10);
      }
      card.add(g);

      if (state !== 'none') {
        card.add(
          makeIcon(
            this,
            state === 'gold' ? 'star' : 'check',
            cw - 16,
            16,
            state === 'gold' ? 15 : 14,
            state === 'gold' ? PALETTE.ink : PALETTE.white,
          ),
        );
      }
      if (w.picture) {
        const pic = makePicture(this, 30, 26, w.picture, 30);
        if ('setAlpha' in pic && typeof pic.setAlpha === 'function') {
          (pic as Phaser.GameObjects.Image).setAlpha(state === 'none' ? 0.3 : 1);
        }
        card.add(pic);
      }

      const zh = this.add.text(w.picture ? 54 : 12, 26, w.short, textStyle(16, PALETTE.inkSoft, FONT_PLAIN)).setOrigin(0, 0.5);
      const maxZhW = cw - (w.picture ? 62 : 20);
      if (zh.width > maxZhW) zh.setScale(maxZhW / zh.width);
      card.add(zh);

      const enSize = Math.min(28, Math.floor((cw - 20) / (w.en.length * 0.52)));
      card.add(this.add.text(cw / 2, 58, w.en, textStyle(enSize, state === 'none' ? PALETTE.inkSoft : PALETTE.ink, FONT_EN)).setOrigin(0.5));

      const drawPill = (px: number, m: Mastery) => {
        const [label, color] = MASTERY_BADGE[m];
        const pg = this.add.graphics();
        const pw = (cw - 26) / 2;
        pg.fillStyle(color, 1);
        pg.fillRoundedRect(px, ch - 30, pw, 22, 11);
        card.add(pg);
        card.add(this.add.text(px + pw / 2, ch - 19, label, textStyle(14, PALETTE.white)).setOrigin(0.5));
      };
      drawPill(9, rec);
      drawPill(cw / 2 + 4, spl);

      card.setSize(cw, ch);
      card.setInteractive(new Phaser.Geom.Rectangle(0, 0, cw, ch), Phaser.Geom.Rectangle.Contains);
      card.on('pointerup', () => {
        const [first, ...rest] = speakTexts(w);
        ctx().platform.speech.say(first);
        for (const t of rest) ctx().platform.speech.say(t, { interrupt: false });
        if (!speakMode) {
          const fam = wordFamily(w.id);
          if (fam.length) {
            const famText = `词族联想（${w.en}）：${fam.slice(0, 4).map((f) => `${f.en} ${f.short}`).join(' · ')}`;
            speakStatus.setVisible(true).setStyle({ backgroundColor: '#2563ebee' }).setText(famText);
            if (speakStatus.width > W - 36) speakStatus.setScale((W - 36) / speakStatus.width);
            else speakStatus.setScale(1);
            this.time.delayedCall(3200, () => speakStatus.active && speakStatus.setVisible(false));
          }
        }
        if (speakMode) {
          this.time.delayedCall(950, () => {
            if (!this.scene.isActive()) return;
            listenForWord(w.en, {
              onStart: () => {
                speakStatus.setVisible(true).setStyle({ backgroundColor: '#3b82f6ee' }).setText(`🎤 请大声跟读：${w.en}`);
              },
              onResult: (ok, heard) => {
                if (!speakStatus.active) return;
                if (ok) {
                  ctx().platform.sfx.play('correct');
                  speakStatus.setStyle({ backgroundColor: '#2fa866ee' }).setText(`★ 读得真准！（${w.en}）`);
                } else {
                  ctx().platform.sfx.play('wrong');
                  speakStatus
                    .setStyle({ backgroundColor: '#d9631fee' })
                    .setText(`再试一次：${w.en}${heard ? `（听到：${heard}）` : ''}`);
                }
                this.time.delayedCall(2200, () => speakStatus.active && speakStatus.setVisible(false));
              },
              onError: (msg) => {
                if (!speakStatus.active) return;
                speakStatus.setStyle({ backgroundColor: '#7a5940ee' }).setText(msg);
                this.time.delayedCall(1800, () => speakStatus.active && speakStatus.setVisible(false));
              },
            });
          });
        }
      });
    });

    const rows = Math.ceil(slice.length / cols);
    y0 = y0 + rows * (ch + gap) + 6;
    this.renderFooter(W, H, portrait, x0, gridW, y0);
  }

  private isWeakOrDue(wordId: string, now: number): boolean {
    const engine = ctx().engine;
    const rec = engine.stat(wordId, 'recognize');
    const spl = engine.stat(wordId, 'spell');
    return (
      (!!rec && (rec.missed > 0 || now >= rec.due)) ||
      (!!spl && (spl.missed > 0 || now >= spl.due))
    );
  }

  private weakScore(wordId: string): number {
    const engine = ctx().engine;
    const rec = engine.stat(wordId, 'recognize');
    const spl = engine.stat(wordId, 'spell');
    const missed = (rec?.missed ?? 0) + (spl?.missed ?? 0);
    const minBox = Math.min(rec?.box ?? 5, spl?.box ?? 5);
    return missed * 10 + (5 - minBox);
  }

  private openSearch(fromShelf: boolean): void {
    const current = (this.registry.get(QUERY_KEY) as string | undefined) ?? '';
    openTextDialog({
      title: '搜索单词',
      message: '输入英文或中文意思，快速找到对应单词卡并点读发音',
      text: current,
      readOnly: false,
      short: true,
      placeholder: '例如 apple 或 苹果',
      buttons: [
        {
          label: '搜索',
          primary: true,
          onClick: (val) => {
            const q = val.trim();
            if (fromShelf) {
              this.registry.set(THEME_KEY, 'all');
              this.registry.set(FILTER_KEY, 'all');
            }
            this.registry.set(QUERY_KEY, q);
            this.registry.set(PAGE_KEY, 0);
            this.scene.restart();
          },
        },
      ],
    });
  }

  private renderFooter(W: number, H: number, portrait: boolean, x0: number, gridW: number, y0: number): void {
    const footerY = Math.min(y0 + 22, H - 40);
    this.add
      .text(
        portrait ? W / 2 : x0,
        footerY,
        '认得了点亮（右上角绿勾），会拼了变金卡（金星）。左边标签是"认得"，右边是"会拼"',
        textStyle(portrait ? 17 : 18, PALETTE.inkSoft),
      )
      .setOrigin(portrait ? 0.5 : 0, 0.5);

    const credit = this.add
      .text(portrait ? W / 2 : x0, footerY + 24, `部分图标：${ICON_CREDITS.join('、')}`, textStyle(13, PALETTE.inkSoft, FONT_PLAIN))
      .setOrigin(portrait ? 0.5 : 0, 0.5)
      .setAlpha(0.8);
    const maxCreditW = portrait ? W - 40 : gridW - 250;
    if (credit.width > maxCreditW) credit.setScale(maxCreditW / credit.width);

    const resetY = portrait ? Math.min(y0 + 90, H - 50) : footerY;
    const resetX = portrait ? W / 2 : x0 + gridW - 110;
    let resetBtn: Phaser.GameObjects.Container | undefined;
    const renderReset = () => {
      resetBtn?.destroy();
      resetBtn = makeButton(
        this,
        resetX,
        resetY,
        220,
        50,
        this.confirmReset ? '确定清除？再点一次' : '清除学习记录',
        async () => {
          if (this.confirmReset) {
            await ctx().resetProgress();
            this.scene.restart();
          } else {
            this.confirmReset = true;
            renderReset();
            this.time.delayedCall(3000, () => {
              if (this.scene.isActive() && this.confirmReset) {
                this.confirmReset = false;
                renderReset();
              }
            });
          }
        },
        {
          fill: this.confirmReset ? PALETTE.bad : PALETTE.board,
          textColor: this.confirmReset ? PALETTE.white : PALETTE.inkSoft,
          fontSize: 18,
        },
      );
    };
    renderReset();
  }
}
