// Recordings of people saying the words in the Vocabulary section. Which words have one is in lessons.json, and the
// recordings are in the private repo, in one ordinary zip for each part of the word list. See README.md.
import { state } from './store.js';
import { kept, isKept, isFolder } from './files.js';
import { unzip } from './sounds.js';

/** Take the recordings out of a lessons file, or null if there are none. */
export function readRecordings(file) {
  const r = file?.recordings;
  return r && isFolder(r.folder) && Array.isArray(r.packs) && r.packs.every(p => /^[\w-]+$/.test(p?.name ?? '') && Array.isArray(p.ids)) ? r : null;
}
export const recordings = () => state.course?.recordings ?? null;
const address = pack => `${recordings().folder}/${pack.name}.zip`;

let packs = null, from = null; // word id => the pack it's in
function packOf(id) {
  const r = recordings();
  if (from !== r) { from = r; packs = new Map((r?.packs ?? []).flatMap(p => p.ids.map(id => [id, p]))); opened.clear(); }
  return packs?.get(id);
}
export const isRecorded = id => !!packOf(id);

const opened = new Map();
/** A word's recording, or null if it has none. The first word from a pack brings the whole pack, which then stays on this device. */
export async function recording(id, { onlyKept = false } = {}) {
  const pack = packOf(id);
  if (!pack) return null;
  const path = address(pack);
  if (!opened.has(path)) {
    if (onlyKept && !await isKept(path)) return null;
    const p = kept(path, 'application/zip').then(b => b.arrayBuffer()).then(unzip);
    opened.set(path, p); p.catch(() => opened.delete(path));
  }
  const bytes = (await opened.get(path)).get(`${id}.mp3`);
  return bytes ? new Blob([bytes], { type: 'audio/mpeg' }) : null;
}

/** Bring every pack to this device. `onProgress(done, total)` is called before each one. */
export async function keepAll(onProgress) {
  const all = recordings()?.packs ?? [];
  for (const [i, p] of all.entries()) { onProgress(i, all.length); await kept(address(p), 'application/zip'); }
}
export const allKept = async () => (await Promise.all((recordings()?.packs ?? []).map(p => isKept(address(p))))).every(Boolean);
