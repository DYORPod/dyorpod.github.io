// Rocket Watch: Defend the Signal. Renderer, input, UI, save and resume.
import * as S from './sim.js?v=105';
import { createAudio } from './audio.js?v=1230';
import { encodeSaveCode, decodeSaveCode } from './savecode.js';
import { createLeaderboard, renderBoards, renderSubmitForm } from './leaderboard-ui.js?v=1230';
import { readProfile } from '../shared/profile.js?v=1230';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'dyor-rocket-watch-run-v1';
const BEST_KEY = 'dyor-rocket-watch-best-v1';
const PREF_KEY = 'dyor-rocket-watch-prefs-v1';
function motionReduced() {
  const os = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const profile = readProfile();
    if (profile.reducedSet && typeof profile.reduced === 'boolean') return profile.reduced;
  } catch (e) { /* use the device setting */ }
  return !!os;
}
const reduceMotion = motionReduced();
const EMBED = document.documentElement.classList.contains('embed') || /[?&]embed=1/.test(location.search) || window.self !== window.top;
if (EMBED) document.documentElement.classList.add('embed');
function tellParent(type) {
  if (window.self === window.top) return;
  try { parent.postMessage({ source: 'dyor-arcade', type: type, game: 'rocket-watch' }, location.origin); } catch (e) { /* parent can ignore */ }
}

const COL = {
  bg: '#061821', deep: '#040F14', bg2: '#0A2630', el: '#0E2F3A', brand: '#13A9A6', bright: '#31D1C6',
  gold: '#E4B048', t1: '#F5FAFA', t2: '#A8BCC1', mark: '#0BA3A8', violet: '#B39DFF', emerald: '#34D399',
  blue: '#60A5FA', pink: '#F472B6', coral: '#FF6F61', line: '#20404A',
};
const TOWER_ROLE = {
  fact: 'Rapid single target shots',
  source: 'Splash blast hits groups',
  note: 'Slows crowds and sees hidden',
  boost: 'Boosts nearby towers, adds Focus',
  research: 'Generates Focus, does not attack',
  arc: 'Chain lightning to several foes',
  correction: 'Burns armor and high HP foes',
  redflag: 'Marks foes and strips armor',
  verifier: 'Long range railgun, sees hidden',
};
const TOWER_TAG = { fact: 'Rapid', source: 'Splash', note: 'Slow', boost: 'Aura', research: 'Focus', arc: 'Chain', correction: 'Burn', redflag: 'Mark', verifier: 'Sniper' };
const SEES_HIDDEN = { note: 'Sees hidden from the start', verifier: 'Sees hidden from the start', fact: 'Sees hidden after Long Lens or Lightning Desk', redflag: 'Sees hidden after Expose' };
const ENEMY_TRAIT = {
  whisper: 'Tiny leftover layer. Cheap pops.',
  rumor: 'Splits into 2 Whispers.',
  noise: 'Splits into 2 Rumors.',
  fud: 'Slow cloud, 3 layers.',
  spam: 'Fast sprinter. Community Note helps.',
  headline: 'Armor 2. Needs piercing damage.',
  echo: 'Speeds up nearby noise.',
  deepfake: 'Stealth. Needs a camo tower.',
  botnet: 'Swarm speeds up in packs and on deaths.',
  astroturf: 'Astroturf Shield cuts damage by 40 percent.',
  ragebait: 'Rage Bait enrages and sprints under half HP.',
  firewall: 'Firewall. Heavy armor. Needs piercing damage.',
  copycat: 'Copycat splits into fast decoys.',
  copydecoy: 'Fast leftover decoy.',
  drumbeat: 'Boss. Speeds nearby enemies.',
  echochamber: 'Boss. Spawns Echoes.',
  juggernaut: 'Boss. Spawns hidden Deepfakes.',
  blackout: 'Boss. Jams a tower and dumps Spam.',
};
const ENEMY_COUNTER = {
  whisper: 'Any cheap tower',
  rumor: 'Splash or chain',
  noise: 'Splash or chain',
  fud: 'Signal Arc Cloud Breaker',
  spam: 'Community Note slow',
  headline: 'Fact Check Armor Pierce or Source Verifier',
  echo: 'Focus fire the Echo first',
  deepfake: 'Community Note or Source Verifier',
  botnet: 'Splash, chain, or slow',
  astroturf: 'Source Verifier Shield Shred',
  ragebait: 'Burst it before enrage',
  firewall: 'Source Verifier or Primary Source pierce',
  copycat: 'Splash the decoys',
  drumbeat: 'Save Focus for Strike',
  echochamber: 'Clear Echoes, then the boss',
  juggernaut: 'Bring camo for Deepfakes',
  blackout: 'Spread towers so a jam is not fatal',
};
const TOWER_ACCENT = { fact: '#31D1C6', source: '#B39DFF', note: '#34D399', boost: '#F5C542', research: '#FB923C', arc: '#38BDF8', correction: '#FB923C', redflag: '#F87171', verifier: '#A3E635' };
const TOWER_RING = TOWER_ACCENT;
const UNIT_SCALE = 1.18;
const ENEMY_EDGE = {
  whisper: '#FFD2CD', rumor: COL.pink, noise: COL.coral, fud: COL.coral, spam: COL.pink, headline: COL.pink,
  echo: COL.coral, deepfake: COL.pink, drumbeat: COL.coral, echochamber: COL.coral, juggernaut: COL.pink, blackout: COL.coral,
  botnet: '#F87171', astroturf: '#34D399', ragebait: '#FB923C', firewall: '#F5B942', copycat: '#C084FC', copydecoy: '#E9D5FF',
};
const BODY = '#223E48';

const audio = createAudio();

// ---------- App state ----------
let g = null;
let screen = 'title';
let speed = 1;
let paused = false;
let autoWave = false;
let acc = 0;
let lastTs = 0;
let selectedType = null;     // tower type picked in dock
let ghostPad = -1;           // pad previewed for placement
let hoverPad = -1;
let inspectPad = -1;
let unlockPad = -1;
let movingPad = -1;
let staleSaveNotice = '';
let drag = null;             // { type, x, y, pointerId, moved, fromDock }
let particles = [];
let floats = [];
let rings = [];
let towerVis = {};
let visClock = 0;
let lastVisTs = 0;
let holdFrame = false;
let shake = 0;
let bannerTimer = 0;
let toastTimer = 0;
let savedPillTimer = 0;
let autoStartAt = -1;
let recycleArm = -1;
let enemySelId = 0;        // live enemy selected on the board (0 = none)
let enemyInfoType = null;    // enemy type shown in the enemy details sheet
let dockInfoType = null;     // dock tower shown by press-and-hold details
let chipTipTimer = 0;
let lastCleared = 0;
let runBest = 0;
let runDayKey = null;
let runImported = false;
const lb = createLeaderboard();
let lostShown = false;
let runDayLabel = null;
let prefs = { autoWave: false };
try { prefs = Object.assign(prefs, JSON.parse(localStorage.getItem(PREF_KEY) || '{}')); } catch (e) {}
autoWave = !!prefs.autoWave;

// ---------- Canvas sizing ----------
const canvas = $('board');
const ctx = canvas.getContext('2d');
let view = { scale: 1, dpr: 1, w: 0, h: 0 };
const bossLabelLog = [];
function resize() {
  const stage = $('stage');
  const sw = stage.clientWidth, sh = stage.clientHeight;
  if (!sw || !sh) return;
  const scale = Math.min(sw / S.WORLD_W, sh / S.WORLD_H);
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  view = { scale, dpr, w: S.WORLD_W * scale, h: S.WORLD_H * scale };
  canvas.width = Math.round(view.w * dpr);
  canvas.height = Math.round(view.h * dpr);
}
window.addEventListener('resize', resize);
if (window.ResizeObserver) new ResizeObserver(() => resize()).observe($('stage'));

function toWorld(ev) {
  const r = canvas.getBoundingClientRect();
  // Use the live bounding rect so a pending layout change can never offset hit testing.
  return [(ev.clientX - r.left) * S.WORLD_W / r.width, (ev.clientY - r.top) * S.WORLD_H / r.height];
}

// ---------- Helpers ----------
function fmt(n) { return Math.floor(n).toLocaleString('en-US'); }
function modeName(m) { return m === 'daily' ? 'Daily' : m === 'endless' ? 'Endless Bonus' : 'Freeplay'; }
function ptToday() {
  // Display only. The real Daily seed will come from the server day key later.
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'short', day: 'numeric' }).formatToParts(new Date());
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  return { key: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date()), label: get('month') + ' ' + get('day') + ', ' + get('year') };
}
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; toastTimer = 120; }
function clearBanner() { $('banner').hidden = true; bannerTimer = 0; }
function showBanner(title, sub) { const b = $('banner'); b.textContent = title; if (sub) { const s = document.createElement('small'); s.textContent = sub; b.appendChild(s); } b.hidden = false; bannerTimer = 54; }

// ---------- Save / resume ----------
function saveRun() {
  if (!g) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: S.SIM_VERSION, savedAt: Date.now(), state: S.serialize(g), speed, autoWave, dayKey: runDayKey, dayLabel: runDayLabel, imported: runImported }));
    const p = $('savedPill'); p.hidden = false; savedPillTimer = 90;
  } catch (e) { /* storage unavailable */ }
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || typeof o !== "object" || o.v !== S.SIM_VERSION) {
      discardSave();
      staleSaveNotice = 'Your previous run was from an older version and could not be resumed. Start a new run to continue.';
      return null;
    }
    if (!o || typeof o !== 'object' || typeof o.state !== 'string') { discardSave(); return null; }
    const st = S.deserialize(o.state);
    if (!st) { discardSave(); return null; }
    return { meta: o, state: st };
  } catch (e) { discardSave(); return null; }
}
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
function discardSave() { clearSave(); }
function saveBest() {
  if (!g) return;
  try {
    const b = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    const k = g.mode;
    if (!b[k] || g.score > b[k].score) b[k] = { score: g.score, wave: g.wavesCleared };
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
    runBest = b[k].score;
  } catch (e) {}
}
function getBest(mode) { try { const b = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); return b[mode] ? b[mode].score : 0; } catch (e) { return 0; } }

// ---------- Title ----------
function refreshTitle() {
  refreshEndlessButton();
  const sv = loadSave();
  const box = $('resumeBox');
  if (sv && sv.state.phase !== 'lost') {
    const st = sv.state;
    box.hidden = false;
    const when = new Date(sv.meta.savedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    $('resumeInfo').textContent = modeName(st.mode) + ' run saved at wave ' + st.wavesCleared + (st.endless ? ' (Endless)' : ' of 100') + ', ' + st.lives + (st.lives === 1 ? ' signal' : ' signals') + ', score ' + fmt(st.score) + '. Saved ' + when + '.';
    $('btnResume').textContent = 'Resume Run (Wave ' + (st.phase === 'build' ? st.wavesCleared : st.wave) + ')';
    $('btnDaily').textContent = 'New Daily Run';
    $('btnFree').textContent = 'New Freeplay Run';
  } else {
    box.hidden = !staleSaveNotice;
    if (staleSaveNotice) $('resumeInfo').textContent = staleSaveNotice;
    $('btnResume').hidden = !!staleSaveNotice;
    if (!staleSaveNotice) $('btnResume').textContent = 'Resume Run';
    $('btnDaily').textContent = 'Start Daily Run';
    $('btnFree').textContent = 'Start Freeplay Run';
  }
  if (sv) { staleSaveNotice = ''; $('btnResume').hidden = false; }
}

// ---------- Reel illustrated sprite pack (local ./art/, same origin, CSP img-src 'self') ----------
const SPRITE_FILES = {
  fact: 'tower-fact-check', fact4: 'tower-fact-check-t4', source: 'tower-primary-source', source4: 'tower-primary-source-t4',
  note: 'tower-community-note', note4: 'tower-community-note-t4', boost: 'tower-signal-booster', boost4: 'tower-signal-booster-t4', research: 'tower-research-desk', research4: 'tower-research-desk-t4', arc: 'tower-signal-arc', arc4: 'tower-signal-arc-t4',
  correction: 'tower-correction-notice', correction4: 'tower-correction-notice-t4', redflag: 'tower-red-flag-desk', redflag4: 'tower-red-flag-desk-t4', verifier: 'tower-source-verifier', verifier4: 'tower-source-verifier-t4',
  factBase: 'tower-fact-check-base', factTurret: 'tower-fact-check-turret', factTurretFire: 'tower-fact-check-turret-fire',
  fact4Base: 'tower-fact-check-t4-base', fact4Turret: 'tower-fact-check-t4-turret', fact4TurretFire: 'tower-fact-check-t4-turret-fire',
  sourceBase: 'tower-primary-source-base', sourceTurret: 'tower-primary-source-turret', sourceTurretFire: 'tower-primary-source-turret-fire',
  source4Base: 'tower-primary-source-t4-base', source4Turret: 'tower-primary-source-t4-turret', source4TurretFire: 'tower-primary-source-t4-turret-fire',
  noteFire: 'tower-community-note-fire', note4Fire: 'tower-community-note-t4-fire',
  boostFire: 'tower-signal-booster-fire', boost4Fire: 'tower-signal-booster-t4-fire',
  researchFire: 'tower-research-desk-fire', research4Fire: 'tower-research-desk-t4-fire',
  arcFire: 'tower-signal-arc-fire', arc4Fire: 'tower-signal-arc-t4-fire',
  correctionBase: 'tower-correction-notice-base', correctionTurret: 'tower-correction-notice-turret', correctionTurretFire: 'tower-correction-notice-turret-fire',
  correction4Base: 'tower-correction-notice-t4-base', correction4Turret: 'tower-correction-notice-t4-turret', correction4TurretFire: 'tower-correction-notice-t4-turret-fire',
  verifierBase: 'tower-source-verifier-base', verifierTurret: 'tower-source-verifier-turret', verifierTurretFire: 'tower-source-verifier-turret-fire',
  verifier4Base: 'tower-source-verifier-t4-base', verifier4Turret: 'tower-source-verifier-t4-turret', verifier4TurretFire: 'tower-source-verifier-t4-turret-fire',
  redflagFire: 'tower-red-flag-desk-fire', redflag4Fire: 'tower-red-flag-desk-t4-fire',
  noise: 'enemy-noise', fud: 'enemy-fud-cloud', headline: 'enemy-fake-headline', echo: 'enemy-echo', deepfake: 'enemy-deepfake',
  botnet: 'enemy-botnet-swarm', astroturf: 'enemy-astroturf-shield', ragebait: 'enemy-rage-bait', firewall: 'enemy-firewall', copycat: 'enemy-copycat', copydecoy: 'enemy-copycat',
  drumbeat: 'boss-w25-drumbeat', echochamber: 'boss-w50-echo-chamber', juggernaut: 'boss-w75-deepfake-juggernaut', blackout: 'boss-w100-blackout-signal',
  rocket: 'rocket-base',
  spam: 'enemy-spam-bot', whisper: 'enemy-whisper', rumor: 'enemy-rumor', board: 'board-deck',
};
// Pixel coordinates from the firing pack manifest (256x256 PNG space).
const FIRE_ART = {
  fact: { mode: 'turret', base: 'factBase', turret: 'factTurret', turretFire: 'factTurretFire', basePivot: [128, 113], turretPivot: [128, 128], muzzles: [[220, 128]] },
  fact4: { mode: 'turret', base: 'fact4Base', turret: 'fact4Turret', turretFire: 'fact4TurretFire', basePivot: [128, 113], turretPivot: [128, 128], muzzles: [[220, 111], [220, 141]] },
  source: { mode: 'turret', base: 'sourceBase', turret: 'sourceTurret', turretFire: 'sourceTurretFire', basePivot: [128, 113], turretPivot: [128, 128], muzzles: [[220, 128]] },
  source4: { mode: 'turret', base: 'source4Base', turret: 'source4Turret', turretFire: 'source4TurretFire', basePivot: [128, 112], turretPivot: [128, 128], muzzles: [[220, 111], [220, 143]] },
  note: { mode: 'frame2', fire: 'noteFire', emitter: [128, 20] },
  note4: { mode: 'frame2', fire: 'note4Fire', emitter: [126, 19] },
  boost: { mode: 'frame2', fire: 'boostFire', emitter: [128, 60] },
  boost4: { mode: 'frame2', fire: 'boost4Fire', emitter: [129, 34] },
  research: { mode: 'frame2', fire: 'researchFire', emitter: [127, 19] },
  research4: { mode: 'frame2', fire: 'research4Fire', emitter: [125, 19] },
  arc: { mode: 'frame2', fire: 'arcFire', emitter: [128, 40] },
  arc4: { mode: 'frame2', fire: 'arc4Fire', emitter: [128, 34] },
  correction: { mode: 'turret', base: 'correctionBase', turret: 'correctionTurret', turretFire: 'correctionTurretFire', basePivot: [128, 113], turretPivot: [128, 128], muzzles: [[226, 128]] },
  correction4: { mode: 'turret', base: 'correction4Base', turret: 'correction4Turret', turretFire: 'correction4TurretFire', basePivot: [128, 113], turretPivot: [128, 128], muzzles: [[218, 111], [218, 143]] },
  verifier: { mode: 'turret', base: 'verifierBase', turret: 'verifierTurret', turretFire: 'verifierTurretFire', basePivot: [128, 113], turretPivot: [128, 128], muzzles: [[250, 128]] },
  verifier4: { mode: 'turret', base: 'verifier4Base', turret: 'verifier4Turret', turretFire: 'verifier4TurretFire', basePivot: [128, 113], turretPivot: [128, 128], muzzles: [[246, 112], [246, 140]] },
  redflag: { mode: 'frame2', fire: 'redflagFire', emitter: [128, 24] },
  redflag4: { mode: 'frame2', fire: 'redflag4Fire', emitter: [128, 30] },
};
const FIRE_MS = { turret: 90, note: 120, research: 120, arc: 120, boost: 160, redflag: 120 };
const FLASH_MS = 80;
const RECOIL_KICK_MS = 60;
const RECOIL_BACK_MS = 120;
const RECOIL_PX = 3;
const SPR = {};
let spritesLoaded = 0;
const spriteReady = (k) => SPR[k] && SPR[k].complete && SPR[k].naturalWidth > 0;
function loadSprite(k, paths) {
  const im = new Image();
  im.decoding = 'async';
  let i = 0;
  const tryNext = () => {
    if (i >= paths.length) return;
    im.src = paths[i++];
  };
  im.onload = () => { spritesLoaded++; bgCache = null; redrawIcons(); if (screen === 'play') syncHud(true); };
  im.onerror = () => { tryNext(); };
  SPR[k] = im;
  tryNext();
}
let spritesRequested = false;
function ensureSprites() {
  if (spritesRequested) return;
  spritesRequested = true;
  for (const [k, f] of Object.entries(SPRITE_FILES)) {
    loadSprite(k, ['art/' + f + '.webp', 'art/' + f + '.png']);
  }
}
function redrawIcons() {
  document.querySelectorAll('.tower-card').forEach((b) => drawTowerIcon(b.querySelector('canvas'), b.dataset.tower));
}
function towerArtKey(type, tiers) {
  return (Math.max(tiers[0] || 0, tiers[1] || 0) >= 3) ? type + '4' : type;
}
function towerDrawSize(type, tkey, sc) {
  let size = 43 * UNIT_SCALE * sc * (tkey.endsWith('4') ? 1.06 : 1);
  if ((type === 'research' || type === 'arc') && sc <= 1.2) size *= (window.innerWidth < 900 ? 1.16 : 1.08);
  return size;
}
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function ensureVis(pad) {
  if (!towerVis[pad]) towerVis[pad] = { aim: 0, aimTarget: 0, fireUntil: 0, flashUntil: 0, recoilAt: -1e9, muzzle: 0, pulseUntil: 0 };
  return towerVis[pad];
}
function fireArtReady(tkey) {
  const art = FIRE_ART[tkey];
  if (!art) return false;
  if (art.mode === 'turret') return spriteReady(art.base) && spriteReady(art.turret) && spriteReady(art.turretFire);
  return spriteReady(art.fire);
}
function recoilOffset(vis, now) {
  if (reduceMotion) return 0;
  const elapsed = now - vis.recoilAt;
  if (elapsed < 0) return 0;
  if (elapsed < RECOIL_KICK_MS) {
    const t = elapsed / RECOIL_KICK_MS;
    return RECOIL_PX * (1 - (1 - t) * (1 - t));
  }
  if (elapsed < RECOIL_KICK_MS + RECOIL_BACK_MS) {
    const t = (elapsed - RECOIL_KICK_MS) / RECOIL_BACK_MS;
    return RECOIL_PX * (1 - t) * (1 - t);
  }
  return 0;
}
function spriteAnchor(cx, cy, size) {
  return [cx, cy - size * 0.04];
}
function pngToWorld(ax, ay, size, px, py) {
  const k = size / 256;
  return [ax + (px - 128) * k, ay + (py - 128) * k];
}
function turretWorld(t, vis, now) {
  const tkey = towerArtKey(t.type, t.tiers);
  const art = FIRE_ART[tkey];
  const [px, py] = S.PADS[t.pad];
  const size = towerDrawSize(t.type, tkey, 1);
  const [ax, ay] = spriteAnchor(px, py, size);
  const k = size / 256;
  const recoil = recoilOffset(vis, now);
  const tx = ax + (art.basePivot[0] - art.turretPivot[0]) * k - Math.cos(vis.aim) * recoil;
  const ty = ay + (art.basePivot[1] - art.turretPivot[1]) * k - Math.sin(vis.aim) * recoil;
  return { tkey, art, size, ax, ay, tx, ty, k };
}
function muzzleWorld(t, vis, now, idx) {
  const tw = turretWorld(t, vis, now);
  const m = tw.art.muzzles[idx % tw.art.muzzles.length];
  const lx = (m[0] - tw.art.turretPivot[0]) * tw.k;
  const ly = (m[1] - tw.art.turretPivot[1]) * tw.k;
  const c = Math.cos(vis.aim), s = Math.sin(vis.aim);
  return [tw.tx + lx * c - ly * s, tw.ty + lx * s + ly * c];
}
function emitterWorld(t) {
  const tkey = towerArtKey(t.type, t.tiers);
  const art = FIRE_ART[tkey];
  const [px, py] = S.PADS[t.pad];
  const size = towerDrawSize(t.type, tkey, 1);
  const [ax, ay] = spriteAnchor(px, py, size);
  if (!art || !art.emitter) return [px, py];
  return pngToWorld(ax, ay, size, art.emitter[0], art.emitter[1]);
}
function padFromShotXY(x, y) {
  const px = x / S.FP, py = y / S.FP;
  for (let i = 0; i < S.PADS.length; i++) {
    if (S.PADS[i][0] === px && S.PADS[i][1] === py) return i;
  }
  return -1;
}
function shotOriginWorld(s) {
  const x0 = s.k === 'arc' ? s.pts[0][0] : s.x0;
  const y0 = s.k === 'arc' ? s.pts[0][1] : s.y0;
  const pad = padFromShotXY(x0, y0);
  const t = pad >= 0 && g ? S.padTower(g, pad) : null;
  if (!t) return [x0 / S.FP, y0 / S.FP];
  const vis = ensureVis(t.pad);
  const tkey = towerArtKey(t.type, t.tiers);
  const art = FIRE_ART[tkey];
  if (art && art.mode === 'turret' && fireArtReady(tkey)) return muzzleWorld(t, vis, visClock, vis.muzzle);
  if (art && art.mode === 'frame2') return emitterWorld(t);
  return [x0 / S.FP, y0 / S.FP];
}
function triggerTowerAct(pad, kind) {
  const t = g && S.padTower(g, pad);
  if (!t) return;
  const vis = ensureVis(pad);
  const tkey = towerArtKey(t.type, t.tiers);
  const art = FIRE_ART[tkey];
  const now = visClock;
  if (art && art.mode === 'turret') {
    vis.fireUntil = now + FIRE_MS.turret;
    vis.flashUntil = now + FLASH_MS;
    vis.recoilAt = now;
    vis.muzzle = art.muzzles.length > 1 ? (vis.muzzle + 1) % art.muzzles.length : 0;
  } else {
    const dur = FIRE_MS[t.type] || 120;
    vis.fireUntil = now + dur;
    vis.pulseUntil = now + dur;
  }
  vis.kind = kind || t.type;
}
function sparkFrom(x, y, color, n) {
  const count = reduceMotion ? Math.min(2, n) : n;
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
    const sp = 0.6 + Math.random() * 1.1;
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 16, max: 16, c: color });
  }
}
function updateTowerAim(ts) {
  if (!g) return;
  const dt = lastVisTs ? Math.min(50, ts - lastVisTs) : 16;
  lastVisTs = ts;
  const k = reduceMotion ? 1 : 1 - Math.exp(-dt / 68);
  for (const t of g.towers) {
    const vis = ensureVis(t.pad);
    let target = vis.aim;
    const live = t.aim ? g.enemies.find((q) => q.id === t.aim && !q.dead) : null;
    if (live) {
      const [px, py] = S.PADS[t.pad];
      const [ex, ey] = S.enemyXY(live);
      target = Math.atan2(ey - py, ex - px);
      vis.aimTarget = live.id;
    } else if (vis.aimTarget) {
      vis.aimTarget = 0;
    }
    const snapping = !reduceMotion && visClock - vis.recoilAt < 50;
    vis.aim = snapping || reduceMotion ? target : lerpAngle(vis.aim, target, Math.max(k, 0.28));
  }
}
function drawTurretSprite(x, key, cx, cy, size, aim) {
  if (!spriteReady(key)) return false;
  x.save();
  x.translate(cx, cy);
  x.rotate(aim);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  if ('filter' in x) x.filter = 'contrast(1.14) brightness(1.10) saturate(1.10)';
  x.drawImage(SPR[key], -size / 2, -size / 2, size, size);
  if ('filter' in x) x.filter = 'none';
  x.restore();
  return true;
}
function drawMuzzleFlash(x, mx, my, aim, color, age) {
  const p = Math.max(0, 1 - age / FLASH_MS);
  if (p <= 0) return;
  x.save();
  x.translate(mx, my);
  x.rotate(aim);
  const glow = x.createRadialGradient(0, 0, 0, 0, 0, 9);
  glow.addColorStop(0, 'rgba(255,255,255,' + (0.95 * p).toFixed(2) + ')');
  glow.addColorStop(0.35, color);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalAlpha = p;
  x.fillStyle = glow;
  x.beginPath(); x.arc(0, 0, 9, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#FFFFFF';
  x.beginPath(); x.moveTo(7.5, 0); x.lineTo(1.2, 1.6); x.lineTo(0, 0); x.lineTo(1.2, -1.6); x.closePath(); x.fill();
  x.strokeStyle = color; x.lineWidth = 1.2;
  x.beginPath(); x.moveTo(0, 0); x.lineTo(10 * p + 3, 0); x.stroke();
  x.restore();
}
function drawEmitterPulse(x, type, ex, ey, age, dur) {
  const p = Math.max(0, 1 - age / dur);
  if (p <= 0) return;
  const col = TOWER_ACCENT[type] || COL.bright;
  x.save();
  const glow = x.createRadialGradient(ex, ey, 0, ex, ey, 11);
  glow.addColorStop(0, 'rgba(255,255,255,' + (0.85 * p).toFixed(2) + ')');
  glow.addColorStop(0.4, col);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalAlpha = 0.9 * p;
  x.fillStyle = glow;
  x.beginPath(); x.arc(ex, ey, 11, 0, Math.PI * 2); x.fill();
  x.globalAlpha = 0.7 * p;
  x.strokeStyle = col; x.lineWidth = 1.6;
  x.beginPath(); x.arc(ex, ey, 4 + (1 - p) * 10, 0, Math.PI * 2); x.stroke();
  x.restore();
}

function spr(x, key, cx, cy, size, alpha) {
  const im = SPR[key];
  if (!spriteReady(key)) return false;
  x.save();
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  if (alpha !== undefined) x.globalAlpha *= alpha;
  x.drawImage(im, cx - size / 2, cy - size / 2, size, size);
  x.restore();
  return true;
}

const UNIT_RIM_CACHE = {};
function unitRim(key, color, px) {
  const ck = key + '|' + color + '|' + px;
  if (UNIT_RIM_CACHE[ck]) return UNIT_RIM_CACHE[ck];
  const im = SPR[key];
  const pad = 8;
  const c = document.createElement('canvas');
  c.width = px + pad * 2; c.height = px + pad * 2;
  const sil = document.createElement('canvas');
  sil.width = c.width; sil.height = c.height;
  const sq = sil.getContext('2d');
  sq.drawImage(im, pad, pad, px, px);
  sq.globalCompositeOperation = 'source-in';
  sq.fillStyle = color; sq.fillRect(0, 0, sil.width, sil.height);
  const dark = document.createElement('canvas');
  dark.width = c.width; dark.height = c.height;
  const dq = dark.getContext('2d');
  dq.drawImage(sil, 0, 0);
  dq.globalCompositeOperation = 'source-in';
  dq.fillStyle = '#01070A'; dq.fillRect(0, 0, dark.width, dark.height);
  const out = document.createElement('canvas');
  out.width = c.width; out.height = c.height;
  const uq = out.getContext('2d');
  const darkR = Math.max(2.1, px / 22);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; uq.drawImage(dark, Math.cos(a) * darkR, Math.sin(a) * darkR); }
  const rimR = Math.max(1.1, px / 40);
  uq.globalAlpha = 0.85;
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; uq.drawImage(sil, Math.cos(a) * rimR, Math.sin(a) * rimR); }
  uq.globalAlpha = 1;
  UNIT_RIM_CACHE[ck] = { c: out, pad };
  return UNIT_RIM_CACHE[ck];
}
function drawSpriteOutlined(x, key, cx, cy, size, rimColor, alpha) {
  if (!spriteReady(key)) return false;
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  const px = Math.max(28, Math.round(size * dpr * 1.45));
  const rim = unitRim(key, rimColor || '#D6FFFB', px);
  const k = size / px;
  const w = rim.c.width * k;
  x.save();
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  if (alpha !== undefined) x.globalAlpha *= alpha;
  x.drawImage(rim.c, cx - w / 2, cy - w / 2, w, w);
  if ('filter' in x) x.filter = 'contrast(1.14) brightness(1.10) saturate(1.10)';
  x.drawImage(SPR[key], cx - size / 2, cy - size / 2, size, size);
  if ('filter' in x) x.filter = 'none';
  x.restore();
  return true;
}

// ---------- Run lifecycle ----------
function newRun(mode) {
  const day = ptToday();
  runDayKey = day.key; runDayLabel = day.label;
  const seed = mode === 'daily' ? S.dailySeed(day.key) : (Date.now() ^ 0x5f3759df) >>> 0;
  g = S.createGame({ seed, mode });
  runImported = false;
  lb.startRun(mode === 'free' ? 'freeplay' : mode, S.SIM_VERSION, mode === 'free' ? seed : undefined);
  beginPlay();
  saveRun();
}
function resumeRun() {
  const sv = loadSave();
  if (!sv) { refreshTitle(); return; }
  g = sv.state;
  runDayKey = sv.meta.dayKey || null; runDayLabel = sv.meta.dayLabel || null;
  runImported = !!sv.meta.imported;
  speed = [1, 2, 3].includes(sv.meta.speed) ? sv.meta.speed : 1;
  beginPlay();
  toast('Resumed at wave ' + Math.max(1, g.phase === 'build' ? (g.wavesCleared || 1) : g.wave));
  if (g.phase === 'won') { unlockEndless(); showWon(); }
}
function beginPlay() {
  ensureSprites();
  screen = 'play';
  $('title').hidden = true; $('play').hidden = false; $('overlay').hidden = true;
  paused = false; selectedType = null; ghostPad = -1; inspectPad = -1; unlockPad = -1; movingPad = -1; drag = null;
  enemySelId = 0; enemyInfoType = null; dockInfoType = null;
  particles = []; floats = []; rings = []; acc = 0; lastTs = 0; lostShown = false;
  towerVis = {}; visClock = 0; lastVisTs = 0;
  lastCleared = g.wavesCleared;
  clearBanner();
  $('toast').hidden = true; toastTimer = 0;
  clearSelectionUI();
  resize();
  syncHud(true);
  startFrame();
  if (EMBED) tellParent('expand');
}

function goTitle() {
  if (g && g.phase !== 'lost' && screen === 'play') saveRun();
  screen = 'title';
  stopFrame();
  $('play').hidden = true; $('title').hidden = false; $('overlay').hidden = true;
  paused = false;
  refreshTitle();
}

// ---------- Actions ----------
function act(a) {
  const ok = S.applyAction(g, a);
  if (ok) {
    if (a.op === 'place') audio.place();
    if (a.op === 'upgrade') audio.upgrade();
    if (a.op === 'recycle') audio.recycle();
    if (a.op === 'move') audio.place();
    if (a.op === 'overclock' || a.op === 'unlock' || a.op === 'ability') audio.upgrade();
    if (a.op === 'start') { audio.wave(); if (S.isBossWave(g.wave)) { audio.boss(); showBanner(bossName(g.wave), 'Wave ' + g.wave + ' boss'); } }
  }
  syncHud(true);
  return ok;
}
function bossName(w) {
  const b = S.BOSS_WAVES[w];
  if (b) return S.ENEMIES[b].name + ' incoming';
  return 'Boss incoming';
}

// Floating damage numbers: capped pool, merged per enemy, throttled so 3x splash and chain waves stay light.
const DMG_NUM_CAP = 14;
const DMG_COLOR = { hit: '#F4FBFC', crit: '#F5B942', mark: '#FCA5A5', burn: '#FB923C' };
function pushDamageNumber(e) {
  if (!(e.d > 0)) return;
  const live = floats.filter((f) => f.dmg);
  const same = live.find((f) => f.eid === e.id && f.life > 24);
  if (same) {
    same.d += e.d;
    same.text = dispDmg(same.d);
    if (e.kind === 'crit' || (e.kind === 'mark' && same.kind === 'hit')) { same.kind = e.kind; same.c = DMG_COLOR[e.kind]; same.big = e.kind === 'crit'; }
    same.life = Math.max(same.life, 40);
    return;
  }
  if (live.length >= DMG_NUM_CAP) {
    if (e.kind !== 'crit' && !e.kill) return;
    const idx = floats.findIndex((f) => f.dmg);
    if (idx >= 0) floats.splice(idx, 1);
  }
  floats.push({ x: Math.max(12, Math.min(S.WORLD_W - 12, e.x)), y: e.y - 12, text: dispDmg(e.d), life: e.kind === 'crit' ? 54 : 44, c: DMG_COLOR[e.kind] || DMG_COLOR.hit, dmg: true, eid: e.id, d: e.d, kind: e.kind, big: e.kind === 'crit' });
}

// ---------- Events to effects ----------
function drainEvents() {
  const evs = g.events; g.events = [];
  for (const e of evs) {
    if (e.k === 'pop') {
      audio.pop(e.boss);
      const [px, py] = [e.x / S.FP, e.y / S.FP];
      const n = reduceMotion ? 3 : e.boss ? 40 : 7;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random();
        const sp = (e.boss ? 2.2 : 1.1) * (0.5 + Math.random());
        particles.push({ x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: e.boss ? 40 : 18, max: e.boss ? 40 : 18, c: e.boss ? COL.gold : ENEMY_EDGE[e.type] || COL.coral });
      }
      if (e.reward >= 100) floats.push({ x: px, y: py - 8, text: '+' + e.reward, life: 50, c: COL.gold });
      if (e.boss) { shake = reduceMotion ? 0 : 2.2; rings.push({ x: px, y: py, r: 10, max: 86, life: 28, c: COL.gold }); rings.push({ x: px, y: py, r: 6, max: 54, life: 20, c: '#FFF7D6' }); }
    } else if (e.k === 'hit') {
      const col = TOWER_ACCENT[e.src] || COL.bright;
      const n = reduceMotion ? 2 : 5;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.7 + Math.random() * 1.4;
        particles.push({ x: e.x / S.FP, y: e.y / S.FP, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 10, max: 10, c: i % 2 ? '#FFFFFF' : col, spark: true });
      }
    } else if (e.k === 'dmg') {
      pushDamageNumber(e);
    } else if (e.k === 'leak') {
      audio.leak(); shake = reduceMotion ? 0 : 6;
    } else if (e.k === 'note') {
      const t = S.padTower(g, e.pad);
      const [px, py] = t ? emitterWorld(t) : S.PADS[e.pad];
      rings.push({ x: px, y: py, r: 8, max: e.r, life: 18, c: COL.emerald });
    } else if (e.k === 'flag') {
      const t = S.padTower(g, e.pad);
      const [px, py] = t ? emitterWorld(t) : S.PADS[e.pad];
      rings.push({ x: px, y: py, r: 8, max: e.r, life: 18, c: '#F87171' });
    } else if (e.k === 'pulse') {
      const t = S.padTower(g, e.pad);
      const [px, py] = t ? emitterWorld(t) : S.PADS[e.pad];
      rings.push({ x: px, y: py, r: 8, max: e.r, life: 22, c: COL.bright });
      triggerTowerAct(e.pad, 'pulse');
    } else if (e.k === 'fire') {
      audio.fire(e.type);
      if (e.pad != null) triggerTowerAct(e.pad, 'fire');
    } else if (e.k === 'trickle') {
      const t = S.padTower(g, e.pad);
      triggerTowerAct(e.pad, 'trickle');
      if (t) {
        const [px, py] = emitterWorld(t);
        floats.push({ x: px, y: py - 22, text: '+' + e.amount, life: 28, c: '#FBBF24' });
        sparkFrom(px, py, '#FB923C', 5);
      }
    } else if (e.k === 'place') {
      const [px, py] = S.PADS[e.pad]; rings.push({ x: px, y: py, r: 4, max: 30, life: 16, c: TOWER_ACCENT[e.type] });
      } else if (e.k === 'upgrade') {
      const [px, py] = S.PADS[e.pad]; rings.push({ x: px, y: py, r: 4, max: 36, life: 20, c: COL.gold });
    } else if (e.k === 'overclock') {
      const [px, py] = S.PADS[e.pad]; rings.push({ x: px, y: py, r: 6, max: 42, life: 24, c: COL.gold });
    } else if (e.k === 'unlock') {
      const [px, py] = S.PADS[e.pad]; rings.push({ x: px, y: py, r: 6, max: 34, life: 22, c: COL.emerald });
    } else if (e.k === 'orbital') {
      rings.push({ x: e.x / S.FP, y: e.y / S.FP, r: 8, max: e.r, life: 22, c: COL.gold });
      rings.push({ x: e.x / S.FP, y: e.y / S.FP, r: 4, max: e.r * 0.7, life: 16, c: '#FFF7D6' });
      shake = reduceMotion ? 0 : 2.2;
    } else if (e.k === 'emp') {
      rings.push({ x: S.WORLD_W / 2, y: S.WORLD_H / 2, r: 20, max: 220, life: 24, c: COL.blue });
      rings.push({ x: S.WORLD_W / 2, y: S.WORLD_H / 2, r: 12, max: 160, life: 18, c: '#DBEAFE' });
      shake = reduceMotion ? 0 : 2.2;
    } else if (e.k === 'repair') {
      floats.push({ x: S.WORLD_W / 2, y: 48, text: '+' + e.healed + ' Signal', life: 70, c: COL.bright, big: true });
    } else if (e.k === 'waveclear') {
      floats.push({ x: S.WORLD_W / 2, y: S.WORLD_H / 2, text: '+' + e.income + ' Focus', life: 80, c: COL.gold, big: true });
      const pays = {};
      for (const p of (e.researchPays || [])) pays[p.pad] = p.amount;
      for (const t of g.towers) if (t.type === 'research') {
        const [px, py] = emitterWorld(t);
        const inc = pays[t.pad] != null ? pays[t.pad] : S.towerStats(t).income;
        const ox = px < 140 ? 16 : px > 220 ? -16 : (t.pad % 2 ? 14 : -14);
        floats.push({ x: Math.max(28, Math.min(S.WORLD_W - 28, px + ox)), y: py - 34, text: '+' + inc + ' Focus', life: 26, c: '#FBBF24' });
        rings.push({ x: px, y: py, r: 6, max: 30, life: 26, c: '#FB923C' });
        sparkFrom(px, py, '#FB923C', 8);
        triggerTowerAct(t.pad, 'payout');
      }
      const bPays = {};
      for (const p of (e.boostPays || [])) bPays[p.pad] = p.amount;
      for (const t of g.towers) if (t.type === 'boost') {
        const [px, py] = emitterWorld(t);
        const inc = bPays[t.pad] != null ? bPays[t.pad] : S.towerStats(t).income;
        const ox = px < 140 ? 14 : px > 320 ? -14 : (t.pad % 2 ? 12 : -12);
        floats.push({ x: Math.max(30, Math.min(S.WORLD_W - 30, px + ox)), y: py - 30, text: '+' + inc + ' Focus', life: 42, c: COL.gold });
        rings.push({ x: px, y: py, r: 8, max: 36, life: 24, maxLife: 24, c: COL.gold });
        sparkFrom(px, py, COL.gold, 8);
        triggerTowerAct(t.pad, 'payout');
      }
    }
  }
}

function onWaveCleared() {
  saveBest();
  if (g.phase === 'lost') { clearSave(); saveBest(); showLost(); audio.lose(); return; }
  saveRun();
  if (g.phase === 'won') { unlockEndless(); showWon(); audio.win(); return; }
  noteEndlessBest();
  const next = g.wave + 1;
  if (autoWave) {
    if (S.isBossWave(next)) { showBanner(bossName(next), 'Auto Wave paused for the boss. Tap Start when ready.'); }
    else autoStartAt = g.tick + 150;
  }
  if ([25, 50, 75].includes(g.wave)) { audio.win(); showBanner('Wave ' + g.wave + ' cleared', S.ENEMIES[S.BOSS_WAVES[g.wave]].name + ' is down'); }
}

// ---------- Overlays ----------
function overlay(badge, title, text, stats, actions) {
  $('ovBadge').textContent = badge; $('ovTitle').textContent = title; $('ovText').textContent = text;
  const st = $('ovStats'); st.innerHTML = '';
  for (const [label, val] of stats) { const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = val; const s = document.createElement('span'); s.textContent = label; d.appendChild(b); d.appendChild(s); st.appendChild(d); }
  st.hidden = !stats.length;
  const ac = $('ovActions'); ac.innerHTML = '';
  for (const a of actions) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn big' + (a.primary ? ' primary' : ''); b.textContent = a.label; b.addEventListener('click', () => { audio.click(); a.fn(); }); ac.appendChild(b); }
  $('overlay').hidden = false;
}
function hideOverlay() { $('overlay').hidden = true; }
function showPause() {
  paused = true;
  overlay('PAUSED', 'Take a breath', 'Your run is saved after every wave.', [], [
    { label: 'Resume', primary: true, fn: () => { paused = false; hideOverlay(); } },
    { label: 'Save and Exit to Title', fn: () => { hideOverlay(); goTitle(); } },
    { label: 'Restart Run', fn: () => { hideOverlay(); const m = g.mode; clearSave(); if (m === 'endless') startEndlessBonus(); else newRun(m); } },
    { label: 'Save Code', fn: () => { openSaveCodes(); } },
  ]);
  syncHud(true);
}
// ---------- Copy Run Summary ----------
function runSummaryText() {
  const mode = g.mode === 'daily' ? 'Daily' + (runDayLabel ? ' ' + runDayLabel : '') : modeName(g.mode);
  const wave = g.phase === 'won' || (g.wavesCleared >= 100 && g.phase !== 'lost') ? Math.max(g.wavesCleared, 100) : g.wave;
  const bosses = Math.min(4, g.bossKills);
  return 'DYOR Rocket Watch | ' + mode + ' | Wave ' + wave + (g.endless ? ' (Endless)' : ' of 100') + ' | Bosses cleared ' + bosses + '/4 | Score ' + fmt(g.score) + ' | dyorpod.com/arcade';
}
function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.className = 'copy-fallback';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) { return false; }
}
async function copyRunSummary(btn, status) {
  const text = runSummaryText();
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext !== false && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; }
  } catch (e) { ok = false; }
  if (!ok) ok = fallbackCopy(text);
  if (ok) { btn.textContent = 'Copied!'; status.textContent = text; }
  else { btn.textContent = 'Copy failed'; status.textContent = 'Copy this: ' + text; }
  status.hidden = false;
  setTimeout(() => { btn.textContent = 'Copy Run Summary'; }, 2200);
}
function addShareButton() {
  const ac = $('ovActions');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'btn big share'; btn.id = 'btnShare'; btn.textContent = 'Copy Run Summary';
  const status = document.createElement('p');
  status.className = 'share-status'; status.id = 'shareStatus'; status.hidden = true;
  btn.addEventListener('click', () => { audio.click(); copyRunSummary(btn, status); });
  ac.appendChild(btn); ac.appendChild(status);
}
function addWeeklyLine() {
  const ac = $('ovActions');
  if ($('ovNews')) return;
  const p = document.createElement('p');
  p.className = 'fine ov-news'; p.id = 'ovNews';
  p.append('Get the week’s top stories in ');
  const a = document.createElement('a');
  a.href = 'https://dyorpod.com/newsletter'; a.target = '_top'; a.rel = 'noopener noreferrer'; a.textContent = 'DYOR Weekly';
  p.appendChild(a); p.append('.');
  ac.appendChild(p);
}

function showWon() {
  clearBanner();
  overlay('SIGNAL DEFENDED', 'Wave 100 cleared', 'Blackout Signal is down. Continue into Wave 101 or head back.', [
    ['Score', fmt(g.score)], ['Signal', g.lives], ['Best', fmt(getBest(g.mode))],
  ], [
    { label: 'Continue into Wave 101', primary: true, fn: () => { hideOverlay(); act({ op: 'endless' }); saveRun(); } },
    { label: 'Back to Title', fn: () => { goTitle(); } },
  ]);
  addShareButton();
  addLeaderboardSubmit('won');
  addWeeklyLine();
}
function showLost() {
  clearBanner();
  noteEndlessBest();
  const held = g.towers.length ? ' Your towers held for a while.' : ' No towers were placed this run.';
  overlay('SIGNAL LOST', 'The noise broke through', 'You reached wave ' + g.wave + '.' + held, [
    ['Score', fmt(g.score)], ['Wave', g.wave], ['Best', fmt(getBest(g.mode))],
  ], [
    { label: 'Retry', primary: true, fn: () => { hideOverlay(); const m = g.mode; if (m === 'endless') startEndlessBonus(); else newRun(m); } },
    { label: 'Back to Title', fn: () => { goTitle(); } },
  ]);
  addShareButton();
  addLeaderboardSubmit('lost');
  addWeeklyLine();
}
function confirmLeave() {
  if (!g || g.phase === 'lost') { goTitle(); return; }
  const wasPaused = paused; paused = true;
  overlay('LEAVE RUN', 'Back to title?', 'Progress is saved after each completed wave. The current wave restarts from its beginning.', [], [
    { label: 'Stay', primary: true, fn: () => { paused = wasPaused; hideOverlay(); } },
    { label: 'Save and Exit', fn: () => { hideOverlay(); goTitle(); } },
  ]);
}

// ---------- HUD ----------
let hudCache = '';
function syncHud(force) {
  if (!g) return;
  const key = [g.lives, g.focus, g.wave, g.score, g.phase, speed, paused, autoWave, audio.enabled, selectedType, ghostPad, inspectPad, unlockPad, movingPad, g.towers.length, g.towers.map((t) => t.tiers.join('') + t.spent + (t.oc || 0)).join(','), g.endless, g.padsUnlocked, g.abilityCd.orbital, g.abilityCd.emp, g.abilityCd.repair, g.enemies.length, enemySelId, enemyInfoType, dockInfoType, inspectPad >= 0 ? ((S.padTower(g, inspectPad) || {}).dmg || 0) + '/' + ((S.padTower(g, inspectPad) || {}).hits || 0) + '/' + ((S.padTower(g, inspectPad) || {}).kills || 0) : '', enemySelId ? ((selectedEnemy() || {}).hp || 0) : ''].join('|');
  if (!force && key === hudCache) return;
  hudCache = key;
  $('hudLives').textContent = g.lives;
  $('hudFocus').textContent = fmt(g.focus);
  $('hudWave').textContent = g.endless ? g.wave : Math.min(g.wave, 100);
  $('hudWave').nextElementSibling.textContent = g.endless ? ' Endless' : '/100';
  $('hudScore').textContent = fmt(g.score);
  $('btnSpeed').textContent = speed + 'x';
  $('btnPause').textContent = 'Pause';
  if (autoWave && autoStartAt >= 0 && g.phase === 'build') {
    const left = Math.max(0, Math.ceil((autoStartAt - g.tick) / 60));
    $('btnAuto').textContent = 'Auto ' + left + 's';
  }
  $('btnAuto').textContent = autoWave ? 'Auto On' : 'Auto Off';
  $('btnAuto').setAttribute('aria-pressed', String(autoWave));
  $('btnSfx').textContent = audio.enabled ? 'Sound On' : 'Sound Off';
  $('btnSfx').setAttribute('aria-pressed', String(audio.enabled));
  document.querySelectorAll('.tower-card').forEach((b) => {
    const t = b.dataset.tower;
    b.classList.toggle('selected', selectedType === t);
    b.classList.toggle('poor', g.focus < S.TOWERS[t].cost);
  });
  syncWaveCard();
  syncPlaceBar();
  syncInspect();
  syncEnemyInfo();
  syncDockInfo();
  syncUnlockBar();
  syncAbilities();
  syncMoveMode();
}

// Move mode: hide the tower sheet and the lower tray so the board grows into the freed space
// and every pad, including the lowest ones, is open to tap. Driven by a class, never inline styles.
let moveModeOn = false;
function syncMoveMode() {
  const on = movingPad >= 0 && inspectPad === movingPad && !!S.padTower(g, movingPad);
  const play = $('play');
  const bar = $('moveBar');
  if (on === moveModeOn && play.classList.contains('move-mode') === on) return;
  moveModeOn = on;
  play.classList.toggle('move-mode', on);
  if (on) play.setAttribute('data-move-mode', '1'); else play.removeAttribute('data-move-mode');
  bar.hidden = !on;
  resize();
}
function cancelMove() {
  if (movingPad < 0) return;
  movingPad = -1;
  syncHud(true);
}
$('btnCancelMove').addEventListener('click', cancelMove);

function nextWaveNumber() { return g.phase === 'wave' ? g.wave : g.wave + 1; }
function syncWaveCard() {
  const card = $('waveCard');
  const inWave = g.phase === 'wave';
  const n = nextWaveNumber();
  $('nextWaveLabel').textContent = inWave ? 'Wave ' + g.wave + ' in progress' : (g.phase === 'won' ? 'Wave 100 cleared' : g.phase === 'lost' ? 'Run over' : 'Next: Wave ' + n);
  $('nextWaveTag').textContent = S.isBossWave(inWave ? g.wave : n) ? 'BOSS' : '';
  const prev = $('nextWavePreview'); prev.innerHTML = '';
  if (g.phase !== 'won' && g.phase !== 'lost') {
    const groups = S.waveGroups(g.seed, inWave ? g.wave : n);
    const merged = {};
    for (const [type, count] of groups) merged[type] = (merged[type] || 0) + count;
    let hiddenWave = false;
    for (const type of Object.keys(merged)) {
      const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'chip' + (S.ENEMIES[type].hidden ? ' hidden-foe' : '');
      if (S.ENEMIES[type].hidden) hiddenWave = true;
      const c = document.createElement('canvas'); c.width = 48; c.height = 48;
      drawEnemyShape(c.getContext('2d'), type, 24, 24, 0.58, 0);
      chip.appendChild(c);
      const s = document.createElement('span'); s.textContent = merged[type] + ' ' + S.ENEMIES[type].name + (S.ENEMIES[type].hidden ? ' · hidden' : ''); chip.appendChild(s);
      chip.title = enemyTipText(type);
      chip.setAttribute('aria-label', chip.title);
      chip.addEventListener('click', () => openEnemyType(type));
      // Hover tip is mouse only. On touch, focus fires before click and the tip used to grow the
      // wave bar, shifting the chip up so the first tap missed and a second tap was needed.
      chip.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) showChipTip(type); });
      chip.addEventListener('focus', (ev) => { if (ev.target.matches(':focus-visible') && matchMedia('(hover: hover)').matches) showChipTip(type); });
      prev.appendChild(chip);
    }
    if (hiddenWave) {
      const note = document.createElement('span');
      note.className = 'chip hidden-foe';
      note.textContent = 'Hidden foes: Note, Verifier, Long Lens, Expose';
      prev.appendChild(note);
    }
  }
  const btn = $('btnStart');
  if (g.phase === 'build') { btn.disabled = false; btn.textContent = (n > 1 && !g.endless) || g.endless ? 'Start Wave ' + n : 'Start Wave 1'; if (S.isBossWave(n)) btn.textContent = 'Start Boss Wave ' + n; }
  else { btn.disabled = true; btn.textContent = g.phase === 'won' ? 'Victory' : g.phase === 'lost' ? 'Signal Lost' : 'Wave ' + g.wave; }
  card.hidden = inspectPad >= 0 && window.innerWidth >= 900;
}

function placeValidity(pad) {
  if (pad < 0) return { ok: false, why: 'Tap a glowing pad' };
  if (!S.padOpen(g, pad)) return { ok: false, why: 'Pad locked' };
  if (S.padTower(g, pad)) return { ok: false, why: 'Pad occupied' };
  if (g.focus < S.TOWERS[selectedType].cost) return { ok: false, why: 'Not enough Focus' };
  return { ok: true, why: 'Ready to place' };
}
function syncPlaceBar() {
  const bar = $('placeBar');
  const panel = $('panel');
  if (!selectedType) { bar.hidden = true; panel.classList.remove('placing'); return; }
  bar.hidden = false; panel.classList.add('placing');
  $('placeName').textContent = S.TOWERS[selectedType].name + '  ' + S.TOWERS[selectedType].cost + ' Focus';
  $('placeRole').textContent = TOWER_ROLE[selectedType] || S.TOWERS[selectedType].role;
  const v = placeValidity(ghostPad);
  let placeMsg = v.why;
  if (v.ok && ghostPad >= 0) {
    if (selectedType === 'boost') {
      const bRange = S.towerStats({ type: 'boost', tiers: [0, 0] }).range;
      const inRange = S.boosterTargets(g, ghostPad, bRange);
      placeMsg = inRange.length ? ('In range of ' + inRange.length + ' tower' + (inRange.length === 1 ? '' : 's')) : 'Ready · +50 Focus/wave';
    } else {
      const previewAura = S.towerAura(g, { type: selectedType, pad: ghostPad, tiers: [0, 0] });
      if (previewAura.boosters.length) placeMsg = '▲ Signal Boosted here';
    }
  }
  $('placeState').textContent = placeMsg;
  $('placeState').classList.toggle('bad', ghostPad >= 0 && !v.ok);
  $('btnPlace').disabled = !v.ok;
}
function pips(tier, lockFrom) {
  let s = '';
  for (let i = 0; i < 4; i++) {
    const cls = [];
    if (i < tier) cls.push('on');
    if (lockFrom != null && i >= lockFrom) cls.push('locked');
    s += '<i class="' + cls.join(' ') + '"></i>';
  }
  return s;
}
function syncInspect() {
  const box = $('inspect');
  const panel = $('panel');
  const t = inspectPad >= 0 ? S.padTower(g, inspectPad) : null;
  if (!t) { box.hidden = true; panel.classList.remove('inspecting'); if (inspectPad >= 0) inspectPad = -1; movingPad = -1; return; }
  box.hidden = false; panel.classList.add('inspecting');
  const def = S.TOWERS[t.type];
  $('inspectName').textContent = def.name;
  drawTowerIcon($('inspectIcon'), t.type);
  const eff = S.boostedTowerStats(g, t);
  const st = eff.base;
  const aura = eff.aura;
  const boostEl = $('inspectBoost');
  const liveEl = $('inspectLive');
  if (boostEl) {
    boostEl.hidden = true;
    boostEl.className = 'inspect-boost';
    boostEl.textContent = '';
  }
  if (liveEl) {
    liveEl.hidden = true;
    liveEl.textContent = '';
  }

  if (t.type === 'boost') {
    const targets = S.boosterTargets(g, t, st.range);
    const hasCombat = !!(st.auraRate || st.auraRange || st.auraDmg);
    const hasDisc = !!st.discount;
    const activeTargets = targets.filter((x) => (hasCombat && x.acceptsCombatAura) || (hasDisc && x.acceptsDiscount));
    const chips = [
      ['Focus/Wave', '+' + st.income, 'income'],
      [hasCombat || hasDisc ? 'Boosting' : 'In Range', String(hasCombat || hasDisc ? activeTargets.length : targets.length), (hasCombat || hasDisc) && activeTargets.length ? 'boosted' : ''],
      ['Range', String(st.range)],
    ];
    if (st.pulse || (t.dmg || 0) > 0) chips.push(['Pulse Dmg', dispDmg(t.dmg || 0), 'dmg']);
    fillStatRow($('inspectStats'), chips);
    if (boostEl) {
      boostEl.hidden = false;
      const parts = [];
      if (st.auraRate) parts.push('+' + st.auraRate + '% Rate');
      if (st.auraRange) parts.push('+' + st.auraRange + '% Range');
      if (st.auraDmg) parts.push('+' + dispDmg(st.auraDmg) + ' Dmg');
      if (st.discount) parts.push('-' + st.discount + '% Upgrades');
      if (st.interest) parts.push('+' + st.interest + '% Interest');
      if (t.jammed > 0) {
        boostEl.classList.add('jammed');
        const pill = document.createElement('span'); pill.className = 'boost-pill'; pill.textContent = 'JAMMED';
        const txt = document.createElement('span'); txt.textContent = 'Aura paused while jammed';
        boostEl.appendChild(pill); boostEl.appendChild(txt);
      } else if (hasCombat || hasDisc) {
        const pill = document.createElement('span'); pill.className = 'boost-pill'; pill.textContent = '▲ ' + activeTargets.length + ' Boosted';
        const txt = document.createElement('span'); txt.textContent = parts.join(' · ');
        boostEl.appendChild(pill); boostEl.appendChild(txt);
      } else {
        boostEl.classList.add('income-only');
        const pill = document.createElement('span'); pill.className = 'boost-pill'; pill.textContent = 'Income Relay';
        const txt = document.createElement('span');
        txt.textContent = targets.length
          ? (targets.length + ' tower' + (targets.length === 1 ? '' : 's') + ' in range · Upgrade B (Amplify) to boost')
          : 'Generates +' + st.income + ' Focus/wave · Upgrade B (Amplify) to boost nearby towers';
        boostEl.appendChild(pill); boostEl.appendChild(txt);
      }
    }
  } else if (t.type === 'note') {
    const liveItems = [
      ['Slow', st.slowPct + '%', 'slow'],
      [st.freeze ? 'Freeze' : 'Duration', st.freeze ? (st.freeze / 60).toFixed(1) + 's' : (st.slowTicks / 60).toFixed(1) + 's', 'slow'],
      [st.auraSlow ? 'Aura Slow' : 'Range', st.auraSlow ? st.auraSlow + '%' : String(st.range), st.auraSlow ? 'slow' : ''],
    ];
    if (liveEl) { liveEl.hidden = false; fillStatRow(liveEl, liveItems); }
    fillStatRow($('inspectStats'), [['Damage', dispDmg(t.dmg || 0), 'dmg'], ['Hits', fmtCompact(t.hits || 0)], ['Kills', fmtCompact(t.kills || 0)]]);
    if (boostEl && aura.discount) {
      boostEl.hidden = false;
      boostEl.classList.add('income-only');
      const pill = document.createElement('span'); pill.className = 'boost-pill'; pill.textContent = '▲ Signal Discount';
      const txt = document.createElement('span'); txt.textContent = '-' + aura.discount + '% Upgrade Cost';
      boostEl.appendChild(pill); boostEl.appendChild(txt);
    }
  } else {
    const rateNow = eff.cd ? (60 / eff.cd) : 0;
    const dmgLabel = aura.dmg ? (dispDmg(eff.dmg) + ' (+' + dispDmg(aura.dmg) + ')') : dispDmg(eff.dmg);
    const rateLabel = rateNow ? (rateNow.toFixed(1) + '/s' + (aura.rate ? ' (+' + aura.rate + '%)' : '')) : '-';
    const rangeLabel = aura.range ? (eff.range + ' (+' + aura.range + '%)') : String(eff.range);
    if (liveEl && st.cd) {
      liveEl.hidden = false;
      fillStatRow(liveEl, [
        ['Shot Dmg', dmgLabel, aura.dmg ? 'boosted' : ''],
        ['Fire Rate', rateLabel, aura.rate ? 'boosted' : ''],
        ['Range', rangeLabel, aura.range ? 'boosted' : ''],
      ]);
    }
    fillStatRow($('inspectStats'), [['Total Dmg', dispDmg(t.dmg || 0), 'dmg'], ['Hits', fmtCompact(t.hits || 0)], ['Kills', fmtCompact(t.kills || 0)]]);
    if (boostEl && eff.boosted) {
      boostEl.hidden = false;
      const parts = [];
      if (aura.rate) parts.push('+' + aura.rate + '% Rate');
      if (aura.range) parts.push('+' + aura.range + '% Range');
      if (aura.dmg) parts.push('+' + dispDmg(aura.dmg) + ' Dmg');
      if (aura.discount) parts.push('-' + aura.discount + '% Upgrades');
      if (!eff.combatBoosted) boostEl.classList.add('income-only');
      const pill = document.createElement('span'); pill.className = 'boost-pill'; pill.textContent = '▲ Signal Boosted';
      const txt = document.createElement('span'); txt.textContent = parts.join(' · ');
      boostEl.appendChild(pill); boostEl.appendChild(txt);
    }
  }
  for (let p = 0; p < 2; p++) {
    const path = def.paths[p];
    const tier = t.tiers[p];
    const other = t.tiers[1 - p];
    const capped = other >= 3;
    $('pathName' + p).textContent = (p === 0 ? 'A · ' : 'B · ') + path.name;
    $('pathTier' + p).innerHTML = pips(tier, capped ? 2 : null);
    const btn = $('btnUp' + p);
    btn.setAttribute('aria-label', 'Upgrade path ' + (p === 0 ? 'A' : 'B') + ', ' + path.name);
    if ($('pathDelta' + p)) $('pathDelta' + p).textContent = '';
    if (tier >= 4) { $('pathDesc' + p).textContent = path.tiers[3].name + ': max tier'; btn.textContent = 'Max Tier'; btn.disabled = true; btn.classList.remove('can'); continue; }
    if (capped && tier >= 2) {
      $('pathDesc' + p).innerHTML = '';
      const lock = document.createElement('div');
      lock.className = 'path-lock';
      lock.textContent = 'Crosspath locked at tier 2. Raise the other path or keep this one at 2.';
      $('pathDesc' + p).appendChild(lock);
      btn.textContent = 'Crosspath stops at tier 2';
      btn.disabled = true; btn.classList.remove('can');
      continue;
    }
    const next = path.tiers[tier];
    $('pathDesc' + p).textContent = next.name + ': ' + scaleDamageCopy(next.desc);
    if ($('pathDelta' + p)) $('pathDelta' + p).textContent = upgradeDeltaText(t, p);
    const c = S.canUpgrade(g, t, p);
    btn.textContent = '';
    const label = document.createElement('span'); label.textContent = c.ok || c.cost !== undefined ? 'Tier ' + (tier + 1) : (c.why || 'Locked');
    btn.appendChild(label);
    if (c.cost !== undefined || c.ok) { const sp = document.createElement('span'); sp.className = 'ico spark sm'; btn.appendChild(sp); const n = document.createElement('span'); n.textContent = c.cost; btn.appendChild(n); }
    if (!c.ok && c.why && c.why !== 'Not enough Focus') { btn.textContent = c.why; }
    btn.disabled = !c.ok;
    btn.classList.toggle('can', c.ok);
  }
  const moveBtn = $('btnMove');
  const moveCost = typeof S.moveFee === 'function' ? S.moveFee(g) : (g.phase === 'wave' ? S.MOVE_FEE : 0);
  const moveWait = g.phase === 'wave' && (g.moveCd || 0) > 0;
  moveBtn.textContent = movingPad === t.pad ? 'Tap a free pad' : (moveWait ? 'Move cooling down' : (moveCost ? 'Move ' + moveCost + ' Focus' : 'Move'));
  moveBtn.classList.toggle('armed', movingPad === t.pad);
  moveBtn.disabled = (g.phase !== 'build' && g.phase !== 'wave') || moveWait;
  $('btnRecycle').textContent = recycleArm === t.pad ? 'Tap again to recycle' : ('Recycle for ' + S.recycleValue(t, g) + ' Focus');
  $('btnRecycle').classList.toggle('armed', recycleArm === t.pad);
  document.querySelectorAll('#targetRow .tgt').forEach((b) => b.classList.toggle('on', S.TARGET_MODES[+b.dataset.mode] === (t.target || 'first')));
  const see = SEES_HIDDEN[t.type];
  $('inspectRole').textContent = def.role + (see ? ' · ' + see : '');
  const ocBtn = $('btnOverclock');
  const oc = S.canOverclock(g, t);
  ocBtn.hidden = false;
  if (!S.isTowerMaxed(t)) {
    ocBtn.textContent = 'Max A/B paths (4/2) to unlock';
    ocBtn.disabled = true;
    ocBtn.classList.remove('can');
  } else if ((t.oc || 0) >= 3) {
    ocBtn.textContent = 'Overclock maxed'; ocBtn.disabled = true; ocBtn.classList.remove('can');
  } else {
    ocBtn.textContent = 'Overclock ' + ((t.oc || 0) + 1) + '/3  ' + oc.cost + ' Focus';
    ocBtn.disabled = !oc.ok;
    ocBtn.classList.toggle('can', oc.ok);
  }
}


// ---------- Enemy details and dock tower details (Dec 26 polish) ----------
// Every line below is taken from sim.js behavior. Counters name towers and the upgrade that matters.
const ENEMY_INFO = {
  whisper: { badge: 'Layer', desc: 'The smallest leftover layer. One hit pops it.', counters: [['Any tower', 'it has 1 layer and no armor']] },
  rumor: { badge: 'Splits', desc: 'Pops into 2 Whispers.', counters: [['Primary Source', 'splash catches the Whispers it leaves'], ['Signal Arc', 'chain hits several leftovers at once']] },
  noise: { badge: 'Splits', desc: 'Pops into 2 Rumors, which each split into 2 Whispers.', counters: [['Primary Source', 'splash clears the layers it leaves behind'], ['Signal Arc', 'chain jumps between the split layers']] },
  fud: { badge: 'Layers', desc: 'Slow cloud with 3 layers and no armor.', counters: [['Signal Arc', 'Cloud Breaker adds heavy shock damage to FUD Clouds'], ['Fact Check', 'cheap rapid hits chew through its layers']] },
  spam: { badge: 'Fast', desc: 'Fast sprinter with 1 layer.', counters: [['Community Note', 'slow gives other towers more time to hit it'], ['Primary Source', 'splash catches fast packs']] },
  headline: { badge: 'Armor 2', desc: 'Armor 2 blocks 2 damage from each hit that does not pierce.', counters: [['Primary Source', 'splash pierces armor'], ['Fact Check', 'Armor Pierce upgrade pierces armor'], ['Source Verifier', 'rail shots pierce armor']] },
  echo: { badge: 'Support', desc: 'Speeds up nearby enemies by 40 percent while they stay close.', counters: [['Focus fire', 'set targeting to Strong or take the Echo out first'], ['Source Verifier', 'long range, high damage shots']] },
  deepfake: { badge: 'Hidden', desc: 'Hidden. Towers can only target it if they see hidden enemies.', counters: [['Community Note', 'sees hidden from the start'], ['Source Verifier', 'sees hidden from the start'], ['Fact Check', 'sees hidden after Long Lens or Lightning Desk']] },
  botnet: { badge: 'Swarm', desc: 'Fast swarm. Moves faster in packs, and nearby bots speed up when one dies.', counters: [['Primary Source', 'splash hits the whole pack'], ['Signal Arc', 'chain jumps between bots'], ['Community Note', 'slow offsets the swarm speed boosts']] },
  astroturf: { badge: 'Shield', desc: 'Shields itself and enemies close to it, cutting damage to 60 percent until it is marked.', counters: [['Source Verifier', 'Shield Shred ignores the shield'], ['Primary Source', 'splash still lands, though the shield cuts damage']] },
  ragebait: { badge: 'Enrages', desc: 'Enrages below half HP and moves 45 percent faster.', counters: [['Source Verifier', 'big hits finish it before it sprints'], ['Community Note', 'slow and freeze hold it back']] },
  firewall: { badge: 'Armor 5', desc: 'Heavy armor. Armor 5 blocks 5 damage from each hit that does not pierce.', counters: [['Source Verifier', 'rail shots pierce armor'], ['Primary Source', 'splash pierces armor'], ['Fact Check', 'Armor Pierce upgrade pierces armor'], ['Signal Arc', 'Armor Surge upgrade pierces armor']] },
  copycat: { badge: 'Splits', desc: 'Splits into 2 fast Copycat Decoys when popped.', counters: [['Primary Source', 'splash catches the decoys'], ['Signal Arc', 'chain jumps to the decoys'], ['Community Note', 'slow keeps fast decoys in range']] },
  copydecoy: { badge: 'Fast', desc: 'Fast decoy left behind by a Copycat.', counters: [['Primary Source', 'splash catches fast decoys'], ['Community Note', 'slow keeps them in range']] },
  drumbeat: { badge: 'Boss', desc: 'Boss. Periodically speeds up enemies near it on the track by 40 percent.', counters: [['Source Verifier', 'Boss Sight and Final Check add boss damage'], ['Strike', 'the Strike ability deals heavy boss damage']] },
  echochamber: { badge: 'Boss', desc: 'Boss. Periodically spawns 3 Echoes behind it.', counters: [['Primary Source', 'splash clears the Echoes'], ['Signal Arc', 'chain clears the Echoes'], ['Source Verifier', 'boss damage upgrades']] },
  juggernaut: { badge: 'Boss', desc: 'Boss with armor 3. Periodically spawns 3 hidden Deepfakes behind it.', counters: [['Primary Source', 'splash pierces armor'], ['Source Verifier', 'pierces armor and adds boss damage'], ['Community Note', 'sees the hidden Deepfakes it spawns']] },
  blackout: { badge: 'Boss', desc: 'Final boss with armor 3. Periodically jams the nearest tower for a short time and drops fast Spam Bots near the end of the track.', counters: [['Primary Source', 'splash pierces armor'], ['Source Verifier', 'pierces armor and adds boss damage'], ['Spread out towers', 'one jam then cannot silence the whole defense']] },
};
const ENEMY_ORDER = ['noise', 'rumor', 'whisper', 'fud', 'spam', 'headline', 'echo', 'deepfake', 'botnet', 'astroturf', 'ragebait', 'firewall', 'copycat', 'copydecoy', 'drumbeat', 'echochamber', 'juggernaut', 'blackout'];


// Display-only scale for damage, HP and armor numbers (Petey, Dec 26, 2026: "1 damage is boring").
// The sim, balance and save codes are unchanged; every player-facing damage/HP/armor figure is shown 10x.
const DMG_DISPLAY_SCALE = 10;
function dispDmg(n) {
  const v = Math.round((Number(n) || 0) * DMG_DISPLAY_SCALE * 100) / 100;
  return fmtCompact(v);
}
function scaleDamageCopy(text) {
  if (!text) return text;
  return String(text)
    .replace(/(\d+)(?=( splash| rail)? damage)/g, (m) => String(Number(m) * DMG_DISPLAY_SCALE))
    .replace(/(\d+)(?= more damage)/g, (m) => String(Number(m) * DMG_DISPLAY_SCALE))
    .replace(/(\d+)(?= armor)/g, (m) => String(Number(m) * DMG_DISPLAY_SCALE))
    .replace(/(Armor )(\d+)/g, (m, a, n) => a + String(Number(n) * DMG_DISPLAY_SCALE))
    .replace(/(armor )(\d+)/g, (m, a, n) => a + String(Number(n) * DMG_DISPLAY_SCALE));
}
function fmtCompact(n) {
  n = Math.max(0, Math.floor(n || 0));
  if (n < 10000) return n.toLocaleString('en-US');
  if (n < 1000000) return (n / 1000).toFixed(n < 100000 ? 1 : 0).replace(/\.0$/, '') + 'k';
  return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
}
function fillStatRow(el, items) {
  el.textContent = '';
  el.classList.toggle('four', items.length === 4);
  for (const [label, value, cls] of items) {
    const chip = document.createElement('div'); chip.className = 'stat-chip' + (cls ? ' ' + cls : '');
    const b = document.createElement('b'); b.textContent = value;
    const sp = document.createElement('span'); sp.textContent = label;
    chip.appendChild(b); chip.appendChild(sp); el.appendChild(chip);
  }
}
function selectedEnemy() {
  if (!g || !enemySelId) return null;
  return g.enemies.find((e) => e.id === enemySelId && !e.dead) || null;
}
function openEnemyType(type) {
  if (!S.ENEMIES[type]) return;
  enemySelId = 0; enemyInfoType = type; dockInfoType = null;
  inspectPad = -1; unlockPad = -1; movingPad = -1;
  syncHud(true);
}
function cycleEnemy(dir) {
  const i = ENEMY_ORDER.indexOf(enemyInfoType);
  const n = ENEMY_ORDER.length;
  enemyInfoType = ENEMY_ORDER[((i < 0 ? 0 : i) + dir + n) % n];
  enemySelId = 0;
  syncHud(true);
}
function syncEnemyInfo() {
  const box = $('enemyInfo');
  const panel = $('panel');
  if (!enemyInfoType || !g) { box.hidden = true; panel.classList.remove('enemy-open'); return; }
  let live = selectedEnemy();
  if (enemySelId && !live) { enemySelId = 0; enemyInfoType = null; box.hidden = true; panel.classList.remove('enemy-open'); return; }
  const type = live ? live.type : enemyInfoType;
  const def = S.ENEMIES[type];
  const info = ENEMY_INFO[type] || { badge: 'Foe', desc: 'Standard wave foe.', counters: [] };
  box.hidden = false; panel.classList.add('enemy-open');
  $('enemyName').textContent = def.name;
  const badge = $('enemyBadge');
  badge.textContent = scaleDamageCopy(info.badge);
  badge.classList.toggle('boss', !!def.boss);
  badge.classList.toggle('threat', !def.boss && !!(def.armor || def.hidden || def.shield));
  drawEnemyIcon($('enemyIcon'), type);
  const wave = Math.max(1, g.wave || 1);
  if (live) {
    const bits = ['On the field'];
    if (live.shielded) bits.push('Shielded');
    if (live.mark > 0) bits.push('Marked');
    if (live.burn > 0) bits.push('Burning');
    if (live.enraged) bits.push('Enraged');
    if (live.frozen > 0) bits.push('Frozen');
    else if (live.slow > 0) bits.push('Slowed');
    $('enemyState').textContent = bits.join(' · ');
    const spd = Math.round((def.speed * (live.spd || 100)) / 100);
    fillStatRow($('enemyStats'), [['HP', dispDmg(Math.max(0, live.hp)) + '/' + dispDmg(live.maxHp)], ['Speed', String(spd)], ['Reward', '+' + S.killReward(wave, type)], ['Leaks', String(leakText(type))]]);
  } else {
    $('enemyState').textContent = 'Enemy guide';
    fillStatRow($('enemyStats'), [['HP', dispDmg(S.hpScale(wave, type))], ['Speed', String(def.speed)], ['Reward', '+' + S.killReward(wave, type)], ['Leaks', String(leakText(type))]]);
  }
  $('enemyDesc').textContent = scaleDamageCopy(info.desc);
  const ul = $('enemyCounters'); ul.textContent = '';
  for (const [who, why] of info.counters) {
    const li = document.createElement('li');
    const b = document.createElement('b'); b.textContent = who;
    li.appendChild(b); li.appendChild(document.createTextNode(': ' + scaleDamageCopy(why)));
    ul.appendChild(li);
  }
  const idx = ENEMY_ORDER.indexOf(type);
  $('enemyBrowseLabel').textContent = live ? 'Tap Prev or Next to browse all enemies' : 'Enemy ' + (idx + 1) + ' of ' + ENEMY_ORDER.length;
}
function leakText(type) {
  const d = S.ENEMIES[type];
  return d.leak;
}
function drawEnemyIcon(cv, type) {
  const c = cv.getContext('2d');
  c.clearRect(0, 0, cv.width, cv.height);
  drawEnemyShape(c, type, cv.width / 2, cv.height / 2, 1.5, 0);
}
function openDockInfo(type) {
  if (!S.TOWERS[type]) return;
  dockInfoType = type;
  enemySelId = 0; enemyInfoType = null;
  inspectPad = -1; unlockPad = -1; movingPad = -1; selectedType = null; ghostPad = -1;
  audio.click();
  syncHud(true);
}
function syncDockInfo() {
  const box = $('dockInfo');
  const panel = $('panel');
  if (!dockInfoType) { box.hidden = true; panel.classList.remove('dockinfo'); document.querySelectorAll('.tower-card.held').forEach((c) => c.classList.remove('held')); return; }
  const def = S.TOWERS[dockInfoType];
  box.hidden = false; panel.classList.add('dockinfo');
  document.querySelectorAll('.tower-card').forEach((c) => c.classList.toggle('held', c.dataset.tower === dockInfoType));
  $('dockInfoName').textContent = def.name;
  const see = SEES_HIDDEN[dockInfoType];
  $('dockInfoRole').textContent = def.role + (see ? ' · ' + see : '');
  drawTowerIcon($('dockInfoIcon'), dockInfoType);
  const st = def.base;
  const stats = [['Cost', String(def.cost)]];
  if (st.dmg) stats.push(['Damage', dispDmg(st.dmg)]);
  if (st.income) stats.push(['Focus', '+' + st.income]);
  stats.push(['Range', String(st.range)]);
  fillStatRow($('dockInfoStats'), stats);
  for (let p = 0; p < 2; p++) {
    $('dockPath' + p).textContent = (p === 0 ? 'A · ' : 'B · ') + def.paths[p].name;
    $('dockPathDesc' + p).textContent = def.paths[p].tiers.map((x) => x.name).join(', ');
  }
  const sel = $('btnDockInfoSelect');
  sel.disabled = g.focus < def.cost;
  sel.textContent = g.focus < def.cost ? 'Need ' + def.cost + ' Focus' : 'Select to Place';
}
$('btnCloseEnemy').addEventListener('click', () => { enemySelId = 0; enemyInfoType = null; syncHud(true); });
$('btnEnemyPrev').addEventListener('click', () => cycleEnemy(-1));
$('btnEnemyNext').addEventListener('click', () => cycleEnemy(1));
$('btnCloseDockInfo').addEventListener('click', () => { dockInfoType = null; syncHud(true); });
$('btnDockInfoSelect').addEventListener('click', () => { const t = dockInfoType; dockInfoType = null; if (t) selectTower(t); syncHud(true); });

function syncUnlockBar() {
  const bar = $('unlockBar');
  const panel = $('panel');
  if (unlockPad < 0 || S.padOpen(g, unlockPad)) { bar.hidden = true; panel.classList.remove('unlocking'); if (unlockPad >= 0 && S.padOpen(g, unlockPad)) unlockPad = -1; return; }
  bar.hidden = false; panel.classList.add('unlocking');
  const c = S.canUnlockPad(g, unlockPad);
  $('unlockName').textContent = 'Unlock extra pad' + (c.cost ? ' · ' + c.cost + ' Focus' : '');
  $('unlockState').textContent = c.ok ? 'Ready to unlock' : (c.why || 'Locked');
  $('unlockState').classList.toggle('bad', !c.ok);
  $('btnUnlock').disabled = !c.ok;
}

function syncAbilities() {
  for (const id of S.ABILITY_IDS) {
    const btn = document.querySelector('.ability[data-ability="' + id + '"]');
    const meta = id === 'orbital' ? $('abOrbital') : id === 'emp' ? $('abEmp') : $('abRepair');
    const c = S.canAbility(g, id);
    const cd = (g.abilityCd && g.abilityCd[id]) || 0;
    meta.textContent = cd > 0 ? Math.ceil(cd / 60) + 's' : S.ABILITIES[id].cost + ' Focus';
    btn.disabled = !c.ok;
    btn.classList.toggle('ready', c.ok);
    btn.title = S.ABILITIES[id].name + (c.ok ? '' : ': ' + c.why);
  }
}

function clearSelectionUI() { selectedType = null; ghostPad = -1; inspectPad = -1; unlockPad = -1; $('panel').classList.remove('placing', 'inspecting', 'unlocking'); }

// ---------- Drawing ----------
function drawTowerIcon(c, type) {
  const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
  drawTowerShape(x, type, c.width / 2, c.height / 2 + c.height * 0.06, c.width / 64 * 1.12, 0, [0, 0]);
}

function rrect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }

function drawTowerRing(x, type, cx, cy, size, sc) {
  const ring = TOWER_RING[type] || COL.bright;
  x.save();
  const grd = x.createRadialGradient(cx, cy + size * 0.30, 2, cx, cy + size * 0.30, size * 0.46);
  grd.addColorStop(0, ring + '55');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = grd; x.beginPath(); x.ellipse(cx, cy + size * 0.32, size * 0.42, size * 0.16, 0, 0, Math.PI * 2); x.fill();
  x.shadowColor = ring; x.shadowBlur = 10 * Math.max(0.7, sc);
  x.strokeStyle = ring; x.lineWidth = Math.max(1.8, 2.3 * sc);
  x.beginPath(); x.ellipse(cx, cy + size * 0.33, size * 0.38, size * 0.145, 0, 0, Math.PI * 2); x.stroke();
  if (type === 'research') {
    x.shadowBlur = 0; x.strokeStyle = '#93C5FD'; x.lineWidth = Math.max(1.1, 1.3 * sc);
    x.beginPath(); x.ellipse(cx, cy + size * 0.33, size * 0.30, size * 0.11, 0, 0, Math.PI * 2); x.stroke();
  } else {
    x.shadowBlur = 0; x.strokeStyle = 'rgba(245,250,250,.35)'; x.lineWidth = Math.max(0.8, 1 * sc);
    x.beginPath(); x.ellipse(cx, cy + size * 0.33, size * 0.30, size * 0.11, 0, 0, Math.PI * 2); x.stroke();
  }
  x.restore();
}

function drawTowerBadges(x, cx, cy, size, sc, tiers) {
  const total = (tiers[0] || 0) + (tiers[1] || 0);
  if (total > 0) {
    const n = total; const w = 4.6 * sc;
    for (let i = 0; i < n; i++) {
      const px = cx - ((n - 1) * w) / 2 + i * w;
      const py = cy + size * 0.46;
      x.beginPath(); x.fillStyle = '#020A0D'; x.arc(px, py, 2.3 * sc, 0, Math.PI * 2); x.fill();
      x.beginPath();
      x.fillStyle = i < (tiers[0] || 0) ? '#F5B942' : '#D6FFFB';
      x.arc(px, py, 1.8 * sc, 0, Math.PI * 2);
      x.fill();
    }
  }
  const top = Math.max(tiers[0] || 0, tiers[1] || 0);
    if (top >= 3) {
    x.save();
    x.strokeStyle = 'rgba(245,185,66,.38)'; x.lineWidth = Math.max(1.0, 1.2 * sc);
    x.beginPath(); x.ellipse(cx, cy + size * 0.33, size * 0.40, size * 0.14, 0, 0, Math.PI * 2); x.stroke();
    x.restore();
  }
}
function drawLiveTower(x, t, cx, cy) {
  const tkey = towerArtKey(t.type, t.tiers);
  const vis = ensureVis(t.pad);
  const now = visClock;
  const firing = now < vis.fireUntil;
  if (!fireArtReady(tkey) || !spriteReady(tkey)) {
    drawTowerShape(x, t.type, cx, cy, 1, vis.aim, t.tiers);
    return;
  }
  const top = Math.max(t.tiers[0] || 0, t.tiers[1] || 0);
  const size = towerDrawSize(t.type, tkey, 1);
  const acc = TOWER_ACCENT[t.type];
  x.save();
  x.fillStyle = 'rgba(0,0,0,.50)'; x.beginPath(); x.ellipse(cx, cy + size * 0.38, size * 0.42, size * 0.15, 0, 0, Math.PI * 2); x.fill();
  x.restore();
  drawTowerRing(x, t.type, cx, cy, size, 1);
  if (top >= 3) {
    x.save();
    const a = 0.06 + top * 0.02;
    const grd = x.createRadialGradient(cx, cy + size * 0.2, 2, cx, cy + size * 0.2, size * 0.48);
    grd.addColorStop(0, 'rgba(245,185,66,' + a.toFixed(2) + ')');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = grd; x.beginPath(); x.arc(cx, cy + size * 0.2, size * 0.48, 0, Math.PI * 2); x.fill();
    x.restore();
  }
  const art = FIRE_ART[tkey];
  if (art.mode === 'turret') {
    const [ax, ay] = spriteAnchor(cx, cy, size);
    drawSpriteOutlined(x, art.base, ax, ay, size, acc);
    const tw = turretWorld(t, vis, now);
    const turretKey = firing ? art.turretFire : art.turret;
    drawTurretSprite(x, turretKey, tw.tx, tw.ty, size, vis.aim);
    if (now < vis.flashUntil) {
      const age = FLASH_MS - (vis.flashUntil - now);
      const flashIdx = art.muzzles.length > 1 ? -1 : vis.muzzle;
      if (flashIdx < 0) {
        for (let i = 0; i < art.muzzles.length; i++) {
          const [mx, my] = muzzleWorld(t, vis, now, i);
          drawMuzzleFlash(x, mx, my, vis.aim, acc, age);
        }
      } else {
        const [mx, my] = muzzleWorld(t, vis, now, vis.muzzle);
        drawMuzzleFlash(x, mx, my, vis.aim, acc, age);
      }
    }
  } else {
    const frameKey = firing ? art.fire : tkey;
    drawSpriteOutlined(x, frameKey, cx, cy - size * 0.04, size, acc);
    if (now < vis.pulseUntil) {
      const dur = FIRE_MS[t.type] || 120;
      const [ex, ey] = emitterWorld(t);
      drawEmitterPulse(x, t.type, ex, ey, dur - (vis.pulseUntil - now), dur);
    }
  }
  drawTowerBadges(x, cx, cy, size, 1, t.tiers);
}

function drawTowerShape(x, type, cx, cy, sc, aim, tiers) {
  const tkey = towerArtKey(type, tiers);
  if (spriteReady(tkey)) {
    const top = Math.max(tiers[0] || 0, tiers[1] || 0);
    const size = towerDrawSize(type, tkey, sc);
    const acc = TOWER_ACCENT[type];
    // ground shadow, color ring, and tier aura
    x.save();
    x.fillStyle = 'rgba(0,0,0,.50)'; x.beginPath(); x.ellipse(cx, cy + size * 0.38, size * 0.42, size * 0.15, 0, 0, Math.PI * 2); x.fill();
    x.restore();
    drawTowerRing(x, type, cx, cy, size, sc);
    if (top >= 3) {
      x.save();
      const a = 0.06 + top * 0.02;
      const grd = x.createRadialGradient(cx, cy + size * 0.2, 2, cx, cy + size * 0.2, size * 0.48);
      grd.addColorStop(0, 'rgba(245,185,66,' + a.toFixed(2) + ')');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = grd; x.beginPath(); x.arc(cx, cy + size * 0.2, size * 0.48, 0, Math.PI * 2); x.fill();
      x.restore();
    }
    drawSpriteOutlined(x, tkey, cx, cy - size * 0.04, size, acc);
    drawTowerBadges(x, cx, cy, size, sc, tiers);
    return;
  }
  const acc = TOWER_ACCENT[type];
  x.save(); x.translate(cx, cy); x.scale(sc, sc);
  // base pad plate
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(0, 9, 17, 6, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#0A2630'; x.strokeStyle = acc; x.lineWidth = 2;
  x.beginPath(); x.arc(0, 4, 14, 0, Math.PI * 2); x.fill(); x.stroke();
  const tierSum = (tiers[0] || 0) + (tiers[1] || 0);
  if (type === 'fact') {
    // magnifier on a stand
    x.save(); x.rotate(aim);
    x.strokeStyle = COL.t1; x.lineWidth = 3.5; x.beginPath(); x.moveTo(4, 0); x.lineTo(15, 0); x.stroke();
    x.fillStyle = 'rgba(49,209,198,.25)'; x.beginPath(); x.arc(-2, -6, 9, 0, Math.PI * 2); x.fill();
    x.strokeStyle = acc; x.lineWidth = 3; x.beginPath(); x.arc(-2, -6, 9, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = COL.t1; x.lineWidth = 2; x.beginPath(); x.moveTo(-6, -3); x.lineTo(-2, -7); x.lineTo(3, -10); x.stroke();
    x.restore();
  } else if (type === 'source') {
    // archive stack with violet crystal
    x.fillStyle = '#1b2f55'; x.strokeStyle = acc; x.lineWidth = 2;
    for (let i = 0; i < 3; i++) { rrect(x, -11, -2 - i * 5, 22, 4.5, 1.5); x.fill(); x.stroke(); }
    x.fillStyle = acc; x.beginPath(); x.moveTo(0, -26); x.lineTo(6, -19); x.lineTo(0, -13); x.lineTo(-6, -19); x.closePath(); x.fill();
    x.fillStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.moveTo(0, -26); x.lineTo(2, -19); x.lineTo(0, -16); x.closePath(); x.fill();
  } else if (type === 'note') {
    // speech note bubble with check
    x.fillStyle = '#0f3b33'; x.strokeStyle = acc; x.lineWidth = 2.2;
    rrect(x, -12, -24, 24, 17, 5); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(-4, -7); x.lineTo(-6, -1); x.lineTo(1, -7); x.closePath(); x.fillStyle = '#0f3b33'; x.fill();
    x.strokeStyle = COL.t1; x.lineWidth = 2.4; x.beginPath(); x.moveTo(-6, -15); x.lineTo(-2, -11); x.lineTo(6, -20); x.stroke();
  } else if (type === 'boost') {
    // broadcast dish with gold spark
    x.strokeStyle = COL.t2; x.lineWidth = 2.5; x.beginPath(); x.moveTo(0, 2); x.lineTo(0, -8); x.stroke();
    x.save(); x.translate(0, -12); x.rotate(-0.5 + Math.sin(aim) * 0.05);
    x.fillStyle = '#0c3f45'; x.strokeStyle = COL.bright; x.lineWidth = 2.2;
    x.beginPath(); x.arc(0, 0, 10, Math.PI * 0.05, Math.PI * 0.95); x.closePath(); x.fill(); x.stroke();
    x.restore();
    x.fillStyle = COL.gold; x.beginPath();
    const r1 = 5, r2 = 2;
    for (let i = 0; i < 8; i++) { const rr = i % 2 ? r2 : r1; const a = -Math.PI / 2 + (i * Math.PI) / 4; x.lineTo(Math.cos(a) * rr, -24 + Math.sin(a) * rr); }
    x.closePath(); x.fill();
  }
  // tier pips under tower
  if (tierSum > 0) {
    for (let p = 0; p < 2; p++) for (let i = 0; i < tiers[p]; i++) {
      x.fillStyle = p === 0 ? COL.gold : COL.t1;
      x.beginPath(); x.arc(-12 + i * 4.2 + p * 0, 15 + p * 4, 1.6, 0, Math.PI * 2); x.fill();
    }
  }
  x.restore();
}


// Boss contrast: tinted silhouette rim (cached per sprite) plus a pulsing aura ring.
let ts0 = 0;
const RIM_CACHE = {};
const BOSS_RIM = { drumbeat: '#FF8A7A', echochamber: '#F9A8D4', juggernaut: '#F0ABFC', blackout: '#FDE68A' };
function rimSprite(key, color, px) {
  const ck = key + '|' + color + '|' + px;
  if (RIM_CACHE[ck]) return RIM_CACHE[ck];
  const im = SPR[key];
  const pad = 6;
  const c = document.createElement('canvas');
  c.width = px + pad * 2; c.height = px + pad * 2;
  const q = c.getContext('2d');
  const sil = document.createElement('canvas');
  sil.width = c.width; sil.height = c.height;
  const sq = sil.getContext('2d');
  sq.drawImage(im, pad, pad, px, px);
  sq.globalCompositeOperation = 'source-in';
  sq.fillStyle = color; sq.fillRect(0, 0, sil.width, sil.height);
  const r = Math.max(2, Math.round(px / 26));
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; q.drawImage(sil, Math.cos(a) * r, Math.sin(a) * r); }
  // dark outer edge so the rim separates from bright swarms
  const outline = document.createElement('canvas');
  outline.width = c.width; outline.height = c.height;
  const oq = outline.getContext('2d');
  oq.drawImage(c, 0, 0);
  oq.globalCompositeOperation = 'source-in';
  oq.fillStyle = '#020A0D'; oq.fillRect(0, 0, c.width, c.height);
  const out = document.createElement('canvas');
  out.width = c.width; out.height = c.height;
  const uq = out.getContext('2d');
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; uq.drawImage(outline, Math.cos(a) * 1.6, Math.sin(a) * 1.6); }
  uq.drawImage(c, 0, 0);
  RIM_CACHE[ck] = { c: out, pad };
  return RIM_CACHE[ck];
}
function drawBossRim(x, key, cx, cy, size, ts) {
  const color = BOSS_RIM[key] || '#FDE68A';
  const pulse = reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(ts / 300);
  x.save();
  const grd = x.createRadialGradient(cx, cy, size * 0.3, cx, cy, size * 0.66);
  grd.addColorStop(0, color + '55');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalAlpha = 0.55 + 0.3 * pulse;
  x.fillStyle = grd; x.beginPath(); x.arc(cx, cy, size * 0.66, 0, Math.PI * 2); x.fill();
  x.globalAlpha = 0.75;
  x.strokeStyle = color; x.lineWidth = 1.6;
  x.beginPath(); x.ellipse(cx, cy + size * 0.36, size * 0.42, size * 0.15, 0, 0, Math.PI * 2); x.stroke();
  x.restore();
  const px = Math.max(32, Math.round(size * (window.devicePixelRatio || 1) * 1.5));
  const rim = rimSprite(key, color, px);
  const k = size / px;
  const w = rim.c.width * k;
  x.drawImage(rim.c, cx - w / 2, cy - w / 2, w, w);
}

function enemyDrawSize(type, sc) {
  const map = { noise: 27, rumor: 24, whisper: 21, fud: 30, headline: 30, echo: 30, deepfake: 30, drumbeat: 64, echochamber: 68, juggernaut: 72, blackout: 76, spam: 26, botnet: 26, astroturf: 30, ragebait: 32, firewall: 34, copycat: 30, copydecoy: 20 };
  const boss = S.ENEMIES[type] && S.ENEMIES[type].boss;
  return (map[type] || 28) * (boss ? 1.12 : UNIT_SCALE) * (sc || 1);
}
function fitSpriteOnBoard(cx, cy, size) {
  const m = size * 0.64;
  return [
    Math.max(m, Math.min(S.WORLD_W - m, cx)),
    Math.max(m, Math.min(S.WORLD_H - m, cy)),
  ];
}

function enemyPathIndex(e) {
  return Math.max(0, Math.min(S.PATH.total, (e && e.s) | 0));
}
function enemyFaceX(e) {
  const s = enemyPathIndex(e);
  if (S.PATH.hx[s]) return S.PATH.hx[s];
  for (let i = s; i >= 0; i--) if (S.PATH.hx[i]) return S.PATH.hx[i];
  return 1;
}
function enemyMotion(e, sc) {
  if (!e || reduceMotion) return { bob: 0, squash: 1, lean: 0, face: e ? enemyFaceX(e) : 1, jitterX: 0, jitterY: 0 };
  const s = enemyPathIndex(e);
  const face = enemyFaceX(e);
  const pace = 5.2 + Math.min(3.2, (S.ENEMIES[e.type].speed || 40) / 28);
  const phase = ts0 / 1000 * pace + e.id * 1.7;
  const bob = Math.sin(phase) * (1.6 + Math.min(0.9, (S.ENEMIES[e.type].speed || 40) / 120)) * sc;
  const squash = 1 + Math.sin(phase) * 0.045;
  const ahead = Math.min(S.PATH.total, s + 18);
  const turning = S.PATH.hx[s] !== S.PATH.hx[ahead] || S.PATH.hy[s] !== S.PATH.hy[ahead];
  const leanAmt = turning ? (8 * Math.PI / 180) : 0;
  const turnDir = (S.PATH.hx[ahead] - S.PATH.hx[s]) || (S.PATH.hy[ahead] - S.PATH.hy[s]) || 0;
  const lean = leanAmt * Math.sign(turnDir || face);
  const stun = e.stun > 0;
  const jitterX = stun ? Math.sin(ts0 / 28 + e.id) * 1.4 * sc : 0;
  const jitterY = stun ? Math.cos(ts0 / 24 + e.id) * 1.1 * sc : 0;
  return { bob, squash, lean, face, jitterX, jitterY };
}
function drawEnemyStatus(x, e, cx, cy, size, sc) {
  if (!e) return;
  const def = S.ENEMIES[e.type];
  if ((e.type === 'spam' || e.boosted > 0) && !reduceMotion) {
    const face = enemyFaceX(e);
    x.save();
    x.strokeStyle = e.boosted > 0 ? 'rgba(251,191,36,.7)' : 'rgba(244,114,182,.55)';
    x.lineWidth = 1.6 * sc;
    for (let i = 1; i <= 3; i++) {
      x.globalAlpha = 0.28 / i;
      x.beginPath(); x.moveTo(cx - face * (6 + i * 4) * sc, cy - 2 * sc); x.lineTo(cx - face * (12 + i * 5) * sc, cy + 1 * sc); x.stroke();
    }
    x.restore();
  }
  if (e.frozen > 0) {
    x.save();
    x.fillStyle = 'rgba(186,230,253,.28)';
    x.beginPath(); x.arc(cx, cy, size * 0.42, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(224,242,254,.9)'; x.lineWidth = 1.4;
    x.beginPath(); x.arc(cx, cy, size * 0.46, 0, Math.PI * 2); x.stroke();
    x.restore();
  } else if (e.slow > 0) {
    x.save();
    x.strokeStyle = 'rgba(56,189,248,.9)'; x.lineWidth = 1.6;
    x.setLineDash([3, 2]);
    x.beginPath(); x.arc(cx, cy, size * 0.46, 0, Math.PI * 2); x.stroke();
    x.setLineDash([]);
    x.restore();
  }
  if (e.stun > 0) {
    x.save();
    x.fillStyle = '#FDE68A';
    for (let i = 0; i < 3; i++) {
      const a = ts0 / 90 + i * 2.1 + e.id;
      x.beginPath(); x.arc(cx + Math.cos(a) * size * 0.38, cy + Math.sin(a) * size * 0.28, 1.5 * sc, 0, Math.PI * 2); x.fill();
    }
    x.restore();
  }
  if (def.armor) {
    x.save();
    x.strokeStyle = 'rgba(226,232,240,.85)'; x.lineWidth = 1.3;
    x.beginPath(); x.arc(cx + size * 0.22, cy - size * 0.2, 2.2 * sc, 0, Math.PI * 2); x.stroke();
    x.restore();
  }
  if (e.burn > 0) {
    x.save();
    x.fillStyle = 'rgba(251,146,60,.30)';
    x.beginPath(); x.arc(cx, cy, size * 0.4, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(251,146,60,.95)'; x.lineWidth = 1.5;
    x.beginPath(); x.arc(cx, cy, size * 0.42, 0, Math.PI * 2); x.stroke();
    x.restore();
  }
  if (e.mark > 0) {
    x.save();
    x.strokeStyle = 'rgba(248,113,113,.95)'; x.lineWidth = 1.6;
    x.beginPath(); x.arc(cx, cy, size * 0.48, 0, Math.PI * 2); x.stroke();
    x.restore();
  }
  if (e.shielded) {
    x.save();
    x.strokeStyle = 'rgba(250,204,21,.95)'; x.lineWidth = 1.8;
    x.beginPath(); x.arc(cx, cy, size * 0.52, 0, Math.PI * 2); x.stroke();
    x.restore();
  }
  if (e.stun > 0) {
    x.save();
    const spin = reduceMotion ? 0 : (ts0 / 160);
    x.strokeStyle = 'rgba(250,204,21,.95)'; x.lineWidth = 1.8;
    x.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = spin + (i / 6) * Math.PI * 2;
      const r = size * (i % 2 ? 0.40 : 0.56);
      const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.closePath(); x.stroke();
    x.fillStyle = '#E0F2FE';
    for (let i = 0; i < 3; i++) {
      const a = spin * 1.4 + (i / 3) * Math.PI * 2;
      x.beginPath(); x.arc(cx + Math.cos(a) * size * 0.50, cy + Math.sin(a) * size * 0.50, 1.9 * sc, 0, Math.PI * 2); x.fill();
    }
    x.restore();
  }
  if (e.enraged) {
    x.save();
    x.strokeStyle = 'rgba(248,113,113,.95)'; x.lineWidth = 1.8;
    x.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = size * (i % 2 ? 0.42 : 0.54);
      const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.closePath(); x.stroke();
    x.restore();
  }
  if (e.type === 'rumor' || e.type === 'whisper') {
    x.save();
    x.globalCompositeOperation = 'lighter';
    x.globalAlpha = e.type === 'rumor' ? 0.22 : 0.16;
    x.fillStyle = e.type === 'rumor' ? COL.pink : '#FFD2CD';
    x.beginPath(); x.arc(cx, cy, size * 0.34, 0, Math.PI * 2); x.fill();
    x.restore();
  }
}
function drawEnemySprite(x, key, cx, cy, size, rim, alpha, motion) {
  x.save();
  x.translate(cx, cy);
  x.rotate(motion.lean);
  x.scale((motion.face < 0 ? -1 : 1), motion.squash);
  x.translate(-cx, -cy);
  if (S.ENEMIES && rim) drawSpriteOutlined(x, key, cx, cy, size, rim, alpha);
  x.restore();
}
function drawEnemyShape(x, type, cx, cy, sc, flash, e) {
  const rumorKey = spriteReady('rumor') ? 'rumor' : 'noise';
  const whisperKey = spriteReady('whisper') ? 'whisper' : 'noise';
  const map = { noise: ['noise', 27], rumor: [rumorKey, 24], whisper: [whisperKey, 21], fud: ['fud', 30], headline: ['headline', 30], echo: ['echo', 30], deepfake: ['deepfake', 30], drumbeat: ['drumbeat', 64], echochamber: ['echochamber', 68], juggernaut: ['juggernaut', 72], blackout: ['blackout', 76], spam: ['spam', 26], botnet: ['botnet', 26], astroturf: ['astroturf', 30], ragebait: ['ragebait', 32], firewall: ['firewall', 34], copycat: ['copycat', 30], copydecoy: ['copycat', 20] };
  const motion = enemyMotion(e, sc);
  const fudNudge = type === 'fud' && e ? ((e.id % 3) - 1) * 3.2 * (sc || 1) : 0;
  const dx = cx + motion.jitterX + fudNudge, dy = cy + motion.bob + motion.jitterY + (type === 'fud' && e ? ((e.id % 2) ? 1.6 : -1.4) * (sc || 1) : 0);
  if (map[type] && spriteReady(map[type][0])) {
    const [key] = map[type];
    const size = enemyDrawSize(type, sc);
    x.save();
    if (S.ENEMIES[type].hidden) x.globalAlpha = 0.6;
    else if (type === 'fud') x.globalAlpha = 0.82;
    x.fillStyle = 'rgba(0,0,0,.52)'; x.beginPath(); x.ellipse(cx, cy + size * 0.36, size * 0.36, size * 0.13, 0, 0, Math.PI * 2); x.fill();
    x.restore();
    drawEnemyStatus(x, e, dx, dy, size, sc);
    if (S.ENEMIES[type].boss) drawBossRim(x, key, dx, dy, size, ts0);
    if (type === 'botnet') {
      x.save();
      x.strokeStyle = 'rgba(248,113,113,.85)'; x.lineWidth = 1.8;
      x.shadowColor = '#F87171'; x.shadowBlur = 8;
      x.beginPath(); x.arc(dx, dy, size * 0.48, 0, Math.PI * 2); x.stroke();
      x.restore();
    }
    const rim = S.ENEMIES[type].boss ? (BOSS_RIM[key] || '#FDE68A') : (type === 'rumor' ? COL.pink : type === 'whisper' ? '#67E8F9' : type === 'spam' ? '#F87171' : (ENEMY_EDGE[type] || COL.coral));
    drawEnemySprite(x, key, dx, dy, size, rim, S.ENEMIES[type].hidden ? 0.72 : (type === 'fud' ? 0.84 : 1), motion);
    if (flash > 0) {
      x.save(); x.globalAlpha = 0.92; x.globalCompositeOperation = 'lighter';
      x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(dx, dy, size * 0.34, 0, Math.PI * 2); x.fill();
      x.restore();
    }
    return;
  }
  if (type === 'spam') {
    // Spam Bot: shaded mini drone, high contrast light rim on dark body
    drawEnemyStatus(x, e, dx, dy, 18 * sc, sc);
    x.save(); x.translate(dx, dy); x.rotate(motion.lean); x.scale((motion.face < 0 ? -1 : 1) * sc * UNIT_SCALE, motion.squash * sc * UNIT_SCALE);
    x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(0, 7, 8, 2.6, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#C9DADD'; x.fillRect(-12, -2, 4, 4); x.fillRect(8, -2, 4, 4);
    const bg = x.createLinearGradient(0, -7, 0, 7);
    bg.addColorStop(0, '#5d7480'); bg.addColorStop(0.5, '#22343d'); bg.addColorStop(1, '#0d1c23');
    x.fillStyle = bg; x.strokeStyle = flash > 0 ? '#FFFFFF' : '#F5FAFA'; x.lineWidth = 1.8;
    rrect(x, -8, -7, 16, 14, 4); x.fill(); x.stroke();
    x.fillStyle = '#FF6F61'; x.beginPath(); x.arc(-3, -1, 1.8, 0, Math.PI * 2); x.arc(3, -1, 1.8, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#F472B6'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(0, -7); x.lineTo(0, -11); x.stroke();
    x.fillStyle = '#F472B6'; x.beginPath(); x.arc(0, -12, 1.6, 0, Math.PI * 2); x.fill();
    x.restore();
    return;
  }
  const def = S.ENEMIES[type];
  const edge = ENEMY_EDGE[type] || COL.coral;
  x.save(); x.translate(cx, cy); x.scale(sc, sc);
  x.lineWidth = 2.2; x.strokeStyle = flash > 0 ? '#FFFFFF' : edge; x.fillStyle = flash > 0 ? '#7d8f96' : BODY;
  if (def.boss) {
    const R = def.r;
    x.shadowColor = edge; x.shadowBlur = 14;
    x.fillStyle = '#2a1d2a';
    if (type === 'drumbeat') {
      x.beginPath(); x.ellipse(0, 0, R, R * 0.82, 0, 0, Math.PI * 2); x.fill(); x.stroke();
      x.shadowBlur = 0; x.strokeStyle = COL.pink; x.lineWidth = 1.6;
      x.beginPath(); x.ellipse(0, 0, R * 0.62, R * 0.48, 0, 0, Math.PI * 2); x.stroke();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; x.beginPath(); x.moveTo(Math.cos(a) * R * 0.65, Math.sin(a) * R * 0.5); x.lineTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.78); x.stroke(); }
    } else if (type === 'echochamber') {
      x.beginPath(); x.arc(0, 0, R, 0, Math.PI * 2); x.fill(); x.stroke(); x.shadowBlur = 0;
      x.strokeStyle = COL.pink; x.lineWidth = 1.8;
      for (const rr of [0.7, 0.45, 0.22]) { x.beginPath(); x.arc(0, 0, R * rr, 0, Math.PI * 2); x.stroke(); }
    } else if (type === 'juggernaut') {
      x.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; x.lineTo(Math.cos(a) * R, Math.sin(a) * R); } x.closePath(); x.fill(); x.stroke(); x.shadowBlur = 0;
      x.strokeStyle = COL.t2; x.lineWidth = 2; x.strokeRect(-R * 0.45, -R * 0.3, R * 0.9, R * 0.6);
      x.fillStyle = COL.pink; x.fillRect(-R * 0.3, -R * 0.1, R * 0.18, R * 0.18); x.fillRect(R * 0.12, -R * 0.1, R * 0.18, R * 0.18);
    } else {
      x.beginPath(); for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8; const rr = i % 2 ? R * 0.78 : R * 1.08; x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } x.closePath(); x.fill(); x.stroke(); x.shadowBlur = 0;
      x.fillStyle = '#040F14'; x.beginPath(); x.arc(0, 0, R * 0.45, 0, Math.PI * 2); x.fill();
      x.strokeStyle = COL.pink; x.beginPath(); x.arc(0, 0, R * 0.45, 0, Math.PI * 2); x.stroke();
    }
    x.restore();
    return;
  }
  if (def.hidden) x.globalAlpha = 0.55;
  const r = def.r;
  x.shadowColor = edge; x.shadowBlur = 6;
  if (type === 'whisper') { x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill(); x.stroke(); }
  else if (type === 'rumor') { x.beginPath(); x.moveTo(0, -r - 1); x.lineTo(r + 1, r - 1); x.lineTo(-r - 1, r - 1); x.closePath(); x.fill(); x.stroke(); }
  else if (type === 'noise') { x.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5; const rr = i % 2 ? r * 0.75 : r * 1.15; x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } x.closePath(); x.fill(); x.stroke(); }
  else if (type === 'fud') { x.beginPath(); x.arc(-r * 0.4, 1, r * 0.6, 0, Math.PI * 2); x.arc(r * 0.35, 2, r * 0.55, 0, Math.PI * 2); x.arc(0, -r * 0.3, r * 0.7, 0, Math.PI * 2); x.fill(); x.stroke(); }
  else if (type === 'spam') { rrect(x, -r, -r * 0.8, r * 2, r * 1.6, 2); x.fill(); x.stroke(); x.shadowBlur = 0; x.strokeStyle = edge; x.lineWidth = 1.4; x.beginPath(); x.moveTo(-r, -r * 0.8); x.lineTo(0, 0); x.lineTo(r, -r * 0.8); x.stroke(); }
  else if (type === 'headline') { rrect(x, -r, -r * 0.85, r * 2, r * 1.7, 2); x.fill(); x.stroke(); x.shadowBlur = 0; x.fillStyle = COL.pink; x.fillRect(-r * 0.6, -r * 0.45, r * 1.2, 2.2); x.fillStyle = COL.t2; x.fillRect(-r * 0.6, 0, r * 1.2, 1.6); x.fillRect(-r * 0.6, r * 0.35, r * 0.8, 1.6); }
  else if (type === 'echo') { x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill(); x.stroke(); x.shadowBlur = 0; x.beginPath(); x.arc(0, 0, r * 0.55, 0, Math.PI * 2); x.stroke(); }
  else if (type === 'deepfake') { x.beginPath(); x.moveTo(0, -r); x.lineTo(r, 0); x.lineTo(0, r); x.lineTo(-r, 0); x.closePath(); x.fill(); x.stroke(); x.shadowBlur = 0; x.fillStyle = edge; x.fillRect(-r * 0.45, -1.5, r * 0.3, 3); x.fillRect(r * 0.15, -1.5, r * 0.3, 3); }
  x.restore();
}

let bgCache = null;
function tracePath(x) {
  const P = S.PATH;
  x.beginPath(); x.moveTo(P.xs[0] / S.FP, P.ys[0] / S.FP);
  for (let i = 1; i < S.WAYPOINTS.length; i++) x.lineTo(S.WAYPOINTS[i][0], S.WAYPOINTS[i][1]);
}
function buildBackground() {
  const c = document.createElement('canvas');
  const dpr = 2;
  c.width = S.WORLD_W * dpr; c.height = S.WORLD_H * dpr;
  const x = c.getContext('2d'); x.scale(dpr, dpr);
  if (spriteReady('board')) {
    x.save();
    x.filter = 'brightness(1.07)';
    x.drawImage(SPR.board, 0, 0, S.WORLD_W, S.WORLD_H);
    x.restore();
  } else {
    const grd = x.createRadialGradient(180, 210, 30, 180, 280, 420);
    grd.addColorStop(0, '#07161d'); grd.addColorStop(0.55, '#041016'); grd.addColorStop(1, '#02080c');
    x.fillStyle = grd; x.fillRect(0, 0, S.WORLD_W, S.WORLD_H);
    x.save();
    x.strokeStyle = 'rgba(49,209,198,.11)'; x.lineWidth = 1;
    for (const r of [64, 112, 168, 228, 292]) { x.beginPath(); x.arc(180, 286, r, 0, Math.PI * 2); x.stroke(); }
    x.restore();
    for (let py = 0; py < S.WORLD_H; py += 56) {
      for (let px = 0; px < S.WORLD_W; px += 60) {
        const odd = ((px / 60) + (py / 56)) % 2 === 0;
        x.fillStyle = odd ? 'rgba(10,32,40,.28)' : 'rgba(6,20,26,.18)';
        x.fillRect(px + 1, py + 1, 58, 54);
      }
    }
  }
  // props: dishes and tanks in margins
  const prop = (px, py, kind) => {
    x.save(); x.translate(px, py);
    if (kind === 0) { x.strokeStyle = '#2b5562'; x.lineWidth = 2; x.beginPath(); x.arc(0, 0, 8, Math.PI, 0); x.stroke(); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, 6); x.stroke(); }
    else { x.fillStyle = '#0E2F3A'; x.strokeStyle = '#2b5562'; x.lineWidth = 1.5; rrect(x, -6, -9, 12, 18, 4); x.fill(); x.stroke(); }
    x.restore();
  };
  prop(8, 66, 1); prop(452, 128, 0); prop(8, 190, 0); prop(452, 252, 1); prop(8, 314, 1); prop(452, 376, 0);
  // recessed glowing signal trench
  const P = S.PATH;
  x.lineJoin = 'round'; x.lineCap = 'round';
  x.strokeStyle = 'rgba(0,0,0,.62)'; x.lineWidth = 42; tracePath(x); x.stroke();
  x.strokeStyle = 'rgba(19,169,166,.16)'; x.lineWidth = 38; tracePath(x); x.stroke();
  x.save(); x.translate(0, 2.5); x.strokeStyle = 'rgba(0,0,0,.50)'; x.lineWidth = 34; tracePath(x); x.stroke(); x.restore();
  x.strokeStyle = '#163844'; x.lineWidth = 32; tracePath(x); x.stroke();
  x.strokeStyle = '#071820'; x.lineWidth = 27; tracePath(x); x.stroke();
  x.strokeStyle = '#0A242C'; x.lineWidth = 22; tracePath(x); x.stroke();
  x.save(); x.translate(0, -1.2); x.strokeStyle = 'rgba(31,214,200,.12)'; x.lineWidth = 16; tracePath(x); x.stroke(); x.restore();
  x.strokeStyle = 'rgba(49,209,198,.55)'; x.lineWidth = 28; x.globalAlpha = 0.28; tracePath(x); x.stroke(); x.globalAlpha = 1;
  x.lineJoin = 'round';
  x.lineCap = 'round';
  x.strokeStyle = 'rgba(18,70,82,.95)';
  x.lineWidth = 33.6;
  tracePath(x); x.stroke();
  x.strokeStyle = '#0A242C';
  x.lineWidth = 30.2;
  tracePath(x); x.stroke();
  x.strokeStyle = 'rgba(125,245,236,.62)';
  x.lineWidth = 28.6;
  tracePath(x); x.stroke();
  x.strokeStyle = '#0A242C';
  x.lineWidth = 25.8;
  tracePath(x); x.stroke();
  x.save(); x.translate(0, -1.2); x.strokeStyle = 'rgba(31,214,200,.12)'; x.lineWidth = 16; tracePath(x); x.stroke(); x.restore();
  bgCache = c;
}

function drawPathFlow(x, ts) {
  const P = S.PATH;
  const spacing = 92 * S.FP;
  const drift = reduceMotion ? 0 : ((ts / 28) % 92) * S.FP;
  x.save();
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (let s = 40 * S.FP + drift; s < P.total - 22 * S.FP; s += spacing) {
    const i = Math.max(0, Math.min(P.total, s | 0));
    const px = P.xs[i] / S.FP, py = P.ys[i] / S.FP;
    const hx = P.hx[i], hy = P.hy[i];
    const nx = -hy, ny = hx;
    x.strokeStyle = 'rgba(2,10,13,.32)'; x.lineWidth = 2.4;
    x.beginPath();
    x.moveTo(px - hx * 4.2 + nx * 3.6, py - hy * 4.2 + ny * 3.6);
    x.lineTo(px + hx * 4.4, py + hy * 4.4);
    x.lineTo(px - hx * 4.2 - nx * 3.6, py - hy * 4.2 - ny * 3.6);
    x.stroke();
    const pulse = reduceMotion ? 0.46 : 0.32 + 0.28 * (0.5 + 0.5 * Math.sin(ts / 220 + s / 80));
    x.strokeStyle = 'rgba(125,245,236,' + pulse.toFixed(2) + ')'; x.lineWidth = 1.55;
    x.beginPath();
    x.moveTo(px - hx * 4.2 + nx * 3.6, py - hy * 4.2 + ny * 3.6);
    x.lineTo(px + hx * 4.4, py + hy * 4.4);
    x.lineTo(px - hx * 4.2 - nx * 3.6, py - hy * 4.2 - ny * 3.6);
    x.stroke();
  }
  x.restore();
}

function drawSpawnRift(x, ts) {
  const [sx, sy] = S.WAYPOINTS[0];
  const t = reduceMotion ? 0.4 : ts / 1000;
  x.save();
  x.translate(sx - 5, sy);
  const glow = x.createRadialGradient(0, 0, 1, 0, 0, 24);
  glow.addColorStop(0, 'rgba(255,120,110,.62)');
  glow.addColorStop(0.4, 'rgba(180,20,40,.28)');
  glow.addColorStop(1, 'rgba(80,0,16,0)');
  x.fillStyle = glow; x.beginPath(); x.ellipse(0, 0, 18, 24, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#14060a'; x.beginPath(); x.ellipse(0, 0, 9, 15, 0, 0, Math.PI * 2); x.fill();
  for (let i = 0; i < 5; i++) {
    const spin = t * (1.1 + i * 0.42) * (i % 2 ? -1 : 1);
    x.strokeStyle = 'rgba(255,' + (70 + i * 18) + ',' + (80 + i * 10) + ',' + (0.28 + i * 0.1).toFixed(2) + ')';
    x.lineWidth = 1.3 + (i % 2) * 0.4;
    x.beginPath();
    x.ellipse(Math.sin(t * 7 + i) * 0.8, Math.cos(t * 5 + i) * 0.6, 8 + i * 2.1, 13 + i * 2.3, spin, spin * 0.3, spin * 0.3 + Math.PI * 1.55);
    x.stroke();
  }
  x.fillStyle = 'rgba(255,210,200,.78)'; x.beginPath(); x.ellipse(0, 0, 2.6, 6.4, t * 1.6, 0, Math.PI * 2); x.fill();
  x.restore();
}

function drawRocket(x, cx, cy, sc) {
  if (spriteReady('rocket')) {
    const size = 78 * sc / 0.62 * 0.62;
    const t = reduceMotion ? 0.5 : (performance.now() / 1000);
    const glow = 0.45 + 0.3 * Math.sin(t * 9) + 0.1 * Math.sin(t * 23);
    const frac = g && typeof g.lives === 'number' ? Math.max(0, Math.min(1, g.lives / S.START_LIVES)) : 1;
    const ring = frac > 0.5 ? '#31D1C6' : frac > 0.25 ? '#F5B942' : '#FF6F61';
    x.save();
    x.fillStyle = '#071820';
    x.beginPath(); x.ellipse(cx, cy + size * 0.30, size * 0.46, size * 0.17, 0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(49,209,198,.22)'; x.lineWidth = 3.2;
    x.beginPath(); x.ellipse(cx, cy + size * 0.30, size * 0.48, size * 0.18, 0, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = ring; x.lineWidth = 2.6; x.shadowColor = ring; x.shadowBlur = 8;
    x.beginPath();
    x.ellipse(cx, cy + size * 0.30, size * 0.48, size * 0.18, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.04, frac));
    x.stroke();
    x.shadowBlur = 0;
    const fy = cy + size * 0.30;
    const grd = x.createRadialGradient(cx, fy, 1, cx, fy, size * 0.28);
    grd.addColorStop(0, 'rgba(255,214,120,' + Math.max(0.2, glow).toFixed(2) + ')');
    grd.addColorStop(0.5, 'rgba(245,185,66,' + (glow * 0.45).toFixed(2) + ')');
    grd.addColorStop(1, 'rgba(245,185,66,0)');
    x.fillStyle = grd; x.beginPath(); x.arc(cx, fy, size * 0.28, 0, Math.PI * 2); x.fill();
    x.restore();
    drawSpriteOutlined(x, 'rocket', cx, cy - size * 0.08, size, ring);
    return;
  }
  x.save(); x.translate(cx, cy); x.scale(sc, sc);
  // launch pad
  x.fillStyle = '#0E2F3A'; x.strokeStyle = COL.brand; x.lineWidth = 2;
  x.beginPath(); x.ellipse(0, 16, 22, 8, 0, 0, Math.PI * 2); x.fill(); x.stroke();
  // flame
  x.fillStyle = COL.gold; x.beginPath(); x.moveTo(-4, 12); x.quadraticCurveTo(0, 22, 4, 12); x.closePath(); x.fill();
  // body
  x.fillStyle = COL.t1; x.beginPath(); x.moveTo(0, -26); x.quadraticCurveTo(9, -14, 8, 8); x.lineTo(-8, 8); x.quadraticCurveTo(-9, -14, 0, -26); x.closePath(); x.fill();
  x.fillStyle = COL.coral; x.beginPath(); x.moveTo(0, -26); x.quadraticCurveTo(6, -18, 6.5, -12); x.lineTo(-6.5, -12); x.quadraticCurveTo(-6, -18, 0, -26); x.closePath(); x.fill();
  x.fillStyle = COL.bright; x.beginPath(); x.arc(0, -4, 3.6, 0, Math.PI * 2); x.fill();
  x.fillStyle = COL.coral; x.beginPath(); x.moveTo(-8, 0); x.lineTo(-13, 11); x.lineTo(-7, 8); x.closePath(); x.fill();
  x.beginPath(); x.moveTo(8, 0); x.lineTo(13, 11); x.lineTo(7, 8); x.closePath(); x.fill();
  x.restore();
}

function drawPad(x, i, state, pulse) {
  const [px, py] = S.PADS[i];
  x.save(); x.translate(px, py);
  // sculpted octagonal pad with bevel
  const R = 17;
  const oct = (r, oy) => { x.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + (k * Math.PI) / 4; x.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.86 + oy); } x.closePath(); };
  x.fillStyle = 'rgba(0,0,0,.48)'; oct(R, 3); x.fill();
  const locked = state === 'locked';
  const occupied = state === 'occupied';
  const active = state === 'empty' || state === 'hover';
  x.fillStyle = locked ? '#1a2420' : occupied ? '#102830' : '#1a4450'; oct(R, 0); x.fill();
  x.fillStyle = state === 'hover' ? '#24606a' : occupied ? '#0c242c' : locked ? '#121c1a' : '#12343e'; oct(R - 3, -1); x.fill();
  x.strokeStyle = 'rgba(201,218,221,.16)'; x.lineWidth = 1; oct(R - 3, -1); x.stroke();
  x.strokeStyle = locked ? 'rgba(228,176,72,.88)' : occupied ? 'rgba(201,218,221,.28)' : active ? 'rgba(52,211,153,' + (0.7 + pulse * 0.3).toFixed(2) + ')' : 'rgba(49,209,198,.62)';
  if (state === 'hover') x.strokeStyle = '#34D399';
  x.lineWidth = active || locked ? 2.4 : 1.8;
  x.beginPath(); x.ellipse(0, 0, R + 2, (R + 2) * 0.86, 0, 0, Math.PI * 2); x.stroke();
  if (locked) {
    x.strokeStyle = 'rgba(228,176,72,.95)'; x.lineWidth = 1.7;
    x.strokeRect(-4, -1, 8, 7);
    x.beginPath(); x.arc(0, -2, 3.2, Math.PI, 0); x.stroke();
    const idx = S.PADS.findIndex((p) => p[0] === px && p[1] === py);
    const waveNeed = idx >= S.BASE_PAD_COUNT ? S.EXTRA_PAD_WAVES[idx - S.BASE_PAD_COUNT] : 0;
    if (waveNeed) {
      x.fillStyle = '#F5B942'; x.font = '700 8px "Space Grotesk", sans-serif'; x.textAlign = 'center';
      x.fillText('W' + waveNeed, 0, 14);
    }
  } else if (occupied) {
    x.fillStyle = 'rgba(201,218,221,.18)'; x.beginPath(); x.arc(0, 0, 2.2, 0, Math.PI * 2); x.fill();
  } else if (active) {
    x.strokeStyle = 'rgba(52,211,153,.28)'; x.lineWidth = 5; x.beginPath(); x.ellipse(0, 0, R + 3, (R + 3) * 0.86, 0, 0, Math.PI * 2); x.stroke();
    x.fillStyle = 'rgba(52,211,153,.95)'; x.fillRect(-4.5, -1.1, 9, 2.2); x.fillRect(-1.1, -4.5, 2.2, 9);
  } else {
    x.fillStyle = 'rgba(49,209,198,.55)'; x.beginPath(); x.arc(0, 0, 2.3, 0, Math.PI * 2); x.fill();
  }
  x.restore();
}

function rangeOf(t) {
  return S.boostedTowerStats(g, t).range;
}

function render(ts) {
  if (screen !== 'play' || !g) return;
  const dpr = view.dpr, sc = view.scale;
  ctx.setTransform(dpr * sc, 0, 0, dpr * sc, 0, 0);
  ctx.clearRect(0, 0, S.WORLD_W, S.WORLD_H);
  ctx.save();
  if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake * 0.6, (Math.random() - 0.5) * shake * 0.6); shake *= 0.85; if (shake < 0.3) shake = 0; }
  if (!bgCache) buildBackground();
  ctx.drawImage(bgCache, 0, 0, S.WORLD_W, S.WORLD_H);
  drawPathFlow(ctx, ts);
  drawSpawnRift(ctx, ts);
  // exit rocket
  const end = S.WAYPOINTS[S.WAYPOINTS.length - 1];
  drawRocket(ctx, end[0] - 2, end[1] - 2, 0.62);

  const pulse = reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin(ts / 260);
  const placing = !!selectedType || !!(drag && drag.placing) || movingPad >= 0;
  for (let i = 0; i < S.PADS.length; i++) {
    if (S.padTower(g, i)) { drawPad(ctx, i, 'occupied', 0); continue; }
    if (!S.padOpen(g, i)) { drawPad(ctx, i, 'locked', 0); continue; }
    drawPad(ctx, i, placing ? (i === hoverPad ? 'hover' : 'empty') : 'idle', placing ? pulse : 0);
  }

  // range for inspected tower (shows boosted range + base inner ring if range-boosted)
  const inspected = inspectPad >= 0 ? S.padTower(g, inspectPad) : null;
  if (inspected) {
    const [px, py] = S.PADS[inspected.pad];
    const effInsp = S.boostedTowerStats(g, inspected);
    ctx.fillStyle = 'rgba(49,209,198,.08)'; ctx.strokeStyle = 'rgba(49,209,198,.75)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(px, py, effInsp.range, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (effInsp.aura.range > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(168,188,193,.42)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(px, py, effInsp.base.range, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
  if (selectedType && (hoverPad >= 0 || ghostPad >= 0)) {
    const rp = ghostPad >= 0 ? ghostPad : hoverPad;
    const [rx, ry] = S.PADS[rp];
    const pRange = S.boostedTowerStats(g, { type: selectedType, pad: rp, tiers: [0, 0] }).range;
    ctx.fillStyle = 'rgba(49,209,198,.08)'; ctx.strokeStyle = 'rgba(49,209,198,.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(rx, ry, pRange, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // enemies: regular enemies first, bosses on top, both under towers
  ts0 = ts;
  const sorted = g.enemies.slice().sort((a, b) => (S.ENEMIES[a.type].boss ? 1 : 0) - (S.ENEMIES[b.type].boss ? 1 : 0));
  const bossBars = [];
  bossLabelLog.length = 0;
  for (const e of sorted) {
    const def = S.ENEMIES[e.type];
    const [ex, ey] = fitSpriteOnBoard(...S.enemyXY(e), enemyDrawSize(e.type, 1));
    drawEnemyShape(ctx, e.type, ex, ey, 1, e.flash, e);
    if (!def.boss && (e.slow > 0 || e.frozen > 0)) {
      if (e.frozen > 0) {
        ctx.fillStyle = 'rgba(186,230,253,.26)';
        ctx.beginPath(); ctx.arc(ex, ey, def.r * 0.95 + 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = e.frozen > 0 ? 'rgba(224,242,254,.96)' : 'rgba(52,211,153,.92)';
      ctx.lineWidth = e.frozen > 0 ? 2.1 : 1.8;
      ctx.setLineDash(e.frozen > 0 ? [] : [4, 2.5]);
      ctx.beginPath(); ctx.arc(ex, ey, def.r * 0.95 + 4, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (def.boss) bossBars.push(e);
    else if ((def.hp > 1 && e.hp < e.maxHp) || e.type === 'headline' || e.type === 'fud') {
      const w = 16;
      const yy = ey - enemyDrawSize(e.type, 1) * 0.52 - 4;
      ctx.fillStyle = 'rgba(4,15,20,.8)'; ctx.fillRect(ex - w / 2, yy, w, 2.5);
      ctx.fillStyle = COL.pink; ctx.fillRect(ex - w / 2, yy, (w * Math.max(0, e.hp)) / e.maxHp, 2.5);
    }
  }
  const selFoe = selectedEnemy();
  if (selFoe) {
    const [sx, sy] = fitSpriteOnBoard(...S.enemyXY(selFoe), enemyDrawSize(selFoe.type, 1));
    const rr = Math.max(14, enemyDrawSize(selFoe.type, 1) * 0.62 + 5);
    ctx.save();
    ctx.strokeStyle = 'rgba(245,185,66,.95)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, sy, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2;
    for (let q = 0; q < 4; q++) {
      const a = Math.PI / 4 + q * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(sx + Math.cos(a) * (rr + 2), sy + Math.sin(a) * (rr + 2)); ctx.lineTo(sx + Math.cos(a) * (rr + 7), sy + Math.sin(a) * (rr + 7)); ctx.stroke();
    }
    ctx.restore();
  }
  // boss health bars drawn above everything on the board so swarms never hide them
  for (const e of bossBars) {
    const def = S.ENEMIES[e.type];
    const [ex, ey] = fitSpriteOnBoard(...S.enemyXY(e), enemyDrawSize(e.type, 1));
    const w = 58, h = 6;
    // Keep the name inside the top edge: if the bar would sit too high, flip it below the boss.
    let yy = ey - def.r - 22;
    if (yy < 14) yy = ey + def.r + 8;
    yy = Math.max(14, Math.min(S.WORLD_H - h - 4, yy));
    const frac = Math.max(0, e.hp) / e.maxHp;
    ctx.save();
    ctx.fillStyle = 'rgba(2,10,13,.92)';
    rrect(ctx, ex - w / 2 - 2, yy - 2, w + 4, h + 4, 4); ctx.fill();
    ctx.strokeStyle = BOSS_RIM[e.type] || '#FDE68A'; ctx.lineWidth = 1.2;
    rrect(ctx, ex - w / 2 - 2, yy - 2, w + 4, h + 4, 4); ctx.stroke();
    ctx.fillStyle = frac > 0.5 ? '#34D399' : frac > 0.25 ? '#F5B942' : '#F87171';
    if (frac > 0) { rrect(ctx, ex - w / 2, yy, Math.max(2, w * frac), h, 3); ctx.fill(); }
    ctx.font = '700 8px "Space Grotesk", Inter, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(2,10,13,.9)';
    const half = ctx.measureText(def.name).width / 2 + 3;
    const lx = Math.max(half, Math.min(S.WORLD_W - half, ex));
    bossLabelLog.push({ name: def.name, x: lx, half, barTop: yy - 2, labelTop: yy - 3 - 9, labelBottom: yy + h + 2 });
    ctx.strokeText(def.name, lx, yy - 3);
    ctx.fillStyle = '#F5FAFA'; ctx.fillText(def.name, lx, yy - 3);
    ctx.restore();
  }

  // passive tower auras & Signal Booster energy links (under towers)
  const wavePhase = reduceMotion ? 0.35 : ((ts % 2200) / 2200);
  const flowPhase = reduceMotion ? 0.5 : ((ts % 1400) / 1400);
  ctx.save();
  for (const t of g.towers) {
    if (t.jammed > 0) continue;
    const [px, py] = S.PADS[t.pad];
    const st = S.towerStats(t);
    if (t.type === 'note' && st.auraSlow > 0) {
      ctx.fillStyle = 'rgba(52,211,153,.055)';
      ctx.strokeStyle = 'rgba(52,211,153,.32)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(px, py, st.range, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (t.type === 'boost') {
      const hasCombat = !!(st.auraRate || st.auraRange || st.auraDmg);
      const hasDisc = !!st.discount;
      const isInsp = inspected && inspected.pad === t.pad;
      if (hasCombat || hasDisc) {
        const rgb = hasCombat ? '49,209,198' : '245,185,66';
        // Subtle boost aura zone + crisp boundary ring
        ctx.fillStyle = 'rgba(' + rgb + ',' + (isInsp ? '0.09' : '0.045') + ')';
        ctx.strokeStyle = 'rgba(' + rgb + ',' + (isInsp ? '0.68' : '0.36') + ')';
        ctx.lineWidth = isInsp ? 1.8 : 1.3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.arc(px, py, st.range, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.setLineDash([]);
        // Periodic subtle broadcast pulse wave from the dish
        if (!reduceMotion) {
          const pr = 14 + (st.range - 14) * wavePhase;
          const pa = (1 - wavePhase) * (isInsp ? 0.42 : 0.24);
          ctx.strokeStyle = 'rgba(' + rgb + ',' + pa.toFixed(3) + ')';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.stroke();
        }
        // Active energy links to every boosted tower in range
        const targets = S.boosterTargets(g, t, st.range);
        for (const tg of targets) {
          const active = (hasCombat && tg.acceptsCombatAura) || (hasDisc && tg.acceptsDiscount);
          if (!active) continue;
          const [tx, ty] = S.PADS[tg.pad];
          const hi = isInsp || (inspected && inspected.pad === tg.pad);
          const linkRgb = (hasCombat && tg.acceptsCombatAura) ? '49,209,198' : '245,185,66';
          ctx.strokeStyle = 'rgba(' + linkRgb + ',' + (hi ? '0.30' : '0.16') + ')';
          ctx.lineWidth = hi ? 5.5 : 4;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke();
          ctx.strokeStyle = 'rgba(' + linkRgb + ',' + (hi ? '0.92' : '0.62') + ')';
          ctx.lineWidth = hi ? 1.9 : 1.35;
          ctx.setLineDash([5, 4]);
          ctx.lineDashOffset = reduceMotion ? 0 : -(ts / 45);
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;
          // Traveling energy orb along the tether from booster -> target
          const ox = px + (tx - px) * flowPhase;
          const oy = py + (ty - py) * flowPhase;
          ctx.fillStyle = 'rgba(' + linkRgb + ',' + (hi ? '0.98' : '0.88') + ')';
          ctx.beginPath(); ctx.arc(ox, oy, hi ? 3.2 : 2.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath(); ctx.arc(ox, oy, hi ? 1.4 : 1.1, 0, Math.PI * 2); ctx.fill();
        }
      } else if (isInsp) {
        // 0-0 / Focus Relay inspected: preview which towers are in range for Path B
        const targets = S.boosterTargets(g, t, st.range);
        for (const tg of targets) {
          const [tx, ty] = S.PADS[tg.pad];
          ctx.strokeStyle = 'rgba(245,185,66,.45)';
          ctx.lineWidth = 1.3;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = 'rgba(245,185,66,.65)';
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(tx, ty, 20, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }
  }
  ctx.restore();

  // towers
  updateTowerAim(ts);
  for (const t of g.towers) {
    const [px, py] = S.PADS[t.pad];
    const aura = S.towerAura(g, t);
    const hasCombatBuff = !!(aura.rate || aura.range || aura.dmg);
    const hasAnyBuff = hasCombatBuff || !!aura.discount;
    if (hasAnyBuff) {
      ctx.save();
      ctx.strokeStyle = hasCombatBuff ? 'rgba(49,209,198,.68)' : 'rgba(245,185,66,.62)';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(px, py + 4, 18.5, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    drawLiveTower(ctx, t, px, py);
    if (hasAnyBuff) {
      const strong = !!(aura.dmg > 0 || aura.rate >= 18);
      const bx = px + 14, by = py - 15;
      const pillCol = hasCombatBuff ? '#31D1C6' : '#F5B942';
      const chevCol = hasCombatBuff ? '#99F6E4' : '#FDE68A';
      ctx.save();
      ctx.fillStyle = 'rgba(4,18,24,.92)';
      ctx.strokeStyle = pillCol;
      ctx.lineWidth = 1.3;
      const pw = strong ? 15 : 12, ph = 11;
      rrect(ctx, bx - pw / 2, by - ph / 2, pw, ph, 4);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = chevCol;
      ctx.font = '800 8px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(strong ? '▲▲' : '▲', bx, by + 0.4);
      ctx.restore();
    }
    if (t.oc) { ctx.fillStyle = COL.gold; ctx.font = '700 9px "Space Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('OC' + t.oc, px, py - 28); }
    if (t.jammed > 0) { ctx.strokeStyle = COL.coral; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px - 11, py - 16); ctx.lineTo(px + 11, py + 7); ctx.stroke(); }
  }

  // shots: glowing projectile trails, muzzle flashes and hit sparks
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of g.shots) {
    const origin = shotOriginWorld(s);
    const x0 = origin[0], y0 = origin[1], x1 = (s.x1 || 0) / S.FP, y1 = (s.y1 || 0) / S.FP;
    if (s.k === 'ping' || s.k === 'ember' || s.k === 'rail') {
      const ember = s.k === 'ember', rail = s.k === 'rail';
      const a = s.life / 8;
      const crit = !!s.crit;
      const lineTier = s.line || 0;
      const glow = crit ? '250,204,21' : ember ? '251,146,60' : rail ? '163,230,53' : '31,214,200';
      ctx.strokeStyle = 'rgba(' + glow + ',' + ((rail && lineTier ? 0.42 : 0.30) * a).toFixed(2) + ')';
      ctx.lineWidth = rail ? (lineTier >= 2 ? 11 : lineTier ? 9 : 7.5) : (crit ? 8 : 6);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = 'rgba(' + glow + ',' + (0.96 * a).toFixed(2) + ')';
      ctx.lineWidth = rail ? (lineTier >= 2 ? 3.8 : lineTier ? 3.1 : 2.7) : (crit ? 3 : 2.2);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      if (rail || crit) {
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.92 * a).toFixed(2) + ')';
        ctx.lineWidth = rail && lineTier >= 2 ? 1.8 : 1.3;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(x1, y1, rail ? (crit ? 4.4 : 3.5) : (crit ? 3.6 : 2.6), 0, Math.PI * 2); ctx.fill();
      if (rail) {
        ctx.strokeStyle = 'rgba(' + glow + ',' + (0.85 * a).toFixed(2) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(x1, y1, 4 + (1 - a) * 10, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (s.k === 'arc') {
      const a = s.life / 9;
      const pts = s.pts;
      const jag = (i) => ((i * 37 + s.life * 11) % 7) - 3;
      for (const [w, col, al] of [[10, '125,211,252', 0.42], [4.2, '125,211,252', 0.95], [1.8, '240,253,255', 1]]) {
        ctx.strokeStyle = 'rgba(' + col + ',' + (al * a).toFixed(2) + ')'; ctx.lineWidth = w;
        ctx.beginPath();
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = i === 0 ? origin : [pts[i][0] / S.FP, pts[i][1] / S.FP];
          const p1 = [pts[i + 1][0] / S.FP, pts[i + 1][1] / S.FP];
          if (i === 0) ctx.moveTo(p0[0], p0[1]);
          const mx = (p0[0] + p1[0]) / 2 + jag(i), my = (p0[1] + p1[1]) / 2 - jag(i + 1);
          ctx.lineTo(mx, my); ctx.lineTo(p1[0], p1[1]);
        }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(56,189,248,' + (0.9 * a).toFixed(2) + ')';
      for (let i = 1; i < pts.length; i++) { ctx.beginPath(); ctx.arc(pts[i][0] / S.FP, pts[i][1] / S.FP, 3, 0, Math.PI * 2); ctx.fill(); }
    } else if (s.k === 'blast') {
      const p = 1 - s.life / 12;
      if (p < 0.45) {
        ctx.strokeStyle = 'rgba(167,139,250,' + (0.35 * (1 - p)).toFixed(2) + ')'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.strokeStyle = 'rgba(237,233,254,' + (0.95 * (1 - p)).toFixed(2) + ')'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        const mg = ctx.createRadialGradient(x0, y0, 0, x0, y0, 11);
        mg.addColorStop(0, 'rgba(237,233,254,.9)'); mg.addColorStop(1, 'rgba(196,181,253,0)');
        ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(x0, y0, 11, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(167,139,250,' + (0.18 * (1 - p)).toFixed(2) + ')';
      ctx.strokeStyle = 'rgba(196,181,253,' + (0.95 * (1 - p)).toFixed(2) + ')'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(x1, y1, s.r * (0.5 + p * 0.6), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(245,185,66,' + (0.7 * (1 - p)).toFixed(2) + ')'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(x1, y1, s.r * (0.25 + p * 0.5), 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();

  // ghost preview
  let gp = -1, gx = 0, gy = 0, gtype = null;
  if (drag && drag.placing) { gtype = drag.type; gx = drag.wx; gy = drag.wy - (drag.touch ? TOUCH_DRAG_OFF : 0); gp = dragSnapPad(drag); }
  else if (selectedType && ghostPad >= 0) { gtype = selectedType; gp = ghostPad; [gx, gy] = S.PADS[ghostPad]; }
  else if (selectedType && hoverPad >= 0) { gtype = selectedType; gp = hoverPad; [gx, gy] = S.PADS[hoverPad]; }
  if (gtype) {
    const occupied = gp >= 0 && !!S.padTower(g, gp);
    const afford = g.focus >= S.TOWERS[gtype].cost;
    const ok = gp >= 0 && !occupied && afford;
    const dx = gp >= 0 ? S.PADS[gp][0] : gx, dy = gp >= 0 ? S.PADS[gp][1] : gy;
    const ghostEff = gp >= 0
      ? S.boostedTowerStats(g, { type: gtype, pad: gp, tiers: [0, 0] })
      : { range: S.towerStats({ type: gtype, tiers: [0, 0] }).range, aura: { rate: 0, range: 0, dmg: 0, discount: 0, boosters: [] } };
    const range = ghostEff.range;
    ctx.fillStyle = ok ? 'rgba(52,211,153,.12)' : 'rgba(255,111,97,.14)';
    ctx.strokeStyle = ok ? 'rgba(52,211,153,.9)' : 'rgba(255,111,97,.9)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(dx, dy, range, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Placement synergy preview: Signal Booster highlights towers in range; combat tower shows link from nearby Signal Boosters
    let previewTag = '';
    let previewCol = '#31D1C6';
    if (gtype === 'boost') {
      const r2 = range * range;
      let cnt = 0, discOnly = 0;
      ctx.save();
      for (const o of g.towers) {
        if (gp >= 0 && o.pad === gp) continue;
        const [tx, ty] = S.PADS[o.pad];
        if ((tx - dx) ** 2 + (ty - dy) ** 2 <= r2) {
          const isCombat = o.type !== 'boost' && o.type !== 'note' && o.type !== 'research';
          if (isCombat) cnt++; else discOnly++;
          ctx.strokeStyle = isCombat ? 'rgba(49,209,198,.85)' : 'rgba(245,185,66,.55)';
          ctx.lineWidth = isCombat ? 1.6 : 1.2; ctx.setLineDash([5, 3]);
          ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(tx, ty); ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = isCombat ? 'rgba(94,234,212,.92)' : 'rgba(245,185,66,.65)';
          ctx.lineWidth = isCombat ? 2 : 1.4;
          ctx.beginPath(); ctx.arc(tx, ty, 20, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.restore();
      previewTag = cnt > 0
        ? ('Boosts ' + cnt + ' tower' + (cnt === 1 ? '' : 's'))
        : (discOnly > 0 ? (discOnly + ' in range (discount)') : 'No towers in range');
      previewCol = cnt > 0 ? '#5EEAD4' : '#F5B942';
    } else if (gp >= 0 && ghostEff.aura.boosters.length) {
      ctx.save();
      for (const bPad of ghostEff.aura.boosters) {
        const [bx, by] = S.PADS[bPad];
        ctx.strokeStyle = 'rgba(49,209,198,.88)'; ctx.lineWidth = 1.8; ctx.setLineDash([5, 3]);
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(dx, dy); ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
      previewTag = '▲ Signal Boosted';
      previewCol = '#5EEAD4';
    }
    if (gp >= 0) { ctx.lineWidth = 2.5; rrect(ctx, dx - 16, dy - 16, 32, 32, 6); ctx.stroke(); }
    ctx.globalAlpha = 0.78; drawTowerShape(ctx, gtype, dx, dy, 1, 0, [0, 0]); ctx.globalAlpha = 1;
    if (previewTag) {
      ctx.save();
      ctx.font = '700 10px "Space Grotesk", sans-serif';
      const tw = ctx.measureText(previewTag).width + 14;
      const lx = Math.max(tw / 2 + 4, Math.min(S.WORLD_W - tw / 2 - 4, dx));
      const ly = Math.max(18, dy - 34);
      ctx.fillStyle = 'rgba(4,18,24,.92)';
      ctx.strokeStyle = previewCol; ctx.lineWidth = 1.3;
      rrect(ctx, lx - tw / 2, ly - 9, tw, 18, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = previewCol; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(previewTag, lx, ly + 0.5);
      ctx.restore();
    }
  }

  // rings, particles, floats
  for (const r of rings) { const ml = r.maxLife || 24; const frac = Math.max(0, Math.min(1, r.life / ml)); ctx.strokeStyle = r.c; ctx.globalAlpha = frac; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r.x, r.y, r.r + (r.max - r.r) * (1 - frac), 0, Math.PI * 2); ctx.stroke(); }
  ctx.globalAlpha = 1;
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.c;
    if (p.spark) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx)); ctx.fillRect(-3.2, -0.7, 6.4, 1.4); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  for (const f of floats) {
    ctx.globalAlpha = Math.min(1, f.life / 10);
    ctx.font = (f.big ? '700 16px ' : f.dmg ? '800 13px ' : '700 10px ') + '"Space Grotesk", sans-serif';
    ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(4,15,20,.8)';
    ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.c; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  // paused veil
  if (paused && !holdFrame && $('overlay').hidden) { ctx.fillStyle = 'rgba(4,15,20,.45)'; ctx.fillRect(0, 0, S.WORLD_W, S.WORLD_H); }
  ctx.restore();
}

const PAD_TOL = 30; // wider snap so thumbs land on pads more reliably
function nearestPad(wx, wy, tol) {
  let best = -1, bd = tol * tol;
  S.PADS.forEach(([px, py], i) => { const d = (px - wx) ** 2 + (py - wy) ** 2; if (d <= bd) { bd = d; best = i; } });
  return best;
}

function tickEffects() {
  for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vx *= 0.94; p.vy *= 0.94; p.life--; }
  particles = particles.filter((p) => p.life > 0);
  if (particles.length > 500) particles.splice(0, particles.length - 500);
  for (const r of rings) r.life--;
  rings = rings.filter((r) => r.life > 0);
  for (const f of floats) { f.y -= 0.55; f.life--; }
  floats = floats.filter((f) => f.life > 0);
  if (bannerTimer > 0 && --bannerTimer === 0) $('banner').hidden = true;
  if (toastTimer > 0 && --toastTimer === 0) $('toast').hidden = true;
  if (savedPillTimer > 0 && --savedPillTimer === 0) $('savedPill').hidden = true;
  if (chipTipTimer > 0 && --chipTipTimer === 0 && $('chipTip')) $('chipTip').hidden = true;
  if (recycleArm >= 0 && inspectPad !== recycleArm) recycleArm = -1;
}

// ---------- Main loop ----------
let embedVisible = true, rafId = 0;
function needsFrame() { return screen === 'play' && !!g; }
function startFrame() { if (!embedVisible || !needsFrame() || rafId) return; lastTs = 0; rafId = requestAnimationFrame(frame); }
function stopFrame() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
function frame(ts) {
  rafId = 0;
  if (!embedVisible || !needsFrame()) return;
  if (!lastTs) lastTs = ts;
  let dt = Math.min(100, ts - lastTs); lastTs = ts;
  if (!paused && !holdFrame && $('overlay').hidden) {
    visClock += dt;
    acc += (dt / 1000) * 60;
    let budget = Math.floor(acc);
    acc -= budget;
    if (budget > 6) budget = 6;
    let steps = budget * speed;
    while (steps-- > 0) {
      if (g.phase === 'lost' || g.phase === 'won') break;
      S.step(g);
      drainEvents();
      if (g.phase === 'lost' && !lostShown) { lostShown = true; clearSave(); saveBest(); showLost(); audio.lose(); }
      else if (g.wavesCleared > lastCleared) { lastCleared = g.wavesCleared; onWaveCleared(); }
      if (autoStartAt >= 0 && g.tick >= autoStartAt && g.phase === 'build') { autoStartAt = -1; act({ op: 'start' }); }
      if (g.phase !== 'build') autoStartAt = -1;
    }
  }
  tickEffects();
  syncHud(false);
  render(ts);
  if (embedVisible && needsFrame()) rafId = requestAnimationFrame(frame);
}

// ---------- Input ----------
function selectTower(type) {
  if (!g || g.phase === 'lost' || !S.PLAYABLE_TOWERS.includes(type)) return;
  if (g.focus < S.TOWERS[type].cost) { toast('Need ' + S.TOWERS[type].cost + ' Focus for ' + S.TOWERS[type].name); audio.click(); return; }
  if (selectedType === type) { selectedType = null; ghostPad = -1; }
  else { selectedType = type; ghostPad = -1; inspectPad = -1; unlockPad = -1; }
  audio.click();
  syncHud(true);
}
function enemyTipText(type) {
  const hidden = S.ENEMIES[type].hidden ? ' Stealth.' : '';
  const armor = S.ENEMIES[type].armor ? ' Armor ' + dispDmg(S.ENEMIES[type].armor) + '.' : '';
  const mark = '';
  return S.ENEMIES[type].name + ': ' + scaleDamageCopy(ENEMY_TRAIT[type] || 'Standard wave foe.') + hidden + armor + mark + ' Counter: ' + (ENEMY_COUNTER[type] || 'Any tower') + '.';
}
function showChipTip(type) {
  const tip = $('chipTip');
  tip.textContent = enemyTipText(type);
  tip.hidden = false;
  chipTipTimer = 180;
}
function upgradeDeltaText(t, path) {
  const before = S.towerStats(t);
  const next = { type: t.type, tiers: t.tiers.slice(), oc: t.oc || 0 };
  next.tiers[path]++;
  const after = S.towerStats(next);
  const bits = [];
  if (after.dmg !== before.dmg) bits.push('Dmg ' + dispDmg(before.dmg || 0) + ' → ' + dispDmg(after.dmg || 0));
  if (after.range !== before.range) bits.push('Range ' + before.range + ' → ' + after.range);
  if (after.cd && before.cd && after.cd !== before.cd) bits.push('Rate ' + before.cd + ' → ' + after.cd);
  if (after.markAmp && after.markAmp !== before.markAmp) bits.push('Mark ' + before.markAmp + '% → ' + after.markAmp + '%');
  if (after.burn && after.burn !== before.burn) bits.push('Burn ' + dispDmg(before.burn) + ' → ' + dispDmg(after.burn));
  if (after.income && after.income !== before.income) bits.push('Focus ' + before.income + ' → ' + after.income);
  return bits.join(' · ');
}

canvas.addEventListener('pointermove', (ev) => {
  if (screen !== 'play') return;
  const [wx, wy] = toWorld(ev);
  if (drag && drag.pointerId === ev.pointerId) {
    drag.wx = wx; drag.wy = wy;
    if (Math.abs(wx - drag.sx) + Math.abs(wy - drag.sy) > 6) drag.moved = true;
    return;
  }
  hoverPad = nearestPad(wx, wy, PAD_TOL);
});
canvas.addEventListener('pointerleave', () => { hoverPad = -1; });

canvas.addEventListener('pointerdown', (ev) => {
  if (screen !== 'play' || !g) return;
  audio.unlock();
  const [wx, wy] = toWorld(ev);
  const pad = nearestPad(wx, wy, PAD_TOL);
  hoverPad = pad;
  closeInfoSheets();
  if (movingPad >= 0) {
    if (pad >= 0 && pad !== movingPad && S.canMove(g, movingPad, pad).ok && act({ op: 'move', pad: movingPad, path: pad })) {
      inspectPad = pad; movingPad = -1;
    } else if (pad === movingPad || pad < 0) {
      movingPad = -1;
    }
    syncHud(true);
    return;
  }
  if (selectedType) {
    if (pad >= 0) {
      ghostPad = pad;
      const v = placeValidity(pad);
      if (v.ok && act({ op: 'place', pad, type: selectedType })) { selectedType = null; ghostPad = -1; }
    }
    syncHud(true);
    return;
  }
  if (pad >= 0 && !S.padOpen(g, pad)) { unlockPad = unlockPad === pad ? -1 : pad; inspectPad = -1; selectedType = null; syncHud(true); return; }
  if (pad >= 0 && S.padTower(g, pad)) { inspectPad = pad; unlockPad = -1; syncHud(true); return; }
  const foe = nearestEnemy(wx, wy, ev.pointerType === 'mouse' ? 14 : 24);
  if (foe) { inspectPad = -1; unlockPad = -1; movingPad = -1; enemySelId = foe.id; enemyInfoType = foe.type; syncHud(true); return; }
  enemySelId = 0; enemyInfoType = null;
  if (inspectPad >= 0 || unlockPad >= 0) { inspectPad = -1; unlockPad = -1; movingPad = -1; syncHud(true); }
  syncHud(true);
});

// Generous tap radius in CSS pixels so a moving enemy is easy to pick on a 375px phone.
function nearestEnemy(wx, wy, pxRadius) {
  const r = canvas.getBoundingClientRect();
  const scale = r.width / S.WORLD_W || 1;
  let best = null, bd = Infinity;
  for (const e of g.enemies) {
    if (e.dead) continue;
    const [ex, ey] = S.enemyXY(e);
    const d = Math.hypot(ex - wx, ey - wy);
    const reach = Math.max(pxRadius, (S.ENEMIES[e.type].r || 10) * 1.18 + 6);
    if (d * scale <= reach && d < bd) { best = e; bd = d; }
  }
  return best;
}
function closeInfoSheets() {
  enemySelId = 0; enemyInfoType = null; dockInfoType = null;
}

// Drag from dock.
// Touch: a drag in any direction from a tower card places that tower live on the map;
// quick tap selects for tap-to-place; stationary press-and-hold opens tower details.
// The 6-tower tray never scrolls, and touch-action: none plus non-passive touchmove keep
// iOS Safari from claiming the gesture and firing pointercancel.
// Mouse: drag-to-place or click to select.
const HOLD_MS = 450;        // stationary hold that opens tower details
const HOLD_SLOP = 10;       // px of finger jitter allowed before hold cancels
const TOUCH_DRAG_SLOP = 8;  // px of movement in any direction that starts touch drag-to-place
const SCROLL_SLOP = 8;      // px of movement that starts mouse drag-to-place
const TOUCH_DRAG_OFF = 28;  // world units above finger so thumb does not hide the ghost
let holdTimer = 0;
let suppressDockClick = false;
function cancelHold(d) {
  if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
  if (d && d.card) d.card.classList.remove('holding');
}
function setDragClass(on) {
  $('play').classList.toggle('dragging-tower', !!on);
  $('dock').classList.toggle('dragging-tower', !!on);
}
function updateDragWorld(d, clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  d.wx = (clientX - r.left) * S.WORLD_W / r.width;
  d.wy = (clientY - r.top) * S.WORLD_H / r.height;
}
// Pad lookup shared by the drag highlight and the drop, so the highlighted pad is always where it lands.
// Touch: try the ghost point above the finger first, then the point under the thumb itself.
function dragSnapPad(d) {
  if (!d.touch) return nearestPad(d.wx, d.wy, PAD_TOL);
  const lifted = nearestPad(d.wx, d.wy - TOUCH_DRAG_OFF, PAD_TOL);
  if (lifted >= 0) return lifted;
  return nearestPad(d.wx, d.wy, PAD_TOL);
}
function startPlacingDrag(d, clientX, clientY) {
  d.placing = true;
  d.moved = true;
  cancelHold(d);
  if (d.card) d.card.classList.add('dragging');
  closeInfoSheets();
  selectedType = null; ghostPad = -1; inspectPad = -1; unlockPad = -1; movingPad = -1;
  setDragClass(true);
  updateDragWorld(d, clientX, clientY);
  syncHud(true);
}
function finishDrag(d, clientX, clientY) {
  if (d.done) return d;
  d.done = true;
  if (drag === d) drag = null;
  cancelHold(d);
  if (d.card) d.card.classList.remove('dragging');
  setDragClass(false);
  if (d.placing) {
    if (clientX != null && clientY != null) updateDragWorld(d, clientX, clientY);
    const pad = dragSnapPad(d);
    selectedType = d.type; inspectPad = -1;
    if (pad >= 0) {
      ghostPad = pad;
      const v = placeValidity(pad);
      if (v.ok && act({ op: 'place', pad, type: d.type })) { selectedType = null; ghostPad = -1; }
      else { selectedType = null; ghostPad = -1; }
    } else {
      selectedType = null; ghostPad = -1;
    }
    suppressDockClick = true;
    syncHud(true);
    return d;
  }
  if (d.touch) {
    // A hold already opened details: it neither selects nor places.
    if (d.held || d.moved) { suppressDockClick = true; return d; }
    closeInfoSheets();
    selectTower(d.type);
    return d;
  }
  if (!d.moved) { closeInfoSheets(); selectTower(d.type); return d; }
  return d;
}
function cancelDrag(d) {
  if (d.done) return;
  d.done = true;
  if (drag === d) drag = null;
  cancelHold(d);
  if (d.card) d.card.classList.remove('dragging');
  setDragClass(false);
  if (d.touch) suppressDockClick = true;
}
function armHold(b, d) {
  b.classList.add('holding');
  holdTimer = setTimeout(() => {
    holdTimer = 0;
    if (drag !== d || d.moved || d.placing) return;
    d.held = true;
    b.classList.remove('holding');
    openDockInfo(d.type);
  }, HOLD_MS);
}
function beginTouchDrag(b, touchId, pointerId, x, y) {
  audio.unlock();
  drag = {
    type: b.dataset.tower,
    pointerId,
    touchId,
    wx: -100, wy: -100,
    moved: false,
    placing: false,
    touch: true,
    x0: x, y0: y,
    card: b,
    held: false,
    done: false,
  };
  suppressDockClick = false;
  armHold(b, drag);
}

document.querySelectorAll('.tower-card').forEach((b) => {
  // Mouse (and pen) use Pointer Events with capture. Touch is driven by the Touch Events below.
  b.addEventListener('pointerdown', (ev) => {
    if (screen !== 'play' || !g) return;
    if (ev.pointerType === 'touch') {
      // Remember the pointer id so a stray pointercancel can be matched, but never start a second drag.
      if (drag && drag.touch && drag.pointerId == null) drag.pointerId = ev.pointerId;
      return;
    }
    if (ev.button !== 0) return;
    audio.unlock();
    drag = {
      type: b.dataset.tower,
      pointerId: ev.pointerId,
      touchId: null,
      wx: -100, wy: -100,
      moved: false,
      placing: false,
      touch: false,
      x0: ev.clientX, y0: ev.clientY,
      card: b,
      held: false,
      done: false,
    };
    suppressDockClick = false;
    try { b.setPointerCapture(ev.pointerId); } catch (e) {}
  });
  // Touch start is non-passive so the card can claim the gesture from the first contact.
  b.addEventListener('touchstart', (ev) => {
    if (screen !== 'play' || !g) return;
    if (drag && !drag.done) return; // one finger at a time
    const t = ev.changedTouches && ev.changedTouches[0];
    if (!t) return;
    if (ev.cancelable) ev.preventDefault();
    beginTouchDrag(b, t.identifier, null, t.clientX, t.clientY);
  }, { passive: false });
  // Keyboard and assistive activation arrive as click with detail 0.
  b.addEventListener('click', (ev) => {
    if (ev.detail !== 0) return;
    if (screen !== 'play' || !g) return;
    closeInfoSheets();
    selectTower(b.dataset.tower);
  });
});

function touchDragMove(clientX, clientY) {
  const d = drag;
  if (d.held) return;
  if (!d.placing) {
    const dist = Math.hypot(clientX - d.x0, clientY - d.y0);
    if (dist <= TOUCH_DRAG_SLOP) {
      if (dist > HOLD_SLOP) cancelHold(d);
      return;
    }
    startPlacingDrag(d, clientX, clientY);
    return;
  }
  updateDragWorld(d, clientX, clientY);
}

// Track drag movement and release on window so dragging a tower off the tray onto the canvas never loses tracking.
window.addEventListener('pointermove', (ev) => {
  if (!drag || drag.done) return;
  if (drag.touch) {
    // Touch drags are tracked by touchmove. Only use pointermove if touch events never arrived.
    if (ev.pointerType !== 'touch' || drag.touchId != null) return;
    if (drag.pointerId != null && drag.pointerId !== ev.pointerId) return;
    touchDragMove(ev.clientX, ev.clientY);
    return;
  }
  if (drag.pointerId !== ev.pointerId) return;
  const dx = ev.clientX - drag.x0;
  const dy = ev.clientY - drag.y0;
  if (!drag.placing && Math.abs(dx) + Math.abs(dy) > SCROLL_SLOP) {
    startPlacingDrag(drag, ev.clientX, ev.clientY);
    return;
  }
  if (drag.placing) updateDragWorld(drag, ev.clientX, ev.clientY);
});

window.addEventListener('pointerup', (ev) => {
  if (!drag || drag.done) return;
  if (drag.touch) {
    // Touch release is handled by touchend. Fallback only when this drag has no touch identifier.
    if (ev.pointerType !== 'touch' || drag.touchId != null) return;
    const wasTap = !drag.moved && !drag.held && !drag.placing;
    const d = finishDrag(drag, ev.clientX, ev.clientY);
    if (wasTap && selectedType) armTapGhostGuard(ev.clientX, ev.clientY);
    if (d.held || d.placing) armTapGhostGuard(ev.clientX, ev.clientY);
    return;
  }
  if (drag.pointerId !== ev.pointerId) return;
  finishDrag(drag, ev.clientX, ev.clientY);
});

window.addEventListener('pointercancel', (ev) => {
  if (!drag || drag.done) return;
  // iOS can send pointercancel for a touch even when the finger is still down. The touch events
  // keep tracking and touchend or touchcancel decides, so never abort a touch drag here.
  if (drag.touch) return;
  if (drag.pointerId !== ev.pointerId) return;
  cancelDrag(drag);
});

function trackedTouch(list, id) {
  if (!list) return null;
  if (id == null) return list[0] || null;
  for (const t of list) if (t.identifier === id) return t;
  return null;
}

// Non-passive touchmove on window: as soon as the finger moves past the slop in any direction,
// preventDefault stops iOS Safari from scrolling, bouncing, or cancelling the gesture.
window.addEventListener('touchmove', (ev) => {
  if (!drag || !drag.touch || drag.done) return;
  const t = trackedTouch(ev.touches, drag.touchId);
  if (!t) return;
  if (drag.held) { if (ev.cancelable) ev.preventDefault(); return; }
  const dist = Math.hypot(t.clientX - drag.x0, t.clientY - drag.y0);
  if (drag.placing || dist > TOUCH_DRAG_SLOP) {
    if (ev.cancelable) ev.preventDefault();
  }
  touchDragMove(t.clientX, t.clientY);
}, { passive: false });

window.addEventListener('touchend', (ev) => {
  if (!drag || !drag.touch || drag.done) return;
  const t = trackedTouch(ev.changedTouches, drag.touchId);
  if (!t && drag.touchId != null) return;
  const cx = t ? t.clientX : null, cy = t ? t.clientY : null;
  const wasTap = !drag.moved && !drag.held && !drag.placing;
  const d = finishDrag(drag, cx, cy);
  if (cx != null && cy != null) {
    if (wasTap && selectedType) armTapGhostGuard(cx, cy);
    if (d.held || d.placing) armTapGhostGuard(cx, cy);
  }
});

window.addEventListener('touchcancel', (ev) => {
  if (!drag || !drag.touch || drag.done) return;
  if (drag.touchId != null && ev.changedTouches && ev.changedTouches.length && !trackedTouch(ev.changedTouches, drag.touchId)) return;
  cancelDrag(drag);
});

// iOS Safari can still raise its own long-press callout on a held card; block it on the dock only.
$('dock').addEventListener('contextmenu', (ev) => ev.preventDefault());

// Ghost-click guard for touch tap-to-select. Cleared by the swallowed click, by the next real
// pointerdown (so a quick follow-up tap on Cancel, Place or a pad still works), or after 400 ms.
let tapGhostGuard = null;
function armTapGhostGuard(x, y) {
  tapGhostGuard = { x, y, until: performance.now() + 400 };
}
document.addEventListener('pointerdown', () => { tapGhostGuard = null; }, true);
document.addEventListener('click', (ev) => {
  const gd = tapGhostGuard;
  if (!gd) return;
  tapGhostGuard = null;
  if (performance.now() > gd.until) return;
  if (ev.detail === 0 && ev.clientX === 0 && ev.clientY === 0) return; // keyboard activation
  if (Math.hypot(ev.clientX - gd.x, ev.clientY - gd.y) > 32) return;
  ev.preventDefault();
  ev.stopPropagation();
}, true);

$('btnPlace').addEventListener('click', () => {
  if (!selectedType || ghostPad < 0) return;
  if (act({ op: 'place', pad: ghostPad, type: selectedType })) { selectedType = null; ghostPad = -1; syncHud(true); }
});
$('btnCancelPlace').addEventListener('click', () => { selectedType = null; ghostPad = -1; drag = null; syncHud(true); });
$('btnCloseInspect').addEventListener('click', () => { inspectPad = -1; syncHud(true); });
for (let p = 0; p < 2; p++) {
  $('btnUp' + p).addEventListener('click', () => { if (inspectPad >= 0) act({ op: 'upgrade', pad: inspectPad, path: p }); });
}
$('btnRecycle').addEventListener('click', () => {
  if (inspectPad < 0) return;
  if (recycleArm !== inspectPad) { recycleArm = inspectPad; syncHud(true); return; }
  if (act({ op: 'recycle', pad: inspectPad })) { inspectPad = -1; movingPad = -1; recycleArm = -1; syncHud(true); }
});
document.querySelectorAll('#targetRow .tgt').forEach((b) => {
  b.addEventListener('click', () => { if (inspectPad >= 0) act({ op: 'target', pad: inspectPad, path: +b.dataset.mode }); });
});
$('btnMove').addEventListener('click', () => {
  if (inspectPad < 0) return;
  movingPad = movingPad === inspectPad ? -1 : inspectPad;
  syncHud(true);
});
$('btnOverclock').addEventListener('click', () => { if (inspectPad >= 0) act({ op: 'overclock', pad: inspectPad }); });
$('btnUnlock').addEventListener('click', () => { if (unlockPad >= 0 && act({ op: 'unlock', pad: unlockPad })) { unlockPad = -1; syncHud(true); } });
$('btnCancelUnlock').addEventListener('click', () => { unlockPad = -1; syncHud(true); });
document.querySelectorAll('.ability').forEach((b) => {
  b.addEventListener('click', () => { if (g) act({ op: 'ability', type: b.dataset.ability }); });
});
$('btnStart').addEventListener('click', () => { if (g && g.phase === 'build') { autoStartAt = -1; act({ op: 'start' }); } });

function cycleSpeed() { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; syncHud(true); }
function togglePause() { if (screen !== 'play' || !$('overlay').hidden) return; showPause(); }
$('btnSpeed').addEventListener('click', cycleSpeed);
$('btnPause').addEventListener('click', togglePause);
$('btnAuto').addEventListener('click', () => { autoWave = !autoWave; prefs.autoWave = autoWave; try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) {} if (!autoWave) autoStartAt = -1; syncHud(true); });
$('btnSfx').addEventListener('click', () => { audio.toggle(); syncHud(true); });
$('btnHome').addEventListener('click', confirmLeave);
if (EMBED) {
  const titleHome = document.querySelector('.title-home');
  if (titleHome) titleHome.addEventListener('click', (e) => {
    if (window.self === window.top) return;
    e.preventDefault();
    tellParent('collapse');
  });
}
function hasActiveSave() { const sv = loadSave(); return !!(sv && sv.state.phase !== 'lost'); }
function confirmNewRun(kind, start) {
  if (!hasActiveSave()) { start(); return; }
  const sv = loadSave();
  overlay('SAVED RUN', 'Replace your saved run?', 'You have a saved ' + modeName(sv.state.mode) + ' run at wave ' + sv.state.wavesCleared + '. Starting a new ' + kind + ' run replaces it.', [], [
    { label: 'Keep Saved Run', primary: true, fn: () => { hideOverlay(); } },
    { label: 'Start New ' + kind + ' Run', fn: () => { hideOverlay(); start(); } },
  ]);
}
$('btnDaily').addEventListener('click', () => { audio.unlock(); confirmNewRun('Daily', () => { clearSave(); newRun('daily'); }); });
$('btnFree').addEventListener('click', () => { audio.unlock(); confirmNewRun('Freeplay', () => { clearSave(); newRun('free'); }); });
$('btnResume').addEventListener('click', () => { audio.unlock(); resumeRun(); });

window.addEventListener('keydown', (ev) => {
  if (EMBED && screen === 'title' && ev.key === 'Escape') {
    ev.preventDefault();
    tellParent('collapse');
    return;
  }
  if (screen !== 'play') return;
  const k = ev.key;
  if (k >= '1' && k <= '6') { selectTower(S.PLAYABLE_TOWERS[+k - 1]); ev.preventDefault(); }
  else if (k === ' ' || k === 'p' || k === 'P') { if (!$('overlay').hidden && paused) { /* resume via button */ } else togglePause(); ev.preventDefault(); }
  else if (k === 's' || k === 'S') { cycleSpeed(); ev.preventDefault(); }
  else if (k === 'Escape') {
    ev.preventDefault();
    if (!$('saveOverlay').hidden) { $('saveOverlay').hidden = true; return; }
    if (!$('boardsOverlay').hidden) { $('boardsOverlay').hidden = true; return; }
    if (!$('overlay').hidden) {
      if (paused) { paused = false; hideOverlay(); syncHud(true); }
      return;
    }
    if (enemyInfoType || dockInfoType) { closeInfoSheets(); syncHud(true); return; }
    if (selectedType || inspectPad >= 0 || unlockPad >= 0 || movingPad >= 0 || drag) {
      selectedType = null; ghostPad = -1; inspectPad = -1; unlockPad = -1; movingPad = -1; drag = null; recycleArm = -1; syncHud(true);
      return;
    }
    if (g && g.phase !== 'lost' && g.phase !== 'won') showPause();
  } else if ((k === 'a' || k === 'A') && inspectPad >= 0) { act({ op: 'upgrade', pad: inspectPad, path: 0 }); ev.preventDefault(); }
  else if ((k === 'b' || k === 'B') && inspectPad >= 0) { act({ op: 'upgrade', pad: inspectPad, path: 1 }); ev.preventDefault(); }
  else if ((k === 't' || k === 'T') && inspectPad >= 0) {
    const t = S.padTower(g, inspectPad);
    const idx = Math.max(0, S.TARGET_MODES.indexOf((t && t.target) || 'first'));
    act({ op: 'target', pad: inspectPad, path: (idx + 1) % 4 });
    ev.preventDefault();
  }
  else if ((k === 'o' || k === 'O') && inspectPad >= 0) { act({ op: 'overclock', pad: inspectPad }); ev.preventDefault(); }
  else if ((k === 'r' || k === 'R') && inspectPad >= 0) {
    if (recycleArm !== inspectPad) { recycleArm = inspectPad; syncHud(true); }
    else if (act({ op: 'recycle', pad: inspectPad })) { inspectPad = -1; movingPad = -1; recycleArm = -1; syncHud(true); }
    ev.preventDefault();
  }
  else if ((k === 'm' || k === 'M') && inspectPad >= 0) { movingPad = movingPad === inspectPad ? -1 : inspectPad; syncHud(true); ev.preventDefault(); }
  else if (k === 'q' || k === 'Q') { act({ op: 'ability', type: 'orbital' }); ev.preventDefault(); }
  else if (k === 'w' || k === 'W') { act({ op: 'ability', type: 'emp' }); ev.preventDefault(); }
  else if (k === 'e' || k === 'E') { act({ op: 'ability', type: 'repair' }); ev.preventDefault(); }
  else if (k === 'Enter' && g && g.phase === 'build' && $('overlay').hidden) { act({ op: 'start' }); }
});

// Auto pause when the tab is hidden or the window loses focus (Stay Bullish lesson).
function autoPause() { if (screen === 'play' && !paused && $('overlay').hidden && g && g.phase !== 'lost') showPause(); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { autoPause(); if (g && screen === 'play' && g.phase !== 'lost') saveRun(); } });
if (window.self !== window.top) {
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent) return;
    const data = e.data;
    if (!data || data.source !== 'dyor-arcade' || data.type !== 'embed-visibility') return;
    embedVisible = !!data.visible;
    if (!embedVisible) {
      autoPause();
      if (g && screen === 'play' && g.phase !== 'lost') saveRun();
      stopFrame();
    } else startFrame();
  });
}
window.addEventListener('pagehide', () => { if (g && screen === 'play' && g.phase !== 'lost') saveRun(); });
window.addEventListener('blur', () => { autoPause(); });

// Touch hardening copied from Stay Bullish.
document.addEventListener('contextmenu', (e) => { if (e.target.closest('#app')) e.preventDefault(); });
document.addEventListener('selectstart', (e) => { if (e.target.closest('#app')) e.preventDefault(); });
document.addEventListener('touchstart', (e) => { if (e.target.closest('#stage') && e.cancelable) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// Dock icons
document.querySelectorAll('.tower-card').forEach((b) => drawTowerIcon(b.querySelector('canvas'), b.dataset.tower));

// Test hook for local Playwright checks only.
const localDebug = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
if (localDebug) window.__rw = {
  get state() { return g ? S.summary(g) : null; },
  get game() { return g; },
  get screen() { return screen; },
  get speed() { return speed; },
  get paused() { return paused; },
  padScreen(i) { const r = canvas.getBoundingClientRect(); return [r.left + S.PADS[i][0] * r.width / S.WORLD_W, r.top + S.PADS[i][1] * r.height / S.WORLD_H]; },
  pads: S.PADS,
  save: () => localStorage.getItem(SAVE_KEY),
  // Fast forward for tests: run ticks directly.
  runTicks(n) { for (let i = 0; i < n && g.phase !== 'lost' && g.phase !== 'won'; i++) { S.step(g); drainEvents(); if (g.phase === 'lost' && !lostShown) { lostShown = true; clearSave(); saveBest(); showLost(); } else if (g.wavesCleared > lastCleared) { lastCleared = g.wavesCleared; onWaveCleared(); } } syncHud(true); },
  S,
  exportCode: () => exportSaveCode(),
  importCode: (c) => importSaveCode(c),
  imported: () => runImported,
  lb,
  bossLabels: () => bossLabelLog.slice(),
  towerVis: () => towerVis,
  visClock: () => visClock,
  fireArtReady: (k) => fireArtReady(k),
  setPaused: (v) => { paused = !!v; },
  hold: (v) => { holdFrame = !!v; },
};

startFrame();

// ---------- Wave 101: Endless Bonus unlock ----------
const UNLOCK_KEY = 'dyor-rocket-watch-endless-unlock-v1';
const ENDLESS_BEST_KEY = 'dyor-rocket-watch-endless-best-v1';
function endlessUnlocked() { try { return localStorage.getItem(UNLOCK_KEY) === '1'; } catch (e) { return false; } }
function unlockEndless() { try { localStorage.setItem(UNLOCK_KEY, '1'); } catch (e) {} }
function endlessBest() { try { return +localStorage.getItem(ENDLESS_BEST_KEY) || 0; } catch (e) { return 0; } }
function noteEndlessBest() {
  if (!g || !g.endless) return;
  const w = Math.max(g.wave, g.wavesCleared);
  if (w > 100 && w > endlessBest()) { try { localStorage.setItem(ENDLESS_BEST_KEY, String(w)); } catch (e) {} }
}
function refreshEndlessButton() {
  const b = $('btnEndless');
  if (!b) return;
  const un = endlessUnlocked();
  b.disabled = !un;
  b.setAttribute('aria-disabled', un ? 'false' : 'true');
  b.classList.toggle('unlocked', un);
  const best = endlessBest();
  $('endlessNote').textContent = un ? (best > 100 ? 'Unlocked. Best Endless wave: ' + best : 'Unlocked. Start at Wave 101') : 'Beat Wave 100 to unlock';
}
function startEndlessBonus() {
  if (!endlessUnlocked()) return;
  clearSave();
  const day = ptToday();
  runDayKey = day.key; runDayLabel = day.label;
  runImported = false;
  g = S.createEndlessBonus({ seed: (Date.now() ^ 0x2545f491) >>> 0 });
  lb.startRun('endless', S.SIM_VERSION);
  beginPlay();
  saveRun();
  toast('Endless Bonus: build your defense, then start Wave 101');
}
$('btnEndless').addEventListener('click', () => { audio.unlock(); startEndlessBonus(); });
// Boot title after the Endless Bonus keys above are initialized (fixes reload re-lock).
refreshTitle();

// ---------- Save codes ----------
function profileSnapshot() {
  let best = {};
  try { best = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch (e) {}
  return { endlessUnlocked: endlessUnlocked(), endlessBest: endlessBest(), best };
}
function exportSaveCode() {
  let state = null, meta = {};
  if (g && screen === 'play' && g.phase !== 'lost') { state = S.serialize(g); meta = { speed, autoWave, dayKey: runDayKey, dayLabel: runDayLabel, imported: runImported }; }
  else {
    const sv = loadSave();
    if (sv) { state = S.serialize(sv.state); meta = { speed: sv.meta.speed, autoWave: sv.meta.autoWave, dayKey: sv.meta.dayKey, dayLabel: sv.meta.dayLabel, imported: !!sv.meta.imported }; }
  }
  return encodeSaveCode({ v: 1, sim: S.SIM_VERSION, state, meta, profile: profileSnapshot() });
}
function importSaveCode(code) {
  const d = decodeSaveCode(code);
  if (!d.ok) return d;
  const data = d.data, st = d.state;
  const prof = data.profile || {};
  try {
    if (prof.endlessUnlocked) unlockEndless();
    if (prof.endlessBest > endlessBest()) localStorage.setItem(ENDLESS_BEST_KEY, String(prof.endlessBest | 0));
    if (prof.best && typeof prof.best === 'object') {
      const cur = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
      for (const k of Object.keys(prof.best)) { const v = prof.best[k]; if (v && typeof v.score === 'number' && (!cur[k] || v.score > cur[k].score)) cur[k] = v; }
      localStorage.setItem(BEST_KEY, JSON.stringify(cur));
    }
  } catch (e) {}
  if (st && st.phase !== 'lost') {
    const meta = data.meta || {};
    // Imported runs are flagged so they can never submit to the Daily board.
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: S.SIM_VERSION, savedAt: Date.now(), state: S.serialize(st), speed: meta.speed, autoWave: meta.autoWave, dayKey: meta.dayKey || null, dayLabel: meta.dayLabel || null, imported: true }));
  }
  return { ok: true, hasRun: !!(st && st.phase !== 'lost') };
}
function fitCodeBox(el) {
  const lines = Math.max(3, Math.min(8, String(el.value || '').split('\n').length + Math.ceil(String(el.value || '').length / 42)));
  el.rows = lines;
  el.classList.toggle('code-box-tall', lines > 4);
}
function openSaveCodes() {
  $('codeOut').value = exportSaveCode();
  $('codeIn').value = '';
  requestAnimationFrame(() => { fitCodeBox($('codeOut')); fitCodeBox($('codeIn')); });
  $('codeMsg').hidden = true;
  $('btnCopyCode').textContent = 'Copy Save Code';
  $('saveOverlay').hidden = false;
}
function closeSaveCodes() {
  $('saveOverlay').hidden = true;
  refreshTitle();
}
$('btnSaveCode').addEventListener('click', () => { audio.click(); openSaveCodes(); });
$('btnSaveClose').addEventListener('click', () => { audio.click(); closeSaveCodes(); });
$('btnCopyCode').addEventListener('click', async () => {
  audio.click();
  const text = $('codeOut').value;
  let ok = false;
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) { ok = false; }
  if (!ok) { try { $('codeOut').select(); ok = document.execCommand('copy'); } catch (e) { ok = false; } }
  $('btnCopyCode').textContent = ok ? 'Copied!' : 'Select and copy the code above';
});
$('btnLoadCode').addEventListener('click', () => {
  audio.click();
  const r = importSaveCode($('codeIn').value);
  const msg = $('codeMsg');
  msg.hidden = false;
  msg.classList.toggle('err', !r.ok);
  msg.classList.toggle('ok', r.ok);
  if (!r.ok) { msg.textContent = r.error; return; }
  msg.textContent = r.hasRun ? 'Save code loaded. Use Resume Run to continue. Imported saves are local, Freeplay and Endless only.' : 'Save code loaded. Profile unlocks and bests were restored.';
  refreshEndlessButton();
  if (screen === 'play') { hideOverlay(); goTitle(); }
});

// ---------- Leaderboard ----------
async function openBoards() {
  $('boardsOverlay').hidden = false;
  const data = await lb.getBoards();
  $('boardsNote').textContent = data.source === 'local' ? 'Local high scores are saved on this device.' : 'Online board.';
  renderBoards($('boardsRoot'), data, 'daily');
}
$('btnBoards').addEventListener('click', () => { audio.click(); openBoards(); });
$('btnBoardsClose').addEventListener('click', () => { audio.click(); $('boardsOverlay').hidden = true; });

// Custom username submit form on Game Over / Victory cards.
// Daily results are submitted at Wave 100 victory, before Continue Endless.
function addLeaderboardSubmit(kind) {
  const ac = $('ovActions');
  const note = document.createElement('p');
  note.className = 'lb-note';
  if (runImported) {
    note.id = 'lbImportedNote';
    note.textContent = 'Imported save: local play only. Ranked leaderboards require a fresh unbroken run, so this score is not submitted online.';
    ac.appendChild(note);
    return;
  }
  const slot = document.createElement('div');
  slot.className = 'lb-slot';
  slot.id = 'lbSubmit';
  ac.appendChild(slot);
  const s = S.summary(g);
  const result = { score: s.score, wave: s.wave, wavesCleared: s.wavesCleared, kills: s.kills, bossKills: s.bossKills, lives: s.lives, ticks: s.tick, phase: s.phase, endless: s.endless };
  const mode = g.mode === 'free' ? 'freeplay' : g.mode;
  renderSubmitForm(slot, lb, { mode, dayKey: runDayKey || undefined, gameVersion: S.SIM_VERSION, result, log: g.log });
  if (kind === 'won' && g.mode === 'daily') {
    note.textContent = 'Submit your Daily score now. Continuing into Endless moves later progress to the Endless board only.';
    ac.appendChild(note);
  }
}
