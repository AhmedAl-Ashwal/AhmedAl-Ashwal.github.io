import { ADMIN_HEADERS, SECRET } from './helpers/test-env.mjs';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { signSession } from '../lib/auth.mjs';
import { canonicalJson, etagOf, getPublished, publishContent } from '../lib/content-store.mjs';
import { defaultContent } from '../lib/default-content.mjs';
import { HttpError, handle } from '../lib/http.mjs';
import { store } from '../lib/store.mjs';
import content from '../api/content.mjs';
import message from '../api/message.mjs';
import page from '../api/page.mjs';
import adminContent from '../lib/handlers/admin-content.mjs';
import adminRestore from '../lib/handlers/admin-restore.mjs';
import adminVersions from '../lib/handlers/admin-versions.mjs';
import { invoke, mockRes, mockReq } from './helpers/mock-http.mjs';

beforeEach(() => store.clear());

const cookies = () => ({ aa_admin: signSession(SECRET) });
const put = (body, extra = {}) => invoke(adminContent, { method: 'PUT', url: '/api/admin/content', body, cookies: cookies(), headers: ADMIN_HEADERS, ...extra });
const getAdmin = () => invoke(adminContent, { url: '/api/admin/content', cookies: cookies() });
const versions = (q = '') => invoke(adminVersions, { url: '/api/admin/versions' + q, cookies: cookies() });
const restore = (body) => invoke(adminRestore, { method: 'POST', url: '/api/admin/restore', body, cookies: cookies(), headers: ADMIN_HEADERS });
const withName = (name) => {
  const c = defaultContent();
  c.profile.name = { en: name, ar: 'اسم' };
  return c;
};

test('etag is the first 16 hex chars of SHA-256 over the canonical JSON (key order does not matter)', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 1, c: undefined }] }), '{"a":[2,{"d":1}],"b":1}');
  const doc = { z: 1, a: { y: 2, x: 3 } };
  assert.equal(etagOf(doc), createHash('sha256').update('{"a":{"x":3,"y":2},"z":1}').digest('hex').slice(0, 16));
  assert.equal(etagOf(doc), etagOf({ a: { x: 3, y: 2 }, z: 1 }));
  assert.notEqual(etagOf(doc), etagOf({ a: { x: 3, y: 2 }, z: 2 }));
});

test('GET /api/content returns 404 empty when nothing is published', async () => {
  const res = await invoke(content, { url: '/api/content' });
  assert.equal(res.statusCode, 404);
  assert.equal(res.json().error, 'empty');
});

test('GET /api/content returns the published content with an edge cache header', async () => {
  const doc = withName('Live Name');
  const out = await publishContent(store, doc);
  const res = await invoke(content, { url: '/api/content' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.getHeader('cache-control'), 'public, s-maxage=30, stale-while-revalidate=300');
  const body = res.json();
  assert.equal(body.etag, out.etag);
  assert.equal(body.content.profile.name.en, 'Live Name');
  assert.deepEqual(Object.keys(body).sort(), ['content', 'etag']);
  assert.equal((await invoke(content, { method: 'POST' })).statusCode, 405);
});

test('GET /api/content returns the baked fallback (uncached) when the store throws', async () => {
  const realGet = store.get;
  store.get = async () => {
    throw new Error('redis is down');
  };
  try {
    const res = await invoke(content, { url: '/api/content' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.getHeader('cache-control'), 'no-store');
    assert.equal(res.getHeader('x-content-source'), 'baked');
    assert.deepEqual(res.json().content, defaultContent());
    assert.equal(res.json().etag, etagOf(defaultContent()));
    assert.ok(!res.body.includes('redis is down'));
  } finally {
    store.get = realGet;
  }
});

test('GET /api/admin/content returns the baked defaults with the etag of the baked default before the first publish', async () => {
  const res = await getAdmin();
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { content: defaultContent(), etag: etagOf(defaultContent()), updatedAt: null, published: false });
});

test('the admin first publish works with the etag GET handed out, with null and with none', async () => {
  const g = (await getAdmin()).json();
  assert.equal(g.published, false);
  const first = await put({ content: g.content, etag: g.etag }); // what admin/js/publish.js sends after a fresh install
  assert.equal(first.statusCode, 200);
  assert.equal((await getAdmin()).json().published, true);
  store.clear();
  assert.equal((await put({ content: g.content, etag: null })).statusCode, 200, 'null');
  store.clear();
  assert.equal((await put({ content: g.content })).statusCode, 200, 'missing');
});

test('PUT /api/admin/content rejects invalid content with 422 and field errors', async () => {
  const bad = defaultContent();
  bad.profile.github = 'javascript:alert(1)';
  const res = await put({ content: bad });
  assert.equal(res.statusCode, 422);
  const body = res.json();
  assert.equal(body.error, 'invalid');
  assert.ok(body.errors.some((e) => e.path === 'profile.github' && e.message));
  assert.equal(await store.get('content:published'), null, 'nothing was stored');
  assert.deepEqual(await store.lrange('content:versions', 0, -1), []);

  assert.equal((await put({})).statusCode, 400);
  assert.equal((await put({ content: 'text' })).statusCode, 400);
  assert.equal((await put({ content: [1] })).statusCode, 422);
});

test('PUT /api/admin/content accepts valid content, publishes it and appends a version', async () => {
  const res = await put({ content: withName('First Publish'), note: 'first' });
  assert.equal(res.statusCode, 200);
  const out = res.json();
  assert.equal(out.ok, true);
  assert.match(out.etag, /^[0-9a-f]{16}$/);
  assert.ok(Date.parse(out.updatedAt) > Date.now() - 60_000);

  const pub = await getPublished(store);
  assert.equal(pub.etag, out.etag);
  assert.equal(pub.updatedAt, out.updatedAt);
  assert.equal(pub.content.updatedAt, out.updatedAt);
  assert.equal(pub.etag, etagOf(pub.content), 'etag is derived from the stored document');
  assert.equal(pub.content.profile.name.en, 'First Publish');

  const admin = (await getAdmin()).json();
  assert.equal(admin.published, true);
  assert.equal(admin.etag, out.etag);
  assert.equal(admin.content.profile.name.en, 'First Publish');

  const list = (await versions()).json();
  assert.equal(list.current, out.etag);
  assert.equal(list.items.length, 1);
  assert.deepEqual(Object.keys(list.items[0]).sort(), ['etag', 'id', 'note', 'size', 'ts']);
  assert.equal(list.items[0].etag, out.etag);
  assert.equal(list.items[0].note, 'first');
  assert.ok(list.items[0].size > 1000);
  assert.equal(out.versionId, list.items[0].id);

  // the public endpoint and the home page now serve it
  assert.equal((await invoke(content, { url: '/api/content' })).json().content.profile.name.en, 'First Publish');
  assert.match((await invoke(page, { url: '/' })).body, /"en":"First Publish"/);
});

test('PUT /api/admin/content: with a published document the etag must be present and match, otherwise 409 stale', async () => {
  const first = (await put({ content: withName('A') })).json(); // nothing published yet: no etag is fine
  const second = await put({ content: withName('B'), etag: first.etag });
  assert.equal(second.statusCode, 200, 'matching etag');

  const stale = await put({ content: withName('C'), etag: first.etag });
  assert.equal(stale.statusCode, 409);
  assert.equal(stale.json().error, 'stale');
  assert.equal(stale.json().etag, second.json().etag, 'the response carries the current etag');
  assert.equal((await getPublished(store)).content.profile.name.en, 'B', 'stale write changed nothing');

  for (const [label, body] of [
    ['null etag', { content: withName('D'), etag: null }],
    ['missing etag', { content: withName('E') }],
    ['empty etag', { content: withName('F'), etag: '' }],
    ['unknown etag', { content: withName('G'), etag: 'deadbeefdeadbeef' }],
    ['the baked default etag', { content: withName('H'), etag: etagOf(defaultContent()) }],
  ]) {
    const res = await put(body);
    assert.equal(res.statusCode, 409, label);
    assert.equal(res.json().error, 'stale', label);
    assert.equal(res.json().etag, second.json().etag, label);
  }
  assert.equal((await getPublished(store)).content.profile.name.en, 'B', 'none of them changed anything');
  assert.equal((await versions()).json().items.length, 2);

  // nothing published yet: null, missing or the baked default's etag are fine, anything else is stale
  const baked = etagOf(defaultContent());
  store.clear();
  const refused = await put({ content: withName('I'), etag: 'deadbeefdeadbeef' });
  assert.equal(refused.statusCode, 409);
  assert.equal(refused.json().etag, baked, 'the reply tells the client which etag is acceptable');
  assert.equal(await getPublished(store), null);
  assert.equal((await put({ content: withName('J'), etag: null })).statusCode, 200, 'null');
  store.clear();
  assert.equal((await put({ content: withName('K') })).statusCode, 200, 'missing');
  store.clear();
  assert.equal((await put({ content: withName('L'), etag: baked })).statusCode, 200, 'baked default etag');
});

test('PUT /api/admin/content keeps 30 versions, newest first, and deletes evicted snapshots', async () => {
  const ids = [];
  let etag = null;
  for (let i = 0; i < 33; i++) {
    const r = await put({ content: withName('Version ' + i), etag });
    assert.equal(r.statusCode, 200, `publish ${i}`);
    ids.push(r.json().versionId);
    etag = r.json().etag;
  }
  const list = (await versions()).json().items;
  assert.equal(list.length, 30);
  assert.deepEqual(list.map((v) => v.id), ids.slice(3).reverse(), 'newest first, oldest three dropped');
  for (const gone of ids.slice(0, 3)) assert.equal(await store.get('content:version:' + gone), null, 'evicted snapshot deleted');
  for (const kept of ids.slice(3)) assert.ok(await store.get('content:version:' + kept), 'kept snapshot present');
  assert.equal((await versions('?id=' + ids[0])).statusCode, 404);
  const one = (await versions('?id=' + ids[10])).json();
  assert.equal(one.item.id, ids[10]);
  assert.equal(one.content.profile.name.en, 'Version 10');
});

test('restore republishes an older version as the newest one', async () => {
  const a = (await put({ content: withName('Alpha') })).json();
  const b = (await put({ content: withName('Beta'), etag: a.etag })).json();
  assert.equal((await getPublished(store)).content.profile.name.en, 'Beta');

  const res = await restore({ id: a.versionId, etag: b.etag });
  assert.equal(res.statusCode, 200);
  const out = res.json();
  assert.equal(out.ok, true);
  assert.notEqual(out.versionId, a.versionId, 'restore appends a new version');
  const pub = await getPublished(store);
  assert.equal(pub.content.profile.name.en, 'Alpha');
  assert.equal(pub.etag, out.etag);
  const list = (await versions()).json();
  assert.equal(list.items.length, 3);
  assert.equal(list.items[0].id, out.versionId);
  assert.match(list.items[0].note, /^Restored /);
  assert.equal(list.current, out.etag);
});

test('restore validates the id, the etag and that the version exists', async () => {
  const a = (await put({ content: withName('Alpha') })).json();
  assert.equal((await restore({})).statusCode, 400);
  assert.equal((await restore({ id: '../etc' })).statusCode, 400);
  assert.equal((await restore({ id: 'nonexistent123' })).statusCode, 404);
  assert.equal((await restore({ id: a.versionId, etag: 'deadbeefdeadbeef' })).statusCode, 409);
  assert.equal((await restore({ id: a.versionId, etag: a.etag })).statusCode, 200);
});

test('restore applies the same stale rule: a published document requires its etag', async () => {
  const a = (await put({ content: withName('Alpha') })).json();
  const b = (await put({ content: withName('Beta'), etag: a.etag })).json();
  for (const [label, body] of [
    ['missing etag', { id: a.versionId }],
    ['null etag', { id: a.versionId, etag: null }],
    ['old etag', { id: a.versionId, etag: a.etag }],
    ['baked etag', { id: a.versionId, etag: etagOf(defaultContent()) }],
  ]) {
    const res = await restore(body);
    assert.equal(res.statusCode, 409, label);
    assert.equal(res.json().error, 'stale', label);
    assert.equal(res.json().etag, b.etag, label);
  }
  assert.equal((await getPublished(store)).content.profile.name.en, 'Beta', 'nothing was restored');
  assert.equal((await versions()).json().items.length, 2);
  assert.equal((await restore({ id: a.versionId, etag: b.etag })).statusCode, 200);
  assert.equal((await getPublished(store)).content.profile.name.en, 'Alpha');
});

test('restore with nothing published accepts a null, missing or baked etag only', async () => {
  const a = (await put({ content: withName('Alpha') })).json();
  const snapshot = await store.get('content:version:' + a.versionId);
  await store.del('content:published'); // the published document is gone, the version history stays
  assert.equal((await restore({ id: a.versionId, etag: 'deadbeefdeadbeef' })).statusCode, 409);
  assert.equal((await restore({ id: a.versionId, etag: null })).statusCode, 200);
  assert.equal((await getPublished(store)).content.profile.name.en, snapshot.profile.name.en);
  await store.del('content:published');
  assert.equal((await restore({ id: a.versionId })).statusCode, 200, 'missing');
  await store.del('content:published');
  assert.equal((await restore({ id: a.versionId, etag: etagOf(defaultContent()) })).statusCode, 200, 'baked');
});

test('restore refuses a stored version that no longer validates', async () => {
  const a = (await put({ content: withName('Alpha') })).json();
  const snap = await store.get('content:version:' + a.versionId);
  snap.profile.github = 'javascript:alert(1)';
  await store.set('content:version:' + a.versionId, snap);
  const res = await restore({ id: a.versionId, etag: a.etag });
  assert.equal(res.statusCode, 422);
  assert.ok(res.json().errors.length > 0);
});

test('admin content reports 503 store_unavailable instead of crashing when the store is down', async () => {
  const realGet = store.get;
  const realLrange = store.lrange;
  store.get = async () => {
    throw new Error('redis is down');
  };
  store.lrange = store.get;
  try {
    for (const res of [await getAdmin(), await put({ content: defaultContent() }), await versions(), await restore({ id: 'abcdef123456' })]) {
      assert.equal(res.statusCode, 503);
      assert.equal(res.json().error, 'store_unavailable');
      assert.ok(!res.body.includes('redis is down'));
    }
  } finally {
    store.get = realGet;
    store.lrange = realLrange;
  }
});

test('all error bodies lack stack traces', async () => {
  const responses = [
    await invoke(content, { method: 'DELETE' }), // 405
    await invoke(content, { url: '/api/content' }), // 404
    await invoke(adminContent, {}), // 401
    await invoke(adminContent, { method: 'PUT', cookies: cookies() }), // 403
    await put({ content: 'x' }), // 400
    await put({ content: { profile: { github: 'javascript:1' } } }), // 422
    await put({ content: withName('x'), etag: 'nope' }), // 409 (after first publish below)
    await invoke(message, { method: 'POST', body: '{broken' }), // 400
    await invoke(message, { method: 'POST', body: 'x'.repeat(40000) }), // 413
    await invoke(adminRestore, { method: 'POST', cookies: cookies(), headers: ADMIN_HEADERS, body: { id: 'zzzzzzzzzz' } }), // 404
  ];
  // an unexpected exception inside a handler
  const realError = console.error;
  console.error = () => {};
  try {
    const boom = mockRes();
    await handle(() => {
      throw new Error('kaboom at C:\\secret\\path.js:12');
    })(mockReq(), boom);
    responses.push(boom);
    const typed = mockRes();
    await handle(() => {
      throw new HttpError(400, 'bad', 'bad thing');
    })(mockReq(), typed);
    responses.push(typed);
  } finally {
    console.error = realError;
  }
  const codes = responses.map((r) => r.statusCode);
  assert.deepEqual(codes.slice(0, 5), [405, 404, 401, 403, 400]);
  for (const r of responses) {
    assert.ok(r.statusCode >= 400);
    const body = r.json();
    assert.equal(typeof body.error, 'string');
    assert.equal(typeof body.message, 'string');
    assert.ok(!('stack' in body));
    assert.ok(!/\n\s+at\s|node:internal|\.mjs:\d+|C:\\\\|secret/.test(r.body), r.body.slice(0, 120));
    assert.equal(r.getHeader('content-type'), 'application/json; charset=utf-8');
  }
});

test('on Vercel without Redis the memory store is refused with a clear 503 instead of losing writes', async () => {
  process.env.VERCEL = '1';
  try {
    const login = (await import('../lib/handlers/login.mjs')).default;
    const adminMessages = (await import('../lib/handlers/admin-messages.mjs')).default;
    const results = [
      await getAdmin(),
      await put({ content: defaultContent() }),
      await versions(),
      await restore({ id: 'abcdef123456' }),
      await invoke(adminMessages, { cookies: cookies() }),
      await invoke(message, { method: 'POST', body: { message: 'hello there, friend' } }),
      await invoke(login, { method: 'POST', body: { password: 'correct horse' }, headers: ADMIN_HEADERS }),
    ];
    for (const res of results) {
      assert.equal(res.statusCode, 503);
      assert.equal(res.json().error, 'store_not_configured');
    }
    // public reads still work from the baked defaults
    assert.equal((await invoke(page, { url: '/' })).statusCode, 200);
    assert.equal((await invoke(content, { url: '/api/content' })).statusCode, 404);
  } finally {
    delete process.env.VERCEL;
  }
});

test('getPublished fills a missing etag from the stored content, so the admin always has one to send', async () => {
  const doc = { ...withName('Legacy'), updatedAt: '2026-01-01T00:00:00.000Z' };
  await store.set('content:published', { content: doc, updatedAt: doc.updatedAt }); // published before etags were stored
  const pub = await getPublished(store);
  assert.equal(pub.etag, etagOf(doc));
  assert.match(pub.etag, /^[0-9a-f]{16}$/);
  assert.equal(pub.updatedAt, doc.updatedAt);
  assert.equal(Object.hasOwn(await store.get('content:published'), 'etag'), false, 'reading does not rewrite the store');

  const g = (await getAdmin()).json();
  assert.equal(g.etag, etagOf(doc));
  assert.equal(g.published, true);
  assert.equal((await put({ content: withName('Edited'), etag: g.etag })).statusCode, 200, 'the etag GET handed out is accepted');

  // an empty or non-string etag counts as missing; a stored one is kept as it is
  await store.set('content:published', { content: doc, etag: '', updatedAt: doc.updatedAt });
  assert.equal((await getPublished(store)).etag, etagOf(doc));
  await store.set('content:published', { content: doc, etag: 'stored-etag-1', updatedAt: doc.updatedAt });
  assert.equal((await getPublished(store)).etag, 'stored-etag-1');
});
