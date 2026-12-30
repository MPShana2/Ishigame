import * as store from '../store.js';
import { state } from '../store.js';
import * as wk from '../wk.js';
import * as sync from '../sync.js';
import { readCode } from '../code.js';
import { h, plural } from '../ui.js';

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

/** "owner/repo" or a GitHub address. */
export function parseRepo(text) {
  const m = /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(text.trim());
  return m && { owner: m[1], repo: m[2] };
}

/** The GitHub form, shared by first-time setup and Settings. */
export function githubForm(onDone, onFound) {
  const buttonText = 'Connect GitHub';
  const repo = h('input', { type: 'text', name: 'repo', placeholder: 'your-name/ishigame-progress', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true });
  const token = h('input', { type: 'text', name: 'ghtoken', placeholder: 'github_pat_…', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true });
  const err = h('p.error', { role: 'alert' }), button = h('button', { type: 'submit' }, buttonText);
  return h('form.form', { onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const where = parseRepo(repo.value);
    if (!where) { err.textContent = 'Write the repo as your-name/repo-name.'; return; }
    button.disabled = true; button.textContent = 'Checking…';
    const gh = { ...where, token: token.value.trim() };
    try { const found = await sync.testConnection(gh); if (await onFound?.(found) === false) return; await store.saveMeta('gh', gh); await onDone(found.hasSave); }
    catch (x) { err.textContent = x.message; }
    finally { button.disabled = false; button.textContent = buttonText; }
  } },
  h('ol.steps-list',
    h('li', link('https://github.com/new?name=ishigame-progress&visibility=private', 'Create a private repo'), '. Keep it set to Private and leave everything else alone.'),
    h('li', link('https://github.com/settings/personal-access-tokens/new?name=Ishigame&description=Progress+sync&expires_in=366&contents=write', 'Create a token'), '. Choose “Only select repositories”, pick that repo, and give “Contents” read and write access.')),
  h('label.field', 'Repo', repo), h('label.field', 'Token', token), err, button);
}

export function setupView(done) {
  const root = h('main.page.setup');
  const show = (...kids) => { root.replaceChildren(h('p.wordmark', h('span', { lang: 'ja', 'aria-hidden': 'true' }, '石亀'), 'Ishigame'), ...kids.flat().filter(Boolean)); scrollTo(0, 0); };

  function tokenStep(problem) {
    const input = h('input', { type: 'text', name: 'token', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true, placeholder: 'Token or setup code' });
    const err = h('p.error', { role: 'alert' }, problem ?? ''), button = h('button', { type: 'submit' }, 'Continue');
    show(h('h1', 'Your WaniKani levels, on your own schedule'),
      h('p', 'Ishigame downloads the lessons your WaniKani plan covers, keeps them on this device and runs reviews by itself, online or off.'),
      h('form.form', { onsubmit: async e => {
        e.preventDefault(); err.textContent = ''; button.disabled = true; button.textContent = 'Checking…';
        const code = readCode(input.value), token = code?.wk ?? input.value.trim();
        try {
          const user = await wk.fetchUser(token);
          await store.saveMeta('wk', { token, ...user });
          if (code?.gh) { await sync.testConnection(code.gh); await store.saveMeta('gh', code.gh); await sync.syncNow(); if (sync.status.kind !== 'ok') throw new Error(sync.status.message); return next(); }
          return syncStep();
        } catch (x) { err.textContent = x.message; button.disabled = false; button.textContent = 'Continue'; }
      } },
      h('label.field', 'WaniKani token', input, h('span.quiet', link('https://www.wanikani.com/settings/personal_access_tokens', 'Make a token on WaniKani'), '. The default read-only kind is right: leave the permission boxes unticked.')),
      h('p.quiet', 'Already set up on another device? Open Settings there, choose “Add another device” and paste its setup code here instead.'), err, button));
  }

  function syncStep() {
    show(h('h1', 'Keep your devices in step'), h('p', `Hello, ${state.wk.username}. Your progress can sync through a private GitHub repo that only you can see.`),
      githubForm(async hasSave => { if (hasSave) { await sync.syncNow(); if (sync.status.kind !== 'ok') throw new Error(sync.status.message); } next(); }),
      h('p', h('button.link', { type: 'button', onclick: startStep }, 'Skip for now. You can connect later in Settings')));
  }
  const next = () => (state.head.epoch ? download(null) : startStep());

  function startStep() {
    if (state.head.epoch) return download(null);
    const max = state.wk.granted, level = h('input', { type: 'number', name: 'level', min: '1', max: String(max), value: '1', inputmode: 'numeric' });
    const f = h('form.form', { onsubmit: e => { e.preventDefault(); const how = new FormData(f).get('how'); download(how, Math.max(1, Math.min(max, Number(level.value) || 1))); } },
      h('fieldset', h('legend.hidden', 'Starting point'),
        h('label.option', h('input', { type: 'radio', name: 'how', value: 'import', checked: true }), h('span', h('b', 'From my WaniKani progress'), h('span', `Level ${state.wk.level}, with every stage, due time, note and synonym copied once. After that the two run separately.`))),
        h('label.option', h('input', { type: 'radio', name: 'how', value: 'fresh' }), h('span', h('b', 'Fresh'), h('span', 'Start at level ', level, '. Lower levels are marked as already known.')))),
      h('button', { type: 'submit' }, 'Download and start'));
    level.addEventListener('focus', () => { f.elements.how.value = 'fresh'; });
    show(h('h1', 'Where do you want to start?'), f);
  }

  async function download(how, level) {
    const line = h('p', 'Getting ready…'), bar = h('i'), err = h('p.error', { role: 'alert' });
    show(h('h1', 'Downloading your lessons'), line, h('div.meter.big', bar), h('p.quiet', 'About a minute on a normal connection. Keep this open.'), err);
    const step = what => (n, t) => { line.textContent = `${what}: ${n.toLocaleString()} of ${(t ?? n).toLocaleString()}`; bar.style.width = `${t ? 100 * n / t : 100}%`; };
    try {
      navigator.storage?.persist?.();
      const { missing } = await store.downloadContent(step('Lessons'), true);
      if (how === 'import') await store.startFromWaniKani(state.wk.level, await wk.fetchProgress(state.wk.token, step('Your progress')));
      else if (how === 'fresh') await store.startFresh(level);
      done(missing);
    } catch (x) {
      err.append(x.message ?? 'Something went wrong.', ' ', h('button', { type: 'button', onclick: () => download(how, level) }, 'Try again'));
      if (x.kind === 'auth') tokenStep(x.message);
    }
  }

  if (state.wk && state.gh && !state.content) next(); else if (state.wk && !state.content) syncStep(); else tokenStep();
  return root;
}
