/* Homepage arcade + player layout checks for Chromium and WebKit.
   Run: node tests/arcade-layout.playwright.mjs */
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
    throw new Error("Playwright is required. Install it with: npm install playwright");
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
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8"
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

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
}

async function expandGame(page, index) {
  const play = page.locator("[data-arcade-play]").nth(index);
  await play.scrollIntoViewIfNeeded();
  await play.click();
  await page.waitForSelector("body.arcade-expanded .dyor-arcade-frame:not([hidden])", { timeout: 10000 });
  await page.waitForTimeout(700);
}

async function runBrowser(name, launcher, base) {
  const browser = await launcher.launch({ headless: true });
  try {
    for (const width of [375, 390, 1280]) {
      const height = width >= 1280 ? 800 : 844;
      const page = await browser.newPage({ viewport: { width, height }, ignoreHTTPSErrors: true });
      await page.goto(base + "/", { waitUntil: "networkidle" });
      await page.waitForSelector("[data-dyor-player] [data-title]");
      await page.waitForSelector("#dyor-arcade[data-ready] [data-arcade-play]", { timeout: 10000 });
      const search = await page.evaluate(() => window.location.search);
      assert(search === "", name + " " + width + " homepage keeps window.location.search empty (got " + JSON.stringify(search) + ")");
      assert(!(await overflow(page)), name + " " + width + " homepage has no horizontal overflow");

      const listen = await page.locator(".lineup .listen, .lineup [data-listen-show]").count();
      assert(listen === 0, name + " " + width + " Shows grid has no Listen buttons");

      await expandGame(page, 0);
      const playerVisible = await page.locator("[data-dyor-player]").isVisible();
      assert(playerVisible, name + " " + width + " expanded Stay Bullish keeps the hero player visible");
      assert(!(await overflow(page)), name + " " + width + " expanded Stay Bullish has no horizontal overflow");

      const sb = page.frameLocator('.dyor-arcade-frame[data-game="stay-bullish"]');
      await sb.locator(".screen.title h1").waitFor({ timeout: 8000 });
      const sbTitle = await sb.locator(".screen.title h1").innerText();
      assert(/Stay\s+Bullish/.test(sbTitle.replace(/\s+/g, " ")), name + " " + width + " Stay Bullish title is visible");

      await page.locator("[data-dyor-player]").scrollIntoViewIfNeeded();
      const playerBox = await page.locator("[data-dyor-player]").boundingBox();
      assert(playerBox && playerBox.height > 40, name + " " + width + " can scroll up to the hero player while Stay Bullish is expanded");

      await page.locator(".dyor-arcade-close").click();
      await page.waitForTimeout(300);

      await expandGame(page, 1);
      assert(await page.locator("[data-dyor-player]").isVisible(), name + " " + width + " expanded Rocket Watch keeps the hero player visible");
      assert(!(await overflow(page)), name + " " + width + " expanded Rocket Watch has no horizontal overflow");
      const rw = page.frameLocator('.dyor-arcade-frame[data-game="rocket-watch"]');
      await rw.locator("#btnBoards").waitFor({ timeout: 8000 });
      const boards = await rw.locator("#btnBoards").boundingBox();
      const save = await rw.locator("#btnSaveCode").boundingBox();
      const frame = await page.locator('.dyor-arcade-frame[data-game="rocket-watch"]').boundingBox();
      assert(boards && save && boards.height >= 40 && save.height >= 40, name + " " + width + " Rocket Watch Leaderboard and Save Code stay tappable");
      if (frame && boards && save) {
        const clipped = boards.x < frame.x - 1 || save.x + save.width > frame.x + frame.width + 1 || boards.y + boards.height > frame.y + frame.height + 1;
        assert(!clipped, name + " " + width + " Rocket Watch Leaderboard / Save Code are not clipped");
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

const owned = process.env.BASE_URL ? null : await startStaticServer();
const base = (process.env.BASE_URL || owned.base).replace(/\/$/, "");

try {
  await runBrowser("Chromium", chromium, base);
  await runBrowser("WebKit", webkit, base);
} finally {
  if (owned) owned.server.close();
}

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
