import * as store from '../store.js';
import { state } from '../store.js';
import { STAGE_NAMES, setStage, newRecord } from '../srs.js';
import { h, squares, sheet, rich, meanings, showReading, TYPE_NAME, TYPE_CLASS, mainMeaning, until, dateText, dialog, toast, plural } from '../ui.js';
import { soundButton, strokes, pitch, kanjiFacts } from '../media.js';

const later = (promise, wrap = x => x) => { const slot = h('div.slot'); promise.then(el => { el ? slot.replaceWith(wrap(el)) : slot.remove(); }); return slot; };
const section = (title, ...kids) => h('section.info', h('h3', title), kids);
const pick = ids => ids.map(id => state.subjects.get(id)).filter(Boolean);

function synonyms(s) {
  const box = h('div.synonyms');
  const draw = () => {
    const list = state.notes.get(s.id)?.syn ?? [];
    const input = h('input', { type: 'text', placeholder: 'Add your own accepted answer', 'aria-label': 'Add your own accepted answer', autocomplete: 'off', maxlength: '64' });
    box.replaceChildren(
      list.length ? h('ul.chips', list.map(x => h('li', x, h('button', { type: 'button', 'aria-label': `Remove ${x}`, onclick: async () => { await store.setNote(s.id, { syn: list.filter(y => y !== x) }); draw(); } }, '×')))) : '',
      h('form.inline', { onsubmit: async e => { e.preventDefault(); const v = input.value.trim(); if (!v || list.includes(v)) return; await store.setNote(s.id, { syn: [...list, v] }); draw(); } }, input, h('button', { type: 'submit' }, 'Add')));
  };
  draw();
  return box;
}
function note(s, key, label) {
  const box = h('div.note');
  const draw = editing => {
    const text = state.notes.get(s.id)?.[key] ?? '';
    if (!editing) return box.replaceChildren(text ? h('p.own-note', text) : '', h('button.link', { type: 'button', onclick: () => draw(true) }, text ? 'Edit note' : `Add a ${label} note`));
    const area = h('textarea', { rows: '3', 'aria-label': `${label} note` }); area.value = text;
    box.replaceChildren(area, h('div.actions', h('button', { type: 'button', onclick: async () => { await store.setNote(s.id, { [key]: area.value.trim() }); draw(false); } }, 'Save note'), h('button.plain', { type: 'button', onclick: () => draw(false) }, 'Cancel')));
    area.focus();
  };
  draw(false);
  return box;
}

const mnemonics = (text, hint) => state.settings.showWkMnemonics && text ? [rich(text), hint && h('div.hint', rich(hint))] : [];

function readingGroups(s) {
  if (s.t !== 'k') return h('p.readings', { lang: 'ja' }, s.r.filter(r => r[2]).map(showReading).join('、'));
  const groups = [['o', 'On’yomi'], ['k', 'Kun’yomi'], ['n', 'Nanori']];
  return h('dl.reading-groups', groups.map(([k, name]) => {
    const list = s.r.filter(r => r[3] === k);
    return list.length ? h(`div${list.some(r => r[2]) ? '.wanted' : ''}`, h('dt', name), h('dd', { lang: 'ja' }, list.map(showReading).join('、'))) : '';
  }));
}

/**
 * The body of an item page, also used in lessons and after answers.
 * @param only 'm' or 'r' to show just that half, so a quiz doesn't give away the other question
 */
export function itemInfo(s, d, { only = null, edit = true, links = true } = {}) {
  const out = h('div.item-info');
  if (only !== 'r') {
    const pos = d.pos.length ? h('p.quiet', d.pos.join(', ')) : '';
    out.append(section(s.t === 'r' ? 'Name' : 'Meaning', h('p.answer', meanings(s).join(', ')), pos, mnemonics(d.mm, d.mh), edit && [synonyms(s), note(s, 'mn', 'meaning')]));
  }
  if (only !== 'm' && s.r.length) {
    out.append(section('Reading', h('div.reading-row', readingGroups(s), d.au.length ? s.r.filter(r => r[2]).map(r => soundButton(s, d, r[0])) : ''),
      state.settings.showPitch && s.t === 'v' ? later(pitch(s)) : '', mnemonics(d.rm, d.rh), edit && note(s, 'rn', 'reading')));
  } else if (only !== 'r' && s.t === 'n') {
    out.append(section('Sound', h('div.reading-row', h('p.readings', { lang: 'ja' }, s.c), soundButton(s, d, s.c)), state.settings.showPitch ? later(pitch(s)) : ''));
  }
  if (only) return out;
  if (d.ex.length) out.append(section('Sentences', h('ul.sentences', d.ex.map(([ja, en]) => h('li', h('p', { lang: 'ja' }, ja),
    state.settings.hideTranslations ? h('details', h('summary', 'Translation'), h('p', en)) : h('p.quiet', en))))));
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

export function itemHead(s) {
  return h(`header.item-head.${TYPE_CLASS[s.t]}`, squares(s), h('div', h('p.kind', `${TYPE_NAME[s.t]}, level ${s.l}`), h('h1', mainMeaning(s))));
}

function schedule(s) {
  const r = state.recs.get(s.id);
  const right = r ? r.mc + r.rc : 0, wrong = r ? r.mw + r.rw : 0;
  const when = !r ? 'Locked until its parts reach Guru.' : r.s === 0 ? 'Waiting in your lessons.' : r.s === 9 ? `Burned ${dateText(r.bu)}. No more reviews.` : state.head.vac ? 'Paused while you’re on a break.' : `Next review ${until(r.a)}.`;
  const change = async () => {
    const select = h('select', { name: 'stage' }, STAGE_NAMES.slice(1).map((n, i) => h('option', { value: String(i + 1), selected: r?.s === i + 1 }, n)));
    const ok = await dialog(`Move ${s.c || mainMeaning(s)}`, h('label.field', 'New stage', select, h('span.quiet', 'Its next review is set from now.')), [['', 'Cancel', '.plain'], ['ok', 'Move item']]);
    if (ok !== 'ok') return;
    await store.commit([[s.id, setStage(r ?? newRecord(store.now()), Number(select.value), store.now(), store.sysOf(s))]]);
    toast(`Moved to ${STAGE_NAMES[Number(select.value)]}`);
    location.replace(`#/item/${s.id}?r=${Date.now()}`);
  };
  return section('Your progress', h('p.stage-line', h('strong', r ? STAGE_NAMES[r.s] : 'Locked'), ' ', when), right + wrong > 0 && h('p.quiet', `${Math.round(100 * right / (right + wrong))}% right over ${plural(r.mc, 'review')}`),
    h('button.link', { type: 'button', onclick: change }, 'Move to another stage'));
}

export async function itemView(id) {
  const s = state.subjects.get(Number(id));
  if (!s || s.l > store.granted()) return h('main.page', h('h1', 'Item not found'), h('p', s ? 'This item is above the level your WaniKani plan covers.' : 'It may have been removed from WaniKani.'), h('p', h('a', { href: '#/browse' }, 'Browse all items')));
  const d = await store.detail(s.id);
  return h('main.page.item', itemHead(s), itemInfo(s, d), schedule(s),
    h('p.outside', s.c && s.t !== 'r' && h('a', { href: `https://jisho.org/search/${encodeURIComponent(s.c)}`, target: '_blank', rel: 'noopener' }, 'Look up on Jisho'), d.url && h('a', { href: d.url, target: '_blank', rel: 'noopener' }, 'Open on WaniKani')));
}
