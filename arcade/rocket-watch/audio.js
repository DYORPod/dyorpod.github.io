// Rocket Watch subtle procedural sound. Off by default. Master gain 0.069 (Stay Bullish level).
import { readProfile, patchProfile } from '../shared/profile.js?v=1230';
const MASTER = 0.069;
const KEY = 'dyor-rocket-watch-sfx';

export function createAudio() {
  let ctx = null, master = null, enabled = false;
  try {
    const profile = readProfile();
    if (profile.soundSet) enabled = profile.sound === true;
    else enabled = localStorage.getItem(KEY) === 'on';
  } catch (e) { enabled = false; }
  const last = {};
  let voices = 0;

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch (e) { /* ignore */ }
    ctx = new AC();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 5200;
    const comp = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = MASTER;
    lp.connect(comp); comp.connect(master); master.connect(ctx.destination);
    master.out = lp;
    return true;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!enabled || !ensure()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (voices > 12) return;
    const t0 = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master.out);
    voices++;
    o.onended = () => { voices--; };
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  // Hit sounds are throttled so rapid fire never buzzes: at most one cue per 90 ms.
  function throttled(key, ms, fn) {
    const now = performance.now();
    if (last[key] && now - last[key] < ms) return;
    last[key] = now;
    fn();
  }

  const api = {
    get enabled() { return enabled; },
    setEnabled(on) {
      enabled = !!on;
      try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch (e) { /* ignore */ }
      try { patchProfile({ sound: enabled }); } catch (e) { /* ignore */ }
      if (enabled && ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggle() { api.setEnabled(!enabled); return enabled; },
    unlock() { if (enabled && ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {}); },
    place() { tone(420, 0.09, 'triangle', 0.5, 640); },
    upgrade() { tone(520, 0.08, 'triangle', 0.5, 780); tone(780, 0.12, 'sine', 0.4, 1040, 0.07); },
    recycle() { tone(500, 0.12, 'sine', 0.4, 300); },
    fire(type) {
      if (type === 'fact') throttled('fact', 110, () => tone(1180, 0.035, 'sine', 0.16, 900));
      else if (type === 'source') throttled('source', 140, () => tone(220, 0.09, 'triangle', 0.3, 120));
      else if (type === 'note') throttled('note', 200, () => tone(660, 0.08, 'sine', 0.18, 600));
      else if (type === 'correction') throttled('correction', 140, () => tone(280, 0.08, 'sawtooth', 0.18, 160));
      else if (type === 'redflag') throttled('redflag', 180, () => tone(740, 0.07, 'triangle', 0.16, 520));
      else if (type === 'verifier') throttled('verifier', 160, () => tone(980, 0.05, 'square', 0.12, 420));
      else if (type === 'arc') throttled('arc', 140, () => tone(860, 0.05, 'sawtooth', 0.14, 240));
    },
    pop(boss) {
      if (boss) { tone(180, 0.4, 'sawtooth', 0.4, 60); tone(520, 0.3, 'triangle', 0.3, 900, 0.1); return; }
      throttled('pop', 90, () => tone(880 + Math.random() * 160, 0.045, 'sine', 0.22, 520));
    },
    leak() { throttled('leak', 250, () => tone(200, 0.22, 'triangle', 0.45, 110)); },
    wave() { tone(440, 0.12, 'triangle', 0.4, 660); tone(660, 0.16, 'triangle', 0.35, 880, 0.1); },
    boss() { tone(110, 0.5, 'sawtooth', 0.45, 80); tone(116, 0.5, 'sawtooth', 0.35, 84, 0.05); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.45, 0, i * 0.12)); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'triangle', 0.4, 0, i * 0.16)); },
    click() { tone(700, 0.03, 'sine', 0.2); },
  };
  return api;
}
