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

  // 首屏即刻并行启动 Phaser 引擎拆包下载，带 5G 弱网自动重试与旧缓存哈希错配自愈
  let phaserModPromise: Promise<typeof import('./game/phaser-runtime')> | null = null;
  const loadPhaserModule = (): Promise<typeof import('./game/phaser-runtime')> => {
    if (!phaserModPromise) {
      phaserModPromise = (async () => {
        let lastErr: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            return await import('./game/phaser-runtime');
          } catch (err) {
            lastErr = err;
            if (attempt < 2) {
              await new Promise((r) => setTimeout(r, attempt === 0 ? 600 : 1500));
            }
          }
        }
        phaserModPromise = null;
        throw lastErr;
      })();
    }
    return phaserModPromise;
  };
  if (!wantsDomOnly) void loadPhaserModule().catch(() => undefined);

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
      runtimePromise = loadPhaserModule()
        .then(({ createPhaserRuntime }) => {
          runtime = createPhaserRuntime(shell.stageHost, syncShellWithScene);
          return runtime;
        })
        .catch((err) => {
          runtimePromise = null;
          throw err;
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

  const showSlowOrFailedLoading = (failed: boolean) => {
    const box = document.getElementById('loading');
    if (!box) return;
    box.innerHTML = '';
    const card = document.createElement('div');
    card.style.cssText =
      'max-width:340px;margin:0 20px;padding:22px 20px;background:#fffdf7;border:3px solid #4a2f1b;border-radius:22px;box-shadow:0 8px 0 rgba(74,47,27,.16);text-align:center;color:#4a2f1b;font:600 15px/1.6 PingFang SC,Microsoft YaHei,sans-serif;';
    card.innerHTML = failed
      ? '<div style="font-size:20px;font-weight:900;margin-bottom:8px;">⚠️ 5G 网络波动，引擎未加载完成</div><div style="font-size:13px;color:#755337;margin-bottom:16px;">可一键重试，或直接免引擎秒开听写工作台与特训功能：</div>'
      : '<div style="font-size:19px;font-weight:900;margin-bottom:6px;">单词守卫 正在加载引擎…</div><div style="font-size:13px;color:#755337;margin-bottom:14px;">当前移动网络较慢，正在自动重连；也可以先免引擎秒开：</div>';

    const mkBtn = (label: string, bg: string, fg: string, onClick: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = `display:block;width:100%;margin-top:8px;padding:11px 14px;border-radius:14px;border:2.5px solid #4a2f1b;background:${bg};color:${fg};font:800 15px PingFang SC,Microsoft YaHei,sans-serif;cursor:pointer;`;
      b.addEventListener('click', onClick);
      return b;
    };

    if (failed) {
      card.appendChild(
        mkBtn('🔄 重新加载游戏引擎', '#ff7a33', '#ffffff', () => {
          box.innerHTML = '<span>单词守卫 正在重新连接…</span>';
          void bootPhaserWithRecovery();
        }),
      );
    }
    card.appendChild(
      mkBtn('👩‍🏫 秒开班群 / 粘贴听写工作台', '#dcfce7', '#4a2f1b', () => {
        box.remove();
        openDomView('workbench');
      }),
    );
    card.appendChild(
      mkBtn('🎯 秒开特训玩法与磨耳朵', '#e8f3ff', '#4a2f1b', () => {
        box.remove();
        openDomView('hub');
      }),
    );
    box.appendChild(card);
  };

  const bootPhaserWithRecovery = async (): Promise<void> => {
    const slowTimer = window.setTimeout(() => {
      if (!runtime && !inDomMode) showSlowOrFailedLoading(false);
    }, 4500);
    try {
      await ensurePhaser();
      window.clearTimeout(slowTimer);
      document.getElementById('loading')?.remove();
    } catch {
      window.clearTimeout(slowTimer);
      // 若命中发版后的旧 SW 缓存哈希错配，自动清壳缓存并刷新 1 次自愈（sessionStorage 防死循环）
      const healKey = 'word-guard:chunk-heal-v80';
      let alreadyHealed = false;
      try {
        alreadyHealed = sessionStorage.getItem(healKey) === '1';
      } catch {
        // ignore
      }
      if (!alreadyHealed) {
        try {
          sessionStorage.setItem(healKey, '1');
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.filter((k) => k.startsWith('word-guard-shell')).map((k) => caches.delete(k)));
          }
        } catch {
          // ignore
        }
        location.reload();
        return;
      }
      shell.setNavVisible(true);
      showSlowOrFailedLoading(true);
    }
  };

  // 按需支持直接深度进入 DOM 视图（如 #workbench / #hub），否则安全挂载 Phaser 舞台（绝不静默白屏）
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
    void bootPhaserWithRecovery();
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
