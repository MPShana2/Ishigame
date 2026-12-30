import * as store from '../store.js';
import { state } from '../store.js';
import { Session } from '../session.js';
import { h, icon, glyph, TYPE_CLASS, plural, mainMeaning } from '../ui.js';
import { itemHead, itemInfo } from './item.js';
import { playWord } from '../media.js';

/** Lessons: read through a small batch, then a quiz on it. */
export function lessonsView(query) {
  const all = store.waitingLessons();
  if (!all.length) return h('main.page', h('h1', 'No lessons waiting'), h('p', 'Get more items to Guru in your reviews and new ones will unlock.'), h('a.button', { href: '#/home' }, 'Home'));
  if (query.get('pick') === '1') return pickView(all);
  const ids = query.get('ids')?.split(',').map(Number).filter(id => all.includes(id));
  return batchView(ids?.length ? ids : all.slice(0, state.settings.lessonBatch), all.length);
}

function pickView(all) {
  const chosen = new Set();
  const go = h('button', { type: 'button', disabled: true, onclick: () => { location.hash = `#/lessons?ids=${[...chosen].join(',')}`; } });
  const label = () => { go.disabled = !chosen.size; go.textContent = chosen.size ? `Learn ${plural(chosen.size, 'item')}` : 'Choose some items'; };
  label();
  const groups = [['r', 'Radicals'], ['k', 'Kanji'], ['v', 'Vocabulary']];
  return h('main.page', h('h1', 'Choose your lessons'), h('p.quiet', 'About five at a time is easiest to remember.'),
    groups.map(([t, name]) => {
      const list = all.map(id => state.subjects.get(id)).filter(s => (s.t === 'n' ? 'v' : s.t) === t);
      return list.length ? [h('h2', name), h(`div.sheet${t === 'v' ? '.words' : ''}`, list.map(s => h(`button.cell.pick.${TYPE_CLASS[s.t]}`, { type: 'button', 'aria-pressed': 'false', title: mainMeaning(s), onclick: e => { const b = e.currentTarget, on = !chosen.has(s.id); on ? chosen.add(s.id) : chosen.delete(s.id); b.setAttribute('aria-pressed', String(on)); label(); } }, glyph(s), h('span.cell-sub', mainMeaning(s)))))] : '';
    }), h('div.dock', go));
}

function batchView(ids, waiting) {
  const items = ids.map(id => state.subjects.get(id));
  let at = 0;
  const body = h('div.lesson-body'), dots = h('nav.lesson-strip', { 'aria-label': 'Items in this batch' });
  const back = h('button.plain', { type: 'button', onclick: () => show(at - 1) }, 'Back'), next = h('button', { type: 'button', onclick: forward });
  const root = h('main.page.lesson', h('header.quiz-top', h('a.round', { href: '#/home', 'aria-label': 'Leave' }, icon('close')), h('span.count', plural(waiting, 'lesson') + ' waiting'), h('a', { href: '#/lessons?pick=1' }, 'Choose')), dots, body, h('div.dock', back, next));

  async function show(i) {
    at = Math.max(0, Math.min(items.length - 1, i));
    const s = items[at], d = await store.detail(s.id);
    if (items[at] !== s) return;
    body.replaceChildren(itemHead(s), itemInfo(s, d));
    dots.replaceChildren(...items.map((x, n) => h(`button.${TYPE_CLASS[x.t]}`, { type: 'button', 'aria-current': n === at ? 'true' : null, 'aria-label': mainMeaning(x), onclick: () => show(n) }, glyph(x))));
    back.style.visibility = at === 0 ? 'hidden' : '';
    next.textContent = at === items.length - 1 ? 'Start the quiz' : 'Next';
    scrollTo(0, 0);
    if (state.local.autoplay && s.t !== 'r' && s.t !== 'k' && d.au.length) playWord(s, d, s.r.find(r => r[2])?.[0], true);
  }
  async function forward() {
    if (at < items.length - 1) return show(at + 1);
    const session = Session.start('lesson', ids);
    await session.persist();
    location.hash = '#/quiz/lesson';
  }
  const keys = e => {
    if (['INPUT', 'TEXTAREA', 'BUTTON', 'A', 'SUMMARY'].includes(document.activeElement?.tagName) && e.key === 'Enter') return;
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); forward(); } else if (e.key === 'ArrowLeft') show(at - 1);
  };
  document.addEventListener('keydown', keys);
  show(0);
  return { el: root, cleanup: () => document.removeEventListener('keydown', keys) };
}
