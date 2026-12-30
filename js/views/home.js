import * as store from '../store.js';
import { state } from '../store.js';
import { GROUPS, kanjiNeeded } from '../srs.js';
import { h, icon, sheet, until, clock, plural, cell } from '../ui.js';
import * as sync from '../sync.js';
import { Session } from '../session.js';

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

function forecast() {
  const list = store.forecast(24), later = list.slice(1), total = later.reduce((n, x) => n + x.n, 0);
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

export function homeView() {
  const reviews = store.dueReviews().length, lessons = store.waitingLessons().length, next = store.nextReviewTime();
  const lv = state.byLevel.get(state.level) ?? { r: [], k: [], v: [] };
  const passed = l => l.filter(s => state.recs.get(s.id)?.pa).length;
  const need = kanjiNeeded(lv.k.length), got = passed(lv.k), counts = store.stageCounts();
  const [tl, tr, tc] = store.todayTotals(), trouble = store.troubleItems();
  const review = Session.tidy('review'), quiz = Session.tidy('lesson'), left = d => d.queue.length + d.active.length;
  const paused = state.head.vac;

  return h('main.page.home',
    h('header.top', h('p.wordmark', h('span', { lang: 'ja', 'aria-hidden': 'true' }, '石亀'), 'Ishigame'), syncChip()),
    h('div.col', paused ? h('section.break', h('p', 'You’re on a break. Every timer is paused.'), h('button', { type: 'button', onclick: () => store.setVacation(false) }, 'End break')) :
    h('section.start',
      review ? h('a.go-reviews', { href: '#/quiz' }, h('b', left(review)), h('span', 'left in your review session'), h('em', 'Carry on')) :
      reviews ? h('a.go-reviews', { href: '#/reviews' }, h('b', reviews.toLocaleString()), h('span', reviews === 1 ? 'review ready' : 'reviews ready'), h('em', state.settings.reviewSet && reviews > state.settings.reviewSet ? `Start a set of ${state.settings.reviewSet}` : 'Start reviews')) :
        h('div.go-reviews.empty', h('b', '0'), h('span', next ? `reviews. Next ${until(next)}, at ${clock(next)}` : 'reviews. Learn something new to get started')),
      quiz ? h('a.go-lessons', { href: '#/quiz/lesson' }, h('b', left(quiz)), h('span', 'left in your lesson quiz'), h('em', 'Carry on')) :
      lessons ? h('a.go-lessons', { href: '#/lessons' }, h('b', lessons.toLocaleString()), h('span', lessons === 1 ? 'lesson' : 'lessons'), h('em', 'Learn')) : h('div.go-lessons.empty', h('b', '0'), h('span', 'lessons'))),
    tl + tr > 0 && h('p.quiet.today', `Today: ${[tr && `${plural(tr, 'review')}, ${Math.round(100 * tc / tr)}% right first time`, tl && plural(tl, 'lesson')].filter(Boolean).join(' and ')}`),
    h('section.level', h('div.level-head', h('h1', `Level ${state.level}`), h('p', state.level >= state.topLevel && got >= need ? 'Every level passed' : `${got} of ${need} kanji at Guru to reach level ${state.level + 1}`)),
      h('div.meter', { role: 'progressbar', 'aria-valuenow': String(got), 'aria-valuemax': String(need), 'aria-label': 'Kanji at Guru' }, h('i', { style: { width: `${need ? Math.min(100, 100 * got / need) : 0}%` } })),
      h('div.sheet.level-kanji', lv.k.map(x => cell(x))), lv.r.length > 0 && h('div.sheet.level-radicals', lv.r.map(x => cell(x))),
      h('p', h('a', { href: `#/level/${state.level}` }, `See level ${state.level} and its ${lv.v.length} words`)))),
    h('div.col', h('section', h('h2', 'Coming up'), paused ? h('p.quiet', 'Paused.') : forecast()),
    h('section', h('h2', 'Where everything is'), h('ul.stages', GROUPS.map(g => h('li', h('a', { href: `#/stage/${g.key}` }, h('b', g.stages.reduce((n, x) => n + counts[x], 0).toLocaleString()), h('span', g.name)))))),
    trouble.length > 0 && h('section', h('div.row', h('h2', 'Trouble spots'), h('a', { href: '#/practice?preset=trouble' }, 'Practise these')), sheet(trouble.map(t => state.subjects.get(t.id)), { sub: true }))));
}
