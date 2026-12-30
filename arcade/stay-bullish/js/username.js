// Shared Arcade username rules. Instant client feedback only; the Worker is authoritative.
import { USERNAME_MAX, checkUsername, formatUsernameName, USERNAME_FORMAT_MESSAGE, normalizeUsername } from '../../shared/username-rules.js';
export { USERNAME_MIN, USERNAME_MAX, USERNAME_RE, sanitizeUsernameInput } from '../../shared/username-rules.js';
const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{8,256}$/;

export function formatUsername(raw) {
  return formatUsernameName(raw);
}

export function validateUsername(raw) {
  const r = checkUsername(raw);
  return r.ok ? { ok: true, username: r.username } : { ok: false, error: r.reason };
}

export function cleanPlayerToken(raw) {
  const s = String(raw || '').trim();
  return TOKEN_RE.test(s) ? s : '';
}

export function namesMatch(a, b) {
  return normalizeUsername(a || '').toLowerCase() === normalizeUsername(b || '').toLowerCase() && !!String(a || '').trim();
}

export function boardLabel(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const u = typeof entry.username === 'string' ? entry.username.trim() : '';
  if (u) return Array.from(u).slice(0, USERNAME_MAX).join('');
  const i = typeof entry.initials === 'string' ? entry.initials.trim() : '';
  return Array.from(i).slice(0, USERNAME_MAX).join('');
}

export function usernameHint(err) {
  switch (err) {
    case 'format': return USERNAME_FORMAT_MESSAGE;
    case 'blocked':
    case 'reserved': return 'That username isn’t allowed. Try another.';
    case 'username_taken':
    case 'taken': return 'That username is already taken. Try another.';
    case 'offline': return 'Username service is offline. You can still play.';
    case 'rate_limited': return 'Too many tries. Wait a few minutes and try again.';
    default: return 'That username isn’t allowed. Try another.';
  }
}
