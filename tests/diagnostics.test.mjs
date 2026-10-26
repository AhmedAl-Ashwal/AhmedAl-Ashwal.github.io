import './helpers/test-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../lib/store.mjs';
import { runDiagnostics } from '../lib/diagnostics.mjs';

const probe = createStore({});
const METHODS = Object.keys(probe).filter((k) => typeof probe[k] === 'function' && !['clear', 'dump'].includes(k));

test('runDiagnostics passes every store method on the memory store and cleans up after itself', async () => {
  const store = createStore({});
  const out = await runDiagnostics(store);
  assert.deepEqual(out.checks.filter((c) => !c.ok), []);
  assert.equal(out.ok, true);
  assert.equal(out.store, 'memory');
  const covered = new Set(out.checks.map((c) => c.name));
  for (const m of METHODS) assert.ok(covered.has(m), `${m} has a check`);
  assert.ok(covered.has('cleanup'));
  assert.ok(METHODS.length >= 25);
  assert.deepEqual(Object.keys(store.dump()), [], 'every diagnostics key was deleted');
});

test('the result has the documented shape: kind, ok, and name/ok/ms per check (error only on failure)', async () => {
  const out = await runDiagnostics(createStore({}));
  assert.deepEqual(Object.keys(out).sort(), ['checks', 'ok', 'store']);
  for (const c of out.checks) {
    assert.deepEqual(Object.keys(c).sort(), ['ms', 'name', 'ok'], c.name);
    assert.ok(Number.isInteger(c.ms) && c.ms >= 0, `${c.name} ms`);
  }
  assert.equal(new Set(out.checks.map((c) => c.name)).size, out.checks.length, 'one check per name');
});

test('ms comes from the injected clock', async () => {
  let t = 0;
  const out = await runDiagnostics(createStore({}), { now: () => (t += 7) });
  for (const c of out.checks) assert.ok(c.ms >= 7 && c.ms % 7 === 0, `${c.name} took ${c.ms}`);
  const flat = await runDiagnostics(createStore({}), { now: () => 100 });
  assert.ok(flat.checks.every((c) => c.ms === 0));
});

test('every key it writes starts with the prefix (diag:<random>: by default) and is deleted again', async () => {
  const seen = new Set();
  const spy = (real) => ({
    ...real,
    set: async (k, ...a) => (seen.add(k), real.set(k, ...a)),
    incr: async (k) => (seen.add(k), real.incr(k)),
    sadd: async (k, ...a) => (seen.add(k), real.sadd(k, ...a)),
  });
  const a = createStore({});
  await runDiagnostics(spy(a));
  assert.ok(seen.size > 5);
  const prefixes = new Set([...seen].map((k) => k.split(':').slice(0, 2).join(':')));
  assert.equal(prefixes.size, 1, 'one run, one prefix');
  assert.match([...seen][0], /^diag:[0-9a-f]{12}:/);
  assert.deepEqual(Object.keys(a.dump()), []);

  seen.clear();
  const b = createStore({});
  await runDiagnostics(spy(b), { prefix: 'custom:run1:' });
  assert.ok([...seen].every((k) => k.startsWith('custom:run1:')));
  assert.deepEqual(Object.keys(b.dump()), []);
});

test('a failing check is reported with a short message and does not hide the others; it still cleans up', async () => {
  const real = createStore({});
  const broken = { ...real, srem: async () => 'yes', brandNew: async () => 1 };
  const out = await runDiagnostics(broken);
  assert.equal(out.ok, false);
  const failed = out.checks.filter((c) => !c.ok).map((c) => c.name).sort();
  assert.deepEqual(failed, ['brandNew', 'srem']);
  assert.ok(out.checks.find((c) => c.name === 'get').ok, 'the others still run');
  assert.ok(out.checks.find((c) => c.name === 'cleanup').ok);
  assert.match(out.checks.find((c) => c.name === 'brandNew').error, /no check/);
  assert.deepEqual(Object.keys(real.dump()), [], 'it cleans up even when a check fails');
});

test('error messages are one line, at most 160 characters, and never carry URLs, hosts or tokens', async () => {
  const token = 'AbCdEf0123456789AbCdEf0123456789XyZ';
  const real = createStore({});
  const nasty = [
    `fetch failed: https://eu1-fancy-12345.upstash.io/pipeline Bearer ${token}\nsecond line ${token}`,
    `connect ECONNREFUSED eu1-fancy-12345.upstash.io http://127.0.0.1:1/ ${'x'.repeat(400)}`,
    `plain ${'word '.repeat(80)}`,
  ];
  for (const message of nasty) {
    const out = await runDiagnostics({ ...real, srem: async () => { throw new Error(message); } });
    const err = out.checks.find((c) => c.name === 'srem').error;
    assert.ok(err.length > 0 && err.length <= 160, `length ${err.length}`);
    assert.ok(!/\n/.test(err));
    assert.ok(!/https?:|upstash\.io|127\.0\.0\.1|AbCdEf0123/i.test(err), err);
  }
  const secret = 'hunter2-hunter2';
  const redacted = await runDiagnostics({ ...real, srem: async () => { throw new Error(`${'y'.repeat(150)} ${secret}`); } }, { redact: [secret, 'abc'] });
  assert.ok(!redacted.checks.find((c) => c.name === 'srem').error.includes('hunter2'), 'redacted before the message is cut');
  const kept = await runDiagnostics({ ...real, srem: async () => { throw new Error('abc is too short to scrub'); } }, { redact: ['abc'] });
  assert.match(kept.checks.find((c) => c.name === 'srem').error, /^abc is/, 'values under 8 characters are left alone');
  const strange = await runDiagnostics({ ...real, srem: async () => { throw 'a string, not an Error'; } });
  assert.match(strange.checks.find((c) => c.name === 'srem').error, /a string/);
});

test('an unreachable store gives one connect failure instead of a wall of timeouts', async () => {
  const real = createStore({});
  let calls = 0;
  const down = {
    ...real,
    kind: 'upstash',
    get: async () => {
      calls += 1;
      throw new Error('store_http_401: WRONGPASS');
    },
  };
  const out = await runDiagnostics(down);
  assert.equal(out.store, 'upstash');
  assert.equal(out.ok, false);
  assert.equal(out.checks.length, 1);
  assert.equal(out.checks[0].name, 'connect');
  assert.equal(out.checks[0].ok, false);
  assert.match(out.checks[0].error, /WRONGPASS/);
  assert.equal(calls, 1);
});
