/* Homepage embed: let a vertical swipe scroll the parent page when the game
   is on a title or menu screen. Active play keeps native tap and drag.
   Deltas use screenY/screenX so moving the parent page cannot reverse the
   next iframe-local clientY sample. A short coast keeps the swipe feeling
   continuous after the finger lifts. */
(function () {
  if (window.self === window.top) return;

  var lastY = 0;
  var lastX = 0;
  var lastT = 0;
  var velY = 0;
  var tracking = false;
  var passing = false;
  var coastId = 0;
  var useScreen = false;

  function coordY(t) { return useScreen ? t.screenY : t.clientY; }
  function coordX(t) { return useScreen ? t.screenX : t.clientX; }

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

  function canScroll(el, dy) {
    if (!el || el === document.documentElement || el === document.body) return false;
    var style = window.getComputedStyle(el);
    var oy = style.overflowY;
    if (oy !== "auto" && oy !== "scroll") return false;
    if (el.scrollHeight <= el.clientHeight + 1) return false;
    if (dy > 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    if (dy < 0) return el.scrollTop > 1;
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

  function startCoast() {
    stopCoast();
    var v = velY;
    if (Math.abs(v) < 0.15) return;
    var last = 0;
    function step(ts) {
      if (!last) last = ts;
      var dt = Math.min(32, ts - last);
      last = ts;
      v *= Math.pow(0.95, dt / 16);
      if (Math.abs(v) < 0.02) {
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
    velY = 0;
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
    var dt = Math.max(1, now - lastT);
    lastY = y;
    lastX = x;
    lastT = now;
    velY = dy / dt;
    if (!passing) {
      if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(dx)) return;
      if (innerCanScroll(e.target, dy)) return;
      passing = true;
    }
    if (e.cancelable) e.preventDefault();
    if (dy) tellScroll(dy);
  }, { passive: false });

  document.addEventListener("touchend", function () {
    if (passing) startCoast();
    tracking = false;
    passing = false;
  }, { passive: true });
  document.addEventListener("touchcancel", function () {
    stopCoast();
    tracking = false;
    passing = false;
  }, { passive: true });
})();
