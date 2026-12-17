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
  // Worlds 6 to 12 (Reel wave 2 keys; 6 to 8 live since Phase 2 Wave 1, 9 to 12 live since Phase 2 Wave 2)
  bubble:  { world: 6,  art: 'lift_bubble',  damage: false, status: 'live', rule: 'Floats the rocket up; never damages.' },
  vent:    { world: 7,  art: 'vent',         damage: true,  status: 'live', rule: 'Idle, telegraph, erupt, erupt; only erupt frames hurt.' },
  surge:   { world: 8,  art: 'speed_surge',  damage: false, status: 'live', rule: 'Speed up zone; no damage.' },
  slow:    { world: 8,  art: 'slow_zone',    damage: false, status: 'live', rule: 'Slow down zone; no damage.' },
  ghost:   { world: 9,  art: 'mirror_ghost', damage: true,  status: 'live', rule: 'Mirrors your flight; hurts on contact.' },
  flip:    { world: 10, art: 'gravity_flip', damage: false, status: 'live', rule: 'Flips gravity while inside; no damage.' },
  tunnel:  { world: 11, art: 'canyon_teeth_top', damage: true, status: 'live', rule: 'Canyon teeth top and bottom; the gap narrows.' },
  school:  { world: 12, art: 'fish',         damage: true,  status: 'live', rule: 'Schools follow, then scatter.' },
  jelly:   { world: 12, art: 'router_jelly', damage: true,  status: 'live', rule: 'Drifting jelly hazard.' },
  // Worlds 13 to 16 (Reel wave 3 keys, live since Phase 2 Wave 2)
  darkness: { world: 13, art: 'darkness_mask', damage: false, status: 'live', rule: 'Only a light radius around the rocket is lit.' },
  lurker:  { world: 13, art: 'lurker',       damage: true,  status: 'live', rule: 'Drifts toward the rocket; eyes glow in the dark.' },
  well:    { world: 14, art: 'gravity_well', damage: true,  status: 'live', rule: 'Pulls within 140 px; only the core and shards hurt.' },
  shock:   { world: 15, art: 'shockwave',    damage: true,  status: 'live', rule: 'Expanding ring; only the ring line hurts.' },
  train:   { world: 16, art: 'train_car',    damage: true,  status: 'live', rule: 'Crosses fast after a crossing signal of 1 s.' },
  // Worlds 17 to 25 (Reel waves 3 and 4 keys, live since Phase 2 Wave 3)
  bullets: { world: 17, art: 'spam_envelope', damage: true,  status: 'live', rule: 'Envelope volleys fly in once you get close.' },
  mine:    { world: 17, art: 'popup_mine',   damage: true,  status: 'live', rule: 'Blinking mine; always solid.' },
  gate:    { world: 18, art: 'maze_gate_top', damage: true, status: 'live', rule: 'Closed until its switch is collected; then thread its gap.' },
  switch:  { world: 18, art: 'switch',       damage: false, status: 'live', rule: 'Pickup that slides its gates open.' },
  slippery:{ world: 19, art: 'ice_patch',    damage: false, status: 'live', rule: 'Ice keeps momentum; every push is softer.' },
  crusher: { world: 20, art: 'crusher_top',  damage: true,  status: 'live', rule: 'Rest, telegraph, slam, hold; hurts only while extended.' },
  grid:    { world: 21, art: 'lightning_grid', damage: true, status: 'live', rule: 'Idle and telegraph are safe; live frames hurt.' },
  slingshot:{ world: 22, art: 'slingshot',   damage: false, status: 'live', rule: 'Orbit ring floats you through; the core is solid.' },
  relay:   { world: 23, art: 'relay_gate',   damage: false, status: 'live', rule: 'Gates 1, 2, 3 in order pay a chain bonus.' },
  ring:    { world: 24, art: 'timing_ring',  damage: false, status: 'live', rule: 'Bonus when the lit arc faces you; low gravity world.' },
  remix:   { world: 25, art: 'summit_pillar_top', damage: true, status: 'live', rule: 'A remix of every earlier mechanic.' },
};

export const WORLD_KEYS = {};
for (const [k, m] of Object.entries(MECHANICS)) (WORLD_KEYS[m.world] = WORLD_KEYS[m.world] || []).push(k);
