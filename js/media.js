// Sound, stroke order, pitch accent and kanji facts.
import { state, idb } from './store.js';
import { h, svg, icon, toast } from './ui.js';
import { toHira } from './answers.js';

const cache = {};
export const data = name => (cache[name] ??= fetch(`data/${name}.json`).then(r => r.json()).catch(() => { delete cache[name]; return {}; }));

/* ---------- audio ---------- */
let player = null;
globalThis.speechSynthesis?.getVoices(); // the first call only starts loading the list
function choose(list, reading) {
  let pool = list;
  if (reading) { const same = pool.filter(a => toHira(a[1]) === toHira(reading)); if (same.length) pool = same; }
  if (state.local.voice !== 'random') { const v = pool.filter(a => a[2] === state.local.voice); if (v.length) pool = v; }
  return pool[Math.floor(Math.random() * pool.length)];
}
async function fetchAudio(url) {
  return fetch(url, url.includes('api.github.com') && state.gh
    ? { headers: { Authorization: `Bearer ${state.gh.token}`, Accept: 'application/vnd.github.raw+json' } } : undefined);
}
export async function audioBlob(url) {
  const saved = await idb.get('audio', url);
  if (saved) return saved;
  const res = await fetchAudio(url);
  if (!res.ok) throw new Error('audio');
  const blob = await res.blob();
  if (state.local.keepAudio) await idb.put('audio', blob, url).catch(() => {});
  return blob;
}
export async function playWord(subject, detail, reading, quiet = false) {
  player?.pause();
  const pick = detail?.au?.length ? choose(detail.au, reading) : null;
  if (pick) {
    try {
      const blob = await audioBlob(pick[0]);
      const sound = player = new Audio(URL.createObjectURL(blob));
      sound.onended = sound.onpause = () => URL.revokeObjectURL(sound.src);
      await sound.play();
      return;
    } catch { /* offline and not saved: fall through to the device's own voice */ }
  }
  const text = reading || subject.r.find(r => r[1])?.[0] || subject.c;
  const voice = globalThis.speechSynthesis?.getVoices().find(v => v.lang.startsWith('ja'));
  if (voice && text) { const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.voice = voice; speechSynthesis.cancel(); speechSynthesis.speak(u); return; }
  if (!quiet) toast('No sound saved for this word. It will play when you’re online.');
}
export const soundButton = (subject, detail, reading) => h('button.round', { type: 'button', 'aria-label': `Play ${reading}`, onmousedown: e => e.preventDefault(), onclick: () => playWord(subject, detail, reading) }, icon('sound'));

/** Save sound for a range of levels. `onProgress(done, total, bytes)`; return false from it to stop. */
export async function saveAudio(from, to, onProgress) {
  const have = new Set(await idb.keys('audio')), urls = [];
  for (const s of state.subjects.values()) {
    if (s.t !== 'v' && s.t !== 'n' || s.l < from || s.l > to) continue;
    const d = await idb.get('details', s.id);
    const byReading = new Map();
    for (const a of d?.au ?? []) { const k = a[1]; if (!byReading.has(k)) byReading.set(k, []); byReading.get(k).push(a); }
    for (const list of byReading.values()) {
      const wanted = state.local.voice === 'random' ? list : [list.find(a => a[2] === state.local.voice) ?? list[0]];
      for (const a of wanted) if (!have.has(a[0])) urls.push(a[0]);
    }
  }
  let i = 0, done = 0, bytes = 0, failed = 0, stop = false;
  onProgress(0, urls.length, 0);
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < urls.length && !stop) {
      const url = urls[i++];
      try { const res = await fetchAudio(url); if (!res.ok) throw 0; const b = await res.blob(); await idb.put('audio', b, url); bytes += b.size; } catch { failed++; if (failed > 20) stop = true; }
      if (onProgress(++done, urls.length, bytes) === false) stop = true;
    }
  }));
  return { done: done - failed, failed, total: urls.length };
}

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
