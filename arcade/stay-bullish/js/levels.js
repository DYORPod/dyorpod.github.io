// Level library: pattern builders, World 1 layouts, Daily and Endless generators.
import { makeRng, hashString } from './rng.js';

export const W = 360, H = 480, ROCKET_X = 96;
// Flight band from Reel's Launchpad Skies manifest: ceiling under the HUD at y 52, solid ground line at y 396.
// Patterns are authored on a 0 to 480 grid and mapped into the band here, so art and hitboxes line up.
export const TOP = 52, BOT = 396, MID = (TOP + BOT) / 2, K = (BOT - TOP) / H;
export const mapY = (v) => TOP + v * K;

function mapItem(it) {
  if (it._m) return; it._m = 1;
  switch (it.t) {
    case 'spark': case 'bot': it.y = mapY(it.y); if (it.speed) it.speed *= K; break;
    case 'cloud': it.y = mapY(it.y); it.amp *= K; break;
    case 'orb': it.yMin = mapY(it.yMin); it.yMax = mapY(it.yMax); break;
    case 'tape': it.gapY = mapY(it.gapY); it.gapH = it.gapH * K + 14; it.amp *= K; break;
    case 'spike': it.h0 *= K; it.amp *= K; break;
    case 'wall': it.y = mapY(it.y); it.h = Math.max(18, it.h * K); break;
    case 'wind': it.f *= K; break;
    // Worlds 2 to 8. Sizes of these kinds are authored in band units to match Reel's sprites 1:1; only centers are mapped.
    case 'static': case 'spin': it.y = mapY(it.y); break;
    case 'popup': it.y = mapY(it.y); break;
    // Worlds 9 to 16.
    case 'ghost': it.ax = mapY(it.ax); break;
    case 'tunnel': it.g0 = mapY(it.g0); it.g1 = mapY(it.g1); it.h0 = it.h0 * K + 14; it.h1 = it.h1 * K + 14; break;
    case 'school': case 'jelly': case 'lurker': case 'well': case 'train': it.y = mapY(it.y); if (it.speed) it.speed *= K; break;
    // Worlds 17 to 25.
    case 'env': it.y = mapY(it.y); it.vy *= K; break;
    case 'mine': case 'relay': case 'tring': case 'block': case 'sling': it.y = mapY(it.y); break;
    case 'grid': it.y = mapY(it.y); it.h *= K; break;
    case 'mgate': it.gy = mapY(it.gy); it.gh = it.gh * K + 14; break;
  }
  if (it.t === 'spark' && it.dy) it.dy *= K;
}

function finalize(items) {
  for (const it of items) {
    mapItem(it);
    switch (it.t) {
      case 'spark': it.x0 = it.x - 16; it.x1 = it.x + 16; break;
      case 'cloud': case 'orb': case 'bot': it.x0 = it.x - it.r - 4; it.x1 = it.x + it.r + 4; break;
      case 'spin': it.x0 = it.x - it.len - 10; it.x1 = it.x + it.len + 10; break;
      case 'bubble': it.x0 = it.x - it.r - 6; it.x1 = it.x + it.r + 6; break;
      case 'static': it.x0 = it.x; it.x1 = it.x + it.s; break;
      case 'ghost': it.x0 = it.x - 36; it.x1 = it.x + 36; break;
      case 'school': it.x0 = it.x - 20; it.x1 = it.x + 80; break;
      case 'jelly': case 'lurker': it.x0 = it.x - 22; it.x1 = it.x + 22; break;
      case 'well': it.x0 = it.x - 150; it.x1 = it.x + 150; break;
      case 'shock': it.x0 = it.x - it.rmax - 12; it.x1 = it.x + it.rmax + 12; break;
      case 'train': it.x0 = it.x; it.x1 = it.x + 1400; break;
      case 'env': it.x0 = it.x - 420; it.x1 = it.x + 16; break;
      case 'mine': it.x0 = it.x - 16; it.x1 = it.x + 16; break;
      case 'sling': case 'tring': it.x0 = it.x - 50; it.x1 = it.x + 50; break;
      case 'block': it.x0 = it.x - 32; it.x1 = it.x + 32; break;
      case 'relay': it.x0 = it.x - 24; it.x1 = it.x + 24; break;
      default: it.x0 = it.x; it.x1 = it.x + (it.w || 0);
    }
  }
  items.sort((a, b) => a.x0 - b.x0);
  return items;
}

// Builder with a moving cursor x. All shapes are in world units.
function builder(seed) {
  const R = makeRng(seed);
  const b = { R, items: [], x: 420, chain: 0, chainSizes: [], lastGap: 240 };
  b.add = (it) => { b.items.push(it); return it; };
  b.gap = (px) => { b.x += px; };
  b.spark = (x, y, extra) => b.add(Object.assign({ t: 'spark', x, y }, extra || {}));
  b.sparkArc = (x, yc, n, sp, amp, extra) => { for (let i = 0; i < n; i++) b.spark(x + i * sp, yc + amp * Math.sin((i / Math.max(1, n - 1)) * Math.PI), extra); return x + (n - 1) * sp; };
  b.sparkLine = (x, y, n, sp, dy) => { for (let i = 0; i < n; i++) b.spark(x + i * sp, y + i * (dy || 0)); return x + (n - 1) * sp; };
  b.chainWave = (x, yc, n, sp, amp) => { const c = b.chain++; b.chainSizes[c] = n; for (let i = 0; i < n; i++) b.spark(x + i * sp, yc + amp * Math.sin(i * 0.9), { chain: c }); return x + (n - 1) * sp; };
  b.cloud = (x, y, r, amp, per, ph) => b.add({ t: 'cloud', x, y, r, amp, per, ph });
  // Every other barrier uses Reel's launch gantry art (wider, 26 unit hitbox); the rest use red tape.
  b.tape = (x, gapY, gapH, amp, per, ph) => { const g = (b.nTape = (b.nTape || 0) + 1) % 2 === 0; return b.add({ t: 'tape', style: g ? 'gantry' : 'tape', x, w: g ? 26 : 22, gapY, gapH, amp: amp || 0, per: per || 3, ph: ph || 0 }); };
  b.wind = (x, w, f) => b.add({ t: 'wind', x, w, f });
  b.spike = (x, w, side, h0, amp, per, ph) => b.add({ t: 'spike', x, w, side, h0, amp, per, ph });
  b.orb = (x, yMin, yMax, per, ph, r) => b.add({ t: 'orb', x, r: r || 13, yMin, yMax, per, ph });
  b.wall = (x, w, y, h) => b.add({ t: 'wall', x, w, y, h });
  b.fog = (x, w) => b.add({ t: 'fog', x, w });
  b.bot = (x, y, speed) => b.add({ t: 'bot', x, y, r: 10, speed });
  b.hint = (x, text) => b.add({ t: 'hint', x, w: 0, text });
  // Worlds 2 to 8 (Reel keys: static, door and key, spinbar, popup and lure, bubble, vent, surge and slow).
  b.static = (x, y, per, ph) => b.add({ t: 'static', x, y, s: 64, per, ph });
  b.key = (x, y, g) => b.spark(x, y, { key: g });
  b.door = (x, g) => b.add({ t: 'door', x, w: 32, g });
  b.spin = (x, y, w, ph) => b.add({ t: 'spin', x, y, len: 74, w, ph });
  b.popup = (x, y, lead) => b.add({ t: 'popup', x, w: 44, h: 36, y, lead: lead || 230 });
  b.lure = (x, y, dy) => b.spark(x, y, { lure: 1, dy });
  b.bubble = (x, per, ph) => b.add({ t: 'bubble', x, r: 22, per, ph });
  b.vent = (x, side, h, per, ph) => b.add({ t: 'vent', x, w: 24, side, h, per, ph });
  b.zone = (x, w, kind) => b.add({ t: 'zone', x, w, kind, m: kind === 'surge' ? 1.45 : 0.62 });
  b.nKey = 0;
  // Worlds 9 to 16 (Reel keys: ghost, flip, tunnel, school and jelly, darkness and lurker, gravity_well, shockwave, train).
  b.ghost = (x, ax) => b.add({ t: 'ghost', x, ax });
  b.flip = (x, w) => b.add({ t: 'flip', x, w });
  b.tunnel = (x, n, g0, g1, h0, h1) => b.add({ t: 'tunnel', x, w: 64 * n, n, g0, g1, h0, h1 });
  b.school = (x, y) => b.add({ t: 'school', x, y });
  b.jelly = (x, y) => b.add({ t: 'jelly', x, y });
  b.dark = (x, w) => b.add({ t: 'dark', x, w });
  b.lurker = (x, y, speed) => b.add({ t: 'lurker', x, y, speed: speed || 40 });
  b.well = (x, y, n, w, ph) => b.add({ t: 'well', x, y, n, w, ph });
  b.shock = (x, side, per, ph, rmax) => b.add({ t: 'shock', x, side, per, ph, rmax });
  b.train = (x, y, cars) => b.add({ t: 'train', x, y, cars: cars || 1 });
  // Worlds 17 to 25 (Reel keys: bullets and popup mine, gate and switch, slippery ice, crusher, lightning grid, slingshot, relay gates, timing ring and low gravity, remix).
  b.env = (x, y, vy) => b.add({ t: 'env', x, y, vy: vy || 0 });
  b.mine = (x, y) => b.add({ t: 'mine', x, y });
  b.mgate = (x, g, gy, gh) => b.add({ t: 'mgate', x, w: 40, g, gy, gh });
  b.sw = (x, y, g) => b.spark(x, y, { key: g, sw: 1 });
  b.ice = (x, w) => b.add({ t: 'ice', x, w });
  b.crush = (x, side, h, per, ph) => b.add({ t: 'crush', x, w: 40, side, h, per, ph });
  b.grid = (x, y, h, per, ph) => b.add({ t: 'grid', x, w: 48, y, h, per, ph });
  b.sling = (x, y) => b.add({ t: 'sling', x, y });
  b.relay = (x, y, grp, ord) => b.add({ t: 'relay', x, y, grp, ord });
  b.tring = (x, y, per, ph) => b.add({ t: 'tring', x, y, per, ph });
  b.block = (x, y) => b.add({ t: 'block', x, y });
  b.nGrp = 0;
  // Next gap center that stays reachable from the last one.
  b.nextGap = (maxMove, lo, hi) => { const g = Math.max(lo, Math.min(hi, b.lastGap + R.range(-maxMove, maxMove))); b.lastGap = g; return g; };
  return b;
}

// Reusable patterns, scaled by difficulty d in 0 to 1.
export const PATTERNS = {
  sparks(b, d) { const n = b.R.int(5, 7); const yc = b.R.range(110, 370); b.sparkArc(b.x, yc, n, 34, b.R.pick([-50, 50, 0])); b.gap(n * 34 + 140); },
  cloud(b, d) {
    const n = 1 + (d > 0.4 ? 1 : 0) + (d > 0.75 ? 1 : 0);
    for (let i = 0; i < n; i++) b.cloud(b.x + i * 120, b.R.range(90, 390), b.R.range(24, 32), b.R.range(20, 40 + 40 * d), b.R.range(3.2, 5), b.R.next());
    b.sparkLine(b.x + 60, b.R.range(120, 360), 3, 34, 0);
    b.gap(n * 120 + 170);
  },
  tape(b, d) {
    const gapH = 187 - 40 * d; const g = b.nextGap(140, 120, 360);
    b.tape(b.x, g, gapH, d > 0.6 ? 20 : 0, 3.4, b.R.next());
    b.sparkLine(b.x - 30, g, 3, 40, 0);
    b.gap(320 - 60 * d);
  },
  wind(b, d) {
    const w = 260; b.wind(b.x, w, 520 + 280 * d);
    b.sparkArc(b.x + 30, b.R.range(160, 300), 6, 40, -40);
    b.gap(w + 150);
  },
  spikes(b, d) {
    const w = b.R.range(200, 300);
    b.spike(b.x, w, 0, 40 + 30 * d, 30 + 20 * d, 2.2, b.R.next());
    b.spike(b.x + 40, w, 1, 40 + 30 * d, 30 + 20 * d, 2.6, b.R.next());
    b.sparkLine(b.x + 20, 240, Math.floor(w / 45), 45, 0);
    b.gap(w + 170);
  },
  orbs(b, d) {
    const n = 2 + (d > 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) b.orb(b.x + i * 150, 30, 450, b.R.range(2.6, 3.6), b.R.next());
    b.chainWave(b.x + 60, b.R.range(170, 310), 5, 40, 30);
    b.gap(n * 150 + 160);
  },
  bots(b, d) {
    const n = 2 + Math.floor(d * 3);
    for (let i = 0; i < n; i++) b.bot(b.x + i * 90, b.R.range(70, 410), 45 + 40 * d);
    b.sparkArc(b.x + 40, b.R.range(150, 330), 5, 40, 40);
    b.gap(n * 90 + 200);
  },
  // World 2: static fields blink off, warn, on. Fields in a column run on staggered beats.
  static(b, d) {
    const n = 2 + (d > 0.45 ? 1 : 0); const per = 2.4 - 0.5 * d; const ys = b.R.pick([[110, 370, 240], [150, 330, 60], [90, 260, 420]]);
    for (let i = 0; i < n; i++) b.static(b.x + i * 30, ys[i], per, (i * 0.37 + b.R.next() * 0.1) % 1);
    b.sparkLine(b.x - 40, b.R.pick([240, 180, 300]), 4, 36, 0);
    b.gap(200 + n * 30);
  },
  staticRow(b, d) {
    const per = 2.6 - 0.5 * d; const y = b.R.range(120, 360);
    for (let i = 0; i < 4; i++) b.static(b.x + i * 110, y + (i % 2 ? 70 : -70), per, (i * 0.25) % 1);
    b.sparkArc(b.x + 20, y, 8, 50, b.R.pick([-40, 40]));
    b.gap(4 * 110 + 160);
  },
  // World 3: a key spark opens the next door. Miss the key and the door costs a shield.
  doors(b, d) {
    const g = b.nKey++ % 64; const ky = b.nextGap(120, 120, 360);
    b.key(b.x, ky, g); b.sparkLine(b.x + 40, ky, 2, 34, 0);
    b.door(b.x + 230 - 50 * d, g);
    b.sparkLine(b.x + 300 - 50 * d, b.R.range(150, 330), 3, 34, 0);
    b.gap(420 - 60 * d);
  },
  icicles(b, d) {
    const w = b.R.range(180, 260); b.spike(b.x, w, 0, 60 + 40 * d, 20 + 20 * d, 2.4, b.R.next());
    b.sparkArc(b.x + 10, 300, Math.floor(w / 45), 45, 40);
    b.gap(w + 150);
  },
  // World 4: spin bars rotate around a hub; fly past the arms.
  spin(b, d) {
    const y = b.R.range(175, 305); const w = (b.R.next() < 0.5 ? -1 : 1) * (0.72 + 0.52 * d);
    b.spin(b.x + 74, y, w, b.R.next() * 6.28);
    const up = y > 240; b.sparkArc(b.x + 10, up ? 95 : 385, 5, 34, up ? 30 : -30);
    b.gap(430 - 35 * d);
  },
  spinPair(b, d) {
    const w = 0.78 + 0.52 * d; b.spin(b.x + 74, 140, w, b.R.next() * 6.28); b.spin(b.x + 74 + 290, 340, -w, b.R.next() * 6.28);
    b.sparkLine(b.x + 40, 240, 7, 42, 0);
    b.gap(660 - 40 * d);
  },
  // World 5: pop ups appear where you are after a short telegraph; lure sparks drift toward danger.
  popups(b, d) {
    const n = 1 + (d > 0.35 ? 1 : 0) + (d > 0.7 ? 1 : 0);
    for (let i = 0; i < n; i++) b.popup(b.x + i * 170, 240, 240 - 20 * d);
    b.sparkArc(b.x + 60, b.R.range(150, 330), 4, 40, b.R.pick([-40, 40]));
    b.gap(n * 170 + 170);
  },
  lures(b, d) {
    const top = b.R.next() < 0.5; const w = 300;
    b.spike(b.x, w, top ? 0 : 1, 50 + 20 * d, 10, 3, b.R.next());
    const y0 = 240, dy = top ? -(110 + 20 * d) : (110 + 20 * d);
    for (let i = 0; i < 4; i++) b.lure(b.x + 30 + i * 70, y0, dy * (0.7 + 0.1 * i));
    b.gap(w + 160);
  },
  // World 6: lift bubbles rise from the basin floor and carry the rocket up; kelp pillars and urchins hurt.
  bubbles(b, d) {
    b.bubble(b.x, 2.6, b.R.next()); b.bubble(b.x + 70, 2.6, b.R.next());
    for (let i = 0; i < 5; i++) b.spark(b.x + 130 + i * 34, 90 + i * 6, {});
    const g = b.nextGap(100, 110, 260); b.tape(b.x + 330, g, 182 - 30 * d, 0, 3, 0);
    b.gap(470 - 40 * d);
  },
  urchins(b, d) {
    const n = 2 + (d > 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) b.cloud(b.x + i * 130, b.R.range(110, 370), 16, b.R.range(20, 40), b.R.range(3, 4.5), b.R.next());
    b.bubble(b.x + 60, 2.8, b.R.next());
    b.sparkLine(b.x + 40, b.R.range(140, 340), 4, 40, 0);
    b.gap(n * 130 + 170);
  },
  // World 7: vents idle, telegraph, then erupt; only the eruption hurts.
  vents(b, d) {
    const n = 2 + (d > 0.4 ? 1 : 0); const per = 2.8 - 0.6 * d;
    for (let i = 0; i < n; i++) b.vent(b.x + i * 120, i % 2, 150 + 40 * d, per, (i * 0.33 + b.R.next() * 0.1) % 1);
    b.sparkLine(b.x + 30, 240, Math.round(n * 120 / 40), 40, 0);
    b.gap(n * 185 + 170);
  },
  ventField(b, d) {
    const per = 2.6 - 0.5 * d;
    for (let i = 0; i < 4; i++) b.vent(b.x + i * 90, 1, 120 + 50 * d, per, (i * 0.18) % 1);
    b.orb(b.x + 200, 30, 260, 3.2, b.R.next(), 12);
    b.sparkArc(b.x, 150, 8, 45, -30);
    b.gap(4 * 90 + 170);
  },
  // World 8: surge zones speed the scroll up, slow zones slow it down; neither hurts.
  surge(b, d) {
    const w = 380; b.zone(b.x, w, 'surge');
    b.sparkArc(b.x + 40, b.R.range(150, 330), 7, 46, b.R.pick([-50, 50]));
    const g = b.nextGap(110, 140, 340); b.tape(b.x + w - 30, g, 187 - 30 * d, 0, 3, 0);
    b.gap(w + 160);
  },
  slow(b, d) {
    const w = 360; b.zone(b.x, w, 'slow');
    b.spike(b.x + 30, w - 60, 0, 60 + 30 * d, 40, 1.6, b.R.next()); b.spike(b.x + 60, w - 60, 1, 60 + 30 * d, 40, 1.9, b.R.next());
    b.sparkLine(b.x + 40, 240, 7, 44, 0);
    b.gap(w + 140);
  },
  // World 9: mirror ghosts copy your height mirrored around their own line. Stay off the line as you pass.
  ghosts(b, d) {
    const n = 2 + (d > 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) { const ax = b.R.range(180, 300); b.ghost(b.x + i * 170, ax); b.sparkLine(b.x + i * 170 - 50, ax + (i % 2 ? 120 : -120), 3, 34, 0); }
    b.gap(n * 170 + 150);
  },
  ghostGate(b, d) {
    const g = b.nextGap(110, 150, 330); b.tape(b.x, g, 192 - 30 * d, 0, 3, 0); b.sparkLine(b.x - 30, g, 3, 36, 0);
    const ax = g < 240 ? g + 140 : g - 140; b.ghost(b.x + 200, ax); b.sparkArc(b.x + 160, g, 4, 40, 0);
    b.gap(380 - 30 * d);
  },
  // World 10: inside a flip zone gravity points up and holding pushes you down.
  flips(b, d) {
    const w = 300 + 60 * d; b.flip(b.x, w); const y = b.R.range(170, 310);
    b.sparkArc(b.x + 40, y, 6, (w - 80) / 5, b.R.pick([-50, 50]));
    b.orb(b.x + w + 90, 40, 440, b.R.range(2.8, 3.6), b.R.next(), 13);
    b.gap(w + 220);
  },
  flipGate(b, d) {
    const w = 380; b.flip(b.x, w); const g = b.nextGap(90, 160, 320);
    b.sparkLine(b.x + 40, g, 4, 34, 0); b.tape(b.x + 220, g, 197 - 30 * d, 0, 3, 0);
    b.gap(w + 170);
  },
  // World 11: canyon teeth line the ceiling and floor and the gap narrows as you go.
  tunnel(b, d) {
    const n = 6 + Math.round(3 * d); const g0 = b.lastGap; const g1 = b.nextGap(90, 150, 330);
    b.tunnel(b.x, n, g0, g1, 242 - 28 * d, 178 - 28 * d);
    for (let i = 0; i < n; i++) b.spark(b.x + 32 + i * 64, g0 + (g1 - g0) * (i + 0.5) / n);
    b.gap(n * 64 + 170);
  },
  tunnelZig(b, d) {
    for (let k = 0; k < 3; k++) { const g0 = b.lastGap, g1 = b.nextGap(100, 145, 335); b.tunnel(b.x, 3, g0, g1, 222 - 28 * d, 192 - 28 * d); b.spark(b.x + 96, (g0 + g1) / 2); b.gap(3 * 64 + 110); }
    b.gap(70);
  },
  // World 12: fish schools follow your height, then scatter as they reach you; router jellies bob in place.
  schools(b, d) {
    const n = 1 + (d > 0.45 ? 1 : 0);
    for (let i = 0; i < n; i++) { b.school(b.x + i * 320, b.R.range(150, 330)); b.sparkLine(b.x + i * 320 + 130, b.R.range(140, 340), 4, 34, 0); }
    b.gap(n * 320 + 150);
  },
  jellies(b, d) {
    const n = 2 + (d > 0.6 ? 1 : 0); const ys = [130, 350, 240, 170];
    for (let i = 0; i < n; i++) b.jelly(b.x + i * 185, ys[(i + b.nKey) % 4] + b.R.range(-25, 25));
    b.nKey++;
    b.sparkArc(b.x + 50, 240, n * 3, 40, b.R.pick([-70, 70]));
    b.gap(n * 120 + 150);
  },
  // World 13: darkness hides the hazards outside a light radius; lurkers drift toward you, eyes glowing.
  darkness(b, d) {
    const w = 540; b.dark(b.x - 40, w + 80);
    b.lurker(b.x + 140, b.R.range(130, 350), 22 + 12 * d); const g = b.nextGap(90, 150, 330); b.tape(b.x + 340, g, 204 - 22 * d, 0, 3, 0);
    b.sparkLine(b.x + 295, g, 5, 34, 0);
    b.gap(w + 180);
  },
  lurkers(b, d) {
    const n = 2 + (d > 0.75 ? 1 : 0);
    for (let i = 0; i < n; i++) b.lurker(b.x + i * 190, b.R.range(100, 380), 24 + 14 * d);
    b.sparkArc(b.x + 30, b.R.range(170, 310), 5, 44, b.R.pick([-40, 40]));
    b.gap(n * 190 + 190);
  },
  // World 14: gravity wells pull you toward the core; only the core and its orbiting shards hurt.
  wells(b, d) {
    const y = b.R.range(170, 310); const n = 2 + (d > 0.55 ? 1 : 0);
    b.well(b.x + 150, y, n, (b.R.next() < 0.5 ? -1 : 1) * (1.2 + 0.8 * d), b.R.next() * 6.28);
    const up = y > 240; b.sparkArc(b.x + 60, up ? 100 : 380, 6, 36, up ? 20 : -20);
    b.gap(420 - 30 * d);
  },
  wellPair(b, d) {
    b.well(b.x + 120, 150, 2, 1.3 + 0.6 * d, b.R.next() * 6.28); b.well(b.x + 420, 330, 2, -(1.3 + 0.6 * d), b.R.next() * 6.28);
    b.sparkLine(b.x + 90, 330, 3, 34, 0); b.sparkLine(b.x + 390, 150, 3, 34, 0);
    b.gap(680 - 40 * d);
  },
  // World 15: speaker towers send out shockwave rings; only the thin ring line hurts.
  shocks(b, d) {
    const per = 2.6 - 0.4 * d; const rmax = 170 + 30 * d;
    b.shock(b.x + 100, 1, per, b.R.next(), rmax); b.shock(b.x + 400, 0, per, b.R.next(), rmax);
    b.sparkLine(b.x + 60, 140, 4, 34, 0); b.sparkLine(b.x + 360, 340, 4, 34, 0);
    b.gap(400 + rmax);
  },
  shockGate(b, d) {
    const per = 2.4 - 0.4 * d; const side = b.R.next() < 0.5 ? 0 : 1;
    b.shock(b.x + 80, side, per, b.R.next(), 180 + 20 * d);
    const g = b.nextGap(100, 150, 330); b.tape(b.x + 360, g, 192 - 30 * d, 0, 3, 0); b.sparkLine(b.x + 330, g, 3, 34, 0);
    b.gap(560);
  },
  // World 16: a crossing signal flashes at the right edge, then a train crosses that lane fast.
  trains(b, d) {
    const n = 2 + (d > 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) { const y = b.R.range(110, 370); b.train(b.x + i * 300, y, 1 + (d > 0.6 && i % 2 ? 1 : 0)); b.sparkLine(b.x + i * 300 + 120, y < 240 ? y + 150 : y - 150, 3, 34, 0); }
    b.gap(n * 300 + 200);
  },
  trainGate(b, d) {
    const g = b.nextGap(100, 150, 330); b.tape(b.x, g, 192 - 30 * d, 0, 3, 0); b.sparkLine(b.x - 30, g, 3, 36, 0);
    b.train(b.x + 260, g < 240 ? g + 120 : g - 120, 1);
    b.gap(560);
  },
  // World 17: spam envelopes fly in fans and lines once you get close; popup mines blink but always hurt.
  spamFan(b, d) {
    const y = b.R.range(150, 330); const n = 4 + (d > 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) b.env(b.x + 120, y, (i - (n - 1) / 2) * (70 + 30 * d));
    b.mine(b.x + 300, y < 240 ? y + 140 : y - 140); b.sparkLine(b.x + 20, y < 240 ? 400 : 80, 4, 34, 0);
    b.gap(460 - 30 * d);
  },
  spamLine(b, d) {
    const g = b.nextGap(110, 130, 350); const gh = 150 - 30 * d;
    for (let y = 40; y <= 440; y += 44) if (Math.abs(y - g) > gh / 2) b.env(b.x + 100, y, 0);
    b.sparkLine(b.x + 60, g, 3, 34, 0); b.mine(b.x + 330, b.R.range(110, 370));
    b.gap(470 - 30 * d);
  },
  // World 18: grab the switch to slide the next maze gate open, then thread its gap.
  mazeGates(b, d) {
    const g = b.nKey++ % 64; const gy = b.nextGap(110, 140, 340); const sy = Math.max(120, Math.min(360, gy + b.R.range(-70, 70)));
    b.sw(b.x, sy, g); b.sparkLine(b.x + 40, sy, 2, 34, 0);
    b.mgate(b.x + 260 - 40 * d, g, gy, 190 - 35 * d); b.sparkLine(b.x + 230 - 40 * d, gy, 3, 34, 0);
    b.gap(460 - 50 * d);
  },
  mazeRow(b, d) {
    const g = b.nKey++ % 64; const y1 = b.nextGap(90, 150, 330), y2 = b.nextGap(120, 150, 330);
    b.sw(b.x, 240, g); b.mgate(b.x + 200, g, y1, 190 - 30 * d); b.mgate(b.x + 400, g, y2, 190 - 30 * d);
    b.sparkLine(b.x + 260, (y1 + y2) / 2, 3, 40, 0);
    b.gap(560);
  },
  // World 19: ice patches keep your momentum; you change direction slowly inside.
  icePatch(b, d) {
    const w = 360 + 60 * d; b.ice(b.x, w); const y = b.R.range(170, 310);
    b.sparkArc(b.x + 40, y, 6, (w - 80) / 5, b.R.pick([-30, 30]));
    b.cloud(b.x + w / 2, y < 240 ? 380 : 100, 24, 30, 4, b.R.next());
    b.gap(w + 150);
  },
  iceGate(b, d) {
    const w = 420; b.ice(b.x, w); const g = b.nextGap(90, 160, 320);
    b.sparkLine(b.x + 40, g, 4, 34, 0); b.tape(b.x + 250, g, 202 - 30 * d, 0, 3, 0);
    b.gap(w + 150);
  },
  // World 20: crushers rest, light up (telegraph), slam and hold; cogs roll loose.
  crushers(b, d) {
    const n = 3; const per = 2.8 - 0.4 * d;
    for (let i = 0; i < n; i++) { b.crush(b.x + i * 130, i % 2, 150 + 25 * d, per, (i * 0.3 + b.R.next() * 0.1) % 1); b.spark(b.x + i * 130 + 85, 240); }
    b.gap(n * 130 + 160);
  },
  crushPair(b, d) {
    const per = 2.6 - 0.3 * d; const ph = b.R.next();
    b.crush(b.x, 0, 120 + 15 * d, per, ph); b.crush(b.x, 1, 120 + 15 * d, per, ph);
    b.orb(b.x + 220, 40, 440, b.R.range(2.6, 3.4), b.R.next(), 13);
    b.sparkArc(b.x - 30, 240, 4, 34, 0);
    b.gap(400);
  },
  // World 21: lightning grids idle, telegraph, then go live; pass while they are dark.
  grids(b, d) {
    const n = 2 + (d > 0.45 ? 1 : 0); const per = 3.2 - 0.45 * d;
    for (let i = 0; i < n; i++) b.grid(b.x + i * 140, b.R.pick([150, 330, 240]), 220, per, (i * 0.35 + b.R.next() * 0.1) % 1);
    b.sparkLine(b.x - 170, b.R.pick([200, 280]), 4, 34, 0);
    b.gap(n * 140 + 160);
  },
  gridWall(b, d) {
    const per = 3.4 - 0.45 * d; const ph = b.R.next();
    b.grid(b.x, 140, 250, per, ph); b.grid(b.x, 340, 250, per, (ph + 0.5) % 1);
    b.sparkArc(b.x + 110, 240, 5, 40, b.R.pick([-50, 50]));
    b.gap(380);
  },
  // World 22: slingshot rings float you through; only the planet core is solid. Debris drifts.
  slings(b, d) {
    const y = b.R.range(170, 310); b.sling(b.x + 80, y);
    for (let i = 0; i < 4; i++) b.spark(b.x + 10 + i * 30, y - 30);
    b.cloud(b.x + 280, b.R.range(110, 370), 22, 40, 3.6, b.R.next());
    b.gap(420 - 30 * d);
  },
  slingChain(b, d) {
    const ys = [170, 310, 200]; for (let i = 0; i < 3; i++) { b.sling(b.x + i * 190, ys[i]); b.spark(b.x + i * 190 + 20, ys[i] - 44); }
    b.cloud(b.x + 290, 240, 22, 60, 3.4, b.R.next());
    b.gap(3 * 190 + 120);
  },
  // World 23: relay gates count 1, 2, 3; fly through them in order for a chain bonus. Static clouds drift.
  relays(b, d) {
    const grp = b.nGrp++ % 64; for (let i = 0; i < 3; i++) { const y = b.R.range(130, 350); b.relay(b.x + i * 160, y, grp, i + 1); b.spark(b.x + i * 160, y); }
    b.cloud(b.x + 80, b.R.range(110, 370), 24, 40, 3.8, b.R.next()); b.cloud(b.x + 240, b.R.range(110, 370), 24, 40, 3.8, b.R.next());
    b.gap(3 * 160 + 130);
  },
  relayGate(b, d) {
    const grp = b.nGrp++ % 64; const g = b.nextGap(100, 150, 330);
    b.relay(b.x, g, grp, 1); b.tape(b.x + 150, g, 192 - 30 * d, 0, 3, 0); b.relay(b.x + 300, g, grp, 2); b.relay(b.x + 460, b.nextGap(120, 150, 330), grp, 3);
    b.sparkLine(b.x + 20, g, 3, 34, 0);
    b.gap(580);
  },
  // World 24: low gravity; archive blocks float in the lane; timing rings pay a bonus when the lit arc faces you.
  archive(b, d) {
    const n = 3 + (d > 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) b.block(b.x + i * 120, b.R.pick([130, 200, 280, 350]));
    b.sparkArc(b.x + 40, 240, n * 3, 40, b.R.pick([-60, 60]));
    b.gap(n * 120 + 140);
  },
  rings(b, d) {
    const y = b.R.range(160, 320); b.tring(b.x + 60, y, 1.6, b.R.next()); b.sparkLine(b.x, y, 2, 30, 0);
    b.block(b.x + 220, y < 240 ? y + 90 : y - 90); b.tring(b.x + 340, b.R.range(160, 320), 1.6, b.R.next());
    b.gap(500);
  },
  // World 25: a remix of everything before it.
  remixA(b, d) { PATTERNS[b.R.pick(['static', 'doors', 'spin', 'popups', 'bubbles', 'vents', 'ghosts', 'flips', 'tunnel', 'schools', 'wells', 'shocks'])](b, d); const g = b.nextGap(100, 150, 330); b.tape(b.x, g, 192 - 30 * d, 0, 3, 0); b.sparkLine(b.x - 30, g, 3, 34, 0); b.gap(260); },
  remixB(b, d) { PATTERNS[b.R.pick(['spamFan', 'mazeGates', 'icePatch', 'crushers', 'grids', 'slings', 'relays', 'trains', 'darkness', 'surge'])](b, d); },
  fog(b, d) {
    const w = 520; b.fog(b.x - 60, w + 120);
    b.cloud(b.x + 80, b.R.range(120, 360), 26, 40, 4, b.R.next());
    const g = b.nextGap(110, 140, 340); b.tape(b.x + 300, g, 177, 0, 3, 0);
    b.sparkLine(b.x + 270, g, 3, 30, 0);
    b.gap(w + 120);
  },
};

function makeLevel(id, name, speed, seconds, compose, meta) {
  const parts = id.split('.');
  const seed = hashString('stay-bullish:' + id);
  const b = builder(seed);
  let length = Math.round(speed * seconds);
  compose(b, length);
  // Trim anything placed past the finish gate area.
  b.items = finalize(b.items.filter((it) => it.x < length - 60 || it.t === 'hint'));
  // No dead air: the finish gate arrives at most 2.5 s after the last hazard or spark (Plumb playtest, Dec 16).
  const lastEnd = Math.max(0, ...b.items.filter((it) => it.t !== 'hint').map((it) => it.x1));
  if (length - lastEnd > speed * 2.5) length = Math.ceil(lastEnd + speed * 2);
  b.add({ t: 'gate', x: length + ROCKET_X, w: 32 });
  const items = finalize(b.items);
  return Object.assign({
    id, world: +parts[0], num: +parts[1], name, mode: 'campaign', speed, length, seed,
    items, sparkCount: items.filter((i) => i.t === 'spark').length,
    chainSizes: b.chainSizes, boss: null,
  }, meta || {});
}

function fill(b, end, list, dFrom, dTo, pack) {
  // Repeats the pattern list with difficulty rising from dFrom to dTo.
  // pack below 1 pulls each pattern closer, used only on worlds 10 to 25.
  const squeeze = typeof pack === 'number' && pack > 0 && pack < 1 ? pack : 1;
  let i = 0;
  while (b.x < end - 200) {
    const d = dFrom + (dTo - dFrom) * Math.min(1, b.x / end);
    const x0 = b.x;
    PATTERNS[list[i % list.length]](b, d);
    if (squeeze < 1) b.x = x0 + Math.max(80, Math.round((b.x - x0) * squeeze));
    i++;
  }
}

// Worlds 1 to 9 keep the original 190 cap. Worlds 10 to 25 climb past it.
export function campaignSpeed(w, k) {
  const base = 150 + 3 * w + 3 * (k || 0);
  if (w < 10) return Math.min(190, base);
  const late = w - 9;
  const cap = 208 + late * 4;
  const spice = 16 + late * 2;
  return Math.min(cap, base + spice);
}
export function bossSpeed(w) {
  if (w < 10) return 170;
  return Math.min(230, 180 + (w - 10) * 3);
}
export function patternPack(w) {
  if (w < 10) return 1;
  return Math.max(0.78, +(0.93 - (w - 10) * 0.008).toFixed(3));
}
export function densityBand(w, k) {
  const d0 = Math.min(0.5, 0.1 + 0.03 * (w - 2) + 0.03 * (k || 0));
  const d1 = Math.min(0.85, d0 + 0.35);
  if (w < 10) return [d0, d1];
  const bump = Math.min(0.28, 0.08 + (w - 10) * 0.012);
  return [Math.min(0.78, +(d0 + bump).toFixed(3)), Math.min(0.98, +(d1 + bump).toFixed(3))];
}

export const WORLD1 = [
  { id: '1.1', name: 'Clean Launch', isNew: 'Research Sparks', speed: 140, seconds: 40, compose(b, L) {
      b.hint(240, 'Hold to climb'); b.hint(700, 'Let go to glide'); b.hint(980, 'Ground and ceiling cost a shield'); b.hint(1250, 'Grab Research Sparks');
      let hi = true;
      while (b.x < L - 300) { b.sparkArc(b.x, hi ? 150 : 330, 6, 34, hi ? 50 : -50); b.gap(6 * 34 + 170); hi = !hi; }
    } },
  { id: '1.2', name: 'FUD Front', isNew: 'FUD storm clouds', speed: 150, seconds: 45, compose(b, L) {
      b.hint(300, 'Dodge the FUD');
      b.sparkArc(b.x, 240, 5, 34, 40); b.gap(320);
      fill(b, L, ['cloud', 'sparks', 'cloud'], 0.1, 0.6);
    } },
  { id: '1.3', name: 'Red Tape', isNew: 'Red tape barriers', speed: 155, seconds: 50, compose(b, L) {
      b.hint(300, 'Thread the gaps');
      fill(b, L, ['tape', 'tape', 'sparks', 'tape', 'cloud'], 0.0, 0.55);
    } },
  { id: '1.4', name: 'Headwind', isNew: 'Headwind currents', speed: 160, seconds: 50, compose(b, L) {
      b.hint(300, 'Headwind pushes you down');
      fill(b, L, ['wind', 'tape', 'cloud', 'wind', 'sparks', 'tape'], 0.1, 0.6);
    } },
  { id: '1.5', name: 'Noise Spikes', isNew: 'Pulsing noise spikes', speed: 165, seconds: 55, compose(b, L) {
      b.hint(300, 'Spikes pulse on a beat');
      fill(b, L, ['spikes', 'sparks', 'cloud', 'spikes', 'tape', 'wind'], 0.15, 0.7);
    } },
  { id: '1.6', name: 'Echo Chamber', isNew: 'Echo orbs and spark chains', speed: 170, seconds: 55, compose(b, L) {
      b.hint(300, 'Collect a full chain for a bonus');
      fill(b, L, ['orbs', 'tape', 'orbs', 'spikes', 'cloud'], 0.2, 0.7);
    } },
  { id: '1.7', name: 'High Road', isNew: 'Shortcut high lane', speed: 168, seconds: 50, compose(b, L) {
      b.hint(300, 'Take the high road for Gold Sparks');
      b.sparkArc(b.x, 240, 5, 34, 40); b.gap(300);
      while (b.x < L - 900) {
        const x = b.x, w = 380;
        // Upper lane: Gold Sparks. Lower lane: safe enough, but no sparks. A real choice.
        b.wall(x, w, 174, 20);
        for (let i = 0; i < 5; i++) b.spark(x + 36 + i * 76, 102, { gold: true });
        b.cloud(x + 190, 336, 18, 22, 3.8, b.R.next());
        b.gap(w + 220);
        PATTERNS[b.R.pick(['orbs', 'cloud'])](b, 0.15);
      }
    } },
  { id: '1.8', name: 'Hype Fog', isNew: 'Hype fog banks', speed: 175, seconds: 60, compose(b, L) {
      b.hint(300, 'Sparks glow through the fog');
      fill(b, L, ['fog', 'tape', 'orbs', 'fog', 'spikes', 'cloud'], 0.3, 0.75);
    } },
  { id: '1.9', name: 'Bot Swarm', isNew: 'Bots that chase you', speed: 172, seconds: 52, compose(b, L) {
      b.hint(300, 'Bots follow you. Bait them, then dodge');
      b.sparkArc(b.x, 240, 5, 34, 40); b.gap(300);
      fill(b, L, ['bots', 'sparks', 'tape', 'bots', 'orbs', 'wind', 'spikes'], 0.15, 0.50);
    } },
  { id: '1.10', name: 'The Rumor Mill', isNew: 'Boss fight', speed: 170, seconds: 0, boss: true },
];

// Phase 2 Wave 1: Worlds 2 to 8. Each world: a hand made opener (X.1), eight seeded levels (X.2 to X.9) that mix the
// world's mechanic with earlier ones at rising difficulty, and a boss (X.10). Names are placeholder copy.
const OPENERS = {
  2: (b, L) => {
    b.hint(240, 'Static blinks on a beat'); b.hint(900, 'Fly through while it is dark');
    b.sparkArc(b.x, 240, 5, 34, 40); b.gap(320);
    for (let i = 0; b.x < L * 0.55; i++) { b.static(b.x, [150, 330, 240][i % 3], 2.6, 0); b.sparkLine(b.x + 120, 240, 3, 34, 0); b.gap(360); }
    while (b.x < L - 300) PATTERNS.static(b, 0.1);
  },
  3: (b, L) => {
    b.hint(240, 'Grab the key spark'); b.hint(700, 'Its door opens for you');
    while (b.x < L - 400) { const g = b.nKey++ % 64; const y = b.nextGap(90, 160, 320); b.key(b.x, y, g); b.sparkArc(b.x + 40, y, 4, 34, 30); b.door(b.x + 300, g); b.gap(470); }
  },
  4: (b, L) => {
    b.hint(240, 'Spin bars turn around a hub'); b.hint(800, 'Pass above or below the arm');
    b.sparkArc(b.x, 240, 5, 34, 40); b.gap(320);
    let k = 0; while (b.x < L - 460) { const y = [175, 305, 240][k % 3]; b.spin(b.x + 74, y, k % 2 ? -0.85 : 0.85, k * 1.1); b.sparkArc(b.x + 10, y > 240 ? 90 : 390, 5, 34, y > 240 ? 30 : -30); b.gap(460); k++; }
  },
  5: (b, L) => {
    b.hint(240, 'Pop ups appear where you fly'); b.hint(700, 'Move when you see the outline');
    while (b.x < L * 0.5) { b.popup(b.x, 240, 250); b.sparkArc(b.x + 80, 240, 4, 40, 40); b.gap(380); }
    b.hint(b.x - 60, 'Lure sparks drift toward danger');
    while (b.x < L - 400) PATTERNS.lures(b, 0.1);
  },
  6: (b, L) => {
    b.hint(240, 'Bubbles lift you up'); b.hint(800, 'Ride one to the high sparks');
    while (b.x < L - 400) { b.bubble(b.x, 2.4, 0.2); b.bubble(b.x + 50, 2.4, 0.7); for (let i = 0; i < 5; i++) b.spark(b.x + 120 + i * 34, 100); b.gap(460); }
  },
  7: (b, L) => {
    b.hint(240, 'Vents glow, then erupt'); b.hint(800, 'Pass while they rest');
    let k = 0; while (b.x < L - 400) { b.vent(b.x, k % 2, 150, 3, 0.1 * k); b.sparkLine(b.x + 80, 240, 3, 34, 0); b.gap(360); k++; }
  },
  8: (b, L) => {
    b.hint(240, 'Surge zones speed you up'); b.hint(1300, 'Slow zones give you time');
    let k = 0; while (b.x < L - 500) { PATTERNS[k % 2 ? 'slow' : 'surge'](b, 0.05); k++; }
  },
  // Phase 2 Wave 2 openers (Worlds 9 to 16).
  9: (b, L) => {
    b.hint(240, 'Mirror ghosts copy you upside down'); b.hint(900, 'Stay off their mirror line');
    let k = 0; while (b.x < L - 400) { const ax = [240, 200, 280][k % 3]; b.ghost(b.x + 80, ax); b.sparkLine(b.x, ax + (k % 2 ? 110 : -110), 4, 34, 0); b.gap(400); k++; }
  },
  10: (b, L) => {
    b.hint(240, 'Inside the glow gravity flips'); b.hint(900, 'Hold to go down, let go to rise');
    while (b.x < L - 500) { b.flip(b.x + 60, 300); b.sparkArc(b.x + 100, 240, 5, 50, 40); b.gap(520); }
  },
  11: (b, L) => {
    b.hint(240, 'The canyon narrows'); b.hint(1000, 'Follow the gap');
    b.lastGap = 240; while (b.x < L - 700) PATTERNS.tunnel(b, 0);
  },
  12: (b, L) => {
    b.hint(240, 'Schools follow you, then scatter'); b.hint(900, 'Hold steady as they split');
    b.sparkArc(b.x, 240, 5, 34, 40); b.gap(320);
    while (b.x < L * 0.55) { b.school(b.x + 60, 240); b.sparkLine(b.x + 220, 240, 4, 34, 0); b.gap(490); }
    b.hint(b.x - 60, 'Router jellies bob in place');
    while (b.x < L - 500) PATTERNS.jellies(b, 0.1);
  },
  13: (b, L) => {
    b.hint(240, 'Lurkers drift toward you'); b.hint(1000, 'In the dark only their eyes show');
    b.sparkArc(b.x, 240, 5, 34, 40); b.gap(320);
    b.lurker(b.x + 150, 160, 22); b.sparkLine(b.x + 80, 320, 4, 34, 0); b.gap(420);
    let k = 0; while (b.x < L - 700) { PATTERNS.darkness(b, 0.05); if (k % 2 === 0 && b.x < L - 900) { b.sparkArc(b.x, 240, 5, 34, 40); b.gap(280); } k++; }
  },
  14: (b, L) => {
    b.hint(240, 'Gravity wells pull you in'); b.hint(900, 'Only the core and shards hurt');
    let k = 0; while (b.x < L - 500) { const y = k % 2 ? 300 : 180; b.well(b.x + 150, y, 2, k % 2 ? -1.1 : 1.1, k); b.sparkArc(b.x + 60, k % 2 ? 110 : 370, 6, 36, k % 2 ? 20 : -20); b.gap(440); k++; }
  },
  15: (b, L) => {
    b.hint(240, 'Speakers send out shockwaves'); b.hint(900, 'Only the ring line hurts');
    let k = 0; while (b.x < L - 600) { b.shock(b.x + 100, k % 2, 2.6, 0.1 * k, 170); b.sparkLine(b.x + 60, k % 2 ? 140 : 340, 4, 34, 0); b.gap(470); k++; }
  },
  16: (b, L) => {
    b.hint(240, 'Watch the crossing signal'); b.hint(900, 'A train follows on that lane');
    let k = 0; while (b.x < L - 600) { const y = [240, 160, 320][k % 3]; b.train(b.x + 60, y, 1); b.sparkLine(b.x + 160, y < 240 ? y + 150 : y - 150, 3, 34, 0); b.gap(420); k++; }
  },
  // Phase 2 Wave 3 openers (Worlds 17 to 25).
  17: (b, L) => {
    b.hint(240, 'Spam flies in when you get close'); b.hint(900, 'Slip between the envelopes');
    let k = 0; while (b.x < L - 500) { const y = [240, 180, 300][k % 3]; for (let i = 0; i < 4; i++) b.env(b.x + 140, y, (i - 1.5) * 60); b.sparkLine(b.x + 20, y < 240 ? 400 : 80, 3, 34, 0); b.gap(440); k++; }
  },
  18: (b, L) => {
    b.hint(240, 'Grab the switch'); b.hint(800, 'It slides its gates open');
    while (b.x < L - 500) { const g = b.nKey++ % 64; const gy = b.nextGap(80, 170, 310); b.sw(b.x, gy, g); b.mgate(b.x + 280, g, gy, 200); b.sparkLine(b.x + 250, gy, 3, 34, 0); b.gap(480); }
  },
  19: (b, L) => {
    b.hint(240, 'Ice keeps your momentum'); b.hint(900, 'Turn early on the ice');
    while (b.x < L - 600) PATTERNS.icePatch(b, 0);
  },
  20: (b, L) => {
    b.hint(240, 'Crushers light up, then slam'); b.hint(900, 'Pass while they rest');
    let k = 0; while (b.x < L - 500) { b.crush(b.x, k % 2, 170, 3, 0.15 * k); b.sparkLine(b.x + 80, 240, 3, 34, 0); b.gap(380); k++; }
  },
  21: (b, L) => {
    b.hint(240, 'Grids glow before they go live'); b.hint(900, 'Cross while they are dark');
    let k = 0; while (b.x < L - 500) { b.grid(b.x, [150, 330, 240][k % 3], 220, 3.4, 0.2 * k); b.sparkLine(b.x + 90, [330, 150, 120][k % 3], 3, 34, 0); b.gap(380); k++; }
  },
  22: (b, L) => {
    b.hint(240, 'Slingshot rings float you through'); b.hint(900, 'Avoid the planet core');
    while (b.x < L - 500) PATTERNS.slings(b, 0);
  },
  23: (b, L) => {
    b.hint(240, 'Fly through relay gates 1, 2, 3'); b.hint(1000, 'In order for a chain bonus');
    while (b.x < L - 700) PATTERNS.relays(b, 0);
  },
  24: (b, L) => {
    b.hint(240, 'Low gravity on the Moon'); b.hint(900, 'Timing rings pay when the light faces you');
    let k = 0; while (b.x < L - 500) { (k % 2 ? PATTERNS.archive : PATTERNS.rings)(b, 0); k++; }
  },
  25: (b, L) => {
    b.hint(240, 'Clear Sky Summit'); b.hint(900, 'Everything you have learned');
    const seq = ['static', 'doors', 'spin', 'bubbles', 'ghosts', 'flips', 'wells', 'spamFan', 'mazeGates', 'crushers', 'grids', 'slings'];
    let k = 0; while (b.x < L - 600) { PATTERNS[seq[k % seq.length]](b, 0.15); k++; }
  },
};
const MIX = {
  2: { mech: ['static', 'staticRow'], old: ['tape', 'cloud', 'sparks', 'bots', 'wind'] },
  3: { mech: ['doors', 'icicles'], old: ['static', 'tape', 'cloud', 'orbs', 'sparks'] },
  4: { mech: ['spin', 'spinPair'], old: ['doors', 'static', 'tape', 'orbs', 'sparks'] },
  5: { mech: ['popups', 'lures'], old: ['spin', 'doors', 'tape', 'cloud', 'bots'] },
  6: { mech: ['bubbles', 'urchins'], old: ['popups', 'spin', 'tape', 'orbs', 'static'] },
  7: { mech: ['vents', 'ventField'], old: ['bubbles', 'lures', 'tape', 'spin', 'cloud'] },
  8: { mech: ['surge', 'slow'], old: ['vents', 'popups', 'doors', 'tape', 'static', 'bots'] },
  9: { mech: ['ghosts', 'ghostGate'], old: ['surge', 'vents', 'bubbles', 'tape', 'spin', 'cloud'] },
  10: { mech: ['flips', 'flipGate'], old: ['ghosts', 'slow', 'popups', 'tape', 'orbs', 'static'] },
  11: { mech: ['tunnel', 'tunnelZig'], old: ['flips', 'ghosts', 'orbs', 'vents', 'doors', 'cloud'] },
  12: { mech: ['schools', 'jellies'], old: ['tunnel', 'flips', 'bubbles', 'tape', 'spin', 'bots'] },
  13: { mech: ['darkness', 'lurkers'], old: ['schools', 'tunnelZig', 'ghosts', 'tape', 'static', 'orbs'] },
  14: { mech: ['wells', 'wellPair'], old: ['lurkers', 'jellies', 'flips', 'tape', 'vents', 'cloud'] },
  15: { mech: ['shocks', 'shockGate'], old: ['wells', 'darkness', 'tunnel', 'tape', 'popups', 'bots'] },
  16: { mech: ['trains', 'trainGate'], old: ['shocks', 'wells', 'schools', 'tape', 'surge', 'ghosts'] },
  17: { mech: ['spamFan', 'spamLine'], old: ['trains', 'shocks', 'tunnel', 'tape', 'flips', 'cloud'] },
  18: { mech: ['mazeGates', 'mazeRow'], old: ['spamFan', 'wells', 'ghosts', 'tape', 'vents', 'orbs'] },
  19: { mech: ['icePatch', 'iceGate'], old: ['mazeGates', 'spamLine', 'schools', 'tape', 'spin', 'cloud'] },
  20: { mech: ['crushers', 'crushPair'], old: ['icePatch', 'spamFan', 'trains', 'tape', 'static', 'orbs'] },
  21: { mech: ['grids', 'gridWall'], old: ['crushers', 'mazeGates', 'wells', 'tape', 'darkness', 'cloud'] },
  22: { mech: ['slings', 'slingChain'], old: ['grids', 'icePatch', 'shocks', 'tape', 'ghosts', 'orbs'] },
  23: { mech: ['relays', 'relayGate'], old: ['slings', 'crushers', 'spamLine', 'tape', 'tunnel', 'cloud'] },
  24: { mech: ['archive', 'rings'], old: ['relays', 'grids', 'mazeGates', 'tape', 'bubbles', 'orbs'] },
  25: { mech: ['remixA', 'remixB'], old: ['relays', 'archive', 'crushers', 'tape', 'icePatch', 'trains'] },
};
const NAMES = {
  2: ['Off Air', 'Blink Rate', 'Channel Surf', 'Dead Pixels', 'Late Night Loop', 'Signal Lost', 'Rabbit Ears', 'Snow Screen', 'Prime Time'],
  3: ['First Key', 'Lockstep', 'Archive Door', 'Cold Storage', 'Key Ring', 'Summit Vault', 'Icefall', 'Long Climb', 'Last Lock'],
  4: ['First Spin', 'Rotation', 'Crosswind', 'Gyro Gap', 'Merry Go Round', 'Tight Turn', 'Spin Zone', 'Full Circle', 'Dizzy Heights'],
  5: ['Bright Lights', 'Pop Up Alley', 'Bait and Dodge', 'Neon Detour', 'Wrong Way', 'Headline Row', 'Click Here', 'Rush Hour', 'Last Exit'],
  6: ['Float On', 'Rising Tide', 'Kelp Forest', 'Urchin Bay', 'Echo Pool', 'Deep Current', 'Lift Lane', 'Closed Loop', 'Basin Floor'],
  7: ['First Vent', 'Hot Rocks', 'Ash Cloud', 'Lava Lanes', 'Eruption Rhythm', 'Magma Steps', 'Pressure Rise', 'Crater Rim', 'Hot Seat'],
  8: ['Fast Feed', 'Slow Scroll', 'Speed Read', 'Infinite Panel', 'Refresh Rate', 'Autoplay', 'Scroll Trap', 'Late Night Feed', 'Last Post'],
  9: ['Mirror Line', 'Double Take', 'Look Again', 'Copy Paste', 'Reflection Pool', 'Face Swap', 'Second Look', 'Shadow Lane', 'Glass Trench'],
  10: ['Flip Side', 'Upside Down', 'Ranked Feed', 'Signal Boost', 'Sorted', 'Recommended', 'Inverted', 'Trending Up', 'Server Row'],
  11: ['Narrow Path', 'Tight Squeeze', 'Ridge Line', 'Rockfall', 'Canyon Run', 'Pinch Point', 'Steep Drop', 'Close Call', 'Summit Pass'],
  12: ['Schooling', 'Bait Ball', 'Reef Run', 'Jelly Field', 'Cable Coral', 'Router Glow', 'Current Lines', 'Deep Reef', 'Shoal Break'],
  13: ['Lights Out', 'Night Shift', 'Eyes Open', 'Dim Lane', 'No Name', 'Shadow Play', 'Blind Spot', 'Deep Abyss', 'Unknown Source'],
  14: ['Pull In', 'Orbit Lane', 'Spin Out', 'Event Horizon', 'Slingshot', 'Core Run', 'Shard Field', 'Twin Wells', 'Storm Eye'],
  15: ['Feedback', 'Sound Check', 'Loud Mesa', 'Echo Ring', 'Amped Up', 'Turn It Down', 'Bass Drop', 'Mic Check', 'Full Volume'],
  16: ['All Aboard', 'Crossing', 'Express Lane', 'Signal Flash', 'Night Rail', 'Switchyard', 'Overpass', 'Last Call', 'End of Line'],
  17: ['Inbox Zero', 'Reply All', 'Junk Folder', 'Mass Mail', 'Bulk Send', 'Unsubscribe', 'Spam Filter', 'Flood Gate', 'Full Inbox'],
  18: ['First Switch', 'Out of Context', 'Wrong Turn', 'Quote Unquote', 'Dead End', 'Corner Cut', 'Paraphrase', 'Long Way Round', 'Maze Heart'],
  19: ['First Frost', 'Thin Ice', 'Cold Snap', 'Slide Zone', 'Frozen Lake', 'Whiteout', 'Black Ice', 'Deep Freeze', 'Frost Line'],
  20: ['Steam Up', 'Pressure Plate', 'Gear Shift', 'Hot Line', 'Piston Row', 'Boiling Point', 'Overdrive', 'Full Throttle', 'Red Line'],
  21: ['First Flash', 'Charged Air', 'Static Line', 'Storm Front', 'High Voltage', 'Grid Lock', 'Thunder Road', 'Eye of Storm', 'Peak Charge'],
  22: ['Low Orbit', 'Gravity Assist', 'Debris Field', 'Moon Shot', 'Swing By', 'Orbit Chain', 'Far Side', 'Escape Burn', 'Deep Orbit'],
  23: ['Relay One', 'Signal Path', 'In Order', 'Noise Floor', 'Clear Channel', 'Pulse Train', 'Long Relay', 'Static Bloom', 'Nebula Core'],
  24: ['Light Step', 'Moon Walk', 'Archive Row', 'Ring Timing', 'Erased Lines', 'Dust Drift', 'Quiet Craters', 'Record Keeper', 'Far Archive'],
  25: ['Clear Skies', 'Old Friends', 'Full Circle', 'All Together', 'Remix', 'Long Climb', 'Last Light', 'High Summit', 'Top of the World'],
};
const MECH_LABEL = { 2: 'Static fields', 3: 'Doors and key sparks', 4: 'Spin bars', 5: 'Pop ups and lure sparks', 6: 'Lift bubbles', 7: 'Erupting vents', 8: 'Surge and slow zones',
  9: 'Mirror ghosts', 10: 'Gravity flip zones', 11: 'Narrowing tunnels', 12: 'Fish schools and router jellies', 13: 'Darkness and lurkers', 14: 'Gravity wells', 15: 'Shockwave rings', 16: 'Crossing trains',
  17: 'Spam envelope volleys and popup mines', 18: 'Maze gates and switches', 19: 'Slippery ice', 20: 'Crushers and cogs', 21: 'Lightning grids', 22: 'Slingshot orbits and debris', 23: 'Relay gates in order', 24: 'Low gravity and timing rings', 25: 'A remix of everything' };
// Boss attack sets per world: three phases, each a list of [attack, every N ticks]. The sim runs them from the run's seeded state.
export const BOSSES = {
  2: { kind: 'staticKing', name: 'The Static King', title: 'King unplugged', move: 0.8, phases: [[['aim', 95]], [['field', 120], ['aim', 150]], [['field', 95], ['fan', 170]]] },
  3: { kind: 'gatekeeper', name: 'The Gatekeeper', title: 'Gate opened', move: 0.5, phases: [[['wall', 160]], [['wall', 150], ['aim', 170]], [['rain', 95], ['wall', 175]]] },
  4: { kind: 'spinDoctor', name: 'The Spin Doctor', title: 'Spin stopped', move: 0.75, phases: [[['bar', 225]], [['bar', 220], ['fan', 275]], [['bar', 200], ['aim', 215]]] },
  5: { kind: 'colossus', name: 'Clickbait Colossus', title: 'Colossus closed', move: 0.6, phases: [[['aim', 100]], [['pull', 0], ['aim', 125]], [['pull', 0], ['fan', 140], ['rain', 150]]] },
  6: { kind: 'enclave', name: 'The Enclave', title: 'Enclave popped', move: 0.7, phases: [[['sine', 85]], [['sine', 75], ['wall', 175]], [['sine', 65], ['fan', 160]]] },
  7: { kind: 'titan', name: 'Hot Take Titan', title: 'Titan cooled', move: 0.5, phases: [[['lob', 75]], [['lob', 65], ['bolt', 170]], [['lob', 55], ['rain', 100]]] },
  8: { kind: 'feed', name: 'The Endless Feed', title: 'Feed ended', move: 1.0, phases: [[['bolt', 75]], [['bolt', 65], ['wall', 170]], [['bolt', 50], ['aim', 120]]] },
  // Phase 2 Wave 2 bosses (Reel's trademark safe names; World 14 is The Whirlcore).
  9: { kind: 'doppel', name: 'The Doppel', title: 'Copy deleted', move: 0.9, phases: [[['mirror', 90]], [['mirror', 80], ['aim', 150]], [['mirror', 70], ['fan', 165]]] },
  10: { kind: 'algorithm', name: 'The Algorithm', title: 'Feed reset', move: 0.7, phases: [[['rain', 90]], [['flipg', 420], ['rain', 115]], [['flipg', 380], ['aim', 125]]] },
  11: { kind: 'ratio', name: 'The Ratio', title: 'Ratio settled', move: 0.6, phases: [[['aim', 100]], [['squeeze', 260], ['aim', 135]], [['squeeze', 230], ['rain', 115]]] },
  12: { kind: 'leviathan', name: 'Rumor Leviathan', title: 'Rumor sunk', move: 0.8, phases: [[['sine', 85]], [['school', 170], ['sine', 105]], [['school', 150], ['aim', 125]]] },
  13: { kind: 'anon', name: 'The Anon', title: 'Source revealed', move: 0.7, dark: 1, phases: [[['aim', 95]], [['aim', 85], ['rain', 140]], [['sine', 90], ['aim', 115]]] },
  14: { kind: 'whirlcore', name: 'The Whirlcore', title: 'Storm calmed', move: 0.6, phases: [[['spiral', 60]], [['pull', 0], ['spiral', 58]], [['pull', 0], ['spiral', 50], ['aim', 160]]] },
  15: { kind: 'amplifier', name: 'The Amplifier', title: 'Volume down', move: 0.5, phases: [[['quake', 200]], [['quake', 175], ['aim', 135]], [['quake', 155], ['fan', 175]]] },
  16: { kind: 'hypeTrain', name: 'The Hype Train', title: 'Hype derailed', move: 0.8, phases: [[['train', 170]], [['train', 150], ['lob', 125]], [['train', 135], ['lob', 100]]] },
  // Phase 2 Wave 3 bosses (Reel's trademark safe names; World 19 is The Rimeface). World 25 is the grand finale.
  17: { kind: 'spamCannon', name: 'The Spam Cannon', title: 'Spam blocked', move: 0.7, phases: [[['school', 120]], [['line', 170], ['aim', 140]], [['school', 110], ['line', 180]]] },
  18: { kind: 'misquoter', name: 'The Misquoter', title: 'Quote corrected', move: 0.8, phases: [[['lob', 80]], [['lob', 70], ['wall', 180]], [['lob', 60], ['aim', 120]]] },
  19: { kind: 'rimeface', name: 'The Rimeface', title: 'Thaw reached', move: 0.5, phases: [[['rain', 85]], [['squeeze', 250], ['aim', 135]], [['squeeze', 220], ['fan', 165]]] },
  20: { kind: 'outrageEngine', name: 'The Outrage Engine', title: 'Engine stalled', move: 0.6, phases: [[['lob', 80]], [['lob', 70], ['squeeze', 260]], [['bolt', 95], ['squeeze', 230]]] },
  21: { kind: 'thunderhead', name: 'Thunderhead', title: 'Storm passed', move: 0.8, phases: [[['bolt', 70]], [['bolt', 60], ['aim', 140]], [['bolt', 52], ['rain', 115]]] },
  22: { kind: 'distorter', name: 'The Distorter', title: 'Signal straight', move: 0.7, phases: [[['sine', 80]], [['sine', 70], ['mirror', 140]], [['pull', 0], ['sine', 68], ['aim', 155]]] },
  23: { kind: 'noiseNebula', name: 'Noise Nebula', title: 'Noise cleared', move: 0.7, phases: [[['rain', 85]], [['spiral', 62], ['rain', 120]], [['spiral', 52], ['fan', 170]]] },
  24: { kind: 'revisionist', name: 'The Revisionist', title: 'Record restored', move: 0.6, phases: [[['aim', 95]], [['wall', 170], ['lob', 110]], [['wall', 155], ['aim', 110]]] },
  25: { kind: 'finalNarrative', name: 'The Final Narrative', title: 'Clear skies', move: 0.8, phases: [[['aim', 100], ['wall', 200]], [['spiral', 64], ['quake', 210]], [['train', 170], ['sine', 92], ['mirror', 160]]] },
};
function defsFor(w) {
  const out = [];
  NAMES[w].forEach((name, i) => {
    const n = i + 1, id = w + '.' + n;
    if (n === 1) { out.push({ id, name, isNew: MECH_LABEL[w], speed: campaignSpeed(w, 0), seconds: 45, compose: OPENERS[w] }); return; }
    const mx = MIX[w], k = n - 2;
    const list = [mx.mech[k % 2], mx.old[k % mx.old.length], mx.mech[(k + 1) % 2], 'sparks', mx.old[(k + 2) % mx.old.length], mx.mech[k % 2]];
    const band = densityBand(w, k);
    const d0 = band[0], d1 = band[1];
    const pack = patternPack(w);
    out.push({ id, name, isNew: MECH_LABEL[w] + ' with ' + list.filter((x) => !mx.mech.includes(x) && x !== 'sparks').map((x) => LABEL[x] || x).slice(0, 2).join(' and '),
      speed: campaignSpeed(w, k), seconds: 45 + k, compose: (b, L) => fill(b, L, list, d0, d1, pack) });
  });
  out.push({ id: w + '.10', name: BOSSES[w].name, isNew: 'Boss fight', speed: bossSpeed(w), seconds: 0, boss: true });
  return out;
}
const LABEL = { tape: 'barriers', cloud: 'clouds', sparks: 'sparks', bots: 'bots', wind: 'headwinds', orbs: 'echo orbs', static: 'static', doors: 'doors', spin: 'spin bars', popups: 'pop ups', bubbles: 'bubbles', lures: 'lure sparks', vents: 'vents', ghosts: 'mirror ghosts', flips: 'flip zones', tunnel: 'tunnels', tunnelZig: 'tunnels', schools: 'fish schools', jellies: 'jellies', darkness: 'darkness', lurkers: 'lurkers', wells: 'gravity wells', shocks: 'shockwaves', surge: 'surge zones', slow: 'slow zones', spamFan: 'spam volleys', spamLine: 'spam volleys', mazeGates: 'maze gates', icePatch: 'ice', crushers: 'crushers', grids: 'lightning grids', slings: 'slingshots', relays: 'relay gates', archive: 'archive blocks', trains: 'trains' };
export const WORLD_LEVELS = { 1: WORLD1 };
for (let w = 2; w <= 25; w++) WORLD_LEVELS[w] = defsFor(w);
export const PLAYABLE_WORLDS = 25;
export const ALL_LEVELS = Object.values(WORLD_LEVELS).flat();
export const levelDef = (id) => ALL_LEVELS.find((l) => l.id === id);

export function buildLevel(id) {
  const def = levelDef(id);
  if (!def) throw new Error('Unknown level ' + id);
  const world = +id.split('.')[0];
  if (def.boss && world === 1) {
    const b = builder(hashString('stay-bullish:' + id));
    b.hint(240, 'Catch Truth Sparks to break the Mill');
    b.sparkArc(420, 240, 6, 34, 50);
    const items = finalize(b.items);
    return { id, world: 1, num: 10, name: def.name, mode: 'campaign', speed: def.speed, length: Infinity, seed: hashString('boss:' + id),
      items, sparkCount: 0, chainSizes: [], boss: { kind: 'rumorMill', hp: 85, introTicks: 240 }, isNew: def.isNew };
  }
  if (def.boss) {
    const b = builder(hashString('stay-bullish:' + id));
    b.hint(240, 'Catch Truth Sparks to beat ' + BOSSES[world].name);
    b.sparkArc(420, 240, 6, 34, 50);
    const items = finalize(b.items);
    return { id, world, num: 10, name: def.name, mode: 'campaign', speed: def.speed, length: Infinity, seed: hashString('boss:' + id),
      items, sparkCount: 0, chainSizes: [], boss: Object.assign({ hp: 85, introTicks: 240 }, BOSSES[world]), isNew: def.isNew, lowg: world === 24 ? 1 : 0 };
  }
  return makeLevel(def.id, def.name, def.speed, def.seconds, def.compose, world === 24 ? { isNew: def.isNew, lowg: 1 } : { isNew: def.isNew });
}

export const ENDLESS_POOL = [
  ['sparks', 'cloud', 'tape'],
  ['wind', 'static', 'bubbles'],
  ['spikes', 'orbs', 'vents', 'surge', 'slow'],
  ['spin', 'ghosts', 'tunnel', 'jellies'],
  ['bots', 'wells', 'shocks', 'trains'],
  ['flips', 'crushers', 'slings', 'relays', 'icePatch'],
];
const DAILY_EXTRAS = ['static', 'spin', 'bubbles', 'vents', 'surge', 'slow', 'ghosts', 'flips', 'tunnel', 'jellies', 'wells', 'shocks', 'trains', 'icePatch', 'crushers', 'slings', 'relays'];

export function dateKey(d) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  return String(y) + (m < 10 ? '0' : '') + m + (day < 10 ? '0' : '') + day;
}

export function buildDaily(key) {
  const seed = hashString('daily:' + key);
  const b = builder(seed);
  const speed = 165, length = speed * 70;
  // Core World 1 patterns plus 3 deterministic featured mechanics from Worlds 2 to 24 each day.
  const extras = DAILY_EXTRAS.slice();
  const featured = [];
  for (let i = 0; i < 3; i++) { const idx = b.R.int(0, extras.length - 1); featured.push(extras.splice(idx, 1)[0]); }
  const pool = ['sparks', 'cloud', 'tape', 'wind', 'spikes', 'orbs', 'bots', ...featured, ...featured];
  b.hint(260, 'Daily Challenge');
  while (b.x < length - 200) {
    const d = 0.25 + 0.5 * (b.x / length);
    PATTERNS[b.R.pick(pool)](b, d);
  }
  b.items = b.items.filter((it) => it.x < length - 60 || it.t === 'hint');
  b.add({ t: 'gate', x: length + ROCKET_X, w: 32 });
  const items = finalize(b.items);
  return { id: 'daily:' + key, world: 0, num: 0, name: 'Daily ' + key, mode: 'daily', speed, length, seed, items,
    sparkCount: items.filter((i) => i.t === 'spark').length, chainSizes: b.chainSizes, boss: null };
}

export function buildEndless(seed) {
  return { id: 'endless', world: 0, num: 0, name: 'Endless', mode: 'endless', speed: 150, length: Infinity, seed: seed >>> 0,
    items: [], sparkCount: 0, chainSizes: [], boss: null, endless: true };
}

// Appends one generated chunk for Endless. Deterministic from the run's generator state.
export function endlessChunk(run) {
  const b = builder(run.gseed);
  b.x = run.genX; b.chain = run.level.chainSizes.length; b.chainSizes = run.level.chainSizes; b.lastGap = run.genGap;
  const meters = run.genX / 10;
  const unlocked = Math.min(ENDLESS_POOL.length, 1 + Math.floor(meters / 450));
  let pool = []; for (let i = 0; i < unlocked; i++) pool = pool.concat(ENDLESS_POOL[i]);
  const d = Math.min(1, meters / 6000);
  PATTERNS[b.R.pick(pool)](b, d);
  run.gseed = b.R.state; run.genX = b.x; run.genGap = b.lastGap;
  return finalize(b.items);
}
