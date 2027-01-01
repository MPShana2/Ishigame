// Keeps devices in step through one file in a private GitHub repository that you own.
import { state, absorb, exportSave, exportSnapshot, loadSnapshot, setCourse, onChange } from './store.js';
import { encodeSave, decodeSave } from './merge.js';
import { readCourses } from './course.js';

const FILE = 'progress.json';
export const status = { kind: 'off', at: 0, message: '' };
const watchers = new Set();
export const onStatus = fn => { watchers.add(fn); return () => watchers.delete(fn); };
function set(kind, message = '') { status.kind = kind; status.message = message; if (kind === 'ok') status.at = Date.now(); for (const w of [...watchers]) w(status); }

export class SyncError extends Error { constructor(m, kind) { super(m); this.kind = kind; } }

export async function api(gh, path, { method = 'GET', body, raw } = {}) {
  let res;
  try {
    res = await fetch(`https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}${path}`, {
      method, cache: 'no-store', body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${gh.token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
  } catch { throw new SyncError('Offline. Progress is safe here and will sync later.', 'offline'); }
  if (res.status === 401) throw new SyncError('GitHub didn’t accept the token. It may have expired. Make a new one and reconnect in Settings.', 'auth');
  if (res.status === 403 || res.status === 429) {
    if (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after')) throw new SyncError('GitHub asked for a short break. Sync will try again soon.', 'later');
    throw new SyncError('That token can’t write to the repo. Give it “Contents: Read and write”.', 'auth');
  }
  return res;
}

const toBase64 = text => { const b = new TextEncoder().encode(text); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
/** The name version 1.5 gave a recording in the repo. Only needed to undo its links. */
function hash53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
export const audioName = url => `${hash53(url)}.mp3`;

/** Checks the repo and token before they're saved. Refuses a public repo. */
export async function testConnection(gh) {
  const res = await api(gh, '');
  if (res.status === 404) throw new SyncError('No repo found with that name, or the token doesn’t cover it. Check the spelling and the token’s repository access.', 'missing');
  if (!res.ok) throw new SyncError(`GitHub answered with error ${res.status}.`, 'server');
  const repo = await res.json();
  if (!repo.private) throw new SyncError('That repo is public, so anyone could read your progress. Use a private one.', 'public');
  if (repo.permissions && !repo.permissions.push) throw new SyncError('That token can’t write to the repo. Give it “Contents: Read and write”.', 'auth');
  const found = await read(gh), save = found && decodeSave(found.text);
  return { hasSave: !!save, epoch: save?.epoch ?? 0, started: save ? Object.values(save.items).filter(i => i.st).length : 0 };
}

async function readFile(gh, name) {
  const res = await api(gh, `/contents/${encodeURIComponent(name)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new SyncError(`GitHub answered with error ${res.status}.`, 'server');
  const meta = await res.json();
  // Files over 1 MB come back without their contents, so read those separately.
  const blob = await api(gh, `/git/blobs/${meta.sha}`, { raw: true });
  if (!blob.ok) throw new SyncError(`GitHub answered with error ${blob.status}.`, 'server');
  return { sha: meta.sha, text: await blob.text() };
}
const read = gh => readFile(gh, FILE);

async function writeFile(gh, name, text, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await readFile(gh, name);
    const res = await api(gh, `/contents/${encodeURIComponent(name)}`, { method: 'PUT', body: { message, content: toBase64(text), ...(existing && { sha: existing.sha }) } });
    if (res.ok) return;
    if (res.status !== 409 && res.status !== 422) throw new SyncError(`GitHub answered with error ${res.status}.`, 'server');
    await new Promise(r => setTimeout(r, 400 * (attempt + 1) + Math.random() * 400));
  }
  throw new SyncError('Another device saved right now. Try again in a moment.', 'later');
}

/** Put the frozen lessons in the private repo, so other devices load them from there. */
export async function saveContent() {
  if (!state.gh) return false;
  await writeFile(state.gh, 'content.json', JSON.stringify(await exportSnapshot()), 'Update Ishigame content');
  return true;
}
/** Load the frozen snapshot from the private repo, if one has been made. */
export async function loadContent() {
  if (!state.gh) return false;
  const found = await readFile(state.gh, 'content.json');
  if (!found) return false;
  await loadSnapshot(JSON.parse(found.text));
  return true;
}

/** Courses are written in lessons.json in the private repo, and read from there. Only fetched when the file has changed. */
let lookedAt = 0;
export async function loadCourses() {
  const gh = state.gh;
  if (!gh) return false;
  lookedAt = Date.now();
  const res = await api(gh, '/contents/lessons.json');
  if (res.status === 404) return false;
  if (!res.ok) throw new SyncError(`GitHub answered with error ${res.status}.`, 'server');
  const { sha } = await res.json();
  if (sha === state.course?.sha && 'library' in state.course) return true; // versions before 2.6 left out the books
  const blob = await api(gh, `/git/blobs/${sha}`, { raw: true });
  if (!blob.ok) throw new SyncError(`GitHub answered with error ${blob.status}.`, 'server');
  await setCourse({ sha, ...readCourses(await blob.text()), at: Date.now() });
  return true;
}

let running = null, again = false, timer = 0;

async function once() {
  const gh = state.gh;
  for (let attempt = 0; attempt < 4; attempt++) {
    const remote = await read(gh);
    if (remote) await absorb(decodeSave(remote.text));
    if (!state.head.epoch) return; // nothing started here yet, so nothing to upload
    const text = encodeSave(exportSave());
    if (remote && remote.text === text) return;
    await writeFile(gh, FILE, text, 'Update progress');
    return;
  }
  throw new SyncError('Another device is syncing right now. This one will try again soon.', 'later');
}

export function syncNow() {
  if (!state.gh) { set('off'); return Promise.resolve(); }
  if (running) { again = true; return running; }
  clearTimeout(timer);
  set('busy');
  running = once().then(() => { set('ok'); if (Date.now() - lookedAt > 36e5) loadCourses().catch(() => { lookedAt = 0; }); }, e => { set(e.kind ?? 'error', e.message); if (e.kind === 'later' || e.kind === 'server') timer = setTimeout(syncNow, 60000); })
    .finally(() => { running = null; if (again) { again = false; schedule(3000); } });
  return running;
}
export function schedule(ms = 15000) { if (!state.gh) return; clearTimeout(timer); timer = setTimeout(syncNow, ms); }

export function startSync() {
  onChange(what => { if (what === 'progress' || what === 'notes' || what === 'settings' || what === 'log') schedule(); });
  addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' ? timer && !running : Date.now() - status.at > 60000) syncNow(); });
  syncNow();
}
