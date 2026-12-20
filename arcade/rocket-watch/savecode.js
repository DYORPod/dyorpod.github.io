// Save code codec (pure, no DOM): RW1-<checksum>-<base64url payload>. Works in the browser and in Node.
import * as S from './sim.js';

export function checksum(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
export function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64decode(str) {
  let t = str.replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  const bin = atob(t);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
export function encodeSaveCode(data) {
  const payload = JSON.stringify(data);
  return 'RW1-' + checksum(payload) + '-' + b64encode(payload);
}
// Returns { ok: true, data, state } or { ok: false, error }
export function decodeSaveCode(code) {
  const clean = String(code || '').replace(/\s+/g, '');
  const m = /^RW1-([0-9a-z]+)-([A-Za-z0-9_-]+)$/.exec(clean);
  if (!m) return { ok: false, error: 'That is not a Rocket Watch save code. It should start with RW1.' };
  let payload, data;
  try { payload = b64decode(m[2]); data = JSON.parse(payload); } catch (e) { return { ok: false, error: 'This save code is damaged and could not be read.' }; }
  if (checksum(payload) !== m[1]) return { ok: false, error: 'This save code failed its integrity check. It may be damaged or edited.' };
  if (!data || data.v !== 1 || data.sim !== S.SIM_VERSION) return { ok: false, error: 'This save code is from a different game version.' };
  let state = null;
  const bad = { ok: false, error: 'This save code is damaged and could not be read.' };
  if (data.state !== undefined && data.state !== null) {
    if (typeof data.state !== 'string' || data.state.length > 4000000) return bad;
    try { state = S.deserialize(data.state); } catch (e) { state = null; }
    if (!state) return bad;
  }
  // meta and profile are optional, but must be well formed when present
  if (data.meta !== undefined && data.meta !== null) {
    const m = data.meta;
    if (typeof m !== 'object' || Array.isArray(m)) return bad;
    if (m.speed !== undefined && ![1, 2, 3].includes(m.speed)) return bad;
    if (m.autoWave !== undefined && typeof m.autoWave !== 'boolean') return bad;
    if (m.imported !== undefined && typeof m.imported !== 'boolean') return bad;
    for (const k of ['dayKey', 'dayLabel']) if (m[k] !== undefined && m[k] !== null && (typeof m[k] !== 'string' || m[k].length > 40)) return bad;
  }
  if (data.profile !== undefined && data.profile !== null) {
    const pr = data.profile;
    if (typeof pr !== 'object' || Array.isArray(pr)) return bad;
    if (pr.endlessUnlocked !== undefined && typeof pr.endlessUnlocked !== 'boolean') return bad;
    if (pr.endlessBest !== undefined && !(typeof pr.endlessBest === 'number' && Number.isInteger(pr.endlessBest) && pr.endlessBest >= 0 && pr.endlessBest <= 100000)) return bad;
    if (pr.best !== undefined && pr.best !== null) {
      if (typeof pr.best !== 'object' || Array.isArray(pr.best)) return bad;
      for (const k of Object.keys(pr.best)) {
        const v = pr.best[k];
        if (!['daily', 'free', 'endless'].includes(k)) return bad;
        if (!v || typeof v !== 'object' || Array.isArray(v)) return bad;
        if (!(typeof v.score === 'number' && Number.isFinite(v.score) && v.score >= 0 && v.score <= 1e9)) return bad;
        if (v.wave !== undefined && !(typeof v.wave === 'number' && Number.isInteger(v.wave) && v.wave >= 0 && v.wave <= 100000)) return bad;
      }
    }
  }
  return { ok: true, data, state };
}
