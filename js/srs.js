// The review schedule. Pure functions only, so the tests can run them outside a browser.
// Rules follow WaniKani's published ones: knowledge.wanikani.com/wanikani/srs-stages

export const HOUR = 3600;
export const STAGE_NAMES = ['Lesson', 'Apprentice 1', 'Apprentice 2', 'Apprentice 3', 'Apprentice 4', 'Guru 1', 'Guru 2', 'Master', 'Enlightened', 'Burned'];
export const GROUPS = [
  { key: 'apprentice', name: 'Apprentice', stages: [1, 2, 3, 4] },
  { key: 'guru', name: 'Guru', stages: [5, 6] },
  { key: 'master', name: 'Master', stages: [7] },
  { key: 'enlightened', name: 'Enlightened', stages: [8] },
  { key: 'burned', name: 'Burned', stages: [9] },
];

// Seconds until the next review for each stage. Replaced by WaniKani's own values on download.
export const DEFAULT_SYSTEMS = {
  1: { name: 'Default', pass: 5, burn: 9, iv: [0, 14400, 28800, 82800, 169200, 601200, 1206000, 2588400, 10364400, 0] },
  2: { name: 'Accelerated', pass: 5, burn: 9, iv: [0, 7200, 14400, 28800, 82800, 601200, 1206000, 2588400, 10364400, 0] },
};

/** Progress for one item. Times are unix seconds, 0 means "not yet". */
export function newRecord(now) {
  return { s: 0, a: 0, un: now, st: 0, pa: 0, bu: 0, mc: 0, mw: 0, rc: 0, rw: 0, ms: 0, rs: 0, u: now, z: 0 };
}

/** Stage after a review with `wrong` incorrect answers in total. */
export function nextStage(stage, wrong, sys = DEFAULT_SYSTEMS[1]) {
  if (wrong <= 0) return Math.min(stage + 1, sys.burn);
  const factor = stage >= sys.pass ? 2 : 1;
  return Math.max(1, stage - Math.ceil(wrong / 2) * factor);
}

/** Reviews open on the hour, as on WaniKani. */
export function availableAt(stage, now, sys = DEFAULT_SYSTEMS[1]) {
  if (stage < 1 || stage >= sys.burn) return 0;
  return Math.floor((now + sys.iv[stage]) / HOUR) * HOUR;
}

/** A change is always dated after the one before it, even when two devices' clocks disagree a little. */
export const after = (rec, now) => Math.max(now, (rec?.u ?? 0) + 1);

export function finishLesson(rec, now, sys) {
  const u = after(rec, now);
  return { ...rec, s: 1, st: rec.st || u, a: availableAt(1, now, sys), u };
}

export function finishReview(rec, wrongMeaning, wrongReading, hasReading, now, sys = DEFAULT_SYSTEMS[1]) {
  const s = nextStage(rec.s, wrongMeaning + wrongReading, sys);
  const u = after(rec, now), out = { ...rec, s, a: availableAt(s, now, sys), u };
  out.mc += 1; out.mw += wrongMeaning; out.ms = wrongMeaning ? 1 : rec.ms + 1;
  if (hasReading) { out.rc += 1; out.rw += wrongReading; out.rs = wrongReading ? 1 : rec.rs + 1; }
  if (s >= sys.pass && !out.pa) out.pa = u;
  if (s >= sys.burn) out.bu = u;
  return out;
}

/** Put an item at a chosen stage by hand (burn, bring back, fix a mistake). */
export function setStage(rec, stage, now, sys = DEFAULT_SYSTEMS[1]) {
  const u = after(rec, now), out = { ...rec, s: stage, a: availableAt(stage, now, sys), u };
  if (stage > 0 && !out.st) out.st = u;
  if (stage >= sys.pass && !out.pa) out.pa = u;
  out.bu = stage >= sys.burn ? u : 0;
  return out;
}

export const kanjiNeeded = total => Math.ceil(total * 0.9);

/**
 * Current level: start at `base` and move up while 90% of the level's kanji have ever reached Guru.
 * @param byLevel Map level -> {k: [kanji subjects]}
 */
export function computeLevel(base, maxLevel, byLevel, recs) {
  let level = Math.max(1, base);
  while (level < maxLevel) {
    const kanji = byLevel.get(level)?.k ?? [];
    if (!kanji.length) break;
    const passed = kanji.reduce((n, s) => n + (recs.get(s.id)?.pa ? 1 : 0), 0);
    if (passed < kanjiNeeded(kanji.length)) break;
    level++;
  }
  return level;
}

/** Items that should become available as lessons but aren't yet. */
export function findUnlocks(subjects, recs, level) {
  const out = [];
  for (const s of subjects.values()) {
    if (s.l > level || recs.has(s.id)) continue;
    if ((s.cs ?? []).every(id => !subjects.has(id) || recs.get(id)?.pa)) out.push(s.id);
  }
  return out;
}
