// Your Bests on the arcade hub. Reads scores already saved on this device. No network.
(function () {
  var grid = document.getElementById('bests-grid');
  var empty = document.getElementById('bests-empty');
  var root = document.getElementById('your-bests');
  if (!grid || !root) return;

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }
  function num(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? Math.round(v) : 0; }
  function fmt(n) { return n.toLocaleString('en-US'); }

  var sb = read('dyor-stay-bullish-v1') || {};
  var endless = sb.endless || {};
  var rw = read('dyor-rocket-watch-best-v1') || {};
  var rwEndless = 0;
  try { rwEndless = +localStorage.getItem('dyor-rocket-watch-endless-best-v1') || 0; } catch (e) { rwEndless = 0; }

  var cards = [
    ['Stay Bullish best', num(sb.bestScore)],
    ['Stay Bullish endless', num(endless.best)],
    ['Rocket Watch daily', rw.daily && num(rw.daily.score)],
    ['Rocket Watch freeplay', rw.free && num(rw.free.score) || (rw.freeplay && num(rw.freeplay.score))],
    ['Rocket Watch endless wave', rwEndless > 0 ? rwEndless : 0],
  ];
  var any = false;
  for (var i = 0; i < cards.length; i++) {
    var label = cards[i][0], value = cards[i][1] || 0;
    if (!value) continue;
    any = true;
    var card = document.createElement('div');
    card.className = 'arc-best';
    var name = document.createElement('span');
    name.textContent = label;
    var score = document.createElement('b');
    score.textContent = fmt(value);
    card.appendChild(name);
    card.appendChild(score);
    grid.appendChild(card);
  }
  if (any) root.classList.add('has-scores');
  else if (empty) empty.hidden = false;
})();
