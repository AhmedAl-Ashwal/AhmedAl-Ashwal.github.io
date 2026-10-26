// Store diagnostics: runs EVERY method the app uses (lib/store.mjs) against throw-away keys `<prefix>*`, checks the
// documented return types, deletes what it created and reports one check per method. Shared by the admin
// "System check" (lib/handlers/admin-diagnostics.mjs) and the first-deploy CLI (scripts/smoke-store.mjs).
//
// This is the one place the REST command encoding and result decoding meet a real Redis: the unit tests only cover
// the memory store. Adding a method to the store without a check here makes the run (and the tests) fail.
// Messages that leave this module never carry a URL, a host or a token (see `safeMessage`).
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

/** Properties of the store object that are not store commands. */
const NOT_COMMANDS = new Set(['kind', 'clear', 'dump']);
const SWEEP_CHUNK = 100;
const MAX_ERROR = 160;
/** Secrets shorter than this are not scrubbed: they would also hit ordinary words, and no real secret is that short. */
const MIN_REDACT = 8;

/**
 * One line of an error, safe to show: the exact `redact` values, URLs, Upstash hosts, `Bearer ...` and long
 * token-like runs are replaced, and the result is cut to 160 characters.
 * @param {unknown} err
 * @param {string[]} [redact] secret values that must never appear in the message
 */
export function safeMessage(err, redact = []) {
  let raw = err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
  for (const secret of redact) if (typeof secret === 'string' && secret.length >= MIN_REDACT) raw = raw.split(secret).join('[redacted]');
  const line = raw
    .split(/\r?\n/)[0]
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, '[url]')
    .replace(/\b[\w.-]+\.upstash\.io\b(?::\d+)?/gi, '[host]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/[A-Za-z0-9_+/=-]{32,}/g, '[redacted]')
    .trim();
  const text = line || 'unknown error';
  return text.length > MAX_ERROR ? `${text.slice(0, MAX_ERROR - 1)}…` : text;
}

function eq(actual, expected, what) {
  try {
    assert.deepStrictEqual(actual, expected);
  } catch {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

/**
 * Run the checks against `store`. The checks use separate keys, so they run side by side: a full run is about
 * ten round trips deep instead of about a hundred and fifty, which keeps it inside a 10 s function.
 * @param {any} store a store from createStore
 * @param {{prefix?: string, now?: () => number, redact?: string[]}} [opts] prefix of every key the run creates
 *   (default `diag:<random>:`); now is a clock in milliseconds (default performance.now), for tests; redact lists
 *   secret values to strip from error messages
 * @returns {Promise<{store: string, ok: boolean, checks: {name: string, ok: boolean, ms: number, error?: string}[]}>}
 *   one check per store method in run order, then `cleanup`; just `connect` when the store cannot be reached
 */
export async function runDiagnostics(store, { prefix = `diag:${randomBytes(6).toString('hex')}:`, now = () => performance.now(), redact = [] } = {}) {
  const made = new Set();
  const key = (name) => {
    const k = prefix + name;
    made.add(k);
    return k;
  };

  /** One check per store method; the name is the method name. Each uses its own keys. */
  const checks = {
    async get() {
      const k = key('get');
      eq(await store.get(k), null, 'a missing key');
      await store.set(k, { a: [1, 'two', null], b: true });
      eq(await store.get(k), { a: [1, 'two', null], b: true }, 'a JSON value round trip');
      await store.set(k, 'plain text');
      eq(await store.get(k), 'plain text', 'a string');
      await store.set(k, 5);
      eq(await store.get(k), 5, 'a number');
    },
    async set() {
      const k = key('set');
      eq(await store.set(k, { x: 1 }), 'OK', 'set');
      const withTtl = key('set:ex');
      eq(await store.set(withTtl, 'v', { ex: 60 }), 'OK', 'set with ex');
      eq(await store.expire(withTtl, 120, 'NX'), 0, 'ex leaves a ttl (EXPIRE NX finds one)');
      const xx = key('set:xx');
      eq(await store.set(xx, 1, { xx: true }), null, 'set xx on a missing key');
      eq(await store.get(xx), null, 'set xx must not create the key');
      await store.set(xx, 1);
      eq(await store.set(xx, 2, { xx: true }), 'OK', 'set xx on an existing key');
      eq(await store.get(xx), 2, 'set xx overwrote the value');
      eq(await store.set(xx, 3, { xx: true, ex: 60 }), 'OK', 'set xx with ex');
      eq(await store.expire(xx, 120, 'NX'), 0, 'xx + ex leaves a ttl');
    },
    async del() {
      const k = key('del');
      await store.set(k, 1);
      eq(await store.del(k), 1, 'del an existing key');
      eq(await store.del(k), 0, 'del a missing key');
      eq(await store.get(k), null, 'the key is gone');
    },
    async incr() {
      const k = key('incr');
      eq(await store.incr(k), 1, 'first incr');
      eq(await store.incr(k), 2, 'second incr');
      eq(await store.get(k), 2, 'get after incr');
    },
    async incrby() {
      const k = key('incrby');
      eq(await store.incrby(k, 5), 5, 'incrby 5');
      eq(await store.incrby(k, -2), 3, 'incrby -2');
    },
    async expire() {
      const k = key('expire');
      await store.set(k, 1);
      eq(await store.expire(k, 60, 'NX'), 1, 'NX sets a missing ttl');
      eq(await store.expire(k, 120, 'NX'), 0, 'NX leaves an existing ttl');
      eq(await store.expire(k, 120), 1, 'plain expire overwrites');
      eq(await store.expire(key('expire:none'), 10, 'NX'), 0, 'a missing key');
    },
    async hincrby() {
      const k = key('hincrby');
      eq(await store.hincrby(k, 'a', 2), 2, 'hincrby 2');
      eq(await store.hincrby(k, 'a', 3), 5, 'hincrby 3');
      eq(await store.hincrby(k, 'b', -1), -1, 'hincrby -1');
    },
    async hgetall() {
      const k = key('hgetall');
      eq(await store.hgetall(k), {}, 'a missing hash');
      await store.hincrby(k, 'a', 5);
      await store.hincrby(k, 'V|n|SA|Riyadh', 1);
      eq(await store.hgetall(k), { a: 5, 'V|n|SA|Riyadh': 1 }, 'fields come back as numbers');
    },
    async hlen() {
      const k = key('hlen');
      eq(await store.hlen(k), 0, 'a missing hash');
      await store.hincrby(k, 'a', 1);
      await store.hincrby(k, 'b', 1);
      eq(await store.hlen(k), 2, 'two fields');
    },
    async lpush() {
      const k = key('lpush');
      eq(await store.lpush(k, { id: 1 }), 1, 'first push');
      eq(await store.lpush(k, 'two'), 2, 'second push');
    },
    async lrange() {
      const k = key('lrange');
      eq(await store.lrange(k, 0, -1), [], 'a missing list');
      for (const v of [{ id: 1 }, { id: 2 }, { id: 3 }]) await store.lpush(k, v);
      eq(await store.lrange(k, 0, -1), [{ id: 3 }, { id: 2 }, { id: 1 }], 'newest first');
      eq(await store.lrange(k, 1, 1), [{ id: 2 }], 'a single element');
      eq(await store.lrange(k, -2, -1), [{ id: 2 }, { id: 1 }], 'negative indexes');
    },
    async llen() {
      const k = key('llen');
      eq(await store.llen(k), 0, 'a missing list');
      await store.lpush(k, 'a');
      await store.lpush(k, 'b');
      eq(await store.llen(k), 2, 'two elements');
    },
    async lrem() {
      const k = key('lrem');
      for (const v of [{ id: 1 }, 'a', { id: 2 }, 'a', { id: 1 }]) await store.lpush(k, v);
      eq(await store.lrem(k, 0, { id: 1 }), 2, 'objects match by their JSON, count 0 removes all');
      eq(await store.lrem(k, 1, 'a'), 1, 'count 1 removes one');
      eq(await store.lrem(k, 0, 'zzz'), 0, 'no match');
      eq(await store.lrange(k, 0, -1), [{ id: 2 }, 'a'], 'what is left (count 1 removes from the head)');
    },
    async ltrim() {
      const k = key('ltrim');
      for (const v of [1, 2, 3]) await store.lpush(k, v);
      eq(await store.ltrim(k, 0, 1), 'OK', 'ltrim');
      eq(await store.lrange(k, 0, -1), [3, 2], 'the newest two stay');
    },
    async zadd() {
      const k = key('zadd');
      eq(await store.zadd(k, 10, 'a'), 1, 'new member');
      eq(await store.zadd(k, 25, 'a'), 0, 'updating a score is not an add');
    },
    async zrevrange() {
      const k = key('zrevrange');
      eq(await store.zrevrange(k, 0, -1), [], 'a missing set');
      await store.zadd(k, 10, 'a');
      await store.zadd(k, 30, 'c');
      await store.zadd(k, 20, 'b');
      eq(await store.zrevrange(k, 0, -1), ['c', 'b', 'a'], 'highest score first');
      eq(await store.zrevrange(k, 0, 0), ['c'], 'the top one');
    },
    async zrangebyscore() {
      const k = key('zrangebyscore');
      for (const [score, m] of [[10, 'a'], [20, 'b'], [30, 'c'], [40, 'd'], [50, 'e']]) await store.zadd(k, score, m);
      eq(await store.zrangebyscore(k, 20, 40), ['b', 'c', 'd'], 'inclusive, ascending');
      eq(await store.zrangebyscore(k, '-inf', '(30'), ['a', 'b'], 'exclusive upper bound');
      eq(await store.zrangebyscore(k, '-inf', '+inf', { offset: 0, count: 2 }), ['a', 'b'], 'limit offset 0 count 2');
      eq(await store.zrangebyscore(k, '-inf', '+inf', { offset: 3, count: 10 }), ['d', 'e'], 'limit offset 3');
      eq(await store.zrangebyscore(k, 60, 70), [], 'an empty range');
    },
    async zcard() {
      const k = key('zcard');
      eq(await store.zcard(k), 0, 'a missing set');
      await store.zadd(k, 1, 'a');
      await store.zadd(k, 2, 'b');
      eq(await store.zcard(k), 2, 'two members');
    },
    async zrem() {
      const k = key('zrem');
      await store.zadd(k, 1, 'a');
      eq(await store.zrem(k, 'a'), 1, 'remove a member');
      eq(await store.zrem(k, 'a'), 0, 'already gone');
      eq(await store.zrem(key('zrem:none'), 'a'), 0, 'a missing set');
    },
    async zremrangebyscore() {
      const k = key('zremrangebyscore');
      for (const [score, m] of [[10, 'a'], [20, 'b'], [30, 'c']]) await store.zadd(k, score, m);
      eq(await store.zremrangebyscore(k, '-inf', '(20'), 1, 'exclusive bound removes a');
      eq(await store.zremrangebyscore(k, '-inf', 20), 1, 'inclusive bound removes b');
      eq(await store.zrevrange(k, 0, -1), ['c'], 'what is left');
    },
    async zremrangebyrank() {
      const k = key('zremrangebyrank');
      for (const [score, m] of [[1, 'x'], [2, 'y'], [3, 'w']]) await store.zadd(k, score, m);
      eq(await store.zremrangebyrank(k, 0, -4), 0, 'stop before start removes nothing');
      eq(await store.zremrangebyrank(k, 0, -3), 1, 'the lowest rank only');
      eq(await store.zrevrange(k, 0, -1), ['w', 'y'], 'the newest two stay');
    },
    async sadd() {
      const k = key('sadd');
      eq(await store.sadd(k, 'x'), 1, 'new member');
      eq(await store.sadd(k, 'x'), 0, 'duplicate');
    },
    async scard() {
      const k = key('scard');
      eq(await store.scard(k), 0, 'a missing set');
      await store.sadd(k, 'x');
      await store.sadd(k, 'y');
      eq(await store.scard(k), 2, 'two members');
    },
    async srem() {
      const k = key('srem');
      await store.sadd(k, 'a');
      await store.sadd(k, 'b');
      eq(await store.srem(k, 'a'), 1, 'remove a member');
      eq(await store.srem(k, 'a'), 0, 'already gone');
      eq(await store.srem(key('srem:none'), 'a'), 0, 'a missing set');
      eq(await store.scard(k), 1, 'one member left');
    },
    async pfadd() {
      const k = key('pfadd');
      eq(await store.pfadd(k, 'a'), 1, 'new element');
      eq(await store.pfadd(k, 'a'), 0, 'duplicate');
    },
    async pfcount() {
      const [p1, p2, p3] = [key('pfcount:1'), key('pfcount:2'), key('pfcount:3')];
      for (const m of ['a', 'b']) await store.pfadd(p1, m);
      for (const m of ['b', 'c']) await store.pfadd(p2, m);
      for (const m of ['c', 'd']) await store.pfadd(p3, m);
      eq(await store.pfcount(p1), 2, 'one key');
      eq(await store.pfcount(p1, p2, p3), 4, 'the union of several keys');
      eq(await store.pfcount(key('pfcount:none')), 0, 'a missing key');
    },
    async pipeline() {
      const [s, l, h, z, gone] = [key('pl:s'), key('pl:l'), key('pl:h'), key('pl:z'), key('pl:gone')];
      await store.set(gone, 'x');
      const out = await store.pipeline((p) => {
        p.set(s, 1);
        p.incr(s);
        p.lpush(l, 'a');
        p.lpush(l, 'b');
        p.lrange(l, 0, -1);
        p.hincrby(h, 'f', 3);
        p.expire(s, 60, 'NX');
        p.zadd(z, 5, 'm');
        p.zrangebyscore(z, '-inf', '+inf', { offset: 0, count: 10 });
        p.get(s);
        p.del(gone);
      });
      eq(out, ['OK', 2, 1, 2, ['b', 'a'], 3, 1, 1, ['m'], 2, 1], 'results in command order');
      eq(await store.get(gone), null, 'the pipelined del took effect');
      eq(await store.pipeline(() => {}), [], 'an empty pipeline');
    },
  };

  /** Time one step: `{name, ok, ms}` plus `error` when it threw. */
  const timed = async (name, fn) => {
    const start = now();
    let failure = null;
    try {
      await fn();
    } catch (err) {
      failure = safeMessage(err, redact);
    }
    const ms = Math.max(0, Math.round(now() - start));
    return failure === null ? { name, ok: true, ms } : { name, ok: false, ms, error: failure };
  };
  const finish = (list) => ({ store: store.kind, ok: list.every((c) => c.ok), checks: list });

  // no point running 28 checks (each with its own timeout) against a store that cannot be reached
  const connect = await timed('connect', () => store.get(key('ping')));
  if (!connect.ok) return finish([connect]);

  const results = await Promise.all(Object.entries(checks).map(([name, fn]) => timed(name, fn)));
  for (const name of Object.keys(store)) {
    if (typeof store[name] === 'function' && !NOT_COMMANDS.has(name) && !Object.hasOwn(checks, name)) {
      results.push({ name, ok: false, ms: 0, error: 'the store has this method but the diagnostics have no check for it' });
    }
  }

  // Delete everything this run created, then sweep a second time: nothing may be left to delete.
  results.push(
    await timed('cleanup', async () => {
      const keys = [...made];
      const sweep = async () => {
        let removed = 0;
        for (let i = 0; i < keys.length; i += SWEEP_CHUNK) {
          const res = await store.pipeline((p) => keys.slice(i, i + SWEEP_CHUNK).forEach((k) => p.del(k)));
          removed += res.reduce((sum, n) => sum + (Number(n) || 0), 0);
        }
        return removed;
      };
      await sweep();
      const left = await sweep();
      if (left) throw new Error(`${left} keys survived the first sweep`);
    }),
  );
  return finish(results);
}
