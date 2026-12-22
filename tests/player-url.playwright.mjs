/* Homepage player URL checks.
   Run: node tests/player-url.playwright.mjs
   Optional: BASE_URL=https://dyorpod.com node tests/player-url.playwright.mjs
   Requires the playwright package and a Chromium browser. */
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
  const candidates = ["playwright", "playwright-core"];
  for (const name of candidates) {
    try { return require(name); } catch (err) { /* try the next install location */ }
  }
  throw new Error("Playwright is required. Install it with: npm install playwright");
}

const { chromium } = loadPlaywright();
const root = fileURLToPath(new URL("..", import.meta.url));
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8"
};

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) {
    passed += 1;
    return;
  }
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
      const { port } = server.address();
      resolve({ server, base: "https://127.0.0.1:" + port });
    });
  });
}

async function waitForPlayer(page) {
  await page.waitForFunction(() => {
    const show = document.querySelector("[data-dyor-player] [data-show]");
    const browse = document.querySelector("[data-browse]");
    return show && show.textContent && show.textContent !== "DYOR Audio Player" && browse && /Browse episodes \(\d+\)/.test(browse.textContent || "");
  }, { timeout: 15000 });
}

function watchFeed(page) {
  return page.waitForResponse((res) => /anchor\.fm\/s\/f1cdac20\/podcast\/rss/.test(res.url()), { timeout: 10000 }).catch(() => {});
}

async function settlePlayer(page, feedDone) {
  await waitForPlayer(page);
  await feedDone;
  await page.waitForTimeout(400);
}

async function copiedLink(page) {
  await page.locator("[data-dyor-player] [data-copy]").click();
  await page.waitForFunction(() => Array.isArray(window.__copiedLinks) && window.__copiedLinks.length > 0, { timeout: 5000 });
  return page.evaluate(() => window.__copiedLinks[window.__copiedLinks.length - 1]);
}

const owned = process.env.BASE_URL ? null : await startStaticServer();
const base = (process.env.BASE_URL || owned.base).replace(/\/$/, "");
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined
});

try {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.addInitScript(() => {
    window.__copiedLinks = [];
    const clip = navigator.clipboard;
    if (!clip || !clip.writeText) return;
    const original = clip.writeText.bind(clip);
    clip.writeText = async (text) => {
      window.__copiedLinks.push(String(text));
      try { return await original(text); } catch (err) { return undefined; }
    };
  });
  const page = await context.newPage();

  let feedDone = watchFeed(page);
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await settlePlayer(page, feedDone);
  const homeSearch = await page.evaluate(() => window.location.search);
  const homeTitle = await page.locator("[data-dyor-player] [data-title]").innerText();
  assert(homeSearch === "", "loading https://dyorpod.com/ leaves window.location.search empty (got " + JSON.stringify(homeSearch) + ")");
  assert(/Ep\.\s*24/.test(homeTitle), "homepage still loads the latest Sunday episode (got " + homeTitle + ")");

  await page.locator("[data-browse]").click();
  await page.locator("[data-episode]").nth(1).click();
  await page.waitForTimeout(300);
  const afterBrowse = await page.evaluate(() => window.location.search);
  assert(afterBrowse === "", "browsing or playing another episode does not append ?ep= (got " + JSON.stringify(afterBrowse) + ")");

  feedDone = watchFeed(page);
  await page.goto(base + "/?ep=dyor-sunday-ep-24", { waitUntil: "domcontentloaded" });
  await settlePlayer(page, feedDone);
  const deepTitle = await page.locator("[data-dyor-player] [data-title]").innerText();
  const deepSearch = await page.evaluate(() => window.location.search);
  assert(/Ep\.\s*24/.test(deepTitle), "/?ep=dyor-sunday-ep-24 loads Ep. 24 (got " + deepTitle + ")");
  assert(deepSearch === "?ep=dyor-sunday-ep-24", "shared episode link keeps its ?ep= query (got " + JSON.stringify(deepSearch) + ")");
  const share = await copiedLink(page);
  assert(share === "https://dyorpod.com/?ep=dyor-sunday-ep-24", "Copy link produces the clean ?ep= URL (got " + share + ")");

  feedDone = watchFeed(page);
  await page.goto(base + "/?ep=dyor-sunday-ep-24-december-20-2026", { waitUntil: "domcontentloaded" });
  await settlePlayer(page, feedDone);
  const legacyTitle = await page.locator("[data-dyor-player] [data-title]").innerText();
  assert(/Ep\.\s*24/.test(legacyTitle), "older full-title slug still loads Ep. 24 (got " + legacyTitle + ")");
  const legacyShare = await copiedLink(page);
  assert(legacyShare === "https://dyorpod.com/?ep=dyor-sunday-ep-24", "Copy link from a legacy slug still uses the short ?ep= URL (got " + legacyShare + ")");

  await context.close();
} finally {
  await browser.close();
  if (owned) owned.server.close();
}

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
