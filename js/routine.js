// The daily routine: its steps, what's been ticked off, and the minutes spent on each.
// The steps are a synced setting. What you did each day is state.head.log: {day: {step id: [minutes, done, changed at]}}.
import * as store from './store.js';
import { state } from './store.js';
import { STEPS, TIMES, USUAL, STAGES } from './plan.js';

export const stage = () => STAGES.find(s => s.n === state.settings.stage) ?? STAGES[0];
/** The plan's minutes for a day of this length, at your stage. */
export const times = length => stage().times?.[length] ?? TIMES[length];
export const original = () => STEPS.map(s => ({ ...s, min: times(USUAL)[s.id] }));
/** The routine: [{id, name, min}]. Your own once you've changed it, and until then the plan's for your stage. */
export const steps = () => state.settings.routine ?? original();
export const save = list => store.setSetting('routine', list.map(s => ({ ...s })));

export const entry = (day, id) => { const [min = 0, done = 0] = state.head.log[day]?.[id] ?? []; return { min, done: !!done }; };
/** Ticking a step counts its planned minutes, unless some are written down already. Unticking takes those back. */
export function tick(day, step, done) {
  const { min } = entry(day, step.id);
  return store.setLog(day, step.id, done ? min || step.min : min === step.min ? 0 : min, done);
}
/** Write down the minutes. Reaching the planned time ticks the step. */
export function spend(day, step, minutes) {
  const min = Math.min(999, Math.max(0, Math.round(minutes) || 0));
  return store.setLog(day, step.id, min, min > 0 && (min >= step.min || entry(day, step.id).done));
}

/** A day against the routine. `other` is time on steps that have been removed since. */
export function progress(day) {
  const list = steps(), mine = new Set(list.map(s => s.id)), logged = Object.entries(state.head.log[day] ?? {});
  const sum = rows => rows.reduce((n, [, e]) => n + e[0], 0);
  return { of: list.length, done: list.filter(s => entry(day, s.id).done).length, planned: list.reduce((n, s) => n + s.min, 0), spent: sum(logged), other: sum(logged.filter(([id]) => !mine.has(id))) };
}
/** Did anything at all happen that day, here or in reviews? */
export const studied = day => store.dayTotals(day).some(Boolean) || Object.values(state.head.log[day] ?? {}).some(([min, done]) => min || done);

/* ---------- days, written like 2030-01-31 ---------- */
export const dateOf = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const isDay = text => /^\d{4}-\d\d-\d\d$/.test(text ?? '') && store.dayOf(dateOf(text)) === text;
export const shift = (day, by) => { const d = dateOf(day); d.setDate(d.getDate() + by); return store.dayOf(d); };
/** The seven days of a day's week, from Monday. */
export const weekOf = day => { const monday = shift(day, -((dateOf(day).getDay() + 6) % 7)); return Array.from({ length: 7 }, (_, i) => shift(monday, i)); };
