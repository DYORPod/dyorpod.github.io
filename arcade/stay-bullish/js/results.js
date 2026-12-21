// Headline number on the results card.
// A cleared world level keeps the carried run total. A failed world level shows the attempt,
// same as Endless, so a first level never reads as a giant zero above a real level score.

export function resultsHeadline(opts) {
  const o = opts || {};
  const score = Number.isFinite(o.score) ? o.score : 0;
  const carry = Number.isFinite(o.carry) ? o.carry : 0;
  if (o.mode === 'campaign' && o.cleared) return carry + score;
  return score;
}
