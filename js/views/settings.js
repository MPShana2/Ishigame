import * as store from '../store.js';
import { state } from '../store.js';
import * as sync from '../sync.js';
import { CLOSE_ACTIONS } from '../answers.js';
import { decodeSave, encodeSave } from '../merge.js';
import { makeCode } from '../code.js';
import { githubForm } from './setup.js';
import { saveSounds, uploadSounds } from '../sounds.js';
import { SECTIONS } from '../sections.js';
import { courses } from '../course.js';
import { canSpeak, say } from '../media.js';
import { recordings, keepAll, allKept } from '../recordings.js';
import { credit } from './books.js';
import { sentence } from '../furigana.js';
import { h, dialog, toast, plural, dateText, clock, VERSION } from '../ui.js';

const toggle = (get, set) => (key, label, hint) => h('label.tick', h('input', { type: 'checkbox', checked: !!get()[key], onchange: e => set(key, e.target.checked) }), h('span', label, hint && h('span.quiet', hint)));
const choice = (get, set) => (key, label, options, hint) => h('label.field', label, h('select', { onchange: e => { const v = options.find(o => String(o[0]) === e.target.value)[0]; set(key, v); } }, options.map(([v, t]) => h('option', { value: String(v), selected: get()[key] === v }, t))), hint && h('span.quiet', hint));
const T = toggle(() => state.settings, store.setSetting), C = choice(() => state.settings, store.setSetting);
const LT = toggle(() => state.local, store.setLocal), LC = choice(() => state.local, store.setLocal);
const group = (title, ...kids) => h('details.group', { name: 'settings' }, h('summary', title), h('div', kids));

function saveFile(name, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Two separate histories can't be blended, so ask which one to keep. */
async function whichProgress({ hasSave, epoch, started }) {
  if (!hasSave || epoch === state.head.epoch) return true;
  const mine = [...state.recs.values()].filter(r => r.st).length;
  const r = await dialog('This repo already has progress', h('p', `The repo has ${plural(started, 'started item')} and this device has ${mine.toLocaleString()}. They come from separate starts, so only one can be kept.`), [['', 'Cancel', '.plain'], ['mine', 'Keep this device’s', '.plain'], ['repo', 'Use the repo’s']]);
  if (!r) return false;
  saveFile(`ishigame-before-sync-${store.today()}.json`, encodeSave(store.exportSave()));
  if (r === 'repo') await store.forgetProgress(); else await store.claimProgress(epoch);
  return true;
}

function syncGroup() {
  const box = h('div');
  const draw = () => {
    if (!state.gh) return box.replaceChildren(h('p', 'Progress is only on this device. Connect a private GitHub repo to share it between your phone, tablet and PC.'), githubForm(async () => { await sync.syncNow(); toast(sync.status.kind === 'ok' ? 'Connected and synced' : sync.status.message); draw(); }, whichProgress));
    const line = h('p');
    const say = () => { line.textContent = sync.status.kind === 'ok' ? `Last synced at ${clock(sync.status.at / 1000)}.` : sync.status.kind === 'busy' ? 'Syncing…' : sync.status.message || 'Waiting to sync.'; };
    say(); const off = sync.onStatus(() => (line.isConnected ? say() : off()));
    box.replaceChildren(h('p', 'Syncing with ', h('b', `${state.gh.owner}/${state.gh.repo}`), '.'), line,
      h('div.actions', h('button', { type: 'button', onclick: () => sync.syncNow() }, 'Sync now'), h('button.plain', { type: 'button', onclick: async () => { await store.saveMeta('gh', null); await sync.syncNow(); draw(); } }, 'Disconnect')));
  };
  draw();
  return box;
}

async function addDevice() {
  const code = makeCode(), box = h('div.qr');
  try {
    if (!globalThis.qrcode) await new Promise((ok, no) => document.head.append(h('script', { src: 'vendor/qrcode.js', onload: ok, onerror: no })));
    const qr = globalThis.qrcode(0, 'M'); qr.addData(code); qr.make();
    box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true }); // library output, no outside text in it
  } catch { box.remove(); }
  const r = await dialog('Add another device', h('div', h('p', 'Open Ishigame on the other device and paste this code at the first step. To move it to a phone, scan the square with the phone’s camera and copy the text.'), box,
    h('p.warn', 'This code contains your GitHub token. Don’t share it or post a picture of it.')), [['', 'Done', '.plain'], ['copy', 'Copy code']]);
  if (r === 'copy') { await navigator.clipboard.writeText(code); toast('Setup code copied'); }
}

function audioGroup() {
  const top = Math.min(state.topLevel, store.granted());
  const num = (v, l) => h('input', { type: 'number', min: '1', max: String(top), value: String(v), 'aria-label': l, inputmode: 'numeric' });
  const from = num(state.level, 'From level'), to = num(Math.min(top, state.level + 2), 'To level');
  /** A button that turns into Stop while its job runs, with a line of progress under it. */
  const job = (label, work) => {
    const line = h('p.quiet', { 'aria-live': 'polite' }), b = h('button', { type: 'button' }, label);
    let on = false, stop = false;
    b.onclick = async () => {
      if (on) { stop = true; line.textContent = 'Stopping…'; return; }
      on = true; stop = false; b.textContent = 'Stop'; line.textContent = 'Looking at what’s saved…';
      try { line.textContent = await work(text => { if (!stop) line.textContent = text; return !stop; }); }
      catch (x) { line.textContent = x.message; }
      on = false; b.textContent = label;
    };
    return [b, line];
  };
  const [save, saveLine] = job('Save sound', async say => {
    const r = await saveSounds(Number(from.value), Number(to.value), (n, t, bytes) => say(`${n.toLocaleString()} of ${t.toLocaleString()} recordings, ${(bytes / 1e6).toFixed(1)} MB`));
    return r.total ? `${plural(r.done, 'recording')} saved.${r.missing ? ` ${r.missing.toLocaleString()} more aren’t in your repo.` : ''}` : 'Already saved.';
  });
  const [upload, uploadLine] = job('Upload sounds to repo', async say => {
    const r = await uploadSounds((n, t, level) => say(`Level ${level}. ${n} of ${plural(t, 'level')} done…`));
    if (!r.total) return 'No recordings are saved on this device yet.';
    if (r.stopped) return `Stopped with ${r.done} of ${plural(r.total, 'level')} done. Press the button again to carry on.`;
    return `${r.uploaded ? 'Finished.' : 'Nothing new to upload.'} Your repo has all ${plural(r.have, 'recording')} from this device${r.have < r.known ? `, out of ${r.known.toLocaleString()} in your lessons` : ''}.`;
  });
  return [LT('autoplay', 'Play words automatically', 'After a correct reading, and in lessons.'), LC('voice', 'Voice', [['random', 'Mix them'], ['f', 'Female'], ['m', 'Male']]),
    LT('keepAudio', 'Keep recordings I’ve heard', 'So they also play offline. The first word you play from a level brings that whole level from your repo.'),
    h('fieldset', h('legend', 'Save sound for offline use'), h('div.range', h('span', 'Levels'), from, h('span', 'to'), to, save), saveLine),
    h('fieldset', h('legend', 'Upload sounds to the private repo'),
      h('p.quiet', 'Puts the recordings saved on this device in your repo, one zip for each level, so your other devices can use them. Keep this open while it runs. You can stop and carry on later.'),
      h('div.actions', upload), uploadLine)];
}

async function refresh(e) {
  const b = e.currentTarget, text = b.textContent;
  b.disabled = true;
  try { await sync.loadContent(); toast('Content reloaded from your private repo'); }
  catch (x) { toast(x.message, { ms: 7000 }); }
  b.disabled = false; b.textContent = text;
}

async function remind(on, e) {
  const box = e.target;
  if (!on) { const reg = await navigator.serviceWorker?.ready; await reg?.periodicSync?.unregister('due-reviews'); return store.setLocal('remind', false); }
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.periodicSync) throw new Error('This browser can’t do reminders. Install the app with Chrome or Edge first.');
    if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them in the browser’s site settings.');
    await reg.periodicSync.register('due-reviews', { minInterval: 4 * 3600 * 1000 });
    store.setLocal('remind', true);
  } catch (x) { box.checked = false; toast(x.name === 'NotAllowedError' ? 'Install the app to your home screen first, then turn this on.' : x.message, { ms: 7000 }); }
}

async function restart() {
  const level = h('input', { type: 'number', min: '1', max: String(Math.min(state.topLevel, store.granted())), value: '1', inputmode: 'numeric' });
  const levels = h('label.field', { hidden: true }, 'Start at level', level, h('span.quiet', 'Lower levels are marked as already known.'));
  const which = h('select', { required: true, onchange: () => { levels.hidden = which.value !== 'kanji'; } }, h('option', { value: '' }, 'Choose one'), SECTIONS.map(s => h('option', { value: s.key }, s.name)));
  const ok = await dialog('Start over?', h('div', h('p', 'This replaces that section’s progress on every synced device. Your notes, synonyms, settings and the other sections stay. Sync your other devices first, so nothing they’ve done is lost.'), h('label.field', 'Section', which), levels), [['', 'Cancel', '.plain'], ['ok', 'Start over', '.danger']]);
  if (ok === 'ok' && which.value) { saveFile(`ishigame-before-restart-${store.today()}.json`, encodeSave(store.exportSave())); await store.startFresh(Math.max(1, Number(level.value) || 1), which.value); toast('Started over. A backup of your old progress was downloaded.', { ms: 7000 }); location.hash = '#/home'; }
}
async function restore(e) {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const save = decodeSave(await file.text());
    const ok = await dialog('Restore this backup?', h('p', `It has ${plural(Object.values(save.items).filter(i => i.st).length, 'started item')}. It replaces your progress on every synced device.`), [['', 'Cancel', '.plain'], ['ok', 'Restore', '.danger']]);
    if (ok !== 'ok') return;
    save.epoch = Math.max(store.now(), state.head.epoch + 1);
    await store.absorb(save); sync.schedule(1000);
    toast('Backup restored'); location.hash = '#/home';
  } catch (x) { toast(x instanceof SyntaxError ? 'That file isn’t an Ishigame backup.' : x.message, { ms: 6000 }); }
}

/** Where the words' recordings come from, and a way to have them all without a connection. */
function recordingsPart() {
  const r = recordings(), line = h('p.quiet', { 'aria-live': 'polite' }), b = h('button.plain', { type: 'button', onclick: async () => {
    b.disabled = true;
    try { await keepAll((n, of) => { line.textContent = `Saving part ${n + 1} of ${of}…`; }); b.remove(); line.textContent = 'All of them are on this device.'; }
    catch (e) { line.textContent = e.kind === 'offline' ? 'The connection was lost. What’s done is kept, so you can carry on later.' : e.message; b.disabled = false; }
  } }, 'Save them all on this device');
  allKept().then(yes => { if (yes) { b.remove(); line.textContent = 'All of them are on this device.'; } });
  return h('fieldset', h('legend', 'Recordings'), h('p', `${r.packs.reduce((n, p) => n + p.ids.length, 0).toLocaleString()} words are said by a person. This device’s voice says the rest.`), h('div.actions', b), line, credit(r));
}

/** What the Vocabulary section teaches, and how it asks. */
function wordsGroup() {
  const heard = h('p.quiet', canSpeak() ? '' : recordings() ? 'This device has no Japanese voice yet, so only words with a recording are asked by ear here. Add one in its text-to-speech settings, then reopen Ishigame.' : 'This device has no Japanese voice yet, so listening questions are skipped here. Add one in its text-to-speech settings, then reopen Ishigame.');
  const from = C('wordLevel', 'Start JLPT words at', [5, 4, 3, 2, 1].map(n => [n, `N${n}`]), 'Easier levels are left out.');
  const sync_ = () => { from.hidden = state.settings.wordOrder !== 'jlpt'; };
  const order = C('wordOrder', 'Which words, in what order', [['common', 'Most common first (10,000 words)'], ['jlpt', 'JLPT, N5 to N1']], 'You can switch any time. Words you’ve started keep their reviews.');
  order.addEventListener('change', () => queueMicrotask(sync_)); sync_();
  const el = group('Vocabulary',
    C('wordsPerDay', 'New words a day', [[5, '5'], [10, '10'], [15, '15'], [20, '20'], [30, '30'], [50, '50'], [0, 'No limit']], 'Ten a day settles at around 80 to 100 reviews a day.'), order, from,
    C('wordFilter', 'Only teach', [['all', 'Every word'], ['readable', 'Words whose kanji I’ve passed'], ['kana', 'Words with no kanji']], 'Goes by your progress in the kanji section.'),
    T('wordSkip', 'Leave out words the kanji section teaches'),
    courses().length > 0 && T('wordLessons', 'Start with words from my lessons', 'The main words of each lesson, up to the one you’re on.'),
    h('fieldset', h('legend', 'How to ask'), T('askMeaning', 'Japanese to English', 'See the word, type its meaning.'), T('askRecall', 'English to Japanese', 'See the meaning, type the word.'), T('askListening', 'Listening', 'Hear the word, type its meaning.'),
      h('p.quiet', 'Each review asks every kind that’s on, and a word moves up once all of them are right.')),
    h('div.actions', h('button.plain', { type: 'button', onclick: () => { if (!say('これは日本語の音声です。')) toast('This device has no Japanese voice.'); } }, 'Test the Japanese voice')), heard, recordings() && recordingsPart());
  return el;
}

/** How example sentences show the readings of their kanji, with a sentence to try it on. */
function furiganaGroup() {
  const sample = h('div.sample');
  const from = C('furiganaFrom', 'A kanji counts as studied', [['started', 'After its lesson'], ['passed', 'When it reaches Guru']], 'Goes by your progress in the kanji section.');
  const learned = T('furiganaWords', 'Leave readings off words I’ve learned too', 'For example 学校, once you’ve learned it as a word, even if you haven’t studied 校.');
  const draw = () => {
    from.hidden = learned.hidden = state.settings.furigana !== 'new';
    sample.replaceChildren(sentence('{私|わたし#s3nq}は{毎|まい;日|にち#wohc}{学|がっ;校|こう#pv4a}で{日|に;本|ほん;語|ご#ve1e}を{勉|べん;強|きょう#wf6m}する。'));
  };
  const el = group('Furigana', C('furigana', 'Show readings above kanji', [['new', 'Only on kanji I haven’t studied'], ['always', 'On every kanji'], ['tap', 'Only when I tap a sentence'], ['never', 'Never']], 'In example sentences. Tapping a sentence shows or hides its readings, unless this is set to Never.'), from, learned, h('div', h('p.quiet', 'With your settings and progress:'), sample));
  el.addEventListener('change', () => queueMicrotask(draw)); draw();
  return el;
}

export function settingsView(install, open) {
  const vocabulary = wordsGroup();
  if (open === 'words') { vocabulary.open = true; setTimeout(() => vocabulary.scrollIntoView({ block: 'start' })); }
  return h('main.page.settings', h('h1', 'Settings'),
    install && h('section.install', h('p', 'Install Ishigame so it opens like any other app and works offline.'), h('button', { type: 'button', onclick: install }, 'Install app')),
    group('Kanji',
      C('lessonOrder', 'Lesson order', [['level-type', 'By level, then radicals, kanji, words'], ['type-level', 'Radicals and kanji before words'], ['newest-first', 'Newest level first'], ['shuffle', 'Shuffled']]),
      T('levelFirst', 'Put reviews that help me level up first'), C('partOrder', 'Which comes first', [['mixed', 'Either'], ['meaning', 'Meaning'], ['reading', 'Reading']])),
    vocabulary,
    group('Typos and near misses',
      C('close', 'When a meaning is nearly right', CLOSE_ACTIONS, 'Short answers must be exact. Longer ones allow a few slips: one letter in 4 or 5, two in 6 or 7, and more from there.'),
      C('smallKana', 'When small kana are mixed up', [['wrong', 'Mark it wrong and explain'], ['shake', 'Shake and let me try again']], 'For example にゆう instead of にゅう.'),
      T('softSingle', 'Be gentle with single-kanji words', 'Shake instead of failing when you give another real reading of that kanji.'),
      T('onInKatakana', 'Require on’yomi in katakana', 'Hold Shift, or type capitals, for katakana.'),
      h('p.quiet', 'A reading typed for a meaning, a real reading that isn’t the one wanted, or a missing word ending always shakes and never counts against you.')),
    group('Test your keyboard',
      h('p', 'Ten dummy questions on the real quiz screen. Each one tells you what to type, so you can check kana, small letters and typos on this device.'),
      h('p.quiet', 'It uses your own typo settings and never touches your lessons, reviews or progress.'), h('a.button', { href: `#/quiz/test?${Date.now()}` }, 'Start the test')),
    group('After an answer',
      T('btnIgnore', 'Show “Count as correct” after a mistake'), T('btnRetry', 'Show “Undo” and “Try again”'), T('btnLater', 'Show “Ask me later” after a mistake'), T('dontKnow', 'Show “Don’t know”'),
      T('autoAdvance', 'Move on by itself after a right answer'), C('showInfo', 'Open the details', [['wrong', 'After a mistake'], ['always', 'After every answer'], ['never', 'Only when I ask']]),
      T('showAlternatives', 'Show other accepted answers'), T('showStageChange', 'Show when an item changes stage'),
      C('wrongDelay', 'Pause after a mistake', [[0, 'None'], [1, '1 second'], [2, '2 seconds'], [3, '3 seconds'], [5, '5 seconds']], 'Stops you skipping past it by accident.'), LT('haptics', 'Vibrate on answers'),
      h('p.quiet', 'With a keyboard: Enter moves on, F opens the details, U undoes, I counts a mistake as correct and P plays the word.')),
    group('Lessons and reviews',
      C('lessonBatch', 'Lessons at a time', [3, 4, 5, 6, 8, 10, 15, 20].map(n => [n, String(n)])),
      C('reviewSet', 'Reviews in a set', [[10, '10'], [15, '15'], [25, '25'], [50, '50'], [100, '100'], [0, 'All of them at once']], 'A short set has an end in sight, with a natural place to rest.'), C('reviewOrder', 'Review order', [['shuffle', 'Shuffled'], ['level', 'Lowest level or most common first'], ['stage', 'Lowest stage first'], ['type', 'Radicals, kanji, words'], ['oldest', 'Longest waiting first']]),
      T('backToBack', 'Ask an item’s questions back to back'),
      h('fieldset', h('legend', 'Flashcard mode'), h('p.quiet', 'See the answer and mark yourself, with no typing.'), T('ankiMeaning', 'For meanings'), T('ankiReading', 'For readings'))),
    furiganaGroup(),
    group('Item details', T('showMnemonics', 'Show mnemonics'), T('hideTranslations', 'Hide sentence translations until tapped'), T('showPitch', 'Show pitch accent'), T('onInKatakanaDisplay', 'Show on’yomi in katakana')),
    group('Sound', audioGroup()),
    group('Look', LC('theme', 'Theme', [['auto', 'Match the device'], ['light', 'Light'], ['dark', 'Dark']]), LC('quizLook', 'Question background', [['calm', 'Calm'], ['colour', 'Full colour']], 'Calm keeps the item’s colour to one band, which is easier on the eyes over a long session.'), LC('kanjiFont', 'Kanji style', [['klee', 'Textbook'], ['system', 'This device’s own'], ['mincho', 'Printed'], ['random', 'A different one each question']]), LC('textSize', 'Text size', [[90, 'Small'], [100, 'Normal'], [112, 'Large'], [125, 'Very large']])),
    group('Sync between devices', syncGroup(), h('hr'), h('button', { type: 'button', onclick: addDevice }, 'Add another device')),
    group('Kanji content',
      h('p', `${state.subjects.size.toLocaleString()} items${state.content?.at ? `, loaded ${dateText(state.content.at / 1000)}` : ''}. Levels 1 to ${store.granted()}.`),
      h('p.quiet', 'The lessons are frozen in your private repo, and sound is saved on this device. Nothing is fetched from anywhere else.'), h('button', { type: 'button', onclick: refresh }, 'Reload from private repo')),
    group('Breaks and reminders',
      state.head.vac ? h('button', { type: 'button', onclick: async () => { await store.setVacation(false); location.hash = '#/home'; } }, 'End break') : h('div', h('p', 'Going away? A break pauses every review timer until you’re back.'), h('button', { type: 'button', onclick: async () => { await store.setVacation(true); location.hash = '#/home'; } }, 'Start a break')),
      h('label.tick', h('input', { type: 'checkbox', checked: state.local.remind, onchange: e => remind(e.target.checked, e) }), h('span', 'Remind me when reviews are waiting', h('span.quiet', 'The browser decides when it can check, often only once or twice a day.')))),
    group('Backup and reset',
      h('div.actions', h('button', { type: 'button', onclick: () => saveFile(`ishigame-${store.today()}.json`, encodeSave(store.exportSave())) }, 'Download a backup'), h('label.button.plain', 'Restore a backup', h('input.hidden', { type: 'file', accept: '.json,application/json', onchange: restore }))),
      h('hr'), h('div.actions', h('button.danger', { type: 'button', onclick: restart }, 'Start over'), h('button.danger', { type: 'button', onclick: async () => { if (await dialog('Remove everything from this device?', h('p', state.gh ? 'Your progress stays in your GitHub repo.' : 'You aren’t syncing, so download a backup first if you want to keep your progress.'), [['', 'Cancel', '.plain'], ['ok', 'Remove', '.danger']]) === 'ok') { await store.eraseDevice(); location.replace('./'); } } }, 'Remove from this device'))),
    group('About and credits',
      h('p', `Version ${VERSION}, with ${state.words.size.toLocaleString()} words`), state.update && h('button', { type: 'button', onclick: state.update }, 'Update to the new version'),
      h('p', 'Lessons and recordings are a private snapshot, saved for personal study. Ishigame is a standalone app.'),
      h('p', 'Typo rules and many of the options follow Smouldering Durtles (github.com/jerryhcooke/smouldering_durtles), based on Flaming Durtles by Ernst Jan Plugge (Apache License 2.0).'),
      h('p', 'Stroke order: KanjiVG by Ulrich Apel (CC BY-SA 3.0). Pitch accent: Kanjium by mifunetoshiro (CC BY-SA 4.0). Kanji data: KANJIDIC by EDRDG. Words: JMdict by EDRDG (CC BY-SA 4.0), JLPT lists by Jonathan Waller (CC BY), word frequency from wordfreq by Robyn Speer (CC BY-SA 4.0), example sentences and their word index from Tatoeba (CC BY 2.0 FR), readings split by JmdictFurigana (CC BY-SA 4.0). Kana typing: bundled kana library. Fonts: Klee One, Shippori Mincho, Yuji Syuku and Alegreya Sans (SIL Open Font License).')));
}
