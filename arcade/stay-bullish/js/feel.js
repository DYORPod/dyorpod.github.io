// Hit-stop and the death beat. Reduced motion skips both.

export const HIT_STOP_MS = 50;
export const BOOST_STOP_MS = 40;
export const DEATH_BEAT_MS = 520;

export function feelMs(kind, reduced) {
  if (reduced) return 0;
  if (kind === 'hit') return HIT_STOP_MS;
  if (kind === 'boost') return BOOST_STOP_MS;
  if (kind === 'death') return DEATH_BEAT_MS;
  return 0;
}
