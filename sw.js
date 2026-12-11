// Service worker: makes the app work offline.
// Bump VERSION on every release so phones pick up the new files.
const VERSION = 'v0.3.9';
const CACHE = `zhongwen-${VERSION}`;
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/app.js',
  'js/course.js',
  'js/dictionary.js',
  'js/dictionary-more.js',
  'js/phrases.js',
  'js/namebuilder.js',
  'js/storage.js',
  'js/audio.js',
  'js/writer.js',
  'js/util.js',
  'js/sync.js',
  'js/notify.js',
  'js/tonehum.js',
  'data/chars/index.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'fonts/PoppinsPinyin-400.woff',
  'fonts/PoppinsPinyin-500.woff',
  'fonts/PoppinsPinyin-600.woff',
  'fonts/PoppinsPinyin-700.woff',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('zhongwen-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Cache-first for everything on this site; stroke data and audio are cached the first time they load.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok && (url.pathname.includes('/data/') || url.pathname.includes('/audio/') || url.pathname.includes('/icons/'))) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match('index.html'))),
  );
});

// ---------- Push notifications: a word every few hours ----------
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data?.text() || 'New word' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'New word', {
    body: d.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    // A new tag every time: iPhone quietly replaces a notification that reuses a tag
    // (no banner, no sound), so each word must arrive as its own notification.
    tag: 'hanzi-' + Date.now(),
    data: { url: d.url || '#/' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || '#/', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); return w.navigate(target).catch(() => {}); }
    }
    return self.clients.openWindow(target);
  })());
});
