/* Homepage arcade loader. Builds a DYOR Arcade launcher box with matched game cards.
   Game iframes mount only after Play, then expand in place. Playback continues
   through the shared DYOR audio engine and sticky mini-player. No cookies, no trackers. */
(function () {
  var host = document.getElementById('dyor-arcade');
  if (!host || host.getAttribute('data-ready')) return;
  host.setAttribute('data-ready', '1');

  var GAMES = [
    {
      id: 'stay-bullish',
      title: 'Stay Bullish',
      iframeTitle: 'Stay Bullish, a DYOR arcade game',
      src: '/arcade/stay-bullish/index.html?embed=1&v=096',
      page: '/arcade/stay-bullish/',
      pitch: 'Hold to climb, let go to glide. Dodge hazards and grab Research Sparks.',
      art: '/arcade/stay-bullish/art/hub-card.webp',
      artFallback: '/arcade/stay-bullish/art/hub-card.webp',
      artW: 1200,
      artH: 480
    },
    {
      id: 'rocket-watch',
      title: 'Rocket Watch',
      iframeTitle: 'Rocket Watch, a DYOR arcade game',
      src: '/arcade/rocket-watch/index.html?embed=1&v=096',
      page: '/arcade/rocket-watch/',
      pitch: 'Place research towers and hold the line against waves of noise and FUD.',
      art: '/arcade/rocket-watch/art/title-hero.webp',
      artFallback: '/arcade/rocket-watch/art/title-hero.webp',
      artW: 1200,
      artH: 480
    }
  ];

  var expanded = null;
  var frames = {};
  var stage = null;
  var stageFrame = null;
  var closeBtn = null;
  var stageInView = true;
  var lastViewportW = 0;
  var lastStageW = 0;
  var lastStageH = 0;
  var lastHeaderH = -1;
  var lastMiniH = -1;

  function gameById(id) {
    for (var i = 0; i < GAMES.length; i++) if (GAMES[i].id === id) return GAMES[i];
    return null;
  }

  function isMobileViewport() {
    return window.innerWidth <= 820 || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function syncMetrics(force) {
    var header = document.querySelector('header');
    var mini = document.querySelector('[data-dyor-mini]');
    var headerH = header ? Math.ceil(header.getBoundingClientRect().height) : 0;
    var miniH = mini && !mini.hidden && !mini.classList.contains('dyor-mini-docked') ? Math.ceil(mini.getBoundingClientRect().height) : 0;
    var changed = headerH !== lastHeaderH || miniH !== lastMiniH;
    if (headerH !== lastHeaderH) {
      lastHeaderH = headerH;
      document.documentElement.style.setProperty('--arcade-header-h', headerH + 'px');
    }
    if (miniH !== lastMiniH) {
      lastMiniH = miniH;
      document.documentElement.style.setProperty('--dyor-mini-h', miniH + 'px');
    }
    sizeStage(force === true || changed);
  }

  function stageAvailWidth() {
    var box = host.querySelector('.dyor-arcade-box');
    if (!box) return Math.max(280, host.clientWidth || stage.clientWidth || 320);
    var cs = getComputedStyle(box);
    var pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    return Math.max(280, box.clientWidth - pad);
  }

  function sizeStage(force) {
    if (!stage || !expanded) {
      lastViewportW = 0;
      lastStageW = 0;
      lastStageH = 0;
      return;
    }
    // On mobile/touch viewports, ignore vertical-only innerHeight changes (such as iOS Safari's collapsible URL bar)
    // so scrolling never mutates stage height or reallocates the game canvas mid-fling.
    if (!force && lastViewportW > 0 && window.innerWidth === lastViewportW && isMobileViewport()) {
      return;
    }
    var desktop = window.matchMedia && window.matchMedia('(min-width: 821px)').matches;
    var availW = stageAvailWidth();
    var headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--arcade-header-h')) || 72;
    var miniH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dyor-mini-h')) || 0;
    // Desktop: the 86px reserve already leaves a gap above the sticky mini-player, which made the
    // height-limited stage clip Stay Bullish's Stars/Sparks/Best row. Give ~48px of that reserve back
    // while the mini-player is visible so the row fits and the stage still ends above the mini-player.
    var desktopNow = window.matchMedia && window.matchMedia('(min-width: 821px)').matches;
    var miniPad = 0;
    var availH = Math.max(280, window.innerHeight - headerH - miniH + miniPad - 86);
    var w, h;
    if (desktop) {
      w = Math.min(availW, 1000);
      h = Math.round(w * 10 / 16);
      if (h > availH) {
        h = availH;
        w = Math.min(availW, Math.round(h * 16 / 10));
      }
    } else {
      w = availW;
      h = Math.max(320, availH);
    }
    lastViewportW = window.innerWidth;
    if (w !== lastStageW || h !== lastStageH) {
      lastStageW = w;
      lastStageH = h;
      stage.style.width = w + 'px';
      stage.style.height = h + 'px';
      stage.style.maxWidth = '100%';
    }
    if (stageFrame) {
      stageFrame.style.width = '100%';
      stageFrame.style.height = '100%';
    }
  }

  function mount(game) {
    if (!stage || !game) return;
    if (frames[game.id]) {
      stageFrame = frames[game.id];
      return;
    }
    var f = document.createElement('iframe');
    f.src = game.src;
    f.className = 'dyor-arcade-frame';
    f.title = game.iframeTitle;
    f.loading = 'eager';
    f.setAttribute('allow', 'clipboard-write');
    f.setAttribute('referrerpolicy', 'no-referrer');
    f.setAttribute('data-game', game.id);
    f.addEventListener('load', function () {
      tellVisibility(f, expanded === game.id && !f.hidden && stageInView);
    });
    stage.appendChild(f);
    frames[game.id] = f;
    stageFrame = f;
  }

  function tellVisibility(frame, visible) {
    if (!frame || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage({ source: 'dyor-arcade', type: 'embed-visibility', visible: !!visible }, location.origin);
    } catch (err) { /* iframe can ignore */ }
  }

  function showFrame(id) {
    for (var key in frames) {
      if (!Object.prototype.hasOwnProperty.call(frames, key)) continue;
      var show = !!id && key === id;
      frames[key].hidden = !show;
      tellVisibility(frames[key], show && stageInView);
    }
  }

  function setExpanded(id) {
    expanded = id || null;
    document.body.classList.toggle('arcade-expanded', !!expanded);
    host.classList.toggle('is-expanded', !!expanded);
    var box = host.querySelector('.dyor-arcade-box');
    if (box) box.classList.toggle('is-expanded', !!expanded);
    if (stage) stage.hidden = !expanded;
    if (closeBtn) closeBtn.hidden = !expanded;
    var grid = host.querySelector('.dyor-arcade-grid');
    var head = host.querySelector('.dyor-arcade-head');
    if (grid) grid.hidden = !!expanded;
    if (head) head.hidden = !!expanded;
    lastViewportW = 0;
    lastStageW = 0;
    lastStageH = 0;
    if (expanded) {
      stageInView = true;
      var game = gameById(expanded);
      mount(game);
      showFrame(expanded);
      if (closeBtn) closeBtn.setAttribute('aria-expanded', 'true');
    } else {
      showFrame(null);
      if (closeBtn) closeBtn.setAttribute('aria-expanded', 'false');
    }
    syncMetrics(true);
    if (expanded) {
      host.scrollIntoView({ block: 'start' });
      requestAnimationFrame(function () { syncMetrics(true); });
    } else {
      host.scrollIntoView({ block: 'start' });
      requestAnimationFrame(function () { syncMetrics(true); });
    }
  }

  function card(game) {
    var article = document.createElement('article');
    article.className = 'dyor-arcade-card';
    article.setAttribute('data-game', game.id);

    var art = document.createElement('div');
    art.className = 'dyor-arcade-art';
    var picture = document.createElement('picture');
    if (game.art !== game.artFallback) {
      var source = document.createElement('source');
      source.srcset = game.art;
      source.type = 'image/webp';
      picture.appendChild(source);
    }
    var img = document.createElement('img');
    img.src = game.artFallback;
    img.alt = '';
    img.width = game.artW;
    img.height = game.artH;
    img.decoding = 'async';
    img.loading = 'lazy';
    picture.appendChild(img);
    art.appendChild(picture);

    var body = document.createElement('div');
    body.className = 'dyor-arcade-card-body';
    var title = document.createElement('h3');
    title.textContent = game.title;
    var pitch = document.createElement('p');
    pitch.textContent = game.pitch;
    var actions = document.createElement('div');
    actions.className = 'dyor-arcade-card-actions';
    var play = document.createElement('button');
    play.type = 'button';
    play.className = 'dyor-arcade-play';
    play.setAttribute('data-arcade-play', game.id);
    play.textContent = 'Play';
    var more = document.createElement('a');
    more.className = 'dyor-arcade-open';
    more.href = game.page;
    more.textContent = 'Open full page';
    actions.appendChild(play);
    actions.appendChild(more);
    body.appendChild(title);
    body.appendChild(pitch);
    body.appendChild(actions);
    article.appendChild(art);
    article.appendChild(body);
    return article;
  }

  function build() {
    host.innerHTML = '';
    host.classList.add('dyor-arcade-shell');
    var box = document.createElement('section');
    box.className = 'dyor-arcade-box';
    box.setAttribute('aria-labelledby', 'dyor-arcade-title');

    var head = document.createElement('header');
    head.className = 'dyor-arcade-head';
    var eyebrow = document.createElement('a');
    eyebrow.href = '/arcade/';
    eyebrow.className = 'eyebrow';
    eyebrow.id = 'dyor-arcade-title';
    eyebrow.textContent = 'DYOR Arcade';
    var sub = document.createElement('p');
    sub.className = 'dyor-arcade-sub';
    sub.textContent = 'Free browser games. Play while you listen.';
    head.appendChild(eyebrow);
    head.appendChild(sub);

    var grid = document.createElement('div');
    grid.className = 'dyor-arcade-grid';
    for (var i = 0; i < GAMES.length; i++) grid.appendChild(card(GAMES[i]));

    var bar = document.createElement('div');
    bar.className = 'dyor-arcade-bar';
    closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'dyor-arcade-close';
    closeBtn.setAttribute('data-arcade-close', '1');
    closeBtn.setAttribute('aria-expanded', 'false');
    closeBtn.hidden = true;
    closeBtn.textContent = 'Close';
    bar.appendChild(closeBtn);

    stage = document.createElement('div');
    stage.className = 'dyor-arcade-stage';
    stage.hidden = true;

    box.appendChild(head);
    box.appendChild(grid);
    box.appendChild(bar);
    box.appendChild(stage);
    host.appendChild(box);

    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        var inView = false;
        for (var j = 0; j < entries.length; j++) {
          if (entries[j].isIntersecting) { inView = true; break; }
        }
        if (inView === stageInView) return;
        stageInView = inView;
        if (expanded && frames[expanded] && !frames[expanded].hidden) {
          tellVisibility(frames[expanded], stageInView);
        }
      }, { rootMargin: '120px 0px' }).observe(stage);
    }
  }

  host.addEventListener('click', function (e) {
    var play = e.target.closest && e.target.closest('[data-arcade-play]');
    if (play) {
      setExpanded(play.getAttribute('data-arcade-play'));
      return;
    }
    var close = e.target.closest && e.target.closest('[data-arcade-close]');
    if (close) setExpanded(null);
  });

  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin) return;
    var data = e.data;
    if (!data || data.source !== 'dyor-arcade') return;
    if (data.type === 'expand' && data.game) setExpanded(data.game);
    else if (data.type === 'collapse') setExpanded(null);
    else if (data.type === 'scroll' && typeof data.dy === 'number' && isFinite(data.dy)) {
      window.scrollBy({ top: data.dy, left: 0, behavior: 'instant' });
    }
  });

  window.addEventListener('resize', syncMetrics);
  window.addEventListener('dyor:mini-change', function () { syncMetrics(true); });
  if (window.ResizeObserver) {
    var mini = document.querySelector('[data-dyor-mini]');
    if (mini) new ResizeObserver(syncMetrics).observe(mini);
    new ResizeObserver(syncMetrics).observe(host);
  }
  var miniWatch = document.querySelector('[data-dyor-mini]');
  if (miniWatch && window.MutationObserver) {
    new MutationObserver(syncMetrics).observe(miniWatch, { attributes: true, attributeFilter: ['hidden'] });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && expanded) setExpanded(null);
  });

  build();
  syncMetrics();
})();
