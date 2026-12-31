// The Vocabulary section: which words there are, which come next, and what counts as an answer.
// The list is data/words.json, made by tools/build-words.py from open dictionary data.
import { state, idb, onSubjects } from './store.js';
import { clean, toHira, checkMeaning } from './answers.js';
import { plain } from './furigana.js';

/** Loads the list. Each word looks like any other item, with a few extras: j (JLPT level), f (place by how common), alt, senses, pos. */
export async function load() {
  const rows = await fetch('data/words.json').then(r => { if (!r.ok) throw new Error(`words ${r.status}`); return r.json(); });
  state.words = new Map(rows.map(([id, c, kana, senses, pos, j, f, alt], p) => [id, {
    id, t: 'w', l: 0, p, y: 1, c, alt, j, f, senses, pos: pos.split(','), x: [], cs: [], us: [], vs: [],
    r: kana.split('|').map((k, i) => [k, i ? 0 : 1, 1, '']),
    m: senses.flatMap(s => s.split('; ')).map((g, i) => [g, i ? 0 : 1, 1]),
  }]));
  twins = null;
}

/* ---------- words the kanji section teaches too ---------- */
let twins = null, passedKanji = null;
onSubjects(() => { twins = null; });
const KANJI = /[\u3400-\u9fff々]/;
export const hasKanji = c => KANJI.test(c);
function twinMap() {
  if (twins) return twins;
  const byForm = new Map();
  twins = new Map(); passedKanji = new Map();
  for (const s of state.subjects.values()) {
    if (s.t === 'k') passedKanji.set(s.c, s.id);
    else if (s.t === 'v' || s.t === 'n') byForm.set(s.c, s);
  }
  for (const w of state.words.values()) {
    const s = byForm.get(w.c) ?? (w.alt && byForm.get(w.alt));
    if (s && (s.t === 'n' || !s.r.length || s.r.some(r => w.r.some(k => toHira(k[0]) === toHira(r[0]))))) twins.set(w.id, s);
  }
  return twins;
}
export const twin = w => twinMap().get(w.id);
/** Your progress with a kanji, and with a word here or in the kanji section. For deciding whether to show its reading. */
export const kanjiRecord = c => { twinMap(); return state.recs.get(passedKanji.get(c)); };
export const wordRecords = id => { const w = state.words.get(id); return [state.recs.get(id), w && state.recs.get(twin(w)?.id)]; };
export const kanjiIn = w => { twinMap(); return [...new Set(w.c)].map(c => passedKanji.get(c)).filter(Boolean).map(id => state.subjects.get(id)); };
const readable = w => { twinMap(); return [...w.c].every(c => !KANJI.test(c) || c === '々' || state.recs.get(passedKanji.get(c))?.pa); };

/* ---------- what comes next ---------- */
/** Words not started yet, in the order chosen in Settings. */
export function queue() {
  const S = state.settings, out = [];
  for (const w of state.words.values()) {
    if (state.recs.get(w.id)?.st) continue;
    if (S.wordOrder === 'jlpt' ? !w.j || w.j > S.wordLevel : !w.f) continue;
    if (S.wordFilter === 'kana' && KANJI.test(w.c) || S.wordFilter === 'readable' && !readable(w)) continue;
    if (S.wordSkip && twin(w)) continue;
    out.push(w);
  }
  if (S.wordOrder === 'jlpt') out.sort((a, b) => b.j - a.j || (a.f || 1e6) - (b.f || 1e6) || a.id - b.id);
  return out.map(w => w.id);
}
/** Marked as known rather than learned here. */
export const isKnown = r => r.s === 9 && !r.mc;
export function learnedToday() {
  const midnight = new Date().setHours(0, 0, 0, 0) / 1000;
  let n = 0;
  for (const id of state.words.keys()) { const r = state.recs.get(id); if (r && r.st >= midnight && !isKnown(r)) n++; }
  return n;
}
/** Today's new words that are still to do. */
export function waiting() {
  if (state.head.vac) return [];
  const { wordsPerDay } = state.settings;
  return queue().slice(0, wordsPerDay ? Math.max(0, wordsPerDay - learnedToday()) : undefined);
}
export function learned() { let n = 0; for (const id of state.words.keys()) if (state.recs.get(id)?.st) n++; return n; }

/** How much of a list is started and passed, counting words passed in the kanji section. */
export function progress(list) {
  let started = 0, passed = 0;
  for (const w of list) {
    const r = state.recs.get(w.id), k = state.recs.get(twin(w)?.id);
    if (r?.pa || k?.pa) passed++;
    if (r?.st || k?.st) started++;
  }
  return { total: list.length, started, passed };
}
export const jlptList = n => [...state.words.values()].filter(w => w.j === n);
export const commonList = (from, to) => [...state.words.values()].filter(w => w.f >= from && w.f <= to);

/* ---------- answers ---------- */
/** Other fair ways to type a dictionary gloss: "to (cause to) become" also as "become". */
export function variants(gloss) {
  const out = new Set(), add = s => { const t = s.replace(/\s+/g, ' ').replace(/^[\s.…~-]+|[\s.…!?~]+$/g, '').trim(); if (t) out.add(t); };
  for (const g of [gloss, gloss.replace(/\([^)]*\)/g, ' '), gloss.replace(/[()]/g, '')]) {
    add(g);
    for (const x of [...out]) { add(x.replace(/^(to be|to) /i, '')); add(x.replace(/^(an?|the|one's) /i, '')); add(x.replace(/^to /i, '')); }
  }
  out.delete(gloss);
  return [...out];
}
const checked = new Map();
/** The word with those ways added, for checking what was typed. */
export function forAnswers(w) {
  if (!checked.has(w.id)) checked.set(w.id, { ...w, x: w.m.flatMap(m => variants(m[0])).map(v => [v, 'w']) });
  return checked.get(w.id);
}
const synonyms = w => state.notes.get(w.id)?.syn ?? [];
const glosses = w => new Set([...forAnswers(w).m.map(m => m[0]), ...forAnswers(w).x.map(x => x[0]), ...synonyms(w)].map(clean));

let byKana = null, byForm = null;
function indexes() {
  if (byKana?.words === state.words) return;
  byKana = new Map(); byForm = new Map(); byKana.words = state.words;
  const put = (map, k, w) => { if (!map.has(k)) map.set(k, []); if (!map.get(k).includes(w)) map.get(k).push(w); };
  for (const w of state.words.values()) { for (const r of w.r) put(byKana, toHira(r[0]), w); put(byForm, w.c, w); if (w.alt) put(byForm, w.alt, w); }
}
/** A wrong answer that would be right for a different word nobody could have ruled out: why, or null. */
export function fairMistake(w, part, answer, opts) {
  indexes();
  if (part === 'e') {
    const mine = glosses(w), kana = toHira(answer.trim());
    const hit = [...byKana.get(kana) ?? [], ...byForm.get(answer.trim()) ?? []].find(o => o !== w && [...glosses(o)].some(g => mine.has(g)));
    return hit ? `${hit.c} can mean that too, but a different word is wanted.` : null;
  }
  const others = part === 'l' ? w.r.flatMap(r => byKana.get(toHira(r[0])) ?? []) : byForm.get(w.c) ?? [];
  const hit = others.find(o => o !== w && checkMeaning(forAnswers(o), synonyms(o), answer, { ...opts, close: 'note' }).ok);
  return !hit ? null : part === 'l' ? `That’s ${hit.c}, which sounds the same. This is another word.` : `That’s ${hit.c} read as ${hit.r[0][0]}. This is another word written the same way.`;
}

/* ---------- names for the dictionary's codes ---------- */
const POS = { n: 'noun', pn: 'pronoun', adv: 'adverb', 'adv-to': 'adverb with と', 'adj-i': 'い-adjective', 'adj-ix': 'い-adjective', 'adj-na': 'な-adjective', 'adj-no': 'takes の', 'adj-pn': 'goes before a noun', 'adj-f': 'goes before a noun', 'adj-t': 'たる-adjective',
  v1: 'る-verb', 'v1-s': 'る-verb', vk: 'irregular verb', 'vs-i': 'irregular verb', 'vs-s': 'する verb', vs: 'する verb', vz: 'ずる verb', vt: 'transitive', vi: 'intransitive', int: 'interjection', conj: 'conjunction', exp: 'expression', num: 'number', ctr: 'counter', prt: 'particle', suf: 'suffix', pref: 'prefix', 'n-suf': 'suffix', 'n-pref': 'prefix', aux: 'auxiliary', 'aux-v': 'auxiliary verb', 'aux-adj': 'auxiliary adjective', cop: 'copula' };
export const kinds = w => [...new Set(w.pos.map(p => POS[p] ?? (p.startsWith('v5') ? 'う-verb' : '')).filter(Boolean))];

let sentences = null;
/** The rest of a word's page, read when it's needed. */
export async function detail(w) {
  sentences ??= fetch('data/sentences.json').then(r => r.json()).catch(() => { sentences = null; return {}; });
  const t = twin(w), recorded = t && await idb.get('details', t.id); // the kanji section may have real recordings of it
  return { id: w.id, mm: '', mh: '', rm: '', rh: '', url: '', au: recorded?.au ?? [], audioLevel: t?.l, pos: kinds(w), ex: ((await sentences)[w.id] ?? []).map(([ja, en]) => [plain(ja), en, ja]) };
}
