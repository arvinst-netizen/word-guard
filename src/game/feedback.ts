import { computeStats, formatStatsText } from '../core/stats';
import { APP_VERSION, BUILD_ID, testerId, track } from './analytics';
import { ctx } from './context';
import { copyText, isDialogOpen } from './ui/dialog';
import { el } from './ui/dom';
import { createModal } from './ui/modal';

const FORMSPREE_URL = 'https://formspree.io/f/xjywkdoq';

function deviceSummary(): string {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad|iPod/.test(ua)
    ? `iOS ${(ua.match(/OS (\d+[_\d]*)/)?.[1] ?? '').replace(/_/g, '.')}`
    : /Android [\d.]+/.exec(ua)?.[0] ?? (/Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : '其他');
  const browser = /MicroMessenger/.test(ua)
    ? '微信内置浏览器'
    : /CriOS|Chrome/.test(ua)
      ? 'Chrome'
      : /Safari/.test(ua)
        ? 'Safari'
        : '其他浏览器';
  const standalone =
    window.matchMedia?.('(display-mode: fullscreen), (display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone
      ? ' · 主屏幕打开'
      : '';
  return `${os} · ${browser}${standalone} · 屏幕 ${screen.width}×${screen.height} · 版本 ${APP_VERSION} (${BUILD_ID})`;
}

const CATEGORIES = ['遇到问题', '想要的功能', '内容有错', '其他'] as const;

export function openFeedbackDialog(): void {
  if (isDialogOpen()) return;

  const modal = createModal({
    title: '反馈问题或需求',
    subtitle: '谢谢帮忙测试！遇到的问题、想要的功能、发现的错词错图都可以写。',
  });

  modal.body.appendChild(el('div', { css: 'font-size:15px;font-weight:700;', text: '是哪一类？' }));
  const catRow = el('div', { className: 'wg-row' });
  let selected: string = CATEGORIES[0];
  const catBtns: HTMLButtonElement[] = [];
  const refreshCats = () =>
    catBtns.forEach((b) => {
      b.className = `wg-btn wg-btn-sm${b.textContent === selected ? ' wg-btn-primary' : ''}`;
    });

  for (const cat of CATEGORIES) {
    const btn = el('button', { text: cat, attrs: { type: 'button' } });
    btn.addEventListener('click', () => {
      selected = cat;
      refreshCats();
    });
    catBtns.push(btn);
    catRow.appendChild(btn);
  }
  refreshCats();
  modal.body.appendChild(catRow);

  modal.body.appendChild(el('div', { css: 'font-size:15px;font-weight:700;', text: '具体说说（在哪一关、发生了什么、希望怎样）' }));
  const textarea = el('textarea', { className: 'wg-textarea', css: 'min-height:110px;' });
  textarea.placeholder = '比如：KET 第 3 单元拼写关，字母块点了没反应……';
  modal.body.appendChild(textarea);

  modal.body.appendChild(el('div', { css: 'font-size:15px;font-weight:700;', text: '联系方式（选填，方便回复你）' }));
  const contactInput = el('input', { className: 'wg-input' });
  contactInput.placeholder = '微信号或邮箱（留一下方便我们联系你排查）';
  modal.body.appendChild(contactInput);

  const attachCheck = el('input', { css: 'width:18px;height:18px;', attrs: { type: 'checkbox' } });
  attachCheck.checked = true;
  const attachLabel = el(
    'label',
    { css: 'display:flex;align-items:center;gap:8px;font-size:13px;color:var(--wg-ink-soft);cursor:pointer;' },
    attachCheck,
    el('span', { text: '附上设备信息和最近的学习记录（帮助定位问题，不含个人信息）' }),
  );
  modal.body.appendChild(attachLabel);

  const status = el('div', { className: 'wg-status' });
  modal.body.appendChild(status);

  const sendBtn = el('button', { className: 'wg-btn wg-btn-primary', text: '发送', attrs: { type: 'button' } });
  const closeBtn = el('button', { className: 'wg-btn', text: '关闭', attrs: { type: 'button' } });
  closeBtn.addEventListener('click', () => modal.close());
  modal.foot.append(sendBtn, closeBtn);

  const buildPayload = () => {
    const engine = ctx().engine;
    const details = attachCheck.checked
      ? formatStatsText(computeStats(engine, ctx().platform.now()), engine, '')
      : '（未附学习记录）';
    return {
      type: selected,
      message: textarea.value.trim(),
      contact: contactInput.value.trim(),
      tester: testerId(),
      device: deviceSummary(),
      details,
    };
  };

  const formatPlain = (p: ReturnType<typeof buildPayload>) =>
    `【单词守卫反馈 · ${p.type}】\n${p.message}\n联系方式：${p.contact || '无'}\n测试者：${p.tester}\n设备：${p.device}\n\n${p.details}`;

  const fallbackCopy = (payload: ReturnType<typeof buildPayload>, reason: string) => {
    status.style.color = 'var(--wg-bad)';
    status.textContent = `${reason}。可以点"复制反馈"，粘贴到微信发给邀请你测试的人。`;
    sendBtn.textContent = '复制反馈';
    sendBtn.onclick = async () => {
      const ok = await copyText(formatPlain(payload));
      status.style.color = ok ? 'var(--wg-green)' : 'var(--wg-bad)';
      status.textContent = ok ? '已复制，去微信粘贴发送吧' : '复制失败，请截图发送';
    };
  };

  sendBtn.onclick = async () => {
    const payload = buildPayload();
    const compact = payload.message.replace(/\s+/g, '');
    if (compact.length < 4 || /^(.)\1+$/.test(compact)) {
      status.style.color = 'var(--wg-bad)';
      status.textContent = '请至少写几个字说明具体情况（比如在哪一关、发生了什么）';
      textarea.focus();
      return;
    }
    sendBtn.disabled = true;
    status.style.color = 'var(--wg-ink-soft)';
    status.textContent = '发送中…';
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 12_000);
      const res = await fetch(FORMSPREE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ _subject: `单词守卫反馈：${payload.type}（${payload.tester}）`, ...payload }),
        signal: ctrl.signal,
      });
      window.clearTimeout(timer);
      sendBtn.disabled = false;
      if (!res.ok) throw new Error(String(res.status));
      status.style.color = 'var(--wg-green)';
      status.textContent = '已发送，谢谢你的反馈！';
      track('feedback_sent', { type: payload.type });
      sendBtn.textContent = '再写一条';
      sendBtn.onclick = () => {
        modal.close();
        openFeedbackDialog();
      };
      textarea.value = '';
    } catch {
      sendBtn.disabled = false;
      fallbackCopy(payload, '发送失败（可能是网络不通）');
    }
  };
}
