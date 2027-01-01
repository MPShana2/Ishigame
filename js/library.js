// Books and stories to read beside the lessons. Which ones there are is in lessons.json, and their pages are next to it
// in the private repo, in the shape described in README.md. What's been read is kept with the lesson ticks, so it syncs with them.
import * as store from './store.js';
import { state } from './store.js';
import { current, next } from './course.js';
import { isFolder } from './files.js';

/** Take the books out of a lessons file. Without any, or with a mistake in them, there's just no Books page. */
export function readLibrary(file) {
  const l = file?.library, good = b => /^[\w-]+$/.test(b?.id ?? '') && b.title && b.pages > 0 && l.levels.some(x => x.id === b.level) && isFolder(l.sources[b.source]?.folder);
  return l?.sources && Array.isArray(l.levels) && Array.isArray(l.books) && l.books.length && l.books.every(good) ? l : null;
}
export const library = () => state.course?.library ?? null;
export const books = () => library()?.books ?? [];
export const book = id => books().find(b => b.id === id);
export const levelName = b => b.note ?? library().levels.find(l => l.id === b.level).name;
export const sourceOf = b => library().sources[b.source];
/** Where one of a book's files is in the repo. */
export const fileOf = (b, name) => `${sourceOf(b).folder}/${b.id}/${name}`;

export const isRead = b => store.mark(`book-${b.id}`) === 1;
/** The page you'd got to, or the first one. */
export const place = b => Math.min(b.pages, Math.max(1, store.mark(`book-${b.id}-at`) ?? 1));
export const keepPlace = (b, n) => (n === place(b) ? null : store.setMark(`book-${b.id}-at`, n));
export const setRead = async (b, read) => { await store.setMark(`book-${b.id}`, read ? 1 : 0); if (read) await keepPlace(b, 1); };

/** The books chosen to go with a week's lessons. */
export const ofWeek = week => (week?.books ?? []).map(book).filter(Boolean);
const started = () => books().filter(b => place(b) > 1 && !isRead(b));
/** What to read now: anything you've started, then the week you've reached. Once that's all read, whatever's left of the weeks before it. */
export function upNext() {
  const c = current(), at = c && (next(c)?.week ?? c.weeks.at(-1)), i = c ? c.weeks.indexOf(at) : -1;
  const week = i < 0 ? [] : c.weeks.slice(0, i + 1).reverse().map(w => ofWeek(w).filter(b => !isRead(b))).find(list => list.length) ?? [];
  return [...new Set([...started(), ...week])];
}
