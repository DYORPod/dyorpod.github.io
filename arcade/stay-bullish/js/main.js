// Stay Bullish game shell: screens, input, loop, progression.
import { THEME, loadSprites, SPRITES } from './theme.js?v=081';
import { WORLD1, WORLD_LEVELS, ALL_LEVELS, PLAYABLE_WORLDS, BOSSES, levelDef, buildLevel, buildDaily, buildEndless, dateKey } from './levels.js';
import { createRun, step, stars, totalScore, TICK, STANDARD_LOADOUT } from './sim.js';
import { Renderer } from './render.js?v=082';
import { ART } from './art.js';
import { load, persist, wipe, defaults, sanitize } from './save.js?v=077';
import { resultsHeadline } from './results.js';
import { feelMs } from './feel.js';
import { tapeFromRun, openGhost, stepGhost, shouldSaveGhost } from './ghost.js';
import { readProfile, patchProfile, noteDailyPlayed, noteWeekly, challengeForDate, visibleStreak } from '../../shared/profile.js';
import { createLeaderboard, cleanNickname } from './leaderboard.js';
import { WORLDS, ROCKETS, UPGRADES, ACHIEVEMENTS, loadoutFrom, totalStars, worldStars } from './content.js';
import { setSound, soundOn, soundDebug, play as sfx, playEvents, resetRunSound } from './sfx.js?v=075';
import { createBoardApi, statusText } from './board-api.js?v=076';
import { validateUsername, usernameHint, boardLabel, namesMatch, cleanPlayerToken } from './username.js?v=076';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const TEST = /[?&]test=1/.test(location.search) && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname); // debug hooks for local tests only
if (/[?&]embed=1/.test(location.search) || window.self !== window.top) document.documentElement.classList.add('embed');
function tellParent(type) {
  if (window.self === window.top) return;
  try { parent.postMessage({ source: 'dyor-arcade', type: type, game: 'stay-bullish' }, location.origin); } catch (e) { /* parent can ignore */ }
}
const card = $('#sb'), cv = $('#sb-canvas'), playLayer = $('#sb-play');
let save = load();
const saveNow = () => persist(save);
const lb = createLeaderboard(() => save, saveNow);
const api = createBoardApi(); // Global board: off unless index.html names the leaderboard origin.
const R = new Renderer(cv, {});
const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

let state = 'menu', run = null, level = null, input = false, acc = 0, lastT = 0, screen = 'title';
let embedVisible = true, rafId = 0;
function needsLoop() { return state !== 'menu'; }
function startLoop() { if (!embedVisible || !needsLoop() || rafId) return; lastT = 0; rafId = requestAnimationFrame(loop); }
function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
function syncLoop() { if (embedVisible && needsLoop()) startLoop(); else stopLoop(); }
let runCtx = null, resultsAt = 0, lastShare = '', curWorld = 1;
const worldOpen = (n) => n === 1 || !!(save.levels[(n - 1) + '.10'] && save.levels[(n - 1) + '.10'].cleared);
const listOf = (n) => WORLD_LEVELS[n] || WORLD1;
// Results guard (Plumb): keys need 650 ms after the card opens AND a fresh press (no repeat, and any key held at the end must be released first).
const RESULTS_GUARD_MS = 650; const held = new Set(); let needRelease = false;
const resultsReady = (e) => state === 'over' && !e.repeat && !needRelease && performance.now() - resultsAt > RESULTS_GUARD_MS;
let pilot = null; // Test only: replays a recorded action log.
const frameLog = []; let frameCount = 0;

function reduced() { return save.settings.reduced === null ? mq.matches : !!save.settings.reduced; }
function applySettings() { R.reduced = reduced(); R.shakeOn = !!save.settings.shake; card.classList.toggle('reduced', R.reduced); }
function rocketDef() { return ROCKETS.find((r) => r.id === save.rocket) || ROCKETS[0]; }
let ghost = null, hitStop = 0, wasDown = false, deathUntil = 0;
function view() { const r = rocketDef(); return { run, id: r.id, color: r.color, trail: r.trail, ghost: ghost && !ghost.hidden ? ghost.run : null }; }
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const todayKey = () => dateKey(new Date());
function prettyDate(key) { const d = new Date(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8)); return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
const starImg = (on) => '<img src="' + (on ? SPRITES.star : SPRITES.starEmpty) + '" alt="">';

// Layout
function resize() { const r = card.getBoundingClientRect(); R.resize(r.width, r.height, Math.min(window.devicePixelRatio || 1, 2.5)); if (!rafId && embedVisible && needsLoop()) R.frame(0, view()); }
new ResizeObserver(resize).observe(card); resize();

// Screens
function show(name) {
  screen = name;
  $$('.screen').forEach((s) => { s.hidden = s.dataset.screen !== name; });
  const fill = { howto: null, title: fillTitle, map: fillMap, levels: fillLevels, hangar: fillHangar, achievements: fillAch, daily: fillDaily, endless: fillEndless, boards: fillBoards, settings: fillSettings }[name];
  if (fill) fill();
  if (name === 'boards') startBoardPoll(); else stopBoardPoll();
  if (name !== 'title') ensureSprites();
  syncHome();
}
function hideScreens() { stopBoardPoll(); $$('.screen').forEach((s) => { s.hidden = true; }); }

// Home button (owner request, Dec 17): always visible except on the title screen. Menus and results go straight to the
// title screen. A run in progress (ready, playing or paused) asks first, because progress on that level is lost.
let leaveFrom = null;
function syncHome() {
  const b = $('#btn-home'); if (!b) return;
  card.classList.toggle('results-open', state === 'over');
  b.hidden = state === 'menu' && screen === 'title';
}
function goHome() {
  startSeq++; // a run still waiting on its ticket does not start after Home
  hideDailyTarget();
  closeUsernameModal();
  $('#leave').hidden = true; leaveFrom = null;
  state = 'menu'; run = null; ghost = null; pilot = null; input = false; hitStop = 0; R.resetRun();
  $('#pause').hidden = true; $('#results').hidden = true; $('#hud').hidden = true; $('#boss-bar').hidden = true; $('#ready').hidden = true; card.classList.remove('playing');
  show('title');
  syncLoop();
}
function askLeave() {
  if (state !== 'ready' && state !== 'play' && state !== 'paused') return;
  leaveFrom = state; state = 'leaving'; input = false;
  $('#ready').hidden = true; $('#leave').hidden = false;
  $('#btn-keep').focus({ preventScroll: true });
}
function keepPlaying() {
  if (state !== 'leaving') return;
  const back = leaveFrom; leaveFrom = null; $('#leave').hidden = true;
  state = back; acc = 0; input = false;
  if (state === 'ready') $('#ready').hidden = false;
  card.focus({ preventScroll: true });
}
function homePressed() {
  if (state === 'leaving') return;
  if (state === 'ready' || state === 'play' || state === 'paused') askLeave(); else goHome();
}
$('#btn-home').addEventListener('click', (e) => { e.stopPropagation(); homePressed(); });
$('#btn-home').addEventListener('pointerdown', (e) => e.stopPropagation());
$('#btn-leave').addEventListener('click', goHome);
$('#btn-keep').addEventListener('click', keepPlaying);
if (document.documentElement.classList.contains('embed')) {
  const titleHome = document.querySelector('.screen.title .home-pill');
  if (titleHome) titleHome.addEventListener('click', (e) => {
    if (window.self === window.top) return;
    e.preventDefault();
    tellParent('collapse');
  });
}

document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) { sfx('click'); show(b.dataset.go); } });

function metaLine() {
  const p = readProfile();
  const c = challengeForDate(new Date());
  const streak = visibleStreak(p.streak, todayKey());
  const same = p.weekly && p.weekly.week === c.week;
  const prog = same ? Math.min(c.goal, Math.round(p.weekly.progress || 0)) : 0;
  const done = !!(same && p.weekly.done);
  return 'Daily streak: ' + streak + ' · This week: ' + c.label + (done ? ' (done)' : ' (' + prog + ' of ' + c.goal + ')');
}
function fillMeta() { const line = metaLine(); for (const id of ['#title-meta', '#daily-meta', '#endless-meta']) { const n = $(id); if (n) n.textContent = line; } }
function fillTitle() {
  $('#title-stars').textContent = fmt(totalStars(save)); $('#title-sparks').textContent = fmt(save.bank); $('#title-best').textContent = fmt(save.bestScore || 0);
  syncUsernameBtn();
  fillMeta();
}
function claimedName() { return save.username || ''; }
function syncUsernameBtn() {
  const b = $('#btn-username'); if (!b) return;
  const name = claimedName();
  b.classList.toggle('claimed', !!name);
  b.textContent = name || 'Create Username';
  b.title = name ? 'Username: ' + name : 'Create Username';
  b.setAttribute('aria-label', name ? 'Username ' + name + '. View or edit.' : 'Create Username');
}
function fillMap() {
  $('#map-stars').textContent = totalStars(save) + ' / 750';
  const box = $('#worlds'); box.innerHTML = '';
  for (const w of WORLDS) {
    const open = w.playable && worldOpen(w.n);
    const t = el('button', 'world wb-' + w.n + (open ? ' open' : ' locked') + (w.mapBg ? ' art' : ''));
    const note = open ? worldStars(save, w.n) + ' / 30 stars' : w.playable ? 'Beat the World ' + (w.n - 1) + ' boss' : 'Coming soon';
    t.innerHTML = '<b>WORLD ' + w.n + '</b><span>' + w.name + '</span><small>' + note + '</small>';
    t.setAttribute('aria-label', 'World ' + w.n + ', ' + w.name + (open ? '' : w.playable ? ', locked. Beat the World ' + (w.n - 1) + ' boss' : ', coming later'));
    t.dataset.world = w.n;
    if (open) t.addEventListener('click', () => { sfx('click'); curWorld = w.n; show('levels'); }); else t.setAttribute('aria-disabled', 'true');
    box.appendChild(t);
  }
}
function unlockedLevel(i) { const L = listOf(curWorld); return i === 0 || !!(save.levels[L[i - 1].id] && save.levels[L[i - 1].id].cleared); }
function fillLevels() {
  const wd = WORLDS[curWorld - 1];
  $('#lvl-stars').textContent = worldStars(save, curWorld) + ' / 30';
  $('#lvl-world').textContent = wd.name; $('#lvl-sub').textContent = curWorld === 1 ? 'World 1. Every level adds something new.' : 'World ' + curWorld + '. ' + wd.mech + '. Boss: ' + wd.boss + '.';
  const box = $('#levels'); box.innerHTML = '';
  listOf(curWorld).forEach((def, i) => {
    const rec = save.levels[def.id]; const open = unlockedLevel(i); const done = rec && rec.cleared;
    const isNext = open && !done;
    const t = el('button', 'lvl' + (open ? '' : ' locked') + (done ? ' done' : '') + (isNext ? ' next' : '') + (def.boss ? ' boss' : ''));
    const st = rec ? rec.stars : 0;
    t.innerHTML = '<span class="n">' + (i + 1) + '</span><span class="nm">' + def.name + '</span>' +
      (open ? (isNext ? '<span class="tag">PLAY</span>' : '<span class="st">' + starImg(st >= 1) + starImg(st >= 2) + starImg(st >= 3) + '</span>') : '<img class="lk" src="' + SPRITES.lock + '" alt="">');
    t.setAttribute('aria-label', 'Level ' + (i + 1) + ', ' + def.name + (open ? ', ' + st + ' of 3 stars' : ', locked'));
    t.dataset.level = def.id;
    if (open) t.addEventListener('click', () => { sfx('click'); startLevel(def.id); }); else { t.setAttribute('aria-disabled', 'true'); }
    box.appendChild(t);
  });
}
function fillHangar() {
  $('#bank').textContent = fmt(save.bank) + ' sparks';
  const rb = $('#rockets'); rb.innerHTML = ''; const ts = totalStars(save);
  for (const r of ROCKETS) {
    const owned = save.rockets.includes(r.id); const sel = save.rocket === r.id;
    const t = el('button', 'rkt' + (sel ? ' sel' : '') + (owned ? '' : ' locked'));
    const sk = ART.common.skins[r.id]; const pv = sk ? sk.body : (R.rocketPreview(r.color) || SPRITES.rocket);
    const how = r.unlock.stars !== undefined ? 'Earn ' + r.unlock.stars + ' stars. You have ' + Math.min(ts, r.unlock.stars) + '.' : 'Beat the World ' + (r.unlock.world - 1) + ' boss';
    t.innerHTML = '<img class="pv" src="' + pv + '" alt=""><span>' + r.name + '</span><small>' + (sel ? 'Selected' : owned ? 'Tap to fly' : how) + '</small>';
    t.dataset.rocket = r.id;
    if (owned) t.addEventListener('click', () => { save.rocket = r.id; saveNow(); sfx(sel ? 'click' : 'rocket'); fillHangar(); });
    else { t.setAttribute('aria-disabled', 'true'); t.addEventListener('click', () => { const m = $('#rkt-msg'); m.textContent = r.name + ' is locked. ' + how; m.classList.remove('nudge'); void m.offsetWidth; m.classList.add('nudge'); t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake'); sfx('locked'); }); }
    rb.appendChild(t);
  }
  const ub = $('#upgrades'); ub.innerHTML = '';
  for (const u of UPGRADES) {
    const lv = save.upgrades[u.id] || 0; const max = lv >= u.steps.length; const cost = max ? 0 : u.steps[lv].cost;
    const t = el('div', 'upg');
    t.innerHTML = '<b>' + u.name + '</b><p>' + u.desc + '</p><div class="pips">' + u.steps.map((s, i) => '<i class="' + (i < lv ? 'on' : '') + '"></i>').join('') + '</div>';
    const b = el('button', 'btn ' + (max ? 'sec' : 'pri'), max ? 'Maxed' : 'Upgrade for ' + fmt(cost) + ' sparks');
    b.disabled = max || save.bank < cost; b.dataset.upg = u.id;
    b.addEventListener('click', () => { if (save.bank < cost || max) return; save.bank -= cost; save.upgrades[u.id] = lv + 1; sfx('power'); checkAch(null); saveNow(); fillHangar(); });
    t.appendChild(b); ub.appendChild(t);
  }
}
$$('.tab[data-tab]').forEach((b) => b.addEventListener('click', () => { $$('.tab[data-tab]').forEach((x) => x.classList.toggle('on', x === b)); $('#pane-rockets').hidden = b.dataset.tab !== 'rockets'; $('#pane-upgrades').hidden = b.dataset.tab !== 'upgrades'; }));
function fillAch() {
  const got = Object.keys(save.achievements).length; $('#ach-count').textContent = got + ' / ' + ACHIEVEMENTS.length;
  const box = $('#ach'); box.innerHTML = '';
  for (const a of ACHIEVEMENTS) { const on = !!save.achievements[a.id]; box.appendChild(el('div', 'badge' + (on ? '' : ' locked'), starImg(on) + '<div><b>' + a.name + '</b><small>' + a.desc + '</small></div>')); }
}
async function fillBoardList(ol, mode, key, limit) {
  const rows = await lb.getTopScores({ game: 'stay-bullish', mode, key, limit: limit || 10 });
  ol.innerHTML = '';
  if (!rows.length) { ol.appendChild(el('li', 'empty', 'NO SCORES YET')); return; }
  for (const r of rows) { const d = new Date(r.date); // Built with textContent only: nicknames are never parsed as HTML.
    const li = el('li'); for (const [cls, txt] of [['rk', String(r.rank)], ['nm', String(r.nickname)], ['sc', fmt(r.score)], ['dt', d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()]]) { const sp = el('span', cls); sp.textContent = txt; li.appendChild(sp); } ol.appendChild(li); }
}
function fillDaily() {
  const k = todayKey(); const rec = save.daily[k];
  $('#daily-date').textContent = prettyDate(k);
  $('#daily-best').textContent = rec ? fmt(rec.best) : 'None yet';
  $('#daily-stars').innerHTML = starImg(rec && rec.stars >= 1) + starImg(rec && rec.stars >= 2) + starImg(rec && rec.stars >= 3);
  $('#btn-daily-copy').disabled = !(rec && rec.share);
  fillBoardList($('#daily-board'), 'daily', k, 5);
  fillMeta();
}
function fillEndless() {
  $('#endless-best').textContent = fmt(save.endless.best); $('#endless-far').textContent = fmt(save.endless.meters) + ' m';
  $('#endless-best-pill').textContent = 'Best ' + fmt(save.endless.best);
  fillBoardList($('#endless-board'), 'endless', null, 5);
  fillMeta();
}
let boardTab = 'endless';
function fillBoards() {
  $$('.tab[data-btab]').forEach((x) => x.classList.toggle('on', x.dataset.btab === boardTab)); fillBoardList($('#board-list'), boardTab, todayKey(), 10);
  const on = api.enabled;
  $('#gboard').hidden = !on; $('#local-head').hidden = !on; $('#gboard-priv').hidden = !on; $('#board-note').hidden = on;
  if (!on) return;
  $('#gboard-head').textContent = boardTab === 'daily' ? 'Global, today' : 'Global, all time';
  const c = gCache[boardTab];
  if (c) renderGlobal(boardTab, c); else { const ol = $('#gboard-list'); ol.textContent = ''; ol.appendChild(el('li', 'empty', 'LOADING')); $('#gboard-status').textContent = ''; }
}
$$('.tab[data-btab]').forEach((b) => b.addEventListener('click', () => { boardTab = b.dataset.btab; fillBoards(); refreshGlobal(true); }));

// Global board (Phase 2, local build): live global scores next to this device's scores. Refreshes every 5 s, only while
// the Leaderboard screen is open and the page is visible. Rows are built with textContent only.
const BOARD_POLL_MS = 5000;
let boardTimer = 0, boardSeq = 0, boardBusy = false, boardLastAt = 0, boardLastTab = '';
const gCache = { daily: null, endless: null };
function renderGlobal(mode, r) {
  const ol = $('#gboard-list'), st = $('#gboard-status');
  if (r && r.ok) {
    gCache[mode] = r; ol.textContent = '';
    if (!r.entries.length) ol.appendChild(el('li', 'empty', 'NO GLOBAL SCORES YET'));
    for (const e of r.entries) {
      const d = new Date(e.at);
      const when = mode === 'daily' ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
      const label = boardLabel(e);
      const li = el('li'); if (namesMatch(label, claimedName()) || namesMatch(e.initials, claimedName())) li.classList.add('me');
      for (const [cls, txt] of [['rk', String(e.rank)], ['nm', label], ['sc', fmt(e.score)], ['dt', when]]) { const sp = el('span', cls); sp.textContent = txt; li.appendChild(sp); } ol.appendChild(li);
    }
    st.textContent = mode === 'daily' ? 'Today in Pacific time. Resets at midnight Pacific. For fun.' : 'Best Endless runs of all time. For fun.';
    st.classList.remove('err');
  } else {
    if (!gCache[mode]) { ol.textContent = ''; ol.appendChild(el('li', 'empty', 'GLOBAL BOARD OFFLINE')); }
    st.textContent = 'Global board is offline right now. Scores on this device are below.'; st.classList.add('err');
  }
}
async function refreshGlobal(force) {
  if (!api.enabled || screen !== 'boards' || document.hidden) return;
  const mode = boardTab, now = Date.now();
  if (!force && (boardBusy || (mode === boardLastTab && now - boardLastAt < 1000))) return;
  boardBusy = true; boardLastAt = now; boardLastTab = mode; const seq = ++boardSeq;
  const r = await api.board(mode, 10);
  if (seq === boardSeq) boardBusy = false;
  if (seq !== boardSeq || screen !== 'boards' || mode !== boardTab) return;
  renderGlobal(mode, r);
}
function startBoardPoll() { stopBoardPoll(); if (!api.enabled) return; refreshGlobal(true); boardTimer = setInterval(() => refreshGlobal(false), BOARD_POLL_MS); }
function stopBoardPoll() { if (boardTimer) clearInterval(boardTimer); boardTimer = 0; boardSeq++; boardBusy = false; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && screen === 'boards' && state === 'menu') refreshGlobal(true); });
function fillSettings() { $('#set-board-note').hidden = !api.enabled; $('#set-sound').checked = soundOn(); $('#set-shake').checked = !!save.settings.shake; $('#set-reduced').checked = reduced(); $('#set-nick').value = save.nickname; }
$('#set-sound').addEventListener('change', (e) => { if (e.target.checked) { setSound(true); sfx('toggleOn'); } else { sfx('toggleOff'); setSound(false); } save.settings.sound = !!e.target.checked; saveNow(); });
$('#set-shake').addEventListener('change', (e) => { sfx(e.target.checked ? 'toggleOn' : 'toggleOff'); save.settings.shake = e.target.checked; saveNow(); applySettings(); });
$('#set-reduced').addEventListener('change', (e) => { sfx(e.target.checked ? 'toggleOn' : 'toggleOff'); save.settings.reduced = e.target.checked; saveNow(); applySettings(); });
$('#set-nick').addEventListener('change', (e) => { const n = cleanNickname(e.target.value); if (n) { save.nickname = n; saveNow(); } e.target.value = save.nickname; });
let resetArm = 0;
$('#btn-reset').addEventListener('click', (e) => { if (Date.now() - resetArm < 3000) { wipe(); save = defaults(); saveNow(); e.target.textContent = 'Progress reset'; applySettings(); setSound(false); syncUsernameBtn(); return; } resetArm = Date.now(); e.target.textContent = 'Tap again to confirm'; });
$('#btn-daily').addEventListener('click', () => startDaily());
$('#btn-endless').addEventListener('click', () => startEndless());
$('#btn-daily-copy').addEventListener('click', () => { const r = save.daily[todayKey()]; if (r && r.share) copy(r.share, $('#btn-daily-copy')); });

// Runs
function begin(lvl, loadout, ctx) {
  ensureSprites();
  R.setWorld(lvl.world === 0 ? 0 : (lvl.world || 1), true); R.preloadSkin(rocketDef().id); R.resetRun();
  level = lvl; run = createRun(lvl, loadout); runCtx = ctx; input = false; acc = 0; wasDown = false; hitStop = 0; deathUntil = 0; resetRunSound();
  ghost = null;
  if (ctx.mode === 'daily' || ctx.mode === 'endless') {
    const profile = readProfile();
    const rec = ctx.mode === 'daily' ? profile.ghosts.daily : profile.ghosts.endless;
    const match = ctx.mode === 'daily' ? !!(rec && rec.key === ctx.key) : !!(rec && (rec.seed >>> 0) === (lvl.seed >>> 0));
    if (match) ghost = openGhost(lvl, loadout, rec);
  }
  hideScreens(); $('#results').hidden = true; $('#pause').hidden = true; $('#leave').hidden = true;
  $('#hud').hidden = false; $('#boss-bar').hidden = !lvl.boss; if (lvl.boss) $('#boss-name').textContent = WORLDS[(lvl.world || 1) - 1].boss.toUpperCase();
  $('#hud-lvl-l').textContent = ctx.mode === 'endless' ? 'DISTANCE' : ctx.mode === 'daily' ? 'DAILY' : 'LEVEL';
  $('#ready-title').textContent = ctx.title; $('#ready-sub').textContent = ctx.sub || 'Hold to launch';
  $('#ready').hidden = false; state = 'ready'; card.classList.add('playing');
  buildShields(); updateHUD(true); card.focus({ preventScroll: true });
  syncLoop();
  R.accent = ctx.accent || THEME.palette.bright;
  loadDailyTarget();
  syncHome();
  tellParent('expand');
}
function startLevel(id, carry) {
  startSeq++;
  const lvl = buildLevel(id); const def = levelDef(id); curWorld = lvl.world;
  begin(lvl, loadoutFrom(save), { mode: 'campaign', id, carry: Math.max(0, Math.floor(+carry || 0)), title: (lvl.world > 1 ? 'World ' + lvl.world + ', level ' : 'Level ') + lvl.num + ': ' + lvl.name, sub: def.boss ? 'Boss fight. Hold to launch' : 'New: ' + def.isNew, accent: WORLDS[lvl.world - 1].accent });
}
// Global board ticket first (Phase 2): at most about 1.5 s, then the run starts either way. Daily uses the server's
// Pacific day when it answers, so everyone flies the same course; Endless uses the server's seed so the run can be replayed.
// With no ticket (board off or unreachable) the run is device only, exactly as before.
let startSeq = 0;
async function startDaily() {
  const my = ++startSeq; const t = api.enabled ? await api.start('daily') : null; if (my !== startSeq) return;
  const k = t ? t.dayKey : todayKey(); await lb.startRun({ game: 'stay-bullish', mode: 'daily', levelId: k }); if (my !== startSeq) return;
  begin(buildDaily(k), STANDARD_LOADOUT, { mode: 'daily', key: k, ticket: t, title: 'Daily Challenge', sub: prettyDate(k) + '. Hold to launch', accent: THEME.palette.violet });
}
async function startEndless(seedOverride) {
  const my = ++startSeq; const t = api.enabled ? await api.start('endless') : null; if (my !== startSeq) return;
  const seed = (seedOverride != null) ? (seedOverride >>> 0) : ((t && t.seed != null) ? (t.seed >>> 0) : ((Date.now() ^ 0x5bd1e995) >>> 0));
  await lb.startRun({ game: 'stay-bullish', mode: 'endless', levelId: 'endless' }); if (my !== startSeq) return;
  begin(buildEndless(seed), STANDARD_LOADOUT, { mode: 'endless', seed, ticket: t, title: 'Endless', sub: 'Hold to launch', accent: THEME.palette.gold });
}
function restart() { if (!runCtx) return; if (runCtx.mode === 'campaign') startLevel(runCtx.id, runCtx.carry); else if (runCtx.mode === 'daily') startDaily(); else startEndless(runCtx.seed); }

function buildShields() { const b = $('#hud-shields'); b.innerHTML = ''; for (let i = 0; i < run.maxShields; i++) b.appendChild(el('img', '', '')).src = SPRITES.shield; }
let lastHud = {};
// Campaign running total (owner request, Dec 16): the HUD adds up across consecutive levels in one world run.
// Starting a level from the map or level list starts at 0. Next level carries the cleared level's final score.
// Retry keeps the carry in, so a level is never counted twice. Stars and per level bests stay per level.
function carryIn() { return runCtx && runCtx.mode === 'campaign' ? (runCtx.carry || 0) : 0; }
let lastLevelScore = 0, lastCleared = false;
function runCarryAfter() { return carryIn() + (lastCleared ? lastLevelScore : 0); }
// Daily #1 target chip (owner approved, Dec 18): during a Daily run only, show today's global Daily #1 score to beat.
// Read through the existing board client without blocking the run. Stays hidden in Campaign and Endless, when the board is
// off or offline, and when nobody has posted a Daily score yet today.
let dailyTop = null, dailyTopSeq = 0;
function hideDailyTarget() { dailyTop = null; dailyTopSeq++; const t = $('#hud-target'); t.hidden = true; t.classList.remove('beat'); }
async function loadDailyTarget() {
  hideDailyTarget();
  if (!runCtx || runCtx.mode !== 'daily' || !api.enabled) return;
  const seq = dailyTopSeq, ctx = runCtx;
  let r = null;
  try { r = await api.board('daily', 1); } catch (e) { r = null; }
  if (seq !== dailyTopSeq || ctx !== runCtx || !runCtx || runCtx.mode !== 'daily') return;
  if (!r || !r.ok || !Array.isArray(r.entries) || !r.entries.length) return;
  const top = r.entries[0] && r.entries[0].score;
  if (!Number.isFinite(top) || top <= 0) return;
  dailyTop = Math.round(top);
  updateDailyTarget();
}
function updateDailyTarget() {
  const t = $('#hud-target');
  // Shown once the run is under way (playing or paused). Hidden on the ready screen, where the Daily title card sits under the HUD.
  if (dailyTop === null || !runCtx || runCtx.mode !== 'daily' || !run || (state !== 'play' && state !== 'paused')) { if (!t.hidden) t.hidden = true; return; }
  const beat = totalScore(run) > dailyTop;
  const txt = beat ? 'NEW #1!' : 'DAILY #1: ' + fmt(dailyTop);
  if (t.textContent !== txt) t.textContent = txt;
  t.classList.toggle('beat', beat);
  if (t.hidden) t.hidden = false;
}

function updateHUD(force) {
  const sc = carryIn() + totalScore(run), m = run.mult;
  if (force || sc !== lastHud.sc) { $('#hud-score').textContent = fmt(sc); lastHud.sc = sc; }
  if (force || m !== lastHud.m) { const e = $('#hud-mult'); e.textContent = 'x' + m; if (m > (lastHud.m || 1)) { e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); } lastHud.m = m; }
  const lv = runCtx.mode === 'endless' ? fmt(run.d / 10) + ' m' : runCtx.mode === 'daily' ? Math.min(100, Math.floor(run.d / level.length * 100)) + '%' : level.num + ' / 10';
  if (force || lv !== lastHud.lv) { $('#hud-lvl').textContent = lv; lastHud.lv = lv; }
  if (force || run.shields !== lastHud.sh) { $$('#hud-shields img').forEach((im, i) => im.classList.toggle('off', i >= run.shields)); lastHud.sh = run.shields; }
  const p = level.boss ? (1 - run.boss.hp / run.boss.maxHp) : isFinite(level.length) ? Math.min(1, run.d / level.length) : 0;
  setPct($('#hud-prog'), p * 100);
  if (level.boss) setPct($('#boss-hp'), run.boss.hp / run.boss.maxHp * 100);
  const dots = $('#hud-dots');
  if (dots) {
    const filled = run.streak <= 0 ? 0 : (run.streak % 5 === 0 ? 5 : run.streak % 5);
    const marks = dots.querySelectorAll('i');
    for (let i = 0; i < marks.length; i++) marks[i].classList.toggle('on', i < filled);
  }
  updateDailyTarget();
}
function setPct(node, pct) {
  if (!node) return;
  const n = Math.max(0, Math.min(100, Math.round(pct)));
  const next = 'm' + n;
  if (node.className !== next) node.className = next;
}

function pause(why) {
  if (state !== 'play' && state !== 'ready') return;
  state = 'paused'; input = false; $('#pause').hidden = false; $('#pause-sub').textContent = why || (runCtx && runCtx.mode === 'campaign' && level ? 'World ' + level.world + ', level ' + level.num : runCtx && runCtx.mode === 'daily' ? 'Daily Challenge' : 'Endless'); $('#ready').hidden = true;
}
function resume() { if (state !== 'paused') return; $('#pause').hidden = true; state = run.tick > 0 ? 'play' : 'ready'; if (state === 'ready') $('#ready').hidden = false; acc = 0; input = false; card.focus({ preventScroll: true }); }
function quit() {
  hideDailyTarget();
  state = 'menu'; run = null; ghost = null; hitStop = 0; R.resetRun(); $('#pause').hidden = true; $('#results').hidden = true; $('#hud').hidden = true; $('#boss-bar').hidden = true; $('#ready').hidden = true; card.classList.remove('playing');
  show(runCtx && runCtx.mode === 'campaign' ? 'levels' : runCtx ? runCtx.mode : 'title');
  syncLoop();
}
$('#btn-pause').addEventListener('click', (e) => { e.stopPropagation(); if (state === 'paused') resume(); else pause(); });
$('#btn-resume').addEventListener('click', resume);
$('#btn-restart').addEventListener('click', restart);
$('#btn-quit').addEventListener('click', quit);
$('#btn-retry').addEventListener('click', restart);
$('#btn-menu').addEventListener('click', quit);
$('#btn-next').addEventListener('click', () => { const L = listOf(curWorld); const i = L.findIndex((l) => l.id === runCtx.id); if (runCtx.mode === 'campaign' && i >= 0 && i < L.length - 1) startLevel(L[i + 1].id, runCarryAfter()); else if (runCtx.mode === 'campaign' && i === L.length - 1 && curWorld < PLAYABLE_WORLDS) startLevel((curWorld + 1) + '.1', runCarryAfter()); else quit(); });
$('#btn-copy').addEventListener('click', () => copy(lastShare, $('#btn-copy')));
function copy(text, btn) { const done = () => { const o = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = o; }, 1400); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => { btn.textContent = 'Copy blocked'; }); else btn.textContent = 'Copy blocked'; }

// Input: one button. Space, Up, W, or press and hold the playfield.
const THRUST = new Set(['Space', 'ArrowUp', 'KeyW']);
function press() { const sel = window.getSelection && window.getSelection(); if (sel && sel.rangeCount && !notFieldSel(sel)) sel.removeAllRanges(); if (state === 'ready') { state = 'play'; $('#ready').hidden = true; sfx('start'); syncLoop(); } else if (state === 'play' && !input) sfx('thrust'); if (state === 'play') input = true; }
window.addEventListener('keydown', (e) => {
  if (!e.isTrusted) return; // Ignore script generated events (light anticheat)
  if (!$('#uname').hidden) {
    if (e.code === 'Escape') { e.preventDefault(); closeUsernameModal(); return; }
    if (e.target && e.target.tagName === 'INPUT') return;
  }
  if (e.target && e.target.tagName === 'INPUT') return;
  if (!e.repeat) held.add(e.code);
  if (THRUST.has(e.code)) {
    if (state === 'ready' || state === 'play') { e.preventDefault(); if (!e.repeat) press(); return; }
    if (state === 'over') { e.preventDefault(); if (e.code === 'Space' && resultsReady(e)) restart(); return; }
  }
  if (e.code === 'KeyP') { if (state === 'paused') { resume(); sfx('resume'); } else if (state === 'play' || state === 'ready') { pause(); sfx('pause'); } }
  // Escape (desktop): closes the leave confirm, otherwise acts like the Home button.
  if (e.code === 'Escape') { e.preventDefault(); if (!$('#uname').hidden) closeUsernameModal(); else if (state === 'leaving') keepPlaying(); else if (!(state === 'menu' && screen === 'title')) homePressed(); else if (document.documentElement.classList.contains('embed')) tellParent('collapse'); }
  if (e.code === 'Enter' && state === 'over') { e.preventDefault(); if (!resultsReady(e)) return; }
  if (e.code === 'Enter' && state === 'over') { e.preventDefault(); $('#btn-next').hidden ? restart() : $('#btn-next').click(); }
});
// Results buttons ignore clicks during the guard too, so a Space or Enter that lands on a focused button cannot skip the summary.
// Tap anywhere to retry (owner approved, Dec 18): a tap on the results background retries after a 500 ms lockout, so the
// 650 ms button guard does not hold those background taps back.
document.getElementById('results').addEventListener('click', (e) => { if (state === 'over' && performance.now() - resultsAt <= RESULTS_GUARD_MS && !(tapRetryEligible(e) && performance.now() - resultsAt > TAP_RETRY_MS)) { e.stopPropagation(); e.preventDefault(); } }, true);
const TAP_RETRY_MS = 500;
const TAP_RETRY_SKIP = 'button, a, input, label, form, select, textarea, .lb-submit, .gsub, [role=button]';
// A tap only counts if it started on the results screen after the lockout. A hold left over from flying, which ends when
// the finger lifts on the results, started during play and never retries.
let tapRetryFrom = 0;
function tapRetryEligible(e) { return state === 'over' && !(e.target && e.target.closest && e.target.closest(TAP_RETRY_SKIP)); }
document.getElementById('results').addEventListener('pointerdown', (e) => { tapRetryFrom = tapRetryEligible(e) && performance.now() - resultsAt > TAP_RETRY_MS ? performance.now() : 0; }, true);
document.getElementById('results').addEventListener('click', (e) => {
  const from = tapRetryFrom; tapRetryFrom = 0;
  if (!from || !tapRetryEligible(e) || performance.now() - resultsAt <= TAP_RETRY_MS) return;
  if (!$('#leave').hidden) return;
  restart();
});
window.addEventListener('keyup', (e) => { if (!e.isTrusted) return; held.delete(e.code); if (held.size === 0) needRelease = false; if (THRUST.has(e.code)) input = false; });
window.addEventListener('blur', () => { held.clear(); needRelease = false; });
playLayer.addEventListener('pointerdown', (e) => { if (!e.isTrusted) return; if (state !== 'ready' && state !== 'play') return; e.preventDefault(); try { playLayer.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } press(); });
const release = (e) => { if (e && !e.isTrusted) return; input = false; };
playLayer.addEventListener('pointerup', release); playLayer.addEventListener('pointercancel', release); playLayer.addEventListener('lostpointercapture', release);
playLayer.addEventListener('contextmenu', (e) => e.preventDefault());
// iOS Safari: a long press starts text selection and the Copy callout, which cancels the touch and drops thrust mid climb.
// Block that on the game card only. Inputs (nickname) keep normal selection and typing.
const notFieldSel = (s) => { const n = s.anchorNode; const e = n && (n.nodeType === 1 ? n : n.parentElement); return !!(e && e.closest && e.closest('input,textarea')); };
const notField = (t) => !(t && t.closest && t.closest('input,textarea'));
playLayer.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
card.addEventListener('selectstart', (e) => { if (notField(e.target)) e.preventDefault(); });
card.addEventListener('contextmenu', (e) => { if (notField(e.target)) e.preventDefault(); });
// Whisper soft tap on buttons and toggles that do not already play their own cue (capture phase, because Pause stops
// propagation). Only heard when sound is on. Back, Home and leave confirm buttons get the lower back tap.
const OWN_CUE = '[data-go]:not(.back), .world, .lvl, .rkt, [data-upg], #set-sound, #set-shake, #set-reduced';
const BACK_CUE = '.back, #btn-home, #btn-leave, #btn-keep';
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('#btn-share-x')) { sfx('click'); return; }
  const b = e.target.closest && e.target.closest('button, label.tog');
  if (!b || b.disabled || b.matches(OWN_CUE) || b.closest(OWN_CUE)) return;
  if (b.querySelector && b.querySelector('#set-sound, #set-shake, #set-reduced')) return; // the toggle itself plays its blip
  if (b.id === 'btn-pause') { sfx(state === 'paused' ? 'resume' : 'pause'); return; }
  if (b.id === 'btn-resume') { sfx('resume'); return; }
  sfx(b.matches(BACK_CUE) ? 'back' : 'click');
}, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause('Paused while you were away'); });
window.addEventListener('blur', () => pause('Paused while you were away'));
if (window.self !== window.top) {
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent) return;
    const data = e.data;
    if (!data || data.source !== 'dyor-arcade' || data.type !== 'embed-visibility') return;
    embedVisible = !!data.visible;
    if (!embedVisible) { pause('Paused while you were away'); stopLoop(); }
    else syncLoop();
  });
}

// End of run
function endRun() {
  needRelease = held.size > 0;
  state = 'over'; input = false; pilot = null; resultsAt = performance.now();
  // Stars only on a clear: a failed run always shows 0 (Plumb).
  const sc = totalScore(run), st = run.cleared ? stars(run) : 0, meters = Math.floor(run.d / 10);
  lastLevelScore = sc; lastCleared = run.cleared;
  const sum = { mode: runCtx.mode, levelId: runCtx.id || null, cleared: run.cleared, hits: run.hits, stars: st, score: sc, sparks: run.sparks, nearMisses: run.nearMisses,
    chainsDone: run.chainsDone, goldSparks: run.goldSparks, bestMult: run.bestMult, shields: run.shields, boss: !!level.boss, meters, bonus: Object.assign({}, run.bonus) };
  save.stats.sparks += run.sparks; save.stats.nearMisses += run.nearMisses; save.stats.runs++; if (run.cleared) save.stats.clears++;
  save.bank += run.sparks;
  let newBest = false;
  if (runCtx.mode === 'campaign') {
    const rec = save.levels[runCtx.id] || { best: 0, stars: 0, cleared: false };
    if (run.cleared) { if (sc > rec.best) { rec.best = sc; newBest = true; } rec.stars = Math.max(rec.stars, st); rec.cleared = true; }
    save.levels[runCtx.id] = rec;
  } else if (runCtx.mode === 'daily') {
    const rec = save.daily[runCtx.key] || { best: 0, stars: 0 };
    if (sc > rec.best) { rec.best = sc; newBest = true; } rec.stars = Math.max(rec.stars, st);
    lastShare = shareCard(runCtx.key, st, sc, run); rec.share = shareCard(runCtx.key, rec.stars, rec.best, null); save.daily[runCtx.key] = rec;
  } else {
    if (sc > save.endless.best) { save.endless.best = sc; newBest = true; } save.endless.meters = Math.max(save.endless.meters, meters);
  }
  // Personal best across all modes: Daily and Endless count the run score. Campaign counts the level score and, on a clear,
  // the carried run total, which is the big number on the results card.
  const runBest = runCtx.mode === 'campaign' ? Math.max(sc, carryIn() + (run.cleared ? sc : 0)) : sc;
  if (runBest > (save.bestScore || 0)) save.bestScore = runBest;
  if (runCtx.mode !== 'campaign') lb.finishRun({ runId: null, mode: runCtx.mode, key: runCtx.key, nickname: save.nickname, score: sc, elapsedMs: Math.round(run.tick * TICK * 1000), summary: sum, log: run.log });
  const ts = totalStars(save);
  for (const r of ROCKETS) { if (save.rockets.includes(r.id)) continue; const ok = r.unlock.stars !== undefined ? ts >= r.unlock.stars : !!(save.levels[(r.unlock.world - 1) + '.10'] && save.levels[(r.unlock.world - 1) + '.10'].cleared); if (ok) { save.rockets.push(r.id); toast('NEW ROCKET', r.name); } }
  checkAch(sum); saveNow();
  const profile = readProfile();
  const meta = {};
  if (runCtx.mode === 'daily') meta.streak = noteDailyPlayed(profile.streak, runCtx.key);
  meta.weekly = noteWeekly(profile.weekly, challengeForDate(new Date()), sum);
  if ((runCtx.mode === 'daily' || runCtx.mode === 'endless') && run.log) {
    const prev = runCtx.mode === 'daily' ? profile.ghosts.daily : profile.ghosts.endless;
    if (shouldSaveGhost(prev, runCtx.key, sc)) {
      const tape = tapeFromRun(run, sc, { seed: level.seed >>> 0, key: runCtx.key });
      if (tape) meta.ghosts = runCtx.mode === 'daily' ? { daily: tape } : { endless: tape };
    }
  }
  patchProfile(meta);
  sfx(run.cleared ? (level.boss ? 'bossClear' : 'clear') : 'gameover');
  showResults(sum, newBest);
  setupGlobalSubmit(sc);
  syncHome();
}
function shareCard(key, st, sc, r) {
  const lines = ['Stay Bullish Daily, ' + prettyDate(key), '★'.repeat(st) + '☆'.repeat(3 - st) + '  ' + fmt(sc)];
  if (r) lines.push('Sparks ' + r.sparks + ' / ' + level.sparkCount + '  ·  Hits ' + r.hits);
  lines.push('dyorpod.com'); return lines.join('\n');
}
const GAME_LINK = 'https://dyorpod.com/arcade/stay-bullish/';
function tweetIntent(text) { return 'https://x.com/intent/tweet?text=' + encodeURIComponent(text); }
function resultTweet(sum) {
  const camp = runCtx.mode === 'campaign';
  const shown = camp ? carryIn() + (sum.cleared ? sum.score : 0) : sum.score;
  const score = fmt(shown);
  const stars = '★'.repeat(sum.stars) + '☆'.repeat(Math.max(0, 3 - sum.stars));
  let summary;
  if (runCtx.mode === 'daily') summary = 'Stay Bullish Daily ' + stars + ' ' + score;
  else if (runCtx.mode === 'endless') summary = 'Stay Bullish Endless ' + score + ', ' + fmt(sum.meters) + ' m';
  else summary = 'Stay Bullish World ' + level.world + ' level ' + level.num + ' ' + stars + ' ' + score;
  return summary + ' @DYORPod ' + GAME_LINK;
}
function showResults(sum, newBest) {
  const camp = runCtx.mode === 'campaign';
  $('#res-kicker').textContent = camp ? 'WORLD ' + level.world + '  ·  LEVEL ' + level.num : runCtx.mode === 'daily' ? 'DAILY CHALLENGE' : 'ENDLESS';
  $('#res-title').textContent = runCtx.mode === 'endless' ? 'Run over' : sum.cleared ? (level.boss ? (level.world === 1 ? 'Mill busted' : BOSSES[level.world].title) : 'Level clear') : 'Out of shields';
  const stBox = $('#res-stars'); stBox.innerHTML = ''; stBox.hidden = runCtx.mode === 'endless'; stBox.classList.toggle('fail', !sum.cleared);
  for (let i = 0; i < 3; i++) { const im = el('img'); im.src = i < sum.stars ? SPRITES.star : SPRITES.starEmpty; im.alt = ''; stBox.appendChild(im); setTimeout(() => { im.classList.add('pop'); if (i < sum.stars && runCtx && runCtx.mode !== 'endless' && state === 'over') sfx('star', i); }, 150 + i * 150); }
  if (newBest) setTimeout(() => { if (state === 'over') sfx('newBest'); }, 150 + Math.max(1, sum.stars) * 150 + 120);
  stBox.setAttribute('aria-label', sum.stars + ' of 3 stars');
  // Campaign: the big number is the run total, matching the HUD. A failed level adds nothing to the run.
  const runTotal = carryIn() + (sum.cleared ? sum.score : 0);
  const shown = resultsHeadline({ mode: runCtx.mode, cleared: sum.cleared, score: sum.score, carry: carryIn() });
  $('#res-score').textContent = fmt(shown); $('#res-best').hidden = !newBest; $('#res-best').textContent = camp ? 'NEW LEVEL BEST' : 'NEW BEST';
  const rows = [];
  if (camp) {
    rows.push(['Level score', fmt(sum.score)]);
    if (sum.cleared || runTotal > 0) rows.push(['Run total', fmt(runTotal)]);
  }
  if (runCtx.mode === 'endless') rows.push(['Distance', fmt(sum.meters) + ' m']);
  if (!level.boss && runCtx.mode !== 'endless') rows.push(['Sparks', sum.sparks + ' / ' + level.sparkCount]); else rows.push(['Sparks', fmt(sum.sparks)]);
  rows.push(['Near misses', sum.nearMisses], ['Top streak', 'x' + sum.bestMult], ['Hits', sum.hits]);
  // Bonus lines explain the end of level jump (Beacon QA). A failed run earns no clear or shield bonus.
  if (runCtx.mode !== 'endless') { rows.push(['Clear bonus', '+' + fmt(sum.bonus.clear)], ['Shield bonus', '+' + fmt(sum.bonus.shield)]); if (level.boss) rows.push(['Boss bonus', '+' + fmt(sum.bonus.boss)]); }
  if (camp) rows.push(['Best', fmt(save.levels[runCtx.id].best)]);
  const box = $('#res-rows'); box.textContent = '';
  for (const r of rows) { const d = el('div'), a = el('span'), b = el('b'); a.textContent = r[0]; b.textContent = String(r[1]); d.append(a, b); box.appendChild(d); }
  const LL = listOf(level.world || 1); const i = LL.findIndex((l) => l.id === runCtx.id);
  const hasNextLevel = camp && sum.cleared && i >= 0 && i < LL.length - 1;
  const hasNextWorld = camp && sum.cleared && i === LL.length - 1 && level.world < PLAYABLE_WORLDS;
  $('#btn-next').hidden = !(hasNextLevel || hasNextWorld); $('#btn-next').textContent = hasNextWorld ? 'Next world' : 'Next level';
  $('#btn-menu').textContent = camp ? 'Levels' : 'Menu';
  $('#btn-copy').hidden = runCtx.mode !== 'daily';
  $('#btn-share-x').href = tweetIntent(resultTweet(sum));
  $('#results').hidden = false;
}

// Global submit: optional. A Daily or Endless run with a server ticket can be sent with a 3 to 16 character username.
// The server replays the run and computes the score itself. Nothing is sent unless the player taps Submit.
function setupGlobalSubmit(sc) {
  const box = $('#gsub'), msg = $('#gsub-msg'), row = $('#gsub-row');
  const eligible = api.enabled && runCtx.mode !== 'campaign';
  box.hidden = !eligible; if (!eligible) return;
  msg.className = 'gsub-msg';
  if (!runCtx.ticket) { row.hidden = true; $('#gsub-change').hidden = true; msg.textContent = statusText('offline', runCtx.mode); return; }
  runCtx.gLog = run.log.slice(); runCtx.gScore = sc; runCtx.gSent = false; runCtx.gBusy = false;
  row.hidden = false; $('#btn-gsub').disabled = false;
  const name = claimedName();
  $('#gsub-user').value = name;
  $('#gsub-user').readOnly = !!name;
  $('#gsub-change').hidden = !name;
  msg.textContent = '';
  msg.append('Submitting is optional. Your username and score will be shown publicly. Please use a handle, not your real name. ');
  const priv = document.createElement('a'); priv.href = '/privacy'; priv.target = '_top'; priv.textContent = 'Privacy';
  msg.appendChild(priv);
}
function rememberIdentity(username, playerToken) {
  if (username) save.username = username;
  const tok = cleanPlayerToken(playerToken);
  if (tok) save.playerToken = tok;
  if (username && /^[A-Za-z0-9]{3}$/.test(username)) save.initials = username.toUpperCase();
  saveNow(); syncUsernameBtn();
}
function finishIdentity(username) {
  const id = { username };
  if (save.playerToken) id.playerToken = save.playerToken;
  const ini = String(username || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (ini.length >= 3) id.initials = ini.slice(0, 3);
  return id;
}
async function submitGlobal() {
  const ctx = runCtx; if (state !== 'over' || !ctx || !ctx.ticket || ctx.gSent || ctx.gBusy) return;
  const msg = $('#gsub-msg'), inp = $('#gsub-user'), btn = $('#btn-gsub');
  const checked = validateUsername(inp.value);
  if (!checked.ok) { msg.className = 'gsub-msg err'; msg.textContent = usernameHint(checked.error); inp.readOnly = false; inp.focus({ preventScroll: true }); return; }
  ctx.gBusy = true; btn.disabled = true; msg.className = 'gsub-msg'; msg.textContent = 'Sending score';
  let r = await api.finish(ctx.ticket, finishIdentity(checked.username), ctx.gLog, ctx.gScore);
  // Current live worker still requires 3 character initials and rejects unknown fields. Retry with initials so a
  // score can still post until the username endpoints are live. The ticket is not used on unexpected_field.
  if (!r.ok && r.error === 'unexpected_field') {
    const id = finishIdentity(checked.username);
    if (id.initials) r = await api.finish(ctx.ticket, { initials: id.initials }, ctx.gLog, ctx.gScore);
  }
  ctx.gBusy = false;
  if (ctx !== runCtx) return; // a new run started meanwhile
  if (r.ok) {
    ctx.gSent = true;
    rememberIdentity(r.username || checked.username, r.playerToken || save.playerToken);
    gCache[ctx.mode] = null;
    $('#gsub-row').hidden = true; $('#gsub-change').hidden = true; msg.className = 'gsub-msg ok';
    msg.textContent = 'Placed #' + r.rank + (ctx.mode === 'daily' ? ' on today’s global board as ' : ' on the Endless global board as ') + (r.username || r.initials || checked.username) + '.';
    sfx('submit');
    return;
  }
  msg.className = 'gsub-msg err'; msg.textContent = statusText(r.error, ctx.mode, r.message);
  const retry = r.status === 409 || r.error === 'username_taken' || r.error === 'taken' || r.error === 'blocked' || r.error === 'reserved' || r.error === 'format' || r.error === 'initials' || r.error === 'username' || r.error === 'offline' || r.error === 'rate_limited' || r.status === 429;
  if (retry) { btn.disabled = false; inp.readOnly = false; $('#gsub-change').hidden = false; inp.focus({ preventScroll: true }); inp.select(); }
  else { ctx.gSent = true; $('#gsub-row').hidden = true; $('#gsub-change').hidden = true; } // this run cannot be sent
}
$('#gsub-user').addEventListener('input', (e) => { const v = e.target.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16); if (v !== e.target.value) e.target.value = v; });
$('#gsub-user').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitGlobal(); } });
$('#btn-gsub').addEventListener('click', submitGlobal);
$('#btn-gsub-change').addEventListener('click', () => { $('#gsub-user').readOnly = false; $('#gsub-user').focus({ preventScroll: true }); $('#gsub-user').select(); openUsernameModal(); });

// Username modal: create, rename, copy a transfer code, or restore one on a new device.
let unameTimer = 0, unameSeq = 0, unameBusy = false, unameReturn = null;
function setUnameStatus(text, kind) {
  const s = $('#uname-status'); s.textContent = text || ''; s.className = 'uname-status' + (kind ? ' ' + kind : '');
}
function fillUsernameModal() {
  const name = claimedName();
  $('#uname-title').textContent = name ? 'Your Username' : 'Create Username';
  $('#uname-lead').textContent = name ? 'View or change the handle shown on the global board.' : 'Pick a unique handle for the global leaderboard.';
  $('#uname-input').value = name;
  $('#btn-uname-save').textContent = name ? 'Save username' : 'Create Username';
  $('#uname-share').hidden = !(name && save.playerToken);
  $('#btn-uname-copy').textContent = 'Copy transfer code';
  $('#uname-restore').hidden = true;
  $('#btn-uname-restore-toggle').setAttribute('aria-expanded', 'false');
  $('#uname-code').value = '';
  setUnameStatus(name ? 'Saved on this device. No account, email, or cookies.' : '', name ? 'ok' : '');
}
function openUsernameModal() {
  unameReturn = document.activeElement;
  fillUsernameModal();
  $('#uname').hidden = false;
  const dlg = $('#uname .dialog'); if (dlg) dlg.scrollTop = 0;
  $('#uname-input').focus({ preventScroll: true });
  if ($('#uname-input').value) queueUsernameCheck($('#uname-input').value);
}
function closeUsernameModal() {
  if ($('#uname').hidden) return;
  $('#uname').hidden = true; unameSeq++; if (unameTimer) { clearTimeout(unameTimer); unameTimer = 0; }
  if (state === 'over' && claimedName()) { $('#gsub-user').value = claimedName(); $('#gsub-user').readOnly = true; $('#gsub-change').hidden = false; }
  const back = unameReturn; unameReturn = null;
  if (back && back.focus) try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ }
}
function queueUsernameCheck(raw) {
  if (unameTimer) clearTimeout(unameTimer);
  const local = validateUsername(raw);
  if (!String(raw || '').trim()) { setUnameStatus('', ''); return; }
  if (!local.ok) { setUnameStatus(usernameHint(local.error), 'err'); return; }
  if (namesMatch(local.username, claimedName())) { setUnameStatus('This is your current username.', 'ok'); return; }
  setUnameStatus('Checking availability');
  unameTimer = setTimeout(() => checkUsernameLive(local.username), 350);
}
async function checkUsernameLive(username) {
  const seq = ++unameSeq;
  if (!api.enabled) { setUnameStatus(usernameHint('offline'), 'err'); return; }
  const r = await api.checkUsername(username);
  if (seq !== unameSeq || $('#uname').hidden) return;
  if (r.ok) {
    const taken = r.available === false || r.taken === true;
    setUnameStatus(taken ? usernameHint('username_taken') : 'Username is available.', taken ? 'err' : 'ok');
    return;
  }
  if (r.status === 404 || r.error === 'not_found' || r.error === 'offline' || r.error === 'off') { setUnameStatus(usernameHint('offline'), 'err'); return; }
  setUnameStatus(usernameHint(r.error === 'username_taken' || r.status === 409 ? 'username_taken' : r.error), 'err');
}
async function saveUsername() {
  if (unameBusy) return;
  const inp = $('#uname-input'), btn = $('#btn-uname-save');
  const checked = validateUsername(inp.value);
  if (!checked.ok) { setUnameStatus(usernameHint(checked.error), 'err'); inp.focus({ preventScroll: true }); return; }
  if (namesMatch(checked.username, claimedName()) && save.playerToken) { setUnameStatus('This is your current username.', 'ok'); return; }
  unameBusy = true; btn.disabled = true; setUnameStatus('Saving username');
  const r = await api.claimUsername(checked.username, save.playerToken);
  unameBusy = false; btn.disabled = false;
  if ($('#uname').hidden) return;
  if (r.ok) {
    rememberIdentity(r.username || checked.username, r.playerToken || save.playerToken);
    fillUsernameModal();
    setUnameStatus('Username saved.', 'ok');
    sfx('submit');
    return;
  }
  if (r.status === 409 || r.error === 'username_taken' || r.error === 'taken') setUnameStatus('That username is already taken. Try another.', 'err');
  else if (r.status === 429) setUnameStatus(r.message || statusText(r.error, null, r.message), 'err');
  else if (r.error === 'offline' || r.status === 404 || r.error === 'not_found') setUnameStatus(usernameHint('offline'), 'err');
  else if (r.error === 'blocked' || r.error === 'reserved' || r.error === 'format') setUnameStatus(usernameHint(r.error), 'err');
  else setUnameStatus(r.message || usernameHint(r.error), 'err');
  inp.focus({ preventScroll: true });
}
async function restoreUsername() {
  if (unameBusy) return;
  const inp = $('#uname-code'), btn = $('#btn-uname-restore');
  const tok = String(inp.value || '').trim();
  if (!tok) { setUnameStatus('Paste your transfer code.', 'err'); inp.focus({ preventScroll: true }); return; }
  unameBusy = true; btn.disabled = true; setUnameStatus('Restoring username');
  const r = await api.restoreUsername(tok);
  unameBusy = false; btn.disabled = false;
  if ($('#uname').hidden) return;
  if (r.ok && r.username) {
    rememberIdentity(r.username, tok);
    fillUsernameModal();
    setUnameStatus('Username restored.', 'ok');
    sfx('submit');
    return;
  }
  if (r.status === 404 || r.error === 'not_found') setUnameStatus('Transfer code not recognized.', 'err');
  else if (r.error === 'offline') setUnameStatus(usernameHint('offline'), 'err');
  else setUnameStatus(r.message || 'Transfer code not recognized.', 'err');
  inp.focus({ preventScroll: true });
}
$('#btn-username').addEventListener('click', (e) => { e.stopPropagation(); sfx('click'); openUsernameModal(); });
$('#btn-uname-close').addEventListener('click', closeUsernameModal);
$('#btn-uname-save').addEventListener('click', saveUsername);
$('#uname-input').addEventListener('input', (e) => { const v = e.target.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16); if (v !== e.target.value) e.target.value = v; queueUsernameCheck(e.target.value); });
$('#uname-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveUsername(); } if (e.key === 'Escape') { e.preventDefault(); closeUsernameModal(); } });
$('#uname-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); restoreUsername(); } if (e.key === 'Escape') { e.preventDefault(); closeUsernameModal(); } });
$('#btn-uname-restore-toggle').addEventListener('click', () => {
  const box = $('#uname-restore'), open = box.hidden;
  box.hidden = !open; $('#btn-uname-restore-toggle').setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) {
    $('#uname-code').focus({ preventScroll: true });
    const dlg = $('#uname .dialog'); if (dlg) dlg.scrollTop = dlg.scrollHeight;
  }
});
$('#btn-uname-restore').addEventListener('click', restoreUsername);
$('#btn-uname-copy').addEventListener('click', () => {
  const btn = $('#btn-uname-copy'), tok = save.playerToken;
  if (!tok) { setUnameStatus('No transfer code is saved on this device yet.', 'err'); return; }
  const done = () => { btn.textContent = 'Copied!'; setTimeout(() => { if (btn.textContent === 'Copied!') btn.textContent = 'Copy transfer code'; }, 1400); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tok).then(done, () => { btn.textContent = 'Copy blocked'; });
  else btn.textContent = 'Copy blocked';
});
$('#uname').addEventListener('click', (e) => { if (e.target === $('#uname')) closeUsernameModal(); });

// Achievements
const toastQ = []; let toasting = false;
function toast(kind, text) { sfx('badge'); toastQ.push([kind, text]); if (!toasting) nextToast(); }
function nextToast() { const t = toastQ.shift(); if (!t) { toasting = false; return; } toasting = true; const n = el('div', 'toast', '<img src="' + SPRITES.star + '" alt=""><em>' + t[0] + '</em>' + t[1]); $('#toasts').appendChild(n); setTimeout(() => { n.remove(); nextToast(); }, 2900); }
function checkAch(sum) {
  const r = sum || { mode: 'none' };
  for (const a of ACHIEVEMENTS) { if (save.achievements[a.id]) continue; let ok = false; try { ok = !!a.test(r, save); } catch (e) { ok = false; } if (ok) { save.achievements[a.id] = Date.now(); toast('BADGE', a.name); } }
}

// Mobile results fix (Beacon, Dec 17): light vibration on hits where the browser supports it (not iOS Safari), skipped when reduced motion is on.
function haptic(run) { if (!run.events || reduced() || typeof navigator.vibrate !== 'function') return; for (const e of run.events) { if (e.k === 'dead') { try { navigator.vibrate([40, 40, 60]); } catch (x) { /* unsupported */ } } else if (e.k === 'hit') { try { navigator.vibrate(30); } catch (x) { /* unsupported */ } } } }

// Main loop
function loop(ts) {
  rafId = 0;
  if (!embedVisible || !needsLoop()) return;
  const dt = lastT ? Math.min(0.1, (ts - lastT) / 1000) : 0; lastT = ts;
  if (TEST) { frameLog.push(dt * 1000); if (frameLog.length > 1200) frameLog.shift(); }
  frameCount++;
  if (state === 'play' && run) {
    if (hitStop > 0) hitStop = Math.max(0, hitStop - dt);
    else {
      const pressed = input && !wasDown;
      wasDown = !!input;
      acc += dt; let n = 0;
      while (acc >= TICK && n < 6) { if (pilot) { while (pilot.i < pilot.log.length && pilot.log[pilot.i] === run.tick) { pilot.v = !pilot.v; pilot.i++; } input = pilot.v; } step(run, input); if (ghost) stepGhost(ghost); acc -= TICK; n++; if (run.done) break; }
      if (n >= 6) acc = 0;
      let stop = 0;
      if (!reduced()) {
        if (run.events) for (const e of run.events) if (e.k === 'hit' && run.shields > 0) stop = Math.max(stop, feelMs('hit', false) / 1000);
        if (pressed && run.tick > 0 && !run.done) R.punch(1.16, 0.86);
      }
      hitStop = stop;
      haptic(run);
      playEvents(run.events); // sound only: reads the event list, never changes the simulation
      R.events(run);
      updateHUD(false);
      if (run.done) {
        const beat = feelMs('death', reduced());
        if (run.dead && beat > 0) { state = 'death'; deathUntil = performance.now() + beat; input = false; R.startDeath(run); }
        else endRun();
      }
    }
  }
  if (state === 'death' && performance.now() >= deathUntil) endRun();
  R.frame(dt, view());
  if (embedVisible && needsLoop()) rafId = requestAnimationFrame(loop);
}

let spritesReady = false;
function ensureSprites() {
  if (spritesReady) return;
  spritesReady = true;
  R.ensureArt();
  R.preloadSkin(rocketDef().id);
  loadSprites().then((sp) => { Object.assign(R.sp, sp); if (screen === 'hangar') fillHangar(); });
}

applySettings();
if (save.settings.sound) setSound(true); // restore the player's saved Sound choice (first time visitors stay OFF)
show('title');
R.frame(0, view());
syncLoop();

if (TEST) {
  window.__sb = {
    get state() { return state; }, get screen() { return screen; },
    run: () => run && { tick: run.tick, d: run.d, y: run.y, vy: run.vy, score: totalScore(run), shields: run.shields, done: run.done, cleared: run.cleared, dead: run.dead, boss: run.boss && { hp: run.boss.hp, active: run.boss.active, proj: run.boss.proj.length } },
    kinds: () => { if (!run) return []; const s = new Set(); for (let i = run.cursor; i < run.items.length; i++) { const it = run.items[i]; if (it.x0 > run.d + 480) break; s.add(it.t + (it.key !== undefined ? ':key' : it.lure ? ':lure' : '')); } return [...s]; },
    startLevel, startDaily, startEndless, boardOn: () => api.enabled, ticket: () => (runCtx && runCtx.ticket ? { mode: runCtx.ticket.mode, seed: runCtx.ticket.seed, dayKey: runCtx.ticket.dayKey } : null), carry: () => carryIn(), runTotal: () => carryIn() + (run ? totalScore(run) : 0), show, sanitize, cleanNickname, openWorld: (n) => { curWorld = n; show('levels'); },
    tails: () => ALL_LEVELS.filter((d) => !d.boss).map((d) => { const l = buildLevel(d.id); const last = Math.max(...l.items.filter((i) => i.t !== 'gate' && i.t !== 'hint').map((i) => i.x1)); return { id: d.id, deadAirSec: +((l.length - last) / l.speed).toFixed(2) }; }),
    hudScore: () => document.querySelector('#hud-score').textContent,
    mem: () => ({ parts: R.parts.length, pops: R.pops.length, fxs: R.fxs.length, imgs: R.imgs.size, tints: Object.keys(R.tintCache).length, toasts: document.querySelectorAll('.toast').length }),
    art: () => ({ requested: R.stats.requested, ok: R.stats.ok, failed: R.stats.failed.slice(), world: R.wa && R.wa.name, hudStreak: document.querySelector('#hud .hud-cell:nth-child(2) .hud-l').textContent }),
    autopilot: (log) => { pilot = { log, i: 0, v: false }; if (state === 'ready') { state = 'play'; $('#ready').hidden = true; syncLoop(); } }, sound: () => soundDebug(), save: () => save, frames: () => frameLog.slice(), frameCount: () => frameCount,
    username: () => ({ username: save.username, playerToken: save.playerToken }), validateUsername, openUsernameModal, closeUsernameModal,
  };
}
