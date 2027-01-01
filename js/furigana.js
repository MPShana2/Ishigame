// Readings above the kanji in example sentences.
// Sentences arrive marked up by tools/furigana.py: {強|つよ;く#id} is one word, with a reading for each kanji (or for a
// group such as 今日 that can't be split), any kana inside it, and the word's id in base 36 if Vocabulary teaches it.
import { state } from './store.js';
import { kanjiRecord, wordRecords } from './words.js';
import { h } from './ui.js';

const WORD = /\{([^}]*)\}/g;
const parts = inside => { const [text, id] = inside.split('#'); return { id: id && parseInt(id, 36), segs: text.split(';').map(s => s.split('|')) }; };
/** The sentence without its readings. */
export const plain = marked => marked.replace(WORD, (_, x) => parts(x).segs.map(s => s[0]).join(''));

/** Whether you've studied something enough to read it unaided, by the rule chosen in Settings. */
const enough = r => !!(state.settings.furiganaFrom === 'passed' ? r?.pa : r?.st);
const KANJI = /[\u3400-\u9fff]/;
const studied = base => [...base].every(c => !KANJI.test(c) || enough(kanjiRecord(c)));

/** What tapping a sentence switches it to, for each way of showing readings. */
const OTHER = { new: 'all', all: 'none', none: 'all' };

/** The sentence in kana alone, as it's said. */
export const spoken = marked => marked.replace(WORD, (_, x) => parts(x).segs.map(s => s[1] ?? s[0]).join(''));
/** Each kanji in marked text with its reading, as [kanji, reading]. */
export const readingsIn = marked => [...marked.matchAll(WORD)].flatMap(m => parts(m[1]).segs.filter(s => s[1]));
/** How readings are shown to begin with: all, new or none. */
export const usual = () => ({ new: 'new', always: 'all' }[state.settings.furigana] ?? 'none');

/** Marked text as elements. With `look`, each word that Vocabulary teaches can be tapped. */
export function marks(marked, look = false) {
  const { furiganaWords } = state.settings, out = [];
  let at = 0, before = '';
  for (const m of marked.matchAll(WORD)) {
    const { id, segs } = parts(m[1]);
    out.push(marked.slice(at, m.index)); at = m.index + m[0].length;
    const known = furiganaWords && id && wordRecords(id).some(enough), word = [];
    for (const [base, reading] of segs) {
      word.push(reading ? h(`ruby${known || studied(base === '々' ? before : base) ? '.known' : ''}`, base, h('rt', reading)) : base);
      before = base;
    }
    out.push(look && id && state.words.has(id) ? h('span.look', { 'data-word': String(id) }, word) : word);
  }
  out.push(marked.slice(at));
  return out;
}

/** A sentence, with readings shown as Settings asks. Tapping it shows the ones that are hidden, or hides them again. */
export function sentence(marked) {
  const p = h('p', { lang: 'ja' }, marks(marked)), any = p.querySelector('ruby'), first = usual();
  p.dataset.furigana = first;
  if (!any || state.settings.furigana === 'never') return p;
  const other = first === 'new' && !p.querySelector('.known') ? 'none' : OTHER[first];
  const flip = () => { p.dataset.furigana = p.dataset.furigana === first ? other : first; };
  p.classList.add('can-tap'); p.tabIndex = 0; p.setAttribute('role', 'button'); p.title = 'Show or hide readings';
  p.addEventListener('click', () => { if (getSelection().isCollapsed) flip(); });
  p.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); flip(); } });
  return p;
}
