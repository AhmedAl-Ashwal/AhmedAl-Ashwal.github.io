import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../lib/store.mjs';
import { rateLimit, rateReset, rateStatus } from '../lib/ratelimit.mjs';

test('rateLimit blocks the 6th call and reports retryAfter', async () => {
  const s = createStore({});
  const now = 1_000_000;
  for (let i = 1; i <= 5; i++) {
    const r = await rateLimit(s, 'k', 5, 60, now);
    assert.equal(r.ok, true);
    assert.equal(r.remaining, 5 - i);
  }
  const blocked = await rateLimit(s, 'k', 5, 60, now + 10_000);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfter, 50);
});

test('rateLimit keys are independent and the window resets after it passes', async () => {
  const s = createStore({});
  for (let i = 0; i < 6; i++) await rateLimit(s, 'a', 5, 1);
  assert.equal((await rateLimit(s, 'b', 5, 1)).ok, true);
  const realNow = Date.now;
  Date.now = () => realNow() + 3000;
  try {
    assert.equal((await rateLimit(s, 'a', 5, 1)).ok, true, 'new window');
  } finally {
    Date.now = realNow;
  }
});

test('rateStatus does not count and rateReset clears', async () => {
  const s = createStore({});
  for (let i = 0; i < 5; i++) {
    assert.equal((await rateStatus(s, 'x', 5, 60)).ok, true);
    await rateLimit(s, 'x', 5, 60);
  }
  const st = await rateStatus(s, 'x', 5, 60);
  assert.equal(st.ok, false);
  assert.ok(st.retryAfter > 0 && st.retryAfter <= 60);
  assert.equal(Number(await s.get('rl:x')), 5, 'status did not increment');
  await rateReset(s, 'x');
  assert.equal((await rateStatus(s, 'x', 5, 60)).ok, true);
});

/** A memory store that logs every pipeline and rejects standalone incr/expire (they must travel together). */
function spyStore() {
  const inner = createStore({});
  const pipelines = [];
  const s = {
    ...inner,
    incr: () => Promise.reject(new Error('standalone incr')),
    expire: () => Promise.reject(new Error('standalone expire')),
    pipeline: (fn) =>
      inner.pipeline((p) => {
        const log = [];
        const spy = new Proxy(p, {
          get: (t, name) => (...args) => {
            log.push([name, ...args]);
            return t[name](...args);
          },
        });
        fn(spy);
        pipelines.push(log);
      }),
  };
  return { s, inner, pipelines };
}

test('rateLimit sends INCR and EXPIRE NX in ONE pipeline, so a key can never be left without a ttl', async () => {
  const { s, inner, pipelines } = spyStore();
  const first = await rateLimit(s, 'k', 5, 60, 1_000_000);
  assert.equal(first.ok, true);
  assert.deepEqual(pipelines[0], [['incr', 'rl:k'], ['expire', 'rl:k', 60, 'NX']]);
  assert.ok(inner.dump()['rl:k'].exp > Date.now(), 'the counter has a ttl');
  assert.equal(Number(await inner.get('rl:k')), 1);

  const second = await rateLimit(s, 'k', 5, 60, 1_000_000);
  assert.equal(second.remaining, 3);
  assert.deepEqual(pipelines[1], [['incr', 'rl:k'], ['expire', 'rl:k', 60, 'NX']], 'every call carries the NX expire');
});

test('rateLimit heals a counter that lost its ttl and keeps the result shape', async () => {
  const s = createStore({});
  await s.incr('rl:old'); // what a failed second call used to leave behind: a counter without ttl
  assert.equal(Object.hasOwn(s.dump()['rl:old'], 'exp'), false);
  const r = await rateLimit(s, 'old', 5, 60);
  assert.deepEqual(Object.keys(r).sort(), ['ok', 'remaining', 'retryAfter']);
  assert.equal(r.ok, true);
  assert.equal(r.remaining, 3);
  assert.ok(s.dump()['rl:old'].exp > Date.now(), 'the next call set the missing ttl');
  const blocked = await rateLimit(s, 'old', 1, 60);
  assert.deepEqual(blocked, { ok: false, remaining: 0, retryAfter: 60 }, 'no :t marker (healed key) falls back to the full window');
});

test('rateLimit never leaves a counter behind when the pipeline fails', async () => {
  const inner = createStore({});
  const s = { ...inner, pipeline: () => Promise.reject(new Error('store down')) };
  await assert.rejects(() => rateLimit(s, 'k', 5, 60), /store down/);
  assert.equal(Object.hasOwn(inner.dump(), 'rl:k'), false);
});
