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

/** A sentence, with readings shown as Settings asks. Tapping it shows the ones that are hidden, or hides them again. */
export function sentence(marked) {
  const { furigana: mode, furiganaWords } = state.settings, out = [];
  let at = 0, before = '';
  for (const m of marked.matchAll(WORD)) {
    const { id, segs } = parts(m[1]);
    out.push(marked.slice(at, m.index)); at = m.index + m[0].length;
    const known = furiganaWords && id && wordRecords(id).some(enough);
    for (const [base, reading] of segs) {
      out.push(reading ? h(`ruby${known || studied(base === '々' ? before : base) ? '.known' : ''}`, base, h('rt', reading)) : base);
      before = base;
    }
  }
  out.push(marked.slice(at));
  const p = h('p', { lang: 'ja' }, out), any = p.querySelector('ruby');
  const usual = { new: 'new', always: 'all' }[mode] ?? 'none';
  p.dataset.furigana = usual;
  if (!any || mode === 'never') return p;
  const other = usual === 'new' && !p.querySelector('.known') ? 'none' : OTHER[usual];
  const flip = () => { p.dataset.furigana = p.dataset.furigana === usual ? other : usual; };
  p.classList.add('can-tap'); p.tabIndex = 0; p.setAttribute('role', 'button'); p.title = 'Show or hide readings';
  p.addEventListener('click', () => { if (getSelection().isCollapsed) flip(); });
  p.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); flip(); } });
  return p;
}
