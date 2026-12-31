import * as store from '../store.js';
import { state } from '../store.js';
import { section } from '../sections.js';
import * as words from '../words.js';
import { partsOf } from '../session.js';
import { checkMeaning, checkReading, checkRecall } from '../answers.js';
import { STAGE_NAMES } from '../srs.js';
import { h, squares, icon, TYPE_CLASS, toast, meanings, showReading, mainMeaning, sheet, plural } from '../ui.js';
import { itemInfo } from './item.js';
import { playWord } from '../media.js';

const wana = () => globalThis.wanakana;
const ASK = { r: { m: 'Radical name' }, k: { m: 'Kanji meaning', r: 'Kanji reading' }, v: { m: 'Word meaning', r: 'Word reading' }, n: { m: 'Word meaning' }, w: { m: 'What does it mean?', e: 'Type it in Japanese', l: 'What does it mean?' } };
const inKana = part => part === 'r' || part === 'e';
const keepFocus = e => e.preventDefault(); // tapping a button shouldn't close the phone keyboard

const synonymsOf = s => state.notes.get(s.id)?.syn ?? [];
/** For a word written with a single kanji, that kanji. */
const sameKanji = s => (s.t === 'v' && [...s.c].length === 1 ? s.cs.map(id => state.subjects.get(id)).find(k => k?.c === s.c) : null);

export function quizView(session, leave) {
  const root = h('main.quiz');
  const input = h('input.answer-box', { type: 'text', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-label': 'Your answer' });
  const go = h('button.go', { type: 'submit', onmousedown: keepFocus });
  const form = h('form.answer-row', { onsubmit: e => { e.preventDefault(); submit(); } }, input, go);
  const testing = session.type === 'test', hint = h('p.type-this', { hidden: !testing });
  const prompt = h('div.prompt'), ask = h('div.ask'), message = h('div.message', { 'aria-live': 'assertive' }), tools = h('div.tools'), info = h('div.after');
  const count = h('span.count'), bar = h('i'), wrap = h('button.link', { type: 'button', onmousedown: keepFocus, onclick: wrapUp }, 'Wrap up');
  root.append(h('header.quiz-top', h('button.round', { type: 'button', 'aria-label': 'Leave', onclick: leave }, icon('close')), count, wrap), h('div.track', bar), prompt, ask, hint, form, message, tools, info);
  if (testing) session.watch(input);

  let phase = 'ask', busy = false, bound = false, detail = null, timer = 0, lockedValue = '', nextAt = 0, hold = 0, gone = false;

  const ankiFor = part => !testing && (inKana(part) ? state.settings.ankiReading : state.settings.ankiMeaning);

  function bind(on) {
    if (on === bound) return;
    on ? wana().bind(input, { IMEMode: true }) : wana().unbind(input);
    bound = on;
  }

  async function draw() {
    clearTimeout(timer); clearTimeout(hold);
    nextAt = 0; go.disabled = false;
    if (session.finished) return finish();
    const s = session.subject, part = session.part, { done, total } = session.stats;
    phase = 'ask'; detail = null;
    root.className = `quiz ${TYPE_CLASS[s.t]} part-${part}`;
    count.textContent = `${done} of ${total}`;
    bar.style.inlineSize = `${total ? 100 * done / total : 0}%`;
    wrap.hidden = session.type !== 'review' || session.d.wrapped || !session.d.queue.length;
    prompt.replaceChildren(part === 'e' ? english(s) : part === 'l' ? h('button.listen', { type: 'button', 'aria-label': 'Play it again', onmousedown: keepFocus, onclick: () => hear() }, icon('sound')) : squares(s));
    ask.textContent = ASK[s.t][part] ?? '';
    message.replaceChildren(); info.replaceChildren(); tools.replaceChildren();
    const anki = ankiFor(part);
    form.hidden = anki;
    if (testing) hint.replaceChildren('Type ', h('b', s.type));
    if (anki) return drawAnki();
    bind(inKana(part));
    input.value = ''; input.className = 'answer-box';
    input.lang = inKana(part) ? 'ja' : 'en';
    input.placeholder = inKana(part) ? 'こたえ' : 'Your answer';
    setGo('Check');
    if (state.settings.dontKnow) tools.append(tool('Don’t know', () => settle(false, {})));
    if (part === 'l') tools.append(cantListen());
    if (session.canUndo) tools.append(undoLast());
    input.focus({ preventScroll: true });
    const id = s.id;
    session.detail(id).then(d => { if (session.finished || session.d.q.id !== id || session.part !== part) return; detail = d; if (part === 'l' && phase === 'ask' && !gone) hear(); });
  }
  /** An English meaning to turn into Japanese: the first sense large, then what narrows it down. */
  const english = s => h('div.english', h('p.gloss', s.senses[0].split('; ').slice(0, 3).join(', ')), s.senses[1] && h('p', s.senses.slice(1, 3).map(x => x.split('; ')[0]).join('; ')), h('p.quiet', words.kinds(s).join(', ')));
  const hear = () => playWord(session.subject, detail, session.subject.r[0][0]);
  const cantListen = () => tool('Can’t listen now', async () => { await session.mute(); toast('No more listening questions in this session.'); draw(); });
  const setGo = text => { go.setAttribute('aria-label', text); go.replaceChildren(icon(text === 'Check' ? 'check' : 'next')); };
  const tool = (label, onclick, cls = '') => h(`button.tool${cls}`, { type: 'button', onmousedown: keepFocus, onclick }, label);

  const undoLast = () => tool('Undo last', async () => { await session.undo('retry'); draw(); });

  async function drawAnki() {
    detail = await session.detail(session.subject.id);
    if (phase !== 'ask' || gone) return;
    if (session.part === 'l') hear();
    tools.replaceChildren(tool('Show answer', reveal, '.wide'), ...(session.part === 'l' ? [cantListen()] : []), ...(session.canUndo ? [undoLast()] : []));
    tools.firstChild.focus();
  }
  function reveal() {
    phase = 'reveal';
    const s = session.subject;
    if (s.t === 'w' && session.part !== 'm') prompt.replaceChildren(squares(s));
    info.replaceChildren(itemInfo(s, detail, { only: session.part, edit: false }));
    if (inKana(session.part)) autoplay();
    tools.replaceChildren(tool('I was wrong', () => settle(false, {}), '.bad'), tool('I was right', () => settle(true, {}), '.good'));
    tools.lastChild.focus();
  }

  function submit() {
    if (busy) return;
    if (phase === 'answered') return advance();
    const s = session.subject, part = session.part;
    // Some phone keyboards swap in curly quotes, long dashes or full-width letters.
    if (inKana(part)) input.value = wana().toKana(input.value.trim().normalize('NFKC').replace(/[‘’`´]/g, "'").replace(/[‐-―−]/g, '-'));
    const text = input.value;
    let v = part === 'e' ? checkRecall(s, text, state.settings) : part === 'r' ? checkReading(s, text, state.settings, sameKanji(s)) : checkMeaning(s.t === 'w' ? words.forAnswers(s) : s, synonymsOf(s), text, state.settings, t => wana().toKana(t));
    if (s.t === 'w' && !v.ok && !v.retry) { const why = words.fairMistake(s, part, text, state.settings); if (why) v = { ok: false, retry: true, why }; }
    if (testing) session.checked(text, v.retry ? `shake (${v.why})` : v.ok ? (v.near ? 'accepted as a near miss' : 'right') : 'wrong');
    if (v.retry && testing && s.typo) hint.replaceChildren('That’s your “shake” setting working. Now type ', h('b', 'mountain'));
    if (v.retry) return shake(v.why);
    settle(v.ok, v);
  }
  function shake(why) {
    message.replaceChildren(why ? h('p', why) : '');
    form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
    if (state.local.haptics) navigator.vibrate?.([30, 40, 30]);
    input.focus({ preventScroll: true });
  }

  async function settle(ok, verdict) {
    if (busy) return;
    busy = true;
    const s = session.subject, part = session.part, set = state.settings, anki = ankiFor(part);
    phase = 'answered'; lockedValue = input.value;
    const result = await session.mark(ok);
    detail ??= await session.detail(s.id);
    if (s.t === 'w' && part !== 'm') prompt.replaceChildren(squares(s)); // it was hidden until now
    busy = false;
    if (gone) return;
    input.className = `answer-box ${ok ? 'good' : 'bad'}`;
    setGo('Next');
    if (state.local.haptics) navigator.vibrate?.(ok ? 25 : 160);

    // Say it in words too, so the result never depends on telling red from green.
    const verdictLine = h(`p.verdict.${ok ? 'good' : 'bad'}`, icon(ok ? 'check' : 'close'), h('span', ok ? 'Correct' : 'Not quite'));
    const lines = [verdictLine];
    if (!ok && !anki && verdict.slip) lines.push(h('p', 'Watch the kana size: ', h('b', { lang: 'ja' }, verdict.slip[0]), ' and ', h('b', { lang: 'ja' }, verdict.slip[1]), ' aren’t the same. It’s ', h('b', { lang: 'ja' }, verdict.matched), '.'));
    if (!ok && verdict.near) lines.push(h('p', 'Very close. The answer is spelled ', h('b', verdict.matched), '.'));
    const showNote = ok && verdict.near && set.close !== 'silent';
    if (showNote) lines.push(h('p.close-note', 'A bit off. The closest answer is ', h('b', verdict.matched), '.'));
    if (ok && set.showAlternatives && !anki && verdict.matched) {
      const all = part === 'm' || part === 'l' ? meanings(s).slice(0, s.t === 'w' ? 4 : undefined) : s.r.filter(r => r[2]).map(showReading);
      const rest = all.filter(x => x !== verdict.matched && x.toLowerCase() !== input.value.trim().toLowerCase());
      if (rest.length) lines.push(h('p.quiet', 'Also: ', h('span', { lang: inKana(part) ? 'ja' : 'en' }, rest.join(', '))));
    }
    if (part === 'l' && ok && s.c !== s.r[0][0]) lines.push(h('p.quiet', { lang: 'ja' }, s.r[0][0]));
    if (result.rec && set.showStageChange) {
      const up = result.rec.s > result.before.s;
      verdictLine.append(h(`span.stage-change.${up ? 'up' : 'down'}`, `${up ? 'Up' : result.rec.s === result.before.s ? 'Stays' : 'Down'} ${result.rec.s === result.before.s ? 'at' : 'to'} ${STAGE_NAMES[result.rec.s]}`));
    }
    message.replaceChildren(...lines);
    if (result.levelUp) toast(`Level ${result.levelUp}. New lessons are ready.`, { kind: 'big', ms: 6000 });

    const buttons = [];
    if (!ok && set.btnIgnore) buttons.push(tool('Count as correct', async () => { await session.undo('retry'); await settle(true, {}); }));
    if (set.btnRetry && !anki) buttons.push(tool(ok ? 'Undo' : 'Try again', async () => { await session.undo('retry'); draw(); }));
    if (!ok && set.btnLater) buttons.push(tool('Ask me later', async () => { await session.undo('later'); draw(); }));
    const showNow = !anki && (set.showInfo === 'always' || (set.showInfo === 'wrong' && !ok));
    const details = () => { info.replaceChildren(itemInfo(s, detail, { only: pendingOther(s) || testing ? part : null, edit: !testing })); if (pendingOther(s)) info.append(h('button.link', { type: 'button', onclick: () => info.replaceChildren(itemInfo(s, detail)) }, 'Show everything')); };
    if (showNow) details();
    else if (!anki) buttons.push(tool('Details', e => { details(); e.currentTarget.remove(); }));
    if (anki) buttons.push(tool('Next', advance, '.wide'));
    tools.replaceChildren(...buttons);
    if (ok && part === 'r' && !anki) autoplay();
    if (ok && s.t === 'n' && !anki) autoplay();
    if (s.t === 'w' && !anki && part !== 'l' && !(part === 'm' && pendingOther(s, 'e'))) autoplay();

    nextAt = !ok && set.wrongDelay ? Date.now() + set.wrongDelay * 1000 : 0;
    go.disabled = !!nextAt;
    if (nextAt) hold = setTimeout(() => { go.disabled = false; }, set.wrongDelay * 1000);
    const paused = showNote && set.close === 'note-pause';
    if (anki) return advance(true);
    if (ok && set.autoAdvance && !paused) timer = setTimeout(() => {
      if (lines.length > 1) toast(lines.slice(1).map(l => l.textContent).join(' '), { ms: 4000 });
      advance(true);
    }, 500);
    else input.focus({ preventScroll: true });
  }
  /** True while another question about this item, or the one given, is still to come. */
  const pendingOther = (s, which) => session.type !== 'practice' && !testing && session.d.active.some(i => i.id === s.id && i.left.some(p => p !== session.part && (!which || p === which)));

  function autoplay() {
    const s = session.subject;
    if (state.local.autoplay && (s.t === 'w' || (s.t === 'v' || s.t === 'n') && detail?.au.length)) playWord(s, detail, s.r.find(r => r[2])?.[0], true);
  }
  async function advance(keepUndo = false) {
    if (busy || phase !== 'answered' || Date.now() < nextAt) return;
    busy = true; clearTimeout(timer);
    await session.next(keepUndo === true);
    busy = false;
    draw();
  }
  async function wrapUp() {
    if (busy) return;
    const answered = phase === 'answered';
    await session.wrapUp();
    toast('Wrapping up: just the items you’ve started.');
    wrap.hidden = true;
    if (!answered) draw(); else count.textContent = `${session.stats.done} of ${session.stats.total}`;
  }

  // The box stays focused after an answer so the keyboard stays open, but its text is frozen.
  input.addEventListener('beforeinput', e => { if (phase === 'answered' && e.cancelable && e.inputType !== 'insertLineBreak') e.preventDefault(); });
  input.addEventListener('input', () => { if (phase === 'answered') input.value = lockedValue; else if (message.firstChild) message.replaceChildren(); });
  root.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || ['TEXTAREA', 'SELECT'].includes(e.target.tagName) || (e.target.tagName === 'INPUT' && e.target !== input)) return;
    if (phase !== 'answered') return;
    const press = text => { const b = [...tools.children].find(b => text.includes(b.textContent)); if (b) { e.preventDefault(); b.click(); } };
    if (e.key === 'f' || e.key === 'F') press(['Details']);
    else if (e.key === 'i' || e.key === 'I') press(['Count as correct']);
    else if (e.key === 'u' || e.key === 'U' || e.key === 'Backspace') press(['Undo', 'Try again']);
    else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); const s = session.finished ? null : session.subject; if (s && (s.t === 'w' || detail?.au.length)) playWord(s, detail, s.r.find(r => r[2])?.[0]); }
  });

  function finish() {
    bind(false);
    if (testing) return finishTest();
    const { done, clean } = session.stats, wrong = session.d.done.filter(i => i.wm || i.wr).map(i => store.find(i.id)), right = session.d.done.filter(i => !i.wm && !i.wr).map(i => store.find(i.id));
    const key = session.section, sheetOf = list => sheet(list, { sub: true, words: key === 'words' });
    const more = session.type === 'lesson' ? section(key).lessons().length : session.type === 'review' ? store.dueReviews(key).length : 0;
    root.replaceWith(h('main.page.summary',
      h('h1', session.type === 'lesson' ? `${plural(done, 'item')} learned` : done ? `${clean} of ${done} right first time` : 'Nothing answered'),
      session.type === 'lesson' ? h('p', 'They’ll come back as reviews in a few hours.') : more ? h('p', `${plural(more, 'review')} left. Rest your eyes on something far away for a moment first.`) : session.type === 'review' && done ? h('p', 'That’s all of them for now.') : '',
      h('div.actions', more ? h('a.button', { href: session.type === 'lesson' ? `#/lessons/${key}` : `#/reviews/${key}` }, session.type === 'lesson' ? (key === 'words' ? `Next new words (${more} left today)` : `Next lessons (${more} waiting)`) : `Next ${Math.min(more, state.settings.reviewSet || more)}`) : '', h(`a.button${more ? '.plain' : ''}`, { href: session.type === 'practice' ? '#/practice' : '#/home' }, session.type === 'practice' ? 'Back to practice' : more && session.type === 'review' ? 'Stop here' : 'Home')),
      wrong.length ? [h('h2', 'Missed'), sheetOf(wrong)] : '', session.type !== 'lesson' && right.length ? [h('h2', 'Right first time'), sheetOf(right)] : session.type === 'lesson' ? sheetOf([...right, ...wrong]) : ''));
    document.body.classList.remove('in-quiz');
    scrollTo(0, 0);
  }

  function finishTest() {
    const rows = session.results, good = rows.filter(r => r.ok).length;
    const copy = async () => { try { await navigator.clipboard.writeText(session.report); toast('Report copied'); } catch { toast('Couldn’t copy. Press and hold the report below to select it.', { ms: 6000 }); } };
    root.replaceWith(h('main.page.summary',
      h('h1', good === rows.length ? 'Your keyboard works' : `${good} of ${rows.length} came out right first time`),
      h('p', good === rows.length ? 'Every kind of typing came out as it should.' : 'If a slip was yours, run it again. If the app changed what you typed, copy the report and pass it on.'),
      h('div.actions', h('button', { type: 'button', onclick: copy }, 'Copy report'), h('a.button.plain', { href: `#/quiz/test?${Date.now()}` }, 'Run it again'), h('a.button.plain', { href: '#/settings' }, 'Back to settings')),
      h('table.test-results', h('thead', h('tr', h('th', 'Testing'), h('th', 'Wanted'), h('th', 'You got'), h('th', h('span.hidden', 'Result')))),
        h('tbody', rows.map(r => h(`tr${r.ok ? '' : '.off'}`, h('td', r.tests), h('td', { lang: r.part === 'r' ? 'ja' : 'en' }, r.want), h('td', { lang: r.part === 'r' ? 'ja' : 'en' }, r.got || '–'), h('td', h('span', { role: 'img', 'aria-label': r.ok ? 'Right' : 'Not right' }, icon(r.ok ? 'check' : 'close'))))))),
      h('details', h('summary', 'What your keyboard sent'), h('p.quiet', 'Only the keys from this test, your browser version and screen size. Nothing from your account.'), h('pre', session.report))));
    document.body.classList.remove('in-quiz');
    scrollTo(0, 0);
  }

  draw();
  return { el: root, focus: () => input.focus({ preventScroll: true }), cleanup: () => { gone = true; clearTimeout(timer); bind(false); } };
}
