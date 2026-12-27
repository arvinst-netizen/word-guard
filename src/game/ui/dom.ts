import { getSkin, type VisualSkin } from '../theme';

type SkinListener = (skin: VisualSkin) => void;
const skinListeners = new Set<SkinListener>();

export function syncDocumentSkin(skin: VisualSkin = getSkin()): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.skin = skin;
  }
  for (const fn of skinListeners) {
    try {
      fn(skin);
    } catch {
      // ignore listener errors
    }
  }
}

export function onSkinChange(fn: SkinListener): () => void {
  skinListeners.add(fn);
  return () => skinListeners.delete(fn);
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts: { className?: string; css?: string; text?: string; html?: string; attrs?: Record<string, string> } = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts.className) node.className = opts.className;
  if (opts.css) node.style.cssText = opts.css;
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.html !== undefined) node.innerHTML = opts.html;
  if (opts.attrs) {
    for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  }
  for (const ch of children) {
    if (ch === null || ch === undefined || ch === false) continue;
    node.append(typeof ch === 'string' ? document.createTextNode(ch) : ch);
  }
  return node;
}

export function stopPhaserBubble(node: HTMLElement): void {
  for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click']) {
    node.addEventListener(ev, (e) => e.stopPropagation());
  }
}
