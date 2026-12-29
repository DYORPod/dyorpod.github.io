/* Latest from DYOR feed controls: Show more and Share.
   External file because the homepage CSP does not allow inline scripts.
   Does not change the URL and does not post anywhere. */
(function () {
  var section = document.querySelector(".latest-dyor");
  if (!section) return;
  var list = section.querySelector(".latest-list");
  if (!list) return;
  var items = Array.prototype.slice.call(list.querySelectorAll(":scope > li"));
  var more = section.querySelector("[data-latest-more]");
  var status = section.querySelector("[data-latest-status]");
  var PAGE = 6;
  var expanded = false;

  function render() {
    items.forEach(function (li, i) {
      li.hidden = !(expanded || i < PAGE);
    });
    if (more) {
      more.hidden = items.length <= PAGE;
      more.textContent = expanded ? "Show fewer" : "Show more";
      more.setAttribute("aria-expanded", expanded ? "true" : "false");
    }
  }

  if (more) {
    more.addEventListener("click", function () {
      expanded = !expanded;
      render();
      if (!expanded) {
        var head = section.querySelector(".latest-head");
        if (head && head.scrollIntoView) head.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function say(text) {
    if (!status) return;
    status.textContent = text;
  }

  function fallbackCopy(url) {
    var area = document.createElement("textarea");
    area.value = url;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  function copyUrl(url, btn) {
    function done(ok) {
      if (!btn) return;
      var prev = btn.getAttribute("data-label") || "Share";
      btn.textContent = ok ? "Copied" : "Copy failed";
      btn.setAttribute("aria-label", ok ? "Story link copied" : "Could not copy story link");
      say(ok ? "Story link copied." : "Could not copy the story link.");
      clearTimeout(btn._t);
      btn._t = setTimeout(function () {
        btn.textContent = prev;
        btn.setAttribute("aria-label", btn.getAttribute("data-aria") || "Share this story");
      }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done(true); }).catch(function () { done(fallbackCopy(url)); });
    } else {
      done(fallbackCopy(url));
    }
  }

  section.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-latest-share]");
    if (!btn || !section.contains(btn)) return;
    var li = btn.closest("li");
    var link = li && li.querySelector("a.latest-x");
    var url = link ? link.href : "";
    var title = li && li.querySelector(".latest-title") ? li.querySelector(".latest-title").textContent.trim() : "DYOR";
    if (!url) return;
    if (navigator.share) {
      navigator.share({ title: title, url: url, text: title }).then(function () {
        say("Shared.");
      }).catch(function (err) {
        if (err && err.name === "AbortError") return;
        copyUrl(url, btn);
      });
      return;
    }
    copyUrl(url, btn);
  });

  render();

  // Runs after the player. If a timestamp link was opened but not played,
  // put back the visitor's previous saved position after the player saves on leave.
  function restoreTimestampSeed() {
    var seed = window.__dyorTimestampSeed;
    if (!seed || seed.played) return;
    try {
      if (!seed.had) localStorage.removeItem(seed.key);
      else localStorage.setItem(seed.key, seed.prev);
    } catch (err) { /* ignore */ }
  }
  window.addEventListener("pagehide", restoreTimestampSeed);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") restoreTimestampSeed();
  });
})();
