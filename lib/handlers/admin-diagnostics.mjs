// POST /api/admin/diagnostics -> { store, ok, checks: [{name, ok, ms, error?}], env: {...booleans}, time }
// The admin "System check": runs every store command against the live store (lib/diagnostics.mjs) and reports which
// settings are present. Values are never returned, only booleans; error messages are scrubbed of URLs and tokens and of
// the exact secret values in the environment. 6 runs per 10 minutes (a run is about 150 store commands).
import { MIN_ADMIN_PASSWORD, requireAdmin } from '../auth.mjs';
import { store } from '../store.mjs';
import { runDiagnostics } from '../diagnostics.mjs';
import { handle, json, requireMethod } from '../http.mjs';
import { rateLimit } from '../ratelimit.mjs';

const LIMIT = 6;
const WINDOW_SEC = 600;
const RATE_KEY = 'diagnostics';
/** Same minimum as adminConfigured in lib/auth.mjs. */
const MIN_SESSION_SECRET = 16;
/** Variables whose values must never leave the server. */
const SECRET_VARS = ['ADMIN_PASSWORD', 'SESSION_SECRET', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'];

const len = (v) => String(v || '').length;

/** Booleans about the configuration, never the values. */
function envFlags(env) {
  return {
    redisConfigured: Boolean((env.KV_REST_API_URL && env.KV_REST_API_TOKEN) || (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN)),
    adminPasswordSet: len(env.ADMIN_PASSWORD) > 0,
    adminPasswordLongEnough: len(env.ADMIN_PASSWORD) >= MIN_ADMIN_PASSWORD,
    sessionSecretSet: len(env.SESSION_SECRET) > 0,
    sessionSecretLongEnough: len(env.SESSION_SECRET) >= MIN_SESSION_SECRET,
    // On Vercel, VERCEL_ENV tells production from preview (NODE_ENV is "production" on both).
    production: env.VERCEL_ENV ? env.VERCEL_ENV === 'production' : env.NODE_ENV === 'production',
  };
}

export default handle(async (req, res) => {
  requireMethod(req, ['POST']);
  if (!(await requireAdmin(req, res))) return;
  const env = process.env;

  try {
    const gate = await rateLimit(store, RATE_KEY, LIMIT, WINDOW_SEC);
    if (!gate.ok) {
      return json(res, 429, { error: 'rate_limited', message: 'Too many system checks. Try again later.', retryAfter: gate.retryAfter }, { 'Retry-After': String(gate.retryAfter) });
    }
  } catch {
    // The store is failing: that is what the check exists to report, so run it instead of refusing.
  }

  const redact = SECRET_VARS.map((name) => env[name]).filter((v) => typeof v === 'string');
  const result = await runDiagnostics(store, { redact });
  json(res, 200, { ...result, env: envFlags(env), time: new Date().toISOString() });
});
