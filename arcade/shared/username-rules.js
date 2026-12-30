// DYOR Arcade usernames (Petey, Dec 30, 2026, 3:17 PM PT): allow normal names and handles;
// block only profanity, slurs, racism and bigotry. The Worker is authoritative.
// Keep the Worker copy (src/names.js) and the site copy (arcade/shared/username-rules.js) identical.

export const USERNAME_MIN = 3, USERNAME_MAX = 16;

const INVISIBLE = /[\p{Cc}\p{Cf}\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180F\u3164\uFE00-\uFE0F\uFFA0]/gu;
const FORMAT = /^(?=.*[\p{L}\p{Nd}])(?!.*(?:^|[^\p{L}\p{M}])\p{M})(?!.*\p{M}{3})[\p{L}\p{M}\p{Nd} _.-]+$/u;

// Unicode letters (including accents), digits, spaces, underscores, periods and hyphens.
// Length is counted in Unicode code points.
export const USERNAME_RE = {
  test(value) {
    if (typeof value !== 'string') return false;
    const n = Array.from(value).length;
    return !/\p{M}{3,}/u.test(value.normalize('NFD')) && n >= USERNAME_MIN && n <= USERNAME_MAX && FORMAT.test(value) && value.search(INVISIBLE) === -1;
  }
};

export const USERNAME_FORMAT_MESSAGE =
  'Use 3 to 16 characters: letters (including accents), numbers, spaces, _ . or -. No profanity, slurs or hate speech.';

const MESSAGES = {
  format: USERNAME_FORMAT_MESSAGE,
  blocked: 'That username is not allowed. Please choose another.',
  reserved: 'That username is not allowed. Please choose another.',
};

// Remove HTML tags, control characters and invisible formatting characters.
export function sanitizeUsernameInput(raw) {
  let s = String(raw == null ? '' : raw);
  s = s.replace(/\s/gu, ' ');
  let previous;
  do {
    previous = s;
    s = s.replace(/<[^<>]*>/g, '');
  } while (s !== previous);
  return s.replace(INVISIBLE, '').replace(/[<>]/g, '');
}

export function normalizeUsername(raw) {
  return sanitizeUsernameInput(raw).normalize('NFKC').replace(/\s+/gu, ' ').replace(INVISIBLE, '').trim();
}

// Legacy initials compatibility wrapper. Same moderation rules as every other username.
export const INITIALS_RE = /^[A-Z0-9]{3}$/;

// ---------- moderation normalization ----------
const SPECIAL = {
  'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'ı': 'i', 'þ': 'th',
  // Common Cyrillic and Greek lookalikes, used only for moderation.
  'а': 'a', 'в': 'b', 'е': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p',
  'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ї': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd',
  'һ': 'h', 'ԛ': 'q', 'ԝ': 'w', 'α': 'a', 'β': 'b', 'ε': 'e', 'η': 'n', 'ι': 'i', 'κ': 'k',
  'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ω': 'w'
};
const LEET = { '0': 'o', '2': 'z', '3': 'e', '4': 'a', '5': 's', '6': 'g', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i', '|': 'l' };

function plain(s) {
  return String(s).normalize('NFKC').normalize('NFKD').replace(/\p{M}/gu, '')
    .toLowerCase().split('').map((c) => SPECIAL[c] || c).join('');
}
function leet(s, one) {
  return s.split('').map((c) => (c === '1' ? one : (LEET[c] || c))).join('');
}

// Allow repeated letters (fuuuuck) while preserving doubled letters that distinguish different words.
function pattern(word) {
  let out = '';
  for (let i = 0; i < word.length;) {
    let j = i + 1;
    while (j < word.length && word[j] === word[i]) j++;
    const c = word[i]; // dictionary terms contain only letters and digits
    const count = j - i;
    out += c + (count === 1 ? '+' : '{' + count + ',}');
    i = j;
  }
  return out;
}

// Unambiguous terms that remain profanity or slurs when attached to other letters.
const STRONG = [
  'fuck', 'phuck', 'motherfucker', 'fucker', 'fvck',
  'nigger', 'nigga', 'nigguh', 'niggah', 'niglet',
  'faggot', 'asshole', 'arsehole', 'bitch', 'biatch',
  'wetback', 'raghead', 'towelhead', 'jigaboo', 'jiggaboo', 'pickaninny',
  'shithead', 'bullshit', 'dumbass', 'jackass', 'dipshit', 'dickhead', 'cocksucker',
  'heilhitler', 'siegheil', 'whitepower', 'whitepride', 'whitesupremacy', 'bloodandsoil'
];

// Short or ambiguous terms: only blocked as whole words or obvious compounds.
const WORDS = [
  // profanity
  'ass', 'asses', 'arse', 'arses', 'assholes', 'arseholes',
  'shit', 'shits', 'shitty', 'shitting', 'shitter', 'shite', 'shited', 'shitass', 'shitface',
  'fuk', 'fuks', 'fck', 'fk', 'fuking', 'fuker', 'fuc', 'fux', 'fcuk',
  'bastard', 'bastards', 'bitch', 'bitches', 'bitching', 'bitchy',
  'cunt', 'cunts', 'cunting', 'twat', 'twats', 'wanker', 'wankers', 'wank',
  'dick', 'dicks', 'dickhead', 'dicksucker', 'cock', 'cocks', 'cok', 'prick', 'pricks',
  'pussy', 'pussies', 'penis', 'penises', 'vagina', 'vaginas', 'dildo', 'dildos',
  'whore', 'whores', 'slut', 'sluts', 'slutty', 'skank', 'skanks',
  'porn', 'porno', 'pornography', 'jizz', 'jizzing', 'cum', 'cumming', 'cumshot',
  'blowjob', 'blowjobs', 'handjob', 'rimjob', 'bollocks', 'douche', 'douchebag', 'douchebags',
  'piss', 'pissed', 'pissing', 'tits', 'titties', 'titty', 'boobs', 'clit',
  'stfu', 'gtfo', 'lmfao', 'mf', 'mofo', 'mofos', 'wtf',
  'puta', 'puto', 'putas', 'mierda', 'pendejo', 'pendeja', 'cabron', 'chinga', 'chingada',
  // racial, ethnic, religious and other bigoted slurs
  'nig', 'nigs', 'nigg', 'niggas', 'niggers', 'negro', 'negros', 'negroes',
  'kike', 'kikes', 'kyke', 'kykes', 'hymie', 'heeb', 'heebs',
  'chink', 'chinks', 'chinky', 'gook', 'gooks', 'spic', 'spics', 'spick', 'spicks',
  'paki', 'pakis', 'coon', 'coons', 'coonass', 'darkie', 'darkies', 'darky',
  'beaner', 'beaners', 'golliwog', 'porchmonkey', 'junglebunny', 'cameljockey', 'zipperhead',
  'redskin', 'redskins', 'halfbreed', 'chinaman', 'chinamen', 'squaw', 'squaws',
  'wop', 'wops', 'dago', 'dagos', 'jap', 'japs', 'kraut', 'krauts', 'towelheads',
  'gyppo', 'gyppos', 'pikey', 'pikeys', 'honky', 'honkies',
  'fag', 'fags', 'fagg', 'faggit', 'faggots', 'fagot', 'dyke', 'dykes', 'tranny', 'trannies',
  'trannie', 'shemale', 'shemales', 'retard', 'retards', 'retarded', 'mongoloid', 'spaz', 'spastic',
  'lesbo', 'lesbos', 'heeb', 'nazi', 'nazis', 'neonazi', 'neonazis', 'kkk', 'hitler', 'heil',
  'swastika', 'swastikas', 'klan', 'rahowa', '1488', '8814', '14words', '88hh', 'hh88',
  'maricon', 'maricones', 'sudaca', 'sudacas', 'negrata'
];

// Neutral identity and religious terms are not slurs. Only hostile combinations are blocked.
const GROUPS = [
  'jew', 'jews', 'jewish', 'muslim', 'muslims', 'islam', 'christian', 'christians',
  'hindu', 'hindus', 'sikh', 'sikhs', 'black', 'blacks', 'white', 'whites',
  'asian', 'asians', 'arab', 'arabs', 'latino', 'latinos', 'mexican', 'mexicans',
  'gay', 'gays', 'lesbian', 'lesbians', 'trans', 'transes', 'queer', 'queers',
  'women', 'disabled', 'immigrants', 'immigrant'
];
const HATE_PREFIXES = [
  'kill', 'killall', 'killthe', 'killallthe', 'killyour', 'hate', 'ihate', 'hateall', 'hatethe',
  'deathto', 'deathtoall', 'death2', 'gas', 'gasthe', 'fuckall', 'exterminate', 'burn', 'burnall',
  'hang', 'hangall', 'lynch', 'lynchall', 'nigger', 'dirty'
];
const HATE_SUFFIXES = ['mustdie', 'shoulddie', 'godie', 'areinferior', 'arevermin', 'areanimals', 'gohome', 'getout'];
const PHRASES = [
  'white power', 'white pride', 'white supremacy', 'white supremacist', 'white supremacists',
  'heil hitler', 'sieg heil', 'blood and soil', 'ku klux klan', 'proud boys',
  'fourteen words', 'jews out', 'jews not welcome', 'muslims out', 'go back to africa'
];

const PREFIXES = [
  'big', 'dumb', 'stupid', 'fat', 'little', 'mr', 'the', 'you', 'your', 'super', 'mega',
  'total', 'my', 'eat', 'holy', 'oh', 'so', 'ur', 'im', 'i', 'go', 'yo', 'real'
];
const SUFFIXES = ['you', 'off', 'head', 'heads', 'face', 'faces', 'hole', 'holes', 'king', 'boy', 'boys', 'lord', 'master', 'forever', 'sucker'];

const whole = new Set([...STRONG, ...WORDS]);
for (const p of PHRASES) whole.add(p.replace(/ /g, ''));

const dirtyHates = [];
for (const g of GROUPS) {
  for (const p of HATE_PREFIXES) dirtyHates.push(p + g);
  for (const p of ['die']) dirtyHates.push(p + g);
  for (const s of HATE_SUFFIXES) dirtyHates.push(g + s);
}
for (const h of dirtyHates) whole.add(h);

// Digits are literal for hate codes.
function termPattern(w) {
  return /^\d+$/.test(w) ? w : pattern(w);
}
const WHOLE_RE = new RegExp('^(?:' + [...whole].filter((w) => w !== 'fk' && w !== 'mf').map(termPattern).join('|') + ')$', 'u');

// Some longer terms are safe to detect inside lowercase compounds.
const STRONG_RE = new RegExp('(?:' + STRONG.map(pattern).join('|') + ')', 'u');

function matchesWhole(s) {
  if (!s) return false;
  if (s === '1488' || s === '8814') return true;
  return WHOLE_RE.test(s);
}

function matchesWord(s) {
  if (!s) return false;
  if (matchesWhole(s)) return true;
  // The ordinary verb "snigger" contains letters that also appear in a slur.
  if (STRONG_RE.test(s.replace(/snigg(?:er|ers|ered|ering)/g, '#'))) return true;

  // Japanese surnames such as Yamashita and the spelling "shitake" remain allowed.
  if (/(?:^|bull|dip|horse|ape|chicken|holy|big|dumb|fat|little|the|oh|yo|super|mega|pieceof|eat|you)sh+i+t+(?:s|ty|ting|ter|e|head|heads|face|ass|hole|holes|lord|bag|storm|show|pot|stack|forbrains|bird)?$/.test(s)) return true;

  // Obvious lowercase compounds such as "bigass" and "cuntface".
  for (const p of PREFIXES) {
    if (s.startsWith(p) && s.length > p.length + 2) {
      const rest = s.slice(p.length);
      if (rest.length >= 3 && matchesWhole(rest)) return true;
    }
  }
  for (const suf of SUFFIXES) {
    if (s.endsWith(suf) && s.length > suf.length + 2) {
      const head = s.slice(0, s.length - suf.length);
      if (head.length >= 3 && matchesWhole(head)) return true;
    }
  }
  return false;
}

function variants(token) {
  const out = new Set([token]);
  for (const one of ['i', 'l']) out.add(leet(token, one));
  // Numeric prefixes/suffixes are usually just numbers: Mike22, 22Mike, ass123.
  const trimmed = token.replace(/^\d+/, '').replace(/\d+$/, '');
  if (trimmed && trimmed !== token) {
    out.add(trimmed);
    for (const one of ['i', 'l']) out.add(leet(trimmed, one));
  }
  return [...out];
}

function splitParts(username) {
  return String(username).split(/[\s_.@$!|*\-]+/u).filter(Boolean);
}
function camelParts(part) {
  return part
    .replace(/([\p{Ll}])([\p{Lu}])/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(' ')
    .filter(Boolean);
}

export function hasBlockedLanguage(username) {
  const original = String(username).normalize('NFKC');

  // Numeric hate codes are checked before digits are folded into letters.
  const numeric = original.match(/\d+/g) || [];
  if (numeric.some((n) => n === '1488' || n === '8814')) return true;

  // Translate symbol-based leetspeak inside a word before splitting (sh!t, $hit, @ss).
  const moderated = original.replace(/[@$!]/g, (c) => ({ '@': 'a', '$': 's', '!': 'i' })[c]);
  const parts = splitParts(moderated);

  const checkSequence = (sequence) => {
    // Every contiguous run is checked as a whole word or phrase. This catches
    // f u c k, fu.ck, fu ck and white_power without joining partial innocent words.
    for (let i = 0; i < sequence.length; i++) {
      let joined = '';
      for (let j = i; j < sequence.length; j++) {
        joined += plain(sequence[j]);
        for (const v of variants(joined)) {
          if (i === j) {
            if (matchesWord(v)) return true;
          } else if (matchesWhole(v)) {
            return true;
          }
        }
      }
    }
    return false;
  };

  if (checkSequence(parts)) return true;

  const camel = parts.flatMap(camelParts);
  if (camel.length !== parts.length && checkSequence(camel)) return true;

  // Letter/digit boundaries: 123fuck, mike-ass, Mike88ass.
  const alphaNumeric = camel.flatMap((p) => p.split(/(\p{Nd}+)/u).filter(Boolean));
  for (const p of alphaNumeric) {
    const x = plain(p);
    if (!/^\d+$/.test(x) && matchesWord(x)) return true;
  }
  return false;
}

// Returns { ok: true, username, handleKey } or { ok: false, reason: 'format'|'blocked', message }.
export function checkUsername(raw) {
  const bad = (reason) => ({ ok: false, reason, message: MESSAGES[reason] });
  if (typeof raw !== 'string') return bad('format');
  if (raw.length > 256) return bad('format');
  const username = normalizeUsername(raw);
  if (!USERNAME_RE.test(username)) {
    // Report disguised profanity using symbols as blocked; it is rejected either way.
    if (username && hasBlockedLanguage(username.replace(/[@$!|*]/g, (c) => ({ '@': 'a', '$': 's', '!': 'i', '|': 'l', '*': 'u' })[c]))) return bad('blocked');
    return bad('format');
  }
  if (hasBlockedLanguage(username)) return bad('blocked');
  return { ok: true, username, handleKey: username.toLowerCase() };
}

export function formatUsernameName(raw) {
  const bad = { ok: false, error: 'format' };
  if (typeof raw !== 'string' || raw.length > 256) return bad;
  const username = normalizeUsername(raw);
  return USERNAME_RE.test(username) ? { ok: true, username } : bad;
}

export function checkInitials(raw) {
  if (typeof raw !== 'string') return { ok: false, reason: 'initials' };
  const c = checkUsername(raw);
  if (!c.ok) return { ok: false, reason: 'initials' };
  const initials = c.username.toUpperCase();
  return INITIALS_RE.test(initials) ? { ok: true, initials } : { ok: false, reason: 'initials' };
}
