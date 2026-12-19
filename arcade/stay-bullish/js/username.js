// Custom usernames for the global board. Format, reserved names, and blocked language are checked here for
// instant feedback. The leaderboard server remains the authority on claim, uniqueness, and filtering.
export const USERNAME_MIN = 3, USERNAME_MAX = 16;
export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,14}[A-Za-z0-9]$/;
const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{8,256}$/;
const LEET = { 0: 'O', 1: 'I', 2: 'Z', 3: 'E', 4: 'A', 5: 'S', 6: 'G', 7: 'T', 8: 'B', 9: 'G' };

// Short tokens from the live initials filter, plus full words that 3 to 16 character names can spell out.
const BLOCK_EXACT = [
  'ASS', 'SEX', 'FUK', 'FCK', 'FUC', 'FUX', 'PHK', 'SHT', 'SHI', 'CNT', 'KNT', 'CUM', 'KUM', 'TIT', 'TTS',
  'DIK', 'DIC', 'DIX', 'COK', 'COC', 'KKK', 'NIG', 'NGR', 'NGA', 'FAG', 'FGT', 'DYK', 'JEW', 'JAP', 'WTF',
  'WTH', 'POR', 'PRN', 'HOR', 'SLT', 'SLU', 'GAY', 'VAG', 'KOK', 'PUS', 'PSY', 'ANL', 'ANS', 'BJT', 'JIZ',
  'JZZ', 'SMD', 'STD', 'RAP', 'KKX', 'SPK', 'WOP', 'KYK', 'PIS', 'POO', 'PEE', 'DMN', 'HEL', 'KYS', 'SUC',
  'SUK', 'TWT', 'XXX', 'BRA', 'HOE', 'HO3', 'NUT', 'SAC', 'FAP', 'JERK', 'DIE', 'KIL', 'GUN',
];
const BLOCK_SEVERE = [
  'NIGG', 'NIGR', 'NIGGA', 'NIGGER', 'FAGG', 'FAGGOT', 'FAGOT', 'KKK', 'HITLER', 'NAZI', 'RAPIST',
  'PEDO', 'PEDOPHILE', 'KIKE', 'CHINK', 'SPIC', 'WETBACK', 'GOOK', 'TRANNY', 'RETARD', 'RAGHEAD',
];
const BLOCK_WORDS = [
  'FUCK', 'SHIT', 'BITCH', 'BASTARD', 'ASSHOLE', 'DICK', 'COCK', 'PUSSY', 'CUNT', 'SLUT', 'WHORE',
  'PORN', 'PENIS', 'VAGINA', 'ANUS', 'SEMEN', 'DILDO', 'TWAT', 'WANK', 'JIZZ', 'CUMSHOT',
  'FAGGOT', 'NIGGER', 'NIGGA', 'RETARD', 'TRANNY', 'KIKE', 'CHINK', 'SPIC', 'NEGRO',
];
// Whole token only, so snip and catnip stay allowed.
const BLOCK_TOKENS = ['ADOLF', 'ADOLPH', 'HONKY', 'GYPSY', 'CRACKER', 'NIP'];
const RESERVED = [
  'DYOR', 'DYORPOD', 'ADMIN', 'MOD', 'MODERATOR', 'OFFICIAL', 'STAFF', 'PETEY', 'PETEYK', 'PETER',
  'KNOCHEL', 'OWNER', 'SYSTEM', 'SUPPORT', 'HELP',
];

export function foldName(raw) {
  return String(raw || '').toUpperCase().split('').map((c) => LEET[c] || c).join('').replace(/[_-]/g, '');
}

export function formatUsername(raw) {
  const s = String(raw || '').trim();
  if (s.length < USERNAME_MIN || s.length > USERNAME_MAX) return { ok: false, error: 'format' };
  if (!USERNAME_RE.test(s)) return { ok: false, error: 'format' };
  return { ok: true, username: s };
}

function nameTokens(raw) {
  return String(raw || '').split(/[_-]+/).map((part) => foldName(part)).filter(Boolean);
}

function blockedFolded(folded, raw) {
  if (!folded) return false;
  if (BLOCK_EXACT.includes(folded) || BLOCK_WORDS.includes(folded) || BLOCK_SEVERE.includes(folded) || BLOCK_TOKENS.includes(folded)) return true;
  for (const w of BLOCK_SEVERE) if (folded.includes(w)) return true;
  for (const w of BLOCK_WORDS) if (w.length >= 4 && folded.includes(w)) return true;
  for (const tok of nameTokens(raw)) if (BLOCK_TOKENS.includes(tok)) return true;
  // Short severe fragments still catch leetspeak spellings inside a longer handle.
  for (const w of ['NIG', 'FAG', 'KKK', 'FGT']) if (folded.includes(w)) return true;
  return false;
}

function reservedFolded(folded) {
  if (!folded) return false;
  for (const w of RESERVED) {
    if (folded === w) return true;
    if (w.length >= 4 && folded.includes(w)) return true;
  }
  return false;
}

export function validateUsername(raw) {
  const fmt = formatUsername(raw);
  if (!fmt.ok) return fmt;
  const folded = foldName(fmt.username);
  if (reservedFolded(folded)) return { ok: false, error: 'reserved' };
  if (blockedFolded(folded, fmt.username)) return { ok: false, error: 'blocked' };
  return { ok: true, username: fmt.username };
}

export function cleanPlayerToken(raw) {
  const s = String(raw || '').trim();
  return TOKEN_RE.test(s) ? s : '';
}

export function namesMatch(a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase() && !!String(a || '').trim();
}

export function boardLabel(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const u = typeof entry.username === 'string' ? entry.username.trim() : '';
  if (u) return u.slice(0, USERNAME_MAX);
  const i = typeof entry.initials === 'string' ? entry.initials.trim() : '';
  return i.slice(0, USERNAME_MAX);
}

export function usernameHint(err) {
  switch (err) {
    case 'format': return 'Use 3 to 16 letters, numbers, _ or -. Start and end with a letter or number.';
    case 'blocked':
    case 'reserved': return 'That username isn\'t allowed. Try another.';
    case 'username_taken':
    case 'taken': return 'That username is already taken. Try another.';
    case 'offline': return 'Username service is offline. You can still play.';
    case 'rate_limited': return 'Too many tries. Wait a few minutes and try again.';
    default: return 'That username isn\'t allowed. Try another.';
  }
}
