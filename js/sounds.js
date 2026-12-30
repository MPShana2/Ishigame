// Recordings in the private repo: one ordinary zip per level, audio/level-01.zip and so on.
// GitHub allows only a few hundred uploads an hour, so thousands of single files would never get through.
import { state, idb } from './store.js';
import { api, SyncError, audioName, saveContent } from './sync.js';

const FOLDER = 'audio';
const fileName = level => `level-${String(level).padStart(2, '0')}.zip`;
const refused = res => new SyncError(`GitHub answered with error ${res.status}.`, 'server');

/* ---------- zip files, stored without compression because recordings are compressed already ---------- */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };

/** `files` is [[name, Uint8Array]]. The same files always make the same zip. */
export function zip(files) {
  const parts = [], index = [];
  let at = 0, indexSize = 0;
  for (const [name, bytes] of files) {
    const n = new TextEncoder().encode(name), head = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x04034b50, true); entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true);
    for (const [v, o] of [[head, 4], [entry, 6]]) { // the same fields sit in both, two bytes further along in the second
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 8, 0x21, true); // UTF-8 names, dated 1 January 1980
      v.setUint32(o + 10, crc32(bytes), true); v.setUint32(o + 14, bytes.length, true); v.setUint32(o + 18, bytes.length, true); v.setUint16(o + 22, n.length, true);
    }
    entry.setUint32(42, at, true);
    parts.push(head, n, bytes); index.push(entry, n);
    at += 30 + n.length + bytes.length; indexSize += 46 + n.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, indexSize, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...index, end], { type: 'application/zip' });
}

/** Reads a zip made above, as Map(name => Uint8Array). */
export function unzip(buffer) {
  const v = new DataView(buffer), out = new Map(), end = buffer.byteLength - 22;
  if (end < 0 || v.getUint32(end, true) !== 0x06054b50) throw new Error('A sound file in the repo can’t be read. Delete it there, then upload again.');
  for (let i = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true); i > 0; i--) {
    const size = v.getUint32(p + 24, true), len = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true) + v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
    if (v.getUint16(p + 10, true) !== 0) throw new Error('A sound file in the repo was changed by another program. Delete it there, then upload again.');
    const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    out.set(new TextDecoder().decode(new Uint8Array(buffer, p + 46, len)), new Uint8Array(buffer, start, size));
    p += 46 + len + extra;
  }
  return out;
}

/* ---------- one level's recordings ---------- */
const LIST = 'index.json'; // inside each zip: [[link, file name, type]]
const EXT = { 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/webm': 'webm' };

/** `sounds` is Map(link => Blob); `known` is that level's list from byLevel(). */
async function pack(sounds, known) {
  const files = [], list = [], used = new Set();
  for (const { url, name } of known) {
    const blob = sounds.get(url);
    if (!blob) continue;
    const ext = EXT[blob.type.split(';')[0]] ?? 'mp3';
    let file = `${name}.${ext}`;
    for (let n = 2; used.has(file); n++) file = `${name}_${n}.${ext}`;
    used.add(file);
    files.push([file, new Uint8Array(await blob.arrayBuffer())]); list.push([url, file, blob.type]);
  }
  return zip([[LIST, new TextEncoder().encode(JSON.stringify(list))], ...files]);
}
function unpack(buffer) {
  const files = unzip(buffer), list = files.get(LIST);
  if (!list) throw new Error('A sound file in the repo has no list inside. Delete it there, then upload again.');
  return new Map(JSON.parse(new TextDecoder().decode(list)).filter(([, file]) => files.has(file)).map(([url, file, type]) => [url, new Blob([files.get(file)], { type: type || 'audio/mpeg' })]));
}

/** Every recording the lessons mention: Map(level => [{url, name, reading, voice, id}]). */
async function byLevel() {
  const out = new Map();
  for (const d of await idb.all('details')) {
    const s = state.subjects.get(d.id);
    if (!s || !d.au?.length) continue;
    if (!out.has(s.l)) out.set(s.l, []);
    for (const [url, reading, voice] of d.au) out.get(s.l).push({ url, reading, voice, id: s.id, name: `${s.c}_${reading}_${voice}_${s.id}`.replace(/[\\/:*?"<>|]/g, '') });
  }
  return new Map([...out].sort((a, b) => a[0] - b[0]));
}

/* ---------- the repo ---------- */
let listed = null, listedAt = 0;
/** What's in the repo's audio folder, as {level: sha}. Asked for again after five minutes. */
function inRepo(fresh = false) {
  if (!fresh && listed && Date.now() - listedAt < 3e5) return listed;
  listedAt = Date.now();
  return listed = (async () => {
    const res = await api(state.gh, `/contents/${FOLDER}`);
    if (res.status === 404) return {};
    if (!res.ok) throw refused(res);
    return Object.fromEntries((await res.json()).map(f => [Number(/^level-(\d+)\.zip$/.exec(f.name)?.[1]), f.sha]).filter(([level]) => level));
  })().catch(e => { listed = null; throw e; });
}
async function download(sha) {
  const res = await api(state.gh, `/git/blobs/${sha}`, { raw: true });
  if (!res.ok) throw refused(res);
  return unpack(await res.arrayBuffer());
}

const loading = new Map();
/** A level's recordings from the repo, or null if it has none. Asking twice downloads once. */
export function levelSounds(level) {
  if (!state.gh) return Promise.resolve(null);
  if (!loading.has(level)) loading.set(level, inRepo().then(repo => (repo[level] ? download(repo[level]) : null)).then(s => { if (!s) loading.delete(level); return s; }, e => { loading.delete(level); throw e; }));
  return loading.get(level);
}
export async function keep(level, sounds) { await idb.putPairs('audio', [...sounds]); loading.delete(level); }

const base64 = blob => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });

/** Version 1.5 pointed lessons at single files in the repo, which hid the recordings saved here. Point them back. */
async function repairLinks() {
  const moved = u => u.startsWith('https://api.github.com/');
  const names = new Map((await idb.keys('audio')).filter(u => !moved(u)).map(u => [audioName(u), u])), fixed = [];
  for (const d of await idb.all('details')) {
    let changed = false;
    for (const a of d.au ?? []) { const was = moved(a[0]) && names.get(a[0].split('/').pop()); if (was) { a[0] = was; changed = true; } }
    if (changed) fixed.push(d);
  }
  if (fixed.length) { await idb.putMany('details', fixed); await saveContent(); }
}

/**
 * Put every recording saved on this device in the repo. Each level is saved there as it finishes, so stopping
 * or losing the connection keeps what's done, and levels that haven't changed are skipped next time.
 * `onProgress(done, total, level)`; return false from it to stop.
 */
export async function uploadSounds(onProgress) {
  if (!state.gh) throw new SyncError('Connect a private repo first, under “Sync between devices”.', 'missing');
  await repairLinks();
  const saved = new Set(await idb.keys('audio')), levels = await byLevel(), sent = (await idb.get('meta', 'soundsSent')) ?? {};
  const todo = [...levels].map(([level, known]) => [level, known, known.filter(k => saved.has(k.url))]).filter(t => t[2].length);
  const have = todo.reduce((n, t) => n + t[2].length, 0), known = [...levels.values()].reduce((n, l) => n + l.length, 0);
  let done = 0, uploaded = 0, stopped = false;
  await inRepo(true);
  for (const [level, all, mine] of todo) {
    if (onProgress(done, todo.length, level) === false) { stopped = true; break; }
    for (let attempt = 0; ; attempt++) {
      const sha = (await inRepo(attempt > 0))[level];
      if (sha && sent[level]?.sha === sha && sent[level].n === mine.length) break; // nothing new since last time
      const sounds = sha ? await download(sha) : new Map(), missing = mine.filter(k => !sounds.has(k.url));
      let now = sha;
      if (missing.length) {
        for (const { url } of missing) { const blob = await idb.get('audio', url); if (blob) sounds.set(url, blob); }
        const res = await api(state.gh, `/contents/${FOLDER}/${fileName(level)}`, { method: 'PUT', body: { message: `Add sounds for level ${level}`, content: await base64(await pack(sounds, all)), ...(sha && { sha }) } });
        if ((res.status === 409 || res.status === 422) && attempt < 4) { await new Promise(r => setTimeout(r, 500 * (attempt + 1) + Math.random() * 500)); continue; } // something else was saved to the repo at the same moment
        if (!res.ok) throw refused(res);
        now = (await res.json()).content.sha;
        (await inRepo())[level] = now;
        uploaded++;
      }
      sent[level] = { sha: now, n: mine.length };
      await idb.put('meta', sent, 'soundsSent');
      break;
    }
    done++;
  }
  return { done, uploaded, total: todo.length, have, known, stopped };
}

/** Save sound for a range of levels from the repo. `onProgress(done, total, bytes)`; return false from it to stop. */
export async function saveSounds(from, to, onProgress) {
  if (!state.gh) throw new SyncError('Connect a private repo first, under “Sync between devices”.', 'missing');
  const saved = new Set(await idb.keys('audio')), want = [];
  for (const [level, known] of await byLevel()) {
    if (level < from || level > to) continue;
    const groups = Map.groupBy(known, k => `${k.id} ${k.reading}`), urls = [];
    for (const list of groups.values()) for (const k of state.local.voice === 'random' ? list : [list.find(k => k.voice === state.local.voice) ?? list[0]]) if (!saved.has(k.url)) urls.push(k.url);
    if (urls.length) want.push([level, urls]);
  }
  const total = want.reduce((n, w) => n + w[1].length, 0);
  let looked = 0, done = 0, missing = 0, bytes = 0;
  if (total) await inRepo(true);
  for (const [level, urls] of want) {
    if (onProgress(looked, total, bytes) === false) break;
    const sounds = await levelSounds(level), found = urls.filter(u => sounds?.has(u)).map(u => [u, sounds.get(u)]);
    await keep(level, found);
    looked += urls.length; done += found.length; missing += urls.length - found.length;
    for (const [, blob] of found) bytes += blob.size;
  }
  return { done, missing, total };
}
