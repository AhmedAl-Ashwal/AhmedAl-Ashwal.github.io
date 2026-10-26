import { ADMIN_HEADERS, PASSWORD, SECRET } from './helpers/test-env.mjs';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { adminConfigured, checkPassword, requireAdmin, signSession, verifySession } from '../lib/auth.mjs';
import { store } from '../lib/store.mjs';
import { ipHash } from '../lib/http.mjs';
import login from '../lib/handlers/login.mjs';
import logout from '../lib/handlers/logout.mjs';
import session from '../lib/handlers/session.mjs';
import adminContent from '../lib/handlers/admin-content.mjs';
import adminVersions from '../lib/handlers/admin-versions.mjs';
import adminRestore from '../lib/handlers/admin-restore.mjs';
import adminMessages from '../lib/handlers/admin-messages.mjs';
import { invoke, mockReq, mockRes, setCookies } from './helpers/mock-http.mjs';

beforeEach(() => store.clear());

const cookieOf = (res) => setCookies(res).find((c) => c.startsWith('aa_admin='));
const tokenOf = (res) => cookieOf(res).split(';')[0].slice('aa_admin='.length);
const doLogin = (password, extra = {}) => invoke(login, { method: 'POST', url: '/api/login', body: { password }, headers: ADMIN_HEADERS, ...extra });

test('signSession verify roundtrip, expiry, tamper, wrong secret', () => {
  const now = 1_700_000_000_000;
  const token = signSession(SECRET, { now });
  assert.equal(verifySession(SECRET, token, { now: now + 1000 }).exp, now + 43200 * 1000);
  assert.equal(verifySession(SECRET, token, { now: now + 43200 * 1000 - 1 }) !== null, true);
  assert.equal(verifySession(SECRET, token, { now: now + 43200 * 1000 }), null, 'expired');
  assert.equal(verifySession(SECRET, signSession(SECRET, { now, ttl: 10 }), { now: now + 11_000 }), null, 'custom ttl');
  assert.equal(verifySession('another-secret-0123456789', token, { now }), null, 'wrong secret');

  const [payload, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ exp: now + 10 ** 12 })).toString('base64url');
  assert.equal(verifySession(SECRET, `${forged}.${sig}`, { now }), null, 'tampered payload');
  assert.equal(verifySession(SECRET, `${payload}.${sig.slice(0, -2)}AA`, { now }), null, 'tampered signature');
  for (const junk of [undefined, null, '', 'abc', 'a.b.c', '.', `${payload}.`, 42]) assert.equal(verifySession(SECRET, junk, { now }), null);
  assert.equal(verifySession('', token, { now }), null);
  assert.throws(() => signSession(''));
});

test('checkPassword constant-time path and dev default', () => {
  assert.equal(checkPassword('pw', { ADMIN_PASSWORD: 'pw' }), true);
  assert.equal(checkPassword('pw ', { ADMIN_PASSWORD: 'pw' }), false);
  assert.equal(checkPassword('', { ADMIN_PASSWORD: 'pw' }), false);
  assert.equal(checkPassword('x'.repeat(5000), { ADMIN_PASSWORD: 'pw' }), false, 'any length, no throw');
  assert.equal(checkPassword(undefined, { ADMIN_PASSWORD: 'pw' }), false);
  assert.equal(checkPassword(['pw'], { ADMIN_PASSWORD: 'pw' }), false);
  // dev default only off Vercel and outside production
  assert.equal(checkPassword('dev', {}), true);
  assert.equal(checkPassword('dev', { NODE_ENV: 'development' }), true);
  assert.equal(checkPassword('dev', { NODE_ENV: 'production' }), false);
  assert.equal(checkPassword('dev', { VERCEL: '1' }), false);
  assert.equal(checkPassword('', { VERCEL: '1' }), false, 'no configured password never matches an empty input');
  assert.equal(checkPassword('dev', { ADMIN_PASSWORD: 'real' }), false, 'dev default is off once a password is set');
});

test('adminConfigured needs a 16+ character secret and a password (or dev mode)', () => {
  assert.equal(adminConfigured({ SESSION_SECRET: SECRET, ADMIN_PASSWORD: 'p' }), true);
  assert.equal(adminConfigured({ SESSION_SECRET: SECRET }), true, 'dev mode');
  assert.equal(adminConfigured({ SESSION_SECRET: SECRET, VERCEL: '1' }), false);
  assert.equal(adminConfigured({ SESSION_SECRET: 'short', ADMIN_PASSWORD: 'p' }), false);
  assert.equal(adminConfigured({ ADMIN_PASSWORD: 'p' }), false);
});

test('requireAdmin: 503 when unconfigured, 401 without cookie, 403 without X-Admin or same origin, true otherwise', async () => {
  const token = signSession(SECRET);
  const env = { SESSION_SECRET: SECRET, ADMIN_PASSWORD: PASSWORD };
  const run = async (opts, e = env) => {
    const res = mockRes();
    const ok = await requireAdmin(mockReq(opts), res, e);
    return { ok, res };
  };
  const unconfigured = await run({ cookies: { aa_admin: token } }, { VERCEL: '1' });
  assert.equal(unconfigured.ok, false);
  assert.equal(unconfigured.res.statusCode, 503);
  assert.equal(unconfigured.res.json().error, 'admin_not_configured');

  assert.equal((await run({})).res.statusCode, 401);
  assert.equal((await run({ cookies: { aa_admin: 'junk' } })).res.statusCode, 401);
  assert.equal((await run({ cookies: { aa_admin: signSession(SECRET, { now: 1 }) } })).res.statusCode, 401, 'expired');

  const cookies = { aa_admin: token };
  const get = await run({ cookies });
  assert.equal(get.ok, true);
  assert.equal(get.res.ended, false);
  assert.equal((await run({ method: 'POST', cookies })).res.statusCode, 403, 'no X-Admin');
  assert.equal((await run({ method: 'POST', cookies, headers: { 'x-admin': '1' } })).res.statusCode, 403, 'no origin');
  assert.equal((await run({ method: 'POST', cookies, headers: { 'x-admin': '1', origin: 'https://evil.test' } })).res.statusCode, 403, 'cross origin');
  assert.equal((await run({ method: 'POST', cookies, headers: { 'x-admin': 'yes', origin: 'http://site.test' } })).res.statusCode, 403, 'bad X-Admin value');
  assert.equal((await run({ method: 'POST', cookies, headers: ADMIN_HEADERS })).ok, true);
});

test('login sets HttpOnly SameSite=Strict cookie', async () => {
  const res = await doLogin(PASSWORD);
  assert.equal(res.statusCode, 204);
  assert.equal(res.body, '');
  const cookie = cookieOf(res);
  assert.ok(cookie, 'aa_admin cookie set');
  assert.match(cookie, /; HttpOnly/);
  assert.match(cookie, /; SameSite=Strict/);
  assert.match(cookie, /; Path=\//);
  assert.match(cookie, /; Max-Age=43200/);
  assert.doesNotMatch(cookie, /Secure/, 'plain http in dev');
  assert.ok(verifySession(SECRET, tokenOf(res)));

  const secure = await doLogin(PASSWORD, { headers: { ...ADMIN_HEADERS, 'x-forwarded-proto': 'https' } });
  assert.match(cookieOf(secure), /; Secure/);
});

test('login rejects wrong passwords, bad bodies, missing X-Admin and cross-origin calls', async () => {
  const wrong = await doLogin('nope');
  assert.equal(wrong.statusCode, 401);
  assert.equal(wrong.json().error, 'invalid_credentials');
  assert.equal(cookieOf(wrong), undefined);
  assert.equal((await doLogin(undefined)).statusCode, 401);
  assert.equal((await doLogin({ nested: 1 })).statusCode, 401);
  assert.equal((await invoke(login, { method: 'POST', body: { password: PASSWORD } })).statusCode, 403, 'no X-Admin / origin');
  assert.equal((await doLogin(PASSWORD, { headers: { ...ADMIN_HEADERS, origin: 'https://evil.test' } })).statusCode, 403);
  assert.equal((await invoke(login, { method: 'GET' })).statusCode, 405);
  assert.equal((await invoke(login, { method: 'POST', headers: ADMIN_HEADERS, body: '{broken' })).statusCode, 400);
});

test('login 429 after 5 failures', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await doLogin('bad' + i)).statusCode, 401);
  const blocked = await doLogin('bad6');
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().error, 'rate_limited');
  assert.ok(Number(blocked.getHeader('retry-after')) > 0);
  assert.equal((await doLogin(PASSWORD)).statusCode, 429, 'even the right password is blocked while locked');
  // another client is unaffected
  assert.equal((await doLogin(PASSWORD, { ip: '198.51.100.20' })).statusCode, 204);
});

test('a successful login clears the failure counter', async () => {
  for (let i = 0; i < 4; i++) await doLogin('bad');
  assert.equal((await doLogin(PASSWORD)).statusCode, 204);
  for (let i = 0; i < 4; i++) assert.equal((await doLogin('bad')).statusCode, 401);
});

test('login answers 503 when the admin is not configured', async () => {
  const saved = process.env.ADMIN_PASSWORD;
  const savedNode = process.env.NODE_ENV;
  delete process.env.ADMIN_PASSWORD;
  process.env.VERCEL = '1';
  try {
    const res = await doLogin('dev');
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error, 'admin_not_configured');
    assert.equal((await invoke(session, {})).statusCode, 503);
  } finally {
    process.env.ADMIN_PASSWORD = saved;
    process.env.NODE_ENV = savedNode;
    delete process.env.VERCEL;
  }
});

test('session reports authenticated or 401, logout clears the cookie', async () => {
  const anon = await invoke(session, {});
  assert.equal(anon.statusCode, 401);
  assert.equal(anon.json().authenticated, false);

  const token = tokenOf(await doLogin(PASSWORD));
  const ok = await invoke(session, { cookies: { aa_admin: token } });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().authenticated, true);
  assert.ok(ok.json().expiresAt > Date.now());

  assert.equal((await invoke(logout, { method: 'POST' })).statusCode, 403, 'logout needs X-Admin + origin');
  const out = await invoke(logout, { method: 'POST', headers: ADMIN_HEADERS, cookies: { aa_admin: token } });
  assert.equal(out.statusCode, 204);
  assert.match(cookieOf(out), /^aa_admin=; Path=\/; Max-Age=0; HttpOnly; SameSite=Strict/);
});

test('admin endpoints return 401 without cookie and 403 without X-Admin or cross-origin', async () => {
  const token = signSession(SECRET);
  const cookies = { aa_admin: token };
  const calls = [
    [adminContent, 'GET', false],
    [adminContent, 'PUT', true],
    [adminVersions, 'GET', false],
    [adminRestore, 'POST', true],
    [adminMessages, 'GET', false],
    [adminMessages, 'PATCH', true],
    [adminMessages, 'DELETE', true],
  ];
  for (const [handler, method, stateChanging] of calls) {
    const label = `${method} ${handler === adminContent ? 'content' : handler === adminVersions ? 'versions' : handler === adminRestore ? 'restore' : 'messages'}`;
    const body = method === 'GET' || method === 'DELETE' ? undefined : {};
    assert.equal((await invoke(handler, { method, body })).statusCode, 401, `${label} without cookie`);
    assert.equal((await invoke(handler, { method, body, cookies: { aa_admin: 'junk' } })).statusCode, 401, `${label} bad cookie`);
    if (stateChanging) {
      assert.equal((await invoke(handler, { method, body, cookies })).statusCode, 403, `${label} without X-Admin`);
      assert.equal((await invoke(handler, { method, body, cookies, headers: { 'x-admin': '1' } })).statusCode, 403, `${label} without origin`);
      assert.equal((await invoke(handler, { method, body, cookies, headers: { 'x-admin': '1', origin: 'https://evil.test' } })).statusCode, 403, `${label} cross-origin`);
    } else {
      assert.notEqual((await invoke(handler, { method, cookies })).statusCode, 403, `${label} GET needs no X-Admin`);
    }
  }
});

/* ------------------------------------------------------------------ review fixes */

const EPOCH_KEY = 'admin:epoch';
const epochOf = (token) => JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString()).ep;

test('session tokens carry the epoch and a mismatch is rejected', () => {
  const now = 1_700_000_000_000;
  const t0 = signSession(SECRET, { now });
  assert.equal(epochOf(t0), 0, 'default epoch 0 is signed');
  assert.equal(verifySession(SECRET, t0, { now }).ep, 0);
  assert.notEqual(verifySession(SECRET, t0, { now, epoch: 0 }), null);
  assert.equal(verifySession(SECRET, t0, { now, epoch: 1 }), null, 'epoch moved on');

  const t3 = signSession(SECRET, { now, epoch: 3 });
  assert.equal(verifySession(SECRET, t3, { now, epoch: 3 }).ep, 3);
  assert.equal(verifySession(SECRET, t3, { now }), null, 'a missing epoch option means 0');
  assert.equal(verifySession(SECRET, t3, { now, epoch: 2 }), null);

  // a token without ep is not accepted, and a forged ep does not match the signature
  const payload = Buffer.from(JSON.stringify({ exp: now + 10_000 })).toString('base64url');
  const sig = signSession(SECRET, { now }).split('.')[1];
  assert.equal(verifySession(SECRET, `${payload}.${sig}`, { now }), null);
  const forged = Buffer.from(JSON.stringify({ exp: now + 43200 * 1000, ep: 7 })).toString('base64url');
  assert.equal(verifySession(SECRET, `${forged}.${t0.split('.')[1]}`, { now, epoch: 7 }), null);
});

test('adminConfigured needs a 12+ character ADMIN_PASSWORD outside dev', () => {
  const secret = { SESSION_SECRET: SECRET };
  assert.equal(adminConfigured({ ...secret, ADMIN_PASSWORD: 'x'.repeat(11), VERCEL: '1' }), false);
  assert.equal(adminConfigured({ ...secret, ADMIN_PASSWORD: 'x'.repeat(12), VERCEL: '1' }), true);
  assert.equal(adminConfigured({ ...secret, ADMIN_PASSWORD: 'x'.repeat(11), NODE_ENV: 'production' }), false);
  assert.equal(adminConfigured({ ...secret, ADMIN_PASSWORD: 'x'.repeat(12), NODE_ENV: 'production' }), true);
  assert.equal(adminConfigured({ ...secret, VERCEL: '1' }), false, 'no password at all');
  assert.equal(adminConfigured({ ...secret, ADMIN_PASSWORD: 'short' }), true, 'dev: any password');
  assert.equal(adminConfigured(secret), true, 'dev: the dev password');
  assert.equal(checkPassword('dev', { ...secret, NODE_ENV: 'production' }), false, 'dev password only off Vercel and outside production');
});

test('a short ADMIN_PASSWORD on Vercel answers 503 admin_not_configured with a message about 12 characters', async () => {
  const saved = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_PASSWORD = 'elevenchars';
  process.env.VERCEL = '1';
  try {
    for (const res of [
      await doLogin('elevenchars'),
      await invoke(session, {}),
      await invoke(adminContent, { method: 'GET', cookies: { aa_admin: signSession(SECRET) } }),
    ]) {
      assert.equal(res.statusCode, 503);
      assert.equal(res.json().error, 'admin_not_configured');
      assert.match(res.json().message, /at least 12 characters/);
    }
  } finally {
    process.env.ADMIN_PASSWORD = saved;
    delete process.env.VERCEL;
  }
});

test('login throttle is increment-first: 200 parallel wrong passwords give 5 x 401 per IP and the rest 429', async () => {
  const results = await Promise.all(Array.from({ length: 200 }, (_, i) => doLogin('wrong' + i)));
  const count = (code) => results.filter((r) => r.statusCode === code).length;
  assert.equal(count(401), 5);
  assert.equal(count(429), 195);
  const blocked = results.find((r) => r.statusCode === 429);
  assert.deepEqual(Object.keys(blocked.json()).sort(), ['error', 'message', 'retryAfter']);
  assert.equal(blocked.json().error, 'rate_limited');
  assert.ok(blocked.json().retryAfter > 0 && blocked.json().retryAfter <= 900);
  assert.equal(blocked.getHeader('retry-after'), String(blocked.json().retryAfter));
  assert.equal(results.filter((r) => cookieOf(r)).length, 0);
});

test('a parallel burst that includes the right password never lets more than 5 guesses through', async () => {
  const results = await Promise.all(Array.from({ length: 50 }, (_, i) => doLogin(i === 40 ? PASSWORD : 'wrong' + i)));
  const passed = results.filter((r) => r.statusCode === 401 || r.statusCode === 204).length;
  assert.equal(passed, 5, 'only five attempts reach the password check');
  assert.equal(results.filter((r) => r.statusCode === 429).length, 45);
});

test('login has a global ceiling of 200 attempts per 15 minutes across IPs', async () => {
  const results = [];
  for (let i = 0; i < 230; i++) results.push(await doLogin('wrong', { ip: `10.1.${i >> 8}.${i & 255}` }));
  assert.equal(results.filter((r) => r.statusCode === 401).length, 200);
  assert.equal(results.filter((r) => r.statusCode === 429).length, 30);
  const right = await doLogin(PASSWORD, { ip: '198.51.100.99' });
  assert.equal(right.statusCode, 429, 'a fresh IP with the right password is held back too');
  assert.equal(right.json().error, 'rate_limited');
});

test('login counts one IPv6 /64 as one client, so rotating addresses inside it gains nothing', async () => {
  const results = [];
  for (let i = 1; i <= 8; i++) results.push(await doLogin('wrong', { ip: `2001:db8:85a3:1::${i.toString(16)}` }));
  assert.deepEqual(results.map((r) => r.statusCode), [401, 401, 401, 401, 401, 429, 429, 429]);
  const other = await doLogin('wrong', { ip: '2001:db8:85a3:2::1' });
  assert.equal(other.statusCode, 401, 'another /64 has its own budget');
  const keys = Object.keys(store.dump()).filter((k) => /^rl:login:[0-9a-f]{16}$/.test(k));
  assert.equal(keys.length, 2, 'two clients, two counters');
});

test('a successful login deletes the per-IP counter but not the global one', async () => {
  const hash = ipHash('203.0.113.7', SECRET);
  for (let i = 0; i < 3; i++) await doLogin('bad');
  assert.equal(Number(await store.get(`rl:login:${hash}`)), 3);
  assert.equal((await doLogin(PASSWORD)).statusCode, 204);
  assert.equal(await store.get(`rl:login:${hash}`), null);
  assert.equal(Number(await store.get('rl:login:all')), 4, 'global attempts stay counted');
});

test('logout revokes sessions: a token copied before logout is rejected after it', async () => {
  const token = tokenOf(await doLogin(PASSWORD));
  const cookies = { aa_admin: token };
  assert.equal(epochOf(token), 0);
  assert.equal((await invoke(session, { cookies })).statusCode, 200);
  assert.equal((await invoke(adminContent, { method: 'GET', cookies })).statusCode, 200);

  const out = await invoke(logout, { method: 'POST', headers: ADMIN_HEADERS, cookies });
  assert.equal(out.statusCode, 204);
  assert.match(cookieOf(out), /^aa_admin=; Path=\/; Max-Age=0; HttpOnly; SameSite=Strict/);
  assert.equal(Number(await store.get(EPOCH_KEY)), 1);

  // the copy an attacker took before the logout
  assert.equal((await invoke(session, { cookies })).statusCode, 401);
  assert.equal((await invoke(adminContent, { method: 'GET', cookies })).statusCode, 401);
  assert.equal((await invoke(adminMessages, { method: 'DELETE', url: '/api/admin/messages?id=x', headers: ADMIN_HEADERS, cookies })).statusCode, 401);
  assert.equal((await invoke(logout, { method: 'POST', headers: ADMIN_HEADERS, cookies })).statusCode, 204);
  assert.equal(Number(await store.get(EPOCH_KEY)), 1, 'a dead token cannot bump the epoch again');

  const fresh = tokenOf(await doLogin(PASSWORD));
  assert.equal(epochOf(fresh), 1, 'login signs with the current epoch');
  assert.equal((await invoke(session, { cookies: { aa_admin: fresh } })).statusCode, 200);
  assert.equal((await invoke(session, { cookies })).statusCode, 401, 'the old token stays dead');
});

test('logout without a valid session does not touch the epoch', async () => {
  for (const cookies of [undefined, { aa_admin: 'junk' }, { aa_admin: signSession(SECRET, { now: 1 }) }, { aa_admin: signSession(SECRET, { epoch: 9 }) }]) {
    const out = await invoke(logout, { method: 'POST', headers: ADMIN_HEADERS, cookies });
    assert.equal(out.statusCode, 204);
    assert.match(cookieOf(out), /Max-Age=0/, 'the cookie is cleared anyway');
  }
  assert.equal(await store.get(EPOCH_KEY), null);
});

test('requireAdmin reads the epoch from the store and refuses stale tokens', async () => {
  const env = { SESSION_SECRET: SECRET, ADMIN_PASSWORD: PASSWORD };
  const old = signSession(SECRET);
  assert.equal(await requireAdmin(mockReq({ cookies: { aa_admin: old } }), mockRes(), env), true);
  await store.incr(EPOCH_KEY);
  const stale = mockRes();
  assert.equal(await requireAdmin(mockReq({ cookies: { aa_admin: old } }), stale, env), false);
  assert.equal(stale.statusCode, 401);
  assert.equal(await requireAdmin(mockReq({ cookies: { aa_admin: signSession(SECRET, { epoch: 1 }) } }), mockRes(), env), true);
});

test('when the store cannot be read the admin fails closed with 503', async () => {
  const env = { SESSION_SECRET: SECRET, ADMIN_PASSWORD: PASSWORD };
  const broken = { get: () => Promise.reject(new Error('down')) };
  const res = mockRes();
  assert.equal(await requireAdmin(mockReq({ cookies: { aa_admin: signSession(SECRET) } }), res, env, broken), false);
  assert.equal(res.statusCode, 503);
  assert.equal(res.json().error, 'store_unavailable');
});
