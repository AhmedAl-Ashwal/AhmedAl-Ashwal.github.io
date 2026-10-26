import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../lib/store.mjs';

test('store contract on memory store: strings, json values, ttl', async () => {
  const s = createStore({});
  assert.equal(s.kind, 'memory');
  assert.equal(await s.get('missing'), null);
  await s.set('a', { x: [1, 'two', null], y: true });
  assert.deepEqual(await s.get('a'), { x: [1, 'two', null], y: true });
  await s.set('n', 5);
  assert.equal(await s.get('n'), 5);
  assert.equal(await s.incr('n'), 6);
  assert.equal(await s.incr('fresh'), 1);
  assert.equal(await s.incr('fresh'), 2);
  assert.equal(await s.del('a'), 1);
  assert.equal(await s.del('a'), 0);
  assert.equal(await s.get('a'), null);

  await s.set('ttl', 'x', { ex: 1 });
  assert.equal(await s.expire('ttl', 1), 1);
  assert.equal(await s.expire('nokey', 1), 0);
  const realNow = Date.now;
  Date.now = () => realNow() + 5000;
  try {
    assert.equal(await s.get('ttl'), null, 'expired key is gone');
  } finally {
    Date.now = realNow;
  }
});

test('store contract on memory store: hashes', async () => {
  const s = createStore({});
  assert.deepEqual(await s.hgetall('h'), {});
  assert.equal(await s.hincrby('h', 'a', 2), 2);
  assert.equal(await s.hincrby('h', 'a', 3), 5);
  assert.equal(await s.hincrby('h', 'b', -1), -1);
  assert.deepEqual(await s.hgetall('h'), { a: 5, b: -1 });
});

test('store contract on memory store: lists keep newest first, ltrim and lrange with negatives', async () => {
  const s = createStore({});
  assert.deepEqual(await s.lrange('l', 0, -1), []);
  assert.equal(await s.lpush('l', { id: 1 }), 1);
  assert.equal(await s.lpush('l', { id: 2 }), 2);
  assert.equal(await s.lpush('l', { id: 3 }), 3);
  assert.deepEqual(await s.lrange('l', 0, -1), [{ id: 3 }, { id: 2 }, { id: 1 }]);
  assert.deepEqual(await s.lrange('l', 1, 1), [{ id: 2 }]);
  assert.deepEqual(await s.lrange('l', -2, -1), [{ id: 2 }, { id: 1 }]);
  await s.ltrim('l', 0, 1);
  assert.deepEqual(await s.lrange('l', 0, -1), [{ id: 3 }, { id: 2 }]);
  await s.ltrim('l', 5, 9);
  assert.deepEqual(await s.lrange('l', 0, -1), []);
});

test('store contract on memory store: sorted sets, sets, hyperloglog', async () => {
  const s = createStore({});
  assert.equal(await s.zadd('z', 10, 'a'), 1);
  await s.zadd('z', 30, 'c');
  await s.zadd('z', 20, 'b');
  assert.equal(await s.zadd('z', 25, 'a'), 0, 'update is not an add');
  assert.deepEqual(await s.zrevrange('z', 0, -1), ['c', 'a', 'b']);
  assert.deepEqual(await s.zrevrange('z', 0, 0), ['c']);
  assert.deepEqual(await s.zrevrange('none', 0, -1), []);

  assert.equal(await s.sadd('s', 'x'), 1);
  assert.equal(await s.sadd('s', 'x'), 0);
  await s.sadd('s', 'y');
  assert.equal(await s.scard('s'), 2);
  assert.equal(await s.scard('none'), 0);

  assert.equal(await s.pfadd('p1', 'a'), 1);
  assert.equal(await s.pfadd('p1', 'a'), 0);
  await s.pfadd('p1', 'b');
  await s.pfadd('p2', 'b');
  await s.pfadd('p2', 'c');
  assert.equal(await s.pfcount('p1'), 2);
  assert.equal(await s.pfcount('p1', 'p2'), 3);
  assert.equal(await s.pfcount('none'), 0);
});

test('store contract on memory store: pipeline runs commands in order and returns every result', async () => {
  const s = createStore({});
  const out = await s.pipeline((p) => {
    p.set('k', 1);
    p.incr('k');
    p.lpush('l', 'a');
    p.lpush('l', 'b');
    p.lrange('l', 0, -1);
    p.get('k');
  });
  assert.deepEqual(out, ['OK', 2, 1, 2, ['b', 'a'], 2]);
  assert.deepEqual(await s.pipeline(() => {}), []);
});

test('store: wrong type and non-integer incr are rejected', async () => {
  const s = createStore({});
  await s.set('str', 'abc');
  await assert.rejects(() => s.incr('str'));
  await s.lpush('lst', 1);
  await assert.rejects(() => s.get('lst'));
});

test('memory store persists to DEV_DATA_DIR and reloads', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aa-store-'));
  try {
    const a = createStore({ DEV_DATA_DIR: dir });
    await a.set('k', { v: 1 });
    await a.lpush('l', 'x');
    await a.zadd('z', 1, 'm');
    await a.sadd('s', 'q');
    await a.hincrby('h', 'f', 4);
    await new Promise((r) => setTimeout(r, 120));
    assert.ok(readFileSync(join(dir, 'store.json'), 'utf8').includes('"k"'));
    const b = createStore({ DEV_DATA_DIR: dir });
    assert.deepEqual(await b.get('k'), { v: 1 });
    assert.deepEqual(await b.lrange('l', 0, -1), ['x']);
    assert.deepEqual(await b.zrevrange('z', 0, -1), ['m']);
    assert.equal(await b.scard('s'), 1);
    assert.deepEqual(await b.hgetall('h'), { f: 4 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('upstash backend is chosen from env and speaks the REST protocol', async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body) });
    if (url.endsWith('/pipeline')) return new Response(JSON.stringify([{ result: 'OK' }, { result: JSON.stringify({ a: 1 }) }]), { status: 200 });
    if (JSON.parse(init.body)[0] === 'HGETALL') return new Response(JSON.stringify({ result: ['a', '2', 'b', 'x'] }), { status: 200 });
    return new Response(JSON.stringify({ result: JSON.stringify([1, 2]) }), { status: 200 });
  };
  try {
    for (const env of [
      { KV_REST_API_URL: 'https://kv.example/', KV_REST_API_TOKEN: 'tok' },
      { UPSTASH_REDIS_REST_URL: 'https://kv.example', UPSTASH_REDIS_REST_TOKEN: 'tok' },
    ]) {
      calls.length = 0;
      const s = createStore(env);
      assert.equal(s.kind, 'upstash');
      assert.deepEqual(await s.get('k'), [1, 2]);
      assert.deepEqual(calls[0], { url: 'https://kv.example', auth: 'Bearer tok', body: ['GET', 'k'] });
      assert.deepEqual(await s.hgetall('h'), { a: 2, b: 'x' });
      await s.set('k', { a: 1 }, { ex: 30 });
      assert.deepEqual(calls[2].body, ['SET', 'k', '{"a":1}', 'EX', 30]);
      const res = await s.pipeline((p) => {
        p.set('k', { a: 1 });
        p.get('k');
      });
      assert.deepEqual(res, ['OK', { a: 1 }]);
      assert.equal(calls[3].url, 'https://kv.example/pipeline');
      assert.deepEqual(calls[3].body, [['SET', 'k', '{"a":1}'], ['GET', 'k']]);
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('store extensions on memory store: sorted set removal and range by score', async () => {
  const s = createStore({});
  for (const [score, m] of [[10, 'a'], [20, 'b'], [30, 'c'], [40, 'd'], [50, 'e']]) await s.zadd('z', score, m);
  assert.equal(await s.zcard('z'), 5);
  assert.equal(await s.zcard('none'), 0);
  assert.deepEqual(await s.zrangebyscore('z', 20, 40), ['b', 'c', 'd'], 'inclusive, ascending');
  assert.deepEqual(await s.zrangebyscore('z', '-inf', '+inf'), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(await s.zrangebyscore('z', '-inf', '(30'), ['a', 'b'], 'exclusive upper bound');
  assert.deepEqual(await s.zrangebyscore('z', '(30', '+inf'), ['d', 'e'], 'exclusive lower bound');
  assert.deepEqual(await s.zrangebyscore('z', 0, 100, { offset: 1, count: 2 }), ['b', 'c']);
  assert.deepEqual(await s.zrangebyscore('z', 0, 100, { count: 2 }), ['a', 'b']);
  assert.deepEqual(await s.zrangebyscore('z', 0, 100, { offset: 3 }), ['d', 'e']);
  assert.deepEqual(await s.zrangebyscore('z', 60, 70), []);
  assert.deepEqual(await s.zrangebyscore('none', '-inf', '+inf'), []);

  assert.equal(await s.zrem('z', 'a'), 1);
  assert.equal(await s.zrem('z', 'a'), 0, 'already gone');
  assert.equal(await s.zrem('none', 'a'), 0);
  assert.equal(await s.zremrangebyscore('z', '-inf', 20), 1, 'removes b');
  assert.equal(await s.zremrangebyscore('z', '-inf', 20), 0);
  assert.deepEqual(await s.zrevrange('z', 0, -1), ['e', 'd', 'c']);

  for (const [score, m] of [[1, 'x'], [2, 'y'], [3, 'w']]) await s.zadd('r', score, m);
  assert.equal(await s.zremrangebyrank('r', 0, -4), 0, 'stop before start removes nothing (index cap with room left)');
  assert.equal(await s.zremrangebyrank('r', 0, -3), 1, 'lowest rank only: keeps the newest two');
  assert.deepEqual(await s.zrevrange('r', 0, -1), ['w', 'y']);
  assert.equal(await s.zremrangebyrank('r', 0, 5), 2, 'out of range stop is clamped');
  assert.equal(await s.zcard('r'), 0);
  assert.deepEqual(Object.keys(s.dump()).filter((k) => k === 'r'), [], 'an emptied sorted set disappears');
});

test('store extensions on memory store: lrem, llen, hlen, incrby', async () => {
  const s = createStore({});
  assert.equal(await s.llen('l'), 0);
  for (const v of [{ id: 1 }, 'a', { id: 2 }, 'a', { id: 1 }, 'a']) await s.lpush('l', v);
  assert.equal(await s.llen('l'), 6);
  assert.equal(await s.lrem('l', 0, { id: 1 }), 2, 'objects match by their JSON encoding, count 0 removes all');
  assert.equal(await s.lrem('l', 1, 'a'), 1, 'positive count removes from the head');
  assert.deepEqual(await s.lrange('l', 0, -1), ['a', { id: 2 }, 'a']);
  assert.equal(await s.lrem('l', 0, 'zzz'), 0);
  assert.equal(await s.lrem('none', 0, 'a'), 0);
  for (const v of ['t', 'u', 't']) await s.lpush('t', v);
  assert.equal(await s.lrem('t', -1, 't'), 1, 'negative count removes from the tail');
  assert.deepEqual(await s.lrange('t', 0, -1), ['t', 'u']);
  assert.equal(await s.lrem('l', 0, { id: 2 }), 1);
  assert.equal(await s.lrem('l', 0, 'a'), 2);
  assert.equal(await s.llen('l'), 0);
  assert.equal(Object.hasOwn(s.dump(), 'l'), false, 'an emptied list disappears');

  assert.equal(await s.hlen('h'), 0);
  await s.hincrby('h', 'a', 1);
  await s.hincrby('h', 'b', 2);
  await s.hincrby('h', 'a', 5);
  assert.equal(await s.hlen('h'), 2);

  assert.equal(await s.incrby('n', 5), 5);
  assert.equal(await s.incrby('n', -2), 3);
  assert.equal(await s.get('n'), 3);
});

test('store extensions on memory store: expire with NX only sets a missing ttl', async () => {
  const s = createStore({});
  await s.set('k', 1);
  assert.equal(Object.hasOwn(s.dump().k, 'exp'), false);
  assert.equal(await s.expire('k', 100, 'NX'), 1, 'no ttl yet');
  const first = s.dump().k.exp;
  assert.ok(first > Date.now() + 90_000 && first <= Date.now() + 100_000);
  assert.equal(await s.expire('k', 5000, 'NX'), 0, 'ttl already set: left alone');
  assert.equal(s.dump().k.exp, first);
  assert.equal(await s.expire('k', 5000), 1, 'plain expire still overwrites');
  assert.ok(s.dump().k.exp > first + 1_000_000);
  assert.equal(await s.expire('none', 10, 'NX'), 0);
  await assert.rejects(() => s.expire('k', 10, 'XX'), /expire mode/);

  // the same through a pipeline, as ratelimit and analytics use it
  const out = await s.pipeline((p) => {
    p.incr('c');
    p.expire('c', 60, 'NX');
    p.incr('c');
    p.expire('c', 60, 'NX');
  });
  assert.deepEqual(out, [1, 1, 2, 0]);
});

test('upstash backend sends the extension commands with the right arguments', async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  const answers = {
    ZRANGEBYSCORE: ['a', 'b'],
    LRANGE: [],
  };
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    const one = (cmd) => ({ result: Object.hasOwn(answers, cmd[0]) ? answers[cmd[0]] : 1 });
    return new Response(JSON.stringify(url.endsWith('/pipeline') ? body.map(one) : one(body)), { status: 200 });
  };
  try {
    const s = createStore({ KV_REST_API_URL: 'https://kv.example', KV_REST_API_TOKEN: 'tok' });
    assert.equal(await s.zrem('z', 'm'), 1);
    assert.deepEqual(await s.zrangebyscore('z', '-inf', '(5'), ['a', 'b']);
    assert.deepEqual(await s.zrangebyscore('z', 1, 9, { offset: 2, count: 5 }), ['a', 'b']);
    assert.deepEqual(await s.zrangebyscore('z', 1, 9, { count: 5 }), ['a', 'b']);
    await s.zremrangebyscore('z', '-inf', '(7');
    await s.zremrangebyrank('z', 0, -3);
    await s.zcard('z');
    await s.lrem('l', 0, { id: 'x' });
    await s.llen('l');
    await s.hlen('h');
    await s.incrby('n', -1);
    await s.expire('k', 30, 'NX');
    await s.expire('k', 30);
    assert.deepEqual(calls, [
      ['ZREM', 'z', 'm'],
      ['ZRANGEBYSCORE', 'z', '-inf', '(5'],
      ['ZRANGEBYSCORE', 'z', 1, 9, 'LIMIT', 2, 5],
      ['ZRANGEBYSCORE', 'z', 1, 9, 'LIMIT', 0, 5],
      ['ZREMRANGEBYSCORE', 'z', '-inf', '(7'],
      ['ZREMRANGEBYRANK', 'z', 0, -3],
      ['ZCARD', 'z'],
      ['LREM', 'l', 0, '{"id":"x"}'],
      ['LLEN', 'l'],
      ['HLEN', 'h'],
      ['INCRBY', 'n', -1],
      ['EXPIRE', 'k', 30, 'NX'],
      ['EXPIRE', 'k', 30],
    ]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('upstash errors reject and never expose the token', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'ERR boom' }), { status: 400 });
  try {
    const s = createStore({ KV_REST_API_URL: 'https://kv.example', KV_REST_API_TOKEN: 'secret-token' });
    await assert.rejects(
      () => s.get('k'),
      (e) => !String(e.message).includes('secret-token') && /store_http_400/.test(e.message),
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('store: srem removes one set member, and set with xx only overwrites an existing key', async () => {
  const s = createStore({});
  await s.sadd('s', 'a');
  await s.sadd('s', 'b');
  assert.equal(await s.srem('s', 'a'), 1);
  assert.equal(await s.srem('s', 'a'), 0, 'already gone');
  assert.equal(await s.srem('none', 'a'), 0);
  assert.equal(await s.scard('s'), 1);
  assert.equal(await s.srem('s', 'b'), 1);
  assert.equal(Object.hasOwn(s.dump(), 's'), false, 'an emptied set disappears');

  assert.equal(await s.set('x', { a: 1 }, { xx: true }), null, 'missing key: nothing is written');
  assert.equal(await s.get('x'), null);
  assert.equal(await s.set('x', { a: 1 }), 'OK');
  assert.equal(await s.set('x', { a: 2 }, { xx: true }), 'OK');
  assert.deepEqual(await s.get('x'), { a: 2 });
  assert.equal(await s.set('x', 3, { xx: true, ex: 60 }), 'OK');
  assert.ok(s.dump().x.exp > Date.now() + 50_000, 'xx combines with ex');
  await s.del('x');
  assert.deepEqual(await s.pipeline((p) => {
    p.set('y', 1, { xx: true });
    p.set('y', 1);
    p.set('y', 2, { xx: true });
    p.sadd('s2', 'm');
    p.srem('s2', 'm');
  }), [null, 'OK', 'OK', 1, 1]);
});

test('upstash backend sends SREM and SET ... XX and reads a missed XX as null', async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    const one = (cmd) => ({ result: cmd[0] === 'SET' && cmd.includes('XX') && cmd[1] === 'gone' ? null : cmd[0] === 'SET' ? 'OK' : 1 });
    return new Response(JSON.stringify(url.endsWith('/pipeline') ? body.map(one) : one(body)), { status: 200 });
  };
  try {
    const s = createStore({ KV_REST_API_URL: 'https://kv.example', KV_REST_API_TOKEN: 'tok' });
    assert.equal(await s.srem('s', 'm'), 1);
    assert.equal(await s.set('k', { a: 1 }, { xx: true }), 'OK');
    assert.equal(await s.set('gone', 1, { xx: true }), null);
    assert.equal(await s.set('k', 1, { ex: 30, xx: true }), 'OK');
    assert.deepEqual(await s.pipeline((p) => p.set('gone', 1, { xx: true })), [null]);
    assert.deepEqual(calls, [
      ['SREM', 's', 'm'],
      ['SET', 'k', '{"a":1}', 'XX'],
      ['SET', 'gone', '1', 'XX'],
      ['SET', 'k', '1', 'EX', 30, 'XX'],
      [['SET', 'gone', '1', 'XX']],
    ]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
