// LeaderboardAdapter: the contract the game talks to.
// Phase 1 ships LocalLeaderboard (this device only, no network).
// Phase 6 (only after Sentinel's review and the owner's OK) adds a Cloudflare Workers + D1 adapter with the same methods:
//   startRun({ game, mode, levelId })                      -> { runId, seed, issuedAt, sig }
//   finishRun({ runId, sig, nickname, score, elapsedMs, summary, log }) -> { accepted, rank }
//   getTopScores({ game, mode, period, key, limit })       -> [{ rank, nickname, score, date }]
// The server re-simulates "log" (ticks where thrust flipped) with sim.js to verify the score.

export const NICK_RE = /^[A-Za-z0-9_]{1,12}$/;
// Names nobody may claim, matched after leetspeak folding with underscores removed, so the owner's handle with an underscore is caught too.
const RESERVED = ['dyor', 'admin', 'mod', 'official', 'staff', 'petey', 'peteyk', 'peter', 'knochel']; // guardrail-allow: reserved-names
export function cleanNickname(raw) {
  const s = String(raw || '').trim().slice(0, 12);
  if (!NICK_RE.test(s)) return null;
  const norm = s.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/_/g, '');
  if (RESERVED.some((w) => norm.includes(w))) return null;
  return s.toUpperCase();
}

export class LocalLeaderboard {
  constructor(getSave, persist) { this.getSave = getSave; this.persist = persist; this.kind = 'local'; }
  async startRun({ mode, levelId }) { return { runId: 'local' + Date.now().toString(36), seed: null, issuedAt: Date.now(), sig: null, mode, levelId }; }
  async finishRun({ mode, key, nickname, score }) {
    const s = this.getSave();
    const list = mode === 'daily' ? (s.boards.daily[key] = s.boards.daily[key] || []) : s.boards.endless;
    const entry = { nickname: nickname || 'YOU', score, date: Date.now() };
    list.push(entry); list.sort((a, b) => b.score - a.score); list.splice(10);
    this.persist();
    return { accepted: true, rank: list.indexOf(entry) + 1 || null };
  }
  async getTopScores({ mode, key, limit }) {
    const s = this.getSave();
    const list = mode === 'daily' ? (s.boards.daily[key] || []) : s.boards.endless;
    return list.slice(0, limit || 10).map((e, i) => ({ rank: i + 1, nickname: e.nickname, score: e.score, date: e.date }));
  }
}
export function createLeaderboard(getSave, persist) { return new LocalLeaderboard(getSave, persist); }
