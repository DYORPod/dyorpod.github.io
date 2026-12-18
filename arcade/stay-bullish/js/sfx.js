// Stay Bullish sound cues (subtle sound effects pass, Dec 18, 2026; builds on the Dec 17 local sound pass).
// Pure Web Audio API synthesis: no audio files, no network requests, no CSP change.
// OFF by default for first time visitors. The player's own Sound choice is saved on this device by save.js (owner approved, Dec 18). No AudioContext exists until the player turns sound on.
// Podcast friendly mix: every cue is a soft, warm, low passed tone with a smooth attack and release, so nothing
// clicks, buzzes or booms, and spoken voices in the DYOR podcast always sit on top of the game.

const MASTER = 0.069;         // lowered from 0.083 (Petey, Dec 18, 2026) so voices dominate easily
const MAX_VOICES = 14;        // polyphony cap
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
// C major pentatonic from C5 upward, so any run of quick pickups stays musical.
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88];

let on = false, ctx = null, master = null, tone = null, noiseBuf = null;
let voices = 0, unlocked = false;
const lastAt = {};
const log = [];               // recent cue names, for tests and debugging only
let streakStep = 0, lastSparkAt = -1e9, lastMult = 1;

function now() { return performance.now(); }

function build() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try { ctx = new AC(); } catch (e) { ctx = null; return false; }
  master = ctx.createGain(); master.gain.value = MASTER;
  tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 3600; tone.Q.value = 0.5;
  // Gentle soft ceiling: overlapping cues (clear chord plus stars, for example) never stack into a loud peak.
  let out = tone;
  try {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -22; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.006; comp.release.value = 0.18;
    tone.connect(comp); out = comp;
  } catch (e) { /* compressor optional */ }
  out.connect(master); master.connect(ctx.destination);
  // iOS Safari routes Web Audio through the ringer channel; ask for the playback route where supported.
  try { if (navigator.audioSession && 'type' in navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* optional */ }
  noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}

// Unlock or resume on a user gesture. iOS needs resume() plus a tiny silent buffer started inside the gesture.
function unlock() {
  if (!on || !ctx) return;
  try {
    if (ctx.state !== 'running' && ctx.resume) { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    if (!unlocked) {
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      s.connect(ctx.destination); s.start(0); unlocked = true;
    }
  } catch (e) { /* ignore */ }
}
const GESTURES = ['pointerdown', 'touchstart', 'touchend', 'keydown', 'mousedown', 'click'];
for (const g of GESTURES) window.addEventListener(g, unlock, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) unlock(); });

export function setSound(v) {
  on = !!v;
  if (on) { if (!ctx) build(); unlock(); if (master) master.gain.setTargetAtTime(MASTER, ctx.currentTime, 0.01); }
  else if (ctx && master) {
    // Let the short switch off blip finish before the master fades, then block every later cue.
    const m = master, c = ctx;
    setTimeout(() => { if (!on && m === master) { const t = c.currentTime; m.gain.cancelScheduledValues(t); m.gain.setTargetAtTime(0, t, 0.015); } }, 220);
  }
}
export function soundOn() { return on; }
export function soundDebug() { return { on, ctx: !!ctx, state: ctx ? ctx.state : 'none', unlocked, voices, log: log.slice() }; }

function ready() { return on && ctx && master; }

// One enveloped oscillator voice. f1 optional glide target.
function osc(o) {
  if (voices >= MAX_VOICES) return;
  const t = ctx.currentTime + (o.at || 0), dur = o.dur, atk = o.atk || 0.008;
  const g = ctx.createGain(), s = ctx.createOscillator();
  s.type = o.type || 'sine';
  s.frequency.setValueAtTime(o.f, t);
  if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.peak, t + atk);
  g.gain.setTargetAtTime(0.0001, t + atk, (o.dec || dur * 0.45));
  // Fade the tail fully to zero before the oscillator stops, so a long release never ends in a click.
  g.gain.setTargetAtTime(0, t + dur, 0.012);
  let node = s;
  if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; s.connect(f); node = f; }
  node.connect(g); g.connect(o.dest || tone);
  s.start(t); s.stop(t + dur + 0.08);
  voices++; s.onended = () => { voices--; try { g.disconnect(); } catch (e) { /* ok */ } };
}

// Soft filtered noise puff (a breath of air inside shimmers, the thrust puff and the damage thud).
function puff(o) {
  if (voices >= MAX_VOICES) return;
  const t = ctx.currentTime + (o.at || 0);
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = o.kind || 'bandpass'; f.frequency.setValueAtTime(o.f, t);
  if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
  f.Q.value = o.q || 1.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.peak, t + (o.atk || 0.02));
  g.gain.setTargetAtTime(0.0001, t + (o.atk || 0.02), o.dur * 0.4);
  g.gain.setTargetAtTime(0, t + o.dur, 0.012);
  s.connect(f); f.connect(g); g.connect(tone);
  s.start(t); s.stop(t + o.dur + 0.08);
  voices++; s.onended = () => { voices--; try { g.disconnect(); } catch (e) { /* ok */ } };
}

// Marimba like pluck: sine body plus a quiet fourth harmonic that fades faster.
function pluck(f, at, peak, dur) {
  osc({ f, at, peak, dur: dur || 0.32, atk: 0.008, dec: (dur || 0.32) * 0.32, type: 'sine' });
  osc({ f: f * 4, at, peak: peak * 0.06, dur: 0.06, atk: 0.006, dec: 0.018, type: 'sine' });
}

const CUES = {
  // Inputs
  // Whisper soft UI tap.
  click() { osc({ f: 1200, f1: 980, dur: 0.05, peak: 0.14, atk: 0.006, dec: 0.016, type: 'sine' }); },
  // Back, Home, Leave, Keep playing: the same tap a little lower and softer, so going back feels like stepping down.
  back() { osc({ f: 820, f1: 700, dur: 0.06, peak: 0.11, atk: 0.007, dec: 0.02, type: 'sine' }); },
  // Settings toggles: gentle two tone blip, rising when switched on, falling when switched off.
  toggleOn() { osc({ f: midi(72), dur: 0.06, peak: 0.12, atk: 0.006, dec: 0.02 }); osc({ f: midi(79), at: 0.05, dur: 0.1, peak: 0.12, atk: 0.006, dec: 0.035 }); },
  toggleOff() { osc({ f: midi(79), dur: 0.06, peak: 0.12, atk: 0.006, dec: 0.02 }); osc({ f: midi(72), at: 0.05, dur: 0.1, peak: 0.11, atk: 0.006, dec: 0.035 }); },
  // Hangar rocket selected: warm soft two note chime.
  rocket() { pluck(midi(67), 0, 0.2, 0.3); pluck(midi(74), 0.08, 0.18, 0.36); },
  // Locked rocket tapped: quiet, low, muted double tap. Not a buzzer.
  locked() { osc({ f: 300, dur: 0.07, peak: 0.12, atk: 0.008, dec: 0.025, type: 'triangle', lp: 900 }); osc({ f: 270, at: 0.09, dur: 0.09, peak: 0.1, atk: 0.008, dec: 0.03, type: 'triangle', lp: 900 }); },
  pause() { osc({ f: 660, dur: 0.09, peak: 0.18, atk: 0.006, dec: 0.03 }); osc({ f: 494, at: 0.07, dur: 0.12, peak: 0.16, atk: 0.006, dec: 0.04 }); },
  resume() { osc({ f: 494, dur: 0.09, peak: 0.16, atk: 0.006, dec: 0.03 }); osc({ f: 660, at: 0.07, dur: 0.12, peak: 0.18, atk: 0.006, dec: 0.04 }); },
  // Launch: gentle rising swell with a soft breath of air.
  start() { puff({ f: 500, f1: 1800, dur: 0.35, peak: 0.05, atk: 0.08, q: 0.8 }); osc({ f: midi(60), f1: midi(67), dur: 0.42, peak: 0.3, atk: 0.06, dec: 0.16, type: 'triangle', lp: 1800 }); osc({ f: midi(72), at: 0.12, dur: 0.4, peak: 0.14, atk: 0.05, dec: 0.14 }); },
  // Thrust engage: a very soft, brief airy puff with a faint lift. One shot per press, never a drone.
  thrust() { puff({ f: 700, f1: 1500, dur: 0.14, peak: 0.045, atk: 0.03, q: 0.7 }); osc({ f: midi(64), f1: midi(67), dur: 0.12, peak: 0.05, atk: 0.03, dec: 0.04, type: 'sine' }); },
  // Outputs
  // Research Spark: warm marimba pluck, rising through a pentatonic scale with consecutive pickups.
  token() { pluck(midi(PENTA[Math.min(streakStep, PENTA.length - 1)]), 0, 0.27 * Math.pow(0.94, Math.min(streakStep, 7)), 0.3); },
  gold() { const f = midi(PENTA[Math.min(streakStep + 2, PENTA.length - 1)]); pluck(f, 0, 0.29, 0.36); osc({ f: f * 2, at: 0.03, dur: 0.3, peak: 0.07, atk: 0.01, dec: 0.09 }); },
  // Truth Spark (boss fight, takes boss health): warm resonant bell with a gentle soft thump.
  truth() { osc({ f: 150, f1: 110, dur: 0.14, peak: 0.22, atk: 0.01, dec: 0.05 }); osc({ f: midi(72), dur: 0.55, peak: 0.24, atk: 0.008, dec: 0.18 }); osc({ f: midi(79), at: 0.02, dur: 0.5, peak: 0.1, atk: 0.01, dec: 0.16 }); osc({ f: midi(84), at: 0.02, dur: 0.35, peak: 0.05, atk: 0.012, dec: 0.1 }); },
  // Multiplier tier up: gentle ascending two note chime with a soft octave shimmer.
  mult() { const base = 76 + Math.min(lastMult, 5); osc({ f: midi(base), dur: 0.5, peak: 0.26, atk: 0.008, dec: 0.16 }); osc({ f: midi(base + 7), at: 0.11, dur: 0.7, peak: 0.26, atk: 0.008, dec: 0.22 }); osc({ f: midi(base + 19), at: 0.11, dur: 0.5, peak: 0.06, atk: 0.02, dec: 0.16 }); },
  // Chain, relay complete or ring: light rewarding sparkle.
  chain() { [84, 88, 91].forEach((m, i) => osc({ f: midi(m), at: i * 0.06, dur: 0.35, peak: 0.16, atk: 0.005, dec: 0.1 })); },
  // Near miss: very light tick.
  near() { osc({ f: 1250, f1: 1400, dur: 0.06, peak: 0.06, atk: 0.006, dec: 0.018 }); },
  // Door open, relay step: soft tick up.
  gate() { osc({ f: midi(79), dur: 0.18, peak: 0.16, atk: 0.005, dec: 0.06 }); osc({ f: midi(84), at: 0.06, dur: 0.22, peak: 0.12, atk: 0.005, dec: 0.07 }); },
  // Ceiling or ground touch: soft muted tap, a little lighter than a hazard hit.
  bump() { osc({ f: 170, f1: 110, dur: 0.14, peak: 0.34, atk: 0.012, dec: 0.045 }); puff({ f: 300, f1: 160, dur: 0.08, peak: 0.06, atk: 0.008, kind: 'lowpass' }); },
  // Hazard damage: soft low cushioned thud plus a gentle downward tone. No buzzer, no static.
  hit() {
    osc({ f: 120, f1: 62, dur: 0.26, peak: 0.5, atk: 0.014, dec: 0.08 });
    puff({ f: 360, f1: 180, dur: 0.12, peak: 0.1, atk: 0.008, kind: 'lowpass' });
    osc({ f: midi(64), f1: midi(57), at: 0.03, dur: 0.34, peak: 0.2, atk: 0.012, dec: 0.11, type: 'triangle', lp: 1400 });
  },
  // Lift bubble, streak saved, hangar upgrade: airy rising shimmer.
  power() {
    puff({ f: 900, f1: 3200, dur: 0.45, peak: 0.06, atk: 0.12, q: 0.9 });
    [72, 76, 79].forEach((m, i) => osc({ f: midi(m), at: i * 0.07, dur: 0.55, peak: 0.16, atk: 0.04, dec: 0.18, type: 'triangle', lp: 2600 }));
  },
  // Streak lost: quiet short downward sigh.
  streakLost() { osc({ f: midi(69), f1: midi(64), dur: 0.22, peak: 0.1, atk: 0.015, dec: 0.07, type: 'triangle', lp: 1600 }); },
  flip() { osc({ f: midi(67), f1: midi(74), dur: 0.22, peak: 0.12, atk: 0.02, dec: 0.07, type: 'triangle', lp: 2000 }); },
  // Boss arrives or warning: tasteful low swell.
  boss() { osc({ f: midi(45), dur: 0.9, peak: 0.42, atk: 0.18, dec: 0.3, type: 'triangle', lp: 700 }); osc({ f: midi(52), at: 0.1, dur: 0.8, peak: 0.16, atk: 0.2, dec: 0.26, type: 'sine' }); },
  phase() { osc({ f: midi(50), dur: 0.6, peak: 0.34, atk: 0.1, dec: 0.2, type: 'triangle', lp: 800 }); osc({ f: midi(57), at: 0.14, dur: 0.55, peak: 0.16, atk: 0.08, dec: 0.18 }); },
  // Hazard appears (pop up bots, train signal): very quiet soft low tick, heavily rate limited.
  warn() { osc({ f: 520, f1: 470, dur: 0.07, peak: 0.05, atk: 0.01, dec: 0.022, type: 'sine' }); },
  // Level clear or Daily complete: warm resolved 3 note chord (C E G) with a high sparkle.
  clear() { [72, 76, 79].forEach((m, i) => { osc({ f: midi(m), at: i * 0.1, dur: 0.9 - i * 0.05, peak: 0.24, atk: 0.012, dec: 0.28, type: 'triangle', lp: 3000 }); }); osc({ f: midi(84), at: 0.3, dur: 0.9, peak: 0.12, atk: 0.01, dec: 0.3 }); },
  bossClear() { [60, 64, 67, 72].forEach((m, i) => osc({ f: midi(m), at: i * 0.11, dur: 1.1, peak: 0.24, atk: 0.015, dec: 0.34, type: 'triangle', lp: 2800 })); osc({ f: midi(79), at: 0.44, dur: 1.0, peak: 0.14, atk: 0.01, dec: 0.32 }); osc({ f: midi(84), at: 0.5, dur: 1.0, peak: 0.08, atk: 0.01, dec: 0.32 }); },
  // Results stars: each earned star pops in one step higher (C6, E6, G6).
  star(i) { const m = [84, 88, 91][Math.max(0, Math.min(2, i | 0))]; osc({ f: midi(m), dur: 0.32, peak: 0.1, atk: 0.008, dec: 0.1 }); osc({ f: midi(m + 12), dur: 0.18, peak: 0.025, atk: 0.008, dec: 0.05 }); },
  // New best badge: subtle bright sparkle.
  newBest() { [88, 91, 96].forEach((m, i) => osc({ f: midi(m), at: i * 0.07, dur: 0.4, peak: 0.09, atk: 0.006, dec: 0.12 })); },
  // Achievement badge or new rocket toast: light pleasant three note arpeggio, a touch warmer than new best.
  badge() { [76, 79, 84].forEach((m, i) => pluck(midi(m), i * 0.08, 0.16, 0.4)); },
  // Global leaderboard score submitted: light clean confirmation ping.
  submit() { osc({ f: midi(81), dur: 0.3, peak: 0.16, atk: 0.006, dec: 0.09 }); osc({ f: midi(88), at: 0.08, dur: 0.35, peak: 0.12, atk: 0.006, dec: 0.11 }); },
  // Run failed: soft muted descending two note sigh.
  gameover() { osc({ f: midi(64), dur: 0.45, peak: 0.3, atk: 0.02, dec: 0.15, type: 'triangle', lp: 1500 }); osc({ f: midi(60), at: 0.24, dur: 0.8, peak: 0.3, atk: 0.025, dec: 0.26, type: 'triangle', lp: 1300 }); osc({ f: midi(48), at: 0.24, dur: 0.8, peak: 0.16, atk: 0.03, dec: 0.26, type: 'sine' }); },
};
export const CUE_NAMES = Object.keys(CUES);

const GAP = { token: 70, gold: 70, truth: 90, near: 220, click: 40, back: 40, hit: 120, bump: 220, streakLost: 200, gate: 80, star: 90, thrust: 160, warn: 600, locked: 150, badge: 400 };

export function play(c, arg) {
  if (!ready() || !CUES[c]) return false;
  const t = now(), gap = GAP[c] || 60;
  if (lastAt[c] !== undefined && t - lastAt[c] < gap) return false;
  lastAt[c] = t;
  if (c === 'mult' && arg) lastMult = arg;
  try { if (ctx.state !== 'running') unlock(); CUES[c](arg); } catch (e) { return false; }
  log.push(c); if (log.length > 400) log.shift();
  return true;
}

export function resetRunSound() { streakStep = 0; lastSparkAt = -1e9; lastMult = 1; }

// Reads the simulation's event list without changing it. Called before the renderer clears it.
export function playEvents(events) {
  if (!events || !events.length) return;
  if (!ready()) {
    for (const e of events) {
      if (e.k === 'spark') { trackSpark(e); lastMult = e.mult; }
      else if (e.k === 'hit' || e.k === 'dead' || e.k === 'streakLost') { lastMult = 1; streakStep = 0; }
    }
    return;
  }
  const dead = events.some((e) => e.k === 'dead');
  const edge = events.some((e) => e.k === 'edge');
  for (const e of events) {
    switch (e.k) {
      case 'spark': {
        trackSpark(e);
        play(e.truth ? 'truth' : e.gold ? 'gold' : 'token');
        if (e.mult > lastMult) { play('mult', e.mult); }
        lastMult = e.mult;
        break;
      }
      // The ceiling and the ground cost a shield, so an edge always arrives with a hit. Play the lighter bump once, not both.
      case 'edge': if (!dead) play('bump'); break;
      case 'hit': if (!dead && !edge) play('hit'); break;
      case 'dead': break; // the game over sigh plays from endRun
      case 'near': play('near'); break;
      case 'chain': play('chain'); break;
      case 'ring': play('chain'); break;
      case 'unlock': play('gate'); break;
      case 'relay': if (e.ord < 3) play('gate'); break;
      case 'lift': play('power'); break;
      case 'saved': play('power'); break;
      case 'streakLost': play('streakLost'); lastMult = 1; streakStep = 0; break;
      case 'flip': case 'flipWarn': play('flip'); break;
      case 'bossIn': play('boss'); break;
      case 'phase': play('phase'); break;
      case 'popIn': case 'signal': play('warn'); break;
      default: break;
    }
  }
  if (events.some((e) => e.k === 'hit' || e.k === 'dead')) { lastMult = 1; streakStep = 0; }
}
function trackSpark(e) {
  const t = now();
  streakStep = t - lastSparkAt < 1600 ? streakStep + 1 : 0;
  lastSparkAt = t;
}
