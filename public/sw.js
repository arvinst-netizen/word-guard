// 自动生成：python3 scripts/make-pwa.py（分桶缓存 + 媒体上限防 iOS 清库）
// 离线缓存：网页和清单放 shell 桶（先联网取最新，网页 3 秒、清单 1 秒超时用缓存）；
// 录音、插画放 media 桶（文件名带哈希，取过一直用缓存，上限 600 条 FIFO 淘汰，防超 iOS 离线配额）。
const SHELL_CACHE = 'word-guard-shell-v71';
const MEDIA_CACHE = 'word-guard-media-v1';
const KEEP_CACHES = new Set([SHELL_CACHE, MEDIA_CACHE]);
const MAX_MEDIA = 600;
const FRESH = ['index.html', 'guide.html', 'robots.txt', 'sitemap.xml', 'audio/index.json', 'audio/uk/index.json', 'art/index.json', 'art/reject.json', 'art/ui/index.json', 'manifest.webmanifest'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(['./', 'manifest.webmanifest', 'icon-192.png'])).catch(() => undefined));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP_CACHES.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function fresh(req) {
  return caches.open(SHELL_CACHE).then((c) => {
    const net = fetch(req).then((r) => {
      if (r.ok) c.put(req, r.clone());
      return r;
    });
    const wait = /\.json$/.test(new URL(req.url).pathname) ? 1000 : 3000;
    const late = new Promise((res) => setTimeout(() => c.match(req).then((m) => m && res(m)), wait));
    return Promise.race([net.catch(() => c.match(req)), late]).then((r) => r || net);
  });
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
          if (r.ok) {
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
  if (path.startsWith('api/')) return;
  if (path === '' || FRESH.includes(path) || req.mode === 'navigate') e.respondWith(fresh(req));
  else e.respondWith(cached(req, path.startsWith('art/') || path.startsWith('audio/')));
});
