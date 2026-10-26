import './helpers/test-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../lib/store.mjs';
import { DAILY_HIT_BUDGET, MAX_INDEX, eraseVisitor, getStats, knownReferrer, listVisitors, purge, recentVisits, recordHit, sanitizeHit, visitorsToCsv, csvCell } from '../lib/analytics.mjs';

const DAY = 86400000;
const T0 = Date.UTC(2026, 9, 20, 10, 0, 0); // 2026-10-20 10:00 UTC
const VID = (n) => n.toString(16).padStart(32, '0');
const CHROME = { device: 'desktop', browser: 'Chrome', os: 'Windows', bot: false };
const ctx = (over = {}) => ({
  ipHash: 'deadbeefdeadbeef',
  geo: { country: 'SA', region: '01', city: 'Riyadh' },
  ua: CHROME,
  now: T0,
  privacy: { mode: 'notice', retentionDays: 180 },
  random: () => 0.99, // never picks the 2% index-trim sample unless a test asks
  ...over,
});
const sidOf = (vid) => 's-' + String(vid).slice(-4);
const visit = (vid, over = {}) => ({ type: 'visit', vid, sid: sidOf(vid), theme: 'neon', lang: 'en', path: '/', ref: 'https://www.google.com/search?q=x', ...over });
const ping = (vid, over = {}) => ({ type: 'ping', vid, sid: sidOf(vid), theme: 'neon', dur: 10, sections: [], ...over });
const event = (vid, name, over = {}) => ({ type: 'event', vid, sid: sidOf(vid), theme: 'neon', event: { name }, ...over });
const fresh = () => createStore({});
const dumpText = (s, skip = /^uniq:/) => JSON.stringify(Object.fromEntries(Object.entries(s.dump()).filter(([k]) => !skip.test(k))));

/** Wrap a memory store and log every store command, pipelined ones included. */
function counting(inner) {
  const log = [];
  const s = { ...inner };
  for (const name of Object.keys(inner)) {
    if (typeof inner[name] !== 'function' || ['pipeline', 'clear', 'dump'].includes(name)) continue;
    s[name] = (...a) => {
      log.push(name);
      return inner[name](...a);
    };
  }
  s.pipeline = (fn) =>
    inner.pipeline((p) =>
      fn(
        new Proxy(p, {
          get: (t, k) => (typeof t[k] === 'function' ? (...a) => (log.push(String(k)), t[k](...a)) : t[k]),
        }),
      ),
    );
  return { s, log };
}

test('visit then ping updates duration and sections', async () => {
  const s = fresh();
  const v = VID(1);
  await recordHit(s, visit(v), ctx());
  await recordHit(s, ping(v, { dur: 30, sections: ['hero', 'about'] }), ctx({ now: T0 + 30000 }));
  await recordHit(s, ping(v, { dur: 75, sections: ['hero', 'about', 'projects'] }), ctx({ now: T0 + 75000 }));

  const st = await getStats(s, 'today', T0 + 75000);
  assert.equal(st.totals.visits, 1);
  assert.equal(st.totals.avgDur, 75, 'cumulative pings add only the new seconds');
  assert.deepEqual(st.sections, [{ k: 'about', n: 1 }, { k: 'hero', n: 1 }, { k: 'projects', n: 1 }], 'each section once per session');
  assert.deepEqual(st.themes, [{ id: 'neon', visits: 1, avgDur: 75, events: 0, byEvent: {} }]);

  const { items } = await listVisitors(s, {});
  assert.equal(items.length, 1);
  assert.equal(items[0].dur, 75);
  assert.deepEqual(items[0].sections, ['hero', 'about', 'projects']);
  assert.equal(items[0].last, T0 + 75000);
  assert.equal(items[0].first, T0);
});

test('ping for another session or an unknown visitor changes nothing; a reloaded page starts a new duration', async () => {
  const s = fresh();
  const v = VID(2);
  await recordHit(s, ping(v, { dur: 50 }), ctx()); // no record yet
  await recordHit(s, visit(v), ctx());
  await recordHit(s, ping(v, { sid: 'another-tab', dur: 99 }), ctx());
  assert.equal((await getStats(s, 'today', T0)).totals.avgDur, 0);
  await recordHit(s, ping(v, { dur: 40 }), ctx());
  await recordHit(s, ping(v, { dur: 10 }), ctx()); // counter went back: the page was reloaded inside the session
  const st = await getStats(s, 'today', T0);
  assert.equal(st.totals.avgDur, 25, '(40 + 10) over two page views');
});

test('unique counts use the visitor id, new vs returning', async () => {
  const s = fresh();
  const [a, b] = [VID(10), VID(11)];
  await recordHit(s, visit(a), ctx()); // new
  await recordHit(s, visit(a, { sid: 'second-visit' }), ctx({ now: T0 + 1000 })); // same day, same visitor
  await recordHit(s, visit(b), ctx({ now: T0 + 2000 })); // new
  await recordHit(s, visit(a, { sid: 'next-day' }), ctx({ now: T0 + DAY })); // returning

  const st = await getStats(s, '7d', T0 + DAY);
  assert.equal(st.totals.visits, 4);
  assert.equal(st.totals.uniques, 2, 'two distinct visitor ids over the range');
  assert.equal(st.totals.newVisitors, 2);
  assert.equal(st.totals.returning, 1);
  const d1 = st.byDay.find((r) => r.day === '2026-10-20');
  const d2 = st.byDay.find((r) => r.day === '2026-10-21');
  assert.deepEqual(d1, { day: '2026-10-20', visits: 3, uniques: 2 });
  assert.deepEqual(d2, { day: '2026-10-21', visits: 1, uniques: 1 });
});

test('byDay buckets by UTC day', async () => {
  const s = fresh();
  await recordHit(s, visit(VID(20)), ctx({ now: Date.UTC(2026, 9, 20, 23, 59, 59, 999) }));
  await recordHit(s, visit(VID(21)), ctx({ now: Date.UTC(2026, 9, 21, 0, 0, 0, 0) }));
  const st = await getStats(s, '7d', Date.UTC(2026, 9, 21, 12));
  assert.equal(st.byDay.length, 7);
  assert.deepEqual(st.byDay.slice(-2), [{ day: '2026-10-20', visits: 1, uniques: 1 }, { day: '2026-10-21', visits: 1, uniques: 1 }]);
  assert.ok(st.byDay.slice(0, 5).every((r) => r.visits === 0 && r.uniques === 0));
});

test('stats range today excludes yesterday', async () => {
  const s = fresh();
  await recordHit(s, visit(VID(30)), ctx({ now: T0 - DAY }));
  await recordHit(s, visit(VID(31)), ctx({ now: T0 }));
  assert.equal((await getStats(s, 'today', T0)).totals.visits, 1);
  assert.equal((await getStats(s, '7d', T0)).totals.visits, 2);
  assert.equal((await getStats(s, '30d', T0)).totals.visits, 2);
  const all = await getStats(s, 'all', T0);
  assert.equal(all.totals.visits, 2);
  assert.equal(all.byDay[0].day, '2026-10-19', 'all starts at the first day with data');
  assert.equal((await getStats(s, 'bogus', T0)).range, '7d', 'unknown range falls back to 7d');
});

test('all covers the last 365 days only', async () => {
  const s = fresh();
  await recordHit(s, visit(VID(32)), ctx({ now: T0 - 300 * DAY }));
  await recordHit(s, visit(VID(33)), ctx({ now: T0 - 400 * DAY }));
  const all = await getStats(s, 'all', T0);
  assert.equal(all.totals.visits, 1);
  assert.equal((await getStats(s, '30d', T0)).totals.visits, 0);
});

test('live count expires after five minutes', async () => {
  const s = fresh();
  await recordHit(s, visit(VID(40)), ctx());
  await recordHit(s, visit(VID(41)), ctx({ now: T0 + 2 * 60000 }));
  assert.equal((await getStats(s, 'today', T0 + 2 * 60000)).live.now, 2);
  assert.equal((await getStats(s, 'today', T0 + 5 * 60000)).live.now, 2, 'exactly five minutes is still live');
  assert.equal((await getStats(s, 'today', T0 + 5 * 60000 + 1)).live.now, 1);
  assert.equal((await getStats(s, 'today', T0 + 6 * 60000)).live.now, 1);
  assert.equal((await getStats(s, 'today', T0 + 8 * 60000)).live.now, 0);
  await recordHit(s, ping(VID(40), { dur: 5 }), ctx({ now: T0 + 7 * 60000 }));
  assert.equal((await getStats(s, 'today', T0 + 8 * 60000)).live.now, 1, 'a ping keeps a visitor live');
});

test('bot user agents are dropped', async () => {
  const s = fresh();
  await recordHit(s, visit(VID(50)), ctx({ ua: { device: 'desktop', browser: 'Other', os: 'Other', bot: true } }));
  assert.deepEqual(s.dump(), {});
});

test('privacy off or decline records nothing', async () => {
  const s = fresh();
  await recordHit(s, visit(VID(60)), ctx({ privacy: { mode: 'off', retentionDays: 180 } }));
  await recordHit(s, visit(VID(61), { consent: false }), ctx());
  await recordHit(s, event(VID(61), 'cta_email', { consent: false }), ctx());
  await recordHit(s, { type: 'nonsense' }, ctx());
  await recordHit(s, 'not an object', ctx());
  assert.deepEqual(s.dump(), {});
});

test('consent optin mode requires consent true', async () => {
  const s = fresh();
  const optin = ctx({ privacy: { mode: 'optin', retentionDays: 180 } });
  await recordHit(s, visit(VID(70)), optin);
  await recordHit(s, visit(VID(70), { consent: 'yes' }), optin);
  await recordHit(s, visit(VID(70), { consent: 1 }), optin);
  await recordHit(s, visit(VID(70), { consent: false }), optin);
  assert.deepEqual(s.dump(), {}, 'nothing without consent:true');
  await recordHit(s, visit(VID(70), { consent: true }), optin);
  const st = await getStats(s, 'today', T0);
  assert.equal(st.totals.visits, 1);
  assert.equal((await listVisitors(s, {})).total, 1);
});

test('invalid vid creates no visitor record', async () => {
  const s = fresh();
  for (const vid of ['', 'abc', undefined, 42, 'A'.repeat(32), VID(80).slice(1), VID(80) + '0', 'g'.repeat(32), '../'.repeat(11)]) {
    await recordHit(s, visit(vid, { sid: 'anon-' + String(vid).length }), ctx());
    await recordHit(s, ping(vid), ctx());
  }
  await recordHit(s, event('nope', 'cta_email'), ctx());
  const keys = Object.keys(s.dump());
  assert.deepEqual(keys.filter((k) => k !== `stats:2026-10-20` && k !== `budget:2026-10-20`), [], 'only the aggregate day counters and the daily budget exist');
  const st = await getStats(s, 'today', T0);
  assert.equal(st.totals.visits, 9, 'notice mode still counts the visit');
  assert.equal(st.totals.uniques, 0);
  assert.equal(st.totals.newVisitors, 0);
  assert.deepEqual(st.events, [{ k: 'cta_email', n: 1 }]);
  assert.equal((await listVisitors(s, {})).total, 0);
  assert.equal((await recentVisits(s)).length, 0);

  const s2 = fresh(); // optin or off: an invalid id means no record and no counters
  await recordHit(s2, visit('abc', { consent: true }), ctx({ privacy: { mode: 'optin', retentionDays: 180 } }));
  assert.deepEqual(s2.dump(), {});
});

test('no stored value contains the raw IP or the ip hash; the hash is only in the key of the expiring newrec counter', async () => {
  const s = fresh();
  const v = VID(90);
  await recordHit(s, visit(v, { path: '/203.0.113.7' }), ctx({ ipHash: 'cafebabecafebabe' }));
  await recordHit(s, event(v, 'cta_email'), ctx({ ipHash: 'cafebabecafebabe' }));
  const text = dumpText(s, /^newrec:/);
  assert.ok(!text.includes('cafebabecafebabe'));
  assert.ok(text.includes('visitor:' + v), 'the scan really looks at the stored data');
  const withHash = Object.keys(s.dump()).filter((k) => k.includes('cafebabecafebabe'));
  assert.deepEqual(withHash, ['newrec:cafebabecafebabe:2026-10-20']);
  assert.ok(s.dump()[withHash[0]].exp > Date.now(), 'and it expires');
});

test('theme engagement groups by theme', async () => {
  const s = fresh();
  const [a, b, c] = [VID(100), VID(101), VID(102)];
  await recordHit(s, visit(a, { theme: 'neon' }), ctx());
  await recordHit(s, visit(b, { theme: 'neon' }), ctx());
  await recordHit(s, visit(c, { theme: 'aurora' }), ctx());
  await recordHit(s, ping(a, { theme: 'neon', dur: 20 }), ctx());
  await recordHit(s, ping(b, { theme: 'neon', dur: 40 }), ctx());
  await recordHit(s, ping(c, { theme: 'aurora', dur: 10 }), ctx());
  await recordHit(s, event(a, 'cta_whatsapp'), ctx());
  await recordHit(s, event(b, 'cta_whatsapp'), ctx());
  await recordHit(s, event(c, 'cta_email', { theme: 'aurora' }), ctx());
  const st = await getStats(s, 'today', T0);
  assert.deepEqual(st.themes, [
    { id: 'neon', visits: 2, avgDur: 30, events: 2, byEvent: { cta_whatsapp: 2 } },
    { id: 'aurora', visits: 1, avgDur: 10, events: 1, byEvent: { cta_email: 1 } },
  ]);
  assert.deepEqual(st.events, [{ k: 'cta_whatsapp', n: 2 }, { k: 'cta_email', n: 1 }]);
  assert.equal(st.totals.avgDur, Math.round(70 / 3));
});

test('a theme switch inside one session is a theme view, a reload is ignored', async () => {
  const s = fresh();
  const v = VID(110);
  await recordHit(s, visit(v, { theme: 'neon' }), ctx());
  await recordHit(s, visit(v, { theme: 'neon' }), ctx({ now: T0 + 1000 })); // reload, same session and theme
  await recordHit(s, visit(v, { theme: 'aurora' }), ctx({ now: T0 + 2000 })); // theme switch
  const st = await getStats(s, 'today', T0 + 2000);
  assert.equal(st.totals.visits, 1);
  assert.deepEqual(st.themes.map((t) => [t.id, t.visits]), [['aurora', 1], ['neon', 1]]);
  const [row] = (await listVisitors(s, {})).items;
  assert.deepEqual(row.themes, ['neon', 'aurora']);
  assert.equal(row.theme, 'aurora');
  assert.equal(row.visits, 1);
  assert.equal((await recentVisits(s)).length, 1);
});

test('eraseVisitor removes the visitor and their visits but keeps aggregate day counters', async () => {
  const s = fresh();
  const [a, b] = [VID(120), VID(121)];
  await recordHit(s, visit(a), ctx());
  await recordHit(s, visit(a, { sid: 'again' }), ctx({ now: T0 + 1000 }));
  await recordHit(s, visit(b), ctx({ now: T0 + 2000 }));
  await recordHit(s, event(a, 'cta_email'), ctx({ now: T0 + 3000 }));
  const before = await getStats(s, 'today', T0 + 3000);

  const out = await eraseVisitor(s, a);
  assert.deepEqual(out, { removed: true, visits: 2 });
  assert.deepEqual((await listVisitors(s, {})).items.map((r) => r.id), [b]);
  assert.deepEqual((await recentVisits(s)).map((e) => e.vid), [b]);
  assert.ok(!dumpText(s).includes(a), 'no key or value of the store mentions the erased visitor');
  assert.equal(await s.get(`visitor:${a}`), null);

  const after = await getStats(s, 'today', T0 + 3000);
  assert.deepEqual({ ...after, live: null }, { ...before, live: null }, 'aggregate counters are untouched');
  assert.deepEqual(await eraseVisitor(s, a), { removed: false, visits: 0 });
  await assert.rejects(() => eraseVisitor(s, 'not-a-vid'), RangeError);
});

test('purge respects retentionDays', async () => {
  const s = fresh();
  const now = Date.UTC(2026, 9, 26, 12);
  const [old, mid, recent] = [VID(130), VID(131), VID(132)];
  await recordHit(s, visit(old), ctx({ now: now - 200 * DAY }));
  await recordHit(s, visit(mid), ctx({ now: now - 100 * DAY }));
  await recordHit(s, visit(recent), ctx({ now: now - 10 * DAY }));

  assert.deepEqual(await purge(s, 180, now), { visitors: 1, visits: 1 });
  assert.deepEqual((await listVisitors(s, {})).items.map((r) => r.id), [recent, mid]);
  assert.equal(await s.get(`visitor:${old}`), null);
  assert.deepEqual(await purge(s, 180, now), { visitors: 0, visits: 0 }, 'idempotent');

  assert.deepEqual(await purge(s, 30, now), { visitors: 1, visits: 1 });
  assert.deepEqual((await listVisitors(s, {})).items.map((r) => r.id), [recent]);
  assert.deepEqual((await recentVisits(s)).map((e) => e.vid), [recent]);
  assert.equal((await getStats(s, 'all', now)).totals.visits, 3, 'aggregate day counters survive a purge');
  assert.deepEqual(await purge(s, 1, now), { visitors: 1, visits: 1 });
  assert.equal((await listVisitors(s, {})).total, 0);
  await assert.rejects(() => purge(s, 'x', now), RangeError);

  // a visitor that comes back after a compaction is listed first
  await recordHit(s, visit(old), ctx({ now }));
  assert.deepEqual((await listVisitors(s, {})).items.map((r) => r.id), [old]);
});

test('visitor records expire with the retention (TTL)', async () => {
  const s = fresh();
  await recordHit(s, visit(VID(140)), ctx({ privacy: { mode: 'notice', retentionDays: 30 } }));
  const raw = s.dump()[`visitor:${VID(140)}`];
  const ttl = raw.exp - Date.now();
  assert.ok(ttl > 29.9 * DAY && ttl <= 30 * DAY, `ttl ${ttl}`);
});

test('input is validated and clamped', async () => {
  const s = fresh();
  const v = VID(160);
  const long = 'x'.repeat(500);
  await recordHit(s, visit(v, { theme: 'evil-theme', lang: 'fr', path: '/a/b?token=secret#frag', ref: 'javascript:alert(1)', utm: { source: long, medium: 'cpc', campaign: 5 }, screen: { w: 99999, h: -4 } }), ctx());
  await recordHit(s, ping(v, { theme: undefined, dur: 10 ** 9, sections: ['about', 'about', '<script>', ...Array(30).fill('projects'), 'contact'] }), ctx());
  await recordHit(s, event(v, 'drop_tables'), ctx());
  await recordHit(s, { type: 'event', vid: v, event: 'cta_email' }, ctx());
  await recordHit(s, event(v, 'cta_email', { theme: 'nope' }), ctx());

  const [row] = (await listVisitors(s, {})).items;
  assert.equal(row.theme, '');
  assert.equal(row.lang, 'en');
  assert.equal(row.path, '/a/b', 'query and fragment are dropped');
  assert.equal(row.ref, '');
  assert.equal(row.utm.source.length, 80);
  assert.equal(row.utm.campaign, '');
  assert.equal(row.screen, null);
  assert.equal(row.dur, 86400, 'duration is clamped to a day');
  assert.deepEqual(row.sections, ['about', 'projects'], 'unknown ids are dropped and only the first 12 entries are read');
  assert.deepEqual(row.events, { cta_email: 1 }, 'unknown event names are ignored');
  const st = await getStats(s, 'today', T0);
  assert.deepEqual(st.themes, [], 'an unknown theme never becomes a theme row');
  assert.equal(st.referrers[0].k, 'utm:' + 'x'.repeat(80), 'utm source stands in for a missing referrer');
});

test('sanitizeHit normalises referrers and drops the own host', () => {
  const h = (ref, host) => sanitizeHit({ type: 'visit', ref }, { host }).ref;
  assert.equal(h('https://WWW.Google.com/search?q=1'), 'google.com');
  assert.equal(h('t.co'), 't.co');
  assert.equal(h('https://site.test/x', 'site.test:3000'), '');
  assert.equal(h('ftp://files.example.com/'), '');
  assert.equal(h('not a url at all'), '');
  assert.equal(h(12), '');
  assert.equal(sanitizeHit({ type: 'event', event: { name: 'cta_email', data: { secret: 1 } } }).event, 'cta_email');
  assert.equal(sanitizeHit({ type: 'event' }), null);
  assert.equal(sanitizeHit(null), null);
});

test('the visit log keeps the newest 5,000 visits', async () => {
  const s = fresh();
  for (let i = 0; i < 5010; i++) await recordHit(s, visit(VID(1000 + i)), ctx({ now: T0 + i, ipHash: 'ip' + i })); // one client each: the per-IP record cap is not under test
  const all = await s.lrange('visits', 0, -1);
  assert.equal(all.length, 5000);
  assert.equal(all[0].vid, VID(1000 + 5009), 'newest first');
  assert.equal(all[4999].vid, VID(1000 + 10));
});

test('breakdowns are sorted descending and limited to the top 15', async () => {
  const s = fresh();
  for (let i = 0; i < 20; i++) {
    const n = i < 3 ? 3 - i + 1 : 1; // first three browsers are the busiest
    for (let j = 0; j < n; j++) await recordHit(s, visit(VID(2000 + i * 10 + j)), ctx({ ua: { ...CHROME, browser: 'B' + String(i).padStart(2, '0') } }));
  }
  const st = await getStats(s, 'today', T0);
  assert.equal(st.browsers.length, 15);
  assert.deepEqual(st.browsers.slice(0, 3), [{ k: 'B00', n: 4 }, { k: 'B01', n: 3 }, { k: 'B02', n: 2 }]);
  for (let i = 1; i < st.browsers.length; i++) assert.ok(st.browsers[i - 1].n >= st.browsers[i].n);
});

test('stats shape matches the spec', async () => {
  const s = fresh();
  const empty = await getStats(s, 'today', T0);
  assert.deepEqual(Object.keys(empty), ['range', 'totals', 'byDay', 'countries', 'cities', 'devices', 'browsers', 'os', 'languages', 'themes', 'referrers', 'sections', 'events', 'live']);
  assert.deepEqual(empty.totals, { visits: 0, uniques: 0, newVisitors: 0, returning: 0, avgDur: 0 });
  assert.deepEqual(empty.live, { now: 0 });
  assert.deepEqual(empty.byDay, [{ day: '2026-10-20', visits: 0, uniques: 0 }]);
  assert.deepEqual((await getStats(s, 'all', T0)).byDay, []);

  await recordHit(s, visit(VID(170), { lang: 'ar' }), ctx({ geo: { country: 'sa', region: '01', city: 'Riyadh' }, ua: { device: 'mobile', browser: 'Safari', os: 'iOS', bot: false } }));
  await recordHit(s, visit(VID(171)), ctx({ geo: { country: '', region: '', city: '' } }));
  const st = await getStats(s, 'today', T0);
  assert.deepEqual(st.countries, [{ k: 'SA', n: 1 }, { k: 'Unknown', n: 1 }]);
  assert.deepEqual(st.cities, [{ k: 'Riyadh, SA', n: 1 }]);
  assert.deepEqual(st.devices, [{ k: 'desktop', n: 1 }, { k: 'mobile', n: 1 }]);
  assert.deepEqual(st.languages, [{ k: 'ar', n: 1 }, { k: 'en', n: 1 }]);
  assert.deepEqual(st.referrers, [{ k: 'google.com', n: 2 }]);
  assert.deepEqual(st.os, [{ k: 'Windows', n: 1 }, { k: 'iOS', n: 1 }]);
});

test('listVisitors searches country, city, browser, os, theme, referrer and id prefix, case-insensitively', async () => {
  const s = fresh();
  const rows = [
    [VID(0xa1).split('').reverse().join(''), { country: 'SA', city: 'Riyadh' }, { browser: 'Chrome', os: 'Windows' }, { theme: 'neon', ref: 'https://t.co/x' }],
    [VID(0xa2).split('').reverse().join(''), { country: 'DE', city: 'Berlin' }, { browser: 'Firefox', os: 'Linux' }, { theme: 'aurora', ref: '' }],
    [VID(0xa3).split('').reverse().join(''), { country: 'US', city: 'Austin' }, { browser: 'Safari', os: 'iOS' }, { theme: 'ledger', ref: 'https://news.ycombinator.com/' }],
  ];
  let t = T0;
  for (const [vid, g, ua, h] of rows) await recordHit(s, visit(vid, h), ctx({ now: (t += 1000), geo: { ...g, region: '' }, ua: { device: 'desktop', bot: false, ...ua } }));
  const ids = async (q, extra = {}) => (await listVisitors(s, { q, ...extra })).items.map((r) => r.id);

  assert.deepEqual(await ids(''), [rows[2][0], rows[1][0], rows[0][0]], 'newest first');
  assert.deepEqual(await ids('riyadh'), [rows[0][0]]);
  assert.deepEqual(await ids('GERMANY'), [rows[1][0]], 'country names work, not only codes');
  assert.deepEqual(await ids('us'), [rows[2][0]]);
  assert.deepEqual(await ids('FIREFOX'), [rows[1][0]]);
  assert.deepEqual(await ids('linux'), [rows[1][0]]);
  assert.deepEqual(await ids('aurora'), [rows[1][0]]);
  assert.deepEqual(await ids('ycombinator'), [rows[2][0]]);
  assert.deepEqual(await ids('1A0000'), [rows[0][0]], 'vid prefix');
  assert.deepEqual(await ids('zzz-no-match'), []);
  assert.deepEqual(await ids('', { limit: 2 }), [rows[2][0], rows[1][0]]);
  assert.deepEqual(await ids('', { limit: 2, offset: 2 }), [rows[0][0]]);
  assert.equal((await listVisitors(s, { limit: 2 })).total, 3);
  assert.equal((await listVisitors(s, { limit: 5000 })).items.length, 3, 'limit is clamped to 100');
  assert.equal((await listVisitors(s, { q: 'chrome|x' })).total, 0);
});

test('csv escapes commas, quotes, newlines and neutralises leading = + - @', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(csvCell('line1\r\nline2'), '"line1\r\nline2"');
  for (const bad of ['=SUM(A1)', '+1', '-1', '@cmd', '\t=1', '=HYPERLINK("http://x","y")']) {
    assert.ok(csvCell(bad).replace(/^"/, '').startsWith("'"), `${JSON.stringify(bad)} -> ${csvCell(bad)}`);
  }
  assert.equal(csvCell('=1+2,3'), `"'=1+2,3"`);
  assert.equal(csvCell(-5), '-5', 'numbers are not text');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(['neon', 'aurora']), 'neon aurora');
  assert.equal(csvCell({ cta_email: 2, project_open: 1 }), 'cta_email:2; project_open:1');

  const rows = [{ id: VID(1), first: T0, last: T0 + 1000, visits: 2, country: 'SA', region: '', city: 'Al-Khobar, "East"', device: 'desktop', browser: '=cmd|calc', os: 'Windows', lang: 'en', theme: 'neon', themes: ['neon'], ref: 'google.com', utm: null, dur: 12, sections: ['about'], events: { cta_email: 1 } }];
  const csv = visitorsToCsv(rows);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'id,first,last,visits,country,region,city,device,browser,os,lang,theme,themes,referrer,last_duration,sections,events');
  assert.ok(lines[1].includes('"Al-Khobar, ""East"""'));
  assert.ok(lines[1].includes(",'=cmd|calc,"));
  assert.ok(lines[1].includes('2026-10-20T10:00:00.000Z'));
  assert.ok(lines[1].endsWith('cta_email:1'));
  assert.equal(visitorsToCsv([]), lines[0] + '\r\n', 'header only for no rows');
});

/* ------------------------------------------------------------------ review fixes: growth and retention */

const DAY0 = '2026-10-20';
const referrersOf = async (s, now = T0) => Object.fromEntries((await getStats(s, 'today', now)).referrers.map((r) => [r.k, r.n]));
const padDay = (s, day, n) =>
  s.pipeline((p) => {
    for (let i = 0; i < n; i++) p.hincrby(`stats:${day}`, 'X|pad' + i, 1);
  });

test('knownReferrer maps allow-listed hosts to one fixed host and nothing else', () => {
  for (const [host, want] of [
    ['google.com', 'google.com'], ['www.google.com.sa', 'google.com'], ['google.de', 'google.com'], ['l.facebook.com', 'facebook.com'],
    ['m.facebook.com', 'facebook.com'], ['out.reddit.com', 'reddit.com'], ['lm.facebook.com', 'facebook.com'], ['t.co', 't.co'], ['x.com', 'x.com'],
    ['mobile.twitter.com', 'twitter.com'], ['web.whatsapp.com', 'whatsapp.com'], ['wa.me', 'wa.me'], ['t.me', 't.me'], ['web.telegram.org', 'telegram.org'],
    ['github.com', 'github.com'], ['my-site.vercel.app', 'vercel.com'], ['search.yahoo.co.jp', 'yahoo.com'], ['m.youtube.com', 'youtube.com'],
    ['duckduckgo.com', 'duckduckgo.com'], ['www.bing.com', 'bing.com'], ['yandex.ru', 'yandex.com'], ['baidu.com', 'baidu.com'],
    ['linkedin.com', 'linkedin.com'], ['instagram.com', 'instagram.com'], ['l.instagram.com', 'instagram.com'],
  ]) assert.equal(knownReferrer(host), want, host);
  for (const host of ['', 'localhost', 'news.example.org', 'notgoogle.com', 'google.com.evil.com', 'evil.com', 'x.com.evil.org', 'fb.me', 'a.t.co.evil.net']) {
    assert.equal(knownReferrer(host), '', host);
  }
  // spoofed TLDs next to a brand cannot widen the set: the output is always one of the fixed hosts
  assert.equal(knownReferrer('google.zz'), 'google.com');
  assert.equal(knownReferrer('google.xyz123'), 'google.com');
});

test('referrer cardinality: other hosts and utm sources become "other" once the day hash exceeds 1500 fields', async () => {
  const s = fresh();
  await recordHit(s, visit(VID(300), { ref: 'https://l.facebook.com/l.php?u=1' }), ctx());
  await recordHit(s, visit(VID(301), { ref: 'https://www.google.com.sa/' }), ctx());
  await recordHit(s, visit(VID(302), { ref: 'https://news.example.org/post' }), ctx());
  await recordHit(s, visit(VID(303), { ref: '', utm: { source: 'newsletter', medium: 'email' } }), ctx());
  assert.deepEqual(await referrersOf(s), { 'facebook.com': 1, 'google.com': 1, 'news.example.org': 1, 'utm:newsletter': 1 });
  assert.equal(await s.hlen(`stats:${DAY0}`), 4);

  await padDay(s, DAY0, 1496); // 1,500 fields: exactly at the cap, still kept
  assert.equal(await s.hlen(`stats:${DAY0}`), 1500);
  await recordHit(s, visit(VID(304), { ref: 'https://at-the-cap.example.net/' }), ctx());
  assert.equal((await referrersOf(s))['at-the-cap.example.net'], 1);

  // 1,501 fields now (the hit above added one): everything not allow-listed collapses
  await recordHit(s, visit(VID(305), { ref: 'https://blog.other.net/post?x=1' }), ctx());
  await recordHit(s, visit(VID(306), { ref: '', utm: { source: 'ads-9' } }), ctx());
  await recordHit(s, visit(VID(307), { ref: 'https://random-' + 'z'.repeat(20) + '.example/' }), ctx());
  await recordHit(s, visit(VID(308), { ref: 'https://l.facebook.com/' }), ctx()); // allow-listed: still named
  await recordHit(s, visit(VID(309), { ref: '' }), ctx()); // direct stays direct
  const refs = await referrersOf(s);
  assert.equal(refs.other, 3);
  assert.equal(refs['facebook.com'], 2);
  assert.equal(refs.direct, 1);
  assert.equal(refs['blog.other.net'], undefined);
  assert.equal(refs['utm:ads-9'], undefined);

  // the per-visit log and the visitor record keep the real host
  assert.equal((await recentVisits(s)).find((e) => e.vid === VID(305)).ref, 'blog.other.net');
  assert.equal((await s.get(`visitor:${VID(305)}`)).ref, 'blog.other.net');
  assert.equal((await s.get(`visitor:${VID(306)}`)).utm.source, 'ads-9');
});

test('the referrer cap costs one extra command, only for referrers that are not allow-listed', async () => {
  const { s, log } = counting(fresh());
  const count = async (hit, n) => {
    log.length = 0;
    await recordHit(s, hit, ctx({ now: T0 + n }));
    return log.filter((c) => c === 'hlen').length;
  };
  assert.equal(await count(visit(VID(310), { ref: 'https://www.google.com/' }), 1), 0, 'allow-listed');
  assert.equal(await count(visit(VID(311), { ref: '' }), 2), 0, 'direct');
  assert.equal(await count(visit(VID(312), { ref: 'https://news.example.org/' }), 3), 1, 'unknown host');
  assert.equal(await count(visit(VID(313), { ref: '', utm: { source: 'mail' } }), 4), 1, 'utm source');
  assert.equal(await count(visit(VID(310), { ref: 'https://news.example.org/' }), 5), 0, 'same session reload does nothing');
});

test('stats and uniq hashes get a 400 day ttl and the budget key a 3 day ttl, set only once (NX)', async () => {
  const s = fresh();
  await recordHit(s, visit(VID(320)), ctx());
  const ttl = (k) => s.dump()[k].exp - Date.now();
  assert.ok(ttl(`stats:${DAY0}`) > 399.9 * DAY && ttl(`stats:${DAY0}`) <= 400 * DAY, 'stats ttl');
  assert.ok(ttl(`uniq:${DAY0}`) > 399.9 * DAY && ttl(`uniq:${DAY0}`) <= 400 * DAY, 'uniq ttl');
  assert.ok(ttl(`budget:${DAY0}`) > 2.9 * DAY && ttl(`budget:${DAY0}`) <= 3 * DAY, 'budget ttl');
  const exps = () => ({ stats: s.dump()[`stats:${DAY0}`].exp, uniq: s.dump()[`uniq:${DAY0}`].exp, budget: s.dump()[`budget:${DAY0}`].exp });
  const before = exps();
  await new Promise((r) => setTimeout(r, 15));
  await recordHit(s, visit(VID(321)), ctx());
  await recordHit(s, ping(VID(321)), ctx());
  assert.deepEqual(exps(), before, 'NX: later hits never extend the ttl');
});

test('a ping or event that opens the day also leaves its hash with a ttl', async () => {
  const s = fresh();
  const v = VID(322);
  await recordHit(s, visit(v), ctx({ now: T0 - DAY })); // yesterday
  await recordHit(s, ping(v, { dur: 20, sections: ['hero'] }), ctx({ now: T0 }));
  assert.ok(s.dump()[`stats:${DAY0}`].exp > Date.now() + 399 * DAY, 'ping');
  const s2 = fresh();
  await recordHit(s2, event(VID(323), 'cta_email'), ctx({ now: T0 })); // anonymous event, no record
  assert.ok(s2.dump()[`stats:${DAY0}`].exp > Date.now() + 399 * DAY, 'event');
});

test('visitors:index is capped at MAX_INDEX on a sample of first visits only', async () => {
  const s = fresh();
  await s.pipeline((p) => {
    for (let i = 1; i <= MAX_INDEX + 50; i++) p.zadd('visitors:index', i, 'old' + i);
  });
  assert.equal(await s.zcard('visitors:index'), MAX_INDEX + 50);

  await recordHit(s, visit(VID(330)), ctx({ random: () => 0.5 })); // not sampled
  assert.equal(await s.zcard('visitors:index'), MAX_INDEX + 51);

  await recordHit(s, visit(VID(331)), ctx({ now: T0 + 1, random: () => 0.019 })); // sampled (< 2%)
  assert.equal(await s.zcard('visitors:index'), MAX_INDEX, 'trimmed to the newest MAX_INDEX');
  const ids = await s.zrevrange('visitors:index', 0, -1);
  assert.deepEqual(ids.slice(0, 2), [VID(331), VID(330)], 'the new visitors survive');
  assert.equal(ids.includes('old1'), false, 'the lowest scores were dropped');
  assert.equal(ids.includes('old52'), false);
  assert.equal(ids.includes('old53'), true);

  await s.zadd('visitors:index', 1, 'extra'); // over by one again
  await recordHit(s, visit(VID(331), { sid: 'again' }), ctx({ now: T0 + DAY, random: () => 0 })); // returning visitor, not a first visit
  assert.equal(await s.zcard('visitors:index'), MAX_INDEX + 1, 'only first visits run the trim');
  await recordHit(s, visit(VID(332)), ctx({ now: T0 + DAY + 1, random: () => 0.02 })); // 2% is not below 2%
  assert.equal(await s.zcard('visitors:index'), MAX_INDEX + 2);
});

test('the global daily budget drops hits beyond it silently and resets the next day', async () => {
  const s = fresh();
  await s.set(`budget:${DAY0}`, DAILY_HIT_BUDGET - 2);
  await recordHit(s, visit(VID(340)), ctx()); // #19999 -> accepted
  await recordHit(s, visit(VID(341)), ctx({ now: T0 + 1 })); // #20000 -> accepted
  await recordHit(s, visit(VID(342)), ctx({ now: T0 + 2 })); // #20001 -> dropped
  await recordHit(s, ping(VID(340), { dur: 40, sections: ['hero'] }), ctx({ now: T0 + 3 })); // dropped
  await recordHit(s, event(VID(341), 'cta_email'), ctx({ now: T0 + 4 })); // dropped
  await recordHit(s, visit('', { sid: 'anon' }), ctx({ now: T0 + 5 })); // dropped, anonymous hits count too
  const st = await getStats(s, 'today', T0 + 5);
  assert.equal(st.totals.visits, 2);
  assert.equal(st.totals.avgDur, 0, 'the dropped ping recorded nothing');
  assert.deepEqual(st.events, []);
  assert.equal(await s.get(`visitor:${VID(342)}`), null);
  assert.equal(Number(await s.get(`budget:${DAY0}`)), DAILY_HIT_BUDGET + 4, 'rejected hits still count, so it stays closed');

  await recordHit(s, visit(VID(343)), ctx({ now: T0 + DAY })); // next UTC day: fresh budget
  assert.equal((await getStats(s, 'today', T0 + DAY)).totals.visits, 1);
});

test('hits that do not pass validation never spend the budget', async () => {
  const s = fresh();
  await recordHit(s, { type: 'nope' }, ctx());
  await recordHit(s, visit(VID(344)), ctx({ ua: { ...CHROME, bot: true } }));
  await recordHit(s, ping('', { sid: 'x' }), ctx()); // a ping needs a visitor id
  await recordHit(s, visit(VID(345)), ctx({ privacy: { mode: 'off' } }));
  assert.equal(await s.get(`budget:${DAY0}`), null);
});

test('a hit uses a bounded number of store commands (first visit 13, returning visitor 11, theme view 7)', async () => {
  const { s, log } = counting(fresh());
  const run = async (hit, c) => {
    log.length = 0;
    await recordHit(s, hit, c);
    return log.length;
  };
  const v = VID(350);
  assert.equal(await run(visit(v), ctx()), 13, 'get, budget incr + expire, newrec incr + expire, then hincrby set zadd lpush ltrim pfadd expire expire');
  assert.equal(await run(visit(v, { sid: 'n2' }), ctx({ now: T0 + DAY })), 11, 'returning visitor');
  assert.equal(await run(visit(v, { sid: 'n2', theme: 'aurora' }), ctx({ now: T0 + DAY + 1 })), 7, 'theme view');
  assert.ok((await run(ping(v, { sid: 'n2', theme: 'aurora', dur: 30, sections: ['hero', 'about', 'skills'] }), ctx({ now: T0 + DAY + 2 }))) <= 10);
  assert.ok((await run(event(v, 'cta_estimate'), ctx({ now: T0 + DAY + 3 }))) <= 7);
  assert.equal(await run(visit(VID(351), { ref: 'https://x.example.org/' }), ctx()), 14, 'an unknown referrer adds the hlen');
  assert.equal(await run(visit('bad'), ctx()), 4, 'no visitor id: budget incr + expire, then hincrby + stats expire');
});

/** A store whose lrange on `visits` runs `hook` once, after reading, to simulate a hit that lands in between. */
function racing(inner, hook) {
  let armed = true;
  return {
    ...inner,
    async lrange(k, a, b) {
      const out = await inner.lrange(k, a, b);
      if (k === 'visits' && armed) {
        armed = false;
        await hook();
      }
      return out;
    },
  };
}

test('eraseVisitor removes only that visitor entries and keeps hits that arrive during the erase', async () => {
  const inner = fresh();
  const [a, b, c] = [VID(360), VID(361), VID(362)];
  await recordHit(inner, visit(a), ctx());
  await recordHit(inner, visit(b), ctx({ now: T0 + 1 }));
  await recordHit(inner, visit(a, { sid: 'again' }), ctx({ now: T0 + 2 }));
  await recordHit(inner, ping(b, { dur: 12, sections: ['hero'] }), ctx({ now: T0 + 3 }));
  const bBefore = await inner.get(`visitor:${b}`);

  const s = racing(inner, () => recordHit(inner, visit(c), ctx({ now: T0 + 4 }))); // lands between the read and the removal
  const out = await eraseVisitor(s, a);
  assert.deepEqual(out, { removed: true, visits: 2 });

  assert.deepEqual((await recentVisits(inner)).map((e) => e.vid), [c, b], 'the concurrent hit survives, the erased visitor is gone');
  assert.deepEqual((await inner.zrevrange('visitors:index', 0, -1)).sort(), [b, c].sort());
  assert.deepEqual(await inner.get(`visitor:${b}`), bBefore, 'another visitor is untouched');
  assert.notEqual(await inner.get(`visitor:${c}`), null);
  assert.equal(await inner.get(`visitor:${a}`), null);
  assert.ok(!dumpText(inner).includes(a));
});

test('eraseVisitor never rebuilds the index or the visit list', async () => {
  const { s, log } = counting(fresh());
  const [a, b] = [VID(363), VID(364)];
  await recordHit(s, visit(a), ctx());
  await recordHit(s, visit(b), ctx({ now: T0 + 1 }));
  log.length = 0;
  await eraseVisitor(s, a);
  assert.ok(log.includes('zrem') && log.includes('lrem') && log.includes('del'));
  for (const bad of ['zadd', 'ltrim', 'lpush', 'zrevrange']) assert.ok(!log.includes(bad), `no ${bad}`);
  assert.equal(log.filter((c) => c === 'lrange').length, 1, 'the list is read once');
  assert.deepEqual(await eraseVisitor(s, a), { removed: false, visits: 0 });
});

test('purge is a score range: no full index scan, and a hit arriving during it is kept', async () => {
  const now = Date.UTC(2026, 9, 26, 12);
  const inner = fresh();
  const old = [VID(370), VID(371), VID(372)];
  for (const [i, v] of old.entries()) await recordHit(inner, visit(v), ctx({ now: now - 200 * DAY + i }));
  const keepers = [VID(373), VID(374)];
  for (const [i, v] of keepers.entries()) await recordHit(inner, visit(v), ctx({ now: now - 5 * DAY + i }));

  const log = [];
  const spy = racing({ ...inner, zrevrange: (...a) => (log.push('zrevrange'), inner.zrevrange(...a)) }, () => recordHit(inner, visit(VID(375)), ctx({ now })));
  assert.deepEqual(await purge(spy, 180, now), { visitors: 3, visits: 3 });
  assert.equal(log.length, 0, 'zrevrange (a full index read) is not used');
  assert.deepEqual((await inner.zrevrange('visitors:index', 0, -1)).sort(), [...keepers, VID(375)].sort());
  assert.deepEqual((await recentVisits(inner)).map((e) => e.vid), [VID(375), keepers[1], keepers[0]], 'newest kept, including the one that arrived mid purge');
  for (const v of old) assert.equal(await inner.get(`visitor:${v}`), null);

  assert.deepEqual(await purge(inner, 180, now), { visitors: 0, visits: 0 });
  assert.deepEqual(await purge(inner, 1, now + 30 * DAY), { visitors: 3, visits: 3 }, 'everything older than a day');
  assert.equal(await inner.zcard('visitors:index'), 0);
  assert.equal(await inner.llen('visits'), 0);
});
