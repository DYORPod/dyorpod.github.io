/* DYOR multi-show audio player.
   One shared <audio> engine, public Anchor RSS manifest keyed by guid,
   local artwork only, and browser-only resume. No cookies, no tracking. */
(function () {
  "use strict";

  var root = document.querySelector("[data-dyor-player]");
  if (!root) return;

  var FEED = "https://anchor.fm/s/f1cdac20/podcast/rss";
  var showLock = String(root.getAttribute("data-player-show") || "").trim();
  var AUDIO_HOST = "d3ctxlq1ktw2nl.cloudfront.net";
  var CACHE_KEY = "dyor.player.manifest.v1";
  var LAST_KEY = "dyor.player.last";
  var RATE_KEY = "dyor.player.rate";
  var POS_PREFIX = "dyor.player.pos.";
  var HANDOFF_KEY = "dyor.player.handoff.v1";
  var HANDOFF_MAX_AGE_MS = 15000;
  var RATES = [1, 1.25, 1.5, 2];
  var MONTHS = {
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
    july: 6, august: 7, september: 8, october: 9, november: 10, december: 11
  };
  var SHOWS = {
    sunday: { id: "sunday", name: "DYOR Sunday", short: "DYOR Sunday", art: "/assets/sunday.png", alt: "DYOR Sunday logo" },
    watts: { id: "watts", name: "DYOR Watts Next", short: "Watts Next", art: "/assets/ai-energy.png", alt: "DYOR Watts Next logo" },
    wwfc: { id: "wwfc", name: "Will Work for Crypto", short: "Will Work for Crypto", art: "/assets/dyor-logo-tm.webp", alt: "DYOR logo" },
    deep: { id: "deep", name: "DYOR Deep Dive", short: "Deep Dive", art: "/assets/dyor-logo-tm.webp", alt: "DYOR logo" },
    classic: { id: "classic", name: "Classic DYOR", short: "Classic", art: "/assets/dyor-logo-tm.webp", alt: "DYOR logo" }
  };
  var FILTERS = [
    { id: "all", label: "All" },
    { id: "sunday", label: "DYOR Sunday" },
    { id: "watts", label: "Watts Next" },
    { id: "wwfc", label: "Will Work for Crypto" },
    { id: "deep", label: "Deep Dive" },
    { id: "classic", label: "Classic" }
  ];

  var audio = root.querySelector("audio") || document.getElementById("dyor-audio");
  if (!audio) {
    audio = document.createElement("audio");
    audio.id = "dyor-audio";
    root.appendChild(audio);
  }
  audio.setAttribute("playsinline", "");
  audio.setAttribute("preload", "none");
  audio.setAttribute("referrerpolicy", "no-referrer");
  audio.hidden = true;

  var mini = document.querySelector("[data-dyor-mini]");
  var allEpisodes = [];
  var allByGuid = {};
  var allBySlug = {};
  var episodes = [];
  var byGuid = {};
  var bySlug = {};
  var current = null;
  var filter = "all";
  var query = "";
  var rateIndex = 0;
  var started = false;
  var seeking = false;
  var saveTimer = 0;
  var handoffTimer = 0;
  var copyTimer = 0;
  var heroVisible = true;
  var drawerOpen = false;
  var pendingSrc = "";
  var pendingSeek = null;
  var loadedGuid = "";
  var switching = false;
  var loadSeq = 0;
  var resumeNeeded = false;
  var handoffConsumed = false;
  var pendingMetadataHandler = null;
  var miniResizeObserver = null;
  var lastMiniHeight = -1;
  var lastMiniVisible = false;
  var carryOnOutsideLock = false;

  function $(sel, scope) { return (scope || root).querySelector(sel); }
  function $all(sel, scope) { return Array.prototype.slice.call((scope || root).querySelectorAll(sel)); }

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (err) { return null; }
  }
  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (err) { /* private mode */ }
  }
  function sessionGet(key) {
    try { return window.sessionStorage.getItem(key); } catch (err) { return null; }
  }
  function sessionSet(key, value) {
    try { window.sessionStorage.setItem(key, value); } catch (err) { /* private mode */ }
  }
  function sessionRemove(key) {
    try { window.sessionStorage.removeItem(key); } catch (err) { /* ignore */ }
  }

  function child(item, local) {
    var nodes = item.children;
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].localName === local) return nodes[i];
    }
    return null;
  }
  function text(item, local) {
    var node = child(item, local);
    return node ? node.textContent.replace(/\s+/g, " ").trim() : "";
  }

  function classify(title) {
    var t = String(title || "").toLowerCase();
    if (t.indexOf("dyor sunday") === 0) return "sunday";
    if (t.indexOf("watts next") !== -1) return "watts";
    if (t.indexOf("will work for crypto") !== -1) return "wwfc";
    if (t.indexOf("deep dive") !== -1) return "deep";
    return "classic";
  }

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

  function durationSeconds(raw) {
    if (raw == null || raw === "") return 0;
    if (typeof raw === "number" && isFinite(raw)) return Math.max(0, Math.round(raw));
    var str = String(raw).trim();
    if (/^\d+(\.\d+)?$/.test(str)) return Math.max(0, Math.round(parseFloat(str)));
    var parts = str.split(":");
    var nums = [];
    for (var i = 0; i < parts.length; i++) {
      var n = parseInt(parts[i], 10);
      if (isNaN(n)) return 0;
      nums.push(n);
    }
    if (nums.length === 3) return nums[0] * 3600 + nums[1] * 60 + nums[2];
    if (nums.length === 2) return nums[0] * 60 + nums[1];
    if (nums.length === 1) return nums[0];
    return 0;
  }

  function formatTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    var mm = h ? String(m).padStart(2, "0") : String(m);
    var ss = String(s).padStart(2, "0");
    return h ? h + ":" + mm + ":" + ss : mm + ":" + ss;
  }

  function shortDate(date) {
    return String(date || "").replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/, function (month) {
      return month.slice(0, 3);
    });
  }

  function airDate(title, pub) {
    var match = String(title || "").match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})\b/);
    if (match) return match[1] + " " + String(Number(match[2])) + ", " + match[3];
    var parsed = Date.parse(pub);
    if (isNaN(parsed)) return "";
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        month: "long",
        day: "numeric",
        year: "numeric"
      }).format(new Date(parsed));
    } catch (err) {
      return "";
    }
  }

  function airTimestamp(dateStr, pubStr) {
    var match = String(dateStr || "").match(/^\s*(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})\s*$/i);
    if (match) {
      var monthIdx = MONTHS[match[1].toLowerCase()];
      var day = parseInt(match[2], 10);
      var year = parseInt(match[3], 10);
      if (monthIdx != null && isFinite(day) && isFinite(year)) {
        return Date.UTC(year, monthIdx, day, 12, 0, 0);
      }
    }
    var pubTs = Date.parse(pubStr || "");
    if (!isNaN(pubTs)) return pubTs;
    var dateTs = Date.parse(dateStr || "");
    return isNaN(dateTs) ? 0 : dateTs;
  }

  function cloudfrontAudio(url) {
    try {
      var parsed = new URL(url);
      if (parsed.protocol !== "https:") return "";
      if (parsed.username || parsed.password) return "";
      if (parsed.hostname !== AUDIO_HOST) return "";
      var path = parsed.pathname.toLowerCase();
      if (!path.endsWith(".mp3") && !path.endsWith(".m4a")) return "";
      return parsed.href;
    } catch (err) {
      return "";
    }
  }

  function audioUrl(enclosureUrl) {
    if (!enclosureUrl || enclosureUrl.indexOf("https://") !== 0) return "";
    var marker = "/https%3A";
    var idx = enclosureUrl.indexOf(marker);
    if (idx !== -1) {
      try {
        var embedded = cloudfrontAudio(decodeURIComponent(enclosureUrl.slice(idx + 1)));
        if (embedded) return embedded;
      } catch (err) { /* try the Anchor play URL */ }
    }
    if (enclosureUrl.indexOf("https://anchor.fm/s/f1cdac20/podcast/play/") === 0) {
      try {
        var play = new URL(enclosureUrl);
        if (play.protocol === "https:" && play.hostname === "anchor.fm" && !play.username) return play.href;
      } catch (err2) {
        return "";
      }
    }
    return "";
  }

  function showInfo(id) {
    return SHOWS[id] || SHOWS.classic;
  }

  function displayTitle(title) {
    var match = String(title || "").match(/^(.*?)\s+[\u002D\u2013\u2014]\s+\S.*$/);
    if (!match) return title;
    var head = match[1].trim();
    return head ? head : title;
  }

  function buildIndex(list) {
    var out = [];
    var guidMap = {};
    var slugMap = {};
    var seenGuid = {};
    for (var i = 0; i < list.length; i++) {
      var ep = list[i];
      if (!ep || !ep.guid || !ep.audio) continue;
      var guid = String(ep.guid);
      if (seenGuid[guid]) continue;
      seenGuid[guid] = 1;
      var date = ep.date || airDate(ep.title, ep.pub);
      var pub = ep.pub || "";
      var pubTime = Date.parse(pub);
      if (isNaN(pubTime)) pubTime = 0;
      out.push({
        guid: guid,
        slug: "",
        legacySlug: rawSlug(ep.title, guid, 72),
        title: String(ep.title || "DYOR episode"),
        show: SHOWS[ep.show] ? ep.show : classify(ep.title),
        date: date,
        pub: pub,
        sortTime: airTimestamp(date, pub),
        pubTime: pubTime,
        duration: durationSeconds(ep.duration || ep.durationLabel),
        durationLabel: ep.durationLabel || "",
        audio: ep.audio
      });
    }
    out.sort(function (a, b) {
      if (b.sortTime !== a.sortTime) return b.sortTime - a.sortTime;
      if (b.pubTime !== a.pubTime) return b.pubTime - a.pubTime;
      return a.guid < b.guid ? -1 : (a.guid > b.guid ? 1 : 0);
    });
    var used = {};
    for (var j = 0; j < out.length; j++) {
      var clean = out[j];
      var shortSlug = slugify(clean.title, clean.guid);
      var slug = shortSlug;
      if (used[slug] && clean.legacySlug && clean.legacySlug !== shortSlug && !used[clean.legacySlug]) {
        slug = clean.legacySlug;
      }
      var base = slug;
      var n = 2;
      while (used[slug]) {
        slug = base + "-" + n;
        n += 1;
      }
      used[slug] = 1;
      clean.slug = slug;
      guidMap[clean.guid] = clean;
      slugMap[clean.slug] = clean;
    }
    return { list: out, byGuid: guidMap, bySlug: slugMap };
  }

  function indexEpisodes(list) {
    var full = buildIndex(list);
    allEpisodes = full.list;
    allByGuid = full.byGuid;
    allBySlug = full.bySlug;
    if (showLock) {
      var locked = buildIndex(lockShows(full.list));
      episodes = locked.list;
      byGuid = locked.byGuid;
      bySlug = locked.bySlug;
    } else {
      episodes = full.list;
      byGuid = full.byGuid;
      bySlug = full.bySlug;
    }
  }

  function parseFeed(xml) {
    var doc = new DOMParser().parseFromString(xml, "text/xml");
    if (!doc || doc.querySelector("parsererror")) return [];
    var items = doc.getElementsByTagName("item");
    var list = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var kind = text(item, "episodeType").toLowerCase();
      if (kind && kind !== "full") continue;
      var title = text(item, "title");
      var guid = text(item, "guid");
      var enclosure = child(item, "enclosure");
      var src = audioUrl(enclosure ? enclosure.getAttribute("url") || "" : "");
      if (!guid || !src) continue;
      var pub = text(item, "pubDate");
      var durRaw = text(item, "duration");
      list.push({
        guid: guid,
        slug: slugify(title, guid),
        title: title,
        show: classify(title),
        date: airDate(title, pub),
        pub: pub,
        duration: durationSeconds(durRaw),
        durationLabel: durRaw,
        audio: src
      });
    }
    return list;
  }

  function readCache() {
    var raw = storageGet(CACHE_KEY);
    if (!raw) return [];
    try {
      var data = JSON.parse(raw);
      return data && Array.isArray(data.episodes) ? data.episodes : [];
    } catch (err) {
      return [];
    }
  }

  function writeCache(list) {
    try {
      storageSet(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), episodes: list }));
    } catch (err) { /* quota */ }
  }

  function lockShows(list) {
    if (!showLock || !Array.isArray(list)) return list || [];
    return list.filter(function (ep) {
      if (!ep) return false;
      var show = ep.show || classify(ep.title);
      return show === showLock;
    });
  }

  function fallbackList() {
    return Array.isArray(window.DYOR_EPISODE_FALLBACK) ? window.DYOR_EPISODE_FALLBACK : [];
  }

  function paramEpisode() {
    try {
      var params = new URLSearchParams(window.location.search);
      return (params.get("ep") || "").trim();
    } catch (err) {
      return "";
    }
  }

  function findEpisodeIn(token, list, guidMap, slugMap) {
    if (!token) return null;
    var key = String(token).trim();
    if (guidMap[key]) return guidMap[key];
    if (slugMap[key]) return slugMap[key];
    var lower = key.toLowerCase();
    if (slugMap[lower]) return slugMap[lower];
    var i;
    for (i = 0; i < list.length; i++) {
      if (list[i].guid.toLowerCase() === lower) return list[i];
    }
    var norm = normalizeSlug(key);
    if (!norm) return null;
    if (slugMap[norm]) return slugMap[norm];
    var prefixMatch = null;
    for (i = 0; i < list.length; i++) {
      var ep = list[i];
      if (ep.legacySlug && (ep.legacySlug === norm || ep.legacySlug === lower)) return ep;
      if (norm === ep.slug || norm.indexOf(ep.slug + "-") === 0) {
        if (!prefixMatch || ep.slug.length > prefixMatch.slug.length) prefixMatch = ep;
      }
    }
    return prefixMatch;
  }

  function findEpisode(token, includeAll) {
    if (includeAll) return findEpisodeIn(token, allEpisodes, allByGuid, allBySlug);
    return findEpisodeIn(token, episodes, byGuid, bySlug);
  }

  function savedPosition(guid) {
    if (!guid) return 0;
    var raw = storageGet(POS_PREFIX + guid);
    var n = raw ? parseFloat(raw) : 0;
    return isFinite(n) && n > 0 ? n : 0;
  }

  function effectiveTime() {
    if (seeking) return Number(($("[data-seek]") || {}).value || 0);
    if (pendingSeek != null && (!loadedGuid || switching || audio.readyState < 1)) {
      return Math.max(0, pendingSeek);
    }
    if (current && loadedGuid === current.guid && audio.readyState >= 1) {
      return audio.currentTime || 0;
    }
    if (pendingSeek != null) return Math.max(0, pendingSeek);
    return current ? savedPosition(current.guid) : 0;
  }

  function savePositionFor(ep, time, opts) {
    if (!ep || !ep.guid) return;
    opts = opts || {};
    var t = Number(time);
    if (!isFinite(t) || t < 0) t = 0;
    var dur = ep === current ? currentDuration() : (ep.duration || 0);
    if (dur && t >= dur - 8) {
      storageSet(POS_PREFIX + ep.guid, "0");
    } else if (t >= 1) {
      storageSet(POS_PREFIX + ep.guid, String(Math.floor(t)));
    } else if (opts.allowZero) {
      storageSet(POS_PREFIX + ep.guid, "0");
    }
    if (opts.touchLast !== false) {
      storageSet(LAST_KEY, ep.guid);
    }
  }

  function savePosition() {
    if (!current || !audio || switching) return;
    if (loadedGuid !== current.guid) {
      if (pendingSeek != null && pendingSeek >= 1) {
        savePositionFor(current, pendingSeek, { touchLast: true });
      }
      return;
    }
    savePositionFor(current, audio.currentTime || 0, { touchLast: true });
  }

  function readHandoff() {
    var raw = sessionGet(HANDOFF_KEY);
    if (!raw) return null;
    try {
      var data = JSON.parse(raw);
      if (!data || !data.guid) return null;
      return data;
    } catch (err) {
      return null;
    }
  }

  function writeHandoff(forceWasPlaying) {
    if (!current || !current.guid) return;
    var isPlaying = typeof forceWasPlaying === "boolean"
      ? forceWasPlaying
      : (!audio.paused && !audio.ended && loadedGuid === current.guid);
    var t = effectiveTime();
    var dur = currentDuration();
    if (dur && t >= dur - 8) {
      t = 0;
      isPlaying = false;
    }
    try {
      sessionSet(HANDOFF_KEY, JSON.stringify({
        guid: current.guid,
        slug: current.slug,
        title: current.title,
        show: current.show,
        date: current.date,
        duration: dur || current.duration || 0,
        audio: current.audio,
        time: Math.floor(t),
        wasPlaying: !!isPlaying,
        rate: RATES[rateIndex] || 1,
        updatedAt: Date.now(),
        fromPath: window.location.pathname
      }));
    } catch (err) { /* ignore */ }
  }

  function currentDuration() {
    if (current && loadedGuid === current.guid && audio && isFinite(audio.duration) && audio.duration > 0) {
      return audio.duration;
    }
    return current && current.duration ? current.duration : 0;
  }

  function setPlayerState(state) {
    root.setAttribute("data-player-state", state);
    if (mini) mini.setAttribute("data-player-state", state);
  }

  function setStatus(message) {
    var status = $("[data-status]");
    if (!status) return;
    if (!status.hasAttribute("aria-live")) status.setAttribute("aria-live", "polite");
    if (!message) {
      status.hidden = true;
      status.textContent = "";
      return;
    }
    status.hidden = false;
    status.textContent = message;
  }

  function ensureContinueButton(scope) {
    var btn = scope.querySelector("[data-continue]");
    if (btn) return btn;
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dyor-continue";
    btn.setAttribute("data-continue", "");
    btn.hidden = true;
    var controls = scope.querySelector(".dyor-player-controls") || scope.querySelector(".dyor-mini-inner") || scope;
    if (scope === root) {
      var status = scope.querySelector("[data-status]");
      if (status && status.parentNode) status.parentNode.insertBefore(btn, status.nextSibling);
      else controls.parentNode.insertBefore(btn, controls);
    } else {
      var inner = scope.querySelector(".dyor-mini-inner");
      if (inner && inner.parentNode) inner.parentNode.insertBefore(btn, inner);
      else scope.appendChild(btn);
    }
    return btn;
  }

  function updateContinueUI() {
    var label = current ? "Continue from " + formatTime(effectiveTime()) : "Continue playing";
    var rootBtn = root.querySelector("[data-continue]");
    if (resumeNeeded && !rootBtn) rootBtn = ensureContinueButton(root);
    if (rootBtn) {
      rootBtn.hidden = !resumeNeeded;
      if (resumeNeeded) {
        rootBtn.textContent = carryOnOutsideLock && current
          ? "Continue " + displayTitle(current.title) + " · " + formatTime(effectiveTime())
          : label;
        rootBtn.setAttribute("aria-label", rootBtn.textContent);
      }
    }
    if (mini) {
      var miniBtn = mini.querySelector("[data-continue]");
      if (resumeNeeded && !miniBtn) miniBtn = ensureContinueButton(mini);
      if (miniBtn) {
        miniBtn.hidden = !resumeNeeded;
        if (resumeNeeded) {
          miniBtn.textContent = "Continue · " + formatTime(effectiveTime());
          miniBtn.setAttribute("aria-label", "Continue playing from " + formatTime(effectiveTime()));
        }
      }
    }
  }

  function setArt(img, showId) {
    if (!img) return;
    var info = showInfo(showId);
    img.src = info.art;
    img.alt = info.alt;
  }

  function updateMediaSession() {
    if (!current || !("mediaSession" in navigator)) return;
    var info = showInfo(current.show);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: info.name,
        album: "DYOR",
        artwork: [{ src: info.art, sizes: "512x512", type: info.art.slice(-5) === ".webp" ? "image/webp" : "image/png" }]
      });
    } catch (err) { /* older browsers */ }
    try {
      navigator.mediaSession.playbackState = audio.paused ? "paused" : "playing";
    } catch (err2) { /* ignore */ }
  }

  function bindMediaSession() {
    if (!("mediaSession" in navigator) || !navigator.mediaSession.setActionHandler) return;
    var handlers = {
      play: function () { play(); },
      pause: function () { pause(); },
      seekbackward: function (details) { skip(-(details && details.seekOffset ? details.seekOffset : 15)); },
      seekforward: function (details) { skip(details && details.seekOffset ? details.seekOffset : 30); },
      seekto: function (details) {
        if (!details || details.seekTime == null) return;
        seekTo(details.seekTime);
      }
    };
    Object.keys(handlers).forEach(function (name) {
      try { navigator.mediaSession.setActionHandler(name, handlers[name]); } catch (err) { /* unsupported action */ }
    });
  }

  function updatePlayButtons() {
    var playing = !audio.paused && !audio.ended && !switching;
    $all("[data-play]").forEach(function (btn) {
      btn.setAttribute("aria-label", playing ? "Pause" : "Play");
      btn.setAttribute("aria-pressed", playing ? "true" : "false");
      btn.textContent = playing ? "Pause" : "Play";
    });
    if (mini) {
      var miniPlay = mini.querySelector("[data-play]");
      if (miniPlay) {
        miniPlay.setAttribute("aria-label", playing ? "Pause" : "Play");
        miniPlay.setAttribute("aria-pressed", playing ? "true" : "false");
        miniPlay.textContent = playing ? "Pause" : "Play";
      }
    }
    if (playing) setPlayerState("playing");
    else if (resumeNeeded) setPlayerState("resume-needed");
    else if (started) setPlayerState("paused");
    else setPlayerState("idle");
  }

  function updateTimes() {
    var dur = currentDuration();
    var cur = effectiveTime();
    var curLabel = formatTime(cur);
    var durLabel = dur ? formatTime(dur) : (current && current.duration ? formatTime(current.duration) : "0:00");
    $all("[data-cur]").forEach(function (el) { el.textContent = curLabel; });
    $all("[data-dur]").forEach(function (el) { el.textContent = durLabel; });
    var seek = $("[data-seek]");
    if (seek && !seeking) {
      seek.max = String(Math.max(0, Math.floor(dur || 0)));
      seek.value = String(Math.floor(cur || 0));
      seek.setAttribute("aria-valuetext", curLabel + " of " + durLabel);
    }
    var pct = dur ? Math.min(100, (cur / dur) * 100) : 0;
    var bar = mini && mini.querySelector("[data-mini-progress]");
    if (bar) bar.style.width = pct + "%";
    if ("mediaSession" in navigator && navigator.mediaSession.setPositionState && dur && loadedGuid === (current && current.guid)) {
      try {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: audio.playbackRate || 1,
          position: Math.min(cur, dur)
        });
      } catch (err) { /* ignore */ }
    }
  }

  function renderNowPlaying(keepStatus) {
    if (!current) return;
    var info = showInfo(current.show);
    var title = $("[data-title]");
    var showEl = $("[data-show]");
    var sub = $("[data-sub]");
    if (title) title.textContent = displayTitle(current.title);
    if (showEl) showEl.textContent = info.name;
    if (sub) {
      var bits = [];
      if (current.date) bits.push(shortDate(current.date));
      if (current.duration) bits.push(formatTime(current.duration));
      sub.textContent = bits.join(" · ");
      sub.hidden = !bits.length;
    }
    setArt($("[data-art]"), current.show);
    if (mini) {
      var miniTitle = mini.querySelector("[data-mini-title]");
      var miniShow = mini.querySelector("[data-mini-show]");
      if (miniTitle) miniTitle.textContent = displayTitle(current.title);
      if (miniShow) miniShow.textContent = info.short;
      setArt(mini.querySelector("[data-mini-art]"), current.show);
    }
    var browse = $("[data-browse]");
    if (browse) browse.textContent = (drawerOpen ? "Hide episodes (" : "Browse episodes (") + episodes.length + (drawerOpen ? ") ▴" : ") ▾");
    if (!keepStatus) setStatus("");
    updateTimes();
    updatePlayButtons();
    updateContinueUI();
    updateMediaSession();
    markActiveEpisode();
  }

  function markActiveEpisode() {
    $all("[data-episode]").forEach(function (btn) {
      var on = current && btn.getAttribute("data-episode") === current.guid;
      btn.classList.toggle("is-active", !!on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function filteredEpisodes() {
    var q = query.toLowerCase();
    return episodes.filter(function (ep) {
      if (filter !== "all" && ep.show !== filter) return false;
      if (!q) return true;
      var info = showInfo(ep.show);
      return (ep.title + " " + info.name + " " + ep.date).toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderDrawer() {
    var list = $("[data-eplist]");
    if (!list) return;
    var rows = filteredEpisodes();
    list.textContent = "";
    if (!rows.length) {
      var empty = document.createElement("p");
      empty.className = "dyor-empty";
      empty.textContent = "No episodes match that filter.";
      list.appendChild(empty);
      return;
    }
    for (var i = 0; i < rows.length; i++) {
      var ep = rows[i];
      var info = showInfo(ep.show);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dyor-ep";
      btn.setAttribute("data-episode", ep.guid);
      btn.setAttribute("role", "option");
      var img = document.createElement("img");
      img.src = info.art;
      img.alt = "";
      img.width = 40;
      img.height = 40;
      img.loading = "lazy";
      img.decoding = "async";
      var body = document.createElement("span");
      body.className = "dyor-ep-body";
      var name = document.createElement("span");
      name.className = "dyor-ep-title";
      name.textContent = displayTitle(ep.title);
      var meta = document.createElement("span");
      meta.className = "dyor-ep-meta";
      var pos = savedPosition(ep.guid);
      var posTag = pos >= 3 && (!ep.duration || pos < ep.duration - 8) ? " · " + formatTime(pos) + " played" : "";
      meta.textContent = info.short + (ep.date ? " · " + shortDate(ep.date) : "") + (ep.duration ? " · " + formatTime(ep.duration) : "") + posTag;
      body.appendChild(name);
      body.appendChild(meta);
      btn.appendChild(img);
      btn.appendChild(body);
      list.appendChild(btn);
    }
    markActiveEpisode();
    updateFilterFade();
  }

  function updateFilterFade() {
    var filters = $(".dyor-filters");
    if (!filters) return;
    var overflowing = filters.scrollWidth > filters.clientWidth + 2;
    var atEnd = filters.scrollLeft + filters.clientWidth >= filters.scrollWidth - 2;
    filters.classList.toggle("is-overflowing", overflowing && !atEnd);
    filters.setAttribute("data-filter-overflow", overflowing ? "true" : "false");
  }

  function setFilter(next) {
    filter = next || "all";
    var activeBtn = null;
    $all("[data-filter]").forEach(function (btn) {
      var on = btn.getAttribute("data-filter") === filter;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) activeBtn = btn;
    });
    if (activeBtn && activeBtn.scrollIntoView) {
      try { activeBtn.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (err) { /* ignore */ }
    }
    renderDrawer();
  }

  function setDrawer(open) {
    drawerOpen = !!open;
    var drawer = $("[data-drawer]");
    var browse = $("[data-browse]");
    if (drawer) drawer.hidden = !drawerOpen;
    if (browse) {
      browse.setAttribute("aria-expanded", drawerOpen ? "true" : "false");
      browse.textContent = (drawerOpen ? "Hide episodes (" : "Browse episodes (") + episodes.length + (drawerOpen ? ") ▴" : ") ▾");
    }
    if (drawerOpen) {
      renderDrawer();
      updateFilterFade();
    }
  }

  function applyRate() {
    var rate = RATES[rateIndex] || 1;
    audio.playbackRate = rate;
    storageSet(RATE_KEY, String(rate));
    var btn = $("[data-rate]");
    if (btn) {
      var label = String(rate) + "x";
      btn.textContent = label;
      btn.setAttribute("aria-label", "Playback speed " + label);
    }
    writeHandoff();
  }

  function restoreRate() {
    var saved = parseFloat(storageGet(RATE_KEY) || "1");
    rateIndex = 0;
    for (var i = 0; i < RATES.length; i++) {
      if (RATES[i] === saved) rateIndex = i;
    }
    var rate = RATES[rateIndex] || 1;
    audio.playbackRate = rate;
    var btn = $("[data-rate]");
    if (btn) {
      var label = String(rate) + "x";
      btn.textContent = label;
      btn.setAttribute("aria-label", "Playback speed " + label);
    }
  }

  function clearPendingMetadata() {
    if (pendingMetadataHandler) {
      audio.removeEventListener("loadedmetadata", pendingMetadataHandler);
      pendingMetadataHandler = null;
    }
  }

  function attachSource(ep, seq, targetTime) {
    clearPendingMetadata();
    loadedGuid = "";
    switching = true;
    pendingSrc = ep.audio;
    pendingSeek = targetTime;
    var onMeta = function () {
      if (seq !== loadSeq || !current || current.guid !== ep.guid) return;
      pendingMetadataHandler = null;
      loadedGuid = ep.guid;
      switching = false;
      audio.playbackRate = RATES[rateIndex] || 1;
      var dur = currentDuration();
      var seekTarget = pendingSeek != null ? pendingSeek : 0;
      if (seekTarget > 0 && (!dur || seekTarget < dur - 8)) {
        try { audio.currentTime = seekTarget; } catch (err) { /* iOS Safari may retry on canplay */ }
      } else if (audio.currentTime > 0.5) {
        try { audio.currentTime = 0; } catch (err2) { /* ignore */ }
      }
      pendingSeek = null;
      updateTimes();
      updateContinueUI();
    };
    pendingMetadataHandler = onMeta;
    audio.addEventListener("loadedmetadata", onMeta, { once: true });
    audio.src = ep.audio;
  }

  function loadEpisode(ep, opts) {
    opts = opts || {};
    if (!ep) return;
    var same = current && current.guid === ep.guid;
    if (same && opts.refreshOnly) {
      /* Manifest refreshed from network for the already-active episode:
         keep playback and currentTime untouched. */
      current = ep;
      renderNowPlaying(true);
      return;
    }
    if (!same && current) {
      /* Always save the outgoing episode under its own guid BEFORE switching. */
      if (loadedGuid === current.guid && audio.readyState >= 1) {
        savePositionFor(current, audio.currentTime || 0, { touchLast: false });
      } else if (pendingSeek != null && pendingSeek >= 1) {
        savePositionFor(current, pendingSeek, { touchLast: false });
      }
    }

    var seq = ++loadSeq;
    clearPendingMetadata();
    resumeNeeded = false;
    carryOnOutsideLock = !!(showLock && ep.show !== showLock);

    if (!same) {
      switching = true;
      loadedGuid = "";
      try { audio.pause(); } catch (err) { /* ignore */ }
    }

    current = ep;
    storageSet(LAST_KEY, ep.guid);

    var resumeAt = typeof opts.startAt === "number" && isFinite(opts.startAt) && opts.startAt >= 0
      ? opts.startAt
      : savedPosition(ep.guid);
    if (ep.duration && resumeAt >= ep.duration - 8) resumeAt = 0;
    pendingSrc = ep.audio;
    pendingSeek = resumeAt;

    if (!same) {
      if (opts.play || opts.preload) {
        attachSource(ep, seq, resumeAt);
      } else {
        audio.removeAttribute("src");
        try { audio.load(); } catch (err2) { /* reset element cleanly */ }
        switching = false;
      }
    } else if ((opts.play || opts.preload) && loadedGuid !== ep.guid) {
      attachSource(ep, seq, resumeAt);
    } else if (same && loadedGuid === ep.guid && typeof opts.startAt === "number") {
      try { audio.currentTime = resumeAt; } catch (err3) { /* ignore */ }
      pendingSeek = null;
    }

    renderNowPlaying(false);
    if (opts.play) {
      play({ seq: seq, autoResume: !!opts.autoResume });
    } else {
      writeHandoff(false);
    }
    updateMini();
  }

  function play(opts) {
    opts = opts || {};
    if (!current) return;
    var seq = opts.seq || loadSeq;
    started = true;
    resumeNeeded = false;
    if (loadedGuid !== current.guid && audio.getAttribute("src") !== pendingSrc) {
      var target = pendingSeek != null ? pendingSeek : savedPosition(current.guid);
      attachSource(current, seq, target);
    }
    setPlayerState("loading");
    setStatus("Loading episode…");
    updateContinueUI();
    /* Call audio.play() synchronously inside the user gesture for iOS Safari / WebKit. */
    var attempt;
    try {
      attempt = audio.play();
    } catch (syncErr) {
      attempt = Promise.reject(syncErr);
    }
    if (attempt && attempt.then) {
      attempt.then(function () {
        if (seq !== loadSeq) return;
        resumeNeeded = false;
        setStatus("");
        updatePlayButtons();
        updateContinueUI();
        writeHandoff(true);
        updateMini();
      }, function (err) {
        if (seq !== loadSeq) return;
        var name = err && err.name ? String(err.name) : "";
        if (name === "AbortError") return;
        if (opts.autoResume || name === "NotAllowedError") {
          /* Autoplay blocked on cross-page carry-on: show clear one-tap continue,
             never a broken-audio error. */
          resumeNeeded = true;
          started = true;
          setPlayerState("resume-needed");
          setStatus("Tap Continue to resume from " + formatTime(effectiveTime()) + ".");
          updatePlayButtons();
          updateContinueUI();
          updateMini();
          return;
        }
        setPlayerState("error");
        setStatus("This episode could not play here. Listen on Spotify.");
        updatePlayButtons();
      });
    }
    updateMini();
  }

  function pause() {
    resumeNeeded = false;
    audio.pause();
    savePosition();
    writeHandoff(false);
    updateContinueUI();
  }

  function toggle() {
    if (resumeNeeded || audio.paused || audio.ended) play();
    else pause();
  }

  function skip(delta) {
    if (!current) return;
    var dur = currentDuration();
    var next = effectiveTime() + delta;
    if (next < 0) next = 0;
    if (dur && next > dur) next = dur;
    seekTo(next);
  }

  function seekTo(time) {
    if (!current) return;
    var dur = currentDuration();
    var next = Math.max(0, Number(time) || 0);
    if (dur && next > dur) next = dur;
    if (loadedGuid === current.guid && audio.readyState >= 1) {
      try { audio.currentTime = next; } catch (err) { /* ignore */ }
      pendingSeek = null;
      savePositionFor(current, next, { touchLast: true, allowZero: next < 1 });
    } else {
      pendingSeek = next;
      savePositionFor(current, next, { touchLast: true, allowZero: next < 1 });
    }
    updateTimes();
    updateContinueUI();
    writeHandoff();
  }

  function shareUrl() {
    if (!current) return "https://dyorpod.com/";
    return "https://dyorpod.com/?ep=" + encodeURIComponent(current.slug);
  }

  function copyLink() {
    var url = shareUrl();
    var btn = $("[data-copy]");
    function done() {
      if (!btn) return;
      btn.textContent = "Copied";
      btn.setAttribute("aria-label", "Episode link copied");
      clearTimeout(copyTimer);
      copyTimer = setTimeout(function () {
        btn.textContent = "Copy link";
        btn.setAttribute("aria-label", "Copy episode link");
      }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { fallbackCopy(url, done); });
    } else {
      fallbackCopy(url, done);
    }
  }

  function fallbackCopy(url, done) {
    var area = document.createElement("textarea");
    area.value = url;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); } catch (err) { /* ignore */ }
    document.body.removeChild(area);
    done();
  }

  function arcadeExpanded() {
    return document.body.classList.contains("arcade-expanded");
  }

  function notifyMiniChange(visible, height) {
    if (visible === lastMiniVisible && height === lastMiniHeight) return;
    lastMiniVisible = visible;
    lastMiniHeight = height;
    try {
      window.dispatchEvent(new CustomEvent("dyor:mini-change", {
        detail: { visible: visible, height: height }
      }));
    } catch (err) { /* ignore */ }
  }

  function setMiniHeight(px) {
    var next = px + "px";
    if (document.documentElement.style.getPropertyValue("--dyor-mini-h") !== next) {
      document.documentElement.style.setProperty("--dyor-mini-h", next);
    }
  }

  function detachMini() {
    if (document.body.classList.contains("dyor-mini-visible")) {
      document.body.classList.remove("dyor-mini-visible");
    }
    setMiniHeight(0);
    if (mini) {
      mini.hidden = true;
      mini.setAttribute("inert", "");
      mini.setAttribute("aria-hidden", "true");
      if (mini.parentNode) mini.parentNode.removeChild(mini);
    }
    notifyMiniChange(false, 0);
  }

  function mountMini() {
    ensureMini();
    if (!mini) return;
    if (!mini.isConnected) document.body.appendChild(mini);
    if (mini.getAttribute("data-bound") !== "1") {
      mini.setAttribute("data-bound", "1");
      mini.addEventListener("click", onMiniClick);
      mini.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    }
    if (!miniResizeObserver && typeof ResizeObserver === "function") {
      miniResizeObserver = new ResizeObserver(function () {
        if (!mini || mini.hidden || !mini.isConnected) return;
        var h = Math.ceil(mini.getBoundingClientRect().height);
        setMiniHeight(h);
        notifyMiniChange(true, h);
      });
      miniResizeObserver.observe(mini);
    }
    mini.hidden = false;
    mini.removeAttribute("inert");
    mini.removeAttribute("aria-hidden");
  }

  function updateMini() {
    var show = arcadeExpanded() || carryOnOutsideLock || ((started || resumeNeeded) && !heroVisible);
    if (!show) {
      detachMini();
      return;
    }
    mountMini();
    if (!document.body.classList.contains("dyor-mini-visible")) {
      document.body.classList.add("dyor-mini-visible");
    }
    renderNowPlaying(true);
    var h = Math.ceil(mini.getBoundingClientRect().height);
    setMiniHeight(h);
    notifyMiniChange(true, h);
  }

  function observeHero() {
    if (!("IntersectionObserver" in window)) {
      window.addEventListener("scroll", function () {
        var rect = root.getBoundingClientRect();
        heroVisible = rect.bottom > 80 && rect.top < window.innerHeight;
        updateMini();
      }, { passive: true });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      var nextVisible = entries.some(function (entry) { return entry.isIntersecting && entry.intersectionRatio > 0.15; });
      if (nextVisible === heroVisible) return;
      heroVisible = nextVisible;
      updateMini();
    }, { threshold: [0, 0.15, 0.4] });
    io.observe(root);
  }

  function observeArcade() {
    var observer = new MutationObserver(function () { updateMini(); });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }

  function chooseInitial() {
    var wanted = findEpisode(paramEpisode(), false);
    if (wanted) return { ep: wanted, autoResume: false, startAt: null };

    if (!handoffConsumed) {
      var handoff = readHandoff();
      if (handoff) {
        var age = Date.now() - (handoff.updatedAt || 0);
        var freshPlaying = !!handoff.wasPlaying && age >= 0 && age < HANDOFF_MAX_AGE_MS;
        var handoffEp = findEpisode(handoff.guid, true);
        if (freshPlaying && handoffEp) {
          handoffConsumed = true;
          if (handoff.rate) {
            for (var r = 0; r < RATES.length; r++) {
              if (RATES[r] === handoff.rate) rateIndex = r;
            }
            applyRate();
          }
          return { ep: handoffEp, autoResume: true, startAt: typeof handoff.time === "number" ? handoff.time : null };
        }
      }
    }

    var lastGuid = storageGet(LAST_KEY);
    if (lastGuid) {
      var lastEp = findEpisode(lastGuid, false);
      if (lastEp) return { ep: lastEp, autoResume: false, startAt: null };
    }

    return { ep: episodes[0] || null, autoResume: false, startAt: null };
  }

  function applyManifest(list, fromNetwork) {
    if (!list || !list.length) return false;
    indexEpisodes(list);
    if (fromNetwork) writeCache(allEpisodes);
    if (!episodes.length) return false;
    var browse = $("[data-browse]");
    if (browse) browse.textContent = (drawerOpen ? "Hide episodes (" : "Browse episodes (") + episodes.length + (drawerOpen ? ") ▴" : ") ▾");
    if (drawerOpen) renderDrawer();
    if (current) {
      var refreshed = allByGuid[current.guid];
      if (refreshed) {
        loadEpisode(refreshed, { refreshOnly: true });
        return true;
      }
    }
    var pick = chooseInitial();
    if (pick && pick.ep) {
      loadEpisode(pick.ep, {
        play: pick.autoResume,
        autoResume: pick.autoResume,
        startAt: pick.startAt
      });
    }
    return true;
  }

  function fetchFeed() {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (controller) controller.abort();
    }, 8000);
    return fetch(FEED, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error("feed");
      return res.text();
    }).then(function (xml) {
      clearTimeout(timer);
      var list = parseFeed(xml);
      if (!list.length) throw new Error("empty");
      applyManifest(list, true);
    }).catch(function () {
      clearTimeout(timer);
      if (!episodes.length) {
        setPlayerState("error");
        setStatus("Episodes could not load. Listen on Spotify.");
      }
    });
  }

  function onMiniClick(e) {
    e.stopPropagation();
    onRootClick(e);
    /* While a game is open, keep keyboard focus free for the game after pointer taps. */
    if (arcadeExpanded() && e.detail > 0 && document.activeElement && mini && mini.contains(document.activeElement)) {
      try { document.activeElement.blur(); } catch (err) { /* ignore */ }
    }
  }

  function onRootClick(e) {
    var continueBtn = e.target.closest("[data-continue]");
    if (continueBtn) { play(); return; }
    var playBtn = e.target.closest("[data-play]");
    if (playBtn) {
      if (showLock && carryOnOutsideLock && root.contains(playBtn) && episodes[0]) {
        /* Listener tapped Play on the inline DYOR Sunday card while carrying on a non-Sunday episode:
           switch to the Sunday episode cleanly. */
        loadEpisode(episodes[0], { play: true });
        return;
      }
      toggle();
      return;
    }
    var skipBtn = e.target.closest("[data-skip]");
    if (skipBtn) { skip(parseInt(skipBtn.getAttribute("data-skip"), 10) || 0); return; }
    if (e.target.closest("[data-rate]")) {
      rateIndex = (rateIndex + 1) % RATES.length;
      applyRate();
      return;
    }
    if (e.target.closest("[data-copy]")) { copyLink(); return; }
    if (e.target.closest("[data-browse]")) { setDrawer(!drawerOpen); return; }
    var filterBtn = e.target.closest("[data-filter]");
    if (filterBtn) { setFilter(filterBtn.getAttribute("data-filter")); return; }
    var epBtn = e.target.closest("[data-episode]");
    if (epBtn) {
      var ep = byGuid[epBtn.getAttribute("data-episode")];
      if (ep) loadEpisode(ep, { play: true });
    }
  }

  function bind() {
    root.addEventListener("click", onRootClick);
    var filters = $(".dyor-filters");
    if (filters) {
      filters.addEventListener("scroll", updateFilterFade, { passive: true });
      window.addEventListener("resize", updateFilterFade);
    }
    var search = $("[data-search]");
    if (search) {
      search.addEventListener("input", function () {
        query = search.value || "";
        renderDrawer();
      });
    }
    var seek = $("[data-seek]");
    if (seek) {
      seek.addEventListener("pointerdown", function () { seeking = true; });
      seek.addEventListener("input", function () {
        seeking = true;
        updateTimes();
      });
      seek.addEventListener("change", function () {
        seeking = false;
        seekTo(Number(seek.value) || 0);
      });
      seek.addEventListener("pointerup", function () {
        seeking = false;
        seekTo(Number(seek.value) || 0);
      });
    }
    audio.addEventListener("loadstart", function () {
      if (current && audio.getAttribute("src")) {
        setPlayerState("loading");
      }
    });
    audio.addEventListener("waiting", function () {
      if (!audio.paused && !switching) {
        setPlayerState("loading");
        setStatus("Loading episode…");
      }
    });
    audio.addEventListener("canplay", function () {
      if (current && loadedGuid === current.guid && pendingSeek != null) {
        var dur = currentDuration();
        if (pendingSeek > 0 && (!dur || pendingSeek < dur - 8)) {
          try { audio.currentTime = pendingSeek; } catch (err) { /* ignore */ }
        }
        pendingSeek = null;
      }
      if (!audio.paused) setStatus("");
      updateTimes();
    });
    audio.addEventListener("playing", function () {
      started = true;
      resumeNeeded = false;
      setStatus("");
      updatePlayButtons();
      updateContinueUI();
      updateMediaSession();
      writeHandoff(true);
      updateMini();
    });
    audio.addEventListener("play", function () {
      started = true;
      resumeNeeded = false;
      updatePlayButtons();
      updateContinueUI();
      updateMediaSession();
      writeHandoff(true);
      updateMini();
    });
    audio.addEventListener("pause", function () {
      if (switching) return;
      updatePlayButtons();
      updateMediaSession();
      savePosition();
      writeHandoff(false);
    });
    audio.addEventListener("timeupdate", function () {
      if (switching || !current || loadedGuid !== current.guid) return;
      updateTimes();
      var now = Date.now();
      if (now - saveTimer > 3000) {
        saveTimer = now;
        savePosition();
      }
      if (now - handoffTimer > 1500) {
        handoffTimer = now;
        writeHandoff();
      }
    });
    audio.addEventListener("loadedmetadata", updateTimes);
    audio.addEventListener("durationchange", updateTimes);
    audio.addEventListener("ended", function () {
      if (current && loadedGuid === current.guid) {
        savePositionFor(current, currentDuration() || 0, { touchLast: true, allowZero: true });
      }
      updatePlayButtons();
      writeHandoff(false);
    });
    audio.addEventListener("error", function () {
      if (switching || !audio.getAttribute("src")) return;
      setPlayerState("error");
      setStatus("This episode could not play here. Listen on Spotify.");
      updatePlayButtons();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !drawerOpen || e.defaultPrevented) return;
      setDrawer(false);
      var browse = $("[data-browse]");
      if (browse) browse.focus();
    });
    root.addEventListener("keydown", function (e) {
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
      if (e.key === " " || e.key === "k") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        skip(-15);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        skip(30);
      }
    });
    /* Capture same-origin link clicks so cross-page handoff is saved even before unload. */
    document.addEventListener("click", function (e) {
      var link = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!link || link.target === "_blank") return;
      try {
        var dest = new URL(link.href, window.location.href);
        if (dest.origin === window.location.origin && dest.pathname !== window.location.pathname) {
          savePosition();
          writeHandoff();
        }
      } catch (err) { /* ignore */ }
    }, true);
    var onLeave = function () {
      savePosition();
      writeHandoff();
    };
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);
  }

  function ensureMini() {
    if (mini) return;
    mini = document.createElement("div");
    mini.className = "dyor-mini";
    mini.setAttribute("data-dyor-mini", "");
    mini.setAttribute("data-player-state", "idle");
    mini.hidden = true;
    mini.setAttribute("inert", "");
    mini.setAttribute("aria-hidden", "true");
    mini.innerHTML = '<div class="dyor-mini-progress" data-mini-progress></div><button type="button" class="dyor-continue" data-continue hidden>Continue</button><div class="dyor-mini-inner"><img data-mini-art src="/assets/sunday.png" width="40" height="40" alt=""><div class="dyor-mini-copy"><span data-mini-show>DYOR</span><strong data-mini-title>DYOR Audio Player</strong></div><button type="button" data-skip="-15" aria-label="Skip back 15 seconds">−15s</button><button type="button" data-play aria-label="Play">Play</button><button type="button" data-skip="30" aria-label="Skip forward 30 seconds">+30s</button></div>';
  }

  restoreRate();
  bindMediaSession();
  mini = document.querySelector("[data-dyor-mini]");
  detachMini();
  bind();
  observeHero();
  observeArcade();
  updateMini();

  var cached = readCache();
  if (cached.length) applyManifest(cached, false);
  else if (fallbackList().length) applyManifest(fallbackList(), false);
  else setStatus("Loading episodes…");
  fetchFeed();
})();
