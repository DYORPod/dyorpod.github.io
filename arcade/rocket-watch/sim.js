// Rocket Watch: Defend the Signal. Deterministic tower defense simulation.
// Pure ES module, no DOM, usable from the browser and from Node.
// All gameplay state is integer. One tick = 1/60 s. Speed (1x/2x/3x) only changes
// how many ticks run per frame, never the tick sequence.

export const SIM_VERSION = 'rw-td-focus-9';
export const TARGET_MODES = ['first', 'strong', 'last', 'close'];
export const ROTATING_TURRETS = ['fact', 'source', 'correction', 'verifier'];
export const TICK_HZ = 60;
export const WORLD_W = 460;
export const WORLD_H = 560;
export const TOTAL_WAVES = 100;
export const START_FOCUS = 650;
export const START_LIVES = 100;
export const RECYCLE_PCT = 65;
export const PATH_GAP = 150; // fixed point units between stacked path lanes
export const BOSS_WAVES = { 25: 'drumbeat', 50: 'echochamber', 75: 'juggernaut', 100: 'blackout' };

// ---------- RNG ----------
export function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0);
  };
}
export function dailySeed(dayKey) { return hashString('dyor-td:daily:' + dayKey); }

// Integer square root (deterministic on every engine).
export function isqrt(n) {
  if (n <= 0) return 0;
  let x = Math.floor(Math.sqrt(n));
  while (x * x > n) x--;
  while ((x + 1) * (x + 1) <= n) x++;
  return x;
}

// ---------- Map: piecewise linear looping path, logical units 460 x 560 ----------
export const WAYPOINTS = [
  [31, 34], [429, 34], [429, 96], [31, 96], [31, 158], [429, 158],
  [429, 220], [31, 220], [31, 282], [429, 282], [429, 344], [31, 344],
  [31, 406], [429, 406], [429, 468], [31, 468], [31, 530], [429, 530],
];
export const BASE_PAD_COUNT = 18;
export const EXTRA_PAD_COSTS = [5000, 9000];
export const EXTRA_PAD_WAVES = [22, 36];
export const PADS = (() => {
  const pads = [];
  const ys = [65, 127, 189, 251, 313, 375, 437, 499];
  const xs = [[96, 230, 364], [160, 300]];
  ys.forEach((y, i) => { for (const x of (i === 6 ? [230] : i === 7 ? [141, 319] : xs[i % 2])) pads.push([x, y]); });
  pads.push([96, 437], [364, 437]);
  return pads;
})();

// Arc length lookup table: one sample per fixed point unit (FP = 16 per logical unit).
export const FP = 16;
export const PATH = (() => {
  const pts = WAYPOINTS.map(([x, y]) => [x * FP, y * FP]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1];
    cum.push(cum[i - 1] + isqrt(dx * dx + dy * dy));
  }
  const total = cum[cum.length - 1];
  const xs = new Int32Array(total + 1), ys = new Int32Array(total + 1), hx = new Int8Array(total + 1), hy = new Int8Array(total + 1);
  let seg = 0;
  for (let s = 0; s <= total; s++) {
    while (seg < pts.length - 2 && s > cum[seg + 1]) seg++;
    const len = cum[seg + 1] - cum[seg];
    const t = Math.min(len, Math.max(0, s - cum[seg]));
    const ax = pts[seg][0], ay = pts[seg][1], bx = pts[seg + 1][0], by = pts[seg + 1][1];
    xs[s] = Math.round(ax + ((bx - ax) * t) / len);
    ys[s] = Math.round(ay + ((by - ay) * t) / len);
    hx[s] = Math.sign(bx - ax); hy[s] = Math.sign(by - ay);
  }
  return { xs, ys, hx, hy, total, cum };
})();

// Lane stacking for enemies that share the same arc position (keeps big crowds readable).
function laneOffset(lane, hxv, hyv) {
  const px = -hyv, py = hxv;
  const step = [0, -1, 1, -2, 2][lane] || 0;
  const m = PATH_GAP * step;
  return [px * m, py * m];
}

// ---------- Towers ----------
// Each tower: 2 paths, 4 tiers each. Rule: one path up to tier 4, the crosspath up to tier 2.
export const TOWERS = {
  fact: {
    name: 'Fact Check', role: 'Rapid single target', cost: 150, accent: '#31D1C6',
    base: { range: 92, dmg: 1, cd: 36, shots: 1, pierce: false, camo: false, vsArmor: 0, slowOnHit: 0, crit: 0 },
    paths: [
      { name: 'Rapid Checks', tiers: [
        { name: 'Quick Scan', desc: 'Fires 35 percent faster', cost: 120, mod: { cdMul: 65 } },
        { name: 'Rapid Checks', desc: 'Fires 35 percent faster again', cost: 260, mod: { cdMul: 65 } },
        { name: 'Fact Storm', desc: 'Fires twice as fast and adds 1 damage', cost: 1050, mod: { cdMul: 50, dmg: 1 } },
        { name: 'Lightning Desk', desc: 'Extreme fire rate, 2 damage, sees hidden', cost: 3800, mod: { cdMul: 40, dmg: 1, camo: true } },
      ] },
      { name: 'Deep Citation', tiers: [
        { name: 'Long Lens', desc: 'More range and sees hidden enemies', cost: 140, mod: { range: 22, camo: true } },
        { name: 'Deep Citation', desc: 'Adds 2 damage per ping', cost: 320, mod: { dmg: 2 } },
        { name: 'Armor Pierce', desc: 'Pierces armor, adds 2 damage and crits', cost: 1280, mod: { pierce: true, dmg: 2, crit: 4 } },
        { name: 'Final Verdict', desc: 'Huge damage, heavy armor bonus', cost: 4900, mod: { dmg: 8, vsArmor: 12 } },
      ] },
    ],
  },
  source: {
    name: 'Primary Source', role: 'Archive splash blast', cost: 320, accent: '#B39DFF',
    base: { range: 86, dmg: 1, cd: 86, splash: 34, pierce: true, camo: false, stun: 0, knock: 0 },
    paths: [
      { name: 'Wide Archive', tiers: [
        { name: 'Wider Blast', desc: 'Bigger blast radius', cost: 200, mod: { splash: 12 } },
        { name: 'Broad Archive', desc: 'Even bigger blast and more range', cost: 420, mod: { splash: 12, range: 10 } },
        { name: 'Shock Stacks', desc: 'Blast stuns enemies briefly', cost: 1500, mod: { splash: 10, stun: 30, dmg: 1 } },
        { name: 'Archive Quake', desc: 'Massive blast, adds 3 damage', cost: 5600, mod: { splash: 26, dmg: 3, stun: 20 } },
      ] },
      { name: 'Heavy Citation', tiers: [
        { name: 'Heavy Page', desc: 'Adds 1 splash damage', cost: 240, mod: { dmg: 1 } },
        { name: 'Bound Volume', desc: 'Adds 2 splash damage', cost: 520, mod: { dmg: 2 } },
        { name: 'Source Hammer', desc: 'Adds 4 damage and knocks enemies back', cost: 1850, mod: { dmg: 4, knock: 40 } },
        { name: 'Primary Impact', desc: 'Adds 12 damage, crushes bosses', cost: 6500, mod: { dmg: 12, knock: 30 } },
      ] },
    ],
  },
  note: {
    name: 'Community Note', role: 'Slow and crowd control', cost: 260, accent: '#34D399',
    base: { range: 80, dmg: 0, cd: 66, slowPct: 35, slowTicks: 90, freeze: 0, pierceSlow: false, auraSlow: 0, camo: true },
    paths: [
      { name: 'Deep Note', tiers: [
        { name: 'Cool Note', desc: 'Stronger slow', cost: 180, mod: { slowPct: 10 } },
        { name: 'Slow Read', desc: 'Longer slow', cost: 360, mod: { slowTicks: 60, slowPct: 5 } },
        { name: 'Deep Freeze', desc: 'Freezes enemies solid for a moment', cost: 1400, mod: { freeze: 50, slowPct: 10 } },
        { name: 'Full Stop', desc: 'Freezes longer, slows armored enemies', cost: 4500, mod: { freeze: 50, pierceSlow: true, dmg: 1 } },
      ] },
      { name: 'Wide Note', tiers: [
        { name: 'Wider Note', desc: 'Bigger note radius', cost: 200, mod: { range: 18 } },
        { name: 'Crowd Note', desc: 'Bigger radius and adds 1 damage', cost: 400, mod: { range: 16, dmg: 1 } },
        { name: 'Note Field', desc: 'Constant slow aura around the tower', cost: 1450, mod: { auraSlow: 25, range: 10 } },
        { name: 'Consensus', desc: 'Strong aura, slow lasts longer', cost: 4700, mod: { auraSlow: 20, slowTicks: 90, range: 20 } },
      ] },
    ],
  },
  boost: {
    name: 'Signal Booster', role: 'Focus income and aura', cost: 400, accent: '#0BA3A8',
    base: { range: 90, income: 50, discount: 0, interest: 0, auraRate: 0, auraRange: 0, auraDmg: 0, pulse: 0, pulseCd: 120 },
    paths: [
      { name: 'Focus Relay', tiers: [
        { name: 'Small Boost', desc: 'More Focus at the end of each wave', cost: 300, mod: { income: 40 } },
        { name: 'Focus Stream', desc: 'Even more Focus per wave', cost: 650, mod: { income: 70 } },
        { name: 'Focus Surge', desc: 'Solid Focus payout and cheaper upgrades nearby', cost: 2100, mod: { income: 120, discount: 10 } },
        { name: 'Focus Beacon', desc: 'Strong payout and modest Focus interest', cost: 8200, mod: { income: 200, interest: 2 } },
      ] },
      { name: 'Amplify', tiers: [
        { name: 'Nearby Boost', desc: 'Nearby towers fire faster', cost: 280, mod: { auraRate: 8 } },
        { name: 'Signal Aura', desc: 'Nearby towers gain range', cost: 600, mod: { auraRange: 10, auraRate: 4 } },
        { name: 'Strong Aura', desc: 'Nearby towers deal 1 more damage', cost: 2000, mod: { auraDmg: 1, auraRate: 6 } },
        { name: 'Broadcast', desc: 'Damaging pulse and stronger aura', cost: 8800, mod: { pulse: 3, auraRate: 8, auraDmg: 1 } },
      ] },
    ],
  },
  research: {
    name: 'Research Desk', role: 'Focus economy, does not attack', cost: 550, accent: '#F5B942',
    base: { range: 80, income: 45, trickle: 0, trickleEvery: 150, recycleBonus: 0, popBonus: 0, compound: 0 },
    paths: [
      { name: 'Research Yield', tiers: [
        { name: 'Grant Draft', desc: 'More Focus at the end of each wave', cost: 350, mod: { income: 35 } },
        { name: 'Peer Review', desc: 'Even more Focus per wave', cost: 750, mod: { income: 60 } },
        { name: 'Funded Study', desc: 'Big Focus payout each wave', cost: 2200, mod: { income: 110 } },
        { name: 'Compound Findings', desc: 'Huge payout plus a compound bonus on saved Focus', cost: 6200, mod: { income: 200, compound: 4 } },
      ] },
      { name: 'Field Notes', tiers: [
        { name: 'Trickle Grant', desc: 'Small Focus trickle during each wave', cost: 300, mod: { trickle: 2 } },
        { name: 'Salvage Notes', desc: 'Recycled towers return 10 percent more', cost: 600, mod: { trickle: 2, recycleBonus: 10 } },
        { name: 'Pop Bounty', desc: 'Nearby pops grant a little Focus', cost: 1750, mod: { popBonus: 1, trickle: 3 } },
        { name: 'Open Archive', desc: 'Bigger trickle, recycle returns 15 percent more', cost: 5000, mod: { trickle: 7, recycleBonus: 15, popBonus: 1 } },
      ] },
    ],
  },
  arc: {
    name: 'Signal Arc', role: 'Chain lightning crowd clearer', cost: 420, accent: '#7DD3FC',
    base: { range: 86, dmg: 1, cd: 68, chains: 3, chainRange: 46, stun: 0, vsBig: 0, pierce: false, camo: false },
    paths: [
      { name: 'Long Chain', tiers: [
        { name: 'Extra Link', desc: 'Chains to 1 more enemy', cost: 260, mod: { chains: 1 } },
        { name: 'Fast Arc', desc: 'Fires faster and chains 1 more', cost: 560, mod: { chains: 1, cdMul: 80 } },
        { name: 'Storm Chain', desc: 'Chains to 2 more enemies, more range', cost: 1750, mod: { chains: 2, range: 10 } },
        { name: 'Signal Storm', desc: 'Chains to 3 more, fires much faster, adds 1 damage', cost: 5300, mod: { chains: 3, cdMul: 65, dmg: 1 } },
      ] },
      { name: 'High Voltage', tiers: [
        { name: 'Static Shock', desc: 'Briefly stuns enemies it hits', cost: 280, mod: { stun: 14 } },
        { name: 'Cloud Breaker', desc: 'Heavy shock damage to FUD Clouds', cost: 620, mod: { vsBig: 2, stun: 6 } },
        { name: 'Armor Surge', desc: 'Shock pierces armor and hits armored targets harder', cost: 1950, mod: { pierce: true, vsBig: 3, stun: 8 } },
        { name: 'Overload', desc: 'Massive shock to bosses and armored targets, longer stun', cost: 5600, mod: { vsBig: 8, stun: 16, dmg: 2 } },
      ] },
    ],
  },
  correction: {
    name: 'Correction Notice', role: 'Thermal burn projector', cost: 380, accent: '#FB923C',
    base: { range: 88, dmg: 3, cd: 52, burn: 1, burnTicks: 90, burnEvery: 18, splash: 0, melt: 0, spread: 0, slowBurn: 0, pierce: true, camo: false, vsArmor: 1 },
    paths: [
      { name: 'Deep Burn', tiers: [
        { name: 'Hotter Notice', desc: 'Burn deals more damage over time', cost: 180, mod: { burn: 1 } },
        { name: 'Lasting Ember', desc: 'Burn lasts longer and ticks faster', cost: 360, mod: { burnTicks: 50, burnEvery: -4 } },
        { name: 'Armor Melt', desc: 'Burn melts 1 armor while it lasts', cost: 1400, mod: { melt: 1, burn: 1 } },
        { name: 'Ember Spread', desc: 'Burning enemies spread embers on death', cost: 4500, mod: { spread: 1, burn: 1 } },
      ] },
      { name: 'Thermal Field', tiers: [
        { name: 'Wider Heat', desc: 'Adds a small thermal splash', cost: 200, mod: { splash: 18 } },
        { name: 'Long Burn', desc: 'Burn duration and splash grow', cost: 420, mod: { burnTicks: 60, splash: 8 } },
        { name: 'Slow Burn', desc: 'Burning enemies move slower', cost: 1500, mod: { slowBurn: 25, splash: 6 } },
        { name: 'Thermal Bloom', desc: 'Large splash and a long slow burn', cost: 5000, mod: { splash: 16, burnTicks: 70, slowBurn: 15 } },
      ] },
    ],
  },
  redflag: {
    name: 'Red Flag Desk', role: 'Armor strip and damage mark', cost: 340, accent: '#F87171',
    base: { range: 84, cd: 68, dmg: 1, markAmp: 28, markTicks: 130, strip: 0, marks: 2, camo: false, slow: 0 },
    paths: [
      { name: 'Hard Flag', tiers: [
        { name: 'Sharper Mark', desc: 'Marked enemies take more damage', cost: 180, mod: { markAmp: 12, dmg: 1 } },
        { name: 'Armor Strip', desc: 'Marks strip 1 armor', cost: 380, mod: { strip: 1 } },
        { name: 'Expose', desc: 'Scans reveal hidden enemies', cost: 1280, mod: { camo: true, markAmp: 6 } },
        { name: 'Full Flag', desc: 'Max damage amp and deeper armor strip', cost: 4200, mod: { markAmp: 12, strip: 1, dmg: 1 } },
      ] },
      { name: 'Wide Scan', tiers: [
        { name: 'Wider Scan', desc: 'Larger scan radius', cost: 190, mod: { range: 16 } },
        { name: 'Crowd Flag', desc: 'Marks more enemies each pulse', cost: 400, mod: { marks: 2, range: 8 } },
        { name: 'Disrupt', desc: 'Marked enemies are briefly slowed', cost: 1450, mod: { slow: 30, marks: 1 } },
        { name: 'Wide Net', desc: 'Huge scan, more marks, stronger disrupt', cost: 4600, mod: { range: 18, marks: 3, slow: 15 } },
      ] },
    ],
  },
  verifier: {
    name: 'Source Verifier', role: 'Long range railgun sniper', cost: 480, accent: '#A3E635',
    base: { range: 142, dmg: 8, cd: 88, pierce: true, camo: true, crit: 0, vsBoss: 0, line: 0, shred: 0 },
    paths: [
      { name: 'Heavy Rail', tiers: [
        { name: 'Heavy Round', desc: 'Adds 4 rail damage', cost: 220, mod: { dmg: 4 } },
        { name: 'Boss Sight', desc: 'Bonus damage to bosses', cost: 480, mod: { vsBoss: 6, dmg: 2 } },
        { name: 'Critical Rail', desc: 'Rail shots can crit', cost: 1600, mod: { crit: 5, dmg: 4 } },
        { name: 'Final Check', desc: 'Huge boss killer damage', cost: 6100, mod: { dmg: 14, vsBoss: 10 } },
      ] },
      { name: 'Rapid Verify', tiers: [
        { name: 'Faster Cycle', desc: 'Fires faster and adds 1 damage', cost: 200, mod: { cdMul: 70, dmg: 1 } },
        { name: 'Line Pierce', desc: 'Rail hits enemies along the shot line', cost: 460, mod: { line: 1, cdMul: 85, dmg: 2 } },
        { name: 'Shield Shred', desc: 'Shreds shields and fires faster', cost: 1550, mod: { shred: 1, cdMul: 80, dmg: 2 } },
        { name: 'Rapid Rail', desc: 'Very fast fire and stronger line pierce', cost: 5200, mod: { cdMul: 65, line: 1, shred: 1, dmg: 3 } },
      ] },
    ],
  },
};
export const TOWER_IDS = ['fact', 'source', 'note', 'boost', 'research', 'arc', 'correction', 'redflag', 'verifier'];
// Dec 26, 2026: the tray offers 6 towers. TOWER_IDS keeps the original 9 in their original order because
// save codes and the action log store tower types by name and validate them against TOWER_IDS, so saves
// that already contain Research Desk, Correction Notice or Red Flag Desk still load and keep playing.
export const PLAYABLE_TOWERS = ['fact', 'note', 'source', 'boost', 'arc', 'verifier'];
export const RETIRED_TOWERS = ['research', 'correction', 'redflag'];

export function towerStats(t) {
  const def = TOWERS[t.type];
  const s = Object.assign({}, def.base);
  for (let p = 0; p < 2; p++) {
    const tiers = def.paths[p].tiers;
    for (let k = 0; k < t.tiers[p]; k++) {
      const m = tiers[k].mod;
      for (const key in m) {
        const v = m[key];
        if (typeof v === 'boolean') s[key] = s[key] || v;
        else if (key === 'cdMul') s.cd = Math.max(4, Math.round((s.cd * v) / 100));
        else s[key] = (s[key] || 0) + v;
      }
    }
  }
  if (s.burnEvery) s.burnEvery = Math.max(8, s.burnEvery);
  const oc = t.oc || 0;
  if (oc) {
    if (t.type === 'fact') { s.dmg += oc; s.cd = Math.max(4, Math.round((s.cd * (100 - 7 * oc)) / 100)); }
    else if (t.type === 'source') { s.dmg += 2 * oc; s.splash = (s.splash || 0) + 5 * oc; }
    else if (t.type === 'note') { s.slowPct = Math.min(80, (s.slowPct || 0) + 5 * oc); s.freeze = (s.freeze || 0) + 8 * oc; if (oc >= 2) s.pierceSlow = true; }
    else if (t.type === 'arc') { s.dmg += oc; s.chains += oc; }
    else if (t.type === 'boost') { s.auraRate = (s.auraRate || 0) + 3 * oc; if (oc >= 2) s.auraDmg = (s.auraDmg || 0) + 1; s.income += 10 * oc; }
    else if (t.type === 'research') { s.income += 14 * oc; if (s.trickle) s.trickle += oc; }
    else if (t.type === 'correction') { s.burn = (s.burn || 0) + oc; s.dmg += oc + (oc >= 2 ? 1 : 0); s.vsArmor = (s.vsArmor || 0) + oc; }
    else if (t.type === 'redflag') { s.markAmp = Math.min(80, (s.markAmp || 0) + 6 * oc); s.range += 4 * oc; s.dmg = (s.dmg || 0) + (oc >= 3 ? 1 : 0); if (oc >= 3) s.marks = (s.marks || 1) + 1; }
    else if (t.type === 'verifier') { s.dmg += 4 * oc; s.cd = Math.max(4, Math.round((s.cd * (100 - 8 * oc)) / 100)); s.vsBoss = (s.vsBoss || 0) + 2 * oc; }
    s.range += oc * 2;
  }
  // Wider board (Dec 26, 2026): the map is stretched horizontally by WORLD_W / 360. Tower reach grows by
  // a quarter of that stretch (about 7% at 460 wide). Bot bench: strong clears 100 with 6/6 wins and
  // about 22 lives lost, matching the old 360-wide map (about 21 lost); full scaling made it much easier.
  for (const k of ['range', 'splash', 'chainRange']) if (s[k]) s[k] = Math.round((s[k] * (360 + (WORLD_W - 360) * 0.25)) / 360);
  return s;
}

export function isTowerMaxed(t) {
  const a = t.tiers[0], b = t.tiers[1];
  return (a >= 4 && b >= 2) || (b >= 4 && a >= 2);
}

// ---------- Enemies ----------
// hp is layers. On death a layered enemy releases its children (Bloons style peeling).
export const ENEMIES = {
  whisper:  { name: 'Whisper', hp: 1, speed: 72, leak: 1, reward: 1, r: 6, child: null, n: 0 },
  rumor:    { name: 'Rumor', hp: 1, speed: 58, leak: 1, reward: 1, r: 8, child: 'whisper', n: 2 },
  noise:    { name: 'Noise', hp: 1, speed: 48, leak: 2, reward: 2, r: 11, child: 'rumor', n: 2 },
  fud:      { name: 'FUD Cloud', hp: 3, speed: 40, leak: 2, reward: 2, r: 12, child: null, n: 0 },
  spam:     { name: 'Spam Bot', hp: 1, speed: 104, leak: 1, reward: 1, r: 7, child: null, n: 0 },
  headline: { name: 'Fake Headline', hp: 8, speed: 34, leak: 4, reward: 6, r: 13, child: null, n: 0, armor: 2 },
  echo:     { name: 'Echo', hp: 6, speed: 38, leak: 3, reward: 5, r: 12, child: null, n: 0 },
  deepfake: { name: 'Deepfake', hp: 4, speed: 52, leak: 3, reward: 4, r: 11, child: null, n: 0, hidden: true },
  botnet:   { name: 'Botnet Swarm', hp: 2, speed: 90, leak: 1, reward: 1, r: 9, child: null, n: 0, swarm: true },
  astroturf:{ name: 'Astroturf Shield', hp: 5, speed: 40, leak: 2, reward: 3, r: 12, child: null, n: 0, shield: true },
  ragebait: { name: 'Rage Bait', hp: 12, speed: 38, leak: 4, reward: 5, r: 13, child: null, n: 0 },
  firewall: { name: 'Firewall', hp: 14, speed: 30, leak: 5, reward: 7, r: 14, child: null, n: 0, armor: 5 },
  copycat:  { name: 'Copycat', hp: 7, speed: 52, leak: 3, reward: 4, r: 12, child: 'copydecoy', n: 2 },
  copydecoy:{ name: 'Copycat Decoy', hp: 2, speed: 92, leak: 1, reward: 1, r: 8, child: null, n: 0 },
  drumbeat:   { name: 'The Drumbeat', hp: 560, speed: 20, leak: 40, reward: 250, r: 24, child: null, n: 0, boss: true },
  echochamber:{ name: 'Echo Chamber', hp: 2800, speed: 20, leak: 60, reward: 600, r: 26, child: null, n: 0, boss: true },
  juggernaut: { name: 'Deepfake Juggernaut', hp: 4000, speed: 21, leak: 80, reward: 1200, r: 28, child: null, n: 0, boss: true, armor: 3 },
  blackout:   { name: 'Blackout Signal', hp: 11800, speed: 15, leak: 100, reward: 2800, r: 30, child: null, n: 0, boss: true, armor: 3 },
};

// ---------- Waves ----------
// Hand tuned opening, then a formula curve to 100, then Endless.
const OPENING = [
  [['fud', 8, 50]],
  [['fud', 12, 42]],
  [['fud', 8, 40], ['noise', 4, 60]],
  [['noise', 8, 50], ['spam', 6, 24]],
  [['fud', 12, 34], ['noise', 6, 50], ['spam', 8, 22]],
  [['headline', 1, 120], ['noise', 8, 46], ['fud', 8, 34]],
  [['spam', 12, 22], ['noise', 8, 44], ['headline', 1, 120]],
  [['echo', 2, 150], ['noise', 10, 40], ['fud', 10, 30]],
  [['deepfake', 4, 70], ['noise', 10, 40], ['spam', 10, 18]],
  [['headline', 4, 90], ['echo', 2, 140], ['noise', 12, 36]],
  [['deepfake', 6, 60], ['spam', 20, 14], ['headline', 3, 90], ['noise', 10, 36]],
];

export function waveGroups(seed, wave) {
  const rng = mulberry32((seed ^ Math.imul(wave, 0x9e3779b1)) >>> 0);
  const jit = (n, pct) => Math.max(1, n + Math.floor((rng() % (2 * pct + 1))) - pct);
  let groups;
  if (wave <= OPENING.length) groups = OPENING[wave - 1].map((g) => g.slice());
  else {
    const w = wave;
    groups = [];
    const boss = BOSS_WAVES[w];
    const ew = Math.min(w, 100);
    groups.push(['noise', jit(7 + Math.floor(ew * 0.52), 2), Math.max(12, 38 - Math.floor(ew / 4))]);
    if (w % 2 === 0) groups.push(['fud', jit(7 + Math.floor(ew * 0.3), 2), 24]);
    if (w % 3 !== 1) groups.push(['spam', jit(10 + Math.floor(ew * 0.46), 3), Math.max(7, 17 - Math.floor(ew / 12))]);
    if (w >= 14) groups.push(['headline', Math.min(16, 1 + Math.floor((ew - 6) / 5)), Math.max(36, 86 - ew)]);
    if (w >= 16 && w % 4 === 0) groups.push(['echo', Math.min(10, 1 + Math.floor(ew / 14)), 110]);
    if (w >= 18 && w % 3 === 0) groups.push(['deepfake', Math.min(18, 3 + Math.floor(ew / 8)), 46]);
    if (w >= 20) groups.push(['botnet', jit(5 + Math.floor((ew - 16) * 0.22), 2), 16]);
    if (w >= 32 && w % 2 === 0) groups.push(['astroturf', Math.min(8, 1 + Math.floor((ew - 28) / 12)), 64]);
    if (w > 40) groups.push(['rumor', jit(12 + Math.floor(ew * 0.34), 3), 14]);
    if (w >= 45 && w % 3 !== 0) groups.push(['ragebait', Math.min(7, 1 + Math.floor((ew - 40) / 14)), 72]);
    if (w >= 58 && w % 2 === 1) groups.push(['firewall', Math.min(7, 1 + Math.floor((ew - 52) / 10)), 82]);
    if (w >= 66 && w % 4 === 2) groups.push(['copycat', Math.min(8, 1 + Math.floor((ew - 60) / 9)), 64]);
    if (w === 13) { groups.push(['fud', 10, 32]); groups.push(['spam', 8, 20]); }
    if (w === 15) { groups.push(['headline', 2, 80]); groups.push(['noise', 6, 36]); }
    if (w === 19) { groups.push(['headline', 3, 70]); groups.push(['fud', 8, 28]); }
    if (w === 35) { groups.push(['headline', 4, 58]); groups.push(['echo', 2, 110]); }
    if (boss) groups.push([boss, 1, 60]);
    if (w > 100) {
      // Endless Freeplay: keep growing, milestone bosses return every 10 waves.
      const k = w - 100;
      groups.push(['noise', 20 + k, 12]);
      groups.push(['headline', 6 + Math.floor(k / 3), 40]);
      if (k % 10 === 0) groups.push([['drumbeat', 'echochamber', 'juggernaut', 'blackout'][Math.floor(k / 10 - 1) % 4], 1 + Math.floor(k / 40), 90]);
    }
  }
  // Layer toughness grows slowly in the late game: Noise gains extra layers.
  return groups;
}

// Waves 1-3 stay at base speed. The opening creeps, then the track accelerates
// through the midgame so a sloppy board leaks before the late bosses.
// Boss scales rise through wave 75. Wave 100 eases that multiplier so the
// long Blackout fight stays beatable for a prepared board.
export function speedScale(wave, type) {
  if (wave <= 3) return 100;
  const w = Math.min(wave, 100);
  if (ENEMIES[type].boss) {
    if (w <= 25) return 110;
    if (w <= 50) return 116;
    if (w <= 75) return 120;
    return 100;
  }
  if (w <= 16) return 100 + Math.floor((w - 3) / 2);
  if (w <= 24) return 106 + (w - 16) * 2;
  if (w <= 48) return 122 + (w - 24) * 4;
  // Ease the late multiplier so wave 100 sprinters stay catchable.
  return 218 - Math.floor((w - 48) * 28 / 52);
}

export function hpScale(wave, type) {
  const e = ENEMIES[type];
  if (e.boss) {
    if (wave > 100) return Math.round(e.hp * (1 + (wave - 100) * 0.12));
    return e.hp;
  }
  let hp = e.hp;
  if (wave > 12) {
    const w = Math.min(wave, 100);
    // Waves 1-12 stay at base HP. Mid and late ramps are steeper so thin layouts leak.
    const earlyT = (Math.min(w, 30) - 12) / 18;
    let mul = 1 + 0.70 * earlyT;
    if (w > 30) {
      const t = (w - 30) / 70;
      mul *= 1 + 1.8 * t + 14 * t * t * t;
    }
    hp = Math.max(e.hp, Math.round(hp * mul));
  }
  if (wave > 100) hp = Math.round(hp * (1 + (wave - 100) * 0.085));
  return hp;
}

export function killReward(wave, type) {
  const def = ENEMIES[type];
  let bonus = 0;
  if (wave > 25) bonus = 1;
  if (wave > 70) bonus = 2;
  if (wave > 100) bonus = 2 + Math.floor((wave - 100) / 30);
  if (def.reward <= 1) bonus = 0;
  if (def.boss) return def.reward + bonus * 8;
  return def.reward + bonus;
}

export const BOOST_INCOME_WEIGHTS = [100, 100, 70, 50, 35, 25];
export const INTEREST_RATE_CAP = 160;
export const OVERCLOCK_COSTS = [3200, 8200, 14000];
export const MOVE_FEE = 45;
export const MOVE_CD = 8 * 60;
export function moveFee(g) {
  if (!g || g.phase !== 'wave') return 0;
  const w = Math.max(1, g.wave || 1);
  return MOVE_FEE + Math.floor((w - 1) * 1.6);
}
export const LATE_INCOME_START = 60;
export const ABILITIES = {
  orbital: { name: 'Orbital Strike', cost: 1800, cd: 40 * 60, radius: Math.round(82 * (360 + (WORLD_W - 360) * 0.25) / 360) },
  emp: { name: 'EMP Slow', cost: 900, cd: 30 * 60, slowPct: 55, ticks: 200 },
  repair: { name: 'Signal Repair', cost: 1200, cd: 46 * 60, heal: 12 },
};
export const ABILITY_IDS = ['orbital', 'emp', 'repair'];

// ---------- State ----------
export function createGame(opts) {
  opts = opts || {};
  const seed = (opts.seed >>> 0) || dailySeed(opts.dayKey || '2026-12-19');
  return {
    v: SIM_VERSION, seed, mode: opts.mode || 'daily',
    tick: 0, wave: 0, phase: 'build', endless: false,
    focus: START_FOCUS, lives: START_LIVES, score: 0, kills: 0, leaks: 0,
    towers: [], enemies: [], shots: [],
    nextId: 1, nextTowerId: 1,
    spawnQueue: [], waveTick: 0, bossWavePending: false,
    rngState: seed >>> 0, wavesCleared: 0, bossKills: 0,
    log: [], events: [], livesLostThisWave: 0, peakEnemies: 0,
    padsUnlocked: BASE_PAD_COUNT,
    abilityCd: { orbital: 0, emp: 0, repair: 0 },
    moveCd: 0,
  };
}

export function padOpen(g, pad) {
  return pad >= 0 && pad < (g.padsUnlocked || BASE_PAD_COUNT) && pad < PADS.length;
}

function rngNext(g) {
  let a = g.rngState >>> 0;
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  g.rngState = a;
  return (t ^ (t >>> 14)) >>> 0;
}

function ev(g, e) { if (g.events.length < 400) g.events.push(e); }

export function padTower(g, pad) { return g.towers.find((t) => t.pad === pad) || null; }

export function upgradeCost(g, t, path) {
  const tier = t.tiers[path];
  if (tier >= 4) return null;
  let cost = TOWERS[t.type].paths[path].tiers[tier].cost;
  // Focus Surge discount from nearby boosters
  let disc = 0;
  for (const b of g.towers) {
    if (b.type !== 'boost' || b === t) continue;
    const bs = towerStats(b);
    if (bs.discount && dist2Pads(b.pad, t.pad) <= (bs.range * FP) ** 2) disc = Math.max(disc, bs.discount);
  }
  if (disc) cost = Math.round((cost * (100 - disc)) / 100);
  return cost;
}
function dist2Pads(a, b) {
  const dx = (PADS[a][0] - PADS[b][0]) * FP, dy = (PADS[a][1] - PADS[b][1]) * FP;
  return dx * dx + dy * dy;
}

// Crosspath rule: once one path reaches tier 3, the other path stops at tier 2.
export function canUpgrade(g, t, path) {
  if (t.tiers[path] >= 4) return { ok: false, why: 'Max tier' };
  const other = 1 - path;
  if (t.tiers[other] >= 3 && t.tiers[path] >= 2) return { ok: false, why: 'Crosspath stops at tier 2' };
  const cost = upgradeCost(g, t, path);
  if (g.focus < cost) return { ok: false, why: 'Not enough Focus', cost };
  return { ok: true, cost };
}

export function canMove(g, from, to) {
  from = from | 0; to = to | 0;
  const t = padTower(g, from);
  if (!t) return { ok: false, why: 'No tower' };
  if (g.phase !== 'build' && g.phase !== 'wave') return { ok: false, why: 'Cannot move now' };
  if (!padOpen(g, to)) return { ok: false, why: 'Pad locked' };
  if (from === to) return { ok: false, why: 'Same pad' };
  if (padTower(g, to)) return { ok: false, why: 'Pad occupied' };
  if (g.phase === 'wave' && (g.moveCd || 0) > 0) return { ok: false, why: 'Move cooling down', cost: moveFee(g), cd: g.moveCd };
  const cost = moveFee(g);
  if (g.focus < cost) return { ok: false, why: 'Not enough Focus', cost };
  return { ok: true, cost };
}

export function canOverclock(g, t) {
  if (!t) return { ok: false, why: 'No tower' };
  if (!isTowerMaxed(t)) return { ok: false, why: 'Max tower (4/2) to unlock' };
  const oc = t.oc || 0;
  if (oc >= 3) return { ok: false, why: 'Max Overclock' };
  const cost = OVERCLOCK_COSTS[oc];
  if (g.focus < cost) return { ok: false, why: 'Not enough Focus', cost };
  return { ok: true, cost };
}

export function canUnlockPad(g, pad) {
  pad = pad | 0;
  if (pad < BASE_PAD_COUNT || pad >= PADS.length) return { ok: false, why: 'Unknown pad' };
  if (padOpen(g, pad)) return { ok: false, why: 'Already unlocked' };
  if (pad === BASE_PAD_COUNT + 1 && !padOpen(g, BASE_PAD_COUNT)) return { ok: false, why: 'Unlock the first extra pad first' };
  const idx = pad - BASE_PAD_COUNT;
  const cost = EXTRA_PAD_COSTS[idx];
  if ((g.wavesCleared || 0) < EXTRA_PAD_WAVES[idx]) return { ok: false, why: 'Available from wave ' + EXTRA_PAD_WAVES[idx], cost };
  if (g.focus < cost) return { ok: false, why: 'Not enough Focus', cost };
  return { ok: true, cost };
}

export function canAbility(g, id) {
  const def = ABILITIES[id];
  if (!def) return { ok: false, why: 'Unknown ability' };
  if (g.phase === 'lost' || g.phase === 'won') return { ok: false, why: 'Run over' };
  if (id !== 'repair' && g.phase !== 'wave') return { ok: false, why: 'Use during a wave' };
  if (id === 'repair' && g.phase !== 'wave' && g.phase !== 'build') return { ok: false, why: 'Cannot repair now' };
  const cd = (g.abilityCd && g.abilityCd[id]) || 0;
  if (cd > 0) return { ok: false, why: 'Cooling down', cost: def.cost, cd };
  if (id === 'repair' && g.lives >= START_LIVES) return { ok: false, why: 'Signal is full', cost: def.cost };
  if (id !== 'repair' && g.phase === 'wave' && !g.enemies.length && !g.spawnQueue.length) return { ok: false, why: 'No targets', cost: def.cost };
  if (g.focus < def.cost) return { ok: false, why: 'Not enough Focus', cost: def.cost };
  return { ok: true, cost: def.cost };
}

export function recycleValue(t, g) {
  let pct = RECYCLE_PCT;
  if (g) for (const r of g.towers) if (r.type === 'research' && r !== t) pct += towerStats(r).recycleBonus || 0;
  pct = Math.min(90, pct);
  return Math.floor((t.spent * pct) / 100);
}

export function isBossWave(w) { return !!BOSS_WAVES[w] || (w > 100 && (w - 100) % 10 === 0); }

// Actions: { t: tick, op: 'place'|'upgrade'|'recycle'|'start'|'endless', pad, type, path }
// Returns true if applied.
export function applyAction(g, a, record) {
  if (g.phase === 'lost') return false;
  let ok = false;
  if (a.op === 'place') {
    const pad = a.pad | 0;
    if (padOpen(g, pad) && TOWERS[a.type] && !padTower(g, pad) && g.focus >= TOWERS[a.type].cost) {
      g.focus -= TOWERS[a.type].cost;
      g.towers.push({ id: g.nextTowerId++, pad, type: a.type, tiers: [0, 0], spent: TOWERS[a.type].cost, cd: 0, angle: 0, pulse: 0, pops: 0, oc: 0, target: 'first' });
      ok = true; ev(g, { k: 'place', pad, type: a.type });
    }
  } else if (a.op === 'upgrade') {
    const t = padTower(g, a.pad | 0);
    const path = a.path | 0;
    if (t && (path === 0 || path === 1)) {
      const c = canUpgrade(g, t, path);
      if (c.ok) { g.focus -= c.cost; t.spent += c.cost; t.tiers[path]++; ok = true; ev(g, { k: 'upgrade', pad: t.pad, path, tier: t.tiers[path] }); }
    }
  } else if (a.op === 'recycle') {
    const t = padTower(g, a.pad | 0);
    if (t) { g.focus += recycleValue(t, g); g.towers = g.towers.filter((x) => x !== t); ok = true; ev(g, { k: 'recycle', pad: t.pad }); }
  } else if (a.op === 'move') {
    const from = a.pad | 0, to = a.path | 0;
    const t = padTower(g, from);
    const c = canMove(g, from, to);
    if (t && c.ok) {
      g.focus -= c.cost; t.spent += c.cost; t.pad = to; ok = true;
      if (g.phase === 'wave') g.moveCd = MOVE_CD;
      ev(g, { k: 'move', from, to, cost: c.cost });
    }
  } else if (a.op === 'start') {
    if (g.phase === 'build') { startWave(g); ok = true; }
  } else if (a.op === 'endless') {
    if (g.phase === 'won') { g.phase = 'build'; g.endless = true; ok = true; ev(g, { k: 'endless' }); }
  } else if (a.op === 'overclock') {
    const t = padTower(g, a.pad | 0);
    const c = canOverclock(g, t);
    if (c.ok) { g.focus -= c.cost; t.spent += c.cost; t.oc = (t.oc || 0) + 1; ok = true; ev(g, { k: 'overclock', pad: t.pad, oc: t.oc }); }
  } else if (a.op === 'unlock') {
    const pad = a.pad | 0;
    const c = canUnlockPad(g, pad);
    if (c.ok) { g.focus -= c.cost; g.padsUnlocked = pad + 1; ok = true; ev(g, { k: 'unlock', pad }); }
  } else if (a.op === 'ability') {
    ok = applyAbility(g, a.type);
  } else if (a.op === 'target') {
    const t = padTower(g, a.pad | 0);
    const mode = TARGET_MODES[a.path | 0];
    if (t && mode) { t.target = mode; ok = true; ev(g, { k: 'target', pad: t.pad, mode }); }
  }
  if (ok && record !== false) g.log.push([g.tick, a.op, a.pad === undefined ? -1 : a.pad | 0, a.type || '', a.path === undefined ? -1 : a.path | 0]);
  return ok;
}

function startWave(g) {
  g.wave++;
  g.phase = 'wave';
  g.waveTick = 0;
  g.livesLostThisWave = 0;
  const groups = waveGroups(g.seed, g.wave);
  const q = [];
  let at = 30;
  for (const [type, count, gap] of groups) {
    const gp = g.wave >= 48 && g.wave <= 100 ? Math.max(4, Math.round(gap * 90 / 100)) : gap;
    for (let i = 0; i < count; i++) { q.push([at, type]); at += gp; }
    at += 40;
  }
  g.spawnQueue = q;
  ev(g, { k: 'wave', wave: g.wave, boss: isBossWave(g.wave) });
}

function spawn(g, type, s, laneHint) {
  const e = ENEMIES[type];
  const lane = laneHint === undefined ? (g.nextId % 5) : laneHint;
  g.enemies.push({
    id: g.nextId++, type, s: s || 0, hp: hpScale(g.wave, type), maxHp: hpScale(g.wave, type), lane,
    slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: speedScale(g.wave, type),
    burn: 0, burnDps: 0, burnEvery: 18, burnTick: 0, melt: 0, spread: 0, slowBurn: 0,
    mark: 0, markAmp: 0, strip: 0, shielded: 0, enraged: 0,
  });
}

function ex(e) { return PATH.xs[Math.max(0, Math.min(PATH.total, e.s))]; }
function ey(e) { return PATH.ys[Math.max(0, Math.min(PATH.total, e.s))]; }

function applyBurn(e, st, src) {
  // Remember which tower lit the burn so its later ticks credit that tower's damage stats.
  if (src) e.burnBy = src.id;
  e.burn = Math.max(e.burn || 0, st.burnTicks || 90);
  e.burnDps = Math.max(e.burnDps || 0, st.burn || 1);
  e.burnEvery = st.burnEvery || 18;
  e.melt = Math.max(e.melt || 0, st.melt || 0);
  e.spread = Math.max(e.spread || 0, st.spread || 0);
  if (st.slowBurn) {
    e.slowBurn = Math.max(e.slowBurn || 0, st.slowBurn);
    e.slow = Math.max(e.slow || 0, e.burn || st.burnTicks || 90);
    e.slowPct = Math.max(e.slowPct || 0, st.slowBurn);
  }
}
function applyMark(e, st) {
  e.mark = Math.max(e.mark || 0, st.markTicks || 120);
  e.markAmp = Math.max(e.markAmp || 0, st.markAmp || 25);
  e.strip = Math.max(e.strip || 0, st.strip || 0);
  if (st.slow) { e.slow = Math.max(e.slow || 0, 28); e.slowPct = Math.max(e.slowPct || 0, st.slow); }
}
function damageEnemy(g, e, dmg, opts) {
  if (e.dead || dmg <= 0) return;
  const def = ENEMIES[e.type];
  opts = opts || {};
  if (e.mark > 0 && e.markAmp) dmg = Math.max(1, Math.round((dmg * (100 + e.markAmp)) / 100));
  if (e.shielded && !opts.shred && !(e.mark > 0)) dmg = Math.max(1, Math.round((dmg * 60) / 100));
  const armor = Math.max(0, (def.armor || 0) - (e.strip || 0) - (e.burn > 0 ? (e.melt || 0) : 0));
  if (armor && !opts.pierce) dmg = Math.max(0, dmg - armor);
  if (armor && opts.vsArmor) dmg += opts.vsArmor;
  e.flash = 2;
  const marked = e.mark > 0;
  const hpBefore = e.hp;
  if (opts.src) ev(g, { k: 'hit', x: ex(e), y: ey(e), src: opts.src });
  if (dmg <= 0) {
    ev(g, { k: 'clank', x: ex(e), y: ey(e) });
    if (opts.by) creditTower(opts.by, 0, false);
    const [cx0, cy0] = enemyXY(e);
    ev(g, { k: 'dmg', x: cx0, y: cy0, id: e.id, d: 0, kind: 'block' });
    return;
  }
  let killed = false;
  while (dmg > 0 && !e.dead) {
    e.hp--; dmg--;
    if (e.hp <= 0) {
      e.dead = true;
      killed = true;
      g.kills++;
      g.score += def.boss ? def.reward : 1 + (def.child ? 1 : 0);
      const reward = killReward(g.wave, e.type);
      g.focus += reward;
      ev(g, { k: 'pop', x: ex(e), y: ey(e), type: e.type, reward, boss: !!def.boss });
      for (const r of g.towers) {
        if (r.type !== 'research') continue;
        const rs = towerStats(r);
        if (!rs.popBonus) continue;
        const [rx, ry] = towerPos(r);
        if ((ex(e) - rx) ** 2 + (ey(e) - ry) ** 2 <= (rs.range * FP) ** 2) { g.focus += rs.popBonus; break; }
      }
      if (def.boss) g.bossKills++;
      if (def.swarm) {
        for (const o of g.enemies) {
          if (o.dead || o === e || o.type !== 'botnet') continue;
          if (Math.abs(o.s - e.s) < 70 * FP) o.boosted = Math.max(o.boosted || 0, 36);
        }
      }
      if (e.spread && e.burn > 0) {
        const [sx, sy] = [ex(e), ey(e)];
        for (const o of g.enemies) {
          if (o.dead || o === e) continue;
          const dx = ex(o) - sx, dy = ey(o) - sy;
          if (dx * dx + dy * dy <= (36 * FP) ** 2) applyBurn(o, { burn: e.burnDps, burnTicks: Math.max(40, e.burn), burnEvery: e.burnEvery, melt: e.melt, spread: 0, slowBurn: 0 }, e.burnBy ? { id: e.burnBy } : null);
        }
      }
      if (def.child) {
        for (let i = 0; i < def.n; i++) {
          spawn(g, def.child, Math.max(0, e.s - i * 10 * FP + 5 * FP), (e.lane + i) % 5);
          const c = g.enemies[g.enemies.length - 1];
          c.slow = e.slow; c.slowPct = e.slowPct;
        }
      }
    }
  }
  // Tower stats: count layers actually removed (overkill is not counted) and the killing blow.
  const dealt = Math.max(0, hpBefore - (killed ? 0 : e.hp));
  if (opts.by) creditTower(opts.by, dealt, killed);
  if (dealt > 0 || killed) {
    const [dx0, dy0] = enemyXY(e);
    const kind = opts.burn ? 'burn' : opts.crit ? 'crit' : marked ? 'mark' : 'hit';
    ev(g, { k: 'dmg', x: dx0, y: dy0, id: e.id, d: dealt, kind, kill: killed });
  }
}

// Per-tower combat stats shown in the placed-tower inspector. Display only: never read by game rules.
function creditTower(t, dealt, killed) {
  t.hits = (t.hits || 0) + 1;
  if (dealt > 0) t.dmg = (t.dmg || 0) + dealt;
  if (killed) t.kills = (t.kills || 0) + 1;
}

export const BOSS_LEAK_CAP = 40;
function leakCost(e) {
  // lives lost = leak value of this enemy plus everything inside it
  const def = ENEMIES[e.type];
  if (def.boss) return BOSS_LEAK_CAP;
  let total = def.leak * Math.max(1, e.hp);
  if (def.child) total = def.leak + def.n * leakOfType(def.child);
  return total;
}
function leakOfType(type) {
  const d = ENEMIES[type];
  if (d.child) return d.leak + d.n * leakOfType(d.child);
  return d.leak * d.hp;
}

function towerPos(t) { return [PADS[t.pad][0] * FP, PADS[t.pad][1] * FP]; }

export function towerAura(g, t) {
  let rate = 0, range = 0, dmg = 0, discount = 0;
  const boosters = [];
  if (!g || !t) return { rate, range, dmg, discount, boosters };
  const combatAllowed = t.type !== 'note' && t.type !== 'boost' && t.type !== 'research';
  const [tx, ty] = towerPos(t);
  for (const b of g.towers) {
    if (b.type !== 'boost' || b === t || b.pad === t.pad || b.jammed > 0) continue;
    const bs = towerStats(b);
    const hasCombat = combatAllowed && !!(bs.auraRate || bs.auraRange || bs.auraDmg);
    const hasDisc = !!bs.discount;
    if (!hasCombat && !hasDisc) continue;
    const [bx, by] = towerPos(b);
    if ((bx - tx) ** 2 + (by - ty) ** 2 <= (bs.range * FP) ** 2) {
      if (hasCombat) {
        rate = Math.max(rate, bs.auraRate || 0);
        range = Math.max(range, bs.auraRange || 0);
        dmg = Math.max(dmg, bs.auraDmg || 0);
      }
      if (hasDisc) discount = Math.max(discount, bs.discount || 0);
      boosters.push(b.pad);
    }
  }
  return { rate, range, dmg, discount, boosters };
}

export function boostedTowerStats(g, t) {
  const base = towerStats(t);
  const aura = towerAura(g, t);
  const range = Math.round((base.range * (100 + aura.range)) / 100);
  const cd = base.cd ? Math.max(3, Math.round((base.cd * (100 - aura.rate)) / 100)) : 0;
  const dmg = base.dmg != null ? base.dmg + aura.dmg : 0;
  const combatBoosted = !!(aura.rate || aura.range || aura.dmg);
  const boosted = combatBoosted || !!aura.discount;
  return { base, aura, dmg, cd, range, discount: aura.discount, boosted, combatBoosted };
}

export function boosterTargets(g, padOrTower, rangeOverride) {
  if (!g) return [];
  const isObjT = typeof padOrTower === 'object' && padOrTower !== null;
  const pad = isObjT ? padOrTower.pad : (padOrTower | 0);
  if (pad < 0 || pad >= PADS.length) return [];
  const range = rangeOverride != null
    ? rangeOverride
    : (isObjT ? towerStats(padOrTower).range : towerStats({ type: 'boost', tiers: [0, 0] }).range);
  const r2 = (range * FP) ** 2;
  const out = [];
  for (const o of g.towers) {
    if (o.pad === pad) continue;
    if (dist2Pads(pad, o.pad) <= r2) {
      const acceptsCombatAura = o.type !== 'boost' && o.type !== 'note' && o.type !== 'research';
      out.push({ tower: o, pad: o.pad, acceptsCombatAura, acceptsDiscount: true });
    }
  }
  return out;
}

function auraFor(g, t) {
  const a = towerAura(g, t);
  return { rate: a.rate, range: a.range, dmg: a.dmg };
}

function visible(e, camo) { return !ENEMIES[e.type].hidden || camo; }

function betterTarget(mode, e, best, tx, ty) {
  if (!best) return true;
  if (mode === 'last') return e.s < best.s || (e.s === best.s && e.id < best.id);
  if (mode === 'strong') return e.hp > best.hp || (e.hp === best.hp && (e.s > best.s || (e.s === best.s && e.id < best.id)));
  if (mode === 'close') {
    const d = (ex(e) - tx) ** 2 + (ey(e) - ty) ** 2;
    const bd = (ex(best) - tx) ** 2 + (ey(best) - ty) ** 2;
    return d < bd || (d === bd && (e.s > best.s || (e.s === best.s && e.id < best.id)));
  }
  return e.s > best.s || (e.s === best.s && e.id < best.id);
}

function pickTarget(g, t, st, range) {
  let best = null;
  const [tx, ty] = towerPos(t);
  const r2 = range * range;
  const mode = TARGET_MODES.includes(t.target) ? t.target : 'first';
  for (const e of g.enemies) {
    if (e.dead) continue;
    if (!visible(e, st.camo)) continue;
    const dx = ex(e) - tx, dy = ey(e) - ty;
    if (dx * dx + dy * dy > r2) continue;
    if (betterTarget(mode, e, best, tx, ty)) best = e;
  }
  return best;
}

function towerRange(g, t, st) {
  const aura = t.type === 'note' ? { rate: 0, range: 0, dmg: 0 } : auraFor(g, t);
  return { aura, range: Math.round((st.range * (100 + aura.range)) / 100) * FP };
}

function trackTurrets(g) {
  for (const t of g.towers) {
    if (!ROTATING_TURRETS.includes(t.type) || t.jammed > 0) continue;
    const st = towerStats(t);
    const { range } = towerRange(g, t, st);
    const target = pickTarget(g, t, st, range);
    t.aim = target ? target.id : 0;
  }
}

function fireTowers(g) {
  for (const t of g.towers) {
    if (t.jammed > 0) { t.jammed--; continue; }
    const st = towerStats(t);
    if (t.type === 'research') {
      if (st.trickle > 0) {
        t.pulse = (t.pulse || 0) + 1;
        if (t.pulse >= st.trickleEvery) {
          t.pulse = 0;
          const lateMul = g.wave > LATE_INCOME_START ? Math.max(58, 100 - Math.round((g.wave - LATE_INCOME_START) * 1.05)) : 100;
          const amount = Math.max(1, Math.floor((st.trickle * lateMul) / 100));
          g.focus += amount; ev(g, { k: 'trickle', pad: t.pad, amount });
        }
      }
      continue;
    }
    if (t.type === 'boost') {
      if (st.pulse > 0) {
        t.pulse--;
        if (t.pulse <= 0) {
          t.pulse = st.pulseCd;
          const [tx, ty] = towerPos(t);
          let hits = 0;
          for (const e of g.enemies) {
            if (e.dead) continue;
            const dx = ex(e) - tx, dy = ey(e) - ty;
            if (dx * dx + dy * dy <= ((st.range + Math.round(20 * (360 + (WORLD_W - 360) * 0.25) / 360)) * FP) ** 2) { damageEnemy(g, e, st.pulse + 0, { pierce: false, src: 'boost', by: t }); hits++; }
          }
          ev(g, { k: 'pulse', pad: t.pad, r: st.range + Math.round(20 * (360 + (WORLD_W - 360) * 0.25) / 360) });
        }
      }
      continue;
    }
    const { aura, range } = towerRange(g, t, st);
    if (t.type === 'note' && st.auraSlow) {
      const [tx, ty] = towerPos(t);
      for (const e of g.enemies) {
        if (e.dead) continue;
        const dx = ex(e) - tx, dy = ey(e) - ty;
        if (dx * dx + dy * dy <= range * range && canSlow(e, st)) { e.slow = Math.max(e.slow, 12); e.slowPct = Math.max(e.slowPct, Math.min(90, st.auraSlow)); }
      }
    }
    const target = pickTarget(g, t, st, range);
    if (ROTATING_TURRETS.includes(t.type)) t.aim = target ? target.id : 0;
    if (t.cd > 0) { t.cd--; continue; }
    if (!target) continue;
    const cd = Math.max(3, Math.round((st.cd * (100 - aura.rate)) / 100));
    t.cd = cd;
    const [tx, ty] = towerPos(t);
    t.aim = target.id;
    if (t.type === 'fact') {
      let dmg = st.dmg + aura.dmg;
      if (st.crit && (rngNext(g) % 100) < 20) dmg *= st.crit > 0 ? 2 : 1;
      const fcrit = dmg > st.dmg + aura.dmg;
      damageEnemy(g, target, dmg, { pierce: st.pierce, vsArmor: st.vsArmor, src: t.type, by: t, crit: fcrit });
      if (st.slowOnHit) { target.slow = 60; target.slowPct = st.slowOnHit; }
      g.shots.push({ k: 'ping', x0: tx, y0: ty, id: target.id, x1: ex(target), y1: ey(target), life: 7, type: t.type, crit: fcrit });
      ev(g, { k: 'fire', type: t.type, pad: t.pad });
    } else if (t.type === 'source') {
      const cx = ex(target), cy = ey(target);
      const sr2 = (st.splash * FP) ** 2;
      for (const e of g.enemies) {
        if (e.dead) continue;
        if (!visible(e, true)) continue;
        const dx = ex(e) - cx, dy = ey(e) - cy;
        if (dx * dx + dy * dy <= sr2) {
          damageEnemy(g, e, st.dmg + aura.dmg, { pierce: true, src: t.type, by: t });
          if (st.stun && !ENEMIES[e.type].boss) e.stun = Math.max(e.stun, st.stun);
          if (st.knock && !ENEMIES[e.type].boss) e.s = Math.max(0, e.s - st.knock * FP / 4 | 0);
        }
      }
      g.shots.push({ k: 'blast', x0: tx, y0: ty, x1: cx, y1: cy, life: 12, r: st.splash, type: t.type });
      ev(g, { k: 'fire', type: t.type, pad: t.pad });
    } else if (t.type === 'arc') {
      const chain = [target];
      let cur = target;
      const cr2 = (st.chainRange * FP) ** 2;
      while (chain.length < st.chains) {
        let best = null, bd = Infinity;
        for (const e of g.enemies) {
          if (e.dead || chain.includes(e)) continue;
          if (!visible(e, st.camo)) continue;
          const dx = ex(e) - ex(cur), dy = ey(e) - ey(cur);
          const d = dx * dx + dy * dy;
          if (d <= cr2 && (d < bd || (d === bd && best && e.id < best.id))) { best = e; bd = d; }
        }
        if (!best) break;
        chain.push(best); cur = best;
      }
      const pts = [[tx, ty]];
      for (const e of chain) {
        const def = ENEMIES[e.type];
        let dmg = st.dmg + aura.dmg;
        if (st.vsBig && (e.type === 'fud' || def.armor || def.boss)) dmg += st.vsBig;
        damageEnemy(g, e, dmg, { pierce: st.pierce, src: 'arc', by: t });
        if (st.stun && !e.dead) {
          if (def.boss) { e.slow = Math.max(e.slow, st.stun); e.slowPct = Math.max(e.slowPct, 30); }
          else e.stun = Math.max(e.stun, st.stun);
        }
        pts.push([ex(e), ey(e)]);
      }
      g.shots.push({ k: 'arc', pts, life: 9, type: 'arc' });
      ev(g, { k: 'fire', type: 'arc', pad: t.pad });
    } else if (t.type === 'correction') {
      let dmg = st.dmg + aura.dmg;
      damageEnemy(g, target, dmg, { pierce: st.pierce, vsArmor: st.vsArmor, src: t.type, by: t });
      applyBurn(target, st, t);
      if (st.splash) {
        const sr2 = (st.splash * FP) ** 2;
        const cx = ex(target), cy = ey(target);
        for (const e of g.enemies) {
          if (e.dead || e === target) continue;
          const dx = ex(e) - cx, dy = ey(e) - cy;
          if (dx * dx + dy * dy <= sr2) { damageEnemy(g, e, Math.max(1, dmg - 1), { pierce: st.pierce, vsArmor: st.vsArmor, src: t.type, by: t }); applyBurn(e, st, t); }
        }
      }
      g.shots.push({ k: 'ember', x0: tx, y0: ty, id: target.id, x1: ex(target), y1: ey(target), life: 8, type: t.type });
      ev(g, { k: 'fire', type: t.type, pad: t.pad });
    } else if (t.type === 'redflag') {
      const [tx2, ty2] = towerPos(t);
      const marked = [];
      for (const e of g.enemies) {
        if (e.dead) continue;
        if (!visible(e, st.camo)) continue;
        const dx = ex(e) - tx2, dy = ey(e) - ty2;
        if (dx * dx + dy * dy <= range * range) marked.push(e);
      }
      const mode = TARGET_MODES.includes(t.target) ? t.target : 'first';
      marked.sort((a, b) => {
        if (betterTarget(mode, a, b, tx2, ty2) && !betterTarget(mode, b, a, tx2, ty2)) return -1;
        if (betterTarget(mode, b, a, tx2, ty2) && !betterTarget(mode, a, b, tx2, ty2)) return 1;
        return a.id - b.id;
      });
      const n = Math.max(1, st.marks || 1);
      for (let i = 0; i < marked.length && i < n; i++) {
        applyMark(marked[i], st);
        if (st.dmg) damageEnemy(g, marked[i], st.dmg + aura.dmg, { pierce: false, src: t.type, by: t });
      }
      ev(g, { k: 'flag', pad: t.pad, r: range / FP });
      ev(g, { k: 'fire', type: t.type, pad: t.pad });
    } else if (t.type === 'verifier') {
      let dmg = st.dmg + aura.dmg;
      if (ENEMIES[target.type].boss) dmg += st.vsBoss || 0;
      const vcrit = !!st.crit && (rngNext(g) % 100) < 20;
      if (vcrit) dmg *= 2;
      const shredBonus = (st.shred || 0) * 2;
      damageEnemy(g, target, dmg, { pierce: true, shred: !!st.shred, vsArmor: shredBonus, src: t.type, by: t, crit: vcrit });
      if (st.line) {
        const ax = tx, ay = ty, bx = ex(target), by = ey(target);
        const vx = bx - ax, vy = by - ay;
        const len2 = vx * vx + vy * vy || 1;
        const lineMul = st.line >= 2 ? 0.85 : 0.6;
        const lineWidth = (10 + (st.line - 1) * 3) * FP;
        const lw2 = lineWidth * lineWidth;
        for (const e of g.enemies) {
          if (e.dead || e === target) continue;
          if (!visible(e, true)) continue;
          const wx = ex(e) - ax, wy = ey(e) - ay;
          const tline = Math.max(0, Math.min(1, (wx * vx + wy * vy) / len2));
          const px = ax + vx * tline, py = ay + vy * tline;
          const dx = ex(e) - px, dy = ey(e) - py;
          if (dx * dx + dy * dy <= lw2) damageEnemy(g, e, Math.max(1, Math.round(dmg * lineMul)), { pierce: true, shred: !!st.shred, vsArmor: shredBonus, src: t.type, by: t, crit: vcrit });
        }
      }
      g.shots.push({ k: 'rail', x0: tx, y0: ty, id: target.id, x1: ex(target), y1: ey(target), life: 8, type: t.type, line: st.line || 0, crit: vcrit });
      ev(g, { k: 'fire', type: t.type, pad: t.pad });
    } else if (t.type === 'note') {
      const [tx2, ty2] = towerPos(t);
      for (const e of g.enemies) {
        if (e.dead) continue;
        const dx = ex(e) - tx2, dy = ey(e) - ty2;
        if (dx * dx + dy * dy <= range * range) {
          if (st.dmg) damageEnemy(g, e, st.dmg, { pierce: false, src: t.type, by: t });
          if (canSlow(e, st)) {
            e.slow = Math.max(e.slow, st.slowTicks); e.slowPct = Math.max(e.slowPct, st.slowPct);
            if (st.freeze && !ENEMIES[e.type].boss) e.frozen = Math.max(e.frozen, st.freeze);
            else if (st.freeze && ENEMIES[e.type].boss) e.slow = Math.max(e.slow, st.freeze);
          }
        }
      }
      ev(g, { k: 'note', pad: t.pad, r: range / FP });
      ev(g, { k: 'fire', type: t.type, pad: t.pad });
    }
  }
}
function tickStatuses(g) {
  for (const e of g.enemies) {
    e.shielded = 0;
    if (e.mark > 0) e.mark--;
    if (e.mark <= 0) { e.markAmp = 0; e.strip = 0; }
  }
  for (const src of g.enemies) {
    if (src.dead || src.type !== 'astroturf' || src.mark > 0) continue;
    const [sx, sy] = [ex(src), ey(src)];
    for (const e of g.enemies) {
      if (e.dead) continue;
      const dx = ex(e) - sx, dy = ey(e) - sy;
      if (dx * dx + dy * dy <= (42 * FP) ** 2) e.shielded = 1;
    }
  }
  for (const e of g.enemies) {
    if (e.dead) continue;
    if (!(e.burn > 0)) { e.slowBurn = 0; continue; }
    e.burn--;
    e.burnTick = (e.burnTick || 0) + 1;
    if (e.burnTick >= (e.burnEvery || 18)) {
      e.burnTick = 0;
      damageEnemy(g, e, e.burnDps || 1, { pierce: true, src: 'correction', burn: true, by: e.burnBy ? g.towers.find((x) => x.id === e.burnBy) : null });
    }
    if (e.burn > 0 && e.slowBurn) {
      e.slow = Math.max(e.slow || 0, e.burn);
      e.slowPct = Math.max(e.slowPct || 0, e.slowBurn);
    } else if (e.burn <= 0) e.slowBurn = 0;
  }
}
function canSlow(e, st) { return !ENEMIES[e.type].armor || st.pierceSlow; }

function bossAbilities(g, e) {
  const def = ENEMIES[e.type];
  if (!def.boss) return;
  e.bossTimer++;
  const period = e.type === 'drumbeat' ? 150 : e.type === 'echochamber' ? 200 : e.type === 'juggernaut' ? 240 : 180;
  if (e.bossTimer % period !== 0) return;
  if (e.type === 'drumbeat') {
    for (const o of g.enemies) if (o !== e && Math.abs(o.s - e.s) < 140 * FP) o.boosted = 120;
    ev(g, { k: 'beat', x: ex(e), y: ey(e) });
  } else if (e.type === 'echochamber') {
    for (let i = 0; i < 3; i++) spawn(g, 'echo', Math.max(0, e.s - 30 * FP * (i + 1)));
    ev(g, { k: 'beat', x: ex(e), y: ey(e) });
  } else if (e.type === 'juggernaut') {
    for (let i = 0; i < 3; i++) spawn(g, 'deepfake', Math.max(0, e.s - 24 * FP * (i + 1)));
    ev(g, { k: 'beat', x: ex(e), y: ey(e) });
  } else if (e.type === 'blackout') {
    // Late bosses release fast sprinters partway down the track, so even strong builds can take chip damage.
    for (let i = 0; i < 3; i++) spawn(g, 'spam', Math.round(0.82 * PATH.total) + i * 52 * FP, (e.bossTimer + i) % 5);
    // jams the nearest tower for a short time
    let best = null, bd = Infinity;
    for (const t of g.towers) { const [tx, ty] = towerPos(t); const d = (tx - ex(e)) ** 2 + (ty - ey(e)) ** 2; if (d < bd) { bd = d; best = t; } }
    if (best) best.jammed = 150;
    ev(g, { k: 'beat', x: ex(e), y: ey(e) });
  }
}

function moveEnemies(g) {
  for (const e of g.enemies) {
    if (e.dead) continue;
    const def = ENEMIES[e.type];
    if (e.flash > 0) e.flash--;
    if (e.boosted > 0) e.boosted--;
    let speed = Math.round((def.speed * (e.spd || 100)) / 100);
    if (e.frozen > 0) { e.frozen--; speed = 0; }
    else if (e.stun > 0) { e.stun--; speed = 0; }
    else if (e.slow > 0) { e.slow--; speed = Math.round((speed * (100 - Math.min(90, e.slowPct))) / 100); }
    else if (e.slowPct) e.slowPct = 0;
    if (e.boosted > 0) speed = Math.round(speed * 1.4);
    if (e.type === 'ragebait' && e.hp * 2 < e.maxHp) e.enraged = 1;
    if (e.enraged) speed = Math.round(speed * 1.45);
    if (e.type === 'botnet') {
      let near = 0;
      for (const o of g.enemies) if (!o.dead && o !== e && o.type === 'botnet' && Math.abs(o.s - e.s) < 48 * FP) near++;
      if (near >= 2) speed = Math.round(speed * 1.18);
    }
    // speed is logical units per second; per tick = speed * FP / 60
    e.acc = (e.acc || 0) + speed * FP;
    const step = Math.floor(e.acc / 60);
    e.acc -= step * 60;
    e.s += step;
    if (e.s >= PATH.total) {
      e.dead = true; e.leaked = true;
      const lost = leakCost(e);
      g.lives -= lost; g.leaks++; g.livesLostThisWave += lost;
      ev(g, { k: 'leak', lost, type: e.type });
    }
  }
  // Echo speeds up neighbors
  for (const e of g.enemies) {
    if (e.dead || e.type !== 'echo') continue;
    for (const o of g.enemies) if (o !== e && !o.dead && Math.abs(o.s - e.s) < 60 * FP) o.boosted = Math.max(o.boosted || 0, 10);
  }
  if (g.enemies.length > g.peakEnemies) g.peakEnemies = g.enemies.length;
  g.enemies = g.enemies.filter((e) => !e.dead);
}

function endOfWave(g) {
  g.wavesCleared = g.wave;
  // income
  let income = 120 + Math.floor(g.wave * 2);
  let interest = 0;
  const boostEntries = [];
  const boostPays = [];
  const researchPays = [];
  const lateMul = g.wave > LATE_INCOME_START ? Math.max(58, 100 - Math.round((g.wave - LATE_INCOME_START) * 1.05)) : 100;
  for (const t of g.towers) {
    if (t.type === 'research') {
      const rs = towerStats(t);
      let pay = Math.floor((rs.income * lateMul) / 100);
      if (rs.compound) pay += Math.min(120, Math.floor((g.focus * rs.compound) / 100));
      income += pay;
      researchPays.push({ pad: t.pad, amount: pay });
      continue;
    }
    if (t.type !== 'boost') continue;
    const bs = towerStats(t);
    boostEntries.push({ pad: t.pad, raw: Math.floor((bs.income * lateMul) / 100) });
    interest = Math.max(interest, bs.interest);
  }
  boostEntries.sort((a, b) => b.raw - a.raw || a.pad - b.pad);
  for (let i = 0; i < boostEntries.length; i++) {
    const w = BOOST_INCOME_WEIGHTS[i] == null ? 20 : BOOST_INCOME_WEIGHTS[i];
    const amount = Math.floor((boostEntries[i].raw * w) / 100);
    income += amount;
    boostPays.push({ pad: boostEntries[i].pad, amount });
  }
  if (interest) income += Math.min(INTEREST_RATE_CAP, Math.floor((g.focus * interest) / 100));
  g.focus += income;
  g.score += 50 + g.wave * 5 + (g.livesLostThisWave === 0 ? 25 : 0);
  ev(g, { k: 'waveclear', wave: g.wave, income, researchPays, boostPays });
  if (g.lives <= 0) { g.lives = 0; g.phase = 'lost'; ev(g, { k: 'lost' }); return; }
  if (g.wave === TOTAL_WAVES && !g.endless) { g.phase = 'won'; g.score += g.lives * 10; ev(g, { k: 'won' }); return; }
  g.phase = 'build';
}

function tickCooldowns(g) {
  if (!g.abilityCd) g.abilityCd = { orbital: 0, emp: 0, repair: 0 };
  for (const id of ABILITY_IDS) if (g.abilityCd[id] > 0) g.abilityCd[id]--;
  if (g.moveCd > 0) g.moveCd--;
}

function applyAbility(g, id) {
  const c = canAbility(g, id);
  if (!c.ok) return false;
  const def = ABILITIES[id];
  g.focus -= def.cost;
  g.abilityCd[id] = def.cd;
  if (id === 'repair') {
    const healed = Math.min(def.heal, START_LIVES - g.lives);
    g.lives += healed;
    ev(g, { k: 'repair', healed });
    return true;
  }
  if (id === 'emp') {
    for (const e of g.enemies) {
      if (e.dead) continue;
      const pct = ENEMIES[e.type].boss ? 35 : def.slowPct;
      e.slow = Math.max(e.slow, def.ticks);
      e.slowPct = Math.max(e.slowPct, pct);
    }
    ev(g, { k: 'emp' });
    return true;
  }
  // Orbital Strike: densest cluster, then furthest along the path, then lowest id.
  const r2 = (def.radius * FP) ** 2;
  const live = g.enemies.filter((e) => !e.dead);
  let best = null, bestCount = -1;
  for (const e of live) {
    let count = 0;
    for (const o of live) {
      const dx = ex(o) - ex(e), dy = ey(o) - ey(e);
      if (dx * dx + dy * dy <= r2) count++;
    }
    if (!best || count > bestCount || (count === bestCount && (e.s > best.s || (e.s === best.s && e.id < best.id)))) {
      best = e; bestCount = count;
    }
  }
  if (!best) { g.focus += def.cost; g.abilityCd[id] = 0; return false; }
  const dmg = 18 + Math.floor(g.wave * 0.45);
  const bossDmg = 140 + g.wave * 3;
  const cx = ex(best), cy = ey(best);
  for (const e of live) {
    if (e.dead) continue;
    const dx = ex(e) - cx, dy = ey(e) - cy;
    if (dx * dx + dy * dy <= r2) damageEnemy(g, e, ENEMIES[e.type].boss ? bossDmg : dmg, { pierce: true, src: 'orbital' });
  }
  ev(g, { k: 'orbital', x: cx, y: cy, r: def.radius });
  return true;
}

export function step(g) {
  if (g.phase === 'lost' || g.phase === 'won') return;
  g.tick++;
  tickCooldowns(g);
  if (g.phase === 'wave') {
    g.waveTick++;
    while (g.spawnQueue.length && g.spawnQueue[0][0] <= g.waveTick) { const [, type] = g.spawnQueue.shift(); spawn(g, type); }
    trackTurrets(g);
    fireTowers(g);
    tickStatuses(g);
    for (const e of g.enemies) bossAbilities(g, e);
    moveEnemies(g);
    for (const s of g.shots) s.life--;
    g.shots = g.shots.filter((s) => s.life > 0);
    if (g.lives <= 0) { g.lives = 0; g.phase = 'lost'; ev(g, { k: 'lost' }); return; }
    if (!g.spawnQueue.length && !g.enemies.length) endOfWave(g);
  } else {
    // build phase: still age cosmetic shots
    for (const s of g.shots) s.life--;
    g.shots = g.shots.filter((s) => s.life > 0);
  }
}

export function summary(g) {
  return { tick: g.tick, wave: g.wave, phase: g.phase, focus: g.focus, lives: g.lives, score: g.score, kills: g.kills, leaks: g.leaks, towers: g.towers.length, wavesCleared: g.wavesCleared, bossKills: g.bossKills, endless: g.endless };
}

// Canonical serialization for determinism checks and saves (events and cosmetic shots excluded).
export function serialize(g) {
  const { events, shots, ...rest } = g;
  return JSON.stringify(rest);
}
// ---------- Strict save state validation ----------
// Used by save codes and by localStorage resume. Checks types, finite bounds, phases, modes,
// tower ids, unique valid pads, enemy types, spawn queue and action log shape.
const MODES = ['daily', 'free', 'endless'];
const PHASES = ['build', 'wave', 'won', 'lost'];
const LOG_OPS = ['place', 'upgrade', 'recycle', 'move', 'start', 'endless', 'overclock', 'unlock', 'ability', 'target'];
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const intIn = (x, lo, hi) => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
const numIn = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const optNum = (x, lo, hi) => x === undefined || numIn(x, lo, hi);
const hasEnemy = (t) => typeof t === 'string' && Object.prototype.hasOwnProperty.call(ENEMIES, t);
const hasTower = (t) => typeof t === 'string' && TOWER_IDS.includes(t);
const BIG = 1e9;
export function validateState(o) {
  if (typeof o === 'string') { try { o = JSON.parse(o); } catch (e) { return false; } }
  if (!isObj(o) || o.v !== SIM_VERSION) return false;
  if (!MODES.includes(o.mode) || !PHASES.includes(o.phase)) return false;
  if (typeof o.endless !== 'boolean' || typeof o.bossWavePending !== 'boolean') return false;
  if (!intIn(o.seed, 0, 0xffffffff) || !intIn(o.rngState, 0, 0xffffffff)) return false;
  if (!intIn(o.tick, 0, BIG) || !intIn(o.waveTick, 0, BIG)) return false;
  if (!intIn(o.wave, 0, 100000) || !intIn(o.wavesCleared, 0, 100000)) return false;
  if (!intIn(o.focus, 0, BIG) || !intIn(o.lives, 0, START_LIVES) || !intIn(o.score, 0, BIG)) return false;
  if (!intIn(o.kills, 0, BIG) || !intIn(o.leaks, 0, BIG) || !intIn(o.bossKills, 0, BIG)) return false;
  if (!intIn(o.livesLostThisWave, 0, BIG) || !intIn(o.peakEnemies, 0, BIG)) return false;
  if (!intIn(o.nextId, 1, BIG) || !intIn(o.nextTowerId, 1, BIG)) return false;
  if (o.mode === 'endless' && !o.endless) return false;
  if (o.phase === 'won' && (o.wave !== TOTAL_WAVES || o.endless)) return false;
  if (o.wavesCleared > o.wave || o.wave - o.wavesCleared > 1) return false;
  if (!intIn(o.padsUnlocked, BASE_PAD_COUNT, PADS.length)) return false;
  if (!isObj(o.abilityCd)) return false;
  for (const id of ABILITY_IDS) if (!intIn(o.abilityCd[id], 0, 100000)) return false;
  if (!optNum(o.moveCd, 0, 100000)) return false;
  // towers: at most one per pad, valid pad and type, sane tiers
  if (!Array.isArray(o.towers) || o.towers.length > PADS.length) return false;
  const pads = new Set();
  for (const t of o.towers) {
    if (!isObj(t) || !hasTower(t.type)) return false;
    if (!intIn(t.pad, 0, PADS.length - 1) || pads.has(t.pad)) return false;
    if (t.pad >= o.padsUnlocked) return false;
    pads.add(t.pad);
    if (!intIn(t.id, 1, BIG)) return false;
    if (!Array.isArray(t.tiers) || t.tiers.length !== 2 || !intIn(t.tiers[0], 0, 4) || !intIn(t.tiers[1], 0, 4)) return false;
    if (t.tiers[0] >= 3 && t.tiers[1] >= 3) return false;
    if (!intIn(t.spent, 0, BIG) || !numIn(t.cd, 0, 100000)) return false;
    if (!optNum(t.oc, 0, 3) || (t.oc && !isTowerMaxed(t))) return false;
    if (!optNum(t.angle, -1e6, 1e6) || !optNum(t.pulse, -1e6, 1e6) || !optNum(t.pops, 0, BIG)) return false;
    if (!optNum(t.dmg, 0, BIG) || !optNum(t.hits, 0, BIG) || !optNum(t.kills, 0, BIG)) return false;
    if (!optNum(t.aim, 0, BIG) || !optNum(t.jammed, 0, 100000)) return false;
    if (t.target !== undefined && !TARGET_MODES.includes(t.target)) return false;
  }
  // enemies
  if (!Array.isArray(o.enemies) || o.enemies.length > 5000) return false;
  for (const e of o.enemies) {
    if (!isObj(e) || !hasEnemy(e.type)) return false;
    if (!intIn(e.id, 1, BIG) || !intIn(e.lane, 0, 4)) return false;
    if (!numIn(e.s, -100000, PATH.total + 1000) || !numIn(e.hp, -1e6, 1e7) || !numIn(e.maxHp, 1, 1e7)) return false;
    for (const k of ['slow', 'slowPct', 'frozen', 'stun', 'flash', 'bossTimer', 'jam', 'spd', 'acc', 'boosted', 'burn', 'burnDps', 'burnEvery', 'burnTick', 'melt', 'spread', 'slowBurn', 'mark', 'markAmp', 'strip', 'shielded', 'enraged', 'burnBy']) if (!optNum(e[k], -1e6, BIG)) return false;
  }
  // spawn queue: [waveTick, enemyType]
  if (!Array.isArray(o.spawnQueue) || o.spawnQueue.length > 20000) return false;
  for (const q of o.spawnQueue) {
    if (!Array.isArray(q) || q.length !== 2 || !numIn(q[0], 0, BIG) || !hasEnemy(q[1])) return false;
  }
  // action log: [tick, op, pad, type, path]
  if (!Array.isArray(o.log) || o.log.length > 200000) return false;
  for (const l of o.log) {
    if (!Array.isArray(l) || l.length !== 5) return false;
    if (!intIn(l[0], 0, BIG) || !LOG_OPS.includes(l[1]) || !intIn(l[2], -1, PADS.length - 1) || typeof l[3] !== 'string' || !intIn(l[4], -1, PADS.length - 1)) return false;
    if (l[1] === 'place' && (l[2] < 0 || !hasTower(l[3]))) return false;
    if (l[1] === 'ability' && !ABILITY_IDS.includes(l[3])) return false;
    if (l[1] !== 'ability' && l[1] !== 'move' && l[3] !== '' && !hasTower(l[3])) return false;
    if (l[1] === 'upgrade' && l[4] !== 0 && l[4] !== 1) return false;
    if (l[1] === 'target' && (l[2] < 0 || l[4] < 0 || l[4] > 3)) return false;
    if (l[1] === 'move' && (l[2] < 0 || l[4] < 0 || l[2] === l[4])) return false;
    if ((l[1] === 'overclock' || l[1] === 'unlock' || l[1] === 'recycle') && l[2] < 0) return false;
  }
  return true;
}
export function deserialize(str) {
  const o = typeof str === 'string' ? JSON.parse(str) : str;
  if (!validateState(o)) return null;
  o.events = []; o.shots = [];
  return o;
}

export function enemyXY(e) {
  const s = Math.max(0, Math.min(PATH.total, e.s));
  const [ox, oy] = laneOffset(e.lane, PATH.hx[s], PATH.hy[s]);
  return [(PATH.xs[s] + ox) / FP, (PATH.ys[s] + oy) / FP];
}

// Replay an action log from scratch. Actions: [tick, op, pad, type, path]
export function replay(seed, log, untilTick, mode) {
  const g = createGame({ seed, mode });
  let i = 0;
  const sorted = log.slice();
  const limit = untilTick === undefined ? Infinity : untilTick;
  while (g.tick < limit) {
    while (i < sorted.length && sorted[i][0] <= g.tick) { applyLog(g, sorted[i]); i++; }
    if (g.phase === 'lost') break;
    if (g.tick >= limit) break;
    if (i >= sorted.length && untilTick === undefined) break;
    step(g);
  }
  return g;
}
export function applyLog(g, rec) {
  return applyAction(g, { op: rec[1], pad: rec[2], type: rec[3], path: rec[4] }, false);
}

// Wave 101: Endless Bonus direct start. Begins in build phase before wave 101 with an endgame Focus bank.
export const ENDLESS_BANK = 14000;
export function createEndlessBonus(opts) {
  const g = createGame(Object.assign({}, opts || {}, { mode: 'endless' }));
  g.wave = 100; g.wavesCleared = 100; g.endless = true; g.phase = 'build';
  g.focus = ENDLESS_BANK;
  g.padsUnlocked = BASE_PAD_COUNT;
  return g;
}
