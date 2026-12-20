/* Stay Bullish embed loader. Finds #dyor-arcade and fills it with a same site iframe of the game.
   No cookies, no trackers, no network beyond the game's own static files, no audio until the player turns it on. */
(function () {
  // Prefer currentScript; under defer it is null, so fall back to the loader's own id, then a strict path match.
  var s = document.currentScript || document.getElementById('dyor-arcade-loader') || document.querySelector('script[src$="/stay-bullish/embed.js"]'), host = document.getElementById('dyor-arcade');
  if (!s || !host || host.getAttribute('data-ready')) return;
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
    // Scripts plus same origin (localStorage needs it). A user tap may leave for /arcade/ or DYOR Weekly,
    // or open Share score to X in a new tab. That tab is not sandboxed, so X can load. No unprompted navigation, forms, or downloads.
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-top-navigation-by-user-activation allow-popups allow-popups-to-escape-sandbox');
    f.title = 'Stay Bullish, a DYOR arcade game';
    f.loading = 'eager';
    f.setAttribute('allow', 'clipboard-write');
    f.setAttribute('referrerpolicy', 'no-referrer');
    f.style.cssText = 'display:block;width:100%;max-width:400px;aspect-ratio:3/4;height:auto;border:0;border-radius:20px;background:#061821;margin:0 auto;color-scheme:dark;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none';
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
