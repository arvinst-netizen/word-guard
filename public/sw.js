// 分桶离线缓存 + Stale-While-Revalidate 秒开策略（含媒体上限防 iOS 清库）
// HTML 与清单文件采用 SWR：二次打开 0ms 直接命中本地缓存秒进首页，同时后台静默拉新更新缓存；
// 录音、插画放 media 桶（文件名带哈希，取过一直用缓存，上限 600 条 FIFO 淘汰，防超 iOS 离线配额）。
const SHELL_CACHE = 'word-guard-shell-v80-perf';
const MEDIA_CACHE = 'word-guard-media-v1';
const KEEP_CACHES = new Set([SHELL_CACHE, MEDIA_CACHE]);
const MAX_MEDIA = 600;
const FRESH = [
  'index.html',
  'guide.html',
  'robots.txt',
  'sitemap.xml',
  'audio/index.json',
  'audio/uk/index.json',
  'art/index.json',
  'art/reject.json',
  'art/ui/index.json',
  'manifest.webmanifest',
];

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
  if (path === '' || FRESH.includes(path) || req.mode === 'navigate') e.respondWith(swr(e, req));
  else e.respondWith(cached(req, path.startsWith('art/') || path.startsWith('audio/')));
});
