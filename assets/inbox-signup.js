(function () {
  "use strict";

  var TITLE = "Subscribe to DYOR Weekly";

  function label(root) {
    var frames = root.querySelectorAll("iframe");
    for (var i = 0; i < frames.length; i++) {
      if (!frames[i].getAttribute("title")) {
        frames[i].setAttribute("title", TITLE);
      }
    }
  }

  document.querySelectorAll(".inbox-signup-embed").forEach(function (root) {
    label(root);
    new MutationObserver(function () {
      label(root);
    }).observe(root, { childList: true, subtree: true });
  });
})();
