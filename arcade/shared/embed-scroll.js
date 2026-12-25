/* Homepage embed: let native vertical pan and momentum handle title and menu
   screens via touch-action: pan-y, without canceling touchmove. Active play
   keeps touch-action: none for tap and drag. When an inner scrollable menu
   reaches its edge (or if JS fallback is explicitly enabled), a smoothed
   5-sample velocity bridge with stale-pause cutoff forwards scroll cleanly
   without ghost coasting or a 1px tail. */
(function () {
  if (window.self === window.top) return;

  var MAX_SAMPLES = 5;
  var WINDOW_MS = 90;
  var STALE_MS = 80;
  var STOP_VEL = 0.08;
  var MAX_VEL = 4.5;

  var lastY = 0;
  var lastX = 0;
  var lastT = 0;
  var samples = [];
  var tracking = false;
  var passing = false;
  var startedInScroller = false;
  var coastId = 0;
  var useScreen = false;

  function coordY(t) { return useScreen ? t.screenY : t.clientY; }
  function coordX(t) { return useScreen ? t.screenX : t.clientX; }

  function forceJsScroll() {
    return document.documentElement.getAttribute("data-embed-scroll") === "js";
  }

  function activePlay() {
    var card = document.querySelector(".sb-card.playing");
    if (card) {
      var pause = document.getElementById("pause");
      var leave = document.getElementById("leave");
      if (pause && !pause.hidden) return false;
      if (leave && !leave.hidden) return false;
      return true;
    }
    var play = document.getElementById("play");
    if (play && !play.hidden) {
      var overlay = document.getElementById("overlay");
      if (overlay && !overlay.hidden) return false;
      return true;
    }
    return false;
  }

  function isScrollableEl(el) {
    if (!el || el === document.documentElement || el === document.body) return false;
    var style = window.getComputedStyle(el);
    var oy = style.overflowY;
    if (oy !== "auto" && oy !== "scroll") return false;
    return el.scrollHeight > el.clientHeight + 1;
  }

  function canScroll(el, dy) {
    if (!isScrollableEl(el)) return false;
    if (dy > 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    if (dy < 0) return el.scrollTop > 1;
    return false;
  }

  function hasInnerScroller(node) {
    var el = node && node.nodeType === 1 ? node : node && node.parentElement;
    while (el && el !== document.body) {
      if (isScrollableEl(el)) return true;
      el = el.parentElement;
    }
    return false;
  }

  function innerCanScroll(node, dy) {
    var el = node && node.nodeType === 1 ? node : node && node.parentElement;
    while (el && el !== document.body) {
      if (canScroll(el, dy)) return true;
      el = el.parentElement;
    }
    return false;
  }

  function tellScroll(dy) {
    try {
      parent.postMessage({ source: "dyor-arcade", type: "scroll", dy: dy }, location.origin);
    } catch (err) { /* parent can ignore */ }
  }

  function stopCoast() {
    if (coastId) {
      cancelAnimationFrame(coastId);
      coastId = 0;
    }
  }

  function pushSample(y, t) {
    samples.push({ y: y, t: t });
    while (samples.length > MAX_SAMPLES) samples.shift();
    while (samples.length > 2 && t - samples[0].t > WINDOW_MS) samples.shift();
  }

  function computeVelocity(endT) {
    if (samples.length < 2) return 0;
    var newest = samples[samples.length - 1];
    if (endT - newest.t > STALE_MS) return 0;
    var oldest = samples[0];
    for (var i = samples.length - 2; i >= 0; i--) {
      if (newest.t - samples[i].t <= WINDOW_MS) oldest = samples[i];
      else break;
    }
    var dt = newest.t - oldest.t;
    if (dt < 4) return 0;
    var v = (oldest.y - newest.y) / dt;
    if (v > MAX_VEL) v = MAX_VEL;
    if (v < -MAX_VEL) v = -MAX_VEL;
    return v;
  }

  function startCoast(endT) {
    stopCoast();
    var v = computeVelocity(endT);
    if (Math.abs(v) < 0.15) return;
    var last = 0;
    function step(ts) {
      if (!last) last = ts;
      var dt = Math.min(32, ts - last);
      last = ts;
      v *= Math.pow(0.95, dt / 16);
      if (Math.abs(v) < STOP_VEL) {
        coastId = 0;
        return;
      }
      tellScroll(v * dt);
      coastId = requestAnimationFrame(step);
    }
    coastId = requestAnimationFrame(step);
  }

  document.addEventListener("touchstart", function (e) {
    stopCoast();
    if (!e.touches || e.touches.length !== 1) {
      tracking = false;
      return;
    }
    useScreen = typeof e.touches[0].screenY === "number" && typeof e.touches[0].screenX === "number";
    lastY = coordY(e.touches[0]);
    lastX = coordX(e.touches[0]);
    lastT = e.timeStamp || Date.now();
    samples = [{ y: lastY, t: lastT }];
    startedInScroller = hasInnerScroller(e.target);
    tracking = true;
    passing = false;
  }, { passive: true });

  document.addEventListener("touchmove", function (e) {
    if (!tracking || !e.touches || e.touches.length !== 1) return;
    if (activePlay()) return;
    var y = coordY(e.touches[0]);
    var x = coordX(e.touches[0]);
    var dy = lastY - y;
    var dx = lastX - x;
    var now = e.timeStamp || Date.now();
    lastY = y;
    lastX = x;
    lastT = now;
    pushSample(y, now);
    if (!passing) {
      if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(dx)) return;
      if (innerCanScroll(e.target, dy)) return;
      // Primary path: on title/menu surfaces outside inner scrollers, skip preventDefault()
      // so native touch-action: pan-y compositor handles scroll, momentum, and URL-bar handoff.
      if (!startedInScroller && !forceJsScroll()) return;
      passing = true;
    }
    if (e.cancelable) e.preventDefault();
    if (dy) tellScroll(dy);
  }, { passive: false });

  document.addEventListener("touchend", function (e) {
    if (passing) startCoast(e.timeStamp || Date.now());
    tracking = false;
    passing = false;
    startedInScroller = false;
    samples = [];
  }, { passive: true });
  document.addEventListener("touchcancel", function () {
    stopCoast();
    tracking = false;
    passing = false;
    startedInScroller = false;
    samples = [];
  }, { passive: true });
})();
