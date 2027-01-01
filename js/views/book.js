// Pages of a book you own, one picture each, kept in the private repo next to the lessons.
// A page is fetched when it's first opened and then stays on this device, in a database of its own.
import { state } from '../store.js';
import { api } from '../sync.js';
import { h, icon } from '../ui.js';

const DB = 'ishigame-book';
let db;
const open = () => db ??= new Promise((resolve, reject) => {
  const q = indexedDB.open(DB, 1);
  q.onupgradeneeded = () => q.result.createObjectStore('pages');
  q.onsuccess = () => { q.result.onclose = q.result.onversionchange = () => { q.result.close(); db = null; }; resolve(q.result); };
  q.onerror = () => { db = null; reject(q.error); };
});
const inPages = async (mode, work) => {
  const t = (await open()).transaction('pages', mode), q = work(t.objectStore('pages'));
  return new Promise((resolve, reject) => { t.oncomplete = () => resolve(q.result); t.onerror = t.onabort = () => reject(t.error); });
};

const loading = new Map();
/** One page's picture. Asking twice fetches it once. */
function picture(book, n) {
  const path = `${book.folder}/${String(n).padStart(3, '0')}.webp`;
  if (!loading.has(path)) loading.set(path, (async () => {
    const kept = await inPages('readonly', s => s.get(path)).catch(() => null);
    if (kept) return kept;
    if (!state.gh) throw new Error('Connect your private repo in Settings to see book pages.');
    const res = await api(state.gh, `/contents/${path}`, { raw: true });
    if (!res.ok) throw new Error(res.status === 404 ? 'This page isn’t in your private repo.' : `GitHub answered with error ${res.status}.`);
    const blob = new Blob([await res.arrayBuffer()], { type: 'image/webp' });
    await inPages('readwrite', s => s.put(blob, path)).catch(() => {}); // no room is no reason not to show it
    return blob;
  })().finally(() => loading.delete(path)));
  return loading.get(path);
}

/** Page numbers as written in a lesson: "41", "41-42" or "44, 46-47". */
const list = pages => String(pages).split(',').flatMap(r => { const [a, b = a] = r.split('-').map(Number); return a > 0 && b >= a && b - a < 50 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : []; });
export const pageText = pages => `page${list(pages).length > 1 ? 's' : ''} ${String(pages).replace(/-/g, ' to ')}`;
export const canOpen = book => /^[\w-]+(\/[\w-]+)*$/.test(book?.folder ?? '');

function show(book, pages) {
  const wanted = list(pages), title = h('h2', { 'aria-live': 'polite' }), view = h('div.book-page', { tabindex: '0', role: 'region', 'aria-label': 'Page' });
  let n = wanted[0], url = '';
  const step = by => h('button.plain', { type: 'button', onclick: () => turn(n + by) }, by < 0 ? [icon('back'), 'Back'] : ['Next', icon('next')]), back = step(-1), on = step(1);
  const size = h('button.plain', { type: 'button', 'aria-pressed': 'false', onclick: () => { const big = view.classList.toggle('big'); size.textContent = big ? 'Smaller' : 'Bigger'; size.setAttribute('aria-pressed', String(big)); } }, 'Bigger');
  const d = h('dialog.book', { onclose: () => { d.remove(); URL.revokeObjectURL(url); }, onkeydown: e => { if (e.key === 'ArrowLeft' && !back.disabled && !view.classList.contains('big')) turn(n - 1); if (e.key === 'ArrowRight' && !on.disabled && !view.classList.contains('big')) turn(n + 1); } },
    h('div.top', title, h('button.plain', { type: 'button', onclick: () => d.close() }, 'Close')), view, h('div.book-foot', back, size, on));
  async function turn(to) {
    n = to; title.textContent = `${book.name}, page ${n}`; back.disabled = n <= (book.first ?? 1); on.disabled = n >= (book.last ?? Infinity);
    view.replaceChildren(h('p.quiet', 'Loading…'));
    try {
      const blob = await picture(book, to);
      if (n !== to || !d.isConnected) return; // moved on already
      URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
      view.replaceChildren(h('img', { src: url, alt: `Page ${n} of ${book.name}` })); view.scrollTo(0, 0);
      for (const other of wanted) if (other !== to) picture(book, other).catch(() => {}); // the rest of these pages, ready for the next press
    } catch (e) { if (n === to) view.replaceChildren(h('p', e.kind === 'offline' ? 'You’re offline, and this page hasn’t been opened on this device before.' : e.message), h('button', { type: 'button', onclick: () => turn(to) }, 'Try again')); }
  }
  document.body.append(d); d.showModal(); turn(n); view.focus({ preventScroll: true });
}

/** A button that opens these pages here. If the book isn't in the repo, it's just the page numbers. `name` is what to call them, if not by the book. */
export function bookLink(book, pages, name = book?.name) {
  if (!book || !list(pages).length) return null;
  const text = [name, `, ${pageText(pages)}`];
  return canOpen(book) ? h('button.link.book-link', { type: 'button', onclick: () => show(book, pages) }, icon('book'), h('span', text)) : h('p.quiet', text);
}
