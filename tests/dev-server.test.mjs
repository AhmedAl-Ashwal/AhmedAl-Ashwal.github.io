import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOCKED_PREFIXES, isAllowedHost, isBlockedPath, resolveStatic, startDevServer } from '../scripts/dev-server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('isAllowedHost accepts only localhost, 127.0.0.1 and [::1], with or without a port', () => {
  for (const ok of ['localhost', 'localhost:8787', 'LOCALHOST:80', '127.0.0.1', '127.0.0.1:3000', '[::1]', '[::1]:8787']) {
    assert.equal(isAllowedHost(ok), true, ok);
  }
  const bad = [undefined, null, '', ' ', 'evil.test', 'evil.test:8787', 'localhost.evil.test', 'evil.test/localhost', 'localhost@evil.test', 'localhost:', 'localhost:99999', 'localhost:80:80',
    '127.0.0.2', '127.0.0.1.evil.test', '0.0.0.0', '0.0.0.0:8787', '::1', '[::2]', '[::1]x', 'localhost.', 'xlocalhost', 'localhost, evil.test', 'localhost\r\nX: y', '192.168.1.5:8787', 'ahmed-alashwal.vercel.app'];
  for (const host of bad) assert.equal(isAllowedHost(host), false, String(host));
});

test('isBlockedPath blocks every listed prefix, case-insensitively and with either separator', () => {
  assert.deepEqual([...BLOCKED_PREFIXES], ['.dev-data', '.git', 'node_modules', '.claude', '.superpowers', 'docs/superpowers', 'tests', 'scripts', '.env*']);
  for (const p of ['.dev-data', '.dev-data/store.json', '.git/config', '.git', 'node_modules/x/y.js', '.claude/settings.json', '.superpowers/plan.md', 'docs/superpowers', 'docs/superpowers/spec.md',
    'tests/x.test.mjs', 'scripts/dev-server.mjs', '.env', '.env.local', '.env.production', 'TESTS/x', 'Docs/SuperPowers/x', 'scripts\\dev-server.mjs', '/tests/x', ['Scripts', 'x']]) {
    assert.equal(isBlockedPath(p), true, String(p));
  }
  for (const p of ['', 'index.html', 'lib/schema.mjs', 'docs', 'docs/ARCHITECTURE.md', 'docs/CHANGELOG.md', 'testsuite/x', 'scripts-extra/x', 'admin/tests/x', 'themes/ledger/index.html', 'environment.js', 'shared/shell.js']) {
    assert.equal(isBlockedPath(p), false, p);
  }
});

test('resolveStatic rejects traversal and the Windows path tricks before touching the disk', () => {
  const rejected = [
    '/..', '/../package.json', '/a/../../package.json', '/%2e%2e/package.json', '/%2E%2E%2Fpackage.json', '/..%2fpackage.json', '/..%5cpackage.json', '/themes/..%5c..%5cpackage.json',
    '/%2e', '/./index.html', '/.hidden',
    '/DEV-DA~1', '/DEV-DA~1/secret', '/dev-da~1/store.json', '/PROGRA~1/x', '/themes/LEDGER~1/index.html',
    '/index.html::$DATA', '/index.html:stream', '/index.html::$DATA/', '/tests::$INDEX_ALLOCATION/ua.test.mjs', '/C:/Windows/win.ini', '/c:\\windows\\win.ini',
    '/a\\b', '/..\\package.json', '/themes\\ledger\\index.html', '/%5c', '/%5Cwindows',
    '/index.html%00', '/%00', '/index.html%00.png', '/\0',
    '/%zz', '/%e0%a4%a', '/index.html.', '/index.html ', '/lib./schema.mjs', '/tests./ua.test.mjs',
  ];
  for (const p of rejected) assert.equal(resolveStatic(ROOT, p), null, p);
});

test('resolveStatic blocks the secrets-bearing prefixes whatever the case', () => {
  const blocked = [
    '/.dev-data', '/.dev-data/', '/.dev-data/secret', '/.DEV-DATA/secret', '/.git/config', '/.git', '/.gitignore', '/node_modules', '/node_modules/x/index.js', '/NODE_MODULES/x',
    '/.claude/settings.json', '/.superpowers/x', '/docs/superpowers', '/docs/superpowers/spec.md', '/Docs/Superpowers/spec.md', '/tests', '/tests/', '/tests/ua.test.mjs', '/TESTS/ua.test.mjs',
    '/scripts', '/scripts/dev-server.mjs', '/Scripts/dev-server.mjs', '/.env', '/.env.local', '/.envrc', '/%2eenv', '/%74ests/ua.test.mjs', '/scripts%2fdev-server.mjs',
  ];
  for (const p of blocked) assert.equal(resolveStatic(ROOT, p), null, p);
});

test('resolveStatic keeps serving what the site and the admin need', () => {
  const real = (rel) => realpathSync.native(join(ROOT, rel));
  assert.equal(resolveStatic(ROOT, '/'), realpathSync.native(ROOT));
  for (const [url, rel] of [
    ['/index.html', 'index.html'], ['/privacy.html', 'privacy.html'], ['/admin/', 'admin'], ['/admin/index.html', 'admin/index.html'], ['/lib/schema.mjs', 'lib/schema.mjs'],
    ['/lib/default-content.mjs', 'lib/default-content.mjs'], ['/themes/ledger/', 'themes/ledger'], ['/themes/ledger/style.css', 'themes/ledger/style.css'], ['/shared/shell.js', 'shared/shell.js'],
    ['/assets/images/favicon.svg', 'assets/images/favicon.svg'], ['/docs/ARCHITECTURE.md', 'docs/ARCHITECTURE.md'], ['/api/', 'api'], ['/%6cib/schema.mjs', 'lib/schema.mjs'],
  ]) {
    assert.equal(resolveStatic(ROOT, url), real(rel), url);
  }
  assert.equal(resolveStatic(ROOT, '/does/not/exist.txt'), join(ROOT, 'does', 'not', 'exist.txt'), 'a missing file comes back lexically so the caller answers 404');
});

test('resolveStatic follows links to their real path and refuses links that leave the root or enter a blocked folder', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'aa-dev-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const root = join(base, 'site');
  const outside = join(base, 'outside');
  for (const dir of [root, join(root, 'ok'), join(root, 'tests'), join(root, 'docs', 'superpowers'), outside]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(root, 'ok', 'a.txt'), 'a');
  writeFileSync(join(root, 'tests', 'x.txt'), 'x');
  writeFileSync(join(root, 'docs', 'superpowers', 'plan.md'), 'p');
  writeFileSync(join(outside, 's.txt'), 'secret');
  try {
    symlinkSync(outside, join(root, 'escape'), 'junction');
    symlinkSync(join(root, 'tests'), join(root, 'alias'), 'junction');
    symlinkSync(join(root, 'docs', 'superpowers'), join(root, 'plans'), 'junction');
    symlinkSync(join(root, 'ok'), join(root, 'fine'), 'junction');
  } catch (err) {
    t.skip(`cannot create links here: ${err.code}`);
    return;
  }
  assert.equal(resolveStatic(root, '/escape/s.txt'), null, 'a link out of the root');
  assert.equal(resolveStatic(root, '/escape'), null);
  assert.equal(resolveStatic(root, '/alias/x.txt'), null, 'a link into tests/');
  assert.equal(resolveStatic(root, '/plans/plan.md'), null, 'a link into docs/superpowers/');
  assert.equal(resolveStatic(root, '/ok/a.txt'), realpathSync.native(join(root, 'ok', 'a.txt')));
  assert.equal(resolveStatic(root, '/fine/a.txt'), realpathSync.native(join(root, 'ok', 'a.txt')), 'a link inside the root is followed to its real path');
});

/** One raw request: node sets Host itself unless `host` is given, and the path is sent as written. */
function request(port, path, { host, method = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: host === undefined ? {} : { Host: host }, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

let server;
let port;
let dataDir;
before(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'aa-dev-data-'));
  for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'VERCEL']) delete process.env[k];
  process.env.DEV_DATA_DIR = dataDir; // set before the first API request imports lib/store.mjs
  server = startDevServer({ port: 0, host: '127.0.0.1', log: () => {} });
  await once(server, 'listening');
  port = server.address().port;
});
after(() => {
  server.closeAllConnections();
  server.close();
  rmSync(dataDir, { recursive: true, force: true });
});

test('dev server: Host header allow-list answers 421 for anything but localhost', async () => {
  for (const host of ['evil.test', 'evil.test:8787', 'localhost.evil.test', '10.0.0.5:8787', '0.0.0.0', 'attacker.example']) {
    for (const path of ['/', '/api/session', '/admin/', '/lib/schema.mjs']) {
      assert.equal((await request(port, path, { host })).status, 421, `${host} ${path}`);
    }
  }
  for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`, 'LOCALHOST', undefined]) {
    assert.equal((await request(port, '/index.html', { host })).status, 200, String(host));
  }
});

test('dev server: traversal and blocked paths answer 404, everything the site needs still works', async () => {
  for (const path of ['/..%5cpackage.json', '/%2e%2e%5cpackage.json', '/themes/..%5c..%5cpackage.json', '/DEV-DA~1/secret', '/index.html::$DATA', '/..\\package.json', '/index.html%00.png',
    '/.dev-data/secret', '/.dev-data/store.json', '/.git/config', '/node_modules/', '/.claude/settings.json', '/.superpowers/x', '/docs/superpowers/', '/tests/ua.test.mjs', '/TESTS/ua.test.mjs',
    '/scripts/dev-server.mjs', '/.env', '/.env.local', '/%2eenv']) {
    const res = await request(port, path);
    assert.equal(res.status, 404, path);
    assert.ok(!res.body.includes('SESSION_SECRET') && !res.body.includes('import '), `${path} leaked nothing`);
  }
  const index = await request(port, '/index.html');
  assert.equal(index.status, 200);
  assert.match(index.headers['content-type'], /text\/html/);
  assert.equal(index.headers['x-content-type-options'], 'nosniff');
  for (const [path, type] of [['/lib/schema.mjs', /javascript/], ['/lib/default-content.mjs', /javascript/], ['/admin/', /html/], ['/admin/index.html', /html/], ['/shared/shell.js', /javascript/], ['/themes/ledger/style.css', /css/], ['/assets/images/favicon.svg', /svg/], ['/docs/ARCHITECTURE.md', /./]]) {
    const res = await request(port, path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers['content-type'], type, path);
  }
  assert.equal((await request(port, '/admin')).status, 301);
  assert.equal((await request(port, '/index.html', { method: 'POST' })).status, 405);
  assert.equal((await request(port, '/missing.txt')).status, 404);
});

test('dev server: URLs reach the same functions as on Vercel (lib/routes.mjs)', async () => {
  const page = await request(port, '/');
  assert.equal(page.status, 200);
  assert.match(page.body, /<meta name="aa-theme" content="[a-z]+">/);
  const themed = await request(port, '/themes/ledger/');
  assert.equal(themed.status, 200);
  assert.match(themed.body, /<meta name="aa-theme" content="ledger">/);
  assert.match(themed.headers['set-cookie'][0], /^aa_theme=ledger/);
  assert.match((await request(port, '/themes/aurora/index.html')).body, /<meta name="aa-theme" content="aurora">/);
  const content = await request(port, '/api/content');
  assert.equal(JSON.parse(content.body).error, 'empty', 'api/content.mjs answered: nothing is published in a fresh store');

  // auth and admin endpoints answer from the dispatchers: JSON, never the 404 of an unknown route
  for (const path of ['/api/session', '/api/admin/stats', '/api/admin/content', '/api/admin/visitors', '/api/admin/versions', '/api/admin/messages', '/api/admin/export']) {
    const res = await request(port, path);
    assert.ok([401, 503].includes(res.status), `${path} -> ${res.status}`);
    assert.match(res.headers['content-type'], /application\/json/, path);
    assert.notEqual(JSON.parse(res.body).error, 'not_found', path);
  }
  assert.equal((await request(port, '/api/login')).status, 405, 'GET on the login handler');

  // names the table does not know, and the dispatcher entries themselves, are 404 JSON
  for (const path of ['/api/nope', '/api/admin/nope', '/api/admin', '/api/auth', '/api/auth.mjs', '/api/admin.mjs?r=stats', '/api/admin/', '/api/login/']) {
    const res = await request(port, path);
    assert.equal(res.status, 404, path);
    assert.equal(JSON.parse(res.body).error, 'not_found', path);
  }
});
