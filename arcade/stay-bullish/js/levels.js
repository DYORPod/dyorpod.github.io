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
    const gapH = 175 - 40 * d; const g = b.nextGap(140, 120, 360);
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
    const y = b.R.range(170, 310); const w = (b.R.next() < 0.5 ? -1 : 1) * (1.4 + 1.2 * d);
    b.spin(b.x + 74, y, w, b.R.next() * 6.28);
    const up = y > 240; b.sparkArc(b.x + 10, up ? 90 : 390, 5, 34, up ? 30 : -30);
    b.gap(330 - 40 * d);
  },
  spinPair(b, d) {
    const w = 1.5 + 1.1 * d; b.spin(b.x + 74, 150, w, b.R.next() * 6.28); b.spin(b.x + 74 + 210, 330, -w, b.R.next() * 6.28);
    b.sparkLine(b.x + 40, 240, 7, 40, 0);
    b.gap(520 - 40 * d);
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
    const g = b.nextGap(100, 110, 260); b.tape(b.x + 330, g, 170 - 30 * d, 0, 3, 0);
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
    b.gap(n * 120 + 150);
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
    const g = b.nextGap(110, 140, 340); b.tape(b.x + w - 30, g, 175 - 30 * d, 0, 3, 0);
    b.gap(w + 160);
  },
  slow(b, d) {
    const w = 360; b.zone(b.x, w, 'slow');
    b.spike(b.x + 30, w - 60, 0, 60 + 30 * d, 40, 1.6, b.R.next()); b.spike(b.x + 60, w - 60, 1, 60 + 30 * d, 40, 1.9, b.R.next());
    b.sparkLine(b.x + 40, 240, 7, 44, 0);
    b.gap(w + 140);
  },
  fog(b, d) {
    const w = 520; b.fog(b.x - 60, w + 120);
    b.cloud(b.x + 80, b.R.range(120, 360), 26, 40, 4, b.R.next());
    const g = b.nextGap(110, 140, 340); b.tape(b.x + 300, g, 165, 0, 3, 0);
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

function fill(b, end, list, dFrom, dTo) {
  // Repeats the pattern list with difficulty rising from dFrom to dTo.
  let i = 0;
  while (b.x < end - 200) {
    const d = dFrom + (dTo - dFrom) * Math.min(1, b.x / end);
    PATTERNS[list[i % list.length]](b, d);
    i++;
  }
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
  { id: '1.7', name: 'High Road', isNew: 'Shortcut high lane', speed: 172, seconds: 55, compose(b, L) {
      b.hint(300, 'Take the high road for Gold Sparks');
      while (b.x < L - 900) {
        const x = b.x, w = 640;
        // Upper lane: Gold Sparks. Lower lane: safe enough, but no sparks. A real choice.
        b.wall(x, w, 140, 26);
        for (let i = 0; i < 7; i++) b.spark(x + 40 + i * 90, 76, { gold: true });
        b.cloud(x + 200, 320, 26, 50, 3.6, b.R.next());
        b.spike(x + 420, 170, 1, 60, 50, 2.4, b.R.next());
        b.gap(w + 160);
        PATTERNS[b.R.pick(['tape', 'orbs', 'cloud'])](b, 0.45);
      }
    } },
  { id: '1.8', name: 'Hype Fog', isNew: 'Hype fog banks', speed: 175, seconds: 60, compose(b, L) {
      b.hint(300, 'Sparks glow through the fog');
      fill(b, L, ['fog', 'tape', 'orbs', 'fog', 'spikes', 'cloud'], 0.3, 0.75);
    } },
  { id: '1.9', name: 'Bot Swarm', isNew: 'Bots that chase you', speed: 180, seconds: 60, compose(b, L) {
      b.hint(300, 'Bots follow you. Bait them, then dodge');
      fill(b, L, ['bots', 'tape', 'bots', 'orbs', 'wind', 'bots', 'spikes'], 0.3, 0.85);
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
    let k = 0; while (b.x < L - 400) { b.spin(b.x + 74, [240, 200, 280][k % 3], k % 2 ? -1.3 : 1.3, k * 1.1); b.sparkArc(b.x + 10, k % 2 ? 390 : 90, 5, 34, k % 2 ? -30 : 30); b.gap(380); k++; }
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
};
const MIX = {
  2: { mech: ['static', 'staticRow'], old: ['tape', 'cloud', 'sparks', 'bots', 'wind'] },
  3: { mech: ['doors', 'icicles'], old: ['static', 'tape', 'cloud', 'orbs', 'sparks'] },
  4: { mech: ['spin', 'spinPair'], old: ['doors', 'static', 'tape', 'orbs', 'sparks'] },
  5: { mech: ['popups', 'lures'], old: ['spin', 'doors', 'tape', 'cloud', 'bots'] },
  6: { mech: ['bubbles', 'urchins'], old: ['popups', 'spin', 'tape', 'orbs', 'static'] },
  7: { mech: ['vents', 'ventField'], old: ['bubbles', 'lures', 'tape', 'spin', 'cloud'] },
  8: { mech: ['surge', 'slow'], old: ['vents', 'popups', 'doors', 'tape', 'static', 'bots'] },
};
const NAMES = {
  2: ['Off Air', 'Blink Rate', 'Channel Surf', 'Dead Pixels', 'Late Night Loop', 'Signal Lost', 'Rabbit Ears', 'Snow Screen', 'Prime Time'],
  3: ['First Key', 'Lockstep', 'Archive Door', 'Cold Storage', 'Key Ring', 'Summit Vault', 'Icefall', 'Long Climb', 'Last Lock'],
  4: ['First Spin', 'Rotation', 'Crosswind', 'Gyro Gap', 'Merry Go Round', 'Tight Turn', 'Spin Zone', 'Full Circle', 'Dizzy Heights'],
  5: ['Bright Lights', 'Pop Up Alley', 'Bait and Dodge', 'Neon Detour', 'Wrong Way', 'Headline Row', 'Click Here', 'Rush Hour', 'Last Exit'],
  6: ['Float On', 'Rising Tide', 'Kelp Forest', 'Urchin Bay', 'Echo Pool', 'Deep Current', 'Lift Lane', 'Closed Loop', 'Basin Floor'],
  7: ['First Vent', 'Hot Rocks', 'Ash Cloud', 'Lava Lanes', 'Eruption Rhythm', 'Magma Steps', 'Pressure Rise', 'Crater Rim', 'Hot Seat'],
  8: ['Fast Feed', 'Slow Scroll', 'Speed Read', 'Infinite Panel', 'Refresh Rate', 'Autoplay', 'Scroll Trap', 'Late Night Feed', 'Last Post'],
};
const MECH_LABEL = { 2: 'Static fields', 3: 'Doors and key sparks', 4: 'Spin bars', 5: 'Pop ups and lure sparks', 6: 'Lift bubbles', 7: 'Erupting vents', 8: 'Surge and slow zones' };
// Boss attack sets per world: three phases, each a list of [attack, every N ticks]. The sim runs them from the run's seeded state.
export const BOSSES = {
  2: { kind: 'staticKing', name: 'The Static King', title: 'King unplugged', move: 0.8, phases: [[['aim', 95]], [['field', 120], ['aim', 150]], [['field', 95], ['fan', 170]]] },
  3: { kind: 'gatekeeper', name: 'The Gatekeeper', title: 'Gate opened', move: 0.5, phases: [[['wall', 160]], [['wall', 150], ['aim', 170]], [['rain', 95], ['wall', 175]]] },
  4: { kind: 'spinDoctor', name: 'The Spin Doctor', title: 'Spin stopped', move: 0.9, phases: [[['bar', 130]], [['bar', 120], ['fan', 180]], [['bar', 100], ['aim', 130]]] },
  5: { kind: 'colossus', name: 'Clickbait Colossus', title: 'Colossus closed', move: 0.6, phases: [[['aim', 100]], [['pull', 0], ['aim', 125]], [['pull', 0], ['fan', 140], ['rain', 150]]] },
  6: { kind: 'enclave', name: 'The Enclave', title: 'Enclave popped', move: 0.7, phases: [[['sine', 85]], [['sine', 75], ['wall', 175]], [['sine', 65], ['fan', 160]]] },
  7: { kind: 'titan', name: 'Hot Take Titan', title: 'Titan cooled', move: 0.5, phases: [[['lob', 75]], [['lob', 65], ['bolt', 170]], [['lob', 55], ['rain', 100]]] },
  8: { kind: 'feed', name: 'The Endless Feed', title: 'Feed ended', move: 1.0, phases: [[['bolt', 75]], [['bolt', 65], ['wall', 170]], [['bolt', 50], ['aim', 120]]] },
};
function defsFor(w) {
  const out = [];
  NAMES[w].forEach((name, i) => {
    const n = i + 1, id = w + '.' + n;
    if (n === 1) { out.push({ id, name, isNew: MECH_LABEL[w], speed: 150 + 3 * w, seconds: 45, compose: OPENERS[w] }); return; }
    const mx = MIX[w], k = n - 2;
    const list = [mx.mech[k % 2], mx.old[k % mx.old.length], mx.mech[(k + 1) % 2], 'sparks', mx.old[(k + 2) % mx.old.length], mx.mech[k % 2]];
    const d0 = Math.min(0.5, 0.1 + 0.03 * (w - 2) + 0.03 * k), d1 = Math.min(0.85, d0 + 0.35);
    out.push({ id, name, isNew: MECH_LABEL[w] + ' with ' + list.filter((x) => !mx.mech.includes(x) && x !== 'sparks').map((x) => LABEL[x] || x).slice(0, 2).join(' and '),
      speed: Math.min(190, 150 + 3 * w + 3 * k), seconds: 45 + k, compose: (b, L) => fill(b, L, list, d0, d1) });
  });
  out.push({ id: w + '.10', name: BOSSES[w].name, isNew: 'Boss fight', speed: 170, seconds: 0, boss: true });
  return out;
}
const LABEL = { tape: 'barriers', cloud: 'clouds', sparks: 'sparks', bots: 'bots', wind: 'headwinds', orbs: 'echo orbs', static: 'static', doors: 'doors', spin: 'spin bars', popups: 'pop ups', bubbles: 'bubbles', lures: 'lure sparks', vents: 'vents' };
export const WORLD_LEVELS = { 1: WORLD1 };
for (let w = 2; w <= 8; w++) WORLD_LEVELS[w] = defsFor(w);
export const PLAYABLE_WORLDS = 8;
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
      items, sparkCount: 0, chainSizes: [], boss: { kind: 'rumorMill', hp: 100, introTicks: 240 }, isNew: def.isNew };
  }
  if (def.boss) {
    const b = builder(hashString('stay-bullish:' + id));
    b.hint(240, 'Catch Truth Sparks to beat ' + BOSSES[world].name);
    b.sparkArc(420, 240, 6, 34, 50);
    const items = finalize(b.items);
    return { id, world, num: 10, name: def.name, mode: 'campaign', speed: def.speed, length: Infinity, seed: hashString('boss:' + id),
      items, sparkCount: 0, chainSizes: [], boss: Object.assign({ hp: 100, introTicks: 240 }, BOSSES[world]), isNew: def.isNew };
  }
  return makeLevel(def.id, def.name, def.speed, def.seconds, def.compose, { isNew: def.isNew });
}

export const ENDLESS_POOL = [['sparks', 'cloud', 'tape'], ['wind'], ['spikes'], ['orbs'], ['fog'], ['bots']];

export function dateKey(d) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  return String(y) + (m < 10 ? '0' : '') + m + (day < 10 ? '0' : '') + day;
}

export function buildDaily(key) {
  const seed = hashString('daily:' + key);
  const b = builder(seed);
  const speed = 165, length = speed * 70;
  const pool = ['sparks', 'cloud', 'tape', 'wind', 'spikes', 'orbs', 'fog', 'bots'];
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
  const unlocked = Math.min(ENDLESS_POOL.length, 1 + Math.floor(meters / 500));
  let pool = []; for (let i = 0; i < unlocked; i++) pool = pool.concat(ENDLESS_POOL[i]);
  const d = Math.min(1, meters / 6000);
  PATTERNS[b.R.pick(pool)](b, d);
  run.gseed = b.R.state; run.genX = b.x; run.genGap = b.lastGap;
  return finalize(b.items);
}
