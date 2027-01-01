import * as store from './store.js';
import { state } from './store.js';
import * as sync from './sync.js';
import { Session } from './session.js';
import { KeyboardTest } from './keytest.js';
import { h, icon, toast } from './ui.js';
import * as words from './words.js';
import { SECTIONS } from './sections.js';
import { homeView } from './views/home.js';
import { todayView, routineView } from './views/today.js';
import { courseView } from './views/course.js';
import { booksView } from './views/books.js';
import { bookView } from './views/reader.js';
import { courses } from './course.js';
import { kanjiView } from './views/kanji.js';
import { wordsView, listView } from './views/words.js';
import { lessonsView, wordLessonsView } from './views/lessons.js';
import { quizView } from './views/quiz.js';
import { itemView } from './views/item.js';
import { browseView, levelView, stageView } from './views/browse.js';
import { practiceView } from './views/practice.js';
import { settingsView } from './views/settings.js';
import { setupView } from './views/setup.js';

const screen = document.getElementById('screen'), nav = document.getElementById('nav');
let cleanup = null, practice = null, installEvent = null, syncing = false, drawn = 0;

/** Each section's page, by the key it has in sections.js. */
const PAGES = { kanji: kanjiView, words: wordsView };
const TABS = [['home', 'Home', 'home'], ['today', 'Today', 'today'], ...SECTIONS.map(s => [s.key, s.name, null, s.mark]), ['course', 'Lessons', null, '課'], ['browse', 'Browse', 'browse'], ['practice', 'Practice', 'practice'], ['settings', 'Settings', 'settings']];
const OWNER = { level: 'browse', stage: 'browse', item: 'browse', list: 'browse', lessons: 'home', books: 'course' };
// A phone hasn't room for every tab, so kanji and vocabulary are reached from Home there.
nav.append(...TABS.map(([key, label, ic, mark]) => h(`a${PAGES[key] ? '.section-tab' : ''}`, { href: `#/${key}`, 'data-tab': key }, mark ? h('span.mark', { lang: 'ja', 'aria-hidden': 'true' }, mark) : icon(ic), h('span', label))));

const FONTS = { klee: ['"Klee"'], system: ['var(--jp-system)'], mincho: ['"Mincho"'], random: ['"Klee"', '"Mincho"', '"Brush"', 'var(--jp-system)'] };
function applyLook() {
  const l = state.local, root = document.documentElement;
  root.dataset.theme = l.theme;
  root.dataset.quiz = l.quizLook;
  root.style.setProperty('--scale', String(l.textSize / 100));
  root.style.setProperty('--kanji', `${FONTS[l.kanjiFont][0]}, var(--jp-system)`);
  try { localStorage.setItem('ishigame-look', JSON.stringify([l.theme, l.textSize])); } catch { /* private window: early.js does without */ }
  const dark = l.theme === 'dark' || (l.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]').content = dark ? '#17231F' : '#E3E9E4';
  // Fetch the extra lettering now, so it's there later without a connection.
  for (const f of FONTS[l.kanjiFont]) if (f.startsWith('"')) document.fonts.load(`20px ${f}`, '石').catch(() => {});
}
function randomFont() {
  if (state.local.kanjiFont !== 'random') return;
  const f = FONTS.random[Math.floor(Math.random() * FONTS.random.length)];
  document.documentElement.style.setProperty('--quiz-kanji', `${f}, var(--jp-system)`);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook);

function startQuiz(session) { practice = session; if (location.hash === '#/quiz/practice') render(); else location.hash = '#/quiz/practice'; }

async function route() {
  const [path, qs = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [name = '', arg, in_] = path.split('/'), query = new URLSearchParams(qs);
  switch (name) {
    case 'today': return arg === 'edit' ? routineView() : todayView(arg);
    case 'course': return courseView(path.split('/').slice(1));
    case 'books': return arg ? bookView(arg) : booksView(query);
    case 'reviews': {
      const key = PAGES[arg] ? arg : 'kanji';
      if (!Session.tidy('review', key)) {
        const ids = store.orderedReviews(key);
        if (!ids.length) { history.replaceState(null, '', '#/home'); return homeView(); }
        await Session.start('review', ids, key).persist();
      }
      history.replaceState(null, '', `#/quiz/review/${key}`);
      return quiz('review', key);
    }
    case 'quiz': return quiz(arg ?? 'review', PAGES[in_] ? in_ : 'kanji');
    case 'lessons': return arg === 'words' ? wordLessonsView(query) : lessonsView(query);
    case 'list': return listView(arg);
    case 'item': return itemView(arg);
    case 'level': return levelView(arg);
    case 'stage': return stageView(arg, PAGES[in_] ? in_ : 'kanji');
    case 'browse': return browseView(query);
    case 'practice': return practiceView(query, startQuiz);
    case 'settings': return settingsView(installEvent && install, query.get('open'));
    default: return (PAGES[name] ?? homeView)();
  }
}
function quiz(type, key) {
  const session = type === 'practice' ? practice : type === 'test' ? KeyboardTest.start() : Session.resume(type, key);
  practice = null;
  if (!session || session.finished) { history.replaceState(null, '', '#/home'); return homeView(); }
  document.body.classList.add('in-quiz');
  randomFont();
  const advance = session.next.bind(session);
  session.next = async keepUndo => { await advance(keepUndo); randomFont(); };
  return quizView(session, () => { location.hash = { practice: '#/practice', test: '#/settings' }[session.type] ?? '#/home'; });
}

/** There's a Lessons tab once there are lessons. */
const lessonsTab = () => { nav.querySelector('[data-tab=course]').hidden = !courses().length; };

let ticket = 0, ready = false;
async function render() {
  if (!ready) return; // storage hasn't been read yet
  const mine = ++ticket;
  document.body.classList.remove('in-quiz');
  cleanup?.(); cleanup = null;
  if (!state.content || !state.head.epoch) {
    nav.hidden = true;
    screen.replaceChildren(setupView(missing => { nav.hidden = false; location.hash = '#/home'; render(); boot(); if (missing) toast(`${missing} radical pictures didn’t download. “Refresh content” in Settings tries again.`, { ms: 8000 }); }));
    return;
  }
  nav.hidden = false;
  lessonsTab();
  const view = await route();
  if (mine !== ticket) { view.cleanup?.(); return; }
  screen.replaceChildren(view.el ?? view);
  cleanup = view.cleanup ?? null;
  view.focus?.();
  const name = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'home';
  nav.dataset.section = PAGES[name] ? 'yes' : ''; // so Home lights up where the section has no tab of its own
  for (const a of nav.children) { const on = a.dataset.tab === (OWNER[name] ?? name); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); }
  drawn = Date.now();
  if (name !== 'browse') scrollTo(0, view.at ?? 0);
}
/** Home, Today or a section's page: the ones that keep themselves up to date. */
const onToday = () => location.hash === '#/today';
const livePage = () => (!state.content || !state.head.epoch ? null : ['', '#/', '#/home'].includes(location.hash) ? homeView : onToday() ? todayView : /^#\/course(\/[\w-]+){0,2}$/.test(location.hash) ? () => { const v = courseView(location.hash.split('/').slice(2)); return v.el ?? v; } : PAGES[location.hash.slice(2)]);
/** Is something being typed on the page? Redrawing would throw it away. */
const typing = () => [...screen.querySelectorAll('input:not([type=checkbox], [type=radio])')].some(i => i === document.activeElement || i.value !== i.defaultValue);
function badge() { const n = state.content ? store.dueReviews().length : 0; if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); }

/** Things that need a finished setup. */
function boot() {
  badge();
  if (!syncing) { syncing = true; sync.startSync(); }
}

async function install() { installEvent?.prompt(); await installEvent?.userChoice; installEvent = null; render(); }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });

/** Redraw Home with new numbers, without moving the page or closing what's open. */
function refreshHome() {
  const page = ready && livePage();
  if (!page || document.querySelector('dialog, .player') || typing()) return;
  const y = scrollY, at = document.activeElement?.id, lists = () => [...screen.querySelectorAll('details')], open = lists().map(d => d.open);
  screen.replaceChildren(page());
  lists().forEach((d, i) => { d.open = !!open[i]; });
  if (at) document.getElementById(at)?.focus({ preventScroll: true });
  scrollTo(0, y);
  drawn = Date.now();
}

store.onChange(what => {
  if (what === 'local' || what === 'disk') applyLook();
  if (what === 'content' || what === 'disk') { words.withLessons(); lessonsTab(); }
  if (what === 'log') return; // the Today page has already shown it
  if (what === 'settings' ? onToday() : what !== 'local') { badge(); refreshHome(); }
});
setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - drawn > 55000) refreshHome(); badge(); }, 60000);
let looked = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  refreshHome();
  // An app left open for days still hears about new versions.
  if (Date.now() - looked > 36e5) { looked = Date.now(); navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {}); }
});
addEventListener('hashchange', render);

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const offer = w => { if (w && had) { state.update = () => w.postMessage('activate'); toast('A new version is ready.', { ms: 0, action: ['Reload', state.update] }); } };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
}

try {
  await store.load();
  await words.load().catch(e => console.error(e)); // the kanji section works without it
  applyLook();
  ready = true;
  await render();
  if (state.content && state.head.epoch) boot();
} catch (e) {
  console.error(e);
  screen.replaceChildren(h('main.page', h('h1', 'Ishigame couldn’t open its storage'), h('p', 'This can happen in a private window or when the device is nearly full. Open it in a normal window, free some space, then reload.'), h('button', { onclick: () => location.reload() }, 'Reload')));
}
