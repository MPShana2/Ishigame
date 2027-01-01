import * as store from '../store.js';
import { state } from '../store.js';
import * as routine from '../routine.js';
import * as words from '../words.js';
import * as course from '../course.js';
import * as library from '../library.js';
import { TIMES, RESOURCES, STAGES } from '../plan.js';
import { SECTIONS, reviewsOf } from '../sections.js';
import { marks, usual } from '../furigana.js';
import { h, icon, plural, toast } from '../ui.js';

const away = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
/** A link to a resource, or to the app's own page for it once it has one. */
const link = (key, text) => (key === 'tadoku' && library.library()?.sources.tadoku ? h('a', { href: '#/books' }, text) : away(RESOURCES[key].href, text));
const long = day => routine.dateOf(day).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
/** Text from plan.js, with its {text|key} marks as links. */
const hint = text => text.split(/(\{[^}]*\})/).map(bit => { const m = /^\{(.*)\|(\w+)\}$/.exec(bit); return m ? link(m[2], m[1]) : bit; });
const between = (list, mark) => list.flatMap((x, i) => (i ? [mark, x] : [x]));

/** What to do for a step: live counts for reviews, and the stage's suggestion plus your own links for the rest. */
function advice(step) {
  const own = state.settings.links.filter(l => l.step === step.id).map(l => away(l.href, l.name));
  if (step.id === 'app') {
    const lines = state.head.vac ? ['You’re on a break, so reviews are paused.'] : SECTIONS.map(s => {
      const reviews = reviewsOf(s.key).length, fresh = s.lessons().length;
      const left = [reviews && plural(reviews, 'review'), fresh && plural(fresh, s.lesson)].filter(Boolean).join(', ');
      return h('span', h('a', { href: `#/${s.key}` }, s.name), left ? `: ${left}` : ': nothing waiting');
    });
    return [...lines, own.length > 0 && h('span', between(own, ', '))];
  }
  // A lesson to do takes the place of the plan's grammar. For reading and listening it's one more thing to pick from.
  const c = course.current(), lesson = c && course.next(c, step.id), text = lesson && step.id === 'grammar' ? null : routine.stage()[step.id];
  const book = step.id === 'read' && library.upNext()[0];
  return [lesson && h('span', h('a', { href: lesson.href }, lesson.text)), book && h('span', h('a', { href: `#/books/${book.id}`, lang: 'ja', 'data-furigana': usual() }, marks(book.title)), ', or ', h('a', { href: '#/books' }, 'another book')), text && h('span', hint(text)), own.length > 0 && h('span', between(own, ', '))];
}

/** One step: tick it, or write down the minutes. Updates in place, so a tap that follows typing isn't lost. */
function stepRow(day, step, live, changed) {
  const id = `step-${step.id}`, e = routine.entry(day, step.id);
  const box = h('input', { type: 'checkbox', id, checked: e.done, onchange: async () => { await routine.tick(day, step, box.checked); show(); } });
  const time = h('input', { type: 'number', id: `${id}-min`, min: '0', max: '999', inputmode: 'numeric', value: String(e.min), 'aria-label': `Minutes spent: ${step.name}`, onfocus: () => time.select(), onchange: async () => { await routine.spend(day, step, Number(time.value)); show(); } });
  const show = () => { const x = routine.entry(day, step.id); box.checked = x.done; time.value = time.defaultValue = String(x.min); changed(); };
  return h('li.task', box, h('div.task-main', h('label.task-name', { for: id }, step.name), h('div.task-time', time, step.min ? `of ${step.min} min` : 'min'), live && h('div.task-tips', advice(step))));
}

/** The week around a day: how much of each day's routine was done, and what it adds up to. */
function week(day) {
  const days = routine.weekOf(day), now = store.today();
  const cells = days.map(d => (d > now ? h('span.level-link.ahead', String(routine.dateOf(d).getDate())) :
    h(`a.level-link${d === now ? '.now' : ''}`, { href: d === now ? '#/today' : `#/today/${d}`, 'aria-current': d === day ? 'date' : null }, String(routine.dateOf(d).getDate()))));
  const facts = h('dl.facts');
  const update = () => {
    days.forEach((d, i) => {
      if (d > now) return;
      const p = routine.progress(d);
      cells[i].style.setProperty('--done', `${p.planned ? Math.min(100, 100 * p.spent / p.planned) : p.spent ? 100 : 0}%`);
      cells[i].setAttribute('aria-label', `${long(d)}, ${plural(p.spent, 'minute')}`);
    });
    const [, reviews, right] = days.map(d => store.dayTotals(d)).reduce((a, b) => a.map((n, i) => n + b[i])), spent = id => days.reduce((n, d) => n + routine.entry(d, id).min, 0);
    const fact = (name, value) => h('div', h('dt', name), h('dd', value));
    facts.replaceChildren(fact('Days studied', days.filter(routine.studied).length),
      ...routine.steps().filter(s => s.id === 'read' || s.id === 'listen').map(s => fact(s.name, `${spent(s.id)} min`)),
      fact('Reviews', reviews ? `${reviews.toLocaleString()}, ${Math.round(100 * right / reviews)}% right` : '0'));
  };
  update();
  const el = h('section', h('div.row', h('h2', days.includes(now) ? 'This week' : `Week of ${routine.dateOf(days[0]).toLocaleDateString([], { day: 'numeric', month: 'long' })}`), h('a', { href: `#/today/${routine.shift(days[0], -1)}` }, 'Week before')),
    h('div.week', days.map((d, i) => h('div', h('span.quiet', { 'aria-hidden': 'true' }, routine.dateOf(d).toLocaleDateString([], { weekday: 'short' })), cells[i]))), facts);
  return { el, update };
}

function stageSection() {
  const s = routine.stage();
  const list = s.jlpt && state.words.size ? words.progress(words.jlptList(s.jlpt)) : null;
  return h('section.stage', h('h2', 'Your stage'),
    h('select', { id: 'stage', 'aria-label': 'Your stage', onchange: e => store.setSetting('stage', Number(e.target.value)) }, STAGES.map(x => h('option', { value: String(x.n), selected: x === s }, `${x.n}. ${x.name}`))),
    h('p', s.next ? `Move on when ${s.next}` : 'There’s no end point here. Choose what you want to enjoy next.'),
    s.games && h('p.quiet', `Games to try: ${s.games}. Before you buy one, check that it includes Japanese text.`),
    list?.total > 0 && h('p.quiet', `N${s.jlpt} words at Guru so far: ${list.passed.toLocaleString()} of ${list.total.toLocaleString()}, or ${Math.floor(100 * list.passed / list.total)}%.`));
}

/* ---------- the resource shelf ---------- */
function addLink() {
  const name = h('input', { type: 'text', id: 'link-name', required: true, maxlength: '60', autocomplete: 'off' });
  const href = h('input', { type: 'url', id: 'link-href', required: true, placeholder: 'https://', pattern: 'https?://.+', title: 'An address that starts with https://', autocomplete: 'off', autocapitalize: 'none' });
  const step = h('select', { id: 'link-step' }, h('option', { value: '' }, 'Only in this list'), routine.steps().map(s => h('option', { value: s.id }, `Under ${s.name} too`)));
  return h('details', h('summary', 'Add a link'), h('form.form', { onsubmit: e => {
    e.preventDefault();
    const link = { name: name.value.trim(), href: href.value.trim(), step: step.value };
    if (!link.name) { name.value = ''; name.reportValidity(); return; }
    e.target.reset(); document.activeElement?.blur(); e.target.closest('details').open = false; // nothing half-typed left, so the page can redraw
    store.setSetting('links', [...state.settings.links, link]);
  } }, h('label.field', 'Name', name), h('label.field', 'Address', href), h('label.field', 'Show it', step), h('button', { type: 'submit' }, 'Add')));
}
function removeLink(link) {
  const before = state.settings.links;
  store.setSetting('links', before.filter(l => l !== link));
  toast(`Removed ${link.name}.`, { ms: 7000, action: ['Undo', () => store.setSetting('links', before)] });
}
function shelf() {
  const s = routine.stage(), all = Object.entries(RESOURCES).map(([key, r]) => ({ key, ...r }));
  const item = (r, more) => h('li', h('div', link(r.key, r.name), r.cost && h('span.quiet', r.cost)), r.use && h('p.quiet', r.use), more && h('p.quiet', more));
  const later = all.filter(r => !r.stages.includes(s.n));
  return h('section', h('h2', 'Resources'),
    h('ul.shelf', state.settings.links.map(l => h('li', h('div', away(l.href, l.name), h('button.round', { type: 'button', 'aria-label': `Remove ${l.name}`, onclick: () => removeLink(l) }, icon('close'))))), all.filter(r => r.stages.includes(s.n)).map(r => item(r))),
    addLink(),
    later.length > 0 && h('details', h('summary', 'For other stages'), h('ul.shelf', later.map(r => item(r, `Stage ${r.stages.join(' and ')}`)))));
}

/* ---------- pages ---------- */
/** The day's routine as a checklist. An earlier day can be opened to fill in what was forgotten. */
export function todayView(arg) {
  const now = store.today(), day = routine.isDay(arg) && arg < now ? arg : now, live = day === now;
  const list = routine.steps(), line = h('p.quiet'), bar = h('i'), w = week(day);
  const meter = h('div.meter.big', { role: 'progressbar', 'aria-label': 'Minutes of today’s routine', 'aria-valuemin': '0' }, bar);
  const other = h('p.quiet');
  const update = () => {
    const p = routine.progress(day);
    line.textContent = `${live ? `${long(day)}. ` : ''}${p.done} of ${p.of} done, ${p.spent} of ${p.planned} min`;
    bar.style.width = `${p.planned ? Math.min(100, 100 * p.spent / p.planned) : 0}%`;
    meter.setAttribute('aria-valuemax', String(p.planned)); meter.setAttribute('aria-valuenow', String(Math.min(p.spent, p.planned)));
    other.textContent = `${p.other} min went on steps that aren’t in your routine any more.`; other.hidden = !p.other;
    w.update();
  };
  update();
  return h('main.page.home.today-page',
    h('header.top', h('h1', live ? 'Today' : long(day)), live ? h('a', { href: '#/today/edit' }, 'Change routine') : h('a', { href: '#/today' }, 'Back to today')),
    h('div.col', list.length ? h('section', line, meter, h('ul.tasks', list.map(s => stepRow(day, s, live, update))), other) : h('p', 'Your routine is empty. ', h('a', { href: '#/today/edit' }, 'Add a step')), w.el),
    live && h('div.col', stageSection(), shelf()));
}

/** Changing the routine. Everything saves as it's changed, like Settings. */
export function routineView() {
  let list = structuredClone(routine.steps());
  const rows = h('ol.edit-steps'), total = h('p'), back = h('button.plain', { type: 'button', onclick: () => { list.push(...missing()); saveAll(); draw(); } }, 'Put back the original steps');
  const missing = () => routine.original().filter(s => !list.some(x => x.id === s.id));
  const sum = () => { total.textContent = `That’s ${plural(list.reduce((n, s) => n + s.min, 0), 'minute')} a day.`; back.hidden = !missing().length; };
  const saveAll = () => { sum(); return routine.save(list); };
  const move = (i, by) => { [list[i], list[i + by]] = [list[i + by], list[i]]; saveAll(); draw(); [by < 0 ? '.up' : '.down', '.up', '.down'].map(c => rows.children[i + by].querySelector(c)).find(b => !b.disabled).focus(); };
  const remove = i => {
    const before = [...list], [gone] = list.splice(i, 1);
    saveAll(); draw();
    toast(`Removed ${gone.name}.`, { ms: 7000, action: ['Undo', () => { list = before; saveAll(); if (rows.isConnected) draw(); }] });
  };
  /** What a screen reader calls each control, which follows the step's name. */
  const name = (row, s) => [`Minutes for ${s.name}`, `Move ${s.name} up`, `Move ${s.name} down`, `Remove ${s.name}`].forEach((text, i) => row.querySelectorAll('input[type=number], button')[i].setAttribute('aria-label', text));
  function draw() {
    rows.replaceChildren(...list.map((s, i) => h('li',
      h('input.step-name', { type: 'text', maxlength: '60', value: s.name, 'aria-label': `Name of step ${i + 1}`, onchange: e => { s.name = e.target.value = e.target.value.trim() || s.name; name(e.target.closest('li'), s); saveAll(); } }),
      h('label.task-time', h('input', { type: 'number', min: '0', max: '600', inputmode: 'numeric', value: String(s.min), onfocus: e => e.target.select(), onchange: e => { s.min = Math.min(600, Math.max(0, Math.round(Number(e.target.value)) || 0)); e.target.value = String(s.min); saveAll(); } }), 'min'),
      h('div.step-tools', h('button.round.up', { type: 'button', disabled: i === 0, onclick: () => move(i, -1) }, icon('up')),
        h('button.round.down', { type: 'button', disabled: i === list.length - 1, onclick: () => move(i, 1) }, icon('down')),
        h('button.round', { type: 'button', onclick: () => remove(i) }, icon('close'))))));
    list.forEach((s, i) => name(rows.children[i], s));
    sum();
  }
  const length = minutes => { for (const s of list) s.min = routine.times(minutes)[s.id] ?? s.min; saveAll(); draw(); };
  const addStep = () => { list.push({ id: `x${Date.now().toString(36)}`, name: 'New step', min: 10 }); saveAll(); draw(); const box = rows.lastChild.querySelector('input'); box.focus(); box.select(); };
  draw();
  const perDay = state.settings.wordsPerDay;
  return h('main.page', h('header.top', h('h1', 'Your routine'), h('a', { href: '#/today' }, 'Done')),
    h('fieldset', h('legend', 'Set the times for a day of'), h('div.actions', Object.keys(TIMES).map(n => h('button.plain', { type: 'button', onclick: () => length(n) }, `${n} min`))), h('p.quiet', `Uses the plan’s times for stage ${routine.stage().n}. Steps you’ve added keep theirs.`)),
    rows, total, h('div.actions', h('button', { type: 'button', onclick: addStep }, 'Add a step'), back),
    h('p.quiet', `Vocabulary gives you ${perDay ? plural(perDay, 'new word') : 'as many new words as you like'} a day. Fewer new words means fewer reviews later. `, h('a', { href: '#/settings?open=words' }, 'Change')));
}
