// Hit-stop and the death beat. Reduced motion skips both.

export const HIT_STOP_MS = 50;
export const DEATH_BEAT_MS = 520;

export function feelMs(kind, reduced) {
  if (reduced) return 0;
  if (kind === 'hit') return HIT_STOP_MS;
  // Thrust presses stay immediate. A freeze here makes climb and glide feel late.
  if (kind === 'boost') return 0;
  if (kind === 'death') return DEATH_BEAT_MS;
  return 0;
}
