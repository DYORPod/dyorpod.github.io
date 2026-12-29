/* Latest DYOR Sunday episode.

   The public feed mixes every DYOR show. A Sunday episode is an item whose
   title starts with "DYOR Sunday". Publish time is not the air day: files
   often go up Monday through Wednesday, and other shows share the feed.
   The date printed in the title is the one we show. */
(function () {
  "use strict";

  var FEED = "https://anchor.fm/s/f1cdac20/podcast/rss";
  var SPOTIFY_SHOW = "https://open.spotify.com/show/2vjrGgVaLcP1VWJGeKKohf";
  var AUDIO_HOST = "d3ctxlq1ktw2nl.cloudfront.net";
  var FAIL = "This episode could not load. Listen on Spotify.";
  var PLAY_FAIL = "This episode could not play here. Listen on Spotify.";

  var roots = document.querySelectorAll("[data-sunplay]");
  if (!roots.length) return;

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

  function isSundayTitle(title) {
    return /^DYOR Sunday\b/i.test(title);
  }

  function isFullEpisode(item) {
    var kind = text(item, "episodeType").toLowerCase();
    return !kind || kind === "full";
  }

  /* Drop a trailing " - date" (hyphen, en dash, or em dash) so the heading
     does not repeat the date line. Any other dash suffix comes off too.
     Titles without that suffix stay as they are in the feed. */
  function displayTitle(title) {
    var match = String(title).match(/^(.*?)\s+[\u002D\u2013\u2014]\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\s*$/i);
    if (!match) return title;
    var head = match[1].trim();
    return head ? head : title;
  }

  function airDate(title, pub) {
    var match = title.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})\b/);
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

  function lengthLabel(raw) {
    if (!raw) return "";
    var parts = raw.split(":");
    var h = 0;
    var m = 0;
    var s = 0;
    if (parts.length === 3) {
      h = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      s = parseInt(parts[2], 10);
    } else if (parts.length === 2) {
      m = parseInt(parts[0], 10);
      s = parseInt(parts[1], 10);
    } else if (parts.length === 1) {
      s = parseInt(parts[0], 10);
    } else {
      return "";
    }
    if (isNaN(h) || isNaN(m) || isNaN(s)) return "";
    var total = h * 60 + m + (s >= 30 ? 1 : 0);
    var hours = Math.floor(total / 60);
    var mins = total % 60;
    if (hours && mins) return hours + " hr " + mins + " min";
    if (hours) return hours + " hr";
    return mins + " min";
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
      } catch (err) {
        /* keep going and try the Anchor play URL */
      }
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

  /* Feed descriptions are HTML. Parse them in a detached document and copy
   text only, so episode notes never become live markup. */
  function plainDescription(raw) {
  if (!raw) return "";
  var doc;
  try {
  doc = new DOMParser().parseFromString(String(raw), "text/html");
  } catch (err) {
  return "";
  }
  if (!doc || !doc.body) return "";
  var banned = doc.querySelectorAll("script, style, noscript, iframe, object, embed, template, link, meta");
  for (var i = banned.length - 1; i >= 0; i--) {
  var bannedNode = banned[i];
  if (bannedNode.parentNode) bannedNode.parentNode.removeChild(bannedNode);
  }
  var blocks = {
  address: 1, article: 1, aside: 1, blockquote: 1, br: 1, dd: 1, div: 1,
  dl: 1, dt: 1, figcaption: 1, figure: 1, footer: 1, h1: 1, h2: 1, h3: 1,
  h4: 1, h5: 1, h6: 1, header: 1, hr: 1, li: 1, ol: 1, p: 1, pre: 1,
  section: 1, table: 1, tr: 1, ul: 1
  };
  var parts = [];
  function walk(node) {
  if (!node) return;
  if (node.nodeType === 3) {
  parts.push(node.nodeValue);
  return;
  }
  if (node.nodeType !== 1) return;
  var name = node.localName;
  if (name === "br") {
  parts.push("\n");
  return;
  }
  var isBlock = !!blocks[name];
  if (isBlock) parts.push("\n");
  var kids = node.childNodes;
  for (var c = 0; c < kids.length; c++) walk(kids[c]);
  if (isBlock) parts.push("\n");
  }
  walk(doc.body);
  return parts.join("").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

function spotifyHref(link) {
    try {
      var parsed = new URL(link);
      if (parsed.protocol !== "https:") return SPOTIFY_SHOW;
      var episodePage = parsed.pathname.indexOf("/pod/show/dyorpod/episodes/") === 0;
      if (episodePage && (parsed.hostname === "podcasters.spotify.com" || parsed.hostname === "creators.spotify.com")) {
        return parsed.href;
      }
      if (parsed.hostname === "open.spotify.com" && parsed.pathname.indexOf("/episode/") === 0) return parsed.href;
    } catch (err) {
      /* show link */
    }
    return SPOTIFY_SHOW;
  }

  function pickEpisode(xml) {
    var doc = new DOMParser().parseFromString(xml, "text/xml");
    if (!doc || doc.querySelector("parsererror")) return null;
    var items = doc.getElementsByTagName("item");
    var best = null;
    var bestTime = -1;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var title = text(item, "title");
      if (!isSundayTitle(title) || !isFullEpisode(item)) continue;
      var pub = text(item, "pubDate");
      var aired = airDate(title, pub);
      var when = Date.parse(aired);
      if (isNaN(when)) when = Date.parse(pub);
      if (isNaN(when)) when = 0;
      if (when < bestTime) continue;
      var enclosure = child(item, "enclosure");
      var src = audioUrl(enclosure ? enclosure.getAttribute("url") || "" : "");
      if (!src) continue;
      bestTime = when;
      best = {
        title: title,
        date: airDate(title, pub),
        length: lengthLabel(text(item, "duration")),
        audio: src,
        spotify: spotifyHref(text(item, "link")),
        description: plainDescription(text(item, "description"))
      };
    }
    return best;
  }

  function clearDescription(root) {
    var box = root.querySelector(".sunplay-desc");
    if (!box) return;
    var para = box.querySelector(".sunplay-desc-text");
    var btn = box.querySelector(".sunplay-more");
    box.hidden = true;
    box.classList.add("is-clamped");
    if (para) para.textContent = "";
    if (!btn) return;
    btn.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    btn.textContent = "More";
  }

  function notesOverflow(para) {
    if (!para || !para.clientWidth) return false;
    var cs = window.getComputedStyle(para);
    var line = parseFloat(cs.lineHeight);
    if (!line) line = parseFloat(cs.fontSize) * 1.5;
    var probe = document.createElement("p");
    probe.textContent = para.textContent;
    probe.setAttribute("aria-hidden", "true");
    probe.style.position = "absolute";
    probe.style.left = "0";
    probe.style.top = "0";
    probe.style.visibility = "hidden";
    probe.style.pointerEvents = "none";
    probe.style.margin = "0";
    probe.style.padding = "0";
    probe.style.border = "0";
    probe.style.whiteSpace = "normal";
    probe.style.width = para.clientWidth + "px";
    probe.style.fontFamily = cs.fontFamily;
    probe.style.fontSize = cs.fontSize;
    probe.style.fontWeight = cs.fontWeight;
    probe.style.lineHeight = cs.lineHeight;
    probe.style.letterSpacing = cs.letterSpacing;
    probe.style.overflowWrap = cs.overflowWrap;
    para.parentNode.appendChild(probe);
    var full = probe.offsetHeight;
    para.parentNode.removeChild(probe);
    return full > line * 3 + 2;
  }

  function refitDescription(root) {
    var box = root.querySelector(".sunplay-desc");
    if (!box || box.hidden) return;
    var para = box.querySelector(".sunplay-desc-text");
    var btn = box.querySelector(".sunplay-more");
    if (!para || !btn) return;
    var over = notesOverflow(para);
    btn.hidden = !over;
    if (over) return;
    box.classList.add("is-clamped");
    btn.setAttribute("aria-expanded", "false");
    btn.textContent = "More";
  }

  function setDescription(root, text) {
    var box = root.querySelector(".sunplay-desc");
    if (!box) return;
    if (!text) {
      clearDescription(root);
      return;
    }
    var para = box.querySelector(".sunplay-desc-text");
    var btn = box.querySelector(".sunplay-more");
    if (para) para.textContent = text;
    box.classList.add("is-clamped");
    if (btn) {
      btn.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      btn.textContent = "More";
    }
    box.hidden = false;
    queueFit();
  }

  function bindDescription(root) {
    var box = root.querySelector(".sunplay-desc");
    var btn = root.querySelector(".sunplay-more");
    if (!box || !btn || btn.getAttribute("data-bound") === "1") return;
    btn.setAttribute("data-bound", "1");
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true";
      if (open) {
        box.classList.add("is-clamped");
        btn.setAttribute("aria-expanded", "false");
        btn.textContent = "More";
        return;
      }
      box.classList.remove("is-clamped");
      btn.setAttribute("aria-expanded", "true");
      btn.textContent = "Less";
    });
  }

  var fitQueued = false;
  function queueFit() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(function () {
      fitQueued = false;
      for (var i = 0; i < roots.length; i++) refitDescription(roots[i]);
    });
  }

  function fail(root, message, keepNotes) {
    var status = root.querySelector(".sunplay-status");
    if (!keepNotes) clearDescription(root);
    if (!status) return;
    status.hidden = false;
    status.textContent = message;
  }

  function show(root, episode) {
    var title = root.querySelector("h2");
    var when = root.querySelector(".sunplay-when");
    var status = root.querySelector(".sunplay-status");
    var audio = root.querySelector("audio");
    var spotify = root.querySelector(".sunplay-spotify");
    if (title) title.textContent = displayTitle(episode.title);
    if (spotify) spotify.href = episode.spotify;
    if (when) {
      when.textContent = "";
      if (episode.date) when.appendChild(document.createTextNode(episode.date));
      if (episode.length) {
        var small = document.createElement("small");
        small.textContent = episode.length;
        when.appendChild(small);
      }
      when.hidden = !episode.date && !episode.length;
    }
    if (status) status.hidden = true;
    setDescription(root, episode.description || "");
    /* Playback chrome lives on the shared DYOR player. Keep any leftover
       native audio node hidden so /shows and /sunday never flash 0:00 / 0:00. */
    if (audio && !audio.closest("[data-dyor-player]")) {
      audio.hidden = true;
      audio.removeAttribute("controls");
      audio.removeAttribute("src");
    }
  }

  function apply(episode) {
    for (var i = 0; i < roots.length; i++) show(roots[i], episode);
  }

  function giveUp(message) {
    for (var i = 0; i < roots.length; i++) fail(roots[i], message);
  }

  for (var r = 0; r < roots.length; r++) bindDescription(roots[r]);
  if (typeof ResizeObserver === "function") {
    var observer = new ResizeObserver(function () { queueFit(); });
    for (var o = 0; o < roots.length; o++) observer.observe(roots[o]);
  } else {
    window.addEventListener("resize", queueFit);
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(queueFit);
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
    var episode = pickEpisode(xml);
    if (!episode) {
      giveUp(FAIL);
      return;
    }
    apply(episode);
  }).catch(function () {
    clearTimeout(timer);
    giveUp(FAIL);
  });
})();
