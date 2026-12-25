(function () {
  "use strict";

  var TITLE = "Subscribe to DYOR Weekly";
  var FORM_ID = "d3bbf0d8-402f-4b3d-836f-f3af6b812f46";
  var LOADER = "https://subscribe-forms.beehiiv.com/v3/loader.js";

  function label(root) {
    var frames = root.querySelectorAll("iframe");
    for (var i = 0; i < frames.length; i++) {
      if (!frames[i].getAttribute("title")) {
        frames[i].setAttribute("title", TITLE);
      }
      if (frames[i].getAttribute("loading") !== "lazy") {
        frames[i].setAttribute("loading", "lazy");
      }
    }
  }

  function arm(root) {
    label(root);
    new MutationObserver(function () {
      label(root);
    }).observe(root, { childList: true, subtree: true });
  }

  function injectLoader(root, formId) {
    if (root.getAttribute("data-beehiiv-armed") === "1") return;
    root.setAttribute("data-beehiiv-armed", "1");
    if (root.querySelector("script[src*='subscribe-forms.beehiiv.com/v3/loader.js']")) return;
    var s = document.createElement("script");
    s.async = true;
    s.src = LOADER;
    s.setAttribute("data-beehiiv-form", formId || FORM_ID);
    root.appendChild(s);
  }

  function belowFold(section) {
    var rect = section.getBoundingClientRect();
    return rect.top > (window.innerHeight || 0) + 40;
  }

  function watchUntilNear(section, start) {
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (entry) { return entry.isIntersecting; })) {
          io.disconnect();
          start();
        }
      }, { rootMargin: "240px 0px" });
      io.observe(section);
    } else {
      start();
    }
  }

  document.querySelectorAll(".inbox-signup-embed").forEach(function (root) {
    arm(root);
    var section = root.closest(".inbox-signup") || root;
    var loader = root.querySelector("script[src*='subscribe-forms.beehiiv.com/v3/loader.js']");
    var boot = root.querySelector("script[data-beehiiv-lazy]");
    var formId = (loader && loader.getAttribute("data-beehiiv-form"))
      || (boot && boot.getAttribute("data-dyor-form"))
      || FORM_ID;

    if (boot && boot.getAttribute("data-beehiiv-lazy") === "1") {
      var startLazy = function () { injectLoader(root, formId); };
      if (belowFold(section)) watchUntilNear(section, startLazy);
      else startLazy();
      return;
    }

    if (!loader || !belowFold(section)) return;
    loader.parentNode.removeChild(loader);
    watchUntilNear(section, function () { injectLoader(root, formId); });
  });
})();
