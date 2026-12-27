import { el } from './dom';
import { createModal, isModalOpen } from './modal';

export interface DialogButton {
  label: string;
  primary?: boolean;
  onClick: (value: string, setStatus: (msg: string) => void) => boolean | void | Promise<boolean | void>;
}

export interface DialogOptions {
  title: string;
  message?: string;
  text?: string;
  readOnly: boolean;
  short?: boolean;
  placeholder?: string;
  buttons: DialogButton[];
}

export function isDialogOpen(): boolean {
  return isModalOpen();
}

export function openTextDialog(opts: DialogOptions): void {
  if (isModalOpen()) return;
  const modal = createModal({
    title: opts.title,
    subtitle: opts.message,
    size: opts.short ? 'compact' : 'default',
  });

  const input = el('textarea', {
    className: 'wg-textarea',
    css: opts.short
      ? 'min-height:56px;height:56px;font-size:24px;text-align:center;resize:none;overflow:hidden;'
      : 'min-height:160px;font-size:13px;font-family:ui-monospace,Menlo,monospace;',
  });
  input.value = opts.text ?? '';
  input.readOnly = opts.readOnly;
  input.placeholder = opts.placeholder ?? '';
  if (opts.short) {
    input.rows = 1;
    input.maxLength = 16;
  }
  modal.body.appendChild(input);

  const status = el('div', { className: 'wg-status' });
  modal.body.appendChild(status);
  const setStatus = (msg: string) => {
    status.textContent = msg;
  };

  for (const btnDef of [...opts.buttons, { label: '关闭', onClick: () => undefined }]) {
    const btn = el('button', {
      className: `wg-btn${btnDef.primary ? ' wg-btn-primary' : ''}`,
      text: btnDef.label,
      attrs: { type: 'button' },
    });
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      if ((await btnDef.onClick(input.value, setStatus)) !== false) modal.close();
    });
    modal.foot.appendChild(btn);
  }

  if (opts.readOnly) {
    input.focus();
    input.select();
  } else {
    setTimeout(() => input.focus(), 40);
  }
}

export function openCustomModal(opts: {
  title: string;
  size?: 'compact' | 'default' | 'wide';
  iconUrl?: string;
  render: (body: HTMLDivElement, close: () => void, foot: HTMLDivElement) => void;
}): void {
  if (isModalOpen()) return;
  const modal = createModal({
    title: opts.title,
    size: opts.size,
    iconUrl: opts.iconUrl,
  });
  opts.render(modal.body, modal.close, modal.foot);
  if (!modal.foot.childElementCount) {
    modal.foot.style.display = 'none';
  }
}

export async function copyText(text: string, existingArea?: HTMLTextAreaElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = existingArea ?? document.createElement('textarea');
      if (!existingArea) {
        area.value = text;
        document.body.appendChild(area);
      }
      area.select();
      const ok = document.execCommand('copy');
      if (!existingArea) area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
