import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_THEME_IDS, pickTheme } from '../lib/theme-router.mjs';

const all = DEFAULT_THEME_IDS;
const settings = { default: 'cinematic', enabled: all, switcher: true };

test('pickTheme precedence: query > cookie > default > cinematic', () => {
  assert.deepEqual(pickTheme({ query: 'neon', cookie: 'bench', settings }), { id: 'neon', setCookie: true, source: 'query' });
  assert.equal(pickTheme({ query: 'neon', cookie: 'neon', settings }).setCookie, false, 'cookie already matches');
  assert.deepEqual(pickTheme({ cookie: 'bench', settings }), { id: 'bench', setCookie: false, source: 'cookie' });
  assert.deepEqual(pickTheme({ settings: { ...settings, default: 'ledger' } }), { id: 'ledger', setCookie: false, source: 'default' });
  assert.equal(pickTheme({ settings: { ...settings, default: 'nope' } }).id, 'cinematic');
  assert.equal(pickTheme({}).id, 'cinematic');
  assert.equal(pickTheme({ query: { theme: 'aurora' }, settings }).id, 'aurora', 'accepts a query object');
});

test('pickTheme: unknown or disabled ids are ignored and fall back to the default without a loop', () => {
  const s = { default: 'ledger', enabled: ['ledger', 'bench'], switcher: true };
  for (const bad of ['neon', 'missing', '../etc', '', null, undefined, 42]) {
    const r = pickTheme({ query: bad, cookie: bad, settings: s });
    assert.equal(r.id, 'ledger');
    assert.equal(r.setCookie, false, 'a bad cookie is not rewritten, so there is nothing to redirect');
  }
  // cinematic disabled and no valid default: first enabled
  assert.equal(pickTheme({ cookie: 'cinematic', settings: { default: 'zzz', enabled: ['bench', 'ledger'] } }).id, 'bench');
});

test('pickTheme: random picks among enabled themes and asks for a cookie', () => {
  const s = { default: 'random', enabled: ['ledger', 'bench', 'neon'] };
  assert.deepEqual(pickTheme({ settings: s, random: () => 0 }), { id: 'ledger', setCookie: true, source: 'random' });
  assert.equal(pickTheme({ settings: s, random: () => 0.5 }).id, 'bench');
  assert.equal(pickTheme({ settings: s, random: () => 0.99999 }).id, 'neon');
  assert.equal(pickTheme({ settings: s, random: () => 1 }).id, 'neon', 'out of range random is clamped');
  assert.equal(pickTheme({ settings: s, random: () => NaN }).id, 'ledger');
  // a returning visitor with a valid cookie is never re-randomised
  const again = pickTheme({ cookie: 'neon', settings: s, random: () => 0 });
  assert.deepEqual(again, { id: 'neon', setCookie: false, source: 'cookie' });
  // a stale cookie re-randomises once and then sticks
  const stale = pickTheme({ cookie: 'aurora', settings: s, random: () => 0 });
  assert.equal(stale.setCookie, true);
  assert.equal(pickTheme({ cookie: stale.id, settings: s, random: () => 0.9 }).id, stale.id);
});

test('pickTheme: missing or empty settings use all nine themes', () => {
  assert.equal(pickTheme({ query: 'blueprint', settings: null }).id, 'blueprint');
  assert.equal(pickTheme({ query: 'blueprint', settings: { enabled: [] } }).id, 'blueprint');
});
