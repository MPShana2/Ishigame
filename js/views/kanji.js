import { state } from '../store.js';
import { kanjiNeeded } from '../srs.js';
import { h, cell } from '../ui.js';
import { startBlock, breakBanner, forecast, stages, troubleSpots } from './home.js';

/** The kanji section: your level, its kanji and radicals, and what's coming. */
export function kanjiView() {
  const lv = state.byLevel.get(state.level) ?? { r: [], k: [], v: [] };
  const need = kanjiNeeded(lv.k.length), got = lv.k.filter(s => state.recs.get(s.id)?.pa).length;
  return h('main.page.home',
    h('header.top', h('h1', 'Kanji'), h('a', { href: '#/browse?in=kanji' }, 'All levels')),
    h('div.col', state.head.vac ? breakBanner() : startBlock('kanji'),
      h('section.level', h('div.level-head', h('h2', `Level ${state.level}`), h('p', state.level >= state.topLevel && got >= need ? 'Every level passed' : `${got} of ${need} kanji at Guru to reach level ${state.level + 1}`)),
        h('div.meter', { role: 'progressbar', 'aria-valuenow': String(got), 'aria-valuemax': String(need), 'aria-label': 'Kanji at Guru' }, h('i', { style: { width: `${need ? Math.min(100, 100 * got / need) : 0}%` } })),
        h('div.sheet.level-kanji', lv.k.map(x => cell(x))), lv.r.length > 0 && h('div.sheet.level-radicals', lv.r.map(x => cell(x))),
        h('p', h('a', { href: `#/level/${state.level}` }, `See level ${state.level} and its ${lv.v.length} words`)))),
    h('div.col', h('section', h('h2', 'Coming up'), forecast('kanji')), stages('kanji'), troubleSpots('kanji')));
}
