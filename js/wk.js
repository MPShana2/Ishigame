// Downloading your own content (and, if you want it, your progress) from the WaniKani API.
// Docs: docs.api.wanikani.com. Only GET requests are ever made; nothing is written to your account.

const BASE = 'https://api.wanikani.com/v2/';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export class WkError extends Error {
  constructor(message, kind) { super(message); this.kind = kind; }
}

async function get(url, token) {
  for (let tries = 0; ; tries++) {
    let res;
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, 'Wanikani-Revision': '20170710' } });
    } catch {
      if (tries < 2) { await sleep(1500 * (tries + 1)); continue; }
      throw new WkError('Can’t reach WaniKani. Check your connection and try again.', 'offline');
    }
    if (res.status === 429) {
      const reset = Number(res.headers.get('RateLimit-Reset')) * 1000;
      await sleep(Math.min(61000, Math.max(2000, (reset || Date.now() + 30000) - Date.now())));
      continue;
    }
    if (res.status === 401) throw new WkError('WaniKani didn’t accept that token. Copy it again from your WaniKani settings.', 'auth');
    if (res.status >= 500 && tries < 3) { await sleep(2000 * (tries + 1)); continue; }
    if (!res.ok) throw new WkError(`WaniKani answered with error ${res.status}. Try again in a few minutes.`, 'server');
    return res.json();
  }
}

async function collect(path, token, onPage) {
  const all = [];
  let url = BASE + path, updated = null;
  while (url) {
    // The token must only ever go to WaniKani, so follow page links only on its own API.
    if (!url.startsWith(BASE)) throw new WkError('WaniKani sent an unexpected page link.', 'server');
    const page = await get(url, token);
    updated ??= page.data_updated_at;
    all.push(...page.data);
    onPage?.(all.length, page.total_count);
    url = page.pages?.next_url;
  }
  return { all, updated };
}

const sec = iso => (iso ? Math.floor(Date.parse(iso) / 1000) : 0);

export async function fetchUser(token) {
  const { data } = await get(BASE + 'user', token);
  const sub = data.subscription ?? {};
  return { username: data.username, level: data.level, granted: sub.max_level_granted ?? 3, type: sub.type ?? 'free', active: !!sub.active, checkedAt: Date.now() };
}

export async function fetchSystems(token) {
  const { all } = await collect('spaced_repetition_systems', token);
  const unit = { milliseconds: 0.001, seconds: 1, minutes: 60, hours: 3600, days: 86400, weeks: 604800 };
  const out = {};
  for (const { id, data } of all) {
    const iv = [];
    for (const s of data.stages) iv[s.position] = s.interval == null ? 0 : s.interval * (unit[s.interval_unit] ?? 1);
    out[id] = { name: data.name, pass: data.passing_stage_position, burn: data.burning_stage_position, iv };
  }
  return out;
}

const TYPE = { radical: 'r', kanji: 'k', vocabulary: 'v', kana_vocabulary: 'n' };
const READING = { onyomi: 'o', kunyomi: 'k', nanori: 'n' };

/** Splits a WaniKani subject into a small part kept in memory and a larger part read when needed. */
export function convertSubject({ id, object, data }) {
  const subject = {
    id, t: TYPE[object], l: data.level, c: data.characters ?? '', p: data.lesson_position ?? 0, y: data.spaced_repetition_system_id ?? 1,
    m: data.meanings.map(m => [m.meaning, m.primary ? 1 : 0, m.accepted_answer ? 1 : 0]),
    x: (data.auxiliary_meanings ?? []).map(m => [m.meaning, m.type === 'whitelist' ? 'w' : 'b']),
    r: (data.readings ?? []).filter(r => r.reading && r.reading !== 'None').map(r => [r.reading, r.primary ? 1 : 0, r.accepted_answer ? 1 : 0, READING[r.type] ?? '']),
    cs: data.component_subject_ids ?? [], us: data.amalgamation_subject_ids ?? [], vs: data.visually_similar_subject_ids ?? [],
  };
  const detail = {
    id, mm: data.meaning_mnemonic ?? '', mh: data.meaning_hint ?? '', rm: data.reading_mnemonic ?? '', rh: data.reading_hint ?? '',
    ex: (data.context_sentences ?? []).map(s => [s.ja, s.en]), pos: data.parts_of_speech ?? [], url: data.document_url ?? '',
    au: pickAudio(data.pronunciation_audios ?? []),
  };
  let image = null;
  if (object === 'radical' && !data.characters) {
    const svgs = (data.character_images ?? []).filter(i => i.content_type === 'image/svg+xml');
    image = (svgs.find(i => i.metadata?.inline_styles) ?? svgs[0])?.url ?? null;
  }
  return { subject, detail, image, hidden: !!data.hidden_at };
}

/** One file per voice and reading; MP3 when there is one, because everything can play it. */
function pickAudio(list) {
  const best = new Map();
  for (const a of list) {
    const key = `${a.metadata.voice_actor_id}|${a.metadata.pronunciation}`;
    const old = best.get(key);
    if (!old || (a.content_type === 'audio/mpeg' && old.content_type !== 'audio/mpeg')) best.set(key, a);
  }
  return [...best.values()].map(a => [a.url, a.metadata.pronunciation, a.metadata.gender === 'male' ? 'm' : 'f']);
}

/** @param since ISO time: only fetch what changed after it. `ids`: only fetch these. */
export async function fetchSubjects(token, { since, ids } = {}, onProgress) {
  const q = ids ? `?ids=${ids.join(',')}` : since ? `?updated_after=${encodeURIComponent(since)}` : '';
  const { all, updated } = await collect('subjects' + q, token, onProgress);
  const items = all.map(convertSubject);
  const withImages = items.filter(i => i.image && !i.hidden);
  let next = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (next < withImages.length) {
      const item = withImages[next++];
      try {
        const res = await fetch(item.image);
        const text = res.ok ? await res.text() : '';
        if (text.includes('<svg')) item.subject.svg = text;
      } catch { /* tried again on the next refresh */ }
    }
  }));
  return { items, updated };
}

/** Your existing WaniKani progress, converted to this app's records. */
export async function fetchProgress(token, onProgress) {
  const now = Math.floor(Date.now() / 1000);
  const items = {}, notes = {};
  const { all: assignments } = await collect('assignments', token, (n, t) => onProgress?.(n, t));
  for (const { data: d } of assignments) {
    if (d.hidden || !d.unlocked_at) continue;
    items[d.subject_id] = { s: d.srs_stage, a: d.srs_stage >= 1 && d.srs_stage < 9 ? sec(d.available_at) || now : 0, // no time is sent while on a WaniKani break
      un: sec(d.unlocked_at), st: sec(d.started_at), pa: sec(d.passed_at), bu: d.srs_stage >= 9 ? sec(d.burned_at) || now : 0, mc: 0, mw: 0, rc: 0, rw: 0, ms: 0, rs: 0, u: now, z: 0 };
  }
  const { all: stats } = await collect('review_statistics', token);
  for (const { data: d } of stats) {
    const r = items[d.subject_id];
    if (r) Object.assign(r, { mc: d.meaning_correct, mw: d.meaning_incorrect, rc: d.reading_correct, rw: d.reading_incorrect, ms: d.meaning_current_streak, rs: d.reading_current_streak });
  }
  const { all: materials } = await collect('study_materials', token);
  for (const { data: d } of materials) {
    if (d.hidden) continue;
    notes[d.subject_id] = { syn: d.meaning_synonyms ?? [], mn: d.meaning_note ?? '', rn: d.reading_note ?? '', u: now };
  }
  return { items, notes };
}
