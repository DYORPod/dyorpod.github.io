/* Stay Bullish embed loader. Finds #dyor-arcade and fills it with a same site iframe of the game.
   No cookies, no trackers, no network beyond the game's own static files, no audio until the player turns it on.
   The homepage now loads /arcade/embed.js, which shows launcher cards and mounts a game after Play. This file stays for older caches. */
(function () {
  // Prefer currentScript; under defer it is null, so fall back to the loader's own id, then a strict path match.
  var s = document.currentScript || document.getElementById('dyor-arcade-loader') || document.querySelector('script[src$="/stay-bullish/embed.js"]'), host = document.getElementById('dyor-arcade');
  if (!s || !host || host.getAttribute('data-ready')) return;
  if (host.querySelector('.dyor-arcade-slot')) return;
  host.setAttribute('data-ready', '1');
  // The loader's own query string is never passed through, so a host page cannot switch on test hooks.
  var base = s.src.split('?')[0].split('#')[0].replace(/embed\.js$/, '');

  function placeholder() {
    if (host.querySelector('iframe') || host.querySelector('.dyor-arcade-ph')) return;
    var ph = document.createElement('div');
    ph.className = 'dyor-arcade-ph';
    ph.setAttribute('aria-hidden', 'true');
    host.appendChild(ph);
  }

  function mount() {
    if (host.querySelector('iframe')) return;
    var ph = host.querySelector('.dyor-arcade-ph');
    var f = document.createElement('iframe');
    f.src = base + 'index.html?embed=1';
    // First party iframe. The game page has its own CSP. A sandbox with both allow-scripts and
    // allow-same-origin makes Chrome warn that the frame can drop its sandbox, so this loader
    // does not set one. Same origin keeps the shared arcade profile in localStorage.
    f.className = 'dyor-arcade-frame';
    f.title = 'Stay Bullish, a DYOR arcade game';
    f.loading = 'eager';
    f.setAttribute('allow', 'clipboard-write');
    f.setAttribute('referrerpolicy', 'no-referrer');
    host.appendChild(f);
    if (ph) ph.remove();
  }

  placeholder();
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      if (!entries.some(function (e) { return e.isIntersecting; })) return;
      io.disconnect();
      mount();
    }, { rootMargin: '280px 0px' });
    io.observe(host);
  } else {
    mount();
  }
})();
