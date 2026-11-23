/* 朝夕 · 离线缓存 Service Worker
   策略：网络优先，失败时用缓存；缓存只做离线兜底，升级 App 后不必手动清缓存。 */
const CACHE = 'zhaoxi-v4';
const CORE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(CORE); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) {
          return key === CACHE ? null : caches.delete(key);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then(function (response) {
        if (response && response.ok) {
          const copy = response.clone();
          const cachePromise = caches.open(CACHE)
            .then(function (cache) { return cache.put(request, copy); })
            .catch(function () { /* 缓存失败不影响正常返回 */ });
          event.waitUntil(cachePromise);
        }
        return response;
      })
      .catch(function () {
        return caches.match(request).then(function (hit) {
          if (hit) return hit;
          if (request.mode === 'navigate') {
            return caches.match('./index.html').then(function (index) {
              if (index) return index;
              return new Response(
                '<!doctype html><meta charset="utf-8"><title>朝夕</title>' +
                '<p style="font-family:sans-serif;padding:28px;line-height:1.7">当前处于离线状态，页面还没有缓存。请联网后再打开一次。</p>',
                { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
              );
            });
          }
          return new Response('离线中，暂时无法加载该资源。', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        });
      })
  );
});
