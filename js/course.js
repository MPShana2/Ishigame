// Courses: lessons to work through, with things to tick off, exercises, and words that join the Vocabulary section.
// Their text isn't part of this app. It's read from lessons.json in the private repo, in the shape described in README.md.
// Ticks and answers are state.head.marks, which syncs with the rest of the progress.
import * as store from './store.js';
import { state } from './store.js';
import { weekOf, shift, isDay } from './routine.js';
import { plain } from './furigana.js';
import { readLibrary } from './library.js';
import { readRecordings } from './recordings.js';

/** Check a lessons file, and take what's in it: the courses, any books to read beside them, and any recordings of words. */
export function readCourses(text) {
  let file;
  try { file = JSON.parse(text); } catch { file = null; }
  if (file?.app !== 'ishigame-lessons' || !Array.isArray(file.courses)) throw new Error('lessons.json in your repo isn’t an Ishigame lessons file.');
  if (file.v > 1) throw new Error('These lessons need a newer version of the app. Update this device first.');
  const good = c => c.id && c.name && Array.isArray(c.weeks) && c.weeks.every(w => w.id && Array.isArray(w.parts) && partsOf(w).every(p => p.id && p.name && Array.isArray(p.tasks)));
  if (!file.courses.every(good)) throw new Error('lessons.json in your repo has a mistake in it, so it wasn’t loaded.');
  return { courses: file.courses, library: readLibrary(file), recordings: readRecordings(file) };
}

/** A week's lessons, and its check if it has one. */
export const partsOf = week => [...week.parts, ...(week.check ? [week.check] : [])];
export const courses = () => state.course?.courses ?? [];
export const course = id => courses().find(c => c.id === id);
/** The course for the stage you're at. */
export const current = () => courses().find(c => c.stage === state.settings.stage);
export const lessonsOf = c => c.weeks.flatMap(week => partsOf(week).map(part => ({ c, week, part })));
export const everyLesson = () => courses().flatMap(lessonsOf);
/** A lesson's name, with its course if another course has a lesson called the same. */
export const fullName = (c, part) => (courses().some(x => x !== c && lessonsOf(x).some(l => l.part.name === part.name && (l.part.words || l.part.grammar))) ? `${part.name} (${c.name})` : part.name);
/** The same in the middle of a sentence. */
export const midName = name => name.replace(/^Lesson/, 'lesson');
export const address = (c, part, tab) => `#/course/${c.id}/${part.id}${tab ? `/${tab}` : ''}`;

/* ---------- progress ---------- */
export const isDone = task => store.mark(task.id) === 1;
const counted = part => part.tasks.filter(t => !t.extra);
export const progress = parts => { const tasks = parts.flatMap(counted); return { done: tasks.filter(isDone).length, of: tasks.length }; };
export const total = c => progress(c.weeks.flatMap(partsOf));
export const right = list => list.filter(x => store.mark(x.id) === 1).length;
/** The self-test questions a check goes back over: those of the lessons in its `tests`, or else every one up to and including this week's. */
export const testsTo = (c, week, { tests }) => (tests ? c.weeks : c.weeks.slice(0, c.weeks.indexOf(week) + 1)).flatMap(w => w.parts).filter(p => !tests || tests.includes(p.id)).flatMap(p => p.selftest ?? []);
/** How many of `n` to get right. The mark is written as [this many, out of this many], in case lessons gain questions later. */
export const needed = (task, n) => Math.round(n * task.need[0] / task.need[1]);

export const pages = t => (t.pages ? `page${t.pages[1] > t.pages[0] ? `s ${t.pages[0]} to ${t.pages[1]}` : ` ${t.pages[0]}`}` : '');
/** The book a lesson follows. */
export const bookOf = (c, part) => c.books?.[part.book];
/** The first thing not done yet for a step of the routine. Reading and listening keep to the lesson that grammar has reached. */
export function next(c, step = 'grammar') {
  for (const { week, part } of lessonsOf(c)) {
    const left = counted(part).filter(t => !isDone(t)), task = left.find(t => t.step === step);
    if (task) { const inside = task.open && part[task.open]; return { week, part, task, text: plain(`${task.name ?? part.name}${task.video ? ' video' : ''}: ${[task.text, !inside && pages(task)].filter(Boolean).join(', ')}`), href: address(c, part, inside && task.open) }; }
    if (step !== 'grammar' && left.some(t => t.step === 'grammar')) return null;
  }
  return null;
}

/* ---------- the calendar ---------- */
/** The Monday a week is planned for, or null if the course has no dates. */
export const starts = (c, week) => (isDay(c.from) ? shift(weekOf(c.from)[0], 7 * c.weeks.indexOf(week)) : null);
/** The week the plan is on today. Before the start and after the end there isn't one. */
export const thisWeek = (c, day = store.today()) => { const monday = weekOf(day)[0]; return c.weeks.find(w => starts(c, w) === monday) ?? null; };

/* ---------- words ---------- */
export const allWords = () => everyLesson().flatMap(l => l.part.words ?? []);
/** The main words of every lesson up to the one you're on, in order. They go to the front of the new words. */
export function wordsSoFar() {
  const c = current();
  if (!c) return [];
  const at = next(c)?.part, list = lessonsOf(c), i = list.findIndex(l => l.part === at);
  return list.slice(0, i < 0 ? list.length : i + 1).flatMap(l => l.part.words ?? []).filter(w => w.core !== false).map(w => w.id);
}
/** Where a word turns up: in a lesson's word list, and in its grammar points. */
export function usesOf(id) {
  const tag = `#${id.toString(36)}}`;
  return everyLesson().flatMap(({ c, part }) => [
    ...(part.words?.some(w => w.id === id) ? [{ text: fullName(c, part), href: address(c, part, 'words') }] : []),
    ...(part.grammar ?? []).filter(g => JSON.stringify(g.examples ?? '').includes(tag)).map(g => ({ text: `${fullName(c, part)}, ${plain(g.title)}`, href: address(c, part, `grammar/${g.id}`) })),
  ]);
}
