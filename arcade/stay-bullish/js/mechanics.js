// Mechanic key registry: the contract between Reel's art manifests (forge_key) and the engine.
// World 1 kinds are live in sim.js. Worlds 2 to 12 keys are registered now with the rule each one follows,
// so Phase 2 code and art drop in without renaming. status: live = in sim.js; art = final art wired, sim lands in Phase 2.
export const MECHANICS = {
  // World 1 (live)
  spark:  { world: 1, art: 'spark',        damage: false, status: 'live', rule: 'Collect for points; streak multiplier rises every 5 in a row.' },
  cloud:  { world: 1, art: 'static_cloud', damage: true,  status: 'live', rule: 'Drifts up and down; touching costs a shield.' },
  tape:   { world: 1, art: 'red_tape',     damage: true,  status: 'live', rule: 'Barrier with a gap; fly through the gap.' },
  gantry: { world: 1, art: 'gantry_top',   damage: true,  status: 'live', rule: 'Launch gantry barrier with a gap; same rule as red tape.' },
  wind:   { world: 1, art: 'headwind',     damage: false, status: 'live', rule: 'Headwind zone pushes you down; the streaks are decor only.' },
  spike:  { world: 1, art: 'noise_spike',  damage: true,  status: 'live', rule: 'Pulses from floor and ceiling on a beat.' },
  orb:    { world: 1, art: 'echo_orb',     damage: true,  status: 'live', rule: 'Bounces between ceiling and floor.' },
  bot:    { world: 1, art: 'bot',          damage: true,  status: 'live', rule: 'Drifts toward your height once close.' },
  fog:    { world: 1, art: 'hype_fog',     damage: false, status: 'live', rule: 'Visual only; hazards near you show through.' },
  gate:   { world: 1, art: 'finish_gate',  damage: false, status: 'live', rule: 'Finish line; no hitbox.' },
  // Worlds 2 to 5 (live since Phase 2 Wave 1, Dec 16)
  static:  { world: 2, art: 'static_field', damage: true,  status: 'live', rule: 'Frames off, warn, on, on; only on frames hurt.' },
  door:    { world: 3, art: 'door',         damage: true,  status: 'live', rule: 'Closed door blocks; a key spark opens it.' },
  key:     { world: 3, art: 'key_spark',    damage: false, status: 'live', rule: 'Pickup that opens the next door.' },
  spinbar: { world: 4, art: 'spin_bar',     damage: true,  status: 'live', rule: 'Rotating bar with a capsule hitbox.' },
  popup:   { world: 5, art: 'popup',        damage: true,  status: 'live', rule: 'Pops in on a telegraph.' },
  lure:    { world: 5, art: 'lure_spark',   damage: false, status: 'live', rule: 'Spark that drifts toward danger.' },
  // Worlds 6 to 12 (Reel wave 2 keys; 6 to 8 live since Phase 2 Wave 1, 9 to 12 art only)
  bubble:  { world: 6,  art: 'lift_bubble',  damage: false, status: 'live', rule: 'Floats the rocket up; never damages.' },
  vent:    { world: 7,  art: 'vent',         damage: true,  status: 'live', rule: 'Idle, telegraph, erupt, erupt; only erupt frames hurt.' },
  surge:   { world: 8,  art: 'speed_surge',  damage: false, status: 'live', rule: 'Speed up zone; no damage.' },
  slow:    { world: 8,  art: 'slow_zone',    damage: false, status: 'live', rule: 'Slow down zone; no damage.' },
  ghost:   { world: 9,  art: 'mirror_ghost', damage: true,  status: 'art', rule: 'Mirrors your flight; hurts on contact.' },
  flip:    { world: 10, art: 'gravity_flip', damage: false, status: 'art', rule: 'Flips gravity while inside; no damage.' },
  tunnel:  { world: 11, art: 'canyon_teeth_top', damage: true, status: 'art', rule: 'Canyon teeth top and bottom; the gap narrows.' },
  school:  { world: 12, art: 'fish',         damage: true,  status: 'art', rule: 'Schools follow, then scatter.' },
  jelly:   { world: 12, art: 'router_jelly', damage: true,  status: 'art', rule: 'Drifting jelly hazard.' },
};

export const WORLD_KEYS = {};
for (const [k, m] of Object.entries(MECHANICS)) (WORLD_KEYS[m.world] = WORLD_KEYS[m.world] || []).push(k);
