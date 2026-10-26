// POST /api/login { password } -> 204 + HttpOnly aa_admin cookie; 401; 429 { error, message, retryAfter }.
// Increment-first throttle: every attempt is counted BEFORE the password is checked, so parallel guesses
// cannot slip through. 5 attempts per 15 min per ipHash (an IPv6 client is its /64) and 200 per 15 min across all
// clients. The global ceiling is generous on purpose: many IPs can fill it and lock the owner out until the window
// ends, so it only has to stay far below what brute forcing a 12+ character password would need.
// Locked out: wait 15 minutes, or delete the keys rl:login:all and rl:login:<hash> in the Upstash console.
import { ADMIN_COOKIE, ADMIN_NOT_CONFIGURED, SESSION_TTL, adminConfigured, checkCsrf, checkPassword, readEpoch, signSession } from '../auth.mjs';
import { store } from '../store.mjs';
import { requireStore } from '../content-store.mjs';
import { HttpError, clientIp, handle, ipHash, isHttps, json, noContent, readJson, requireMethod, setCookie } from '../http.mjs';
import { rateLimit, rateReset } from '../ratelimit.mjs';

const IP_LIMIT = 5;
const GLOBAL_LIMIT = 200;
const WINDOW_SEC = 900;
const GLOBAL_KEY = 'login:all';

const unavailable = () => new HttpError(503, 'store_unavailable', 'Sign in is unavailable while the store is down');

function rateLimited(res, retryAfter) {
  json(res, 429, { error: 'rate_limited', message: 'Too many sign-in attempts. Try again later.', retryAfter }, { 'Retry-After': String(retryAfter) });
}

export default handle(async (req, res) => {
  requireMethod(req, ['POST']);
  const env = process.env;
  if (!adminConfigured(env)) {
    return json(res, 503, { error: 'admin_not_configured', message: ADMIN_NOT_CONFIGURED });
  }
  if (!checkCsrf(req, res)) return;
  requireStore(store);

  const body = await readJson(req, { maxBytes: 2048 });
  const password = body && typeof body.password === 'string' && body.password.length <= 200 ? body.password : '';

  const key = `login:${ipHash(clientIp(req), env.SESSION_SECRET)}`;
  let perIp;
  let overall = null;
  try {
    perIp = await rateLimit(store, key, IP_LIMIT, WINDOW_SEC);
    // A blocked client does not burn the shared budget; everyone else counts against it.
    if (perIp.ok) overall = await rateLimit(store, GLOBAL_KEY, GLOBAL_LIMIT, WINDOW_SEC);
  } catch {
    throw unavailable();
  }
  if (!perIp.ok) return rateLimited(res, perIp.retryAfter);
  if (!overall.ok) return rateLimited(res, overall.retryAfter);

  if (!checkPassword(password, env)) throw new HttpError(401, 'invalid_credentials', 'Wrong password');

  let epoch;
  try {
    await rateReset(store, key);
    epoch = await readEpoch(store);
  } catch {
    throw unavailable();
  }
  setCookie(res, ADMIN_COOKIE, signSession(env.SESSION_SECRET, { epoch }), {
    maxAge: SESSION_TTL,
    httpOnly: true,
    sameSite: 'Strict',
    secure: isHttps(req),
    path: '/',
  });
  noContent(res);
});
