// Canvas renderer. Reads sim state, never changes it. Particles here are visual only.
// Art: Reel's final per world sprites from js/art.js (generated from Reel's manifests). Vector shapes are the fallback.
import { THEME } from './theme.js?v=081';
import { ART } from './art.js';
import { W, H, ROCKET_X, TOP, BOT } from './levels.js';
import { hazardY, spikeH, TICK, staticState, ventState, spinAngle, bubbleY, lureY, popupLive, POP_WARN, ghostY, tunnelCol, schoolSpread, jellyY, wellShards, shockR, shockY, trainX, SCHOOL_OFF, envPos, crushState, gridState, ringFrame } from './sim.js';
import { createHintQueue, clearCallout } from './hints.js';

const C = THEME.palette;
const DISPLAY = THEME.fonts.display;
const RK = ART.common.rocket;
const MIDY = (TOP + BOT) / 2;

export class Renderer {
  constructor(canvas, sprites) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.sp = sprites || {};
    this.parts = []; this.pops = []; this.shake = 0; this.flash = 0; this.time = 0; this.tilt = 0;
    this.tintCache = {}; this.reduced = false; this.shakeOn = true; this.accent = C.bright; this.scale = 1;
    this.imgs = new Map(); this.stats = { requested: 0, ok: 0, failed: [] };
    this.wa = null; this.hz = {}; this.bossHit = 0; this.bossAtk = 0; this.lastProj = 0; this.fxs = [];
    this.hints = createHintQueue(); this.pulse = null; this.shieldBreak = 0; this.death = null; this.heat = 0; this.dt = 0;
    this.sparkle = null; this.sparkleReady = false;
    this.artArmed = false;
    this.oy = 0;
    this.setWorld(1, false);
  }
  resize(cssW, cssH, dpr) {
    this.cv.width = Math.round(cssW * dpr); this.cv.height = Math.round(cssH * dpr);
    // Landscape card (standalone desktop, or an expanded homepage embed): fit the 360 x 480 playfield to the height and center it, so nothing is stretched or cropped.
    const root = document.documentElement;
    this.ox = 0;
    this.oy = 0;
    const wide = cssW >= 500 && cssH > 0 && cssW / cssH > W / H + 0.01;
    const tall = !wide && cssW > 0 && cssH > 0 && cssH / cssW > H / W + 0.01;
    const colW = wide ? Math.min(cssW, cssH * (W / H)) : cssW;
    root.classList.toggle('wide', wide);
    root.classList.toggle('tall', tall);
    root.classList.toggle('short', cssH > 0 && cssH < 560);
    root.classList.toggle('hud-narrow', colW > 0 && colW <= 520);
    root.style.setProperty('--sb-col-w', Math.round(colW) + 'px');
    root.style.setProperty('--sb-card-w', Math.round(cssW) + 'px');
    root.style.setProperty('--sb-card-h', Math.round(cssH) + 'px');
    if (wide) {
      this.scale = (cssH * dpr) / H;
      this.ox = Math.round(((cssW * dpr) / this.scale - W) / 2);
    } else {
      this.scale = (cssW * dpr) / W;
      if (tall) this.oy = Math.round(((cssH * dpr) / this.scale - H) / 2);
    }
    this.ctx.setTransform(this.scale, 0, 0, this.scale, this.ox * this.scale, this.oy * this.scale);
  }
  // Image cache. Every load is counted so tests can prove zero broken sprites.
  load(src) {
    if (!src) return null;
    let i = this.imgs.get(src); if (i) return i;
    if (!this.artArmed) return null;
    i = new Image(); this.imgs.set(src, i); this.stats.requested++;
    i.onload = () => { this.stats.ok++; }; i.onerror = () => { this.stats.failed.push(src); };
    i.src = src; return i;
  }
  ready(src) { const i = this.load(src); return i && i.complete && i.naturalWidth > 0 ? i : null; }
  preload(list) { if (!this.artArmed) return; for (const s of list) this.load(s); }
  // World art: background layers, hazards by sim kind, boss states, projectiles.
  ensureArt() {
    if (this.artArmed) return;
    this.artArmed = true;
    this.loadSparkle();
    this.setWorld(this.waKey || 1, true);
  }
  setWorld(n, full = true) {
    const remixAll = n === 0;
    if (!ART.worlds[n]) n = 1; const w = ART.worlds[n]; const key = remixAll ? 0 : n;
    if (this.waKey === key && (!full || this.waFull)) return;
    const sameWorld = this.waKey === key;
    this.waKey = key; this.wa = w; this.waFull = !!full;
    if (!sameWorld || full) {
      this.hz = {};
      for (const [k, a] of Object.entries(w.hazards || {})) { this.hz[k] = a; const fk = a.forge_key && a.forge_key.split(' ')[0]; if (fk && !this.hz[fk]) this.hz[fk] = a; }
      for (const [k, a] of Object.entries(w.pickups || {})) this.hz[k] = a;
      // Shared World 1 kinds (clouds, orbs, spikes, tape, wind, fog, bots, finish gate) keep Reel's final World 1 art unless
      // the world has its own look: kelp, sign, mast and feed pole pairs replace the gantry; urchin, rock bomb, TV drone and icicle restyle the rest.
      // Only 40 x 240 pole pairs stand in for the gantry (World 11 canyon teeth are 64 x 96 tunnel tiles, not poles).
      const own = (suffix) => Object.keys(w.hazards || {}).find((k) => k.endsWith(suffix) && w.hazards[k].size && w.hazards[k].size[1] === 240);
      const top = own('_top'), bottom = own('_bottom');
      if (n !== 1 && top && bottom) { this.hz.gantry_top = w.hazards[top]; this.hz.gantry_bottom = w.hazards[bottom]; }
      if (w.hazards && w.hazards.urchin) this.hz.cloud = w.hazards.urchin;
      if (w.hazards && w.hazards.rock_bomb) this.hz.orb = w.hazards.rock_bomb;
      if (w.hazards && w.hazards.tv_drone) this.hz.bot = w.hazards.tv_drone;
      if (w.hazards && w.hazards.data_cube) this.hz.orb = w.hazards.data_cube;
      if (w.hazards && w.hazards.cog) this.hz.orb = w.hazards.cog;
      if (w.hazards && w.hazards.storm_node) this.hz.orb = w.hazards.storm_node;
      if (w.hazards && w.hazards.debris) this.hz.cloud = w.hazards.debris;
      if (w.hazards && w.hazards.static_cloud) this.hz.cloud = w.hazards.static_cloud;
      if (w.hazards && w.hazards.falling_rock) this.hz.orb = w.hazards.falling_rock;
      this.hz.spikeTop = (w.hazards && w.hazards.icicle) || null;
      const base = ART.worlds[1];
      for (const k of ['cloud', 'orb', 'spike', 'tape', 'wind', 'fog', 'bot', 'gate', 'gantry_top', 'gantry_bottom']) if (!this.hz[k]) this.hz[k] = base.hazards[k] || this.hzBase(k);
      // Remixed mechanics (seeded levels and the World 25 summit reuse earlier worlds' mechanics) draw with the art of the
      // world that owns them, never a plain block.
      for (let m = 2; m <= 25 && (n >= 2 || remixAll); m++) { const ow = ART.worlds[m]; if (!ow || m === n) continue;
        for (const src of [ow.hazards || {}, ow.pickups || {}]) for (const [k, a] of Object.entries(src)) { if (k.endsWith('_top') || k.endsWith('_bottom')) { if (k.startsWith('canyon') || k.startsWith('maze') || k.startsWith('crusher')) { if (!this.hz[k]) this.hz[k] = a; } continue; } const fk = a.forge_key && a.forge_key.split(' ')[0]; let used = false; if (!this.hz[k]) { this.hz[k] = a; used = true; } if (fk && !this.hz[fk]) { this.hz[fk] = a; used = true; } if (used) { this.xw = this.xw || []; this.xw.push(a); } } }
    }
    const all = [];
    for (const l of w.bg) all.push(l.file);
    all.push(...RK.glide);
    if (full) {
      for (const a of this.xw || []) all.push(...a.frames);
      for (const a of Object.values(w.pickups || {})) all.push(...a.frames);
      for (const k of ['cloud', 'orb', 'spike', 'tape', 'wind', 'fog', 'bot', 'gate', 'gantry_top', 'gantry_bottom']) if (this.hz[k]) all.push(...this.hz[k].frames);
      for (const a of Object.values(w.hazards || {})) all.push(...a.frames);
      const b = w.boss || {}; for (const s of ['idle', 'attack', 'hit', 'defeat']) if (b[s]) all.push(...b[s].frames);
      for (const a of Object.values(b.projectiles || {})) all.push(...a.frames);
      for (const a of Object.values(ART.common.pickups)) all.push(...a.frames);
      for (const a of Object.values(ART.common.fx)) all.push(...a.frames);
    }
    this.xw = null;
    if (this.artArmed) this.preload(all);
  }
  hzBase(k) { const h = ART.worlds[1].hazards; for (const a of Object.values(h)) { const fk = a.forge_key && a.forge_key.split(' ')[0]; if (fk === k) return a; } return null; }
  skin(id) { return ART.common.skins[id] || null; }
  preloadSkin(id) { if (!this.artArmed) return; const s = this.skin(id); if (s) this.preload([s.body, ...s.flame]); else this.preload([ART.common.skins.o.body, ...ART.common.skins.o.flame]); }
  frameSrc(a, ms) { if (!a) return null; const tot = a.ms.reduce((p, q) => p + q, 0); let t = ms % tot; for (let i = 0; i < a.frames.length; i++) { if (t < a.ms[i]) return a.frames[i]; t -= a.ms[i]; } return a.frames[0]; }
  // Draws an animation frame with its top left at dx, dy. Returns false when the image is not ready.
  anim(a, ms, dx, dy, w, h) { const i = a && this.ready(this.frameSrc(a, ms)); if (!i) return false; this.ctx.drawImage(i, dx, dy, w || a.size[0], h || a.size[1]); return true; }
  tinted(color) {
    if (this.tintCache[color]) return this.tintCache[color];
    const img = this.ready(ART.common.skins.o.body); if (!img) return null;
    const c = document.createElement('canvas'); c.width = 132; c.height = 74; const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 132, 74); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, 132, 74);
    return (this.tintCache[color] = c);
  }
  rocketPreview(color) { const t = this.tinted(color); return t ? t.toDataURL('image/png') : ''; }
  loadSparkle() {
    if (typeof Image !== 'function') return;
    const img = new Image();
    img.onload = () => { if (img.naturalWidth >= 512) this.sparkleReady = true; };
    img.onerror = () => { this.sparkleReady = false; };
    img.src = 'art/collect-sparkle-sheet.webp';
    this.sparkle = img;
  }
  burst(x, y, n, color, spd) {
    n = Math.round(n * (this.reduced ? THEME.particles.reducedMotionScale : 1));
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = (0.3 + Math.random()) * (spd || 120); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45 + Math.random() * 0.35, t: 0, c: color, r: 2.2 + Math.random() * 2.2, shape: 'star' }); }
  }
  pop(x, y, text, color) { this.pops.push({ x, y, text, c: color, t: 0 }); }
  callout(x, y, text, color) { const p = clearCallout(x, y, ROCKET_X, TOP, BOT); this.pop(p.x, p.y, text, color); }
  punch(sx, sy) { if (this.reduced) return; this.pulse = { x: sx, y: sy, t: 0, dur: 0.16 }; }
  resetRun() { this.hints.reset(); this.death = null; this.pulse = null; this.shieldBreak = 0; this.parts.length = 0; this.pops.length = 0; }
  startDeath(run) { this.death = { t: 0, y: run ? run.y : MIDY, spin: 0 }; this.shieldBreak = this.reduced ? 0 : 0.34; }
  events(run, rocket) {
    if (!run.events) return;
    for (const e of run.events) {
      if (e.k === 'spark') { this.fxs.push({ kind: 'sparkle', x: e.x, y: e.y, t: 0 }); if (!this.sparkleReady) this.burst(e.x, e.y, THEME.particles.collectBurst, e.gold ? C.gold : C.bright, 110); this.callout(e.x, e.y - 18, '+' + e.pts, e.gold ? C.gold : C.t1); if (e.truth) this.bossHit = 0.3; }
      else if (e.k === 'near') { this.callout(ROCKET_X + 20, e.y - 18, 'NEAR MISS +' + e.pts, C.bright); this.burst(ROCKET_X, e.y, 5, C.bright, 70); }
      else if (e.k === 'chain') this.callout(e.x, e.y - 26, 'CHAIN +' + e.pts, C.violet);
      else if (e.k === 'hit') { this.flash = 1; if (this.shakeOn && !this.reduced) this.shake = THEME.motion.shakeMs / 1000; this.punch(1.2, 0.78); if (!this.reduced) this.shieldBreak = run.shields > 0 ? 0.2 : 0.34; this.burst(ROCKET_X, run.y, THEME.particles.hitBurst, C.coral, 160); this.fxs.push({ a: ART.common.fx.hit, x: ROCKET_X, y: run.y, t: 0 }); }
      else if (e.k === 'streakLost') this.callout(ROCKET_X + 16, run.y - 36, 'STREAK LOST', C.coral);
      else if (e.k === 'edge') this.callout(ROCKET_X + 10, e.top ? e.y + 36 : e.y - 36, e.top ? 'CEILING' : 'GROUND', C.coral);
      else if (e.k === 'unlock') this.callout(ROCKET_X + 30, run.y - 26, 'DOOR OPEN', C.bright);
      else if (e.k === 'relay') this.callout(ROCKET_X + 24, e.y - 26, 'RELAY ' + e.ord, C.bright);
      else if (e.k === 'ring') this.callout(ROCKET_X + 24, e.y - 26, 'RING +' + e.pts, C.gold);
      else if (e.k === 'flipWarn') this.banner = { text: 'GRAVITY FLIP', t: 0 };
      else if (e.k === 'flip' && e.on && !run.boss) this.callout(ROCKET_X + 20, run.y - 24, 'FLIP', C.violet);
      else if (e.k === 'lift') this.callout(ROCKET_X + 20, e.y - 24, 'LIFT', C.gold);
      else if (e.k === 'saved') this.callout(ROCKET_X + 10, run.y - 24, 'STREAK SAVED', C.gold);
      else if (e.k === 'phase') this.banner = { text: e.phase === 1 ? 'PHASE 2' : 'FINAL PHASE', t: 0 };
      else if (e.k === 'bossIn') this.banner = { text: (this.wa.boss.name || 'BOSS').toUpperCase(), t: 0 };
    }
    run.events.length = 0;
  }
  frame(dt, view) {
    const x = this.ctx; this.time += dt; this.dt = dt;
    if (this.death) {
      this.death.t += dt;
      if (!this.reduced) {
        this.death.spin += dt * 2.6;
        this.death.y = Math.min(BOT - 18, this.death.y + dt * 36);
        if (this.parts.length < 48) this.parts.push({ x: ROCKET_X + (Math.random() - 0.5) * 18, y: this.death.y, vx: (Math.random() - 0.5) * 28, vy: -8 - Math.random() * 18, life: 0.55, t: 0, c: 'rgba(200,214,218,0.85)', r: 3 + Math.random() * 3, shape: 'puff' });
      }
    }
    const run = view.run;
    const d = run ? run.d : this.time * 60;
    x.save();
    if (this.shake > 0) { this.shake -= dt; const m = THEME.motion.shakePx; x.translate((Math.random() - 0.5) * m * 2, (Math.random() - 0.5) * m * 2); }
    this.bg(x, d);
    if (this.ox || this.oy) { x.save(); x.beginPath(); x.rect(0, 0, W, H); x.clip(); }
    if (run) this.world(x, run, view);
    else { this.near(x, d); this.attract(x, view); }
    this.fx(x, dt);
    if (this.ox || this.oy) {
      x.restore();
      if (this.oy) {
        const sh = (a) => 'rgba(4,15,20,' + a + ')';
        x.save();
        x.fillStyle = C.deep; x.fillRect(0, -this.oy, W, this.oy);
        x.fillStyle = C.bg; x.fillRect(0, H, W, this.oy + 1);
        x.fillStyle = sh(0.28); x.fillRect(0, -this.oy, W, this.oy); x.fillRect(0, H, W, this.oy + 1);
        x.restore();
      }
      if (this.ox) {
      // Side panels: carry the ground and ceiling lines across, then shade the panels so the playfield reads as its own lane.
      const l = this.wa.bg[3]; if (run && l) this.layer(x, l, d);
      x.save(); x.globalAlpha = 0.5; x.fillStyle = C.coral; x.fillRect(-this.ox, TOP, this.ox, 2); x.fillRect(W, TOP, this.ox + 1, 2); x.restore();
      // Desktop landscape: shade the side panels and fade that shade softly into the playfield edges, so no hard seam shows.
      const F = Math.min(48, this.ox); const sh = (a) => 'rgba(4,15,20,' + a + ')';
      x.save(); x.fillStyle = sh(0.38); x.fillRect(-this.ox, 0, this.ox - F, H); x.fillRect(W + F, 0, this.ox - F + 1, H);
      const gl = x.createLinearGradient(-F, 0, F, 0); gl.addColorStop(0, sh(0.38)); gl.addColorStop(1, sh(0));
      x.fillStyle = gl; x.fillRect(-F, 0, 2 * F, H);
      const gr = x.createLinearGradient(W - F, 0, W + F, 0); gr.addColorStop(0, sh(0)); gr.addColorStop(1, sh(0.38));
      x.fillStyle = gr; x.fillRect(W - F, 0, 2 * F, H); x.restore();
      }
    }
    this.overlay(x, d);
    x.restore();
    if (this.flash > 0) { x.fillStyle = 'rgba(255,111,97,' + ((this.reduced ? 0.1 : 0.22) * this.flash).toFixed(3) + ')'; x.fillRect(-(this.ox || 0), -(this.oy || 0), W + 2 * (this.ox || 0) + 1, H + 2 * (this.oy || 0) + 1); this.flash = Math.max(0, this.flash - dt * 4); }
    if (this.banner) { const b = this.banner; b.t += dt; const a = b.t < 0.2 ? b.t / 0.2 : b.t > 1.3 ? Math.max(0, 1 - (b.t - 1.3) / 0.2) : 1; if (b.t > 1.5) this.banner = null; else { x.globalAlpha = a; x.fillStyle = C.bg2; rr(x, 60, 200, 240, 44, 22); x.fill(); x.strokeStyle = C.coral; x.lineWidth = 1.5; x.stroke(); x.fillStyle = C.t1; x.font = '700 16px ' + DISPLAY; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(b.text, 180, 223); x.globalAlpha = 1; } }
  }
  layer(x, l, d) {
    const i = this.ready(l.file); if (!i) return false;
    const [lw, lh] = l.size;
    const ox = this.ox || 0;
    if (!l.loop) { for (let k = -Math.ceil(ox / lw) * lw; k < W + ox; k += lw) x.drawImage(i, k, l.y, lw, lh); return true; }
    const par = this.reduced ? (l.parallax >= 1 ? l.parallax : 0) : l.parallax; // reduced motion: only the ground scrolls
    const off = ((d * par) % lw + lw) % lw;
    if (ox) {
      // Desktop landscape: snap each tile's edges to whole device pixels so neighbouring tiles meet exactly and no hairline gap shows at the joins.
      const sc = this.scale || 1;
      for (let k = -off - Math.ceil(ox / lw) * lw; k < W + ox; k += lw) { const a = Math.round((k + ox) * sc) / sc - ox, b = Math.round((k + lw + ox) * sc) / sc - ox; x.drawImage(i, a, l.y, b - a, lh); }
    } else for (let k = -off - Math.ceil(ox / lw) * lw; k < W + ox; k += lw) x.drawImage(i, k, l.y, lw, lh);
    return true;
  }
  bg(x, d) {
    const L = this.wa.bg; let ok = true;
    for (let k = 0; k < Math.min(3, L.length); k++) ok = this.layer(x, L[k], d) && ok;
    if (!ok) { // Vector fallback until the layers load.
      const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, C.deep); g.addColorStop(1, C.bg2); x.fillStyle = g; x.fillRect(0, 0, W, H);
    }
    if (this.oy) {
      const sky = x.createLinearGradient(0, -this.oy, 0, 0);
      sky.addColorStop(0, C.deep); sky.addColorStop(1, C.bg);
      x.fillStyle = sky; x.fillRect(0, -this.oy, W, this.oy);
      const ground = x.createLinearGradient(0, H, 0, H + this.oy);
      ground.addColorStop(0, C.bg2); ground.addColorStop(1, C.deep);
      x.fillStyle = ground; x.fillRect(0, H, W, this.oy + 1);
    }
  }
  near(x, d) { const l = this.wa.bg[3]; if (l && !this.layer(x, l, d)) { x.fillStyle = C.bg; x.fillRect(0, BOT, W, H - BOT); x.fillStyle = C.brand; x.fillRect(0, BOT, W, 2); }
    // The ceiling is a hazard too (Beacon QA): a thin coral line marks it so the rule is visible.
    x.save(); x.globalAlpha = 0.5; x.fillStyle = C.coral; x.fillRect(0, TOP, W, 2); x.restore(); }
  overlay(x, d) { const l = this.wa.bg[4]; if (l && !this.reduced) this.layer(x, l, d); }
  world(x, run, view) {
    const t = run.tick * TICK, d = run.d, items = run.items, ms = this.time * 1000;
    const fogs = [], sparks = [], hints = [], hintItems = [], darks = [], lurks = [];
    for (let i = run.cursor; i < items.length; i++) {
      const it = items[i]; if (it.x0 > d + W + 120) break;
      const sx = it.x - d;
      switch (it.t) {
        case 'spark': if (!run.collected[i]) sparks.push([it, sx]); break;
        case 'static': { const st = staticState(it, t); const a = this.hz.static; const f = a && { frames: [a.frames[st === 2 ? 2 + (Math.floor(ms / 90) % 2) : st]], ms: [1] };
          if (!this.anim(f, 0, sx, it.y - it.s / 2, it.s, it.s)) { x.globalAlpha = st === 2 ? 0.9 : st === 1 ? 0.5 : 0.2; x.fillStyle = C.violet; x.fillRect(sx, it.y - it.s / 2, it.s, it.s); x.globalAlpha = 1; } break; }
        case 'door': { const open = run.open[it.g & 63]; const a = this.hz.door; const f = a && { frames: [a.frames[open ? 2 : 0]], ms: [1] };
          x.globalAlpha = open ? 0.45 : 1; for (let gy = TOP - 30; gy < BOT; gy += 96) if (!this.anim(f, 0, sx - 4, gy, 40, 96)) { x.fillStyle = C.blue; x.fillRect(sx, gy, it.w, 92); }
          x.globalAlpha = 1; const lk = this.hz.door_lock; if (lk) this.anim({ frames: [lk.frames[open ? 1 : 0]], ms: [1] }, 0, sx, MIDY - 16, 32, 32); break; }
        case 'spin': this.spinBar(x, sx, it.y, spinAngle(it, t), it.len); break;
        case 'popup': this.popup(x, run, i, it, sx, ms); break;
        case 'bubble': { const a = this.hz.lift_bubble; const by = bubbleY(it, t); const f = a && { frames: a.frames.slice(0, 3), ms: [160, 160, 160] };
          if (!this.anim(f, ms + i * 70, sx - 24, by - 24, 48, 48)) { x.strokeStyle = C.gold; x.lineWidth = 2; x.beginPath(); x.arc(sx, by, it.r, 0, Math.PI * 2); x.stroke(); } break; }
        case 'vent': this.vent(x, it, sx, ventState(it, t), ms); break;
        case 'zone': this.zone(x, it, sx, ms); break;
        case 'flip': this.flipZone(x, it, sx, ms, d + ROCKET_X); break;
        case 'ghost': { const a = this.hz.mirror_ghost; const gy = ghostY(run, it); x.save(); x.translate(sx, gy); x.scale(-1, 1); if (!this.anim(a, ms + i * 30, -37, -18.5, 66, 37)) { x.fillStyle = C.pink; x.fillRect(-20, -7, 40, 14); } x.restore(); break; }
        case 'tunnel': this.tunnel(x, it, sx, ms); break;
        case 'school': { const a = this.hz.fish; const sp = schoolSpread(it, d + ROCKET_X); for (let k = 0; k < SCHOOL_OFF.length; k++) { const [ox, oy] = SCHOOL_OFF[k]; const fx = sx + ox, fy = run.botY[i] + oy * sp; if (!this.anim(a, ms + k * 70, fx - 13, fy - 8, 24, 16)) circ(x, fx, fy, 6, C.pink); } break; }
        case 'jelly': { const a = this.hz.router_jelly; const jy = jellyY(it, t); if (!this.anim(a, ms + i * 50, sx - 16, jy - 21, 32, 40)) { x.fillStyle = C.pink; x.fillRect(sx - 12, jy - 15, 24, 30); } break; }
        case 'dark': darks.push([it, sx]); break;
        case 'lurker': { const a = this.hz.lurker; const ly = run.botY[i]; lurks.push([sx, ly, i]); if (!this.anim(a, ms + i * 60, sx - 20, ly - 12, 40, 24)) circ(x, sx, ly, 9, C.violet); break; }
        case 'well': { const a = this.hz.gravity_well; if (!this.anim(a, ms + i * 40, sx - 48, it.y - 48, 96, 96)) circ(x, sx, it.y, 12, C.gold); const s = this.hz.viral_shard;
          for (const [px, py] of wellShards(it, t)) if (!this.anim(s, ms, px - d - 12, py - 13, 24, 24)) circ(x, px - d, py, 6, C.coral); break; }
        case 'shock': this.shock(x, it, sx, shockY(it), shockR(it, t), ms); break;
        case 'env': { const [ex, ey] = envPos(run, i, it); const a = this.hz.spam_envelope; if (!this.anim(a, ms + i * 30, ex - d - 12, ey - 8.5, 24, 17)) { x.fillStyle = C.pink; x.fillRect(ex - d - 10, ey - 6, 20, 12); } break; }
        case 'mine': { const a = this.hz.popup_mine; if (!this.anim(a, ms + i * 90, sx - 16, it.y - 13, 32, 26)) { x.fillStyle = C.pink; x.fillRect(sx - 13, it.y - 10, 26, 20); } break; }
        case 'mgate': this.mgate(x, run, it, sx, ms); break;
        case 'ice': this.tiles(x, this.hz.ice_patch, it, sx, ms, C.blue); break;
        case 'crush': this.crusher(x, it, sx, t); break;
        case 'grid': { const st = gridState(it, t); const a = this.hz.lightning_grid; const f = a && { frames: [a.frames[st === 2 ? 2 + (Math.floor(ms / 90) % 2) : st]], ms: [1] };
          if (!this.anim(f, 0, sx, it.y - it.h / 2, 48, it.h)) { x.globalAlpha = st === 2 ? 0.9 : 0.3; x.fillStyle = C.gold; x.fillRect(sx + 10, it.y - it.h / 2, 28, it.h); x.globalAlpha = 1; } break; }
        case 'sling': { const a = this.hz.slingshot; if (!this.anim(a, ms + i * 40, sx - 48, it.y - 48, 96, 96)) circ(x, sx, it.y, 14, C.gold); break; }
        case 'relay': { const a = this.hz.relay_gate; const g = it.grp & 63; const st = run.passed[i] ? 2 : run.rel[g] + 1 === it.ord ? 0 : 1;
          if (!this.anim(a && { frames: [a.frames[st]], ms: [1] }, 0, sx - 24, it.y - 60, 48, 120)) { x.strokeStyle = C.bright; x.strokeRect(sx - 20, it.y - 56, 40, 112); }
          x.fillStyle = C.t1; x.font = '700 12px ' + DISPLAY; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(it.ord), sx, it.y - 68); break; }
        case 'tring': { const a = this.hz.timing_ring; if (!this.anim(a && { frames: [a.frames[ringFrame(it, t)]], ms: [1] }, 0, sx - 32, it.y - 32, 64, 64)) { x.strokeStyle = C.gold; x.beginPath(); x.arc(sx, it.y, 26, 0, Math.PI * 2); x.stroke(); } break; }
        case 'block': { const a = this.hz.archive_block; if (!this.anim(a && { frames: [a.frames[i % 5 === 0 ? 1 : 0]], ms: [1] }, 0, sx - 32, it.y - 12, 64, 24)) { x.fillStyle = C.el; x.fillRect(sx - 30, it.y - 11, 60, 22); } break; }
        case 'train': { if (!run.popT[i]) break; const tx = trainX(run, i); this.train(x, it.y, tx, it.cars, ms, tx === null || tx > W - 40); break; }
        case 'cloud': this.cloud(x, sx, hazardY(it, t), it.r, ms + i * 97); break;
        case 'orb': this.orb(x, sx, hazardY(it, t), it.r, ms + i * 53); break;
        case 'tape': { const g = hazardY(it, t); this.barrier(x, it, sx, g - it.gapH / 2, g + it.gapH / 2, ms); break; }
        case 'wind': this.wind(x, it, sx, ms); break;
        case 'spike': this.spike(x, it, sx, spikeH(it, t), ms + i * 41); break;
        case 'wall': this.ledge(x, it, sx, ms); break;
        case 'bot': { const a = this.hz.bot; const y = run.botY[i] + Math.sin(this.time * 10 + i) * 1.5; if (!this.anim(a, ms + i * 31, sx - 16, y - 17, 32, 32)) circ(x, sx, y, it.r, C.pink); break; }
        case 'fog': fogs.push([it, sx]); break;
        case 'gate': { const a = this.hz.gate; for (let gy = TOP - 20; gy < BOT; gy += 96) if (!this.anim(a, ms, sx, gy, 32, 96)) { x.fillStyle = C.bright; x.fillRect(sx + 12, gy, 8, 90); } break; }
        case 'hint': hints.push(sx); hintItems.push(it); break;
      }
    }
    for (const [it, sx] of fogs) this.fog(x, it, sx, ms);
    if (fogs.length) this.fogReveal(x, run, t, ms);
    // World 13 darkness: Reel's mask centered on the rocket, clipped to each dark stretch; lurker eyes glow above it.
    for (const [it, sx] of darks) this.darkMask(x, this.hz.darkness_mask, sx, it.w, ROCKET_X, run.y);
    if (darks.length || (run.boss && run.level.boss.dark)) for (const [lx, ly, i] of lurks) this.anim(this.hz.lurker_eyes, ms + i * 60, lx - 20, ly - 12, 40, 24);
    for (const [it, sx] of sparks) { if (it.key !== undefined || it.lure) this.special(x, it, sx, it.lure ? lureY(it, d + ROCKET_X) : it.y, ms); else this.spark(x, sx, it.y, it.gold, it.chain !== undefined, ms + it.x); }
    if (run.boss && run.boss.flipFrom && run.boss.t >= run.boss.flipFrom - 50 && run.boss.t < run.boss.flipTo) { const a = ART.worlds[10].hazards.gravity_flip; const on = run.boss.t >= run.boss.flipFrom;
      x.save(); x.globalAlpha = on ? 0.35 : 0.25; for (let zx = 0; zx < W; zx += 64) for (let zy = TOP; zy < BOT; zy += 96) this.anim({ frames: [a.frames[on ? 2 : 1]], ms: [1] }, 0, zx, zy, 64, 96); x.restore(); }
    if (run.boss) this.boss(x, run, ms);
    if (run.boss && run.level.boss.dark && run.boss.active) this.darkMask(x, this.hz.darkness_mask_boss, 0, W, W / 2, MIDY);
    this.near(x, d);
    this.rails(x, run);
    this.rocket(x, run, view);
    if (view.ghost && !view.ghost.done) {
      x.save(); x.globalAlpha = 0.32;
      this.drawRocket(x, ROCKET_X, view.ghost.y, 0, !!view.ghost.thrust, { id: 'signal', color: C.bright, trail: C.bright }, THEME.rocketSize * 0.92, false);
      x.restore();
    }
    // One hint at a time, below the HUD and clear of the rocket.
    for (let k = 0; k < hintItems.length; k++) { const sx = hints[k]; if (sx < -30 || sx > W + 30) continue; this.hints.offer(hintItems[k], hintItems[k].text); }
    const shown = this.hints.tick(this.dt || 0);
    if (shown) {
      const fade = shown.t < 0.12 ? shown.t / 0.12 : shown.t > shown.life - 0.28 ? Math.max(0, (shown.life - shown.t) / 0.28) : 1;
      x.save(); x.globalAlpha = fade; x.font = '700 15px ' + DISPLAY; x.textAlign = 'center'; x.textBaseline = 'middle';
      const tw = Math.min(W - 28, x.measureText(shown.text).width + 28);
      let hy = TOP + 50;
      if (Math.abs(run.y - hy) < 34) hy = Math.min(BOT - 36, Math.max(TOP + 50, run.y + 44));
      x.fillStyle = 'rgba(4,15,20,0.9)'; rr(x, W / 2 - tw / 2, hy - 15, tw, 30, 15); x.fill();
      x.strokeStyle = 'rgba(49,209,198,0.45)'; x.lineWidth = 1; x.stroke();
      x.fillStyle = C.t1; x.fillText(shown.text, W / 2, hy); x.restore();
    }
  }
  rails(x, run) {
    const band = 36;
    const topD = run.y - TOP;
    if (topD < band) {
      const a = (1 - Math.max(0, topD) / band) * 0.5;
      const g = x.createLinearGradient(0, TOP, 0, TOP + 26);
      g.addColorStop(0, 'rgba(255,111,97,' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,111,97,0)');
      x.fillStyle = g; x.fillRect(0, TOP - 1, W, 28);
    }
    const botD = BOT - run.y;
    if (botD < band) {
      const a = (1 - Math.max(0, botD) / band) * 0.45;
      const g = x.createLinearGradient(0, BOT - 24, 0, BOT + 2);
      g.addColorStop(0, 'rgba(255,170,80,0)');
      g.addColorStop(1, 'rgba(255,150,60,' + a.toFixed(3) + ')');
      x.fillStyle = g; x.fillRect(0, BOT - 24, W, 28);
    }
  }
  // Key sparks (World 3) and lure sparks (World 5) use Reel's own pickup art.
  special(x, it, sx, y, ms) {
    const a = it.sw ? this.hz.switch : it.lure ? this.hz.lure_spark : this.hz.key_spark;
    x.globalAlpha = 0.3; circ(x, sx, y, 16, it.lure ? C.coral : C.gold); x.globalAlpha = 1;
    if (!this.anim(a, ms + it.x, sx - 16, y - 16, 32, 32)) this.spark(x, sx, y, true, false, ms);
  }
  spinBar(x, cx, cy, ang, len) {
    const a = this.hz.spin_bar || this.hz.spinbar; const img = a && this.ready(a.frames[0]);
    x.save(); x.translate(cx, cy); x.rotate(ang);
    if (img) x.drawImage(img, -80 * len / 74, -80 * len / 74, 160 * len / 74, 160 * len / 74);
    else { x.fillStyle = C.pink; rr(x, -len, -7, len * 2, 14, 7); x.fill(); }
    x.restore();
  }
  popup(x, run, i, it, sx, ms) {
    if (!run.popT[i]) return; const y = run.botY[i]; const a = this.hz.popup;
    if (!popupLive(run, i)) { const k = (run.tick - run.popT[i]) / POP_WARN; x.save(); x.strokeStyle = C.coral; x.lineWidth = 2; x.setLineDash([5, 4]); x.strokeRect(sx, y - it.h / 2, it.w, it.h); x.setLineDash([]);
      x.globalAlpha = 0.25 + 0.5 * k; this.anim(a && { frames: [a.frames[0]], ms: [1] }, 0, sx - 2, y - 20, 48, 40); x.restore(); return; }
    if (!this.anim(a && { frames: [a.frames[1], a.frames[3]], ms: [900, 900] }, ms + i * 40, sx - 2, y - 20, 48, 40)) { x.fillStyle = C.coral; x.fillRect(sx, y - it.h / 2, it.w, it.h); }
  }
  vent(x, it, sx, st, ms) {
    const a = this.hz.vent; const f = a && { frames: [a.frames[st === 2 ? 2 + (Math.floor(ms / 90) % 2) : st]], ms: [1] };
    const hh = it.h * 200 / 178;
    x.save();
    if (it.side === 0) { x.translate(sx + it.w / 2, TOP + hh / 2 - 8); x.scale(1, -1); if (!this.anim(f, 0, -20, -hh / 2, 40, hh)) { x.fillStyle = st === 2 ? C.coral : C.el; x.fillRect(-12, -hh / 2, 24, hh); } }
    else if (!this.anim(f, 0, sx - 8, BOT - it.h - 8, 40, hh)) { x.fillStyle = st === 2 ? C.coral : C.el; x.fillRect(sx, BOT - it.h, 24, it.h); }
    x.restore();
  }
  zone(x, it, sx, ms) {
    const a = it.kind === 'surge' ? this.hz.speed_surge : this.hz.slow_zone; let ok = false;
    x.save(); x.beginPath(); x.rect(sx, TOP, it.w, BOT - TOP); x.clip(); x.globalAlpha = 0.55;
    for (let zx = sx; zx < sx + it.w; zx += 64) for (let zy = TOP; zy < BOT; zy += 96) ok = this.anim(a, ms + zy, zx, zy, 64, 96) || ok;
    if (!ok) { x.fillStyle = it.kind === 'surge' ? C.bright : C.violet; x.globalAlpha = 0.12; x.fillRect(sx, TOP, it.w, BOT - TOP); }
    x.restore();
  }
  tiles(x, a, it, sx, ms, color) {
    let ok = false; x.save(); x.beginPath(); x.rect(sx, TOP, it.w, BOT - TOP); x.clip(); x.globalAlpha = 0.5;
    for (let zx = sx; zx < sx + it.w; zx += 64) for (let zy = TOP; zy < BOT; zy += 96) ok = this.anim(a, ms + zy, zx, zy, 64, 96) || ok;
    if (!ok) { x.fillStyle = color; x.globalAlpha = 0.12; x.fillRect(sx, TOP, it.w, BOT - TOP); }
    x.restore();
  }
  mgate(x, run, it, sx, ms) {
    const open = run.open[it.g & 63]; const at = this.hz.maze_gate_top, ab = this.hz.maze_gate_bottom;
    const tb = open ? it.gy - it.gh / 2 : MIDY, bt = open ? it.gy + it.gh / 2 : MIDY; const fi = open ? 2 : 0;
    for (let y = tb - 240; y > -240; y -= 236) if (!this.anim(at && { frames: [at.frames[fi]], ms: [1] }, 0, sx, y, 40, 240)) { x.fillStyle = C.violet; x.fillRect(sx + 7, Math.max(0, y), 26, tb - Math.max(0, y)); break; }
    for (let y = bt; y < H; y += 236) if (!this.anim(ab && { frames: [ab.frames[fi]], ms: [1] }, 0, sx, y, 40, 240)) { x.fillStyle = C.violet; x.fillRect(sx + 7, bt, 26, H - bt); break; }
  }
  crusher(x, it, sx, t) {
    const [st, ext] = crushState(it, t); const a = it.side === 1 ? this.hz.crusher_bottom : this.hz.crusher_top; const h = Math.max(14, it.h * ext);
    const f = a && { frames: [a.frames[st]], ms: [1] };
    if (it.side === 1) { if (!this.anim(f, 0, sx, BOT - h, 40, 240)) { x.fillStyle = st >= 2 ? C.coral : C.el; x.fillRect(sx + 7, BOT - h, 26, h); } }
    else if (!this.anim(f, 0, sx, TOP + h - 240, 40, 240)) { x.fillStyle = st >= 2 ? C.coral : C.el; x.fillRect(sx + 7, TOP, 26, h); }
  }
  flipZone(x, it, sx, ms, rx) {
    const a = this.hz.gravity_flip; const inside = rx >= it.x && rx <= it.x + it.w; const fi = inside ? 2 : rx > it.x - 140 && rx < it.x ? 1 : 0; let ok = false;
    x.save(); x.beginPath(); x.rect(sx, TOP, it.w, BOT - TOP); x.clip(); x.globalAlpha = 0.5;
    for (let zx = sx; zx < sx + it.w; zx += 64) for (let zy = TOP; zy < BOT; zy += 96) ok = this.anim(a && { frames: [a.frames[fi]], ms: [1] }, 0, zx, zy, 64, 96) || ok;
    if (!ok) { x.fillStyle = C.violet; x.globalAlpha = 0.14; x.fillRect(sx, TOP, it.w, BOT - TOP); }
    x.restore();
  }
  tunnel(x, it, sx, ms) {
    const at = this.hz.canyon_teeth_top, ab = this.hz.canyon_teeth_bottom;
    for (let k = 0; k < it.n; k++) { const [tp, bt] = tunnelCol(it, k); const cx = sx + k * 64; if (cx > W + 70 || cx < -70) continue;
      // One teeth tile at the gap edge; above (or below) it only the tile's solid body repeats, so no stray teeth rows show.
      const ti = at && this.ready(this.frameSrc(at, ms + k * 50)), bi = ab && this.ready(this.frameSrc(ab, ms + k * 50));
      if (ti) { x.drawImage(ti, cx, tp - 66, 64, 96); for (let y = tp - 66; y > -40; y -= 36) x.drawImage(ti, 0, 0, ti.naturalWidth, ti.naturalHeight * 0.375, cx, y - 36, 64, 36); }
      else { x.fillStyle = C.el; x.fillRect(cx, 0, 64, tp); }
      if (bi) { x.drawImage(bi, cx, bt - 30, 64, 96); for (let y = bt + 66; y < H; y += 36) x.drawImage(bi, 0, bi.naturalHeight * 0.625, bi.naturalWidth, bi.naturalHeight * 0.375, cx, y, 64, 36); }
      else { x.fillStyle = C.el; x.fillRect(cx, bt, 64, H - bt); } }
  }
  darkMask(x, a, sx, w, cx, cy) {
    const img = a && this.ready(a.frames[0]); if (!img) return;
    x.save(); x.beginPath(); x.rect(sx, 0, w, H); x.clip(); x.drawImage(img, cx - 360, cy - 480, 720, 960); x.restore();
  }
  shock(x, it, sx, sy, r, ms) {
    const tw = it.side === 1 ? this.hz.speaker_tower_bottom : this.hz.speaker_tower_top;
    if (tw) this.anim(tw, ms, sx - 20, it.side === 1 ? BOT - 70 : TOP + 70 - 240, 40, 240);
    if (!r) return; this.ring(x, sx, sy, r);
  }
  ring(x, cx, cy, r) {
    const a = this.hz.shockwave || ART.worlds[15].hazards.shockwave; const rf = [16, 32, 48, 60]; const k = r < 24 ? 0 : r < 40 ? 1 : r < 54 ? 2 : 3; const s = 128 * r / rf[k];
    if (!this.anim(a && { frames: [a.frames[k]], ms: [1] }, 0, cx - s / 2, cy - s / 2, s, s)) { x.strokeStyle = C.coral; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke(); }
  }
  train(x, y, tx, cars, ms, warn) {
    const sig = this.hz.crossing_signal || ART.worlds[16].hazards.crossing_signal; const car = this.hz.train_car || ART.worlds[16].hazards.train_car;
    if (warn) { if (!this.anim(sig, ms, W - 34, y - 24, 32, 48)) { x.fillStyle = C.coral; x.fillRect(W - 26, y - 12, 16, 24); } }
    if (tx === null) return;
    for (let c = 0; c < cars; c++) if (!this.anim(car, ms + c * 45, tx + c * 160, y - 24, 160, 48)) { x.fillStyle = C.coral; x.fillRect(tx + c * 160 + 4, y - 19, 150, 38); }
  }
  spark(x, sx, y, gold, chain, ms) {
    const pulse = 1 + 0.08 * Math.sin(this.time * 6 + sx * 0.05); const s = (gold ? 30 : 22) * pulse;
    x.globalAlpha = gold ? 0.35 : 0.22; circ(x, sx, y, s * 0.6, gold ? C.gold : chain ? C.violet : C.bright); x.globalAlpha = 1;
    if (!this.anim(ART.common.pickups.spark, ms, sx - s / 2, y - s / 2, s, s)) circ(x, sx, y, 7, gold ? C.gold : C.bright);
  }
  cloud(x, sx, y, r, ms) { const a = this.hz.cloud; const w = r * 2.7, h = w * 0.625; if (!this.anim(a, ms, sx - w / 2, y - h / 2, w, h)) circ(x, sx, y, r, C.coral); }
  orb(x, sx, y, r, ms) { const a = this.hz.orb; const s = r * 2.5; if (!this.anim(a, ms, sx - s / 2, y - s / 2, s, s)) circ(x, sx, y, r, C.pink); }
  spike(x, it, sx, h, ms) {
    const a = this.hz.spike; const n = Math.max(1, Math.round(it.w / 28)); const sw = it.w / n;
    for (let k = 0; k < n; k++) { const px = sx + k * sw;
      if (it.side === 0 && this.hz.spikeTop) { if (!this.anim(this.hz.spikeTop, ms + k * 40, px, TOP, sw, h)) tri(x, px, TOP, sw, h, C.coral); }
      else if (it.side === 0) { x.save(); x.translate(px + sw / 2, TOP + h / 2); x.scale(1, -1); if (!this.anim(a, ms + k * 40, -sw / 2, -h / 2, sw, h)) tri(x, -sw / 2, h / 2, sw, -h, C.coral); x.restore(); }
      else if (!this.anim(a, ms + k * 40, px, BOT - h, sw, h)) tri(x, px, BOT, sw, -h, C.coral); }
  }
  wind(x, it, sx, ms) {
    const a = this.hz.wind; x.fillStyle = C.blue; x.globalAlpha = 0.06; x.fillRect(sx, TOP, it.w, BOT - TOP); x.globalAlpha = 0.8;
    for (let k = 0; k < 6; k++) { const yy = TOP + ((k * 61 + this.time * 120 + k * 13) % (BOT - TOP + 30)) - 20; const xx = sx + ((k * 53) % Math.max(1, it.w - 64));
      if (!this.anim(a, ms + k * 90, xx, yy, 64, 48)) { x.strokeStyle = C.blue; x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx + 6, yy + 18); x.stroke(); } }
    x.globalAlpha = 1;
  }
  // Barrier with a gap: red tape tiles (24 x 96) or launch gantries (40 x 240) per the item's style.
  barrier(x, it, sx, top, bot, ms) {
    if (it.style === 'gantry' && this.hz.gantry_top) {
      const cx = sx + it.w / 2;
      for (let y = top - 240; y > -240; y -= 236) this.anim(this.hz.gantry_top, ms, cx - 20, y, 40, 240);
      for (let y = bot; y < H; y += 236) this.anim(this.hz.gantry_bottom, ms, cx - 20, y, 40, 240);
      return;
    }
    this.tape(x, sx, Math.min(TOP - 40, top), top, this.hz.tape, ms); this.tape(x, sx, bot, Math.max(H, bot), this.hz.tape, ms);
  }
  tape(x, sx, y0, y1, a, ms, w) {
    if (y1 <= y0) return; w = w || 24;
    x.save(); x.beginPath(); x.rect(sx - 2, y0, w + 4, y1 - y0); x.clip();
    let drew = false;
    if (y0 < TOP) { for (let y = y1 - 96; y > y0 - 96; y -= 96) drew = this.anim(a, ms, sx - 1, y, w, 96) || drew; }
    else { for (let y = y0; y < y1; y += 96) drew = this.anim(a, ms, sx - 1, y, w, 96) || drew; }
    if (!drew) { x.fillStyle = C.coral; x.fillRect(sx, y0, 22, y1 - y0); }
    x.restore();
  }
  ledge(x, it, sx, ms) {
    // The High Road shelf: a gantry laid on its side, tiled along the ledge.
    const a = this.hz.gantry_top; let ok = false;
    for (let k = 0; k < it.w; k += 236) { x.save(); x.beginPath(); x.rect(sx, it.y - 4, it.w, it.h + 8); x.clip(); x.translate(sx + k, it.y + it.h / 2); x.rotate(-Math.PI / 2); ok = this.anim(a, ms, -20, 0, it.h + 8 > 40 ? it.h + 8 : 40, 240) || ok; x.restore(); }
    if (!ok) { x.fillStyle = C.el; rr(x, sx, it.y, it.w, it.h, 8); x.fill(); x.strokeStyle = C.bright; x.lineWidth = 1.5; x.stroke(); }
  }
  fog(x, it, sx, ms) {
    const a = this.hz.fog; let ok = false;
    x.globalAlpha = 0.85;
    for (let fx = sx; fx < sx + it.w; fx += 140) for (let fy = TOP - 20; fy < BOT; fy += 100) ok = this.anim(a, ms + fx * 3 + fy * 7, fx, fy, 160, 120) || ok;
    x.globalAlpha = 1;
    if (!ok) { const g = x.createLinearGradient(sx, 0, sx + it.w, 0); g.addColorStop(0, 'rgba(168,188,193,0)'); g.addColorStop(0.12, 'rgba(168,188,193,0.62)'); g.addColorStop(0.88, 'rgba(168,188,193,0.62)'); g.addColorStop(1, 'rgba(168,188,193,0)'); x.fillStyle = g; x.fillRect(sx, TOP, it.w, BOT - TOP); }
  }
  fogReveal(x, run, t, ms) {
    // Redraw hazards near the rocket on top of the fog so the player can react.
    const d = run.d; x.save(); x.beginPath(); x.arc(ROCKET_X + 50, run.y, 120, 0, Math.PI * 2); x.clip();
    for (let i = run.cursor; i < run.items.length; i++) { const it = run.items[i]; if (it.x0 > d + W) break; const sx = it.x - d;
      if (it.t === 'cloud') this.cloud(x, sx, hazardY(it, t), it.r, ms + i * 97);
      else if (it.t === 'tape') { const g = hazardY(it, t); this.barrier(x, it, sx, g - it.gapH / 2, g + it.gapH / 2, ms); }
      else if (it.t === 'orb') this.orb(x, sx, hazardY(it, t), it.r, ms + i * 53); }
    x.restore();
  }
  rocket(x, run, view) {
    const dead = this.death && run.done;
    const y = dead ? this.death.y : run.y; this.lastY = y;
    const target = Math.max(THEME.motion.tiltDownDeg, Math.min(THEME.motion.tiltUpDeg, -run.vy / 300 * 22));
    this.tilt += (target - this.tilt) * 0.4;
    const thrusting = run.thrust && !run.done && !dead;
    if (thrusting) this.heat = Math.min(1, this.heat + 0.18);
    else this.heat = Math.max(0, this.heat - 0.06);
    if (thrusting && !this.reduced && Math.random() < 0.45) this.parts.push({ x: ROCKET_X - 36, y: y + (Math.random() - 0.5) * 5, vx: -60 - Math.random() * 30, vy: (Math.random() - 0.5) * 12, life: 0.2, t: 0, c: view.trail, r: 2, shape: 'star' });
    if (run.inv > 0 && !run.done && this.shieldBreak <= 0) { const a = ART.common.fx.shield_bubble; x.globalAlpha = 0.85; this.anim(a, this.time * 1000, ROCKET_X - 44, y - 28, 88, 56); x.globalAlpha = 1; }
    if (this.shieldBreak > 0) { this.drawShieldBreak(x, ROCKET_X, y, this.shieldBreak); this.shieldBreak = Math.max(0, this.shieldBreak - (this.dt || 0.016)); }
    const tilt = dead ? this.death.spin * 70 : this.tilt;
    this.drawRocket(x, ROCKET_X, y, tilt, thrusting, view, THEME.rocketSize, true);
  }
  drawShieldBreak(x, cx, cy, life) {
    const k = 1 - Math.max(0, Math.min(1, life / 0.34));
    x.save(); x.globalAlpha = Math.max(0, Math.min(1, life * 3)); x.strokeStyle = C.bright; x.lineWidth = 2;
    x.beginPath(); x.arc(cx, cy, 16 + k * 22, -0.2, 1.3); x.stroke();
    x.beginPath(); x.arc(cx, cy, 16 + k * 22, 2.2, 3.6); x.stroke();
    x.restore();
  }
  // Reel's logo rocket points right; anchor (33, 18.5); the flame's anchor (40, 10) sits on the nozzle (3, 18.3).
  drawRocket(x, cx, cy, tiltDeg, thrusting, view, width, pose) {
    const s = width / RK.size[0]; const sk = this.skin(view.id);
    let sx = s, sy = s;
    if (pose && this.pulse && !this.reduced) {
      const k = Math.min(1, this.pulse.t / this.pulse.dur);
      const e = 1 - k;
      sx = s * (1 + (this.pulse.x - 1) * e);
      sy = s * (1 + (this.pulse.y - 1) * e);
      this.pulse.t += this.dt || 0.016;
      if (k >= 1) this.pulse = null;
    }
    x.save(); x.translate(cx, cy); x.rotate(-tiltDeg * Math.PI / 180); x.scale(sx, sy);
    const nx = RK.nozzle[0] - RK.anchor[0], ny = RK.nozzle[1] - RK.anchor[1];
    if (thrusting || this.heat > 0.08) this.plume(x, nx, ny, thrusting ? Math.max(0.72, this.heat) : this.heat * 0.45);
    const fl = thrusting ? (sk && sk.flame.length ? { frames: sk.flame, ms: [70, 70, 70] } : { frames: ART.common.skins.o.flame, ms: [70, 70, 70] }) : { frames: RK.glide, ms: [120, 120] };
    this.anim(fl, this.time * 1000, nx - RK.flameAnchor[0], ny - RK.flameAnchor[1], 40, 20);
    const body = sk ? this.ready(sk.body) : this.tinted(view.color);
    if (body) x.drawImage(body, -RK.anchor[0], -RK.anchor[1], RK.size[0], RK.size[1]); else circ(x, 0, 0, 12, view.color || C.mark);
    x.restore();
  }
  plume(x, nx, ny, heat) {
    const h = Math.max(0, Math.min(1, heat));
    if (h <= 0) return;
    const len = 16 + 22 * h;
    const glow = x.createRadialGradient(nx - 8, ny, 1, nx - 10, ny, 18);
    glow.addColorStop(0, 'rgba(255,236,200,' + (0.55 * h).toFixed(3) + ')');
    glow.addColorStop(0.45, 'rgba(255,150,64,' + (0.28 * h).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(255,80,40,0)');
    x.fillStyle = glow;
    x.beginPath(); x.ellipse(nx - 12, ny, 8 + 10 * h, 5.5, 0, 0, Math.PI * 2); x.fill();
    x.beginPath();
    x.moveTo(nx + 4, ny - 3.2);
    x.quadraticCurveTo(nx - len * 0.55, ny - 1.6, nx - len, ny);
    x.quadraticCurveTo(nx - len * 0.55, ny + 1.6, nx + 4, ny + 3.2);
    x.closePath();
    x.fillStyle = 'rgba(255,198,120,' + (0.55 * h).toFixed(3) + ')';
    x.fill();
  }
  boss(x, run, ms) {
    const b = run.boss; const bd = this.wa.boss; if (!b.active && run.tick < run.level.boss.introTicks - 90) return;
    const enter = b.active ? 1 : 1 - (run.level.boss.introTicks - run.tick) / 90;
    const bx = 300 + (1 - enter) * 140, by = b.y;
    if (b.proj.length > this.lastProj) this.bossAtk = 0.45; this.lastProj = b.proj.length;
    this.bossHit = Math.max(0, this.bossHit - 1 / 60); this.bossAtk = Math.max(0, this.bossAtk - 1 / 60);
    const st = run.cleared ? 'defeat' : this.bossHit > 0 ? 'hit' : this.bossAtk > 0 ? 'attack' : 'idle';
    const a = bd[st] || bd.idle; const sz = (a && a.size) || [160, 128];
    if (!this.anim(a, ms, bx - sz[0] / 2, by - sz[1] / 2, sz[0], sz[1])) { circ(x, bx, by, 28, C.coral); }
    const P = bd.projectiles || {};
    for (const p of b.proj) {
      if (p.k === 'bolt') {
        if (p.warn > 0) { x.strokeStyle = C.coral; x.globalAlpha = 0.45 + 0.25 * Math.sin(this.time * 12); /* under 2 pulses a second (WCAG 2.3.1) */ x.setLineDash([6, 6]); x.lineWidth = 2; x.beginPath(); x.moveTo(0, p.y); x.lineTo(W, p.y); x.stroke(); x.setLineDash([]); x.globalAlpha = 1; }
        else { let ok = false; for (let k = 0; k < p.len; k += 22) ok = this.anim(P.bolt, ms + k * 10, p.x + k - 2, p.y - 14, 28, 28) || ok; if (!ok) { x.fillStyle = C.coral; rr(x, p.x, p.y - 5, p.len, 10, 5); x.fill(); } }
      } else if (p.k === 'orb') this.orb(x, p.x, p.y, p.r, ms + p.y * 9);
      else if (p.k === 'wall') { const g = p.cg || p.g; if (P.wall) { this.tape(x, p.x, TOP - 40, g - p.gh / 2, P.wall, ms); this.tape(x, p.x, g + p.gh / 2, H, P.wall, ms); } else this.barrier(x, { style: 'gantry', w: p.w }, p.x, g - p.gh / 2, g + p.gh / 2, ms); }
      else if (p.k === 'truth') this.spark(x, p.x, p.y, true, false, ms + p.y);
      else if (p.k === 'shot') { const sa = Object.values(P)[0]; const sz = sa ? sa.size : [28, 28]; if (!this.anim(sa, ms + p.y * 7, p.x - sz[0] / 2, p.y - sz[1] / 2, sz[0], sz[1])) circ(x, p.x, p.y, p.r, C.coral); }
      else if (p.k === 'field') { const a = ART.worlds[2].hazards.static_field; const st = p.warn > 0 ? 1 : 2; if (!this.anim({ frames: [a.frames[st === 2 ? 2 + (Math.floor(ms / 90) % 2) : 1]], ms: [1] }, 0, p.x, p.y - p.s / 2, p.s, p.s)) { x.fillStyle = C.violet; x.fillRect(p.x, p.y - p.s / 2, p.s, p.s); } }
      else if (p.k === 'squeeze') { const at = ART.worlds[11].hazards.canyon_teeth_top, ab = ART.worlds[11].hazards.canyon_teeth_bottom;
        if (p.warn > 0) { x.strokeStyle = C.coral; x.globalAlpha = 0.5; x.setLineDash([6, 6]); x.lineWidth = 2; x.beginPath(); x.moveTo(0, TOP + 56); x.lineTo(W, TOP + 56); x.moveTo(0, BOT - 56); x.lineTo(W, BOT - 56); x.stroke(); x.setLineDash([]); x.globalAlpha = 1; }
        else if (this.wa === ART.worlds[11]) { for (let cx = 0; cx < W; cx += 64) { this.anim(at, ms, cx, TOP + p.h - 66, 64, 96); this.anim(ab, ms, cx, BOT - p.h - 30, 64, 96); } }
        else for (let cx = 0; cx < W; cx += 40) { this.anim(this.hz.gantry_top, ms, cx, TOP + p.h - 240, 40, 240); this.anim(this.hz.gantry_bottom, ms, cx, BOT - p.h, 40, 240); } }
      else if (p.k === 'quake') this.ring(x, p.x, p.side ? BOT : TOP, p.r || 16);
      else if (p.k === 'train') this.train(x, p.y, p.warn > 0 ? null : p.x, p.cars, ms, p.warn > 0 || p.x > W - 40);
      else if (p.k === 'bar') { const a = ART.worlds[4].hazards.spin_bar; const img = this.ready(a.frames[0]); x.save(); x.translate(p.x, p.y); x.rotate(p.a); const k = p.len / 74; if (img) x.drawImage(img, -80 * k, -80 * k, 160 * k, 160 * k); else { x.fillStyle = C.pink; x.fillRect(-p.len, -7, p.len * 2, 14); } x.restore(); }
    }
  }
  attract(x, view) {
    // The painted title banner is the only rocket on the title screen.
    if (typeof document !== 'undefined' && document.querySelector('.sb-title-hero')) return;
    const short = typeof document !== 'undefined' && document.documentElement.classList.contains('short');
    const bob = this.reduced ? 0 : Math.sin(this.time * 2 * Math.PI / 1.6) * (short ? 2 : 5);
    const y = (short ? 62 : 118) + bob;
    const cx = short ? 168 : 228;
    if (!this.reduced && Math.random() < 0.35) this.parts.push({ x: cx - 28, y: y, vx: -40, vy: (Math.random() - 0.5) * 8, life: 0.25, t: 0, c: view.trail, r: 2, shape: 'star' });
    this.heat = short ? 0.45 : 0.7;
    this.drawRocket(x, cx, y, short ? 4 : 8, true, view, short ? 40 : 78, false);
  }
  fx(x, dt) {
    const ps = this.parts; if (ps.length > THEME.particles.max) ps.splice(0, ps.length - THEME.particles.max);
    for (let i = ps.length - 1; i >= 0; i--) { const p = ps[i]; p.t += dt; if (p.t >= p.life) { ps.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; x.globalAlpha = 1 - p.t / p.life; x.fillStyle = p.c; if (p.shape === 'puff') { x.beginPath(); x.arc(p.x, p.y, p.r * (0.7 + p.t / p.life), 0, Math.PI * 2); x.fill(); } else drawStar(x, p.x, p.y, p.r); }
    x.globalAlpha = 1;
    for (let i = this.fxs.length - 1; i >= 0; i--) {
      const f = this.fxs[i]; f.t += dt;
      if (f.kind === 'sparkle') { if (!this.drawSparkle(x, f)) this.fxs.splice(i, 1); continue; }
      const tot = f.a.ms.reduce((p, q) => p + q, 0) / 1000; if (f.t >= tot) { this.fxs.splice(i, 1); continue; } this.anim(f.a, f.t * 1000, f.x - f.a.anchor[0], f.y - f.a.anchor[1]);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) { const p = this.pops[i]; p.t += dt; if (p.t > 0.8) { this.pops.splice(i, 1); continue; }
      x.globalAlpha = 1 - p.t / 0.8; x.fillStyle = p.c; x.font = '700 13px ' + DISPLAY; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p.text, p.x, p.y - p.t * 30); }
    x.globalAlpha = 1;
  }
  // 4 frames of 128 px, 70 ms each. Falls back to the SVG burst until the sheet has loaded.
  drawSparkle(x, f) {
    const frameMs = 70, frames = 4, s = this.reduced ? 40 : 56;
    const life = this.reduced ? frameMs / 1000 : (frames * frameMs) / 1000;
    if (f.t >= life) return false;
    const frame = this.reduced ? 0 : Math.min(frames - 1, Math.floor((f.t * 1000) / frameMs));
    const img = this.sparkle;
    if (img && img.complete && img.naturalWidth >= 512) {
      x.drawImage(img, frame * 128, 0, 128, 128, f.x - s / 2, f.y - s / 2, s, s);
      return true;
    }
    const svg = ART.common.fx && ART.common.fx.collect;
    if (svg && this.anim(svg, f.t * 1000, f.x - 24, f.y - 24, 48, 48)) return true;
    drawStar(x, f.x, f.y, 7);
    return true;
  }
}

function circ(x, cx, cy, r, c) { x.fillStyle = c; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
function drawStar(x, cx, cy, r) {
  x.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 4;
    const rad = i % 2 ? r * 0.38 : r;
    const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
    if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
  }
  x.closePath(); x.fill();
}
function tri(x, x0, y0, w, h, c) { x.fillStyle = c; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x0 + w / 2, y0 + h); x.lineTo(x0 + w, y0); x.closePath(); x.fill(); }
function rr(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
