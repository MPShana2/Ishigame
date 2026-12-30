import * as store from '../store.js';
import { state } from '../store.js';
import { GROUPS } from '../srs.js';
import { h, sheet, plural } from '../ui.js';
import { toHira } from '../answers.js';

const PAGE = 120;
/** Long lists are drawn a screenful at a time. */
function longSheet(list, opts) {
  const box = h('div'), more = h('button.plain', { type: 'button', onclick: () => draw() });
  let n = 0;
  const grid = sheet([], opts);
  const draw = () => { grid.append(...sheet(list.slice(n, n + PAGE), opts).children); n += PAGE; more.hidden = n >= list.length; more.textContent = `Show ${Math.min(PAGE, list.length - n)} more`; };
  draw(); box.append(grid, more);
  return box;
}

export function search(q) {
  const text = q.trim().toLowerCase();
  if (!text) return [];
  const kana = toHira(globalThis.wanakana.toKana(text)), out = [], jp = /[\u3040-\u30ff\u3400-\u9fff々]/.test(text);
  for (const s of state.subjects.values()) {
    if (s.l > store.granted()) continue;
    let score = 0;
    if (jp) {
      if (s.c === q.trim()) score = 100; else if (s.c.includes(q.trim())) score = 60;
      if (s.r.some(r => toHira(r[0]) === kana)) score = Math.max(score, 80); else if (s.r.some(r => toHira(r[0]).startsWith(kana))) score = Math.max(score, 30);
    } else {
      const words = [...s.m.map(m => m[0]), ...(state.notes.get(s.id)?.syn ?? [])].map(x => x.toLowerCase());
      if (words[0] === text) score = 100; else if (words.includes(text)) score = 90; else if (words.some(w => w.split(/[\s-]+/).includes(text))) score = 60; else if (words.some(w => w.startsWith(text))) score = 50;
      if (/^[\u3041-\u3096ー]+$/.test(kana) && s.r.some(r => toHira(r[0]) === kana)) score = Math.max(score, 70);
    }
    if (score) out.push([score, s]);
  }
  return out.sort((a, b) => b[0] - a[0] || a[1].l - b[1].l || a[1].id - b[1].id).slice(0, 240).map(x => x[1]);
}

export function browseView(query) {
  const results = h('div'), levels = h('div.levels');
  const top = Math.min(state.topLevel, store.granted());
  for (let l = 1; l <= top; l++) {
    const k = state.byLevel.get(l)?.k ?? [], done = k.filter(s => state.recs.get(s.id)?.pa).length;
    levels.append(h(`a.level-link${l === state.level ? '.now' : l > state.level ? '.ahead' : ''}`, { href: `#/level/${l}`, 'aria-label': `Level ${l}, ${done} of ${k.length} kanji passed`, style: { '--done': `${k.length ? 100 * done / k.length : 0}%` } }, String(l)));
  }
  const input = h('input', { type: 'search', placeholder: 'English, kana, kanji or romaji', 'aria-label': 'Search items', autocomplete: 'off', autocapitalize: 'none', value: query.get('q') ?? '' });
  const main = h('div', h('h2', 'Levels'), levels);
  const run = () => {
    const q = input.value, list = search(q);
    history.replaceState(null, '', q ? `#/browse?q=${encodeURIComponent(q)}` : '#/browse');
    main.hidden = !!q.trim();
    results.replaceChildren(q.trim() ? (list.length ? h('div', h('p.quiet', plural(list.length, 'item')), longSheet(list, { sub: true, words: true })) : h('p', `Nothing matches “${q}”. Try the reading or a different meaning.`)) : '');
  };
  let wait = 0;
  input.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(run, 120); });
  if (input.value) run();
  return h('main.page.browse', h('h1', 'Browse'), h('div.searchbox', input), results, main);
}

export function levelView(n) {
  const level = Number(n), lv = state.byLevel.get(level);
  if (!lv || level > store.granted()) return h('main.page', h('h1', `Level ${n}`), h('p', 'This level isn’t covered by your WaniKani plan.'), h('a', { href: '#/browse' }, 'Browse'));
  const top = Math.min(state.topLevel, store.granted());
  return h('main.page', h('header.pager', level > 1 ? h('a', { href: `#/level/${level - 1}` }, `Level ${level - 1}`) : h('span'), h('h1', `Level ${level}`), level < top ? h('a', { href: `#/level/${level + 1}` }, `Level ${level + 1}`) : h('span')),
    lv.r.length > 0 && [h('h2', 'Radicals'), sheet(lv.r, { sub: true })], h('h2', 'Kanji'), sheet(lv.k, { sub: true }), h('h2', 'Vocabulary'), sheet(lv.v, { sub: true, words: true }));
}

export function stageView(key) {
  const g = GROUPS.find(g => g.key === key) ?? GROUPS[0], list = [];
  for (const [id, r] of state.recs) if (g.stages.includes(r.s) && state.subjects.has(id)) list.push(state.subjects.get(id));
  list.sort((a, b) => state.recs.get(a.id).s - state.recs.get(b.id).s || a.l - b.l);
  return h('main.page', h('nav.tabs', GROUPS.map(x => h('a', { href: `#/stage/${x.key}`, 'aria-current': x === g ? 'page' : null }, x.name))), h('h1', g.name), h('p.quiet', plural(list.length, 'item')),
    list.length ? longSheet(list, { sub: true, words: true }) : h('p', g.key === 'burned' ? 'Nothing burned yet. Items get here after eight right answers in a row, spread over about six months.' : 'Nothing here yet.'));
}
