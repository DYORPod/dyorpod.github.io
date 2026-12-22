/* Homepage arcade loader. Mounts Stay Bullish and Rocket Watch as same site iframes
   in a side by side pair, and expands either game in place so the Sunday player
   stays visible and usable. No cookies, no trackers. */
(function () {
  var host = document.getElementById('dyor-arcade');
  if (!host || host.getAttribute('data-ready')) return;
  host.setAttribute('data-ready', '1');

  var GAMES = [
    { id: 'stay-bullish', title: 'Stay Bullish, a DYOR arcade game', src: '/arcade/stay-bullish/index.html?embed=1' },
    { id: 'rocket-watch', title: 'Rocket Watch, a DYOR arcade game', src: '/arcade/rocket-watch/index.html?embed=1' }
  ];

  var expanded = null;
  var frames = {};

  function slot(id) { return host.querySelector('[data-game="' + id + '"]'); }

  function placeholder(stage) {
    if (stage.querySelector('iframe') || stage.querySelector('.dyor-arcade-ph')) return;
    var ph = document.createElement('div');
    ph.className = 'dyor-arcade-ph';
    ph.setAttribute('aria-hidden', 'true');
    stage.appendChild(ph);
  }

  function mount(game) {
    var root = slot(game.id);
    if (!root) return;
    var stage = root.querySelector('.dyor-arcade-stage');
    if (!stage || stage.querySelector('iframe')) return;
    var ph = stage.querySelector('.dyor-arcade-ph');
    var f = document.createElement('iframe');
    f.src = game.src;
    f.className = 'dyor-arcade-frame';
    f.title = game.title;
    f.loading = 'eager';
    f.setAttribute('allow', 'clipboard-write');
    f.setAttribute('referrerpolicy', 'no-referrer');
    stage.appendChild(f);
    frames[game.id] = f;
    if (ph) ph.remove();
  }

  function mountAll() {
    for (var i = 0; i < GAMES.length; i++) mount(GAMES[i]);
  }

  function syncMetrics() {
    var header = document.querySelector('header');
    var player = document.querySelector('.hero > .sunplay');
    var headerH = header ? Math.ceil(header.getBoundingClientRect().height) : 0;
    var playerH = player ? Math.ceil(player.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--arcade-header-h', headerH + 'px');
    document.documentElement.style.setProperty('--arcade-player-h', playerH + 'px');
  }

  function setExpanded(id) {
    expanded = id || null;
    document.body.classList.toggle('arcade-expanded', !!expanded);
    host.classList.toggle('is-expanded', !!expanded);
    for (var i = 0; i < GAMES.length; i++) {
      var root = slot(GAMES[i].id);
      if (!root) continue;
      var on = expanded === GAMES[i].id;
      root.classList.toggle('is-expanded', on);
      root.hidden = !!(expanded && !on);
      var btn = root.querySelector('[data-arcade-expand]');
      if (btn) {
        btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        btn.textContent = on ? 'Close' : 'Expand';
      }
    }
    syncMetrics();
    if (expanded) {
      window.scrollTo(0, 0);
      requestAnimationFrame(syncMetrics);
    }
  }

  function build() {
    host.innerHTML = '';
    host.classList.add('dyor-arcade-pair');
    for (var i = 0; i < GAMES.length; i++) {
      var game = GAMES[i];
      var article = document.createElement('article');
      article.className = 'dyor-arcade-slot';
      article.setAttribute('data-game', game.id);
      var stage = document.createElement('div');
      stage.className = 'dyor-arcade-stage';
      var bar = document.createElement('div');
      bar.className = 'dyor-arcade-bar';
      var expand = document.createElement('button');
      expand.type = 'button';
      expand.className = 'dyor-arcade-expand';
      expand.setAttribute('data-arcade-expand', game.id);
      expand.setAttribute('aria-expanded', 'false');
      expand.textContent = 'Expand';
      bar.appendChild(expand);
      article.appendChild(stage);
      article.appendChild(bar);
      host.appendChild(article);
      placeholder(stage);
    }
  }

  host.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-arcade-expand]');
    if (!btn) return;
    var id = btn.getAttribute('data-arcade-expand');
    if (expanded === id) setExpanded(null);
    else {
      mountAll();
      setExpanded(id);
    }
  });

  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin) return;
    var data = e.data;
    if (!data || data.source !== 'dyor-arcade') return;
    if (data.type === 'expand' && data.game) {
      mountAll();
      setExpanded(data.game);
    } else if (data.type === 'collapse') {
      setExpanded(null);
    }
  });

  window.addEventListener('resize', syncMetrics);
  if (window.ResizeObserver) {
    var player = document.querySelector('.hero > .sunplay');
    if (player) new ResizeObserver(syncMetrics).observe(player);
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && expanded) setExpanded(null);
  });

  build();
  syncMetrics();
  mountAll();
})();
