(function () {
  "use strict";

  var FORM_URL =
    "https://docs.google.com/forms/d/e/1FAIpQLSdTbA-kC-rDoe3ASPYUE8o5Dx8zR-Sq9Yuxo9MdQVWfQpGTfA/formResponse";
  var TIMEOUT_MS = 12000;

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function enhance(root) {
    var form = root.querySelector(".inbox-signup-form");
    var thanks = root.querySelector(".inbox-signup-thanks");
    var error = root.querySelector(".inbox-signup-error");
    var button = form && form.querySelector('button[type="submit"]');
    if (!form || !thanks || !error || !button) return;

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      error.setAttribute("hidden", "");
      error.textContent = "";

      var email = form.querySelector('input[type="email"]');
      var address = email ? email.value.trim() : "";
      if (!isValidEmail(address)) {
        error.textContent = "Enter a valid email address and try again.";
        error.removeAttribute("hidden");
        if (email) email.focus();
        return;
      }
      if (typeof navigator.onLine === "boolean" && !navigator.onLine) {
        error.textContent =
          "You appear to be offline. Check your connection and try again.";
        error.removeAttribute("hidden");
        error.focus();
        return;
      }

      var params = new URLSearchParams();
      new FormData(form).forEach(function (value, key) {
        params.append(key, value);
      });

      var originalLabel = button.textContent;
      button.disabled = true;
      button.textContent = "Signing up...";

      var controller = new AbortController();
      var timer = setTimeout(function () {
        controller.abort();
      }, TIMEOUT_MS);

      fetch(FORM_URL, {
        method: "POST",
        mode: "no-cors",
        credentials: "omit",
        body: params,
        signal: controller.signal,
      })
        .then(function () {
          clearTimeout(timer);
          form.setAttribute("hidden", "");
          thanks.removeAttribute("hidden");
          if (typeof thanks.focus === "function") {
            thanks.focus();
          }
        })
        .catch(function () {
          clearTimeout(timer);
          button.disabled = false;
          button.textContent = originalLabel;
          error.textContent =
            "Something went wrong and we could not add you. Check your connection and try again.";
          error.removeAttribute("hidden");
          error.focus();
        });
    });
  }

  document.querySelectorAll(".inbox-signup").forEach(enhance);
})();
