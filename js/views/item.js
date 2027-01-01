import * as store from '../store.js';
import { state } from '../store.js';
import { STAGE_NAMES, setStage, newRecord } from '../srs.js';
import { h, squares, sheet, rich, meanings, showReading, TYPE_NAME, TYPE_CLASS, mainMeaning, until, dateText, dialog, toast, plural, icon } from '../ui.js';
import { soundButton, strokes, pitch, kanjiFacts, say, canSpeak } from '../media.js';
import * as words from '../words.js';
import { sentence } from '../furigana.js';
import { usesOf } from '../course.js';

const later = (promise, wrap = x => x) => { const slot = h('div.slot'); promise.then(el => { el ? slot.replaceWith(wrap(el)) : slot.remove(); }); return slot; };
const section = (title, ...kids) => h('section.info', h('h3', title), kids);
const pick = ids => ids.map(id => state.subjects.get(id)).filter(Boolean);

/** Your own answers and notes: shown when there are some, otherwise just one quiet link. */
function mine(s, key) {
  const box = h('div.mine'), meaning = key === 'mn';
  const draw = editing => {
    const n = state.notes.get(s.id), syn = meaning ? n?.syn ?? [] : [], text = n?.[key] ?? '';
    if (!editing) return box.replaceChildren(
      syn.length ? h('p', 'You also accept ', h('b', syn.join(', ')), '.') : '', text ? h('p.own-note', text) : '',
      h('button.link', { type: 'button', onclick: () => draw(true) }, syn.length || text ? 'Edit yours' : meaning ? 'Add your own answer or note' : 'Add a note'));
    const answers = h('input', { type: 'text', autocomplete: 'off', maxlength: '300', value: syn.join(', ') }), area = h('textarea', { rows: '3' });
    area.value = text;
    box.replaceChildren(h('form.form', { onsubmit: async e => {
      e.preventDefault();
      const patch = { [key]: area.value.trim() };
      if (meaning) patch.syn = [...new Set(answers.value.split(',').map(x => x.trim()).filter(Boolean))];
      await store.setNote(s.id, patch);
      draw(false);
    } }, meaning && h('label.field', 'Answers to accept', answers, h('span.quiet', 'Put a comma between them.')), h('label.field', 'Note', area),
    h('div.actions', h('button', { type: 'submit' }, 'Save'), h('button.plain', { type: 'button', onclick: () => draw(false) }, 'Cancel'))));
    (meaning ? answers : area).focus();
  };
  draw(false);
  return box;
}

const mnemonics = (text, hint) => state.settings.showMnemonics && text ? [rich(text), hint && h('div.hint', rich(hint))] : [];

function readingGroups(s) {
  if (s.t !== 'k') return h('p.readings', { lang: 'ja' }, s.r.filter(r => r[2]).map(showReading).join('、'));
  const groups = [['o', 'On’yomi'], ['k', 'Kun’yomi'], ['n', 'Nanori']];
  return h('dl.reading-groups', groups.map(([k, name]) => {
    const list = s.r.filter(r => r[3] === k);
    return list.length ? h(`div${list.some(r => r[2]) ? '.wanted' : ''}`, h('dt', name), h('dd', { lang: 'ja' }, list.map(showReading).join('、'))) : '';
  }));
}

const sentences = d => section('Sentences', h('ul.sentences', d.ex.map(([ja, en, marked]) => h('li', h('div.sentence', sentence(marked ?? ja), canSpeak() && h('button.round', { type: 'button', 'aria-label': 'Play sentence', onclick: () => say(ja) }, icon('sound'))),
  state.settings.hideTranslations ? h('details', h('summary', 'Translation'), h('p', en)) : h('p.quiet', en)))));

/** The same, for a word from the Vocabulary section. */
function wordInfo(s, d, { only, edit, links }) {
  const out = h('div.item-info.word');
  if (only !== 'e') out.append(section('Meaning', h('ol.senses', s.senses.map(x => h('li', x.split('; ').join(', ')))), h('p.quiet', d.pos.join(', ')), edit && mine(s, 'mn')));
  if (only !== 'm') {
    out.append(section('Reading', h('div.reading-row', h('p.readings', { lang: 'ja' }, s.r.map(showReading).join('、')), soundButton(s, d, s.r[0][0])),
      s.alt && h('p.quiet', 'Also written ', h('span', { lang: 'ja' }, s.alt)), state.settings.showPitch ? later(pitch(s)) : '', edit && mine(s, 'rn')));
  }
  if (only) return out;
  if (d.ex.length) out.append(sentences(d));
  const kanji = links ? words.kanjiIn(s) : [];
  if (kanji.length) out.append(section('Kanji in this word', sheet(kanji, { sub: true })));
  const uses = links ? usesOf(s.id) : [];
  if (uses.length) out.append(section('In your lessons', h('ul', uses.map(u => h('li', h('a', { href: u.href }, u.text))))));
  return out;
}

/**
 * The body of an item page, also used in lessons and after answers.
 * @param only the question just answered ('m', 'r' or 'e') to show just that part, so a quiz doesn't give away another
 */
export function itemInfo(s, d, { only = null, edit = true, links = true } = {}) {
  if (s.t === 'w') return wordInfo(s, d, { only: only === 'l' ? null : only, edit, links });
  const out = h('div.item-info');
  if (only !== 'r') {
    const pos = d.pos.length ? h('p.quiet', d.pos.join(', ')) : '';
    out.append(section(s.t === 'r' ? 'Name' : 'Meaning', h('p.answer', meanings(s).join(', ')), pos, mnemonics(d.mm, d.mh), edit && mine(s, 'mn')));
  }
  if (only !== 'm' && s.r.length) {
    out.append(section('Reading', h('div.reading-row', readingGroups(s), d.au.length ? s.r.filter(r => r[2]).map(r => soundButton(s, d, r[0])) : ''),
      state.settings.showPitch && s.t === 'v' ? later(pitch(s)) : '', mnemonics(d.rm, d.rh), edit && mine(s, 'rn')));
  } else if (only !== 'r' && s.t === 'n') {
    out.append(section('Sound', h('div.reading-row', h('p.readings', { lang: 'ja' }, s.c), soundButton(s, d, s.c)), state.settings.showPitch ? later(pitch(s)) : ''));
  }
  if (only) return out;
  if (d.ex.length) out.append(sentences(d));
  if (links) {
    const parts = pick(s.cs), similar = pick(s.vs), used = pick(s.us);
    if (parts.length) out.append(section(s.t === 'k' ? 'Built from' : 'Kanji in this word', sheet(parts, { sub: true })));
    if (similar.length) out.append(section('Looks similar', sheet(similar, { sub: true })));
    if (used.length) out.append(section(s.t === 'r' ? 'Kanji that use it' : 'Words that use it', sheet(used, { sub: true, words: s.t === 'k' })));
  }
  if (s.t === 'k') {
    out.append(later(strokes(s.c), el => section('Stroke order', el)));
    out.append(later(kanjiFacts(s.c), f => section('About this kanji', h('dl.facts', f.map(([k, v]) => h('div', h('dt', k), h('dd', v)))))));
  }
  return out;
}

const ordinal = n => `${n.toLocaleString()}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const place = s => [s.j && `JLPT N${s.j}`, s.f && (s.f === 1 ? 'most common word' : `${ordinal(s.f)} most common`)].filter(Boolean).join(', ');
export function itemHead(s) {
  if (s.t === 'w') return h('header.item-head.word', squares(s), h('div', h('p.kind', place(s)), h('h1', mainMeaning(s))));
  return h(`header.item-head.${TYPE_CLASS[s.t]}`, squares(s), h('div', h('p.kind', `${TYPE_NAME[s.t]}, level ${s.l}`), h('h1', mainMeaning(s))));
}

function schedule(s) {
  const r = state.recs.get(s.id);
  const right = r ? r.mc + r.rc : 0, wrong = r ? r.mw + r.rw : 0;
  const isNew = s.t === 'w' && !r?.st, known = r && s.t === 'w' && words.isKnown(r);
  const when = isNew ? 'It will come up in your new words.' : known ? 'You marked this as already known.' : !r ? 'Locked until its parts reach Guru.' : r.s === 0 ? 'Waiting in your lessons.' : r.s === 9 ? `Burned ${dateText(r.bu)}. No more reviews.` : state.head.vac ? 'Paused while you’re on a break.' : `Next review ${until(r.a)}.`;
  const change = async () => {
    const select = h('select', { name: 'stage' }, STAGE_NAMES.slice(1).map((n, i) => h('option', { value: String(i + 1), selected: r?.s === i + 1 }, n)));
    const ok = await dialog(`Move ${s.c || mainMeaning(s)}`, h('label.field', 'New stage', select, h('span.quiet', 'Its next review is set from now.')), [['', 'Cancel', '.plain'], ['ok', 'Move item']]);
    if (ok !== 'ok') return;
    await store.commit([[s.id, setStage(r ?? newRecord(store.now()), Number(select.value), store.now(), store.sysOf(s))]]);
    toast(`Moved to ${STAGE_NAMES[Number(select.value)]}`);
    location.replace(`#/item/${s.id}?r=${Date.now()}`);
  };
  return section('Your progress', h('p.stage-line', h('strong', isNew ? 'Not learned yet' : r ? STAGE_NAMES[r.s] : 'Locked'), ' ', when), right + wrong > 0 && h('p.quiet', `${Math.round(100 * right / (right + wrong))}% right over ${plural(r.mc, 'review')}`),
    isNew && h('div.actions', h('a.button', { href: `#/lessons/words?ids=${s.id}` }, 'Learn it now'), h('button.plain', { type: 'button', onclick: async () => { await markKnown(s); location.replace(`#/item/${s.id}?r=${Date.now()}`); } }, 'I already know this')),
    h('button.link', { type: 'button', onclick: change }, 'Move to another stage'));
}

/** Take a word out of the queue without learning it here. */
export async function markKnown(s) {
  const before = state.recs.get(s.id) ?? newRecord(store.now());
  await store.commit([[s.id, setStage(before, 9, store.now(), store.sysOf(s))]]);
  toast(`${s.c} won’t come up in lessons or reviews.`, { ms: 6000, action: ['Undo', async () => { await store.rollback(s.id, before, []); dispatchEvent(new HashChangeEvent('hashchange')); }] });
}

export async function itemView(id) {
  const s = store.find(Number(id));
  if (!s || s.l > store.granted()) return h('main.page', h('h1', 'Item not found'), h('p', s ? 'This item is above the highest level in your collection.' : 'It may have been removed.'), h('p', h('a', { href: '#/browse' }, 'Browse all items')));
  const d = s.t === 'w' ? await words.detail(s) : await store.detail(s.id);
  return h('main.page.item', itemHead(s), itemInfo(s, d), schedule(s),
    h('p.outside', s.c && s.t !== 'r' && h('a', { href: `https://jisho.org/search/${encodeURIComponent(s.c)}`, target: '_blank', rel: 'noopener' }, 'Look up on Jisho')));
}
