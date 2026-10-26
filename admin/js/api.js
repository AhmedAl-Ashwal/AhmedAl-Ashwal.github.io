// Thin fetch wrapper for /api/*. Returns parsed JSON (null for 204), sends X-Admin: 1 on every call that
// changes something, and hands 401 to the app so it can show the sign-in screen.

export class ApiError extends Error {
  constructor(status, code, message, data = null, retryAfter = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // 0 = network failure or timeout
    this.code = code; // the API's error code: 'invalid', 'stale', 'rate_limited', 'network', ...
    this.data = data; // the parsed error body (e.g. { errors } for 422)
    this.retryAfter = retryAfter; // seconds, from Retry-After on 429
  }
}

/**
 * @param {{onUnauthorized?: () => void, fetchImpl?: typeof fetch, timeoutMs?: number}} [opts]
 */
export function createApi({ onUnauthorized = null, fetchImpl = (...a) => fetch(...a), timeoutMs = 25000 } = {}) {
  let handler = onUnauthorized;

  async function request(method, path, body, opts = {}) {
    const headers = { Accept: 'application/json' };
    const init = { method, headers, credentials: 'same-origin', cache: 'no-store' };
    if (method !== 'GET') headers['X-Admin'] = '1';
    if (body !== undefined && method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const ctrl = new AbortController();
    init.signal = ctrl.signal;
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetchImpl(path, init);
    } catch (err) {
      throw new ApiError(0, err && err.name === 'AbortError' ? 'timeout' : 'network', 'The server could not be reached.');
    } finally {
      clearTimeout(timer);
    }
    let data = null;
    if (res.status !== 204) {
      const text = await res.text().catch(() => '');
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      }
    }
    if (res.ok) return data;
    const code = data && typeof data.error === 'string' ? data.error : `http_${res.status}`;
    const message = data && typeof data.message === 'string' ? data.message : `Request failed (${res.status}).`;
    const retryAfter = Number(res.headers.get('Retry-After')) || 0;
    const err = new ApiError(res.status, code, message, data, retryAfter);
    if (res.status === 401 && !opts.silent && handler) handler(err);
    throw err;
  }

  return {
    /** opts.silent: do not treat a 401 as an expired session (used by the sign-in form itself). */
    get: (path, opts) => request('GET', path, undefined, opts),
    put: (path, body, opts) => request('PUT', path, body, opts),
    post: (path, body, opts) => request('POST', path, body, opts),
    del: (path, body, opts) => request('DELETE', path, body, opts),
    patch: (path, body, opts) => request('PATCH', path, body, opts),
    setUnauthorizedHandler(fn) {
      handler = fn;
    },
  };
}
