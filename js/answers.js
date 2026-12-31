// Answer checking. The typo threshold, the five "close enough" choices and the shake rules are
// ported from Smouldering Durtles / Flaming Durtles (Copyright 2019-2020 Ernst Jan Plugge and
// contributors, Apache License 2.0), rewritten in JavaScript.

export const CLOSE_ACTIONS = [
  ['silent', 'Accept silently'],
  ['note', 'Accept and show the closest answer'],
  ['note-pause', 'Accept, show it, and pause auto-advance'],
  ['shake', 'Shake and let me try again'],
  ['reject', 'Mark it wrong'],
];

const QUOTES = { '\u2018': "'", '\u2019': "'", '\u201b': "'", '\u00b4': "'", '\u02f4': "'", '`': "'", '\u201c': '"', '\u201d': '"', '\u201f': '"', '\u02dd': '"', '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2013': '-', '\u2014': '-', '\u2212': '-' };

export function clean(s) {
  return s.normalize('NFKC').replace(/[\u2018\u2019\u201b\u00b4\u02f4`\u201c\u201d\u201f\u02dd\u2010-\u2014\u2212]/g, c => QUOTES[c])
    .replace(/[\s\p{C}]+/gu, ' ').trim().toLowerCase();
}

/** Edit distance where swapping two neighbouring letters counts as one slip. */
export function distance(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}

/** How many slips are forgiven for an answer of this length. */
export function allowance(len) {
  if (len <= 3) return 0;
  if (len <= 5) return 1;
  if (len <= 7) return 2;
  return Math.floor(len / 7) + 2;
}

function score(answer, reference) {
  const r = clean(reference), d = distance(answer, r);
  return d <= allowance(r.length) ? d : Infinity;
}

export const toHira = s => s.replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const toKata = s => s.replace(/[\u3041-\u3096]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
export const isKana = s => /^[\u3041-\u3096\u309d\u309e\u30a1-\u30ff]+$/.test(s);

const OK = (given, matched, near = false) => ({ ok: true, retry: false, near, given, matched });
const WRONG = (extra = {}) => ({ ok: false, retry: false, near: false, ...extra });
const RETRY = why => ({ ok: false, retry: true, near: false, why });

/**
 * @param subject {m: [[text, primary, accepted]], x: [[text, 'w'|'b']], r: [[kana, primary, accepted, type]]}
 * @param synonyms the user's own accepted meanings
 * @param romajiToKana converts the typed text so a reading given by mistake can be recognised
 */
export function checkMeaning(subject, synonyms, answer, opts, romajiToKana) {
  const given = clean(answer);
  if (!given) return RETRY('');
  const accepted = [...subject.m.filter(m => m[2]).map(m => m[0]), ...(subject.x ?? []).filter(x => x[1] === 'w').map(x => x[0]), ...synonyms];
  const rejected = [...subject.m.filter(m => !m[2]).map(m => m[0]), ...(subject.x ?? []).filter(x => x[1] === 'b').map(x => x[0])];

  let best = Infinity, matched = null;
  for (const a of accepted) { const d = score(given, a); if (d < best) { best = d; matched = a; } }
  const bad = Math.min(Infinity, ...rejected.map(r => score(given, r)));

  if (best < Infinity && best <= bad) {
    if (best === 0) return OK(answer, matched);
    if (opts.close === 'shake') return RETRY('Close. Check your spelling.');
    if (opts.close === 'reject') return WRONG({ near: true, matched });
    return OK(answer, matched, true);
  }
  const kana = romajiToKana ? toHira(romajiToKana(given)) : '';
  if (kana && (subject.r ?? []).some(r => toHira(r[0]) === kana)) return RETRY('That’s the reading. This asks for the meaning.');
  return WRONG();
}

const BIG = 'あいうえおつやゆよわかけアイウエオツヤユヨワカケ';
const SMALL = 'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ';

/** Same kana apart from big/small ones, such as にゆう for にゅう. Returns [big, small] or null. */
export function smallKanaSlip(answer, reading) {
  if (answer.length !== reading.length) return null;
  let hit = null;
  for (let i = 0; i < answer.length; i++) {
    const a = answer[i], b = reading[i];
    if (a === b) continue;
    if (BIG.includes(a) && SMALL[BIG.indexOf(a)] === b) hit = [a, b];
    else if (SMALL.includes(a) && BIG[SMALL.indexOf(a)] === b) hit = [b, a];
    else return null;
  }
  return hit;
}

const N_ROW = { な: 'あ', に: 'い', ぬ: 'う', ね: 'え', の: 'お', にゃ: 'や', にゅ: 'ゆ', にょ: 'よ' };
/** Same reading apart from how the n was typed: "konnichiha" comes out as こんいちは, not こんにちは. */
export function nSlip(answer, reading) {
  const flat = s => s.replace(/ん(に[ゃゅょ]|[なにぬねの])/g, (_, k) => 'ん' + N_ROW[k]);
  return answer !== reading && flat(answer) === flat(reading);
}

/** False when the answer leaves out kana that are written in the word itself (食べる -> た). */
export function hasWrittenKana(characters, answer, acceptedReadings) {
  const src = toHira(characters.replace(/[〜～・]/g, '').replace(/[ヶヵ]/g, 'か'));
  const re = new RegExp('^' + src.replace(/[^\u3041-\u3096\u30fc]+/g, '.+') + '$');
  // Irregular words whose own reading doesn't fit the pattern are left alone.
  if (!acceptedReadings.some(r => re.test(toHira(r)))) return true;
  return re.test(toHira(answer));
}

/** The Japanese for an English meaning: the word itself, or its reading in kana. */
export function checkRecall(word, answer, opts) {
  const given = answer.trim();
  if (given && (given === word.c || given === word.alt)) return OK(given, given);
  if (given && !isKana(given)) return RETRY('Type it in Japanese.');
  return checkReading(word, given, { ...opts, onInKatakana: false });
}

/** @param sameKanji for a one-kanji word, that kanji's subject */
export function checkReading(subject, answer, opts, sameKanji) {
  const given = answer.trim();
  if (!given) return RETRY('');
  if (!isKana(given)) return RETRY('Type the reading in kana.');
  const readings = subject.r ?? [];
  const accepted = readings.filter(r => r[2]);
  const strict = opts.onInKatakana;
  const same = (r, a) => strict && r[3] === 'o' ? a === toKata(r[0]) : toHira(r[0]) === toHira(a);
  const isWord = subject.t === 'v' || subject.t === 'n';

  if (isWord && subject.c && !hasWrittenKana(subject.c, given, accepted.map(r => r[0]))) return RETRY('Include the kana written in the word.');
  for (const r of accepted) if (same(r, given)) return OK(given, r[0]);
  const other = readings.find(r => !r[2] && same(r, given));
  if (other) {
    const want = accepted[0]?.[3], got = other[3];
    if (want && want !== got) return RETRY(want === 'o' ? 'This one wants the on’yomi.' : want === 'k' ? 'This one wants the kun’yomi.' : 'This one wants a different reading.');
    return RETRY('A real reading, but not the one wanted here.');
  }
  if (strict && accepted.some(r => toHira(r[0]) === toHira(given))) return RETRY('Type on’yomi in katakana.');
  if (sameKanji && opts.softSingle && (sameKanji.r ?? []).some(r => toHira(r[0]) === toHira(given))) return RETRY('That’s a reading of the kanji on its own. This is the word.');
  if (accepted.some(r => nSlip(toHira(given), toHira(r[0])))) return RETRY('Check the n. Type nnn for んな or んに, and nn for ん on its own.');
  for (const r of accepted) {
    const slip = smallKanaSlip(toHira(given), toHira(r[0]));
    if (slip) {
      if (opts.smallKana === 'shake') return RETRY(`Check the size of ${slip[0]} and ${slip[1]}.`);
      return WRONG({ slip, matched: r[0] });
    }
  }
  return WRONG();
}
