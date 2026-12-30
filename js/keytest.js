// A practice run for the keyboard: made-up questions on the real quiz screen, each telling you what to type.
// Nothing here touches your lessons, reviews or progress.
import { Session } from './session.js';
import { VERSION } from './ui.js';
import { toHira } from './answers.js';

const word = (c, kana, type, tests) => ({ c, r: [[kana, 1, 1, '']], m: [['Test', 1, 1]], part: 'r', type, tests });
const meaning = (c, text, type, tests) => ({ c, r: [], m: [[text, 1, 1]], part: 'm', type, tests });
const QUESTIONS = [
  word('入', 'にゅう', 'nyuu', 'small kana'),
  word('本', 'ほん', 'hon', 'n at the end'),
  word('学校', 'がっこう', 'gakkou', 'double letters'),
  word('神社', 'じんじゃ', 'jinja', 'n before a consonant'),
  word('禁煙', 'きんえん', 'kinnen', 'n before a vowel'),
  word('今日は', 'こんにちは', 'konnnichiha', 'three n’s in a row'),
  word('ビール', 'びーる', 'bi-ru', 'the long dash'),
  word('食べる', 'たべる', 'taberu', 'kana in the word'),
  meaning('大', 'Big', 'big', 'plain English'),
  { ...meaning('山', 'Mountain', 'mountian, with the mistake', 'a typo left alone'), typo: 'mountian' },
].map((q, i) => ({ id: -1 - i, t: 'v', l: 1, x: [], cs: [], us: [], vs: [], y: 1, ...q }));
const byId = new Map(QUESTIONS.map(q => [q.id, q]));

export class KeyboardTest extends Session {
  static start() {
    const s = new KeyboardTest({ type: 'test', queue: QUESTIONS.map(q => q.id), active: [], done: [], total: QUESTIONS.length, last: 0, q: null });
    s.typed = new Map(); // question -> what was in the box the first time it was checked
    s.log = [];
    s.advance();
    return s;
  }
  find(id) { return byId.get(id); }
  async detail(id) { return { id, mm: '', mh: '', rm: '', rh: '', ex: [], pos: [], au: [], url: '' }; }
  persist() { }
  /** In order, with missed ones coming round again at the end. */
  advance() {
    const { d } = this;
    for (const id of d.queue.splice(0)) d.active.push({ id, left: [byId.get(id).part], wm: 0, wr: 0 });
    if (d.lastWrong) { const i = d.active.findIndex(x => x.id === d.last); if (i >= 0) d.active.push(...d.active.splice(i, 1)); d.lastWrong = false; }
    d.q = d.active.length ? { id: d.active[0].id, part: d.active[0].left[0] } : null;
  }

  /** The typo question is done once it's been answered, whatever your typo setting makes of it. */
  async mark(ok) {
    const { typo } = this.subject, id = this.d.q.id, result = await super.mark(ok);
    if (typo && !ok) { this.d.active = this.d.active.filter(i => i.id !== id); this.d.done.push({ id, wm: 1, wr: 0 }); this.d.lastWrong = false; }
    return result;
  }

  note(text) { const at = this.log.at(-1); if (at?.id === this.d.q?.id) at.events.push(text); else if (this.d.q) this.log.push({ id: this.d.q.id, events: [text] }); }
  /** Listen to everything the keyboard does to the box. */
  watch(input) {
    const show = v => JSON.stringify(v ?? null);
    input.addEventListener('keydown', e => this.note(`key ${e.key}${e.keyCode === 229 ? ' (229)' : ''}`));
    for (const n of ['compositionstart', 'compositionend']) input.addEventListener(n, e => this.note(`${n.replace('composition', 'compose-')} ${show(e.data)}`));
    input.addEventListener('input', e => { const raw = input.value; setTimeout(() => this.note(`${e.inputType || 'input'} ${show(e.data)} box ${show(raw)}${raw === input.value ? '' : ` -> ${show(input.value)}`}`)); }, true);
  }
  checked(text, result) { this.note(`checked ${JSON.stringify(text)}: ${result}`); if (!this.typed.has(this.d.q.id)) this.typed.set(this.d.q.id, text); }

  /** Judged on what reached the box, not on whether the answer was accepted. */
  get results() {
    return QUESTIONS.map(q => {
      const want = q.typo ?? (q.part === 'r' ? q.r[0][0] : q.m[0][0]), got = this.typed.get(q.id) ?? '';
      return { ...q, want, got, ok: toHira(got.trim().toLowerCase()) === want.toLowerCase() };
    });
  }
  get report() {
    const lines = [`Ishigame ${VERSION} keyboard test`, navigator.userAgent, `languages ${navigator.languages.join(', ')}; window ${innerWidth}x${innerHeight}; touch ${navigator.maxTouchPoints}`, ''];
    for (const r of this.results) lines.push(`${r.ok ? 'ok   ' : 'CHECK'} ${r.c} wanted ${r.want}, got ${r.got || '(nothing)'}`);
    lines.push('');
    for (const { id, events } of this.log) lines.push(`${byId.get(id).c} (${byId.get(id).type})`, ...events.slice(-40).map(e => `  ${e}`));
    return lines.join('\n');
  }
}
