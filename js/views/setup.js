import * as store from '../store.js';
import { state } from '../store.js';
import * as sync from '../sync.js';
import { h } from '../ui.js';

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

  function connectStep() {
    show(h('h1', 'Connect your private repo'),
      h('p', 'Your lessons and progress live in a private GitHub repo, so nothing is ever in the public app.'),
      githubForm(async hasSave => {
        let hasContent = false;
        try { hasContent = await sync.loadContent(); }
        catch (x) { throw new Error(x.message); }
        if (hasContent) {
          if (hasSave) { await sync.syncNow(); if (sync.status.kind !== 'ok') throw new Error(sync.status.message); }
          if (state.head.epoch) return done(0);
          return freshStartStep();
        }
        throw new Error('No lessons found in this repo yet.');
      }));
  }

  function freshStartStep() {
    const max = state.topLevel, level = h('input', { type: 'number', name: 'level', min: '1', max: String(max), value: '1', inputmode: 'numeric' });
    const f = h('form.form', { onsubmit: async e => { e.preventDefault(); await store.startFresh(Math.max(1, Math.min(max, Number(level.value) || 1))); done(0); } },
      h('fieldset', h('legend.hidden', 'Starting point'),
        h('label.option', h('input', { type: 'radio', name: 'how', value: 'fresh', checked: true }), h('span', h('b', 'Fresh'), h('span', 'Start at level ', level, '. Lower levels are marked as already known.')))),
      h('button', { type: 'submit' }, 'Start'));
    show(h('h1', 'Where do you want to start?'), h('p', 'Your lessons are already here, from your private repo.'), f);
  }

  if (state.content) freshStartStep();
  else connectStep();
  return root;
}
