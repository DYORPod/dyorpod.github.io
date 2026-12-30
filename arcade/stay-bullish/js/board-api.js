// Global leaderboard client (Phase 2, local build). Talks only to the one leaderboard origin named in index.html
// (meta sb-board-api). Empty or missing means the global board is off and the game stays device only, as before.
// No cookies (credentials omitted), no referrer, no trackers. Every call fails soft, so the game never depends on it.
import { USERNAME_RE, boardLabel, cleanPlayerToken } from './username.js?v=1230';
import { USERNAME_FORMAT_MESSAGE } from '../../shared/username-rules.js';
export const INITIALS_RE = /^[A-Z0-9]{3}$/;
const START_TIMEOUT_MS = 1500, CALL_TIMEOUT_MS = 4000;

function configuredOrigin() {
  const m = document.querySelector('meta[name="sb-board-api"]');
  const raw = m ? String(m.getAttribute('content') || '').trim() : '';
  if (!raw) return '';
  try {
    const u = new URL(raw);
    const localPage = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    // Production needs https. Plain http is accepted only when the page itself runs on this computer (local testing).
    if (u.protocol !== 'https:' && !(localPage && u.protocol === 'http:')) return '';
    return u.origin;
  } catch (e) { return ''; }
}

export function cleanInitials(raw) { const s = String(raw || '').trim().toUpperCase(); return INITIALS_RE.test(s) ? s : null; }

function failShape(data, status) {
  return {
    ok: false,
    error: data && typeof data.error === 'string' ? data.error : 'server_error',
    status,
    message: data && typeof data.message === 'string' ? data.message : '',
  };
}

export function createBoardApi() {
  const origin = configuredOrigin();
  async function call(path, body, timeoutMs) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : 0;
    const init = { method: body ? 'POST' : 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', mode: 'cors', signal: ctl ? ctl.signal : undefined };
    if (body) { init.headers = { 'Content-Type': 'application/json' }; init.body = JSON.stringify(body); }
    try {
      const res = await fetch(origin + path, init); // guardrail-allow: leaderboard-endpoint
      let data = null; try { data = await res.json(); } catch (e) { data = null; }
      if (!data || typeof data !== 'object') return { ok: false, error: res.status === 404 ? 'not_found' : 'offline', status: res.status, message: '' };
      if (!res.ok || data.ok !== true) return failShape(data, res.status);
      data.status = res.status;
      return data;
    } catch (e) { return { ok: false, error: 'offline', status: 0, message: '' }; }
    finally { if (timer) clearTimeout(timer); }
  }
  return {
    enabled: !!origin,
    // Ticket for one Daily or Endless run. Returns null when the board is off or unreachable, and the run is device only.
    async start(mode) {
      if (!origin) return null;
      const r = await call('/v1/run/start', { mode }, START_TIMEOUT_MS);
      if (!r.ok || typeof r.runId !== 'string' || typeof r.sig !== 'string') return null;
      if (mode === 'endless' && !Number.isInteger(r.seed)) return null;
      if (mode === 'daily' && !/^\d{8}$/.test(String(r.dayKey))) return null;
      return { runId: r.runId, sig: r.sig, mode, seed: r.seed, dayKey: r.dayKey, gameVersion: r.gameVersion, expiresAt: r.expiresAt };
    },
    // The server replays the log and computes the score itself. claimedScore only lets it reject a mismatch.
    async finish(ticket, identity, log, claimedScore) {
      if (!origin || !ticket) return { ok: false, error: 'offline', status: 0, message: '' };
      const id = identity && typeof identity === 'object' ? identity : { initials: identity };
      const body = { runId: ticket.runId, sig: ticket.sig, log };
      if (typeof id.username === 'string' && id.username) body.username = id.username;
      if (typeof id.playerToken === 'string' && id.playerToken) body.playerToken = id.playerToken;
      if (typeof id.initials === 'string' && id.initials) body.initials = id.initials;
      if (Number.isInteger(claimedScore)) body.claimedScore = claimedScore;
      if (typeof ticket.gameVersion === 'string') body.gameVersion = ticket.gameVersion;
      return call('/v1/run/finish', body, CALL_TIMEOUT_MS);
    },
    async board(mode, limit) {
      if (!origin) return { ok: false, error: 'off' };
      const r = await call('/v1/board?mode=' + (mode === 'daily' ? 'daily' : 'endless') + '&limit=' + (limit || 10), null, CALL_TIMEOUT_MS);
      if (!r.ok) return r;
      const entries = Array.isArray(r.entries) ? r.entries.filter((e) => {
        if (!e || !Number.isFinite(e.score)) return false;
        const label = boardLabel(e);
        return !!(label && (USERNAME_RE.test(label) || INITIALS_RE.test(label)));
      }).slice(0, 50) : [];
      return { ok: true, entries, period: r.period, label: r.label, resetsInMs: r.resetsInMs };
    },
    async checkUsername(username) {
      if (!origin) return { ok: false, error: 'off', status: 0, message: '' };
      return call('/v1/username/check?username=' + encodeURIComponent(String(username || '')), null, CALL_TIMEOUT_MS);
    },
    async claimUsername(username, playerToken) {
      if (!origin) return { ok: false, error: 'offline', status: 0, message: '' };
      const body = { username };
      const tok = cleanPlayerToken(playerToken);
      if (tok) body.playerToken = tok;
      return call('/v1/username/claim', body, CALL_TIMEOUT_MS);
    },
    async restoreUsername(playerToken) {
      if (!origin) return { ok: false, error: 'offline', status: 0, message: '' };
      const tok = cleanPlayerToken(playerToken);
      if (!tok) return { ok: false, error: 'not_found', status: 404, message: '' };
      return call('/v1/username/restore', { playerToken: tok }, CALL_TIMEOUT_MS);
    },
  };
}

// Player facing words for each server answer. Plain sentences, no dashes.
export function statusText(err, mode, message) {
  if (message && (err === 'rename_cooldown' || err === 'cooldown' || err === 'rate_limited')) return message;
  switch (err) {
    case 'initials':
    case 'format': return USERNAME_FORMAT_MESSAGE;
    case 'blocked':
    case 'reserved':
    case 'username': return 'That username isn’t allowed. Try another.';
    case 'username_taken':
    case 'taken': return 'That username is already taken. Try another.';
    case 'rename_cooldown':
    case 'cooldown': return message || 'You can change this username again later.';
    case 'version': return 'The game was updated. Reload the page to use the global board.';
    case 'ticket_used': return 'This run was already sent.';
    case 'ticket_expired': return 'This run is too old to send. Fly again to post a score.';
    case 'daily_over': return 'Today’s board closed at midnight Pacific. Your score is saved on this device.';
    case 'rate_limited': return message || 'Too many tries. Wait a few minutes and fly again.';
    case 'offline': return 'Global board is offline. Your score is saved on this device.';
    case 'ticket': return 'This run could not be matched. Your score is saved on this device.';
    case 'unexpected_field': return 'The leaderboard is updating. Try again in a moment.';
    default: return 'This score could not be verified, so it was not added. It is saved on this device.';
  }
}
