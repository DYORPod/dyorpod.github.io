// Personal best ghost. Replays the recorded thrust toggles through the same 60 Hz sim.
// The tape is a base-36 delta string, capped so localStorage stays bounded.

import { createRun, step } from './sim.js';

export const GHOST_MAX = 1400;

export function packLog(log) {
  const src = Array.isArray(log) ? log.slice(0, GHOST_MAX) : [];
  let prev = 0;
  const parts = [];
  for (const raw of src) {
    const t = raw >>> 0;
    const d = t - prev;
    if (d < 0 || d > 1e6) break;
    parts.push(d.toString(36));
    prev = t;
  }
  return { pack: parts.join('.'), ticks: prev, truncated: Array.isArray(log) && log.length > parts.length };
}

export function unpackLog(pack) {
  if (typeof pack !== 'string' || !pack) return [];
  const out = [];
  let prev = 0;
  for (const part of pack.split('.')) {
    if (!part) continue;
    const d = parseInt(part, 36);
    if (!Number.isFinite(d) || d < 0) break;
    prev += d;
    out.push(prev);
  }
  return out;
}

// A Daily ghost is replaced on a new day even when the new score is lower. Endless keeps the higher score.
export function shouldSaveGhost(prev, key, score) {
  if (!prev) return true;
  if (prev.key !== key) return true;
  return (score || 0) >= (prev.score || 0);
}

export function tapeFromRun(run, score, extra) {
  const ticks = run && run.tick ? run.tick >>> 0 : 0;
  if (!ticks) return null;
  const packed = packLog(run && run.log ? run.log : []);
  const pack = packed.pack || 'hold';
  const end = packed.truncated ? packed.ticks : ticks;
  const rec = { score: score >>> 0, ticks: end, pack, seed: extra && extra.seed ? (extra.seed >>> 0) : 0 };
  if (extra && extra.key) rec.key = extra.key;
  return rec;
}

function cloneLevel(level) {
  return Object.assign({}, level, { chainSizes: [] });
}

export function openGhost(level, loadout, rec) {
  if (!level || !rec || !rec.pack) return null;
  const log = rec.pack === 'hold' ? [] : unpackLog(rec.pack);
  if (rec.pack !== 'hold' && !log.length) return null;
  return {
    run: createRun(cloneLevel(level), loadout, { noEvents: true, noLog: true }),
    log,
    i: 0,
    v: false,
    ticks: rec.ticks >>> 0,
  };
}

export function stepGhost(g) {
  if (!g || g.hidden) return;
  if (g.run.done || g.run.tick >= g.ticks) { g.hidden = true; return; }
  while (g.i < g.log.length && g.log[g.i] === g.run.tick) { g.v = !g.v; g.i++; }
  step(g.run, g.v);
}

// Step a fresh run with an input log. Used to prove a tape replays the same flight.
export function replay(level, loadout, log, ticks) {
  const run = createRun(cloneLevel(level), loadout, { noEvents: true, noLog: true });
  let v = false, i = 0;
  const ys = [];
  const n = ticks >>> 0;
  for (let k = 0; k < n && !run.done; k++) {
    while (i < log.length && log[i] === run.tick) { v = !v; i++; }
    step(run, v);
    ys.push(run.y);
  }
  return { run, ys };
}
