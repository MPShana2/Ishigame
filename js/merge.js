// Combining progress from two devices. Pure functions, covered by the tests.
//
// A save is {v, epoch, base, items: {id: record}, notes: {id: note}, settings: {values, u}, vac, vacU, days: {device: {day: [lessons, reviews, right]}},
// log: {day: {step of the routine: [minutes, done, changed at]}}, marks: {task or test sentence in a course: [value, changed at]}}.
// Versions before 2.2 leave `log` out when they save, and those before 2.3 leave out `marks`, so a missing one never erases anything.

export const SAVE_VERSION = 1;
export const emptySave = () => ({ v: SAVE_VERSION, epoch: 0, base: 1, items: {}, notes: {}, settings: { values: {}, u: 0 }, vac: 0, vacU: 0, days: {}, log: {}, marks: {} });

const FIELDS = ['s', 'a', 'un', 'st', 'pa', 'bu', 'mc', 'mw', 'rc', 'rw', 'ms', 'rs', 'u', 'z'];
const tidy = v => (Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, tidy(v[k])])) : v);
const text = v => JSON.stringify(tidy(v));
/** True when b should win over a. A dead heat is settled the same way on every device, so they always end up agreeing. */
const newer = (a, b) => b.u > a.u || (b.u === a.u && text(b) > text(a));
const earliest = (a, b) => (a && b ? Math.min(a, b) : a || b);

/**
 * The newest change wins, except that a started item always beats one that hasn't been started.
 * `z` marks an undo: it holds the time of the answer that was taken back, so anything that answer caused is ignored.
 */
export function mergeRecord(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.z || b.z) {
    const undone = (x, y) => (y.z && y.z !== x.z && y.u >= x.u ? { ...x, pa: x.pa === y.z ? 0 : x.pa, bu: x.bu === y.z ? 0 : x.bu, st: x.st === y.z ? 0 : x.st } : x);
    [a, b] = [undone(a, b), undone(b, a)];
    if (!a.st && !b.st) return newer(a, b) ? b : a;
  }
  const startedA = a.st > 0, startedB = b.st > 0;
  let win = a, lose = b;
  if (startedA !== startedB) { if (startedB) [win, lose] = [b, a]; }
  else if (b.u > a.u || (b.u === a.u && (b.s > a.s || (b.s === a.s && newer(a, b))))) [win, lose] = [b, a];
  return {
    ...win,
    un: earliest(win.un, lose.un), st: earliest(win.st, lose.st), pa: earliest(win.pa, lose.pa),
    mc: Math.max(a.mc, b.mc), mw: Math.max(a.mw, b.mw), rc: Math.max(a.rc, b.rc), rw: Math.max(a.rw, b.rw),
  };
}

/** The latest change to each step of each day wins. Keeps about a year. */
export function mergeLog(a = {}, b = {}) {
  const out = {};
  for (const day of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().slice(-400)) {
    out[day] = { ...a[day] };
    for (const [step, e] of Object.entries(b[day] ?? {})) { const mine = out[day][step]; if (!mine || e[2] > mine[2] || (e[2] === mine[2] && text(e) > text(mine))) out[day][step] = e; }
  }
  return out;
}

/** The latest change to each tick in a course wins. */
export function mergeMarks(a = {}, b = {}) {
  const out = { ...a };
  for (const [id, m] of Object.entries(b)) { const mine = out[id]; if (!mine || m[1] > mine[1] || (m[1] === mine[1] && text(m) > text(mine))) out[id] = m; }
  return out;
}

export function mergeSaves(a, b) {
  const log = mergeLog(a.log, b.log), marks = mergeMarks(a.marks, b.marks);
  if (a.epoch !== b.epoch) return { ...structuredClone(a.epoch > b.epoch ? a : b), log, marks }; // someone started over, which doesn't undo time spent
  const out = emptySave();
  out.epoch = a.epoch;
  out.log = log; out.marks = marks;
  out.base = Math.max(a.base, b.base);
  for (const id of new Set([...Object.keys(a.items), ...Object.keys(b.items)])) out.items[id] = mergeRecord(a.items[id], b.items[id]);
  for (const id of new Set([...Object.keys(a.notes), ...Object.keys(b.notes)])) {
    const x = a.notes[id], y = b.notes[id];
    out.notes[id] = !x ? y : !y ? x : (newer(x, y) ? y : x);
  }
  const same = a.settings.u === b.settings.u;
  out.settings = (same ? text(b.settings.values) > text(a.settings.values) : b.settings.u > a.settings.u) ? b.settings : a.settings;
  [out.vac, out.vacU] = b.vacU > a.vacU || (b.vacU === a.vacU && b.vac > a.vac) ? [b.vac, b.vacU] : [a.vac, a.vacU];
  for (const src of [a, b]) for (const [dev, days] of Object.entries(src.days)) {
    const t = out.days[dev] ??= {};
    for (const [day, n] of Object.entries(days)) t[day] = t[day] ? t[day].map((v, i) => Math.max(v, n[i])) : n;
  }
  return out;
}

/** One line per item, so GitHub stores small changes as small differences. */
export function encodeSave(save) {
  const head = { app: 'ishigame', v: SAVE_VERSION, epoch: save.epoch, base: save.base, vac: save.vac, vacU: save.vacU, settings: save.settings, days: save.days, log: tidy(save.log), marks: tidy(save.marks), fields: FIELDS };
  const ids = o => Object.keys(o).sort((x, y) => x - y);
  const items = ids(save.items).map(id => `"${id}":${JSON.stringify(FIELDS.map(f => save.items[id][f] ?? 0))}`).join(',\n');
  const notes = ids(save.notes).map(id => `"${id}":${JSON.stringify(save.notes[id])}`).join(',\n');
  return `${JSON.stringify(head).slice(0, -1)},\n"notes":{\n${notes}\n},\n"items":{\n${items}\n}}\n`;
}

export function decodeSave(text) {
  const raw = JSON.parse(text);
  if (raw.app !== 'ishigame') throw new Error('This isn’t an Ishigame save file.');
  if (raw.v > SAVE_VERSION) throw new Error('This save comes from a newer version of the app. Update this device first.');
  const save = { ...emptySave(), epoch: raw.epoch, base: raw.base, vac: raw.vac, vacU: raw.vacU, settings: raw.settings, days: raw.days, log: raw.log ?? {}, marks: raw.marks ?? {}, notes: raw.notes };
  for (const [id, row] of Object.entries(raw.items)) save.items[id] = Object.fromEntries(raw.fields.map((f, i) => [f, row[i]]));
  return save;
}
