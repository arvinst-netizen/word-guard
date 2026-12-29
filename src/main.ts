import './game/ui/design-tokens.css';
import { applyArtIndex } from './core/content/art';
import { clearPicturesWhere } from './core/content/words';
import { petState, rankForXp } from './core/rewards';
import { trackAppOpen } from './game/analytics';
import { autoSyncOnBoot } from './game/cloud-sync';
import { ctx, initContext } from './game/context';
import { makeEmojiUnsupportedChecker } from './game/emoji';
import { FONT_CSS, UI_GLYPHS } from './game/fonts';
import type { PhaserRuntimeHandle } from './game/phaser-runtime';
import { hasIconLoaded, isArtPic, isIconPic, isTextPic, loadArtManifest } from './game/pictures';
import { preloadUiArt } from './game/ui-art';
import {
  mountAppShell,
  registerDomNavigator,
  registerSceneNavigator,
  type DomViewId,
  type ShellTabId,
} from './game/ui/app-shell';
import { syncDocumentSkin } from './game/ui/dom';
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
  await Promise.race([done, new Promise((r) => setTimeout(r, 450))]);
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
  const hash = location.hash;
  const wantsDomOnly = hash === '#workbench' || hash === '#hub' || hash === '#growth';

  // 首屏即刻并行启动 Phaser 引擎拆包下载（避免串行等待图片/清单后再发现 phaser.js，手机 5G 立省 3–5 秒）
  let phaserModPromise: Promise<typeof import('./game/phaser-runtime')> | null = wantsDomOnly
    ? null
    : import('./game/phaser-runtime');
  const loadPhaserModule = () => {
    if (!phaserModPromise) phaserModPromise = import('./game/phaser-runtime');
    return phaserModPromise;
  };

  const platform = createWebPlatform();
  await Promise.all([initContext(platform), loadFonts()]);
  void autoSyncOnBoot();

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
      runtimePromise = loadPhaserModule().then(({ createPhaserRuntime }) => {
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

  let domViewSeq = 0;

  const openDomView = (view: DomViewId) => {
    leaveDomView();
    inDomMode = true;
    const seq = ++domViewSeq;
    shell.setNavVisible(true);
    shell.setMode('dom');
    shell.domHost.scrollTop = 0;
    shell.domHost.innerHTML =
      '<div class="wg-container"><div class="wg-card" style="text-align:center;padding:28px;color:var(--wg-ink-soft);font-weight:700;">加载中…</div></div>';

    if (view === 'hub') {
      shell.setActiveTab('hub');
      void import('./game/views/hub-view').then(({ renderHubView }) => {
        if (!inDomMode || seq !== domViewSeq) return;
        renderHubView(shell.domHost, {
          startBattle,
          startScene,
          openDomView: (v) => openDomView(v === 'growth' ? 'growth-wordbook' : v),
          refreshHome: () => startScene('menu'),
        });
      });
    } else if (view === 'workbench') {
      shell.setActiveTab('hub');
      void import('./game/views/workbench-view').then(({ renderWorkbenchView }) => {
        if (!inDomMode || seq !== domViewSeq) return;
        renderWorkbenchView(shell.domHost, () => openDomView('hub'), startBattle);
      });
    } else if (view === 'growth-wordbook' || view === 'growth-stats' || view === 'growth-castle') {
      shell.setActiveTab('growth');
      const sub = view === 'growth-stats' ? 'stats' : view === 'growth-castle' ? 'castle' : 'wordbook';
      void import('./game/views/growth-view').then(({ renderGrowthView }) => {
        if (!inDomMode || seq !== domViewSeq) return;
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
      });
    } else if (view === 'exam-drill') {
      shell.setActiveTab('hub');
      void import('./game/views/exam-drill-view').then(({ renderExamDrillView }) => {
        if (!inDomMode || seq !== domViewSeq) return;
        activeDomCleanup = renderExamDrillView(shell.domHost, () => openDomView('hub'));
      });
    } else if (view === 'audio-radio') {
      shell.setActiveTab('hub');
      void import('./game/views/radio-view').then(({ renderRadioView }) => {
        if (!inDomMode || seq !== domViewSeq) return;
        activeDomCleanup = renderRadioView(shell.domHost, () => openDomView('hub'));
      });
    } else if (view === 'first-letter') {
      shell.setActiveTab('hub');
      void import('./game/views/first-letter-view').then(({ renderFirstLetterView }) => {
        if (!inDomMode || seq !== domViewSeq) return;
        activeDomCleanup = renderFirstLetterView(shell.domHost, () => openDomView('hub'));
      });
    } else if (view === 'sentence-builder') {
      shell.setActiveTab('hub');
      void import('./game/views/sentence-builder-view').then(({ renderSentenceBuilderView }) => {
        if (!inDomMode || seq !== domViewSeq) return;
        activeDomCleanup = renderSentenceBuilderView(shell.domHost, () => openDomView('hub'));
      });
    } else if (view === 'placement') {
      shell.setActiveTab('hub');
      void import('./game/views/placement-view').then(({ renderPlacementView }) => {
        if (!inDomMode || seq !== domViewSeq) return;
        activeDomCleanup = renderPlacementView(shell.domHost, () => openDomView('hub'), startBattle);
      });
    }
  };

  registerDomNavigator(openDomView);
  registerSceneNavigator(startScene);

  const shell = mountAppShell(appRoot, (tab) => {
    ctx().platform.sfx.play('tap');
    if (tab === 'home') startScene('menu');
    else if (tab === 'map') startScene('levels');
    else if (tab === 'hub') openDomView('hub');
    else if (tab === 'growth') openDomView('growth-wordbook');
  });
  shell.refreshIcons();

  // 后台非阻塞预加载：优先只拉取当前城堡/宠物与导航图标，词图清单与 SVG 图标后台就绪，不再阻塞首屏
  const petKeys = ['dragon', 'fox', 'owl'] as const;
  const rank = rankForXp(ctx().engine.xp);
  const castleTier = Math.min(4, Math.floor(rank.index / 2));
  const ps = petState(ctx().engine);
  const priorityUi = [`castle-${castleTier}`, `pet-${petKeys[ps?.kind ?? 0]}-${Math.max(0, Math.min(5, ps?.stage ?? 0))}`];

  void preloadUiArt({
    priority: priorityUi,
    onManifestReady: () => shell.refreshIcons(),
  });

  void loadArtManifest(applyArtIndex).then(() => {
    const isUnsupportedEmoji = makeEmojiUnsupportedChecker();
    const cleared = clearPicturesWhere((pic) =>
      isTextPic(pic) || isArtPic(pic) ? false : isIconPic(pic) ? !hasIconLoaded(pic) : isUnsupportedEmoji(pic),
    );
    if (cleared > 0) console.info(`这台设备有 ${cleared} 个图显示不出来，已改为显示文字`);
  });

  trackAppOpen({
    sessions: (ctx().engine.data.sessions ?? []).length,
    xp: ctx().engine.xp,
  });

  // 按需支持直接深度进入 DOM 视图（如 #workbench / #hub），否则直接挂载已预热的 Phaser 舞台
  if (hash === '#workbench') {
    document.getElementById('loading')?.remove();
    openDomView('workbench');
  } else if (hash === '#hub') {
    document.getElementById('loading')?.remove();
    openDomView('hub');
  } else if (hash === '#growth') {
    document.getElementById('loading')?.remove();
    openDomView('growth-stats');
  } else {
    void ensurePhaser().finally(() => {
      document.getElementById('loading')?.remove();
    });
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
