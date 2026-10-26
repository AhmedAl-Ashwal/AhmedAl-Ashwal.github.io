// Round 2 review fixes in lib/analytics.mjs: the per-IP cap on new visitor records, index eviction that
// deletes records, and a purge that removes exactly what it collected.
import './helpers/test-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../lib/store.mjs';
import { MAX_INDEX, getStats, purge, recentVisits, recordHit } from '../lib/analytics.mjs';

const DAY = 86400000;
const T0 = Date.UTC(2026, 9, 20, 10, 0, 0); // 2026-10-20 10:00 UTC
const DAY0 = '2026-10-20';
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
const IP_A = 'aaaaaaaaaaaaaaaa';
const IP_B = 'bbbbbbbbbbbbbbbb';
const visitorKeys = (s) => Object.keys(s.dump()).filter((k) => k.startsWith('visitor:'));

/** A store whose first lrange on `visits` runs `hook` after reading, to simulate a request that lands in between. */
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

test('one IP creates at most 30 new visitor records a day; later first visits still count in the aggregates', async () => {
  const s = fresh();
  for (let i = 0; i < 31; i++) await recordHit(s, visit(VID(400 + i)), ctx({ ipHash: IP_A, now: T0 + i }));
  assert.equal(visitorKeys(s).length, 30);
  assert.equal(await s.zcard('visitors:index'), 30);
  assert.equal(await s.llen('visits'), 30);
  assert.equal(await s.get(`visitor:${VID(430)}`), null, 'the 31st gets no record');
  assert.equal((await s.zrevrange('visitors:index', 0, -1)).includes(VID(430)), false, 'no index entry');
  assert.equal((await recentVisits(s, 100)).some((e) => e.vid === VID(430)), false, 'no visits-list entry');

  const st = await getStats(s, 'today', T0 + 40);
  assert.equal(st.totals.visits, 31, 'the visit is counted');
  assert.equal(st.totals.newVisitors, 31);
  assert.equal(st.totals.uniques, 31, 'and so is the unique visitor');

  assert.equal(Number(await s.get(`newrec:${IP_A}:${DAY0}`)), 31);
  const exp = s.dump()[`newrec:${IP_A}:${DAY0}`].exp;
  assert.ok(exp > Date.now() + DAY && exp <= Date.now() + 2 * DAY + 1000, 'the counter expires after 2 days');

  // a capped visitor has no record, so a ping creates nothing; an event still counts
  await recordHit(s, ping(VID(430), { dur: 20 }), ctx({ ipHash: IP_A, now: T0 + 50 }));
  await recordHit(s, event(VID(430), 'cta_email'), ctx({ ipHash: IP_A, now: T0 + 51 }));
  assert.equal(await s.get(`visitor:${VID(430)}`), null);
  assert.equal(visitorKeys(s).length, 30);
  assert.deepEqual((await getStats(s, 'today', T0 + 60)).events, [{ k: 'cta_email', n: 1 }]);

  // another IP has its own allowance, and so does the next UTC day
  await recordHit(s, visit(VID(440)), ctx({ ipHash: IP_B, now: T0 + 60 }));
  assert.notEqual(await s.get(`visitor:${VID(440)}`), null);
  await recordHit(s, visit(VID(441)), ctx({ ipHash: IP_A, now: T0 + DAY }));
  assert.notEqual(await s.get(`visitor:${VID(441)}`), null);
  assert.equal(Number(await s.get(`newrec:${IP_A}:2026-10-21`)), 1);

  // a visitor who already has a record is not a new record: coming back does not spend the allowance
  await recordHit(s, visit(VID(400), { sid: 'back' }), ctx({ ipHash: IP_A, now: T0 + DAY + 5 }));
  assert.equal(Number(await s.get(`newrec:${IP_A}:2026-10-21`)), 1);
  assert.equal((await s.get(`visitor:${VID(400)}`)).visits, 2);
});

test('trimming visitors:index also deletes the evicted visitors records, at most 500 per trim', async () => {
  const s = fresh();
  await s.pipeline((p) => {
    for (let i = 1; i <= MAX_INDEX + 700; i++) {
      p.zadd('visitors:index', i, 'old' + i);
      if (i <= 800) p.set('visitor:old' + i, { last: i });
    }
  });
  await recordHit(s, visit(VID(450)), ctx({ now: T0, random: () => 0 })); // sampled first visit; overflow is 701
  assert.equal(await s.zcard('visitors:index'), MAX_INDEX + 201, 'one trim evicts at most 500');
  for (const i of [1, 250, 500]) assert.equal(await s.get('visitor:old' + i), null, `old${i} record deleted`);
  for (const i of [501, 800]) assert.notEqual(await s.get('visitor:old' + i), null, `old${i} survives`);
  assert.equal(visitorKeys(s).length, 800 - 500 + 1);

  await recordHit(s, visit(VID(451)), ctx({ now: T0 + 1, random: () => 0 })); // overflow 202
  assert.equal(await s.zcard('visitors:index'), MAX_INDEX, 'trimmed to exactly MAX_INDEX');
  assert.equal(await s.get('visitor:old702'), null);
  assert.notEqual(await s.get('visitor:old703'), null);
  const members = new Set(await s.zrevrange('visitors:index', 0, -1));
  assert.deepEqual(visitorKeys(s).filter((k) => !members.has(k.slice('visitor:'.length))), [], 'no record without an index entry');
  assert.equal(visitorKeys(s).length, 98 + 2);
  assert.notEqual(await s.get(`visitor:${VID(451)}`), null, 'the new visitors are kept');
});

test('purge removes stale visits by exact value: a removal or a hit that lands during it cannot make it cut a recent entry', async () => {
  const now = Date.UTC(2026, 9, 26, 12);
  const inner = fresh();
  const [a, b, k1, k2, c] = [VID(460), VID(461), VID(462), VID(463), VID(464)];
  await recordHit(inner, visit(a), ctx({ now: now - 200 * DAY }));
  await recordHit(inner, visit(b), ctx({ now: now - 199 * DAY }));
  await recordHit(inner, visit(k1), ctx({ now: now - 5 * DAY }));
  await recordHit(inner, visit(k2), ctx({ now: now - 4 * DAY }));
  const staleA = (await inner.lrange('visits', 0, -1)).find((e) => e.vid === a);

  // between the read and the removal: another request erases a's entry and a new hit arrives
  const s = racing(inner, async () => {
    await inner.lrem('visits', 0, staleA);
    await recordHit(inner, visit(c), ctx({ now }));
  });
  assert.deepEqual(await purge(s, 180, now), { visitors: 2, visits: 1 }, 'only b was left for this purge to remove');
  assert.deepEqual((await recentVisits(inner)).map((e) => e.vid), [c, k2, k1], 'nothing recent was cut');
  assert.deepEqual(await purge(inner, 180, now), { visitors: 0, visits: 0 });
});

test('purge works the index in chunks of 500, at most 10 a run, and leaves no orphaned visitor keys', async () => {
  const now = Date.UTC(2026, 9, 26, 12);
  const inner = fresh();
  const fresher = [VID(1), VID(2), VID(3)];
  await inner.pipeline((p) => {
    for (let i = 1; i <= 5300; i++) {
      p.zadd('visitors:index', now - 200 * DAY + i, VID(10000 + i));
      p.set(`visitor:${VID(10000 + i)}`, { last: now - 200 * DAY + i, first: now - 200 * DAY + i, visits: 1 });
    }
    for (const v of fresher) {
      p.zadd('visitors:index', now - DAY, v);
      p.set(`visitor:${v}`, { last: now - DAY, first: now - DAY, visits: 1 });
    }
  });
  const reads = [];
  const spy = { ...inner, zrangebyscore: (...a) => (reads.push(a[3]), inner.zrangebyscore(...a)) };
  const consistent = async () => {
    const members = new Set(await inner.zrevrange('visitors:index', 0, -1));
    const keys = visitorKeys(inner).map((k) => k.slice('visitor:'.length));
    assert.deepEqual(keys.filter((k) => !members.has(k)), [], 'no record without an index entry');
    assert.deepEqual([...members].filter((m) => !keys.includes(m)), [], 'no index entry without a record');
  };

  assert.deepEqual(await purge(spy, 180, now), { visitors: 5000, visits: 0 });
  assert.equal(reads.length, 10);
  assert.ok(reads.every((o) => o.offset === 0 && o.count === 500), 'ten reads of 500 from the start');
  assert.equal(await inner.zcard('visitors:index'), 303);
  await consistent();
  assert.deepEqual(await purge(inner, 180, now), { visitors: 300, visits: 0 }, 'the next run takes the rest');
  await consistent();
  assert.equal(await inner.zcard('visitors:index'), 3);
  assert.deepEqual(visitorKeys(inner).sort(), fresher.map((v) => 'visitor:' + v).sort());
  assert.deepEqual(await purge(inner, 180, now), { visitors: 0, visits: 0 });
});

test('a stale visitor that appears while purge runs is left whole, never orphaned', async () => {
  const now = Date.UTC(2026, 9, 26, 12);
  const inner = fresh();
  await inner.zadd('visitors:index', now - 200 * DAY, VID(70));
  await inner.set(`visitor:${VID(70)}`, { last: now - 200 * DAY });
  let armed = true;
  const s = {
    ...inner,
    async zrangebyscore(...a) {
      const out = await inner.zrangebyscore(...a);
      if (armed) {
        armed = false;
        await inner.zadd('visitors:index', now - 201 * DAY, VID(71)); // lands after the read
        await inner.set(`visitor:${VID(71)}`, { last: now - 201 * DAY });
      }
      return out;
    },
  };
  assert.deepEqual(await purge(s, 180, now), { visitors: 1, visits: 0 });
  assert.deepEqual(await inner.zrevrange('visitors:index', 0, -1), [VID(71)]);
  assert.deepEqual(visitorKeys(inner), [`visitor:${VID(71)}`], 'its record is still there, matching its index entry');
  assert.deepEqual(await purge(inner, 180, now), { visitors: 1, visits: 0 }, 'the next run removes both');
  assert.deepEqual(visitorKeys(inner), []);
});
