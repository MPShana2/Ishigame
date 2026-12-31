// The parts of the app. Home, the side menu and the badge are drawn from this list, so a new kind of study needs:
//   1. a range of item ids and two session slots in store.js (OWNS and SLOTS), so its progress syncs and survives a restart
//   2. an entry here, and a page for it in js/views/ hooked up in app.js
// Items in every section share one schedule, one sync file and one quiz screen.
import * as store from './store.js';
import { state } from './store.js';
import * as words from './words.js';

export const SECTIONS = [
  { key: 'kanji', name: 'Kanji', mark: '漢', lessons: () => store.waitingLessons(), lesson: 'lesson', at: () => `Level ${state.level}` },
  { key: 'words', name: 'Vocabulary', mark: '語', lessons: () => words.waiting(), lesson: 'new word', at: () => { const n = words.learned(); return n ? `${n.toLocaleString()} learned` : ''; } },
];
export const section = key => SECTIONS.find(s => s.key === key) ?? SECTIONS[0];
export const reviewsOf = key => store.dueReviews(key);
