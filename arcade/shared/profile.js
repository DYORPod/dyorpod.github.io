// Shared DYOR Arcade profile. One localStorage record for the username, sound, and reduced motion
// choice, plus Stay Bullish daily streaks, weekly challenges, and compact ghost tapes.
// Reads every legacy Stay Bullish and Rocket Watch key so existing saves keep working.

export const PROFILE_KEY = 'dyor.arcade.profile';
export const SB_SAVE_KEY = 'dyor-stay-bullish-v1';
export const SB_USER_KEY = 'dyor-stay-bullish-v1-user';
export const RW_NAME_KEY = 'rw.lb.username';
export const RW_SFX_KEY = 'dyor-rocket-watch-sfx';
export const SB_BEST_KEYS = ['dyor.stayBullish.save', 'stayBullish.save', 'sb.save'];

import { formatUsernameName } from './username-rules.js';
const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{8,256}$/;
const DAY_RE = /^\d{8}$/;

export const CHALLENGES = [
  { id: 'sparks', goal: 40, label: 'Grab 40 Research Sparks in one run', measure: (s) => num(s.sparks) },
  { id: 'nearmiss', goal: 8, label: 'Score 8 near misses in one run', measure: (s) => num(s.nearMisses) },
  { id: 'streak', goal: 3, label: 'Reach a x3 streak in one run', measure: (s) => num(s.bestMult) },
  { id: 'daily', goal: 1, label: 'Clear a Daily run', measure: (s) => (s && s.mode === 'daily' && s.cleared ? 1 : 0) },
  { id: 'distance', goal: 800, label: 'Fly 800 m in Endless', measure: (s) => (s && s.mode === 'endless' ? num(s.meters) : 0) },
  { id: 'clean', goal: 1, label: 'Clear a world level with no hits', measure: (s) => (s && s.mode === 'campaign' && s.cleared && num(s.hits) === 0 ? 1 : 0) },
  { id: 'shield', goal: 1, label: 'Finish a Daily run with a shield left', measure: (s) => (s && s.mode === 'daily' && s.cleared && num(s.shields) >= 1 ? 1 : 0) },
];

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function emptyProfile() {
  return {
    v: 1,
    username: '',
    playerToken: '',
    sound: false,
    soundSet: false,
    reduced: null,
    reducedSet: false,
    streak: { count: 0, lastKey: '' },
    weekly: { week: '', progress: 0, done: false },
    ghosts: { daily: null, endless: null },
  };
}

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}

export function defaultStore() {
  try {
    const s = globalThis.localStorage;
    if (s) return s;
  } catch (e) { /* private mode */ }
  return memory();
}

function readJSON(store, key) {
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return isObj(v) ? v : null;
  } catch (e) { return null; }
}

function cleanUser(raw) {
  const r = formatUsernameName(String(raw || ''));
  return r.ok ? r.username : '';
}
function cleanToken(raw) {
  const s = String(raw || '').trim();
  return TOKEN_RE.test(s) ? s : '';
}

function cleanGhost(g) {
  if (!isObj(g)) return null;
  const pack = g.pack === 'hold' ? 'hold' : (typeof g.pack === 'string' ? g.pack.slice(0, 6000) : '');
  const ticks = Math.min(200000, Math.floor(num(g.ticks)));
  if (!pack || !ticks) return null;
  const out = { score: num(g.score), ticks, pack, seed: (num(g.seed) >>> 0) };
  if (typeof g.key === 'string' && DAY_RE.test(g.key)) out.key = g.key;
  return out;
}

export function sanitizeProfile(raw) {
  const d = emptyProfile();
  if (!isObj(raw)) return d;
  const user = cleanUser(raw.username);
  const token = cleanToken(raw.playerToken);
  const streak = isObj(raw.streak) ? raw.streak : {};
  const weekly = isObj(raw.weekly) ? raw.weekly : {};
  const ghosts = isObj(raw.ghosts) ? raw.ghosts : {};
  const lastKey = typeof streak.lastKey === 'string' && DAY_RE.test(streak.lastKey) ? streak.lastKey : '';
  return {
    v: 1,
    username: user,
    playerToken: user ? token : '',
    sound: raw.sound === true,
    soundSet: raw.soundSet === true,
    reduced: typeof raw.reduced === 'boolean' ? raw.reduced : null,
    reducedSet: raw.reducedSet === true,
    streak: { count: Math.min(9999, Math.floor(num(streak.count))), lastKey },
    weekly: {
      week: typeof weekly.week === 'string' ? weekly.week.slice(0, 16) : '',
      progress: num(weekly.progress),
      done: weekly.done === true,
    },
    ghosts: { daily: cleanGhost(ghosts.daily), endless: cleanGhost(ghosts.endless) },
  };
}

function identityFrom(obj) {
  if (!isObj(obj)) return { username: '', playerToken: '' };
  const username = cleanUser(obj.username);
  const playerToken = cleanToken(obj.playerToken);
  return { username, playerToken: username ? playerToken : '' };
}

function legacyIdentity(store) {
  const found = [];
  const sb = readJSON(store, SB_SAVE_KEY);
  if (sb) found.push(identityFrom(sb));
  const user = readJSON(store, SB_USER_KEY);
  if (user) found.push(identityFrom(user));
  for (const key of SB_BEST_KEYS) {
    const row = readJSON(store, key);
    if (row) found.push(identityFrom(row));
  }
  const rw = readJSON(store, RW_NAME_KEY);
  if (rw) found.push(identityFrom(rw));
  const hit = found.find((x) => x.username);
  return hit || { username: '', playerToken: '' };
}

function legacySound(store) {
  let on = false;
  let set = false;
  const sb = readJSON(store, SB_SAVE_KEY);
  if (sb && isObj(sb.settings) && typeof sb.settings.sound === 'boolean') {
    set = true;
    if (sb.settings.sound === true) on = true;
  }
  try {
    const sfx = store.getItem(RW_SFX_KEY);
    if (sfx === 'on' || sfx === 'off') {
      set = true;
      if (sfx === 'on') on = true;
    }
  } catch (e) { /* ignore */ }
  return { sound: on, soundSet: set };
}

function legacyReduced(store) {
  const sb = readJSON(store, SB_SAVE_KEY);
  if (sb && isObj(sb.settings) && typeof sb.settings.reduced === 'boolean') return { reduced: sb.settings.reduced, reducedSet: true };
  return { reduced: null, reducedSet: false };
}

// Merge the shared record with every legacy save. Never drops a username that already exists.
export function readProfile(storage) {
  const store = storage || defaultStore();
  const saved = sanitizeProfile(readJSON(store, PROFILE_KEY));
  const id = legacyIdentity(store);
  const sound = legacySound(store);
  const reduced = legacyReduced(store);
  if (!saved.username && id.username) {
    saved.username = id.username;
    saved.playerToken = id.playerToken;
  } else if (saved.username && !saved.playerToken && id.playerToken && id.username && id.username.toLowerCase() === saved.username.toLowerCase()) {
    saved.playerToken = id.playerToken;
  }
  if (!saved.soundSet && sound.soundSet) {
    saved.sound = sound.sound;
    saved.soundSet = true;
  }
  if (!saved.reducedSet && reduced.reducedSet) {
    saved.reduced = reduced.reduced;
    saved.reducedSet = true;
  }
  return saved;
}

export function commitProfile(profile, storage) {
  const store = storage || defaultStore();
  const p = sanitizeProfile(profile);
  try { store.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { /* storage full or blocked */ }
  try {
    if (p.username) store.setItem(RW_NAME_KEY, JSON.stringify({ username: p.username, playerToken: p.playerToken || undefined }));
  } catch (e) { /* ignore */ }
  if (p.soundSet) {
    try { store.setItem(RW_SFX_KEY, p.sound ? 'on' : 'off'); } catch (e) { /* ignore */ }
  }
  return p;
}

// Copy shared fields onto a Stay Bullish save object. Does not remove game progress.
export function applyProfileToSave(save, profile) {
  if (!save || !profile) return save;
  if (profile.username) {
    save.username = profile.username;
    if (profile.playerToken) save.playerToken = profile.playerToken;
  }
  if (!save.settings) save.settings = {};
  if (profile.soundSet) save.settings.sound = profile.sound === true;
  if (profile.reducedSet) save.settings.reduced = profile.reduced;
  return save;
}

// Push Stay Bullish fields into the shared profile and the Rocket Watch mirror keys.
export function mirrorFromSave(save, storage) {
  const store = storage || defaultStore();
  const p = readProfile(store);
  if (save && cleanUser(save.username)) {
    p.username = cleanUser(save.username);
    p.playerToken = cleanToken(save.playerToken);
  }
  if (save && save.settings) {
    if (typeof save.settings.sound === 'boolean') { p.sound = save.settings.sound === true; p.soundSet = true; }
    if (typeof save.settings.reduced === 'boolean' || save.settings.reduced === null) {
      p.reduced = typeof save.settings.reduced === 'boolean' ? save.settings.reduced : null;
      p.reducedSet = typeof save.settings.reduced === 'boolean';
    }
  }
  return commitProfile(p, store);
}

export function patchProfile(patch, storage) {
  const store = storage || defaultStore();
  const p = readProfile(store);
  if (!patch) return p;
  if (typeof patch.username === 'string') {
    const user = cleanUser(patch.username);
    if (user) {
      p.username = user;
      if (typeof patch.playerToken === 'string') p.playerToken = cleanToken(patch.playerToken);
    }
  }
  if (typeof patch.sound === 'boolean') { p.sound = patch.sound; p.soundSet = true; }
  if (patch.reduced === null || typeof patch.reduced === 'boolean') {
    p.reduced = patch.reduced;
    p.reducedSet = typeof patch.reduced === 'boolean';
  }
  if (patch.streak) p.streak = patch.streak;
  if (patch.weekly) p.weekly = patch.weekly;
  if (patch.ghosts) p.ghosts = Object.assign({}, p.ghosts, patch.ghosts);
  return commitProfile(p, store);
}

export function prevDayKey(key) {
  if (!DAY_RE.test(String(key || ''))) return '';
  const y = +key.slice(0, 4), m = +key.slice(4, 6), d = +key.slice(6, 8);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return String(dt.getUTCFullYear()) + mm + dd;
}

// A streak still counts on the title only if the last Daily was today or yesterday.
export function visibleStreak(streak, today) {
  const count = streak && streak.count ? Math.floor(num(streak.count)) : 0;
  const last = streak && typeof streak.lastKey === 'string' ? streak.lastKey : '';
  const day = String(today || '');
  if (!count || !DAY_RE.test(last) || !DAY_RE.test(day)) return 0;
  if (last === day || last === prevDayKey(day)) return count;
  return 0;
}

export function noteDailyPlayed(streak, dayKey) {
  const base = streak && typeof streak === 'object' ? streak : { count: 0, lastKey: '' };
  const key = String(dayKey || '');
  if (!DAY_RE.test(key)) return { count: Math.floor(num(base.count)), lastKey: DAY_RE.test(base.lastKey) ? base.lastKey : '' };
  if (base.lastKey === key) return { count: Math.floor(num(base.count)), lastKey: key };
  const count = base.lastKey && prevDayKey(key) === base.lastKey ? Math.floor(num(base.count)) + 1 : 1;
  return { count, lastKey: key };
}

// ISO week from a UTC calendar date. The same date always picks the same challenge.
export function weekId(date) {
  const src = date instanceof Date ? date : new Date(date);
  const d = new Date(Date.UTC(src.getUTCFullYear(), src.getUTCMonth(), src.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return { id: d.getUTCFullYear() + '-W' + String(week).padStart(2, '0'), n: week };
}

export function challengeForDate(date) {
  const w = weekId(date || new Date());
  const c = CHALLENGES[(w.n - 1) % CHALLENGES.length];
  return { week: w.id, id: c.id, goal: c.goal, label: c.label, measure: c.measure };
}

export function noteWeekly(weekly, challenge, summary) {
  const week = challenge && challenge.week ? challenge.week : '';
  const goal = challenge ? challenge.goal : 1;
  const cur = weekly && weekly.week === week ? weekly : { week, progress: 0, done: false };
  if (cur.done) return { week, progress: num(cur.progress), done: true };
  let measured = 0;
  try { measured = challenge && challenge.measure ? challenge.measure(summary || {}) : 0; } catch (e) { measured = 0; }
  const progress = Math.max(num(cur.progress), num(measured));
  return { week, progress, done: progress >= goal };
}

export function clearPlayProgress(storage) {
  const p = readProfile(storage);
  p.streak = { count: 0, lastKey: '' };
  p.weekly = { week: '', progress: 0, done: false };
  p.ghosts = { daily: null, endless: null };
  return commitProfile(p, storage);
}
