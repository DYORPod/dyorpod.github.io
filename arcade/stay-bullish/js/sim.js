// Deterministic simulation. No DOM. Fixed step of 1/60 s, one input bit per tick.
import { nextRand } from './rng.js';
import { W, H, ROCKET_X, endlessChunk, TOP, BOT, MID, K, mapY } from './levels.js';

export const TICK = 1 / 60;
// Vertical physics scale with the flight band (K) so every pattern keeps its original feel.
export const PHYS = { gravity: 1150 * K, thrust: 2600 * K, vUp: 430 * K, vDown: 480 * K, rocketR: 9, sparkR: 15, near: 14, invTicks: 72 };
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
    collected: new Uint8Array(n), passed: new Uint8Array(n), open: new Uint8Array(64), popT: new Int32Array(n), spdMul: 1, minD: new Float32Array(n).fill(999), botY: new Float32Array(n),
    chainGot: new Int16Array(64), chainMiss: new Uint8Array(64),
    cursor: 0, done: false, dead: false, cleared: false,
    events: opts && opts.noEvents ? null : [], log: opts && opts.noLog ? null : [],
    speed: level.speed, boss: null, chainTop: -1, rs: (level.seed ^ 0x9E3779B9) >>> 0,
  };
  if (level.endless) { run.gseed = level.seed; run.genX = 420; run.genGap = 240; }
  for (let i = 0; i < run.items.length; i++) if (run.items[i].t === 'bot') run.botY[i] = run.items[i].y;
  if (level.boss) run.boss = { hp: level.boss.hp, maxHp: level.boss.hp, phase: 0, t: 0, active: false, y: MID, proj: [], nextA: 90, nextB: 160, nextT: 40, phaseTicks: 0 };
  return run;
}

export function cloneRun(r) {
  const c = Object.assign({}, r);
  c.collected = r.collected.slice(); c.passed = r.passed.slice(); c.minD = r.minD.slice(); c.botY = r.botY.slice();
  c.chainGot = r.chainGot.slice(); c.chainMiss = r.chainMiss.slice(); c.open = r.open.slice(); c.popT = r.popT.slice();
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
  if (input !== run.thrust) { run.thrust = input; if (run.log) run.log.push(run.tick); }
  run.tick++;
  const t = run.tick * TICK;
  const lo = run.lo, rr = PHYS.rocketR;
  if (run.level.endless) {
    run.speed = run.level.speed + Math.min(130, run.d / 150);
    while (run.genX < run.d + W + 500) { const add = endlessChunk(run); for (const it of add) { if (run.items.length >= CAP) break; if (it.t === 'bot') run.botY[run.items.length] = it.y; if (it.chain !== undefined && it.chain > run.chainTop) { run.chainTop = it.chain; run.chainGot[it.chain & 63] = 0; run.chainMiss[it.chain & 63] = 0; } run.items.push(it); } }
  }
  // Physics
  let acc = PHYS.gravity, spdMul = 1, lift = false;
  if (input) acc -= PHYS.thrust;
  const rx = run.d + ROCKET_X;
  const items = run.items;
  while (run.cursor < items.length && items[run.cursor].x1 < run.d - 60) run.cursor++;
  for (let i = run.cursor; i < items.length; i++) {
    const it = items[i]; if (it.x0 > run.d + W + 120) break;
    if (it.t === 'wind' && rx >= it.x && rx <= it.x + it.w) acc += it.f;
    else if (it.t === 'zone' && rx >= it.x && rx <= it.x + it.w) spdMul = it.m;
    else if (it.t === 'bubble' && Math.hypot(it.x - rx, bubbleY(it, run.tick * TICK) - run.y) < it.r + PHYS.rocketR) { acc -= PHYS.gravity * 2.1; lift = true; }
  }
  if (lift && !run.lifting) ev(run, { k: 'lift', y: run.y }); run.lifting = lift; run.spdMul = spdMul;
  const vUp = PHYS.vUp * (1 + lo.vUpBoost);
  run.vy = Math.max(-vUp, Math.min(PHYS.vDown, run.vy + acc * TICK));
  run.y += run.vy * TICK;
  if (run.y < TOP + rr + 2) { run.y = TOP + rr + 2; if (run.vy <= 0) { run.vy = PHYS.vUp * GROUND.bounce * 0.6; if (run.inv <= 0) { run.edgeHits++; ev(run, { k: 'edge', top: 1, x: ROCKET_X, y: run.y }); } hit(run); } }
  if (run.y > BOT - rr - 2) { run.y = BOT - rr - 2; if (run.vy >= 0) { run.vy = -PHYS.vUp * GROUND.bounce; if (run.inv <= 0) { run.edgeHits++; ev(run, { k: 'edge', top: 0, x: ROCKET_X, y: run.y }); } hit(run); } }
  run.d += run.speed * spdMul * TICK;
  const cy = run.y, rx2 = run.d + ROCKET_X;
  const nearW = PHYS.near + lo.near;
  // Items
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
      case 'cloud': case 'orb': { const hy = hazardY(it, t); sd = Math.hypot(it.x - rx2, hy - cy) - it.r * (it.t === 'cloud' ? 0.78 : 0.85) - rr; break; }
      case 'tape': { const g = hazardY(it, t); const top = g - it.gapH / 2, bot = g + it.gapH / 2;
        sd = Math.min(rectDist(rx2, cy, it.x, -50, it.x + it.w, top, rr), rectDist(rx2, cy, it.x, bot, it.x + it.w, H + 50, rr)); break; }
      case 'spike': { const h = spikeH(it, t) - 5; sd = it.side === 0 ? rectDist(rx2, cy, it.x + 4, -50, it.x + it.w - 4, TOP + h, rr) : rectDist(rx2, cy, it.x + 4, BOT - h, it.x + it.w - 4, H + 50, rr); break; }
      case 'wall': sd = rectDist(rx2, cy, it.x, it.y, it.x + it.w, it.y + it.h, rr); break;
      case 'static': { if (staticState(it, t) < 2) { sd = 999; break; } const h = it.s / 2 - 4; sd = rectDist(rx2, cy, it.x + 4, it.y - h, it.x + it.s - 4, it.y + h, rr); break; }
      case 'door': { if (run.open[it.g & 63]) continue; sd = rectDist(rx2, cy, it.x, -50, it.x + it.w, H + 50, rr); break; }
      case 'spin': { const a = spinAngle(it, t), c = Math.cos(a) * it.len, s2 = Math.sin(a) * it.len; sd = segDist(rx2, cy, it.x - c, it.y - s2, it.x + c, it.y + s2) - 7 - rr; break; }
      case 'popup': {
        if (!run.popT[i]) { if (it.x - rx2 < it.lead) { run.popT[i] = run.tick; run.botY[i] = Math.max(TOP + 30, Math.min(BOT - 30, cy)); ev(run, { k: 'popIn' }); } sd = 999; break; }
        if (!popupLive(run, i)) { sd = 999; break; }
        sd = rectDist(rx2, cy, it.x + 2, run.botY[i] - it.h / 2 + 2, it.x + it.w - 2, run.botY[i] + it.h / 2 - 2, rr); break;
      }
      case 'vent': { if (ventState(it, t) < 2) { sd = 999; break; } sd = it.side === 1 ? rectDist(rx2, cy, it.x + 2, BOT - it.h, it.x + it.w - 2, H + 50, rr) : rectDist(rx2, cy, it.x + 2, -50, it.x + it.w - 2, TOP + it.h, rr); break; }
      case 'bot': {
        const ahead = it.x - rx2;
        if (ahead < 230 && ahead > -6) { const dy = cy - run.botY[i]; const mv = it.speed * TICK; run.botY[i] += Math.max(-mv, Math.min(mv, dy)); }
        sd = Math.hypot(it.x - rx2, run.botY[i] - cy) - it.r - rr; break;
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
  const b = run.boss; const rr = PHYS.rocketR;
  if (!b.active) { if (run.tick >= run.level.boss.introTicks) { b.active = true; ev(run, { k: 'bossIn' }); } else return; }
  b.t++;
  b.y = MID + 130 * K * Math.sin(b.t / 60 * 0.7);
  b.hp = Math.max(0, b.hp - 0.8 / 60);
  const phase = b.hp > 66 ? 0 : b.hp > 33 ? 1 : 2;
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
    } else if (p.k === 'bolt') sd = rectDist(ROCKET_X, cy(run), p.x, p.y - 5, p.x + p.len, p.y + 5, rr);
    else if (p.k === 'orb') sd = Math.hypot(p.x - ROCKET_X, p.y - cy(run)) - p.r - rr;
    else if (p.k === 'wall') { const g = p.g + 60 * K * Math.sin(b.t / 60 * 1.4 + p.ph);
      sd = Math.min(rectDist(ROCKET_X, cy(run), p.x, -50, p.x + p.w, g - p.gh / 2, rr), rectDist(ROCKET_X, cy(run), p.x, g + p.gh / 2, p.x + p.w, H + 50, rr)); p.cg = g; }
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
    case 'bar': b.proj.push({ k: 'bar', x: BOSS_X + 40, y: MID + (R() - 0.5) * 120 * K, len: 56, w: (R() < 0.5 ? -1 : 1) * 2.2, a: R() * 6.28, vx: -150 }); break;
  }
}
function stepBossW(run, t) {
  const b = run.boss, cfg = run.level.boss, rr = PHYS.rocketR;
  if (!b.active) { if (run.tick >= cfg.introTicks) { b.active = true; b.next = {}; ev(run, { k: 'bossIn' }); } else return; }
  b.t++;
  b.y = MID + 130 * K * Math.sin(b.t / 60 * cfg.move);
  b.hp = Math.max(0, b.hp - 0.8 / 60);
  const phase = b.hp > 66 ? 0 : b.hp > 33 ? 1 : 2;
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
    if ((p.k === 'bolt' || p.k === 'field') && p.warn > 0) { p.warn--; keep.push(p); continue; }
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
      sd = Math.hypot(p.x - ROCKET_X, p.y - run.y) - p.r - rr;
      if (p.y > BOT + 30 || p.y < TOP - 60) p.x = -999;
    } else if (p.k === 'bolt') sd = rectDist(ROCKET_X, run.y, p.x, p.y - 5, p.x + p.len, p.y + 5, rr);
    else if (p.k === 'field') { const h = p.s / 2 - 4; sd = rectDist(ROCKET_X, run.y, p.x + 4, p.y - h, p.x + p.s - 4, p.y + h, rr); }
    else if (p.k === 'bar') { p.a += p.w * TICK; const c = Math.cos(p.a) * p.len, s2 = Math.sin(p.a) * p.len; sd = segDist(ROCKET_X, run.y, p.x - c, p.y - s2, p.x + c, p.y + s2) - 7 - rr; }
    else if (p.k === 'wall') { const g = p.g + 60 * K * Math.sin(b.t / 60 * 1.4 + p.ph);
      sd = Math.min(rectDist(ROCKET_X, run.y, p.x, -50, p.x + p.w, g - p.gh / 2, rr), rectDist(ROCKET_X, run.y, p.x, g + p.gh / 2, p.x + p.w, H + 50, rr)); p.cg = g; }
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
