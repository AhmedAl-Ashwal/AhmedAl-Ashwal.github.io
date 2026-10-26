// POST /api/hit  (sendBeacon) -> 204 always, except 400/413 for bad or oversize JSON and 429 over the rate limit.
// Body: { type: 'visit'|'ping'|'event', vid, sid, theme, lang, path, ref, utm, screen, sections, dur, event, consent }
// Drops silently (still 204): bots, DNT / GPC, privacy `off`, `optin` without consent:true, store errors, hits beyond the daily budget.
// 1% of hits also run the retention purge (maybePurge, at most once a day).
import { store } from '../lib/store.mjs';
import { maybePurge, readPrivacy, recordHit } from '../lib/analytics.mjs';
import { HttpError, clientIp, geo, handle, ipHash, noContent, parseUa, readJson, requireMethod } from '../lib/http.mjs';
import { rateLimit } from '../lib/ratelimit.mjs';

let failing = false; // log a store failure once per streak, not once per hit
const PURGE_SAMPLE = 0.01; // share of hits that also try the retention purge (itself limited to once a day by purge:last)

export default handle(async (req, res) => {
  requireMethod(req, ['POST']);
  const body = await readJson(req, { maxBytes: 4096 });
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid', 'Expected a JSON object');

  const h = req.headers || {};
  const ua = parseUa(h['user-agent']);
  const declined = h.dnt === '1' || h['sec-gpc'] === '1' || body.consent === false;
  const unusable = store.kind === 'memory' && process.env.VERCEL; // memory store on Vercel forgets everything
  if (ua.bot || declined || unusable) return noContent(res);

  try {
    const privacy = await readPrivacy(store);
    if (privacy.mode === 'off' || (privacy.mode === 'optin' && body.consent !== true)) return noContent(res);

    const hash = ipHash(clientIp(req), process.env.SESSION_SECRET);
    const limit = await rateLimit(store, `hit:${hash}`, 60, 60);
    if (!limit.ok) {
      throw new HttpError(429, 'rate_limited', 'Too many requests', { 'Retry-After': String(limit.retryAfter) });
    }
    const now = Date.now();
    await recordHit(store, body, { ipHash: hash, geo: geo(req), ua, now, privacy, host: String(h['x-forwarded-host'] || h.host || '') });
    if (Math.random() < PURGE_SAMPLE) await maybePurge(store, now); // retention must not depend on the admin opening stats; never throws
    failing = false;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (!failing) console.error('[hit] analytics store failed, dropping hits:', err && err.message ? err.message : err);
    failing = true;
  }
  noContent(res);
});
