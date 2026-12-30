import * as store from '../store.js';
import { state } from '../store.js';
import { GROUPS } from '../srs.js';
import { Session } from '../session.js';
import { h, plural } from '../ui.js';

/** Extra practice on anything already learned. Never touches the schedule. */
export function practiceView(query, start) {
  const top = Math.min(state.topLevel, store.granted());
  const num = (name, value) => h('input', { type: 'number', name, min: '1', max: String(top), value: String(value), inputmode: 'numeric' });
  const box = (name, value, label, on = true) => h('label.tick', h('input', { type: 'checkbox', name, value, checked: on }), h('span', label));
  const f = h('form.form', { onsubmit: go, oninput: update });
  const button = h('button', { type: 'submit' }), size = h('select', { name: 'size' }, [10, 20, 50, 100].map(n => h('option', { value: String(n), selected: n === 20 }, plural(n, 'item'))));
  f.append(
    h('fieldset', h('legend', 'Which items'), h('div.choices', [['any', 'Anything I’ve learned'], ['trouble', 'Trouble spots'], ['recent', 'Learned in the last week'], ['level', 'My current level']].map(([v, l]) => h('label.tick', h('input', { type: 'radio', name: 'set', value: v, checked: (query.get('preset') ?? 'any') === v }), h('span', l))))),
    h('fieldset', h('legend', 'Types'), h('div.choices', box('t', 'r', 'Radicals'), box('t', 'k', 'Kanji'), box('t', 'v', 'Vocabulary'))),
    h('fieldset', h('legend', 'Stages'), h('div.choices', GROUPS.map(g => box('g', g.key, g.name)))),
    h('fieldset', h('legend', 'Levels'), h('div.range', num('from', 1), h('span', 'to'), num('to', Math.min(top, state.level)))),
    h('label.field', 'How many', size), h('div.dock', button));

  function matches() {
    const d = new FormData(f), set = d.get('set'), types = d.getAll('t'), stages = d.getAll('g').flatMap(k => GROUPS.find(g => g.key === k).stages);
    const from = Number(d.get('from')) || 1, to = Number(d.get('to')) || top, week = store.now() - 7 * 86400;
    const trouble = set === 'trouble' ? new Set(store.troubleItems(100).map(t => t.id)) : null, out = [];
    for (const [id, r] of state.recs) {
      const s = state.subjects.get(id);
      if (!s || !r.s || s.l > store.granted() || !types.includes(s.t === 'n' ? 'v' : s.t) || !stages.includes(r.s) || s.l < from || s.l > to) continue;
      if (trouble && !trouble.has(id) || set === 'recent' && r.st < week || set === 'level' && s.l !== state.level) continue;
      out.push(id);
    }
    return out;
  }
  function update() { const n = matches().length; button.disabled = !n; button.textContent = n ? `Practise ${Math.min(n, Number(size.value))} of ${n.toLocaleString()}` : 'No items match'; }
  function go(e) { e.preventDefault(); start(Session.start('practice', store.shuffle(matches()).slice(0, Number(size.value)))); }
  update();
  return h('main.page', h('h1', 'Practice'), h('p.quiet', 'Extra quizzing whenever you like. It won’t change your review schedule.'), f);
}
