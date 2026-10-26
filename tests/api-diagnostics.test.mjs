import { ADMIN_HEADERS, SECRET } from './helpers/test-env.mjs';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { signSession } from '../lib/auth.mjs';
import { store } from '../lib/store.mjs';
import admin from '../api/admin.mjs';
import diagnostics from '../lib/handlers/admin-diagnostics.mjs';
import { invoke } from './helpers/mock-http.mjs';

beforeEach(() => store.clear());

const URL_PATH = '/api/admin/diagnostics';
const cookies = (secret = SECRET) => ({ aa_admin: signSession(secret) });
const run = (extra = {}) => invoke(diagnostics, { method: 'POST', url: URL_PATH, cookies: cookies(), headers: ADMIN_HEADERS, body: {}, ...extra });

/** Set env vars for the duration of `fn` and put the old values back. */
async function withEnv(vars, fn) {
  const old = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(old)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test('401 without a session, and the dispatcher routes ?r=diagnostics to it', async () => {
  const res = await invoke(diagnostics, { method: 'POST', url: URL_PATH, headers: ADMIN_HEADERS, body: {} });
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, 'unauthorized');
  const viaAdmin = await invoke(admin, { method: 'POST', url: '/api/admin.mjs?r=diagnostics', headers: ADMIN_HEADERS });
  assert.equal(viaAdmin.statusCode, 401);
  assert.notEqual(viaAdmin.json().error, 'not_found');
  const bad = await invoke(diagnostics, { method: 'POST', url: URL_PATH, cookies: { aa_admin: 'x.y' }, headers: ADMIN_HEADERS, body: {} });
  assert.equal(bad.statusCode, 401);
  assert.deepEqual(Object.keys(store.dump()).filter((k) => k.startsWith('diag:')), []);
});

test('405 on GET (and the other methods), with Allow: POST', async () => {
  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
    const res = await invoke(diagnostics, { method, url: URL_PATH, cookies: cookies(), headers: ADMIN_HEADERS });
    assert.equal(res.statusCode, 405, method);
    assert.equal(res.getHeader('allow'), 'POST');
    assert.equal(res.json().error, 'method_not_allowed');
  }
});

test('a POST without the X-Admin header is refused (403) and runs nothing', async () => {
  const res = await run({ headers: {} });
  assert.equal(res.statusCode, 403);
  assert.equal(await store.get('rl:diagnostics'), null);
});

test('200 on the memory store: store kind, ok, one check per method, env booleans and an ISO time', async () => {
  const res = await run();
  assert.equal(res.statusCode, 200);
  assert.match(res.getHeader('cache-control'), /no-store/);
  const out = res.json();
  assert.deepEqual(Object.keys(out).sort(), ['checks', 'env', 'ok', 'store', 'time']);
  assert.equal(out.store, 'memory');
  assert.equal(out.ok, true);
  assert.ok(out.checks.length >= 26);
  for (const c of out.checks) {
    assert.equal(c.ok, true, c.name);
    assert.ok(Number.isInteger(c.ms) && c.ms >= 0, c.name);
  }
  assert.ok(out.checks.some((c) => c.name === 'pipeline'));
  assert.equal(out.checks.at(-1).name, 'cleanup');
  assert.deepEqual(Object.keys(out.env).sort(), ['adminPasswordLongEnough', 'adminPasswordSet', 'production', 'redisConfigured', 'sessionSecretLongEnough', 'sessionSecretSet']);
  for (const v of Object.values(out.env)) assert.equal(typeof v, 'boolean');
  assert.deepEqual(out.env, { redisConfigured: false, adminPasswordSet: true, adminPasswordLongEnough: true, sessionSecretSet: true, sessionSecretLongEnough: true, production: false });
  assert.equal(new Date(out.time).toISOString(), out.time);
  assert.ok(Math.abs(Date.now() - Date.parse(out.time)) < 60000);
  assert.deepEqual(Object.keys(store.dump()).filter((k) => k.startsWith('diag:')), [], 'the throw-away keys are gone');
});

test('env flags follow the variables: short values, the Upstash pairs and production', async () => {
  await withEnv({ ADMIN_PASSWORD: 'short', SESSION_SECRET: SECRET, KV_REST_API_URL: 'https://x.example', KV_REST_API_TOKEN: 'tok-0123456789' }, async () => {
    const env = (await run()).json().env;
    assert.equal(env.redisConfigured, true);
    assert.equal(env.adminPasswordSet, true);
    assert.equal(env.adminPasswordLongEnough, false);
    assert.equal(env.sessionSecretLongEnough, true);
  });
  // adminConfigured needs a long password outside dev, so use a 16-char secret and a 12-char password on "Vercel"
  await withEnv({ ADMIN_PASSWORD: '123456789012', UPSTASH_REDIS_REST_URL: 'https://y.example', UPSTASH_REDIS_REST_TOKEN: 'tok-9876543210', VERCEL: '1', VERCEL_ENV: 'production' }, async () => {
    const env = (await run()).json().env;
    assert.equal(env.redisConfigured, true);
    assert.equal(env.adminPasswordLongEnough, true);
    assert.equal(env.production, true);
  });
  await withEnv({ ADMIN_PASSWORD: '123456789012', VERCEL: '1', VERCEL_ENV: 'preview', NODE_ENV: 'production' }, async () => {
    assert.equal((await run()).json().env.production, false, 'a preview deployment is not production');
  });
  await withEnv({ KV_REST_API_URL: 'https://x.example' }, async () => {
    assert.equal((await run()).json().env.redisConfigured, false, 'half a pair is not configured');
  });
});

test('no secret value appears anywhere in the response, even when a store error echoes it', async () => {
  const fake = {
    ADMIN_PASSWORD: 'fake-admin-pass-9f3a1c',
    SESSION_SECRET: 'fake-session-secret-77aa-b12c-9d3',
    KV_REST_API_URL: 'https://fake-leak-check.example.test',
    KV_REST_API_TOKEN: 'fake-kv-token-5e5e5e',
    UPSTASH_REDIS_REST_TOKEN: 'fake-upstash-token-31415',
  };
  const realSrem = store.srem;
  await withEnv(fake, async () => {
    store.srem = async () => {
      throw new Error(`boom ${fake.ADMIN_PASSWORD} ${fake.KV_REST_API_TOKEN} ${fake.SESSION_SECRET} at ${fake.KV_REST_API_URL}/pipeline`);
    };
    try {
      const res = await invoke(diagnostics, { method: 'POST', url: URL_PATH, cookies: cookies(fake.SESSION_SECRET), headers: ADMIN_HEADERS, body: {} });
      assert.equal(res.statusCode, 200);
      const out = res.json();
      assert.equal(out.ok, false);
      assert.equal(out.checks.find((c) => c.name === 'srem').ok, false);
      for (const value of Object.values(fake)) {
        assert.ok(!res.body.includes(value), `the response leaks ${value.slice(0, 8)}...`);
      }
      assert.ok(!res.body.includes('fake-leak-check'));
      assert.ok(!/https?:\/\//.test(res.body));
    } finally {
      store.srem = realSrem;
    }
  });
});

test('rate limit: 6 runs per 10 minutes, then 429 with Retry-After; a blocked call runs nothing', async () => {
  for (let i = 1; i <= 6; i++) assert.equal((await run()).statusCode, 200, `run ${i}`);
  const blocked = await run();
  assert.equal(blocked.statusCode, 429);
  const body = blocked.json();
  assert.equal(body.error, 'rate_limited');
  assert.ok(Number.isInteger(body.retryAfter) && body.retryAfter > 0 && body.retryAfter <= 600);
  assert.equal(blocked.getHeader('retry-after'), String(body.retryAfter));
  assert.ok(!('checks' in body));
  const counter = Object.keys(store.dump()).filter((k) => k.startsWith('rl:diagnostics'));
  assert.ok(counter.length >= 1, 'the counter lives in the store');
});

test('calls without a session do not use up the rate limit', async () => {
  for (let i = 0; i < 10; i++) await invoke(diagnostics, { method: 'POST', url: URL_PATH, headers: ADMIN_HEADERS, body: {} });
  assert.equal((await run()).statusCode, 200, 'the admin still has the full budget');
});
