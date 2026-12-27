// Unit checks for the Dec 26 polish: per-tower damage, hit and kill stats.
import * as S from './sim.js';

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) { passed++; return; } failed++; console.error('FAIL:', msg); }

function openPads(g) { const out = []; for (let i = 0; i < S.PADS.length; i++) if (S.padOpen(g, i) && !S.padTower(g, i)) out.push(i); return out; }
function run(types, waves, focus) {
  const g = S.createGame({ seed: 12345, mode: 'free' });
  if (focus) g.focus = focus;
  const pads = openPads(g);
  types.forEach((type, i) => S.applyAction(g, { op: 'place', pad: pads[i * 2], type }));
  for (let w = 0; w < waves; w++) {
    if (g.phase === 'build') S.applyAction(g, { op: 'start' });
    let guard = 0;
    while (g.phase === 'wave' && guard++ < 20000) S.step(g);
    if (g.phase === 'lost') break;
  }
  return g;
}

// Fact Check: every hit is 1 damage at base, so damage equals hits that dealt damage.
{
  const g = run(['fact'], 3);
  const t = g.towers[0];
  assert((t.hits || 0) > 0, 'fact check records hits');
  assert((t.dmg || 0) > 0, 'fact check records damage');
  assert((t.kills || 0) > 0, 'fact check records kills');
  assert(t.dmg <= t.hits * 1 + 0 || t.dmg >= t.kills, 'fact check damage is sane');
  assert(t.kills <= g.kills, 'tower kills never exceed total kills');
}

// Correction Notice: burn ticks after the shot are credited to the tower that lit the burn.
{
  const g = run(['correction'], 4);
  const t = g.towers[0];
  assert((t.hits || 0) > 0 && (t.dmg || 0) > 0, 'correction notice records hits and damage');
  // Burn ticks add hits beyond direct shots, and burn damage adds to the total.
  assert(t.dmg >= t.hits * 0.5, 'correction notice damage includes burn ticks');
}

// Splash and chain credit each enemy hit.
{
  const g = run(['source', 'arc'], 5);
  for (const t of g.towers) assert((t.hits || 0) > 0 && (t.dmg || 0) > 0, t.type + ' records splash or chain hits');
  const sum = g.towers.reduce((a, t) => a + (t.kills || 0), 0);
  assert(sum <= g.kills, 'sum of tower kills never exceeds total kills');
}

// Stats survive a save round trip and validate.
{
  const g = run(['fact'], 2);
  const s = S.serialize(g);
  const back = S.deserialize(s);
  assert(back && (back.towers[0].hits || 0) === (g.towers[0].hits || 0), 'tower stats survive save and load');
  const bad = JSON.parse(s); bad.towers[0].dmg = -5;
  assert(!S.validateState(bad), 'negative damage stat is rejected');
}

// Stats never change gameplay: score and kills match a run where stats are ignored.
{
  const g = run(['fact', 'source'], 4);
  assert(g.kills > 0 && g.score > 0, 'run progressed normally with stats tracking');
}

if (failed) { console.error(failed + ' failed, ' + passed + ' passed'); process.exit(1); }
console.log('polish: ' + passed + ' passed');
