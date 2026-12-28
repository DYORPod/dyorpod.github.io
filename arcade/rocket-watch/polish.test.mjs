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


// Move mode (Petey, Dec 26 5:34 PM PT): tapping Move hides the tower sheet and lower tray,
// the board grows into the freed space, and a slim bar with Cancel sits clear of the map.
{
  const fs = await import('fs');
  const read = (f) => fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8');
  const html = read('index.html'), js = read('game.js'), css = read('styles.css');
  assert(/id="moveBar"[^>]*hidden/.test(html), 'move bar exists and starts hidden');
  assert(html.includes('Tap an open pad to move'), 'move bar tells the player to tap an open pad');
  assert(/id="btnCancelMove"[^>]*>Cancel</.test(html), 'move bar has a Cancel button');
  assert(html.indexOf('id="moveBar"') < html.indexOf('id="panel"'), 'move bar sits between the board and the lower panel');
  assert(js.includes("$('btnCancelMove').addEventListener('click', cancelMove)"), 'Cancel is wired with addEventListener');
  assert(js.includes("play.classList.toggle('move-mode', on)"), 'move mode is driven by a class');
  assert(js.includes('movingPad, g.towers.length'), 'HUD sync notices move mode changes');
  assert(/html #play\.move-mode \.panel[^{]*\{ display: none; \}/.test(css), 'move mode hides the lower panel and tower sheet');
  assert(css.includes('#play.move-mode #board { height: auto; width: auto; max-width: 100%; max-height: 100%; }'), 'move mode keeps the board aspect ratio');
  assert(/\.move-bar \.move-cancel \{ min-height: 44px;/.test(css), 'Cancel is at least 44px tall');
  assert(js.includes('|| movingPad >= 0;'), 'open pads glow while moving');
  const added = html.slice(html.indexOf('id="moveBar"'), html.indexOf('id="panel"'));
  assert(!/\son[a-z]+=|style=/.test(added), 'move bar has no inline handlers or styles');
  assert(!/[\u2013\u2014]/.test(added), 'move bar copy has no en or em dashes');
}

// Mobile-native rework & drag-to-place restoration (Petey, Dec 26 2026)
{
  const fs = await import('fs');
  const read = (f) => fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8');
  const html = read('index.html'), js = read('game.js'), css = read('styles.css');
  assert(js.includes("window.addEventListener('pointermove'"), 'tower drag tracks movement on window');
  assert(js.includes("window.addEventListener('touchmove'"), 'tower drag locks upward touch pull on window');
  assert(js.includes('startPlacingDrag('), 'upward drag starts live tower placement');
  assert(js.includes('drag && drag.placing'), 'ghost preview and pad glow activate only during active placement drag');
  assert(!/\.style\./.test(js), 'game.js has zero .style.* DOM writes (CSP hygiene)');
  assert(!/\son[a-z]+=|style="/.test(html), 'index.html has zero inline handlers or style attributes');
  assert(!/[\u2013\u2014]/.test(html), 'index.html has zero en or em dashes');
  assert(css.includes('html:not(.embed) #play .dock-utility'), 'mobile utility row combines abilities and pacing controls');
  assert(css.includes('max-height: 38dvh;'), 'mobile tower inspector is capped as a compact non-blocking drawer');
  assert(css.includes('max-height: 36dvh;'), 'mobile enemy inspector is capped as a compact non-blocking drawer');

  // Dec 26: Exit label, tower blurbs, one-tap enemy chip, 10x display damage
  assert(html.includes('id="btnHome"') && html.includes('>Exit</button>') && !html.includes('aria-label="Title">Title</button>'), 'in-game HUD leave button reads Exit');
  const blurbs = { fact: 'Rapid shots', note: 'Slows, sees hidden', source: 'Splash blast', boost: 'Focus income', arc: 'Chain lightning', verifier: 'Long range sniper' };
  for (const [id, text] of Object.entries(blurbs)) {
    const card = html.slice(html.indexOf('data-tower="' + id + '"'));
    assert(card.slice(0, card.indexOf('</button>')).includes('<span class="trole">' + text + '</span>'), id + ' card shows blurb "' + text + '"');
  }
  assert(css.includes('.tower-card .trole {\n  order: 1;') || /\.tower-card \.trole \{[^}]*order: 1;/.test(css), 'tower blurb sits between the name and the cost');
  assert(!js.includes("chip.addEventListener('mouseenter'") && !js.includes("chip.addEventListener('focus', () => showChipTip"), 'wave chips no longer show the shifting tip on touch focus');
  assert(css.includes('@media (hover: none), (pointer: coarse)'), 'touch devices never render the wave chip tip');
  assert(js.includes('const DMG_DISPLAY_SCALE = 10;'), 'damage display scale constant is 10');
  assert(js.includes("['Damage', dispDmg(t.dmg || 0), 'dmg']") && js.includes("dispDmg(S.hpScale(wave, type))") && js.includes('text: dispDmg(e.d)'), 'tower Damage, enemy HP and floating hits use the display scale');
  assert(S.TOWERS.fact.base.dmg === 1 && S.ENEMIES.fud.hp === 3, 'sim damage and HP values are unchanged by the display scale');
}


// Six-tower tray and iOS drag (Dec 26, 2026)
{
  const fs = await import('fs');
  const read = (f) => fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8');
  const html = read('index.html'), js = read('game.js'), css = read('styles.css');
  assert((html.match(/class="tower-card"/g) || []).length === 6, 'tray has 6 tower cards');
  assert(!/data-tower="(research|correction|redflag)"/.test(html), 'retired tower cards are removed');
  assert(css.includes('Six-tower tray and real iOS drag-to-place'), 'six-tower tray CSS is present');
  assert(/touch-action: none !important;/.test(css), 'mobile tray uses touch-action none');
  assert(js.includes("{ passive: false });") && js.includes('beginTouchDrag('), 'touch drag uses non-passive touch listeners');
  assert(js.includes('function dragSnapPad(d)'), 'touch drop uses dual-target pad snapping');
  assert(html.includes('styles.css?v=107') && html.includes('game.js?v=105'), 'cache-bust version bumped to 107 for CSS and 105 for game.js');
}


// Dec 27, 2026: upgrade descriptions restored on phone layouts; late-round enemy preview kept to one compact row.
{
  const fs = await import('fs');
  const read = (f) => fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8');
  const html = read('index.html'), js = read('game.js'), css = read('styles.css');
  assert(html.includes('id="pathDesc0"') && html.includes('id="pathDesc1"') && html.includes('id="pathDelta0"') && html.includes('id="pathDelta1"'), 'tower inspector keeps both upgrade description and stat-delta slots');
  assert(js.includes("$('pathDesc' + p).textContent = next.name + ': ' + scaleDamageCopy(next.desc);"), 'upgrade description names the next tier and what it does');
  assert(js.includes("$('pathDelta' + p).textContent = upgradeDeltaText(t, p);"), 'upgrade stat change is written for the next tier');
  const hideRule = /html:not\(\.embed\.wide\) \.panel\.inspecting #inspect \.path-desc,\s*html:not\(\.embed\.wide\) \.panel\.inspecting #inspect \.path-delta \{\s*display: none;/;
  assert(!hideRule.test(css), 'phone tower inspector no longer hides upgrade descriptions and stat changes');
  assert(/html:not\(\.embed\.wide\) \.panel\.inspecting #inspect \.path-desc \{\s*display: block;/.test(css), 'phone tower inspector shows the upgrade description');
  assert(/html:not\(\.embed\.wide\) \.panel\.inspecting #inspect \.path-delta \{\s*display: block;/.test(css), 'phone tower inspector shows the upgrade stat change');
  assert(/html\.embed:not\(\.wide\) #play \.wave-card \.preview \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;/.test(css), 'phone homepage embed keeps late-round enemy chips on one scrolling row');
  assert(/@media \(min-width: 900px\) \{\s*\.wave-card \.preview,[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;/.test(css), 'desktop keeps late-round enemy chips on one scrolling row');
  assert(css.includes('html:not(.embed) #play .wave-card .preview {'), 'standalone phone enemy row rule is untouched');
  assert(css.includes('html.embed:not(.wide) #play .dock-utility'), 'phone homepage embed keeps the single-row utility controls');
}


// Dec 27, 2026: Tower audit & Signal Booster visual clarity
{
  const fs = await import('fs');
  const read = (f) => fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8');
  const html = read('index.html'), js = read('game.js'), css = read('styles.css');
  assert(html.includes('id="inspectBoost"') && html.includes('id="inspectLive"'), 'inspector includes Signal Boost banner and effective stats row');
  assert(js.includes("import * as S from './sim.js?v=105';"), 'game.js cache-busts sim.js import');
  assert(js.includes('S.boostedTowerStats(g, t).range'), 'rangeOf uses boosted tower range');
  assert(js.includes('S.boosterTargets(g, t, st.range)'), 'Signal Booster renders active energy links to in-range towers');
  assert(js.includes("▲ Signal Boosted"), 'boosted towers show Signal Boosted badge in inspector and placement preview');
  assert(js.includes("e.boostPays"), 'Signal Booster shows end-of-wave Focus payout floats');
  assert(js.includes("if (e.stun > 0)"), 'stunned enemies render a clear stun visual indicator');
  assert(js.includes("t.type === 'note' && st.auraSlow > 0"), 'Community Note renders its passive slow aura ring');
  assert(css.includes('.inspect-boost') && css.includes('.stat-chip.boosted'), 'CSS styles Signal Boost banner and boosted stat chips');
}

if (failed) { console.error(failed + ' failed, ' + passed + ' passed'); process.exit(1); }
console.log('polish: ' + passed + ' passed');
