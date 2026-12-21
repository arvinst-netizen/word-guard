const DISMISS_KEY = 'word-guard:env-tip-v6';

/** 微信内置浏览器 / iOS 首次访问静音与添至主屏极简引导条（可一键关闭，绝不挡操作） */
export function maybeShowEnvTip(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  try {
    if (sessionStorage.getItem(DISMISS_KEY) === '1') return;
  } catch {
    // ignore
  }
  const ua = navigator.userAgent || '';
  const isWeChat = /MicroMessenger/i.test(ua);
  const isIOS = /iP(hone|ad|od)/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!isWeChat && !isIOS) return;

  const msg = isWeChat
    ? '💡 微信内若无声音，请点右上角「··· → 在浏览器中打开」，支持添至主屏像 App 一样玩'
    : '💡 若听不到发音，请关闭机身侧边静音键并调大音量；点底部分享可「添加到主屏幕」';

  const bar = document.createElement('div');
  bar.style.cssText =
    'position:fixed;left:12px;right:12px;bottom:10px;z-index:900;background:rgba(43,33,24,0.92);color:#fff4dc;border:2px solid #f59e0b;border-radius:14px;padding:8px 12px;font-size:13px;line-height:1.4;display:flex;align-items:center;justify-content:space-between;gap:10px;box-shadow:0 6px 18px rgba(0,0,0,.25);font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;';

  const span = document.createElement('span');
  span.textContent = msg;
  const close = document.createElement('button');
  close.textContent = '知道了';
  close.style.cssText =
    'flex:0 0 auto;background:#f59e0b;color:#2b2118;border:none;border-radius:8px;padding:4px 10px;font-size:12px;font-weight:700;cursor:pointer;';
  close.onclick = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
    bar.remove();
  };
  bar.append(span, close);
  document.body.appendChild(bar);
  window.setTimeout(() => bar.remove(), 12_000);
}
