import * as store from '../store.js';
import { state } from '../store.js';
import { GROUPS } from '../srs.js';
import { h, sheet, plural } from '../ui.js';
import { toHira } from '../answers.js';
import { SECTIONS } from '../sections.js';
import { jlptRows, commonRows, lessonRows, hasLessonWords } from './words.js';
import { courses } from '../course.js';
import { lessonSearch, grammarIndex } from './course.js';

const PAGE = 120;
/** Long lists are drawn a screenful at a time. */
export function longSheet(list, opts) {
  const box = h('div'), more = h('button.plain', { type: 'button', onclick: () => draw() });
  let n = 0;
  const grid = sheet([], opts);
  const draw = () => { grid.append(...sheet(list.slice(n, n + PAGE), opts).children); n += PAGE; more.hidden = n >= list.length; more.textContent = `Show ${Math.min(PAGE, list.length - n)} more`; };
  draw(); box.append(grid, more);
  return box;
}

export function search(q, section = 'kanji') {
  const text = q.trim().toLowerCase();
  if (!text) return [];
  const kana = toHira(globalThis.wanakana.toKana(text)), out = [], jp = /[\u3040-\u30ff\u3400-\u9fff々]/.test(text);
  for (const s of (section === 'words' ? state.words : state.subjects).values()) {
    if (s.l > store.granted()) continue;
    let score = 0;
    if (jp) {
      if (s.c === q.trim() || s.alt === q.trim()) score = 100; else if (s.c.includes(q.trim())) score = 60;
      if (s.r.some(r => toHira(r[0]) === kana)) score = Math.max(score, 80); else if (s.r.some(r => toHira(r[0]).startsWith(kana))) score = Math.max(score, 30);
    } else {
      const words = [...s.m.map(m => (s.t === 'w' ? m[0].replace(/^to /, '') : m[0])), ...(state.notes.get(s.id)?.syn ?? [])].map(x => x.toLowerCase());
      if (words[0] === text) score = 100; else if (words.includes(text)) score = 90; else if (words.some(w => w.split(/[\s-]+/).includes(text))) score = 60; else if (words.some(w => w.startsWith(text))) score = 50;
      if (/^[\u3041-\u3096ー]+$/.test(kana) && s.r.some(r => toHira(r[0]) === kana)) score = Math.max(score, 70);
    }
    if (score) out.push([score, s]);
  }
  return out.sort((a, b) => b[0] - a[0] || a[1].l - b[1].l || a[1].p - b[1].p || a[1].id - b[1].id).slice(0, 240).map(x => x[1]);
}

/** Which section Browse, Practice and so on are showing. */
export const sectionTabs = (here, link, more = []) => h('nav.tabs.sections', { 'aria-label': 'Section' }, [...SECTIONS, ...more].map(s => h('a', { href: link(s.key), 'aria-current': s.key === here ? 'page' : null }, s.name)));
let lastSection = 'kanji';

export function browseView(query) {
  lastSection = query.get('in') ?? lastSection;
  if (lastSection === 'lessons' && !courses().length) lastSection = 'kanji';
  const inWords = lastSection === 'words', inLessons = lastSection === 'lessons';
  const results = h('div'), levels = h('div.levels');
  const top = Math.min(state.topLevel, store.granted());
  if (!inWords && !inLessons) for (let l = 1; l <= top; l++) {
    const k = state.byLevel.get(l)?.k ?? [], done = k.filter(s => state.recs.get(s.id)?.pa).length;
    levels.append(h(`a.level-link${l === state.level ? '.now' : l > state.level ? '.ahead' : ''}`, { href: `#/level/${l}`, 'aria-label': `Level ${l}, ${done} of ${k.length} kanji passed`, style: { '--done': `${k.length ? 100 * done / k.length : 0}%` } }, String(l)));
  }
  const input = h('input', { type: 'search', placeholder: 'English, kana, kanji or romaji', 'aria-label': 'Search items', autocomplete: 'off', autocapitalize: 'none', value: query.get('q') ?? '' });
  const main = inLessons ? grammarIndex() : inWords ? h('div.word-lists', hasLessonWords() && h('section', h('h2', 'Your lessons'), lessonRows()), h('section', h('h2', 'JLPT'), jlptRows()), h('section', h('h2', 'Most common words'), commonRows())) : h('div', h('h2', 'Levels'), levels);
  const run = () => {
    const q = input.value, list = inLessons ? [] : search(q, lastSection);
    history.replaceState(null, '', `#/browse?in=${lastSection}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
    main.hidden = !!q.trim();
    results.replaceChildren(q.trim() ? inLessons ? lessonSearch(q) : (list.length ? h('div', h('p.quiet', plural(list.length, 'item')), longSheet(list, { sub: true, words: true })) : h('p', `Nothing matches “${q}”. Try the reading or a different meaning.`)) : '');
  };
  let wait = 0;
  input.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(run, 120); });
  if (input.value) run();
  return h('main.page.browse', h('h1', 'Browse'), sectionTabs(lastSection, key => `#/browse?in=${key}`, courses().length ? [{ key: 'lessons', name: 'Lessons' }] : []), h('div.searchbox', input), results, main);
}

export function levelView(n) {
  const level = Number(n), lv = state.byLevel.get(level);
  if (!lv || level > store.granted()) return h('main.page', h('h1', `Level ${n}`), h('p', 'This level isn’t in your collection.'), h('a', { href: '#/browse' }, 'Browse'));
  const top = Math.min(state.topLevel, store.granted());
  return h('main.page', h('header.pager', level > 1 ? h('a', { href: `#/level/${level - 1}` }, `Level ${level - 1}`) : h('span'), h('h1', `Level ${level}`), level < top ? h('a', { href: `#/level/${level + 1}` }, `Level ${level + 1}`) : h('span')),
    lv.r.length > 0 && [h('h2', 'Radicals'), sheet(lv.r, { sub: true })], h('h2', 'Kanji'), sheet(lv.k, { sub: true }), h('h2', 'Vocabulary'), sheet(lv.v, { sub: true, words: true }));
}

export function stageView(key, section = 'kanji') {
  const g = GROUPS.find(g => g.key === key) ?? GROUPS[0], list = [];
  for (const [id, r] of state.recs) if (g.stages.includes(r.s) && store.owns(section, id) && store.find(id)) list.push(store.find(id));
  list.sort((a, b) => state.recs.get(a.id).s - state.recs.get(b.id).s || a.l - b.l || a.p - b.p);
  return h('main.page', h('nav.tabs', GROUPS.map(x => h('a', { href: `#/stage/${x.key}/${section}`, 'aria-current': x === g ? 'page' : null }, x.name))), h('h1', g.name), h('p.quiet', plural(list.length, 'item')),
    list.length ? longSheet(list, { sub: true, words: true }) : h('p', g.key === 'burned' ? 'Nothing burned yet. Items get here after eight right answers in a row, spread over about six months.' : 'Nothing here yet.'));
}
