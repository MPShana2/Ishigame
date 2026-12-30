// A setup code carries the GitHub connection from one of your devices to another, so nothing long is typed on a phone.
// WaniKani is no longer involved: the lessons are already in the private repo.
import { state } from './store.js';
const PREFIX = 'ishigame1.';
export function makeCode() {
  const json = JSON.stringify({ g: state.gh && [state.gh.owner, state.gh.repo, state.gh.token] });
  return PREFIX + btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function readCode(text) {
  const t = text.trim();
  if (!t.startsWith(PREFIX)) return null;
  try {
    const { g } = JSON.parse(atob(t.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/')));
    if (g && !(Array.isArray(g) && g.length === 3 && g.every(x => typeof x === 'string'))) return null;
    return { gh: g ? { owner: g[0], repo: g[1], token: g[2] } : null };
  } catch { return null; }
}
