// Files from the private repo that stay on this device once they've been fetched: pages of books, stories and recordings.
// They have a database of their own. A file is never fetched twice, so one that changes needs a new name.
import { state } from './store.js';
import { api } from './sync.js';

const DB = 'ishigame-book';
let db;
const open = () => db ??= new Promise((resolve, reject) => {
  const q = indexedDB.open(DB, 1);
  q.onupgradeneeded = () => q.result.createObjectStore('pages');
  q.onsuccess = () => { q.result.onclose = q.result.onversionchange = () => { q.result.close(); db = null; }; resolve(q.result); };
  q.onerror = () => { db = null; reject(q.error); };
});
const inPages = async (mode, work) => {
  const t = (await open()).transaction('pages', mode), q = work(t.objectStore('pages'));
  return new Promise((resolve, reject) => { t.oncomplete = () => resolve(q.result); t.onerror = t.onabort = () => reject(t.error); });
};

/** A safe address inside the repo, such as books/my-book. */
export const isFolder = path => /^[\w-]+(\/[\w-]+)*$/.test(path ?? '');
/** Whether a file is on this device already. */
export const isKept = path => inPages('readonly', s => s.count(path)).then(n => n > 0, () => false);

const loading = new Map();
/** A file, from this device or else from the repo. Asking twice fetches it once. */
export function kept(path, type, missing = 'This isn’t in your private repo.') {
  if (!loading.has(path)) loading.set(path, (async () => {
    const mine = await inPages('readonly', s => s.get(path)).catch(() => null);
    if (mine) return mine;
    if (!state.gh) throw new Error('Connect your private repo in Settings to see book pages.');
    const res = await api(state.gh, `/contents/${path}`, { raw: true });
    if (!res.ok) throw new Error(res.status === 404 ? missing : `GitHub answered with error ${res.status}.`);
    const blob = new Blob([await res.arrayBuffer()], { type });
    await inPages('readwrite', s => s.put(blob, path)).catch(() => {}); // no room is no reason not to show it
    return blob;
  })().finally(() => loading.delete(path)));
  return loading.get(path);
}
/** What to say when one couldn't be had. */
export const problem = e => (e.kind === 'offline' ? 'You’re offline, and this page hasn’t been opened on this device before.' : e.message);
