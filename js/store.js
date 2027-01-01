// Everything the app remembers. Lives in the browser's own database (IndexedDB) on this device.
import * as srs from './srs.js';
import { emptySave, mergeSaves, mergeRecord, mergeLog, mergeMarks } from './merge.js';

/** Each section of the app owns a range of item ids: from, up to but not including. Kanji ids are WaniKani's, word ids are JMdict's. */
export const OWNS = { kanji: [0, 1e6], words: [1e6, 1e7] };
export const owns = (section, id) => !section || id >= OWNS[section][0] && id < OWNS[section][1];
/** Where each section keeps its half-finished sessions. */
export const SLOTS = { kanji: { review: 'session', lesson: 'lessonSession' }, words: { review: 'wordSession', lesson: 'wordLessonSession' } };

const DB = 'ishigame';
let dbp;
function open() {
  return dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      for (const s of ['subjects', 'details', 'items', 'notes']) req.result.createObjectStore(s, { keyPath: 'id' });
      req.result.createObjectStore('meta');
      req.result.createObjectStore('audio');
    };
    req.onsuccess = () => { req.result.onversionchange = () => req.result.close(); resolve(req.result); };
    req.onerror = () => reject(req.error);
  });
}
async function tx(stores, mode, fn) {
  const t = (await open()).transaction(stores, mode);
  const out = fn(t);
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = t.onabort = () => reject(t.error);
  });
}
export const idb = {
  get: (s, k) => tx([s], 'readonly', t => t.objectStore(s).get(k)).then(v => (v instanceof IDBRequest ? undefined : v)),
  all: s => tx([s], 'readonly', t => t.objectStore(s).getAll()),
  keys: s => tx([s], 'readonly', t => t.objectStore(s).getAllKeys()),
  put: (s, v, k) => tx([s], 'readwrite', t => { k === undefined ? t.objectStore(s).put(v) : t.objectStore(s).put(v, k); }),
  putMany: (s, vs) => tx([s], 'readwrite', t => { const o = t.objectStore(s); for (const v of vs) o.put(v); }),
  putPairs: (s, kvs) => tx([s], 'readwrite', t => { const o = t.objectStore(s); for (const [k, v] of kvs) o.put(v, k); }),
  delMany: (s, ks) => tx([s], 'readwrite', t => { const o = t.objectStore(s); for (const k of ks) o.delete(k); }),
  clear: s => tx([s], 'readwrite', t => { t.objectStore(s).clear(); }),
};

/** Settings that follow you to every device. */
export const DEFAULTS = {
  close: 'note', smallKana: 'wrong', softSingle: true, onInKatakana: false,
  btnIgnore: true, btnRetry: true, btnLater: false, dontKnow: true,
  autoAdvance: false, showInfo: 'wrong', showAlternatives: true, showStageChange: true, wrongDelay: 0,
  ankiMeaning: false, ankiReading: false, backToBack: false, partOrder: 'mixed',
  lessonBatch: 5, lessonOrder: 'level-type', reviewSet: 25, reviewOrder: 'shuffle', levelFirst: false,
  hideTranslations: true, showMnemonics: true, showPitch: true, onInKatakanaDisplay: false,
  wordsPerDay: 10, wordOrder: 'common', wordLevel: 5, wordFilter: 'all', wordSkip: true, wordLessons: true, askMeaning: true, askRecall: true, askListening: true,
  furigana: 'new', furiganaFrom: 'started', furiganaWords: true,
  routine: null, stage: 1, links: [], // the Today page: null is the routine in plan.js
};
/** Settings that belong to this device only. */
/** Saved settings on top of the defaults. An older version called the set size `reviewMax`. */
function readSettings(values, u) {
  const { reviewMax, showWkMnemonics, ...rest } = values ?? {};
  if (showWkMnemonics !== undefined && rest.showMnemonics === undefined) rest.showMnemonics = showWkMnemonics;
  return { ...DEFAULTS, ...(u ? { ...(reviewMax && { reviewSet: reviewMax }), ...rest } : null) };
}
export const LOCAL_DEFAULTS = { theme: 'auto', quizLook: 'calm', kanjiFont: 'klee', textSize: 100, autoplay: true, voice: 'random', keepAudio: true, haptics: false, remind: false };

export const state = {
  subjects: new Map(), words: new Map(), recs: new Map(), notes: new Map(), byLevel: new Map(), systems: srs.DEFAULT_SYSTEMS,
  level: 1, topLevel: 1, settings: { ...DEFAULTS }, local: { ...LOCAL_DEFAULTS },
  head: null, settingsU: 0, gh: null, content: null, course: null, session: null, lessonSession: null, wordSession: null, wordLessonSession: null, device: '',
};

const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = what => { for (const fn of [...listeners]) fn(what); };

export const now = () => Math.floor(Date.now() / 1000);
/** Any item, whichever section it belongs to. */
export const find = id => state.subjects.get(id) ?? state.words.get(id);
export const sysOf = s => state.systems[s.y] ?? state.systems[1] ?? srs.DEFAULT_SYSTEMS[1];
export const granted = () => state.content?.granted ?? Math.max(1, state.topLevel);

const META = ['head', 'settings', 'local', 'gh', 'content', 'course', 'systems', ...Object.values(SLOTS).flatMap(s => Object.values(s)), 'device'];
export async function load() {
  await readDisk();
  if (!state.device) { state.device = crypto.randomUUID().slice(0, 8); await idb.put('meta', state.device, 'device'); }
  // Version 1.1 kept lessons and reviews in one slot.
  if (state.session?.type === 'lesson') { await saveMeta('lessonSession', state.session); await saveMeta('session', null); }
}
async function readDisk() {
  const got = {}, before = changes;
  await tx(['subjects', 'items', 'notes', 'meta'], 'readonly', t => {
    for (const n of ['subjects', 'items', 'notes']) { if (n === 'subjects' && state.subjects.size) continue; t.objectStore(n).getAll().onsuccess = e => { got[n] = e.target.result; }; }
    for (const k of META) t.objectStore('meta').get(k).onsuccess = e => { got[k] = e.target.result; };
  });
  if (changes !== before) return false; // something changed here meanwhile, so what was read is already old
  if (got.subjects) setSubjects(got.subjects);
  state.recs = new Map(got.items.map(({ id, ...r }) => [id, r]));
  state.notes = new Map(got.notes.map(({ id, ...n }) => [id, n]));
  const { items: _i, notes: _n, settings: _s, ...blank } = emptySave();
  state.head = { ...blank, ...got.head };
  state.settings = readSettings(got.settings?.values, got.settings?.u);
  state.settingsU = got.settings?.u ?? 0;
  state.local = { ...LOCAL_DEFAULTS, ...got.local };
  for (const k of ['gh', 'content', 'course', ...Object.values(SLOTS).flatMap(s => Object.values(s))]) state[k] = got[k] ?? null;
  state.systems = got.systems ?? srs.DEFAULT_SYSTEMS;
  state.device = got.device ?? '';
  recomputeLevel();
  return true;
}

/* ---------- several copies open at once (a browser tab and the installed app, say) ---------- */
let changes = 0, heard = 0;
const bus = 'BroadcastChannel' in globalThis ? new BroadcastChannel('ishigame') : null;
/** Call when something here is about to change, and again once it's saved. */
const touch = () => { changes++; };
const tell = what => { changes++; bus?.postMessage(what ?? 'changed'); };
if (bus) bus.onmessage = e => {
  if (e.data === 'erased') { location.reload(); return; }
  if (e.data === 'content') state.subjects = new Map();
  clearTimeout(heard);
  const reread = async () => { if (await readDisk()) emit('disk'); else heard = setTimeout(reread, 250); };
  heard = setTimeout(reread, 120);
};

let subjectsChanged = () => {};
export const onSubjects = fn => { subjectsChanged = fn; };
function setSubjects(list) {
  state.subjects = new Map(list.map(s => [s.id, s]));
  state.byLevel = new Map();
  const order = { r: 0, k: 1, v: 2, n: 2 };
  for (const s of [...list].sort((a, b) => a.l - b.l || order[a.t] - order[b.t] || a.p - b.p || a.id - b.id)) {
    if (!state.byLevel.has(s.l)) state.byLevel.set(s.l, { r: [], k: [], v: [] });
    state.byLevel.get(s.l)[s.t === 'n' ? 'v' : s.t].push(s);
  }
  state.topLevel = Math.max(1, ...state.byLevel.keys());
  subjectsChanged();
}

const recomputeLevel = () => { state.level = srs.computeLevel(Math.min(state.head.base, state.topLevel), state.topLevel, state.byLevel, state.recs); };

export const saveMeta = async (key, value) => { touch(); state[key] = value; await idb.put('meta', value, key); tell(); };
const saveHead = async () => { touch(); await idb.put('meta', state.head, 'head'); tell(); };
const clearSessions = async section => { for (const [key, slots] of Object.entries(SLOTS)) if (!section || key === section) for (const slot of Object.values(slots)) await saveMeta(slot, null); };

export async function setSetting(key, value) {
  touch(); state.settings[key] = value; state.settingsU = Math.max(now(), state.settingsU + 1);
  await idb.put('meta', { values: state.settings, u: state.settingsU }, 'settings');
  tell();
  emit('settings');
}
export async function setLocal(key, value) {
  touch(); state.local[key] = value;
  await idb.put('meta', state.local, 'local');
  tell();
  emit('local');
}

/* ---------- queues: `section` narrows each of these to one part of the app ---------- */
const allowed = s => s && s.l <= granted(); // words have no level, so they always pass

export function dueReviews(section, t = now()) {
  if (state.head.vac) return [];
  const out = [];
  for (const [id, r] of state.recs) if (r.s >= 1 && r.s < 9 && r.a && r.a <= t && owns(section, id) && allowed(find(id))) out.push(id);
  return out;
}
export function waitingLessons() {
  if (state.head.vac) return [];
  const out = [];
  for (const [id, r] of state.recs) { const s = state.subjects.get(id); if (r.s === 0 && !r.st && allowed(s) && s.l <= state.level) out.push(id); }
  return sortLessons(out);
}
const TYPE_ORDER = { r: 0, k: 1, v: 2, n: 2 };
function sortLessons(ids) {
  const S = id => state.subjects.get(id);
  const lvl = (a, b) => S(a).l - S(b).l, type = (a, b) => TYPE_ORDER[S(a).t] - TYPE_ORDER[S(b).t], pos = (a, b) => S(a).p - S(b).p || a - b;
  const by = { 'level-type': (a, b) => lvl(a, b) || type(a, b) || pos(a, b), 'type-level': (a, b) => type(a, b) || lvl(a, b) || pos(a, b),
    'newest-first': (a, b) => lvl(b, a) || type(a, b) || pos(a, b) }[state.settings.lessonOrder];
  return by ? ids.sort(by) : shuffle(ids);
}
export function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/** Is this item still waiting to be answered in a session of this kind? */
export function stillWanted(type, id) {
  const r = state.recs.get(id);
  if (!allowed(find(id)) || state.head.vac) return false;
  if (!r) return type === 'lesson' && !state.subjects.has(id); // words need no unlocking
  return type === 'lesson' ? r.s === 0 && !r.st : r.s >= 1 && r.s < 9 && r.a > 0 && r.a <= now();
}

export function orderedReviews(section) {
  const ids = shuffle(dueReviews(section)), S = find, R = id => state.recs.get(id);
  const by = { level: (a, b) => S(a).l - S(b).l || (section === 'words' ? S(a).p - S(b).p : 0), stage: (a, b) => R(a).s - R(b).s, type: (a, b) => TYPE_ORDER[S(a).t] - TYPE_ORDER[S(b).t], oldest: (a, b) => R(a).a - R(b).a }[state.settings.reviewOrder];
  if (by) ids.sort(by);
  if (state.settings.levelFirst && section !== 'words') { const first = id => (S(id).l === state.level && S(id).t !== 'v' && S(id).t !== 'n' && !R(id).pa ? 0 : 1); ids.sort((a, b) => first(a) - first(b)); }
  return state.settings.reviewSet ? ids.slice(0, state.settings.reviewSet) : ids;
}

/** Reviews opening in each coming hour: [{t, n}], first entry is what's ready now. */
export function forecast(hours, section) {
  const t0 = Math.floor(now() / 3600) * 3600, counts = Array(hours + 1).fill(0);
  if (!state.head.vac) for (const [id, r] of state.recs) {
    if (r.s < 1 || r.s >= 9 || !r.a || !owns(section, id) || !allowed(find(id))) continue;
    const i = r.a <= now() ? 0 : Math.ceil((r.a - t0) / 3600);
    if (i <= hours) counts[i]++;
  }
  return counts.map((n, i) => ({ t: t0 + i * 3600, n }));
}
export function nextReviewTime(section) {
  let best = 0;
  if (!state.head.vac) for (const [id, r] of state.recs) if (r.s >= 1 && r.s < 9 && r.a && owns(section, id) && allowed(find(id)) && (!best || r.a < best)) best = r.a;
  return best;
}
export function stageCounts(section) {
  const c = Array(10).fill(0);
  for (const [id, r] of state.recs) if (owns(section, id) && find(id) && (r.st || r.s)) c[r.s]++;
  return c;
}
/** Started items you keep missing, worst first. */
export function troubleItems(limit = 12, section) {
  const out = [];
  for (const [id, r] of state.recs) {
    const right = r.mc + r.rc, wrong = r.mw + r.rw;
    if (r.s < 1 || r.s > 4 || wrong < 2 || !owns(section, id) || !find(id)) continue;
    const pct = right / (right + wrong);
    if (pct < 0.75) out.push({ id, pct });
  }
  return out.sort((a, b) => a.pct - b.pct).slice(0, limit);
}

/* ---------- changing progress ---------- */
const row = id => ({ id, ...state.recs.get(id) });

/** Save changed records, then unlock and level up if that made anything pass. Returns what changed. */
export async function commit(edits) {
  touch();
  const before = state.level;
  let passed = false;
  for (const [id, rec] of edits) { if (rec.pa && !state.recs.get(id)?.pa) passed = true; state.recs.set(id, rec); }
  recomputeLevel();
  let unlocked = [];
  if (passed || state.level !== before) unlocked = unlockNow();
  await idb.putMany('items', [...edits.map(c => c[0]), ...unlocked].map(row));
  tell();
  emit('progress');
  return { unlocked, levelUp: state.level > before ? state.level : 0 };
}
function unlockNow() {
  const ids = srs.findUnlocks(state.subjects, state.recs, state.level);
  for (const id of ids) state.recs.set(id, srs.newRecord(now()));
  return ids;
}
/** Undo a commit: put one record back and take away lessons it had unlocked. */
export async function rollback(id, rec, unlocked) {
  touch();
  // The answer may have synced already. Dating this later, and noting which answer it undoes, makes the undo win.
  const undone = state.recs.get(id).u;
  state.recs.set(id, { ...rec, u: Math.max(now(), undone + 1), z: undone });
  const gone = unlocked.filter(u => !state.recs.get(u)?.st);
  for (const u of gone) state.recs.delete(u);
  recomputeLevel();
  await idb.delMany('items', gone);
  await idb.put('items', row(id));
  tell();
  emit('progress');
}
export const dayOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => dayOf(new Date());
export async function countDay(lessons, reviews, right) {
  const mine = state.head.days[state.device] ??= {}, d = mine[today()] ??= [0, 0, 0];
  d[0] += lessons; d[1] += reviews; d[2] += right;
  const keep = Object.keys(mine).sort().slice(-400);
  for (const k of Object.keys(mine)) if (!keep.includes(k)) delete mine[k];
  await saveHead();
}
/** Lessons, reviews and right answers on one day, over every device. */
export function dayTotals(day = today()) {
  const out = [0, 0, 0];
  for (const days of Object.values(state.head.days)) (days[day] ?? []).forEach((v, i) => { out[i] += v; });
  return out;
}
/** Write down one step of the daily routine. */
export async function setLog(day, step, minutes, done) {
  const steps = state.head.log[day] ??= {};
  steps[step] = [minutes, done ? 1 : 0, Math.max(now(), (steps[step]?.[2] ?? 0) + 1)];
  await saveHead();
  emit('log');
}
/** Tick something off in a course, or mark an answer: 1 is done or right, and 0 isn't. */
export async function setMark(id, value) {
  state.head.marks[id] = [value, Math.max(now(), (state.head.marks[id]?.[1] ?? 0) + 1)];
  await saveHead();
  emit('log');
}
export const mark = id => state.head.marks[id]?.[0] ?? null;
/** The lessons from the private repo: {sha, courses, library, recordings, at}. */
export async function setCourse(course) { await saveMeta('course', course); emit('content'); }
export async function setNote(id, patch) {
  const n = { syn: [], mn: '', rn: '', ...state.notes.get(id), ...patch, u: srs.after(state.notes.get(id), now()) };
  touch(); state.notes.set(id, n);
  await idb.put('notes', { id, ...n });
  tell();
  emit('notes');
}

/** Holiday mode: freeze every timer, and shift them all by the time away when it ends. */
export async function setVacation(on) {
  const t = now();
  touch();
  if (on) state.head.vac = t;
  else if (state.head.vac) {
    const gap = t - state.head.vac, changed = [];
    for (const [id, r] of state.recs) if (r.s >= 1 && r.s < 9 && r.a) { state.recs.set(id, { ...r, a: Math.floor((r.a + gap) / 3600) * 3600, u: srs.after(r, t) }); changed.push(id); }
    state.head.vac = 0;
    await idb.putMany('items', changed.map(row));
  }
  state.head.vacU = Math.max(t, state.head.vacU + 1);
  await saveHead();
  emit('progress');
}

/* ---------- whole-save operations ---------- */
export function exportSave() {
  return { ...emptySave(), ...state.head, items: Object.fromEntries(state.recs), notes: Object.fromEntries(state.notes), settings: { values: state.settingsU ? { ...state.settings } : {}, u: state.settingsU } };
}
/** Merge an incoming save into this device. Returns true if anything here changed. */
export async function absorb(incoming) {
  const mine = exportSave();
  const merged = mergeSaves(mine, incoming);
  if (JSON.stringify(sorted(merged)) === JSON.stringify(sorted(mine))) return false;
  await replaceSave(merged, 'remote');
  return true;
}
const sorted = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);

async function replaceSave(save, from = 'progress') {
  touch();
  const { items, notes, settings, ...head } = save;
  state.head = head;
  state.recs = new Map(Object.entries(items).map(([id, r]) => [Number(id), r]));
  state.notes = new Map(Object.entries(notes).map(([id, n]) => [Number(id), n]));
  state.settings = readSettings(settings.values, settings.u); state.settingsU = settings.u;
  recomputeLevel();
  if (state.subjects.size && state.head.epoch) unlockNow();
  await tx(['items', 'notes', 'meta'], 'readwrite', t => {
    const items = t.objectStore('items'), noteStore = t.objectStore('notes'), m = t.objectStore('meta');
    const write = () => {
      items.clear(); noteStore.clear();
      for (const id of state.recs.keys()) items.put(row(id));
      for (const [id, v] of state.notes) noteStore.put({ id, ...v });
      m.put(state.head, 'head'); m.put({ values: state.settings, u: state.settingsU }, 'settings');
    };
    // Another copy of the app may have saved answers this one hasn't seen, so fold those in rather than write over them.
    m.get('head').onsuccess = e => {
      if (from !== 'remote' || e.target.result?.epoch !== state.head.epoch) return write();
      const saved = e.target.result;
      if (saved.vacU > state.head.vacU) Object.assign(state.head, { vac: saved.vac, vacU: saved.vacU });
      state.head.base = Math.max(state.head.base, saved.base);
      for (const [dev, days] of Object.entries(saved.days ?? {})) state.head.days[dev] = { ...days, ...(dev === state.device ? null : state.head.days[dev]) };
      state.head.log = mergeLog(state.head.log, saved.log); state.head.marks = mergeMarks(state.head.marks, saved.marks);
      m.get('settings').onsuccess = x => { if ((x.target.result?.u ?? 0) > state.settingsU) { state.settings = readSettings(x.target.result.values, x.target.result.u); state.settingsU = x.target.result.u; } };
      items.getAll().onsuccess = r => {
        for (const { id, ...rec } of r.target.result) state.recs.set(id, mergeRecord(state.recs.get(id), rec));
        noteStore.getAll().onsuccess = n => {
          for (const { id, ...v } of n.target.result) if (!state.notes.has(id) || v.u > state.notes.get(id).u) state.notes.set(id, v);
          recomputeLevel(); write();
        };
      };
    };
  });
  tell();
  emit(from);
}

/**
 * Start over, in one section or (with none given) everywhere. Kanji levels below `level` are marked as already known.
 * A new epoch makes every other device adopt this start instead of merging old progress back in.
 */
export async function startFresh(level = 1, section) {
  const t = now(), save = section ? { ...exportSave(), items: {} } : emptySave();
  save.epoch = Math.max(t, state.head.epoch + 1);
  if (section) for (const [id, r] of state.recs) if (!owns(section, id)) save.items[id] = r;
  if (section !== 'words') save.base = level;
  save.settings = { values: { ...state.settings }, u: state.settingsU };
  if (section !== 'words') for (const s of state.subjects.values()) if (s.l < level) save.items[s.id] = { ...srs.newRecord(t), s: 9, st: t, pa: t, bu: t };
  save.notes = Object.fromEntries(state.notes);
  await clearSessions(section);
  await replaceSave(save);
}

export const detail = id => idb.get('details', id);

/** A frozen copy of the lessons, kept in the private progress repo instead of the public app. */
export async function exportSnapshot() {
  return { v: 1, systems: state.systems, subjects: await idb.all('subjects'), details: await idb.all('details') };
}
/** Put a snapshot back on this device, exactly as it was downloaded. */
export async function loadSnapshot(snap) {
  if (!snap || snap.v !== 1 || !Array.isArray(snap.subjects) || !Array.isArray(snap.details)) throw new Error('That content file is not an Ishigame snapshot.');
  await idb.putMany('subjects', snap.subjects);
  await idb.putMany('details', snap.details);
  if (snap.systems && Object.keys(snap.systems).length) await saveMeta('systems', snap.systems);
  setSubjects(await idb.all('subjects'));
  await saveMeta('content', { snapshot: true, granted: Math.max(1, ...snap.subjects.map(s => s.l)), count: state.subjects.size, at: Date.now() });
  recomputeLevel();
  touch();
  if (state.head.epoch) { const ids = unlockNow(); await idb.putMany('items', ids.map(row)); }
  tell('content');
  emit('content');
  return true;
}

/** Before joining a repo that holds different progress: drop this device's, or make it the one everyone follows. */
export async function forgetProgress() { state.head.epoch = 0; await replaceSave({ ...emptySave(), notes: Object.fromEntries(state.notes), log: state.head.log, marks: state.head.marks }, 'remote'); }
export async function claimProgress(otherEpoch) { state.head.epoch = Math.max(now(), otherEpoch + 1); await saveHead(); }

export async function eraseDevice() {
  (await open()).close();
  for (const name of [DB, 'ishigame-book']) await new Promise(r => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = r; });
  bus?.postMessage('erased');
}
