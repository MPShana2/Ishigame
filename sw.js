// Keeps a full copy of the app on the device so it opens with no connection.
// Change VERSION whenever any file in the app changes.
const VERSION = '1.0.0';
const CACHE = `ishigame-${VERSION}`;
const FONTS = 'ishigame-fonts';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest', 'vendor/wanakana.min.js', 'vendor/qrcode.js',
  ...['app', 'answers', 'code', 'media', 'merge', 'session', 'srs', 'store', 'sync', 'ui', 'wk'].map(f => `js/${f}.js`),
  ...['browse', 'home', 'item', 'lessons', 'practice', 'quiz', 'settings', 'setup'].map(f => `js/views/${f}.js`),
  'data/kanji.json', 'data/pitch.json', 'data/strokes.json',
  'fonts/klee.woff2', 'fonts/alegreya-regular.woff2', 'fonts/alegreya-medium.woff2', 'fonts/alegreya-bold.woff2', 'fonts/alegreya-extrabold.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ishigame-') && k !== CACHE && k !== FONTS) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    if (e.request.mode === 'navigate') return (await cache.match('index.html')) ?? fetch(e.request);
    const fonts = await caches.open(FONTS), font = await fonts.match(e.request);
    if (font) return font;
    const res = await fetch(e.request);
    if (res.ok && url.pathname.endsWith('.woff2')) fonts.put(e.request, res.clone());
    return res;
  })());
});

/* ---------- reminders ---------- */
function read(store, key) {
  return new Promise(resolve => {
    const open = indexedDB.open('ishigame');
    open.onupgradeneeded = () => open.transaction.abort(); // nothing set up yet
    open.onerror = () => resolve(null);
    open.onsuccess = () => {
      const db = open.result, s = db.transaction(store).objectStore(store), q = key ? s.get(key) : s.getAll();
      q.onsuccess = () => { db.close(); resolve(q.result); };
      q.onerror = () => { db.close(); resolve(null); };
    };
  });
}
async function remind() {
  const [items, head, local] = [await read('items'), await read('meta', 'head'), await read('meta', 'local')];
  if (!items || head?.vac || !local?.remind) return;
  const now = Date.now() / 1000, n = items.filter(r => r.s >= 1 && r.s < 9 && r.a && r.a <= now).length;
  try { n ? await self.navigator.setAppBadge?.(n) : await self.navigator.clearAppBadge?.(); } catch { /* the number on the icon is a nicety */ }
  const open = await self.clients.matchAll({ type: 'window' });
  if (n && !open.some(c => c.visibilityState === 'visible')) await self.registration.showNotification(`${n} ${n === 1 ? 'review' : 'reviews'} ready`, { tag: 'due', icon: 'icons/icon-192.png', data: './#/reviews' });
}
self.addEventListener('periodicsync', e => { if (e.tag === 'due-reviews') e.waitUntil(remind()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const url = new URL(e.notification.data, self.registration.scope).href, open = await self.clients.matchAll({ type: 'window' });
    if (open[0]) { await open[0].focus(); return open[0].navigate(url).catch(() => {}); }
    return self.clients.openWindow(url);
  })());
});
