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
  var SESSION_LAST_KEY = "dyor.player.session.last";
  var MOBILE_PAGE = 10;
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
  var shownCount = MOBILE_PAGE;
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
  var leftWhilePlaying = false;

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
    var raw = String(title || "");
    var match = raw.match(/^(.*?)\s+[\u002D\u2013\u2014]\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\s*$/i);
    if (!match) return raw;
    var head = match[1].trim();
    return head ? head : raw;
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
        audio: ep.audio,
        description: searchableDescription(ep.description)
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
        audio: src,
        description: text(item, "description") || text(item, "summary")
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
    /* While Continue is waiting, the held resume time wins. A media reload can
       reset currentTime to 0 without clearing loadedGuid, and reading that 0
       would drop the pending spot. */
    if (resumeNeeded) {
      if (pendingSeek != null && pendingSeek >= 1) return pendingSeek;
      var savedResume = current ? savedPosition(current.guid) : 0;
      if (savedResume >= 1 && (pendingSeek == null || pendingSeek < 1) && (audio.currentTime || 0) < 1) return savedResume;
      if (pendingSeek != null) return Math.max(0, pendingSeek);
    }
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
    if (resumeNeeded) {
      var held = pendingSeek != null ? pendingSeek : effectiveTime();
      if (held >= 1) savePositionFor(current, held, { touchLast: true });
      return;
    }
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
      : (resumeNeeded || (!audio.paused && !audio.ended && (loadedGuid === current.guid || switching)));
    /* switching stays true from attachSource until loadedmetadata sets loadedGuid.
       A carry-on that is still loading has already called play(), so audio.paused is false.
       Requiring loadedGuid here wrote wasPlaying:false and the next page dropped the episode. */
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
    if (cardLocked()) root.setAttribute("data-player-state", "paused");
    else root.setAttribute("data-player-state", state);
    if (mini) mini.setAttribute("data-player-state", state);
  }

  function setStatus(message) {
    var status = $("[data-status]");
    if (!status) return;
    if (!status.hasAttribute("aria-live")) status.setAttribute("aria-live", "polite");
    if (!message) {
      status.hidden = true;
      status.textContent = "";
      status.classList.remove("dyor-continue-hint");
      return;
    }
    status.hidden = false;
    status.textContent = message;
    status.classList.remove("dyor-continue-hint");
  }

  function ensureContinueButton(scope) {
    var btn = scope.querySelector("[data-continue]");
    if (btn) return btn;
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dyor-continue";
    btn.setAttribute("data-continue", "");
    btn.hidden = false;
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

  function cardLocked() {
    return !!(showLock && carryOnOutsideLock);
  }

  function miniIsShown() {
    return !!(mini && mini.isConnected && !mini.hidden);
  }

  function removeContinue(scope) {
    if (!scope) return;
    var buttons = scope.querySelectorAll("[data-continue]");
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].parentNode) buttons[i].parentNode.removeChild(buttons[i]);
    }
  }

  function setHint(el, text) {
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = "";
      el.classList.remove("dyor-continue-hint");
      return;
    }
    el.hidden = false;
    el.textContent = text;
    el.classList.add("dyor-continue-hint");
  }

  function ensureMiniHint() {
    if (!mini) return null;
    var hint = mini.querySelector("[data-continue-hint]");
    if (hint) return hint;
    var copy = mini.querySelector(".dyor-mini-copy");
    if (!copy) return null;
    hint = document.createElement("span");
    hint.className = "dyor-continue-hint";
    hint.setAttribute("data-continue-hint", "");
    hint.hidden = true;
    copy.appendChild(hint);
    return hint;
  }

  function updateContinueUI() {
    var beforeDocTop = arcadeDocTop();
    updateContinueUIInner();
    keepArcadeBelowHeader(beforeDocTop);
  }

  function updateContinueUIInner() {
    /* One control: the existing Play button is relabeled Continue.
       No separate Continue bar. The hint is quiet text, not the status banner. */
    removeContinue(root);
    if (mini) removeContinue(mini);
    var hintText = "Resume from " + formatTime(effectiveTime());
    var miniTarget = resumeNeeded && miniIsShown();
    var rootTarget = resumeNeeded && !miniTarget && !cardLocked();
    var status = $("[data-status]");
    if (rootTarget) setHint(status, hintText);
    else if (status && status.classList.contains("dyor-continue-hint")) setHint(status, "");
    if (mini) setHint(ensureMiniHint(), miniTarget ? hintText : "");
    updatePlayButtons();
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

  function continueFromLabel(hint) {
    /* The accessible name must match the visible "Resume from <time>" hint.
       A pause event while Continue is waiting can re-read a reset currentTime (0)
       and would otherwise announce "Continue from 0:00" beside "Resume from 0:42". */
    var m = hint && !hint.hidden && hint.classList.contains("dyor-continue-hint")
      ? /^Resume from (.+)$/.exec((hint.textContent || "").trim())
      : null;
    return m ? m[1] : formatTime(effectiveTime());
  }

  function updatePlayButtons() {
    /* switching stays true until loadedmetadata. After Continue, play() has already
       been called, so audio.paused is false while the source is still loading.
       Treating that as not playing left the button labeled Play. */
    var playing = !audio.paused && !audio.ended;
    var cardPlaying = playing && !cardLocked();
    var miniTarget = resumeNeeded && miniIsShown();
    var rootContinue = resumeNeeded && !miniTarget && !cardLocked() && !cardPlaying;
    var miniContinue = miniTarget && !playing;
    $all("[data-play]").forEach(function (btn) {
      if (mini && mini.contains(btn)) return;
      var label = cardPlaying ? "Pause" : (rootContinue ? "Continue" : "Play");
      btn.setAttribute("aria-label", rootContinue ? ("Continue from " + continueFromLabel($("[data-status]"))) : label);
      btn.setAttribute("aria-pressed", cardPlaying ? "true" : "false");
      btn.textContent = label;
    });
    if (mini) {
      var miniPlay = mini.querySelector("[data-play]");
      if (miniPlay) {
        var miniLabel = playing ? "Pause" : (miniContinue ? "Continue" : "Play");
        miniPlay.setAttribute("aria-label", miniContinue ? ("Continue from " + continueFromLabel(mini.querySelector("[data-continue-hint]"))) : miniLabel);
        miniPlay.setAttribute("aria-pressed", playing ? "true" : "false");
        miniPlay.textContent = miniLabel;
      }
    }
    if (cardLocked()) {
      root.setAttribute("data-player-state", "paused");
    } else if (playing) {
      root.setAttribute("data-player-state", "playing");
    } else if (resumeNeeded) {
      root.setAttribute("data-player-state", "resume-needed");
    } else if (started) {
      root.setAttribute("data-player-state", "paused");
    } else {
      root.setAttribute("data-player-state", "idle");
    }
    if (mini) {
      if (playing) mini.setAttribute("data-player-state", "playing");
      else if (resumeNeeded) mini.setAttribute("data-player-state", "resume-needed");
      else if (started) mini.setAttribute("data-player-state", "paused");
      else mini.setAttribute("data-player-state", "idle");
    }
  }

  function cardEpisode() {
    if (cardLocked() && episodes.length) return episodes[0];
    return current;
  }

  function cardTime() {
    var ep = cardEpisode();
    if (!ep) return 0;
    if (!cardLocked()) return effectiveTime();
    return savedPosition(ep.guid);
  }

  function cardDuration() {
    var ep = cardEpisode();
    if (!ep) return 0;
    if (!cardLocked()) return currentDuration();
    return ep.duration || 0;
  }

  function updateTimes() {
    updateActiveChapter();
    var dur = currentDuration();
    var cur = effectiveTime();
    var curLabel = formatTime(cur);
    var durLabel = dur ? formatTime(dur) : (current && current.duration ? formatTime(current.duration) : "0:00");
    var cDur = cardDuration();
    var cCur = cardTime();
    var cCurLabel = formatTime(cCur);
    var cDurLabel = cDur ? formatTime(cDur) : "0:00";
    $all("[data-cur]").forEach(function (el) { el.textContent = cCurLabel; });
    $all("[data-dur]").forEach(function (el) { el.textContent = cDurLabel; });
    var seek = $("[data-seek]");
    if (seek && !seeking) {
      seek.max = String(Math.max(0, Math.floor(cDur || 0)));
      seek.value = String(Math.floor(cCur || 0));
      seek.setAttribute("aria-valuetext", cCurLabel + " of " + cDurLabel);
      var cardPct = cDur ? Math.min(100, (cCur / cDur) * 100) : 0;
      seek.style.setProperty("--dyor-pct", cardPct + "%");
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
    if (!keepStatus && !cardLocked()) setStatus("");
    if (cardLocked()) setStatus("");
    updateTimes();
    updatePlayButtons();
    updateContinueUI();
    updateMediaSession();
    markActiveEpisode();
    renderEpisodeNotes();
  }

  function markActiveEpisode() {
    $all("[data-episode]").forEach(function (btn) {
      var on = current && btn.getAttribute("data-episode") === current.guid;
      btn.classList.toggle("is-active", !!on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
  }


  /* Episode summaries and chapters (preview, Dec 29, 2026).
     Data: assets/dyor-episode-chapters.js sets window.DYOR_EPISODE_CHAPTERS, keyed by guid.
     Episodes without an entry look and behave exactly as before. */
  var chaptersOpen = false;
  var chaptersGuid = "";
  var activeChapterKey = "";

  function episodeNotes(ep) {
    var data = window.DYOR_EPISODE_CHAPTERS;
    if (!ep || !data || typeof data !== "object") return null;
    var entry = Object.prototype.hasOwnProperty.call(data, ep.guid) ? data[ep.guid] : null;
    if (!entry || typeof entry !== "object") return null;
    var summary = typeof entry.summary === "string" ? entry.summary.trim() : "";
    var chapters = [];
    if (Array.isArray(entry.chapters)) {
      for (var i = 0; i < entry.chapters.length; i++) {
        var c = entry.chapters[i];
        var start = c ? Number(c.start) : NaN;
        var title = c && typeof c.title === "string" ? c.title.trim() : "";
        if (!isFinite(start) || start < 0 || !title) continue;
        if (ep.duration && start >= ep.duration) continue;
        var note = { start: start, title: title };
        if (Array.isArray(c.keywords)) {
          note.keywords = c.keywords.filter(function (w) { return typeof w === "string" && w.trim(); }).map(function (w) { return w.trim(); });
        }
        chapters.push(note);
      }
      chapters.sort(function (a, b) { return a.start - b.start; });
    }
    if (!summary && !chapters.length) return null;
    return { summary: summary, chapters: chapters };
  }

  function ensureNotesBlock() {
    var block = root.querySelector("[data-epnotes]");
    if (block) return block;
    block = document.createElement("div");
    block.className = "dyor-epnotes";
    block.setAttribute("data-epnotes", "");
    block.hidden = true;
    var summary = document.createElement("p");
    summary.className = "dyor-epsummary";
    summary.setAttribute("data-epsummary", "");
    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "dyor-chapters-toggle";
    toggle.setAttribute("data-chapters-toggle", "");
    toggle.setAttribute("aria-expanded", "false");
    var list = document.createElement("ol");
    list.className = "dyor-chapters";
    list.setAttribute("data-chapters", "");
    list.setAttribute("aria-label", "Chapters");
    list.hidden = true;
    block.appendChild(summary);
    block.appendChild(toggle);
    block.appendChild(list);
    var actions = root.querySelector(".dyor-player-actions");
    var controls = root.querySelector(".dyor-player-controls");
    if (actions && actions.parentNode === root) root.insertBefore(block, actions.nextSibling);
    else if (controls && controls.parentNode === root) root.insertBefore(block, controls.nextSibling);
    else root.appendChild(block);
    return block;
  }

  function renderEpisodeNotes() {
    var ep = cardEpisode();
    var notes = episodeNotes(ep);
    var block = root.querySelector("[data-epnotes]");
    if (!notes) {
      if (block) block.hidden = true;
      chaptersGuid = "";
      activeChapterKey = "";
      return;
    }
    block = ensureNotesBlock();
    block.hidden = false;
    var summary = block.querySelector("[data-epsummary]");
    summary.textContent = notes.summary;
    summary.hidden = !notes.summary;
    var toggle = block.querySelector("[data-chapters-toggle]");
    var list = block.querySelector("[data-chapters]");
    if (chaptersGuid !== ep.guid) {
      chaptersGuid = ep.guid;
      list.textContent = "";
      for (var i = 0; i < notes.chapters.length; i++) {
        var c = notes.chapters[i];
        var li = document.createElement("li");
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "dyor-chapter";
        btn.setAttribute("data-chapter", String(c.start));
        var time = document.createElement("span");
        time.className = "dyor-chapter-time";
        time.textContent = formatTime(c.start);
        var label = document.createElement("span");
        label.className = "dyor-chapter-title";
        label.textContent = c.title;
        btn.appendChild(time);
        btn.appendChild(label);
        btn.setAttribute("aria-label", "Play chapter: " + c.title + ", from " + formatTime(c.start));
        li.appendChild(btn);
        list.appendChild(li);
      }
      activeChapterKey = "";
    }
    toggle.hidden = !notes.chapters.length;
    toggle.textContent = (chaptersOpen ? "Hide chapters (" : "Chapters (") + notes.chapters.length + (chaptersOpen ? ") ▴" : ") ▾");
    toggle.setAttribute("aria-expanded", chaptersOpen ? "true" : "false");
    list.hidden = !(chaptersOpen && notes.chapters.length);
    updateActiveChapter();
  }

  function updateActiveChapter() {
    var block = root.querySelector("[data-epnotes]");
    if (!block || block.hidden) return;
    var ep = cardEpisode();
    var notes = episodeNotes(ep);
    if (!notes || !notes.chapters.length) return;
    var t = cardTime();
    var idx = -1;
    for (var i = 0; i < notes.chapters.length; i++) {
      if (notes.chapters[i].start <= t + 0.5) idx = i;
    }
    var key = ep.guid + ":" + idx;
    if (key === activeChapterKey) return;
    activeChapterKey = key;
    var buttons = block.querySelectorAll("[data-chapter]");
    for (var j = 0; j < buttons.length; j++) {
      var on = j === idx;
      buttons[j].classList.toggle("is-current", on);
      if (on) buttons[j].setAttribute("aria-current", "true");
      else buttons[j].removeAttribute("aria-current");
    }
  }

  function jumpToChapter(start) {
    var ep = cardEpisode();
    if (!ep) return;
    start = Math.max(0, Number(start) || 0);
    if (cardLocked() || !current || current.guid !== ep.guid) {
      loadEpisode(ep, { play: true, startAt: start, userChoice: true });
      return;
    }
    var wasPaused = audio.paused;
    seekTo(start);
    if (wasPaused || resumeNeeded) play();
  }

  /* Search improvements (preview, Dec 29, 2026): whole-word matching with a
     prefix allowed for the word being typed, plurals, any-word order, a small
     list of equivalent terms, and the episode-specific feed descriptions of
     older episodes. No transcripts. */
  var expandedMatches = {};

  /* Show-level descriptions repeated across episodes say nothing about one
     episode, so they are not searched. */
  var GENERIC_DESCRIPTIONS = [
    /^dyor sunday is the flagship/,
    /^live every sunday/,
    /^each week the dyor team/,
    /^dyor watts next is where/,
    /^dive deep into the charts/
  ];

  function searchableDescription(raw) {
    /* Feed descriptions arrive as escaped HTML, so decode entities and drop tags. */
    var d = String(raw || "");
    if (d.indexOf("&") !== -1 || d.indexOf("<") !== -1) {
      var box = document.createElement("textarea");
      box.innerHTML = d;
      d = box.value;
    }
    d = d.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!d) return "";
    var f = foldSearch(d);
    for (var i = 0; i < GENERIC_DESCRIPTIONS.length; i++) {
      if (GENERIC_DESCRIPTIONS[i].test(f)) return "";
    }
    return d;
  }

  var EQUIVALENTS = [
    ["btc", "bitcoin"],
    ["eth", "ethereum"],
    ["crypto", "cryptocurrency"],
    ["tcg", "trading card"],
    ["ai", "artificial intelligence"],
    ["gta", "grand theft auto"],
    ["wlfi", "world liberty financial", "world liberty"],
    ["sol", "solana"],
    ["hacking", "hack"],
    ["bayc", "bored ape"],
    ["fed", "federal reserve"]
  ];

  /* Same name written as one word or two. Whole words only, so this does not
     turn "AI" into a match inside another word. */
  var COMPOUNDS = [
    ["stablecoin", "stable", "coin"],
    ["memecoin", "meme", "coin"],
    ["opensea", "open", "sea"],
    ["layerzero", "layer", "zero"],
    ["401k", "401", "k"],
    ["openai", "open", "ai"],
    ["chatgpt", "chat", "gpt"]
  ];

  function searchTokens(text) {
    var t = foldSearch(text).replace(/[^a-z0-9]+/g, " ").trim();
    return t ? t.split(" ") : [];
  }

  function singular(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + "y";
    if (w.length > 3 && /[^s]s$/.test(w)) return w.slice(0, -1);
    return w;
  }

  function sameWord(a, b) {
    return a === b || singular(a) === singular(b);
  }

  function queryUnits(qTokens) {
    var joined = " " + qTokens.join(" ") + " ";
    var consumed = {};
    var units = [];
    var g, k, phrase, at, parts, j, alts;
    for (g = 0; g < EQUIVALENTS.length; g++) {
      for (k = 0; k < EQUIVALENTS[g].length; k++) {
        phrase = EQUIVALENTS[g][k];
        if (phrase.indexOf(" ") === -1) continue;
        parts = phrase.split(" ");
        var needle = " " + parts.map(singular).join(" ") + " ";
        var hay = " " + qTokens.map(singular).join(" ") + " ";
        at = hay.indexOf(needle);
        if (at === -1) continue;
        var before = hay.slice(0, at).trim();
        var idx = before ? before.split(" ").length : 0;
        var free = true;
        for (j = 0; j < parts.length; j++) if (consumed[idx + j]) free = false;
        if (!free) continue;
        for (j = 0; j < parts.length; j++) consumed[idx + j] = true;
        alts = [];
        for (j = 0; j < EQUIVALENTS[g].length; j++) if (j !== k) alts.push(EQUIVALENTS[g][j].split(" "));
        units.push({ words: parts, alts: alts, at: idx });
      }
    }
    for (var i = 0; i < qTokens.length; i++) {
      if (consumed[i]) continue;
      alts = [];
      for (g = 0; g < EQUIVALENTS.length; g++) {
        var hit = -1;
        for (k = 0; k < EQUIVALENTS[g].length; k++) {
          if (EQUIVALENTS[g][k].indexOf(" ") === -1 && sameWord(EQUIVALENTS[g][k], qTokens[i])) hit = k;
        }
        if (hit !== -1) {
          for (k = 0; k < EQUIVALENTS[g].length; k++) if (k !== hit) alts.push(EQUIVALENTS[g][k].split(" "));
        }
      }
      units.push({ words: [qTokens[i]], alts: alts, at: i, last: i === qTokens.length - 1 });
    }
    units.sort(function (a, b) { return a.at - b.at; });
    return mergeCompounds(units);
  }

  function mergeCompounds(units) {
    var out = [];
    var i, c, u, next, split, consumedNext;
    for (i = 0; i < units.length; i++) {
      u = units[i];
      next = units[i + 1];
      consumedNext = false;
      var merged = null;
      if (u.words.length === 1 && next && next.words.length === 1) {
        for (c = 0; c < COMPOUNDS.length; c++) {
          split = COMPOUNDS[c];
          if (sameWord(u.words[0], split[1]) && sameWord(next.words[0], split[2])) {
            merged = { words: [split[0]], alts: [[split[1], split[2]]].concat(u.alts, next.alts), at: u.at, last: !!next.last };
            consumedNext = true;
            break;
          }
        }
      }
      if (!merged && u.words.length === 1) {
        for (c = 0; c < COMPOUNDS.length; c++) {
          split = COMPOUNDS[c];
          if (sameWord(u.words[0], split[0])) {
            merged = { words: [split[0]], alts: [[split[1], split[2]]].concat(u.alts), at: u.at, last: !!u.last };
            break;
          }
        }
      }
      out.push(merged || u);
      if (consumedNext) i++;
    }
    return out;
  }

  function altInField(alt, words) {
    for (var i = 0; i + alt.length <= words.length; i++) {
      var ok = true;
      for (var j = 0; j < alt.length; j++) {
        if (!sameWord(alt[j], words[i + j])) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  /* 2 = the word itself (or its plural), 1 = prefix of a word (only for the
     word being typed, and only from 3 letters), 0 = no match. */
  /* Three-letter tickers and abbreviations are whole words only. A prefix
     would make "SOL" match "solution" and similar longer words. */
  var NO_PREFIX = { sol:1, btc:1, eth:1, sec:1, nft:1, nfts:1, gta:1, occ:1, cftc:1, tcg:1, etf:1, etfs:1, fed:1, ai:1, gpt:1, space:1, wlfi:1, bayc:1, xrp:1, usd:1, ipo:1, ipos:1 };

  function directUnit(unit, words, allowPrefix) {
    var best = 0;
    for (var w = 0; w < unit.words.length; w++) {
      var q = unit.words[w];
      var prefixOk = allowPrefix && !NO_PREFIX[q];
      var found = 0;
      for (var i = 0; i < words.length; i++) {
        if (sameWord(q, words[i])) { found = 2; break; }
        if (prefixOk && unit.last && unit.words.length === 1 && q.length >= 3 && words[i].indexOf(q) === 0) found = Math.max(found, 1);
      }
      if (!found) return 0;
      best = w === 0 ? found : Math.min(best, found);
    }
    return best;
  }

  function unitMatch(unit, words, allowPrefix) {
    var d = directUnit(unit, words, allowPrefix);
    if (d) return { direct: true, quality: d };
    for (var a = 0; a < unit.alts.length; a++) {
      if (altInField(unit.alts[a], words)) return { direct: false, quality: 2 };
    }
    return null;
  }

  function matchFields(units, fields, allowPrefix) {
    var allDirect = true;
    var quality = 2;
    var sameField = false;
    for (var u = 0; u < units.length; u++) {
      var found = null;
      for (var f = 0; f < fields.length; f++) {
        var m = unitMatch(units[u], fields[f], allowPrefix);
        if (m && (!found || (m.direct && !found.direct) || (m.direct === found.direct && m.quality > found.quality))) found = m;
      }
      if (!found) return null;
      if (!found.direct) allDirect = false;
      quality = Math.min(quality, found.quality);
    }
    if (units.length > 1) {
      for (var g = 0; g < fields.length; g++) {
        var every = true;
        for (var v = 0; v < units.length; v++) if (!unitMatch(units[v], fields[g], allowPrefix)) { every = false; break; }
        if (every) { sameField = true; break; }
      }
    } else {
      sameField = true;
    }
    return { direct: allDirect, quality: quality, sameField: sameField };
  }

  function phraseInFields(qTokens, fields) {
    if (qTokens.length < 2) return false;
    var needle = qTokens.map(singular).join(" ");
    for (var f = 0; f < fields.length; f++) {
      if ((" " + fields[f].map(singular).join(" ") + " ").indexOf(" " + needle + " ") !== -1) return true;
    }
    return false;
  }

  /* Keywords are searchable but never rendered. Keep phrase boundaries between
     the visible title and each keyword. */
  function chapterSearchWords(ch) {
    var words = searchTokens(ch.title);
    if (ch.keywords && ch.keywords.length) {
      for (var i = 0; i < ch.keywords.length; i++) {
        words = words.concat(["|"], searchTokens(ch.keywords[i]));
      }
    }
    return words;
  }

  function episodeFields(ep) {
    var info = showInfo(ep.show);
    var fields = [searchTokens(ep.title), searchTokens(info.name), searchTokens(ep.date)];
    var notes = episodeNotes(ep);
    if (notes) {
      if (notes.summary) fields.push(searchTokens(notes.summary));
      for (var i = 0; i < notes.chapters.length; i++) fields.push(chapterSearchWords(notes.chapters[i]));
    }
    return fields;
  }

  function normalizeQueryTokens(qTokens) {
    var out = [];
    var i, m, t;
    for (i = 0; i < qTokens.length; i++) {
      t = qTokens[i] === "episode" || qTokens[i] === "episodes" ? "ep" : qTokens[i];
      m = /^ep(\d+)$/.exec(t);
      if (m) { out.push("ep", m[1]); }
      else out.push(t);
    }
    return out;
  }

  function episodeLookupNumber(qTokens) {
    for (var i = 0; i < qTokens.length - 1; i++) {
      if (qTokens[i] === "ep" && /^\d+$/.test(qTokens[i + 1])) return String(Number(qTokens[i + 1]));
    }
    return "";
  }

  function titleEpisodeNumber(title) {
    var m = String(title || "").match(/\bEp\.?\s*(\d+)\b/i);
    return m ? String(Number(m[1])) : "";
  }

  function searchState() {
    var allowPrefix = !/\s$/.test(query);
    var qTokens = normalizeQueryTokens(searchTokens(query));
    if (!qTokens.length) return null;
    var episodeNumber = episodeLookupNumber(qTokens);
    var units = queryUnits(qTokens);
    if (episodeNumber) {
      /* The number in "ep 24" is the episode number, not a date such as Dec 24. */
      units = units.filter(function (u) {
        return !(u.words.length === 1 && String(Number(u.words[0])) === episodeNumber && /^\d+$/.test(u.words[0]));
      });
    }
    return { tokens: qTokens, units: units, allowPrefix: allowPrefix, episodeNumber: episodeNumber };
  }

  /* Returns { tier, hits } or null. tier: 0 direct, 1 equivalent term, 2 description. */
  function episodeSearchMatch(ep, st) {
    if (st.episodeNumber && titleEpisodeNumber(ep.title) !== st.episodeNumber) return null;
    var primary = episodeFields(ep);
    var m = matchFields(st.units, primary, st.allowPrefix);
    var tier;
    if (m) {
      tier = m.direct ? 0 : 1;
    } else if (ep.description) {
      m = matchFields(st.units, primary.concat([searchTokens(ep.description)]), st.allowPrefix);
      if (!m) return null;
      tier = 2;
    } else {
      return null;
    }
    var phrase = phraseInFields(st.tokens, primary);
    var hits = [];
    var notes = episodeNotes(ep);
    if (notes) {
      for (var c = 0; c < notes.chapters.length; c++) {
        var ch = notes.chapters[c];
        var titleWords = searchTokens(ch.title);
        var cm = matchFields(st.units, [titleWords], st.allowPrefix);
        var keywordOnly = false;
        if (!cm && ch.keywords && ch.keywords.length) {
          cm = matchFields(st.units, [chapterSearchWords(ch)], st.allowPrefix);
          keywordOnly = true;
        }
        if (!cm) continue;
        var cp = phraseInFields(st.tokens, [titleWords]);
        hits.push({ start: ch.start, title: ch.title, rank: (cp ? 0 : 2) + (cm.direct ? 0 : 1) - (cm.quality === 2 ? 0.5 : 0) + (keywordOnly ? 3 : 0) });
      }
      hits.sort(function (a, b) { return a.rank - b.rank || a.start - b.start; });
    }
    var sub = phrase ? 0 : (m.sameField ? 1 : 2);
    return { tier: tier, sub: sub, hits: hits };
  }

  function foldSearch(text) {
    var t = String(text || "").toLowerCase();
    return typeof t.normalize === "function" ? t.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : t;
  }

  function notesSearchText(ep) {
    var notes = episodeNotes(ep);
    if (!notes) return "";
    return " " + notes.summary + " " + notes.chapters.map(function (c) { return c.title; }).join(" ");
  }

  var searchMatches = {};

  function filteredEpisodes() {
    var st = searchState();
    searchMatches = {};
    var base = episodes.filter(function (ep) {
      return filter === "all" || ep.show === filter;
    });
    if (!st) return base;
    var scored = [];
    for (var i = 0; i < base.length; i++) {
      var m = episodeSearchMatch(base[i], st);
      if (!m) continue;
      searchMatches[base[i].guid] = m;
      scored.push({ ep: base[i], m: m, i: i });
    }
    scored.sort(function (a, b) { return a.m.tier - b.m.tier || a.m.sub - b.m.sub || a.i - b.i; });
    return scored.map(function (x) { return x.ep; });
  }

  function renderDrawer() {
    var list = $("[data-eplist]");
    if (!list) return;
    var rows = filteredEpisodes();
    list.textContent = "";
    var searching = !!searchState();
    list.setAttribute("role", searching ? "list" : "listbox");
    if (!rows.length) {
      var empty = document.createElement("p");
      empty.className = "dyor-empty";
      if (searching) {
        empty.textContent = "No episodes match. Try a shorter or different word, such as energy, Bitcoin or crypto.";
        if (filter !== "all") empty.textContent += " This search only covers " + showInfo(filter).name + ".";
      } else {
        empty.textContent = "No episodes match that filter.";
      }
      list.appendChild(empty);
      syncShowMore(0, 0);
      return;
    }
    var mobileList = window.matchMedia && window.matchMedia("(max-width: 820px)").matches;
    var limit = mobileList ? Math.min(rows.length, Math.max(MOBILE_PAGE, shownCount)) : rows.length;
    for (var i = 0; i < limit; i++) {
      var ep = rows[i];
      var info = showInfo(ep.show);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dyor-ep";
      btn.setAttribute("data-episode", ep.guid);
      if (searching) btn.removeAttribute("role");
      else btn.setAttribute("role", "option");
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
      var rowNotes = episodeNotes(ep);
      if (rowNotes && rowNotes.summary) {
        var rowSummary = document.createElement("span");
        rowSummary.className = "dyor-ep-summary";
        rowSummary.textContent = rowNotes.summary;
        body.appendChild(rowSummary);
      }
      btn.appendChild(img);
      btn.appendChild(body);
      var match = searching ? searchMatches[ep.guid] : null;
      if (match && match.hits.length) {
        /* Chapter buttons sit beside the episode button, never inside it. */
        var group = document.createElement("div");
        group.className = "dyor-ep-group";
        group.setAttribute("role", "listitem");
        var hitsBox = document.createElement("div");
        hitsBox.className = "dyor-ep-hits";
        var expanded = !!expandedMatches[ep.guid];
        var shownHits = expanded ? match.hits.length : Math.min(2, match.hits.length);
        for (var h = 0; h < shownHits; h++) {
          var hit = match.hits[h];
          var hitBtn = document.createElement("button");
          hitBtn.type = "button";
          hitBtn.className = "dyor-ep-chapter-hit";
          hitBtn.setAttribute("data-search-chapter", String(hit.start));
          hitBtn.setAttribute("data-search-episode", ep.guid);
          hitBtn.setAttribute("aria-label", "Play chapter at " + formatTime(hit.start) + ": " + hit.title + ", " + displayTitle(ep.title));
          hitBtn.textContent = "Play chapter at " + formatTime(hit.start) + ": " + hit.title;
          hitsBox.appendChild(hitBtn);
        }
        if (match.hits.length > 2) {
          var moreBtn = document.createElement("button");
          moreBtn.type = "button";
          moreBtn.className = "dyor-ep-more-hits";
          moreBtn.setAttribute("data-more-matches", ep.guid);
          moreBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
          moreBtn.textContent = expanded ? "Show fewer matches" : "Show more matches (" + (match.hits.length - 2) + ")";
          hitsBox.appendChild(moreBtn);
        }
        group.appendChild(btn);
        group.appendChild(hitsBox);
        list.appendChild(group);
      } else if (searching) {
        var plain = document.createElement("div");
        plain.className = "dyor-ep-group dyor-ep-group-plain";
        plain.setAttribute("role", "listitem");
        plain.appendChild(btn);
        list.appendChild(plain);
      } else {
        list.appendChild(btn);
      }
    }
    syncShowMore(limit, rows.length);
    markActiveEpisode();
    updateFilterFade();
  }

  function syncShowMore(shown, total) {
    var drawer = $("[data-drawer]");
    var list = $("[data-eplist]");
    if (!drawer || !list) return;
    var btn = drawer.querySelector("[data-show-more]");
    var mobileList = window.matchMedia && window.matchMedia("(max-width: 820px)").matches;
    var more = mobileList && total > shown;
    if (!more) {
      if (btn) btn.hidden = true;
      return;
    }
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dyor-show-more";
      btn.setAttribute("data-show-more", "");
      btn.textContent = "Show more";
      if (list.nextSibling) drawer.insertBefore(btn, list.nextSibling);
      else drawer.appendChild(btn);
    }
    btn.hidden = false;
    btn.textContent = "Show more";
  }

  function updateFilterFade() {
    var filters = $(".dyor-filters");
    if (!filters) return;
    var overflowing = filters.scrollWidth > filters.clientWidth + 2;
    var atEnd = filters.scrollLeft + filters.clientWidth >= filters.scrollWidth - 2;
    filters.classList.toggle("is-overflowing", overflowing && !atEnd);
    filters.setAttribute("data-filter-overflow", overflowing ? "true" : "false");
  }

  function scrollFilterStrip(btn) {
    var filters = $(".dyor-filters");
    if (!filters || !btn) return;
    var fr = filters.getBoundingClientRect();
    var br = btn.getBoundingClientRect();
    if (br.left < fr.left) filters.scrollLeft -= (fr.left - br.left);
    else if (br.right > fr.right) filters.scrollLeft += (br.right - fr.right);
  }

  function setFilter(next) {
    filter = next || "all";
    shownCount = MOBILE_PAGE;
    var activeBtn = null;
    $all("[data-filter]").forEach(function (btn) {
      var on = btn.getAttribute("data-filter") === filter;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) activeBtn = btn;
    });
    if (activeBtn) scrollFilterStrip(activeBtn);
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
    if (opts.userChoice || opts.play) sessionSet(SESSION_LAST_KEY, ep.guid);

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
    var resumeTarget = null;
    if (resumeNeeded) {
      resumeTarget = pendingSeek != null ? pendingSeek : savedPosition(current.guid);
    }
    started = true;
    resumeNeeded = false;
    if (loadedGuid !== current.guid && audio.getAttribute("src") !== pendingSrc) {
      var target = resumeTarget != null ? resumeTarget : (pendingSeek != null ? pendingSeek : savedPosition(current.guid));
      attachSource(current, seq, target);
    } else if (resumeTarget != null && resumeTarget > 0) {
      if (loadedGuid === current.guid && audio.readyState >= 1) {
        try { audio.currentTime = resumeTarget; } catch (errResume) { /* ignore */ }
        pendingSeek = null;
      } else {
        pendingSeek = resumeTarget;
      }
    }
    if (!cardLocked()) {
      setPlayerState("loading");
      setStatus("Loading episode…");
    }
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
          if (pendingSeek == null) pendingSeek = effectiveTime() || savedPosition(current.guid) || 0;
          started = true;
          setPlayerState("resume-needed");
          setStatus("");
          updateContinueUI();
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

  function switchCardToSunday(delta) {
    var sunday = episodes[0];
    if (!sunday) return;
    var base = savedPosition(sunday.guid);
    var next = base + (delta || 0);
    if (next < 0) next = 0;
    if (sunday.duration && next > sunday.duration) next = sunday.duration;
    loadEpisode(sunday, { play: true, startAt: next });
  }

  function skip(delta) {
    if (!current) return;
    var dur = currentDuration();
    var next = effectiveTime() + delta;
    if (next < 0) next = 0;
    if (dur && next > dur) next = dur;
    seekTo(next);
  }

  function seekFromCard(time) {
    if (cardLocked() && episodes[0]) {
      loadEpisode(episodes[0], { play: true, startAt: Math.max(0, Number(time) || 0) });
      return;
    }
    seekTo(time);
  }

  function seekTo(time) {
    if (!current) return;
    var dur = currentDuration();
    var next = Math.max(0, Number(time) || 0);
    if (dur && next > dur) next = dur;
    if (loadedGuid === current.guid && audio.readyState >= 1) {
      try { audio.currentTime = next; } catch (err) { /* ignore */ }
      /* Keep the chosen time while Continue is waiting, so a later reload
         cannot replace it with the reset currentTime. */
      pendingSeek = resumeNeeded ? next : null;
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
    var seconds = current ? Math.floor(effectiveTime() || 0) : 0;
    var timed = !!current && seconds >= 1;
    if (timed) url += "&t=" + seconds;
    var btn = $("[data-copy]");
    function done() {
      if (!btn) return;
      btn.textContent = "Copied";
      btn.setAttribute("aria-label", timed ? "Link copied at " + formatTime(seconds) : "Episode link copied");
      var old = document.querySelector("[data-copy-confirmation]");
      if (old) old.remove();
      if (timed) {
        var toast = document.createElement("div");
        toast.setAttribute("data-copy-confirmation", "");
        toast.setAttribute("role", "status");
        toast.textContent = "Link copied at " + formatTime(seconds);
        toast.style.cssText = "position:fixed;left:50%;top:calc(16px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:100;max-width:calc(100% - 32px);box-sizing:border-box;padding:10px 16px;border:1px solid rgba(228,176,72,.55);border-radius:999px;background:#061821;color:#f5fafa;font:600 14px/1.3 Inter,system-ui,sans-serif;white-space:nowrap;pointer-events:none;";
        document.body.appendChild(toast);
        var anchor = btn.getBoundingClientRect();
        var notice = toast.getBoundingClientRect();
        var left = Math.max(12, Math.min(anchor.right - notice.width, window.innerWidth - notice.width - 12));
        var top = anchor.bottom + 8;
        if (top + notice.height > window.innerHeight - 12 && anchor.top - notice.height - 8 >= 12) {
          top = anchor.top - notice.height - 8;
        }
        toast.style.left = left + "px";
        toast.style.top = top + "px";
        toast.style.transform = "none";
      }
      clearTimeout(copyTimer);
      copyTimer = setTimeout(function () {
        btn.textContent = "Copy link";
        btn.setAttribute("aria-label", "Copy episode link");
        var notice = document.querySelector("[data-copy-confirmation]");
        if (notice) notice.remove();
      }, timed ? 2200 : 1600);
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

  /* Desktop (>= 821px) with a game open: the bottom mini-bar costs about 61px of stage height
     and pushes the bottom of both game menus out of the first view. The Close bar above the
     game has empty space to the left of Close, so the same mini-bar docks there instead. It
     stays the only in-game audio control. Mobile keeps the bottom mini-bar. */
  function miniDockTarget() {
    if (!arcadeExpanded()) return null;
    if (!(window.matchMedia && window.matchMedia("(min-width: 821px)").matches)) return null;
    var bar = document.querySelector(".dyor-arcade-bar");
    if (!bar || bar.hidden) return null;
    return bar;
  }

  function arcadeHost() {
    return document.querySelector("#dyor-arcade");
  }

  function arcadeDocTop() {
    var host = arcadeHost();
    if (!host) return null;
    return host.getBoundingClientRect().top + window.scrollY;
  }

  /* Opening a game scrolls the arcade to the top, then the mini-bar docks and the
     card's resume hint is removed because the dock becomes the Continue surface.
     That collapses the card after the scroll, and the panel slides under the sticky
     header. If our own layout change moved the arcade up in the document and the
     panel is now under the header, undo that shift. User scrolling does not change
     the document position, so it is left alone. */
  function keepArcadeBelowHeader(beforeDocTop) {
    if (beforeDocTop == null || !arcadeExpanded()) return;
    var host = arcadeHost();
    if (!host) return;
    var afterDocTop = host.getBoundingClientRect().top + window.scrollY;
    var shift = afterDocTop - beforeDocTop;
    if (!(shift < -1)) return;
    var header = document.querySelector("header");
    var headerBottom = header ? header.getBoundingClientRect().bottom : 0;
    var top = host.getBoundingClientRect().top;
    if (top < headerBottom + 8 - 1) window.scrollBy(0, shift);
  }

  function syncMiniDock() {
    if (!mini || !mini.isConnected) return false;
    var bar = miniDockTarget();
    if (bar) {
      if (mini.parentNode !== bar) bar.insertBefore(mini, bar.firstChild);
      mini.classList.add("dyor-mini-docked");
      /* classList.add rewrites the class attribute even when the class is already
         present, and the body class observer calls updateMini again, so only add
         it when it is missing. */
      if (!document.body.classList.contains("dyor-mini-docked")) document.body.classList.add("dyor-mini-docked");
      return true;
    }
    if (mini.parentNode !== document.body) document.body.appendChild(mini);
    mini.classList.remove("dyor-mini-docked");
    if (document.body.classList.contains("dyor-mini-docked")) document.body.classList.remove("dyor-mini-docked");
    return false;
  }

  function miniReserveHeight() {
    if (!mini || mini.hidden || !mini.isConnected) return 0;
    if (mini.classList.contains("dyor-mini-docked")) return 0;
    return Math.ceil(mini.getBoundingClientRect().height);
  }

  function detachMini() {
    if (document.body.classList.contains("dyor-mini-visible")) {
      document.body.classList.remove("dyor-mini-visible");
    }
    if (document.body.classList.contains("dyor-mini-docked")) document.body.classList.remove("dyor-mini-docked");
    if (mini) mini.classList.remove("dyor-mini-docked");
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
      mini.addEventListener("pointerdown", function (e) {
        e.stopPropagation();
        /* While a game is open, a pointer tap on the mini-bar must not pull focus out of the
           game iframe: both games pause themselves when their window loses focus. Cancelling
           the pointerdown keeps focus where it is; the click still fires and toggles audio.
           Keyboard focus (Tab) is unaffected. */
        if (arcadeExpanded() && e.cancelable && e.button === 0) e.preventDefault();
      });
    }
    if (!miniResizeObserver && typeof ResizeObserver === "function") {
      miniResizeObserver = new ResizeObserver(function () {
        if (!mini || mini.hidden || !mini.isConnected) return;
        var h = miniReserveHeight();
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
    var beforeDocTop = arcadeDocTop();
    updateMiniInner();
    keepArcadeBelowHeader(beforeDocTop);
  }

  function updateMiniInner() {
    var listenerActive = started || resumeNeeded;
    var show = (arcadeExpanded() && listenerActive) || cardLocked() || (listenerActive && !heroVisible);
    if (!show) {
      detachMini();
      return;
    }
    mountMini();
    syncMiniDock();
    if (!document.body.classList.contains("dyor-mini-visible")) {
      document.body.classList.add("dyor-mini-visible");
    }
    renderNowPlaying(true);
    var h = miniReserveHeight();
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

  function observeDockResize() {
    var mq = window.matchMedia ? window.matchMedia("(min-width: 821px)") : null;
    var onChange = function () { updateMini(); };
    if (mq && mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq && mq.addListener) mq.addListener(onChange);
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
          handoff.wasPlaying = false;
          try { sessionSet(HANDOFF_KEY, JSON.stringify(handoff)); } catch (err) { /* ignore */ }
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

    var newest = episodes[0] || null;
    var sessionGuid = sessionGet(SESSION_LAST_KEY);
    if (sessionGuid) {
      var sessionEp = findEpisode(sessionGuid, false);
      if (sessionEp) return { ep: sessionEp, autoResume: false, startAt: null };
    }
    var lastGuid = storageGet(LAST_KEY);
    if (lastGuid && newest && lastGuid === newest.guid) {
      return { ep: newest, autoResume: false, startAt: null };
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
    var chaptersToggle = e.target.closest("[data-chapters-toggle]");
    if (chaptersToggle) {
      chaptersOpen = !chaptersOpen;
      renderEpisodeNotes();
      return;
    }
    var chapterBtn = e.target.closest("[data-chapter]");
    if (chapterBtn) {
      jumpToChapter(parseFloat(chapterBtn.getAttribute("data-chapter")) || 0);
      return;
    }
    var continueBtn = e.target.closest("[data-continue]");
    if (continueBtn) { play(); return; }
    var fromMini = !!(mini && mini.contains(e.target));
    var playBtn = e.target.closest("[data-play]");
    if (playBtn) {
      if (!fromMini && cardLocked() && episodes[0]) {
        /* Inline DYOR Sunday card while a non-Sunday episode is carried in the mini-bar:
           Play switches to the Sunday episode. */
        loadEpisode(episodes[0], { play: true });
        return;
      }
      toggle();
      return;
    }
    var skipBtn = e.target.closest("[data-skip]");
    if (skipBtn) {
      var delta = parseInt(skipBtn.getAttribute("data-skip"), 10) || 0;
      if (!fromMini && cardLocked() && episodes[0]) {
        switchCardToSunday(delta);
        return;
      }
      skip(delta);
      return;
    }
    if (e.target.closest("[data-rate]")) {
      rateIndex = (rateIndex + 1) % RATES.length;
      applyRate();
      return;
    }
    if (e.target.closest("[data-copy]")) { copyLink(); return; }
    if (e.target.closest("[data-show-more]")) {
      shownCount += MOBILE_PAGE;
      renderDrawer();
      return;
    }
    if (e.target.closest("[data-browse]")) { setDrawer(!drawerOpen); return; }
    var filterBtn = e.target.closest("[data-filter]");
    if (filterBtn) { setFilter(filterBtn.getAttribute("data-filter")); return; }
    var moreMatches = e.target.closest("[data-more-matches]");
    if (moreMatches) {
      var mg = moreMatches.getAttribute("data-more-matches");
      expandedMatches[mg] = !expandedMatches[mg];
      renderDrawer();
      var again = root.querySelector('[data-more-matches="' + mg + '"]');
      if (again) again.focus();
      return;
    }
    var searchChapter = e.target.closest("[data-search-chapter]");
    if (searchChapter) {
      playSearchChapter(byGuid[searchChapter.getAttribute("data-search-episode")], parseFloat(searchChapter.getAttribute("data-search-chapter")) || 0);
      return;
    }
    var epBtn = e.target.closest("[data-episode]");
    if (epBtn) {
      var ep = byGuid[epBtn.getAttribute("data-episode")];
      if (ep) loadEpisode(ep, { play: true });
    }
  }

  /* A chapter chosen from search results starts that episode at the chapter,
     even over a saved position. The episode button keeps resuming as before. */
  function playSearchChapter(ep, start) {
    if (!ep) return;
    start = Math.max(0, Number(start) || 0);
    if (cardLocked() || !current || current.guid !== ep.guid) {
      loadEpisode(ep, { play: true, startAt: start, userChoice: true });
      return;
    }
    var wasPaused = audio.paused;
    seekTo(start);
    if (wasPaused || resumeNeeded) play();
  }

  function bind() {
    root.addEventListener("click", onRootClick);
    var filters = $(".dyor-filters");
    if (filters) {
      filters.addEventListener("scroll", updateFilterFade, { passive: true });
      window.addEventListener("resize", updateFilterFade);
    }
    var listMq = window.matchMedia ? window.matchMedia("(max-width: 820px)") : null;
    if (listMq) {
      var onListBreakpoint = function () {
        if (!drawerOpen) return;
        renderDrawer();
      };
      if (listMq.addEventListener) listMq.addEventListener("change", onListBreakpoint);
      else if (listMq.addListener) listMq.addListener(onListBreakpoint);
    }
    var search = $("[data-search]");
    if (search) {
      search.addEventListener("input", function () {
        query = search.value || "";
        shownCount = MOBILE_PAGE;
        expandedMatches = {};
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
        seekFromCard(Number(seek.value) || 0);
      });
      seek.addEventListener("pointerup", function () {
        seeking = false;
        seekFromCard(Number(seek.value) || 0);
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
        if (!cardLocked()) setStatus("Loading episode…");
      }
    });
    audio.addEventListener("canplay", function () {
      if (current && loadedGuid === current.guid && pendingSeek != null) {
        var dur = currentDuration();
        if (pendingSeek > 0 && (!dur || pendingSeek < dur - 8)) {
          try { audio.currentTime = pendingSeek; } catch (err) { /* ignore */ }
        }
        if (!resumeNeeded) pendingSeek = null;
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
      /* A pause while Continue is waiting is not the listener choosing to stop.
         Reloading the media can reset currentTime to 0 and fire pause. Keep the
         pending resume time, and keep the handoff marked as still waiting. */
      if (resumeNeeded) {
        updatePlayButtons();
        updateMediaSession();
        savePosition();
        writeHandoff();
        updateTimes();
        updateContinueUI();
        return;
      }
      updatePlayButtons();
      updateMediaSession();
      savePosition();
      writeHandoff(false);
    });
    audio.addEventListener("timeupdate", function () {
      updateActiveChapter();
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
    audio.addEventListener("seeked", function () {
      /* A seek that lands before metadata (or before the resume seek) must not be
         overwritten when loadedmetadata applies the saved position. */
      if (!current || switching || pendingSeek == null) return;
      if (loadedGuid && loadedGuid !== current.guid) return;
      if (resumeNeeded && (audio.currentTime || 0) < 1 && pendingSeek >= 1) return;
      pendingSeek = audio.currentTime || 0;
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
        if (cardLocked() && episodes[0]) loadEpisode(episodes[0], { play: true });
        else toggle();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (cardLocked() && episodes[0]) switchCardToSunday(-15);
        else skip(-15);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (cardLocked() && episodes[0]) switchCardToSunday(30);
        else skip(30);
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
      leftWhilePlaying = !audio.paused && !audio.ended && loadedGuid === (current && current.guid);
      savePosition();
      writeHandoff();
    };
    window.addEventListener("pagehide", onLeave);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") onLeave();
    });
    window.addEventListener("pageshow", function (e) {
      if (!e.persisted) return;
      /* bfcache restore: the document and audio element come back as they were.
         Resume only if this page was playing when it was left. */
      if (leftWhilePlaying && audio.paused && current) {
        play({ autoResume: true });
      } else if (!leftWhilePlaying && !audio.paused) {
        audio.pause();
      }
      updateMini();
    });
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
    mini.innerHTML = '<div class="dyor-mini-progress" data-mini-progress></div><div class="dyor-mini-inner"><img data-mini-art src="/assets/sunday.png" width="40" height="40" alt=""><div class="dyor-mini-copy"><span data-mini-show>DYOR</span><strong data-mini-title>DYOR Audio Player</strong></div><button type="button" data-skip="-15" aria-label="Skip back 15 seconds">−15s</button><button type="button" data-play aria-label="Play">Play</button><button type="button" data-skip="30" aria-label="Skip forward 30 seconds">+30s</button></div>';
  }

  restoreRate();
  bindMediaSession();
  mini = document.querySelector("[data-dyor-mini]");
  detachMini();
  bind();
  observeHero();
  observeArcade();
  observeDockResize();
  updateMini();

  var cached = readCache();
  if (cached.length) applyManifest(cached, false);
  else if (fallbackList().length) applyManifest(fallbackList(), false);
  else setStatus("Loading episodes…");
  fetchFeed();
})();
