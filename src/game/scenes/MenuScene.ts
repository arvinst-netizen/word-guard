import Phaser from 'phaser';
import { courseArtStage, pickArtForStage } from '../../core/content/art';
import { customDictationLevel, getCourse, type RouteId } from '../../core/content/levels';
import { wordById, WORDS } from '../../core/content/words';
import { addDailyBonus, claimParentGoal, limitStatus, makeParentQuiz, parentGoalProgress } from '../../core/parent';
import { placementLabel } from '../../core/placement';
import { buildChallengeLevel, buildExpeditionLevel, buildQuick3MinLevel, continueTarget, reviewCandidateCount } from '../../core/progress';
import { buildSprintTodayLevel, sprintStatus } from '../../core/sprint-plan';
import { buildWeeklyLevel } from '../../core/weekly';
import { buildWorldBossLevel } from '../../core/world-boss';
import {
  CASTLE_NAMES,
  castleTier,
  claimDailyChest,
  dailyStatus,
  defenseTowers,
  knownWordCount,
  OUTFITS,
  PET_KINDS,
  PET_STAGES,
  petPerk,
  petState,
  rankForXp,
  RANKS,
  streakInfo,
  syncStreakFreeze,
  unlockedOutfitCount,
  unlockedPetOutfits,
  wordsToNextOutfit,
} from '../../core/rewards';
import { clearLocationShare, parseLocationShare, type SharedDictationPayload, type SharedGhostPayload } from '../../core/share';
import { APP_VERSION, track } from '../analytics';
import { setActiveClassRadar } from '../class-radar';
import { openCloudSyncDialog, readCloudSyncConfig, resolveShortShare } from '../cloud-sync';
import { ctx } from '../context';
import { openCustomDictationDialog } from '../custom-dictation';
import { maybeShowEnvTip } from '../env-tip';
import { openFeedbackDialog } from '../feedback';
import { openPetNameDialog } from '../pet-name';
import { warmArtFiles } from '../pictures';
import { openSprintPlanDialog } from '../sprint-modal';
import { openMicroStoryDialog } from '../story-modal';
import { openWeeklyLeaderboardDialog } from '../weekly-leaderboard';
import { openWorldBossDialog } from '../world-boss';
import {
  drawBackdrop,
  drawBoard,
  FONT_EN,
  isPortrait,
  isTeenSkin,
  PALETTE,
  setSkin,
  setupCamera,
  textStyle,
  viewH,
  viewW,
} from '../theme';
import { makeCastle } from '../ui/castle';
import { isDialogOpen, openTextDialog } from '../ui/dialog';
import { navigateDomView } from '../ui/app-shell';
import { makeIcon, type IconName } from '../ui/icons';
import { MonsterView } from '../ui/monster';
import { PET_STAGE_SCALES, PetView } from '../ui/pet';
import { makeButton } from '../ui/widgets';

export class MenuScene extends Phaser.Scene {
  private resting = false;

  constructor() {
    super('menu');
  }

  create(data?: { rest?: boolean }): void {
    this.resting = false;
    setupCamera(this);
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    drawBackdrop(this);

    const teen = isTeenSkin();
    const grassY = portrait ? H * 0.56 : H * 0.56;
    const g = this.add.graphics();
    g.fillStyle(teen ? 0x162238 : PALETTE.grassA, 1);
    g.fillRect(0, grassY, W, H - grassY);
    g.fillStyle(teen ? 0x1d2d4a : PALETTE.grassB, 1);
    for (let i = 0; i < 4; i++) {
      g.fillRect(0, grassY + i * H * 0.1 + H * 0.04, W, H * 0.036);
    }

    // 标题区：单词守卫 + 金色版本徽章
    const titleY = portrait ? H * 0.145 : 118;
    const titleGroup = this.add.container(W / 2, titleY);
    const title = this.add
      .text(
        0,
        0,
        '单词守卫',
        textStyle(portrait ? 94 : 80, teen ? PALETTE.white : PALETTE.ink, undefined, {
          stroke: teen ? '#38bdf8' : '#ffffff',
          strokeThickness: teen ? 10 : 12,
        }),
      )
      .setOrigin(0.5);
    titleGroup.add(title);

    const bx = title.width / 2 + 26;
    const by = portrait ? -32 : -26;
    const badgeG = this.add.graphics();
    badgeG.fillStyle(PALETTE.ink, 1);
    badgeG.fillRoundedRect(bx - 30, by - 18, 60, 36, 14);
    badgeG.fillStyle(PALETTE.sun, 1);
    badgeG.fillRoundedRect(bx - 27, by - 15, 54, 30, 11);
    titleGroup.add(badgeG);
    titleGroup.add(this.add.text(bx, by, APP_VERSION, textStyle(21, PALETTE.ink, FONT_EN)).setOrigin(0.5));

    this.add
      .text(
        W / 2,
        titleY + (portrait ? 68 : 54),
        teen ? `WORD GUARD · TEEN ${APP_VERSION}` : `WORD  GUARD · ${APP_VERSION}`,
        textStyle(portrait ? 24 : 22, teen ? 0x7dd3fc : PALETTE.carrotDark, FONT_EN, { letterSpacing: 6 }),
      )
      .setOrigin(0.5);
    this.tweens.add({
      targets: titleGroup,
      y: titleY - 5,
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // 主角舞台：左右 2 只对称守卫小怪陪伴中间宠物，避免画面拥挤
    const engine = ctx().engine;
    const now = ctx().platform.now();
    if (syncStreakFreeze(engine, now)) ctx().save();
    const outfits = unlockedOutfitCount(knownWordCount(engine));
    const sideOffsets = portrait ? [W * 0.17, W * 0.83] : [W * 0.24, W * 0.76];
    const sideWords = ['apple', 'panda'];
    sideOffsets.forEach((mx, idx) => {
      const my = portrait ? H * 0.43 : 352;
      new MonsterView(this, mx, my, -1 - idx, sideWords[idx], idx * 2, portrait ? 0.86 : 0.82, 'auto', outfits - 1 - idx).disableInteractive();
    });

    this.makeParentGoalBanner(W / 2, portrait ? titleY + 114 : titleY + 94, portrait);
    this.makePet(W / 2, portrait ? H * 0.44 + 44 : 374, portrait);
    this.makeBadge(W / 2, portrait ? H * 0.53 : 426, portrait);
    this.makeSprintBanner(W / 2, portrait ? 148 : 108, portrait);
    maybeShowEnvTip();

    const seenCount = engine.seenWordIds().length;
    const placeLabel = engine.data.placement ? '重测水平' : '水平测试';
    const goRoute = (route: RouteId) => this.scene.start('levels', { route });
    const next = continueTarget(engine, now);
    const lim = limitStatus(engine, now);
    const onContinue = () =>
      lim.over ? this.showRest() : next && this.scene.start('battle', { levelId: next.level.id });

    if (data?.rest) this.time.delayedCall(150, () => this.showRest());
    const incoming = parseLocationShare();
    if (incoming) {
      this.time.delayedCall(120, () => {
        if (incoming.kind === 'dict') this.showIncomingDictation(incoming.payload);
        else if (incoming.kind === 'ghost') this.showIncomingGhost(incoming.payload);
        else {
          void resolveShortShare(incoming.id).then((resolved) => {
            if (!this.scene.isActive() || !resolved) {
              clearLocationShare();
              return;
            }
            if (resolved.kind === 'dict') {
              setActiveClassRadar(incoming.id);
              this.showIncomingDictation(resolved.payload);
            } else this.showIncomingGhost(resolved.payload);
          });
        }
      });
    }

    if (next) {
      const lvl = next.level;
      const wordSet = new Set(lvl.wordIds);
      if (lvl.unit !== undefined) {
        for (const off of [0, 1]) {
          for (const w of getCourse(lvl.course).units[lvl.unit + off]?.words ?? []) wordSet.add(w);
        }
      }
      const artStage = courseArtStage(lvl.course);
      warmArtFiles(
        [...wordSet]
          .map((id) => wordById(id).art)
          .filter((a): a is NonNullable<typeof a> => !!a)
          .map((a) => pickArtForStage(a, artStage))
          .filter((f): f is string => Boolean(f)),
      );
    }

    // 下半区：柔和圆角主操作坞（Action Dock），两层清晰信息层级
    const dockW = portrait ? Math.min(W - 36, 640) : 880;
    const dockTop = portrait ? H * 0.572 : 458;
    const dockH = portrait ? (next ? 298 : 230) : 196;
    const dockX = W / 2 - dockW / 2;
    const dockG = this.add.graphics();
    dockG.fillStyle(teen ? 0x0f172a : PALETTE.ink, teen ? 0.45 : 0.14);
    dockG.fillRoundedRect(dockX + 4, dockTop + 6, dockW, dockH, 26);
    dockG.fillStyle(teen ? 0x1e293b : 0xfff8e8, teen ? 0.92 : 0.94);
    dockG.fillRoundedRect(dockX, dockTop, dockW, dockH, 26);
    dockG.lineStyle(3.5, teen ? 0x475569 : PALETTE.ink, teen ? 0.9 : 0.85);
    dockG.strokeRoundedRect(dockX, dockTop, dockW, dockH, 26);

    const openMoreModes = () => {
      if (!navigateDomView('hub')) this.showMoreModes(lim.over);
    };
    const openDictationDirect = () =>
      openCustomDictationDialog((levelId) => this.scene.start('battle', { levelId }));

    if (next) {
      const contLabel = lim.over ? '今天学够啦' : next.review ? '先复习' : '继续守家';
      const dueCount = next.review ? reviewCandidateCount(engine, now) : 0;
      const contSub = lim.over ? undefined : next.review ? `${dueCount} 个到期词待复习` : next.level.title;
      if (portrait) {
        const contBtn = makeButton(
          this,
          W / 2,
          dockTop + 64,
          dockW - 56,
          86,
          contLabel,
          onContinue,
          lim.over
            ? { fontSize: 34, fill: 0x8fc98f }
            : { fontSize: 32, icon: 'play', subtitle: contSub },
        );
        this.tweens.add({ targets: contBtn, scale: 1.03, duration: 760, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        const triGap = 8;
        const triW = (dockW - 56 - triGap * 2) / 3;
        const triX0 = dockX + 28 + triW / 2;
        makeButton(this, triX0, dockTop + 156, triW, 66, '剑桥版', () => goRoute('cambridge'), {
          fill: 0xffb26b,
          textColor: PALETTE.ink,
          fontSize: 24,
        });
        makeButton(this, triX0 + triW + triGap, dockTop + 156, triW, 66, '沪教版', () => goRoute('shanghai'), {
          fill: 0x5b8def,
          fontSize: 24,
        });
        makeButton(this, triX0 + (triW + triGap) * 2, dockTop + 156, triW, 66, '人教PEP', () => goRoute('pep'), {
          fill: 0x2ea87e,
          fontSize: 23,
        });
        const subGap = 8;
        const subW = (dockW - 56 - subGap * 3) / 4;
        const subY = dockTop + 236;
        const subX0 = dockX + 28 + subW / 2;
        makeButton(this, subX0, subY, subW, 56, '📷 听写', openDictationDirect, {
          fill: 0xdcfce7,
          textColor: PALETTE.ink,
          fontSize: 19,
        });
        makeButton(this, subX0 + (subW + subGap), subY, subW, 56, '图鉴', () => { if (!navigateDomView('growth-wordbook')) this.scene.start('wordbook'); }, {
          fill: PALETTE.board,
          textColor: PALETTE.ink,
          fontSize: 19,
        });
        makeButton(this, subX0 + (subW + subGap) * 2, subY, subW, 56, placeLabel, () => this.scene.start('placement'), {
          fill: PALETTE.sun,
          textColor: PALETTE.ink,
          fontSize: 19,
        });
        makeButton(this, subX0 + (subW + subGap) * 3, subY, subW, 56, '特训玩法', openMoreModes, {
          fill: 0xe8f3ff,
          textColor: PALETTE.ink,
          fontSize: 19,
        });
      } else {
        const row1Y = dockTop + 60;
        const contW = 296;
        const routeGap = 12;
        const routeW = (dockW - 60 - contW - routeGap * 3) / 3;
        const contBtn = makeButton(
          this,
          dockX + 30 + contW / 2,
          row1Y,
          contW,
          80,
          contLabel,
          onContinue,
          lim.over
            ? { fontSize: 28, fill: 0x8fc98f }
            : { fontSize: 28, icon: 'play', subtitle: contSub },
        );
        this.tweens.add({ targets: contBtn, scale: 1.03, duration: 760, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        const rx0 = dockX + 30 + contW + routeGap + routeW / 2;
        makeButton(this, rx0, row1Y, routeW, 72, '剑桥版', () => goRoute('cambridge'), {
          fill: 0xffb26b,
          textColor: PALETTE.ink,
          fontSize: 24,
        });
        makeButton(this, rx0 + routeW + routeGap, row1Y, routeW, 72, '沪教版', () => goRoute('shanghai'), {
          fill: 0x5b8def,
          fontSize: 24,
        });
        makeButton(this, rx0 + (routeW + routeGap) * 2, row1Y, routeW, 72, '人教PEP', () => goRoute('pep'), {
          fill: 0x2ea87e,
          fontSize: 23,
        });
        const row2Y = dockTop + 144;
        const subGap = 12;
        const subW = (dockW - 60 - subGap * 3) / 4;
        const subX0 = dockX + 30 + subW / 2;
        makeButton(this, subX0, row2Y, subW, 52, '📷 秒开听写', openDictationDirect, {
          fill: 0xdcfce7,
          textColor: PALETTE.ink,
          fontSize: 20,
        });
        makeButton(this, subX0 + (subW + subGap), row2Y, subW, 52, '单词图鉴', () => { if (!navigateDomView('growth-wordbook')) this.scene.start('wordbook'); }, {
          fill: PALETTE.board,
          textColor: PALETTE.ink,
          fontSize: 20,
        });
        makeButton(this, subX0 + (subW + subGap) * 2, row2Y, subW, 52, placeLabel, () => this.scene.start('placement'), {
          fill: PALETTE.sun,
          textColor: PALETTE.ink,
          fontSize: 20,
        });
        makeButton(this, subX0 + (subW + subGap) * 3, row2Y, subW, 52, '特训玩法', openMoreModes, {
          fill: 0xe8f3ff,
          textColor: PALETTE.ink,
          fontSize: 20,
          icon: 'bolt',
        });
      }
    } else if (portrait) {
      const triGap = 8;
      const triW = (dockW - 56 - triGap * 2) / 3;
      const triX0 = dockX + 28 + triW / 2;
      makeButton(this, triX0, dockTop + 72, triW, 84, '剑桥版', () => goRoute('cambridge'), { fontSize: 26 });
      makeButton(this, triX0 + triW + triGap, dockTop + 72, triW, 84, '沪教版', () => goRoute('shanghai'), { fill: 0x5b8def, fontSize: 26 });
      makeButton(this, triX0 + (triW + triGap) * 2, dockTop + 72, triW, 84, '人教PEP', () => goRoute('pep'), { fill: 0x2ea87e, fontSize: 25 });
      const subGap = 8;
      const subW = (dockW - 56 - subGap * 3) / 4;
      const subY = dockTop + 168;
      const subX0 = dockX + 28 + subW / 2;
      makeButton(this, subX0, subY, subW, 58, '📷 听写', openDictationDirect, {
        fill: 0xdcfce7,
        textColor: PALETTE.ink,
        fontSize: 19,
      });
      makeButton(this, subX0 + (subW + subGap), subY, subW, 58, placeLabel, () => this.scene.start('placement'), {
        fill: PALETTE.sun,
        textColor: PALETTE.ink,
        fontSize: 19,
      });
      makeButton(this, subX0 + (subW + subGap) * 2, subY, subW, 58, '图鉴', () => { if (!navigateDomView('growth-wordbook')) this.scene.start('wordbook'); }, {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 19,
      });
      makeButton(this, subX0 + (subW + subGap) * 3, subY, subW, 58, '特训玩法', openMoreModes, {
        fill: 0xe8f3ff,
        textColor: PALETTE.ink,
        fontSize: 19,
      });
    } else {
      const row1Y = dockTop + 60;
      const triGap = 14;
      const triW = (dockW - 60 - triGap * 2) / 3;
      const triX0 = dockX + 30 + triW / 2;
      makeButton(this, triX0, row1Y, triW, 78, '剑桥版', () => goRoute('cambridge'), { fontSize: 28 });
      makeButton(this, triX0 + triW + triGap, row1Y, triW, 78, '沪教版', () => goRoute('shanghai'), { fill: 0x5b8def, fontSize: 28 });
      makeButton(this, triX0 + (triW + triGap) * 2, row1Y, triW, 78, '人教PEP', () => goRoute('pep'), { fill: 0x2ea87e, fontSize: 27 });
      const row2Y = dockTop + 144;
      const subGap = 12;
      const subW = (dockW - 60 - subGap * 3) / 4;
      const subX0 = dockX + 30 + subW / 2;
      makeButton(this, subX0, row2Y, subW, 52, '📷 秒开听写', openDictationDirect, {
        fill: 0xdcfce7,
        textColor: PALETTE.ink,
        fontSize: 20,
      });
      makeButton(this, subX0 + (subW + subGap), row2Y, subW, 52, placeLabel, () => this.scene.start('placement'), {
        fill: PALETTE.sun,
        textColor: PALETTE.ink,
        fontSize: 20,
      });
      makeButton(this, subX0 + (subW + subGap) * 2, row2Y, subW, 52, '单词图鉴', () => { if (!navigateDomView('growth-wordbook')) this.scene.start('wordbook'); }, {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 20,
      });
      makeButton(this, subX0 + (subW + subGap) * 3, row2Y, subW, 52, '特训玩法', openMoreModes, {
        fill: 0xe8f3ff,
        textColor: PALETTE.ink,
        fontSize: 20,
        icon: 'bolt',
      });
    }

    const pl = engine.data.placement;
    const footer = lim.over
      ? `今天已经学了 ${Math.round(lim.used)} 分钟，明天再来 · 已认识 ${seenCount} 个词 · v${APP_VERSION}`
      : next
        ? `已认识 ${seenCount} / ${WORDS.length} 个单词 · ${next.review ? '今天有到期复习词' : '下一关：' + next.level.title} · v${APP_VERSION}`
        : (seenCount === 0 ? `${WORDS.length} 个单词等你来认识` : `已认识 ${seenCount} / ${WORDS.length} 个单词`) +
          (pl ? ` · 水平：${placementLabel(pl.band)}` : seenCount === 0 ? ' · 建议先做个水平测试' : '') +
          ` · v${APP_VERSION}`;

    const footerY = portrait ? Math.min(H - 36, dockTop + dockH + 34) : Math.min(H - 26, dockTop + dockH + 30);
    const footerText = this.add
      .text(W / 2, footerY, footer, textStyle(18, teen ? 0xcbd5e1 : PALETTE.ink))
      .setOrigin(0.5);
    if (footerText.width > W - 40) footerText.setScale((W - 40) / footerText.width);

    // 极简顶栏（左 2 + 中档案胶囊 + 右 2，横竖屏均零重叠）
    ctx().platform.music.setMood('calm');
    const topY = portrait ? 50 : 34;
    makeButton(this, 84, topY, 128, 44, '学习记录', () => {
      if (!navigateDomView('growth-stats')) this.scene.start('stats');
    }, {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 19,
    });
    makeButton(this, 200, topY, 88, 44, '声音', () => this.showAudioPanel(), {
      fill: PALETTE.board,
      textColor: PALETTE.ink,
      fontSize: 19,
    });
    const activeName = ctx().activeProfile.name;
    const synced = !!readCloudSyncConfig();
    makeButton(
      this,
      W / 2,
      topY,
      portrait ? 154 : 186,
      42,
      `${synced ? '☁ ' : teen ? '✦ ' : '👤 '}${activeName} ▾`,
      () => this.showProfilesPanel(),
      {
        fill: teen ? 0x334155 : 0xfff8e8,
        textColor: teen ? PALETTE.white : PALETTE.ink,
        fontSize: 17,
      },
    );
    makeButton(
      this,
      W - 172,
      topY,
      104,
      44,
      teen ? '少年风' : '童趣风',
      () => {
        setSkin(teen ? 'kid' : 'teen');
        this.scene.restart();
      },
      { fill: teen ? 0x334155 : PALETTE.board, textColor: teen ? PALETTE.white : PALETTE.ink, fontSize: 18 },
    );
    makeButton(this, W - 62, topY, 84, 44, '反馈', () => openFeedbackDialog(), {
      fill: PALETTE.sun,
      textColor: PALETTE.ink,
      fontSize: 19,
    });
  }

  private showIncomingDictation(payload: SharedDictationPayload): void {
    const pw = Math.min(viewW(this) - 32, 520);
    const ph = 310;
    const { layer, y0, cx } = this.openPanel(pw, ph, '📢 收到班级听写任务');
    layer.add(
      this.add
        .text(
          cx,
          y0 + 110,
          `共 ${payload.words.length} 个单词${payload.blanks ? '（补字母听写）' : '（整词听写）'}\n${payload.words
            .slice(0, 8)
            .map((w) => w.word)
            .join(' · ')}${payload.words.length > 8 ? ' ……' : ''}`,
          textStyle(19, PALETTE.ink, undefined, { wordWrap: { width: pw - 56 }, align: 'center' }),
        )
        .setOrigin(0.5),
    );
    layer.add(
      makeButton(
        this,
        cx - 104,
        y0 + ph - 52,
        180,
        54,
        '立刻开考！',
        () => {
          clearLocationShare();
          const lvl = customDictationLevel(payload.words, { blanks: payload.blanks });
          layer.destroy();
          if (lvl) this.scene.start('battle', { levelId: lvl.id });
        },
        { fill: PALETTE.carrot, fontSize: 22 },
      ),
    );
    layer.add(
      makeButton(
        this,
        cx + 104,
        y0 + ph - 52,
        150,
        54,
        '稍后再说',
        () => {
          clearLocationShare();
          layer.destroy();
        },
        { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 20 },
      ),
    );
  }

  private showIncomingGhost(ghost: SharedGhostPayload): void {
    const pw = Math.min(viewW(this) - 32, 520);
    const ph = 310;
    const { layer, y0, cx } = this.openPanel(pw, ph, '👻 收到好友影子挑战');
    layer.add(
      this.add
        .text(
          cx,
          y0 + 114,
          `「${ghost.name}」在 90 秒挑战赛守了 ${ghost.score} 分（击退 ${ghost.defeated} 怪）！\n你们会面对一模一样的出词顺序，敢来破纪录吗？`,
          textStyle(19, PALETTE.ink, undefined, { wordWrap: { width: pw - 56 }, align: 'center' }),
        )
        .setOrigin(0.5),
    );
    layer.add(
      makeButton(
        this,
        cx - 104,
        y0 + ph - 52,
        190,
        54,
        '接受挑战！',
        () => {
          clearLocationShare();
          const lvl = buildChallengeLevel(ctx().engine);
          layer.destroy();
          this.scene.start('battle', { levelId: lvl.id, seed: ghost.seed, ghost });
        },
        { fill: PALETTE.carrot, fontSize: 22 },
      ),
    );
    layer.add(
      makeButton(
        this,
        cx + 104,
        y0 + ph - 52,
        140,
        54,
        '下次再战',
        () => {
          clearLocationShare();
          layer.destroy();
        },
        { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 20 },
      ),
    );
  }

  private showProfilesPanel(): void {
    const c = ctx();
    const pw = Math.min(viewW(this) - 32, 540);
    const ph = 460;
    const { layer, x0, y0, cx } = this.openPanel(pw, ph, '切换小守卫档案');

    layer.add(
      this.add
        .text(cx, y0 + 74, '一台设备最多支持 3 个独立档案（二胎/兄妹进度互不干扰）', textStyle(16, PALETTE.inkSoft))
        .setOrigin(0.5),
    );

    c.profiles.forEach((p, idx) => {
      const py = y0 + 128 + idx * 66;
      const active = p.id === c.activeProfile.id;
      layer.add(
        makeButton(
          this,
          x0 + 168,
          py,
          270,
          52,
          `${active ? '✓ ' : ''}${p.name}`,
          async () => {
            if (!active) {
              await c.switchProfile(p.id);
              this.scene.restart();
            }
          },
          { fill: active ? PALETTE.carrot : PALETTE.board, textColor: active ? PALETTE.white : PALETTE.ink, fontSize: 20 },
        ),
      );
      layer.add(
        makeButton(
          this,
          x0 + pw - (p.id === 'default' ? 92 : 148),
          py,
          94,
          46,
          '改名',
          () => {
            openTextDialog({
              title: '修改小守卫昵称',
              message: '给这位小守卫起个好记的名字（最多 12 字）：',
              text: p.name,
              readOnly: false,
              short: true,
              buttons: [
                {
                  label: '保存',
                  primary: true,
                  onClick: async (val) => {
                    await c.renameProfile(p.id, val);
                    this.scene.restart();
                    return true;
                  },
                },
              ],
            });
          },
          { fill: PALETTE.sun, textColor: PALETTE.ink, fontSize: 17 },
        ),
      );
      if (p.id !== 'default') {
        layer.add(
          makeButton(
            this,
            x0 + pw - 58,
            py,
            66,
            46,
            '删',
            async () => {
              await c.deleteProfile(p.id);
              this.scene.restart();
            },
            { fill: 0xffd6d6, textColor: PALETTE.bad, fontSize: 17 },
          ),
        );
      }
    });

    const bottomBtnY = y0 + ph - 102;
    if (c.profiles.length < 3) {
      layer.add(
        makeButton(
          this,
          cx - 116,
          bottomBtnY,
          208,
          48,
          '+ 新增小守卫',
          () => {
            openTextDialog({
              title: '新增小守卫档案',
              message: '输入名字（例如“弟弟”或“姐姐”），将拥有完全独立的学习进度与宠物：',
              text: `小守卫 ${c.profiles.length + 1}`,
              readOnly: false,
              short: true,
              buttons: [
                {
                  label: '创建并切换',
                  primary: true,
                  onClick: async (val) => {
                    await c.addProfile(val);
                    this.scene.restart();
                    return true;
                  },
                },
              ],
            });
          },
          { fill: 0xe6f7ed, textColor: PALETTE.ink, fontSize: 18 },
        ),
      );
    }
    layer.add(
      makeButton(
        this,
        c.profiles.length < 3 ? cx + 116 : cx,
        bottomBtnY,
        208,
        48,
        '☁️ Oracle 云同步',
        () => {
          layer.destroy();
          openCloudSyncDialog(() => this.scene.restart());
        },
        { fill: 0xe8f3ff, textColor: PALETTE.ink, fontSize: 18 },
      ),
    );
    layer.add(makeButton(this, cx, y0 + ph - 38, 140, 46, '关闭', () => layer.destroy(), { fill: PALETTE.carrot, fontSize: 21 }));
  }

  private showAudioPanel(): void {
    const c = ctx();
    const speech = c.platform.speech;
    const pw = Math.min(viewW(this) - 32, 500);
    const ph = 428;
    const { layer, y0, cx } = this.openPanel(pw, ph, '声音与发音设置');

    let musicBtn: Phaser.GameObjects.Container | undefined;
    let sfxBtn: Phaser.GameObjects.Container | undefined;
    let usBtn: Phaser.GameObjects.Container | undefined;
    let ukBtn: Phaser.GameObjects.Container | undefined;
    const renderSwitches = () => {
      musicBtn?.destroy();
      sfxBtn?.destroy();
      usBtn?.destroy();
      ukBtn?.destroy();
      musicBtn = makeButton(
        this,
        cx - 104,
        y0 + 112,
        186,
        52,
        c.platform.music.muted ? '背景音乐：关' : '背景音乐：开',
        () => {
          c.setMusicMuted(!c.platform.music.muted);
          renderSwitches();
        },
        { fill: c.platform.music.muted ? 0xe6dccb : 0xd8f5d9, textColor: PALETTE.ink, fontSize: 19 },
      );
      sfxBtn = makeButton(
        this,
        cx + 104,
        y0 + 112,
        186,
        52,
        c.platform.sfx.muted ? '按键音效：关' : '按键音效：开',
        () => {
          c.setSfxMuted(!c.platform.sfx.muted);
          renderSwitches();
        },
        { fill: c.platform.sfx.muted ? 0xe6dccb : 0xd8f5d9, textColor: PALETTE.ink, fontSize: 19 },
      );
      usBtn = makeButton(
        this,
        cx - 104,
        y0 + 178,
        186,
        50,
        c.accent === 'us' ? '✓ 🇺🇸 美音 (真人)' : '🇺🇸 美音 (真人)',
        () => {
          c.setAccent('us');
          c.platform.speech.say('water', { interrupt: true });
          renderSwitches();
        },
        { fill: c.accent === 'us' ? PALETTE.carrot : 0xf4ecda, textColor: c.accent === 'us' ? PALETTE.white : PALETTE.ink, fontSize: 18 },
      );
      ukBtn = makeButton(
        this,
        cx + 104,
        y0 + 178,
        186,
        50,
        c.accent === 'uk' ? '✓ 🇬🇧 英音 (真人)' : '🇬🇧 英音 (真人)',
        () => {
          c.setAccent('uk');
          c.platform.speech.say('water', { interrupt: true });
          renderSwitches();
        },
        { fill: c.accent === 'uk' ? 0x2563eb : 0xf4ecda, textColor: c.accent === 'uk' ? PALETTE.white : PALETTE.ink, fontSize: 18 },
      );
      layer.add([musicBtn, sfxBtn, usBtn, ukBtn]);
    };
    renderSwitches();

    const tip = this.add
      .text(cx, y0 + 308, '支持美音/英音双真人发音一键切换，点击上方试听确认发音正常', textStyle(16, PALETTE.inkSoft, undefined, { wordWrap: { width: pw - 48 }, align: 'center' }))
      .setOrigin(0.5);
    layer.add(tip);

    layer.add(
      makeButton(
        this,
        cx,
        y0 + 248,
        250,
        52,
        '🔊 试听发音（apple）',
        () => {
          tip.setColor('#7a5a40').setText('正在朗读 apple ……');
          if (speech.test) {
            speech.test('apple', (ok, detail) => {
              if (!tip.active) return;
              if (ok) tip.setColor('#2fa866').setText(`朗读正常（${detail}）`);
              else tip.setColor('#e0484d').setText(`未能朗读（${detail}），请再点一次；游戏内会自动显示文字。`);
            });
          } else {
            speech.say('apple');
            tip.setColor('#2fa866').setText('已发送朗读 apple');
          }
        },
        { fill: PALETTE.sun, textColor: PALETTE.ink, fontSize: 20 },
      ),
    );

    layer.add(makeButton(this, cx, y0 + ph - 40, 140, 48, '关闭', () => layer.destroy(), { fill: PALETTE.carrot, fontSize: 22 }));
  }

  private makeSprintBanner(cx: number, y: number, portrait: boolean): void {
    const st = sprintStatus(ctx().engine, ctx().platform.now());
    if (!st || st.expired) return;
    const bw = Math.min(viewW(this) - 36, portrait ? 560 : 520);
    const bh = 40;
    const c = this.add.container(cx, y).setDepth(32);
    const bg = this.add.graphics();
    bg.fillStyle(PALETTE.ink, 1);
    bg.fillRoundedRect(-bw / 2 - 2, -bh / 2 - 2, bw + 4, bh + 4, 16);
    bg.fillStyle(0xffedd5, 1);
    bg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 14);
    c.add(bg);
    const lbl = this.add
      .text(
        0,
        0,
        `📅 ${st.plan.title} · 剩 ${st.daysLeft} 天 · 今日 ${st.todayQuota} 词 → 点此开冲`,
        textStyle(16, PALETTE.carrotDark),
      )
      .setOrigin(0.5);
    if (lbl.width > bw - 20) lbl.setScale((bw - 20) / lbl.width);
    c.add(lbl);
    c.setSize(bw, bh).setInteractive({ useHandCursor: true });
    c.on('pointerup', () => {
      const lvl = buildSprintTodayLevel(st);
      this.scene.start('battle', { levelId: lvl.id });
    });
  }

  private showMoreModes(limitOver: boolean, tab: 'play' | 'study' = 'play'): void {
    const engine = ctx().engine;
    const portrait = isPortrait(this);
    const pw = Math.min(viewW(this) - 24, portrait ? 660 : 900);
    const ph = Math.min(viewH(this) - 24, portrait ? 790 : 628);
    const { layer, x0, y0, cx } = this.openPanel(pw, ph, '特训与挑战中心');

    const towers = defenseTowers(engine);
    layer.add(
      this.add
        .text(cx, y0 + 72, `金卡防御工事：${towers.summary}`, textStyle(15, towers.count > 0 ? PALETTE.good : PALETTE.inkSoft))
        .setOrigin(0.5),
    );

    // 两大分类切换标签：挑战与肉鸽 / 提分与护眼特训
    layer.add(
      makeButton(
        this,
        cx - 122,
        y0 + 110,
        228,
        42,
        '⚔️ 挑战与肉鸽 (7)',
        () => {
          layer.destroy();
          this.showMoreModes(limitOver, 'play');
        },
        {
          fill: tab === 'play' ? PALETTE.carrot : 0xf4ecda,
          textColor: tab === 'play' ? PALETTE.white : PALETTE.ink,
          fontSize: 18,
        },
      ),
    );
    layer.add(
      makeButton(
        this,
        cx + 122,
        y0 + 110,
        228,
        42,
        '📚 提分与护眼特训 (7)',
        () => {
          layer.destroy();
          this.showMoreModes(limitOver, 'study');
        },
        {
          fill: tab === 'study' ? 0x2563eb : 0xf4ecda,
          textColor: tab === 'study' ? PALETTE.white : PALETTE.ink,
          fontSize: 18,
        },
      ),
    );

    const playModes: { title: string; desc: string; fill: number; icon: IconName; onClick: () => void }[] = [
      {
        title: '3 分钟速通',
        desc: '精选 8 词极速守城，上学前/睡前快速保连胜',
        fill: 0xdcfce7,
        icon: 'bolt',
        onClick: () => {
          layer.destroy();
          if (limitOver) {
            this.showRest();
            return;
          }
          const lvl = buildQuick3MinLevel(engine, ctx().platform.now());
          this.scene.start('battle', { levelId: lvl.id });
        },
      },
      {
        title: '🐉 全服世界 Boss',
        desc: '全网共斗周末大魔王，实时削血赢取限定勋章',
        fill: 0xfee2e2,
        icon: 'fire',
        onClick: () => {
          layer.destroy();
          openWorldBossDialog(() => {
            if (limitOver) {
              this.showRest();
              return;
            }
            const built = buildWorldBossLevel(ctx().platform.now());
            this.scene.start('battle', { levelId: built.level.id, seed: built.seed });
          });
        },
      },
      {
        title: '无尽守卫远征',
        desc: '12 大遗物 × 4 大流派羁绊 + 词族连携清屏技',
        fill: 0xfff0d4,
        icon: 'fire',
        onClick: () => {
          layer.destroy();
          if (limitOver) {
            this.showRest();
            return;
          }
          const lvl = buildExpeditionLevel(engine);
          this.scene.start('battle', { levelId: lvl.id });
        },
      },
      {
        title: '🏆 每周同种子榜',
        desc: '全网同词序同遗物种子远征，冲击本周 Top 25',
        fill: 0xfef3c7,
        icon: 'crown',
        onClick: () => {
          layer.destroy();
          openWeeklyLeaderboardDialog((week) => {
            if (limitOver) {
              this.showRest();
              return;
            }
            const built = buildWeeklyLevel(week);
            this.scene.start('battle', { levelId: built.level.id, seed: built.seed });
          });
        },
      },
      {
        title: '60 秒极速配对',
        desc: '英中连连看狂飙连击，清盘奖励 +3 秒与狂热倍率',
        fill: 0xe0f2fe,
        icon: 'bolt',
        onClick: () => {
          layer.destroy();
          if (limitOver) {
            this.showRest();
            return;
          }
          this.scene.start('speed-match');
        },
      },
      {
        title: '90 秒守卫挑战',
        desc: '限时提速冲连击，打完可发好友影子 PK 破纪录',
        fill: 0xffe4cc,
        icon: 'bolt',
        onClick: () => {
          layer.destroy();
          if (limitOver) {
            this.showRest();
            return;
          }
          const lvl = buildChallengeLevel(engine);
          this.scene.start('battle', { levelId: lvl.id });
        },
      },
      {
        title: '亲子双人 PK',
        desc: '同屏分屏抢答，支持“家长晚 1 秒”公平让步',
        fill: 0xe6f7ed,
        icon: 'star',
        onClick: () => {
          layer.destroy();
          this.scene.start('duel');
        },
      },
    ];

    const studyModes: { title: string; desc: string; fill: number; icon: IconName; onClick: () => void }[] = [
      {
        title: '📝 首字母填空战',
        desc: '上海中考/KET 真题语境首字母填空，锤炼拼写实战',
        fill: 0xffedd5,
        icon: 'pencil',
        onClick: () => {
          layer.destroy();
          this.scene.start('first-letter');
        },
      },
      {
        title: '🎧 护眼磨耳朵电台',
        desc: '随车/睡前暗夜纯音频磨耳朵，大热区盲点不伤眼',
        fill: 0xe0e7ff,
        icon: 'star',
        onClick: () => {
          layer.destroy();
          this.scene.start('audio-radio');
        },
      },
      {
        title: '📅 考前冲刺排期',
        desc: '选定考试单元与天数，自动拆解每天 6 分钟任务',
        fill: 0xfef3c7,
        icon: 'tasks',
        onClick: () => {
          layer.destroy();
          openSprintPlanDialog(
            (lvlId) => this.scene.start('battle', { levelId: lvlId }),
            () => this.scene.restart(),
          );
        },
      },
      {
        title: '📷 粘贴/拍照听写',
        desc: '支持黑板拍照识词、班级听写短链与共性错词雷达',
        fill: 0xe8f3ff,
        icon: 'pencil',
        onClick: () => {
          layer.destroy();
          openCustomDictationDialog((levelId) => this.scene.start('battle', { levelId }));
        },
      },
      {
        title: '🧩 词块拼句工坊',
        desc: '用高频真题例句按意群词块拼句，听整句炼语感',
        fill: 0xecfccb,
        icon: 'pencil',
        onClick: () => {
          layer.destroy();
          this.scene.start('sentence-builder');
        },
      },
      {
        title: '专项特训中心',
        desc: '形近词辨析 · 词性转换 · 高频词组 · 自然拼读',
        fill: 0xf3e8ff,
        icon: 'tasks',
        onClick: () => {
          layer.destroy();
          this.scene.start('exam-drill');
        },
      },
      {
        title: '60 秒微故事',
        desc: '用刚学过的单词读宠物奇幻冒险，答对领 +150 经验',
        fill: 0xfde8ef,
        icon: 'chest',
        onClick: () => {
          layer.destroy();
          const ids = engine.seenWordIds().slice(-8);
          openMicroStoryDialog(ids);
        },
      },
    ];

    const modes = tab === 'play' ? playModes : studyModes;

    const cols = 2;
    const gapX = 12;
    const gapY = 10;
    const cw = (pw - 44 - gapX) / cols;
    const ch = portrait ? 132 : 88;
    const startY = y0 + 142;

    modes.forEach((m, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const bx = x0 + 22 + col * (cw + gapX);
      const by = startY + row * (ch + gapY);
      const card = this.add.container(bx + cw / 2, by + ch / 2);
      const cg = this.add.graphics();
      cg.fillStyle(PALETTE.ink, 1);
      cg.fillRoundedRect(-cw / 2 - 3, -ch / 2 - 3, cw + 6, ch + 6, 18);
      cg.fillStyle(m.fill, 1);
      cg.fillRoundedRect(-cw / 2, -ch / 2, cw, ch, 15);
      card.add(cg);

      const iconX = -cw / 2 + 34;
      card.add(makeIcon(this, m.icon, iconX, portrait ? -32 : -10, 30, PALETTE.ink));
      card.add(
        this.add
          .text(-cw / 2 + 64, portrait ? -32 : -22, m.title, textStyle(portrait ? 22 : 22, PALETTE.ink))
          .setOrigin(0, 0.5),
      );
      card.add(
        this.add
          .text(
            -cw / 2 + (portrait ? 18 : 64),
            portrait ? 24 : 20,
            m.desc,
            textStyle(14, PALETTE.inkSoft, undefined, {
              wordWrap: { width: cw - (portrait ? 36 : 80), useAdvancedWrap: true },
            }),
          )
          .setOrigin(0, 0.5),
      );

      card.setSize(cw, ch).setInteractive({ useHandCursor: true });
      card.on('pointerdown', () => card.setScale(0.97));
      card.on('pointerout', () => card.setScale(1));
      card.on('pointerup', () => {
        card.setScale(1);
        ctx().platform.sfx.play('tap');
        m.onClick();
      });
      layer.add(card);
    });

    layer.add(makeButton(this, cx, y0 + ph - 40, 150, 46, '关闭', () => layer.destroy(), { fill: PALETTE.carrot, fontSize: 22 }));
  }

  private showRest(): void {
    if (this.resting) return;
    this.resting = true;
    const engine = ctx().engine;
    const lim = limitStatus(engine, ctx().platform.now());
    const pw = Math.min(viewW(this) - 32, 540);
    const { layer, y0, cx } = this.openPanel(pw, 400, '今天学够啦！');
    const pet = petState(engine);

    layer.add(
      this.add
        .text(
          cx,
          y0 + 84,
          `今天学了 ${Math.round(lim.used)} 分钟，真棒。休息一下，明天再来守家`,
          textStyle(20, PALETTE.ink, undefined, { wordWrap: { width: pw - 50 }, align: 'center' }),
        )
        .setOrigin(0.5),
    );
    if (pet) {
      layer.add(new PetView(this, cx, y0 + 250, pet.kind, pet.stage, pet.stage >= 4 ? 0.95 : 1.15, { outfit: pet.outfit }));
    } else {
      layer.add(new MonsterView(this, cx, y0 + 170, -1, 'apple', 0, 1.1, 'hidden'));
    }

    layer.add(
      makeButton(
        this,
        cx + 110,
        y0 + 400 - 46,
        180,
        54,
        '好的',
        () => {
          this.resting = false;
          layer.destroy();
        },
        { fontSize: 24 },
      ),
    );
    layer.add(
      makeButton(
        this,
        cx - 100,
        y0 + 400 - 46,
        210,
        54,
        '家长：再玩 10 分钟',
        () => {
          if (isDialogOpen()) return;
          const q = makeParentQuiz(Math.random);
          openTextDialog({
            title: '请家长来答一下',
            message: `${q.question}（答对了今天再加 10 分钟）`,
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
                    addDailyBonus(engine, ctx().platform.now());
                    await ctx().save();
                    track('limit_bonus');
                    this.resting = false;
                    this.scene.restart({});
                    return true;
                  }
                  setStatus('不对哦，请家长来答');
                  return false;
                },
              },
            ],
          });
        },
        { fill: PALETTE.board, textColor: PALETTE.ink, fontSize: 19 },
      ),
    );
  }

  private makePet(x: number, y: number, portrait: boolean): void {
    const engine = ctx().engine;
    const pet = petState(engine);
    const addHitZone = (w: number, h: number, fn: () => void) => {
      this.add
        .zone(x, y - h / 2, w, h)
        .setInteractive({ useHandCursor: true })
        .on('pointerup', () => !isDialogOpen() && fn());
    };

    if (!pet) {
      new PetView(this, x, y, 1, 0, portrait ? 1.15 : 1);
      const bubble = this.add.container(x, y - (portrait ? 118 : 104));
      const bg = this.add.graphics();
      bg.fillStyle(PALETTE.ink, 1);
      bg.fillRoundedRect(-93, -21, 186, 42, 21);
      bg.fillStyle(PALETTE.carrot, 1);
      bg.fillRoundedRect(-90, -18, 180, 36, 18);
      bg.fillTriangle(-9, 17, 9, 17, 0, 28);
      bubble.add(bg);
      bubble.add(this.add.text(0, 0, '领一个小伙伴', textStyle(20, PALETTE.white)).setOrigin(0.5));
      this.tweens.add({
        targets: bubble,
        y: bubble.y - 8,
        duration: 600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
      addHitZone(170, 190, () => this.showAdopt());
      return;
    }

    const sc = (portrait ? 1.1 : 0.95) * (pet.stage >= 4 ? 0.9 : 1);
    const view = new PetView(this, x, y, pet.kind, pet.stage, sc, {
      crack: pet.stage === 0 ? Math.min(2, pet.points) : 0,
      outfit: pet.outfit,
    });
    const label = pet.stage === 0 ? `再认识 ${pet.toNext} 个词就孵出来` : pet.name;
    const height =
      pet.stage === 0
        ? 84
        : 88 * PET_STAGE_SCALES[pet.stage] + (pet.stage >= 5 ? 40 : pet.stage >= 3 ? 28 : 18);
    this.add
      .text(x, y - height * sc - 16, label, textStyle(18, PALETTE.ink, undefined, { backgroundColor: '#fff4dccc', padding: { x: 10, y: 3 } }))
      .setOrigin(0.5);
    addHitZone(190, 200, () => {
      view.cheer();
      if (pet.stage > 0) this.speakPetPhrase(x, y - height * sc - 54);
      this.showPet();
    });
  }

  private speakPetPhrase(x: number, y: number): void {
    const phrases: [string, string][] = [
      ['Awesome!', '太棒了！'],
      ['Great job!', '干得好！'],
      ['You got this!', '你一定行！'],
      ["Let's go!", '出发守城！'],
      ['Super star!', '超级明星！'],
      ['Keep it up!', '继续加油！'],
    ];
    const [en, zh] = phrases[Math.floor(Math.random() * phrases.length)];
    ctx().platform.speech.say(en, { interrupt: true });
    const pop = this.add
      .text(x, y, `${en} ${zh}`, textStyle(20, PALETTE.carrotDark, FONT_EN, { backgroundColor: '#fff8e6', padding: { x: 10, y: 4 } }))
      .setOrigin(0.5)
      .setDepth(80);
    this.tweens.add({ targets: pop, y: y - 34, alpha: 0, delay: 900, duration: 500, onComplete: () => pop.destroy() });
  }

  private showAdopt(): void {
    const pw = Math.min(viewW(this) - 32, 620);
    const { layer, x0, y0, cx } = this.openPanel(pw, 430, '选一颗蛋，领回家');
    layer.add(
      this.add.text(cx, y0 + 80, '多认识单词，蛋会孵出来，还会一点点长大', textStyle(19, PALETTE.inkSoft)).setOrigin(0.5),
    );
    const SPECIES_TAGS = ['技能 1.5× 得分狂热', '成长送开局护盾', '冰冻加长+拼写多1机会'];
    PET_KINDS.forEach((info, kind) => {
      const px = x0 + pw * ((kind + 0.5) / 3);
      const py = y0 + 236;
      layer.add(new PetView(this, px, py, kind, 0, 1.2));
      layer.add(this.add.text(px, py + 24, `会孵出${info.name}`, textStyle(19, PALETTE.ink)).setOrigin(0.5));
      layer.add(this.add.text(px, py + 48, SPECIES_TAGS[kind] ?? '', textStyle(14, PALETTE.carrotDark)).setOrigin(0.5));
      layer.add(
        makeButton(
          this,
          px,
          py + 92,
          Math.min(170, pw / 3 - 16),
          50,
          '就选它',
          () => {
            ctx().engine.data.pet = { kind, at: ctx().platform.now() };
            ctx().save();
            track('pet_adopt', { kind });
            ctx().platform.sfx.play('win');
            this.scene.restart();
          },
          { fontSize: 22 },
        ),
      );
    });
    layer.add(
      makeButton(this, cx, y0 + 430 - 36, 140, 46, '再想想', () => layer.destroy(), {
        fill: PALETTE.board,
        textColor: PALETTE.ink,
        fontSize: 20,
      }),
    );
  }

  private showPet(): void {
    const pet = petState(ctx().engine);
    if (!pet) return;
    const pw = Math.min(viewW(this) - 32, 580);
    const title = pet.stage === 0 ? `${PET_KINDS[pet.kind].egg}` : `${pet.name} · ${pet.title}`;
    const { layer, y0, cx } = this.openPanel(pw, 520, title);
    const petY = y0 + 250;
    const maxed = pet.nextTitle === null;
    const stages = maxed ? [pet.stage] : [pet.stage, pet.stage + 1];

    stages.forEach((st, idx) => {
      const px = stages.length === 1 ? cx : cx + (idx === 0 ? -pw / 4 : pw / 4);
      const view = new PetView(this, px, petY, pet.kind, st, st >= 4 ? 0.95 : 1.1, {
        crack: st === 0 ? Math.min(2, pet.points) : 0,
        outfit: idx === 0 ? pet.outfit : -1,
      });
      if (idx === 1) view.setAlpha(0.35);
      layer.add(view);
      layer.add(
        this.add
          .text(px, petY + 26, idx === 0 ? '现在' : `下一个：${PET_STAGES[st].title}`, textStyle(18, idx === 0 ? PALETTE.ink : PALETTE.inkSoft))
          .setOrigin(0.5),
      );
    });
    if (stages.length === 2) layer.add(makeIcon(this, 'arrow', cx, petY - 60, 40));

    const barW = pw - 100;
    const barY = y0 + 320;
    const g = this.add.graphics();
    g.fillStyle(PALETTE.ink, 1);
    g.fillRoundedRect(cx - barW / 2 - 4, barY - 15, barW + 8, 30, 15);
    g.fillStyle(0xeee7cf, 1);
    g.fillRoundedRect(cx - barW / 2, barY - 11, barW, 22, 11);
    if (pet.progress > 0) {
      g.fillStyle(PALETTE.good, 1);
      g.fillRoundedRect(cx - barW / 2, barY - 11, Math.max(22, barW * pet.progress), 22, 11);
    }
    layer.add(g);
    layer.add(
      this.add.text(cx, barY, maxed ? '已经长到最大啦' : `成长 ${pet.points} / ${pet.points + pet.toNext}`, textStyle(16, PALETTE.ink, FONT_EN)).setOrigin(0.5),
    );

    const desc = maxed
      ? `${pet.name}已经是传说伙伴了！`
      : pet.stage === 0
        ? `再认识 ${pet.toNext} 个词，蛋就孵出来了`
        : `再点亮 ${pet.toNext} 张图鉴卡，就长成「${pet.nextTitle}」`;
    layer.add(this.add.text(cx, barY + 36, desc, textStyle(20, PALETTE.ink)).setOrigin(0.5));

    const curPerk = petPerk(pet.stage, pet.kind);
    const nextPerk = maxed ? curPerk : petPerk(pet.stage + 1, pet.kind);
    const perkLine = curPerk.text
      ? `本领：${curPerk.text}`
      : nextPerk.text
        ? `长大后的本领：${nextPerk.text}`
        : '认得一个词点亮一张卡 +1，会拼了变金卡再 +1';
    layer.add(
      this.add
        .text(cx, barY + 68, perkLine, textStyle(17, curPerk.text ? PALETTE.good : PALETTE.inkSoft, undefined, { wordWrap: { width: pw - 50 }, align: 'center' }))
        .setOrigin(0.5),
    );

    const btnY = y0 + 520 - 42;
    if (pet.stage > 0) {
      layer.add(
        makeButton(this, cx - 156, btnY, 136, 48, '宠物衣柜', () => {
          layer.destroy();
          this.showPetWardrobe();
        }, {
          fill: 0xe8f3ff,
          textColor: PALETTE.ink,
          fontSize: 20,
        }),
      );
      layer.add(
        makeButton(this, cx, btnY, 136, 48, pet.named ? '改名字' : '起名字', () => openPetNameDialog(() => this.scene.restart()), {
          fill: PALETTE.sun,
          textColor: PALETTE.ink,
          fontSize: 20,
        }),
      );
      layer.add(makeButton(this, cx + 156, btnY, 136, 48, '关闭', () => layer.destroy(), { fill: PALETTE.carrot, fontSize: 20 }));
    } else {
      layer.add(makeButton(this, cx, btnY, 150, 48, '关闭', () => layer.destroy(), { fill: PALETTE.carrot, fontSize: 21 }));
    }
  }

  private showPetWardrobe(): void {
    const engine = ctx().engine;
    const pet = petState(engine);
    if (!pet || pet.stage <= 0) return;
    const unlocked = unlockedPetOutfits(engine);
    const pw = Math.min(viewW(this) - 24, 640);
    const ph = 540;
    const { layer, x0, y0, cx } = this.openPanel(pw, ph, `${pet.name}的衣柜`);

    let preview: PetView | undefined;
    const renderPreview = () => {
      preview?.destroy();
      const curOutfit = engine.data.pet?.outfit ?? -1;
      preview = new PetView(this, cx, y0 + 218, pet.kind, pet.stage, pet.stage >= 4 ? 0.95 : 1.1, { outfit: curOutfit });
      layer.add(preview);
    };
    renderPreview();

    layer.add(
      this.add
        .text(cx, y0 + 244, `已解锁 ${unlocked} / ${OUTFITS.length} 种装扮（可同步带进战场！）`, textStyle(17, PALETTE.inkSoft))
        .setOrigin(0.5),
    );

    const items: { id: number; label: string; ok: boolean }[] = [
      { id: -1, label: '无装扮', ok: true },
      ...OUTFITS.map((name, idx) => ({ id: idx, label: idx < unlocked ? name : `${(idx + 1) * 50}词`, ok: idx < unlocked })),
    ];
    const cols = 4;
    const bw = Math.floor((pw - 48 - (cols - 1) * 8) / cols);
    const curOutfit = engine.data.pet?.outfit ?? -1;

    items.forEach((item, i) => {
      const bx = x0 + 24 + (i % cols) * (bw + 8) + bw / 2;
      const by = y0 + 292 + Math.floor(i / cols) * 52;
      const active = curOutfit === item.id;
      layer.add(
        makeButton(
          this,
          bx,
          by,
          bw,
          44,
          item.label,
          () => {
            if (!item.ok || !engine.data.pet) return;
            engine.data.pet.outfit = item.id;
            ctx().save();
            ctx().platform.sfx.play('correct');
            layer.destroy();
            this.showPetWardrobe();
          },
          {
            fill: active ? PALETTE.carrot : item.ok ? PALETTE.board : 0xe6dccb,
            textColor: active ? PALETTE.white : item.ok ? PALETTE.ink : PALETTE.inkSoft,
            fontSize: 16,
            disabled: !item.ok,
          },
        ),
      );
    });

    layer.add(
      makeButton(
        this,
        cx - 88,
        y0 + ph - 40,
        150,
        48,
        '跟它说话',
        () => {
          preview?.cheer();
          this.speakPetPhrase(cx, y0 + 96);
        },
        { fill: PALETTE.sun, textColor: PALETTE.ink, fontSize: 20 },
      ),
    );
    layer.add(
      makeButton(
        this,
        cx + 88,
        y0 + ph - 40,
        150,
        48,
        '穿好了',
        () => {
          layer.destroy();
          this.scene.restart();
        },
        { fill: PALETTE.carrot, fontSize: 20 },
      ),
    );
  }

  private makeBadge(cx: number, y: number, portrait: boolean): void {
    const engine = ctx().engine;
    const now = ctx().platform.now();
    const st = streakInfo(engine, now);
    const daily = dailyStatus(engine, now);
    const doneCount = daily.tasks.filter((t) => t.done).length;
    const rank = rankForXp(engine.xp);
    const outfits = unlockedOutfitCount(knownWordCount(engine));
    const canClaim = daily.allDone && !daily.claimed;
    const dailyLabel = canClaim ? '开宝箱！' : st.days > 0 ? `${st.days}天 · ${doneCount}/3` : `今日任务 ${doneCount}/3`;
    const dailyIcon: IconName = canClaim ? 'chest' : st.days > 0 ? 'fire' : 'tasks';
    const bw = portrait ? 204 : 210;
    const bh = 44;
    const gap = portrait ? 10 : 12;

    const dailyBtn = makeButton(this, cx - bw - gap, y, bw, bh, dailyLabel, () => this.showDaily(), {
      fill: canClaim ? PALETTE.sun : 0xfff6e5,
      textColor: PALETTE.ink,
      fontSize: 19,
      icon: dailyIcon,
    });
    if (canClaim) {
      this.tweens.add({ targets: dailyBtn, scale: 1.06, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    makeButton(this, cx, y, bw, bh, `🏰 ${rank.title}`, () => this.showRank(), {
      fill: 0xfff6e5,
      textColor: PALETTE.ink,
      fontSize: 19,
    });
    makeButton(this, cx + bw + gap, y, bw, bh, `装扮 ${outfits}/${OUTFITS.length}`, () => this.showOutfits(), {
      fill: 0xfff6e5,
      textColor: PALETTE.ink,
      fontSize: 19,
      icon: 'bow',
    });
  }

  private openPanel(w: number, h: number, title: string) {
    const W = viewW(this);
    const H = viewH(this);
    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add(this.add.rectangle(W / 2, H / 2, W, H, 0, 0.4).setInteractive());
    const g = this.add.graphics();
    const x0 = W / 2 - w / 2;
    const y0 = H / 2 - h / 2;
    drawBoard(g, x0, y0, w, h, 24);
    layer.add(g);
    layer.add(this.add.text(W / 2, y0 + 40, title, textStyle(32)).setOrigin(0.5));
    return { layer, x0, y0, cx: W / 2 };
  }

  private makeParentGoalBanner(cx: number, y: number, portrait: boolean): void {
    const engine = ctx().engine;
    const g = parentGoalProgress(engine);
    if (!g || g.claimed) return;
    const bw = Math.min(viewW(this) - 36, portrait ? 580 : 540);
    const bh = 46;
    const c = this.add.container(cx, y).setDepth(30);
    const bg = this.add.graphics();
    bg.fillStyle(PALETTE.ink, 1);
    bg.fillRoundedRect(-bw / 2 - 3, -bh / 2 - 3, bw + 6, bh + 6, 20);
    bg.fillStyle(g.done ? PALETTE.sun : 0xfff8e6, 1);
    bg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 17);
    const pct = Math.min(1, g.have / Math.max(1, g.target));
    if (!g.done && pct > 0) {
      bg.fillStyle(0xd8f5d9, 1);
      bg.fillRoundedRect(-bw / 2, -bh / 2, Math.max(24, bw * pct), bh, 17);
    }
    c.add(bg);
    const label = g.done
      ? `🎉 亲子约定达成！点此兑现：${g.reward}`
      : `🎯 约定：${g.have}/${g.target} ${g.unitLabel} → ${g.reward}`;
    const txt = this.add.text(0, 0, label, textStyle(18, PALETTE.ink)).setOrigin(0.5);
    if (txt.width > bw - 26) txt.setScale((bw - 26) / txt.width);
    c.add(txt);
    c.setSize(bw, bh);
    if (g.done) {
      c.setInteractive({ useHandCursor: true });
      this.tweens.add({ targets: c, scale: 1.03, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      c.on('pointerup', () => {
        if (isDialogOpen()) return;
        const q = makeParentQuiz(Math.random);
        openTextDialog({
          title: '家长确认兑现奖励',
          message: `孩子已完成约定（奖励：${g.reward}）！请家长回答 ${q.question} 确认已兑现：`,
          text: '',
          readOnly: false,
          short: true,
          placeholder: '写答案',
          buttons: [
            {
              label: '确认兑现',
              primary: true,
              onClick: async (val, setStatus) => {
                if (Number(val.trim()) === q.answer) {
                  claimParentGoal(engine);
                  await ctx().save();
                  track('parent_goal_claim', { type: g.type });
                  ctx().platform.sfx.play('win');
                  this.scene.restart();
                  return true;
                }
                setStatus('不对哦，请家长来确认');
                return false;
              },
            },
          ],
        });
      });
    }
  }

  private showDaily(): void {
    const engine = ctx().engine;
    const now = ctx().platform.now();
    const daily = dailyStatus(engine, now);
    const st = streakInfo(engine, now);
    const pw = Math.min(viewW(this) - 32, 540);
    const { layer, x0, y0, cx } = this.openPanel(pw, 512, '今日任务');

    const streakText = st.days > 0 ? `已经连续学习 ${st.days} 天${st.today ? '' : '，今天还没学哦'}` : '今天开始，每天来守一会儿家';
    layer.add(this.add.text(cx, y0 + 74, streakText, textStyle(19, PALETTE.inkSoft)).setOrigin(0.5));
    const freezeMsg = st.usedFreezeYesterday
      ? `🛡️ 护签盾刚刚帮你保住了连胜！（剩余 ${st.freezes}/2 张）`
      : `🛡️ 护签盾：${st.freezes}/2 张（每连续学习 3 天自动获 1 张，漏学自动保连胜）`;
    const ft = this.add
      .text(cx, y0 + 102, freezeMsg, textStyle(15, st.usedFreezeYesterday ? PALETTE.good : 0x3b82f6))
      .setOrigin(0.5);
    if (ft.width > pw - 36) ft.setScale((pw - 36) / ft.width);
    layer.add(ft);

    daily.tasks.forEach((task, i) => {
      const ty = y0 + 158 + i * 68;
      const g = this.add.graphics();
      g.fillStyle(task.done ? 0xd8f5d9 : PALETTE.white, 1);
      g.fillRoundedRect(x0 + 24, ty - 28, pw - 48, 56, 14);
      g.lineStyle(3, task.done ? PALETTE.good : 0xc9b99c, 1);
      g.strokeRoundedRect(x0 + 24, ty - 28, pw - 48, 56, 14);
      g.fillStyle(task.done ? PALETTE.good : 0xe6dccb, 1);
      g.fillCircle(x0 + 56, ty, 16);
      layer.add(g);
      if (task.done) layer.add(makeIcon(this, 'check', x0 + 56, ty, 22));
      layer.add(this.add.text(x0 + 86, ty, task.label, textStyle(23, PALETTE.ink)).setOrigin(0, 0.5));
      layer.add(
        this.add.text(x0 + pw - 42, ty, `${task.have}/${task.goal}`, textStyle(22, task.done ? PALETTE.good : PALETTE.inkSoft, FONT_EN)).setOrigin(1, 0.5),
      );
    });

    const chestY = y0 + 158 + 204 + 14;
    const canClaim = daily.allDone && !daily.claimed;
    const chestLabel = daily.claimed
      ? '今天的宝箱开过啦，明天再来'
      : canClaim
        ? '开宝箱  +300 经验'
        : '三个都完成，开宝箱 +300 经验';
    const chestBtn = makeButton(
      this,
      cx,
      chestY,
      pw - 80,
      66,
      chestLabel,
      () => {
        const before = rankForXp(engine.xp);
        const gain = claimDailyChest(engine, ctx().platform.now());
        if (!gain) return;
        track('chest_open', { streak: st.days });
        ctx().save();
        ctx().platform.sfx.play('win');
        const after = rankForXp(engine.xp);
        const msg = after.index > before.index ? `+${gain} 经验！升级为「${after.title}」` : `+${gain} 经验！`;
        const pop = this.add
          .text(cx, chestY - 20, msg, textStyle(34, PALETTE.carrotDark, undefined, { stroke: '#ffffff', strokeThickness: 8 }))
          .setOrigin(0.5)
          .setDepth(1100);
        this.tweens.add({ targets: pop, y: chestY - 120, scale: 1.2, duration: 900, ease: 'Cubic.easeOut' });
        this.time.delayedCall(1300, () => this.scene.restart());
      },
      {
        fill: canClaim ? PALETTE.sun : 0xe6dccb,
        textColor: canClaim ? PALETTE.ink : PALETTE.inkSoft,
        fontSize: 23,
        disabled: !canClaim,
        icon: canClaim ? 'chest' : undefined,
      },
    );
    layer.add(chestBtn);
    if (canClaim) {
      this.tweens.add({ targets: chestBtn, scale: 1.04, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    layer.add(makeButton(this, cx, y0 + 512 - 38, 140, 48, '关闭', () => layer.destroy(), { fill: PALETTE.carrot, fontSize: 22 }));
  }

  private showRank(): void {
    const engine = ctx().engine;
    const rank = rankForXp(engine.xp);
    const tier = castleTier(rank.index);
    const pw = Math.min(viewW(this) - 32, 560);
    const { layer, y0, cx } = this.openPanel(pw, 500, rank.title);

    layer.add(
      this.add.text(cx, y0 + 78, `第 ${rank.index + 1} 级 / 共 ${RANKS.length} 级 · 总经验 ${engine.xp}`, textStyle(19, PALETTE.inkSoft)).setOrigin(0.5),
    );

    const barW = pw - 100;
    const barY = y0 + 122;
    const g = this.add.graphics();
    g.fillStyle(PALETTE.ink, 1);
    g.fillRoundedRect(cx - barW / 2 - 4, barY - 16, barW + 8, 32, 16);
    g.fillStyle(0xeee7cf, 1);
    g.fillRoundedRect(cx - barW / 2, barY - 12, barW, 24, 12);
    if (rank.progress > 0) {
      g.fillStyle(PALETTE.carrot, 1);
      g.fillRoundedRect(cx - barW / 2, barY - 12, Math.max(24, barW * rank.progress), 24, 12);
    }
    layer.add(g);
    layer.add(this.add.text(cx, barY, rank.need ? `${rank.have} / ${rank.need}` : '满级啦', textStyle(18, PALETTE.ink, FONT_EN)).setOrigin(0.5));
    layer.add(
      this.add
        .text(cx, barY + 36, rank.nextTitle ? `再攒 ${rank.need - rank.have} 经验，升级为「${rank.nextTitle}」` : '你已经是守卫之王！', textStyle(19, PALETTE.inkSoft))
        .setOrigin(0.5),
    );

    const cy = y0 + 280;
    const nextTier = Math.min(CASTLE_NAMES.length - 1, tier + 1);
    const tiers = tier === nextTier ? [tier] : [tier, nextTier];
    tiers.forEach((tr, idx) => {
      const px = tiers.length === 1 ? cx : cx + (idx === 0 ? -pw / 4 : pw / 4);
      const castle = makeCastle(this, px, cy, 0.95, tr);
      if (idx === 1) castle.setAlpha(0.4);
      layer.add(castle);
      layer.add(
        this.add
          .text(px, cy + 96, idx === 0 ? `现在：${CASTLE_NAMES[tr]}` : `下一个：${CASTLE_NAMES[tr]}`, textStyle(19, idx === 0 ? PALETTE.ink : PALETTE.inkSoft))
          .setOrigin(0.5),
      );
    });
    if (tiers.length === 2) layer.add(makeIcon(this, 'arrow', cx, cy + 20, 40));

    layer.add(
      this.add
        .text(
          cx,
          y0 + 500 - 84,
          '守住关卡、连击、开宝箱都能拿经验；每升两级，家会变得更气派',
          textStyle(16, PALETTE.inkSoft, undefined, { wordWrap: { width: pw - 60 }, align: 'center' }),
        )
        .setOrigin(0.5),
    );
    layer.add(
      makeButton(this, cx - 88, y0 + 500 - 40, 166, 48, '🏰 建设城堡', () => {
        layer.destroy();
        this.scene.start('castle');
      }, { fill: PALETTE.good, fontSize: 20 }),
    );
    layer.add(makeButton(this, cx + 88, y0 + 500 - 40, 140, 48, '关闭', () => layer.destroy(), { fill: PALETTE.carrot, fontSize: 22 }));
  }

  private showOutfits(): void {
    const W = viewW(this);
    const H = viewH(this);
    const portrait = isPortrait(this);
    const known = knownWordCount(ctx().engine);
    const unlocked = unlockedOutfitCount(known);
    const layer = this.add.container(0, 0).setDepth(1000);
    layer.add(this.add.rectangle(W / 2, H / 2, W, H, 0, 0.35).setInteractive());

    const cols = portrait ? 2 : 5;
    const rows = Math.ceil(OUTFITS.length / cols);
    const cellW = portrait ? 300 : 210;
    const pw = cols * cellW + 40;
    const ph = rows * 190 + 150;
    const g = this.add.graphics();
    drawBoard(g, W / 2 - pw / 2, H / 2 - ph / 2, pw, ph, 24);
    layer.add(g);
    layer.add(this.add.text(W / 2, H / 2 - ph / 2 + 36, '小怪装扮', textStyle(32)).setOrigin(0.5));

    const toNext = wordsToNextOutfit(known);
    layer.add(
      this.add
        .text(
          W / 2,
          H / 2 - ph / 2 + 72,
          toNext ? `已认识 ${known} 个词 · 再认识 ${toNext} 个解锁下一个` : `已认识 ${known} 个词 · 全部解锁啦！`,
          textStyle(19, PALETTE.inkSoft),
        )
        .setOrigin(0.5),
    );

    OUTFITS.forEach((name, idx) => {
      const mx = W / 2 - pw / 2 + 20 + cellW / 2 + (idx % cols) * cellW;
      const my = H / 2 - ph / 2 + 110 + Math.floor(idx / cols) * 190 + 95;
      const m = new MonsterView(this, mx, my - 6, -200 - idx, 'apple', idx, 0.8, 'hidden', idx < unlocked ? idx : -1);
      m.disableInteractive();
      if (idx >= unlocked) m.setAlpha(0.35);
      layer.add(m);
      layer.add(
        this.add
          .text(mx, my + 74, idx < unlocked ? name : `${(idx + 1) * 50} 词解锁`, textStyle(17, idx < unlocked ? PALETTE.ink : PALETTE.inkSoft))
          .setOrigin(0.5),
      );
    });

    layer.add(makeButton(this, W / 2, H / 2 + ph / 2 - 4, 140, 48, '关闭', () => layer.destroy(), { fill: PALETTE.carrot, fontSize: 22 }));
  }
}
