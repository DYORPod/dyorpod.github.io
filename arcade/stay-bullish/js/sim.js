// Deterministic simulation. No DOM. Fixed step of 1/60 s, one input bit per tick.
import { nextRand } from './rng.js';
import { W, H, ROCKET_X, endlessChunk, TOP, BOT, MID, K, mapY } from './levels.js';

export const TICK = 1 / 60;
// Vertical physics scale with the flight band (K) so every pattern keeps its original feel.
export const PHYS = { gravity: 1150 * K, thrust: 2600 * K, vUp: 430 * K, vDown: 480 * K, rocketR: 9, sparkR: 15, near: 14, invTicks: 96,
  // Easier tuning (Dec 17, 2026): hazards and boss shots use a rocket hitbox 2 px smaller than the drawn rocket.
  // The ceiling, the ground and lift bubbles keep the full rocketR, so flight feel and bubble lifts are unchanged.
  hitPad: 2 };
// Scoring leans on Research Sparks and streak (Beacon QA, Dec 16): flight time is worth little and the clear and shield bonuses are small next to a spark run.
export const SCORE = { perSecond: 2, spark: 100, gold: 200, near: 25, chain: 300, clear: 300, perShield: 100, boss: 1500, maxMult: 5, streakStep: 5 };
// The ground and the ceiling are hazards: touching either costs a shield and bounces the rocket back, so neither zero input nor a held button can clear a level.
export const GROUND = { bounce: 0.55 };
const CAP = 60000;

export const STANDARD_LOADOUT = { shields: 3, magnet: 0, saver: 0, near: 0, vUpBoost: 0 };

export function createRun(level, loadout, opts) {
  const lo = Object.assign({}, STANDARD_LOADOUT, loadout || {});
  const n = level.endless ? CAP : level.items.length;
  const run = {
    level, lo, tick: 0, d: 0, y: MID, vy: 0, thrust: false,
    shields: lo.shields, maxShields: lo.shields, inv: 0,
    score: 0, bonus: { clear: 0, shield: 0, boss: 0 }, edgeHits: 0, streak: 0, mult: 1, saver: lo.saver, bestMult: 1,
    sparks: 0, sparksSeen: 0, hits: 0, nearMisses: 0, chainsDone: 0, goldSparks: 0,
    items: level.endless ? [] : level.items,
    collected: new Uint8Array(n), passed: new Uint8Array(n), open: new Uint8Array(64), popT: new Int32Array(n), spdMul: 1, yh: new Float32Array(32).fill(MID), flipped: false, rel: new Int8Array(64), minD: new Float32Array(n).fill(999), botY: new Float32Array(n),
    chainGot: new Int16Array(64), chainMiss: new Uint8Array(64),
    cursor: 0, done: false, dead: false, cleared: false,
    events: opts && opts.noEvents ? null : [], log: opts && opts.noLog ? null : [],
    speed: level.speed, boss: null, chainTop: -1, rs: (level.seed ^ 0x9E3779B9) >>> 0,
  };
  if (level.endless) { run.gseed = level.seed; run.genX = 420; run.genGap = 240; }
  for (let i = 0; i < run.items.length; i++) if (run.items[i].t === 'bot' || run.items[i].t === 'school' || run.items[i].t === 'lurker') run.botY[i] = run.items[i].y;
  if (level.boss) run.boss = { hp: level.boss.hp, maxHp: level.boss.hp, phase: 0, t: 0, active: false, y: MID, proj: [], nextA: 90, nextB: 160, nextT: 40, phaseTicks: 0 };
  return run;
}

export function cloneRun(r) {
  const c = Object.assign({}, r);
  c.collected = r.collected.slice(); c.passed = r.passed.slice(); c.minD = r.minD.slice(); c.botY = r.botY.slice();
  c.chainGot = r.chainGot.slice(); c.chainMiss = r.chainMiss.slice(); c.open = r.open.slice(); c.popT = r.popT.slice(); c.yh = r.yh.slice(); c.rel = r.rel.slice();
  c.events = null; c.log = null;
  if (r.boss) { c.boss = Object.assign({}, r.boss); c.boss.proj = r.boss.proj.map((p) => Object.assign({}, p)); if (r.boss.next) c.boss.next = Object.assign({}, r.boss.next); }
  return c;
}

function rand(run) { const r = nextRand(run.rs); run.rs = r[0]; return r[1]; }
function ev(run, e) { if (run.events) run.events.push(e); }

export function totalScore(run) { return run.score + Math.floor(run.tick * SCORE.perSecond / 60); }

// Signed distance from the rocket circle to a rectangle. Negative means touching.
function rectDist(cx, cy, x0, y0, x1, y1, rr) {
  const dx = Math.max(x0 - cx, 0, cx - x1), dy = Math.max(y0 - cy, 0, cy - y1);
  if (dx === 0 && dy === 0) return -1;
  return Math.hypot(dx, dy) - rr;
}

export function hazardY(it, t) {
  if (it.t === 'cloud') return it.y + it.amp * Math.sin(2 * Math.PI * (t / it.per + it.ph));
  if (it.t === 'orb') { const p = ((t / it.per + it.ph) % 1 + 1) % 1; const tri = p < 0.5 ? 2 * p : 2 - 2 * p; return it.yMin + it.r + (it.yMax - it.yMin - 2 * it.r) * tri; }
  if (it.t === 'tape') return it.gapY + it.amp * Math.sin(2 * Math.PI * (t / it.per + it.ph));
  return it.y;
}
// Worlds 2 to 8 state helpers (shared by sim and renderer, so what you see is what hurts).
const frac = (v) => ((v % 1) + 1) % 1;
export const STATIC_ON = 0.62, STATIC_WARN = 0.42, VENT_TEL = 0.5, VENT_ON = 0.72, POP_WARN = 30;
export function staticState(it, t) { const p = frac(t / it.per + it.ph); return p >= STATIC_ON ? 2 : p >= STATIC_WARN ? 1 : 0; }
export function ventState(it, t) { const p = frac(t / it.per + it.ph); return p >= VENT_ON ? 2 : p >= VENT_TEL ? 1 : 0; }
export function spinAngle(it, t) { return it.ph + it.w * t; }
export function bubbleY(it, t) { return BOT - it.r - (BOT - TOP - 2 * it.r) * frac(t / it.per + it.ph); }
export function lureY(it, rx) { if (!it.lure) return it.y; const p = Math.max(0, Math.min(1, (rx - (it.x - 330)) / 330)); return it.y + it.dy * p; }
export function popupLive(run, i) { return run.popT[i] > 0 && run.tick - run.popT[i] >= POP_WARN; }
function segDist(px, py, x1, y1, x2, y2) { const dx = x2 - x1, dy = y2 - y1; const u = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - x1 - u * dx, py - y1 - u * dy); }
// Worlds 9 to 16 helpers, shared by sim and renderer.
export const GHOST_DELAY = 18, TRAIN_WARN = 60, SCHOOL_OFF = [[0, -10], [20, 11], [40, -12], [56, 10]];
export function ghostY(run, it) { const v = 2 * it.ax - run.yh[(run.tick - GHOST_DELAY) & 31]; return Math.max(TOP + 12, Math.min(BOT - 12, v)); }
export function tunnelCol(it, k) { const f = (k + 0.5) / it.n; const g = it.g0 + (it.g1 - it.g0) * f, h = it.h0 + (it.h1 - it.h0) * f; return [g - h / 2, g + h / 2]; }
export function schoolSpread(it, rx) { return 1 + 0.85 * Math.max(0, Math.min(1, (150 - (it.x - rx)) / 150)); }
export function jellyY(it, t) { return it.y + 8 * Math.sin(2 * Math.PI * t / 1.6 + it.x * 0.01); }
export function wellShards(it, t) { const out = []; for (let s = 0; s < it.n; s++) { const a = it.ph + it.w * t + s * 2 * Math.PI / it.n; out.push([it.x + 46 * Math.cos(a), it.y + 46 * Math.sin(a)]); } return out; }
export function shockR(it, t) { const p = frac(t / it.per + it.ph); return p < 0.75 ? 16 + (it.rmax - 16) * p / 0.75 : 0; }
export function shockY(it) { return it.side === 1 ? BOT : TOP; }
// Screen x of a train's front, or null while its signal is still flashing (or before it is due).
export function trainX(run, i) { const p = run.popT[i]; if (!p) return null; const k = run.tick - p - TRAIN_WARN; return k < 0 ? null : W + 10 - 3 * run.speed * k / 60; }
// Worlds 17 to 25 helpers.
export const ENV_LEAD = 300, ENV_VX = 120;
export function envPos(run, i, it) { const p = run.popT[i]; if (!p) return [it.x, it.y]; const k = (run.tick - p) / 60; return [it.x - ENV_VX * k, it.y + it.vy * k]; }
export function crushState(it, t) { const p = frac(t / it.per + it.ph); if (p < 0.5) return [0, 0]; if (p < 0.68) return [1, 0]; if (p < 0.74) return [2, (p - 0.68) / 0.06]; if (p < 0.92) return [3, 1]; return [3, 1 - (p - 0.92) / 0.08]; }
export function gridState(it, t) { const p = frac(t / it.per + it.ph); return p < 0.45 ? 0 : p < 0.65 ? 1 : 2; }
export function ringFrame(it, t) { return Math.floor(frac(t / it.per + it.ph) * 4) % 4; }
export function spikeH(it, t) { return it.h0 + it.amp * (0.5 + 0.5 * Math.sin(2 * Math.PI * (t / it.per + it.ph))); }

function hit(run) {
  if (run.inv > 0 || run.done) return;
  run.shields--; run.hits++; run.inv = PHYS.invTicks; run.streak = 0; run.mult = 1;
  ev(run, { k: 'hit' });
  if (run.shields <= 0) { run.dead = true; run.done = true; ev(run, { k: 'dead' }); }
}

function collectSpark(run, it, i) {
  run.collected[i] = 1; run.sparks++; run.streak++;
  run.mult = Math.min(SCORE.maxMult, 1 + Math.floor(run.streak / SCORE.streakStep));
  if (run.mult > run.bestMult) run.bestMult = run.mult;
  const pts = (it.gold ? SCORE.gold : SCORE.spark) * run.mult;
  run.score += pts; if (it.gold) run.goldSparks++;
  ev(run, { k: 'spark', x: it.x - run.d, y: it.lure ? lureY(it, run.d + ROCKET_X) : it.y, pts, mult: run.mult, gold: !!it.gold });
  if (it.key !== undefined) { run.open[it.key & 63] = 1; ev(run, { k: 'unlock' }); }
  if (it.chain !== undefined) {
    const ci = it.chain & 63; run.chainGot[ci]++;
    if (run.chainGot[ci] === run.level.chainSizes[it.chain] && !run.chainMiss[ci]) {
      run.score += SCORE.chain; run.chainsDone++; ev(run, { k: 'chain', x: it.x - run.d, y: it.y, pts: SCORE.chain });
    }
  }
}

function missSpark(run, it) {
  if (it.chain !== undefined) run.chainMiss[it.chain & 63] = 1;
  if (run.saver > 0) { run.saver--; ev(run, { k: 'saved' }); return; }
  if (run.streak > 0) ev(run, { k: 'streakLost' });
  run.streak = 0; run.mult = 1;
}

export function step(run, input) {
  if (run.done) return;
  input = !!input;
  // Snappier controls (Dec 17): a small kick in the new direction on each press or release, so climb and glide start sooner.
  // Crisper turnaround (controls v2, Dec 17, local only): on a press or release that fights the current direction,
  // keep 75% (press) or 65% (release) of the old vertical speed, then add a 12 unit kick in the new direction.
  if (input !== run.thrust) {
    run.thrust = input; if (run.log) run.log.push(run.tick);
    const dir = (input ? -1 : 1) * (run.flipped ? -1 : 1);
    const td = input ? 0.75 : 0.65;
    if (run.vy * dir < 0) run.vy *= td;
    run.vy += dir * 12 * K;
  }
  run.tick++;
  const t = run.tick * TICK;
  const lo = run.lo, rr = PHYS.rocketR;
  if (run.level.endless) {
    run.speed = run.level.speed + Math.min(130, run.d / 150);
    while (run.genX < run.d + W + 500) { const add = endlessChunk(run); for (const it of add) { if (run.items.length >= CAP) break; if (it.t === 'bot' || it.t === 'school' || it.t === 'lurker') run.botY[run.items.length] = it.y; if (it.chain !== undefined && it.chain > run.chainTop) { run.chainTop = it.chain; run.chainGot[it.chain & 63] = 0; run.chainMiss[it.chain & 63] = 0; } run.items.push(it); } }
  }
  // Physics
  const lowg = run.level.lowg ? 1 : 0;
  // World 24 Archive Moon: low gravity (and a gentler thrust to match).
  let acc = PHYS.gravity * (lowg ? 0.6 : 1), spdMul = 1, lift = false, flip = false, pull = 0, damp = 1;
  if (input) acc -= PHYS.thrust * (lowg ? 0.65 : 1);
  const rx = run.d + ROCKET_X;
  const items = run.items;
  while (run.cursor < items.length && items[run.cursor].x1 < run.d - 60) run.cursor++;
  for (let i = run.cursor; i < items.length; i++) {
    const it = items[i]; if (it.x0 > run.d + W + 120) break;
    if (it.t === 'wind' && rx >= it.x && rx <= it.x + it.w) acc += it.f;
    else if (it.t === 'zone' && rx >= it.x && rx <= it.x + it.w) spdMul = it.m;
    else if (it.t === 'bubble' && Math.hypot(it.x - rx, bubbleY(it, run.tick * TICK) - run.y) < it.r + PHYS.rocketR) { acc -= PHYS.gravity * 2.1; lift = true; }
    else if (it.t === 'flip' && rx >= it.x && rx <= it.x + it.w) flip = true;
    else if (it.t === 'ice' && rx >= it.x && rx <= it.x + it.w) damp = 0.6;
    else if (it.t === 'sling') { const dd = Math.hypot(it.x - rx, it.y - run.y); if (dd < 50 && dd > 14) damp = 0.55; }
    else if (it.t === 'well') { const dy = it.y - run.y, dist = Math.hypot(it.x - rx, dy); if (dist < 140) pull += Math.sign(dy) * Math.min(1, Math.abs(dy) / 30) * 1300 * K * (1 - dist / 140); }
  }
  // Gravity flip (World 10 zones and The Algorithm): gravity points up and thrust pushes down.
  const bb = run.boss; if (bb && bb.flipFrom && bb.t >= bb.flipFrom && bb.t < bb.flipTo) flip = true;
  if (flip) acc = -acc;
  if (flip !== run.flipped) { run.flipped = flip; ev(run, { k: 'flip', on: flip }); }
  acc += pull;
  // World 19 ice keeps momentum and World 22 slingshot rings float you: both soften every push.
  acc *= damp;
  if (lift && !run.lifting) ev(run, { k: 'lift', y: run.y }); run.lifting = lift; run.spdMul = spdMul;
  const vUp = PHYS.vUp * (1 + lo.vUpBoost);
  run.vy = Math.max(-vUp, Math.min(PHYS.vDown, run.vy + acc * TICK));
  run.y += run.vy * TICK;
  if (run.y < TOP + rr + 2) { run.y = TOP + rr + 2; if (run.vy <= 0) { run.vy = PHYS.vUp * GROUND.bounce * 0.6; if (run.inv <= 0) { run.edgeHits++; ev(run, { k: 'edge', top: 1, x: ROCKET_X, y: run.y }); } hit(run); } }
  if (run.y > BOT - rr - 2) { run.y = BOT - rr - 2; if (run.vy >= 0) { run.vy = -PHYS.vUp * GROUND.bounce; if (run.inv <= 0) { run.edgeHits++; ev(run, { k: 'edge', top: 0, x: ROCKET_X, y: run.y }); } hit(run); } }
  run.yh[run.tick & 31] = run.y;
  run.d += run.speed * spdMul * TICK;
  const cy = run.y, rx2 = run.d + ROCKET_X;
  const nearW = PHYS.near + lo.near;
  // Items
  const hr = rr - PHYS.hitPad; // easier tuning: smaller hazard hitbox
  for (let i = run.cursor; i < items.length; i++) {
    const it = items[i]; if (it.x0 > run.d + W + 120) break;
    let sd = 999;
    switch (it.t) {
      case 'spark': {
        if (run.collected[i]) break;
        if (Math.hypot(it.x - rx2, (it.lure ? lureY(it, rx2) : it.y) - cy) < PHYS.sparkR + lo.magnet) collectSpark(run, it, i);
        else if (!run.passed[i] && it.x < rx2 - 22) { run.passed[i] = 1; missSpark(run, it); }
        continue;
      }
      case 'cloud': case 'orb': { const hy = hazardY(it, t); sd = Math.hypot(it.x - rx2, hy - cy) - it.r * (it.t === 'cloud' ? 0.78 : 0.85) - hr; break; }
      case 'tape': { const g = hazardY(it, t); const top = g - it.gapH / 2, bot = g + it.gapH / 2;
        sd = Math.min(rectDist(rx2, cy, it.x, -50, it.x + it.w, top, hr), rectDist(rx2, cy, it.x, bot, it.x + it.w, H + 50, hr)); break; }
      case 'spike': { const h = spikeH(it, t) - 5; sd = it.side === 0 ? rectDist(rx2, cy, it.x + 4, -50, it.x + it.w - 4, TOP + h, hr) : rectDist(rx2, cy, it.x + 4, BOT - h, it.x + it.w - 4, H + 50, hr); break; }
      case 'wall': sd = rectDist(rx2, cy, it.x, it.y, it.x + it.w, it.y + it.h, hr); break;
      case 'static': { if (staticState(it, t) < 2) { sd = 999; break; } const h = it.s / 2 - 4; sd = rectDist(rx2, cy, it.x + 4, it.y - h, it.x + it.s - 4, it.y + h, hr); break; }
      case 'door': { if (run.open[it.g & 63]) continue; sd = rectDist(rx2, cy, it.x, -50, it.x + it.w, H + 50, hr); break; }
      case 'spin': { const a = spinAngle(it, t), c = Math.cos(a) * it.len, s2 = Math.sin(a) * it.len; sd = segDist(rx2, cy, it.x - c, it.y - s2, it.x + c, it.y + s2) - 7 - hr; break; }
      case 'popup': {
        if (!run.popT[i]) { if (it.x - rx2 < it.lead) { run.popT[i] = run.tick; run.botY[i] = Math.max(TOP + 30, Math.min(BOT - 30, cy)); ev(run, { k: 'popIn' }); } sd = 999; break; }
        if (!popupLive(run, i)) { sd = 999; break; }
        sd = rectDist(rx2, cy, it.x + 2, run.botY[i] - it.h / 2 + 2, it.x + it.w - 2, run.botY[i] + it.h / 2 - 2, hr); break;
      }
      case 'vent': { if (ventState(it, t) < 2) { sd = 999; break; } sd = it.side === 1 ? rectDist(rx2, cy, it.x + 2, BOT - it.h, it.x + it.w - 2, H + 50, hr) : rectDist(rx2, cy, it.x + 2, -50, it.x + it.w - 2, TOP + it.h, hr); break; }
      case 'ghost': { const gy = ghostY(run, it); sd = Math.hypot((it.x - rx2) * 0.35, gy - cy) - 7 - hr; break; }
      case 'tunnel': {
        const k0 = Math.max(0, Math.floor((rx2 - hr - it.x) / 64)), k1 = Math.min(it.n - 1, Math.floor((rx2 + hr - it.x) / 64));
        for (let k = k0; k <= k1; k++) { const [tp, bt] = tunnelCol(it, k); const x0 = it.x + k * 64, x1 = x0 + 64;
          sd = Math.min(sd, rectDist(rx2, cy, x0, -50, x1, tp, hr), rectDist(rx2, cy, x0, bt, x1, H + 50, hr)); }
        break;
      }
      case 'school': {
        const ahead = it.x - rx2;
        if (ahead < 300 && ahead > 150) { const dy = cy - run.botY[i]; const mv = 62 * K * TICK; run.botY[i] += Math.max(-mv, Math.min(mv, dy)); }
        const sp = schoolSpread(it, rx2);
        for (const [ox, oy] of SCHOOL_OFF) { const fx = it.x + ox, fy = run.botY[i] + oy * sp; sd = Math.min(sd, Math.hypot((fx - rx2) * 0.7, fy - cy) - 5 - hr); }
        break;
      }
      case 'jelly': { const jy = jellyY(it, t); sd = rectDist(rx2, cy, it.x - 12, jy - 15, it.x + 12, jy + 15, hr); break; }
      case 'lurker': {
        const ahead = it.x - rx2;
        if (ahead < 320 && ahead > -6) { const dy = cy - run.botY[i]; const mv = it.speed * TICK; run.botY[i] += Math.max(-mv, Math.min(mv, dy)); }
        sd = Math.hypot((it.x - rx2) * 0.53, run.botY[i] - cy) - 8 - hr; break;
      }
      case 'well': { sd = Math.hypot(it.x - rx2, it.y - cy) - 12 - hr; for (const [sx, sy] of wellShards(it, t)) sd = Math.min(sd, Math.hypot(sx - rx2, sy - cy) - 6 - hr); break; }
      case 'shock': { const r = shockR(it, t); if (!r) break; sd = Math.abs(Math.hypot(it.x - rx2, shockY(it) - cy) - r) - 4 - hr; break; }
      case 'train': {
        if (!run.popT[i]) { if (it.x - run.d < W) { run.popT[i] = run.tick; ev(run, { k: 'signal' }); } break; }
        const tx = trainX(run, i); if (tx === null) break;
        if (tx + it.cars * 160 < -40) { run.passed[i] = 1; continue; }
        sd = rectDist(ROCKET_X, cy, tx + 4, it.y - 19, tx + it.cars * 160 - 4, it.y + 19, hr); break;
      }
      case 'env': {
        if (!run.popT[i]) { if (it.x - rx2 < ENV_LEAD) run.popT[i] = run.tick; else break; }
        const [ex, ey] = envPos(run, i, it); sd = rectDist(rx2, cy, ex - 10, ey - 6, ex + 10, ey + 6, hr); break;
      }
      case 'mine': sd = rectDist(rx2, cy, it.x - 13, it.y - 10, it.x + 13, it.y + 10, hr); break;
      case 'mgate': {
        if (!run.open[it.g & 63]) { sd = rectDist(rx2, cy, it.x + 7, -50, it.x + 33, H + 50, hr); break; }
        sd = Math.min(rectDist(rx2, cy, it.x + 7, -50, it.x + 33, it.gy - it.gh / 2, hr), rectDist(rx2, cy, it.x + 7, it.gy + it.gh / 2, it.x + 33, H + 50, hr)); break;
      }
      case 'crush': { const [, ext] = crushState(it, t); if (ext <= 0) break; const h = it.h * ext;
        sd = it.side === 1 ? rectDist(rx2, cy, it.x + 7, BOT - h, it.x + 33, H + 50, hr) : rectDist(rx2, cy, it.x + 7, -50, it.x + 33, TOP + h, hr); break; }
      case 'grid': { if (gridState(it, t) < 2) break; sd = rectDist(rx2, cy, it.x + 10, it.y - it.h / 2, it.x + 38, it.y + it.h / 2, hr); break; }
      case 'sling': sd = Math.hypot(it.x - rx2, it.y - cy) - 14 - hr; break;
      case 'block': sd = rectDist(rx2, cy, it.x - 30, it.y - 11, it.x + 30, it.y + 11, hr); break;
      case 'relay': {
        if (run.passed[i] || it.x > rx2) continue; run.passed[i] = 1;
        if (Math.abs(cy - it.y) > 55) { run.rel[it.grp & 63] = 0; continue; }
        const g = it.grp & 63;
        if (it.ord === run.rel[g] + 1) { run.rel[g] = it.ord; ev(run, { k: 'relay', ord: it.ord, y: cy }); if (it.ord === 3) { run.score += SCORE.chain; run.chainsDone++; ev(run, { k: 'chain', x: ROCKET_X, y: cy, pts: SCORE.chain }); } }
        else run.rel[g] = 0;
        continue;
      }
      case 'tring': {
        if (run.passed[i] || it.x > rx2) continue; run.passed[i] = 1;
        if (Math.abs(cy - it.y) < 22 && ringFrame(it, t) === 0) { run.score += 150; ev(run, { k: 'ring', y: cy, pts: 150 }); }
        continue;
      }
      case 'bot': {
        const ahead = it.x - rx2;
        if (ahead < 230 && ahead > -6) { const dy = cy - run.botY[i]; const mv = it.speed * TICK; run.botY[i] += Math.max(-mv, Math.min(mv, dy)); }
        sd = Math.hypot(it.x - rx2, run.botY[i] - cy) - it.r - hr; break;
      }
      default: continue;
    }
    if (it.x1 >= rx2 - 40 && it.x0 <= rx2 + 40) { if (sd < run.minD[i]) run.minD[i] = sd; }
    if (sd < 0) { if (run.inv <= 0) { run.minD[i] = -1; hit(run); if (run.done) return; } }
    else if (!run.passed[i] && it.x1 < rx2 - rr) {
      run.passed[i] = 1;
      if (run.minD[i] >= 0 && run.minD[i] < nearW) { run.nearMisses++; run.score += SCORE.near; ev(run, { k: 'near', x: ROCKET_X, y: cy, pts: SCORE.near }); }
    }
  }
  if (run.boss) stepBoss(run, t);
  if (run.inv > 0) run.inv--;
  if (!run.done && !run.boss && run.d >= run.level.length) finish(run, false);
}

function finish(run, boss) {
  run.done = true; run.cleared = true;
  run.bonus = { clear: SCORE.clear, shield: SCORE.perShield * run.shields, boss: boss ? SCORE.boss : 0 };
  const bonus = run.bonus.clear + run.bonus.shield + run.bonus.boss;
  run.score += bonus; ev(run, { k: 'clear', pts: bonus });
}

// Boss: The Rumor Mill. Three phases, all patterns from the run's seeded random state.
const BOSS_X = 300;
function stepBoss(run, t) {
  if (run.level.boss.kind !== 'rumorMill') return stepBossW(run, t);
  const b = run.boss; const hr = PHYS.rocketR - PHYS.hitPad;
  if (!b.active) { if (run.tick >= run.level.boss.introTicks) { b.active = true; ev(run, { k: 'bossIn' }); } else return; }
  b.t++;
  b.y = MID + 130 * K * Math.sin(b.t / 60 * 0.7);
  b.hp = Math.max(0, b.hp - 0.8 / 60);
  const phase = b.hp > 0.66 * b.maxHp ? 0 : b.hp > 0.33 * b.maxHp ? 1 : 2;
  if (phase !== b.phase) { b.phase = phase; b.phaseTicks = 0; b.nextA = b.t + 90; ev(run, { k: 'phase', phase }); }
  // Truth Sparks: collecting one damages the Mill.
  if (b.t >= b.nextT) { b.nextT = b.t + 90; b.proj.push({ k: 'truth', x: 390, y: mapY(60 + rand(run) * 360), vx: -190 }); }
  if (b.t >= b.nextA) {
    if (phase === 0) { b.nextA = b.t + 100; b.proj.push({ k: 'bolt', x: BOSS_X, y: mapY(40 + rand(run) * 400), warn: 50, vx: -480, len: 60 }); }
    else if (phase === 1) {
      b.nextA = b.t + 150; const g = 120 + rand(run) * 240, gh = 130;
      for (let y = 30; y <= 450; y += 46) if (Math.abs(y - g) > gh / 2) b.proj.push({ k: 'orb', x: BOSS_X + 20, y: mapY(y), r: 11, vx: -170, vy: 0 });
    } else {
      b.nextA = b.t + 135; b.proj.push({ k: 'wall', x: BOSS_X + 30, w: 24, g: mapY(140 + rand(run) * 200), gh: 140 * K + 14, vx: -190, ph: rand(run) * 6.28 });
    }
  }
  if (phase >= 1 && b.t >= b.nextB) { b.nextB = b.t + (phase === 1 ? 210 : 170); b.proj.push({ k: 'bolt', x: BOSS_X, y: mapY(40 + rand(run) * 400), warn: 55, vx: -460, len: 60 }); }
  // Move and collide (projectiles live in screen space).
  const keep = [];
  for (const p of b.proj) {
    if (p.k === 'bolt' && p.warn > 0) { p.warn--; keep.push(p); continue; }
    p.x += p.vx * TICK;
    let sd = 999;
    if (p.k === 'truth') {
      if (Math.hypot(p.x - ROCKET_X, p.y - cy(run)) < PHYS.sparkR + 4 + run.lo.magnet) {
        b.hp = Math.max(0, b.hp - 2.5); run.sparks++; run.streak++;
        run.mult = Math.min(SCORE.maxMult, 1 + Math.floor(run.streak / SCORE.streakStep)); if (run.mult > run.bestMult) run.bestMult = run.mult;
        const pts = SCORE.gold * run.mult; run.score += pts; run.goldSparks++;
        ev(run, { k: 'spark', x: p.x, y: p.y, pts, mult: run.mult, gold: true, truth: true }); continue;
      }
      if (p.x < ROCKET_X - 24 && !p.missed) { p.missed = true; missSpark(run, {}); }
    } else if (p.k === 'bolt') sd = rectDist(ROCKET_X, cy(run), p.x, p.y - 5, p.x + p.len, p.y + 5, hr);
    else if (p.k === 'orb') sd = Math.hypot(p.x - ROCKET_X, p.y - cy(run)) - p.r - hr;
    else if (p.k === 'wall') { const g = p.g + 60 * K * Math.sin(b.t / 60 * 1.4 + p.ph);
      sd = Math.min(rectDist(ROCKET_X, cy(run), p.x, -50, p.x + p.w, g - p.gh / 2, hr), rectDist(ROCKET_X, cy(run), p.x, g + p.gh / 2, p.x + p.w, H + 50, hr)); p.cg = g; }
    if (sd < 0) { hit(run); if (run.done) return; }
    if (p.x > -80) keep.push(p);
  }
  b.proj = keep;
  if (b.hp <= 0) finish(run, true);
}
function cy(run) { return run.y; }

// Bosses for Worlds 2 to 8. Same shell as the Mill (Truth Sparks, slow health drain, three phases by health),
// with each boss's own attack mix from levels.js BOSSES. Projectiles live in screen space.
function fire(run, b, a) {
  const R = () => rand(run), y0 = b.y;
  switch (a) {
    case 'aim': b.proj.push({ k: 'shot', x: BOSS_X - 20, y: Math.max(TOP + 16, Math.min(BOT - 16, run.y)), vx: -240, vy: 0, r: 10 }); break;
    case 'fan': for (const vy of [-95, 0, 95]) b.proj.push({ k: 'shot', x: BOSS_X - 20, y: y0, vx: -200, vy, r: 10 }); break;
    case 'rain': b.proj.push({ k: 'shot', x: 140 + R() * 200, y: TOP + 4, vx: -70, vy: 160, r: 10 }); break;
    case 'lob': b.proj.push({ k: 'shot', x: BOSS_X - 20, y: y0, vx: -150 - R() * 80, vy: -200 - R() * 110, g: 380, r: 10 }); break;
    case 'sine': b.proj.push({ k: 'shot', x: BOSS_X - 20, y: y0, vx: -170, vy: 0, r: 11, sy: y0, amp: 50 * K + R() * 30 * K, f: 3.2, t0: b.t }); break;
    case 'wall': b.proj.push({ k: 'wall', x: BOSS_X + 30, w: 24, g: mapY(140 + R() * 200), gh: 150 * K + 14, vx: -180, ph: R() * 6.28 }); break;
    case 'bolt': b.proj.push({ k: 'bolt', x: BOSS_X, y: mapY(40 + R() * 400), warn: 55, vx: -420, len: 56 }); break;
    case 'field': { const y = mapY(60 + R() * 360); b.proj.push({ k: 'field', x: BOSS_X, y, s: 64, warn: 50, vx: -160 }); break; }
    case 'mirror': b.proj.push({ k: 'shot', x: BOSS_X - 20, y: Math.max(TOP + 16, Math.min(BOT - 16, 2 * MID - run.y)), vx: -230, vy: 0, r: 10 }); break;
    case 'line': { const g = 120 + R() * 240, gh = 130; for (let y = 30; y <= 450; y += 46) if (Math.abs(y - g) > gh / 2) b.proj.push({ k: 'shot', x: BOSS_X + 20, y: mapY(y), vx: -170, vy: 0, r: 9 }); break; }
    case 'school': for (const vy of [-150, -75, 0, 75, 150]) b.proj.push({ k: 'shot', x: BOSS_X - 20, y: y0, vx: -180, vy: vy * K, r: 9 }); break;
    case 'spiral': { b.sa = (b.sa || 0) + 0.7; for (const o of [0, Math.PI]) { const a = Math.sin(b.sa + o) * 0.9; b.proj.push({ k: 'shot', x: BOSS_X - 20, y: y0, vx: -200 * Math.cos(a), vy: 200 * Math.sin(a), r: 9 }); } break; }
    case 'flipg': b.flipFrom = b.t + 50; b.flipTo = b.t + 50 + 150; ev(run, { k: 'flipWarn' }); break;
    case 'squeeze': b.proj.push({ k: 'squeeze', x: 0, warn: 50, life: 110, h: 0, vx: 0 }); break;
    case 'quake': b.proj.push({ k: 'quake', x: W + 40, side: R() < 0.5 ? 0 : 1, vx: -150, t0: b.t, rmax: 150 }); break;
    case 'train': b.proj.push({ k: 'train', x: W + 10, y: mapY(70 + R() * 340), warn: 60, cars: R() < 0.35 ? 2 : 1, vx: -510 }); break;
    case 'bar': b.proj.push({ k: 'bar', x: BOSS_X + 40, y: MID + (R() - 0.5) * 100 * K, len: 32, w: (R() < 0.5 ? -1 : 1) * 1.25, a: R() * 6.28, vx: -200 }); break;
  }
}
function stepBossW(run, t) {
  const b = run.boss, cfg = run.level.boss, hr = PHYS.rocketR - PHYS.hitPad;
  if (!b.active) { if (run.tick >= cfg.introTicks) { b.active = true; b.next = {}; ev(run, { k: 'bossIn' }); } else return; }
  b.t++;
  b.y = MID + 130 * K * Math.sin(b.t / 60 * cfg.move);
  b.hp = Math.max(0, b.hp - 0.8 / 60);
  const phase = b.hp > 0.66 * b.maxHp ? 0 : b.hp > 0.33 * b.maxHp ? 1 : 2;
  if (phase !== b.phase) { b.phase = phase; b.next = {}; ev(run, { k: 'phase', phase }); }
  if (b.t >= b.nextT) { b.nextT = b.t + 90; b.proj.push({ k: 'truth', x: 390, y: mapY(60 + rand(run) * 360), vx: -190 }); }
  b.pull = 0;
  for (const [a, every] of cfg.phases[phase]) {
    if (a === 'pull') { b.pull = 1; continue; }
    if (b.next[a] === undefined) b.next[a] = b.t + 60;
    if (b.t >= b.next[a]) { b.next[a] = b.t + every; fire(run, b, a); }
  }
  // Clickbait Colossus pulls the rocket toward its own height (a slow tug you fly against).
  if (b.pull) { const dy = b.y - run.y; run.vy += Math.sign(dy) * Math.min(1, Math.abs(dy) / 60) * 420 * K * TICK; }
  const keep = [];
  for (const p of b.proj) {
    if ((p.k === 'bolt' || p.k === 'field' || p.k === 'train' || p.k === 'squeeze') && p.warn > 0) { p.warn--; keep.push(p); continue; }
    p.x += p.vx * TICK;
    let sd = 999;
    if (p.k === 'truth') {
      if (Math.hypot(p.x - ROCKET_X, p.y - run.y) < PHYS.sparkR + 4 + run.lo.magnet) {
        b.hp = Math.max(0, b.hp - 2.5); run.sparks++; run.streak++;
        run.mult = Math.min(SCORE.maxMult, 1 + Math.floor(run.streak / SCORE.streakStep)); if (run.mult > run.bestMult) run.bestMult = run.mult;
        const pts = SCORE.gold * run.mult; run.score += pts; run.goldSparks++;
        ev(run, { k: 'spark', x: p.x, y: p.y, pts, mult: run.mult, gold: true, truth: true }); continue;
      }
      if (p.x < ROCKET_X - 24 && !p.missed) { p.missed = true; missSpark(run, {}); }
    } else if (p.k === 'shot') {
      if (p.g) p.vy += p.g * TICK;
      if (p.amp) p.y = p.sy + p.amp * Math.sin((b.t - p.t0) / 60 * p.f); else p.y += p.vy * TICK;
      sd = Math.hypot(p.x - ROCKET_X, p.y - run.y) - p.r - hr;
      if (p.y > BOT + 30 || p.y < TOP - 60) p.x = -999;
    } else if (p.k === 'bolt') sd = rectDist(ROCKET_X, run.y, p.x, p.y - 5, p.x + p.len, p.y + 5, hr);
    else if (p.k === 'field') { const h = p.s / 2 - 4; sd = rectDist(ROCKET_X, run.y, p.x + 4, p.y - h, p.x + p.s - 4, p.y + h, hr); }
    else if (p.k === 'squeeze') { p.life--; p.h = Math.min(78 * K, p.h + 6 * K); if (p.life <= 0) p.x = -999;
      else sd = Math.min(run.y - hr - (TOP + p.h), BOT - p.h - (run.y + hr)); }
    else if (p.k === 'quake') { const r = 16 + ((b.t - p.t0) % 60) / 60 * (p.rmax - 16); p.r = r; sd = Math.abs(Math.hypot(p.x - ROCKET_X, (p.side ? BOT : TOP) - run.y) - r) - 4 - hr; if (p.x < -170) p.x = -999; }
    else if (p.k === 'train') { sd = rectDist(ROCKET_X, run.y, p.x + 4, p.y - 19, p.x + p.cars * 160 - 4, p.y + 19, hr); if (p.x + p.cars * 160 > -80) { keep.push(p); if (sd < 0) { hit(run); if (run.done) return; } continue; } }
    else if (p.k === 'bar') { p.a += p.w * TICK; const c = Math.cos(p.a) * p.len, s2 = Math.sin(p.a) * p.len; sd = segDist(ROCKET_X, run.y, p.x - c, p.y - s2, p.x + c, p.y + s2) - 7 - hr; }
    else if (p.k === 'wall') { const g = p.g + 60 * K * Math.sin(b.t / 60 * 1.4 + p.ph);
      sd = Math.min(rectDist(ROCKET_X, run.y, p.x, -50, p.x + p.w, g - p.gh / 2, hr), rectDist(ROCKET_X, run.y, p.x, g + p.gh / 2, p.x + p.w, H + 50, hr)); p.cg = g; }
    if (sd < 0) { hit(run); if (run.done) return; }
    if (p.x > -80) keep.push(p);
  }
  b.proj = keep;
  if (b.hp <= 0) finish(run, true);
}

export function stars(run) {
  if (!run.cleared) return 0;
  if (run.level.boss) return run.hits === 0 ? 3 : run.hits <= 1 ? 2 : 1;
  const total = run.level.sparkCount || 1;
  const ratio = run.sparks / total;
  if (ratio >= 0.9 && run.hits === 0) return 3;
  if (ratio >= 0.7) return 2;
  return 1;
}

// Replays an action log (ticks where input flipped) and returns the finished run.
export function replay(level, loadout, log, maxTicks) {
  const run = createRun(level, loadout, { noEvents: true, noLog: false });
  let li = 0, input = false; const lim = maxTicks || 60 * 60 * 30;
  while (!run.done && run.tick < lim) {
    while (li < log.length && log[li] === run.tick) { input = !input; li++; }
    step(run, input);
  }
  return run;
}
