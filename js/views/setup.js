import * as store from '../store.js';
import { state } from '../store.js';
import * as wk from '../wk.js';
import * as sync from '../sync.js';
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

  // First screen on every device: connect the private repo. If a snapshot is
  // already there, load it and never ask for WaniKani again. If not, this is
  // the first device, so go on to the one-time WaniKani download.
  function connectStep(after = () => tokenStep()) {
    show(h('h1', 'Connect your private repo'),
      h('p', 'Your lessons and progress live in a private GitHub repo, so nothing WaniKani is ever in the public app.'),
      githubForm(async hasSave => {
        let hasContent = false;
        try { hasContent = await sync.loadContent(); }
        catch (x) { throw new Error(x.message); }
        if (hasContent) {
          if (hasSave) { await sync.syncNow(); if (sync.status.kind !== 'ok') throw new Error(sync.status.message); }
          if (state.head.epoch) return done(0);
          return freshStartStep();
        }
        return after();
      }));
  }

  function tokenStep(problem) {
    const input = h('input', { type: 'text', name: 'token', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true, placeholder: 'WaniKani token' });
    const err = h('p.error', { role: 'alert' }, problem ?? ''), button = h('button', { type: 'submit' }, 'Continue');
    show(h('h1', 'One-time WaniKani download'),
      h('p', 'Enter your WaniKani token once, on this device only. Ishigame downloads every level your account covers, stores a frozen copy in your private repo, then forgets the token.'),
      h('form.form', { onsubmit: async e => {
        e.preventDefault(); err.textContent = ''; button.disabled = true; button.textContent = 'Checking…';
        try {
          const user = await wk.fetchUser(input.value.trim());
          await store.saveMeta('wk', { token: input.value.trim(), ...user });
          if (state.gh) return startStep();
          return connectStep(() => startStep());
        } catch (x) { err.textContent = x.message; button.disabled = false; button.textContent = 'Continue'; }
      } },
      h('label.field', 'WaniKani token', input, h('span.quiet', link('https://www.wanikani.com/settings/personal_access_tokens', 'Make a token on WaniKani'), '. The default read-only kind is right: leave the permission boxes unticked.')),
      err, button));
  }

  // Choose a start, using the WaniKani plan while a token is still present.
  function startStep() {
    if (state.head.epoch) return download(null);
    const max = state.wk?.granted ?? state.topLevel, level = h('input', { type: 'number', name: 'level', min: '1', max: String(max), value: '1', inputmode: 'numeric' });
    const kids = [];
    if (state.wk) kids.push(
      h('label.option', h('input', { type: 'radio', name: 'how', value: 'import', checked: true }), h('span', h('b', 'From my WaniKani progress'), h('span', `Level ${state.wk.level}, with every stage, due time, note and synonym copied once. After that the two run separately.`))));
    kids.push(h('label.option', h('input', { type: 'radio', name: 'how', value: 'fresh', ...(state.wk ? {} : { checked: true }) }), h('span', h('b', 'Fresh'), h('span', 'Start at level ', level, '. Lower levels are marked as already known.'))));
    const f = h('form.form', { onsubmit: e => { e.preventDefault(); const how = new FormData(f).get('how'); download(how, Math.max(1, Math.min(max, Number(level.value) || 1))); } },
      h('fieldset', h('legend.hidden', 'Starting point'), ...kids),
      h('button', { type: 'submit' }, 'Download and start'));
    level.addEventListener('focus', () => { f.elements.how.value = 'fresh'; });
    show(h('h1', 'Where do you want to start?'), f);
  }

  // Content is already on this device (from a snapshot), so only a fresh start is possible.
  function freshStartStep() {
    const max = state.topLevel, level = h('input', { type: 'number', name: 'level', min: '1', max: String(max), value: '1', inputmode: 'numeric' });
    const f = h('form.form', { onsubmit: e => { e.preventDefault(); download('fresh', Math.max(1, Math.min(max, Number(level.value) || 1))); } },
      h('fieldset', h('legend.hidden', 'Starting point'),
        h('label.option', h('input', { type: 'radio', name: 'how', value: 'fresh', checked: true }), h('span', h('b', 'Fresh'), h('span', 'Start at level ', level, '. Lower levels are marked as already known.')))),
      h('button', { type: 'submit' }, 'Start'));
    show(h('h1', 'Where do you want to start?'), h('p', 'Your lessons are already here, from your private repo. No WaniKani account is needed.'), f);
  }

  async function download(how, level) {
    const line = h('p', 'Getting ready…'), bar = h('i'), err = h('p.error', { role: 'alert' });
    show(h('h1', 'Downloading your lessons'), line, h('div.meter.big', bar), h('p.quiet', 'About a minute on a normal connection. Keep this open.'), err);
    const step = what => (n, t) => { line.textContent = `${what}: ${n.toLocaleString()} of ${(t ?? n).toLocaleString()}`; bar.style.width = `${t ? 100 * n / t : 100}%`; };
    try {
      navigator.storage?.persist?.();
      let missing = 0;
      if (state.wk) {
        const r = await store.downloadContent(step('Lessons'), true);
        missing = r.missing;
        if (how === 'import') await store.startFromWaniKani(state.wk.level, await wk.fetchProgress(state.wk.token, step('Your progress')));
        else if (how === 'fresh') await store.startFresh(level);
        // Freeze it in the private repo, then drop the token for good.
        if (state.gh) await sync.saveContent().catch(() => {});
        await store.saveMeta('wk', null);
      } else if (how === 'fresh') {
        await store.startFresh(level);
      }
      done(missing);
    } catch (x) {
      err.append(x.message ?? 'Something went wrong.', ' ', h('button', { type: 'button', onclick: () => download(how, level) }, 'Try again'));
      if (x.kind === 'auth') tokenStep(x.message);
    }
  }

  if (state.content) freshStartStep();
  else if (state.wk) state.gh ? download(null) : connectStep(() => download(null));
  else connectStep();
  return root;
}
