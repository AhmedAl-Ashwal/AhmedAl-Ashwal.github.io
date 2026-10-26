import { ADMIN_HEADERS, SECRET } from './helpers/test-env.mjs';
import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { signSession } from '../lib/auth.mjs';
import { store } from '../lib/store.mjs';
import { recordHit, resetPrivacyCache } from '../lib/analytics.mjs';
import hit from '../api/hit.mjs';
import adminStats from '../lib/handlers/admin-stats.mjs';
import adminVisitors from '../lib/handlers/admin-visitors.mjs';
import adminPurge from '../lib/handlers/admin-purge.mjs';
import adminExport from '../lib/handlers/admin-export.mjs';
import { invoke } from './helpers/mock-http.mjs';

beforeEach(() => {
  store.clear();
  resetPrivacyCache();
  // the handler draws Math.random for the 1% retention purge and the 2% index trim: keep every test deterministic
  mock.method(Math, 'random', () => 0.5);
});
afterEach(() => mock.restoreAll());

const DAY = 86400000;
const BOM = String.fromCharCode(0xfeff);
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const VID = (n) => n.toString(16).padStart(32, '0');
const visit = (n = 1, over = {}) => ({ type: 'visit', vid: VID(n), sid: 'sess-' + n, theme: 'neon', lang: 'en', path: '/', ref: 'https://www.google.com/', ...over });
const send = (body, extra = {}) => {
  const { headers, ...rest } = extra;
  return invoke(hit, { method: 'POST', url: '/api/hit', body, headers: { 'user-agent': CHROME, ...headers }, ...rest });
};
const cookies = () => ({ aa_admin: signSession(SECRET) });
const get = (handler, url, extra = {}) => invoke(handler, { url, cookies: cookies(), ...extra });
const write = (handler, method, url, body) => invoke(handler, { method, url, body, cookies: cookies(), headers: ADMIN_HEADERS });
const stats = async (range = 'today') => (await get(adminStats, '/api/admin/stats?range=' + range)).json();
const publishPrivacy = (privacy) => {
  store.set('content:published', { content: { privacy }, etag: 'e1', updatedAt: 'now' });
  resetPrivacyCache();
};
const everything = () => JSON.stringify(store.dump());

test('POST /api/hit answers 204 and the visit shows up in the admin stats with the Vercel geo headers', async () => {
  const res = await send(visit(1), { headers: { 'x-vercel-ip-country': 'SA', 'x-vercel-ip-city': 'Riyadh', host: 'site.test' } });
  assert.equal(res.statusCode, 204);
  assert.equal(res.body, '');
  const st = await stats();
  assert.equal(st.totals.visits, 1);
  assert.equal(st.totals.newVisitors, 1);
  assert.deepEqual(st.countries, [{ k: 'SA', n: 1 }]);
  assert.deepEqual(st.cities, [{ k: 'Riyadh, SA', n: 1 }]);
  assert.deepEqual(st.browsers, [{ k: 'Chrome', n: 1 }]);
  assert.deepEqual(st.os, [{ k: 'Windows', n: 1 }]);
  assert.deepEqual(st.referrers, [{ k: 'google.com', n: 1 }]);
  assert.deepEqual(st.live, { now: 1 });

  await send({ type: 'ping', vid: VID(1), sid: 'sess-1', theme: 'neon', dur: 42, sections: ['hero', 'about'] });
  await send({ type: 'event', vid: VID(1), sid: 'sess-1', theme: 'neon', event: { name: 'cta_whatsapp' } });
  const after = await stats();
  assert.equal(after.totals.avgDur, 42);
  assert.deepEqual(after.events, [{ k: 'cta_whatsapp', n: 1 }]);
  assert.deepEqual(after.themes, [{ id: 'neon', visits: 1, avgDur: 42, events: 1, byEvent: { cta_whatsapp: 1 } }]);
});

test('POST /api/hit accepts sendBeacon text/plain bodies and Vercel pre-parsed bodies', async () => {
  assert.equal((await send(JSON.stringify(visit(2)), { headers: { 'content-type': 'text/plain;charset=UTF-8' } })).statusCode, 204);
  assert.equal((await send(visit(3), { preparsed: true })).statusCode, 204);
  assert.equal((await stats()).totals.visits, 2);
});

test('POST /api/hit drops bots, DNT, Sec-GPC and declined bodies with a quiet 204', async () => {
  assert.equal((await send(visit(4), { headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' } })).statusCode, 204);
  assert.equal((await send(visit(4), { headers: { 'user-agent': 'WhatsApp/2.23.20.0 A' } })).statusCode, 204);
  assert.equal((await send(visit(4), { headers: { 'user-agent': '' } })).statusCode, 204);
  assert.equal((await send(visit(4), { headers: { dnt: '1' } })).statusCode, 204);
  assert.equal((await send(visit(4), { headers: { 'sec-gpc': '1' } })).statusCode, 204);
  assert.equal((await send(visit(4, { consent: false }))).statusCode, 204);
  assert.deepEqual(store.dump(), {}, 'nothing was stored, not even a rate limit counter');
});

test('privacy mode off records nothing, optin needs consent:true, notice records', async () => {
  publishPrivacy({ mode: 'off', retentionDays: 180 });
  assert.equal((await send(visit(5, { consent: true }))).statusCode, 204);
  assert.equal(Object.keys(store.dump()).filter((k) => k !== 'content:published').length, 0);

  publishPrivacy({ mode: 'optin', retentionDays: 180 });
  assert.equal((await send(visit(5))).statusCode, 204);
  assert.equal((await stats()).totals.visits, 0, 'optin without consent');
  assert.equal((await send(visit(5, { consent: true }))).statusCode, 204);
  assert.equal((await stats()).totals.visits, 1, 'optin with consent');

  publishPrivacy({ mode: 'notice', retentionDays: 180 });
  assert.equal((await send(visit(6))).statusCode, 204);
  assert.equal((await stats()).totals.visits, 2);

  publishPrivacy({ mode: 'bogus' }); // invalid published value falls back to notice
  assert.equal((await send(visit(7))).statusCode, 204);
  assert.equal((await stats()).totals.visits, 3);
});

test('invalid input: 400 for bad or non-object JSON, 413 over 4 KB, 405 for other methods, 204 for unknown hits', async () => {
  assert.equal((await send('{nope')).statusCode, 400);
  assert.equal((await send([visit(1)])).statusCode, 400);
  assert.equal((await send('"text"')).statusCode, 400);
  assert.equal((await send(visit(1, { path: '/' + 'x'.repeat(5000) }))).statusCode, 413);
  const big = await send(visit(1, { path: '/' + 'x'.repeat(5000) }));
  assert.equal(big.json().error, 'payload_too_large');
  assert.equal((await invoke(hit, { method: 'GET', url: '/api/hit' })).statusCode, 405);
  assert.equal((await send({})).statusCode, 204);
  assert.equal((await send({ type: 'launch_missiles' })).statusCode, 204);
  assert.equal((await send({ type: 'event', vid: VID(1), event: { name: 'nope' } })).statusCode, 204);
  assert.equal((await send(visit(1, { path: '/' + 'x'.repeat(3000) }))).statusCode, 204, 'a long path under 4 KB is clamped, not rejected');
  assert.equal((await send(visit(1, { theme: '<img src=x>', sections: 'about', screen: 'big', utm: 'x' }))).statusCode, 204);
  const st = await stats();
  assert.equal(st.totals.visits, 1, 'only the sid-deduplicated valid visit counted (same session twice = one visit)');
});

test('hit rate limit 60/min', async () => {
  for (let i = 0; i < 60; i++) assert.equal((await send({ type: 'ping', vid: VID(8), sid: 's' }, { ip: '198.51.100.9' })).statusCode, 204, 'hit ' + (i + 1));
  const blocked = await send(visit(8), { ip: '198.51.100.9' });
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().error, 'rate_limited');
  assert.ok(Number(blocked.getHeader('retry-after')) >= 1);
  assert.equal((await send(visit(9), { ip: '198.51.100.10' })).statusCode, 204, 'another address is not limited');
  assert.equal((await stats()).totals.visits, 1);
});

test('no stored value contains the raw IP', async () => {
  const ip = '198.51.100.23';
  const headers = { 'x-forwarded-for': ip + ', 10.0.0.1', 'x-real-ip': ip, 'x-vercel-forwarded-for': ip };
  await send(visit(10, { path: '/home' }), { ip, headers });
  await send({ type: 'ping', vid: VID(10), sid: 'sess-10', theme: 'neon', dur: 5, sections: ['hero'] }, { ip, headers });
  await send({ type: 'event', vid: VID(10), sid: 'sess-10', theme: 'neon', event: { name: 'cta_email' } }, { ip, headers });
  const text = everything();
  assert.ok(text.includes('visitor:' + VID(10)), 'the scan sees the stored data');
  assert.ok(!text.includes(ip), 'raw IP found in the store');
  assert.ok(!text.includes('198.51.100'), 'part of the IP found in the store');
});

test('the hit endpoint fails soft when the store is down and logs once per outage', async () => {
  const log = mock.method(console, 'error', () => {});
  const realGet = store.get;
  try {
    store.get = async () => {
      throw new Error('redis down');
    };
    for (let i = 0; i < 3; i++) {
      const res = await send(visit(11));
      assert.equal(res.statusCode, 204);
      assert.equal(res.body, '');
    }
    assert.equal(log.mock.callCount(), 1, 'logged once');
    assert.match(String(log.mock.calls[0].arguments[1]), /redis down/);
  } finally {
    store.get = realGet;
  }
  assert.equal((await send(visit(11))).statusCode, 204); // works again, resets the streak
  assert.equal((await stats()).totals.visits, 1);
  const realPipeline = store.pipeline;
  try {
    store.pipeline = async () => {
      throw new Error('rate limiter down');
    };
    assert.equal((await send(visit(12))).statusCode, 204);
    assert.equal(log.mock.callCount(), 2, 'a new outage logs again');
  } finally {
    store.pipeline = realPipeline;
    log.mock.restore();
  }
  assert.equal((await send(visit(12))).statusCode, 204);
});

/* ------------------------------------------------------------------ admin endpoints */

test('analytics admin endpoints require a session and X-Admin for writes', async () => {
  for (const [handler, url] of [[adminStats, '/api/admin/stats'], [adminVisitors, '/api/admin/visitors'], [adminExport, '/api/admin/export?what=visitors']]) {
    assert.equal((await invoke(handler, { url })).statusCode, 401, url);
  }
  assert.equal((await invoke(adminPurge, { method: 'POST', url: '/api/admin/purge', body: { days: 30 } })).statusCode, 401);
  assert.equal((await invoke(adminPurge, { method: 'POST', url: '/api/admin/purge', body: { days: 30 }, cookies: cookies() })).statusCode, 403, 'no X-Admin header');
  assert.equal((await invoke(adminVisitors, { method: 'DELETE', url: '/api/admin/visitors?vid=' + VID(1), cookies: cookies() })).statusCode, 403);
  assert.equal((await invoke(adminStats, { method: 'POST', url: '/api/admin/stats', cookies: cookies() })).statusCode, 405);
});

test('GET /api/admin/stats validates the range and returns the spec shape', async () => {
  assert.equal((await get(adminStats, '/api/admin/stats?range=year')).statusCode, 400);
  for (const range of ['today', '7d', '30d', 'all']) {
    const res = await get(adminStats, '/api/admin/stats?range=' + range);
    assert.equal(res.statusCode, 200, range);
    const st = res.json();
    assert.equal(st.range, range);
    assert.deepEqual(Object.keys(st), ['range', 'totals', 'byDay', 'countries', 'cities', 'devices', 'browsers', 'os', 'languages', 'themes', 'referrers', 'sections', 'events', 'live']);
  }
  assert.equal((await get(adminStats, '/api/admin/stats')).json().range, '7d', 'default range');
});

test('visitors: list, search, recent log, erase', async () => {
  await send(visit(20, { theme: 'aurora' }), { headers: { 'x-vercel-ip-country': 'DE', 'x-vercel-ip-city': 'Berlin' } });
  await send(visit(21, { theme: 'neon' }), { headers: { 'x-vercel-ip-country': 'SA', 'x-vercel-ip-city': 'Riyadh' } });
  const all = (await get(adminVisitors, '/api/admin/visitors')).json();
  assert.equal(all.total, 2);
  assert.deepEqual(all.items.map((r) => r.id), [VID(21), VID(20)]);
  assert.equal(all.items[0].city, 'Riyadh');
  assert.equal(all.items[0].visits, 1);
  assert.ok(!JSON.stringify(all).includes('203.0.113.7'));

  assert.deepEqual((await get(adminVisitors, '/api/admin/visitors?q=BERLIN')).json().items.map((r) => r.id), [VID(20)]);
  assert.deepEqual((await get(adminVisitors, '/api/admin/visitors?limit=1&offset=1')).json().items.map((r) => r.id), [VID(20)]);
  assert.equal((await get(adminVisitors, '/api/admin/visitors?recent=1')).json().items.length, 2);

  assert.equal((await write(adminVisitors, 'DELETE', '/api/admin/visitors?vid=nope')).statusCode, 400);
  assert.equal((await write(adminVisitors, 'DELETE', '/api/admin/visitors')).statusCode, 400);
  assert.equal((await write(adminVisitors, 'DELETE', '/api/admin/visitors?vid=' + VID(99))).statusCode, 404);
  const del = await write(adminVisitors, 'DELETE', '/api/admin/visitors?vid=' + VID(20));
  assert.equal(del.statusCode, 200);
  assert.deepEqual(del.json(), { ok: true, visits: 1 });
  assert.deepEqual((await get(adminVisitors, '/api/admin/visitors')).json().items.map((r) => r.id), [VID(21)]);
  assert.equal((await stats()).totals.visits, 2, 'aggregate counters stay');
});

test('POST /api/admin/purge removes old visitors and validates days', async () => {
  const now = Date.now();
  const ctx = (ms) => ({ ua: { device: 'desktop', browser: 'Chrome', os: 'Windows', bot: false }, now: ms, privacy: { mode: 'notice', retentionDays: 365 }, geo: {} });
  await recordHit(store, visit(30), ctx(now - 100 * DAY));
  await recordHit(store, visit(31), ctx(now - 10 * DAY));
  await recordHit(store, visit(32), ctx(now));

  for (const days of [0, -1, 1.5, '30', 99999, true]) {
    assert.equal((await write(adminPurge, 'POST', '/api/admin/purge', { days })).statusCode, 400, JSON.stringify(days));
  }
  assert.equal((await write(adminPurge, 'POST', '/api/admin/purge', [])).statusCode, 400);
  const res = await write(adminPurge, 'POST', '/api/admin/purge', { days: 30 });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { ok: true, days: 30, visitors: 1, visits: 1 });
  assert.deepEqual((await get(adminVisitors, '/api/admin/visitors')).json().items.map((r) => r.id), [VID(32), VID(31)]);

  publishPrivacy({ mode: 'notice', retentionDays: 5 });
  const byDefault = await write(adminPurge, 'POST', '/api/admin/purge', {});
  assert.deepEqual(byDefault.json(), { ok: true, days: 5, visitors: 1, visits: 1 }, 'days defaults to the published retention');
});

test('reading stats purges records older than the published retention, once a day', async () => {
  const now = Date.now();
  const old = { ua: { device: 'desktop', browser: 'Chrome', os: 'Windows', bot: false }, now: now - 200 * DAY, privacy: { mode: 'notice', retentionDays: 365 }, geo: {} };
  await recordHit(store, visit(40), old);
  await recordHit(store, visit(41), { ...old, now });
  assert.equal((await get(adminVisitors, '/api/admin/visitors')).json().total, 2);

  await stats(); // default retention 180 days
  assert.deepEqual((await get(adminVisitors, '/api/admin/visitors')).json().items.map((r) => r.id), [VID(41)]);

  await recordHit(store, visit(42), old);
  await stats(); // within the same day: no second purge
  assert.equal((await get(adminVisitors, '/api/admin/visitors')).json().total, 2);
});

test('retention does not depend on the admin: 1% of hits run the purge, itself limited to once a day', async () => {
  const now = Date.now();
  const old = { ua: { device: 'desktop', browser: 'Chrome', os: 'Windows', bot: false }, now: now - 200 * DAY, privacy: { mode: 'notice', retentionDays: 365 }, geo: {} };
  await recordHit(store, visit(60), old);
  const realRandom = Math.random;
  const ids = async () => (await store.zrevrange('visitors:index', 0, -1)).sort();
  try {
    Math.random = () => 0.5; // not in the 1% sample
    assert.equal((await send(visit(61))).statusCode, 204);
    assert.deepEqual(await ids(), [VID(60), VID(61)], 'no purge yet');
    assert.equal(await store.get('purge:last'), null);

    Math.random = () => 0.0099; // inside the sample
    assert.equal((await send(visit(62))).statusCode, 204);
    assert.deepEqual(await ids(), [VID(61), VID(62)], 'the 200 day old visitor is gone (default retention 180)');
    assert.equal(await store.get(`visitor:${VID(60)}`), null);
    assert.ok(Number(await store.get('purge:last')) >= now);
    assert.equal((await store.lrange('visits', 0, -1)).some((e) => e.vid === VID(60)), false, 'and so is its visit entry');

    await recordHit(store, visit(63), old); // another stale visitor, same day
    assert.equal((await send(visit(64))).statusCode, 204);
    assert.deepEqual(await ids(), [VID(61), VID(62), VID(63), VID(64)], 'the once-a-day throttle (purge:last) holds');

    Math.random = () => 0.01; // 1% is not below 1%
    await store.del('purge:last');
    await send(visit(65));
    assert.equal(await store.get('purge:last'), null);
  } finally {
    Math.random = realRandom;
  }
});

test('GET /api/admin/export downloads visitors, messages and content as json or csv', async () => {
  await send(visit(50), { headers: { 'x-vercel-ip-country': 'SA', 'x-vercel-ip-city': 'Al-Khobar' } });
  await store.set('msg:m1', { id: 'm1', ts: 1_700_000_000_000, name: '=HYPERLINK("http://evil","x")', contact: 'a@b.c', message: 'Hello, there\nsecond line', lang: 'en', theme: 'neon', read: false });
  await store.lpush('messages', 'm1');

  const vcsv = await get(adminExport, '/api/admin/export?what=visitors&format=csv');
  assert.equal(vcsv.statusCode, 200);
  assert.match(vcsv.getHeader('content-type'), /^text\/csv/);
  assert.match(vcsv.getHeader('content-disposition'), /^attachment; filename="visitors-\d{4}-\d{2}-\d{2}\.csv"$/);
  assert.ok(vcsv.body.startsWith(BOM + 'id,first,last,visits,country,region,city'));
  assert.ok(vcsv.body.includes(',Al-Khobar,'));
  assert.ok(vcsv.body.includes(VID(50)));

  const vjson = await get(adminExport, '/api/admin/export?what=visitors');
  assert.match(vjson.getHeader('content-disposition'), /^attachment; filename="visitors-.*\.json"$/);
  assert.equal(vjson.json()[0].id, VID(50));

  const mcsv = await get(adminExport, '/api/admin/export?what=messages&format=csv');
  assert.ok(mcsv.body.includes(`"'=HYPERLINK(""http://evil"",""x"")"`), 'formula neutralised and quoted');
  assert.ok(mcsv.body.includes('"Hello, there\nsecond line"'));
  assert.equal((await get(adminExport, '/api/admin/export?what=messages')).json()[0].id, 'm1');

  const content = await get(adminExport, '/api/admin/export?what=content');
  assert.equal(content.statusCode, 200);
  assert.match(content.getHeader('content-disposition'), /^attachment; filename="content-.*\.json"$/);
  assert.ok(content.json().profile, 'baked defaults when nothing is published');

  assert.equal((await get(adminExport, '/api/admin/export?what=content&format=csv')).statusCode, 400);
  assert.equal((await get(adminExport, '/api/admin/export?what=secrets')).statusCode, 400);
  assert.equal((await get(adminExport, '/api/admin/export?what=visitors&format=xml')).statusCode, 400);
});

test('POST /api/hit: one client creates at most 30 visitor records a day, the 31st first visit still counts', async () => {
  for (let i = 1; i <= 31; i++) assert.equal((await send(visit(i), { ip: '198.51.100.20' })).statusCode, 204);
  const records = () => Object.keys(store.dump()).filter((k) => k.startsWith('visitor:'));
  assert.equal(records().length, 30);
  assert.equal(await store.get(`visitor:${VID(31)}`), null);
  assert.equal(await store.zcard('visitors:index'), 30);
  const st = await stats();
  assert.equal(st.totals.visits, 31, 'counted in the aggregates');
  assert.equal(st.totals.uniques, 31, 'and in the unique visitors');

  assert.equal((await send(visit(40), { ip: '198.51.100.21' })).statusCode, 204);
  assert.notEqual(await store.get(`visitor:${VID(40)}`), null, 'another client is not affected');
  const counters = Object.keys(store.dump()).filter((k) => k.startsWith('newrec:'));
  assert.equal(counters.length, 2);
  assert.ok(counters.every((k) => /^newrec:[0-9a-f]{16}:\d{4}-\d{2}-\d{2}$/.test(k)), 'the key holds the salted hash only');
  assert.ok(!everything().includes('198.51.100.20'), 'the raw IP is never stored');
});
