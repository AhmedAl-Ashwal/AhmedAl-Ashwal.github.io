import './helpers/test-env.mjs';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../lib/store.mjs';
import { etagOf } from '../lib/content-store.mjs';
import { defaultContent } from '../lib/default-content.mjs';
import page, { escapeHtml, pickLang, renderPage, safeJson } from '../api/page.mjs';
import { invoke, setCookies } from './helpers/mock-http.mjs';

beforeEach(() => store.clear());

const get = (url = '/', opts = {}) => invoke(page, { url, ...opts });
const publish = (content) => store.set('content:published', { content, etag: etagOf(content), updatedAt: content.updatedAt || null });
const themeOf = (res) => /<meta name="aa-theme" content="([^"]*)">/.exec(res.body)?.[1];
const siteJson = (res) => JSON.parse(/window\.SITE=(.*?);window\.AA_THEME=/s.exec(res.body)[1]);

test('GET / serves the default theme with baked content, SEO tags and private no-cache headers', async () => {
  const res = await get();
  assert.equal(res.statusCode, 200);
  assert.equal(res.getHeader('content-type'), 'text/html; charset=utf-8');
  assert.equal(res.getHeader('cache-control'), 'private, no-cache');
  assert.equal(res.getHeader('vary'), 'Cookie, Accept-Language');
  assert.equal(setCookies(res).length, 0, 'a fixed default theme sets no cookie');
  assert.equal(themeOf(res), 'cinematic');
  assert.deepEqual(siteJson(res), defaultContent());
  assert.equal((res.body.match(/<title>/g) || []).length, 1, 'one title');
  assert.match(res.body, /<title>Ahmed Alashwal - Systems Engineer/);
  assert.match(res.body, /<meta name="description" content="Ahmed Alashwal designs/);
  assert.match(res.body, /<link rel="canonical" href="https?:\/\/[^"]+\/">/);
  assert.match(res.body, /<meta property="og:title"/);
  assert.match(res.body, /<script type="application\/ld\+json">\{"@context":"https:\/\/schema\.org","@type":"Person"/);
  assert.ok(!res.body.includes('src="/shared/content.js"'), 'the baked content tag is replaced by the inline JSON');
  assert.match(res.body, /<script src="\/themes\/cinematic\/app\.js">/, 'other scripts stay');
});

test('GET / uses the published content from the store', async () => {
  const content = defaultContent();
  content.profile.name = { en: 'Published Name', ar: 'اسم منشور' };
  content.seo.title = { en: 'Published Title', ar: 'عنوان' };
  await publish(content);
  const res = await get();
  assert.equal(siteJson(res).profile.name.en, 'Published Name');
  assert.match(res.body, /<title>Published Title<\/title>/);
  const ar = await get('/', { cookies: { aa_lang: 'ar' } });
  assert.match(ar.body, /<title>عنوان<\/title>/);
});

test('theme precedence: ?theme= sets the cookie, cookie wins over the default, preview never sets one', async () => {
  const q = await get('/?theme=bench');
  assert.equal(themeOf(q), 'bench');
  assert.match(setCookies(q)[0], /^aa_theme=bench; Path=\/; Max-Age=31536000; SameSite=Lax$/);

  const c = await get('/', { cookies: { aa_theme: 'neon' } });
  assert.equal(themeOf(c), 'neon');
  assert.equal(setCookies(c).length, 0);

  const secure = await get('/?theme=ledger', { headers: { 'x-forwarded-proto': 'https' } });
  assert.match(setCookies(secure)[0], /; Secure$/);
});

test('themes.default random picks one, sets the cookie, and the cookie then sticks', async () => {
  const content = defaultContent();
  content.themes.default = 'random';
  await publish(content);
  const first = await get();
  const id = themeOf(first);
  assert.ok(content.themes.enabled.includes(id));
  assert.match(setCookies(first)[0], new RegExp(`^aa_theme=${id};`));
  const again = await get('/', { cookies: { aa_theme: id } });
  assert.equal(themeOf(again), id);
  assert.equal(setCookies(again).length, 0);
});

test('cookie aa_theme naming a disabled theme falls back and does not loop', async () => {
  const content = defaultContent();
  content.themes = { default: 'ledger', enabled: ['ledger', 'bench'], switcher: true };
  await publish(content);
  for (const bad of ['neon', 'removed-theme', '../../lib/store', '']) {
    const res = await get('/', { cookies: { aa_theme: bad } });
    assert.equal(res.statusCode, 200, 'served directly, never redirected');
    assert.equal(res.getHeader('location'), undefined);
    assert.equal(themeOf(res), 'ledger', `cookie ${bad}`);
    assert.equal(setCookies(res).length, 0);
  }
  const q = await get('/?theme=neon');
  assert.equal(themeOf(q), 'ledger', 'a disabled ?theme= is ignored too');
});

test('a tainted themes list in the store cannot escape the themes directory', async () => {
  const content = defaultContent();
  content.themes = { default: '../../lib', enabled: ['../../lib', '..\\x', 'a/b'], switcher: true };
  await publish(content);
  const res = await get('/?theme=../../lib');
  assert.equal(res.statusCode, 200);
  assert.equal(themeOf(res), 'cinematic');
});

test('page.mjs serves baked content when the store throws', async () => {
  const realGet = store.get;
  store.get = async () => {
    throw new Error('redis is down');
  };
  try {
    const res = await get();
    assert.equal(res.statusCode, 200);
    assert.equal(res.getHeader('content-type'), 'text/html; charset=utf-8');
    assert.deepEqual(siteJson(res), defaultContent());
    assert.ok(!res.body.includes('redis is down'));
  } finally {
    store.get = realGet;
  }
});

test('page.mjs output escapes </script> and quotes in content', async () => {
  const evil = `</script><script>alert(1)</script> "double" 'single' & <b>bold</b> \u2028 \u2029 <!--`;
  const content = defaultContent();
  content.seo.title = { en: evil, ar: evil };
  content.seo.description = { en: evil, ar: evil };
  content.seo.ogImage = '"><script>alert(2)</script>';
  content.profile.name = { en: evil, ar: evil };
  content.hero.title = { en: evil, ar: evil };
  content.profile.github = 'javascript:alert(3)';
  await publish(content);
  const res = await get('/', { headers: { host: 'site.test"><script>alert(4)</script>' } });
  const body = res.body;
  assert.equal(res.statusCode, 200);
  assert.ok(!body.includes('<script>alert'), 'no injected script element');
  assert.ok(!body.includes('alert(1)</script>'));

  const title = /<title>(.*?)<\/title>/s.exec(body)[1];
  assert.equal(title, escapeHtml(evil.slice(0, 160)));
  assert.match(body, /<meta name="description" content="[^"<>]*">/, 'attribute values hold no raw quotes or brackets');
  assert.ok(!/<meta property="og:image"/.test(body), 'a non-http og:image is dropped');

  // the inline JSON round-trips exactly and has no characters that could end the script block
  const raw = /window\.SITE=(.*?);window\.AA_THEME=/s.exec(body)[1];
  assert.ok(!/[<>&\u2028\u2029]/.test(raw));
  assert.deepEqual(JSON.parse(raw), content);

  const ld = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(body)[1];
  assert.ok(!/[<>&\u2028\u2029]/.test(ld));
  assert.ok(!ld.includes('javascript:'), 'a javascript: url is not put in JSON-LD sameAs');
  JSON.parse(ld);
  assert.ok(!body.includes('site.test"><script>'), 'canonical host is not reflected raw');
});

test('escapeHtml and safeJson helpers', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(safeJson({ a: '</script>\u2028' }), '{"a":"\\u003c/script\\u003e\\u2028"}');
  assert.equal(JSON.parse(safeJson({ a: '</script>&\u2029' })).a, '</script>&\u2029');
});

test('renderPage inserts before the first <script when the content tag is missing, and survives $ patterns', () => {
  const content = { profile: { name: 'Cost $& $1 $$' }, seo: {}, hero: {} };
  const out = renderPage('<html><head><title>x</title></head><body><p>hi</p><script src="/a.js"></script></body></html>', { content, themeId: 'bench', origin: 'https://x.test' });
  assert.match(out, /<p>hi<\/p><script>window\.SITE=\{"profile":\{"name":"Cost \$\\u0026 \$1 \$\$"\}/);
  assert.ok(out.indexOf('window.SITE=') < out.indexOf('src="/a.js"'));
  assert.equal((out.match(/<title>/g) || []).length, 1);
  const noScript = renderPage('<html><head></head><body>x</body></html>', { content, themeId: 'bench', origin: 'https://x.test' });
  assert.match(noScript, /window\.SITE=.*<\/script><\/body>/);
  // an inline SVG title in the body is not removed
  const svg = renderPage('<html><head><title>x</title></head><body><svg><title>Logo</title></svg></body></html>', { content, themeId: 'bench', origin: 'https://x.test' });
  assert.match(svg, /<svg><title>Logo<\/title><\/svg>/);
});

test('?preview=1 serves the theme with baked scripts, no store read, no cache and no cookie', async () => {
  const content = defaultContent();
  content.profile.name = { en: 'Should Not Appear', ar: 'x' };
  await publish(content);
  const realGet = store.get;
  store.get = async () => {
    throw new Error('preview must not read the store');
  };
  try {
    const res = await get('/?preview=1&theme=neon');
    assert.equal(res.statusCode, 200);
    assert.equal(res.getHeader('cache-control'), 'no-store');
    assert.equal(setCookies(res).length, 0);
    assert.equal(themeOf(res), 'neon');
    assert.match(res.body, /<script src="\/shared\/content\.js"><\/script>/);
    assert.ok(!res.body.includes('window.SITE='));
    assert.ok(!res.body.includes('Should Not Appear'));
    assert.match(res.body, /<meta name="robots" content="noindex">/);
  } finally {
    store.get = realGet;
  }
  // preview can show a theme that is disabled in the live settings
  const live = defaultContent();
  live.themes = { default: 'ledger', enabled: ['ledger'], switcher: true };
  await publish(live);
  assert.equal(themeOf(await get('/?preview=1&theme=aurora')), 'aurora');
});

test('HEAD returns headers only; other methods are 405', async () => {
  const head = await get('/', { method: 'HEAD' });
  assert.equal(head.statusCode, 200);
  assert.equal(head.body, '');
  assert.equal((await get('/', { method: 'POST' })).statusCode, 405);
});

const arabic = async () => {
  const content = defaultContent();
  content.seo.title = { en: 'English Title', ar: 'عنوان عربي' };
  content.seo.description = { en: 'English description', ar: 'وصف عربي' };
  await publish(content);
};
const titleOf = (res) => /<title>([^<]*)<\/title>/.exec(res.body)?.[1];
const metaOf = (res, prop) => new RegExp(`<meta (?:name|property)="${prop}" content="([^"]*)">`).exec(res.body)?.[1];

test('pickLang: ?lang, then the aa_lang cookie, then Accept-Language starting with ar, then en', () => {
  assert.equal(pickLang({}), 'en');
  assert.equal(pickLang({ query: 'ar' }), 'ar');
  assert.equal(pickLang({ query: 'en', cookie: 'ar', acceptLanguage: 'ar-SA' }), 'en', '?lang beats the cookie and the header');
  assert.equal(pickLang({ query: 'fr', cookie: 'ar' }), 'ar', 'an unknown ?lang is ignored');
  assert.equal(pickLang({ cookie: 'en', acceptLanguage: 'ar' }), 'en', 'an explicit en cookie beats the header');
  assert.equal(pickLang({ cookie: 'ar', acceptLanguage: 'en-US' }), 'ar');
  assert.equal(pickLang({ cookie: 'zz', acceptLanguage: 'ar-SA,ar;q=0.9,en;q=0.8' }), 'ar', 'an unknown cookie falls through to the header');
  assert.equal(pickLang({ acceptLanguage: ' AR' }), 'ar');
  assert.equal(pickLang({ acceptLanguage: 'ar' }), 'ar');
  assert.equal(pickLang({ acceptLanguage: 'en-US,en;q=0.9,ar;q=0.8' }), 'en', 'only a header that starts with ar counts');
  assert.equal(pickLang({ acceptLanguage: 'arb' }), 'en', 'a different language code that merely starts with ar is not Arabic');
});

test('?lang=ar|en picks the language of the injected title, description and Open Graph tags', async () => {
  await arabic();
  const ar = await get('/?lang=ar');
  assert.equal(titleOf(ar), 'عنوان عربي');
  assert.equal(metaOf(ar, 'description'), 'وصف عربي');
  assert.equal(metaOf(ar, 'og:title'), 'عنوان عربي');
  assert.equal(metaOf(ar, 'og:description'), 'وصف عربي');
  // ?lang beats the cookie, the cookie beats Accept-Language, Accept-Language beats the default
  const en = await get('/?lang=en', { cookies: { aa_lang: 'ar' }, headers: { 'accept-language': 'ar-SA' } });
  assert.equal(titleOf(en), 'English Title');
  assert.equal(metaOf(en, 'og:description'), 'English description');
  assert.equal(titleOf(await get('/', { cookies: { aa_lang: 'en' }, headers: { 'accept-language': 'ar' } })), 'English Title');
  assert.equal(titleOf(await get('/', { headers: { 'accept-language': 'ar-SA,ar;q=0.9,en;q=0.8' } })), 'عنوان عربي');
  assert.equal(titleOf(await get('/', { headers: { 'accept-language': 'en-US,en;q=0.9' } })), 'English Title');
  assert.equal(titleOf(await get('/?lang=xx')), 'English Title', 'an unknown ?lang is ignored');
  assert.equal(titleOf(await get('/?lang=xx', { cookies: { aa_lang: 'ar' } })), 'عنوان عربي');
});

test('the theme page gets a favicon link only when it has none', () => {
  const content = { profile: { name: 'N' }, seo: {}, hero: {} };
  const link = '<link rel="icon" type="image/svg+xml" href="/assets/images/favicon.svg">';
  const bare = renderPage('<html><head><title>x</title></head><body></body></html>', { content, themeId: 'bench', origin: 'https://x.test' });
  assert.equal(bare.split(link).length - 1, 1);
  for (const have of ['<link rel="icon" href="/f.png">', '<link rel="shortcut icon" href="/f.ico">', "<link href='/f.svg' rel='icon' type='image/svg+xml'>"]) {
    const out = renderPage(`<html><head>${have}</head><body></body></html>`, { content, themeId: 'bench', origin: 'https://x.test' });
    assert.ok(!out.includes(link), `kept the theme's own icon: ${have}`);
    assert.equal(out.match(/rel=["'](?:shortcut )?icon["']/g).length, 1);
  }
  const touch = renderPage('<html><head><link rel="apple-touch-icon" href="/t.png"></head><body></body></html>', { content, themeId: 'bench', origin: 'https://x.test' });
  assert.ok(touch.includes(link), 'an apple-touch-icon alone is not a favicon');
  // preview and the no-content fallback get it too
  assert.ok(renderPage('<html><head></head></html>', { content: null, themeId: 'bench', origin: 'https://x.test' }).includes(link));
  assert.ok(renderPage('<html><head></head></html>', { content: null, themeId: 'bench', origin: 'https://x.test', preview: true }).includes(link));
});

test('every theme page served by GET / has exactly one icon link', async () => {
  for (const id of ['ledger', 'guilloche', 'bench', 'cinematic', 'blueprint', 'broadside', 'desktop', 'neon', 'aurora']) {
    const res = await get(`/?theme=${id}`);
    assert.equal(res.body.match(/<link\b[^>]*\brel="icon"/g)?.length, 1, id);
  }
});
