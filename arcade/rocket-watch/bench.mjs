import { pathToFileURL } from 'url';

const simPath = process.argv[2] || new URL('./sim.js', import.meta.url).pathname;
const S = await import(pathToFileURL(simPath).href);
const SNAP = [24, 50, 75, 80, 84, 100, 130];

function isMaxed(t) {
  const a = t.tiers[0], b = t.tiers[1];
  return (a >= 4 && b >= 2) || (b >= 4 && a >= 2);
}
function padOpen(g, pad) {
  if (typeof S.padOpen === 'function') return S.padOpen(g, pad);
  return pad >= 0 && pad < Math.min(18, S.PADS.length);
}
function place(g, pad, type) {
  if (!padOpen(g, pad) || S.padTower(g, pad) || g.focus < S.TOWERS[type].cost) return false;
  return S.applyAction(g, { op: 'place', pad, type });
}
function primaryPath(t, kind) {
  if (kind === 'casual' || kind === 'naive' || kind === 'lazy') return 0;
  if (t.type === 'fact' || t.type === 'source' || t.type === 'arc') return 1;
  return 0;
}
function cheapest(g, kind, pred, primaryCap, allowSecondary) {
  let best = null;
  for (const t of g.towers) {
    if (pred && !pred(t)) continue;
    const p = primaryPath(t, kind);
    const s = 1 - p;
    const consider = (path, cap) => {
      if (t.tiers[path] >= cap) return;
      const c = S.canUpgrade(g, t, path);
      if (!c.ok) return;
      if (!best || c.cost < best.cost) best = { pad: t.pad, path, cost: c.cost };
    };
    consider(p, primaryCap);
    if (allowSecondary && (kind !== 'strong' || t.tiers[p] >= 4)) consider(s, 2);
  }
  return best;
}
function spendCheapest(g, kind, pred, primaryCap, allowSecondary) {
  let n = 0;
  while (n++ < 90) {
    const u = cheapest(g, kind, pred, primaryCap, allowSecondary);
    if (!u) break;
    S.applyAction(g, { op: 'upgrade', pad: u.pad, path: u.path });
  }
}
function maxOne(g, t, reserve, preferT4) {
  let best = null;
  for (const path of [0, 1]) {
    const c = S.canUpgrade(g, t, path);
    if (!c.ok || g.focus - c.cost < reserve) continue;
    const other = 1 - path;
    if (t.tiers[other] >= 3 && t.tiers[path] >= 2) continue;
    const finishing = t.tiers[path] === 3;
    if (preferT4 && !finishing) continue;
    const score = finishing ? c.cost - 10000 : c.cost;
    if (!best || score < best.score) best = { path, score };
  }
  if (!best) return false;
  return S.applyAction(g, { op: 'upgrade', pad: t.pad, path: best.path });
}

const STRONG_BUILD = [
  [0, 'fact', 0], [1, 'source', 1], [3, 'note', 2], [2, 'fact', 4],
  [4, 'arc', 6], [5, 'source', 8], [6, 'note', 10], [7, 'fact', 12],
  [8, 'arc', 16], [9, 'correction', 18], [10, 'redflag', 20], [11, 'verifier', 22],
  [12, 'source', 26], [13, 'boost', 28], [14, 'fact', 34], [15, 'arc', 38],
  [16, 'verifier', 42], [17, 'correction', 46],
];
const CASUAL_BUILD = [
  [0, 'fact', 0], [1, 'source', 1], [3, 'note', 2], [2, 'arc', 5],
  [4, 'fact', 7], [5, 'source', 9], [6, 'note', 11], [7, 'boost', 13],
  [8, 'fact', 16], [9, 'arc', 19], [10, 'source', 22], [11, 'fact', 26],
  [12, 'note', 30], [13, 'arc', 34], [14, 'research', 38],
  [9, 'correction', 22], [10, 'redflag', 30], [17, 'verifier', 36],
];
const NAIVE_BUILD = [
  [0, 'fact', 0], [1, 'source', 1], [3, 'note', 2], [2, 'arc', 5],
  [4, 'fact', 7], [5, 'source', 9], [6, 'note', 11], [7, 'boost', 13],
  [8, 'fact', 16], [9, 'arc', 19], [10, 'source', 22], [11, 'fact', 26],
  [12, 'note', 30], [13, 'arc', 34], [14, 'research', 38],
  [15, 'correction', 42], [16, 'redflag', 46], [17, 'verifier', 50],
];
const LAZY_BUILD = [
  [0, 'fact', 0], [1, 'source', 1], [2, 'fact', 3], [3, 'note', 5],
  [4, 'arc', 8], [5, 'fact', 11], [6, 'source', 14], [7, 'boost', 16],
  [8, 'fact', 20], [9, 'arc', 24], [10, 'note', 28], [11, 'source', 32],
  [12, 'fact', 38], [13, 'arc', 44], [14, 'research', 50],
];

function spendStrong(g) {
  const w = g.wavesCleared;
  const strike = (S.ABILITIES && S.ABILITIES.orbital && S.ABILITIES.orbital.cost) || 1800;
  const reserve = [24, 49, 74, 99].includes(w) ? strike : 0;
  for (const [pad, type, when] of STRONG_BUILD) if (w >= when) place(g, pad, type);
  for (const t of g.towers) {
    if (t.type === 'fact' && t.tiers[1] < 1) {
      const c = S.canUpgrade(g, t, 1);
      if (c.ok) S.applyAction(g, { op: 'upgrade', pad: t.pad, path: 1 });
    }
  }
  const order = [...g.towers].sort((a, b) => (b.tiers[0] + b.tiers[1]) - (a.tiers[0] + a.tiers[1]));
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const t of order) if (maxOne(g, t, reserve, w >= 68)) progressed = true;
  }
  if (w >= 22 && typeof S.canUnlockPad === 'function') {
    const a = S.canUnlockPad(g, 18);
    if (a.ok && g.focus - a.cost >= reserve + 800) S.applyAction(g, { op: 'unlock', pad: 18 });
    if (padOpen(g, 18) && !S.padTower(g, 18)) place(g, 18, 'note');
  }
  if (w >= 36 && typeof S.canUnlockPad === 'function') {
    const b = S.canUnlockPad(g, 19);
    if (b.ok && g.focus - b.cost >= reserve + 800) S.applyAction(g, { op: 'unlock', pad: 19 });
    if (padOpen(g, 19) && !S.padTower(g, 19)) place(g, 19, 'arc');
  }
  if (w >= 55 && typeof S.canOverclock === 'function') {
    for (const t of g.towers) {
      while (true) {
        const c = S.canOverclock(g, t);
        if (!c.ok || g.focus - c.cost < reserve) break;
        S.applyAction(g, { op: 'overclock', pad: t.pad });
      }
    }
  }
  for (const t of g.towers) {
    if (t.type === 'fact' || t.type === 'verifier' || t.type === 'source') {
      const want = t.pad >= 14 ? 0 : 1;
      if (t.target !== S.TARGET_MODES[want]) S.applyAction(g, { op: 'target', pad: t.pad, path: want });
    }
  }
}
function spendCasual(g) {
  const w = g.wavesCleared;
  for (const [pad, type, when] of CASUAL_BUILD) if (w >= when) place(g, pad, type);
  if (w >= 42) { place(g, 15, 'fact'); place(g, 16, 'source'); place(g, 17, 'arc'); }
  if (w >= 55 && typeof S.canUnlockPad === 'function') {
    const a = S.canUnlockPad(g, 18);
    if (a.ok) S.applyAction(g, { op: 'unlock', pad: 18 });
    if (padOpen(g, 18)) place(g, 18, 'note');
    const b = S.canUnlockPad(g, 19);
    if (w >= 70 && b.ok) S.applyAction(g, { op: 'unlock', pad: 19 });
    if (padOpen(g, 19)) place(g, 19, 'arc');
  }
  spendCheapest(g, 'casual', null, w >= 36 ? 4 : 2, true);
  if (w >= 62 && typeof S.canOverclock === 'function') {
    for (const t of g.towers) {
      while (true) {
        const c = S.canOverclock(g, t);
        if (!c.ok) break;
        S.applyAction(g, { op: 'overclock', pad: t.pad });
      }
    }
  }
}
function spendNaive(g) {
  const w = g.wavesCleared;
  for (const [pad, type, when] of NAIVE_BUILD) if (w >= when) place(g, pad, type);
  if (w >= 22 && typeof S.canUnlockPad === 'function') {
    const a = S.canUnlockPad(g, 18);
    if (a.ok) S.applyAction(g, { op: 'unlock', pad: 18 });
    if (padOpen(g, 18)) place(g, 18, 'fact');
  }
  if (w >= 36 && typeof S.canUnlockPad === 'function') {
    const b = S.canUnlockPad(g, 19);
    if (b.ok) S.applyAction(g, { op: 'unlock', pad: 19 });
    if (padOpen(g, 19)) place(g, 19, 'arc');
  }
  spendCheapest(g, 'naive', null, w >= 28 ? 4 : 3, true);
  if (w >= 62 && typeof S.canOverclock === 'function') {
    for (const t of g.towers) {
      while (true) {
        const c = S.canOverclock(g, t);
        if (!c.ok) break;
        S.applyAction(g, { op: 'overclock', pad: t.pad });
      }
    }
  }
}
function spendLazy(g) {
  const w = g.wavesCleared;
  for (const [pad, type, when] of LAZY_BUILD) if (w >= when) place(g, pad, type);
  let n = 0;
  while (n++ < 8) {
    let best = null;
    for (const t of g.towers) {
      for (const path of [0, 1]) {
        const cap = path === 0 ? (w >= 40 ? 3 : 2) : (w >= 50 ? 2 : 1);
        if (t.tiers[path] >= cap) continue;
        const c = S.canUpgrade(g, t, path);
        if (!c.ok) continue;
        if (!best || c.cost < best.cost) best = { pad: t.pad, path, cost: c.cost };
      }
    }
    if (!best) break;
    S.applyAction(g, { op: 'upgrade', pad: best.pad, path: best.path });
  }
}
function maybeAbility(g, kind) {
  if (kind !== 'strong' || typeof S.canAbility !== 'function' || g.phase !== 'wave') return;
  if (g.lives <= 90) {
    const c = S.canAbility(g, 'repair');
    if (c.ok) S.applyAction(g, { op: 'ability', type: 'repair' });
  }
  const boss = g.enemies.some((e) => S.ENEMIES[e.type].boss);
  if (!boss && g.livesLostThisWave < 6) return;
  const emp = S.canAbility(g, 'emp');
  if (emp.ok) S.applyAction(g, { op: 'ability', type: 'emp' });
  if (boss) {
    const orb = S.canAbility(g, 'orbital');
    if (orb.ok) S.applyAction(g, { op: 'ability', type: 'orbital' });
  }
}

function snapshot(g, earned, spent, startLives) {
  return {
    wave: g.wavesCleared, focus: g.focus, earned, spent,
    lives: g.lives, livesLost: startLives - g.lives,
    towers: g.towers.length, maxed: g.towers.filter(isMaxed).length,
  };
}

function spendFor(kind) {
  if (kind === 'strong') return spendStrong;
  if (kind === 'casual') return spendCasual;
  if (kind === 'naive') return spendNaive;
  return spendLazy;
}

function runBot(seed, kind, maxWave) {
  const g = S.createGame({ seed, mode: 'free' });
  const spend = spendFor(kind);
  const snaps = {};
  let earned = S.START_FOCUS, spent = 0, lastFocus = g.focus;
  const startLives = g.lives;
  const track = () => {
    if (g.focus > lastFocus) earned += g.focus - lastFocus;
    else if (g.focus < lastFocus) spent += lastFocus - g.focus;
    lastFocus = g.focus;
  };
  spend(g); track();
  let guard = 0;
  while (g.phase !== 'lost' && guard++ < 8000000) {
    if (g.phase === 'won') {
      if (!snaps[100]) snaps[100] = snapshot(g, earned, spent, startLives);
      if (maxWave <= 100) break;
      S.applyAction(g, { op: 'endless' }); track();
    }
    if (g.phase === 'build') {
      spend(g); track();
      if (SNAP.includes(g.wavesCleared) && !snaps[g.wavesCleared]) snaps[g.wavesCleared] = snapshot(g, earned, spent, startLives);
      if (g.wavesCleared >= maxWave) break;
      S.applyAction(g, { op: 'start' }); track();
    }
    if (g.phase === 'wave') { maybeAbility(g, kind); track(); S.step(g); track(); }
    else if (g.phase === 'lost') break;
    else if (g.phase === 'won' && maxWave <= 100) break;
  }
  for (const w of SNAP) if (!snaps[w] && g.wavesCleared >= w) snaps[w] = snapshot(g, earned, spent, startLives);
  return {
    kind, seed, cleared: g.wavesCleared, phase: g.phase, lives: g.lives,
    livesLost: startLives - g.lives, focus: g.focus, earned, spent,
    towers: g.towers.length, maxed: g.towers.filter(isMaxed).length, snaps,
    oc: g.towers.reduce((n, t) => n + (t.oc || 0), 0),
    pads: g.padsUnlocked || 18,
  };
}

function avg(rows, fn) {
  const xs = rows.map(fn).filter((x) => x != null);
  if (!xs.length) return null;
  return Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
}

const seeds = (process.argv[3] || '1,7,42,99,123,2026').split(',').map(Number);
const maxWave = Number(process.argv[4] || 100);
console.log('sim', S.SIM_VERSION, 'seeds', seeds.join(','), 'maxWave', maxWave);
for (const kind of ['strong', 'casual', 'naive', 'lazy']) {
  const rows = seeds.map((seed) => runBot(seed, kind, maxWave));
  console.log('\n==', kind, '==');
  for (const r of rows) {
    const s = (w) => r.snaps[w] ? `W${w} F${r.snaps[w].focus}/E${r.snaps[w].earned}/Sp${r.snaps[w].spent}/L${r.snaps[w].lives}` : `W${w} -`;
    console.log(`seed ${r.seed} clear ${r.cleared} ${r.phase} lives ${r.lives} lost ${r.livesLost} unspent ${r.focus} earned ${r.earned} spent ${r.spent} maxed ${r.maxed} oc ${r.oc} pads ${r.pads}`);
    console.log(' ', [50, 75, 80, 100, 130].map(s).join(' | '));
  }
  console.log('avg clear', avg(rows, (r) => r.cleared), 'avg lost', avg(rows, (r) => r.livesLost), 'avg unspent', avg(rows, (r) => r.focus), 'avg earned', avg(rows, (r) => r.earned), 'avg spent', avg(rows, (r) => r.spent), 'wins', rows.filter((r) => r.phase === 'won').length + '/' + rows.length);
  for (const w of [50, 75, 80, 100, 130]) {
    console.log('avg W' + w, 'unspent', avg(rows, (r) => r.snaps[w] && r.snaps[w].focus), 'earned', avg(rows, (r) => r.snaps[w] && r.snaps[w].earned), 'spent', avg(rows, (r) => r.snaps[w] && r.snaps[w].spent), 'lives', avg(rows, (r) => r.snaps[w] && r.snaps[w].lives));
  }
}
