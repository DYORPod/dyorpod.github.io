// Game content as data: 25 worlds, rockets, upgrades, achievements.
import { WORLD_KEYS } from './mechanics.js';
import { ART } from './art.js';
const P = { bright: '#31D1C6', violet: '#B39DFF', blue: '#60A5FA', pink: '#F472B6', coral: '#FF6F61', gold: '#E4B048', brand: '#13A9A6', emerald: '#34D399' };
const cyc = [P.bright, P.violet, P.blue, P.pink, P.coral, P.gold, P.emerald, P.brand];
const W = [
  ['Launchpad Skies', 'Sparks, FUD, red tape, wind, spikes, orbs, fog, bots', 'The Rumor Mill'],
  ['Static Shelf', 'Static fields blink on a beat', 'The Static King'],
  ['Paywall Peaks', 'Doors open with key sparks', 'The Gatekeeper'],
  ['Spin Cycle Straits', 'Rotating spin bars', 'The Spin Doctor'],
  ['Clickbait City', 'Lure sparks drift toward danger', 'Clickbait Colossus'],
  ['Filter Bubble Basin', 'Bubbles carry you upward', 'The Enclave'],
  ['Hot Take Volcano', 'Vents erupt on a telegraph', 'Hot Take Titan'],
  ['Doomscroll Drift', 'Speed surges and slow zones', 'The Endless Feed'],
  ['Deepfake Depths', 'Mirror ghosts copy your moves', 'The Doppel'],
  ['Algorithm Aurora', 'Gravity flip zones', 'The Algorithm'],
  ['Ratio Ridge', 'Narrowing tunnels', 'The Ratio'],
  ['Rumor Reef', 'Schools follow, then scatter', 'Rumor Leviathan'],
  ['Anon Source Abyss', 'Darkness with a light radius', 'The Anon'],
  ['Viral Vortex', 'Gravity wells pull you in', 'The Whirlcore'],
  ['Megaphone Mesa', 'Expanding shockwave rings', 'The Amplifier'],
  ['Hype Train Tracks', 'Crossing trains with warnings', 'The Hype Train'],
  ['Spam Storm', 'Light bullet patterns', 'The Spam Cannon'],
  ['Misquote Maze', 'Maze gates and switches', 'The Misquoter'],
  ['Doubt Glacier', 'Slippery momentum', 'The Rimeface'],
  ['Outrage Engine', 'Pistons and crushers', 'The Outrage Engine'],
  ['Thunderhead Heights', 'Lightning grids', 'Thunderhead'],
  ['Primary Source Orbit', 'Helpful slingshot orbits', 'The Distorter'],
  ['Signal Nebula', 'Gates to hit in order', 'Noise Nebula'],
  ['Archive Moon', 'Low gravity and timing rings', 'The Revisionist'],
  ['Clear Sky Summit', 'A remix of everything', 'The Final Narrative'],
];
export const WORLDS = W.map((w, i) => ({ n: i + 1, name: w[0], mech: w[1], boss: w[2], accent: cyc[i % cyc.length],
  phase: i === 0 ? 1 : i <= 4 ? 2 : i <= 11 ? 3 : i <= 18 ? 4 : 5, playable: i < 25, // All 25 worlds live (Phase 2 Waves 1 to 3)
  keys: WORLD_KEYS[i + 1] || [], art: !!ART.worlds[i + 1], mapBg: ART.worlds[i + 1] && ART.worlds[i + 1].map ? ART.worlds[i + 1].map.background : null }));

// Rockets look different but fly the same, so scores stay fair.
export const ROCKETS = [
  { id: 'o', name: 'Rocket O', color: '#0BA3A8', trail: P.gold, unlock: { stars: 0 }, note: 'The DYOR mark itself' },
  { id: 'signal', name: 'Bright Signal', color: P.bright, trail: '#F5FAFA', unlock: { stars: 6 } },
  { id: 'sunday', name: 'Sunday Violet', color: P.violet, trail: P.violet, unlock: { stars: 12 } },
  { id: 'golden', name: 'Golden Hour', color: P.gold, trail: P.coral, unlock: { stars: 20 } },
  { id: 'blueline', name: 'Blue Line', color: P.blue, trail: P.bright, unlock: { stars: 28 } },
  { id: 'nofud', name: 'No FUD Pink', color: P.pink, trail: P.gold, unlock: { world: 2 } },
  { id: 'coral', name: 'Coral Comet', color: P.coral, trail: P.gold, unlock: { world: 3 } },
  { id: 'watts', name: 'Emerald Volt', color: P.emerald, trail: P.bright, unlock: { world: 4 } },
  { id: 'paper', name: 'Paper White', color: '#F5FAFA', trail: P.bright, unlock: { world: 5 } },
  { id: 'midnight', name: 'Midnight', color: '#12424B', edge: '#31D1C6', trail: P.bright, unlock: { world: 8 } },
  { id: 'polargleam', name: 'Polargleam', color: P.bright, trail: P.violet, unlock: { world: 10 } },
  { id: 'summit', name: 'Clear Sky', color: '#F5FAFA', trail: P.gold, unlock: { world: 25 } },
];

// Upgrades cost Research Sparks earned by playing. Campaign only; Daily and Endless use the standard loadout.
export const UPGRADES = [
  { id: 'shield', name: 'Shield Plating', desc: 'Start each level with an extra shield.', steps: [{ cost: 150, v: 1 }, { cost: 450, v: 2 }] },
  { id: 'magnet', name: 'Spark Magnet', desc: 'Pull in sparks from farther away.', steps: [{ cost: 100, v: 5 }, { cost: 250, v: 10 }, { cost: 500, v: 15 }] },
  { id: 'saver', name: 'Streak Saver', desc: 'Forgives some missed sparks each level, so your streak keeps going.', steps: [{ cost: 200, v: 1 }, { cost: 500, v: 2 }] },
  { id: 'trim', name: 'Thruster Trim', desc: 'Climb a little faster.', steps: [{ cost: 120, v: 0.05 }, { cost: 320, v: 0.1 }] },
  { id: 'sense', name: 'Near Miss Sense', desc: 'Score near misses from a little farther away.', steps: [{ cost: 100, v: 4 }, { cost: 260, v: 8 }] },
];

export function loadoutFrom(save) {
  const lv = (id) => save.upgrades[id] || 0;
  const val = (id) => { const u = UPGRADES.find((x) => x.id === id); const l = lv(id); return l ? u.steps[l - 1].v : 0; };
  return { shields: 3 + val('shield'), magnet: val('magnet'), saver: val('saver'), vUpBoost: val('trim'), near: val('sense') };
}

// Achievements. Each test gets the finished run summary r and the save s.
export const ACHIEVEMENTS = [
  { id: 'first_liftoff', name: 'First Liftoff', desc: 'Clear any level.', test: (r) => r.cleared },
  { id: 'streak5', name: 'Streak x5', desc: 'Reach a streak of x5.', test: (r) => r.bestMult >= 5 },
  { id: 'untouched', name: 'Untouched', desc: 'Clear a level without a hit.', test: (r) => r.cleared && r.hits === 0 },
  { id: 'three_stars', name: 'Three Star Flight', desc: 'Earn 3 stars on a level.', test: (r) => r.stars === 3 && r.mode === 'campaign' },
  { id: 'comeback', name: 'Comeback', desc: 'Clear a level with one shield left.', test: (r) => r.cleared && r.shields === 1 },
  { id: 'w1_half', name: 'Halfway Up', desc: 'Clear level 5 of World 1.', test: (r, s) => !!(s.levels['1.5'] && s.levels['1.5'].cleared) },
  { id: 'w1_champ', name: 'World 1 Champion', desc: 'Beat The Rumor Mill.', test: (r, s) => !!(s.levels['1.10'] && s.levels['1.10'].cleared) },
  { id: 'w1_perfect', name: 'Launchpad Legend', desc: 'Earn all 30 stars in World 1.', test: (r, s) => worldStars(s, 1) >= 30 },
  // Phase 2 Wave 1: one champion badge per new world boss.
  { id: 'w2_champ', name: 'Off the Air', desc: 'Beat The Static King.', test: (r, s) => !!(s.levels['2.10'] && s.levels['2.10'].cleared) },
  { id: 'w3_champ', name: 'Gate Crasher', desc: 'Beat The Gatekeeper.', test: (r, s) => !!(s.levels['3.10'] && s.levels['3.10'].cleared) },
  { id: 'w4_champ', name: 'Straight Talk', desc: 'Beat The Spin Doctor.', test: (r, s) => !!(s.levels['4.10'] && s.levels['4.10'].cleared) },
  { id: 'w5_champ', name: 'Not Clicking', desc: 'Beat Clickbait Colossus.', test: (r, s) => !!(s.levels['5.10'] && s.levels['5.10'].cleared) },
  { id: 'w6_champ', name: 'Outside the Walls', desc: 'Beat The Enclave.', test: (r, s) => !!(s.levels['6.10'] && s.levels['6.10'].cleared) },
  { id: 'w7_champ', name: 'Cool Head', desc: 'Beat Hot Take Titan.', test: (r, s) => !!(s.levels['7.10'] && s.levels['7.10'].cleared) },
  { id: 'w8_champ', name: 'Logged Off', desc: 'Beat The Endless Feed.', test: (r, s) => !!(s.levels['8.10'] && s.levels['8.10'].cleared) },
  // Phase 2 Wave 2: one champion badge per new world boss.
  { id: 'w9_champ', name: 'The Real One', desc: 'Beat The Doppel.', test: (r, s) => !!(s.levels['9.10'] && s.levels['9.10'].cleared) },
  { id: 'w10_champ', name: 'Own Feed', desc: 'Beat The Algorithm.', test: (r, s) => !!(s.levels['10.10'] && s.levels['10.10'].cleared) },
  { id: 'w11_champ', name: 'Even Keel', desc: 'Beat The Ratio.', test: (r, s) => !!(s.levels['11.10'] && s.levels['11.10'].cleared) },
  { id: 'w12_champ', name: 'Calm Waters', desc: 'Beat Rumor Leviathan.', test: (r, s) => !!(s.levels['12.10'] && s.levels['12.10'].cleared) },
  { id: 'w13_champ', name: 'On the Record', desc: 'Beat The Anon.', test: (r, s) => !!(s.levels['13.10'] && s.levels['13.10'].cleared) },
  { id: 'w14_champ', name: 'Eye of Calm', desc: 'Beat The Whirlcore.', test: (r, s) => !!(s.levels['14.10'] && s.levels['14.10'].cleared) },
  { id: 'w15_champ', name: 'Quiet Please', desc: 'Beat The Amplifier.', test: (r, s) => !!(s.levels['15.10'] && s.levels['15.10'].cleared) },
  { id: 'w16_champ', name: 'Off the Rails', desc: 'Beat The Hype Train.', test: (r, s) => !!(s.levels['16.10'] && s.levels['16.10'].cleared) },
  // Phase 2 Wave 3: one champion badge per new world boss, plus the full campaign badge.
  { id: 'w17_champ', name: 'Inbox Clear', desc: 'Beat The Spam Cannon.', test: (r, s) => !!(s.levels['17.10'] && s.levels['17.10'].cleared) },
  { id: 'w18_champ', name: 'In Context', desc: 'Beat The Misquoter.', test: (r, s) => !!(s.levels['18.10'] && s.levels['18.10'].cleared) },
  { id: 'w19_champ', name: 'Thaw', desc: 'Beat The Rimeface.', test: (r, s) => !!(s.levels['19.10'] && s.levels['19.10'].cleared) },
  { id: 'w20_champ', name: 'Cool Running', desc: 'Beat The Outrage Engine.', test: (r, s) => !!(s.levels['20.10'] && s.levels['20.10'].cleared) },
  { id: 'w21_champ', name: 'Storm Chaser', desc: 'Beat Thunderhead.', test: (r, s) => !!(s.levels['21.10'] && s.levels['21.10'].cleared) },
  { id: 'w22_champ', name: 'True Orbit', desc: 'Beat The Distorter.', test: (r, s) => !!(s.levels['22.10'] && s.levels['22.10'].cleared) },
  { id: 'w23_champ', name: 'Clear Signal', desc: 'Beat Noise Nebula.', test: (r, s) => !!(s.levels['23.10'] && s.levels['23.10'].cleared) },
  { id: 'w24_champ', name: 'On the Record Books', desc: 'Beat The Revisionist.', test: (r, s) => !!(s.levels['24.10'] && s.levels['24.10'].cleared) },
  { id: 'w25_champ', name: 'Summit Reached', desc: 'Beat The Final Narrative.', test: (r, s) => !!(s.levels['25.10'] && s.levels['25.10'].cleared) },
  { id: 'legend_250', name: '250 Level Legend', desc: 'Clear all 250 campaign levels.', test: (r, s) => Object.keys(s.levels).filter((k) => /^\d+\.\d+$/.test(k) && s.levels[k].cleared).length >= 250 },
  { id: 'boss_flawless', name: 'Myth Buster', desc: 'Beat a boss without a hit.', test: (r) => r.cleared && r.boss && r.hits === 0 },
  { id: 'near10', name: 'Close Call', desc: '10 near misses in one run.', test: (r) => r.nearMisses >= 10 },
  { id: 'near100', name: 'Nerves of Steel', desc: '100 near misses in total.', test: (r, s) => s.stats.nearMisses >= 100 },
  { id: 'sparks500', name: 'Researcher', desc: 'Collect 500 sparks in total.', test: (r, s) => s.stats.sparks >= 500 },
  { id: 'sparks2500', name: 'Deep Diver', desc: 'Collect 2,500 sparks in total.', test: (r, s) => s.stats.sparks >= 2500 },
  { id: 'chain3', name: 'Echo Breaker', desc: 'Collect every spark in 3 spark chains in one run.', test: (r) => r.chainsDone >= 3 },
  { id: 'high_road', name: 'The High Road', desc: 'Grab 5 Gold Sparks in High Road.', test: (r) => r.levelId === '1.7' && r.goldSparks >= 5 },
  { id: 'fog_walker', name: 'Through the Hype', desc: 'Clear Hype Fog without a hit.', test: (r) => r.levelId === '1.8' && r.cleared && r.hits === 0 },
  { id: 'bot_whisperer', name: 'Bot Whisperer', desc: '3 stars on Bot Swarm.', test: (r) => r.levelId === '1.9' && r.stars === 3 },
  { id: 'daily_flyer', name: 'Daily Flyer', desc: 'Finish a Daily Challenge.', test: (r) => r.mode === 'daily' && r.cleared },
  { id: 'daily_three', name: 'Sharp Today', desc: '3 stars on a Daily Challenge.', test: (r) => r.mode === 'daily' && r.stars === 3 },
  { id: 'endless_1k', name: 'Long Haul', desc: 'Fly 1,000 m in Endless.', test: (r) => r.mode === 'endless' && r.meters >= 1000 },
  { id: 'endless_3k', name: 'Stay Bullish', desc: 'Fly 3,000 m in Endless.', test: (r) => r.mode === 'endless' && r.meters >= 3000 },
  { id: 'score10k', name: 'Five Figures', desc: 'Score 10,000 in one run.', test: (r) => r.score >= 10000 },
  { id: 'new_rocket', name: 'New Ride', desc: 'Unlock a new rocket.', test: (r, s) => s.rockets.length >= 2 },
  { id: 'upgrade_first', name: 'Tinkerer', desc: 'Get your first upgrade.', test: (r, s) => Object.values(s.upgrades).some((v) => v > 0) },
  { id: 'maxed', name: 'Fully Tuned', desc: 'Max out an upgrade track.', test: (r, s) => UPGRADES.some((u) => (s.upgrades[u.id] || 0) >= u.steps.length) },
];

export function worldStars(s, w) { let n = 0; for (const k in s.levels) if (k.startsWith(w + '.')) n += s.levels[k].stars || 0; return n; }
export function totalStars(s) { let n = 0; for (const k in s.levels) n += s.levels[k].stars || 0; return n; }
