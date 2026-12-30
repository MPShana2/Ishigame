// Everything the app remembers. Lives in the browser's own database (IndexedDB) on this device.
import * as srs from './srs.js';
import { emptySave, mergeSaves } from './merge.js';
import * as wk from './wk.js';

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
    req.onsuccess = () => resolve(req.result);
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
  hideTranslations: true, showWkMnemonics: true, showPitch: true, onInKatakanaDisplay: false,
};
/** Settings that belong to this device only. */
/** Saved settings on top of the defaults. An older version called the set size `reviewMax`. */
function readSettings(values, u) {
  const { reviewMax, ...rest } = values ?? {};
  return { ...DEFAULTS, ...(u ? { ...(reviewMax && { reviewSet: reviewMax }), ...rest } : null) };
}
export const LOCAL_DEFAULTS = { theme: 'auto', quizLook: 'calm', kanjiFont: 'klee', textSize: 100, autoplay: true, voice: 'random', keepAudio: true, haptics: false, remind: false };

export const state = {
  subjects: new Map(), recs: new Map(), notes: new Map(), byLevel: new Map(), systems: srs.DEFAULT_SYSTEMS,
  level: 1, topLevel: 1, settings: { ...DEFAULTS }, local: { ...LOCAL_DEFAULTS },
  head: null, settingsU: 0, wk: null, gh: null, content: null, session: null, device: '',
};

const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = what => { for (const fn of [...listeners]) fn(what); };

export const now = () => Math.floor(Date.now() / 1000);
export const sysOf = s => state.systems[s.y] ?? state.systems[1] ?? srs.DEFAULT_SYSTEMS[1];
export const granted = () => state.wk?.granted ?? 3;

export async function load() {
  const [subjects, items, notes, head, settings, local, wkInfo, gh, content, systems, session, device] = await Promise.all([
    idb.all('subjects'), idb.all('items'), idb.all('notes'), ...['head', 'settings', 'local', 'wk', 'gh', 'content', 'systems', 'session', 'device'].map(k => idb.get('meta', k)),
  ]);
  setSubjects(subjects);
  state.recs = new Map(items.map(({ id, ...r }) => [id, r]));
  state.notes = new Map(notes.map(({ id, ...n }) => [id, n]));
  const { items: _i, notes: _n, settings: _s, ...blank } = emptySave();
  state.head = { ...blank, ...head };
  state.settings = readSettings(settings?.values, settings?.u);
  state.settingsU = settings?.u ?? 0;
  state.local = { ...LOCAL_DEFAULTS, ...local };
  state.wk = wkInfo ?? null; state.gh = gh ?? null; state.content = content ?? null; state.session = session ?? null;
  state.systems = systems ?? srs.DEFAULT_SYSTEMS;
  state.device = device ?? '';
  if (!state.device) { state.device = crypto.randomUUID().slice(0, 8); await idb.put('meta', state.device, 'device'); }
  recomputeLevel();
}

function setSubjects(list) {
  state.subjects = new Map(list.map(s => [s.id, s]));
  state.byLevel = new Map();
  const order = { r: 0, k: 1, v: 2, n: 2 };
  for (const s of [...list].sort((a, b) => a.l - b.l || order[a.t] - order[b.t] || a.p - b.p || a.id - b.id)) {
    if (!state.byLevel.has(s.l)) state.byLevel.set(s.l, { r: [], k: [], v: [] });
    state.byLevel.get(s.l)[s.t === 'n' ? 'v' : s.t].push(s);
  }
  state.topLevel = Math.max(1, ...state.byLevel.keys());
}

const recomputeLevel = () => { state.level = srs.computeLevel(Math.min(state.head.base, state.topLevel), state.topLevel, state.byLevel, state.recs); };

export const saveMeta = (key, value) => { state[key] = value; return idb.put('meta', value, key); };
const saveHead = () => idb.put('meta', state.head, 'head');

export async function setSetting(key, value) {
  state.settings[key] = value; state.settingsU = now();
  await idb.put('meta', { values: state.settings, u: state.settingsU }, 'settings');
  emit('settings');
}
export async function setLocal(key, value) {
  state.local[key] = value;
  await idb.put('meta', state.local, 'local');
  emit('local');
}

/* ---------- queues ---------- */
const allowed = s => s && s.l <= granted();

export function dueReviews(t = now()) {
  if (state.head.vac) return [];
  const out = [];
  for (const [id, r] of state.recs) if (r.s >= 1 && r.s < 9 && r.a && r.a <= t && allowed(state.subjects.get(id))) out.push(id);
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

export function orderedReviews() {
  const ids = shuffle(dueReviews()), S = id => state.subjects.get(id), R = id => state.recs.get(id);
  const by = { level: (a, b) => S(a).l - S(b).l, stage: (a, b) => R(a).s - R(b).s, type: (a, b) => TYPE_ORDER[S(a).t] - TYPE_ORDER[S(b).t], oldest: (a, b) => R(a).a - R(b).a }[state.settings.reviewOrder];
  if (by) ids.sort(by);
  if (state.settings.levelFirst) { const first = id => (S(id).l === state.level && S(id).t !== 'v' && S(id).t !== 'n' && !R(id).pa ? 0 : 1); ids.sort((a, b) => first(a) - first(b)); }
  return state.settings.reviewSet ? ids.slice(0, state.settings.reviewSet) : ids;
}

/** Reviews opening in each coming hour: [{t, n}], first entry is what's ready now. */
export function forecast(hours) {
  const t0 = Math.floor(now() / 3600) * 3600, counts = Array(hours + 1).fill(0);
  if (!state.head.vac) for (const [id, r] of state.recs) {
    if (r.s < 1 || r.s >= 9 || !r.a || !allowed(state.subjects.get(id))) continue;
    const i = r.a <= now() ? 0 : Math.ceil((r.a - t0) / 3600);
    if (i <= hours) counts[i]++;
  }
  return counts.map((n, i) => ({ t: t0 + i * 3600, n }));
}
export function nextReviewTime() {
  let best = 0;
  if (!state.head.vac) for (const [id, r] of state.recs) if (r.s >= 1 && r.s < 9 && r.a && allowed(state.subjects.get(id)) && (!best || r.a < best)) best = r.a;
  return best;
}
export function stageCounts() {
  const c = Array(10).fill(0);
  for (const [id, r] of state.recs) if (state.subjects.has(id) && (r.st || r.s)) c[r.s]++;
  return c;
}
/** Started items you keep missing, worst first. */
export function troubleItems(limit = 12) {
  const out = [];
  for (const [id, r] of state.recs) {
    const right = r.mc + r.rc, wrong = r.mw + r.rw;
    if (r.s < 1 || r.s > 4 || wrong < 2 || !state.subjects.has(id)) continue;
    const pct = right / (right + wrong);
    if (pct < 0.75) out.push({ id, pct });
  }
  return out.sort((a, b) => a.pct - b.pct).slice(0, limit);
}

/* ---------- changing progress ---------- */
const row = id => ({ id, ...state.recs.get(id) });

/** Save changed records, then unlock and level up if that made anything pass. Returns what changed. */
export async function commit(changes) {
  const before = state.level;
  let passed = false;
  for (const [id, rec] of changes) { if (rec.pa && !state.recs.get(id)?.pa) passed = true; state.recs.set(id, rec); }
  recomputeLevel();
  let unlocked = [];
  if (passed || state.level !== before) unlocked = unlockNow();
  await idb.putMany('items', [...changes.map(c => c[0]), ...unlocked].map(row));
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
  state.recs.set(id, rec);
  const gone = unlocked.filter(u => !state.recs.get(u)?.st);
  for (const u of gone) state.recs.delete(u);
  recomputeLevel();
  await idb.delMany('items', gone);
  await idb.put('items', row(id));
  emit('progress');
}
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export async function countDay(lessons, reviews, right) {
  const mine = state.head.days[state.device] ??= {}, d = mine[today()] ??= [0, 0, 0];
  d[0] += lessons; d[1] += reviews; d[2] += right;
  const keep = Object.keys(mine).sort().slice(-400);
  for (const k of Object.keys(mine)) if (!keep.includes(k)) delete mine[k];
  await saveHead();
}
export function todayTotals() {
  const out = [0, 0, 0];
  for (const days of Object.values(state.head.days)) (days[today()] ?? []).forEach((v, i) => { out[i] += v; });
  return out;
}
export async function setNote(id, patch) {
  const n = { syn: [], mn: '', rn: '', ...state.notes.get(id), ...patch, u: now() };
  state.notes.set(id, n);
  await idb.put('notes', { id, ...n });
  emit('notes');
}

/** Holiday mode: freeze every timer, and shift them all by the time away when it ends. */
export async function setVacation(on) {
  const t = now();
  if (on) state.head.vac = t;
  else if (state.head.vac) {
    const gap = t - state.head.vac, changed = [];
    for (const [id, r] of state.recs) if (r.s >= 1 && r.s < 9 && r.a) { state.recs.set(id, { ...r, a: Math.floor((r.a + gap) / 3600) * 3600, u: t }); changed.push(id); }
    state.head.vac = 0;
    await idb.putMany('items', changed.map(row));
  }
  state.head.vacU = t;
  await saveHead();
  emit('progress');
}

/* ---------- whole-save operations ---------- */
export function exportSave() {
  return { ...emptySave(), ...state.head, items: Object.fromEntries(state.recs), notes: Object.fromEntries(state.notes), settings: { values: { ...state.settings }, u: state.settingsU } };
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
  const { items, notes, settings, ...head } = save;
  state.head = head;
  state.recs = new Map(Object.entries(items).map(([id, r]) => [Number(id), r]));
  state.notes = new Map(Object.entries(notes).map(([id, n]) => [Number(id), n]));
  state.settings = readSettings(settings.values, settings.u); state.settingsU = settings.u;
  recomputeLevel();
  if (state.subjects.size && state.head.epoch) unlockNow();
  await tx(['items', 'notes', 'meta'], 'readwrite', t => {
    const i = t.objectStore('items'), n = t.objectStore('notes'), m = t.objectStore('meta');
    i.clear(); n.clear();
    for (const id of state.recs.keys()) i.put(row(id));
    for (const [id, v] of state.notes) n.put({ id, ...v });
    m.put(state.head, 'head'); m.put({ values: state.settings, u: state.settingsU }, 'settings');
  });
  emit(from);
}

/**
 * Start over. Everything below `level` is marked as already known.
 * A new epoch makes every other device adopt this start instead of merging old progress back in.
 */
export async function startFresh(level = 1) {
  const save = emptySave(), t = now();
  save.epoch = t; save.base = level;
  save.settings = { values: { ...state.settings }, u: state.settingsU };
  for (const s of state.subjects.values()) if (s.l < level) save.items[s.id] = { ...srs.newRecord(t), s: 9, st: t, pa: t, bu: t };
  save.notes = Object.fromEntries(state.notes);
  await saveMeta('session', null);
  await replaceSave(save);
}
export async function startFromWaniKani(level, { items, notes }) {
  const save = emptySave();
  save.epoch = now(); save.base = level;
  for (const [id, r] of Object.entries(items)) if (state.subjects.has(Number(id))) save.items[id] = r;
  save.notes = notes;
  save.settings = { values: { ...state.settings }, u: state.settingsU };
  await saveMeta('session', null);
  await replaceSave(save);
}

/* ---------- WaniKani content ---------- */
export async function checkAccess() {
  const user = await wk.fetchUser(state.wk.token);
  await saveMeta('wk', { ...state.wk, ...user });
  return user;
}
/** Download everything, or only what changed since last time. Keeps to the levels the account covers. */
export async function downloadContent(onProgress, full = false) {
  const { token } = state.wk;
  const user = await checkAccess();
  const systems = await wk.fetchSystems(token);
  // A subscription that now covers more levels needs the full list, not just recent changes.
  const since = !full && state.content?.granted === user.granted ? state.content.updated : null;
  const { items, updated, missing } = await wk.fetchSubjects(token, since, onProgress);
  const keep = items.filter(i => !i.hidden && i.subject.l <= user.granted), drop = items.filter(i => i.hidden).map(i => i.subject.id);
  await idb.putMany('subjects', keep.map(i => i.subject));
  await idb.putMany('details', keep.map(i => i.detail));
  await idb.delMany('subjects', drop); await idb.delMany('details', drop);
  if (Object.keys(systems).length) await saveMeta('systems', systems);
  setSubjects(await idb.all('subjects'));
  await saveMeta('content', { updated: updated ?? state.content?.updated ?? null, granted: user.granted, count: state.subjects.size, at: Date.now() });
  recomputeLevel();
  if (state.head.epoch) { const ids = unlockNow(); await idb.putMany('items', ids.map(row)); }
  emit('content');
  return { changed: keep.length, removed: drop.length, missing, user };
}
export const detail = id => idb.get('details', id);

/** Before joining a repo that holds different progress: drop this device's, or make it the one everyone follows. */
export async function forgetProgress() { state.head.epoch = 0; await replaceSave({ ...emptySave(), notes: Object.fromEntries(state.notes) }, 'remote'); }
export async function claimProgress(otherEpoch) { state.head.epoch = Math.max(now(), otherEpoch + 1); await saveHead(); }

export async function eraseDevice() {
  (await open()).close();
  await new Promise(r => { const q = indexedDB.deleteDatabase(DB); q.onsuccess = q.onerror = q.onblocked = r; });
}
