import { el, stopPhaserBubble, syncDocumentSkin } from './dom';

let openCount = 0;

export function isModalOpen(): boolean {
  return openCount > 0;
}

export interface ModalOptions {
  title: string;
  size?: 'compact' | 'default' | 'wide';
  subtitle?: string;
  iconUrl?: string;
  closeOnBackdrop?: boolean;
  onClose?: () => void;
}

export interface ModalHandle {
  shade: HTMLDivElement;
  box: HTMLDivElement;
  body: HTMLDivElement;
  foot: HTMLDivElement;
  close: () => void;
}

/**
 * 统一双皮肤响应式弹窗：桌面/iPad 横屏居中卡片，手机自动底部抽屉（Bottom Sheet）。
 * 自动同步 data-skin（童趣/少年风）、阻止事件穿透到 Phaser、支持 Esc 关闭。
 */
export function createModal(opts: ModalOptions): ModalHandle {
  syncDocumentSkin();
  openCount += 1;

  const shade = el('div', { className: 'wg-modal-shade', attrs: { role: 'dialog', 'aria-modal': 'true' } });
  const box = el('div', {
    className: 'wg-modal-box',
    attrs: opts.size ? { 'data-size': opts.size } : undefined,
  });

  const titleEl = el('div', { className: 'wg-modal-title' });
  if (opts.iconUrl) {
    titleEl.appendChild(
      el('img', {
        attrs: { src: opts.iconUrl, alt: '' },
        css: 'width:26px;height:26px;object-fit:contain;flex-shrink:0;',
      }),
    );
  }
  titleEl.appendChild(document.createTextNode(opts.title));

  const closeX = el('button', {
    className: 'wg-modal-close-x',
    text: '✕',
    attrs: { type: 'button', 'aria-label': '关闭' },
  });

  const head = el('div', { className: 'wg-modal-head' }, titleEl, closeX);
  const body = el('div', { className: 'wg-modal-body' });
  if (opts.subtitle) {
    body.appendChild(el('div', { className: 'wg-sub', text: opts.subtitle }));
  }
  const foot = el('div', { className: 'wg-modal-foot' });
  box.append(head, body, foot);
  shade.appendChild(box);

  let closed = false;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  const close = () => {
    if (closed) return;
    closed = true;
    openCount = Math.max(0, openCount - 1);
    window.removeEventListener('keydown', onKey);
    shade.remove();
    opts.onClose?.();
  };

  closeX.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });
  if (opts.closeOnBackdrop !== false) {
    shade.addEventListener('click', (e) => {
      if (e.target === shade) close();
    });
  }
  window.addEventListener('keydown', onKey);
  stopPhaserBubble(shade);
  document.body.appendChild(shade);

  return { shade, box, body, foot, close };
}
