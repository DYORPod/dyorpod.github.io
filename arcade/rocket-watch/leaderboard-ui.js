// Rocket Watch leaderboard UI module (drop-in, zero external dependencies, strict CSP friendly).
// LOCAL PREP ONLY. Matches the Stay Bullish custom username flow: 3 to 16 characters, letters, numbers, _ or -,
// starting and ending with a letter or number; the same player token keys as Stay Bullish are reused when present
// so one Arcade username works across games.
//
// Modes:
//   online  : options.endpoint is set (Worker origin). Tickets, submits and boards go to /api/rocket-watch/*.
//   offline : no endpoint, endpoint unreachable, or a network error. Scores and username are kept in localStorage
//             on this device, so the full custom username leaderboard UX can be tested before the Worker is live.
// The module never calls fetch unless an endpoint is configured.

export const USERNAME_MIN = 3, USERNAME_MAX = 16;
export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,14}[A-Za-z0-9]$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const TOP_N = 25;

// Client side moderation mirrors Stay Bullish js/username.js (the Worker repeats the full names.js check).
const LEET = { '0': 'O', '1': 'I', '2': 'Z', '3': 'E', '4': 'A', '5': 'S', '6': 'G', '7': 'T', '8': 'B', '9': 'G' };
const BLOCK_SEVERE = ['NIGGER', 'NIGGA', 'FUCK', 'SHIT', 'CUNT', 'FAGGOT', 'BITCH', 'WHORE', 'SLUT', 'RAPE', 'NAZI', 'HITLER'];
const BLOCK_WORDS = ['FUCK', 'SHIT', 'BITCH', 'BASTARD', 'ASSHOLE', 'DICK', 'COCK', 'PUSSY', 'CUNT', 'SLUT', 'WHORE', 'PORN', 'PENIS', 'VAGINA', 'ANUS', 'SEMEN', 'DILDO', 'TWAT', 'WANK', 'JIZZ', 'CUMSHOT', 'FAGGOT', 'NIGGER', 'NIGGA', 'RETARD', 'TRANNY', 'KIKE', 'CHINK', 'SPIC', 'NEGRO'];
const BLOCK_EXACT = ['ASS', 'SEX', 'FUK', 'FCK', 'FUC', 'CUM', 'TIT', 'DIK', 'DIC', 'COK', 'KKK', 'NIG', 'FAG', 'JEW', 'JAP', 'WTF', 'KYS', 'HOE', 'FAP', 'DIE', 'KYS'];
const RESERVED = ['DYOR', 'DYORPOD', 'ADMIN', 'MOD', 'MODERATOR', 'OFFICIAL', 'STAFF', 'PETEY', 'PETEYK', 'PETER', 'KNOCHEL', 'OWNER', 'SYSTEM', 'SUPPORT', 'HELP'];
const foldName = (raw) => String(raw || '').toUpperCase().split('').map((c) => LEET[c] || c).join('').replace(/[_-]/g, '');

export function validateUsername(raw) {
  const s = String(raw || '').trim();
  if (s.length < USERNAME_MIN || s.length > USERNAME_MAX) return { ok: false, error: 'format' };
  if (!USERNAME_RE.test(s)) return { ok: false, error: 'format' };
  const f = foldName(s);
  for (const w of RESERVED) if (f === w || (w.length >= 4 && f.includes(w))) return { ok: false, error: 'reserved' };
  if (BLOCK_EXACT.includes(f) || BLOCK_WORDS.includes(f)) return { ok: false, error: 'blocked' };
  for (const w of BLOCK_SEVERE) if (f.includes(w)) return { ok: false, error: 'blocked' };
  for (const w of BLOCK_WORDS) if (w.length >= 4 && f.includes(w)) return { ok: false, error: 'blocked' };
  for (const w of ['NIG', 'FAG', 'KKK', 'FGT']) if (f.includes(w)) return { ok: false, error: 'blocked' };
  return { ok: true, username: s };
}

export function usernameHint(err) {
  switch (err) {
    case 'format': return 'Use 3 to 16 letters, numbers, _ or -. Start and end with a letter or number.';
    case 'blocked':
    case 'reserved': return "That username isn’t allowed. Try another.";
    case 'username_taken':
    case 'taken': return 'That username is already taken. Try another.';
    case 'rate_limited': return 'Too many tries. Wait a few minutes and try again.';
    case 'daily_locked_to_100': return 'Daily scores count waves 1 to 100 only. Endless runs go on the Endless board.';
    case 'ticket_used': return 'This run was already sent.';
    case 'ticket_expired': return 'This run is too old to send. Play again to post a score.';
    case 'daily_over': return "Today’s board closed at midnight Pacific. Your score is saved on this device.";
    case 'rename_required': return 'Your device token belongs to another username. Use your current name or rename first.';
    case 'imported_blocked': return 'Imported saves stay local only. Start a fresh run to rank online.';
    case 'player_banned': return 'This username is not eligible to post scores.';
    default: return 'This score could not be verified, so it was not added. It is saved on this device.';
  }
}

// Pacific day key in the mockup format YYYY-MM-DD (same as game.js ptToday and sim.dailySeed input).
export function ptDayKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function safeStorage(storage) {
  if (storage) return storage;
  try { const s = globalThis.localStorage; s.getItem('x'); return s; } catch (e) { return memoryStorage(); }
}
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}

import { readProfile, patchProfile, SB_SAVE_KEY, SB_USER_KEY, SB_BEST_KEYS } from '../shared/profile.js';

const KEY_BOARDS = 'rw.lb.boards.v1';
const KEY_NAME = 'rw.lb.username';
// Stay Bullish writes dyor-stay-bullish-v1 (and a small -user record). Older builds looked at
// names this game never stored. Read the real keys, then those legacy names, then the shared profile.
const SB_SAVE_KEYS = [SB_SAVE_KEY, SB_USER_KEY, ...SB_BEST_KEYS];

export function createLeaderboard(options = {}) {
  const store = safeStorage(options.storage);
  const endpoint = normalizeEndpoint(options.endpoint !== undefined ? options.endpoint : configuredEndpoint());
  const fetchFn = options.fetch || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const now = options.now || (() => Date.now());
  let online = !!endpoint && !!fetchFn;
  let ticket = null;

  const read = (k, d) => { try { const v = store.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const write = (k, v) => { try { store.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } };

  function getIdentity() {
    const shared = readProfile(store);
    if (shared.username) return { username: shared.username, playerToken: shared.playerToken || undefined, from: shared.username ? 'arcade' : '' };
    const mine = read(KEY_NAME, null);
    if (mine && mine.username) return mine;
    for (const k of SB_SAVE_KEYS) {
      const sb = read(k, null);
      if (sb && typeof sb.username === 'string' && sb.username) return { username: sb.username, playerToken: TOKEN_RE.test(sb.playerToken || '') ? sb.playerToken : undefined, from: 'stay-bullish' };
    }
    return { username: '' };
  }
  function setUsername(raw) {
    const v = validateUsername(raw);
    if (!v.ok) return v;
    const cur = getIdentity();
    // Offline: names are only unique on this device, so a different name simply replaces the saved one.
    const sameHandle = cur.username && cur.username.toLowerCase() === v.username.toLowerCase();
    const keepToken = sameHandle ? cur.playerToken : undefined;
    const next = keepToken ? { username: v.username, playerToken: keepToken } : { username: v.username };
    write(KEY_NAME, next);
    const patch = { username: v.username };
    if (keepToken) patch.playerToken = keepToken;
    patchProfile(patch, store);
    return { ok: true, username: v.username };
  }

  async function call(path, body, timeoutMs = 4000) {
    if (!online) return { ok: false, error: 'offline', status: 0 };
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : 0;
    try {
      const init = { method: body ? 'POST' : 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', mode: 'cors', signal: ctl ? ctl.signal : undefined };
      if (body) { init.headers = { 'Content-Type': 'application/json' }; init.body = JSON.stringify(body); }
      const res = await fetchFn(endpoint + path, init);
      let data = null; try { data = await res.json(); } catch (e) { data = null; }
      if (!data || typeof data !== 'object') return { ok: false, error: 'offline', status: res.status };
      data.status = res.status;
      return data;
    } catch (e) { return { ok: false, error: 'offline', status: 0 }; }
    finally { if (timer) clearTimeout(timer); }
  }

  // Ask the server for a run ticket. Returns null offline; the run is then device only.
  async function startRun(mode, gameVersion, seed) {
    ticket = null;
    if (!online || mode === 'endless') return null;
    const body = { mode };
    if (mode === 'freeplay' && Number.isInteger(seed) && seed >= 1 && seed <= 0xffffffff) body.seed = seed >>> 0;
    const r = await call('/v1/games/rocket-watch/run/start', body, 1500);
    if (!r.ok || typeof r.runId !== 'string') { if (r.error === 'offline') online = false; return null; }
    ticket = r;
    return r;
  }

  function localBoards() {
    const b = read(KEY_BOARDS, { runs: [] });
    if (!b || typeof b !== 'object' || Array.isArray(b) || !Array.isArray(b.runs)) return { runs: [] };
    b.runs = b.runs.filter((e) => e && typeof e === 'object' && !Array.isArray(e));
    return b;
  }

  function localRank(list, entry, board) {
    if (board === 'endless') return list.filter((e) => e.endlessWave > entry.endlessWave || (e.endlessWave === entry.endlessWave && e.score > entry.score)).length + 1;
    return list.filter((e) => e.score > entry.score).length + 1;
  }

  function saveLocal(entry) {
    const b = localBoards();
    b.runs.push(entry);
    // keep the device list bounded
    if (b.runs.length > 500) b.runs = b.runs.slice(-500);
    write(KEY_BOARDS, b);
  }

  function boardsOf(mode, result) {
    const endless = !!result.endless || mode === 'endless' || result.wave > 100 || result.wavesCleared > 100;
    return { daily: mode === 'daily' && !endless, alltime: !endless, endless };
  }

  // run: { mode: 'daily'|'freeplay'|'endless', dayKey?, gameVersion?, result: claim, log }
  // username: optional; defaults to the saved username.
  async function submitRun(run, username) {
    const name = String(username || getIdentity().username || '').trim();
    const v = validateUsername(name);
    if (!v.ok) return { ok: false, error: v.error, message: usernameHint(v.error) };
    const res = run.result;
    const boards = boardsOf(run.mode, res);
    const dayKey = run.dayKey || ptDayKey(new Date(now()));
    const entry = { username: v.username, score: res.score, wave: res.wave, wavesCleared: res.wavesCleared, bossKills: res.bossKills, mode: run.mode, endless: boards.endless, endlessWave: boards.endless ? Math.max(res.wave, res.wavesCleared) : null, dayKey, at: now() };

    if (online && ticket && !boards.endless) {
      const id = getIdentity();
      const sameHandle = id.username && id.username.toLowerCase() === v.username.toLowerCase();
      const body = { runId: ticket.runId, sig: ticket.sig, username: v.username, claim: res, log: run.log };
      if (id.playerToken && sameHandle) body.playerToken = id.playerToken;
      if (run.gameVersion) body.gameVersion = run.gameVersion;
      const r = await call('/v1/games/rocket-watch/run/finish', body, 6000);
      ticket = null;
      if (r.ok) {
        const savedName = r.username || v.username;
        const savedToken = r.playerToken || (sameHandle ? id.playerToken : undefined);
        write(KEY_NAME, savedToken ? { username: savedName, playerToken: savedToken } : { username: savedName });
        const patch = { username: savedName };
        if (savedToken) patch.playerToken = savedToken;
        patchProfile(patch, store);
        saveLocal(entry);
        const dailyRank = boards.daily && !r.heldForReview ? r.rank : null;
        const allTimeRank = !boards.daily && boards.alltime && !r.heldForReview ? r.rank : null;
        return { ok: true, source: 'online', username: savedName, dailyRank, allTimeRank, endlessRank: null, heldForReview: !!r.heldForReview, boards: r.boards || boards };
      }
      if (r.error !== 'offline') return { ok: false, source: 'online', error: r.error, message: r.message || usernameHint(r.error), savedLocally: (saveLocal(entry), true) };
      online = false;
    }
    // Offline or no ticket: device only board.
    if (run.mode === 'daily' && !boards.daily && (res.endless || res.wave > 100)) { /* Daily Endless continues go to Endless only */ }
    saveLocal(entry);
    const b = localBoards().runs;
    const ranks = {
      dailyRank: boards.daily ? localRank(b.filter((e) => e.mode === 'daily' && !e.endless && e.dayKey === dayKey && e.wave <= 100), entry, 'daily') : null,
      allTimeRank: boards.alltime ? localRank(b.filter((e) => !e.endless), entry, 'alltime') : null,
      endlessRank: boards.endless ? localRank(b.filter((e) => e.endless), entry, 'endless') : null,
    };
    return { ok: true, source: 'local', username: v.username, ...ranks, boards };
  }

  function localBoard(board, limit, dayKey) {
    const runs = localBoards().runs;
    let list;
    if (board === 'daily') list = runs.filter((e) => e.mode === 'daily' && !e.endless && e.dayKey === dayKey && e.wave <= 100).sort((a, b) => b.score - a.score || a.at - b.at);
    else if (board === 'endless') list = runs.filter((e) => e.endless).sort((a, b) => b.endlessWave - a.endlessWave || b.score - a.score || a.at - b.at);
    else list = runs.filter((e) => !e.endless).sort((a, b) => b.score - a.score || a.at - b.at);
    return list.slice(0, limit).map((e, i) => ({ rank: i + 1, ...e }));
  }

  // Returns { source: 'online'|'local', daily, allTime, endless, dayKey }
  async function getBoards(limit = TOP_N) {
    const dayKey = ptDayKey(new Date(now()));
    if (online) {
      const lim = Math.min(TOP_N, limit);
      const [dRes, aRes] = await Promise.all([
        call('/v1/games/rocket-watch/board?board=daily&limit=' + lim),
        call('/v1/games/rocket-watch/board?board=alltime&limit=' + lim),
      ]);
      if (dRes.ok && aRes.ok) {
        return { source: 'online', dayKey: dRes.period, resetsInMs: dRes.resetsInMs, daily: dRes.entries, allTime: aRes.entries, endless: localBoard('endless', limit, dayKey) };
      }
      if (dRes.error === 'offline' || aRes.error === 'offline') online = false;
    }
    return { source: 'local', dayKey, daily: localBoard('daily', limit, dayKey), allTime: localBoard('alltime', limit, dayKey), endless: localBoard('endless', limit, dayKey) };
  }

  return {
    get online() { return online; },
    endpoint,
    getIdentity, setUsername, startRun, submitRun, getBoards,
    get ticket() { return ticket; },
  };
}

function configuredEndpoint() {
  if (typeof document === 'undefined') return '';
  const m = document.querySelector('meta[name="rw-board-api"]');
  return m ? String(m.getAttribute('content') || '').trim() : '';
}
function normalizeEndpoint(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const localPage = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    if (u.protocol !== 'https:' && !(localPage && u.protocol === 'http:')) return '';
    return u.origin;
  } catch (e) { return ''; }
}

// ---------- DOM rendering (textContent only, no innerHTML) ----------
const BOARD_TITLES = { daily: 'Daily', allTime: 'All Time', endless: 'Endless' };

export function renderBoards(root, data, active = 'daily') {
  const doc = root.ownerDocument;
  root.textContent = '';
  root.classList.add('rw-lb');
  const tabs = doc.createElement('div'); tabs.className = 'rw-lb-tabs'; tabs.setAttribute('role', 'tablist');
  const list = doc.createElement('ol'); list.className = 'rw-lb-list';
  const note = doc.createElement('p'); note.className = 'rw-lb-note';
  const draw = (key) => {
    [...tabs.children].forEach((b) => b.setAttribute('aria-selected', b.dataset.board === key ? 'true' : 'false'));
    list.textContent = '';
    const rows = data[key] || [];
    if (!rows.length) { const li = doc.createElement('li'); li.className = 'rw-lb-empty'; li.textContent = 'No scores yet. Be the first.'; list.appendChild(li); }
    for (const e of rows) {
      const li = doc.createElement('li');
      const r = doc.createElement('span'); r.className = 'rw-lb-rank'; r.textContent = String(e.rank);
      const n = doc.createElement('span'); n.className = 'rw-lb-name'; n.textContent = String(e.username || '');
      const s = doc.createElement('span'); s.className = 'rw-lb-score';
      s.textContent = key === 'endless' ? 'Wave ' + e.endlessWave + ' | ' + Number(e.score).toLocaleString('en-US') : Number(e.score).toLocaleString('en-US');
      li.append(r, n, s); list.appendChild(li);
    }
    note.textContent = (data.source === 'local' ? 'Saved on this device. ' : 'Global board. ') + (key === 'daily' ? 'Daily resets at midnight Pacific.' : key === 'endless' ? 'Ranked by highest Endless wave, then score.' : 'Best 100 wave runs.');
  };
  for (const key of ['daily', 'allTime', 'endless']) {
    const b = doc.createElement('button'); b.type = 'button'; b.className = 'rw-lb-tab'; b.dataset.board = key; b.setAttribute('role', 'tab');
    b.textContent = BOARD_TITLES[key];
    b.addEventListener('click', () => draw(key));
    tabs.appendChild(b);
  }
  root.append(tabs, list, note);
  draw(active);
}

// Username + submit form for the Game Over / Victory screen.
export function renderSubmitForm(root, lb, run, onDone) {
  const doc = root.ownerDocument;
  root.textContent = '';
  const wrap = doc.createElement('div'); wrap.className = 'rw-lb-submit';
  const label = doc.createElement('label'); label.className = 'rw-lb-label'; label.textContent = 'Username';
  const input = doc.createElement('input'); input.maxLength = 16; input.autocomplete = 'off'; input.autocapitalize = 'off'; input.spellcheck = false;
  input.value = lb.getIdentity().username || '';
  label.appendChild(input);
  const hint = doc.createElement('p'); hint.className = 'rw-lb-note'; hint.textContent = 'Please use a handle, not your real name or other personal information.';
  const btn = doc.createElement('button'); btn.type = 'button'; btn.className = 'rw-lb-btn'; btn.textContent = 'Submit score';
  const msg = doc.createElement('p'); msg.className = 'rw-lb-msg'; msg.setAttribute('aria-live', 'polite');
  input.addEventListener('input', () => { const v = input.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16); if (v !== input.value) input.value = v; });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const r = await lb.submitRun(run, input.value);
    btn.disabled = false;
    msg.className = 'rw-lb-msg ' + (r.ok ? 'ok' : 'err');
    if (!r.ok) { msg.textContent = r.message || usernameHint(r.error); return; }
    const where = r.source === 'local' ? ' on this device' : '';
    const parts = [];
    if (r.dailyRank) parts.push('#' + r.dailyRank + ' Daily');
    if (r.allTimeRank) parts.push('#' + r.allTimeRank + ' All Time');
    if (r.endlessRank) parts.push('#' + r.endlessRank + ' Endless');
    msg.textContent = 'Placed ' + parts.join(', ') + where + ' as ' + r.username + '.';
    if (onDone) onDone(r);
  });
  wrap.append(label, hint, btn, msg);
  root.appendChild(wrap);
}
