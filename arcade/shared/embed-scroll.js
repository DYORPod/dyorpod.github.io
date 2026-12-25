/* Homepage embed: let a vertical swipe scroll the parent page when the game
   is on a title or menu screen. Active play keeps native tap and drag. */
(function () {
  if (window.self === window.top) return;

  var lastY = 0;
  var lastX = 0;
  var tracking = false;
  var passing = false;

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

  document.addEventListener("touchstart", function (e) {
    if (!e.touches || e.touches.length !== 1) {
      tracking = false;
      return;
    }
    lastY = e.touches[0].clientY;
    lastX = e.touches[0].clientX;
    tracking = true;
    passing = false;
  }, { passive: true });

  document.addEventListener("touchmove", function (e) {
    if (!tracking || !e.touches || e.touches.length !== 1) return;
    if (activePlay()) return;
    var y = e.touches[0].clientY;
    var x = e.touches[0].clientX;
    var dy = lastY - y;
    var dx = lastX - x;
    lastY = y;
    lastX = x;
    if (!passing) {
      if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(dx)) return;
      if (innerCanScroll(e.target, dy)) return;
      passing = true;
    }
    if (e.cancelable) e.preventDefault();
    if (dy) tellScroll(dy);
  }, { passive: false });

  document.addEventListener("touchend", function () {
    tracking = false;
    passing = false;
  }, { passive: true });
  document.addEventListener("touchcancel", function () {
    tracking = false;
    passing = false;
  }, { passive: true });
})();
