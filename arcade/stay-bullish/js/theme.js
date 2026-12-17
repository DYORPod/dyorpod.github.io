// THEME and SPRITES: the one place Reel's art and motion plug in.
// Palette mirrors dyorpod.com assets/site.css and reel-style.md. No off brand colors.
export const THEME = {
  palette: {
    deep: '#040F14', bg: '#061821', bg2: '#0A2630', el: '#0E2F3A', path: '#16404C',
    mark: '#0BA3A8', brand: '#13A9A6', bright: '#31D1C6', gold: '#E4B048',
    coral: '#FF6F61', pink: '#F472B6', violet: '#B39DFF', blue: '#60A5FA', emerald: '#34D399',
    t1: '#F5FAFA', t2: '#A8BCC1',
  },
  fonts: { display: '"Space Grotesk", system-ui, sans-serif', body: 'Inter, system-ui, sans-serif' },
  motion: { flameFrameMs: 90, sparkleFrameMs: 80, hitFrameMs: 80, tiltUpDeg: 20, tiltDownDeg: -25, tiltSettleMs: 120, shakePx: 3, shakeMs: 140 },
  particles: { exhaustPerTick: 2, collectBurst: 10, hitBurst: 16, max: 260, reducedMotionScale: 0.3 },
  rocketSize: 58,
};

// Every drawable key maps to an SVG. Swap a path to swap the art; sizes, anchors and hitboxes live in code.
const F = 'sprites/final/';
export const SPRITES = {
  rocket: F + 'rockets/rocket-o.svg',
  spark: F + 'common/spark-1.svg', shield: F + 'common/shield-pickup-1.svg',
  star: F + 'ui/star-earned.svg', starEmpty: F + 'ui/star-empty.svg', lock: F + 'ui/node-locked.svg',
  nodeOpen: F + 'ui/node-open-1.svg', nodeCleared: F + 'ui/node-cleared.svg', nodeBossOpen: F + 'ui/node-boss-open.svg', nodeBossCleared: F + 'ui/node-boss-cleared.svg',
  mark: F + 'brand/mark-rocket-o.svg',
};

export function loadSprites(onEach) {
  const out = {};
  const jobs = Object.entries(SPRITES).map(([k, src]) => new Promise((res) => {
    const img = new Image();
    img.onload = () => { out[k] = img; if (onEach) onEach(k); res(); };
    img.onerror = () => res(); // Vector fallback is drawn instead.
    img.src = src;
  }));
  return Promise.all(jobs).then(() => out);
}
