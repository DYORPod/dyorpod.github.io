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
    const viewports = [
      { width: 375, height: 667 },
      { width: 375, height: 844 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 }
    ];
    for (const viewport of viewports) {
      const width = viewport.width;
      const height = viewport.height;
      const page = await browser.newPage({ viewport: { width, height }, ignoreHTTPSErrors: true });
      await page.goto(base + "/", { waitUntil: "networkidle" });
      await page.waitForSelector("[data-dyor-player] [data-title]");
      await page.waitForSelector("#dyor-arcade[data-ready] [data-arcade-play]", { timeout: 10000 });
      const search = await page.evaluate(() => window.location.search);
      assert(search === "", name + " " + width + " homepage keeps window.location.search empty (got " + JSON.stringify(search) + ")");
      assert(!(await overflow(page)), name + " " + width + " homepage has no horizontal overflow");

      const listen = await page.locator(".lineup .listen, .lineup [data-listen-show]").count();
      assert(listen === 0, name + " " + width + " Shows grid has no Listen buttons");

      const hero = await page.evaluate(() => {
        const sub = document.querySelector("[data-sub]");
        const pillars = document.querySelectorAll(".hero-pillars");
        const lineup = document.querySelector(".hero .cta .btn");
        const follow = document.querySelector(".hero .cta .xfollow");
        const subBox = sub ? sub.getBoundingClientRect() : null;
        const lineupBox = lineup ? lineup.getBoundingClientRect() : null;
        const followBox = follow ? follow.getBoundingClientRect() : null;
        return {
          sub: sub ? sub.textContent : "",
          subNowrap: sub ? getComputedStyle(sub).whiteSpace : "",
          subFits: sub ? sub.scrollWidth <= sub.clientWidth + 1 : false,
          subOneLine: subBox ? subBox.height < 22 : false,
          pillarsRemoved: pillars.length === 0,
          ctaWidthDelta: lineupBox && followBox ? Math.abs(lineupBox.width - followBox.width) : 99,
          ctaStacked: lineupBox && followBox ? followBox.top >= lineupBox.bottom - 1 : false,
          ctaSideBySide: lineupBox && followBox ? Math.abs(lineupBox.top - followBox.top) <= 2 : false
        };
      });
      assert(/^[A-Z][a-z]{2} \d{1,2}, \d{4} · /.test(hero.sub), name + " " + width + " hero player uses a short month date (got " + hero.sub + ")");
      assert(hero.pillarsRemoved, name + " " + width + "x" + height + " hero pillars row is removed");
      if (width <= 390) {
        assert(hero.subNowrap === "nowrap" && hero.subFits && hero.subOneLine, name + " " + width + "x" + height + " hero date and duration stay on one line");
        assert(hero.ctaStacked && hero.ctaWidthDelta <= 1, name + " " + width + "x" + height + " stacked hero CTAs match width");
      }

      const touch = await page.evaluate(() => {
        const pick = (sel) => {
          const el = document.querySelector(sel);
          return el ? getComputedStyle(el).touchAction : "";
        };
        // The mini-player is detached from the DOM until playback starts and the hero
        // player scrolls away, so on a fresh load check the .dyor-mini rules in the
        // stylesheets (the page CSP blocks fetching the markup) instead of failing
        // with "missing".
        const mini = document.querySelector(".dyor-mini");
        const miniRules = [];
        if (!mini) {
          const walk = (rules) => {
            for (const rule of rules) {
              if (rule.cssRules && !rule.selectorText) walk(rule.cssRules);
              if (rule.selectorText && rule.selectorText.split(",").some((x) => x.trim() === ".dyor-mini")) miniRules.push(rule.style);
            }
          };
          for (const sheet of document.styleSheets) {
            try { walk(sheet.cssRules); } catch (err) { /* cross-origin sheet */ }
          }
        }
        const miniFilterValue = mini
          ? getComputedStyle(mini).backdropFilter || getComputedStyle(mini).webkitBackdropFilter || "none"
          : miniRules.length
            ? (miniRules.map((st) => st.backdropFilter || st.webkitBackdropFilter || "").filter((v) => v && v !== "none")[0] || "none")
            : "missing";
        const seek = document.querySelector("[data-seek]");
        const list = document.querySelector("[data-eplist]");
        return {
          nav: pick("nav a"),
          cta: pick(".hero .cta .btn"),
          play: pick("[data-play]"),
          arcadePlay: pick("[data-arcade-play]"),
          footer: pick("footer .flinks a"),
          seek: seek ? getComputedStyle(seek).touchAction : "",
          miniFilter: miniFilterValue,
          listOverflow: list ? getComputedStyle(list).overflowY : "",
          listMax: list ? getComputedStyle(list).maxHeight : ""
        };
      });
      assert(touch.nav === "manipulation", name + " " + width + "x" + height + " nav links use touch-action manipulation (got " + touch.nav + ")");
      assert(touch.cta === "manipulation", name + " " + width + "x" + height + " hero CTA uses touch-action manipulation (got " + touch.cta + ")");
      assert(touch.play === "manipulation", name + " " + width + "x" + height + " player buttons use touch-action manipulation (got " + touch.play + ")");
      assert(touch.arcadePlay === "manipulation", name + " " + width + "x" + height + " Arcade Play uses touch-action manipulation (got " + touch.arcadePlay + ")");
      assert(touch.footer === "manipulation", name + " " + width + "x" + height + " footer links use touch-action manipulation (got " + touch.footer + ")");
      assert(touch.seek === "pan-x", name + " " + width + "x" + height + " seek slider uses touch-action pan-x (got " + touch.seek + ")");
      assert(!touch.miniFilter || touch.miniFilter === "none", name + " " + width + "x" + height + " mini-player has no backdrop-filter (got " + touch.miniFilter + ")");
      if (width <= 390) {
        assert(touch.listOverflow === "visible" || touch.listMax === "none", name + " " + width + "x" + height + " mobile episode list does not trap page scroll");
      }
      if (width >= 1280) {
        assert(hero.ctaSideBySide, name + " " + width + " desktop hero CTAs stay side by side");
      }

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
      assert(boards && save && boards.height >= 40 && save.height >= 40, name + " " + width + "x" + height + " Rocket Watch Leaderboard and Save Code stay tappable");
      if (frame && boards && save) {
        const clipped = boards.x < frame.x - 1 || save.x + save.width > frame.x + frame.width + 1 || boards.y + boards.height > frame.y + frame.height + 1 || save.y + save.height > frame.y + frame.height + 1;
        assert(!clipped, name + " " + width + "x" + height + " Rocket Watch Leaderboard / Save Code are not clipped");
      }
      if (width <= 390) {
        const beforeScroll = await page.evaluate(() => window.scrollY);
        await page.evaluate(() => {
          window.postMessage({ source: "dyor-arcade", type: "scroll", dy: 48 }, location.origin);
        });
        await page.waitForTimeout(50);
        const afterScroll = await page.evaluate(() => window.scrollY);
        const maxScroll = await page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
        assert(beforeScroll >= maxScroll - 1 || afterScroll > beforeScroll, name + " " + width + "x" + height + " homepage accepts arcade scroll messages");
        const frameHasBridge = await page.frames().some((f) => f.url().includes("rocket-watch") && f.url().includes("embed=1"));
        assert(frameHasBridge, name + " " + width + "x" + height + " expanded Rocket Watch iframe is mounted");
        const bridge = await rw.locator("script[src*='embed-scroll.js']").count();
        assert(bridge === 1, name + " " + width + "x" + height + " Rocket Watch embed loads the parent scroll bridge");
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
