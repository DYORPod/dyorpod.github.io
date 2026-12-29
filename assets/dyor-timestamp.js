/* Timestamped episode links for the homepage player.
   Loaded BEFORE dyor-player.js. If the URL has ?ep=...&t=seconds, seed that
   episode's saved position so the existing player opens at that moment, then
   restore the visitor's previous saved position. Normal visits are unchanged
   and this script never writes ?ep= into the address bar.

   "Copy time" copies https://dyorpod.com/?ep=<slug>&t=<seconds> for the
   current moment. The existing Copy link button is left alone. */
(function () {
  var POS_PREFIX = "dyor.player.pos.";
  var CACHE_KEY = "dyor.player.manifest.v1";

  function rawSlug(title, guid, limit) {
    var s = String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (limit && s.length > limit) s = s.slice(0, limit).replace(/-+$/g, "");
    return s || String(guid || "").slice(0, 8);
  }
  function stripTrailingDate(slug) {
    return String(slug || "").replace(/-(january|february|march|april|may|june|july|august|september|october|november|december)-\d{1,2}-\d{4}$/, "");
  }
  function slugify(title, guid) {
    var full = rawSlug(title, guid, 0);
    var short = stripTrailingDate(full) || full;
    if (short.length > 72) short = short.slice(0, 72).replace(/-+$/g, "");
    return short || String(guid || "").slice(0, 8);
  }
  function normalizeSlug(token) {
    return String(token || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }
  function displayTitle(title) {
    var raw = String(title || "");
    var match = raw.match(/^(.*?)\s+[\u002D\u2013\u2014]\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\s*$/i);
    if (!match) return raw;
    var head = match[1].trim();
    return head ? head : raw;
  }

  function readLists() {
    var lists = [];
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.episodes)) lists.push(parsed.episodes);
      }
    } catch (err) { /* ignore */ }
    if (Array.isArray(window.DYOR_EPISODE_FALLBACK)) lists.push(window.DYOR_EPISODE_FALLBACK);
    return lists;
  }

  function indexList(list) {
    var out = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var ep = list[i];
      if (!ep || !ep.guid) continue;
      var guid = String(ep.guid);
      if (seen[guid]) continue;
      seen[guid] = 1;
      out.push({
        guid: guid,
        title: String(ep.title || ""),
        legacySlug: rawSlug(ep.title, guid, 72),
        slug: ""
      });
    }
    var used = {};
    for (var j = 0; j < out.length; j++) {
      var clean = out[j];
      var shortSlug = slugify(clean.title, clean.guid);
      var slug = shortSlug;
      if (used[slug] && clean.legacySlug && clean.legacySlug !== shortSlug && !used[clean.legacySlug]) slug = clean.legacySlug;
      var base = slug;
      var n = 2;
      while (used[slug]) {
        slug = base + "-" + n;
        n += 1;
      }
      used[slug] = 1;
      clean.slug = slug;
    }
    return out;
  }

  function allIndexed() {
    var lists = readLists();
    var merged = [];
    for (var i = 0; i < lists.length; i++) merged = merged.concat(indexList(lists[i]));
    return merged;
  }

  function findByToken(token) {
    if (!token) return null;
    var lists = readLists();
    var key = String(token).trim();
    var lower = key.toLowerCase();
    var norm = normalizeSlug(key);
    for (var L = 0; L < lists.length; L++) {
      var indexed = indexList(lists[L]);
      var i;
      for (i = 0; i < indexed.length; i++) {
        if (indexed[i].guid === key || indexed[i].slug === key || indexed[i].guid.toLowerCase() === lower || indexed[i].slug === lower) return indexed[i];
      }
      var prefix = null;
      for (i = 0; i < indexed.length; i++) {
        var ep = indexed[i];
        if (ep.legacySlug && (ep.legacySlug === norm || ep.legacySlug === lower)) return ep;
        if (norm === ep.slug || norm.indexOf(ep.slug + "-") === 0) {
          if (!prefix || ep.slug.length > prefix.slug.length) prefix = ep;
        }
      }
      if (prefix) return prefix;
    }
    return null;
  }

  function findByTitle(title) {
    var want = String(title || "").trim();
    if (!want) return null;
    var lists = readLists();
    for (var L = 0; L < lists.length; L++) {
      var indexed = indexList(lists[L]);
      for (var i = 0; i < indexed.length; i++) {
        if (displayTitle(indexed[i].title) === want || indexed[i].title === want) return indexed[i];
      }
    }
    return null;
  }

  function parseTime(raw) {
    if (raw == null || raw === "") return null;
    if (!/^\d+(\.\d+)?$/.test(String(raw).trim())) return null;
    var n = Number(raw);
    if (!isFinite(n) || n < 0) return null;
    return Math.floor(n);
  }

  function seedFromUrl() {
    var params;
    try { params = new URLSearchParams(window.location.search); } catch (err) { return; }
    var epToken = (params.get("ep") || "").trim();
    var t = parseTime(params.get("t"));
    if (!epToken || t == null) return;
    var ep = findByToken(epToken);
    if (!ep) return;
    var key = POS_PREFIX + ep.guid;
    var prev = null;
    var had = false;
    try {
      prev = localStorage.getItem(key);
      had = prev != null;
      localStorage.setItem(key, String(t));
    } catch (err) { return; }
    window.__dyorTimestampSeed = { key: key, prev: prev, had: had, played: false };
    var audioSeed = document.getElementById("dyor-audio");
    if (audioSeed) audioSeed.addEventListener("play", function () {
      if (window.__dyorTimestampSeed) window.__dyorTimestampSeed.played = true;
    });

    var restored = false;
    function restore() {
      if (restored) return;
      restored = true;
      try {
        if (!had) localStorage.removeItem(key);
        else localStorage.setItem(key, prev);
      } catch (err) { /* ignore */ }
    }

    var tries = 0;
    function tick() {
      tries += 1;
      var seek = document.querySelector("[data-dyor-player] [data-seek]");
      var title = document.querySelector("[data-dyor-player] [data-title]");
      var shown = seek ? Number(seek.value || 0) : -1;
      var titleOk = true;
      if (title && ep.title) {
        var shownTitle = (title.textContent || "").trim();
        titleOk = shownTitle === displayTitle(ep.title) || shownTitle === ep.title;
      }
      if ((titleOk && Math.abs(shown - t) <= 1) || tries > 40) {
        restore();
        return;
      }
      setTimeout(tick, 100);
    }
    setTimeout(tick, 0);
    var played = false;
    var audio = document.getElementById("dyor-audio");
    if (audio) audio.addEventListener("play", function () { played = true; });
    function restoreIfUnplayed() {
      if (played) return;
      try {
        if (!had) localStorage.removeItem(key);
        else localStorage.setItem(key, prev);
      } catch (err) { /* ignore */ }
    }
    window.addEventListener("pagehide", function () {
      restore();
      setTimeout(restoreIfUnplayed, 0);
    });
  }

  function parseClock(text) {
    var parts = String(text || "").trim().split(":");
    if (parts.length < 2 || parts.length > 3) return 0;
    var nums = parts.map(function (p) { return parseInt(p, 10); });
    if (nums.some(function (n) { return isNaN(n); })) return 0;
    if (nums.length === 3) return nums[0] * 3600 + nums[1] * 60 + nums[2];
    return nums[0] * 60 + nums[1];
  }

  function currentSeconds() {
    var audio = document.getElementById("dyor-audio");
    var seek = document.querySelector("[data-dyor-player] [data-seek]");
    if (audio && audio.getAttribute("src") && audio.readyState >= 1 && isFinite(audio.currentTime)) {
      return Math.floor(audio.currentTime || 0);
    }
    if (seek && seek.value) return Math.floor(Number(seek.value) || 0);
    var cur = document.querySelector("[data-dyor-player] [data-cur]");
    return cur ? parseClock(cur.textContent) : 0;
  }

  function currentSlug() {
    var params;
    try { params = new URLSearchParams(window.location.search); } catch (err) { params = null; }
    var titleEl = document.querySelector("[data-dyor-player] [data-title]");
    var byTitle = findByTitle(titleEl ? titleEl.textContent : "");
    if (byTitle) return byTitle.slug;
    var active = document.querySelector("[data-episode].is-active");
    if (active) {
      var guid = active.getAttribute("data-episode");
      var lists = readLists();
      for (var L = 0; L < lists.length; L++) {
        var indexed = indexList(lists[L]);
        for (var i = 0; i < indexed.length; i++) if (indexed[i].guid === guid) return indexed[i].slug;
      }
    }
    if (params && params.get("ep")) {
      var found = findByToken(params.get("ep"));
      if (found) return found.slug;
    }
    return "";
  }

  function fallbackCopy(url) {
    var area = document.createElement("textarea");
    area.value = url;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); } catch (err) { /* ignore */ }
    document.body.removeChild(area);
  }

  function addCopyTime() {
    var actions = document.querySelector("[data-dyor-player] .dyor-player-actions");
    var copy = actions && actions.querySelector("[data-copy]");
    if (!actions || !copy || actions.querySelector("[data-copy-time]")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dyor-copy";
    btn.setAttribute("data-copy-time", "");
    btn.setAttribute("aria-label", "Copy link to this moment");
    btn.textContent = "Copy time";
    copy.insertAdjacentElement("afterend", btn);
    actions.style.gridTemplateColumns = "minmax(0, 1fr) auto auto";
    var timer = 0;
    btn.addEventListener("click", function () {
      var slug = currentSlug();
      if (!slug) return;
      var seconds = currentSeconds();
      var url = "https://dyorpod.com/?ep=" + encodeURIComponent(slug) + "&t=" + seconds;
      function done() {
        btn.textContent = "Copied";
        btn.setAttribute("aria-label", "Timestamped episode link copied");
        clearTimeout(timer);
        timer = setTimeout(function () {
          btn.textContent = "Copy time";
          btn.setAttribute("aria-label", "Copy link to this moment");
        }, 1600);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(function () { fallbackCopy(url); done(); });
      } else {
        fallbackCopy(url);
        done();
      }
    });
  }

  seedFromUrl();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addCopyTime);
  else addCopyTime();
})();
