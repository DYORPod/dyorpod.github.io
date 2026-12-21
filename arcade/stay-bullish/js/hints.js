// One gameplay hint at a time. Later hints wait until the one on screen finishes,
// so tutorial lines and warnings never stack into a pile.

export function createHintQueue(life) {
  const hold = typeof life === 'number' ? life : 2.15;
  const seen = new Set();
  const q = [];
  let current = null;
  return {
    offer(id, text) {
      const line = String(text || '').trim();
      if (!line || seen.has(id)) return false;
      seen.add(id);
      q.push(line);
      return true;
    },
    tick(dt) {
      const step = typeof dt === 'number' && dt > 0 ? dt : 0;
      if (!current) {
        const text = q.shift();
        if (text) current = { text, t: 0, life: hold };
      } else {
        current.t += step;
        if (current.t >= current.life) {
          current = null;
          const text = q.shift();
          if (text) current = { text, t: 0, life: hold };
        }
      }
      return current;
    },
    get current() { return current; },
    get waiting() { return q.length; },
    reset() { seen.clear(); q.length = 0; current = null; },
  };
}

// Move a popup off the rocket body and below the HUD band.
export function clearCallout(x, y, rocketX, top, bot) {
  let cx = x;
  let cy = y;
  const near = Math.abs(cx - rocketX) < 74;
  if (near) cx = Math.min(336, rocketX + 86);
  const floor = top + 46;
  const ceil = bot - 28;
  if (cy < floor) cy = floor;
  if (cy > ceil) cy = ceil;
  if (near && Math.abs(cy - y) < 8) cy = Math.min(ceil, Math.max(floor, y + 34));
  return { x: cx, y: cy };
}
