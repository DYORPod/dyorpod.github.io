// Optional sound cues. OFF by default on every load, never saved, nothing loads until the player turns it on.
const CUES = ['start', 'collect', 'hit', 'milestone', 'gameover', 'click'];
let on = false, pool = null, last = {};
function build() {
  pool = {};
  const a = document.createElement('audio');
  const ext = a.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
  for (const c of CUES) { const el = new Audio('sfx/sfx-' + c + '.' + ext); el.volume = 0.35; el.preload = 'auto'; pool[c] = el; }
}
export function setSound(v) { on = !!v; if (on && !pool) build(); }
export function soundOn() { return on; }
export function play(c) {
  if (!on || !pool || !pool[c]) return;
  const now = performance.now(); if (last[c] && now - last[c] < 70) return; last[c] = now;
  try { const el = pool[c]; el.currentTime = 0; el.play().catch(() => {}); } catch (e) { /* ignore */ }
}
