import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { HttpError, clientIp, geo, getCookie, handle, ipHash, ipKey, ipSalt, isHttps, json, parseUa, readJson, sameOrigin, setCookie } from '../lib/http.mjs';
import { mockReq, mockRes, setCookies } from './helpers/mock-http.mjs';

test('readJson reads the stream, a Vercel pre-parsed object, a string and an empty body', async () => {
  assert.deepEqual(await readJson(mockReq({ method: 'POST', body: { a: 1 } })), { a: 1 });
  assert.deepEqual(await readJson(mockReq({ method: 'POST', body: { a: 2 }, preparsed: true })), { a: 2 });
  assert.deepEqual(await readJson(mockReq({ method: 'POST', body: '{"a":3}', preparsed: true })), { a: 3 });
  assert.deepEqual(await readJson(mockReq({ method: 'POST', body: '{"a":4}', headers: { 'content-type': 'text/plain' } })), { a: 4 });
  assert.deepEqual(await readJson(mockReq({ method: 'POST' })), {});
});

test('readJson rejects bad JSON with 400 and oversize bodies with 413', async () => {
  await assert.rejects(() => readJson(mockReq({ method: 'POST', body: '{nope' })), (e) => e instanceof HttpError && e.status === 400 && e.code === 'bad_json');
  await assert.rejects(() => readJson(mockReq({ method: 'POST', body: 'x'.repeat(70000) })), (e) => e.status === 413);
  await assert.rejects(() => readJson(mockReq({ method: 'POST', body: { s: 'x'.repeat(2000) }, preparsed: true }), { maxBytes: 1000 }), (e) => e.status === 413);
  // no content-length header: the stream itself is capped
  const req = mockReq({ method: 'POST', body: 'y'.repeat(5000) });
  delete req.headers['content-length'];
  await assert.rejects(() => readJson(req, { maxBytes: 1000 }), (e) => e.status === 413);
  assert.deepEqual(await readJson(mockReq({ method: 'POST', body: { ok: true } }), { maxBytes: 100 }), { ok: true });
  // a Vercel body getter that throws on invalid JSON becomes a 400
  const bad = mockReq({ method: 'POST' });
  Object.defineProperty(bad, 'body', { get() { throw new Error('Invalid JSON'); } });
  await assert.rejects(() => readJson(bad), (e) => e.status === 400);
});

test('cookies: getCookie decodes, setCookie appends and writes attributes', () => {
  const req = mockReq({ headers: { cookie: 'a=1; aa_theme=neon; enc=%D8%A3' } });
  assert.equal(getCookie(req, 'aa_theme'), 'neon');
  assert.equal(getCookie(req, 'enc'), 'أ');
  assert.equal(getCookie(req, 'missing'), null);
  assert.equal(getCookie(mockReq(), 'a'), null);

  const res = mockRes();
  setCookie(res, 'one', 'v 1', { maxAge: 60, httpOnly: true, sameSite: 'Strict', secure: true });
  setCookie(res, 'two', 'x');
  const [c1, c2] = setCookies(res);
  assert.equal(c1, 'one=v%201; Path=/; Max-Age=60; HttpOnly; SameSite=Strict; Secure');
  assert.equal(c2, 'two=x; Path=/; SameSite=Lax');
  assert.throws(() => setCookie(res, 'bad name;', 'x'));
});

test('ipHash is 16 hex chars, salted, and never contains the IP', () => {
  const h = ipHash('203.0.113.7', 'secret');
  assert.match(h, /^[0-9a-f]{16}$/);
  assert.equal(h, ipHash('203.0.113.7', 'secret'));
  assert.notEqual(h, ipHash('203.0.113.7', 'other'));
  assert.notEqual(h, ipHash('203.0.113.8', 'secret'));
  assert.ok(!h.includes('203'));
});

test('ipSalt is never empty: the secret, a fixed dev salt, or a random per-process salt in production', async () => {
  for (const secret of [undefined, null, '']) {
    for (const env of [{}, { NODE_ENV: 'test' }, { NODE_ENV: 'production' }, { VERCEL: '1' }, { VERCEL: '1', NODE_ENV: 'production' }]) {
      assert.ok(ipSalt(secret, env).length >= 3, `salt for ${JSON.stringify(env)} / ${String(secret)}`);
    }
  }
  assert.equal(ipSalt('the-secret', { VERCEL: '1' }), 'the-secret', 'a configured secret always wins');

  // dev: fixed, so the dev server keeps stable hashes
  assert.equal(ipSalt('', {}), ipSalt(undefined, { NODE_ENV: 'development' }));
  assert.equal(ipSalt('', {}), 'dev');

  // production without SESSION_SECRET: random, long, stable inside the process, not the dev salt
  const prod = ipSalt('', { VERCEL: '1' });
  assert.notEqual(prod, 'dev');
  assert.match(prod, /^[0-9a-f]{32,}$/);
  assert.equal(ipSalt(undefined, { NODE_ENV: 'production' }), prod);
  assert.equal(ipSalt(null, { VERCEL: '1' }), prod);

  // another process (a fresh module instance) draws another salt
  const fresh = await import('../lib/http.mjs?fresh-salt');
  assert.notEqual(fresh.ipSalt('', { VERCEL: '1' }), prod);
});

test('ipHash falls back to those salts and still never returns the IP', () => {
  const ip = '203.0.113.7';
  const dev = ipHash(ip, '', {});
  assert.equal(dev, ipHash(ip, undefined, {}), 'empty and missing secrets agree');
  assert.equal(dev, ipHash(ip, 'dev'), 'dev salt is the fixed string "dev"');
  const prod = ipHash(ip, '', { VERCEL: '1' });
  assert.notEqual(prod, dev, 'production never uses the dev salt');
  assert.equal(prod, ipHash(ip, undefined, { NODE_ENV: 'production' }), 'stable within the process');
  assert.notEqual(prod, ipHash(ip, 'real-secret', { VERCEL: '1' }));
  assert.match(prod, /^[0-9a-f]{16}$/);
  assert.ok(!prod.includes('203'));
});

test('clientIp prefers platform headers and strips the ipv4-mapped prefix', () => {
  assert.equal(clientIp(mockReq({ headers: { 'x-forwarded-for': '198.51.100.9, 10.0.0.1' } })), '198.51.100.9');
  assert.equal(clientIp(mockReq({ headers: { 'x-real-ip': '198.51.100.5', 'x-forwarded-for': '1.1.1.1' } })), '198.51.100.5');
  assert.equal(clientIp(mockReq({ ip: '::ffff:127.0.0.1' })), '127.0.0.1');
});

test('geo reads Vercel headers, decodes the city and rejects junk', () => {
  assert.deepEqual(geo(mockReq({ headers: { 'x-vercel-ip-country': 'ye', 'x-vercel-ip-country-region': 'SA', 'x-vercel-ip-city': 'Sana%27a' } })), { country: 'YE', region: 'SA', city: "Sana'a" });
  assert.deepEqual(geo(mockReq({ headers: { 'x-vercel-ip-country': '<script>' } })), { country: '', region: '', city: '' });
});

test('parseUa classifies browsers, devices, os and bots', () => {
  const chromeWin = parseUa('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36');
  assert.deepEqual(chromeWin, { device: 'desktop', browser: 'Chrome', os: 'Windows', bot: false });
  const iphone = parseUa('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1');
  assert.deepEqual(iphone, { device: 'mobile', browser: 'Safari', os: 'iOS', bot: false });
  const ipad = parseUa('Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1');
  assert.equal(ipad.device, 'tablet');
  const android = parseUa('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36');
  assert.deepEqual(android, { device: 'mobile', browser: 'Chrome', os: 'Android', bot: false });
  assert.equal(parseUa('Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 Chrome/120 Safari/537.36').device, 'tablet');
  assert.equal(parseUa('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/126 Safari/537.36 Edg/126.0.0.0').browser, 'Edge');
  assert.equal(parseUa('Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0').browser, 'Firefox');
  assert.equal(parseUa('Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0').os, 'Linux');
  assert.equal(parseUa('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15').os, 'macOS');
  assert.equal(parseUa('Mozilla/5.0 (Linux; Android 12; Cubot P60) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36').bot, false, 'Cubot phones are not bots');
  for (const bot of [
    '',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0)',
    'curl/8.4.0',
    'python-requests/2.31',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/126 Safari/537.36',
    'facebookexternalhit/1.1',
    'WhatsApp/2.23',
    'Mozilla/5.0 (compatible; AhrefsBot/7.0)',
  ]) assert.equal(parseUa(bot).bot, true, bot);
});

test('sameOrigin compares the Origin host, falls back to Sec-Fetch-Site and rejects junk', () => {
  assert.equal(sameOrigin(mockReq({ headers: { origin: 'http://site.test' } })), true);
  assert.equal(sameOrigin(mockReq({ headers: { origin: 'https://evil.test' } })), false);
  assert.equal(sameOrigin(mockReq({ headers: { origin: 'null' } })), false);
  assert.equal(sameOrigin(mockReq()), false);
  assert.equal(sameOrigin(mockReq({ headers: { 'sec-fetch-site': 'same-origin' } })), true);
  assert.equal(sameOrigin(mockReq({ headers: { 'sec-fetch-site': 'cross-site' } })), false);
});

test('isHttps follows x-forwarded-proto', () => {
  assert.equal(isHttps(mockReq({ headers: { 'x-forwarded-proto': 'https' } })), true);
  assert.equal(isHttps(mockReq()), false);
});

test('handle maps HttpError and unexpected errors to JSON without leaking a stack', async () => {
  const known = mockRes();
  await handle(() => {
    throw new HttpError(418, 'teapot', 'short and stout', { 'X-Extra': '1' });
  })(mockReq(), known);
  assert.equal(known.statusCode, 418);
  assert.deepEqual(known.json(), { error: 'teapot', message: 'short and stout' });
  assert.equal(known.getHeader('x-extra'), '1');

  const realError = console.error;
  console.error = () => {};
  try {
    const boom = mockRes();
    await handle(() => {
      throw new Error('secret db password is hunter2');
    })(mockReq(), boom);
    assert.equal(boom.statusCode, 500);
    assert.deepEqual(Object.keys(boom.json()).sort(), ['error', 'message']);
    assert.ok(!boom.body.includes('hunter2') && !/\bat\s.+\(/.test(boom.body));
  } finally {
    console.error = realError;
  }
});

test('json sets status, content type and no-store', () => {
  const res = mockRes();
  json(res, 201, { ok: true }, { 'X-A': 'b' });
  assert.equal(res.statusCode, 201);
  assert.equal(res.getHeader('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.getHeader('cache-control'), 'no-store');
  assert.equal(res.getHeader('x-a'), 'b');
  assert.deepEqual(res.json(), { ok: true });
});

test('ipKey buckets IPv6 addresses by their /64 prefix and leaves IPv4 alone', () => {
  // IPv4 and IPv4-mapped IPv6 are unchanged
  for (const ip of ['203.0.113.7', '::ffff:203.0.113.7', '::FFFF:cb00:7101', '', 'not-an-ip', '1:2:3']) assert.equal(ipKey(ip), ip, ip);
  // the same /64, written in different ways, gets one key
  const a = ipKey('2001:db8:85a3:1::1');
  assert.equal(ipKey('2001:0db8:85a3:0001:ffff:ffff:ffff:ffff'), a);
  assert.equal(ipKey('2001:DB8:85A3:1:abcd::7'), a);
  assert.equal(ipKey('[2001:db8:85a3:1::9]'), a);
  assert.equal(ipKey('2001:db8:85a3:1::9%eth0'), a);
  assert.equal(ipKey('2001:db8:85a3:1:0:0:0:0'), a);
  assert.ok(a.includes('2001') && !a.includes('::9'));
  // another /64 (third group or fourth group) is another key
  assert.notEqual(ipKey('2001:db8:85a3:2::1'), a);
  assert.notEqual(ipKey('2001:db8:85a4:1::1'), a);
  assert.notEqual(ipKey('2001:db9:85a3:1::1'), a);
  // `::` inside the first 64 bits, loopback and an embedded IPv4 tail all parse
  assert.equal(ipKey('2001:db8::1'), ipKey('2001:db8:0:0:5:6:7:8'));
  assert.equal(ipKey('::1'), ipKey('0:0:0:0:1:2:3:4'));
  assert.equal(ipKey('64:ff9b::198.51.100.1'), ipKey('64:ff9b:0:0:0:0:c633:6401'));
  // malformed IPv6 stays as it is (it still hashes, just per exact string)
  for (const bad of ['2001:db8::1::2', '2001:db8:zzzz::1', '1:2:3:4:5:6:7:8:9', '12345::1']) assert.equal(ipKey(bad), bad, bad);
});

test('ipHash hashes the /64 bucket for IPv6, and is unchanged for IPv4', () => {
  assert.equal(ipHash('2001:db8:85a3:1::1', 'secret'), ipHash('2001:db8:85a3:1:dead:beef::2', 'secret'));
  assert.notEqual(ipHash('2001:db8:85a3:1::1', 'secret'), ipHash('2001:db8:85a3:2::1', 'secret'));
  assert.notEqual(ipHash('2001:db8:85a3:1::1', 'secret'), ipHash('2001:db8:85a3:1::1', 'other'));
  assert.equal(ipHash('203.0.113.7', 'secret'), createHash('sha256').update('secret|203.0.113.7').digest('hex').slice(0, 16), 'IPv4 hashes exactly as before');
  assert.match(ipHash('2001:db8:85a3:1::1', 'secret'), /^[0-9a-f]{16}$/);
});
