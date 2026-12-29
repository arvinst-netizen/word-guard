import Phaser from 'phaser';
import { BattleScene } from './scenes/BattleScene';
import { LevelsScene } from './scenes/LevelsScene';
import { MenuScene } from './scenes/MenuScene';
import { ResultScene } from './scenes/ResultScene';
import { SplashScene } from './scenes/SplashScene';
import { hex, PALETTE, setRenderScale } from './theme';
import { bindUiArtGame } from './ui-art';
import { PetView } from './ui/pet';

const LAZY_SCENES: Record<string, () => Promise<new () => Phaser.Scene>> = {
  castle: () => import('./scenes/CastleScene').then((m) => m.CastleScene),
  duel: () => import('./scenes/DuelScene').then((m) => m.DuelScene),
  'speed-match': () => import('./scenes/SpeedMatchScene').then((m) => m.SpeedMatchScene),
};

export interface PhaserRuntimeHandle {
  game: Phaser.Game;
  startScene: (key: string, data?: object) => void;
  restartActiveScenes: () => void;
  resizeToHost: (host: HTMLElement, inDomMode: boolean) => void;
}

function pickViewport(host?: HTMLElement): { portrait: boolean; w: number; h: number } {
  const iw = Math.max(320, host?.clientWidth || window.innerWidth);
  const ih = Math.max(320, host?.clientHeight || window.innerHeight);
  if (ih > iw * 1.1) {
    return { portrait: true, w: 720, h: Math.round(Math.min(1560, Math.max(1280, (720 * ih) / iw))) };
  }
  return { portrait: false, w: Math.round(Math.min(1560, Math.max(1280, (720 * iw) / ih))), h: 720 };
}

export function createPhaserRuntime(
  stageHost: HTMLElement,
  onSceneCreate: (key: string) => void,
): PhaserRuntimeHandle {
  let vp = pickViewport(stageHost);
  const fit = Math.min(
    (stageHost.clientWidth || window.innerWidth) / vp.w,
    (stageHost.clientHeight || window.innerHeight) / vp.h,
  );
  const dpr = Math.min(2, Math.max(1, Math.round(fit * (window.devicePixelRatio || 1) * 4) / 4));
  setRenderScale(dpr);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: stageHost,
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
    ],
  });

  bindUiArtGame(game);
  (window as unknown as Record<string, unknown>).__wordGuard = game;
  (window as unknown as Record<string, unknown>).__wgPet = PetView;

  const attached = new Set<string>();
  const attachSceneListener = (sc: Phaser.Scene) => {
    if (attached.has(sc.scene.key)) return;
    attached.add(sc.scene.key);
    sc.events.on(Phaser.Scenes.Events.CREATE, () => onSceneCreate(sc.scene.key));
  };

  game.events.once('ready', () => {
    for (const sc of game.scene.scenes) attachSceneListener(sc);
    onSceneCreate('splash');
  });

  const lazyPending = new Map<string, Promise<void>>();
  const ensureScene = (key: string): Promise<void> => {
    if (game.scene.getScene(key)) return Promise.resolve();
    const loader = LAZY_SCENES[key];
    if (!loader) return Promise.resolve();
    let p = lazyPending.get(key);
    if (!p) {
      p = loader().then((Ctor) => {
        if (!game.scene.getScene(key)) {
          const added = game.scene.add(key, Ctor, false);
          if (added) attachSceneListener(added);
        }
      });
      lazyPending.set(key, p);
    }
    return p;
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      for (const sc of game.scene.getScenes(true)) {
        if (sc instanceof BattleScene) sc.events.emit('app-hidden');
      }
    }
  });

  return {
    game,
    startScene: (key: string, data?: object) => {
      void ensureScene(key).then(() => {
        for (const sc of game.scene.getScenes(true)) {
          if (sc.scene.key !== key) game.scene.stop(sc.scene.key);
        }
        game.scene.start(key, data);
      });
    },
    restartActiveScenes: () => {
      for (const sc of game.scene.getScenes(true)) sc.scene.restart();
    },
    resizeToHost: (host: HTMLElement, inDomMode: boolean) => {
      const next = pickViewport(host);
      if (next.portrait === vp.portrait && Math.abs(next.w - vp.w) < 32 && Math.abs(next.h - vp.h) < 32) return;
      vp = next;
      game.scale.setGameSize(vp.w * dpr, vp.h * dpr);
      if (!inDomMode) {
        for (const sc of game.scene.getScenes(true)) {
          const resume = (sc as Phaser.Scene & { getResumeData?: () => unknown }).getResumeData?.();
          sc.scene.restart((resume ?? sc.sys.settings.data) as object);
        }
      }
    },
  };
}
