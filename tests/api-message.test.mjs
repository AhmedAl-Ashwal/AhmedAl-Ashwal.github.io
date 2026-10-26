import { ADMIN_HEADERS, SECRET } from './helpers/test-env.mjs';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { signSession } from '../lib/auth.mjs';
import { store } from '../lib/store.mjs';
import { MAX_MESSAGES, MESSAGE_DAILY_CAP } from '../lib/content-store.mjs';
import message from '../api/message.mjs';
import adminMessages from '../lib/handlers/admin-messages.mjs';
import { invoke } from './helpers/mock-http.mjs';

beforeEach(() => store.clear());

const send = (body, extra = {}) => invoke(message, { method: 'POST', url: '/api/message', body, ...extra });
const valid = { name: 'Sara', contact: 'sara@example.com', message: 'Hello, I need an ERP dashboard.', lang: 'en', theme: 'neon', hp: '' };
const cookies = () => ({ aa_admin: signSession(SECRET) });
const list = (q = '') => invoke(adminMessages, { url: '/api/admin/messages' + q, cookies: cookies() });

const unreadIds = async () => (store.dump().msgunread?.v ?? []).slice().sort();

test('POST /api/message stores a message and adds its id to the unread set', async () => {
  const res = await send({ ...valid, estimate: 'Website 3,000 SAR' });
  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.json(), { ok: true });
  assert.equal(await store.scard('msgunread'), 1);
  assert.deepEqual(await unreadIds(), await store.lrange('messages', 0, -1));
  assert.equal(await store.get('msgcount:unread'), null, 'the old counter is gone');

  const got = (await list()).json();
  assert.equal(got.total, 1);
  assert.equal(got.unread, 1);
  const m = got.items[0];
  assert.match(m.id, /^[a-z0-9]{6,24}$/);
  assert.equal(typeof m.ts, 'number');
  assert.deepEqual({ ...m, id: undefined, ts: undefined }, { id: undefined, ts: undefined, name: 'Sara', contact: 'sara@example.com', message: 'Hello, I need an ERP dashboard.', estimate: 'Website 3,000 SAR', lang: 'en', theme: 'neon', read: false });
});

test('POST /api/message works with a Vercel pre-parsed body and text/plain (sendBeacon) bodies', async () => {
  assert.equal((await send(valid, { preparsed: true })).statusCode, 201);
  assert.equal((await send(JSON.stringify(valid), { headers: { 'content-type': 'text/plain;charset=UTF-8' } })).statusCode, 201);
  assert.equal((await list()).json().total, 2);
});

test('POST /api/message honeypot is accepted silently and never stored', async () => {
  const res = await send({ ...valid, hp: 'http://spam.example' });
  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.json(), { ok: true });
  assert.equal((await list()).json().total, 0);
  assert.equal(await store.scard('msgunread'), 0);
});

test('POST /api/message validates lengths and types', async () => {
  const bad = [
    { ...valid, message: 'hey' },
    { ...valid, message: '' },
    { ...valid, message: undefined },
    { ...valid, message: 'x'.repeat(2001) },
    { ...valid, name: 'n'.repeat(81) },
    { ...valid, contact: 'c'.repeat(121) },
    { ...valid, name: { a: 1 } },
    { ...valid, message: ['hello world'] },
    [valid],
  ];
  for (const body of bad) {
    const res = await send(body);
    assert.equal(res.statusCode, 400, JSON.stringify(body).slice(0, 60));
    assert.equal(res.json().error, 'invalid');
  }
  assert.equal((await send('{nope')).statusCode, 400);
  assert.equal((await send({ ...valid, message: 'x'.repeat(2000), name: 'n'.repeat(80), contact: 'c'.repeat(120) })).statusCode, 201, 'limits are inclusive');
  assert.equal((await list()).json().total, 1, 'rejected messages are not stored');
});

test('POST /api/message rejects oversize bodies with 413 and wrong methods with 405', async () => {
  assert.equal((await send({ ...valid, estimate: 'e'.repeat(20000) })).statusCode, 413);
  assert.equal((await invoke(message, { method: 'GET' })).statusCode, 405);
});

test('POST /api/message sanitises lang and theme, trims text, caps the estimate', async () => {
  assert.equal((await send({ ...valid, name: '  Sara  ', lang: 'fr', theme: '../etc/passwd' })).statusCode, 201);
  const m = (await list()).json().items[0];
  assert.equal(m.name, 'Sara');
  assert.equal(m.lang, 'en');
  assert.equal(m.theme, '');
  assert.equal('estimate' in m, false);
  assert.equal((await send({ ...valid, estimate: 'e'.repeat(1501) })).statusCode, 400);
});

test('POST /api/message allows 5 per hour per client and then answers 429 with Retry-After', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await send(valid)).statusCode, 201);
  const blocked = await send(valid);
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().error, 'rate_limited');
  const wait = Number(blocked.getHeader('retry-after'));
  assert.ok(wait > 3500 && wait <= 3600, `retry-after ${wait}`);
  assert.equal((await send(valid, { ip: '198.51.100.99' })).statusCode, 201, 'another client is not limited');
  assert.equal((await list()).json().total, 6);
});

test('POST /api/message fails soft with 503 when the store is down, at any step', async () => {
  const realPipeline = store.pipeline;
  try {
    // step 1 = hourly limit, 2 = daily cap, 3 = saving the message
    for (const failAt of [1, 2, 3]) {
      let calls = 0;
      store.pipeline = async (fn) => {
        if (++calls === failAt) throw new Error('connection refused rediss://secret@host');
        return realPipeline(fn);
      };
      const res = await send(valid, { ip: `203.0.113.${failAt}` });
      assert.equal(res.statusCode, 503, `step ${failAt}`);
      assert.equal(res.json().error, 'store_unavailable');
      assert.ok(!res.body.includes('secret@host'));
    }
  } finally {
    store.pipeline = realPipeline;
  }
});

test('admin messages: pagination, mark read and unread, delete, 404s, validation', async () => {
  for (let i = 0; i < 5; i++) await send({ ...valid, message: `message number ${i}` }, { ip: `198.51.100.${i + 1}` });
  const all = (await list()).json();
  assert.equal(all.total, 5);
  assert.equal(all.unread, 5);
  assert.deepEqual(all.items.map((m) => m.message), ['message number 4', 'message number 3', 'message number 2', 'message number 1', 'message number 0'], 'newest first');

  const page = (await list('?limit=2&offset=1')).json();
  assert.deepEqual(page.items.map((m) => m.message), ['message number 3', 'message number 2']);
  assert.equal(page.total, 5);
  assert.equal((await list('?limit=9999')).json().items.length, 5, 'limit is clamped');
  assert.equal((await list('?limit=abc&offset=-4')).json().items.length, 5, 'junk falls back to defaults');

  const target = all.items[1].id;
  const patch = (body) => invoke(adminMessages, { method: 'PATCH', body, cookies: cookies(), headers: ADMIN_HEADERS });
  const read = await patch({ id: target, read: true });
  assert.equal(read.statusCode, 200);
  assert.deepEqual(read.json(), { ok: true, unread: 4 });
  const after = (await list()).json();
  assert.equal(after.unread, 4);
  assert.equal(after.items[1].read, true);
  assert.deepEqual(after.items.map((m) => m.message), all.items.map((m) => m.message), 'order is preserved by the rewrite');
  assert.equal(await store.scard('msgunread'), 4);
  assert.equal((await patch({ id: target, read: false })).json().unread, 5);

  assert.equal((await patch({ id: 'nope', read: true })).statusCode, 404);
  assert.equal((await patch({ id: target })).statusCode, 400);
  assert.equal((await patch({ id: target, read: 'yes' })).statusCode, 400);

  const del = (id) => invoke(adminMessages, { method: 'DELETE', url: '/api/admin/messages' + (id ? `?id=${id}` : ''), cookies: cookies(), headers: ADMIN_HEADERS });
  assert.equal((await del()).statusCode, 400);
  assert.equal((await del('nope')).statusCode, 404);
  const gone = await del(target);
  assert.equal(gone.statusCode, 200);
  assert.deepEqual(gone.json(), { ok: true, unread: 4 });
  const final = (await list()).json();
  assert.equal(final.total, 4);
  assert.ok(!final.items.some((m) => m.id === target));
  assert.equal(await store.scard('msgunread'), 4);
});

test('admin messages reports a store outage as 503', async () => {
  await send(valid);
  const realPipeline = store.pipeline;
  store.pipeline = async () => {
    throw new Error('down');
  };
  try {
    const res = await list();
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error, 'store_unavailable');
    assert.ok(!res.body.includes('down'));
  } finally {
    store.pipeline = realPipeline;
  }
});

/* ------------------------------------------------------------------ review fixes: one key per message */

const today = () => new Date().toISOString().slice(0, 10);
const patch = (body) => invoke(adminMessages, { method: 'PATCH', body, cookies: cookies(), headers: ADMIN_HEADERS });
const del = (id) => invoke(adminMessages, { method: 'DELETE', url: `/api/admin/messages?id=${id}`, cookies: cookies(), headers: ADMIN_HEADERS });
const nextIp = (() => {
  let n = 0;
  return () => `192.0.2.${(n++ % 250) + 1}`;
})();
const post = (over = {}) => send({ ...valid, ...over }, { ip: nextIp() });
const ids = async () => (await list('?limit=200')).json().items.map((m) => m.id);

test('each message lives in its own msg:<id> key and the messages list holds only ids', async () => {
  await post({ message: 'first message here' });
  await post({ message: 'second message here' });
  const listed = await store.lrange('messages', 0, -1);
  assert.equal(listed.length, 2);
  for (const id of listed) {
    assert.equal(typeof id, 'string');
    const m = await store.get('msg:' + id);
    assert.equal(m.id, id);
    assert.equal(m.read, false);
    assert.deepEqual(Object.keys(m).sort(), ['contact', 'id', 'lang', 'message', 'name', 'read', 'theme', 'ts']);
  }
  assert.equal((await store.get('msg:' + listed[0])).message, 'second message here', 'newest id first');
  assert.deepEqual((await list()).json().items.map((m) => m.id), listed);
});

test('a message posted while the admin marks another one read is not lost', async () => {
  await post({ message: 'older message' });
  const [first] = await ids();

  // deterministic interleaving: a new message lands between the PATCH read and its write
  const realGet = store.get;
  let fired = false;
  store.get = async (k) => {
    const v = await realGet(k);
    if (k === 'msg:' + first && !fired) {
      fired = true;
      assert.equal((await post({ message: 'arrives during the patch' })).statusCode, 201);
    }
    return v;
  };
  try {
    const res = await patch({ id: first, read: true });
    assert.equal(res.statusCode, 200);
  } finally {
    store.get = realGet;
  }
  assert.equal(fired, true);
  assert.equal(await store.scard('msgunread'), 1, 'older read, newer unread: one id is left in the unread set');
  const got = (await list()).json();
  assert.deepEqual(got.items.map((m) => m.message), ['arrives during the patch', 'older message']);
  assert.equal(got.items[1].read, true);
  assert.equal(got.unread, 1);

  // and the same race without hooks, several rounds in parallel
  for (let round = 0; round < 5; round++) {
    const target = (await ids())[0];
    const [p, c] = await Promise.all([patch({ id: target, read: round % 2 === 0 }), post({ message: `parallel ${round}` })]);
    assert.equal(p.statusCode, 200);
    assert.equal(c.statusCode, 201);
  }
  const keys = Object.keys(store.dump()).filter((k) => k.startsWith('msg:'));
  const truth = (await Promise.all(keys.map((k) => store.get(k)))).filter((m) => m.read === false).length;
  assert.equal(await store.scard('msgunread'), truth, 'the unread set matches the data');
  const all = (await list('?limit=200')).json();
  assert.equal(all.total, 7);
  assert.equal(all.items.filter((m) => m.message.startsWith('parallel')).length, 5, 'every parallel message survived');
  assert.equal(all.unread, all.items.filter((m) => m.read === false).length, 'the counter matches the data');
});

test('a message posted while another is deleted is not lost either', async () => {
  await post({ message: 'to be deleted' });
  const [victim] = await ids();
  const [d, c] = await Promise.all([del(victim), post({ message: 'posted in parallel' })]);
  assert.equal(d.statusCode, 200);
  assert.equal(c.statusCode, 201);
  assert.deepEqual((await list()).json().items.map((m) => m.message), ['posted in parallel']);
  assert.equal(await store.get('msg:' + victim), null);
});

test('the unread counter stays right through create, read, unread and delete and never goes below 0', async () => {
  for (let i = 0; i < 3; i++) await post({ message: `message ${i} here` });
  const [c, b, a] = await ids(); // newest first
  const unread = async () => (await list()).json().unread;
  assert.equal(await unread(), 3);

  assert.deepEqual((await patch({ id: a, read: true })).json(), { ok: true, unread: 2 });
  assert.deepEqual((await patch({ id: a, read: true })).json(), { ok: true, unread: 2 }, 'marking read twice does not count twice');
  assert.deepEqual((await patch({ id: b, read: false })).json(), { ok: true, unread: 2 }, 'already unread');
  assert.deepEqual((await patch({ id: a, read: false })).json(), { ok: true, unread: 3 });
  assert.equal(await store.scard('msgunread'), 3);

  await patch({ id: b, read: true });
  assert.deepEqual((await del(b)).json(), { ok: true, unread: 2 }, 'deleting a read message leaves the count alone');
  assert.deepEqual((await del(c)).json(), { ok: true, unread: 1 }, 'deleting an unread one lowers it');
  assert.equal((await del(c)).statusCode, 404, 'a second delete is a 404 and changes nothing');
  assert.equal(await store.scard('msgunread'), 1);
  assert.deepEqual((await del(a)).json(), { ok: true, unread: 0 });
  assert.equal((await list()).json().total, 0);
  assert.equal(Object.hasOwn(store.dump(), 'msgunread'), false, 'an empty unread set disappears');
});

test('the unread count is the size of the msgunread set: there is no counter that can drift', async () => {
  for (let i = 0; i < 3; i++) await post({ message: `message ${i} here` });
  assert.equal(await store.get('msgcount:unread'), null);
  const [c, b, a] = await ids();
  assert.deepEqual(await unreadIds(), [a, b, c].sort());

  // marking read twice, also at the same instant, removes the id once and cannot make the count go down twice
  assert.deepEqual((await patch({ id: a, read: true })).json(), { ok: true, unread: 2 });
  const both = await Promise.all([patch({ id: b, read: true }), patch({ id: b, read: true })]);
  assert.deepEqual(both.map((r) => r.statusCode), [200, 200]);
  assert.equal(await store.scard('msgunread'), 1);
  assert.deepEqual((await patch({ id: b, read: true })).json(), { ok: true, unread: 1 });
  assert.deepEqual((await patch({ id: c, read: false })).json(), { ok: true, unread: 1 }, 'already unread: nothing changes');
  assert.deepEqual((await list('?limit=1')).json().unread, 1, 'a partial page reports the same count');

  // extra ids in the set are never reported beyond what exists: deleting cleans them
  await store.sadd('msgunread', 'ghost');
  assert.deepEqual((await del('ghost')).json(), { ok: true, unread: 1 });
});

test('PATCH racing DELETE never brings the deleted message back', async () => {
  for (const read of [true, false]) {
    for (const order of ['patch-first', 'delete-first']) {
      store.clear();
      await post({ message: `message to ${order}` });
      const [id] = await ids();
      if (!read) await patch({ id, read: true }); // so that read:false really changes something
      const calls = order === 'patch-first' ? [patch({ id, read }), del(id)] : [del(id), patch({ id, read })];
      const [x, y] = await Promise.all(calls);
      const patched = order === 'patch-first' ? x : y;
      const deleted = order === 'patch-first' ? y : x;
      assert.equal(deleted.statusCode, 200, `delete ${order} ${read}`);
      assert.ok([200, 404].includes(patched.statusCode), `patch ${order} ${read}: ${patched.statusCode}`);
      assert.equal(await store.get('msg:' + id), null, `no msg key after ${order} read=${read}`);
      assert.deepEqual(Object.keys(store.dump()).filter((k) => k.startsWith('msg:')), []);
      assert.equal(await store.llen('messages'), 0);
      assert.equal(await store.scard('msgunread'), 0, 'and no ghost in the unread set');
    }
  }
});

test('PATCH whose message is deleted between its read and its write answers 404 and writes nothing', async () => {
  for (const read of [true, false]) {
    store.clear();
    await post({ message: 'about to be deleted' });
    const [id] = await ids();
    if (!read) await patch({ id, read: true });
    const realGet = store.get;
    let fired = false;
    store.get = async (k) => {
      const v = await realGet(k);
      if (k === 'msg:' + id && !fired) {
        fired = true;
        store.get = realGet;
        assert.equal((await del(id)).statusCode, 200); // the whole DELETE lands after the PATCH read
      }
      return v;
    };
    try {
      assert.equal((await patch({ id, read })).statusCode, 404);
    } finally {
      store.get = realGet;
    }
    assert.equal(fired, true);
    assert.equal(await store.get('msg:' + id), null, 'the deleted message is not recreated');
    assert.equal(await store.scard('msgunread'), 0);
    assert.equal(await store.llen('messages'), 0);
  }
});

test('unread always equals the number of unread messages after random create, read, unread and delete sequences', async () => {
  let seed = 20261026;
  const rnd = (n) => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return Math.floor((seed / 4294967296) * n);
  };
  const existing = new Map(); // id -> read
  const check = async (label) => {
    const got = (await list('?limit=200')).json();
    const truth = [...existing.values()].filter((r) => !r).length;
    assert.equal(got.total, existing.size, label);
    assert.equal(got.unread, truth, `unread ${label}`);
    assert.equal(await store.scard('msgunread'), truth, `set ${label}`);
    assert.deepEqual(await unreadIds(), [...existing].filter(([, r]) => !r).map(([id]) => id).sort(), `ids ${label}`);
  };
  for (let step = 0; step < 150; step++) {
    const op = rnd(4);
    const known = [...existing.keys()];
    if ((op === 0 && existing.size < 40) || !known.length) {
      assert.equal((await post({ message: `random message ${step}` })).statusCode, 201);
      const id = (await ids())[0];
      existing.set(id, false);
    } else {
      const id = known[rnd(known.length)];
      if (op === 1 || op === 2) {
        const read = op === 1;
        assert.equal((await patch({ id, read })).statusCode, 200);
        existing.set(id, read);
      } else {
        assert.equal((await del(id)).statusCode, 200);
        existing.delete(id);
      }
    }
    if (step % 10 === 9) await check(`after step ${step}`);
  }
  await check('at the end');
});

test('listing reads the page of ids and then the keys in one pipeline', async () => {
  for (let i = 0; i < 6; i++) await post({ message: `message ${i} here` });
  const calls = [];
  const realPipeline = store.pipeline;
  store.pipeline = (fn) =>
    realPipeline((p) => {
      const log = [];
      fn(new Proxy(p, { get: (t, k) => (...a) => (log.push(k), t[k](...a)) }));
      calls.push(log);
    });
  try {
    const got = (await list('?limit=2&offset=1')).json();
    assert.deepEqual(got.items.map((m) => m.message), ['message 4 here', 'message 3 here']);
    assert.equal(got.total, 6);
  } finally {
    store.pipeline = realPipeline;
  }
  assert.deepEqual(calls[0].sort(), ['llen', 'lrange', 'scard']);
  assert.deepEqual(calls[1], ['get', 'get']);
});

test('the list holds at most 1000 ids; the evicted messages lose their keys and leave the unread set', async () => {
  await store.pipeline((p) => {
    // ids oldest -> newest: e0000 is the oldest
    for (let i = 0; i < MAX_MESSAGES; i++) {
      const id = 'e' + String(i).padStart(4, '0');
      p.set('msg:' + id, { id, ts: i, name: '', contact: '', message: 'hello world', lang: 'en', theme: '', read: i % 2 === 1 });
      p.lpush('messages', id);
      if (i % 2 === 0) p.sadd('msgunread', id);
    }
  });
  assert.equal(await store.llen('messages'), MAX_MESSAGES);

  assert.equal((await post({ message: 'one more message' })).statusCode, 201);
  assert.equal(await store.llen('messages'), MAX_MESSAGES, 'capped');
  assert.equal(await store.get('msg:e0000'), null, 'the evicted key is deleted (it was unread)');
  assert.notEqual(await store.get('msg:e0001'), null);
  const kept = await store.lrange('messages', 0, -1);
  assert.equal(kept.includes('e0000'), false);
  assert.equal(Object.keys(store.dump()).filter((k) => k.startsWith('msg:')).length, MAX_MESSAGES, 'no orphan keys');
  assert.equal(await store.scard('msgunread'), MAX_MESSAGES / 2, 'one unread evicted, one new unread added');
  assert.equal(store.dump().msgunread.v.includes('e0000'), false, 'the evicted id left the unread set');

  assert.equal((await post({ message: 'and another one' })).statusCode, 201);
  assert.equal(await store.get('msg:e0001'), null, 'a read message is evicted without touching the unread set');
  assert.equal(await store.llen('messages'), MAX_MESSAGES);
  assert.equal(await store.scard('msgunread'), MAX_MESSAGES / 2 + 1);
});

test('POST /api/message answers 429 once 100 messages arrived in a day, whatever the client', async () => {
  await store.set(`msgbudget:${today()}`, MESSAGE_DAILY_CAP - 1);
  assert.equal((await post({ message: 'number one hundred' })).statusCode, 201);
  const over = await post({ message: 'number one hundred and one' });
  assert.equal(over.statusCode, 429);
  assert.equal(over.json().error, 'rate_limited');
  assert.ok(Number(over.getHeader('retry-after')) > 0 && Number(over.getHeader('retry-after')) <= 86400);
  assert.equal((await list('?limit=200')).json().total, 1, 'the refused message was not stored');
  assert.ok(store.dump()[`msgbudget:${today()}`].exp > Date.now(), 'the counter expires');
});

test('a client over its hourly limit does not spend the global daily budget', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await send(valid)).statusCode, 201);
  const before = Number(await store.get(`msgbudget:${today()}`));
  assert.equal((await send(valid)).statusCode, 429);
  assert.equal(Number(await store.get(`msgbudget:${today()}`)), before);
});

test('the admin export reads messages from the per-message keys', async () => {
  await post({ message: 'export me please' });
  const exportMessages = (await import('../lib/handlers/admin-export.mjs')).default;
  const res = await invoke(exportMessages, { url: '/api/admin/export?what=messages', cookies: cookies() });
  assert.equal(res.statusCode, 200);
  const rows = res.json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].message, 'export me please');
});
