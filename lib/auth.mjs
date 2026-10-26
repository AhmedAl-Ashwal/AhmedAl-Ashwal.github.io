// Admin session: HMAC-SHA256 signed `{exp, ep}` token in the HttpOnly `aa_admin` cookie.
// `ep` is the session epoch (integer at the store key `admin:epoch`, missing = 0). Logout increments it,
// which revokes every token signed before.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError, getCookie, json, sameOrigin } from './http.mjs';
import { store as defaultStore } from './store.mjs';

export const ADMIN_COOKIE = 'aa_admin';
export const SESSION_TTL = 43200; // 12 h, seconds
export const EPOCH_KEY = 'admin:epoch';
export const MIN_ADMIN_PASSWORD = 12;
export const ADMIN_NOT_CONFIGURED = `Set ADMIN_PASSWORD (at least ${MIN_ADMIN_PASSWORD} characters) and SESSION_SECRET (16+ characters) to enable the admin`;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const sha256 = (s) => createHash('sha256').update(String(s)).digest();

function hmac(secret, data) {
  return createHmac('sha256', secret).update(data).digest();
}

const epochInt = (v) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * Sign a session token.
 * @param {string} secret
 * @param {{ttl?: number, now?: number, epoch?: number}} [opts] ttl in seconds (default 43200), now in ms, epoch from readEpoch (default 0)
 * @returns {string} `<payload>.<signature>` (base64url)
 */
export function signSession(secret, { ttl = SESSION_TTL, now = Date.now(), epoch = 0 } = {}) {
  if (!secret) throw new Error('SESSION_SECRET is required');
  const payload = b64u(JSON.stringify({ exp: now + ttl * 1000, ep: epochInt(epoch) }));
  return `${payload}.${b64u(hmac(secret, payload))}`;
}

/**
 * Verify a token. Returns the payload `{exp, ep}` (ms) or null when missing, tampered, signed
 * with another secret, expired, or signed for another epoch.
 * @param {string} secret
 * @param {string|null|undefined} token
 * @param {{now?: number, epoch?: number}} [opts] epoch is the current `admin:epoch` (default 0)
 */
export function verifySession(secret, token, { now = Date.now(), epoch = 0 } = {}) {
  const data = openToken(secret, token, now);
  return data && data.ep === epochInt(epoch) ? data : null;
}

/** Signature and expiry only (no epoch): the payload, or null. Lets callers skip the store for junk tokens. */
function openToken(secret, token, now) {
  if (!secret || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot < 1 || token.indexOf('.', dot + 1) !== -1) return null;
  const payload = token.slice(0, dot);
  let given;
  try {
    given = Buffer.from(token.slice(dot + 1), 'base64url');
  } catch {
    return null;
  }
  const expected = hmac(secret, payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data && typeof data.exp === 'number' && data.exp > now ? data : null;
  } catch {
    return null;
  }
}

/** The current session epoch (`admin:epoch`, missing = 0). Throws when the store is unreachable. */
export async function readEpoch(st = defaultStore) {
  return epochInt(await st.get(EPOCH_KEY));
}

/**
 * The valid session of a request (signature, expiry and epoch) or null. Junk tokens never reach the
 * store. Throws HttpError 503 when the epoch cannot be read, so a store outage never grants access.
 */
export async function currentSession(req, env = process.env, st = defaultStore) {
  const token = getCookie(req, ADMIN_COOKIE);
  if (!openToken(env.SESSION_SECRET, token, Date.now())) return null;
  let epoch;
  try {
    epoch = await readEpoch(st);
  } catch {
    throw new HttpError(503, 'store_unavailable', 'The session store is unavailable.');
  }
  return verifySession(env.SESSION_SECRET, token, { epoch });
}

/** The dev password `dev` is accepted only off Vercel and outside production. */
export function isDevEnv(env = process.env) {
  return !env.VERCEL && env.NODE_ENV !== 'production';
}

/**
 * True when the admin can work: a SESSION_SECRET of 16+ characters plus, outside dev, an
 * ADMIN_PASSWORD of 12+ characters (dev accepts any password, or `dev` when none is set).
 */
export function adminConfigured(env = process.env) {
  if (!env.SESSION_SECRET || String(env.SESSION_SECRET).length < 16) return false;
  return isDevEnv(env) || String(env.ADMIN_PASSWORD || '').length >= MIN_ADMIN_PASSWORD;
}

/**
 * Constant-time password check (compares SHA-256 digests, so length never leaks).
 * @param {unknown} input
 * @param {Record<string, string|undefined>} [env]
 */
export function checkPassword(input, env = process.env) {
  const expected = env.ADMIN_PASSWORD || (isDevEnv(env) ? 'dev' : '');
  const a = sha256(typeof input === 'string' ? input : '');
  const b = sha256(expected);
  return timingSafeEqual(a, b) && expected !== '' && typeof input === 'string';
}

/**
 * CSRF guard for state-changing calls: header `X-Admin: 1` and a same-origin Origin.
 * Writes 403 and returns false when it fails.
 */
export function checkCsrf(req, res) {
  if (req.headers['x-admin'] === '1' && sameOrigin(req)) return true;
  json(res, 403, { error: 'forbidden', message: 'Missing X-Admin header or cross-origin request' });
  return false;
}

/**
 * Gate for admin endpoints. Writes the error response and returns false when the request
 * must not continue: 503 admin_not_configured, 401 without a valid cookie (signature, expiry and
 * session epoch), 503 store_unavailable when the epoch cannot be read, 403 without `X-Admin: 1`
 * and a same-origin Origin on non-GET calls. Callers must `await` it.
 * @returns {Promise<boolean>} true when the caller may proceed
 */
export async function requireAdmin(req, res, env = process.env, st = defaultStore) {
  if (!adminConfigured(env)) {
    json(res, 503, { error: 'admin_not_configured', message: ADMIN_NOT_CONFIGURED });
    return false;
  }
  let session;
  try {
    session = await currentSession(req, env, st);
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    json(res, err.status, { error: err.code, message: err.message });
    return false;
  }
  if (!session) {
    json(res, 401, { error: 'unauthorized', message: 'Sign in required' });
    return false;
  }
  if (!SAFE_METHODS.has(req.method)) return checkCsrf(req, res);
  return true;
}
