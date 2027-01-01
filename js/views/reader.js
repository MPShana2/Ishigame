// Reading a book or a story, a page at a time. A book is pictures of its pages, shown exactly as they were published.
// A story is a picture with its text beneath, so its words can be looked up and its readings follow Settings.
import * as library from '../library.js';
import { kept, problem } from '../files.js';
import { marks, plain, usual } from '../furigana.js';
import { state } from '../store.js';
import { lookUp } from './course.js';
import { h, icon, plural, toast } from '../ui.js';

const numbered = (n, type) => `${String(n).padStart(3, '0')}.${type}`;
const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** A book's pages: one at a time, or two side by side when there's room. Like a printed one, the cover is by itself and then they're in pairs. */
function pictures(b) {
  const el = h(`div.spread${b.rtl ? '.rtl' : ''}`, { lang: 'ja', tabindex: '0', role: 'region', 'aria-label': 'Pages' }), made = new Set();
  const page = n => kept(library.fileOf(b, numbered(n, 'webp')), 'image/webp', 'This page isn’t in your private repo.');
  const clear = () => { for (const u of made) URL.revokeObjectURL(u); made.clear(); };
  const sound = h('div.sound-bar');
  if (b.audio) sound.append(h('button.plain', { type: 'button', onclick: async e => {
    const button = e.currentTarget; button.disabled = true;
    try {
      const src = URL.createObjectURL(await kept(library.fileOf(b, b.audio), 'audio/mpeg')), a = h('audio', { controls: true, src });
      sound.replaceChildren(a); sound.src = src;
      if (sound.isConnected) a.play().catch(() => {});
    } catch (x) { toast(problem(x), { ms: 5000 }); button.disabled = false; }
  } }, icon('sound'), 'Listen'));
  return {
    el, tools: [sound], rtl: b.rtl, sides: true,
    showing: n => (b.wide || n === 1 || el.clientWidth < 1.2 * el.clientHeight ? [n] : [n - n % 2, n - n % 2 + 1].filter(x => x <= b.pages)),
    async draw(now, current) {
      const blobs = await Promise.all(now.map(page));
      if (!current()) return;
      clear();
      el.replaceChildren(...blobs.map((blob, i) => { const src = URL.createObjectURL(blob); made.add(src); return h('img', { src, alt: `Page ${now[i]}`, draggable: false }); }));
      for (const n of range(now.at(-1) + 1, b.pages)) { if (!current()) return; await page(n).catch(() => {}); } // the rest, so it can be finished without a connection
    },
    stop() { clear(); sound.querySelector('audio')?.pause(); if (sound.src) URL.revokeObjectURL(sound.src); },
  };
}

/** A story's pages: a picture, the text, and somebody reading it. */
function story(b, turn) {
  const el = h('div.story', { tabindex: '0', role: 'region', 'aria-label': 'Page', 'data-furigana': usual(), onclick: e => { const w = e.target.closest('.look'); if (w && getSelection().isCollapsed) lookUp(Number(w.dataset.word)); } });
  const get = (n, type) => kept(library.fileOf(b, numbered(n, type)), type === 'mp3' ? 'audio/mpeg' : 'image/webp', 'This page isn’t in your private repo.');
  const text = kept(library.fileOf(b, 'story.json'), 'application/json', 'This story isn’t in your private repo.').then(f => f.text()).then(JSON.parse);
  text.catch(() => {}); // shown when a page is drawn
  let picture = '', player = null, playing = false, at = 1, english = false;
  const listen = h('button.plain', { type: 'button', onclick: () => (playing ? hush() : read(at)) });
  const face = () => listen.replaceChildren(icon(playing ? 'pause' : 'sound'), playing ? 'Pause' : 'Listen');
  function hush() { playing = false; player?.pause(); face(); }
  /** Read this page aloud, and then the ones after it. */
  async function read(n) {
    playing = true; face();
    try {
      const blob = await get(n, 'mp3');
      if (!playing || at !== n) return;
      player?.pause();
      const mine = player = new Audio(URL.createObjectURL(blob));
      mine.onpause = mine.onended = () => URL.revokeObjectURL(mine.src);
      mine.addEventListener('ended', () => { if (playing && player === mine) n < b.pages ? turn(1) : hush(); });
      await mine.play();
    } catch (x) { if (x.name !== 'AbortError') { hush(); toast(x.name === 'NotAllowedError' ? 'Tap Listen again to play it.' : problem(x), { ms: 5000 }); } }
  }
  const switcher = (on, off, now, set) => { const b = h('button.link', { type: 'button', onclick: () => { set(); say(); } }), say = () => { b.textContent = now() ? on : off; }; say(); return b; };
  const readings = state.settings.furigana !== 'never' && switcher('Hide readings', 'Show all readings', () => el.dataset.furigana === 'all', () => { const first = usual(); el.dataset.furigana = el.dataset.furigana !== 'all' ? 'all' : first === 'all' ? 'none' : first; });
  const translate = switcher('Hide English', 'Show English', () => english, () => { english = !english; el.querySelector('.in-english').hidden = !english; });
  face();
  return {
    el, tools: [listen], showing: n => [n],
    async draw([n], current) {
      at = n; player?.pause();
      const [{ pages }, blob] = await Promise.all([text, get(n, 'webp')]);
      if (!current()) return;
      const [ja, en] = pages[n - 1], src = URL.createObjectURL(blob);
      el.replaceChildren(h('img', { src, alt: '' }), h('div.story-text', h(`p.said${plain(ja).length > 90 ? '.long' : ''}`, { lang: 'ja' }, marks(ja, true)), h('p.quiet.in-english', { lang: 'en', hidden: !english }, en), h('div.switches', readings, translate), n === b.pages && b.credit && h('p.quiet.credit', b.credit, ' ', h('a', { href: b.licence.href, target: '_blank', rel: 'noopener' }, b.licence.name), '.')));
      el.scrollTo(0, 0);
      URL.revokeObjectURL(picture); picture = src;
      if (playing) read(n);
      for (const x of range(n, b.pages)) for (const type of ['webp', 'mp3']) { if (!current()) return; await get(x, type).catch(() => {}); }
    },
    stop() { hush(); URL.revokeObjectURL(picture); },
  };
}

export function bookView(id) {
  const b = library.book(id);
  if (!b) return h('main.page', h('h1', 'Book not found'), h('a', { href: '#/books' }, 'All books'));
  let n = library.place(b), gone = false, turned = 0, shown = '';
  const count = h('p.quiet', { 'aria-live': 'polite' }), on = h('button', { type: 'button', onclick: () => turn(1) }), back = h('button.plain', { type: 'button', onclick: () => turn(-1) });
  const body = (b.story ? story : pictures)(b, turn), { el: sheet, rtl } = body;
  const last = () => body.showing(n).at(-1) >= b.pages;
  const leave = () => { if (history.length > 1) history.back(); else location.hash = '#/books'; };

  async function turn(by) {
    const now = body.showing(n);
    if (by > 0 && last()) { await library.setRead(b, true); toast(`Finished. That’s ${plural(library.books().filter(library.isRead).length, 'book')} read.`); return leave(); }
    if (by < 0 && now[0] === 1) return;
    n = by > 0 ? now.at(-1) + 1 : Math.max(1, now[0] - 1);
    draw();
  }
  async function draw() {
    const mine = ++turned, now = body.showing(n), current = () => mine === turned && !gone;
    shown = now.join();
    count.textContent = `${now.length > 1 ? `${now[0]} and ${now[1]}` : now[0]} of ${b.pages}`;
    back.disabled = now[0] === 1;
    // A book written downwards turns from left to right, so its buttons swap sides.
    back.replaceChildren(...(rtl ? ['Back', icon('next')] : [icon('back'), 'Back']));
    on.replaceChildren(...(last() ? [icon('check'), library.isRead(b) ? 'Done' : 'I’ve read it'] : rtl ? [icon('back'), 'Next'] : ['Next', icon('next')]));
    try { await body.draw(now, current); }
    catch (e) { if (current()) sheet.replaceChildren(h('div.empty-page', h('p', problem(e)), h('button', { type: 'button', onclick: draw }, 'Try again'))); }
  }

  /* turning a page by swiping, by tapping its side, or with the arrow keys */
  let from = null;
  const side = right => turn(right === !rtl ? 1 : -1), zoomed = () => (visualViewport?.scale ?? 1) > 1.05;
  sheet.addEventListener('pointerdown', e => { from = e.isPrimary && !zoomed() && !e.target.closest('button, a') ? [e.clientX, e.clientY] : null; });
  sheet.addEventListener('pointercancel', () => { from = null; });
  sheet.addEventListener('pointerup', e => {
    if (!from || zoomed() || !getSelection().isCollapsed) return;
    const dx = e.clientX - from[0], dy = e.clientY - from[1], across = (e.clientX - sheet.getBoundingClientRect().left) / sheet.clientWidth, right = across > .5;
    from = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > 1.5 * Math.abs(dy)) side(dx < 0);
    else if (body.sides && Math.abs(dx) < 8 && Math.abs(dy) < 8 && (across < .3 || across > .7) && !(last() && right === !rtl)) side(right); // a stray tap on the last page shouldn't finish the book
  });
  const keys = e => {
    if (document.querySelector('dialog') || e.target.closest?.('audio, input')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') side(e.key === 'ArrowRight'); else if (e.key === 'Escape') leave(); else return;
    e.preventDefault();
  };

  const keep = () => { if (!last() || !library.isRead(b)) library.keepPlace(b, body.showing(n)[0]); }, hidden = () => { if (document.visibilityState === 'hidden') keep(); };
  const fit = new ResizeObserver(() => { if (shown && shown !== body.showing(n).join()) draw(); }); // turning the tablet changes how many pages fit
  document.body.classList.add('in-quiz'); document.addEventListener('keydown', keys); document.addEventListener('visibilitychange', hidden);
  return {
    el: h('main.reader', h('div.reader-top', h('button.round', { type: 'button', 'aria-label': 'Close the book', onclick: leave }, icon('close')), h('h1', { lang: 'ja', 'data-furigana': usual() }, marks(b.title)), body.tools), sheet, h('div.reader-foot', rtl ? [on, count, back] : [back, count, on])),
    focus: () => { fit.observe(sheet); draw(); sheet.focus({ preventScroll: true }); },
    cleanup: () => { gone = true; fit.disconnect(); document.removeEventListener('keydown', keys); document.removeEventListener('visibilitychange', hidden); body.stop(); keep(); },
  };
}
