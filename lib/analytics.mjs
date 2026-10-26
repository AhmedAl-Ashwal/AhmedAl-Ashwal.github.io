// First-party analytics on top of the store: record hits, aggregate stats, list/erase/purge visitors, CSV.
// No raw IP is ever stored. The salted ipHash (an IPv6 client is its /64) is used only in the `newrec:` counter
// below, which expires after 2 days like the rate-limit counters; it is never written into a record.
//
// Store layout (the store has only hincrby for hashes, so every counter is ONE field and a hit
// touches one field; the dimensions are folded into the field name and split again in getStats):
//   stats:<YYYY-MM-DD> (hash, UTC day, TTL 400 days set with EXPIRE NX)
//     V|<flag>|<country>|<city>|<device>|<browser>|<os>|<lang>|<theme>|<referrer>   visits (flag n=new visitor,
//        r=returning visitor's first visit of the day, x=repeat visit the same day, a=anonymous, no visitor id).
//        <referrer> is bounded: an allow-listed host (knownReferrer) is stored under one fixed host; any other
//        referrer host or `utm:<source>` is stored as `other` once the day hash holds more than 1,500 fields
//        (the real host stays in the visitor record and the visits list).
//     T|<theme>          extra theme views inside one session (theme switch)
//     D|<theme>          seconds on page (sum)        N|<theme>   page views that reported a duration
//     S|<id>,<id>        sections newly reached (each section counted once per session)
//     E|<theme>|<event>  events
//   uniq:<day> (HyperLogLog of visitor ids, added on the visitor's first visit of the day, TTL 400 days NX)
//   budget:<day> (counter of accepted hits, TTL 3 days NX; hits beyond 20,000 a day are dropped silently)
//   visitor:<vid> (JSON record, TTL = retentionDays, refreshed on every hit)
//   newrec:<ipHash>:<day> (counter of new visitor records that client created, TTL 2 days NX; the first 30 a day
//        are stored, a later first visit still counts in the stats and the unique HyperLogLog but gets no
//        visitor record, index entry or visits-list entry)
//   visitors:index (sorted set vid -> last seen ms; capped at 20,000 by a 2% sample of first visits, which also
//        deletes the `visitor:` records of the evicted ids, at most 500 per trim)
//   visits (list, newest first, JSON, max 5,000)
//   purge:last (ms of the last purge; purge runs from the admin stats read and on 1% of public hits)
// Command budget per hit, reads included: returning visitor 11 (get, budget incr + expire, then hincrby, set,
// zadd, lpush, ltrim, pfadd, 2 expire), first visit 13 (+ newrec incr + expire), +1 when the referrer is not
// allow-listed (hlen), +2 on a 2% sample of first visits (zcard, zrangebyscore) plus one pipeline of up to
// 1,000 zrem/del; theme view 7, ping up to 9, event 7, anonymous visit 4.
import { THEME_IDS, SECTION_IDS } from './schema.mjs';
import { bakedContent, getPublished } from './content-store.mjs';

export const EVENT_NAMES = Object.freeze(['cta_whatsapp', 'cta_email', 'cta_estimate', 'project_open', 'estimator_use', 'theme_change', 'lang_change', 'message_sent']);
/** Sections a ping may report (the six content sections plus the fixed hero and footer). */
export const HIT_SECTIONS = Object.freeze(['hero', ...SECTION_IDS, 'footer']);
export const VID_RE = /^[0-9a-f]{32}$/;
const SID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export const MAX_VISITS = 5000;
export const MAX_SECTIONS = 12;
export const MAX_DURATION = 86400;
export const TOP_N = 15;
export const LIVE_MS = 5 * 60 * 1000;
const DAY_MS = 86400000;
const RANGE_DAYS = { today: 1, '7d': 7, '30d': 30, all: 365 };
const PRIVACY_MODES = ['notice', 'optin', 'off'];
const PRIVACY_TTL_MS = 10000;
const PURGE_EVERY_MS = DAY_MS;
const SEARCH_SCAN = 1500;
export const MAX_INDEX = 20000;
const FETCH_CHUNK = 200;
const PURGE_CHUNK = 500; // visitors per index read in purge, and per index trim
const PURGE_MAX_CHUNKS = 10; // so one purge run removes at most 5,000 visitors; the next run continues
export const NEW_RECORDS_PER_IP_DAY = 30;
const NEWREC_TTL_SEC = 2 * 86400;
export const DAILY_HIT_BUDGET = 20000;
export const REF_FIELD_CAP = 1500;
const INDEX_TRIM_SAMPLE = 0.02;
const STATS_TTL_SEC = 400 * 86400;
const BUDGET_TTL_SEC = 3 * 86400;

export const KEYS = {
  day: (d) => `stats:${d}`,
  uniq: (d) => `uniq:${d}`,
  visitor: (vid) => `visitor:${vid}`,
  budget: (d) => `budget:${d}`,
  newrec: (ip, d) => `newrec:${ip}:${d}`,
  index: 'visitors:index',
  visits: 'visits',
  purged: 'purge:last',
};

/* ------------------------------------------------------------------ small helpers */

export const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const intIn = (v, min, max, def) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
/** Printable text, no control characters and no `|` (the counter field separator), clamped. */
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Zl}\p{Zp}|]/gu, '').trim().slice(0, max) : '');
const cell = (...parts) => parts.map((p) => (p === null || p === undefined ? '' : String(p))).join('|');
const pick = (v, allowed, def) => (allowed.includes(v) ? v : def);

export function normPrivacy(p) {
  const o = isObj(p) ? p : {};
  return { mode: pick(o.mode, PRIVACY_MODES, 'notice'), retentionDays: intIn(o.retentionDays, 1, 3650, 180) };
}

/** Referrer host: lower case, no `www.`, http(s) URLs or bare hosts only, own host dropped. */
function refHost(v, selfHost) {
  if (typeof v !== 'string' || !v.trim()) return '';
  const s = v.trim().slice(0, 300);
  let host = '';
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'http://' + s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    host = u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
  if (!/^[a-z0-9.-]{1,80}$/.test(host) || (!host.includes('.') && host !== 'localhost')) return '';
  const self = String(selfHost || '').toLowerCase().replace(/:\d+$/, '').replace(/^www\./, '');
  return self && host === self ? '' : host;
}

/** Allow-listed referrer brands -> the one host each is stored under (a fixed set, so it cannot grow). */
const KNOWN_BRANDS = new Map([
  ['google', 'google.com'], ['bing', 'bing.com'], ['duckduckgo', 'duckduckgo.com'], ['yahoo', 'yahoo.com'], ['yandex', 'yandex.com'],
  ['baidu', 'baidu.com'], ['facebook', 'facebook.com'], ['instagram', 'instagram.com'], ['twitter', 'twitter.com'], ['linkedin', 'linkedin.com'],
  ['github', 'github.com'], ['whatsapp', 'whatsapp.com'], ['telegram', 'telegram.org'], ['youtube', 'youtube.com'], ['reddit', 'reddit.com'],
  ['vercel', 'vercel.com'],
]);
/** Allow-listed short hosts that are matched whole (the brand is the registrable host itself). */
const KNOWN_HOSTS = new Set(['x.com', 't.co', 'wa.me', 't.me']);
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'or', 'ne']);

/**
 * The fixed host an allow-listed referrer is bucketed under, or '' for any other host. Matching uses the
 * registrable part (`l.facebook.com` and `m.facebook.com` -> `facebook.com`, `google.com.sa` -> `google.com`,
 * `x.com`, `t.co`, `wa.me`, `t.me` whole). The result is always one of ~20 fixed hosts, so a spoofed
 * `google.<anything>` cannot widen the set of counter fields.
 * @param {string} host lower case host without `www.`, as returned by refHost
 */
export function knownReferrer(host) {
  const labels = String(host || '').split('.').filter(Boolean);
  if (labels.length < 2) return '';
  const last2 = labels.slice(-2).join('.');
  if (KNOWN_HOSTS.has(last2)) return last2;
  const tld = labels[labels.length - 1];
  const brand = labels.length >= 3 && tld.length === 2 && SECOND_LEVEL.has(labels[labels.length - 2]) ? labels[labels.length - 3] : labels[labels.length - 2];
  return KNOWN_BRANDS.get(brand) || '';
}

function cleanPath(v) {
  const s = clean(v, 200).split(/[?#]/)[0];
  return s.startsWith('/') ? s : '/';
}

function addTheme(list, theme) {
  const out = Array.isArray(list) ? list.filter((t) => THEME_IDS.includes(t)) : [];
  if (theme && !out.includes(theme)) out.push(theme);
  return out;
}

/* ------------------------------------------------------------------ hit validation */

/**
 * Validate and clamp a raw browser body. Returns null for anything that is not a known hit type
 * (or an event with an unknown name). Never throws.
 * @param {any} raw
 * @param {{host?: string}} [ctx]
 */
export function sanitizeHit(raw, ctx = {}) {
  if (!isObj(raw)) return null;
  const type = pick(raw.type, ['visit', 'ping', 'event'], '');
  if (!type) return null;
  const ev = isObj(raw.event) ? raw.event : {};
  const event = type === 'event' ? pick(typeof ev.name === 'string' ? ev.name : '', EVENT_NAMES, '') : '';
  if (type === 'event' && !event) return null;

  const u = isObj(raw.utm) ? raw.utm : {};
  const utm = { source: clean(u.source, 80), medium: clean(u.medium, 80), campaign: clean(u.campaign, 80) };
  const s = isObj(raw.screen) ? raw.screen : {};
  const w = intIn(s.w, 0, 10000, 0);
  const h = intIn(s.h, 0, 10000, 0);
  const sections = [];
  if (Array.isArray(raw.sections)) {
    for (const id of raw.sections.slice(0, MAX_SECTIONS)) if (HIT_SECTIONS.includes(id) && !sections.includes(id)) sections.push(id);
  }
  return {
    type,
    vid: typeof raw.vid === 'string' ? raw.vid : '',
    sid: typeof raw.sid === 'string' && SID_RE.test(raw.sid) ? raw.sid : '',
    theme: pick(raw.theme, THEME_IDS, ''),
    lang: raw.lang === 'ar' ? 'ar' : 'en',
    path: cleanPath(raw.path),
    ref: refHost(raw.ref, ctx.host),
    utm: utm.source || utm.medium || utm.campaign ? utm : null,
    screen: w > 0 && h > 0 ? { w, h } : null,
    sections,
    dur: intIn(raw.dur, 0, MAX_DURATION, 0),
    event,
    consent: raw.consent === true ? true : raw.consent === false ? false : undefined,
  };
}

/* ------------------------------------------------------------------ privacy settings */

let privacyCache = null;
/** Forget the cached privacy settings (tests, and after publishing). */
export function resetPrivacyCache() {
  privacyCache = null;
}

/**
 * `{mode, retentionDays}` of the published content (baked defaults when nothing is published),
 * cached for 10 s per store. Throws when the store cannot be read, so callers record nothing
 * rather than guess a mode.
 */
export async function readPrivacy(store, { fresh = false } = {}) {
  const nowMs = Date.now();
  if (!fresh && privacyCache && privacyCache.store === store && nowMs - privacyCache.at < PRIVACY_TTL_MS) return privacyCache.value;
  const pub = await getPublished(store);
  let doc = pub && pub.content;
  if (!doc || !doc.privacy) doc = await bakedContent();
  const value = normPrivacy(doc && doc.privacy);
  privacyCache = { store, at: nowMs, value };
  return value;
}

/* ------------------------------------------------------------------ recording */

async function readRecord(store, vid) {
  const r = await store.get(KEYS.visitor(vid));
  return isObj(r) ? r : null;
}

/**
 * Count one accepted hit against the global daily budget (INCR + EXPIRE NX in one pipeline, together
 * with the visitor read when there is a visitor id, so it costs no extra round trip).
 * @returns {Promise<{ok: boolean, rec: any}>} `ok` is false once the day already took DAILY_HIT_BUDGET hits
 */
async function admit(c, readRec) {
  const key = KEYS.budget(c.day);
  const res = await c.store.pipeline((p) => {
    if (readRec) p.get(KEYS.visitor(c.vid));
    p.incr(key);
    p.expire(key, BUDGET_TTL_SEC, 'NX');
  });
  const n = Number(res[readRec ? 1 : 0]);
  return { ok: n <= DAILY_HIT_BUDGET, rec: readRec && isObj(res[0]) ? res[0] : null };
}

/**
 * The referrer part of the `V|` field: an allow-listed host under its fixed name, otherwise the real host
 * (or `utm:<source>`) while the day hash is small, and `other` once it holds more than REF_FIELD_CAP fields.
 * Costs one HLEN only when the referrer is not allow-listed.
 */
async function referrerKey(c, hit) {
  const known = hit.ref ? knownReferrer(hit.ref) : '';
  if (known) return known;
  const raw = hit.ref || (hit.utm && hit.utm.source ? 'utm:' + hit.utm.source : '');
  if (!raw) return '';
  return (await c.store.hlen(KEYS.day(c.day))) > REF_FIELD_CAP ? 'other' : raw;
}

/**
 * Record one hit. Resolves with nothing; drops silently (bots, privacy, invalid input, daily budget).
 * @param {any} store
 * @param {any} rawHit body sent by the browser (validated here)
 * @param {{ipHash?: string, geo?: {country?: string, region?: string, city?: string}, ua?: {device?: string, browser?: string, os?: string, bot?: boolean}, now?: number, privacy?: {mode?: string, retentionDays?: number}, host?: string, random?: () => number}} [ctx]
 *   `ipHash` limits a client to NEW_RECORDS_PER_IP_DAY new visitor records a day (counter `newrec:`); without it
 *   there is no per-client limit. It is never written into a record.
 *   `random` replaces Math.random for the 2% index-trim sample (tests).
 * @returns {Promise<void>}
 */
export async function recordHit(store, rawHit, ctx = {}) {
  const now = Number.isFinite(ctx.now) ? ctx.now : Date.now();
  const privacy = normPrivacy(ctx.privacy);
  if (privacy.mode === 'off') return;
  const ua = ctx.ua || {};
  if (ua.bot) return;
  const hit = sanitizeHit(rawHit, ctx);
  if (!hit) return;
  if (hit.consent === false) return;
  if (privacy.mode === 'optin' && hit.consent !== true) return;
  const hasVid = VID_RE.test(hit.vid);
  if (!hasVid && privacy.mode !== 'notice') return;

  const g = ctx.geo || {};
  const country = /^[A-Za-z]{2}$/.test(g.country || '') ? g.country.toUpperCase() : '';
  const c = {
    store,
    now,
    day: dayOf(now),
    ttl: privacy.retentionDays * 86400,
    hasVid,
    vid: hit.vid,
    ipHash: typeof ctx.ipHash === 'string' ? ctx.ipHash : '',
    country,
    region: clean(g.region, 10),
    city: clean(g.city, 60),
    device: pick(ua.device, ['mobile', 'tablet', 'desktop'], 'desktop'),
    browser: clean(ua.browser, 30) || 'Other',
    os: clean(ua.os, 30) || 'Other',
    random: typeof ctx.random === 'function' ? ctx.random : Math.random,
  };
  if (hit.type === 'visit') return recordVisit(c, hit);
  if (hit.type === 'ping') return recordPing(c, hit);
  return recordEvent(c, hit);
}

async function recordVisit(c, hit) {
  const { store, now, day } = c;
  const adm = await admit(c, c.hasVid);
  if (!adm.ok) return;
  const rec = adm.rec;
  const sameSession = Boolean(rec && rec.sid && rec.sid === hit.sid);
  if (sameSession && rec.theme === hit.theme) return; // reload inside one session: not a new visit

  if (sameSession) {
    // The visitor switched theme: a theme view, not another visit.
    const next = { ...rec, last: now, theme: hit.theme, themes: addTheme(rec.themes, hit.theme), path: hit.path, lang: hit.lang, dur: 0 };
    await store.pipeline((p) => {
      p.hincrby(KEYS.day(day), cell('T', hit.theme), 1);
      p.expire(KEYS.day(day), STATS_TTL_SEC, 'NX');
      p.set(KEYS.visitor(c.vid), next, { ex: c.ttl });
      p.zadd(KEYS.index, now, c.vid);
    });
    return;
  }

  const flag = !c.hasVid ? 'a' : !rec ? 'n' : rec.day !== day ? 'r' : 'x';
  const field = cell('V', flag, c.country, c.city, c.device, c.browser, c.os, hit.lang, hit.theme, await referrerKey(c, hit));
  if (!c.hasVid) {
    await store.pipeline((p) => {
      p.hincrby(KEYS.day(day), field, 1);
      p.expire(KEYS.day(day), STATS_TTL_SEC, 'NX');
    });
    return;
  }
  if (flag === 'n' && c.ipHash && !(await claimNewRecord(c))) {
    // This client already created its daily allowance of records: count the visit and the unique visitor, store nothing else.
    await store.pipeline((p) => {
      p.hincrby(KEYS.day(day), field, 1);
      p.expire(KEYS.day(day), STATS_TTL_SEC, 'NX');
      p.pfadd(KEYS.uniq(day), c.vid);
      p.expire(KEYS.uniq(day), STATS_TTL_SEC, 'NX');
    });
    return;
  }
  const next = {
    first: (rec && Number(rec.first)) || now,
    last: now,
    day,
    visits: (rec ? Number(rec.visits) || 0 : 0) + 1,
    sid: hit.sid,
    theme: hit.theme,
    themes: addTheme(rec && rec.themes, hit.theme),
    country: c.country,
    region: c.region,
    city: c.city,
    device: c.device,
    browser: c.browser,
    os: c.os,
    lang: hit.lang,
    ref: hit.ref,
    utm: hit.utm,
    path: hit.path,
    screen: hit.screen,
    dur: 0,
    secs: [],
    events: rec && isObj(rec.events) ? rec.events : {},
  };
  const entry = {
    t: now, vid: c.vid, sid: hit.sid, new: flag === 'n', theme: hit.theme, lang: hit.lang, path: hit.path, ref: hit.ref, utm: hit.utm,
    screen: hit.screen, country: c.country, region: c.region, city: c.city, device: c.device, browser: c.browser, os: c.os,
  };
  await store.pipeline((p) => {
    p.hincrby(KEYS.day(day), field, 1);
    p.set(KEYS.visitor(c.vid), next, { ex: c.ttl });
    p.zadd(KEYS.index, now, c.vid);
    p.lpush(KEYS.visits, entry);
    p.ltrim(KEYS.visits, 0, MAX_VISITS - 1);
    p.expire(KEYS.day(day), STATS_TTL_SEC, 'NX');
    if (flag !== 'x') {
      p.pfadd(KEYS.uniq(day), c.vid);
      p.expire(KEYS.uniq(day), STATS_TTL_SEC, 'NX');
    }
  });
  // Only a new visitor can grow the index; trim it on a 2% sample of those.
  if (flag === 'n' && c.random() < INDEX_TRIM_SAMPLE) await trimIndex(store);
}

/**
 * Count one NEW visitor record for this client today (INCR + EXPIRE NX in one pipeline).
 * @returns {Promise<boolean>} false once the client already created NEW_RECORDS_PER_IP_DAY records today
 */
async function claimNewRecord(c) {
  const key = KEYS.newrec(c.ipHash, c.day);
  const [n] = await c.store.pipeline((p) => {
    p.incr(key);
    p.expire(key, NEWREC_TTL_SEC, 'NX');
  });
  return Number(n) <= NEW_RECORDS_PER_IP_DAY;
}

/** Remove visitors from the index and delete their records. @returns {Promise<number>} index entries removed */
async function dropVisitors(store, ids) {
  if (!ids.length) return 0;
  const res = await store.pipeline((p) => {
    for (const id of ids) p.zrem(KEYS.index, id);
    for (const id of ids) p.del(KEYS.visitor(id));
  });
  return res.slice(0, ids.length).reduce((sum, n) => sum + (Number(n) || 0), 0);
}

/**
 * Keep the index at MAX_INDEX: the visitors seen least recently (lowest scores) go, at most PURGE_CHUNK per
 * call, together with their records, so evicted visitors do not stay behind as unreachable `visitor:` keys.
 */
async function trimIndex(store) {
  const overflow = Number(await store.zcard(KEYS.index)) - MAX_INDEX;
  if (!(overflow > 0)) return;
  const ids = await store.zrangebyscore(KEYS.index, '-inf', '+inf', { offset: 0, count: Math.min(overflow, PURGE_CHUNK) });
  await dropVisitors(store, ids);
}

async function recordPing(c, hit) {
  if (!c.hasVid) return; // durations and sections are deduplicated per visitor, so they need a record
  const { store, now, day } = c;
  const adm = await admit(c, true);
  const rec = adm.rec;
  if (!adm.ok || !rec || rec.sid !== hit.sid || (hit.theme && hit.theme !== rec.theme)) return;

  const theme = rec.theme || '';
  const prev = Number(rec.dur) || 0;
  let delta = 0;
  let first = false;
  if (hit.dur > 0) {
    if (hit.dur >= prev) {
      delta = hit.dur - prev;
      first = prev === 0;
    } else {
      delta = hit.dur; // the page was reloaded inside the session: a new page view starts at zero
      first = true;
    }
  }
  const seen = Array.isArray(rec.secs) ? rec.secs : [];
  const fresh = hit.sections.filter((s) => !seen.includes(s));
  const next = { ...rec, last: now, dur: hit.dur > 0 ? hit.dur : prev, secs: [...seen, ...fresh] };
  await store.pipeline((p) => {
    if (delta > 0) p.hincrby(KEYS.day(day), cell('D', theme), delta);
    if (first) p.hincrby(KEYS.day(day), cell('N', theme), 1);
    if (fresh.length) p.hincrby(KEYS.day(day), cell('S', [...fresh].sort().join(',')), 1);
    if (delta > 0 || first || fresh.length) p.expire(KEYS.day(day), STATS_TTL_SEC, 'NX');
    p.set(KEYS.visitor(c.vid), next, { ex: c.ttl });
    p.zadd(KEYS.index, now, c.vid);
  });
}

async function recordEvent(c, hit) {
  const { store, now, day } = c;
  const adm = await admit(c, c.hasVid);
  if (!adm.ok) return;
  const rec = adm.rec;
  const theme = hit.theme || (rec && rec.theme) || '';
  const field = cell('E', theme, hit.event);
  if (!rec) {
    await store.pipeline((p) => {
      p.hincrby(KEYS.day(day), field, 1);
      p.expire(KEYS.day(day), STATS_TTL_SEC, 'NX');
    });
    return;
  }
  const events = isObj(rec.events) ? { ...rec.events } : {};
  events[hit.event] = (Number(events[hit.event]) || 0) + 1;
  const next = { ...rec, last: now, events };
  await store.pipeline((p) => {
    p.hincrby(KEYS.day(day), field, 1);
    p.expire(KEYS.day(day), STATS_TTL_SEC, 'NX');
    p.set(KEYS.visitor(c.vid), next, { ex: c.ttl });
    p.zadd(KEYS.index, now, c.vid);
  });
}

/* ------------------------------------------------------------------ stats */

const bump = (map, key, n) => map.set(key, (map.get(key) || 0) + n);
function top(map, limit = TOP_N) {
  return [...map.entries()]
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, limit)
    .map(([k, n]) => ({ k, n }));
}

/** Visitors seen in the last 5 minutes: the newest index entries whose record says so. */
async function liveCount(store, now) {
  const cutoff = now - LIVE_MS;
  const page = 25;
  let count = 0;
  for (let off = 0; off < 200; off += page) {
    const ids = await store.zrevrange(KEYS.index, off, off + page - 1);
    if (!ids.length) break;
    const recs = await store.pipeline((p) => ids.forEach((id) => p.get(KEYS.visitor(id))));
    let live = 0;
    for (const r of recs) if (isObj(r) && Number(r.last) >= cutoff) live++;
    count += live;
    if (live < ids.length) break; // the index is ordered by last seen, so the rest is older
  }
  return count;
}

/**
 * Aggregate the per-day counters of a range.
 * @param {any} store
 * @param {'today'|'7d'|'30d'|'all'} range unknown values fall back to `7d`; `all` is the last 365 days
 * @param {number} [now] ms
 */
export async function getStats(store, range = '7d', now = Date.now()) {
  const rg = Object.hasOwn(RANGE_DAYS, range) ? range : '7d';
  const days = [];
  for (let i = RANGE_DAYS[rg] - 1; i >= 0; i--) days.push(dayOf(now - i * DAY_MS));

  const res = await store.pipeline((p) => {
    for (const d of days) p.hgetall(KEYS.day(d));
    p.pfcount(...days.map(KEYS.uniq));
  });
  const uniques = Number(res[days.length]) || 0;

  const t = { visits: 0, newVisitors: 0, returning: 0, durSum: 0, durN: 0 };
  const m = { countries: new Map(), cities: new Map(), devices: new Map(), browsers: new Map(), os: new Map(), languages: new Map(), referrers: new Map(), sections: new Map(), events: new Map() };
  const themes = new Map();
  const th = (id) => {
    if (!themes.has(id)) themes.set(id, { id, visits: 0, durSum: 0, durN: 0, events: 0, byEvent: {} });
    return themes.get(id);
  };
  const byDay = days.map((day, i) => {
    const row = { day, visits: 0, uniques: 0 };
    const hash = isObj(res[i]) ? res[i] : {};
    for (const [field, raw] of Object.entries(hash)) {
      const v = Number(raw);
      if (!Number.isFinite(v) || v <= 0) continue;
      const f = field.split('|');
      if (f[0] === 'V') {
        const [, flag, country, city, device, browser, os, lang, theme, ref] = f;
        t.visits += v;
        row.visits += v;
        if (flag === 'n') t.newVisitors += v;
        if (flag === 'r') t.returning += v;
        if (flag === 'n' || flag === 'r') row.uniques += v;
        bump(m.countries, country || 'Unknown', v);
        if (city) bump(m.cities, country ? `${city}, ${country}` : city, v);
        bump(m.devices, device || 'desktop', v);
        bump(m.browsers, browser || 'Other', v);
        bump(m.os, os || 'Other', v);
        bump(m.languages, lang || 'en', v);
        bump(m.referrers, ref || 'direct', v);
        if (theme) th(theme).visits += v;
      } else if (f[0] === 'T') {
        if (f[1]) th(f[1]).visits += v;
      } else if (f[0] === 'D') {
        t.durSum += v;
        if (f[1]) th(f[1]).durSum += v;
      } else if (f[0] === 'N') {
        t.durN += v;
        if (f[1]) th(f[1]).durN += v;
      } else if (f[0] === 'S') {
        for (const id of (f[1] || '').split(',')) if (id) bump(m.sections, id, v);
      } else if (f[0] === 'E') {
        bump(m.events, f[2], v);
        if (f[1]) {
          const x = th(f[1]);
          x.events += v;
          x.byEvent[f[2]] = (x.byEvent[f[2]] || 0) + v;
        }
      }
    }
    return row;
  });

  const first = byDay.findIndex((r) => r.visits > 0);
  return {
    range: rg,
    totals: {
      visits: t.visits,
      uniques,
      newVisitors: t.newVisitors,
      returning: t.returning,
      avgDur: t.durN ? Math.round(t.durSum / t.durN) : 0,
    },
    byDay: rg === 'all' ? (first < 0 ? [] : byDay.slice(first)) : byDay,
    countries: top(m.countries),
    cities: top(m.cities),
    devices: top(m.devices),
    browsers: top(m.browsers),
    os: top(m.os),
    languages: top(m.languages),
    themes: [...themes.values()]
      .filter((x) => x.visits > 0 || x.events > 0 || x.durN > 0)
      .sort((a, b) => b.visits - a.visits || (a.id < b.id ? -1 : 1))
      .map((x) => ({ id: x.id, visits: x.visits, avgDur: x.durN ? Math.round(x.durSum / x.durN) : 0, events: x.events, byEvent: x.byEvent })),
    referrers: top(m.referrers),
    sections: top(m.sections),
    events: top(m.events),
    live: { now: await liveCount(store, now) },
  };
}

/* ------------------------------------------------------------------ visitors */

function rowOf(id, r) {
  return {
    id,
    first: Number(r.first) || 0,
    last: Number(r.last) || 0,
    visits: Number(r.visits) || 0,
    country: r.country || '',
    region: r.region || '',
    city: r.city || '',
    device: r.device || '',
    browser: r.browser || '',
    os: r.os || '',
    lang: r.lang || '',
    theme: r.theme || '',
    themes: Array.isArray(r.themes) ? r.themes : [],
    ref: r.ref || '',
    utm: r.utm || null,
    screen: r.screen || null,
    path: r.path || '/',
    dur: Number(r.dur) || 0,
    sections: Array.isArray(r.secs) ? r.secs : [],
    events: isObj(r.events) ? r.events : {},
  };
}

/** Records for ids, in order, `null` where the record is gone (chunked pipelines). */
async function fetchRecords(store, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += FETCH_CHUNK) {
    const part = ids.slice(i, i + FETCH_CHUNK);
    const recs = await store.pipeline((p) => part.forEach((id) => p.get(KEYS.visitor(id))));
    for (const r of recs) out.push(isObj(r) ? r : null);
  }
  return out;
}

let regionNames = null;
function countryName(code) {
  if (!code) return '';
  try {
    regionNames = regionNames || new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(code) || '';
  } catch {
    return '';
  }
}

function matches(id, r, needle) {
  if (id.startsWith(needle)) return true;
  const hay = [r.country, countryName(r.country), r.city, r.browser, r.os, r.theme, ...(Array.isArray(r.themes) ? r.themes : []), r.ref, r.utm && r.utm.source]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
  return hay.includes(needle);
}

/**
 * Visitors, newest first. `q` (case-insensitive) matches country (code or name), city, browser, OS,
 * theme, referrer, or the start of the visitor id; searching looks at the 1,500 most recent visitors.
 * `total` is the number of matching index entries (entries whose record already expired are skipped).
 * @returns {Promise<{items: ReturnType<typeof rowOf>[], total: number}>}
 */
export async function listVisitors(store, { q = '', limit = 50, offset = 0 } = {}) {
  const lim = intIn(limit, 1, 100, 50);
  const off = intIn(offset, 0, 1_000_000, 0);
  const needle = String(q || '').trim().toLowerCase().slice(0, 80);

  if (!needle) {
    const ids = await store.zrevrange(KEYS.index, 0, MAX_INDEX - 1);
    const page = ids.slice(off, off + lim);
    const recs = await fetchRecords(store, page);
    const items = [];
    recs.forEach((r, i) => r && items.push(rowOf(page[i], r)));
    return { items, total: ids.length };
  }
  const ids = await store.zrevrange(KEYS.index, 0, SEARCH_SCAN - 1);
  const recs = await fetchRecords(store, ids);
  const hits = [];
  recs.forEach((r, i) => r && matches(ids[i], r, needle) && hits.push(rowOf(ids[i], r)));
  return { items: hits.slice(off, off + lim), total: hits.length };
}

/** Every visitor row (newest first, at most `max`), for exports. */
export async function exportVisitors(store, max = 5000) {
  const ids = await store.zrevrange(KEYS.index, 0, intIn(max, 1, MAX_INDEX, 5000) - 1);
  const recs = await fetchRecords(store, ids);
  const rows = [];
  recs.forEach((r, i) => r && rows.push(rowOf(ids[i], r)));
  return rows;
}

/** The last `limit` recorded visits (newest first). */
export async function recentVisits(store, limit = 100) {
  const items = await store.lrange(KEYS.visits, 0, intIn(limit, 1, MAX_VISITS, 100) - 1);
  return items.filter(isObj);
}

/* ------------------------------------------------------------------ erase and purge */

/**
 * Remove a visitor: the record, the index entry and their recent visit entries. Aggregate day
 * counters are left alone. Nothing is rebuilt: the visits list is read once and each of this visitor's
 * entries is removed by its exact stored value (LREM), so hits that arrive meanwhile are kept.
 * @returns {Promise<{removed: boolean, visits: number}>} `removed` is true when a record or index entry existed
 */
export async function eraseVisitor(store, vid) {
  if (typeof vid !== 'string' || !VID_RE.test(vid)) throw new RangeError('invalid visitor id');
  const rec = await readRecord(store, vid);
  const [, indexed] = await store.pipeline((p) => {
    p.del(KEYS.visitor(vid));
    p.zrem(KEYS.index, vid);
  });
  const mine = (await store.lrange(KEYS.visits, 0, -1)).filter((e) => isObj(e) && e.vid === vid);
  let removedVisits = 0;
  if (mine.length) {
    const res = await store.pipeline((p) => mine.forEach((e) => p.lrem(KEYS.visits, 0, e)));
    removedVisits = res.reduce((sum, n) => sum + Number(n), 0);
  }
  return { removed: Boolean(rec) || Number(indexed) > 0, visits: removedVisits };
}

/**
 * Delete visitors last seen more than `days` days ago and visit entries older than that.
 * Cheap and bounded by design: the stale visitors are one score range of the index, worked in up to
 * PURGE_MAX_CHUNKS chunks of PURGE_CHUNK per run (each member is removed from the index and its `visitor:`
 * record deleted, so a short custom `days` really erases them and nothing is orphaned; a bigger backlog
 * continues on the next run). The visits list is read once and each stale entry is removed by its exact
 * stored value (LREM), so entries pushed or removed by other requests meanwhile are never touched.
 * @returns {Promise<{visitors: number, visits: number}>}
 */
export async function purge(store, days, now = Date.now()) {
  const d = intIn(days, 1, 3650, NaN);
  if (!Number.isFinite(d)) throw new RangeError('days must be a number');
  const cutoff = now - d * DAY_MS;
  const older = '(' + cutoff; // exclusive: last seen strictly before the cutoff

  let removedVisitors = 0;
  for (let i = 0; i < PURGE_MAX_CHUNKS; i++) {
    // the removed members leave the range, so every read starts at offset 0
    const chunk = await store.zrangebyscore(KEYS.index, '-inf', older, { offset: 0, count: PURGE_CHUNK });
    removedVisitors += await dropVisitors(store, chunk);
    if (chunk.length < PURGE_CHUNK) break;
  }

  const entries = await store.lrange(KEYS.visits, 0, -1);
  const stale = new Map(); // stored JSON -> value, so identical entries are removed with one command
  for (const e of entries) if (!isObj(e) || !(Number(e.t) >= cutoff)) stale.set(JSON.stringify(e), e);
  const values = [...stale.values()];
  let removedVisits = 0;
  for (let i = 0; i < values.length; i += PURGE_CHUNK) {
    const res = await store.pipeline((p) => values.slice(i, i + PURGE_CHUNK).forEach((e) => p.lrem(KEYS.visits, 0, e)));
    removedVisits += res.reduce((sum, n) => sum + (Number(n) || 0), 0);
  }
  return { visitors: removedVisitors, visits: removedVisits };
}

/**
 * Purge with the published retention at most once a day (called when the admin reads stats).
 * Never throws.
 */
export async function maybePurge(store, now = Date.now()) {
  try {
    const last = Number(await store.get(KEYS.purged)) || 0;
    if (now - last < PURGE_EVERY_MS) return null;
    await store.set(KEYS.purged, now, { ex: 2 * 86400 });
    const { retentionDays } = await readPrivacy(store, { fresh: true });
    return await purge(store, retentionDays, now);
  } catch (err) {
    console.error('[analytics] purge failed:', err && err.message ? err.message : err);
    return null;
  }
}

/* ------------------------------------------------------------------ CSV */

/** One CSV cell: quoted when it holds a comma, quote or newline; formula starters get a leading apostrophe. */
export function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) s = v.join(' ');
  else if (typeof v === 'object') s = Object.entries(v).map(([k, n]) => `${k}:${n}`).join('; ');
  else s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/**
 * CSV text from columns `[{key, label?, get?}]` and rows. Lines end with CRLF.
 * @param {{key: string, label?: string, get?: (row: any) => any}[]} columns
 * @param {any[]} rows
 */
export function toCsv(columns, rows) {
  const lines = [columns.map((c) => csvCell(c.label || c.key)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(c.get ? c.get(row) : row[c.key])).join(','));
  return lines.join('\r\n') + '\r\n';
}

const iso = (ms) => (Number(ms) > 0 ? new Date(Number(ms)).toISOString() : '');
export const VISITOR_COLUMNS = [
  { key: 'id' },
  { key: 'first', get: (r) => iso(r.first) },
  { key: 'last', get: (r) => iso(r.last) },
  { key: 'visits' },
  { key: 'country' },
  { key: 'region' },
  { key: 'city' },
  { key: 'device' },
  { key: 'browser' },
  { key: 'os' },
  { key: 'lang' },
  { key: 'theme' },
  { key: 'themes' },
  { key: 'referrer', get: (r) => r.ref || (r.utm && r.utm.source ? 'utm:' + r.utm.source : '') },
  { key: 'last_duration', get: (r) => r.dur },
  { key: 'sections' },
  { key: 'events' },
];

/** CSV of `listVisitors` rows (header row first). */
export function visitorsToCsv(rows) {
  return toCsv(VISITOR_COLUMNS, rows);
}
