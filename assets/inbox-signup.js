(function () {
  "use strict";

  function enhance(root) {
    var form = root.querySelector(".inbox-signup-form");
    var frame = root.querySelector(".inbox-signup-frame");
    var thanks = root.querySelector(".inbox-signup-thanks");
    if (!form || !frame || !thanks) return;

    var submitted = false;

    form.addEventListener("submit", function () {
      submitted = true;
    });

    frame.addEventListener("load", function () {
      if (!submitted) return;
      form.setAttribute("hidden", "");
      thanks.removeAttribute("hidden");
      if (typeof thanks.focus === "function") {
        thanks.focus();
      }
    });
  }

  document.querySelectorAll(".inbox-signup").forEach(enhance);
})();
