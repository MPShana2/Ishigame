// One sitting of lessons, reviews or practice. Knows nothing about the screen.
// The whole session is plain data, so it survives the app being closed and undo is just "put it back".
import * as store from './store.js';
import { state } from './store.js';
import * as srs from './srs.js';

const POOL = 10; // how many items are in play at once, so meaning and reading come up close together

export function partsOf(subject) { return subject.r.length && (subject.t === 'k' || subject.t === 'v') ? ['m', 'r'] : ['m']; }

export class Session {
  constructor(data) { this.d = data; this.undoPoint = null; }

  static start(type, ids) {
    const s = new Session({ type, queue: [...ids], active: [], done: [], total: ids.length, last: 0, q: null });
    s.advance();
    return s;
  }
  static resume() {
    const d = state.session;
    if (!d) return null;
    const known = id => state.subjects.has(id);
    d.queue = d.queue.filter(known); d.active = d.active.filter(i => known(i.id));
    if (d.q && !d.active.some(i => i.id === d.q.id)) d.q = null;
    const s = new Session(d);
    if (!d.q) s.advance();
    return s.finished ? (store.saveMeta('session', null), null) : s;
  }

  get type() { return this.d.type; }
  get finished() { return !this.d.q; }
  get subject() { return state.subjects.get(this.d.q.id); }
  get part() { return this.d.q.part; }
  get item() { return this.d.active.find(i => i.id === this.d.q.id); }
  get stats() {
    const seen = [...this.d.done, ...this.d.active.filter(i => i.wm || i.wr)];
    return { done: this.d.done.length, total: this.d.total, clean: this.d.done.filter(i => !i.wm && !i.wr).length, wrongItems: seen.filter(i => i.wm || i.wr).length };
  }

  /** Choose the next question. */
  advance() {
    const { d } = this, set = state.settings;
    while (d.active.length < POOL && d.queue.length) d.active.push({ id: d.queue.shift(), left: null, wm: 0, wr: 0 });
    for (const i of d.active) i.left ??= partsOf(state.subjects.get(i.id));
    if (!d.active.length) { d.q = null; return; }
    let item;
    if (set.backToBack) item = d.active.find(i => i.id === d.last && i.left.length === 1 && !d.lastWrong && partsOf(state.subjects.get(i.id)).length === 2);
    if (!item) {
      const others = d.active.filter(i => i.id !== d.last);
      const from = others.length ? others : d.active;
      item = from[Math.floor(Math.random() * from.length)];
    }
    let part = item.left[Math.floor(Math.random() * item.left.length)];
    if (item.left.length === 2 && set.partOrder !== 'mixed') part = set.partOrder === 'meaning' ? 'm' : 'r';
    d.q = { id: item.id, part };
  }

  snapshot() { return structuredClone(this.d); }
  persist() { if (this.type !== 'practice') return store.saveMeta('session', this.finished ? null : this.snapshot()); }

  /** Record an answer to the current question. Returns {finished, rec, before, levelUp, unlocked}. */
  async mark(ok) {
    const { d } = this, item = this.item, subject = this.subject, part = this.part;
    this.undoPoint = { d: this.snapshot(), ok, commit: null };
    d.last = item.id; d.lastWrong = !ok;
    if (!ok) { part === 'm' ? item.wm++ : item.wr++; await this.persist(); return { finished: false }; }
    item.left = item.left.filter(p => p !== part);
    if (item.left.length) { await this.persist(); return { finished: false }; }

    d.active = d.active.filter(i => i !== item);
    d.done.push({ id: item.id, wm: item.wm, wr: item.wr });
    const result = { finished: true };
    const rec = state.recs.get(item.id), t = store.now(), sys = store.sysOf(subject);
    let next = null;
    if (d.type === 'lesson' && rec && !rec.st) next = srs.finishLesson(rec, t, sys);
    // Skip it if another device already did this review while the session was open.
    if (d.type === 'review' && rec && rec.s >= 1 && rec.s < 9 && rec.a <= t) next = srs.finishReview(rec, item.wm, item.wr, partsOf(subject).length === 2, t, sys);
    if (next) {
      const change = await store.commit([[item.id, next]]);
      Object.assign(result, { before: rec, rec: next, ...change });
      this.undoPoint.commit = { id: item.id, rec, unlocked: change.unlocked };
      const good = !item.wm && !item.wr ? 1 : 0;
      this.undoPoint.day = d.type === 'lesson' ? [1, 0, 0] : [0, 1, good];
      await store.countDay(...this.undoPoint.day);
    }
    await this.persist();
    return result;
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

  /** Move past an answered question. */
  async next() { this.undoPoint = null; this.advance(); await this.persist(); }

  /** Finish what's half done and drop the rest. */
  async wrapUp() {
    const { d } = this;
    d.queue = [];
    const keep = d.active.filter(i => i.wm || i.wr || i.left.length < partsOf(state.subjects.get(i.id)).length || i.id === d.q?.id);
    d.active = keep;
    d.total = d.done.length + keep.length;
    d.wrapped = true;
    if (d.q && !keep.some(i => i.id === d.q.id)) this.advance();
    await this.persist();
  }
}
