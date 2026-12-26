// Shared DYOR Arcade Leaderboard client (/arcade/leaderboard/).
// Strict CSP: zero inline styles, zero DOM style mutations, textContent only, username format re-validated client-side.

const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,14}[A-Za-z0-9]$|^[A-Za-z0-9]{3}$/;
const POLL_MS = 5000;
const FETCH_TIMEOUT_MS = 5000;
const LIMIT = 25;

const $ = (id) => document.getElementById(id);

function configuredApiBase() {
  const localPage = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (localPage) {
    const qp = new URLSearchParams(location.search).get('api');
    if (qp) {
      try {
        const u = new URL(qp, location.origin);
        if (u.origin === location.origin) return u.origin + u.pathname.replace(/\/$/, '');
      } catch {}
    }
  }
  const meta = document.querySelector('meta[name="arcade-board-api"]');
  const raw = meta ? String(meta.getAttribute('content') || '').trim() : '';
  if (!raw) return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && !(localPage && u.protocol === 'http:')) return '';
    return u.origin;
  } catch {
    return '';
  }
}

function readLocalUsername() {
  try {
    const rawProfile = localStorage.getItem('dyor.arcade.profile');
    if (rawProfile) {
      const p = JSON.parse(rawProfile);
      if (p && typeof p.username === 'string' && p.username.trim()) return p.username.trim();
    }
    const rawSb = localStorage.getItem('dyor-stay-bullish-v1-user');
    if (rawSb) {
      const s = JSON.parse(rawSb);
      if (s && typeof s.username === 'string' && s.username.trim()) return s.username.trim();
    }
    const rawRw = localStorage.getItem('rw.lb.username');
    if (rawRw) {
      const r = JSON.parse(rawRw);
      if (r && typeof r.username === 'string' && r.username.trim()) return r.username.trim();
    }
  } catch {}
  return '';
}

function safeName(raw) {
  const s = String(raw || '').trim();
  return USERNAME_RE.test(s) ? s : 'Player';
}

function formatScore(n) {
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)).toLocaleString('en-US') : '0';
}

function formatTime(ms, isDaily) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  try {
    const d = new Date(ms);
    if (isDaily) {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Los_Angeles',
        hour: 'numeric',
        minute: '2-digit',
      }).format(d) + ' PT';
    }
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      month: 'short',
      day: 'numeric',
    }).format(d);
  } catch {
    return '';
  }
}

function formatReset(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const totalMin = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? 'Resets in ' + h + 'h ' + m + 'm' : 'Resets in ' + m + 'm';
}

function clearNode(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function renderColumn(bodyEl, col, { game, isDaily, myHandleLower, playHref }) {
  clearNode(bodyEl);

  if (!col || col.status !== 'ok') {
    const box = document.createElement('div');
    box.className = 'lb-state-box';
    const tag = document.createElement('span');
    tag.className = 'lb-degraded-tag';
    tag.textContent = 'Offline';
    const msg = document.createElement('p');
    msg.className = 'lb-msg';
    msg.textContent = 'This board is offline right now. Try again soon.';
    box.appendChild(tag);
    box.appendChild(msg);
    bodyEl.appendChild(box);
    return;
  }

  const entries = Array.isArray(col.entries) ? col.entries : [];
  if (entries.length === 0) {
    const box = document.createElement('div');
    box.className = 'lb-state-box';
    const msg = document.createElement('p');
    msg.className = 'lb-msg';
    msg.textContent = 'No scores yet. Be the first.';
    box.appendChild(msg);
    const hint = document.createElement('p');
    hint.className = 'lb-msg lb-empty-hint';
    hint.textContent = 'Finish a Daily or Endless run and choose a username to appear here.';
    box.appendChild(hint);
    bodyEl.appendChild(box);
    return;
  }

  const ol = document.createElement('ol');
  ol.className = 'lb-list';

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const rank = Number.isInteger(e.rank) ? e.rank : i + 1;
    const uname = safeName(e.username || e.initials);
    const isYou = Boolean(myHandleLower) && uname.toLowerCase() === myHandleLower;

    const li = document.createElement('li');
    li.className = isYou ? 'lb-row lb-row-you' : 'lb-row';

    const rankSpan = document.createElement('span');
    rankSpan.className = rank <= 3 ? 'lb-rank lb-rank-' + rank : 'lb-rank';
    rankSpan.textContent = '#' + rank;

    const userWrap = document.createElement('div');
    userWrap.className = 'lb-user-wrap';
    const userSpan = document.createElement('span');
    userSpan.className = 'lb-user';
    userSpan.textContent = uname;
    userWrap.appendChild(userSpan);

    if (isYou) {
      const youTag = document.createElement('span');
      youTag.className = 'lb-you-tag';
      youTag.textContent = 'You';
      userWrap.appendChild(youTag);
    }

    const stat = document.createElement('div');
    stat.className = 'lb-stat';
    const scoreSpan = document.createElement('span');
    scoreSpan.className = 'lb-score';
    scoreSpan.textContent = formatScore(e.score);
    stat.appendChild(scoreSpan);

    const extraSpan = document.createElement('span');
    extraSpan.className = 'lb-extra';
    if (game === 'rw') {
      extraSpan.textContent = Number.isInteger(e.wave) ? 'Wave ' + e.wave : '';
    } else {
      extraSpan.textContent = formatTime(e.at, isDaily);
    }
    if (extraSpan.textContent) stat.appendChild(extraSpan);

    li.appendChild(rankSpan);
    li.appendChild(userWrap);
    li.appendChild(stat);
    ol.appendChild(li);
  }

  bodyEl.appendChild(ol);
}

const apiBase = configuredApiBase();
const qpInit = new URLSearchParams(location.search);
let currentView = qpInit.get('view') === 'alltime' ? 'alltime' : 'today';
let currentMobileGame = qpInit.get('game') === 'rw' ? 'rw' : 'sb';
let pollTimer = null;
let inFlight = false;

function syncTabs() {
  const isToday = currentView === 'today';
  $('tab-today').classList.toggle('is-active', isToday);
  $('tab-today').setAttribute('aria-selected', String(isToday));
  $('tab-alltime').classList.toggle('is-active', !isToday);
  $('tab-alltime').setAttribute('aria-selected', String(!isToday));

  $('sub-sb').textContent = isToday ? 'Daily Run' : 'All Time · Endless';
  $('sub-rw').textContent = isToday ? 'Daily Run' : 'All Time · Freeplay';

  const isSb = currentMobileGame === 'sb';
  $('mtab-sb').classList.toggle('is-active', isSb);
  $('mtab-sb').setAttribute('aria-selected', String(isSb));
  $('mtab-rw').classList.toggle('is-active', !isSb);
  $('mtab-rw').setAttribute('aria-selected', String(!isSb));
  $('lb-grid').setAttribute('data-mobile-game', currentMobileGame);
}

async function fetchBoard() {
  if (inFlight) return;
  inFlight = true;
  const isDaily = currentView === 'today';
  const sb = isDaily ? 'daily' : 'endless';
  const rw = isDaily ? 'daily' : 'alltime';
  const myHandleLower = readLocalUsername().toLowerCase();

  if (!apiBase) {
    renderColumn($('body-sb'), null, { game: 'sb', isDaily, myHandleLower, playHref: '/arcade/stay-bullish/' });
    renderColumn($('body-rw'), null, { game: 'rw', isDaily, myHandleLower, playHref: '/arcade/rocket-watch/' });
    $('lb-status').textContent = 'Leaderboard is offline right now.';
    $('lb-reset').hidden = true;
    $('lb-retry').hidden = false;
    inFlight = false;
    return;
  }

  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS) : 0;

  try {
    const url = apiBase + '/v1/arcade/board?sb=' + sb + '&rw=' + rw + '&limit=' + LIMIT;
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: ctl ? ctl.signal : undefined,
    });
    if (!res.ok) throw new Error('http_' + res.status);
    const data = await res.json();
    if (!data || !data.ok || !data.columns) throw new Error('bad_payload');

    const sbCol = data.columns.stayBullish;
    const rwCol = data.columns.rocketWatch;
    renderColumn($('body-sb'), sbCol, { game: 'sb', isDaily, myHandleLower, playHref: '/arcade/stay-bullish/' });
    renderColumn($('body-rw'), rwCol, { game: 'rw', isDaily, myHandleLower, playHref: '/arcade/rocket-watch/' });

    const sbDown = !sbCol || sbCol.status !== 'ok';
    const rwDown = !rwCol || rwCol.status !== 'ok';
    const anyDegraded = sbDown || rwDown;
    if (sbDown && rwDown) {
      $('lb-status').textContent = 'Both boards are offline right now.';
    } else if (sbDown) {
      $('lb-status').textContent = 'Partial update. Stay Bullish is offline right now.';
    } else if (rwDown) {
      $('lb-status').textContent = 'Partial update. Rocket Watch is offline right now.';
    } else {
      $('lb-status').textContent = isDaily ? 'Live Daily boards · For fun' : 'All time boards · For fun';
    }
    $('lb-retry').hidden = !anyDegraded;

    const resetMs = isDaily ? (sbCol?.resetsInMs || rwCol?.resetsInMs || 0) : 0;
    const resetText = formatReset(resetMs);
    $('lb-reset').textContent = resetText;
    $('lb-reset').hidden = !resetText;
  } catch {
    renderColumn($('body-sb'), null, { game: 'sb', isDaily, myHandleLower, playHref: '/arcade/stay-bullish/' });
    renderColumn($('body-rw'), null, { game: 'rw', isDaily, myHandleLower, playHref: '/arcade/rocket-watch/' });
    $('lb-status').textContent = 'Leaderboard is offline right now. Try again soon.';
    $('lb-reset').hidden = true;
    $('lb-retry').hidden = false;
  } finally {
    if (timer) clearTimeout(timer);
    inFlight = false;
  }
}

function schedulePoll() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (!document.hidden) fetchBoard();
  }, POLL_MS);
}

$('tab-today').addEventListener('click', () => {
  if (currentView === 'today') return;
  currentView = 'today';
  syncTabs();
  fetchBoard();
});
$('tab-alltime').addEventListener('click', () => {
  if (currentView === 'alltime') return;
  currentView = 'alltime';
  syncTabs();
  fetchBoard();
});
$('mtab-sb').addEventListener('click', () => {
  currentMobileGame = 'sb';
  syncTabs();
});
$('mtab-rw').addEventListener('click', () => {
  currentMobileGame = 'rw';
  syncTabs();
});
$('lb-retry').addEventListener('click', () => fetchBoard());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) fetchBoard();
});

syncTabs();
fetchBoard();
schedulePoll();
