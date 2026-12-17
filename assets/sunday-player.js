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
    var match = String(title).match(/^(.*?)\s+[\u002D\u2013\u2014]\s+\S.*$/);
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
      var when = Date.parse(pub);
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
        spotify: spotifyHref(text(item, "link"))
      };
    }
    return best;
  }

  function fail(root, message) {
    var status = root.querySelector(".sunplay-status");
    var audio = root.querySelector("audio");
    if (audio) audio.hidden = true;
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
    if (!audio) return;
    audio.addEventListener("error", function () {
      fail(root, PLAY_FAIL);
    });
    audio.src = episode.audio;
    audio.hidden = false;
  }

  function apply(episode) {
    for (var i = 0; i < roots.length; i++) show(roots[i], episode);
  }

  function giveUp(message) {
    for (var i = 0; i < roots.length; i++) fail(roots[i], message);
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
