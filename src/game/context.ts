import { emptyLearnerData, LearningEngine, parseLearnerData } from '../core/learning/engine';
import type { Platform, SpeechAccent } from '../platform/types';
import { scheduleCloudPush } from './cloud-sync';

export interface ChildProfile {
  id: string;
  name: string;
  createdAt: number;
}

export interface GameContext {
  platform: Platform;
  engine: LearningEngine;
  profiles: ChildProfile[];
  activeProfile: ChildProfile;
  save(): Promise<void>;
  resetProgress(): Promise<void>;
  switchProfile(id: string): Promise<void>;
  addProfile(name: string): Promise<ChildProfile | null>;
  renameProfile(id: string, name: string): Promise<void>;
  deleteProfile(id: string): Promise<boolean>;
  setSfxMuted(muted: boolean): void;
  setMusicMuted(muted: boolean): void;
  readonly accent: SpeechAccent;
  setAccent(accent: SpeechAccent): void;
}

const LEGACY_LEARNER_KEY = 'learner-v1';
const SETTINGS_KEY = 'settings-v1';
const PROFILES_KEY = 'profiles-v1';
const MAX_PROFILES = 3;

const storageKeyForProfile = (id: string): string =>
  id === 'default' ? LEGACY_LEARNER_KEY : `${LEGACY_LEARNER_KEY}:${id}`;

let current: GameContext | null = null;

interface ProfilesStore {
  activeId: string;
  list: ChildProfile[];
}

export async function initContext(platform: Platform): Promise<GameContext> {
  let store: ProfilesStore = {
    activeId: 'default',
    list: [{ id: 'default', name: '小守卫 1', createdAt: platform.now() }],
  };
  try {
    const raw = await platform.storage.get(PROFILES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ProfilesStore>;
      if (Array.isArray(parsed.list) && parsed.list.length > 0) {
        const clean = parsed.list
          .filter((p): p is ChildProfile => !!p && typeof p.id === 'string' && typeof p.name === 'string')
          .slice(0, MAX_PROFILES);
        if (clean.length > 0) {
          store = {
            list: clean,
            activeId: clean.some((p) => p.id === parsed.activeId) ? (parsed.activeId as string) : clean[0].id,
          };
        }
      }
    }
  } catch {
    // ignore malformed profile list
  }

  const saveProfiles = () => platform.storage.set(PROFILES_KEY, JSON.stringify(store));
  const loadProfileData = async (id: string) =>
    parseLearnerData(await platform.storage.get(storageKeyForProfile(id))) ?? emptyLearnerData(platform.now());

  const engine = new LearningEngine(await loadProfileData(store.activeId));

  let accent: SpeechAccent = 'us';
  try {
    const saved = JSON.parse((await platform.storage.get(SETTINGS_KEY)) ?? '{}');
    platform.sfx.muted = !!(saved.sfxMuted ?? saved.muted);
    platform.music.muted = !!saved.musicMuted;
    if (saved.accent === 'uk' || saved.accent === 'us') accent = saved.accent;
  } catch {
    // ignore
  }
  platform.speech.setAccent?.(accent);
  const saveSettings = () =>
    void platform.storage.set(
      SETTINGS_KEY,
      JSON.stringify({ sfxMuted: platform.sfx.muted, musicMuted: platform.music.muted, accent }),
    );

  const getActive = () => store.list.find((p) => p.id === store.activeId) ?? store.list[0];

  current = {
    platform,
    engine,
    get profiles() {
      return store.list;
    },
    get activeProfile() {
      return getActive();
    },
    save: async () => {
      const id = store.activeId;
      await platform.storage.set(storageKeyForProfile(id), engine.serialize());
      scheduleCloudPush(id, engine.data);
    },
    resetProgress: async () => {
      engine.data = emptyLearnerData(platform.now());
      await platform.storage.set(storageKeyForProfile(store.activeId), engine.serialize());
    },
    switchProfile: async (id: string) => {
      if (!store.list.some((p) => p.id === id) || id === store.activeId) return;
      await platform.storage.set(storageKeyForProfile(store.activeId), engine.serialize());
      store.activeId = id;
      await saveProfiles();
      engine.data = await loadProfileData(id);
    },
    addProfile: async (name: string) => {
      if (store.list.length >= MAX_PROFILES) return null;
      const id = `p${Date.now().toString(36).slice(-4)}`;
      const profile: ChildProfile = {
        id,
        name: name.trim().slice(0, 12) || `小守卫 ${store.list.length + 1}`,
        createdAt: platform.now(),
      };
      await platform.storage.set(storageKeyForProfile(store.activeId), engine.serialize());
      store.list = [...store.list, profile];
      store.activeId = id;
      await saveProfiles();
      engine.data = emptyLearnerData(platform.now());
      await platform.storage.set(storageKeyForProfile(id), engine.serialize());
      return profile;
    },
    renameProfile: async (id: string, name: string) => {
      const clean = name.trim().slice(0, 12);
      if (!clean) return;
      store.list = store.list.map((p) => (p.id === id ? { ...p, name: clean } : p));
      await saveProfiles();
    },
    deleteProfile: async (id: string) => {
      if (store.list.length <= 1 || id === 'default') return false;
      store.list = store.list.filter((p) => p.id !== id);
      if (store.activeId === id) {
        store.activeId = store.list[0].id;
        engine.data = await loadProfileData(store.activeId);
      }
      await saveProfiles();
      return true;
    },
    setSfxMuted: (muted) => {
      platform.sfx.muted = muted;
      saveSettings();
    },
    setMusicMuted: (muted) => {
      platform.music.muted = muted;
      saveSettings();
    },
    get accent() {
      return accent;
    },
    setAccent: (next) => {
      accent = next;
      platform.speech.setAccent?.(next);
      saveSettings();
    },
  };
  return current;
}

export function ctx(): GameContext {
  if (!current) throw new Error('游戏上下文还没初始化');
  return current;
}
