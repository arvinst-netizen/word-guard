// 分桶离线缓存（防哈希错配白屏 + 二次秒开 + 媒体上限防 iOS 清库）
// 1) HTML 导航（仅 3 KB）：1.2 秒快速网络优先，避免发版后旧 HTML 引用已删 JS 哈希导致 404 白屏；离线/弱网自动秒退本地缓存。
// 2) JSON 清单（audio/art/ui index.json）：SWR 0ms 读缓存 + 后台静默更新。
// 3) 带哈希的 /assets/* 与音图媒体：永久 Cache-First（media 桶上限 600 条 FIFO 淘汰）。
const SHELL_CACHE = 'word-guard-shell-v80-seo2';
const MEDIA_CACHE = 'word-guard-media-v1';
const KEEP_CACHES = new Set([SHELL_CACHE, MEDIA_CACHE]);
const MAX_MEDIA = 600;
const NAV_PATHS = new Set(['', 'index.html']);
const SEO_PASSTHROUGH = new Set([
  'robots.txt',
  'sitemap.xml',
  'llms.txt',
  'llms-full.txt',
  'guide.html',
  'pep-english.html',
  'shanghai-hujiao.html',
  'cambridge-test.html',
  'photo-dictation.html',
]);
const SWR_PATHS = new Set([
  'audio/index.json',
  'audio/uk/index.json',
  'art/index.json',
  'art/reject.json',
  'art/ui/index.json',
  'manifest.webmanifest',
]);

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((c) => c.addAll(['./', 'manifest.webmanifest', 'icon-192.png']))
      .catch(() => undefined),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP_CACHES.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function netFirstFast(e, req, timeoutMs = 1200) {
  return caches.open(SHELL_CACHE).then((c) => {
    const net = fetch(req).then((r) => {
      if (r && r.ok) c.put(req, r.clone());
      return r;
    });
    const fallback = new Promise((resolve) => {
      setTimeout(() => {
        c.match(req).then((m) => {
          if (m) {
            e.waitUntil(net.catch(() => undefined));
            resolve(m);
          }
        });
      }, timeoutMs);
    });
    return Promise.race([
      net.catch(() => c.match(req)),
      fallback,
    ]).then((r) => r || net);
  });
}

function swr(e, req) {
  return caches.open(SHELL_CACHE).then((c) =>
    c.match(req).then((cachedResp) => {
      const net = fetch(req).then((r) => {
        if (r && r.ok) c.put(req, r.clone());
        return r;
      });
      if (cachedResp) {
        e.waitUntil(net.catch(() => undefined));
        return cachedResp;
      }
      return net;
    }),
  );
}

function trimMedia(c) {
  return c.keys().then((keys) => {
    if (keys.length <= MAX_MEDIA) return;
    return Promise.all(keys.slice(0, keys.length - MAX_MEDIA).map((k) => c.delete(k)));
  });
}

function cached(req, isMedia) {
  const bucket = isMedia ? MEDIA_CACHE : SHELL_CACHE;
  return caches.open(bucket).then((c) =>
    c.match(req).then(
      (m) =>
        m ||
        fetch(req).then((r) => {
          if (r && r.ok) {
            c.put(req, r.clone()).then(() => {
              if (isMedia) trimMedia(c).catch(() => undefined);
            });
          }
          return r;
        }),
    ),
  );
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (path.startsWith('api/') || SEO_PASSTHROUGH.has(path) || path.startsWith('words/')) return;
  if (NAV_PATHS.has(path) || req.mode === 'navigate') e.respondWith(netFirstFast(e, req, 1200));
  else if (SWR_PATHS.has(path)) e.respondWith(swr(e, req));
  else e.respondWith(cached(req, path.startsWith('art/') || path.startsWith('audio/')));
});
