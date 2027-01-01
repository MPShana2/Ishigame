// Small helpers for building screens. All text goes in as text, never as HTML.
import { state, granted } from './store.js';

export const VERSION = '2.6.0'; // the same as in sw.js
import { toKata } from './answers.js';

export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
export function add(el, kids) {
  for (const k of kids.flat(Infinity)) if (k != null && k !== false && k !== '') el.append(k);
  return el;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
const ICONS = {
  home: 'M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z', browse: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  today: 'M4 7l1.8 1.8L9 5.5M12.5 7.2H20M4 16l1.8 1.8L9 14.5M12.5 16.2H20', up: 'M5.5 14.5 12 8l6.5 6.5', down: 'M5.5 9.5 12 16l6.5-6.5',
  practice: 'M5 19.5 6 15 16.5 4.5l3 3L9 18l-4 1.5zM14 7l3 3', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11', close: 'M6 6l12 12M18 6 6 18',
  back: 'M14.5 5.5 8 12l6.5 6.5', sync: 'M19 8.5A7.5 7.5 0 0 0 5.5 9M5 15.5A7.5 7.5 0 0 0 18.5 15M5 5v4h4M19 19v-4h-4', search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  check: 'M5 12.5 10 17.5 19.5 7', next: 'M5 12h13.5M12.5 5.5 19 12l-6.5 6.5', play: 'M8 5.5v13l10.5-6.5z', pause: 'M8.5 5.5v13M15.5 5.5v13', book: 'M12 7.2 10 5.5H4v12.3h6l2 1.7 2-1.7h6V5.5h-6zM12 7.2v12', info: 'M12 11v6M12 7.5v.2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
};
export const icon = name => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));

export const TYPE_NAME = { r: 'Radical', k: 'Kanji', v: 'Vocabulary', n: 'Vocabulary', w: 'Word' };
export const TYPE_CLASS = { r: 'radical', k: 'kanji', v: 'vocab', n: 'vocab', w: 'word' };
export const mainMeaning = s => (s.m.find(m => m[1]) ?? s.m[0])?.[0] ?? '';
export const mainReading = s => { const r = s.r.find(r => r[1]) ?? s.r[0]; return r ? showReading(r) : ''; };
export const showReading = r => (state.settings.onInKatakanaDisplay && r[3] === 'o' ? toKata(r[0]) : r[0]);
export const meanings = s => s.m.filter(m => m[2]).map(m => m[0]);

/** The characters of an item. Some radicals only exist as a drawing. */
export function glyph(s, extra = '') {
  if (s.c) return h(`span.glyph${extra}`, { lang: 'ja' }, s.c);
  if (s.svg) return h(`span.glyph.drawn${extra}`, { role: 'img', 'aria-label': mainMeaning(s), style: { '--svg': `url("data:image/svg+xml,${encodeURIComponent(s.svg)}")` } });
  return h(`span.glyph.missing${extra}`, mainMeaning(s));
}

/** An item written out large, one character to a square. */
export function squares(s) {
  const chars = s.c ? [...s.c] : [null];
  return h('div.squares', { role: 'img', 'aria-label': s.c || mainMeaning(s), lang: s.c ? 'ja' : 'en', style: { '--n': chars.length } }, chars.map(c => h('span', c ?? glyph(s))));
}

/** One square of the manuscript sheet. */
export function cell(s, { sub = false } = {}) {
  const r = state.recs.get(s.id), stage = r?.s ?? -1;
  const status = s.t === 'w' && !r?.st ? 'new' : !r ? 'locked' : r.pa ? 'passed' : r.st ? 'learning' : 'waiting';
  const word = { new: 'not learned yet', locked: 'locked', passed: 'passed', learning: 'learning', waiting: 'lesson ready' }[status];
  return h(`a.cell.${TYPE_CLASS[s.t]}.${status}`, { href: `#/item/${s.id}`, title: `${mainMeaning(s)}${mainReading(s) ? `, ${mainReading(s)}` : ''}`, 'aria-label': `${s.c || ''} ${mainMeaning(s)}, ${word}` },
    glyph(s), sub && h('span.cell-sub', mainMeaning(s)),
    status === 'learning' && h('span.steps', { 'aria-hidden': 'true' }, [1, 2, 3, 4, 5].map(n => h(`i${n <= stage ? '.on' : ''}`))));
}
export const sheet = (list, opts) => h(`div.sheet${opts?.words ? '.words' : ''}`, list.map(s => cell(s, opts)));

/** Mnemonics are marked up with a few tags. Only those are recognised; anything else stays plain text. */
export function rich(text) {
  const root = h('p.mnemonic'), stack = [root];
  const names = { radical: 'mark.radical', kanji: 'mark.kanji', vocabulary: 'mark.vocab', meaning: 'mark.meaning', reading: 'mark.reading', ja: 'span', em: 'em', strong: 'strong', b: 'strong', i: 'em' };
  for (const bit of (text ?? '').split(/(<\/?[a-z]+>|\n+)/i)) {
    if (!bit) continue;
    const m = /^<(\/?)([a-z]+)>$/i.exec(bit), top = stack[stack.length - 1];
    if (/^\n+$/.test(bit)) top.append(document.createElement('br'), ...(bit.length > 1 ? [document.createElement('br')] : []));
    else if (m && names[m[2].toLowerCase()]) {
      if (m[1]) { if (stack.length > 1) stack.pop(); }
      else { const el = h(names[m[2].toLowerCase()], m[2].toLowerCase() === 'ja' ? { lang: 'ja' } : null); top.append(el); stack.push(el); }
    } else top.append(bit);
  }
  return root;
}

let toastTimer = 0;
export function toast(message, { kind = '', ms = 3200, action } = {}) {
  const box = document.getElementById('toast');
  clearTimeout(toastTimer);
  box.replaceChildren(h(`div.toast${kind ? '.' + kind : ''}`, h('span', message), action && h('button.link', { onclick: () => { box.replaceChildren(); action[1](); } }, action[0])));
  if (ms) toastTimer = setTimeout(() => box.replaceChildren(), ms);
}

export function dialog(title, body, actions) {
  return new Promise(resolve => {
    const d = h('dialog', { onclose: () => { d.remove(); resolve(d.returnValue || ''); } },
      h('form', { method: 'dialog' }, h('h2', title), body, h('div.actions', actions.map(([value, label, cls = '']) => h(`button${cls}`, { value, formNoValidate: !value }, label)))));
    document.body.append(d);
    d.showModal();
  });
}

const rel = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function until(t) {
  const s = t - Date.now() / 1000;
  if (s <= 60) return 'now';
  if (s < 5400) return rel.format(Math.round(s / 60), 'minute');
  if (s < 129600) return rel.format(Math.round(s / 3600), 'hour');
  return rel.format(Math.round(s / 86400), 'day');
}
/** "8 pm" where the device uses am and pm, "20:00" where it uses the 24-hour clock. */
export const clock = t => { const s = new Date(t * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return /[ap]\.?\s?m/i.test(s) ? s.replace(':00', '') : s; };
export const dateText = t => new Date(t * 1000).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
export const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const isLocked = s => s.l > granted();
