(function () {
  "use strict";

  var TITLE = "Subscribe to DYOR Weekly";
  // beehiiv's inline form uses 80px of padding. Below this width the email
  // field collapses, so the iframe is laid out here and scaled to fit.
  var LAYOUT_WIDTH = 460;

  function label(root) {
    var frames = root.querySelectorAll("iframe");
    for (var i = 0; i < frames.length; i++) {
      if (!frames[i].getAttribute("title")) {
        frames[i].setAttribute("title", TITLE);
      }
    }
  }

  function availableWidth(root) {
    var section = root.closest(".inbox-signup");
    if (!section) return root.clientWidth;
    var cs = getComputedStyle(section);
    var inner = section.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var max = parseFloat(getComputedStyle(root).maxWidth);
    if (isFinite(max)) inner = Math.min(inner, max);
    return inner;
  }

  function fit(root) {
    var iframe = root.querySelector("iframe");
    if (!iframe) return;
    var available = availableWidth(root);
    if (available < 8) return;

    if (available >= LAYOUT_WIDTH) {
      if (iframe.style.transform) {
        iframe.style.removeProperty("width");
        iframe.style.removeProperty("max-width");
        iframe.style.removeProperty("transform");
        iframe.style.removeProperty("transform-origin");
        root.style.height = "";
      }
      return;
    }

    var raw = parseFloat(iframe.style.height);
    if (!raw || raw > 900) return;

    var scale = available / LAYOUT_WIDTH;
    var width = LAYOUT_WIDTH + "px";
    var transform = "scale(" + scale + ")";
    var height = Math.ceil(raw * scale) + "px";
    if (iframe.style.width === width && iframe.style.transform === transform && root.style.height === height) return;

    iframe.style.setProperty("width", width, "important");
    iframe.style.setProperty("max-width", "none", "important");
    iframe.style.transformOrigin = "0 0";
    iframe.style.transform = transform;
    root.style.height = height;
  }

  function watch(root) {
    var apply = function () {
      label(root);
      fit(root);
    };
    apply();
    new MutationObserver(apply).observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(apply).observe(root.closest(".inbox-signup") || root);
    }
  }

  var roots = document.querySelectorAll(".inbox-signup-embed");
  for (var i = 0; i < roots.length; i++) watch(roots[i]);
  window.addEventListener("resize", function () {
    for (var i = 0; i < roots.length; i++) fit(roots[i]);
  });
})();
