/* Rocket Watch Dec 26 polish checks: tower tray press-and-hold vs scroll, enemy details, tower damage stats.
   Local only. Serves the repo over loopback HTTP. Chromium (channel chrome) and WebKit.
   Run: node tests/rw-polish.playwright.mjs */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch {}
if (!pw && process.env.PLAYWRIGHT_CORE) { try { pw = require(process.env.PLAYWRIGHT_CORE); } catch {} }
if (!pw) { try { pw = require("playwright-core"); } catch {} }
if (!pw) throw new Error("Playwright is required");
const { chromium, webkit } = pw;

const root = fileURLToPath(new URL("..", import.meta.url));
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  try { const b = await readFile(join(root, normalize(p))); res.writeHead(200, { "content-type": mime[extname(p)] || "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("nf"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;

let passed = 0, failed = 0;
function check(cond, msg) { if (cond) { passed++; return; } failed++; console.error("FAIL:", msg); }

// Synthetic pointer gestures. Real iOS scrolling cannot be driven headlessly, so scroll is simulated
// by movement past the hold slop and by pointercancel, which is what iOS sends when a scroll starts.
async function gesture(page, selector, steps) {
  return page.evaluate(async ([selector, steps]) => {
    const el = document.querySelector(selector);
    const r = el.getBoundingClientRect();
    let x = r.left + r.width / 2, y = r.top + r.height / 2;
    const fire = (type, tx, ty) => (type === "scroll" ? document.getElementById("dock") : el).dispatchEvent(type === "scroll" ? new Event("scroll") : new PointerEvent(type, { pointerId: 11, pointerType: "touch", clientX: tx, clientY: ty, bubbles: true, cancelable: true }));
    fire("pointerdown", x, y);
    for (const s of steps) {
      await new Promise((res) => setTimeout(res, s.wait || 0));
      if (s.dx || s.dy) { x += s.dx || 0; y += s.dy || 0; }
      if (s.type) fire(s.type, x, y);
    }
    await new Promise((res) => setTimeout(res, 60));
    const q = (id) => document.getElementById(id);
    return { dockInfo: !q("dockInfo").hidden, dockName: q("dockInfoName").textContent, placing: !q("placeBar").hidden, selected: window.__rw.game ? null : null };
  }, [selector, steps]);
}

async function launch(name) {
  if (name === "chromium") return chromium.launch({ channel: "chrome", headless: true });
  const opts = { headless: true };
  if (process.env.RW_WEBKIT) opts.executablePath = process.env.RW_WEBKIT;
  return webkit.launch(opts);
}

const VIEWPORTS = [[375, 812], [390, 844], [390, 664], [1280, 800]];
for (const name of (process.env.RW_ONLY ? [process.env.RW_ONLY] : ["chromium", "webkit"])) {
  const browser = await launch(name);
  for (const [w, h] of VIEWPORTS) {
    const tag = `${name} ${w}x${h}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900, deviceScaleFactor: 1, isMobile: false });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => { if (/leaderboard|workers\.dev|access control/i.test(e.message)) return; errors.push("pageerror " + e.message); });
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      const t = m.text();
      // The shared leaderboard API is cross-origin and unreachable from loopback HTTP in this WebKit build.
      if (/leaderboard|workers\.dev|TLS support|ERR_FAILED|access control/i.test(t)) return;
      errors.push("console " + t);
    });
    await page.goto(base + "/arcade/rocket-watch/");
    await page.click("#btnFree");
    await page.waitForTimeout(300);
    const card = '.tower-card[data-tower="source"]';

    // 1. Stationary hold opens tower details and does not select the tower.
    let r = await gesture(page, card, [{ wait: 560 }, { type: "pointerup" }]);
    check(r.dockInfo && r.dockName === "Primary Source" && !r.placing, tag + ": stationary hold opens tower details without selecting");
    await page.click("#btnCloseDockInfo");

    // 2. Small jitter under the slop still opens details.
    r = await gesture(page, card, [{ wait: 120, dx: 3, dy: 2, type: "pointermove" }, { wait: 420 }, { type: "pointerup" }]);
    check(r.dockInfo && !r.placing, tag + ": hold with small jitter still opens details");
    await page.click("#btnCloseDockInfo");

    // 3. Movement past the slop (a scroll) cancels the hold and does not select.
    r = await gesture(page, card, [{ wait: 80, dx: 0, dy: -18, type: "pointermove" }, { wait: 520 }, { type: "pointerup" }]);
    check(!r.dockInfo && !r.placing, tag + ": scroll movement cancels hold and does not select");

    // 4. pointercancel (browser took over scrolling) cancels the hold.
    r = await gesture(page, card, [{ wait: 150, type: "pointercancel" }, { wait: 500 }]);
    check(!r.dockInfo && !r.placing, tag + ": pointercancel cancels hold");

    // 5. Tray scroll event cancels the hold.
    r = await gesture(page, card, [{ wait: 150, type: "scroll" }, { wait: 500 }, { type: "pointerup" }]);
    check(!r.dockInfo && !r.placing, tag + ": tray scroll cancels hold");

    // 6. Quick tap still selects the tower for placement.
    r = await gesture(page, card, [{ wait: 80 }, { type: "pointerup" }]);
    check(!r.dockInfo && r.placing, tag + ": quick tap still selects the tower");
    await page.click("#btnCancelPlace");

    // touch-action lets the tray scroll
    const ta = await page.evaluate(() => getComputedStyle(document.querySelector(".tower-card")).touchAction);
    const expectTa = w < 900 && h <= 720 ? "pan-x" : "pan-y";
    check(ta === expectTa, tag + ": tower card touch-action is " + expectTa + " (got " + ta + ")");

    // Place towers through the UI.
    async function place(type) {
      const c = page.locator(`.tower-card[data-tower="${type}"]`);
      await c.scrollIntoViewIfNeeded();
      await c.click();
      const xy = await page.evaluate(() => { const rw = window.__rw; for (let i = 0; i < rw.S.PADS.length; i++) if (rw.S.padOpen(rw.game, i) && !rw.S.padTower(rw.game, i)) return rw.padScreen(i); return null; });
      await page.mouse.click(xy[0], xy[1]);
      await page.waitForTimeout(80);
      if (await page.evaluate(() => !document.getElementById("placeBar").hidden)) await page.click("#btnPlace");
    }
    await place("fact");
    await place("correction");
    const placed = await page.evaluate(() => window.__rw.game.towers.map((t) => t.type));
    check(placed.includes("fact"), tag + ": towers placed (" + placed.join(",") + ")");

    await page.evaluate(() => document.getElementById("btnStart").click());
    for (let k = 0; k < 30; k++) {
      await page.evaluate(() => window.__rw.runTicks(10));
      if (await page.evaluate(() => window.__rw.game.enemies.filter((e) => !e.dead).length >= 3)) break;
    }
    await page.evaluate(() => { window.__rw.hold(true); });
    await page.waitForTimeout(100);

    // 7. Enemy tap selects and shows details with counters.
    const foe = await page.evaluate(() => {
      const rw = window.__rw; const e = rw.game.enemies.find((x) => !x.dead);
      if (!e) return null;
      const [x, y] = rw.S.enemyXY(e); const b = document.getElementById("board").getBoundingClientRect();
      return { id: e.id, type: e.type, x: b.left + x * b.width / 360 + 6, y: b.top + y * b.height / 560 - 5 };
    });
    check(!!foe, tag + ": enemies on the field");
    if (foe) {
      if (w < 900) await page.touchscreen.tap(foe.x, foe.y); else await page.mouse.click(foe.x, foe.y);
      await page.waitForTimeout(200);
      const info = await page.evaluate(() => ({ hidden: document.getElementById("enemyInfo").hidden, name: document.getElementById("enemyName").textContent, counters: document.getElementById("enemyCounters").children.length, desc: document.getElementById("enemyDesc").textContent, stats: document.getElementById("enemyStats").children.length }));
      const want = await page.evaluate((t) => window.__rw.S.ENEMIES[t].name, foe.type);
      check(!info.hidden && info.name === want && info.counters > 0 && info.desc.length > 0 && info.stats === 4, tag + ": tapping an enemy opens its details with counters " + JSON.stringify(info));

      // Browse next enemy.
      await page.click("#btnEnemyNext");
      const browsed = await page.evaluate(() => document.getElementById("enemyName").textContent);
      check(browsed !== want && !(await page.evaluate(() => document.getElementById("enemyInfo").hidden)), tag + ": Next browses other enemies");

      // Dismiss with Close.
      await page.click("#btnCloseEnemy");
      check(await page.evaluate(() => document.getElementById("enemyInfo").hidden), tag + ": Close dismisses enemy details");

      // Wave chip opens the enemy guide between waves or during a wave.
      await page.locator("#nextWavePreview .chip").first().click();
      check(!(await page.evaluate(() => document.getElementById("enemyInfo").hidden)), tag + ": wave preview chip opens enemy guide");
      await page.keyboard.press("Escape");
      check(await page.evaluate(() => document.getElementById("enemyInfo").hidden), tag + ": Escape dismisses enemy details");
    }

    // 8. Tower inspector shows damage, hits, kills matching the sim.
    const t0 = await page.evaluate(() => { const t = window.__rw.game.towers[0]; return { pad: t.pad, dmg: t.dmg || 0, hits: t.hits || 0, kills: t.kills || 0, xy: window.__rw.padScreen(t.pad) }; });
    await page.mouse.click(t0.xy[0], t0.xy[1]);
    await page.waitForTimeout(200);
    const shown = await page.evaluate(() => [...document.querySelectorAll("#inspectStats .stat-chip b")].map((b) => b.textContent));
    check(!(await page.evaluate(() => document.getElementById("inspect").hidden)) && t0.hits > 0 && shown[0] === String(t0.dmg) && shown[1] === String(t0.hits) && shown[2] === String(t0.kills), tag + ": inspector shows Damage/Hits/Kills " + JSON.stringify({ shown, t0: [t0.dmg, t0.hits, t0.kills] }));

    // Layout checks
    const layout = await page.evaluate(() => {
      const d = document.documentElement;
      const small = [...document.querySelectorAll("#enemyInfo button, #dockInfo button, .tower-card")].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return [e.id || e.className, Math.round(r.width), Math.round(r.height)]; }).filter((x) => x[1] < 44 || x[2] < 44);
      return { overflow: d.scrollWidth - d.clientWidth, small };
    });
    check(layout.overflow <= 0, tag + ": no horizontal overflow (" + layout.overflow + ")");
    if (w < 900) check(layout.small.length === 0, tag + ": tap targets at least 44px " + JSON.stringify(layout.small));
    check(errors.length === 0, tag + ": no console or page errors " + JSON.stringify(errors));
    await ctx.close();
  }
  await browser.close();
}
server.close();
if (failed) { console.error(failed + " failed, " + passed + " passed"); process.exit(1); }
console.log(passed + " passed");
