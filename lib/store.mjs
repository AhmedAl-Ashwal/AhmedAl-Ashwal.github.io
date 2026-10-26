// Key/value store: Upstash Redis over REST (fetch, no dependencies) or an in-memory store.
// Values are JSON-encoded, so any JSON value can be stored. The memory store optionally
// persists to `<DEV_DATA_DIR>/store.json` (dev server only).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const enc = (v) => JSON.stringify(v === undefined ? null : v);
function dec(s) {
  if (s === null || s === undefined) return null;
  if (typeof s !== 'string') return s;
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}
const num = (v) => (typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : v);
const strings = (r) => (Array.isArray(r) ? r.map(String) : []);
const int = (v) => Math.trunc(Number(v));
/** EXPIRE flag: only NX (set the ttl only when the key has none) is supported. */
function expireFlag(mode) {
  if (mode === undefined || mode === null) return null;
  if (mode === 'NX') return 'NX';
  throw new Error('ERR unsupported expire mode');
}

function parseHash(r) {
  const out = {};
  if (Array.isArray(r)) {
    for (let i = 0; i + 1 < r.length; i += 2) out[String(r[i])] = num(r[i + 1]);
  } else if (r && typeof r === 'object') {
    for (const [k, v] of Object.entries(r)) out[k] = num(v);
  }
  return out;
}

/** Command table: how each method is expressed in Redis and how its result is decoded. */
const CMDS = {
  get: { build: (k) => ['GET', k], parse: dec },
  set: {
    build: (k, v, o) => {
      const c = ['SET', k, enc(v)];
      if (o && o.ex) c.push('EX', Math.max(1, Math.ceil(o.ex)));
      if (o && o.xx) c.push('XX'); // only overwrite a key that exists
      return c;
    },
    // 'OK' when written; null when XX found no key (Redis answers a nil reply)
    parse: (r) => (r === null || r === undefined ? null : 'OK'),
  },
  del: { build: (k) => ['DEL', k], parse: Number },
  incr: { build: (k) => ['INCR', k], parse: Number },
  hincrby: { build: (k, f, n) => ['HINCRBY', k, String(f), Math.trunc(Number(n))], parse: Number },
  hgetall: { build: (k) => ['HGETALL', k], parse: parseHash },
  lpush: { build: (k, v) => ['LPUSH', k, enc(v)], parse: Number },
  ltrim: { build: (k, a, b) => ['LTRIM', k, a, b], parse: () => 'OK' },
  lrange: { build: (k, a, b) => ['LRANGE', k, a, b], parse: (r) => (Array.isArray(r) ? r.map(dec) : []) },
  zadd: { build: (k, s, m) => ['ZADD', k, s, String(m)], parse: Number },
  zrevrange: { build: (k, a, b) => ['ZREVRANGE', k, a, b], parse: (r) => (Array.isArray(r) ? r.map(String) : []) },
  sadd: { build: (k, m) => ['SADD', k, String(m)], parse: Number },
  srem: { build: (k, m) => ['SREM', k, String(m)], parse: Number },
  scard: { build: (k) => ['SCARD', k], parse: Number },
  pfadd: { build: (k, m) => ['PFADD', k, String(m)], parse: Number },
  pfcount: { build: (...ks) => ['PFCOUNT', ...ks], parse: Number },
  expire: {
    build: (k, s, mode) => {
      const c = ['EXPIRE', k, Math.max(1, Math.ceil(s))];
      const flag = expireFlag(mode);
      if (flag) c.push(flag);
      return c;
    },
    parse: Number,
  },
  incrby: { build: (k, n) => ['INCRBY', k, int(n)], parse: Number },
  hlen: { build: (k) => ['HLEN', k], parse: Number },
  llen: { build: (k) => ['LLEN', k], parse: Number },
  lrem: { build: (k, n, v) => ['LREM', k, int(n), enc(v)], parse: Number },
  zrem: { build: (k, m) => ['ZREM', k, String(m)], parse: Number },
  zcard: { build: (k) => ['ZCARD', k], parse: Number },
  zrangebyscore: {
    build: (k, min, max, o) => {
      const c = ['ZRANGEBYSCORE', k, min, max];
      if (o && (o.offset !== undefined || o.count !== undefined)) c.push('LIMIT', Math.max(0, int(o.offset || 0)), o.count === undefined ? -1 : int(o.count));
      return c;
    },
    parse: strings,
  },
  zremrangebyscore: { build: (k, min, max) => ['ZREMRANGEBYSCORE', k, min, max], parse: Number },
  zremrangebyrank: { build: (k, a, b) => ['ZREMRANGEBYRANK', k, a, b], parse: Number },
};

/* ------------------------------------------------------------------ memory backend */

function createMemory(dataDir) {
  /** @type {Map<string, {t: string, v: any, exp?: number}>} */
  const data = new Map();
  const file = dataDir ? join(dataDir, 'store.json') : null;
  let timer = null;

  const dump = () => {
    const out = {};
    for (const [k, e] of data) {
      if (e.exp && e.exp <= Date.now()) continue;
      let v = e.v;
      if (e.t === 'z') v = [...e.v];
      else if (e.t === 'set' || e.t === 'hll') v = [...e.v];
      out[k] = { t: e.t, v, ...(e.exp ? { exp: e.exp } : {}) };
    }
    return out;
  };
  const flush = () => {
    if (!file) return;
    clearTimeout(timer);
    timer = null;
    try {
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(file + '.tmp', JSON.stringify(dump()));
      renameSync(file + '.tmp', file);
    } catch {
      /* dev persistence is best effort */
    }
  };
  const persist = () => {
    if (!file || timer) return;
    timer = setTimeout(flush, 25);
    if (timer.unref) timer.unref();
  };

  if (file && existsSync(file)) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8'));
      for (const [k, e] of Object.entries(raw)) {
        if (e.exp && e.exp <= Date.now()) continue;
        let v = e.v;
        if (e.t === 'z') v = new Map(e.v);
        else if (e.t === 'set' || e.t === 'hll') v = new Set(e.v);
        data.set(k, { t: e.t, v, ...(e.exp ? { exp: e.exp } : {}) });
      }
    } catch {
      /* corrupt dev file: start empty */
    }
  }
  if (file) process.once('exit', flush);

  const live = (k) => {
    const e = data.get(k);
    if (!e) return null;
    if (e.exp && e.exp <= Date.now()) {
      data.delete(k);
      return null;
    }
    return e;
  };
  const typed = (k, t, make) => {
    const e = live(k);
    if (e) {
      if (e.t !== t) throw new Error('WRONGTYPE Operation against a key holding the wrong kind of value');
      return e;
    }
    if (!make) return null;
    const created = { t, v: make() };
    data.set(k, created);
    return created;
  };
  const span = (len, a, b) => {
    let s = a < 0 ? len + a : a;
    let e = b < 0 ? len + b : b;
    s = Math.max(0, s);
    e = Math.min(len - 1, e);
    return s > e ? null : [s, e];
  };
  /** Parse a Redis score bound: a number, `-inf`, `+inf`, or `(n` for an exclusive bound. */
  const bound = (b) => {
    if (typeof b === 'number') return { v: b, ex: false };
    let t = String(b).trim();
    const ex = t.startsWith('(');
    if (ex) t = t.slice(1);
    const l = t.toLowerCase();
    const v = l === '-inf' ? -Infinity : l === '+inf' || l === 'inf' ? Infinity : Number(t);
    if (t === '' || Number.isNaN(v)) throw new Error('ERR min or max is not a float');
    return { v, ex };
  };
  const inScores = (x, lo, hi) => (lo.ex ? x > lo.v : x >= lo.v) && (hi.ex ? x < hi.v : x <= hi.v);
  /** Members of a sorted set, lowest score first (ties by member, like Redis). */
  const ascending = (e) => [...e.v.entries()].sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  const dropMembers = (k, e, members) => {
    for (const m of members) e.v.delete(m);
    if (!e.v.size) data.delete(k);
    if (members.length) persist();
    return members.length;
  };
  const intOf = (e) => {
    const n = Number(e.v);
    if (!Number.isInteger(n)) throw new Error('ERR value is not an integer or out of range');
    return n;
  };

  const impl = {
    get(k) {
      const e = typed(k, 's');
      return e ? dec(e.v) : null;
    },
    set(k, v, o) {
      if (o && o.xx && !live(k)) return null;
      const e = { t: 's', v: enc(v) };
      if (o && o.ex) e.exp = Date.now() + Math.ceil(o.ex) * 1000;
      data.set(k, e);
      persist();
      return 'OK';
    },
    del(k) {
      const had = live(k) ? 1 : 0;
      data.delete(k);
      if (had) persist();
      return had;
    },
    incr(k) {
      const e = typed(k, 's', () => '0');
      const n = intOf(e) + 1;
      e.v = String(n);
      persist();
      return n;
    },
    hincrby(k, f, n) {
      const e = typed(k, 'h', () => ({}));
      const cur = e.v[f] === undefined ? 0 : Number(e.v[f]);
      if (!Number.isInteger(cur)) throw new Error('ERR hash value is not an integer');
      e.v[f] = String(cur + Math.trunc(Number(n)));
      persist();
      return cur + Math.trunc(Number(n));
    },
    hgetall(k) {
      const e = typed(k, 'h');
      return e ? parseHash(e.v) : {};
    },
    lpush(k, v) {
      const e = typed(k, 'l', () => []);
      e.v.unshift(enc(v));
      persist();
      return e.v.length;
    },
    ltrim(k, a, b) {
      const e = typed(k, 'l');
      if (!e) return 'OK';
      const r = span(e.v.length, a, b);
      if (!r) data.delete(k);
      else e.v = e.v.slice(r[0], r[1] + 1);
      persist();
      return 'OK';
    },
    lrange(k, a, b) {
      const e = typed(k, 'l');
      if (!e) return [];
      const r = span(e.v.length, a, b);
      return r ? e.v.slice(r[0], r[1] + 1).map(dec) : [];
    },
    zadd(k, score, member) {
      const e = typed(k, 'z', () => new Map());
      const m = String(member);
      const added = e.v.has(m) ? 0 : 1;
      e.v.set(m, Number(score));
      persist();
      return added;
    },
    zrevrange(k, a, b) {
      const e = typed(k, 'z');
      if (!e) return [];
      const sorted = [...e.v.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? 1 : x[0] > y[0] ? -1 : 0)).map((x) => x[0]);
      const r = span(sorted.length, a, b);
      return r ? sorted.slice(r[0], r[1] + 1) : [];
    },
    sadd(k, m) {
      const e = typed(k, 'set', () => new Set());
      const before = e.v.size;
      e.v.add(String(m));
      persist();
      return e.v.size > before ? 1 : 0;
    },
    srem(k, m) {
      const e = typed(k, 'set');
      if (!e || !e.v.has(String(m))) return 0;
      e.v.delete(String(m));
      if (!e.v.size) data.delete(k);
      persist();
      return 1;
    },
    scard(k) {
      const e = typed(k, 'set');
      return e ? e.v.size : 0;
    },
    pfadd(k, m) {
      const e = typed(k, 'hll', () => new Set());
      const before = e.v.size;
      e.v.add(String(m));
      persist();
      return e.v.size > before ? 1 : 0;
    },
    pfcount(...ks) {
      const all = new Set();
      for (const k of ks) {
        const e = typed(k, 'hll');
        if (e) for (const m of e.v) all.add(m);
      }
      return all.size;
    },
    expire(k, s, mode) {
      expireFlag(mode);
      const e = live(k);
      if (!e) return 0;
      if (mode === 'NX' && e.exp) return 0;
      e.exp = Date.now() + Math.ceil(s) * 1000;
      persist();
      return 1;
    },
    incrby(k, n) {
      const e = typed(k, 's', () => '0');
      const next = intOf(e) + int(n);
      e.v = String(next);
      persist();
      return next;
    },
    hlen(k) {
      const e = typed(k, 'h');
      return e ? Object.keys(e.v).length : 0;
    },
    llen(k) {
      const e = typed(k, 'l');
      return e ? e.v.length : 0;
    },
    lrem(k, n, v) {
      const e = typed(k, 'l');
      if (!e) return 0;
      const target = enc(v);
      const count = int(n);
      const limit = count === 0 ? Infinity : Math.abs(count);
      const hits = new Set();
      if (count >= 0) for (let i = 0; i < e.v.length && hits.size < limit; i++) if (e.v[i] === target) hits.add(i);
      if (count < 0) for (let i = e.v.length - 1; i >= 0 && hits.size < limit; i--) if (e.v[i] === target) hits.add(i);
      if (!hits.size) return 0;
      e.v = e.v.filter((_, i) => !hits.has(i));
      if (!e.v.length) data.delete(k);
      persist();
      return hits.size;
    },
    zrem(k, m) {
      const e = typed(k, 'z');
      return e && e.v.has(String(m)) ? dropMembers(k, e, [String(m)]) : 0;
    },
    zcard(k) {
      const e = typed(k, 'z');
      return e ? e.v.size : 0;
    },
    zrangebyscore(k, min, max, o) {
      const e = typed(k, 'z');
      const lo = bound(min);
      const hi = bound(max);
      if (!e) return [];
      let out = ascending(e).filter(([, x]) => inScores(x, lo, hi)).map(([m]) => m);
      if (o && (o.offset !== undefined || o.count !== undefined)) {
        const off = Math.max(0, int(o.offset || 0));
        out = o.count === undefined || int(o.count) < 0 ? out.slice(off) : out.slice(off, off + int(o.count));
      }
      return out;
    },
    zremrangebyscore(k, min, max) {
      const e = typed(k, 'z');
      const lo = bound(min);
      const hi = bound(max);
      return e ? dropMembers(k, e, [...e.v].filter(([, x]) => inScores(x, lo, hi)).map(([m]) => m)) : 0;
    },
    zremrangebyrank(k, a, b) {
      const e = typed(k, 'z');
      if (!e) return 0;
      const sorted = ascending(e);
      const r = span(sorted.length, a, b);
      return r ? dropMembers(k, e, sorted.slice(r[0], r[1] + 1).map(([m]) => m)) : 0;
    },
  };

  return {
    kind: 'memory',
    async run(name, args) {
      return impl[name](...args);
    },
    async runMany(cmds) {
      const out = [];
      for (const [name, args] of cmds) out.push(impl[name](...args));
      return out;
    },
    clear() {
      data.clear();
      persist();
    },
    dump,
  };
}

/* ------------------------------------------------------------------ upstash backend */

function createUpstash(url, token) {
  const base = url.replace(/\/+$/, '');
  async function post(path, body) {
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
    });
    let j = null;
    try {
      j = await res.json();
    } catch {
      /* non JSON error page */
    }
    if (!res.ok) throw new Error(`store_http_${res.status}${j && j.error ? ': ' + j.error : ''}`);
    return j;
  }
  return {
    kind: 'upstash',
    async run(name, args) {
      const j = await post('', CMDS[name].build(...args));
      if (j && j.error) throw new Error('store_error: ' + j.error);
      return CMDS[name].parse(j ? j.result : null);
    },
    async runMany(cmds) {
      if (!cmds.length) return [];
      const j = await post('/pipeline', cmds.map(([name, args]) => CMDS[name].build(...args)));
      if (!Array.isArray(j)) throw new Error('store_error: bad pipeline response');
      return j.map((r, i) => {
        if (r && r.error) throw new Error('store_error: ' + r.error);
        return CMDS[cmds[i][0]].parse(r ? r.result : null);
      });
    },
  };
}

/* ------------------------------------------------------------------ public */

/**
 * Create a store. Upstash when `KV_REST_API_URL`+`KV_REST_API_TOKEN` or
 * `UPSTASH_REDIS_REST_URL`+`UPSTASH_REDIS_REST_TOKEN` are set, else memory
 * (persisted to `DEV_DATA_DIR` when set).
 * @param {Record<string, string|undefined>} [env]
 */
export function createStore(env = process.env) {
  const remote =
    env.KV_REST_API_URL && env.KV_REST_API_TOKEN
      ? [env.KV_REST_API_URL, env.KV_REST_API_TOKEN]
      : env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
        ? [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN]
        : null;
  const backend = remote ? createUpstash(remote[0], remote[1]) : createMemory(env.DEV_DATA_DIR || '');

  /** @type {any} */
  const api = { kind: backend.kind };
  for (const name of Object.keys(CMDS)) api[name] = (...args) => backend.run(name, args);

  /** Run several commands in order in one round trip. `fn` receives a builder with the same methods. */
  api.pipeline = async (fn) => {
    const queue = [];
    const p = {};
    for (const name of Object.keys(CMDS)) {
      p[name] = (...args) => {
        queue.push([name, args]);
        return p;
      };
    }
    await fn(p);
    return backend.runMany(queue);
  };
  if (backend.kind === 'memory') {
    /** Memory store only: drop everything (tests). */
    api.clear = () => backend.clear();
    /** Memory store only: plain snapshot of all keys (tests scan it for leaked data). */
    api.dump = () => backend.dump();
  }
  return api;
}

export const store = createStore();
