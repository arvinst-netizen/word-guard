import './game/ui/design-tokens.css';
import { applyArtIndex } from './core/content/art';
import { clearPicturesWhere } from './core/content/words';
import { trackAppOpen } from './game/analytics';
import { autoSyncOnBoot } from './game/cloud-sync';
import { ctx, initContext } from './game/context';
import { makeEmojiUnsupportedChecker } from './game/emoji';
import { FONT_CSS, UI_GLYPHS } from './game/fonts';
import type { PhaserRuntimeHandle } from './game/phaser-runtime';
import { hasIconLoaded, isArtPic, isIconPic, isTextPic, loadArtManifest, preloadIcons } from './game/pictures';
import { preloadUiArt } from './game/ui-art';
import {
  mountAppShell,
  registerDomNavigator,
  type DomViewId,
  type ShellTabId,
} from './game/ui/app-shell';
import { syncDocumentSkin } from './game/ui/dom';
import { renderExamDrillView } from './game/views/exam-drill-view';
import { renderFirstLetterView } from './game/views/first-letter-view';
import { renderGrowthView } from './game/views/growth-view';
import { renderHubView } from './game/views/hub-view';
import { renderPlacementView } from './game/views/placement-view';
import { renderRadioView } from './game/views/radio-view';
import { renderSentenceBuilderView } from './game/views/sentence-builder-view';
import { renderWorkbenchView } from './game/views/workbench-view';
import { createWebPlatform } from './platform/web';

const IMMERSIVE_SCENES = new Set(['splash', 'battle', 'result', 'duel', 'speed-match']);

function sceneToTab(key: string): ShellTabId {
  if (key === 'levels') return 'map';
  if (key === 'castle') return 'growth';
  return 'home';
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
  let runtime: PhaserRuntimeHandle | null = null;
  let runtimePromise: Promise<PhaserRuntimeHandle> | null = null;
  let activeDomCleanup: (() => void) | null = null;
  let inDomMode = false;

  const leaveDomView = () => {
    activeDomCleanup?.();
    activeDomCleanup = null;
    inDomMode = false;
  };

  const syncShellWithScene = (key: string) => {
    if (inDomMode) return;
    const immersive = IMMERSIVE_SCENES.has(key);
    shell.setNavVisible(!immersive);
    if (!immersive) shell.setActiveTab(sceneToTab(key));
  };

  const ensurePhaser = (): Promise<PhaserRuntimeHandle> => {
    if (runtime) return Promise.resolve(runtime);
    if (!runtimePromise) {
      runtimePromise = import('./game/phaser-runtime').then(({ createPhaserRuntime }) => {
        runtime = createPhaserRuntime(shell.stageHost, syncShellWithScene);
        return runtime;
      });
    }
    return runtimePromise;
  };

  const startScene = (key: string, data?: object) => {
    leaveDomView();
    shell.setMode('game');
    void ensurePhaser().then((rt) => {
      if (!inDomMode) rt.startScene(key, data);
    });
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
        openDomView: (v) => openDomView(v === 'growth' ? 'growth-wordbook' : v),
        refreshHome: () => startScene('menu'),
      });
    } else if (view === 'workbench') {
      shell.setActiveTab('hub');
      renderWorkbenchView(shell.domHost, () => openDomView('hub'), startBattle);
    } else if (view === 'growth-wordbook' || view === 'growth-stats' || view === 'growth-castle') {
      shell.setActiveTab('growth');
      const sub = view === 'growth-stats' ? 'stats' : view === 'growth-castle' ? 'castle' : 'wordbook';
      renderGrowthView(
        shell.domHost,
        {
          startBattle,
          startScene,
          onSkinChanged: () => runtime?.restartActiveScenes(),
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
    } else if (view === 'first-letter') {
      shell.setActiveTab('hub');
      activeDomCleanup = renderFirstLetterView(shell.domHost, () => openDomView('hub'));
    } else if (view === 'sentence-builder') {
      shell.setActiveTab('hub');
      activeDomCleanup = renderSentenceBuilderView(shell.domHost, () => openDomView('hub'));
    } else if (view === 'placement') {
      shell.setActiveTab('hub');
      activeDomCleanup = renderPlacementView(shell.domHost, () => openDomView('hub'), startBattle);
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

  document.getElementById('loading')?.remove();

  // 按需支持直接深度进入 DOM 视图（如 #workbench / #hub），否则异步加载 Phaser 舞台
  const hash = location.hash;
  if (hash === '#workbench') {
    openDomView('workbench');
  } else if (hash === '#hub') {
    openDomView('hub');
  } else if (hash === '#growth') {
    openDomView('growth-stats');
  } else {
    void ensurePhaser();
  }

  let resizeTimer = 0;
  const scheduleResize = (immediate = false) => {
    clearTimeout(resizeTimer);
    const run = () => {
      runtime?.resizeToHost(shell.stageHost, inDomMode);
    };
    if (immediate) requestAnimationFrame(run);
    else resizeTimer = window.setTimeout(run, 220);
  };
  window.addEventListener('resize', () => scheduleResize(false));
  window.addEventListener('wg-layout-change', () => scheduleResize(true));
}

boot();
registerServiceWorker();
