import { readProfile, commitProfile, noteDailyPlayed, noteWeekly, challengeForDate, weekId, prevDayKey, visibleStreak } from '../shared/profile.js';
import { load, persist, defaults } from './js/save.js';
import { createLeaderboard } from '../rocket-watch/leaderboard-ui.js';
import { createHintQueue, clearCallout } from './js/hints.js';
import { resultsHeadline } from './js/results.js';
import { feelMs } from './js/feel.js';
import { packLog, unpackLog, tapeFromRun, replay, openGhost, stepGhost, shouldSaveGhost } from './js/ghost.js';
import { createRun, step } from './js/sim.js';
import { buildDaily, buildEndless, buildLevel, campaignSpeed, bossSpeed, patternPack, densityBand } from './js/levels.js';

let passed = 0, failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; return; }
  failed++;
  console.error('FAIL:', msg);
}
function eq(a, b, msg) { assert(a === b, msg + ' (got ' + a + ', expected ' + b + ')'); }

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
const TOKEN = 'abcXYZ_0123456789abcXYZ_0123456789abcX';

// Shared profile reads the real Stay Bullish save, not the unused legacy names.
{
  const store = memory();
  store.setItem('dyor-stay-bullish-v1', JSON.stringify({
    username: 'Pilot_One', playerToken: TOKEN, settings: { sound: false, reduced: true, shake: true },
  }));
  const id = createLeaderboard({ storage: store }).getIdentity();
  eq(id.username, 'Pilot_One', 'Rocket Watch reads the Stay Bullish username');
  eq(id.playerToken, TOKEN, 'player token carries with the username');
  const profile = readProfile(store);
  eq(profile.reduced, true, 'reduced motion migrates from Stay Bullish');
  eq(profile.sound, false, 'sound stays off when the save says off');
}

// Legacy keys still work, and a Rocket Watch name fills an empty Stay Bullish save.
{
  const store = memory();
  store.setItem('sb.save', JSON.stringify({ username: 'Legacy_One', playerToken: TOKEN }));
  eq(createLeaderboard({ storage: store }).getIdentity().username, 'Legacy_One', 'legacy sb.save still hands off');
}
{
  const store = memory();
  store.setItem('rw.lb.username', JSON.stringify({ username: 'Watch_One', playerToken: TOKEN }));
  store.setItem('dyor-rocket-watch-sfx', 'on');
  const save = load(store);
  eq(save.username, 'Watch_One', 'Stay Bullish load picks up a Rocket Watch username');
  eq(save.settings.sound, true, 'sound on migrates from Rocket Watch');
  eq(readProfile(store).soundSet, true, 'shared profile records an explicit sound choice');
}
{
  const store = memory();
  const fresh = load(store);
  eq(fresh.username, '', 'new profile has no username');
  eq(fresh.settings.sound, false, 'sound defaults off');
  eq(readProfile(store).soundSet, false, 'a first visit has not chosen sound');
}

// Writing from either game updates the shared record the other one reads.
{
  const store = memory();
  const named = createLeaderboard({ storage: store }).setUsername('Arcade_Pilot');
  eq(named.ok, true, 'Rocket Watch accepts a shared username');
  eq(load(store).username, 'Arcade_Pilot', 'Stay Bullish sees the Rocket Watch username');
}
{
  const store = memory();
  const save = defaults();
  save.username = 'Pilot_One';
  save.playerToken = TOKEN;
  save.settings.sound = false;
  save.settings.reduced = false;
  assert(persist(save, store), 'Stay Bullish save persists');
  eq(createLeaderboard({ storage: store }).getIdentity().username, 'Pilot_One', 'Rocket Watch sees a new Stay Bullish username');
  eq(readProfile(store).reduced, false, 'explicit reduced motion off is shared');
}

// An existing shared username wins over an older game save.
{
  const store = memory();
  commitProfile({ username: 'Shared_Name', playerToken: TOKEN, sound: false, soundSet: true, reduced: null, reducedSet: false }, store);
  store.setItem('dyor-stay-bullish-v1', JSON.stringify({ username: 'Old_Name', playerToken: TOKEN, settings: { sound: false } }));
  eq(load(store).username, 'Shared_Name', 'shared profile username wins');
}

// One hint on screen at a time. The next line waits.
{
  const q = createHintQueue(1);
  assert(q.offer('a', 'Grab Research Sparks'), 'first hint is queued');
  assert(q.offer('b', 'Let go to glide'), 'second hint waits');
  assert(!q.offer('a', 'Grab Research Sparks'), 'the same hint is not queued twice');
  eq(q.tick(0).text, 'Grab Research Sparks', 'only the first hint shows');
  eq(q.waiting, 1, 'the other hint is still waiting');
  q.tick(0.4);
  eq(q.current.text, 'Grab Research Sparks', 'the first hint stays up');
  eq(q.tick(0.7).text, 'Let go to glide', 'the next hint shows after the first finishes');
  const away = clearCallout(96, 70, 96, 52, 396);
  assert(away.x >= 96 + 80, 'callout moves clear of the rocket');
  assert(away.y >= 52 + 46, 'callout stays below the HUD band');
}

// Failed world runs show the attempt. Clears keep the carried run total.
eq(resultsHeadline({ mode: 'campaign', cleared: false, score: 518, carry: 0 }), 518, 'failed world headline is the attempt');
eq(resultsHeadline({ mode: 'campaign', cleared: true, score: 518, carry: 1000 }), 1518, 'cleared world headline keeps the run total');
eq(resultsHeadline({ mode: 'endless', cleared: false, score: 518, carry: 0 }), 518, 'endless headline is the run score');

// Hit-stop is 40 to 60 ms, and reduced motion skips the juice.
assert(feelMs('hit', false) >= 40 && feelMs('hit', false) <= 60, 'hit-stop is 40 to 60 ms');
eq(feelMs('boost', false), 0, 'thrust press does not freeze the sim');
eq(feelMs('hit', true), 0, 'reduced motion skips hit-stop');
eq(feelMs('boost', true), 0, 'reduced motion keeps thrust immediate');
eq(feelMs('death', true), 0, 'reduced motion skips the death beat');
assert(feelMs('death', false) >= 400, 'death beat has time to read');

// Ghost tape replays the same 60 Hz flight.
{
  const level = buildDaily('20261221');
  const log = [8, 30, 55, 90, 140, 200];
  const first = replay(level, null, log, 240);
  const tape = tapeFromRun({ log, tick: 240 }, first.run.score || 1, { seed: level.seed, key: '20261221' });
  assert(tape && tape.pack && tape.pack.length < 400, 'ghost tape stays compact');
  const back = unpackLog(tape.pack);
  eq(back.join(','), log.join(','), 'pack and unpack keep the toggle ticks');
  const second = replay(level, null, back, 240);
  eq(second.ys.length, first.ys.length, 'replay length matches');
  let same = true;
  for (let i = 0; i < first.ys.length; i++) if (first.ys[i] !== second.ys[i]) same = false;
  assert(same, 'ghost replay matches the recorded flight');
  const ghost = openGhost(level, null, tape);
  const ys = [];
  for (let i = 0; i < 240 && ghost && !ghost.hidden; i++) { stepGhost(ghost); ys.push(ghost.run.y); }
  eq(ys[10], first.ys[10], 'live ghost steps with the sim');
  eq(ys[80], first.ys[80], 'live ghost stays on the recording');
}

// A new Daily day replaces yesterday's ghost even when the new score is lower.
{
  const yesterday = { key: '20261220', score: 900, pack: 'a', ticks: 10 };
  assert(shouldSaveGhost(yesterday, '20261221', 120), 'a new day replaces the Daily ghost');
  assert(!shouldSaveGhost({ key: '20261221', score: 900, pack: 'a' }, '20261221', 120), 'a lower score on the same day keeps the ghost');
  assert(shouldSaveGhost({ key: '20261221', score: 100, pack: 'a' }, '20261221', 120), 'a higher score on the same day replaces the ghost');
  assert(shouldSaveGhost(null, '20261221', 10), 'the first Daily ghost is saved');
}

// An old streak is not shown once a day has been missed.
{
  eq(visibleStreak({ count: 4, lastKey: '20261221' }, '20261221'), 4, 'today keeps the streak');
  eq(visibleStreak({ count: 4, lastKey: '20261220' }, '20261221'), 4, 'yesterday keeps the streak');
  eq(visibleStreak({ count: 4, lastKey: '20261219' }, '20261221'), 0, 'a missed day hides the streak');
  eq(visibleStreak({ count: 0, lastKey: '20261221' }, '20261221'), 0, 'a zero streak stays zero');
}

// A direct sim with the same log matches replay, so the ghost uses the real step function.
{
  const level = buildEndless(99);
  const run = createRun(level, null, { noEvents: true });
  const log = [5, 20, 40];
  let v = false, i = 0;
  for (let n = 0; n < 80 && !run.done; n++) {
    while (i < log.length && log[i] === run.tick) { v = !v; i++; }
    step(run, v);
  }
  const again = replay(level, null, log, 80);
  eq(again.run.y, run.y, 'replay uses the same sim as a live run');
  eq(again.run.d, run.d, 'replay distance matches');
}

// Daily streaks and the rotating weekly challenge.
{
  eq(prevDayKey('20261221'), '20261220', 'previous day key');
  let streak = noteDailyPlayed(null, '20261220');
  eq(streak.count, 1, 'first daily starts a streak');
  streak = noteDailyPlayed(streak, '20261220');
  eq(streak.count, 1, 'playing the same day does not add a day');
  streak = noteDailyPlayed(streak, '20261221');
  eq(streak.count, 2, 'the next day continues the streak');
  streak = noteDailyPlayed(streak, '20261223');
  eq(streak.count, 1, 'a missed day starts the streak over');
  const sparks = { week: '2026-W51', id: 'sparks', goal: 40, label: 'Grab 40 Research Sparks in one run', measure: (s) => s.sparks || 0 };
  let week = noteWeekly(null, sparks, { sparks: 12, mode: 'daily' });
  eq(week.progress, 12, 'weekly progress records the run');
  eq(week.done, false, 'a short run does not finish the weekly');
  week = noteWeekly(week, sparks, { sparks: 40, mode: 'endless' });
  eq(week.done, true, 'reaching the goal finishes the weekly');
  week = noteWeekly(week, sparks, { sparks: 1, mode: 'daily' });
  eq(week.progress, 40, 'a finished weekly does not drop progress');
  const dated = challengeForDate(new Date('2026-12-21T18:00:00Z'));
  eq(dated.week, weekId(new Date('2026-12-21T18:00:00Z')).id, 'weekly id is deterministic');
  assert(dated.goal > 0 && dated.label.indexOf('\u2014') === -1 && dated.label.indexOf('\u2013') === -1, 'weekly copy has no em or en dash');
}

// Worlds 1 to 3 stay on the old pace. Worlds 10 to 25 clear the old 190 cap and pack tighter.
eq(buildLevel('1.1').speed, 140, 'world 1 opener speed is unchanged');
eq(buildLevel('3.1').speed, campaignSpeed(3, 0), 'world 3 uses the early cap');
eq(campaignSpeed(3, 7), 180, 'world 3 never hits the late spice');
eq(campaignSpeed(9, 7), 190, 'world 9 still caps at 190');
assert(campaignSpeed(10, 0) > 190, 'world 10 scroll speed clears 190');
assert(campaignSpeed(25, 0) > campaignSpeed(10, 0), 'world 25 is faster than world 10');
assert(campaignSpeed(25, 0) > 240, 'world 25 cap is well above 190');
eq(bossSpeed(3), 170, 'early bosses stay at 170');
assert(bossSpeed(10) > 170 && bossSpeed(25) > bossSpeed(10), 'late bosses speed up');
eq(patternPack(2), 1, 'early worlds are not squeezed');
assert(patternPack(10) < 1 && patternPack(25) < patternPack(10), 'late worlds pack hazards tighter');
const early = densityBand(3, 1), late = densityBand(22, 4);
assert(late[0] > early[0] && late[1] > early[1], 'late density band is higher');
eq(buildLevel('10.10').speed, bossSpeed(10), 'world 10 boss uses the late boss speed');
eq(buildLevel('25.8').speed, campaignSpeed(25, 6), 'a late level uses the spiced speed');

function pace(id) {
  const level = buildLevel(id);
  const n = level.items.filter((it) => it.t !== 'hint' && it.t !== 'gate').length;
  return n * level.speed / level.length;
}
assert(pace('20.6') > pace('3.6'), 'world 20 throws more hazards per second than world 3');
assert(pace('12.4') > pace('2.4'), 'world 12 is spicier than world 2');

// Homepage uses launcher cards. Standalone desktop uses a landscape card. Narrow HUD rules keep LEVEL off the shields.
{
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('./css/game.css', import.meta.url), 'utf8');
  const render = fs.readFileSync(new URL('./js/render.js', import.meta.url), 'utf8');
  const home = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const site = fs.readFileSync(new URL('../../assets/site.css', import.meta.url), 'utf8');
  const embed = fs.readFileSync(new URL('../embed.js', import.meta.url), 'utf8');
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert(css.includes('html:not(.embed) .sb-card{width:min(100%,1120px,calc((100svh - 32px) * 16 / 9));aspect-ratio:16/9'), 'standalone desktop card is landscape');
  assert(css.includes('html.embed .sb-card{width:100%;height:100%;max-height:none;aspect-ratio:auto;border:0;border-radius:0;outline:none}'), 'embed card still fills the homepage iframe');
  assert(css.includes('html.embed.wide .screen.title:has(.sb-title-hero){padding:8px 16px 4px'), 'expanded homepage embed uses the shared DYOR Arcade title layout');
  assert(css.includes('--sb-col-w'), 'wide layout uses a JS column width so Safari does not depend on cqh');
  assert(css.includes('@container (max-width:400px)'), 'narrow HUD container rules exist');
  assert(css.includes('html.hud-narrow .hud'), 'expanded play compacts the HUD from the 3:4 column width');
  assert(css.includes('.sb-card.playing .hud{padding-right:70px}'), 'narrow playing HUD leaves room for Home without crushing LEVEL');
  assert(render.includes('const wide = cssW >= 500 && cssH > 0 && cssW / cssH > W / H + 0.01'), 'landscape letterbox applies on wide desktop cards only');
  assert(render.includes("root.classList.toggle('hud-narrow'"), 'renderer marks a narrow HUD column on wide cards');
  assert(home.includes('/arcade/embed.js?v=101'), 'homepage loads the dual game embed loader');
  assert(home.includes('assets/site.css?v=102'), 'homepage cache-busts site CSS');
  assert(home.includes('<span>📈 Weekday Market Check</span>'), 'hero pillars keep Weekday Market Check on one phrase');
  assert(!home.includes('data-listen-show') && !home.includes('class="listen"'), 'Shows grid cards no longer include Listen buttons');
  assert(home.includes('DYOR Sunday') && home.indexOf('DYOR Sunday') < home.indexOf('DYOR Watts Next'), 'DYOR Sunday stays first in the Shows grid');
  assert(site.includes('.dyor-arcade-stage{box-sizing:border-box;min-width:0;max-width:100%'), 'expanded stage stays inside the arcade box');
  assert(embed.includes('box.clientWidth - pad'), 'expanded stage width uses the arcade box content width');
  assert(html.includes('css/game.css?v=102') && html.includes('js/main.js?v=1230'), 'Stay Bullish cache-busts CSS and JS');
  assert(html.includes('js/art.js"') && !html.includes('js/art.js?v=080'), 'Stay Bullish preloads art.js at the same URL the module imports');
  assert(html.includes('SpaceGrotesk-Variable.woff2') && html.includes('rel="preload"'), 'Stay Bullish preloads Space Grotesk to cut title CLS');
  assert(css.includes('.hud-l{font-size:11px;letter-spacing:.06em'), 'Stay Bullish HUD labels are at least 10px');
  assert(css.includes('.icon-btn{width:44px;height:44px}'), 'Stay Bullish pause stays 44px on narrow cards');
  assert(css.includes('html:not(.embed) .sb-card{width:100%;height:100%;height:100svh;height:100dvh'), 'standalone phones fill the play viewport');
  assert(css.includes('html:not(.embed) .sb-title-hero,html:not(.embed) .sb-title-hero img{height:132px}'), 'standalone desktop locks the title hero height before JS');
  assert(css.includes('html.embed.wide .sb-title-hero,html.embed.wide .sb-title-hero img{height:276px'), 'expanded homepage Stay Bullish hero keeps an aspect-safe height');
  assert(css.includes('flex-shrink:0'), 'Stay Bullish title hero does not shrink below its image height');
  const main = fs.readFileSync(new URL('./js/main.js', import.meta.url), 'utf8');
  assert(main.includes('R.ensureArt()') && main.includes("if (name !== 'title') ensureSprites();"), 'Stay Bullish defers gameplay art until Play, Campaign, Daily, or another non-title screen');
  assert(render.includes("img.src = 'art/collect-sparkle-sheet.webp'"), 'Stay Bullish loads the collect sparkle sheet as WebP');
  assert(render.includes('this.artArmed = false'), 'Stay Bullish renderer waits to fetch sprites until art is armed');
  assert(!fs.existsSync(new URL('./art/collect-sparkle-sheet.png', import.meta.url)), 'unused sparkle PNG is removed after the WebP conversion');
  assert(fs.existsSync(new URL('./art/collect-sparkle-sheet.webp', import.meta.url)), 'sparkle WebP is present');
  assert(html.includes('../shared/embed-scroll.js?v=094'), 'Stay Bullish embed can pass vertical swipes to the homepage');
  const scroll = fs.readFileSync(new URL('../shared/embed-scroll.js', import.meta.url), 'utf8');
  assert(scroll.includes('t.screenY') && scroll.includes('t.clientY'), 'embed scroll uses screen coordinates with a client fallback');
  assert(embed.includes("type: 'embed-visibility'"), 'homepage tells mounted games when the iframe is hidden');
  assert(main.includes("data.type !== 'embed-visibility'") && main.includes('cancelAnimationFrame'), 'Stay Bullish pauses its loop when the homepage hides the embed');
  assert(site.includes('body.arcade-expanded .dyor-arcade-play{display:none !important}'), 'expanded homepage hides the launcher Play pills');
  assert(site.includes('body.arcade-expanded #dyor-arcade,body.arcade-expanded .dyor-arcade-shell{scroll-margin-top:'), 'expanded arcade shell clears the sticky header');
  assert(site.includes('.dyor-arcade-open{display:inline-flex;align-items:center;justify-content:center;min-height:44px'), 'mobile launcher links keep a 44px tap target');
  assert(site.includes('dyor-arcade-box'), 'homepage wraps arcade games in one DYOR Arcade box');
  assert(site.includes('repeat(auto-fit,minmax(260px,1fr))'), 'homepage launcher grid can take a third game');
  assert(site.includes('body.arcade-expanded .hero>.dyor-player{display:flex'), 'expanded arcade keeps the hero player visible so listeners can scroll back to it');
  assert(!site.includes('body.arcade-expanded .hero>.dyor-player{display:none}'), 'expanded arcade no longer hides the hero player');
  assert(site.includes('body.arcade-expanded.dyor-mini-visible .hero'), 'expanded arcade leaves room for the sticky mini-player');
  assert(site.includes('body{overflow-x:visible;overflow-y:visible}'), 'body overflow does not break sticky');
  assert(!site.includes('body.arcade-expanded{overflow-x:hidden}'), 'expanded mode does not set overflow-x hidden');
  assert(embed.includes('rocket-watch/index.html?embed=1') && embed.includes('stay-bullish/index.html?embed=1'), 'homepage mounts both games after Play');
  assert(embed.includes('data-arcade-play'), 'homepage launcher cards expose a Play button');
  assert(embed.includes('--dyor-mini-h'), 'expanded stage height accounts for the mini-player');
  assert(!embed.includes('mountAll()'), 'homepage does not mount game iframes before Play');
}

console.log(passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
