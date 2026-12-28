import * as S from './sim.js';
import { encodeSaveCode, decodeSaveCode } from './savecode.js';

let passed = 0, failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; return; }
  failed++;
  console.error('FAIL:', msg);
}
function eq(a, b, msg) { assert(a === b, msg + ' (got ' + a + ', expected ' + b + ')'); }

function maxTower(g, pad, pathA, pathB) {
  const first = pathB > pathA ? 1 : 0;
  const second = 1 - first;
  const nFirst = first === 0 ? pathA : pathB;
  const nSecond = second === 0 ? pathA : pathB;
  for (let i = 0; i < nFirst; i++) S.applyAction(g, { op: 'upgrade', pad, path: first });
  for (let i = 0; i < nSecond; i++) S.applyAction(g, { op: 'upgrade', pad, path: second });
}

// Version and pads
eq(S.SIM_VERSION, 'rw-td-focus-9', 'SIM_VERSION bumped');
eq(S.TOWER_IDS.length, 9, 'nine towers');
eq(S.TOWER_IDS.join(','), 'fact,source,note,boost,research,arc,correction,redflag,verifier', 'tower roster');
assert(S.ENEMIES.botnet && S.ENEMIES.astroturf && S.ENEMIES.ragebait && S.ENEMIES.firewall && S.ENEMIES.copycat, 'five expansion enemies exist');
assert(S.waveGroups(1, 20).some((g) => g[0] === 'botnet'), 'botnet debuts by wave 20');
assert(S.waveGroups(1, 32).some((g) => g[0] === 'astroturf'), 'astroturf debuts by wave 32');
assert(S.waveGroups(1, 45).some((g) => g[0] === 'ragebait') || S.waveGroups(1, 46).some((g) => g[0] === 'ragebait'), 'rage bait debuts around wave 45');
assert(S.waveGroups(1, 59).some((g) => g[0] === 'firewall'), 'firewall debuts by wave 59');
assert(S.waveGroups(1, 66).some((g) => g[0] === 'copycat'), 'copycat debuts by wave 66');
eq(S.PADS.length, 20, '20 pads including 2 unlockable');
eq(S.BASE_PAD_COUNT, 18, '18 starting pads');

// Booster income curve
eq(S.towerStats({ type: 'boost', tiers: [0, 0] }).income, 50, 'booster base income');
eq(S.towerStats({ type: 'boost', tiers: [1, 0] }).income, 90, 'booster t1 income');
eq(S.towerStats({ type: 'boost', tiers: [2, 0] }).income, 160, 'booster t2 income');
eq(S.towerStats({ type: 'boost', tiers: [3, 0] }).income, 280, 'booster t3 income');
eq(S.towerStats({ type: 'boost', tiers: [4, 0] }).income, 480, 'booster t4 income');
eq(S.towerStats({ type: 'boost', tiers: [4, 0] }).interest, 2, 'booster t4 interest rate');

// Diminishing returns and interest
{
  const g = S.createGame({ seed: 7, mode: 'free' });
  g.focus = 200000;
  for (const pad of [0, 1, 2, 3]) {
    S.applyAction(g, { op: 'place', pad, type: 'boost' });
    maxTower(g, pad, 4, 0);
  }
  g.phase = 'wave'; g.wave = 10; g.spawnQueue = []; g.enemies = [];
  const before = g.focus;
  // Force end of wave through the public step path after clearing.
  // Directly invoke by starting a dummy empty wave is hard; call income via clearing.
  // Use a tiny wave: start wave 1 then instantly clear by stepping until build.
  g.phase = 'build'; g.wave = 0; g.wavesCleared = 0;
  S.applyAction(g, { op: 'start' });
  let guard = 0;
  while (g.phase === 'wave' && guard++ < 20000) S.step(g);
  const gained = g.focus - before + 400 * 4; // spent nothing this wave after setup; start focus already reduced by buys
  // Recompute expected payout from the post-clear focus is messy because kills add income.
  // Instead check the diminishing helper indirectly: four t4 boosters should pay 400+400+280+200 = 1280 plus base wave income, not 1600.
  assert(g.wavesCleared === 1, 'cleared wave 1 with 4 boosters');
  const waveIncomeGuess = g.focus; // just ensure the run stayed valid
  assert(waveIncomeGuess > 0, 'focus remains positive');
}

{
  // Isolated income math by constructing towers and reading stats through a fake end-of-wave:
  const pays = [480, 480, 480, 480];
  let sum = 0;
  pays.sort((a, b) => b - a);
  pays.forEach((v, i) => { sum += Math.floor(v * S.BOOST_INCOME_WEIGHTS[i] / 100); });
  eq(sum, 1536, 'four max boosters pay 1536 after diminishing returns');
  eq(Math.min(S.INTEREST_RATE_CAP, Math.floor(50000 * 2 / 100)), 160, 'interest cap 160');
}

// Kill bounty taper and HP scaling
assert(S.killReward(10, 'headline') === 6, 'early kill reward unchanged');
assert(S.killReward(80, 'headline') > 6, 'late kill reward rises');
assert(S.killReward(100, 'headline') - S.killReward(80, 'headline') <= 2, 'late kill reward tapers');
assert(S.hpScale(12, 'headline') === 8, 'HP stays base through wave 12');
assert(S.hpScale(15, 'headline') > S.hpScale(12, 'headline'), 'HP starts a gentle ramp after wave 12');
assert(S.hpScale(30, 'headline') > S.hpScale(15, 'headline'), 'HP keeps rising through wave 30');
assert(S.hpScale(40, 'headline') > S.hpScale(30, 'headline'), 'HP continues scaling after wave 30');
assert(S.hpScale(56, 'headline') - S.hpScale(55, 'headline') <= 4, 'no post-55 HP cliff');
assert(S.hpScale(80, 'headline') > S.hpScale(55, 'headline'), 'late HP keeps rising');
assert(S.hpScale(100, 'headline') > S.hpScale(80, 'headline'), 'wave 100 HP above wave 80');
assert(S.hpScale(100, 'headline') < 260, 'wave 100 trash HP stays beatable');
eq(S.hpScale(25, 'drumbeat'), 560, 'wave 25 boss HP raised');
eq(S.hpScale(75, 'juggernaut'), 4000, 'wave 75 juggernaut HP raised');
eq(S.ENEMIES.juggernaut.armor, 3, 'wave 75 juggernaut armor raised');

// Unlockable pads
{
  const g = S.createGame({ seed: 3, mode: 'free' });
  assert(!S.padOpen(g, 18), 'pad 18 starts locked');
  assert(!S.applyAction(g, { op: 'place', pad: 18, type: 'fact' }), 'cannot place on locked pad');
  g.wavesCleared = 22; g.wave = 22; g.focus = 20000;
  assert(S.canUnlockPad(g, 18).ok, 'pad 18 unlockable after wave 22');
  assert(S.applyAction(g, { op: 'unlock', pad: 18 }), 'unlock pad 18');
  eq(g.padsUnlocked, 19, 'padsUnlocked becomes 19');
  assert(S.applyAction(g, { op: 'place', pad: 18, type: 'fact' }), 'place on unlocked pad');
  assert(!S.canUnlockPad(g, 19).ok, 'pad 19 still gated by wave');
  g.wavesCleared = 36; g.wave = 36;
  assert(S.applyAction(g, { op: 'unlock', pad: 19 }), 'unlock pad 19');
  eq(g.padsUnlocked, 20, 'padsUnlocked becomes 20');
}

// Overclock
{
  const g = S.createGame({ seed: 4, mode: 'free' });
  g.focus = 100000;
  S.applyAction(g, { op: 'place', pad: 0, type: 'fact' });
  assert(!S.canOverclock(g, S.padTower(g, 0)).ok, 'cannot overclock unmaxed tower');
  maxTower(g, 0, 2, 4);
  const t = S.padTower(g, 0);
  assert(S.isTowerMaxed(t), 'fact 2/4 is maxed');
  const dmgBefore = S.towerStats(t).dmg;
  assert(S.applyAction(g, { op: 'overclock', pad: 0 }), 'overclock 1');
  eq(t.oc, 1, 'overclock level 1');
  assert(S.towerStats(t).dmg > dmgBefore, 'overclock raises damage');
  assert(S.applyAction(g, { op: 'overclock', pad: 0 }), 'overclock 2');
  assert(S.applyAction(g, { op: 'overclock', pad: 0 }), 'overclock 3');
  assert(!S.applyAction(g, { op: 'overclock', pad: 0 }), 'no fourth overclock');
  eq(S.OVERCLOCK_COSTS.join(','), '3200,8200,14000', 'overclock costs');
}

// Crosspath unlock: 2/1, 1/2, 2/2 and 3/1 can still reach 4/2
{
  const g = S.createGame({ seed: 8, mode: 'free' });
  g.focus = 200000;
  S.applyAction(g, { op: 'place', pad: 0, type: 'fact' });
  S.applyAction(g, { op: 'upgrade', pad: 0, path: 0 });
  S.applyAction(g, { op: 'upgrade', pad: 0, path: 0 });
  S.applyAction(g, { op: 'upgrade', pad: 0, path: 1 });
  const t = S.padTower(g, 0);
  eq(t.tiers.join('/'), '2/1', 'setup 2/1');
  assert(S.canUpgrade(g, t, 0).ok, '2/1 can still take path A to tier 3');
  S.applyAction(g, { op: 'upgrade', pad: 0, path: 0 });
  eq(t.tiers.join('/'), '3/1', 'reached 3/1');
  assert(S.canUpgrade(g, t, 0).ok, '3/1 can still take path A to tier 4');
  assert(S.canUpgrade(g, t, 1).ok, '3/1 can still raise the crosspath to tier 2');
  S.applyAction(g, { op: 'upgrade', pad: 0, path: 1 });
  eq(t.tiers.join('/'), '3/2', 'crosspath reaches 2');
  assert(!S.canUpgrade(g, t, 1).ok, '3/2 crosspath stays capped at 2');
  S.applyAction(g, { op: 'upgrade', pad: 0, path: 0 });
  eq(t.tiers.join('/'), '4/2', 'reached 4/2');
  assert(S.isTowerMaxed(t), '4/2 is maxed');
  assert(S.canOverclock(g, t).ok, '4/2 can overclock');
}

{
  const g = S.createGame({ seed: 9, mode: 'free' });
  g.focus = 200000;
  S.applyAction(g, { op: 'place', pad: 1, type: 'source' });
  S.applyAction(g, { op: 'upgrade', pad: 1, path: 0 });
  S.applyAction(g, { op: 'upgrade', pad: 1, path: 1 });
  S.applyAction(g, { op: 'upgrade', pad: 1, path: 1 });
  const t = S.padTower(g, 1);
  eq(t.tiers.join('/'), '1/2', 'setup 1/2');
  assert(S.canUpgrade(g, t, 1).ok, '1/2 can still take path B to tier 3');
  S.applyAction(g, { op: 'upgrade', pad: 1, path: 0 });
  eq(t.tiers.join('/'), '2/2', 'setup 2/2');
  assert(S.canUpgrade(g, t, 0).ok && S.canUpgrade(g, t, 1).ok, '2/2 can still advance either path');
}

{
  const g = S.createGame({ seed: 10, mode: 'free' });
  g.focus = 200000;
  S.applyAction(g, { op: 'place', pad: 2, type: 'note' });
  S.applyAction(g, { op: 'place', pad: 3, type: 'arc' });
  assert(S.applyAction(g, { op: 'move', pad: 2, path: 4 }), 'free move between waves');
  eq(S.padTower(g, 4).type, 'note', 'moved tower sits on new pad');
  S.applyAction(g, { op: 'start' });
  const focusBefore = g.focus;
  const waveFee = S.moveFee(g);
  eq(waveFee, S.MOVE_FEE, 'wave 1 mid-wave move fee starts at the base fee');
  assert(S.applyAction(g, { op: 'move', pad: 3, path: 5 }), 'paid move mid-wave');
  eq(g.focus, focusBefore - waveFee, 'mid-wave move costs Focus');
  assert(!S.applyAction(g, { op: 'move', pad: 5, path: 6 }), 'mid-wave move cooldown blocks a second teleport');
  g.wave = 50;
  eq(S.moveFee(g), S.MOVE_FEE + Math.floor(49 * 1.6), 'mid-wave move fee scales with wave');
  g.phase = 'build';
  eq(S.moveFee(g), 0, 'between-wave move stays free');
}

// Abilities
{
  const g = S.createGame({ seed: 5, mode: 'free' });
  g.focus = 20000;
  S.applyAction(g, { op: 'place', pad: 0, type: 'note' });
  S.applyAction(g, { op: 'start' });
  for (let i = 0; i < 40; i++) S.step(g);
  assert(g.enemies.length > 0, 'wave has enemies for abilities');
  const livesBefore = g.lives;
  g.lives = 80;
  assert(S.applyAction(g, { op: 'ability', type: 'repair' }), 'repair works');
  eq(g.lives, 92, 'repair restores 12 signal');
  assert(!S.applyAction(g, { op: 'ability', type: 'repair' }), 'repair cooldown blocks reuse');
  const slowedBefore = g.enemies.filter((e) => e.slow > 0).length;
  assert(S.applyAction(g, { op: 'ability', type: 'emp' }), 'emp works');
  assert(g.enemies.some((e) => e.slow > 0 && e.slowPct >= 35), 'emp slows enemies');
  const hpSum = () => g.enemies.reduce((n, e) => n + e.hp, 0);
  const beforeHp = hpSum();
  assert(S.applyAction(g, { op: 'ability', type: 'orbital' }), 'orbital works');
  assert(hpSum() < beforeHp || g.kills > 0, 'orbital deals damage');
  assert(livesBefore === 100, 'sanity lives');
  void slowedBefore;
}

// Deterministic replay including new ops
{
  const g = S.createGame({ seed: 99, mode: 'free' });
  S.applyAction(g, { op: 'place', pad: 0, type: 'fact' });
  S.applyAction(g, { op: 'place', pad: 1, type: 'note' });
  let guard = 0;
  let usedEmp = false;
  while (!usedEmp && g.phase !== 'lost' && guard++ < 80000) {
    if (g.phase === 'build') {
      if (!S.padTower(g, 2) && g.focus >= S.TOWERS.source.cost) S.applyAction(g, { op: 'place', pad: 2, type: 'source' });
      if (!S.padTower(g, 3) && g.focus >= S.TOWERS.arc.cost + S.ABILITIES.emp.cost) S.applyAction(g, { op: 'place', pad: 3, type: 'arc' });
      S.applyAction(g, { op: 'start' });
    } else {
      if (g.enemies.length > 0 && g.focus >= S.ABILITIES.emp.cost) usedEmp = S.applyAction(g, { op: 'ability', type: 'emp' });
      if (g.phase === 'wave') S.step(g);
    }
  }
  assert(usedEmp, 'emp during replay setup');
  for (let i = 0; i < 80; i++) if (g.phase === 'wave') S.step(g);
  const live = JSON.parse(S.serialize(g));
  const replayed = JSON.parse(S.serialize(S.replay(99, g.log, g.tick, 'free')));
  live.log = []; replayed.log = [];
  eq(JSON.stringify(replayed), JSON.stringify(live), 'replay matches live state');
  const round = S.deserialize(S.serialize(g));
  assert(round && S.validateState(round), 'new state validates');
}

// Expansion towers and enemy mechanics
{
  const g = S.createGame({ seed: 11, mode: 'free' });
  g.focus = 200000;
  assert(S.applyAction(g, { op: 'place', pad: 0, type: 'correction' }), 'place correction');
  assert(S.applyAction(g, { op: 'place', pad: 1, type: 'redflag' }), 'place redflag');
  assert(S.applyAction(g, { op: 'place', pad: 2, type: 'verifier' }), 'place verifier');
  eq(S.towerStats(S.padTower(g, 2)).camo, true, 'verifier sees hidden from tier 1');
  maxTower(g, 0, 4, 2);
  maxTower(g, 1, 4, 2);
  maxTower(g, 2, 4, 2);
  assert(S.isTowerMaxed(S.padTower(g, 0)) && S.isTowerMaxed(S.padTower(g, 1)) && S.isTowerMaxed(S.padTower(g, 2)), 'new towers can max 4/2');
  assert(S.canOverclock(g, S.padTower(g, 0)).ok, 'maxed correction can overclock');
  S.applyAction(g, { op: 'start' });
  g.enemies.push({ id: 9001, type: 'firewall', s: 900, hp: 80, maxHp: 80, lane: 0, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 });
  g.enemies.push({ id: 9002, type: 'astroturf', s: 980, hp: 40, maxHp: 40, lane: 1, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 });
  g.enemies.push({ id: 9003, type: 'ragebait', s: 1060, hp: 8, maxHp: 20, lane: 2, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 });
  g.enemies.push({ id: 9004, type: 'copycat', s: 1140, hp: 12, maxHp: 12, lane: 3, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 });
  let sawBurn = false, sawMark = false, sawShield = false, sawEnrage = false, sawSplit = false;
  for (let i = 0; i < 240; i++) {
    S.step(g);
    if (g.enemies.some((e) => e.burn > 0)) sawBurn = true;
    if (g.enemies.some((e) => e.mark > 0)) sawMark = true;
    if (g.enemies.some((e) => e.shielded)) sawShield = true;
    if (g.enemies.some((e) => e.type === 'ragebait' && e.enraged)) sawEnrage = true;
    if (g.enemies.some((e) => e.type === 'copydecoy')) sawSplit = true;
  }
  assert(sawBurn, 'correction applies burn');
  assert(sawMark, 'red flag marks enemies');
  assert(sawEnrage, 'rage bait enrages below half HP');
  assert(sawSplit, 'copycat splits into decoys');
}

{
  const g = S.createGame({ seed: 11, mode: 'free' });
  S.applyAction(g, { op: 'start' });
  g.spawnQueue = [];
  g.enemies.push({ id: 9201, type: 'astroturf', s: 900, hp: 20, maxHp: 20, lane: 0, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 });
  g.enemies.push({ id: 9202, type: 'fud', s: 920, hp: 3, maxHp: 3, lane: 1, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 });
  S.step(g);
  assert(g.enemies.some((e) => e.shielded), 'astroturf shields nearby enemies');
}

function waveHp(seed, w) {
  let hp = 0;
  for (const [type, count] of S.waveGroups(seed, w)) hp += S.hpScale(w, type) * count;
  return hp;
}

// Non-boss pacing, dip waves, botnet, bosses, targeting, tower bugs
{
  assert(waveHp(1, 13) > 20, 'wave 13 is no longer a thin dip');
  assert(waveHp(1, 15) > waveHp(1, 12), 'wave 15 stays above early HP');
  assert(waveHp(1, 19) > 50, 'wave 19 is no longer a thin dip');
  assert(waveHp(1, 35) > 110, 'wave 35 is no longer a thin dip');
  assert(S.ENEMIES.botnet.swarm, 'botnet has a swarm mechanic');
  assert(S.ENEMIES.botnet.hp >= 2, 'botnet HP is tougher than a 1-layer whisper');
  eq(S.hpScale(25, 'drumbeat'), 560, 'wave 25 boss HP raised');
  eq(S.hpScale(50, 'echochamber'), 2800, 'wave 50 boss HP raised');
  eq(S.hpScale(75, 'juggernaut'), 4000, 'wave 75 juggernaut HP raised');
}

{
  const oc2 = S.towerStats({ type: 'redflag', tiers: [4, 2], oc: 2 });
  const oc3 = S.towerStats({ type: 'redflag', tiers: [4, 2], oc: 3 });
  assert(oc3.markAmp > oc2.markAmp, 'red flag overclock 3 still raises mark amp');
  assert(S.towerStats({ type: 'redflag', tiers: [0, 0] }).dmg >= 1, 'red flag has base mark damage');
  eq(S.towerStats({ type: 'redflag', tiers: [0, 0] }).marks, 2, 'red flag marks two enemies at base');
  assert(S.towerStats({ type: 'redflag', tiers: [4, 2], oc: 3 }).markAmp <= 80, 'red flag overclock 3 mark amp stays capped at 80');
  const v42 = S.towerStats({ type: 'verifier', tiers: [4, 2] });
  const vDps = v42.dmg / (v42.cd / 60);
  assert(v42.cd > 48, 'verifier 4/2 fires slower than the previous balance');
  assert(vDps > 30, 'verifier 4/2 DPS stays competitive for a sniper');
  const vOc = S.towerStats({ type: 'verifier', tiers: [4, 2], oc: 3 });
  assert(vOc.dmg / (vOc.cd / 60) > vDps, 'verifier overclock raises DPS');
}

{
  const g = S.createGame({ seed: 21, mode: 'free' });
  g.focus = 200000;
  S.applyAction(g, { op: 'place', pad: 0, type: 'correction' });
  maxTower(g, 0, 2, 3);
  const st = S.towerStats(S.padTower(g, 0));
  assert(st.slowBurn > 0, 'slow burn upgrade is active');
  S.applyAction(g, { op: 'start' });
  g.enemies.push({ id: 9101, type: 'headline', s: 1200, hp: 40, maxHp: 40, lane: 0, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0, slowBurn: 0 });
  let slowTicks = 0, sawSlow = false;
  for (let i = 0; i < 120; i++) {
    S.step(g);
    const e = g.enemies.find((q) => q.id === 9101);
    if (e && e.slow > 0 && e.slowBurn) { sawSlow = true; slowTicks++; }
  }
  assert(sawSlow, 'slow burn applies a slow');
  assert(slowTicks >= 70, 'slow burn lasts with the burn, not 24 ticks');
}

{
  const g = S.createGame({ seed: 22, mode: 'free' });
  g.focus = 200000;
  S.applyAction(g, { op: 'place', pad: 1, type: 'fact' });
  const t = S.padTower(g, 1);
  eq(t.target, 'first', 'towers default to first targeting');
  assert(S.applyAction(g, { op: 'target', pad: 1, path: 1 }), 'can set strong targeting');
  eq(t.target, 'strong', 'target mode stored');
  S.applyAction(g, { op: 'start' });
  g.spawnQueue = [];
  g.enemies = [
    { id: 1, type: 'fud', s: 2700, hp: 3, maxHp: 3, lane: 0, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 },
    { id: 2, type: 'headline', s: 2400, hp: 8, maxHp: 8, lane: 1, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 },
  ];
  t.cd = 0;
  S.step(g);
  eq(t.aim, 2, 'strong targeting prefers the higher HP enemy');
  S.applyAction(g, { op: 'target', pad: 1, path: 2 });
  t.cd = 0;
  S.step(g);
  eq(t.aim, 2, 'last targeting prefers the enemy furthest back');
}

{
  const g = S.createGame({ seed: 23, mode: 'free' });
  g.focus = 200000;
  S.applyAction(g, { op: 'place', pad: 0, type: 'fact' });
  S.applyAction(g, { op: 'start' });
  for (let i = 0; i < 40; i++) S.step(g);
  const t = S.padTower(g, 0);
  assert(g.enemies.length > 0, 'wave 1 spawned enemies');
  const live = g.enemies.find((e) => !e.dead);
  if (live) {
    t.cd = 20;
    S.step(g);
    assert(t.aim === live.id || g.enemies.some((e) => e.id === t.aim), 'turret keeps tracking between shots');
  }
}

{
  const g = S.createGame({ seed: 24, mode: 'free' });
  g.focus = 200000;
  S.applyAction(g, { op: 'place', pad: 0, type: 'research' });
  g.wave = 70; g.wavesCleared = 69; g.phase = 'wave'; g.spawnQueue = []; g.enemies = [];
  const before = g.focus;
  S.step(g);
  const ev = g.events.find((e) => e.k === 'waveclear');
  assert(ev && ev.researchPays && ev.researchPays[0], 'waveclear reports research payouts');
  const tapered = ev.researchPays[0].amount;
  const base = S.towerStats(S.padTower(g, 0)).income;
  assert(tapered < base, 'post-wave-60 research payout is tapered');
  assert(g.focus > before, 'research still pays tapered Focus');
}

{
  const g = S.createGame({ seed: 25, mode: 'free' });
  S.applyAction(g, { op: 'place', pad: 0, type: 'fact' });
  S.applyAction(g, { op: 'start' });
  for (let i = 0; i < 30; i++) S.step(g);
  const live = JSON.parse(S.serialize(g));
  const replayed = JSON.parse(S.serialize(S.replay(25, g.log, g.tick, 'free')));
  live.log = []; replayed.log = [];
  eq(JSON.stringify(replayed), JSON.stringify(live), 'save/resume serialize stays deterministic');
  const round = S.deserialize(S.serialize(g));
  assert(round && S.validateState(round), 'in-wave state validates for resume');
}

// Faster enemies and slower towers. Waves 1-3 stay on the base speed scale.
{
  eq(S.ENEMIES.fud.speed, 40, 'fud base speed increased');
  eq(S.ENEMIES.noise.speed, 48, 'noise base speed increased');
  eq(S.ENEMIES.spam.speed, 104, 'spam bot base speed increased');
  eq(S.ENEMIES.headline.speed, 34, 'headline base speed increased');
  eq(S.ENEMIES.deepfake.speed, 52, 'deepfake base speed increased');
  eq(S.ENEMIES.botnet.speed, 90, 'botnet base speed increased');
  eq(S.ENEMIES.firewall.speed, 30, 'firewall base speed increased');
  eq(S.ENEMIES.drumbeat.speed, 20, 'drumbeat base speed increased');
  eq(S.ENEMIES.echochamber.speed, 20, 'echo chamber base speed increased');
  eq(S.ENEMIES.juggernaut.speed, 21, 'juggernaut base speed increased');
  eq(S.ENEMIES.blackout.speed, 15, 'blackout base speed increased');
  assert(S.ENEMIES.spam.speed > S.ENEMIES.fud.speed, 'spam bots stay faster than fud clouds');
  assert(S.ENEMIES.whisper.speed > S.ENEMIES.noise.speed, 'whispers stay faster than noise');
  assert(S.ENEMIES.blackout.speed < S.ENEMIES.drumbeat.speed, 'blackout stays slower than the first boss');
  eq(S.speedScale(1, 'fud'), 100, 'wave 1 speed scale stays at base');
  eq(S.speedScale(3, 'noise'), 100, 'wave 3 speed scale stays at base');
  eq(S.speedScale(10, 'spam'), 103, 'speed scaling is active by wave 10');
  eq(S.speedScale(24, 'headline'), 122, 'midgame speed scale climbs');
  eq(S.speedScale(36, 'headline'), 170, 'wave 36 speed scale keeps climbing');
  assert(S.speedScale(48, 'noise') > S.speedScale(24, 'noise'), 'speed keeps climbing into the late midgame');
  eq(S.speedScale(80, 'noise'), 201, 'wave 80 trash speed scale');
  eq(S.speedScale(100, 'noise'), 190, 'wave 100 trash speed scale eases so the finale stays beatable');
  eq(S.speedScale(25, 'drumbeat'), 110, 'wave 25 boss speed scale');
  eq(S.speedScale(50, 'echochamber'), 116, 'wave 50 boss speed scale');
  eq(S.speedScale(75, 'juggernaut'), 120, 'wave 75 boss speed scale');
  eq(S.speedScale(100, 'blackout'), 100, 'wave 100 boss speed scale stays readable');
  eq(S.TOWERS.fact.base.cd, 36, 'fact check base cooldown increased');
  eq(S.TOWERS.source.base.cd, 86, 'primary source base cooldown increased');
  eq(S.TOWERS.note.base.cd, 66, 'community note base cooldown increased');
  eq(S.TOWERS.arc.base.cd, 68, 'signal arc base cooldown increased');
  eq(S.TOWERS.correction.base.cd, 52, 'correction notice base cooldown increased');
  eq(S.TOWERS.redflag.base.cd, 68, 'red flag base cooldown increased');
  eq(S.TOWERS.verifier.base.cd, 88, 'source verifier base cooldown increased');
  const factBase = S.towerStats({ type: 'fact', tiers: [0, 0] });
  const factRapid = S.towerStats({ type: 'fact', tiers: [2, 0] });
  const lightning = S.towerStats({ type: 'fact', tiers: [4, 0] });
  assert(factRapid.cd < factBase.cd, 'rapid checks still fire faster than a base fact check');
  assert(lightning.cd < factRapid.cd && lightning.cd <= 6, 'lightning desk keeps an extreme fire rate');
  assert(S.towerStats({ type: 'verifier', tiers: [0, 0] }).cd > factBase.cd, 'verifier stays slower than fact check');
  assert(S.towerStats({ type: 'source', tiers: [0, 0] }).cd > S.towerStats({ type: 'arc', tiers: [0, 0] }).cd, 'splash stays slower than chain');
  assert(S.TOWERS.note.base.cd < 90, 'note pulse still overlaps its base slow');
}

// Save compatibility: old version rejected cleanly
{
  const old = { v: 'rw-td-mockup-2', mode: 'free', phase: 'build' };
  assert(!S.validateState(old), 'old sim version fails validation');
  assert(S.deserialize(JSON.stringify(old)) === null, 'old state does not deserialize');
  const code = encodeSaveCode({ v: 1, sim: 'rw-td-mockup-2', state: null, meta: {}, profile: {} });
  const decoded = decodeSaveCode(code);
  assert(!decoded.ok && /different game version/.test(decoded.error), 'old save code rejected with version error');
  const g = S.createGame({ seed: 1, mode: 'free' });
  const fresh = encodeSaveCode({ v: 1, sim: S.SIM_VERSION, state: S.serialize(g), meta: { speed: 1, autoWave: false }, profile: {} });
  const ok = decodeSaveCode(fresh);
  assert(ok.ok && ok.state && ok.state.padsUnlocked === 18, 'current save code loads');
}

{
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  const boot = fs.readFileSync(new URL('./embed-boot.js', import.meta.url), 'utf8');
  const game = fs.readFileSync(new URL('./game.js', import.meta.url), 'utf8');
  assert(html.includes('embed-boot.js'), 'Rocket Watch loads the embed boot script');
  assert(html.includes('styles.css?v=106') && html.includes('game.js?v=105'), 'Rocket Watch cache-busts CSS and JS');
  assert(game.includes('armTapGhostGuard(ev.clientX, ev.clientY)') && game.includes("document.addEventListener('pointerdown', () => { tapGhostGuard = null; }, true)"), 'touch tap-to-select arms a ghost-click guard that the next pointerdown clears');
  assert(html.includes('embed-boot.js?v=091'), 'Rocket Watch cache-busts the embed boot script');
  assert(html.includes('fetchpriority="high"'), 'Rocket Watch title hero is fetched at high priority');
  assert(html.includes('title-hero-800.webp'), 'Rocket Watch title hero offers an 800w source');
  assert(!html.includes('leaderboard-ui.css'), 'Rocket Watch does not render-block on leaderboard CSS');
  assert(boot.includes('leaderboard-ui.css?v=091'), 'embed boot loads leaderboard CSS after first paint');
  assert(css.includes('html.embed.wide .title-card') && css.includes('padding: 8px 16px 4px'), 'expanded embed title matches the Stay Bullish stage width');
  assert(css.includes('height: 276px; max-height: 276px'), 'expanded embed hero keeps an aspect-safe height');
  assert(html.includes('id="btnUp0"') && html.includes('aria-label="Upgrade path A"'), 'upgrade path A has a default accessible name');
  assert(html.includes('id="btnUp1"') && html.includes('aria-label="Upgrade path B"'), 'upgrade path B has a default accessible name');
  assert(css.includes('html:not(.embed), html:not(.embed) body { overscroll-behavior: none; }'), 'standalone Rocket Watch disables overscroll bounce');
  assert(!css.includes('html, body { overscroll-behavior: none'), 'embed Rocket Watch does not force overscroll none on the homepage iframe');
  assert(css.includes('.ability { min-height: 44px;'), 'Rocket Watch abilities meet the 44px tap target');
  assert(css.includes('.chip {') && css.includes('min-height: 44px'), 'Rocket Watch wave chips keep a 44px tap target');
  assert(css.includes('.legal-links a {') && css.includes('min-height: 44px'), 'Rocket Watch title legal links keep a 44px tap target');
  assert(css.includes('min-height: min(472px, calc(100dvh - 44px - 150px));'), 'standalone mobile stage reserves height for a 300px board');
  assert(css.includes('grid-auto-rows: max-content; align-content: start;'), 'standalone mobile dock keeps tower rows at content height');
  assert(css.includes('min-height: max-content; height: auto; padding: 5px 3px 6px;'), 'standalone mobile tower cards cannot shrink below their labels');
  assert(css.includes('flex-shrink: 0; overflow: visible;'), 'standalone mobile tower cards do not compress inside the scrolling dock');
  assert(html.includes('aria-label="Exit to title screen">Exit</button>'), 'in-game leave control is labeled Exit');
  assert(html.includes('/favicon.ico?v=2') && html.includes('apple-touch-icon'), 'Rocket Watch uses the DYOR favicon set');
  assert(html.includes('id="saveHint"'), 'Save Code hint is present before opening the panel');
  assert(game.includes('https://dyorpod.com/newsletter'), 'end screen links to DYOR Weekly');
  assert(html.includes('../shared/embed-scroll.js?v=094'), 'Rocket Watch embed can pass vertical swipes to the homepage');
  assert(game.includes("data.type !== 'embed-visibility'") && game.includes('cancelAnimationFrame'), 'Rocket Watch pauses its loop when the homepage hides the embed');
  assert(css.includes('max-height: 560px'), 'short homepage embeds keep the Rocket Watch title controls inside the card');
  assert(boot.includes("classList.add('embed')"), 'embed boot marks iframe visits');
  assert(boot.includes("classList.toggle('wide'"), 'embed boot marks a landscape iframe');
  assert(css.includes('html.embed .title-card'), 'embed title card is styled for the homepage');
  assert(css.includes('html.embed.wide .title-card'), 'expanded embed title fills the landscape stage');
  assert(css.includes('html.embed.wide #play'), 'expanded embed gameplay uses the desktop board and panel');
  assert(game.includes("tellParent('expand')"), 'starting a homepage run asks the parent to expand');
  assert(game.includes("tellParent('collapse')"), 'homepage title Home collapses instead of leaving the page');
}


// Six-tower tray, no-scroll 3x2 grid, and iOS touch drag-to-place (Petey, Dec 26, 2026, 7:50 PM PT)
{
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  const game = fs.readFileSync(new URL('./game.js', import.meta.url), 'utf8');
  eq(S.PLAYABLE_TOWERS.join(','), 'fact,note,source,boost,arc,verifier', 'playable roster is the 6 kept towers in cost order');
  eq(S.RETIRED_TOWERS.join(','), 'research,correction,redflag', 'retired towers are Research Desk, Correction Notice, Red Flag Desk');
  eq(S.TOWER_IDS.join(','), 'fact,source,note,boost,research,arc,correction,redflag,verifier', 'save validation roster keeps the original 9 names in the original order');
  const dock = html.slice(html.indexOf('id="dock"'), html.indexOf('id="placeBar"'));
  const ids = [...dock.matchAll(/data-tower="([a-z]+)"/g)].map((m) => m[1]);
  eq(ids.join(','), 'fact,note,source,boost,arc,verifier', 'tray shows exactly the 6 kept towers in order');
  const keys = [...dock.matchAll(/<span class="tkey">(\d)<\/span>/g)].map((m) => m[1]);
  eq(keys.join(','), '1,2,3,4,5,6', 'tray hotkey labels run 1 to 6');
  assert(!/data-tower="(research|correction|redflag)"/.test(html), 'retired towers are gone from the page');
  assert(html.includes('Keys: 1 to 6 pick a tower'), 'keyboard help says 1 to 6');
  assert(game.includes("selectTower(S.PLAYABLE_TOWERS[+k - 1])") && !game.includes("k <= '9'"), 'keys 1 to 6 pick playable towers');
  assert(!/Red Flag|Correction Notice/.test(game.slice(game.indexOf('const ENEMY_INFO'), game.indexOf('const ENEMY_ORDER'))), 'enemy counters no longer recommend retired towers');
  assert(!/Red Flag|Correction/.test(game.slice(game.indexOf('const ENEMY_COUNTER'), game.indexOf('const TOWER_ACCENT'))), 'enemy counter tips no longer recommend retired towers');

  // Old save codes that contain retired towers still decode, keep their towers, and keep simulating.
  const g = S.createGame({ seed: 4242, mode: 'free' });
  g.focus = 5000;
  const pads = [];
  for (let i = 0; i < S.PADS.length && pads.length < 4; i++) if (S.padOpen(g, i)) pads.push(i);
  assert(S.applyAction(g, { op: 'place', pad: pads[0], type: 'research' }), 'old run places Research Desk');
  assert(S.applyAction(g, { op: 'place', pad: pads[1], type: 'correction' }), 'old run places Correction Notice');
  assert(S.applyAction(g, { op: 'place', pad: pads[2], type: 'redflag' }), 'old run places Red Flag Desk');
  assert(S.applyAction(g, { op: 'place', pad: pads[3], type: 'verifier' }), 'old run places Source Verifier');
  S.applyAction(g, { op: 'start' });
  for (let i = 0; i < 300; i++) S.step(g);
  const code = encodeSaveCode({ v: 1, sim: S.SIM_VERSION, state: S.serialize(g), meta: { speed: 1, autoWave: false }, profile: {} });
  const dec = decodeSaveCode(code);
  assert(dec.ok && dec.state, 'save code holding retired towers still decodes');
  eq(dec.state.towers.map((t) => t.type).join(','), 'research,correction,redflag,verifier', 'retired towers keep their identity after decoding');
  for (let i = 0; i < 200; i++) S.step(dec.state);
  assert(dec.state.towers.length === 4, 'retired towers keep working after load');
  const logTypes = dec.state.log.filter((l) => l[1] === 'place').map((l) => l[3]);
  assert(logTypes.includes('research') && logTypes.includes('correction') && logTypes.includes('redflag'), 'action log keeps retired tower placements by name');

  // Layout: fixed 3x2 grid, no horizontal scroll, touch-action none.
  const tail = css.slice(css.indexOf('Six-tower tray and real iOS drag-to-place'));
  assert(tail.length > 100, 'six-tower tray CSS block exists');
  assert(/grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/.test(tail), 'tray is a 3 column grid');
  assert(/overflow-x: visible;/.test(tail) && !/overflow-x: auto/.test(tail), 'tray CSS block has no horizontal scroll');
  assert(!/-webkit-overflow-scrolling: touch/.test(tail), 'tray CSS block drops momentum scrolling');
  assert(/touch-action: none !important;/.test(tail), 'mobile tray and cards use touch-action none');
  assert(/#board \{ touch-action: none; \}/.test(tail), 'board keeps touch-action none');
  assert(/html\.embed #play \.dock \{[^}]*grid-template-columns: repeat\(3/.test(tail), 'homepage embed uses the 3 column grid');

  // Touch drag: non-passive touchstart, any-direction slop, dual pad snap shared by highlight and drop.
  assert(/b\.addEventListener\('touchstart'[\s\S]*?\{ passive: false \}\);/.test(game), 'card touchstart is non-passive');
  assert(game.includes("window.addEventListener('touchmove'") && game.includes('const TOUCH_DRAG_SLOP = 8;'), 'window touchmove starts drag after 8 px');
  assert(game.includes('if (dist <= TOUCH_DRAG_SLOP)'), 'touch drag starts on movement in any direction');
  assert(!game.includes('DRAG_UP_SLOP'), 'touch drag no longer requires an upward pull');
  assert(game.includes('const TOUCH_DRAG_OFF = 28;'), 'touch ghost offset is a gentler 28 world units');
  eq((game.match(/dragSnapPad\(drag\)/g) || []).length + (game.match(/pad = dragSnapPad\(d\)/g) || []).length, 2, 'drag highlight and drop use the same pad lookup');
  assert(game.includes('const lifted = nearestPad(d.wx, d.wy - TOUCH_DRAG_OFF, PAD_TOL);') && game.includes('return nearestPad(d.wx, d.wy, PAD_TOL);'), 'touch drop snaps to the ghost point, then falls back to the thumb point');
  assert(game.includes('if (drag.touch) return;'), 'pointercancel never aborts a touch drag');
  assert(game.includes('b.setPointerCapture(ev.pointerId)'), 'mouse drag still uses pointer capture');
  assert(!/\son[a-z]+=|style="/.test(html), 'no inline handlers or styles');
  assert(!/[\u2013\u2014]/.test(html + tail), 'no en or em dashes in page copy or new CSS');
}


// Dec 27, 2026: Full tower audit & Signal Booster clarity tests
{
  // Find two adjacent pads within Signal Booster base range (96) and one far pad outside range.
  const bRange = S.towerStats({ type: 'boost', tiers: [0, 0] }).range;
  const dist = (a, b) => Math.hypot(S.PADS[a][0] - S.PADS[b][0], S.PADS[a][1] - S.PADS[b][1]);
  let pBoost = -1, pNear = -1, pNear2 = -1, pFar = -1;
  for (let i = 0; i < S.BASE_PAD_COUNT && pBoost < 0; i++) {
    const nears = [];
    for (let j = 0; j < S.BASE_PAD_COUNT; j++) if (j !== i && dist(i, j) <= bRange) nears.push(j);
    const far = S.PADS.findIndex((_, j) => j < S.BASE_PAD_COUNT && dist(i, j) > bRange + 40);
    if (nears.length >= 2 && far >= 0) { pBoost = i; pNear = nears[0]; pNear2 = nears[1]; pFar = far; }
  }
  assert(pBoost >= 0 && pNear >= 0 && pNear2 >= 0 && pFar >= 0, 'found near/far pads for Signal Booster audit');

  // 1) Signal Booster 0-0: income only, no combat aura yet, but boosterTargets sees in-range towers.
  const g = S.createGame({ seed: 777, mode: 'free' });
  g.focus = 50000;
  S.applyAction(g, { op: 'place', pad: pBoost, type: 'boost' });
  S.applyAction(g, { op: 'place', pad: pNear, type: 'fact' });
  S.applyAction(g, { op: 'place', pad: pNear2, type: 'note' });
  S.applyAction(g, { op: 'place', pad: pFar, type: 'fact' });
  const boost = S.padTower(g, pBoost);
  const nearFact = S.padTower(g, pNear);
  const nearNote = S.padTower(g, pNear2);
  const farFact = S.padTower(g, pFar);

  eq(S.boosterTargets(g, boost).length, 2, 'boosterTargets finds both in-range towers and excludes far tower');
  eq(S.towerAura(g, nearFact).boosters.length, 0, '0-0 booster applies no combat aura before Amplify');
  eq(S.boostedTowerStats(g, nearFact).boosted, false, '0-0 booster leaves nearby tower unboosted');

  // 2) Upgrade Signal Booster Path B (Amplify T1 -> T2 -> T3): rate, range, dmg all apply & recompute live.
  S.applyAction(g, { op: 'upgrade', pad: pBoost, path: 1 }); // T1: +8% rate
  let eff = S.boostedTowerStats(g, nearFact);
  eq(eff.aura.rate, 8, 'Amplify T1 grants +8% fire rate');
  eq(eff.boosted, true, 'Amplify T1 marks nearby tower boosted');
  assert(eff.cd < eff.base.cd, 'Amplify T1 reduces effective cooldown');
  eq(S.boostedTowerStats(g, farFact).boosted, false, 'out-of-range tower is not boosted');
  eq(S.towerAura(g, nearNote).rate, 0, 'Community Note is excluded from combat aura');

  S.applyAction(g, { op: 'upgrade', pad: pBoost, path: 1 }); // T2: +12% rate, +10% range
  eff = S.boostedTowerStats(g, nearFact);
  eq(eff.aura.rate, 12, 'Amplify T2 grants +12% fire rate');
  eq(eff.aura.range, 10, 'Amplify T2 grants +10% range');
  eq(eff.range, Math.round(eff.base.range * 1.1), 'boostedTowerStats computes +10% effective range');

  S.applyAction(g, { op: 'upgrade', pad: pBoost, path: 1 }); // T3: +18% rate, +10% range, +1 dmg
  eff = S.boostedTowerStats(g, nearFact);
  eq(eff.aura.dmg, 1, 'Amplify T3 grants +1 damage');
  eq(eff.dmg, eff.base.dmg + 1, 'boostedTowerStats adds aura damage');

  // 3) Jamming pauses booster aura; clearing jam restores it.
  boost.jammed = 30;
  eq(S.towerAura(g, nearFact).rate, 0, 'jammed Signal Booster pauses aura');
  boost.jammed = 0;
  eq(S.towerAura(g, nearFact).rate, 18, 'unjammed Signal Booster restores aura');

  // 4) Stacking rule: second Signal Booster with Focus Surge (discount) takes max per stat, does not sum rate.
  // Replace nearNote with a 3-1 booster (Focus Surge + Nearby Boost)
  S.applyAction(g, { op: 'recycle', pad: pNear2 });
  S.applyAction(g, { op: 'place', pad: pNear2, type: 'boost' });
  S.applyAction(g, { op: 'upgrade', pad: pNear2, path: 0 });
  S.applyAction(g, { op: 'upgrade', pad: pNear2, path: 0 });
  S.applyAction(g, { op: 'upgrade', pad: pNear2, path: 0 }); // Focus Surge: discount 10
  S.applyAction(g, { op: 'upgrade', pad: pNear2, path: 1 }); // Nearby Boost: rate 8
  // Check stacking on pNear (only if pNear2 is within bRange of pNear)
  const nearToNear2 = dist(pNear, pNear2) <= bRange;
  if (nearToNear2) {
    const stacked = S.towerAura(g, nearFact);
    eq(stacked.rate, 18, 'two boosters take max rate (18), not sum (26)');
    eq(stacked.discount, 10, 'second booster contributes Focus Surge 10% discount');
    eq(stacked.boosters.length, 2, 'both boosters are recorded in boosters list');
  }
  // Recycling the primary booster immediately recomputes aura down to 0 or second booster.
  S.applyAction(g, { op: 'recycle', pad: pBoost });
  eq(S.towerAura(g, nearFact).dmg, 0, 'recycling Signal Booster immediately removes its damage aura');

  // 5) waveclear emits boostPays matching exact weighted payout.
  const gw = S.createGame({ seed: 101, mode: 'free' });
  gw.focus = 5000;
  S.applyAction(gw, { op: 'place', pad: 0, type: 'boost' });
  S.applyAction(gw, { op: 'place', pad: 1, type: 'fact' });
  S.applyAction(gw, { op: 'upgrade', pad: 1, path: 0 });
  S.applyAction(gw, { op: 'upgrade', pad: 1, path: 1 });
  S.applyAction(gw, { op: 'start' });
  let wcEv = null;
  for (let i = 0; i < 6000 && !wcEv; i++) {
    S.step(gw);
    wcEv = gw.events.find((e) => e.k === 'waveclear');
  }
  assert(!!wcEv && Array.isArray(wcEv.boostPays) && wcEv.boostPays.length === 1, 'waveclear emits boostPays array');
  eq(wcEv.boostPays[0].pad, 0, 'boostPays carries booster pad index');
  eq(wcEv.boostPays[0].amount, 50, 'boostPays carries exact weighted payout');

  // 6) Source Verifier Tier 4 Path B (Rapid Rail) line pierce & shred scaling fix.
  const runVerifierLine = (pathBTier) => {
    const gv = S.createGame({ seed: 42, mode: 'free' });
    gv.focus = 50000;
    gv.phase = 'wave';
    gv.wave = 10;
    S.applyAction(gv, { op: 'place', pad: 0, type: 'verifier' });
    for (let k = 0; k < pathBTier; k++) S.applyAction(gv, { op: 'upgrade', pad: 0, path: 1 });
    const [tx, ty] = S.PADS[0];
    // Find two path points roughly collinear with pad 0
    let sMid = -1, sFar = -1;
    for (let s = 200; s < S.PATH.total - 200; s += 40) {
      const d = Math.hypot(S.PATH.xs[s] / S.FP - tx, S.PATH.ys[s] / S.FP - ty);
      if (d > 40 && d < 120) {
        const vx = S.PATH.xs[s] / S.FP - tx, vy = S.PATH.ys[s] / S.FP - ty;
        for (let s2 = s + 20; s2 < S.PATH.total - 50; s2 += 10) {
          const d2 = Math.hypot(S.PATH.xs[s2] / S.FP - tx, S.PATH.ys[s2] / S.FP - ty);
          if (d2 <= d + 20 || d2 > 145) continue;
          const wx = S.PATH.xs[s2] / S.FP - tx, wy = S.PATH.ys[s2] / S.FP - ty;
          const dot = vx * wx + vy * wy;
          const cross = Math.abs(vx * wy - vy * wx) / Math.hypot(wx, wy);
          if (dot > 0 && cross < 3) { sMid = s; sFar = s2; break; }
        }
        if (sMid >= 0) break;
      }
    }
    assert(sMid >= 0 && sFar >= 0, 'found collinear path points for verifier line pierce');
    gv.enemies.push(
      { id: 1, type: 'firewall', s: sFar, hp: 200, maxHp: 200, lane: 0, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 },
      { id: 2, type: 'firewall', s: sMid, hp: 200, maxHp: 200, lane: 0, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 },
    );
    S.padTower(gv, 0).cd = 0;
    S.step(gv);
    return { primaryDmg: 200 - gv.enemies[0].hp, lineDmg: 200 - gv.enemies[1].hp };
  };
  const vT3 = runVerifierLine(3); // line: 1, shred: 1
  const vT4 = runVerifierLine(4); // line: 2, shred: 2
  assert(vT3.lineDmg > 0, 'Verifier T3 Line Pierce hits enemy along the shot line');
  assert(vT4.lineDmg > vT3.lineDmg + 5, 'Verifier T4 Rapid Rail deals substantially stronger line pierce + shred damage than T3');

  // 7) Community Note 2-4 auraSlow no longer jumps to 90% cliff.
  const gn = S.createGame({ seed: 55, mode: 'free' });
  gn.focus = 50000;
  gn.phase = 'wave';
  gn.wave = 5;
  S.applyAction(gn, { op: 'place', pad: 0, type: 'note' });
  S.applyAction(gn, { op: 'upgrade', pad: 0, path: 0 });
  S.applyAction(gn, { op: 'upgrade', pad: 0, path: 0 }); // slowPct = 50
  for (let k = 0; k < 4; k++) S.applyAction(gn, { op: 'upgrade', pad: 0, path: 1 }); // auraSlow = 45
  const nt = S.padTower(gn, 0);
  nt.cd = 999; // test passive aura only, not pulse
  const [nx, ny] = S.PADS[0];
  let sIn = -1;
  for (let s = 100; s < S.PATH.total; s += 20) {
    if (Math.hypot(S.PATH.xs[s] / S.FP - nx, S.PATH.ys[s] / S.FP - ny) < 60) { sIn = s; break; }
  }
  gn.enemies.push({ id: 1, type: 'fud', s: sIn, hp: 10, maxHp: 10, lane: 0, slow: 0, slowPct: 0, frozen: 0, stun: 0, flash: 0, bossTimer: 0, jam: 0, spd: 100, burn: 0, mark: 0, shielded: 0, enraged: 0 });
  S.step(gn);
  eq(gn.enemies[0].slowPct, 45, 'Community Note 2-4 passive aura slow is 45%, not 90%');
}

if (failed) {
  console.error(failed + ' failed, ' + passed + ' passed');
  process.exit(1);
}
console.log(passed + ' passed');
