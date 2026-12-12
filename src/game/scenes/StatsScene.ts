import Phaser from 'phaser';
import { getCourse } from '../../core/content/levels';
import { speakTexts, wordById } from '../../core/content/words';
import { parseLearnerData } from '../../core/learning/engine';
import {
  clearParentGoal,
  LIMIT_PRESETS,
  limitStatus,
  makeParentQuiz,
  parentGoalProgress,
  setDailyLimit,
  setSchoolUnit,
} from '../../core/parent';
import { buildWeakWordsLevel } from '../../core/progress';
import { computeHeatmap, computeStats, type DayStat, type GroupStat, type HeatmapCell, type StatsSummary } from '../../core/stats';
import { isAnalyticsOff, setAnalyticsOff, track } from '../analytics';
import { exportBackupCode, importBackupCode } from '../backup';
import { openCloudSyncDialog } from '../cloud-sync';
import { ctx } from '../context';
import { openParentGoalDialog } from '../parent-goal';
import { openWeeklyPosterDialog } from '../poster';
import { openWeekReportModal } from '../report';
import { openPrintableWorksheet } from '../worksheet';
import { drawBackdrop, drawBoard, FONT_EN, isPortrait, isTeenSkin, PALETTE, setupCamera, textStyle, viewH, viewW } from '../theme';
import { copyText, isDialogOpen, openTextDialog } from '../ui/dialog';
import { makeButton } from '../ui/widgets';

const fmtPct = (v: number | null): string => (v === null ? '-' : `${Math.round(v * 100)}%`);

export class StatsScene extends Phaser.Scene {
  private parentLayer?: Phaser.GameObjects.Container;
  private chartMode: '7d' | '90d' = '7d';

  constructor() {
    super('stats');
  }

  create(data?: { parent?: boolean; chartMode?: '7d' | '90d' }): void {
    if (data?.chartMode) this.chartMode = data.chartMode;
    setupCamera(this);
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    drawBackdrop(this);
    ctx().platform.music.setMood('calm');

    const engine = ctx().engine;
    const stats = computeStats(engine, ctx().platform.now());
    const topY = portrait ? 56 : 44;

    makeButton(this, 70, topY, 108, 52, '返回', () => !isDialogOpen() && this.scene.start('menu'), {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 22,
    });
    const teen = isTeenSkin();
    this.add.text(W / 2, topY, '学习记录', textStyle(40, teen ? PALETTE.white : PALETTE.ink)).setOrigin(0.5);

    const limitMins = engine.data.limit?.minutes ?? 0;
    makeButton(
      this,
      W - 96,
      topY,
      168,
      44,
      limitMins ? `家长设置 · ${limitMins}分钟` : '家长设置',
      () => !isDialogOpen() && this.askParent(),
      { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 18 },
    );

    this.parentLayer = undefined;
    if (data?.parent) this.time.delayedCall(60, () => this.showParent());

    this.add
      .text(
        W / 2,
        topY + (portrait ? 52 : 44),
        `累计 ${stats.totalMinutes} 分钟 · ${stats.totalSessions} 局 · 见过 ${stats.wordsSeen} 个词 · 会了 ${stats.wordsMastered} 个`,
        textStyle(20, teen ? 0xcbd5e1 : PALETTE.inkSoft),
      )
      .setOrigin(0.5);

    const cardW = portrait ? W - 32 : (W - 48) / 2;
    const leftY = topY + (portrait ? 86 : 72);
    const bottomY = H - 60 - 30;
    const cardH = portrait ? (bottomY - leftY - 16) / 2 : bottomY - leftY;
    const rightX = portrait ? 16 : 32 + cardW;
    const rightY = portrait ? leftY + cardH + 16 : leftY;

    const g = this.add.graphics();
    drawBoard(g, 16, leftY, cardW, cardH, 18);
    drawBoard(g, rightX, rightY, cardW, cardH, 18);

    if (stats.totalSessions === 0) {
      this.add
        .text(16 + cardW / 2, leftY + cardH / 2, '还没有记录\n玩几关再来看吧', textStyle(26, PALETTE.inkSoft, undefined, { align: 'center' }))
        .setOrigin(0.5);
    } else {
      if (this.chartMode === '90d') {
        this.drawHeatmap(computeHeatmap(engine, ctx().platform.now(), 12), 16, leftY, cardW, cardH * 0.5);
      } else {
        this.drawDays(stats.days, 16, leftY, cardW, cardH * 0.5);
      }
      makeButton(
        this,
        16 + cardW - 80,
        leftY + 22,
        134,
        32,
        this.chartMode === '90d' ? '切回近7天' : '90天热力图',
        () => {
          if (isDialogOpen() || this.parentLayer) return;
          this.chartMode = this.chartMode === '90d' ? '7d' : '90d';
          this.scene.restart({ chartMode: this.chartMode });
        },
        { fill: this.chartMode === '90d' ? 0xd8f5d9 : 0xffe4cc, textColor: PALETTE.ink, fontSize: 15, radius: 10 },
      );
      this.drawStages(stats.byStage, 16, leftY + cardH * 0.5, cardW, cardH * 0.5);
    }
    this.drawLists(stats, rightX, rightY, cardW, cardH);

    const btnW = portrait ? 164 : 230;
    const btnY = H - 30 - 16;
    const btnX = (i: number) => W / 2 + (i - 1.5) * (btnW + 10);

    makeButton(this, btnX(0), btnY, btnW, 60, '战报海报', () => !isDialogOpen() && openWeeklyPosterDialog(), {
      fontSize: 21,
    });
    makeButton(this, btnX(1), btnY, btnW, 60, portrait ? '打印错词' : '打印 A4 错词卷', () => !isDialogOpen() && openPrintableWorksheet(), {
      fill: PALETTE.sun,
      textColor: PALETTE.ink,
      fontSize: 20,
    });
    makeButton(
      this,
      btnX(2),
      btnY,
      btnW,
      60,
      '☁️ 云同步',
      () => !isDialogOpen() && openCloudSyncDialog(() => this.scene.restart()),
      { fill: 0xe8f3ff, textColor: PALETTE.ink, fontSize: 20 },
    );
    makeButton(
      this,
      btnX(3),
      btnY,
      btnW,
      60,
      '备份 / 恢复',
      () => {
        if (isDialogOpen()) return;
        exportBackupCode(engine.data).then((code) =>
          openTextDialog({
            title: '备份或恢复本机进度',
            message:
              '下方是当前小守卫的备份码。复制保存可防丢失；若要恢复，清空并粘贴旧备份码后点“恢复”即可。也可直接用“本周文字小结”。',
            text: code,
            readOnly: false,
            buttons: [
              {
                label: '复制备份码',
                primary: true,
                onClick: async (val, setStatus) => {
                  setStatus((await copyText(val)) ? '已复制，记得存到别处' : '复制失败，请手动复制');
                  return false;
                },
              },
              {
                label: '文字周报',
                onClick: () => {
                  openWeekReportModal();
                  return true;
                },
              },
              {
                label: '恢复此码',
                onClick: async (val, setStatus) => {
                  const parsed = await importBackupCode(val);
                  if (!parsed || !parseLearnerData(JSON.stringify(parsed))) {
                    setStatus('这串备份码不对，请检查是否完整粘贴');
                    return false;
                  }
                  engine.data = parsed;
                  await ctx().save();
                  this.scene.restart();
                  return true;
                },
              },
            ],
          }),
        );
      },
      { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 20 },
    );
  }

  private askParent(): void {
    if (!ctx().engine.data.limit) {
      this.showParent();
      return;
    }
    const q = makeParentQuiz(Math.random);
    openTextDialog({
      title: '请家长来答一下',
      message: q.question,
      text: '',
      readOnly: false,
      short: true,
      placeholder: '写答案',
      buttons: [
        {
          label: '确定',
          primary: true,
          onClick: async (val, setStatus) => {
            if (Number(val.trim()) === q.answer) {
              this.time.delayedCall(50, () => this.showParent());
              return true;
            }
            setStatus('不对哦，请家长来答');
            return false;
          },
        },
      ],
    });
  }

  private showParent(): void {
    if (this.parentLayer) return;
    const W = viewW(this);
    const H = viewH(this);
    const engine = ctx().engine;
    const now = ctx().platform.now();
    const layer = this.add.container(0, 0).setDepth(500);
    this.parentLayer = layer;
    layer.add(this.add.rectangle(W / 2, H / 2, W, H, 0, 0.4).setInteractive());

    const pw = Math.min(W - 24, 640);
    const ph = Math.min(H - 24, 650);
    const x0 = W / 2 - pw / 2;
    const y0 = H / 2 - ph / 2;
    const g = this.add.graphics();
    drawBoard(g, x0, y0, pw, ph, 24);
    layer.add(g);

    const close = () => {
      layer.destroy();
      this.parentLayer = undefined;
    };
    const refresh = () => {
      ctx().save();
      this.scene.restart({ parent: true });
    };

    layer.add(this.add.text(W / 2, y0 + 40, '家长设置', textStyle(32)).setOrigin(0.5));

    const lim = limitStatus(engine, now);
    let y = y0 + 96;
    layer.add(this.add.text(x0 + 28, y, '每天最多玩多久', textStyle(22)).setOrigin(0, 0.5));
    layer.add(this.add.text(x0 + pw - 28, y, `今天已学 ${Math.round(lim.used)} 分钟`, textStyle(17, PALETTE.inkSoft)).setOrigin(1, 0.5));
    y += 48;

    const currentLimit = engine.data.limit?.minutes ?? 0;
    const colW = (pw - 56) / LIMIT_PRESETS.length;
    LIMIT_PRESETS.forEach((mins, i) => {
      const active = mins === currentLimit;
      layer.add(
        makeButton(
          this,
          x0 + 28 + colW * (i + 0.5),
          y,
          colW - 8,
          48,
          mins ? `${mins}分钟` : '不限',
          () => {
            setDailyLimit(engine, mins);
            track('limit_set', { minutes: mins });
            refresh();
          },
          { fill: active ? PALETTE.carrot : PALETTE.board, textColor: active ? PALETTE.white : PALETTE.ink, fontSize: 18 },
        ),
      );
    });

    y += 46;
    layer.add(
      this.add
        .text(
          W / 2,
          y,
          '到点后不再开新的一局（正在打的会让孩子打完），首页会请孩子明天再来',
          textStyle(15, PALETTE.inkSoft, undefined, { wordWrap: { width: pw - 50 }, align: 'center' }),
        )
        .setOrigin(0.5),
    );

    y += 58;
    layer.add(this.add.text(x0 + 28, y, '学校这周学到哪', textStyle(22)).setOrigin(0, 0.5));
    y += 44;

    const sch = engine.data.school;
    let schLabel = '还没标。在"沪教版"地图里点开单元，最下面可以标';
    if (sch) {
      try {
        const course = getCourse(sch.course);
        schLabel = `${course.short} · ${course.units[sch.unit]?.title ?? `第 ${sch.unit + 1} 单元`}`;
      } catch {
        schLabel = '标的单元找不到了';
      }
    }
    const schText = this.add
      .text(x0 + 28, y, schLabel, textStyle(sch ? 19 : 16, sch ? PALETTE.ink : PALETTE.inkSoft))
      .setOrigin(0, 0.5);
    const maxW = pw - 56 - (sch ? 120 : 0);
    if (schText.width > maxW) schText.setScale(maxW / schText.width);
    layer.add(schText);

    if (sch) {
      layer.add(
        makeButton(
          this,
          x0 + pw - 78,
          y,
          100,
          42,
          '取消',
          () => {
            setSchoolUnit(engine, undefined);
            refresh();
          },
          { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 18 },
        ),
      );
    }

    y += 36;
    layer.add(this.add.text(W / 2, y, '标了以后，首页的"继续"会先带孩子把这个单元打完', textStyle(15, PALETTE.inkSoft)).setOrigin(0.5));

    y += 50;
    const goal = parentGoalProgress(engine);
    layer.add(this.add.text(x0 + 28, y, '亲子约定目标', textStyle(22)).setOrigin(0, 0.5));
    if (goal && !goal.claimed) {
      layer.add(
        makeButton(
          this,
          x0 + pw - 178,
          y,
          104,
          40,
          '修改',
          () => openParentGoalDialog(() => refresh()),
          { fill: PALETTE.sun, textColor: PALETTE.ink, fontSize: 17 },
        ),
      );
      layer.add(
        makeButton(
          this,
          x0 + pw - 74,
          y,
          92,
          40,
          '清除',
          () => {
            clearParentGoal(engine);
            refresh();
          },
          { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 17 },
        ),
      );
    } else {
      layer.add(
        makeButton(
          this,
          x0 + pw - 96,
          y,
          136,
          40,
          '设约定目标',
          () => openParentGoalDialog(() => refresh()),
          { fill: PALETTE.sun, textColor: PALETTE.ink, fontSize: 17 },
        ),
      );
    }
    y += 34;
    const goalLine =
      goal && !goal.claimed
        ? `当前：${goal.summary} → 奖励「${goal.reward}」${goal.done ? '（已达成！）' : ''}`
        : '和孩子约个小目标（如新点亮20张卡）和现实小奖励，首页会实时显示进度';
    const gl = this.add.text(x0 + 28, y, goalLine, textStyle(15, goal?.done ? PALETTE.good : PALETTE.inkSoft)).setOrigin(0, 0.5);
    if (gl.width > pw - 56) gl.setScale((pw - 56) / gl.width);
    layer.add(gl);

    y += 46;
    const off = isAnalyticsOff();
    layer.add(this.add.text(x0 + 28, y, '匿名使用统计', textStyle(22)).setOrigin(0, 0.5));
    layer.add(
      makeButton(
        this,
        x0 + pw - 88,
        y,
        120,
        42,
        off ? '已关' : '开着',
        () => {
          setAnalyticsOff(!off);
          refresh();
        },
        { fill: off ? PALETTE.board : 0xd8f5d9, textColor: PALETTE.ink, fontSize: 18 },
      ),
    );
    y += 36;
    layer.add(
      this.add
        .text(
          W / 2,
          y,
          '只记哪天打开、打了哪一关、输赢和正确率；不记姓名和联系方式。点右边可以关',
          textStyle(14, PALETTE.inkSoft, undefined, { wordWrap: { width: pw - 50 }, align: 'center' }),
        )
        .setOrigin(0.5),
    );

    layer.add(makeButton(this, W / 2, y0 + ph - 38, 150, 48, '关闭', close, { fill: PALETTE.carrot, fontSize: 22 }));
  }

  private drawHeatmap(cells: HeatmapCell[], x: number, y: number, w: number, h: number): void {
    const activeDays = cells.filter((c) => c.answers > 0).length;
    const frozenCount = cells.filter((c) => c.frozen).length;
    this.add.text(x + 16, y + 20, `近 12 周打卡（${activeDays} 天）`, textStyle(20)).setOrigin(0, 0.5);

    const cols = Math.ceil(cells.length / 7);
    const rows = 7;
    const padX = 20;
    const topY = y + 48;
    const availW = w - padX * 2;
    const availH = h - 82;
    const gap = 4;
    const cellSz = Math.max(8, Math.min(20, Math.floor(Math.min((availW - (cols - 1) * gap) / cols, (availH - (rows - 1) * gap) / rows))));
    const gridW = cols * cellSz + (cols - 1) * gap;
    const gridH = rows * cellSz + (rows - 1) * gap;
    const gx0 = x + (w - gridW) / 2;
    const gy0 = topY + (availH - gridH) / 2;

    const palette = [0xe6dccb, 0xbbe8c2, 0x74d189, 0x35b05f, 0x1e7e42];
    const g = this.add.graphics();
    cells.forEach((cell, i) => {
      const col = Math.floor(i / 7);
      const row = i % 7;
      const cx = gx0 + col * (cellSz + gap);
      const cy = gy0 + row * (cellSz + gap);
      g.fillStyle(cell.frozen ? 0x60a5fa : palette[cell.level], 1);
      g.fillRoundedRect(cx, cy, cellSz, cellSz, 3);
    });

    // Legend row at bottom
    const ly = y + h - 18;
    this.add.text(x + 18, ly, '少', textStyle(13, PALETTE.inkSoft)).setOrigin(0, 0.5);
    palette.forEach((col, i) => {
      g.fillStyle(col, 1);
      g.fillRoundedRect(x + 38 + i * 16, ly - 6, 12, 12, 2);
    });
    this.add.text(x + 122, ly, '多', textStyle(13, PALETTE.inkSoft)).setOrigin(0, 0.5);
    if (frozenCount > 0) {
      g.fillStyle(0x60a5fa, 1);
      g.fillRoundedRect(x + 150, ly - 6, 12, 12, 2);
      this.add.text(x + 168, ly, `护签盾保护 (${frozenCount})`, textStyle(13, 0x3b82f6)).setOrigin(0, 0.5);
    }
  }

  private drawDays(days: DayStat[], x: number, y: number, w: number, h: number): void {
    this.add.text(x + 16, y + 20, '最近 7 天（分钟）', textStyle(20)).setOrigin(0, 0.5);
    const maxMin = Math.max(10, ...days.map((d) => d.minutes));
    const colW = (w - 32) / days.length;
    const base = y + h - 34;
    const top = y + 48;
    const g = this.add.graphics();
    days.forEach((d, i) => {
      const cx = x + 16 + colW * i + colW / 2;
      const barH = ((base - top) * d.minutes) / maxMin;
      g.fillStyle(d.minutes > 0 ? PALETTE.carrot : 0xe6dccb, 1);
      g.fillRoundedRect(cx - colW * 0.3, base - Math.max(3, barH), colW * 0.6, Math.max(3, barH), 6);
      if (d.minutes > 0) this.add.text(cx, base - barH - 12, String(d.minutes), textStyle(15, PALETTE.ink, FONT_EN)).setOrigin(0.5);
      this.add.text(cx, base + 12, d.date, textStyle(13, PALETTE.inkSoft, FONT_EN)).setOrigin(0.5);
      this.add.text(cx, base + 28, d.answers ? fmtPct(d.accuracy) : '', textStyle(13, PALETTE.good, FONT_EN)).setOrigin(0.5);
    });
  }

  private drawStages(groups: GroupStat[], x: number, y: number, w: number, h: number): void {
    this.add.text(x + 16, y + 18, '按玩法', textStyle(20)).setOrigin(0, 0.5);
    const cols = [0.04, 0.36, 0.52, 0.7, 0.86].map((p) => x + w * p);
    ['玩法', '局数', '过关', '一次对', '反应'].forEach((label, i) => {
      this.add.text(cols[i], y + 46, label, textStyle(15, PALETTE.inkSoft)).setOrigin(0, 0.5);
    });
    const rowH = Math.min(26, (h - 66) / Math.max(1, Math.min(groups.length, 6)));
    groups.slice(0, 6).forEach((row, idx) => {
      const ry = y + 70 + idx * rowH;
      const vals = [row.label, String(row.sessions), fmtPct(row.winRate), fmtPct(row.accuracy), row.reactSec ? `${row.reactSec.toFixed(1)}秒` : '-'];
      vals.forEach((v, i) => this.add.text(cols[i], ry, v, textStyle(16, PALETTE.ink)).setOrigin(0, 0.5));
    });
  }

  private drawLists(stats: StatsSummary, x: number, y: number, w: number, h: number): void {
    this.add.text(x + 16, y + 20, '卡住的关（点一下去重练）', textStyle(20)).setOrigin(0, 0.5);
    const hard = stats.hardLevels.slice(0, 4);
    if (!hard.length) this.add.text(x + 16, y + 50, '暂时没有', textStyle(16, PALETTE.inkSoft)).setOrigin(0, 0.5);
    hard.forEach((item, i) => {
      const t = this.add
        .text(
          x + 16,
          y + 50 + i * 26,
          `${item.title}（玩 ${item.plays} 次，没过 ${item.fails} 次） ›`,
          textStyle(16, PALETTE.carrotDark),
        )
        .setOrigin(0, 0.5);
      if (t.width > w - 32) t.setScale((w - 32) / t.width);
      t.setInteractive({ useHandCursor: true });
      t.on('pointerup', () => {
        if (isDialogOpen() || this.parentLayer) return;
        ctx().platform.sfx.play('tap');
        this.scene.start('battle', { levelId: item.id });
      });
    });

    const weakY = y + Math.max(160, h * 0.45);
    this.add.text(x + 16, weakY, '常错的词（点词听发音）', textStyle(20)).setOrigin(0, 0.5);
    const weak = stats.weakWords.slice(0, 12);
    if (weak.length >= 4) {
      makeButton(
        this,
        x + w - 76,
        weakY,
        128,
        34,
        '专练常错词',
        () => {
          if (isDialogOpen() || this.parentLayer) return;
          const lvl = buildWeakWordsLevel(
            ctx().engine,
            stats.weakWords.map((wItem) => wItem.id),
          );
          if (lvl) this.scene.start('battle', { levelId: lvl.id });
        },
        { fill: PALETTE.carrot, fontSize: 15, radius: 12 },
      );
    }
    if (!weak.length) this.add.text(x + 16, weakY + 30, '暂时没有', textStyle(16, PALETTE.inkSoft)).setOrigin(0, 0.5);
    const colW = (w - 32) / 2;
    const rowH = Math.min(26, (y + h - weakY - 40) / Math.ceil(Math.max(1, weak.length) / 2));
    weak.forEach((item, i) => {
      const t = this.add
        .text(
          x + 16 + (i % 2) * colW,
          weakY + 30 + Math.floor(i / 2) * rowH,
          `${item.en} ${item.zh}（${item.missed}/${item.seen}）`,
          textStyle(16, PALETTE.ink),
        )
        .setOrigin(0, 0.5);
      if (t.width > colW - 8) t.setScale((colW - 8) / t.width);
      t.setInteractive({ useHandCursor: true });
      t.on('pointerup', () => {
        if (isDialogOpen() || this.parentLayer) return;
        const wObj = wordById(item.id);
        const [first, ...rest] = speakTexts(wObj);
        ctx().platform.speech.say(first);
        for (const s of rest) ctx().platform.speech.say(s, { interrupt: false });
        this.tweens.add({ targets: t, alpha: 0.45, duration: 120, yoyo: true });
      });
    });
  }
}
