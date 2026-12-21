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
  if (kind === 'casual') return 0;
  if (t.type === 'fact') return 1;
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
    if (allowSecondary && (kind === 'casual' || t.tiers[p] >= 4)) consider(s, 2);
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

const STRONG_BUILD = [
  [0, 'fact', 0], [1, 'source', 1], [3, 'note', 2], [2, 'fact', 4],
  [4, 'arc', 6], [5, 'source', 8], [7, 'fact', 9], [6, 'boost', 10],
  [8, 'note', 12], [9, 'arc', 13], [11, 'boost', 14], [10, 'source', 15],
  [12, 'fact', 16], [13, 'arc', 17], [14, 'research', 18], [15, 'boost', 19],
  [16, 'fact', 20], [17, 'source', 21],
];
const CASUAL_BUILD = [
  [0, 'fact', 0], [1, 'source', 1], [3, 'note', 2], [2, 'arc', 5],
  [4, 'fact', 7], [5, 'source', 9], [6, 'note', 11], [7, 'boost', 13],
  [8, 'fact', 16], [9, 'arc', 19], [10, 'source', 22], [11, 'fact', 26],
  [12, 'note', 30], [13, 'arc', 34], [14, 'research', 38],
  [9, 'correction', 22], [10, 'redflag', 30], [17, 'verifier', 36],
];

function grow(g, t, reserve) {
  const p = primaryPath(t, 'strong');
  while (t.tiers[p] < 4) {
    const c = S.canUpgrade(g, t, p);
    if (!c.ok || g.focus - c.cost < reserve) break;
    S.applyAction(g, { op: 'upgrade', pad: t.pad, path: p });
  }
  if (t.tiers[p] >= 4) {
    while (t.tiers[1 - p] < 2) {
      const c = S.canUpgrade(g, t, 1 - p);
      if (!c.ok || g.focus - c.cost < reserve) break;
      S.applyAction(g, { op: 'upgrade', pad: t.pad, path: 1 - p });
    }
  }
}
function spendStrong(g) {
  const w = g.wavesCleared;
  const reserve = [24, 49, 74, 99].includes(w) ? 1500 : 0;
  const core = [[0, 'fact'], [1, 'source'], [3, 'note'], [2, 'arc'], [4, 'fact'], [5, 'source'], [6, 'note'], [8, 'fact']];
  for (const [pad, type] of core) place(g, pad, type);
  if (w >= 11) place(g, 7, 'boost');
  if (w >= 15) place(g, 11, 'boost');
  if (w >= 42) place(g, 9, 'correction');
  if (w >= 48) place(g, 10, 'redflag');
  if (w >= 54) place(g, 13, 'verifier');
  for (const t of g.towers) if (t.type === 'boost') grow(g, t, reserve);
  for (const t of g.towers.filter((t) => core.some(([p]) => p === t.pad))) grow(g, t, reserve);
  if (w >= 40) {
    for (const t of g.towers) if (t.type === 'boost') grow(g, t, reserve);
    for (const t of g.towers.filter((t) => core.some(([p]) => p === t.pad))) grow(g, t, reserve);
  }
  if (w >= 51) {
    for (const t of g.towers) grow(g, t, reserve);
    if (w >= 51) {
      if (w >= 68 && g.focus > reserve + 800) { place(g, 16, 'fact'); place(g, 17, 'arc'); place(g, 15, 'source'); place(g, 12, 'fact'); }
      if (w >= 68 && g.towers.filter((t) => core.some(([p]) => p === t.pad)).every((t) => t.tiers[primaryPath(t, 'strong')] >= 3)) {
        for (const [pad, type] of [[9, 'arc'], [10, 'source'], [13, 'note'], [14, 'research']]) {
          if (g.focus > reserve + 800) place(g, pad, type);
        }
      }
      for (const t of g.towers) grow(g, t, reserve);
    }
    if (typeof S.canUnlockPad === 'function' && g.towers.every((t) => isMaxed(t) || t.tiers[primaryPath(t, 'strong')] >= 4)) {
      const a = S.canUnlockPad(g, 18);
      if (a.ok && g.focus - a.cost >= reserve + 1000) S.applyAction(g, { op: 'unlock', pad: 18 });
      if (padOpen(g, 18)) { place(g, 18, 'source'); const t = S.padTower(g, 18); if (t) grow(g, t, reserve); }
      const b = S.canUnlockPad(g, 19);
      if (w >= 55 && b.ok && g.focus - b.cost >= reserve + 1000) S.applyAction(g, { op: 'unlock', pad: 19 });
      if (padOpen(g, 19)) { place(g, 19, 'fact'); const t = S.padTower(g, 19); if (t) grow(g, t, reserve); }
    }
    if (typeof S.canOverclock === 'function' && w >= 55) {
      for (const t of g.towers) {
        while (true) {
          const c = S.canOverclock(g, t);
          if (!c.ok || g.focus - c.cost < reserve) break;
          S.applyAction(g, { op: 'overclock', pad: t.pad });
        }
      }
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
function maybeAbility(g, kind) {
  if (kind !== 'strong' || typeof S.canAbility !== 'function' || g.phase !== 'wave') return;
  if (g.lives <= 90) {
    const c = S.canAbility(g, 'repair');
    if (c.ok) S.applyAction(g, { op: 'ability', type: 'repair' });
  }
  const danger = g.enemies.some((e) => S.ENEMIES[e.type].boss) || g.enemies.length >= 14;
  if (!danger) return;
  const emp = S.canAbility(g, 'emp');
  if (emp.ok) S.applyAction(g, { op: 'ability', type: 'emp' });
  const orb = S.canAbility(g, 'orbital');
  if (orb.ok) S.applyAction(g, { op: 'ability', type: 'orbital' });
}

function snapshot(g, earned, spent, startLives) {
  return {
    wave: g.wavesCleared, focus: g.focus, earned, spent,
    lives: g.lives, livesLost: startLives - g.lives,
    towers: g.towers.length, maxed: g.towers.filter(isMaxed).length,
  };
}

function runBot(seed, kind, maxWave) {
  const g = S.createGame({ seed, mode: 'free' });
  const spend = kind === 'strong' ? spendStrong : spendCasual;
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
  while (g.phase !== 'lost' && guard++ < 2500000) {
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
const maxWave = Number(process.argv[4] || 130);
console.log('sim', S.SIM_VERSION, 'seeds', seeds.join(','), 'maxWave', maxWave);
for (const kind of ['strong', 'casual']) {
  const rows = seeds.map((seed) => runBot(seed, kind, maxWave));
  console.log('\n==', kind, '==');
  for (const r of rows) {
    const s = (w) => r.snaps[w] ? `W${w} F${r.snaps[w].focus}/E${r.snaps[w].earned}/Sp${r.snaps[w].spent}/L${r.snaps[w].lives}` : `W${w} -`;
    console.log(`seed ${r.seed} clear ${r.cleared} ${r.phase} lives ${r.lives} lost ${r.livesLost} unspent ${r.focus} earned ${r.earned} spent ${r.spent} maxed ${r.maxed} oc ${r.oc} pads ${r.pads}`);
    console.log(' ', [50, 75, 80, 100, 130].map(s).join(' | '));
  }
  console.log('avg clear', avg(rows, (r) => r.cleared), 'avg lost', avg(rows, (r) => r.livesLost), 'avg unspent', avg(rows, (r) => r.focus), 'avg earned', avg(rows, (r) => r.earned), 'avg spent', avg(rows, (r) => r.spent));
  for (const w of [50, 75, 80, 100, 130]) {
    console.log('avg W' + w, 'unspent', avg(rows, (r) => r.snaps[w] && r.snaps[w].focus), 'earned', avg(rows, (r) => r.snaps[w] && r.snaps[w].earned), 'spent', avg(rows, (r) => r.snaps[w] && r.snaps[w].spent), 'lives', avg(rows, (r) => r.snaps[w] && r.snaps[w].lives));
  }
}
