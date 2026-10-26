import './helpers/test-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADMIN_ROUTES, AUTH_ROUTES, ROUTE_TABLE, resolveApi } from '../lib/routes.mjs';
import { invoke, mockReq, mockRes } from './helpers/mock-http.mjs';
import auth from '../api/auth.mjs';
import admin from '../api/admin.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const vercel = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
const THEMES = readdirSync(join(ROOT, 'themes'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

/** Every script file under api/ (Vercel makes each one a serverless function). */
function apiEntries(dir = join(ROOT, 'api'), prefix = 'api') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? apiEntries(join(dir, d.name), `${prefix}/${d.name}`) : /\.(?:mjs|js|ts|cjs)$/.test(d.name) ? [`${prefix}/${d.name}`] : [],
  );
}

/**
 * What Vercel does with `routes` for a pathname: walk them in order, stop at the first one with a `dest`
 * (anchored regex, $1 substitution), collect the headers of `continue` routes, and on `handle: filesystem`
 * fall back to the file system, where /api/<name> is the function api/<name>.mjs.
 */
function simulate(pathname) {
  const headers = {};
  for (const route of vercel.routes) {
    if (route.handle) {
      if (route.handle === 'filesystem') break;
      continue;
    }
    const m = new RegExp(`^${route.src}$`).exec(pathname);
    if (!m) continue;
    if (route.headers) Object.assign(headers, route.headers);
    if (!route.dest) {
      assert.ok(route.continue, `route ${route.src} neither continues nor has a dest`);
      continue;
    }
    const dest = new URL(route.dest.replace(/\$(\d+)/g, (_, n) => m[Number(n)] ?? ''), 'http://x');
    return { fn: { entry: dest.pathname.slice(1), query: Object.fromEntries(dest.searchParams) }, headers };
  }
  const file = pathname.startsWith('/api/') ? `${pathname.slice(1)}.mjs` : '';
  return { fn: file && existsSync(join(ROOT, file)) ? { entry: file, query: {} } : null, headers };
}

test('vercel.json is valid JSON and uses only routes, functions and regions (no keys that cannot be combined with routes)', () => {
  assert.deepEqual(Object.keys(vercel).sort(), ['functions', 'regions', 'routes']);
  assert.deepEqual(vercel.regions, ['fra1'], 'one function region, Frankfurt (closest to the Middle East audience)');
  for (const key of ['rewrites', 'redirects', 'headers', 'cleanUrls', 'trailingSlash']) assert.ok(!(key in vercel), key);
  assert.ok(Array.isArray(vercel.routes));
  assert.deepEqual(vercel.routes.filter((r) => r.handle), [{ handle: 'filesystem' }]);
  assert.deepEqual(vercel.routes[vercel.routes.length - 1], { handle: 'filesystem' }, 'the filesystem handle comes last');
  for (const r of vercel.routes.slice(0, -1)) assert.ok(r.dest || r.continue, `${r.src} must have a dest or continue`);
});

test('at most 8 api entry files, and exactly the six functions (Hobby allows 12 per deployment)', () => {
  const entries = apiEntries();
  assert.ok(entries.length <= 8, `${entries.length} functions: ${entries.join(', ')}`);
  assert.deepEqual(entries.sort(), ['api/admin.mjs', 'api/auth.mjs', 'api/content.mjs', 'api/hit.mjs', 'api/message.mjs', 'api/page.mjs']);
});

test('functions config: page.mjs ships the theme pages, every pattern matches an entry, maxDuration 10', () => {
  const fns = vercel.functions;
  assert.equal(fns['api/page.mjs'].maxDuration, 10);
  assert.match(fns['api/page.mjs'].includeFiles, /^themes\/\*\*/, 'a plain glob (no braces) that covers themes/<id>/index.html');
  assert.ok(!fns['api/page.mjs'].includeFiles.includes('{'));
  const toRe = (glob) => {
    const body = glob
      .split('**')
      .map((part) => part.split('*').map((lit) => lit.replace(/[.+^$()|[\]\\]/g, '\\$&')).join('[^/]*'))
      .join('.*');
    return new RegExp(`^${body}$`);
  };
  const entries = apiEntries();
  for (const [pattern, cfg] of Object.entries(fns)) {
    assert.ok(entries.some((e) => toRe(pattern).test(e)), `${pattern} matches a function`);
    assert.equal(cfg.maxDuration, 10);
  }
  for (const e of entries) assert.ok(Object.keys(fns).some((p) => toRe(p).test(e)), `${e} is covered by a pattern`);
  assert.ok(toRe(fns['api/page.mjs'].includeFiles).test('themes/ledger/index.html'));
  assert.equal(THEMES.length, 9);
  for (const id of THEMES) assert.ok(existsSync(join(ROOT, 'themes', id, 'index.html')), id);
});

test('ROUTE_TABLE: shape and the examples from the contract', () => {
  assert.deepEqual(resolveApi('/api/login'), { entry: 'api/auth.mjs', query: { r: 'login' } });
  assert.deepEqual(resolveApi('/api/admin/stats'), { entry: 'api/admin.mjs', query: { r: 'stats' } });
  assert.deepEqual(resolveApi('/api/admin/diagnostics'), { entry: 'api/admin.mjs', query: { r: 'diagnostics' } });
  assert.ok(ADMIN_ROUTES.includes('diagnostics'));
  assert.deepEqual(resolveApi('/'),{ entry: 'api/page.mjs', query: {} });
  assert.deepEqual(resolveApi('/api/hit'), { entry: 'api/hit.mjs', query: {} });
  assert.deepEqual(resolveApi('/themes/ledger/'), { entry: 'api/page.mjs', query: { theme: 'ledger' } });
  assert.equal(ROUTE_TABLE.length, 4 + AUTH_ROUTES.length + ADMIN_ROUTES.length);
  assert.equal(new Set(ROUTE_TABLE.map((r) => r.path)).size, ROUTE_TABLE.length, 'no duplicate paths');
  const none = ['/api/nope', '/api/admin/nope', '/api/admin', '/api/auth', '/api/admin/', '/api/login/', '/api/login.mjs', '/themes/ledger/style.css', '/themes/', '/themes/Ledger/', '/themes/led-ger/', '/index.html', '/admin/', '', undefined, null];
  for (const path of none) assert.equal(resolveApi(path), null, String(path));
  const out = resolveApi('/api/login');
  out.query.r = 'changed';
  assert.equal(resolveApi('/api/login').query.r, 'login', 'results are copies');
});

test('vercel.json routes give the same function and query as resolveApi for every ROUTE_TABLE path', () => {
  for (const row of ROUTE_TABLE) {
    const sim = simulate(row.path).fn;
    assert.deepEqual(sim, { entry: row.entry, query: { ...row.query } }, row.path);
    assert.deepEqual(sim, resolveApi(row.path), row.path);
    assert.ok(existsSync(join(ROOT, row.entry)), `${row.entry} exists`);
  }
});

test('vercel.json routes and resolveApi agree on the theme paths and on paths that are not functions', () => {
  for (const id of THEMES) {
    for (const path of [`/themes/${id}`, `/themes/${id}/`, `/themes/${id}/index.html`]) {
      assert.deepEqual(simulate(path).fn, { entry: 'api/page.mjs', query: { theme: id } }, path);
      assert.deepEqual(simulate(path).fn, resolveApi(path), path);
    }
    for (const path of [`/themes/${id}/style.css`, `/themes/${id}/app.js`]) {
      assert.equal(simulate(path).fn, null, path);
      assert.equal(resolveApi(path), null, path);
    }
  }
  const statics = ['/api/nope', '/api/admin/nope', '/api/admin/', '/api/login/', '/admin/', '/admin/index.html', '/index.html', '/privacy.html', '/shared/shell.js', '/lib/schema.mjs', '/assets/images/favicon.svg'];
  for (const path of statics) {
    assert.equal(simulate(path).fn, null, path);
    assert.equal(resolveApi(path), null, path);
  }
});

test('security headers: every path gets the base set, the site CSP covers everything except /admin, /admin gets its own', () => {
  const SITE_CSP = "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'";
  for (const path of ['/', '/api/login', '/themes/ledger/', '/privacy.html', '/adm', '/shared/shell.js']) {
    const h = simulate(path).headers;
    assert.equal(h['Content-Security-Policy'], SITE_CSP, path);
    assert.equal(h['X-Content-Type-Options'], 'nosniff', path);
    assert.equal(h['X-Frame-Options'], 'SAMEORIGIN', path);
  }
  for (const path of ['/admin', '/admin/', '/admin/index.html', '/admin/js/app.js']) {
    const h = simulate(path).headers;
    assert.match(h['Content-Security-Policy'], /^default-src 'self'; script-src 'self'/, path);
    assert.ok(!h['Content-Security-Policy'].includes("base-uri 'self'"), `${path} keeps the stricter admin CSP`);
    assert.equal(h['X-Robots-Tag'], 'noindex, nofollow', path);
    assert.equal(h['X-Content-Type-Options'], 'nosniff', path);
  }
  for (const path of ['/api/admin/stats', '/api/admin/diagnostics', '/api/session']) assert.equal(simulate(path).headers['X-Robots-Tag'], 'noindex, nofollow', path);
  assert.ok(!('X-Robots-Tag' in simulate('/').headers));
});

test('api/auth.mjs and api/admin.mjs dispatch every ROUTE_TABLE name to a handler (never the 404)', async () => {
  for (const row of ROUTE_TABLE.filter((r) => r.entry === 'api/auth.mjs' || r.entry === 'api/admin.mjs')) {
    const fn = row.entry === 'api/auth.mjs' ? auth : admin;
    const res = await invoke(fn, { method: 'TRACE', url: `${row.path}?r=${row.query.r}` });
    assert.ok([401, 405].includes(res.statusCode), `${row.path} answered ${res.statusCode}`);
    assert.notEqual(res.json().error, 'not_found', row.path);
  }
});

test('the dispatchers answer 404 { error: "not_found" } for an unknown, missing or ambiguous r', async () => {
  const cases = [
    [auth, '/api/auth.mjs'],
    [auth, '/api/auth.mjs?r='],
    [auth, '/api/auth.mjs?r=nope'],
    [auth, '/api/auth.mjs?r=content'],
    [auth, '/api/auth.mjs?r=constructor'],
    [auth, '/api/auth.mjs?r=__proto__'],
    [auth, '/api/auth.mjs?r=login&r=session'],
    [admin, '/api/admin.mjs'],
    [admin, '/api/admin.mjs?r=login'],
    [admin, '/api/admin.mjs?r=admin-content'],
    [admin, '/api/admin.mjs?r=stats&r=purge'],
    [admin, '/api/admin/stats?r=purge&r=stats'],
  ];
  for (const [fn, url] of cases) {
    const res = await invoke(fn, { method: 'GET', url });
    assert.equal(res.statusCode, 404, url);
    assert.equal(res.json().error, 'not_found', url);
    assert.equal(res.getHeader('content-type'), 'application/json; charset=utf-8');
  }
});

test('the dispatchers fall back to req.query.r and to the last path segment when the platform drops the added query', async () => {
  const req = mockReq({ method: 'TRACE', url: '/api/auth.mjs' });
  req.query = { r: 'logout' };
  const res = mockRes();
  await auth(req, res);
  assert.equal(res.statusCode, 405, 'the logout handler answered, not the 404');
  assert.equal((await invoke(auth, { method: 'GET', url: '/api/session' })).statusCode, 401);
  assert.equal((await invoke(admin, { method: 'GET', url: '/api/admin/stats' })).statusCode, 401);
  assert.equal((await invoke(admin, { method: 'POST', url: '/api/admin/diagnostics' })).statusCode, 401, 'the last path segment names diagnostics');
  assert.equal((await invoke(admin, { method: 'GET', url: '/api/admin.mjs?r=diagnostics' })).statusCode, 405);
});

test('.vercelignore keeps secrets and non-runtime folders out of the deployment, and nothing the site needs', () => {
  const lines = readFileSync(join(ROOT, '.vercelignore'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.replace(/^\//, '').replace(/\/$/, ''));
  for (const want of ['.dev-data', '.claude', '.superpowers', 'docs', 'tests', 'scripts', 'node_modules', '*.log', '.env*']) {
    assert.ok(lines.includes(want), `${want} is listed`);
  }
  for (const needed of ['lib', 'api', 'themes', 'shared', 'admin', 'assets', 'privacy.html', 'index.html', 'package.json', 'vercel.json']) {
    assert.ok(!lines.includes(needed), `${needed} must still be uploaded`);
    assert.ok(existsSync(join(ROOT, needed)), `${needed} exists`);
  }
  const git = readFileSync(join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/);
  for (const want of ['.dev-data/', '.env', '.env.*']) assert.ok(git.includes(want), `.gitignore lists ${want}`);
});
