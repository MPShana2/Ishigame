// Keeps a full copy of the app on the device so it opens with no connection.
// Change VERSION whenever any file in the app changes.
//
// The copy lives in a database of its own rather than the browser's Cache storage. Every app hosted under the same
// github.io address shares one Cache storage, and some of them empty all of it when they update.
const VERSION = '2.6.0';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest', 'vendor/kana.min.js', 'vendor/qrcode.js',
  ...['app', 'answers', 'code', 'course', 'early', 'files', 'furigana', 'keytest', 'library', 'media', 'merge', 'plan', 'recordings', 'routine', 'sections', 'session', 'sounds', 'srs', 'store', 'sync', 'ui', 'words'].map(f => `js/${f}.js`),
  ...['book', 'books', 'browse', 'course', 'home', 'item', 'kanji', 'lessons', 'practice', 'quiz', 'reader', 'settings', 'setup', 'today', 'words'].map(f => `js/views/${f}.js`),
  'data/kanji.json', 'data/pitch.json', 'data/sentences.json', 'data/strokes.json', 'data/words.json',
  'fonts/klee.woff2', 'fonts/alegreya-regular.woff2', 'fonts/alegreya-medium.woff2', 'fonts/alegreya-bold.woff2', 'fonts/alegreya-extrabold.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

/* ---------- the saved copy ---------- */
let filesDb;
function files() {
  return filesDb ??= new Promise((resolve, reject) => {
    const open = indexedDB.open('ishigame-files', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onsuccess = () => { open.result.onclose = open.result.onversionchange = () => { open.result.close(); filesDb = null; }; resolve(open.result); };
    open.onerror = () => { filesDb = null; reject(open.error); };
  });
}
async function inFiles(mode, work) {
  const tx = (await files()).transaction('files', mode), out = work(tx.objectStore('files'));
  return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(out?.result); tx.onerror = tx.onabort = () => reject(tx.error); });
}
const address = path => new URL(path, self.registration.scope).pathname;
const saved = key => inFiles('readonly', s => s.get(key)).catch(() => undefined);
const reply = f => new Response(f.body, { headers: { 'Content-Type': f.type } });
const pack = async res => ({ body: await res.arrayBuffer(), type: res.headers.get('Content-Type') ?? 'application/octet-stream' });
const LETTERING = 'lettering '; // optional fonts, kept from one version to the next

async function saveAll() {
  const got = await Promise.all(FILES.map(async f => {
    const res = await fetch(new Request(f, { cache: 'reload' }));
    if (!res.ok) throw new Error(`${f}: ${res.status}`);
    return [`${VERSION} ${address(f)}`, await pack(res)];
  }));
  await inFiles('readwrite', s => { for (const [key, f] of got) s.put(f, key); });
}
self.addEventListener('install', e => e.waitUntil(saveAll()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await inFiles('readonly', s => s.getAllKeys())).filter(k => !k.startsWith(`${VERSION} `) && !k.startsWith(LETTERING));
  await inFiles('readwrite', s => { for (const k of old) s.delete(k); });
  for (const k of await caches.keys()) if (k.startsWith('ishigame-')) await caches.delete(k); // from version 1.0
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const hit = await saved(`${VERSION} ${url.pathname}`) ?? await saved(LETTERING + url.pathname);
    if (hit) return reply(hit);
    if (e.request.mode === 'navigate') { const page = await saved(`${VERSION} ${address('index.html')}`); if (page) return reply(page); }
    const res = await fetch(e.request);
    if (res.ok && url.pathname.endsWith('.woff2')) { const f = await pack(res.clone()); await inFiles('readwrite', s => { s.put(f, LETTERING + url.pathname); }).catch(() => {}); }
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
  if (n && !open.some(c => c.visibilityState === 'visible')) await self.registration.showNotification(`${n} ${n === 1 ? 'review' : 'reviews'} ready`, { tag: 'due', icon: 'icons/icon-192.png', data: './#/home' });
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
