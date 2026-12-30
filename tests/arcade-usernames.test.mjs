// Run: node --test tests/arcade-usernames.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { PASS, BLOCK, INVALID, RESERVED } from './username-cases.mjs';
import { checkUsername, USERNAME_RE } from '../arcade/shared/username-rules.js';

// Browsers accept versioned module URLs; let Node load the same files.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && /\.js\?v=/.test(specifier)) {
      return nextResolve(specifier.split('?')[0], context);
    }
    return nextResolve(specifier, context);
  }
});
const sb = await import('../arcade/stay-bullish/js/username.js');
const rw = await import('../arcade/rocket-watch/leaderboard-ui.js');
const profile = await import('../arcade/shared/profile.js');
const saves = await import('../arcade/stay-bullish/js/save.js');
const token = 'A'.repeat(43);
function memory() {
  const m = new Map();
  return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k,v) => m.set(k,String(v)), removeItem: (k) => m.delete(k) };
}

test('both games and the shared rules accept ordinary names', () => {
  for (const name of PASS) {
    const expected = checkUsername(name);
    assert.equal(expected.ok, true, name);
    for (const [game, validate] of [['Stay Bullish', sb.validateUsername], ['Rocket Watch', rw.validateUsername]]) {
      const r = validate(name);
      assert.equal(r.ok, true, game + ': ' + name);
      assert.equal(r.username, expected.username, game + ': ' + name);
    }
    assert.equal(USERNAME_RE.test(sb.boardLabel({ username: expected.username })), true, name);
  }
});
test('both games block profanity, slurs, bigotry and evasions', () => {
  for (const name of BLOCK) {
    for (const validate of [sb.validateUsername, rw.validateUsername]) {
      assert.deepEqual(validate(name), { ok: false, error: 'blocked' }, name);
    }
  }
});
test('both games reject invalid names', () => {
  for (const name of INVALID) {
    assert.equal(sb.validateUsername(name).ok, false, JSON.stringify(name));
    assert.equal(rw.validateUsername(name).ok, false, JSON.stringify(name));
  }
});
test('new and existing usernames persist across games and saves', () => {
  for (const name of ['Ana Maria', 'Zoë', 'Ana.Maria', 'Mike_22']) {
    const store = memory();
    const game = rw.createLeaderboard({ storage: store });
    assert.equal(game.setUsername(name).ok, true, name);
    assert.equal(profile.readProfile(store).username, name);
    assert.equal(saves.load(store).username, name);
    profile.patchProfile({ username: name, playerToken: token }, store);
    assert.equal(profile.readProfile(store).username, name);
    assert.equal(rw.createLeaderboard({ storage: store }).getIdentity().username, name);
  }
  assert.equal(sb.namesMatch('ZOË', 'zoë'), true);
});
test('typing preserves spaces and accents while removing HTML and controls', () => {
  assert.equal(sb.sanitizeUsernameInput('Ana '), 'Ana ');
  assert.equal(sb.sanitizeUsernameInput('<i>Zoë</i>\u0000'), 'Zoë');
  for (const path of [
    '../arcade/stay-bullish/js/main.js',
    '../arcade/rocket-watch/leaderboard-ui.js'
  ]) {
    const text = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.equal(text.includes(".replace(/[^A-Za-z0-9_-]/g, '')"), false, path);
    assert.equal(text.includes('sanitizeUsernameInput('), true, path);
  }
});
test('shared rules match the Worker when its checkout is available', (t) => {
  const dir = process.env.DYOR_WORKER_DIR || new URL('../../worker/', import.meta.url).pathname;
  const path = dir.replace(/\/?$/, '/') + 'src/names.js';
  if (!existsSync(path)) return t.skip('Worker checkout not available');
  assert.equal(readFileSync(path, 'utf8'), readFileSync(new URL('../arcade/shared/username-rules.js', import.meta.url), 'utf8'));
});

test('both games reject reserved names and impersonation variants', () => {
  for (const name of RESERVED) {
    for (const validate of [sb.validateUsername, rw.validateUsername]) {
      assert.deepEqual(validate(name), { ok: false, error: 'reserved' }, name);
    }
  }
});
