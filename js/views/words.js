import * as store from '../store.js';
import { state } from '../store.js';
import * as words from '../words.js';
import * as course from '../course.js';
import { h, plural } from '../ui.js';
import { startBlock, breakBanner, forecast, stages, troubleSpots } from './home.js';
import { longSheet } from './browse.js';

const THOUSANDS = Array.from({ length: 10 }, (_, i) => i);
const nth = i => `${(i * 1000 + 1).toLocaleString()}–${((i + 1) * 1000).toLocaleString()}`;
const missing = () => h('main.page', h('h1', 'Vocabulary'), h('p', 'The word list didn’t load. Close Ishigame and open it again while you’re online.'));

/** One list's progress: started in a lighter colour, passed in full colour. */
function listRow(name, href, list) {
  const { total, started, passed } = words.progress(list), pc = n => `${total ? 100 * n / total : 0}%`;
  return h('li', h('a.list-row', { href }, h('b', name), h('span.meter', { 'aria-hidden': 'true' }, h('i.started', { style: { width: pc(started) } }), h('i', { style: { width: pc(passed) } })), h('span.quiet', `${passed.toLocaleString()} of ${total.toLocaleString()}`)));
}
export const jlptRows = () => h('ul.lists', [5, 4, 3, 2, 1].map(n => listRow(`N${n}`, `#/list/n${n}`, words.jlptList(n))));
export const commonRows = () => h('ul.lists', THOUSANDS.map(i => listRow(nth(i), `#/list/${i + 1}`, words.commonList(i * 1000 + 1, (i + 1) * 1000))));

/** One list for each lesson that has words. */
const withWords = () => course.everyLesson().filter(l => l.part.words?.length);
const wordsIn = part => part.words.map(w => state.words.get(w.id)).filter(Boolean);
/** The lessons of the week you've reached, with every other one folded away. */
export function lessonRows() {
  const all = withWords(), c = course.current(), week = c && course.next(c)?.week, near = all.filter(l => l.week === week);
  const rows = list => h('ul.lists.wide', list.map(({ c, part }) => listRow(course.fullName(c, part), `#/list/${c.id}-${part.id}`, wordsIn(part))));
  return near.length === all.length ? rows(all) : [near.length > 0 && rows(near), h('details', h('summary', `All ${plural(all.length, 'lesson')}`), rows(all))];
}
export const hasLessonWords = () => withWords().length > 0;

/** The vocabulary section's own page. */
export function wordsView() {
  if (!state.words.size) return missing();
  const S = state.settings, today = words.learnedToday(), left = words.queue().length, done = S.wordsPerDay && today >= S.wordsPerDay && left > 0;
  const ahead = S.wordLessons && course.wordsSoFar().some(id => !state.recs.get(id)?.st);
  const order = S.wordOrder === 'jlpt' ? `JLPT order, from N${S.wordLevel}` : 'Most common first';
  return h('main.page.home',
    h('header.top', h('h1', 'Vocabulary'), h('a', { href: '#/browse?in=words' }, 'All words')),
    h('div.col', state.head.vac ? breakBanner() : startBlock('words'),
      !state.head.vac && h('p.quiet', done ? [`You’ve learned today’s ${plural(today, 'new word')}. `, h('a', { href: '#/lessons/words?more=1' }, 'Learn a few more')] : !left ? 'You’ve started every word in this list. Pick another in Settings.' : [`${ahead ? `Words from your lessons first, then ${order.replace(/^Most/, 'most')}` : order}. `, h('a', { href: '#/settings?open=words' }, 'Change')]),
      hasLessonWords() && h('section', h('h2', 'Words in your lessons'), lessonRows()),
      h('section', h('h2', 'JLPT words passed'), h('p.quiet', 'A word is passed when it reaches Guru. Words passed in the kanji section count too.'), jlptRows())),
    h('div.col', h('section', h('h2', 'Coming up'), forecast('words')), stages('words'), troubleSpots('words')));
}

/** One list of words: n5 to n1, or 1 to 10 for each thousand of the most common. */
export function listView(key) {
  const n = Number(/^n([1-5])$/.exec(key)?.[1]), i = Number(key) - 1;
  if (!state.words.size) return missing();
  const own = withWords().find(l => `${l.c.id}-${l.part.id}` === key);
  if (own) { const list = wordsIn(own.part), p = words.progress(list); return h('main.page', h('header.pager', h('a', { href: course.address(own.c, own.part) }, own.part.name), h('h1', `Words in ${course.midName(course.fullName(own.c, own.part))}`), h('span')), h('p.quiet', `${plural(p.total, 'word')}, ${p.started.toLocaleString()} started and ${p.passed.toLocaleString()} passed.`), longSheet(list, { sub: true, words: true })); }
  if (!n && !(i >= 0 && i < 10)) return h('main.page', h('h1', 'List not found'), h('a', { href: '#/browse?in=words' }, 'All words'));
  const list = n ? words.jlptList(n).sort((a, b) => (a.f || 1e6) - (b.f || 1e6)) : words.commonList(i * 1000 + 1, (i + 1) * 1000), p = words.progress(list);
  const go = (to, text) => (to ? h('a', { href: `#/list/${to}` }, text) : h('span'));
  return h('main.page', h('header.pager', n ? go(n < 5 && `n${n + 1}`, `N${n + 1}`) : go(i > 0 && i, 'Previous'), h('h1', n ? `JLPT N${n}` : `Most common ${nth(i)}`), n ? go(n > 1 && `n${n - 1}`, `N${n - 1}`) : go(i < 9 && i + 2, 'Next')),
    h('p.quiet', `${plural(p.total, 'word')}, ${p.started.toLocaleString()} started and ${p.passed.toLocaleString()} passed.`), longSheet(list, { sub: true, words: true }));
}
