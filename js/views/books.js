import * as library from '../library.js';
import { courses } from '../course.js';
import { kept } from '../files.js';
import { marks, usual } from '../furigana.js';
import { h, icon, plural } from '../ui.js';

/** The Lessons page's tabs: each course, and the books. */
export const lessonTabs = here => courses().length + !!library.library() > 1 && h('nav.tabs.sections', { 'aria-label': 'Lessons' },
  courses().map(c => h('a', { href: `#/course/${c.id}`, 'aria-current': c.id === here ? 'page' : null }, c.name)), library.library() && h('a', { href: '#/books', 'aria-current': here === 'books' ? 'page' : null }, 'Books'));

/* ---------- covers ---------- */
const urls = new Map(); // a cover's address, kept so it's there at once the next time
const near = new IntersectionObserver(seen => { for (const { target, isIntersecting } of seen) if (isIntersecting) { near.unobserve(target); target.fetchCover(); } }, { rootMargin: '300px' });
function cover(b) {
  const path = library.fileOf(b, 'cover.webp'), img = h('img', { alt: '', hidden: !urls.has(path), src: urls.get(path) ?? null }), el = h(`span.cover${b.story ? '.square' : ''}`, img);
  if (!urls.has(path)) {
    el.fetchCover = async () => {
      const blob = await kept(path, 'image/webp').catch(() => null);
      if (!blob) return; // the title says enough
      if (!urls.has(path)) urls.set(path, URL.createObjectURL(blob));
      img.src = urls.get(path); img.hidden = false;
    };
    near.observe(el);
  }
  return el;
}
function card(b) {
  const at = library.place(b), state = library.isRead(b) ? [icon('check'), 'Read'] : at > 1 ? `Page ${at} of ${b.pages}` : [library.levelName(b), b.audio && icon('sound')];
  return h(`a.book-card${library.isRead(b) ? '.read' : ''}`, { href: `#/books/${b.id}` }, cover(b), h('b', { lang: 'ja' }, marks(b.title)), h('span.quiet', state, b.audio && h('span.hidden', ', with sound')));
}
const shelf = list => h('ul.books', list.map(b => h('li', card(b))));
/** The books that go with a week's lessons. */
export const weekBooks = week => { const list = library.ofWeek(week); return list.length > 0 && h('div.week-books', h('h3', 'Books for this week'), shelf(list)); };

/* ---------- every book ---------- */
let level = null; // the one looked at last
let from = 0; // how far down the page was when a book was opened
export const credit = s => h('p.quiet.credit', s.credit, ' ', s.licence && h('a', { href: s.licence.href, target: '_blank', rel: 'noopener' }, s.licence.name), s.licence && '. ', s.href && h('a', { href: s.href, target: '_blank', rel: 'noopener' }, `${s.name} website`));
export function booksView(query) {
  const all = library.library();
  if (!all) return h('main.page', h('h1', 'Books'), h('p', 'Books load from your private repo, and there are none on this device yet.'), h('a.button', { href: '#/course' }, 'Lessons'));
  const top = library.upNext().slice(0, 5), levels = all.levels.filter(l => all.books.some(b => b.level === l.id)), read = all.books.filter(library.isRead).length;
  level = [query.get('level'), level, top[0]?.level].find(id => levels.some(l => l.id === id)) ?? levels[0].id;
  // Changing level redraws only the shelf, so the page stays where it is.
  const books = h('section'), draw = () => {
    const list = all.books.filter(b => b.level === level);
    books.replaceChildren(h('h2', 'All books'), h('nav.tabs.sections.shelves', { 'aria-label': 'Level' }, levels.map(l => h('a', { href: `#/books?level=${l.id}`, 'aria-current': l.id === level ? 'page' : null, onclick: e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); level = l.id; history.replaceState(null, '', `#/books?level=${l.id}`); draw(); find().focus({ preventScroll: true });
    } }, l.name))), ...[levels.find(l => l.id === level).about].filter(Boolean).map(t => h('p', t)), shelf(list), ...[...new Set(list.map(library.sourceOf))].map(credit));
    find().scrollIntoView({ block: 'nearest', inline: 'center' });
  }, find = () => books.querySelector('[aria-current]');
  draw();
  const y = from; from = 0;
  return { el: h('main.page.library', { 'data-furigana': usual(), onclick: e => { if (e.target.closest('.book-card')) from = scrollY; } }, h('header', h('div.top', h('h1', 'Lessons'), h('p.quiet', `${plural(all.books.length, 'book')}${read ? `, ${read.toLocaleString()} read` : ''}`)), lessonTabs('books')),
    top.length > 0 && h('section', h('h2', library.place(top[0]) > 1 ? 'Carry on reading' : 'Read next'), shelf(top)), books),
  focus: () => find().scrollIntoView({ block: 'nearest', inline: 'center' }), at: y };
}
