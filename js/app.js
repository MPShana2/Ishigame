import * as store from './store.js';
import { state } from './store.js';
import * as sync from './sync.js';
import { Session } from './session.js';
import { KeyboardTest } from './keytest.js';
import { h, icon, toast } from './ui.js';
import { homeView } from './views/home.js';
import { lessonsView } from './views/lessons.js';
import { quizView } from './views/quiz.js';
import { itemView } from './views/item.js';
import { browseView, levelView, stageView } from './views/browse.js';
import { practiceView } from './views/practice.js';
import { settingsView } from './views/settings.js';
import { setupView } from './views/setup.js';

const screen = document.getElementById('screen'), nav = document.getElementById('nav');
let cleanup = null, practice = null, installEvent = null, syncing = false, drawn = 0;

const TABS = [['home', 'Home', 'home'], ['browse', 'Browse', 'browse'], ['practice', 'Practice', 'practice'], ['settings', 'Settings', 'settings']];
const OWNER = { level: 'browse', stage: 'browse', item: 'browse', lessons: 'home' };
nav.append(...TABS.map(([key, label, ic]) => h('a', { href: `#/${key}`, 'data-tab': key }, icon(ic), h('span', label))));

const FONTS = { klee: ['"Klee"'], system: ['var(--jp-system)'], mincho: ['"Mincho"'], random: ['"Klee"', '"Mincho"', '"Brush"', 'var(--jp-system)'] };
function applyLook() {
  const l = state.local, root = document.documentElement;
  root.dataset.theme = l.theme;
  root.dataset.quiz = l.quizLook;
  root.style.setProperty('--scale', String(l.textSize / 100));
  root.style.setProperty('--kanji', `${FONTS[l.kanjiFont][0]}, var(--jp-system)`);
  const dark = l.theme === 'dark' || (l.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]').content = dark ? '#152220' : '#E3E9E4';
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
  const [name = '', arg] = path.split('/'), query = new URLSearchParams(qs);
  switch (name) {
    case 'reviews': {
      if (!Session.tidy('review')) {
        const ids = store.orderedReviews();
        if (!ids.length) { history.replaceState(null, '', '#/home'); return homeView(); }
        await Session.start('review', ids).persist();
      }
      history.replaceState(null, '', '#/quiz');
      return quiz('review');
    }
    case 'quiz': return quiz(arg ?? 'review');
    case 'lessons': return lessonsView(query);
    case 'item': return itemView(arg);
    case 'level': return levelView(arg);
    case 'stage': return stageView(arg);
    case 'browse': return browseView(query);
    case 'practice': return practiceView(query, startQuiz);
    case 'settings': return settingsView(installEvent && install);
    default: return homeView();
  }
}
function quiz(type) {
  const session = type === 'practice' ? practice : type === 'test' ? KeyboardTest.start() : Session.resume(type);
  practice = null;
  if (!session || session.finished) { history.replaceState(null, '', '#/home'); return homeView(); }
  document.body.classList.add('in-quiz');
  randomFont();
  const advance = session.next.bind(session);
  session.next = async keepUndo => { await advance(keepUndo); randomFont(); };
  return quizView(session, () => { location.hash = { practice: '#/practice', test: '#/settings' }[session.type] ?? '#/home'; });
}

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
  const view = await route();
  if (mine !== ticket) { view.cleanup?.(); return; }
  screen.replaceChildren(view.el ?? view);
  cleanup = view.cleanup ?? null;
  view.focus?.();
  const name = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'home';
  for (const a of nav.children) { const on = a.dataset.tab === (OWNER[name] ?? name); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); }
  drawn = Date.now();
  if (name !== 'browse') scrollTo(0, 0);
}
const onHome = () => ['', '#/', '#/home'].includes(location.hash) && state.content && state.head.epoch;
function badge() { const n = state.content ? store.dueReviews().length : 0; if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); }

/** Things that need a finished setup. */
function boot() {
  badge();
  if (!syncing) { syncing = true; sync.startSync(); }
  // Look at the plan now and then, so the levels shown stay the ones it covers.
  if (state.wk?.token && navigator.onLine && Date.now() - (state.wk.checkedAt ?? 0) > 7 * 864e5) {
    const before = store.granted();
    store.checkAccess().then(u => { if (u.granted !== before) { toast(u.granted < before ? `Your WaniKani plan now covers levels 1 to ${u.granted}. Your progress is kept.` : 'Your WaniKani plan covers more levels. Use “Refresh content” in Settings to get them.', { ms: 9000 }); if (onHome()) render(); } }, () => {});
  }
}

async function install() { installEvent?.prompt(); await installEvent?.userChoice; installEvent = null; render(); }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });

/** Redraw Home with new numbers, without moving the page or closing what's open. */
function refreshHome() {
  if (!ready || !onHome() || document.querySelector('dialog')) return;
  const y = scrollY, open = !!screen.querySelector('.forecast details[open]');
  screen.replaceChildren(homeView());
  const list = screen.querySelector('.forecast details');
  if (list) list.open = open;
  scrollTo(0, y);
  drawn = Date.now();
}

store.onChange(what => {
  if (what === 'local' || what === 'disk') applyLook();
  if (what !== 'local' && what !== 'settings') { badge(); refreshHome(); }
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
  applyLook();
  ready = true;
  await render();
  if (state.content && state.head.epoch) boot();
} catch (e) {
  console.error(e);
  screen.replaceChildren(h('main.page', h('h1', 'Ishigame couldn’t open its storage'), h('p', 'This can happen in a private window or when the device is nearly full. Open it in a normal window, free some space, then reload.'), h('button', { onclick: () => location.reload() }, 'Reload')));
}
