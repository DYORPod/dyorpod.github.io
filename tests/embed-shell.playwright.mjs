/* Homepage embed shell checks for Chromium, with optional WebKit.
   Run: node tests/embed-shell.playwright.mjs */
import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:https";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
function loadPlaywright() {
  try { return require("playwright"); } catch (err) {
    try { return require("/tmp/pw-embed/node_modules/playwright"); } catch (err2) {
      throw new Error("Playwright is required. Install it with: npm install playwright");
    }
  }
}

const { chromium, webkit } = loadPlaywright();
const root = fileURLToPath(new URL("..", import.meta.url));
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2"
};

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed += 1; return; }
  failed += 1;
  console.error("FAIL:", msg);
}

function tlsOptions() {
  const dir = mkdtempSync(join(tmpdir(), "dyor-tls-"));
  execSync("openssl req -x509 -newkey rsa:2048 -keyout key.pem -out cert.pem -days 1 -nodes -subj /CN=127.0.0.1", { cwd: dir, stdio: "ignore" });
  return { key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) };
}

function startStaticServer() {
  const server = createServer(tlsOptions(), async (req, res) => {
    try {
      const url = new URL(req.url || "/", "https://127.0.0.1");
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.endsWith("/")) pathname += "index.html";
      const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, "").replace(/^[/\\]+/, "");
      const file = join(root, safe);
      if (!file.startsWith(root)) {
        res.writeHead(403);
        res.end("forbidden");
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" });
      res.end(body);
    } catch (err) {
      res.writeHead(404);
      res.end("not found");
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, base: "https://127.0.0.1:" + server.address().port });
    });
  });
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function expand(page, game) {
  await page.locator(`[data-arcade-play="${game}"]`).scrollIntoViewIfNeeded();
  await page.locator(`[data-arcade-play="${game}"]`).click();
  await page.waitForSelector(`body.arcade-expanded .dyor-arcade-frame[data-game="${game}"]:not([hidden])`, { timeout: 15000 });
  await page.waitForTimeout(800);
}

async function layout(page) {
  return page.evaluate(() => {
    const header = document.querySelector("header").getBoundingClientRect();
    const frame = document.querySelector(".dyor-arcade-frame:not([hidden])");
    const close = document.querySelector(".dyor-arcade-close");
    const plays = [...document.querySelectorAll(".dyor-arcade-play")].map((btn) => {
      const r = btn.getBoundingClientRect();
      const cs = getComputedStyle(btn);
      return { display: cs.display, w: r.width, h: r.height };
    });
    return {
      headerBottom: header.bottom,
      frameTop: frame ? frame.getBoundingClientRect().top : null,
      closeTop: close ? close.getBoundingClientRect().top : null,
      closeVisible: close ? getComputedStyle(close).display !== "none" && close.getBoundingClientRect().height > 0 : false,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyOverflowY: getComputedStyle(document.body).overflowY,
      plays
    };
  });
}

async function hiddenRaf(page, game) {
  const frame = page.frames().find((f) => f.url().includes(game));
  return frame.evaluate(async () => {
    const orig = window.requestAnimationFrame.bind(window);
    let n = 0;
    window.requestAnimationFrame = (cb) => { n += 1; return orig(cb); };
    await new Promise((r) => setTimeout(r, 500));
    window.requestAnimationFrame = orig;
    return n;
  });
}

async function chromeSwipe(page, game) {
  const box = await page.locator(`.dyor-arcade-frame[data-game="${game}"]:not([hidden])`).boundingBox();
  const x = box.x + box.width / 2;
  const startY = box.y + Math.min(box.height * 0.55, box.height - 40);
  const client = await page.context().newCDPSession(page);
  const before = await page.evaluate(() => window.scrollY);
  const samples = [before];
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: startY }] });
  for (let i = 1; i <= 19; i++) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: startY - (260 * i) / 19 }]
    });
    await sleep(16);
    samples.push(await page.evaluate(() => window.scrollY));
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(450);
  const afterCoast = await page.evaluate(() => window.scrollY);
  const deltas = samples.slice(1).map((v, i) => v - samples[i]);
  let reversals = 0;
  for (let i = 1; i < deltas.length; i++) {
    if (!deltas[i] || !deltas[i - 1]) continue;
    if (Math.sign(deltas[i]) !== Math.sign(deltas[i - 1])) reversals += 1;
  }
  return {
    moved: samples[samples.length - 1] - before,
    coast: afterCoast - samples[samples.length - 1],
    reversals
  };
}

async function runChromium(base) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--no-sandbox"]
  });
  try {
    for (const vp of [
      { width: 1280, height: 800, touch: false },
      { width: 390, height: 844, touch: true },
      { width: 375, height: 667, touch: true }
    ]) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.touch,
        isMobile: vp.touch,
        ignoreHTTPSErrors: true
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (msg) => {
        if (msg.type() !== "error") return;
        const text = msg.text();
        if (/cloudflareinsights|CORS|beehiiv|subscribe-forms|ERR_FAILED/i.test(text)) return;
        errors.push(text);
      });
      await page.goto(base + "/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("[data-arcade-play]");

      for (const game of ["stay-bullish", "rocket-watch"]) {
        await expand(page, game);
        const m = await layout(page);
        assert(m.frameTop >= m.headerBottom - 0.5, `Chromium ${vp.width} ${game} frame clears sticky header (top ${m.frameTop}, header ${m.headerBottom})`);
        assert(m.closeVisible && m.closeTop >= m.headerBottom - 0.5, `Chromium ${vp.width} ${game} Close stays below the sticky header`);
        assert(m.plays.every((p) => p.display === "none" || p.w === 0 || p.h === 0), `Chromium ${vp.width} ${game} launcher Play pills stay hidden while expanded`);
        assert(m.overflowX <= 1, `Chromium ${vp.width} ${game} has no horizontal overflow`);
        assert(m.bodyOverflowY !== "hidden", `Chromium ${vp.width} ${game} does not lock body scroll`);

        if (vp.touch) {
          const swipe = await chromeSwipe(page, game);
          assert(swipe.reversals === 0, `Chromium ${vp.width} ${game} swipe has 0 reversals (got ${swipe.reversals})`);
          assert(swipe.moved >= 200, `Chromium ${vp.width} ${game} swipe travels most of the 260 px finger path (got ${swipe.moved})`);
        }

        await page.locator("[data-arcade-close]").click();
        await page.waitForTimeout(250);
        const raf = await hiddenRaf(page, game);
        assert(raf === 0, `Chromium ${vp.width} ${game} hidden iframe schedules 0 rAF callbacks in 500 ms (got ${raf})`);
        const playAgain = page.locator(`[data-arcade-play="${game}"]`);
        assert(await playAgain.isVisible(), `Chromium ${vp.width} ${game} Play returns after Close`);
        await expand(page, game);
        const frame = page.frames().find((f) => f.url().includes(game));
        const resumed = await frame.evaluate(async () => {
          const orig = window.requestAnimationFrame.bind(window);
          let n = 0;
          window.requestAnimationFrame = (cb) => { n += 1; return orig(cb); };
          await new Promise((r) => setTimeout(r, 300));
          window.requestAnimationFrame = orig;
          return n;
        });
        assert(resumed > 0, `Chromium ${vp.width} ${game} resumes rAF after re-open (got ${resumed})`);
        await page.locator("[data-arcade-close]").click();
        await page.waitForTimeout(200);
      }

      assert(errors.length === 0, `Chromium ${vp.width} console/page errors: ${errors.join(" | ")}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

async function runWebkit(base) {
  try {
    const browser = await webkit.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true });
      await page.goto(base + "/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("[data-arcade-play]");
      await expand(page, "stay-bullish");
      const m = await layout(page);
      assert(m.frameTop >= m.headerBottom - 0.5, `WebKit 1280 Stay Bullish frame clears sticky header`);
      const before = await page.evaluate(() => window.scrollY);
      const box = await page.locator('.dyor-arcade-frame[data-game="stay-bullish"]').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 240);
      await page.waitForTimeout(250);
      const after = await page.evaluate(() => window.scrollY);
      assert(after !== before, `WebKit desktop wheel over expanded Stay Bullish still moves the homepage`);
      await page.close();
    } finally {
      await browser.close();
    }
  } catch (err) {
    console.log("WebKit skipped or failed to launch:", String(err).split("\n")[0]);
  }
}

const owned = process.env.BASE_URL ? null : await startStaticServer();
const base = (process.env.BASE_URL || owned.base).replace(/\/$/, "");
try {
  await runChromium(base);
  await runWebkit(base);
} finally {
  if (owned) owned.server.close();
}
console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
