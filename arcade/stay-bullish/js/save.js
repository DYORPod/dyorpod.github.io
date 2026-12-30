// Device only save. One localStorage key, no cookies, no network. username and playerToken: claimed global board handle.
// load() type checks every field so a corrupt or tampered save falls back to defaults instead of breaking a screen.
import { cleanNickname } from './leaderboard.js';
import { formatUsername, cleanPlayerToken } from './username.js?v=1230';
import { readProfile, applyProfileToSave, commitProfile, mirrorFromSave, clearPlayProgress } from '../../shared/profile.js?v=1230';
const KEY = 'dyor-stay-bullish-v1';
function storeOf(storage) {
  if (storage) return storage;
  try { return localStorage; } catch (e) { return null; }
}
export function defaults() {
  return { v: 1, levels: {}, endless: { best: 0, meters: 0 }, daily: {}, bank: 0,
    stats: { sparks: 0, nearMisses: 0, runs: 0, clears: 0 }, rockets: ['o'], rocket: 'o', upgrades: {}, achievements: {}, bestScore: 0,
    settings: { shake: true, reduced: null, sound: false }, nickname: 'YOU', initials: '', username: '', playerToken: '', boards: { endless: [], daily: {} } };
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const ID_RE = /^[a-z0-9_.:]{1,24}$/i;
function cleanRows(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const e of list.slice(0, 10)) {
    if (!isObj(e)) continue;
    const nick = e.nickname === 'YOU' ? 'YOU' : cleanNickname(e.nickname);
    if (!nick) continue;
    out.push({ nickname: nick, score: num(e.score, 0), date: num(e.date, 0) });
  }
  return out;
}
export function sanitize(s) {
  const d = defaults(); if (!isObj(s)) return d;
  const levels = {};
  if (isObj(s.levels)) for (const [k, v] of Object.entries(s.levels)) if (ID_RE.test(k) && isObj(v)) levels[k] = { best: num(v.best, 0), stars: Math.min(3, Math.floor(num(v.stars, 0))), cleared: v.cleared === true };
  const daily = {};
  if (isObj(s.daily)) for (const [k, v] of Object.entries(s.daily)) if (/^\d{8}$/.test(k) && isObj(v)) daily[k] = { best: num(v.best, 0), stars: Math.min(3, Math.floor(num(v.stars, 0))), share: typeof v.share === 'string' ? v.share.slice(0, 400) : '' };
  const flags = (o) => { const r = {}; if (isObj(o)) for (const [k, v] of Object.entries(o)) if (ID_RE.test(k)) r[k] = typeof v === 'number' ? num(v, 0) : !!v; return r; };
  // Trademark re-screen (Reel, Dec 16): renamed rocket ids migrate on load, so unlocks and the equipped rocket carry over.
  const RENAMED = { aurora: 'polargleam' }; const mig = (x) => (typeof x === 'string' && RENAMED[x]) || x;
  const rockets = Array.isArray(s.rockets) ? [...new Set(s.rockets.map(mig).filter((x) => typeof x === 'string' && ID_RE.test(x)))] : [];
  if (!rockets.includes('o')) rockets.unshift('o');
  const bd = isObj(s.boards) ? s.boards : {};
  const bdaily = {}; if (isObj(bd.daily)) for (const [k, v] of Object.entries(bd.daily)) if (/^\d{8}$/.test(k)) bdaily[k] = cleanRows(v);
  const st = isObj(s.stats) ? s.stats : {}, se = isObj(s.settings) ? s.settings : {}, en = isObj(s.endless) ? s.endless : {};
  const claimed = formatUsername(s.username);
  return {
    v: 1, levels, daily, bank: num(s.bank, 0),
    endless: { best: num(en.best, 0), meters: num(en.meters, 0) },
    stats: { sparks: num(st.sparks, 0), nearMisses: num(st.nearMisses, 0), runs: num(st.runs, 0), clears: num(st.clears, 0) },
    rockets, rocket: typeof s.rocket === 'string' && rockets.includes(mig(s.rocket)) ? mig(s.rocket) : 'o',
    upgrades: flags(s.upgrades), achievements: flags(s.achievements),
    // Sound (owner approved, Dec 18): OFF for first time visitors and for saves made before this setting existed. Saved on this device only.
    settings: { shake: typeof se.shake === 'boolean' ? se.shake : true, reduced: typeof se.reduced === 'boolean' ? se.reduced : null, sound: se.sound === true },
    nickname: s.nickname === 'YOU' ? 'YOU' : (cleanNickname(s.nickname) || 'YOU'),
    initials: typeof s.initials === 'string' && /^[A-Z0-9]{3}$/.test(s.initials) ? s.initials : '',
    username: claimed.ok ? claimed.username : '',
    playerToken: cleanPlayerToken(s.playerToken),
    boards: { endless: cleanRows(bd.endless), daily: bdaily },
    // Personal best (owner approved, Dec 18): highest single run score across Campaign, Daily and Endless, kept on this device.
    // Returning players start from the best already in their save: Endless best, every Daily best, every level best, and the
    // local device board rows. A stored bestScore keeps carried Campaign run totals, which are not saved anywhere else.
    bestScore: bestOf(s, levels, daily, en, bd, bdaily),
  };
}
function bestOf(s, levels, daily, en, bd, bdaily) {
  let m = Math.max(num(s.bestScore, 0), num(en.best, 0));
  for (const v of Object.values(levels)) m = Math.max(m, v.best);
  for (const v of Object.values(daily)) m = Math.max(m, v.best);
  for (const r of cleanRows(bd.endless)) m = Math.max(m, r.score);
  for (const rows of Object.values(bdaily)) for (const r of rows) m = Math.max(m, r.score);
  return m;
}
export function load(storage) {
  const store = storeOf(storage);
  if (!store) return defaults();
  try {
    const raw = store.getItem(KEY);
    const s = raw ? sanitize(JSON.parse(raw)) : defaults();
    if (!s.username || !s.playerToken) {
      try {
        const u = JSON.parse(store.getItem(KEY + '-user') || 'null');
        if (u && typeof u === 'object') {
          const claimed = formatUsername(u.username), tok = cleanPlayerToken(u.playerToken);
          if (claimed.ok && tok) { s.username = claimed.username; s.playerToken = tok; }
        }
      } catch (e) { /* ignore a corrupt handle record */ }
    }
    // Shared arcade profile wins when it already has a handle, sound choice, or motion choice.
    // readProfile also fills those from this save and from Rocket Watch when the profile is empty.
    const profile = readProfile(store);
    applyProfileToSave(s, profile);
    commitProfile(profile, store);
    return s;
  } catch (e) { return defaults(); }
}
export function persist(s, storage) {
  const store = storeOf(storage);
  if (!store) return false;
  try {
    store.setItem(KEY, JSON.stringify(s));
    // Claimed handle kept as { username, playerToken } for this device. No cookies, no email, no account.
    if (s && s.username && s.playerToken) store.setItem(KEY + '-user', JSON.stringify({ username: s.username, playerToken: s.playerToken }));
    else store.removeItem(KEY + '-user');
    mirrorFromSave(s, store);
    return true;
  } catch (e) { return false; }
}
export function wipe(storage) {
  const store = storeOf(storage);
  if (!store) return;
  try { store.removeItem(KEY); store.removeItem(KEY + '-user'); } catch (e) { /* storage blocked */ }
  try { clearPlayProgress(store); } catch (e) { /* profile stays if storage rejects the write */ }
}
