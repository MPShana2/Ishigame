// Combining progress from two devices. Pure functions, covered by the tests.
//
// A save is {v, epoch, base, items: {id: record}, notes: {id: note}, settings: {values, u}, vac, vacU, days: {device: {day: [lessons, reviews, right]}}}

export const SAVE_VERSION = 1;
export const emptySave = () => ({ v: SAVE_VERSION, epoch: 0, base: 1, items: {}, notes: {}, settings: { values: {}, u: 0 }, vac: 0, vacU: 0, days: {} });

const FIELDS = ['s', 'a', 'un', 'st', 'pa', 'bu', 'mc', 'mw', 'rc', 'rw', 'ms', 'rs', 'u'];
const earliest = (a, b) => (a && b ? Math.min(a, b) : a || b);

/** The newest change wins, except that a started item always beats one that hasn't been started. */
export function mergeRecord(a, b) {
  if (!a) return b;
  if (!b) return a;
  const startedA = a.st > 0, startedB = b.st > 0;
  let win = a, lose = b;
  if (startedA !== startedB) { if (startedB) [win, lose] = [b, a]; }
  else if (b.u > a.u || (b.u === a.u && b.s > a.s)) [win, lose] = [b, a];
  return {
    ...win,
    un: earliest(win.un, lose.un), st: earliest(win.st, lose.st), pa: earliest(win.pa, lose.pa),
    mc: Math.max(a.mc, b.mc), mw: Math.max(a.mw, b.mw), rc: Math.max(a.rc, b.rc), rw: Math.max(a.rw, b.rw),
  };
}

export function mergeSaves(a, b) {
  if (a.epoch !== b.epoch) return structuredClone(a.epoch > b.epoch ? a : b); // someone started over
  const out = emptySave();
  out.epoch = a.epoch;
  out.base = Math.max(a.base, b.base);
  for (const id of new Set([...Object.keys(a.items), ...Object.keys(b.items)])) out.items[id] = mergeRecord(a.items[id], b.items[id]);
  for (const id of new Set([...Object.keys(a.notes), ...Object.keys(b.notes)])) {
    const x = a.notes[id], y = b.notes[id];
    out.notes[id] = !x ? y : !y ? x : (y.u > x.u ? y : x);
  }
  out.settings = b.settings.u > a.settings.u ? b.settings : a.settings;
  [out.vac, out.vacU] = b.vacU > a.vacU ? [b.vac, b.vacU] : [a.vac, a.vacU];
  for (const src of [a, b]) for (const [dev, days] of Object.entries(src.days)) {
    const t = out.days[dev] ??= {};
    for (const [day, n] of Object.entries(days)) t[day] = t[day] ? t[day].map((v, i) => Math.max(v, n[i])) : n;
  }
  return out;
}

/** One line per item, so GitHub stores small changes as small differences. */
export function encodeSave(save) {
  const head = { app: 'ishigame', v: SAVE_VERSION, epoch: save.epoch, base: save.base, vac: save.vac, vacU: save.vacU, settings: save.settings, days: save.days, fields: FIELDS };
  const ids = o => Object.keys(o).sort((x, y) => x - y);
  const items = ids(save.items).map(id => `"${id}":${JSON.stringify(FIELDS.map(f => save.items[id][f] ?? 0))}`).join(',\n');
  const notes = ids(save.notes).map(id => `"${id}":${JSON.stringify(save.notes[id])}`).join(',\n');
  return `${JSON.stringify(head).slice(0, -1)},\n"notes":{\n${notes}\n},\n"items":{\n${items}\n}}\n`;
}

export function decodeSave(text) {
  const raw = JSON.parse(text);
  if (raw.app !== 'ishigame') throw new Error('This isn’t an Ishigame save file.');
  if (raw.v > SAVE_VERSION) throw new Error('This save comes from a newer version of the app. Update this device first.');
  const save = { ...emptySave(), epoch: raw.epoch, base: raw.base, vac: raw.vac, vacU: raw.vacU, settings: raw.settings, days: raw.days, notes: raw.notes };
  for (const [id, row] of Object.entries(raw.items)) save.items[id] = Object.fromEntries(raw.fields.map((f, i) => [f, row[i]]));
  return save;
}
