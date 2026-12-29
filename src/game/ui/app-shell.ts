import { APP_VERSION } from '../analytics';
import { uiArtUrl } from '../ui-art';
import { el, syncDocumentSkin } from './dom';

export type ShellTabId = 'home' | 'map' | 'hub' | 'growth';
export type DomViewId =
  | 'hub'
  | 'workbench'
  | 'growth-wordbook'
  | 'growth-stats'
  | 'growth-castle'
  | 'exam-drill'
  | 'audio-radio'
  | 'first-letter'
  | 'sentence-builder'
  | 'placement';

let domNavigateHandler: ((view: DomViewId) => void) | null = null;
let sceneNavigateHandler: ((sceneKey: string, data?: object) => void) | null = null;

export function registerDomNavigator(fn: (view: DomViewId) => void): void {
  domNavigateHandler = fn;
}

export function registerSceneNavigator(fn: (sceneKey: string, data?: object) => void): void {
  sceneNavigateHandler = fn;
}

export function navigateDomView(view: DomViewId): boolean {
  if (!domNavigateHandler) return false;
  domNavigateHandler(view);
  return true;
}

export function navigatePhaserScene(sceneKey: string, data?: object): boolean {
  if (!sceneNavigateHandler) return false;
  sceneNavigateHandler(sceneKey, data);
  return true;
}

export interface AppShellHandle {
  root: HTMLDivElement;
  stageHost: HTMLDivElement;
  domHost: HTMLDivElement;
  setMode: (mode: 'game' | 'dom') => void;
  setNavVisible: (visible: boolean) => void;
  setActiveTab: (tab: ShellTabId) => void;
  refreshIcons: () => void;
}

const TABS: { id: ShellTabId; label: string; icon: string; fallback: string }[] = [
  { id: 'home', label: '首页', icon: 'icon-castle', fallback: '🏠' },
  { id: 'map', label: '冒险地图', icon: 'icon-map', fallback: '🗺️' },
  { id: 'hub', label: '特训玩法', icon: 'icon-shield', fallback: '🎯' },
  { id: 'growth', label: '图鉴成长', icon: 'icon-book', fallback: '📚' },
];

let shellInstance: AppShellHandle | null = null;

export function getAppShell(): AppShellHandle | null {
  return shellInstance;
}

/**
 * 挂载 v7.0 三端自适应壳层（手机底部 4-Tab / iPad 竖屏居中浮栏 / iPad 横屏 86px 窄轨 / 电脑 212px 侧栏）。
 */
export function mountAppShell(parent: HTMLElement, onTabSelect: (tab: ShellTabId) => void): AppShellHandle {
  syncDocumentSkin();
  parent.innerHTML = '';

  const root = el('div', { attrs: { id: 'wg-shell', 'data-mode': 'game', 'data-nav': 'hidden' } });
  const main = el('div', { attrs: { id: 'wg-main' } });
  const stageHost = el('div', { attrs: { id: 'wg-stage' } });
  const domHost = el('div', { attrs: { id: 'wg-dom-view' } });
  main.append(stageHost, domHost);

  const nav = el('nav', { attrs: { id: 'wg-nav', 'aria-label': '主导航' } });
  const brand = el(
    'div',
    { className: 'wg-nav-brand' },
    el('img', { attrs: { src: 'icon-192.png', alt: '单词守卫', loading: 'lazy', decoding: 'async' } }),
    el(
      'div',
      {},
      el('div', { className: 'wg-nav-brand-title', text: '单词守卫' }),
      el('div', { className: 'wg-nav-brand-ver', text: `Word Guard v${APP_VERSION}` }),
    ),
  );
  nav.appendChild(brand);

  const btnMap = new Map<ShellTabId, HTMLButtonElement>();
  const iconHolders = new Map<ShellTabId, HTMLSpanElement>();

  for (const t of TABS) {
    const iconHolder = el('span', { css: 'display:grid;place-items:center;width:28px;height:28px;font-size:21px;line-height:1;' });
    iconHolder.textContent = t.fallback;
    iconHolders.set(t.id, iconHolder);

    const btn = el(
      'button',
      {
        className: 'wg-nav-btn',
        attrs: { type: 'button', 'data-tab': t.id, 'data-active': t.id === 'home' ? 'true' : 'false' },
      },
      iconHolder,
      el('span', { text: t.label }),
    );
    btn.addEventListener('click', () => onTabSelect(t.id));
    btnMap.set(t.id, btn);
    nav.appendChild(btn);
  }

  nav.appendChild(
    el(
      'a',
      {
        className: 'wg-nav-guide-link',
        attrs: { href: './guide.html', target: '_blank', rel: 'noopener' },
        css: 'margin-top:auto;font-size:12px;font-weight:700;color:var(--wg-ink-muted);text-decoration:none;padding:8px 12px;border-radius:10px;display:none;',
      },
      '📖 家长与使用指南',
    ),
  );

  root.append(main, nav);
  parent.appendChild(root);

  const refreshIcons = () => {
    for (const t of TABS) {
      const url = uiArtUrl(t.icon);
      const holder = iconHolders.get(t.id);
      if (url && holder) {
        holder.innerHTML = '';
        holder.appendChild(el('img', { className: 'wg-nav-icon', attrs: { src: url, alt: '' } }));
      }
    }
  };

  const handle: AppShellHandle = {
    root,
    stageHost,
    domHost,
    setMode: (mode) => {
      root.dataset.mode = mode;
    },
    setNavVisible: (visible) => {
      root.dataset.nav = visible ? 'visible' : 'hidden';
      window.dispatchEvent(new Event('wg-layout-change'));
    },
    setActiveTab: (tab) => {
      for (const [id, b] of btnMap) b.dataset.active = id === tab ? 'true' : 'false';
    },
    refreshIcons,
  };

  shellInstance = handle;
  return handle;
}
