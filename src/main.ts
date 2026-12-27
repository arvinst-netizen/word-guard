import './game/ui/design-tokens.css';
import Phaser from 'phaser';
import { applyArtIndex } from './core/content/art';
import { clearPicturesWhere } from './core/content/words';
import { trackAppOpen } from './game/analytics';
import { autoSyncOnBoot } from './game/cloud-sync';
import { ctx, initContext } from './game/context';
import { makeEmojiUnsupportedChecker } from './game/emoji';
import { FONT_CSS, UI_GLYPHS } from './game/fonts';
import { hasIconLoaded, isArtPic, isIconPic, isTextPic, loadArtManifest, preloadIcons } from './game/pictures';
import { AudioRadioScene } from './game/scenes/AudioRadioScene';
import { BattleScene } from './game/scenes/BattleScene';
import { CastleScene } from './game/scenes/CastleScene';
import { DuelScene } from './game/scenes/DuelScene';
import { ExamDrillScene } from './game/scenes/ExamDrillScene';
import { FirstLetterScene } from './game/scenes/FirstLetterScene';
import { LevelsScene } from './game/scenes/LevelsScene';
import { MenuScene } from './game/scenes/MenuScene';
import { PlacementScene } from './game/scenes/PlacementScene';
import { ResultScene } from './game/scenes/ResultScene';
import { SentenceBuilderScene } from './game/scenes/SentenceBuilderScene';
import { SpeedMatchScene } from './game/scenes/SpeedMatchScene';
import { SplashScene } from './game/scenes/SplashScene';
import { StatsScene } from './game/scenes/StatsScene';
import { WordBookScene } from './game/scenes/WordBookScene';
import { hex, PALETTE, setRenderScale } from './game/theme';
import { bindUiArtGame, preloadUiArt } from './game/ui-art';
import {
  mountAppShell,
  registerDomNavigator,
  type DomViewId,
  type ShellTabId,
} from './game/ui/app-shell';
import { syncDocumentSkin } from './game/ui/dom';
import { PetView } from './game/ui/pet';
import { renderExamDrillView } from './game/views/exam-drill-view';
import { renderGrowthView } from './game/views/growth-view';
import { renderHubView } from './game/views/hub-view';
import { renderRadioView } from './game/views/radio-view';
import { createWebPlatform } from './platform/web';

const IMMERSIVE_SCENES = new Set(['splash', 'battle', 'result', 'duel', 'speed-match']);

function sceneToTab(key: string): ShellTabId {
  if (key === 'levels') return 'map';
  if (key === 'exam-drill' || key === 'first-letter' || key === 'sentence-builder' || key === 'audio-radio') return 'hub';
  if (key === 'wordbook' || key === 'stats' || key === 'castle') return 'growth';
  return 'home';
}

function pickViewport(host?: HTMLElement): { portrait: boolean; w: number; h: number } {
  const iw = Math.max(320, host?.clientWidth || window.innerWidth);
  const ih = Math.max(320, host?.clientHeight || window.innerHeight);
  if (ih > iw * 1.1) {
    return { portrait: true, w: 720, h: Math.round(Math.min(1560, Math.max(1280, (720 * ih) / iw))) };
  }
  return { portrait: false, w: Math.round(Math.min(1560, Math.max(1280, (720 * iw) / ih))), h: 720 };
}

async function loadFonts(): Promise<void> {
  const style = document.createElement('style');
  style.textContent = FONT_CSS;
  document.head.appendChild(style);
  const done = Promise.all([
    document.fonts.load('500 40px "Baloo 2"', 'Word'),
    document.fonts.load('700 40px "Baloo 2"', 'Word'),
    document.fonts.load('40px "ZCOOL KuaiLe"', UI_GLYPHS),
  ]).catch(() => undefined);
  await Promise.race([done, new Promise((r) => setTimeout(r, 1500))]);
}

function registerServiceWorker(): void {
  if (
    !('serviceWorker' in navigator) ||
    (location.protocol !== 'https:' && location.hostname !== 'localhost') ||
    window.top !== window.self
  ) {
    return;
  }
  navigator.serviceWorker.register('sw.js').catch(() => undefined);
}

async function boot(): Promise<void> {
  syncDocumentSkin();
  const platform = createWebPlatform();
  await Promise.all([initContext(platform), loadFonts()]);
  void autoSyncOnBoot();
  await Promise.all([preloadIcons(), loadArtManifest(applyArtIndex), preloadUiArt()]);

  trackAppOpen({
    sessions: (ctx().engine.data.sessions ?? []).length,
    xp: ctx().engine.xp,
  });

  const isUnsupportedEmoji = makeEmojiUnsupportedChecker();
  const cleared = clearPicturesWhere((pic) =>
    isTextPic(pic) || isArtPic(pic) ? false : isIconPic(pic) ? !hasIconLoaded(pic) : isUnsupportedEmoji(pic),
  );
  if (cleared > 0) console.info(`这台设备有 ${cleared} 个图显示不出来，已改为显示文字`);

  const appRoot = document.getElementById('app') ?? document.body;
  let game: Phaser.Game | undefined;
  let activeDomCleanup: (() => void) | null = null;
  let inDomMode = false;

  const leaveDomView = () => {
    activeDomCleanup?.();
    activeDomCleanup = null;
    inDomMode = false;
  };

  const startScene = (key: string, data?: object) => {
    if (!game) return;
    leaveDomView();
    shell.setMode('game');
    for (const sc of game.scene.getScenes(true)) {
      if (sc.scene.key !== key) game.scene.stop(sc.scene.key);
    }
    game.scene.start(key, data);
  };

  const startBattle = (levelId: string, extra?: object) => {
    startScene('battle', { levelId, ...(extra ?? {}) });
  };

  const openDomView = (view: DomViewId) => {
    leaveDomView();
    inDomMode = true;
    shell.setNavVisible(true);
    shell.setMode('dom');
    shell.domHost.scrollTop = 0;

    if (view === 'hub') {
      shell.setActiveTab('hub');
      renderHubView(shell.domHost, {
        startBattle,
        startScene,
        openDomView: (v) =>
          openDomView(v === 'growth' ? 'growth-wordbook' : v === 'exam-drill' ? 'exam-drill' : 'audio-radio'),
        refreshHome: () => startScene('menu'),
      });
    } else if (view === 'growth-wordbook' || view === 'growth-stats' || view === 'growth-castle') {
      shell.setActiveTab('growth');
      const sub = view === 'growth-stats' ? 'stats' : view === 'growth-castle' ? 'castle' : 'wordbook';
      renderGrowthView(
        shell.domHost,
        {
          startBattle,
          startScene,
          onSkinChanged: () => {
            if (game) {
              for (const sc of game.scene.getScenes(true)) sc.scene.restart();
            }
          },
          onProfileChanged: () => openDomView('growth-stats'),
        },
        sub,
      );
    } else if (view === 'exam-drill') {
      shell.setActiveTab('hub');
      activeDomCleanup = renderExamDrillView(shell.domHost, () => openDomView('hub'));
    } else if (view === 'audio-radio') {
      shell.setActiveTab('hub');
      activeDomCleanup = renderRadioView(shell.domHost, () => openDomView('hub'));
    }
  };

  registerDomNavigator(openDomView);

  const shell = mountAppShell(appRoot, (tab) => {
    ctx().platform.sfx.play('tap');
    if (tab === 'home') startScene('menu');
    else if (tab === 'map') startScene('levels');
    else if (tab === 'hub') openDomView('hub');
    else if (tab === 'growth') openDomView('growth-wordbook');
  });
  shell.refreshIcons();

  let vp = pickViewport(shell.stageHost);
  const fit = Math.min(
    (shell.stageHost.clientWidth || window.innerWidth) / vp.w,
    (shell.stageHost.clientHeight || window.innerHeight) / vp.h,
  );
  const dpr = Math.min(2, Math.max(1, Math.round(fit * (window.devicePixelRatio || 1) * 4) / 4));
  setRenderScale(dpr);
  document.getElementById('loading')?.remove();

  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: shell.stageHost,
    backgroundColor: hex(PALETTE.skyTop),
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: vp.w * dpr,
      height: vp.h * dpr,
    },
    input: { activePointers: 3 },
    audio: { noAudio: true },
    scene: [
      SplashScene,
      MenuScene,
      LevelsScene,
      BattleScene,
      ResultScene,
      WordBookScene,
      PlacementScene,
      StatsScene,
      DuelScene,
      ExamDrillScene,
      SpeedMatchScene,
      SentenceBuilderScene,
      CastleScene,
      FirstLetterScene,
      AudioRadioScene,
    ],
  });

  bindUiArtGame(game);
  (window as unknown as Record<string, unknown>).__wordGuard = game;
  (window as unknown as Record<string, unknown>).__wgPet = PetView;

  const syncShellWithScene = (key: string) => {
    if (inDomMode) return;
    const immersive = IMMERSIVE_SCENES.has(key);
    shell.setNavVisible(!immersive);
    if (!immersive) shell.setActiveTab(sceneToTab(key));
  };

  game.events.once('ready', () => {
    for (const sc of game!.scene.scenes) {
      sc.events.on(Phaser.Scenes.Events.CREATE, () => syncShellWithScene(sc.scene.key));
    }
    syncShellWithScene('splash');
  });

  let resizeTimer = 0;
  const scheduleResize = (immediate = false) => {
    clearTimeout(resizeTimer);
    const run = () => {
      if (!game) return;
      const next = pickViewport(shell.stageHost);
      if (next.portrait === vp.portrait && Math.abs(next.w - vp.w) < 32 && Math.abs(next.h - vp.h) < 32) return;
      vp = next;
      game.scale.setGameSize(vp.w * dpr, vp.h * dpr);
      if (!inDomMode) {
        for (const sc of game.scene.getScenes(true)) {
          const resume = (sc as Phaser.Scene & { getResumeData?: () => unknown }).getResumeData?.();
          sc.scene.restart((resume ?? sc.sys.settings.data) as object);
        }
      }
    };
    if (immediate) requestAnimationFrame(run);
    else resizeTimer = window.setTimeout(run, 220);
  };
  window.addEventListener('resize', () => scheduleResize(false));
  window.addEventListener('wg-layout-change', () => scheduleResize(true));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game) {
      for (const sc of game.scene.getScenes(true)) {
        if (sc instanceof BattleScene) sc.events.emit('app-hidden');
      }
    }
  });
}

boot();
registerServiceWorker();
