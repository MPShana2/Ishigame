// Pages of a book you own, one picture each, kept in the private repo next to the lessons.
import { kept, isFolder, problem } from '../files.js';
import { h, icon } from '../ui.js';

const picture = (book, n) => kept(`${book.folder}/${String(n).padStart(3, '0')}.webp`, 'image/webp', 'This page isn’t in your private repo.');

/** Page numbers as written in a lesson: "41", "41-42" or "44, 46-47". */
const list = pages => String(pages).split(',').flatMap(r => { const [a, b = a] = r.split('-').map(Number); return a > 0 && b >= a && b - a < 50 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : []; });
export const pageText = pages => `page${list(pages).length > 1 ? 's' : ''} ${String(pages).replace(/-/g, ' to ')}`;
export const canOpen = book => isFolder(book?.folder);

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
    } catch (e) { if (n === to) view.replaceChildren(h('p', problem(e)), h('button', { type: 'button', onclick: () => turn(to) }, 'Try again')); }
  }
  document.body.append(d); d.showModal(); turn(n); view.focus({ preventScroll: true });
}

/** A button that opens these pages here. If the book isn't in the repo, it's just the page numbers. `name` is what to call them, if not by the book. */
export function bookLink(book, pages, name = book?.name) {
  if (!book || !list(pages).length) return null;
  const text = [name, `, ${pageText(pages)}`];
  return canOpen(book) ? h('button.link.book-link', { type: 'button', onclick: () => show(book, pages) }, icon('book'), h('span', text)) : h('p.quiet', text);
}
