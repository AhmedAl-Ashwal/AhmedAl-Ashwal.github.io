import './helpers/test-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { S, summarize } from '../admin/js/lib/diagnostics-ui.js';

const env = (over = {}) => ({ redisConfigured: true, adminPasswordSet: true, adminPasswordLongEnough: true, sessionSecretSet: true, sessionSecretLongEnough: true, production: true, ...over });
const answer = (over = {}) => ({
  store: 'upstash',
  ok: true,
  checks: [{ name: 'get', ok: true, ms: 12 }, { name: 'cleanup', ok: true, ms: 30 }],
  env: env(),
  time: '2026-10-26T10:00:00.000Z',
  ...over,
});

test('every string has a non-empty en and ar, and both use the same {placeholders}', () => {
  const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const [key, pair] of Object.entries(S)) {
    assert.deepEqual(Object.keys(pair).sort(), ['ar', 'en'], key);
    assert.ok(pair.en.trim() && pair.ar.trim(), key);
    assert.equal(holes(pair.en), holes(pair.ar), key);
  }
  for (const key of ['d.title', 'd.run', 'd.allGood', 'd.needsAttention', 'd.env.redis', 'd.env.password', 'd.env.secret']) assert.ok(S[key], key);
});

test('summarize: a healthy answer is ok with every setting ticked', () => {
  const vm = summarize(answer());
  assert.equal(vm.ok, true);
  assert.equal(vm.store, 'upstash');
  assert.equal(vm.memory, false);
  assert.equal(vm.passed, 2);
  assert.equal(vm.failedChecks, 0);
  assert.equal(vm.failedItems, 0);
  assert.deepEqual(vm.items.map((i) => [i.id, i.ok]), [['redis', true], ['password', true], ['secret', true], ['production', true]]);
  assert.equal(vm.at, Date.parse('2026-10-26T10:00:00.000Z'));
});

test('summarize: a failed store command makes it need attention and keeps its message', () => {
  const vm = summarize(answer({ ok: false, checks: [{ name: 'get', ok: true, ms: 3 }, { name: 'zadd', ok: false, ms: 9, error: 'zadd: expected 1, got 0' }] }));
  assert.equal(vm.ok, false);
  assert.equal(vm.failedChecks, 1);
  assert.equal(vm.passed, 1);
  assert.equal(vm.checks[1].error, 'zadd: expected 1, got 0');
});

test('summarize: the memory store needs attention and explains why, even when every command passes', () => {
  const vm = summarize(answer({ store: 'memory', env: env({ redisConfigured: false }) }));
  assert.equal(vm.memory, true);
  assert.equal(vm.ok, false);
  const redis = vm.items.find((i) => i.id === 'redis');
  assert.equal(redis.ok, false);
  assert.equal(redis.fix, 'd.fix.redis');
  assert.match(S['d.fix.redis'].en, /KV_REST_API_URL/);
  assert.match(S['d.store.memoryWarn'].en, /cold start/);
});

test('summarize: missing and too-short password or secret get different explanations', () => {
  const item = (over, id) => summarize(answer({ env: env(over) })).items.find((i) => i.id === id);
  assert.equal(item({ adminPasswordSet: false, adminPasswordLongEnough: false }, 'password').fix, 'd.fix.passwordMissing');
  assert.equal(item({ adminPasswordLongEnough: false }, 'password').fix, 'd.fix.passwordShort');
  assert.equal(item({ sessionSecretSet: false, sessionSecretLongEnough: false }, 'secret').fix, 'd.fix.secretMissing');
  assert.equal(item({ sessionSecretLongEnough: false }, 'secret').fix, 'd.fix.secretShort');
  for (const key of ['d.fix.passwordMissing', 'd.fix.passwordShort', 'd.fix.secretMissing', 'd.fix.secretShort']) assert.ok(S[key]);
  assert.equal(summarize(answer({ env: env({ adminPasswordLongEnough: false }) })).ok, false);
  assert.equal(summarize(answer({ env: env({ sessionSecretLongEnough: false }) })).failedItems, 1);
});

test('summarize: a preview or local run is information, not a failure', () => {
  const vm = summarize(answer({ env: env({ production: false }) }));
  assert.equal(vm.ok, true);
  const prod = vm.items.find((i) => i.id === 'production');
  assert.deepEqual([prod.ok, prod.info], [false, true]);
});

test('summarize: an unreachable store (one connect failure) and junk answers', () => {
  const down = summarize(answer({ ok: false, checks: [{ name: 'connect', ok: false, ms: 6001, error: 'store_http_401: WRONGPASS' }] }));
  assert.equal(down.ok, false);
  assert.equal(down.checks.length, 1);
  assert.equal(summarize(answer({ checks: [] })).ok, false, 'nothing was checked');
  for (const junk of [null, undefined, 'x', 5, [], {}, { checks: [] }, { checks: 'no', env: {} }, { env: {} }]) assert.equal(summarize(junk), null);
  const odd = summarize({ store: 'weird', checks: [null, { name: 'a', ok: 'yes', ms: 'slow' }], env: {} });
  assert.equal(odd.store, 'other');
  assert.deepEqual(odd.checks, [{ name: 'a', ok: false, ms: 0, error: '' }], 'only a real true counts as a pass');
});
