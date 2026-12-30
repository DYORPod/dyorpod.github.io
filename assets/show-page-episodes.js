/* Show-page episodes (preview, Dec 29, 2026).

   Petey, Dec 29, 2026, 4:30 PM PT: every DYOR show page lists that show's own
   episodes, pulled from the podcast feed automatically. A page marks its spot
   with <div data-show-episodes="watts" data-show-name="..." ... hidden></div>.

   The public feed mixes every DYOR show, so episodes are matched by title the
   same way the homepage player classifies them. When a show has no episodes
   (or the feed cannot load and there is no fallback), nothing is rendered and
   the page looks exactly as it did before.

   The newest episode is presented like the latest Sunday show card on /sunday,
   using the shared DYOR player (data-player-show locks it to this show).
   Every episode of the show is listed under it, newest first, with its summary
   and chapters from assets/dyor-episode-chapters.js. Rows and chapter buttons
   use the player's own data-episode / data-search-chapter hooks. */
(function () {
  "use strict";

  var mount = document.querySelector("[data-show-episodes]");
  if (!mount) return;

  var FEED = "https://anchor.fm/s/f1cdac20/podcast/rss";
  var SPOTIFY_SHOW = "https://open.spotify.com/show/2vjrGgVaLcP1VWJGeKKohf";
  var APPLE_SHOW = "https://podcasts.apple.com/us/podcast/dyor/id1889952204";
  var AUDIO_HOST = "d3ctxlq1ktw2nl.cloudfront.net";

  var show = String(mount.getAttribute("data-show-episodes") || "").trim();
  var showName = mount.getAttribute("data-show-name") || "DYOR";
  var showShort = mount.getAttribute("data-show-short") || showName;
  var art = mount.getAttribute("data-show-art") || "/assets/dyor-logo-tm.webp";
  var artAlt = mount.getAttribute("data-show-art-alt") || showName + " logo";
  var youtube = mount.getAttribute("data-show-youtube") || "";
  var accent = mount.getAttribute("data-show-accent") || "";

  var MATCH = {
    sunday: function (t) { return t.indexOf("dyor sunday") === 0; },
    watts: function (t) { return t.indexOf("watts next") !== -1; },
    sports: function (t) { return /\bdyor\b.*\bsports\b|\bsports\b.*\bdyor\b/.test(t) || t.indexOf("dyor on sports") !== -1; },
    collects: function (t) { return t.indexOf("dyor collects") !== -1; },
    nofud: function (t) { return t.indexOf("no fud") !== -1; }
  };
  var matches = MATCH[show];
  if (!matches) return;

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

  function cloudfrontAudio(url) {
    try {
      var parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) return "";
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

  function durationSeconds(raw) {
    if (typeof raw === "number") return raw;
    if (!raw) return 0;
    var parts = String(raw).split(":");
    var total = 0;
    for (var i = 0; i < parts.length; i++) {
      var n = parseInt(parts[i], 10);
      if (isNaN(n)) return 0;
      total = total * 60 + n;
    }
    return total;
  }

  function clockLabel(seconds) {
    seconds = Math.max(0, Math.floor(seconds || 0));
    var h = Math.floor(seconds / 3600);
    var m = Math.floor((seconds % 3600) / 60);
    var s = seconds % 60;
    var mm = (m < 10 && h ? "0" : "") + m;
    var ss = (s < 10 ? "0" : "") + s;
    return (h ? h + ":" : "") + mm + ":" + ss;
  }

  function lengthLabel(seconds) {
    if (!seconds) return "";
    var total = Math.floor(seconds / 60) + (seconds % 60 >= 30 ? 1 : 0);
    var hours = Math.floor(total / 60);
    var mins = total % 60;
    if (hours && mins) return hours + " hr " + mins + " min";
    if (hours) return hours + " hr";
    return mins + " min";
  }

  function displayTitle(title) {
    var match = String(title).match(/^(.*?)\s+[\u002D\u2013\u2014]\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\s*$/i);
    if (!match) return title;
    var head = match[1].trim();
    return head ? head : title;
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
      if (!matches(title.toLowerCase())) continue;
      var guid = text(item, "guid");
      var enclosure = child(item, "enclosure");
      var src = audioUrl(enclosure ? enclosure.getAttribute("url") || "" : "");
      if (!guid || !src) continue;
      var pub = text(item, "pubDate");
      list.push({
        guid: guid,
        title: title,
        date: airDate(title, pub),
        pubTime: Date.parse(pub) || 0,
        duration: durationSeconds(text(item, "duration")),
        order: i
      });
    }
    return list;
  }

  function fallbackEpisodes() {
    var list = Array.isArray(window.DYOR_EPISODE_FALLBACK) ? window.DYOR_EPISODE_FALLBACK : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var ep = list[i];
      if (!ep || !ep.guid || !ep.audio) continue;
      if (!matches(String(ep.title || "").toLowerCase())) continue;
      out.push({
        guid: String(ep.guid),
        title: String(ep.title || ""),
        /* The fallback stores the UTC calendar date; use the PT publish date
           instead so it matches what the live feed shows. */
        date: airDate(ep.title, ep.pub) || ep.date || "",
        pubTime: Date.parse(ep.pub) || 0,
        duration: durationSeconds(ep.duration || ep.durationLabel),
        order: i
      });
    }
    return out;
  }

  function newestFirst(list) {
    return list.slice().sort(function (a, b) {
      if (b.pubTime !== a.pubTime) return b.pubTime - a.pubTime;
      return a.order - b.order;
    });
  }

  function notesFor(guid) {
    var data = window.DYOR_EPISODE_CHAPTERS;
    if (!data || typeof data !== "object" || !Object.prototype.hasOwnProperty.call(data, guid)) return null;
    var entry = data[guid];
    if (!entry || typeof entry !== "object") return null;
    var summary = typeof entry.summary === "string" ? entry.summary.trim() : "";
    var chapters = [];
    if (Array.isArray(entry.chapters)) {
      for (var i = 0; i < entry.chapters.length; i++) {
        var c = entry.chapters[i];
        if (!c || typeof c.title !== "string") continue;
        var start = Number(c.start);
        if (!isFinite(start) || start < 0) continue;
        chapters.push({ start: start, title: c.title });
      }
      chapters.sort(function (a, b) { return a.start - b.start; });
    }
    if (!summary && !chapters.length) return null;
    return { summary: summary, chapters: chapters };
  }

  function el(tag, cls, txt) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (txt != null) node.textContent = txt;
    return node;
  }

  function platformLink(href, label, aria) {
    var a = el("a", "xfollow", label);
    a.href = href;
    if (aria) {
      a.setAttribute("aria-label", aria);
      a.setAttribute("title", aria);
    }
    return a;
  }

  function playerShell(latest) {
    var section = el("section", "dyor-player dyor-player-compact");
    section.setAttribute("data-dyor-player", "");
    section.setAttribute("data-player-show", show);
    section.setAttribute("aria-label", showName + " player");
    var audio = document.createElement("audio");
    audio.id = "dyor-audio";
    audio.setAttribute("preload", "none");
    audio.setAttribute("playsinline", "");
    audio.setAttribute("referrerpolicy", "no-referrer");
    section.appendChild(audio);
    var status = el("p", "dyor-player-status");
    status.setAttribute("data-status", "");
    status.hidden = true;
    section.appendChild(status);
    var scrub = el("div", "dyor-player-scrub");
    scrub.appendChild(el("span", "dyor-time", "0:00")).setAttribute("data-cur", "");
    var range = document.createElement("input");
    range.type = "range";
    range.min = "0";
    range.max = String(latest.duration || 0);
    range.value = "0";
    range.step = "1";
    range.setAttribute("data-seek", "");
    range.setAttribute("aria-label", "Seek");
    range.setAttribute("aria-valuetext", "0:00 of " + clockLabel(latest.duration));
    scrub.appendChild(range);
    var dur = el("span", "dyor-time", clockLabel(latest.duration));
    dur.setAttribute("data-dur", "");
    scrub.appendChild(dur);
    section.appendChild(scrub);
    var controls = el("div", "dyor-player-controls");
    var back = el("button", "dyor-skip", "\u221215s");
    back.type = "button";
    back.setAttribute("data-skip", "-15");
    back.setAttribute("aria-label", "Skip back 15 seconds");
    var play = el("button", "dyor-play", "Play");
    play.type = "button";
    play.setAttribute("data-play", "");
    play.setAttribute("aria-label", "Play");
    var fwd = el("button", "dyor-skip", "+30s");
    fwd.type = "button";
    fwd.setAttribute("data-skip", "30");
    fwd.setAttribute("aria-label", "Skip forward 30 seconds");
    var rate = el("button", "dyor-rate", "1x");
    rate.type = "button";
    rate.setAttribute("data-rate", "");
    rate.setAttribute("aria-label", "Playback speed 1x");
    controls.appendChild(back);
    controls.appendChild(play);
    controls.appendChild(fwd);
    controls.appendChild(rate);
    section.appendChild(controls);
    return section;
  }

  function episodeRow(ep) {
    var item = el("div", "showeps-item");
    item.setAttribute("role", "listitem");
    var btn = el("button", "dyor-ep");
    btn.type = "button";
    btn.setAttribute("data-episode", ep.guid);
    var img = document.createElement("img");
    img.src = art;
    img.alt = "";
    img.width = 40;
    img.height = 40;
    img.loading = "lazy";
    img.decoding = "async";
    btn.appendChild(img);
    var body = el("span", "dyor-ep-body");
    body.appendChild(el("span", "dyor-ep-title", displayTitle(ep.title)));
    var meta = [showShort];
    if (ep.date) meta.push(ep.date);
    if (ep.duration) meta.push(clockLabel(ep.duration));
    body.appendChild(el("span", "dyor-ep-meta", meta.join(" \u00b7 ")));
    var notes = notesFor(ep.guid);
    if (notes && notes.summary) body.appendChild(el("span", "dyor-ep-summary", notes.summary));
    btn.appendChild(body);
    item.appendChild(btn);

    if (notes && notes.chapters.length) {
      var wrap = el("div", "showeps-chapters");
      var toggle = el("button", "dyor-chapters-toggle", "Chapters (" + notes.chapters.length + ") \u25be");
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", "false");
      var listId = "showeps-chapters-" + ep.guid.slice(0, 8);
      toggle.setAttribute("aria-controls", listId);
      var ol = el("ol", "dyor-chapters");
      ol.id = listId;
      ol.setAttribute("aria-label", "Chapters: " + displayTitle(ep.title));
      ol.hidden = true;
      for (var i = 0; i < notes.chapters.length; i++) {
        var c = notes.chapters[i];
        var li = document.createElement("li");
        var cb = el("button", "dyor-chapter");
        cb.type = "button";
        /* The shared player plays this episode from the chapter start. */
        cb.setAttribute("data-search-chapter", String(c.start));
        cb.setAttribute("data-search-episode", ep.guid);
        cb.appendChild(el("span", "dyor-chapter-time", clockLabel(c.start)));
        cb.appendChild(el("span", "dyor-chapter-title", c.title));
        cb.setAttribute("aria-label", "Play chapter: " + c.title + ", from " + clockLabel(c.start));
        li.appendChild(cb);
        ol.appendChild(li);
      }
      toggle.addEventListener("click", function () {
        var open = toggle.getAttribute("aria-expanded") === "true";
        ol.hidden = open;
        toggle.setAttribute("aria-expanded", open ? "false" : "true");
        toggle.textContent = (open ? "Chapters (" : "Hide chapters (") + notes.chapters.length + (open ? ") \u25be" : ") \u25b4");
      });
      wrap.appendChild(toggle);
      wrap.appendChild(ol);
      item.appendChild(wrap);
    }
    return item;
  }

  function render(list) {
    var latest = list[0];
    var card = el("section", "sunday sunplay showeps");
    card.setAttribute("data-showeps-card", show);
    card.setAttribute("aria-labelledby", "showeps-title");
    if (accent && /^#[0-9a-f]{6}$/i.test(accent)) card.style.borderColor = accent + "55";

    var artLink = el("a", "artlink");
    artLink.href = window.location.pathname.replace(/\.html$/, "");
    var artImg = document.createElement("img");
    artImg.src = art.replace(/^\//, "");
    artImg.width = 130;
    artImg.height = 130;
    artImg.alt = artAlt;
    artLink.appendChild(artImg);
    card.appendChild(artLink);

    var body = el("div", "sunplay-body");
    var kick = el("span", "kick", "Latest " + showShort + " show");
    if (accent && /^#[0-9a-f]{6}$/i.test(accent)) kick.style.color = accent;
    body.appendChild(kick);
    var h2 = el("h2", "", displayTitle(latest.title));
    h2.id = "showeps-title";
    body.appendChild(h2);
    var when = el("p", "time sunplay-when");
    if (latest.date) when.appendChild(document.createTextNode(latest.date));
    if (latest.duration) when.appendChild(el("small", "", lengthLabel(latest.duration)));
    when.hidden = !latest.date && !latest.duration;
    body.appendChild(when);

    var player = playerShell(latest);
    body.appendChild(player);

    var plat = el("div", "platbtns");
    plat.appendChild(platformLink(SPOTIFY_SHOW, "Spotify", "Listen on Spotify"));
    plat.appendChild(platformLink(APPLE_SHOW, "Apple", "Listen on Apple Podcasts"));
    if (youtube) plat.appendChild(platformLink(youtube, "YouTube", "Listen on YouTube"));
    /* Platform buttons sit inside the player root, right under the controls,
       so the episode list can follow them like the Sunday card order. */
    player.appendChild(plat);
    card.appendChild(body);

    var episodes = el("section", "showeps-list");
    episodes.setAttribute("aria-labelledby", "showeps-list-title");
    var lh = el("h2", "showeps-list-title", showShort + " episodes");
    lh.id = "showeps-list-title";
    episodes.appendChild(lh);
    var rows = el("div", "dyor-eplist showeps-rows");
    rows.setAttribute("role", "list");
    rows.setAttribute("aria-label", showShort + " episodes, newest first");
    for (var i = 0; i < list.length; i++) rows.appendChild(episodeRow(list[i]));
    episodes.appendChild(rows);
    /* Rows live inside the player root so the shared player handles their clicks. */
    player.appendChild(episodes);

    mount.textContent = "";
    mount.appendChild(card);
    mount.hidden = false;
    mount.removeAttribute("hidden");

    loadScript(mount.getAttribute("data-player-src") || "/assets/dyor-player.js").then(function () {
      syncCard(card, list);
    });
  }

  /* Keep the card heading in step with whatever episode the shared player has
     loaded (a visitor may pick an older episode from the list). */
  function syncCard(card, list) {
    var byGuid = {};
    for (var i = 0; i < list.length; i++) byGuid[list[i].guid] = list[i];
    var h2 = card.querySelector("#showeps-title");
    var when = card.querySelector(".sunplay-when");
    var kick = card.querySelector(".kick");
    var shownGuid = "";
    function update() {
      var active = card.querySelector(".dyor-ep.is-active");
      var ep = active ? byGuid[active.getAttribute("data-episode")] : null;
      if (!ep || ep.guid === shownGuid) return;
      shownGuid = ep.guid;
      h2.textContent = displayTitle(ep.title);
      when.textContent = "";
      if (ep.date) when.appendChild(document.createTextNode(ep.date));
      if (ep.duration) when.appendChild(el("small", "", lengthLabel(ep.duration)));
      when.hidden = !ep.date && !ep.duration;
      kick.textContent = ep === list[0] ? "Latest " + showShort + " show" : showShort;
    }
    if (typeof MutationObserver === "function") {
      new MutationObserver(update).observe(card, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
    }
    update();
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error("script")); };
      document.body.appendChild(s);
    });
  }

  function finish(list) {
    list = newestFirst(list);
    if (!list.length) return;
    var chaptersSrc = mount.getAttribute("data-chapters-src") || "/assets/dyor-episode-chapters.js";
    loadScript(chaptersSrc).catch(function () { /* rows still work without notes */ }).then(function () {
      render(list);
    });
  }

  var controller = typeof AbortController === "function" ? new AbortController() : null;
  var timer = setTimeout(function () {
    if (controller) controller.abort();
  }, 8000);

  fetch(FEED, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: controller ? controller.signal : undefined
  }).then(function (res) {
    if (!res.ok) throw new Error("feed");
    return res.text();
  }).then(function (xml) {
    clearTimeout(timer);
    finish(parseFeed(xml));
  }).catch(function () {
    clearTimeout(timer);
    var fallbackSrc = mount.getAttribute("data-fallback-src");
    if (!fallbackSrc) return;
    loadScript(fallbackSrc).then(function () {
      finish(fallbackEpisodes());
    }).catch(function () { /* leave the page as it was */ });
  });
})();
