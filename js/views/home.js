import * as store from '../store.js';
import { state } from '../store.js';
import { GROUPS } from '../srs.js';
import { h, icon, sheet, until, clock, plural } from '../ui.js';
import * as sync from '../sync.js';
import { Session } from '../session.js';
import { SECTIONS, section } from '../sections.js';
import * as routine from '../routine.js';
import * as course from '../course.js';

function syncChip() {
  const b = h('button.sync', { type: 'button', onclick: () => (state.gh ? sync.syncNow() : (location.hash = '#/settings')) });
  const draw = () => {
    const k = sync.status.kind;
    const text = { off: 'Not syncing', busy: 'Syncing…', ok: 'Synced', offline: 'Offline', later: 'Sync waiting', auth: 'Sync needs a new token', public: 'Sync stopped' }[k] ?? 'Sync problem';
    b.className = `sync ${k}`;
    b.title = sync.status.message;
    b.replaceChildren(icon('sync'), h('span', text));
  };
  draw();
  const off = sync.onStatus(() => (b.isConnected ? draw() : off()));
  return b;
}

/** Reviews opening over the next day, for one section or for everything. */
export function forecast(key) {
  if (state.head.vac) return h('p.quiet', 'Paused.');
  const list = store.forecast(24, key), later = list.slice(1), total = later.reduce((n, x) => n + x.n, 0);
  if (!total) return h('p.quiet', 'No new reviews in the next 24 hours.');
  const max = Math.max(...later.map(x => x.n));
  let sum = list[0].n;
  const rows = later.map(x => ({ ...x, sum: (sum += x.n) })).filter(x => x.n);
  const readout = h('p.readout.quiet', `${plural(total, 'review')} by ${clock(later.at(-1).t)} tomorrow`);
  const base = readout.textContent;
  const bars = h('div.bars', { onpointerleave: () => { readout.textContent = base; } }, later.map((x, i) => {
    const say = () => { readout.textContent = x.n ? `${clock(x.t)}: ${plural(x.n, 'new review')}` : `${clock(x.t)}: none`; };
    return h('button.bar', { type: 'button', tabindex: '-1', 'aria-hidden': 'true', onpointerenter: say, onclick: say }, h('i', { style: { height: x.n ? `max(4px, ${100 * x.n / max}%)` : '0' } }), i % 6 === 5 && h('span', clock(x.t)));
  }));
  return h('div.forecast', readout, bars, h('details', h('summary', 'Show as a list'), h('table', h('thead', h('tr', h('th', 'Time'), h('th', 'New'), h('th', 'Total waiting'))), h('tbody', rows.map(x => h('tr', h('td', clock(x.t)), h('td', `+${x.n}`), h('td', x.sum)))))));
}

/** The two big buttons for a section: reviews that are ready, and something new. */
export function startBlock(key) {
  const reviews = store.dueReviews(key).length, fresh = section(key).lessons().length, next = store.nextReviewTime(key), noun = section(key).lesson;
  const review = Session.tidy('review', key), quiz = Session.tidy('lesson', key), left = d => d.queue.length + d.active.length, set = state.settings.reviewSet;
  return h('div.start',
    review ? h('a.go-reviews', { href: `#/quiz/review/${key}` }, h('b', left(review)), h('span', 'left in your review session'), h('em', 'Carry on')) :
    reviews ? h('a.go-reviews', { href: `#/reviews/${key}` }, h('b', reviews.toLocaleString()), h('span', reviews === 1 ? 'review ready' : 'reviews ready'), h('em', set && reviews > set ? `Start a set of ${set}` : 'Start reviews')) :
      h('div.go-reviews.empty', h('b', '0'), h('span', next ? `reviews. Next ${until(next)}, at ${clock(next)}` : 'reviews. Learn something new to get started')),
    quiz ? h('a.go-lessons', { href: `#/quiz/lesson/${key}` }, h('b', left(quiz)), h('span', 'left in your lesson quiz'), h('em', 'Carry on')) :
    fresh ? h('a.go-lessons', { href: `#/lessons/${key}` }, h('b', fresh.toLocaleString()), h('span', fresh === 1 ? noun : `${noun}s`), h('em', 'Learn')) : h('div.go-lessons.empty', h('b', '0'), h('span', `${noun}s`)));
}
export const breakBanner = () => h('section.break', h('p', 'You’re on a break. Every timer is paused.'), h('button', { type: 'button', onclick: () => store.setVacation(false) }, 'End break'));

export const stages = key => { const counts = store.stageCounts(key); return h('section', h('h2', 'Where everything is'), h('ul.stages', GROUPS.map(g => h('li', h('a', { href: `#/stage/${g.key}/${key}` }, h('b', g.stages.reduce((n, x) => n + counts[x], 0).toLocaleString()), h('span', g.name)))))); };
export function troubleSpots(key) {
  const trouble = store.troubleItems(12, key);
  return trouble.length > 0 && h('section', h('div.row', h('h2', 'Trouble spots'), h('a', { href: `#/practice?in=${key}&preset=trouble` }, 'Practise these')), sheet(trouble.map(t => store.find(t.id)), { sub: true, words: key === 'words' }));
}

/** Home: every section's reviews and lessons at a glance. */
export function homeView() {
  const [tl, tr, tc] = store.dayTotals(), plan = routine.progress(store.today());
  return h('main.page.home',
    h('header.top', h('p.wordmark', h('span', { lang: 'ja', 'aria-hidden': 'true' }, '石亀'), 'Ishigame'), syncChip()),
    h('div.col', state.head.vac ? breakBanner() : '',
      plan.of > 0 && h('a.study-head', { href: '#/today' }, h('span.mark', { lang: 'ja', 'aria-hidden': 'true' }, '今'), h('h2', 'Today'), h('span.quiet', `${plan.done} of ${plan.of} done${plan.spent ? `, ${plan.spent} min` : ''}`), icon('next')),
      course.courses().map(c => { const p = course.total(c); return h('a.study-head', { href: `#/course/${c.id}` }, h('span.mark', { lang: 'ja', 'aria-hidden': 'true' }, '課'), h('h2', c.name), h('span.quiet', `${p.done} of ${p.of} done`), icon('next')); }),
      SECTIONS.map(s => h('section.study', h('a.study-head', { href: `#/${s.key}` }, h('span.mark', { lang: 'ja', 'aria-hidden': 'true' }, s.mark), h('h2', s.name), h('span.quiet', s.at()), icon('next')), !state.head.vac && startBlock(s.key))),
      tl + tr > 0 && h('p.quiet', `Today: ${[tr && `${plural(tr, 'review')}, ${Math.round(100 * tc / tr)}% right first time`, tl && plural(tl, 'lesson')].filter(Boolean).join(' and ')}`)),
    h('div.col', h('section', h('h2', 'Coming up'), forecast())));
}
