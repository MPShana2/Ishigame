import * as store from '../store.js';
import { state } from '../store.js';
import * as course from '../course.js';
import * as routine from '../routine.js';
import * as words from '../words.js';
import { STAGE_NAMES } from '../srs.js';
import { loadCourses } from '../sync.js';
import { canSpeak, say, soundButton } from '../media.js';
import { marks, plain, readingsIn, usual, spoken } from '../furigana.js';
import { bookLink, canOpen } from './book.js';
import { toHira } from '../answers.js';
import { markKnown } from './item.js';
import { h, icon, plural, toast, dialog, sheet } from '../ui.js';

const day = (d, more) => routine.dateOf(d).toLocaleDateString([], { ...more, day: 'numeric', month: 'long' });
const redraw = () => dispatchEvent(new Event('hashchange'));
const meter = ({ done, of }) => h('span.meter', { 'aria-hidden': 'true' }, h('i', { style: { width: `${of ? 100 * done / of : 0}%` } }));

/* ---------- text ---------- */
const RUN = /((?:\{[^}]*\}|[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef])+)/;
/** English with Japanese in it. Each Japanese part gets its own lettering and readings. */
const mixed = (text, look = true) => text.split(RUN).map((bit, i) => (i % 2 ? h('span', { lang: 'ja' }, marks(bit, look)) : bit));
const listen = text => canSpeak() && h('button.round', { type: 'button', 'aria-label': 'Hear it', onclick: () => say(plain(text)) }, icon('sound'));
const line = (ja, en) => [h('div.said-row', h('p.said', { lang: 'ja' }, marks(ja, true)), listen(ja)), en && h('p.quiet.english-line', en)];

/** What a tapped word means, without leaving the page. */
async function lookUp(id) {
  const w = state.words.get(id), r = state.recs.get(id), fresh = !r?.st;
  if (!w) return;
  const go = await dialog(h('span', { lang: 'ja' }, w.c), h('div', h('div.said-row', h('p.said', { lang: 'ja' }, w.r.map(x => x[0]).join('、')), soundButton(w, null, w.r[0][0])),
    h('p', w.senses[0].split('; ').join(', ')), h('p.quiet', fresh ? 'Not learned yet.' : words.isKnown(r) ? 'You already know this one.' : `${STAGE_NAMES[r.s]}.`)),
  [['', 'Close', '.plain'], ...(fresh ? [['learn', 'Learn it', '.plain']] : []), ['open', 'Open']]);
  if (go) location.hash = go === 'learn' ? `#/lessons/words?ids=${id}` : `#/item/${id}`;
}
/** A page of a course. Words on it can be looked up, and one button shows or hides every reading. */
function page(head, ...kids) {
  const never = state.settings.furigana === 'never', first = usual();
  const el = h('main.page.course', { 'data-furigana': first, onclick: e => { const w = e.target.closest('.look'); if (w && getSelection().isCollapsed) lookUp(Number(w.dataset.word)); } }, head, kids);
  if (!never && el.querySelector('ruby')) {
    const b = h('button.link', { type: 'button', onclick: () => { const all = el.dataset.furigana !== 'all'; el.dataset.furigana = all ? 'all' : first === 'all' ? 'none' : first; say_(); } });
    const say_ = () => { b.textContent = el.dataset.furigana === 'all' ? 'Hide readings' : 'Show all readings'; };
    say_(); el.querySelector('.top').append(b);
  }
  return el;
}

/* ---------- exercises ---------- */
const bare = s => toHira(s.normalize('NFKC').toLowerCase().replace(/[\s。、.,!?！？「」『』・~〜]/g, ''));
const literal = s => s.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
/** Tells whether something typed is one of these answers. Each kanji can be typed as itself or as its reading. */
function matcher(answers) {
  const ways = new Map();
  for (const [base, reading] of answers.flatMap(readingsIn)) ways.set(base, (ways.get(base) ?? new Set()).add(bare(reading)));
  const any = ways.size && new RegExp([...ways.keys()].sort((a, b) => b.length - a.length).map(literal).join('|'), 'g');
  const tests = answers.map(a => { const text = literal(bare(plain(a))); return new RegExp(`^${any ? text.replace(any, k => `(?:${[k, ...ways.get(k)].join('|')})`) : text}$`); });
  return mine => tests.some(t => t.test(mine));
}
/**
 * One question, in any of five kinds: choose, order (put tiles in order), type, reading (type the kana), and say (out loud, then mark yourself).
 * @param done called with true or false once it's been answered, and again if that's changed
 */
function exercise(x, done) {
  const box = h('div.exercise', { role: 'group' }), work = h('div.work'), result = h('div.result', { 'aria-live': 'polite' });
  const right = { choose: () => x.options[x.answer], order: () => x.tiles.join('') }[x.type]?.() ?? x.answer;
  const isJa = /[\u3040-\u30ff\u3400-\u9fff]/.test(right);
  function finish(good, mine) {
    const own = !good && (x.type === 'type' || x.type === 'order') && h('button.link', { type: 'button', onclick: () => finish(true, true) }, 'Mine is right too');
    result.replaceChildren(h(`p.verdict.${good ? 'good' : 'bad'}`, icon(good ? 'check' : 'close'), mine ? 'Counted as right' : good ? 'Right' : 'Not this time'),
      x.type === 'say' || (good && !mine && x.type !== 'type') ? '' : isJa ? h('div.said-row', h('p.said', { lang: 'ja' }, marks(right, true)), listen(right)) : h('p', right), x.why ? h('p.quiet', mixed(x.why)) : '', own || '');
    done(good);
  }
  /** See the answer, and decide for yourself. */
  function reveal() {
    const mark = good => () => { work.replaceChildren(h('div.said-row', h('p.said', { lang: 'ja' }, marks(right, true)), listen(right))); finish(good); };
    const a = h('p.said', { lang: 'ja', tabindex: '-1' }, marks(right, true));
    work.replaceChildren(h('div.said-row', a, listen(right)), h('div.tools', h('button.tool.bad', { type: 'button', onclick: mark(false) }, 'Not yet'), h('button.tool.good', { type: 'button', onclick: mark(true) }, 'Got it')));
    a.focus({ preventScroll: true });
  }
  if (x.type === 'choose') {
    const list = x.options.map((o, i) => h('button.choice', { type: 'button', onclick: () => {
      for (const b of list) b.disabled = true;
      list[x.answer].classList.add('good'); if (i !== x.answer) list[i].classList.add('bad');
      finish(i === x.answer);
    } }, mixed(o, false)));
    work.append(...list);
  } else if (x.type === 'order') {
    const tiles = store.shuffle(x.tiles.map((text, i) => ({ text, i })));
    if (tiles.length > 1 && tiles.every((t, i) => t.text === x.tiles[i])) tiles.push(tiles.shift());
    let used = [], over = false;
    const slot = h('div.slot-line', { lang: 'ja', 'aria-label': 'Your sentence' }), bank = h('div.tiles', { lang: 'ja' });
    const check = h('button', { type: 'button', onclick: () => { over = true; draw(); check.remove(); const mine = used.map(t => t.text).join(''); finish([x.tiles, ...x.also ?? []].some(a => a.join('') === mine)); } }, 'Check');
    const tile = (t, move) => h('button.tile', { type: 'button', disabled: over, onclick: e => { const key = e.detail === 0; move(t); draw(); if (key) (bank.querySelector('button') ?? check).focus(); } }, marks(t.text));
    const draw = () => {
      slot.replaceChildren(...used.map(t => tile(t, t => { used = used.filter(u => u !== t); })));
      bank.replaceChildren(...tiles.filter(t => !used.includes(t)).map(t => tile(t, t => { used.push(t); })));
      check.disabled = used.length < tiles.length;
    };
    draw(); work.append(slot, bank, check);
  } else if (x.type === 'type' || x.type === 'reading') {
    const input = h('input', { type: 'text', lang: 'ja', 'aria-label': 'Your answer', placeholder: x.type === 'reading' ? 'In kana' : 'In Japanese', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, enterkeyhint: 'done' });
    globalThis.wanakana.bind(input, { IMEMode: true });
    const fits = matcher([right, ...x.accept ?? []]);
    work.append(h('form.inline', { onsubmit: e => {
      e.preventDefault();
      const mine = bare(globalThis.wanakana.toKana(input.value.trim(), { passRomaji: false }));
      if (!mine) return;
      input.value = input.defaultValue = globalThis.wanakana.toKana(input.value.trim()); input.disabled = true; input.classList.add(fits(mine) ? 'good' : 'bad');
      for (const b of work.querySelectorAll('button')) b.remove();
      finish(fits(mine));
    } }, input, h('button', { type: 'submit' }, 'Check')), h('button.link', { type: 'button', onclick: reveal }, 'Show me instead'));
  } else work.append(h('button', { type: 'button', onclick: reveal }, 'Show the answer'));
  const ask = { order: 'Put this in order', type: 'Say this in Japanese', say: 'Say this in Japanese' }[x.type];
  box.append(...[ask && h('p.quiet', ask), h('p.to-say', mixed(x.q)), x.ja && h('p.big-ja', { lang: 'ja' }, plain(x.ja)), work, result].filter(Boolean));
  return box;
}
const saveMark = x => good => store.setMark(x.id, good ? 1 : 0);
/** Questions under the thing they ask about. */
const checks = list => list?.length > 0 && h('div.checks', h('h3', 'Try it'), list.map(x => exercise(x, saveMark(x))));

const kept = new Map(); // so leaving for a moment doesn't lose your place
/** Questions one at a time, with a score at the end. */
function runner(key, list, atEnd, book) {
  const run = kept.get(key) ?? { i: 0, missed: new Set() }, count = h('p.quiet', { 'aria-live': 'polite' }), bar = h('i'), box = h('div.run');
  kept.set(key, run);
  function draw(move) {
    bar.style.width = `${100 * run.i / list.length}%`;
    const x = list[run.i];
    if (!x) { kept.delete(key); count.textContent = 'Finished'; end(move); return; }
    count.textContent = `${run.i + 1} of ${list.length}`;
    let good = null;
    const next = h('button.next', { type: 'button', hidden: true, onclick: async () => { next.disabled = true; await saveMark(x)(good); good ? run.missed.delete(x.id) : run.missed.add(x.id); run.i++; draw(true); } }, run.i + 1 < list.length ? 'Next' : 'See how you did');
    const el = exercise(x, g => { const first = good === null; good = g; next.hidden = false; if (first) next.focus({ preventScroll: true }); });
    box.replaceChildren(...[(x.section || x.page) && h('div.from', x.section && h('p', mixed(x.section)), bookLink(book, x.page)), el, next].filter(Boolean));
    if (move) { scrollTo(0, 0); el.querySelector('input, .work button')?.focus({ preventScroll: true }); }
  }
  async function end(move) {
    const missed = list.filter(x => run.missed.has(x.id)), good = list.length - missed.length, title = h('h2', { tabindex: '-1' }, `${good} of ${list.length} right`);
    const more = await atEnd(good, missed);
    const answer = x => (x.type === 'choose' ? x.options[x.answer] : x.type === 'order' ? x.tiles.join('') : x.answer);
    box.replaceChildren(title, ...[more].flat().filter(Boolean),
      missed.length ? h('div', h('h3', 'To look at again'), h('ul.missed', missed.map(x => h('li', h('p', mixed(x.q)), x.ja && h('p', { lang: 'ja' }, x.ja), h('p.quiet', mixed(answer(x))))))) : '',
      h('button.plain', { type: 'button', onclick: redraw }, 'Go again'));
    if (move) title.focus({ preventScroll: true });
  }
  draw();
  return h('section.runner', count, h('div.meter', { 'aria-hidden': 'true' }, bar), box);
}

/* ---------- the parts of a lesson ---------- */
/** The kanji a lesson introduces. The ones in the Kanji section link there. */
function kanjiIn(part) {
  const known = new Map([...state.subjects.values()].filter(s => s.t === 'k').map(s => [s.c, s]));
  return h('section', h('h2', 'Kanji'), h('ul.kanji-row', { lang: 'ja' }, part.kanji.map(k => h('li', known.has(k) ? h('a', { href: `#/item/${known.get(k).id}` }, k) : h('span', k)))));
}
const PARTS = {
  words: part => {
    const groups = new Map();
    for (const w of part.words) groups.set(w.group ?? 'Words', [...groups.get(w.group ?? 'Words') ?? [], w]);
    const fresh = part.words.filter(w => state.words.has(w.id) && !words.wordRecords(w.id).some(r => r?.st)), main = fresh.filter(w => w.core !== false);
    const row = w => {
      const s = state.words.get(w.id), rec = words.wordRecords(w.id).find(r => r?.st), isNew = s && !rec, note = h('span.quiet', rec ? (words.isKnown(rec) ? 'Known' : STAGE_NAMES[rec.s]) : '');
      const know = isNew && h('button.link', { type: 'button', 'aria-label': `I know ${w.word}`, onclick: async () => { await markKnown(s); know.replaceWith(h('span.quiet', 'Known')); } }, 'I know it');
      return h('li', h('div', h(s ? 'a' : 'span', { lang: 'ja', href: s && `#/item/${w.id}` }, w.word), w.kana !== w.word && h('span.quiet', { lang: 'ja' }, w.kana)), h('p', w.meaning), know || note);
    };
    return [h('p', fresh.length ? `${plural(part.words.length, 'word')}, ${fresh.length} of them new to you. They’re all in Vocabulary${state.settings.wordLessons ? ', and the main ones come first in your new words' : ''}.` : `${plural(part.words.length, 'word')}, and you’ve started them all.`),
      fresh.length > 0 && !state.head.vac && h('a.button', { href: `#/lessons/words?ids=${(main.length ? main : fresh).map(w => w.id).join(',')}` }, 'Learn the next few'),
      [...groups].map(([name, list]) => h('section', h('h2', name), list.every(w => w.core === false) && h('p.quiet', 'Extra words'), h('ul.word-rows', list.map(row)))), part.kanji?.length > 0 && kanjiIn(part)];
  },
  dialogue: part => {
    const d = part.dialogue, hide = state.settings.hideTranslations, talk = h(`div.talk${hide ? '.hide-english' : ''}`, d.lines.map(l => h('div.turn', h('b', l.who), h('div', line(l.ja, l.en)))));
    return [d.title && h('h2', mixed(d.title)), d.scene && h('p', mixed(d.scene)),
      h('div.actions', canSpeak() && h('button.plain', { type: 'button', onclick: () => say(d.lines.map(l => plain(l.ja)).join('\n')) }, icon('sound'), 'Play it all'), h('button.plain', { type: 'button', onclick: e => { e.currentTarget.textContent = talk.classList.toggle('hide-english') ? 'Show English' : 'Hide English'; } }, hide ? 'Show English' : 'Hide English')),
      talk, d.extra?.length > 0 && h('dl.glosses', d.extra.map(w => h('div', h('dt', { lang: 'ja' }, marks(w.ja ?? w.word, true)), h('dd', w.meaning)))), checks(d.questions)];
  },
  grammar: part => [part.grammar.length > 1 && h('ul.contents', part.grammar.map(g => h('li', h('a', { href: course.address(part.c, part, `grammar/${g.id}`) }, mixed(g.title, false)), g.meaning && h('span.quiet', ' ', mixed(g.meaning, false))))),
    part.grammar.map(g => h('section.point', { id: `at-${g.id}` }, h('h2', mixed(g.title)), g.meaning && h('p.meaning', mixed(g.meaning)), bookLink(course.bookOf(part.c, part), g.page), g.pattern && g.pattern !== g.title && h('p.pattern', mixed(g.pattern)),
      (g.body ?? []).map(t => h('p', mixed(t))),
      g.table && h('div.scroll', h('table', g.table.head && h('thead', h('tr', g.table.head.map(t => h('th', t)))), h('tbody', g.table.rows.map(r => h('tr', r.map(t => h('td', mixed(t)))))))),
      g.examples?.length > 0 && h('ul.examples', g.examples.map(e => h('li', line(e.ja, e.en)))),
      g.notes?.length > 0 && h('ul.notes', g.notes.map(t => h('li', mixed(t)))), checks(g.checks))), part.pages?.notes && h('section.point', h('h2', 'More notes in the book'), bookLink(course.bookOf(part.c, part), part.pages.notes))],
  reading: part => {
    const r = part.reading;
    return [r.title && h('h2', mixed(r.title)), r.intro && h('p.quiet', mixed(r.intro)), h('div.passage', { lang: 'ja' }, r.text.map(t => h('p', marks(t, true)))),
      canSpeak() && h('button.plain', { type: 'button', onclick: () => say(r.text.map(plain).join('\n')) }, icon('sound'), 'Play it'), r.translation && h('details', h('summary', 'In English'), h('p', r.translation)), checks(r.questions)];
  },
  practice: (part, go) => runner(`${part.c.id}/${part.id}/practice`, part.practice, async () => { await store.setMark(go.task.id, 1); return go.onward(); }, course.bookOf(part.c, part)),
  selftest: (part, go) => runner(`${part.c.id}/${part.id}/selftest`, part.selftest, async good => {
    await store.setMark(go.task.id, 1);
    const left = part.tasks.filter(t => !t.extra && !course.isDone(t));
    return [good === part.selftest.length ? h('p', 'You can do this lesson.') : h('p', 'Look at the ones you missed, then try again tomorrow.'),
      good === part.selftest.length && left.length > 0 && h('button', { type: 'button', onclick: async () => { for (const t of left) await store.setMark(t.id, 1); location.hash = course.address(part.c, part); } }, `Tick off the rest of ${course.midName(part.name)}`), go.onward()];
  }),
};

/* ---------- one lesson ---------- */
/** A video that plays here. Nothing is asked of YouTube until it's opened. */
function video(t, place) {
  const b = h('button.tool', { type: 'button', 'aria-expanded': 'false', onclick: () => {
    const open = b.getAttribute('aria-expanded') === 'true';
    for (const x of document.querySelectorAll('.player')) x.close(); // one at a time
    if (open) return;
    if (!navigator.onLine) { toast('Videos need a connection.'); return; }
    // YouTube won't play without knowing which site it's on, and the rest of the app sends no address at all.
    const el = h('div.player', h('iframe', { src: `https://www.youtube-nocookie.com/embed/${t.video}?autoplay=1&rel=0`, title: plain(t.text), allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', allowfullscreen: '', referrerpolicy: 'strict-origin-when-cross-origin' }),
      h('a', { href: `https://www.youtube.com/watch?v=${t.video}`, target: '_blank', rel: 'noopener' }, 'Open in YouTube'));
    el.close = () => { el.remove(); b.setAttribute('aria-expanded', 'false'); b.replaceChildren(icon('play'), h('span', 'Watch')); };
    place().append(el); b.setAttribute('aria-expanded', 'true'); b.replaceChildren(icon('close'), h('span', 'Close'));
  } }, icon('play'), h('span', 'Watch'));
  return b;
}
function taskRow({ c, week, part }, t, changed) {
  const id = `task-${t.id}`, book = c.books?.[t.book], inside = t.open && part[t.open], all = t.need && course.testsTo(c, week, t), many = t.refs?.length > 0;
  const box = h('input', { type: 'checkbox', id, checked: course.isDone(t), onchange: async () => { await store.setMark(t.id, box.checked ? 1 : 0); changed(); } });
  const facts = [
    t.extra && 'Optional',
    many && `In ${book?.name ?? 'the book'}`,
    t.pages && !canOpen(book) && `${inside ? 'Also in' : 'In'} ${book?.name ?? 'the book'}, ${course.pages(t)}${book?.add ? ` (PDF page ${t.pages[0] + book.add})` : ''}`,
    (t.open === 'practice' || t.open === 'selftest') && inside && course.isDone(t) && `${course.right(inside)} of ${inside.length} right last time`,
    all && `${plural(all.length, 'question')}. Aim for ${course.needed(t, all.length)}`,
    t.words && state.words.size > 0 && (p => `${p.passed.toLocaleString()} of ${p.total.toLocaleString()} so far, or ${Math.floor(100 * p.passed / p.total)}%`)(words.progress(words.jlptList(t.words))),
  ].filter(Boolean).join('. ');
  const to = inside ? course.address(c, part, t.open) : all && course.address(c, part, 'redo');
  const main = h('div.task-main', h('label.task-name', { for: id }, t.name && `${t.name}: `, mixed(t.text, false)), /^[\w-]{11}$/.test(t.video ?? '') && video(t, () => main), to && h('a.button.plain', { href: to, 'aria-label': `Open ${plain(t.text)}` }, 'Open'), (facts || (t.pages && canOpen(book))) && h('div.task-tips', facts, t.pages && canOpen(book) && bookLink(book, t.pages.join('-')), many && t.refs.map(([name, pages]) => bookLink(book, pages, mixed(name, false)))));
  return h('li.task', box, main);
}
function lessonView(at, tab, spot) {
  const { c, week } = at, part = { ...at.part, c }, rooms = part.tasks.filter(t => t.open && part[t.open]?.length !== 0 && part[t.open]), room = rooms.find(t => t.open === tab);
  const list = course.lessonsOf(c), i = list.findIndex(l => l.part === at.part), all = tab === 'redo' && part.tasks.find(t => t.need);
  const head = (...more) => h('header', h('div.top', h('h1', part.name, part.title && [': ', mixed(part.title, false)]), !more.length && h('a', { href: `#/course/${c.id}` }, 'All lessons')), more);
  const tabs = rooms.length > 0 && h('nav.tabs', { 'aria-label': part.name }, h('a', { href: course.address(c, part), 'aria-current': room ? null : 'page' }, 'Overview'), rooms.map(t => h('a', { href: course.address(c, part, t.open), 'aria-current': t === room ? 'page' : null }, { words: 'Words', dialogue: 'Dialogue', grammar: 'Grammar', practice: 'Practice', reading: 'Reading', selftest: 'Self-test' }[t.open] ?? t.text)));
  if (all) {
    const tests = course.testsTo(c, week, all), need = course.needed(all, tests.length);
    return page(head(h('a', { href: course.address(c, part) }, 'Stop')), runner(`${c.id}/${part.id}`, tests, async good => { await store.setMark(all.id, 1); return [h('p', good >= need ? part.pass : `You needed ${need}. ${part.fail ?? ''}`), h('a.button', { href: course.address(c, part) }, `Back to the ${part.name}`)]; }));
  }
  if (room) {
    const after = rooms[rooms.indexOf(room) + 1], onward = () => h('a.button', { href: course.address(c, part, after?.open) }, after ? `Next: ${after.text.split(':')[0]}` : 'Back to the overview');
    const body = PARTS[room.open](part, { task: room, onward });
    const done = room.open !== 'practice' && room.open !== 'selftest' && h('button', { type: 'button', onclick: async () => { await store.setMark(room.id, 1); location.hash = course.address(c, part, after?.open); } }, course.isDone(room) ? 'Next' : `Done with ${room.open === 'words' ? 'these words' : room.open}`);
    const from = part.pages?.[{ words: 'vocabulary' }[room.open] ?? room.open], book = !['grammar', 'practice'].includes(room.open) && bookLink(course.bookOf(c, part), from);
    return { el: page(h('header', h('div.top', h('h1', part.name)), tabs), h('div.room', book, body), done), focus: () => {
      document.querySelector('.tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
      const s = spot && document.getElementById(`at-${spot}`); if (s) setTimeout(() => s.scrollIntoView({ block: 'start' }));
    } };
  }
  const say_ = h('p.quiet'), bar = h('i'), update = () => { const p = course.progress([part]); say_.textContent = `${p.done} of ${p.of} done`; bar.style.width = `${p.of ? 100 * p.done / p.of : 0}%`; };
  update();
  const near = n => list[n] && h('a', { href: course.address(c, list[n].part) }, list[n].part.name);
  return page(h('header', h('div.top', h('h1', part.name, part.title && [': ', mixed(part.title, false)]), h('a', { href: `#/course/${c.id}` }, 'All lessons')), tabs),
    part.about && part.about !== part.tasks[0]?.text && h('p', mixed(part.about)), part.note && h('p', mixed(part.note)),
    part.goals?.length > 0 && h('div', h('h3', 'After this you can'), h('ul.notes', part.goals.map(g => h('li', mixed(g))))),
    h('div', say_, h('div.meter.big', { 'aria-hidden': 'true' }, bar)), h('ul.tasks', part.tasks.map(t => taskRow({ c, week, part }, t, update))),
    h('nav.pager', { 'aria-label': 'Lessons' }, near(i - 1) || h('span'), near(i + 1)));
}

/* ---------- the whole course ---------- */
async function check(e) {
  const b = e.currentTarget, before = state.course?.sha;
  b.disabled = true;
  try { toast(!await loadCourses() ? 'There’s no lessons.json in your private repo yet.' : state.course.sha === before ? 'These are the latest lessons.' : 'Lessons updated.'); }
  catch (x) { toast(x.message, { ms: 7000 }); }
  b.disabled = false;
}
const none = () => h('main.page', h('h1', 'Lessons'), h('p', 'Lessons load from your private repo, and there are none on this device yet.'),
  state.gh ? h('button', { type: 'button', onclick: check }, 'Look for lessons') : h('a.button', { href: '#/settings' }, 'Connect your repo'));

function overview(c) {
  const next = course.next(c), now = course.thisWeek(c), all = course.courses(), today = (routine.dateOf(store.today()).getDay() + 6) % 7;
  const names = routine.weekOf(store.today()).map(d => routine.dateOf(d).toLocaleDateString([], { weekday: 'long' }));
  const row = (week, part) => { const p = course.progress([part]); return h('li', h('a', { href: course.address(c, part) }, h('b', part.name), h('span.quiet', p.done === p.of ? 'Done' : `${p.done} of ${p.of}`), h('span.quiet', mixed(part.title ?? part.about ?? '', false)), p.done > 0 && meter(p))); };
  // Only the week it's planned for and the week you've reached start open.
  const fold = (w, name, when, ...body) => h(`details.fold.course-week${w === now ? '.now' : ''}`, { open: w === now || w === next?.week }, h('summary', name, when, h('span.fold-name', w.name ?? w.parts.map(p => p.name).join(', ')), meter(course.progress(course.partsOf(w)))), body);
  const tabs = all.length > 1 && h('nav.tabs.sections', { 'aria-label': 'Courses' }, all.map(x => h('a', { href: `#/course/${x.id}`, 'aria-current': x === c ? 'page' : null }, x.name)));
  return page(h('header', h('div.top', h('h1', tabs ? 'Lessons' : c.name)), tabs), c.about && h('p', c.about),
    next ? h('a.next-up', { href: next.href }, h('span', course.total(c).done ? 'Carry on with' : 'Start with'), h('b', next.text), icon('next')) : h('p.break', 'You’ve finished every lesson here.'),
    c.weeks.map((w, i) => fold(w, h('h2', `Week ${i + 1}`), h('span.quiet', w === now ? 'This week' : course.starts(c, w) ? `From ${day(course.starts(c, w))}` : ''),
      w === now && w.note && h('p', mixed(w.note)), w === now && w.days?.length === 7 && h('div', h('p', h('b', `${names[today]}: `), w.days[today]), h('details', h('summary', 'Day by day'), h('ol.days', w.days.map((text, n) => h('li', { 'aria-current': n === today ? 'date' : null }, h('b', names[n]), h('span', text)))))),
      h('ol.weeks', course.partsOf(w).map(p => row(w, p))))),
    c.tips?.length > 0 && h('details', h('summary', 'How to use these lessons'), h('ul.tips', c.tips.map(([lead, text]) => h('li', h('b', lead), ' ', mixed(text))))),
    c.credit && h('p.quiet', c.credit), state.gh && h('button.link', { type: 'button', onclick: check }, 'Check for new lessons'));
}

export function courseView([id, partId, tab, spot] = []) {
  const c = id ? course.course(id) : course.current() ?? course.courses()[0];
  if (!c) return none();
  const at = course.lessonsOf(c).find(l => l.part.id === partId);
  return at ? lessonView(at, tab, spot) : overview(c);
}

/* ---------- looking things up, from Browse ---------- */
let index = null;
/** Everything in the lessons that can be searched: what to show, where it is, and the text to look through. */
function entries() {
  if (index?.sha === state.course?.sha) return index.list;
  const list = [], add = (kind, title, sub, href, ...text) => list.push({ kind, title, sub, href, text: text.flat(3).filter(Boolean).flatMap(t => [plain(t), spoken(t)]).join('\n').toLowerCase() });
  for (const { c, part } of course.everyLesson()) {
    for (const g of part.grammar ?? []) {
      add('Grammar', g.title, `${course.fullName(c, part)}. ${g.meaning ?? ''}`, course.address(c, part, `grammar/${g.id}`), g.title, g.meaning, g.pattern, g.body, g.notes, g.table?.rows);
      for (const e of g.examples ?? []) add('Sentences', e.ja, e.en, course.address(c, part, `grammar/${g.id}`), e.ja, e.en);
    }
    for (const l of part.dialogue?.lines ?? []) add('Sentences', l.ja, l.en, course.address(c, part, 'dialogue'), l.ja, l.en);
    if (part.reading) add('Reading', part.reading.title ?? part.name, course.fullName(c, part), course.address(c, part, 'reading'), part.reading.title, part.reading.text, part.reading.translation);
  }
  index = { sha: state.course?.sha, list };
  return list;
}
const found = (name, list) => list.length > 0 && h('section', h('h2', name), h('ul.shelf', list.slice(0, 40).map(e => h('li', h('a', { href: e.href }, mixed(e.title, false)), h('p.quiet', mixed(e.sub, false))))));
export function lessonSearch(q) {
  const text = q.trim().toLowerCase(), kana = globalThis.wanakana.toKana(text), isJa = /^[\u3040-\u30ffー]{2,}$/.test(kana), whole = /^[a-z’' -]+$/.test(text) ? new RegExp(`\\b${text}`) : null;
  const hits = entries().filter(e => (whole ? whole.test(e.text) : e.text.includes(text)) || (isJa && toHira(e.text).includes(toHira(kana))));
  const seen = new Set(), list = course.allWords().filter(w => !seen.has(w.id) && seen.add(w.id) && (w.word.includes(text) || (isJa && toHira(w.kana).startsWith(toHira(kana))) || (whole && whole.test(w.meaning.toLowerCase())))).map(w => state.words.get(w.id)).filter(Boolean);
  if (!hits.length && !list.length) return h('p', `Nothing in your lessons matches “${q}”.`);
  return h('div.word-lists', { 'data-furigana': usual() }, list.length > 0 && h('section', h('h2', 'Words'), sheet(list.slice(0, 40), { sub: true, words: true })), ['Grammar', 'Sentences', 'Reading'].map(k => found(k, hits.filter(e => e.kind === k))));
}
/** Every grammar point, in a fold for each lesson. The lesson you're on starts open. */
export function grammarIndex() {
  const withGrammar = course.courses().map(c => [c, course.lessonsOf(c).filter(l => l.part.grammar?.length)]).filter(([, list]) => list.length), c = course.current(), at = c && course.next(c)?.part;
  const lesson = ({ c, part }) => h('details.fold', { open: part === at }, h('summary', h('h2', part.name), h('span.quiet', plural(part.grammar.length, 'point')), part.title && h('span.fold-name', mixed(part.title, false))),
    h('ul.shelf', part.grammar.map(g => h('li', h('a', { href: course.address(c, part, `grammar/${g.id}`) }, mixed(g.title, false)), h('p.quiet', mixed(g.meaning ?? '', false))))));
  return h('div.word-lists', { 'data-furigana': usual() }, withGrammar.length ? withGrammar.map(([c, list]) => h('section', withGrammar.length > 1 && h('h2', c.name), list.map(l => lesson(l)))) : h('p', 'Your lessons don’t have any grammar pages yet.'));
}
