// Fixed-window rate limiting on top of the store (incr + expire NX in one pipeline). Keys are ipHash based.

/**
 * Count one call. The first `limit` calls in a window pass, the next one is blocked.
 * @param {any} store
 * @param {string} key
 * @param {number} limit
 * @param {number} windowSec
 * @param {number} [now] ms, for tests
 * @returns {Promise<{ok: boolean, remaining: number, retryAfter: number}>}
 */
export async function rateLimit(store, key, limit, windowSec, now = Date.now()) {
  const k = 'rl:' + key;
  // INCR and EXPIRE NX travel together, so a failure can never leave a counter without a ttl, and
  // a counter that somehow lost its ttl gets one on the next call.
  const [count] = await store.pipeline((p) => {
    p.incr(k);
    p.expire(k, windowSec, 'NX');
  });
  const n = Number(count);
  if (n === 1) {
    try {
      // Window end for Retry-After. Best effort: without it retryAfter is the full window.
      await store.set(k + ':t', now + windowSec * 1000, { ex: windowSec });
    } catch {
      /* the counter itself already has its ttl */
    }
  }
  if (n <= limit) return { ok: true, remaining: limit - n, retryAfter: 0 };
  return { ok: false, remaining: 0, retryAfter: await retryAfterOf(store, k, windowSec, now) };
}

/** Like rateLimit but does not count: ok is false once `limit` calls were already counted. */
export async function rateStatus(store, key, limit, windowSec, now = Date.now()) {
  const k = 'rl:' + key;
  const n = Number(await store.get(k)) || 0;
  if (n < limit) return { ok: true, remaining: limit - n, retryAfter: 0 };
  return { ok: false, remaining: 0, retryAfter: await retryAfterOf(store, k, windowSec, now) };
}

/** Forget a key (for example after a successful login). */
export async function rateReset(store, key) {
  await store.pipeline((p) => {
    p.del('rl:' + key);
    p.del('rl:' + key + ':t');
  });
}

async function retryAfterOf(store, k, windowSec, now) {
  const end = Number(await store.get(k + ':t'));
  return Number.isFinite(end) && end > now ? Math.ceil((end - now) / 1000) : windowSec;
}
