// POST /api/message { name, contact, message, estimate?, lang?, theme?, hp } -> 201 { ok: true }
// Layout: one JSON key `msg:<id>` per message, a list `messages` of ids (newest first, max 1,000) and the
// set `msgunread` of the unread ids (its size is the unread count). Limits: 5 per hour per ipHash and 100 per UTC day for everybody (429 rate_limited).
import { randomBytes } from 'node:crypto';
import { store } from '../lib/store.mjs';
import { KEYS, MAX_MESSAGES, MESSAGE_DAILY_CAP, requireStore } from '../lib/content-store.mjs';
import { HttpError, clientIp, handle, ipHash, json, readJson, requireMethod } from '../lib/http.mjs';
import { rateLimit } from '../lib/ratelimit.mjs';

const text = (v, max, field) => {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') throw new HttpError(400, 'invalid', `${field} must be text`);
  const s = v.trim();
  if (s.length > max) throw new HttpError(400, 'invalid', `${field} is longer than ${max} characters`);
  return s;
};

const DAY_MS = 86400000;
const EVICT_BATCH = 100;

/**
 * Past the cap, drop the oldest ids and their `msg:<id>` keys. Each id is removed by value (LREM), never
 * by position, so messages that arrive meanwhile are untouched. Their ids also leave the unread set.
 */
async function evictOverflow() {
  const extra = (await store.lrange(KEYS.messages, MAX_MESSAGES, MAX_MESSAGES + EVICT_BATCH - 1)).filter((id) => typeof id === 'string');
  if (!extra.length) return;
  await store.pipeline((p) => {
    for (const id of extra) {
      p.lrem(KEYS.messages, 0, id);
      p.del(KEYS.message(id));
      p.srem(KEYS.unread, id);
    }
  });
}

export default handle(async (req, res) => {
  requireMethod(req, ['POST']);
  const body = await readJson(req, { maxBytes: 16384 });
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid', 'Expected a JSON object');

  const name = text(body.name, 80, 'name');
  const contact = text(body.contact, 120, 'contact');
  const message = text(body.message, 2000, 'message');
  const estimate = text(body.estimate, 1500, 'estimate');
  if (message.length < 5) throw new HttpError(400, 'invalid', 'message must be at least 5 characters');
  const lang = body.lang === 'ar' ? 'ar' : 'en';
  const theme = typeof body.theme === 'string' && /^[a-z0-9-]{1,32}$/.test(body.theme) ? body.theme : '';

  // Honeypot: real visitors never fill `hp`. Pretend success so bots learn nothing.
  if (body.hp !== undefined && body.hp !== null && body.hp !== '') return json(res, 201, { ok: true });

  requireStore(store);
  const hash = ipHash(clientIp(req), process.env.SESSION_SECRET);
  let limit;
  try {
    limit = await rateLimit(store, `msg:${hash}`, 5, 3600);
  } catch {
    throw new HttpError(503, 'store_unavailable', 'Could not save the message. Please use email or WhatsApp.');
  }
  if (!limit.ok) {
    throw new HttpError(429, 'rate_limited', 'Too many messages. Please try again later.', { 'Retry-After': String(limit.retryAfter) });
  }

  const ts = Date.now();
  const day = new Date(ts).toISOString().slice(0, 10);
  let spent;
  try {
    [spent] = await store.pipeline((p) => {
      p.incr(KEYS.msgBudget(day));
      p.expire(KEYS.msgBudget(day), 2 * 86400, 'NX');
    });
  } catch {
    throw new HttpError(503, 'store_unavailable', 'Could not save the message. Please use email or WhatsApp.');
  }
  if (Number(spent) > MESSAGE_DAILY_CAP) {
    const untilTomorrow = Math.max(1, Math.ceil((Date.parse(day) + DAY_MS - ts) / 1000));
    throw new HttpError(429, 'rate_limited', 'Too many messages today. Please use email or WhatsApp.', { 'Retry-After': String(untilTomorrow) });
  }

  const entry = { id: ts.toString(36) + randomBytes(3).toString('hex'), ts, name, contact, message, lang, theme, read: false };
  if (estimate) entry.estimate = estimate;
  let length;
  try {
    // the message key first, then its id, so a listing never sees an id without its message
    [, length] = await store.pipeline((p) => {
      p.set(KEYS.message(entry.id), entry);
      p.lpush(KEYS.messages, entry.id);
      p.sadd(KEYS.unread, entry.id);
    });
  } catch {
    throw new HttpError(503, 'store_unavailable', 'Could not save the message. Please use email or WhatsApp.');
  }
  if (Number(length) > MAX_MESSAGES) {
    try {
      await evictOverflow();
    } catch {
      /* the message is saved; the next one retries the cleanup */
    }
  }
  json(res, 201, { ok: true });
});
