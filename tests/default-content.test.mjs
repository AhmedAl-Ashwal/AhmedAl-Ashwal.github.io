import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultContent } from '../lib/default-content.mjs';
import { THEME_IDS, validateContent } from '../lib/schema.mjs';
import { renderContentJs, buildThemeUi, renderThemeUiJson } from '../scripts/build-content.mjs';

// em dash and en dash, spelled by code point so this file itself stays free of them
const DASH_CLASS = '[' + String.fromCharCode(0x2013, 0x2014) + ']';
const C = defaultContent();
const bi = (o, where) =>
  assert.ok(o && typeof o.en === 'string' && o.en.trim() && typeof o.ar === 'string' && o.ar.trim(), `${where} needs en and ar`);
const read = (rel) => readFile(new URL('../' + rel, import.meta.url), 'utf8');

test('the default document is valid and idempotent under validation', () => {
  const r = validateContent(C);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.content, C);
});

test('ids are unique in every list', () => {
  for (const list of [C.domains, C.skills, C.projects, C.services, C.sections]) {
    const ids = list.map((x) => x.id);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test('there are exactly eight projects and eight domains', () => {
  assert.equal(C.projects.length, 8);
  assert.equal(C.domains.length, 8);
});

test('the six sections are listed in the site order', () => {
  assert.deepEqual(C.sections.map((s) => s.id), ['about', 'skills', 'projects', 'log', 'services', 'contact']);
  assert.ok(C.sections.every((s) => s.visible === true));
});

test('every project stack entry is a known skill', () => {
  const ids = new Set(C.skills.map((s) => s.id));
  for (const p of C.projects) for (const sid of p.stack) assert.ok(ids.has(sid), `${p.id} -> ${sid}`);
});

test('every skill is proven by a shown project or marked extra, never both', () => {
  for (const s of C.skills) {
    const n = C.projects.filter((p) => p.stack.includes(s.id)).length;
    assert.ok(s.extra ? n === 0 : n > 0, `${s.id}: extra=${Boolean(s.extra)} projects=${n}`);
  }
});

test('skills belong to known domains and every domain has skills', () => {
  const domains = new Set(C.domains.map((d) => d.id));
  for (const s of C.skills) assert.ok(domains.has(s.domain), s.id);
  for (const d of C.domains) {
    bi(d.label, `${d.id}.label`);
    bi(d.summary, `${d.id}.summary`);
    assert.ok(C.skills.some((s) => s.domain === d.id), d.id);
  }
});

test('skill names are bilingual', () => {
  for (const s of C.skills) bi(s.name, s.id);
  assert.equal(C.skills.find((s) => s.id === 'laravel').name.ar, 'Laravel');
});

test('project copy is bilingual and complete', () => {
  for (const p of C.projects) {
    for (const k of ['name', 'sector', 'role', 'summary']) bi(p[k], `${p.id}.${k}`);
    bi(p.detail.context, `${p.id}.context`);
    for (const k of ['built', 'engineering']) {
      const v = p.detail[k];
      assert.ok(v.en.length > 0 && v.en.length === v.ar.length, `${p.id}.${k} en/ar lengths`);
    }
    assert.equal(p.highlights.length, 2, `${p.id} highlights`);
    for (const x of p.highlights) bi(x.label, `${p.id}.highlight`);
    assert.equal(p.visible, true);
  }
});

test('project codes follow AA-XXX-NN and are unique', () => {
  const codes = C.projects.map((p) => p.code);
  assert.equal(new Set(codes).size, codes.length);
  for (const c of codes) assert.match(c, /^AA-(ERP|WEB|MOB|SYS)-\d{2}$/);
});

// Client and employer names are kept out of this public repo: only truncated SHA-256 hashes of them live here.
const BANNED = new Set(['3a9d6b19f5089df2', 'f5eea4204689bfd8', '1bb0b3a466ce8e76', 'ca8fb089cf5afa71', '2b14726188da8c76', '8dc1f42392eddfa8', '78ff1aff07970c7c', '991d4e3096c13527', '7e63852cfd755370', '51a984c5768b69f5']);
const sha = (w) => createHash('sha256').update(w).digest('hex').slice(0, 16);
const leaks = (value) => (JSON.stringify(value).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => BANNED.has(sha(w)));

test('project cards never name a client or employer', () => {
  for (const p of C.projects) assert.deepEqual(leaks(p), [], p.id);
});

test('timeline, courses and languages are bilingual', () => {
  assert.equal(C.log.length, 4);
  for (const e of C.log) {
    bi(e.title, 'log.title');
    bi(e.org, 'log.org');
    assert.equal(e.points.en.length, e.points.ar.length);
    assert.equal(typeof e.edu, 'boolean');
    assert.equal(typeof e.head, 'boolean');
  }
  assert.equal(C.log.filter((e) => e.head).length, 1);
  assert.equal(C.log.filter((e) => e.edu).length, 1);
  for (const c of [...C.courses, ...C.languages]) bi(c, 'course/language');
});

test('interface strings are bilingual with no empty values', () => {
  assert.ok(Object.keys(C.ui).length > 40);
  for (const [k, v] of Object.entries(C.ui)) bi(v, `ui.${k}`);
  for (const k of ['msg.hello', 'msg.intro', 'msg.total', 'msg.subject', 'message.button', 'notice.text', 'notice.accept', 'notice.decline', 'cmd.placeholder', 'projects.problem', 'projects.built', 'projects.engineering']) assert.ok(C.ui[k], k);
});

test('contact details match the approved values', () => {
  assert.equal(C.profile.email, 'aalashwal.sa@gmail.com');
  assert.equal(C.profile.whatsapp, '967774007288');
  assert.equal(C.profile.phone, '+967 774 007 288');
});

test('the site carries no personal photo', () => {
  assert.equal('photo' in C.profile, false);
  assert.doesNotMatch(JSON.stringify(C), /profile\.(png|jpe?g|webp)/i);
  assert.equal(C.seo.ogImage, '');
});

test('automated-test counts are not used as selling points anywhere in the copy', () => {
  const claim = /\btests?\b|اختبار/i;
  for (const p of C.projects) assert.doesNotMatch(JSON.stringify([p.highlights, p.summary, p.detail]), claim, p.id);
  for (const d of C.domains) assert.doesNotMatch(JSON.stringify(d.summary), claim, d.id);
  assert.doesNotMatch(JSON.stringify([C.profile.years, C.profile.erpApps]), claim);
  for (const [k, v] of Object.entries(C.ui)) assert.doesNotMatch(JSON.stringify(v), claim, `ui.${k}`);
});

test('no em or en dashes anywhere in the default content', () => {
  const found = JSON.stringify(C).match(new RegExp('.{0,20}' + DASH_CLASS + '.{0,20}', 'g'));
  assert.equal(found, null, String(found));
});

test('default status, themes, privacy and pricing follow the plan', () => {
  assert.deepEqual(C.status.on, true);
  bi(C.status.available, 'status.available');
  assert.deepEqual(C.themes, { default: 'cinematic', enabled: [...THEME_IDS], switcher: true });
  assert.deepEqual(C.privacy, { mode: 'notice', retentionDays: 180 });
  assert.equal(C.pricing.currency.code, 'SAR');
  assert.deepEqual([C.pricing.currency.symbol.en, C.pricing.currency.symbol.ar, C.pricing.currency.position, C.pricing.currency.decimals], ['SAR', 'ريال', 'after', 0]);
  assert.deepEqual([C.pricing.vat.enabled, C.pricing.vat.percent], [false, 15]);
  assert.equal(C.pricing.discount.enabled, false);
  assert.equal(C.pricing.maxQty, 20);
  assert.deepEqual(C.themeText, {});
  assert.deepEqual(C.themeTokens, {});
});

test('profile and seo are complete', () => {
  bi(C.profile.name, 'profile.name');
  bi(C.profile.title, 'profile.title');
  bi(C.seo.title, 'seo.title');
  bi(C.seo.description, 'seo.description');
  assert.equal(C.profile.guidePdf, '', 'the price guide PDF is withdrawn: no link by default');
  assert.equal(C.profile.site, 'https://ahmed-alashwal.vercel.app/');
});

// The December 2026 price list: every price point the estimator and the price list quote.
test('service price points equal the December 2026 list', () => {
  const by = Object.fromEntries(C.services.map((s) => [s.id, s]));
  assert.deepEqual(C.services.map((s) => s.id), ['website-basic', 'website-full', 'website-pro', 'content', 'pages', 'features', 'dashboard-standard', 'dashboard-medium', 'dashboard-large', 'sections', 'chatbot', 'voicebot']);
  const price = (id) => by[id].price;
  const fixed = (n) => ({ mode: 'fixed', min: n, max: n });
  assert.deepEqual(price('website-basic'), fixed(499));
  assert.deepEqual(price('website-full'), fixed(999));
  assert.deepEqual(price('website-pro'), fixed(1999));
  assert.deepEqual(price('content'), fixed(999));
  assert.deepEqual(price('pages'), fixed(99));
  assert.deepEqual(price('features'), fixed(199));
  assert.deepEqual(price('dashboard-standard'), fixed(999));
  assert.deepEqual(price('dashboard-medium'), fixed(1999));
  assert.deepEqual(price('dashboard-large'), fixed(2999));
  assert.deepEqual(price('sections'), fixed(199));
  assert.deepEqual(price('chatbot'), fixed(499));
  assert.deepEqual(price('voicebot'), fixed(999));
  // every default price is fixed, and each tier costs more than the one below it
  for (const s of C.services) assert.ok(s.price.mode === 'fixed' && s.price.min === s.price.max, s.id);
  assert.ok(price('website-basic').min < price('website-full').min && price('website-full').min < price('website-pro').min);
  assert.ok(price('dashboard-standard').min < price('dashboard-medium').min && price('dashboard-medium').min < price('dashboard-large').min);
});

test('services: groups, quantities, requirements and visibility flags', () => {
  const by = Object.fromEntries(C.services.map((s) => [s.id, s]));
  assert.deepEqual(['website-basic', 'website-full', 'website-pro'].map((id) => by[id].group), ['website', 'website', 'website']);
  assert.deepEqual(['dashboard-standard', 'dashboard-medium', 'dashboard-large'].map((id) => by[id].group), ['dashboard', 'dashboard', 'dashboard']);
  for (const s of C.services) {
    assert.equal(s.inPriceList, true, `${s.id} is in the price list`);
    assert.equal(s.inEstimator, true, `${s.id} is in the estimator`);
  }
  assert.equal(by.content.qty, null);
  assert.equal(by.chatbot.qty, null);
  assert.equal(by.voicebot.qty, null);
  for (const id of ['pages', 'features', 'sections']) assert.deepEqual(by[id].qty, { min: 0, max: 20, step: 1, default: 0 }, id);
  assert.deepEqual(by.sections.requires, ['dashboard-large']);
  assert.deepEqual(C.services.filter((s) => s.requires.length).map((s) => s.id), ['sections']);
  for (const s of C.services) {
    bi(s.title, `${s.id}.title`);
    bi(s.text, `${s.id}.text`);
    assert.equal(s.visible, true);
    assert.match(s.code, /^[A-Z]+(-[A-Z0-9]+)+$/);
    if (s.unit) bi(s.unit, `${s.id}.unit`);
  }
  assert.deepEqual(['pages', 'features', 'sections', 'content'].map((id) => by[id].unit.en), ['per page', 'per page or feature', 'per page', 'added to the interface price']);
  assert.deepEqual(C.services.map((s) => s.code).slice(0, 5), ['PKG-WEB', 'PKG-WEB-M', 'PKG-WEB-P', 'PKG-CNT', 'ADD-PG']);
  assert.deepEqual(by.chatbot.code, 'AI-01');
  assert.deepEqual(by.voicebot.code, 'AI-02');
});

test('estimator parity inputs: the fixed-price arithmetic reproduces the price list for sample selections', () => {
  const by = Object.fromEntries(C.services.map((s) => [s.id, s]));
  const total = (picks) => picks.reduce(([lo, hi], [id, n]) => {
    const p = by[id].price;
    return [lo + n * p.min, hi === null || p.max === null ? null : hi + n * p.max];
  }, [0, 0]);
  assert.deepEqual(total([['website-full', 1], ['pages', 2]]), [1197, 1197]);
  assert.deepEqual(total([['website-basic', 1], ['pages', 1], ['features', 3]]), [1195, 1195]);
  assert.deepEqual(total([['dashboard-standard', 1], ['chatbot', 1]]), [1498, 1498]);
  assert.deepEqual(total([['dashboard-medium', 1]]), [1999, 1999]);
  assert.deepEqual(total([['dashboard-large', 1], ['sections', 2]]), [3397, 3397]);
  assert.deepEqual(total([['website-pro', 1], ['content', 1], ['voicebot', 1]]), [3997, 3997]);
});

test('the theme list in the default content matches the shared/themes.js manifest', async () => {
  const w = {};
  vm.runInNewContext(await read('shared/themes.js'), { window: w });
  assert.deepEqual(Array.from(w.THEMES, (t) => t.id), [...THEME_IDS]); // Array.from: the vm array belongs to another realm
  for (const t of w.THEMES) for (const k of ['n', 'id', 'en', 'ar', 'line', 'tags', 'accent', 'bg', 'fg']) assert.ok(k in t, `${t.id}.${k}`);
  for (const id of THEME_IDS) {
    const html = await read(`themes/${id}/index.html`);
    assert.match(html, new RegExp(`href="/themes/${id}/style\\.css"`));
    assert.match(html, new RegExp(`src="/themes/${id}/app\\.js"`));
    assert.match(html, /src="\/shared\/themes\.js"/);
    assert.match(html, /src="\/shared\/content\.js"/);
    assert.doesNotMatch(html, /option-bar\.js/);
    // Required script order from the theme integration brief.
    const order = ['/shared/themes.js', '/shared/content.js', '/shared/stress-content.js', '/shared/estimator.js', `/themes/${id}/ui.js`, '/shared/shell.js', `/themes/${id}/app.js`];
    const at = order.map((s) => html.indexOf(`src="${s}"`));
    assert.ok(at.every((i) => i >= 0), `${id}: missing script ${order[at.indexOf(-1)]}`);
    assert.deepEqual(at, [...at].sort((a, b) => a - b), `${id}: scripts out of order`);
    assert.match(html, new RegExp(`src="/shared/shell\\.js"[^>]*data-id="${id}"|data-id="${id}"[^>]*src="/shared/shell\\.js"`));
    assert.doesNotMatch(html, /(?:src|href)="\.\.?\//);
  }
});

test('shared/content.js is the output of the build and parses to the default document', async () => {
  const onDisk = await read('shared/content.js');
  assert.equal(onDisk, renderContentJs());
  const w = {};
  vm.runInNewContext(onDisk, { window: w });
  assert.deepEqual(JSON.parse(JSON.stringify(w.SITE)), C); // round trip: vm objects belong to another realm
  assert.match(onDisk, /^\/\/ [^\n]+\nwindow\.SITE = \{\n \"v\": 1,/);
  assert.match(onDisk, /;\n$/);
  assert.doesNotMatch(onDisk, new RegExp(DASH_CLASS));
});

test('shared/theme-ui.json is the output of the build, keyed by theme id', async () => {
  const onDisk = await read('shared/theme-ui.json');
  assert.equal(onDisk, renderThemeUiJson(await buildThemeUi()));
  const parsed = JSON.parse(onDisk);
  assert.deepEqual(Object.keys(parsed), [...THEME_IDS]);
  for (const id of THEME_IDS) {
    assert.ok(parsed[id].ui && typeof parsed[id].ui === 'object' && !Array.isArray(parsed[id].ui), id);
    assert.ok(Array.isArray(parsed[id].tokens), id);
  }
});

test('buildThemeUi evaluates themes/<id>/ui.js with a window stub and tolerates missing files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'themes-'));
  try {
    await mkdir(join(dir, 'ledger'));
    await mkdir(join(dir, 'neon'));
    await writeFile(join(dir, 'ledger', 'ui.js'), `window.THEME_UI = { greet: { en: 'Hi', ar: 'اهلا' } };\nwindow.THEME_TOKENS = [{ var: '--paper', label: { en: 'Paper', ar: 'ورق' }, default: '#eef2f9' }];\n`);
    await writeFile(join(dir, 'neon', 'ui.js'), `window.THEME_UI = { a: { en: 'A', ar: 'ا' } };\n`);
    const ui = await buildThemeUi(dir);
    assert.deepEqual(Object.keys(ui), [...THEME_IDS]);
    assert.deepEqual(ui.ledger, { ui: { greet: { en: 'Hi', ar: 'اهلا' } }, tokens: [{ var: '--paper', label: { en: 'Paper', ar: 'ورق' }, default: '#eef2f9' }] });
    assert.deepEqual(ui.neon, { ui: { a: { en: 'A', ar: 'ا' } }, tokens: [] });
    assert.deepEqual(ui.aurora, { ui: {}, tokens: [] });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
