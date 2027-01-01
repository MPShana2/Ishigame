// Sound, stroke order, pitch accent and kanji facts.
import { state, idb } from './store.js';
import { h, svg, icon, toast } from './ui.js';
import { toHira } from './answers.js';
import { levelSounds, keep } from './sounds.js';
import { isRecorded, recording } from './recordings.js';

const cache = {};
export const data = name => (cache[name] ??= fetch(`data/${name}.json`).then(r => r.json()).catch(() => { delete cache[name]; return {}; }));

/* ---------- audio ---------- */
let player = null, turn = 0;
globalThis.speechSynthesis?.getVoices(); // the first call only starts loading the list
const jaVoice = () => globalThis.speechSynthesis?.getVoices().find(v => v.lang.startsWith('ja'));
/** Whether this device can read Japanese aloud by itself. */
export const canSpeak = () => !!jaVoice();
/** Whether a word from the Vocabulary section can be heard at all, from a recording or this device's voice. */
export const canHear = word => canSpeak() || isRecorded(word.id);
/** Read any Japanese text aloud. False when the device has no voice for it. */
export function say(text) {
  const voice = jaVoice();
  if (!voice || !text) return false;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP'; u.voice = voice;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
  return true;
}
function choose(list, reading) {
  let pool = list;
  if (reading) { const same = pool.filter(a => toHira(a[1]) === toHira(reading)); if (same.length) pool = same; }
  if (state.local.voice !== 'random') { const v = pool.filter(a => a[2] === state.local.voice); if (v.length) pool = v; }
  return pool[Math.floor(Math.random() * pool.length)];
}
/** A recording from this device, or from its level's zip in the repo. Keeping one keeps the whole level. */
export async function audioBlob(url, level) {
  const saved = await idb.get('audio', url);
  if (saved) return saved;
  const sounds = await levelSounds(level), blob = sounds?.get(url);
  if (!blob) throw new Error('audio');
  if (state.local.keepAudio) await keep(level, sounds).catch(() => {});
  return blob;
}
/** Play a recording. False if the browser wouldn't, which it may not before the page has been touched. */
async function play(blob) {
  const sound = player = new Audio(URL.createObjectURL(blob));
  sound.onended = sound.onpause = () => URL.revokeObjectURL(sound.src);
  return sound.play().then(() => true, () => false);
}
const onMobileData = () => navigator.connection?.type === 'cellular';
/** A word's recording. With a voice on this device to fall back on, it isn't worth waiting long for the first download. */
function spokenWord(word, reading, quiet) {
  if (word.t !== 'w' || (reading && reading !== word.r[0]?.[0])) return null; // it's only ever the first reading that was recorded
  const found = recording(word.id, { onlyKept: quiet && onMobileData() }).catch(() => null);
  return canSpeak() ? Promise.race([found, new Promise(r => setTimeout(r, 1500, null))]) : found;
}
export async function playWord(subject, detail, reading, quiet = false) {
  player?.pause();
  globalThis.speechSynthesis?.cancel();
  const mine = ++turn;
  const said = await spokenWord(subject, reading, quiet);
  if (mine !== turn) return; // another word was played while this one was loading
  if (said && (await play(said) || mine !== turn)) return;
  const pick = detail?.au?.length ? choose(detail.au, reading) : null;
  if (pick) {
    try {
      const own = await idb.get('audio', pick[0]);
      if (!own && quiet && onMobileData()) throw new Error('audio'); // a level is several megabytes, so don't fetch one unasked on mobile data
      const blob = own ?? await audioBlob(pick[0], detail.audioLevel ?? subject.l);
      if (mine !== turn) return;
      if (await play(blob) || mine !== turn) return;
    } catch { if (mine !== turn) return; /* offline and not saved: fall through to the device's own voice */ }
  }
  const text = reading || subject.r.find(r => r[1])?.[0] || subject.c;
  if (say(text)) return;
  if (!quiet) toast(isRecorded(subject.id) ? 'This word’s recording isn’t on this device yet. It will play when you’re online.' : subject.t === 'w' ? 'This device has no Japanese voice. Add one in its text-to-speech settings.' : 'No sound saved for this word. It will play when you’re online.', { ms: 5000 });
}
export const soundButton = (subject, detail, reading) => h('button.round', { type: 'button', 'aria-label': `Play ${reading}`, onmousedown: e => e.preventDefault(), onclick: () => playWord(subject, detail, reading) }, icon('sound'));

/* ---------- stroke order ---------- */
export async function strokes(char) {
  const paths = (await data('strokes'))[char];
  if (!paths) return null;
  const art = svg('svg', { viewBox: '0 0 109 109', class: 'strokes', role: 'img', 'aria-label': `Stroke order for ${char}, ${paths.length} strokes` },
    svg('path', { class: 'guide', d: 'M54.5 0v109M0 54.5h109' }), ...paths.map(p => svg('path', { d: p[0], class: 'stroke' })), ...paths.map((p, i) => svg('text', { x: p[1], y: p[2] }, String(i + 1))));
  const play = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let delay = 0;
    for (const p of art.querySelectorAll('.stroke')) {
      const len = p.getTotalLength(), ms = 180 + len * 5;
      p.animate([{ strokeDasharray: `${len} ${len}`, strokeDashoffset: len, opacity: 1 }, { strokeDasharray: `${len} ${len}`, strokeDashoffset: 0, opacity: 1 }], { duration: ms, delay, fill: 'backwards', easing: 'ease-in-out' });
      delay += ms + 120;
    }
  };
  return h('figure.stroke-order', h('div.square', art), h('button.link', { type: 'button', onclick: play }, 'Play strokes'));
}

/* ---------- pitch accent ---------- */
const moras = kana => kana.match(/.[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]?/gu) ?? [];
const PATTERN = (n, len) => (n === 0 ? 'heiban, stays high' : n === 1 ? 'atamadaka, drops after the first beat' : n === len ? 'odaka, drops after the word' : `nakadaka, drops after beat ${n}`);
export async function pitch(subject) {
  const rows = (await data('pitch'))[subject.c];
  if (!rows) return null;
  const mine = new Set(subject.r.map(r => toHira(r[0])));
  const wanted = subject.r.length ? rows.filter(r => mine.has(toHira(r[0]))) : rows;
  if (!wanted.length) return null;
  return h('div.pitches', wanted.flatMap(([kana, nums]) => nums.split(',').map(x => {
    const n = Number(x), ms = moras(kana);
    return h('div.pitch', h('span.moras', { lang: 'ja' }, ms.map((m, i) => { const hi = n === 0 ? i > 0 : n === 1 ? i === 0 : i > 0 && i < n; return h(`span${hi ? '.hi' : ''}${n === i + 1 ? '.drop' : ''}`, m); })), h('span.quiet', PATTERN(n, ms.length)));
  })));
}

/* ---------- facts ---------- */
export async function kanjiFacts(char) {
  const f = (await data('kanji'))[char];
  if (!f) return null;
  const [jlpt, grade, freq] = f, out = [];
  if (jlpt) out.push(['JLPT', `N${jlpt}`]);
  if (grade) out.push(['School grade', grade > 6 ? 'Secondary' : String(grade)]);
  if (freq) out.push(['Newspaper frequency', `#${freq.toLocaleString()}`]);
  return out.length ? out : null;
}
