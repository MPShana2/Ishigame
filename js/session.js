// One sitting of lessons, reviews or practice. Knows nothing about the screen.
// The whole session is plain data, so it survives the app being closed and undo is just "put it back".
import * as store from './store.js';
import { state } from './store.js';
import * as words from './words.js';
import * as srs from './srs.js';
import { canHear } from './media.js';

const POOL = 10; // how many items are in play at once, so meaning and reading come up close together

/**
 * The questions one item is asked: m its meaning, r its reading, and for the Vocabulary section
 * e the Japanese for an English meaning, and l the meaning of a word that's only heard.
 */
export function partsOf(subject, session) {
  if (subject.t === 'w') {
    const S = state.settings, on = session?.parts ?? [S.askMeaning && 'm', S.askRecall && 'e', S.askListening && 'l'];
    const out = on.filter(p => p && (p !== 'l' || !session?.muted && canHear(subject)));
    return out.length ? out : ['m'];
  }
  return subject.r.length && (subject.t === 'k' || subject.t === 'v') ? ['m', 'r'] : ['m'];
}

export class Session {
  constructor(data) { this.d = data; this.undoPoint = null; }

  static start(type, ids, section = 'kanji', parts) {
    const s = new Session({ type, section, queue: [...ids], active: [], done: [], total: ids.length, last: 0, q: null, ...(parts && { parts }) });
    s.advance();
    return s;
  }
  /** The saved session of this kind, minus anything dealt with elsewhere since. Null when nothing is left. */
  static tidy(type, section = 'kanji') {
    const saved = state[store.SLOTS[section][type]];
    if (!saved) return null;
    const d = structuredClone(saved), wanted = id => store.stillWanted(type, id);
    d.queue = d.queue.filter(wanted);
    d.active = d.active.filter(i => wanted(i.id));
    d.done = d.done.filter(i => store.find(i.id));
    d.total = d.done.length + d.queue.length + d.active.length;
    const at = d.q && d.active.find(i => i.id === d.q.id);
    if (!at || (at.left && !at.left.includes(d.q.part))) d.q = null; // already answered before leaving
    return d.queue.length + d.active.length ? d : null;
  }
  static resume(type, section) {
    const d = Session.tidy(type, section);
    if (!d) return null;
    const s = new Session(d);
    if (!d.q) s.advance();
    return s;
  }

  get type() { return this.d.type; }
  get section() { return this.d.section ?? 'kanji'; }
  get finished() { return !this.d.q; }
  find(id) { return store.find(id); }
  detail(id) { return state.words.has(id) ? words.detail(state.words.get(id)) : store.detail(id); }
  get subject() { return this.find(this.d.q.id); }
  get part() { return this.d.q.part; }
  get item() { return this.d.active.find(i => i.id === this.d.q.id); }
  get stats() {
    return { done: this.d.done.length, total: this.d.total, clean: this.d.done.filter(i => !i.wm && !i.wr).length };
  }

  /** Choose the next question. */
  advance() {
    const { d } = this, set = state.settings;
    while (d.active.length < POOL && d.queue.length) d.active.push({ id: d.queue.shift(), left: null, wm: 0, wr: 0 });
    for (const i of d.active) i.left ??= partsOf(this.find(i.id), d);
    if (!d.active.length) { d.q = null; return; }
    let item;
    if (set.backToBack) item = d.active.find(i => i.id === d.last && !d.lastWrong && i.left.length < partsOf(this.find(i.id), d).length);
    if (!item) {
      const others = d.active.filter(i => i.id !== d.last);
      const from = others.length ? others : d.active;
      item = from[Math.floor(Math.random() * from.length)];
    }
    let part = item.left[Math.floor(Math.random() * item.left.length)];
    if (item.left.includes('r') && item.left.length === 2 && set.partOrder !== 'mixed') part = set.partOrder === 'meaning' ? 'm' : 'r';
    d.q = { id: item.id, part };
  }

  snapshot() { return structuredClone(this.d); }
  persist() { if (this.type !== 'practice') return store.saveMeta(store.SLOTS[this.section][this.type], this.finished ? null : this.snapshot()); }

  /** Record an answer to the current question. Returns {finished, rec, before, levelUp, unlocked}. */
  async mark(ok) {
    const { d } = this, item = this.item, part = this.part;
    this.undoPoint = { d: this.snapshot(), ok, commit: null };
    d.last = item.id; d.lastWrong = !ok;
    if (!ok) { part === 'm' || part === 'l' ? item.wm++ : item.wr++; await this.persist(); return { finished: false }; }
    item.left = item.left.filter(p => p !== part);
    if (item.left.length) { await this.persist(); return { finished: false }; }
    const result = await this.complete(item);
    await this.persist();
    return result;
  }

  /** Every question on this item is answered, so move it on. */
  async complete(item) {
    const { d } = this, subject = this.find(item.id), parts = partsOf(subject, d);
    d.active = d.active.filter(i => i !== item);
    d.done.push({ id: item.id, wm: item.wm, wr: item.wr });
    const result = { finished: true };
    const t = store.now(), sys = store.sysOf(subject), rec = state.recs.get(item.id) ?? (subject.t === 'w' && d.type === 'lesson' ? srs.newRecord(t) : undefined);
    let next = null;
    if (d.type === 'lesson' && rec && !rec.st) next = srs.finishLesson(rec, t, sys);
    // Skip it if another device already did this review while the session was open.
    if (d.type === 'review' && rec && rec.s >= 1 && rec.s < 9 && rec.a <= t) next = srs.finishReview(rec, item.wm, item.wr, parts.includes('r') || parts.includes('e'), t, sys);
    if (next) {
      const change = await store.commit([[item.id, next]]);
      Object.assign(result, { before: rec, rec: next, ...change });
      const undo = this.undoPoint ?? {};
      undo.commit = { id: item.id, rec, unlocked: change.unlocked };
      const good = !item.wm && !item.wr ? 1 : 0;
      undo.day = d.type === 'lesson' ? [1, 0, 0] : [0, 1, good];
      await store.countDay(...undo.day);
    }
    return result;
  }

  /** No more listening questions in this session. A word with nothing else left to ask counts as answered. */
  async mute() {
    const { d } = this;
    d.muted = true; this.undoPoint = null;
    const finished = [];
    for (const i of d.active) { i.left = i.left.filter(p => p !== 'l'); if (!i.left.length) { if (partsOf(this.find(i.id), { ...d, muted: false }).length > 1) finished.push(i); else i.left = ['m']; } }
    for (const i of finished) await this.complete(i);
    this.advance();
    await this.persist();
  }

  get canUndo() { return !!this.undoPoint; }
  /** Take back the last answer. `how`: 'retry' asks it again now, 'later' puts it back in the pile. */
  async undo(how) {
    const u = this.undoPoint;
    if (!u) return;
    this.undoPoint = null;
    if (u.commit) { await store.rollback(u.commit.id, u.commit.rec, u.commit.unlocked); await store.countDay(...u.day.map(n => -n)); }
    this.d = u.d;
    if (how === 'later') { this.d.last = this.d.q.id; this.d.lastWrong = true; this.advance(); }
    await this.persist();
  }

  /** Move past an answered question. `keepUndo` when it moved on by itself, so a slip can still be taken back. */
  async next(keepUndo = false) { if (!keepUndo) this.undoPoint = null; this.advance(); await this.persist(); }

  /** Finish what's half done and drop the rest. */
  async wrapUp() {
    const { d } = this;
    d.queue = [];
    const keep = d.active.filter(i => i.wm || i.wr || i.left.length < partsOf(this.find(i.id), d).length || i.id === d.q?.id);
    d.active = keep;
    d.total = d.done.length + keep.length;
    d.wrapped = true;
    if (d.q && !keep.some(i => i.id === d.q.id)) this.advance();
    await this.persist();
  }
}
