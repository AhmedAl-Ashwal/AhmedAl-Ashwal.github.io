// Tests for shared/estimator.js, the headless data-driven price estimator.
// The engine is a classic script, so it is loaded into a vm sandbox the same way a browser <script> would run it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { estimate as oldEstimate } from './fixtures/old-estimator.mjs';

const source = fs.readFileSync(fileURLToPath(new URL('../shared/estimator.js', import.meta.url)), 'utf8');
const sandbox = {};
vm.runInNewContext(source, sandbox, { filename: 'shared/estimator.js' });
const { create, formatPrice } = sandbox.EstimatorEngine;

// Objects created inside the vm have another realm's prototypes; compare plain JSON copies.
const plain = (value) => JSON.parse(JSON.stringify(value));

const T = (en, ar) => ({ en, ar });

const UI = {
  'msg.hello': T('Hello Ahmed,', 'مرحباً أحمد،'),
  'msg.intro': T('I would like a quote for:', 'أرغب في عرض سعر لما يلي:'),
  'msg.total': T('Estimated range', 'النطاق التقديري'),
  'est.from': T('From', 'تبدأ من'),
  'est.ask': T('Contact for price', 'تواصل لمعرفة السعر'),
  'est.empty': T('Pick at least one item to see an estimate.', 'اختر بنداً واحداً على الأقل لترى التقدير.'),
};

function svc(id, overrides = {}) {
  return {
    id,
    code: id,
    title: T(`Title ${id}`, `عنوان ${id}`),
    text: T(`Text ${id}`, `نص ${id}`),
    includes: [],
    badge: null,
    price: { mode: 'fixed', min: 100, max: null },
    unit: null,
    qty: null,
    group: null,
    requires: [],
    inPriceList: true,
    inEstimator: true,
    visible: true,
    ...overrides,
  };
}

const range = (min, max) => ({ mode: 'range', min, max });
const fixed = (min) => ({ mode: 'fixed', min, max: null });
const from = (min) => ({ mode: 'from', min, max: null });
const qty = (max = 20) => ({ min: 0, max, step: 1, default: 0 });

// The migrated October 2026 price list. Content is price-list only, like the old engine which had no content option.
function services() {
  return [
    svc('website-basic', { title: T('Basic website', 'موقع أساسي'), price: range(3000, 4000), group: 'website' }),
    svc('website-full', { title: T('Full website', 'موقع كامل'), price: range(4000, 5000), group: 'website', inPriceList: false }),
    svc('content', { title: T('Content writing', 'كتابة المحتوى'), price: fixed(1000), inEstimator: false }),
    svc('pages', { title: T('Extra pages', 'صفحات إضافية'), price: range(100, 200), unit: T('per page', 'للصفحة'), qty: qty() }),
    svc('features', { title: T('Extra features', 'ميزات إضافية'), price: range(200, 300), unit: T('per feature', 'للميزة'), qty: qty() }),
    svc('dashboard-standard', { title: T('Standard dashboard', 'لوحة قياسية'), price: range(3000, 4000), group: 'dashboard' }),
    svc('dashboard-medium', { title: T('Medium dashboard', 'لوحة متوسطة'), price: from(5000), group: 'dashboard' }),
    svc('dashboard-large', { title: T('Large dashboard', 'لوحة كبيرة'), price: from(6000), group: 'dashboard' }),
    svc('sections', { title: T('Extra sections', 'أقسام إضافية'), price: fixed(250), unit: T('per section', 'للقسم'), qty: qty(), requires: ['dashboard-large'] }),
    svc('chatbot', { title: T('Chatbot', 'روبوت محادثة'), price: fixed(2000) }),
  ];
}

function pricingOf(over = {}) {
  return {
    currency: { code: 'SAR', symbol: T('SAR', 'ريال'), position: 'after', decimals: 0, ...(over.currency || {}) },
    vat: { enabled: false, percent: 15, label: T('VAT', 'ضريبة القيمة المضافة'), ...(over.vat || {}) },
    discount: { enabled: false, percent: 10, label: T('Discount', 'خصم'), until: null, ...(over.discount || {}) },
    rounding: over.rounding ?? 1,
    maxQty: over.maxQty ?? 20,
  };
}

function make(opts = {}) {
  return create({
    services: opts.services || services(),
    pricing: pricingOf(opts.pricing),
    lang: opts.lang || 'en',
    ui: 'ui' in opts ? opts.ui : UI,
    now: opts.now,
  });
}

const item = (est, id) => est.items().find((i) => i.id === id);

// ---------- parity with the old engine ----------

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function parityCases() {
  const rand = lcg(2026);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const cases = [];
  const websites = ['none', 'basic', 'full'];
  const dashboards = ['none', 'standard', 'medium', 'large'];
  websites.forEach((website, w) => {
    dashboards.forEach((dashboard, d) => {
      cases.push({ website, dashboard, pages: 3, features: 2, sections: 5, chatbot: (w + d) % 2 === 0 });
    });
  });
  for (let i = 0; i < 60; i += 1) {
    cases.push({
      website: pick(websites),
      pages: Math.floor(rand() * 21),
      features: Math.floor(rand() * 21),
      dashboard: pick(dashboards),
      sections: Math.floor(rand() * 21),
      chatbot: rand() < 0.5,
    });
  }
  cases.push(
    {},
    { website: 'full', pages: 25, features: -3, dashboard: 'large', sections: 3.7, chatbot: true },
    { pages: '7', features: '', dashboard: 'medium', sections: 4 },
    { website: 'full', pages: 20, features: 20, dashboard: 'large', sections: 20, chatbot: true },
    { pages: Number.NaN, features: null, dashboard: 'large', sections: undefined },
    { website: 'basic', dashboard: 'standard', sections: 9 },
  );
  return cases;
}

const WEBSITE_IDS = { basic: 'website-basic', full: 'website-full' };
const DASHBOARD_IDS = { standard: 'dashboard-standard', medium: 'dashboard-medium', large: 'dashboard-large' };

function applyOld(est, sel) {
  if (WEBSITE_IDS[sel.website]) est.set(WEBSITE_IDS[sel.website], true);
  if (DASHBOARD_IDS[sel.dashboard]) est.set(DASHBOARD_IDS[sel.dashboard], true);
  est.set('sections', sel.sections);
  est.set('pages', sel.pages);
  est.set('features', sel.features);
  if (sel.chatbot === true) est.set('chatbot', true);
}

test('totals match the old estimator for generated selections', () => {
  const cases = parityCases();
  assert.ok(cases.length >= 25);
  cases.forEach((sel, index) => {
    const est = make();
    applyOld(est, sel);
    const now = est.result();
    const old = oldEstimate(sel);
    const where = `case ${index}: ${JSON.stringify(sel)}`;
    assert.equal(now.total.min, old.min, `min ${where}`);
    assert.equal(now.total.max, old.max, `max ${where}`);
    assert.equal(now.total.open, old.openEnded, `open ${where}`);
    assert.equal(now.empty, old.empty, `empty ${where}`);
    assert.equal(now.lines.length, old.lines.length, `lines ${where}`);
    assert.equal(now.discount, null);
    assert.equal(now.vat, null);
  });
});

// ---------- behaviour ----------

test('clamps quantities to maxQty', () => {
  const est = make();
  est.set('pages', 99);
  assert.equal(item(est, 'pages').selected, 20);
  est.set('pages', 3.9);
  assert.equal(item(est, 'pages').selected, 3);
  for (const bad of [Number.NaN, -4, '', null, undefined, 'abc']) {
    est.set('pages', 5);
    est.set('pages', bad);
    assert.equal(item(est, 'pages').selected, 0, `value ${String(bad)}`);
  }
  const small = make({ pricing: { maxQty: 10 } });
  small.set('pages', 15);
  assert.equal(item(small, 'pages').selected, 10);
  const narrow = services();
  narrow.find((s) => s.id === 'features').qty = qty(5);
  const own = make({ services: narrow });
  own.set('features', 12);
  assert.equal(item(own, 'features').selected, 5);
  assert.equal(item(own, 'features').qtyMax, 5);
  assert.equal(item(small, 'pages').qtyMax, 10);
});

test('requires disables sections until dashboard-large', () => {
  const est = make();
  assert.equal(item(est, 'sections').disabled, true);
  est.set('sections', 3);
  assert.equal(item(est, 'sections').selected, 0, 'a disabled item cannot be selected');
  est.set('dashboard-standard', true);
  assert.equal(item(est, 'sections').disabled, true);
  est.set('dashboard-large', true);
  assert.equal(item(est, 'sections').disabled, false);
  est.set('sections', 3);
  assert.equal(item(est, 'sections').selected, 3);
  assert.equal(est.result().total.min, 6000 + 750);
});

test('a requires id that is hidden or not in the estimator is ignored', () => {
  for (const patch of [{ visible: false }, { inEstimator: false }]) {
    const list = services().map((s) => (s.id === 'dashboard-large' ? { ...s, ...patch } : s));
    const est = make({ services: list });
    assert.equal(item(est, 'dashboard-large'), undefined, 'the required item is not offered');
    assert.equal(item(est, 'sections').disabled, false, JSON.stringify(patch));
    assert.equal(est.set('sections', 3), true);
    assert.equal(item(est, 'sections').selected, 3);
    assert.equal(est.result().total.min, 750);
  }
  // only the selectable ids of a list count: sections still needs the dashboard that remains
  const mixed = services().map((s) => {
    if (s.id === 'dashboard-large') return { ...s, visible: false };
    return s.id === 'sections' ? { ...s, requires: ['dashboard-large', 'dashboard-medium'] } : s;
  });
  const est = make({ services: mixed });
  assert.equal(item(est, 'sections').disabled, true);
  est.set('dashboard-medium', true);
  assert.equal(item(est, 'sections').disabled, false);
  est.set('sections', 2);
  est.set('dashboard-medium', false);
  assert.equal(item(est, 'sections').selected, 0, 'the remaining requirement still clears the dependent');
});

test('hiding the required item at run time frees the dependent', () => {
  const list = services();
  const est = make({ services: list });
  assert.equal(item(est, 'sections').disabled, true);
  list.find((s) => s.id === 'dashboard-large').visible = false;
  assert.equal(item(est, 'sections').disabled, false);
});

test('deselecting dashboard clears sections', () => {
  const est = make();
  est.set('dashboard-large', true);
  est.set('sections', 4);
  assert.equal(item(est, 'sections').selected, 4);
  est.set('dashboard-large', false);
  assert.equal(item(est, 'sections').selected, 0);
  assert.equal(item(est, 'sections').disabled, true);
  assert.equal(est.result().empty, true);

  est.set('dashboard-large', true);
  est.set('sections', 2);
  est.set('dashboard-medium', true);
  assert.equal(item(est, 'dashboard-large').selected, false);
  assert.equal(item(est, 'sections').selected, 0, 'switching to another tier also clears dependants');
});

test('choice group clears mates', () => {
  const est = make();
  est.set('website-basic', true);
  assert.equal(item(est, 'website-basic').selected, true);
  est.set('website-full', true);
  assert.equal(item(est, 'website-basic').selected, false);
  assert.equal(item(est, 'website-full').selected, true);
  est.set('dashboard-standard', true);
  assert.equal(item(est, 'website-full').selected, true, 'other groups are untouched');
  est.set('website-full', false);
  assert.equal(item(est, 'website-full').selected, false);
  assert.equal(item(est, 'website-basic').selected, false);
});

test('discount before VAT then rounding up', () => {
  const est = make({ pricing: { discount: { enabled: true, percent: 10 }, vat: { enabled: true, percent: 15 }, rounding: 50 } });
  est.set('website-basic', true);
  const r = plain(est.result());
  assert.deepEqual(r.subtotal, { min: 3000, max: 4000, open: false });
  assert.deepEqual(r.discount, { percent: 10, amount: { min: 300, max: 400 } });
  assert.deepEqual(r.vat, { percent: 15, amount: { min: 405, max: 540 } }, 'VAT is charged on the discounted amount');
  // 2700 * 1.15 = 3105 -> 3150 and 3600 * 1.15 = 4140 -> 4150 (always up, never to the nearest)
  assert.deepEqual(r.total, { min: 3150, max: 4150, open: false });

  const open = make({ pricing: { discount: { enabled: true, percent: 10 }, vat: { enabled: true, percent: 15 }, rounding: 100 } });
  open.set('dashboard-medium', true);
  const o = plain(open.result());
  assert.deepEqual(o.total, { min: 5200, max: null, open: true });
  assert.equal(o.discount.amount.max, null);
  assert.equal(o.vat.amount.max, null);

  const plainVat = make({ pricing: { vat: { enabled: true, percent: 15 } } });
  plainVat.set('chatbot', true);
  const v = plain(plainVat.result());
  assert.equal(v.discount, null);
  assert.equal(v.total.min, 2300);
});

test('ask items add nothing and show the ask label', () => {
  const list = services();
  list.push(svc('custom', { title: T('Custom integration', 'تكامل مخصص'), price: { mode: 'ask', min: 0, max: null } }));
  const est = make({ services: list });
  est.set('website-basic', true);
  est.set('custom', true);
  const r = plain(est.result());
  assert.deepEqual([r.total.min, r.total.max, r.total.open], [3000, 4000, false]);
  const line = r.lines.find((l) => l.id === 'custom');
  assert.equal(line.label, 'Contact for price');
  assert.equal(line.min, 0);
  assert.equal(r.lines.length, 2);
  assert.equal(item(est, 'custom').priceLabel, 'Contact for price');

  const only = make({ services: list, lang: 'ar' });
  only.set('custom', true);
  const a = plain(only.result());
  assert.equal(a.empty, false);
  assert.equal(a.total.min, 0);
  assert.equal(a.lines[0].label, 'تواصل لمعرفة السعر');
  assert.equal(a.label, 'تواصل لمعرفة السعر');
});

test('open-ended total has max null', () => {
  const est = make();
  est.set('dashboard-medium', true);
  let r = plain(est.result());
  assert.deepEqual(r.total, { min: 5000, max: null, open: true });
  assert.equal(r.label, 'From 5,000 SAR');
  est.set('website-basic', true);
  r = plain(est.result());
  assert.deepEqual(r.total, { min: 8000, max: null, open: true });
  assert.deepEqual(r.subtotal, { min: 8000, max: null, open: true });
  assert.equal(r.lines.find((l) => l.id === 'dashboard-medium').open, true);
  assert.equal(r.lines.find((l) => l.id === 'dashboard-medium').max, null);
});

test('expired discount is ignored', () => {
  const discount = (until) => ({ discount: { enabled: true, percent: 10, until } });
  const day = Date.UTC(2026, 9, 26, 12, 0, 0);
  const total = (until, now) => {
    const est = make({ pricing: discount(until), now });
    est.set('chatbot', true);
    return plain(est.result());
  };
  const expired = total('2026-10-25', day);
  assert.equal(expired.discount, null);
  assert.equal(expired.total.min, 2000);
  assert.equal(total('2026-10-26', day).total.min, 1800, 'valid through the whole until day');
  assert.equal(total('2026-12-31', day).total.min, 1800);
  assert.equal(total(null, day).total.min, 1800);
  assert.equal(total('2020-01-01', undefined).discount, null, 'default now is the current time');
  assert.equal(total('not-a-date', day).discount, null, 'a malformed date never grants a discount');
  const off = make({ pricing: { discount: { enabled: false, percent: 10, until: null } } });
  off.set('chatbot', true);
  assert.equal(off.result().total.min, 2000);
});

test('no estimator items gives empty true', () => {
  const none = make({ services: [] });
  assert.equal(none.items().length, 0);
  const r = plain(none.result());
  assert.equal(r.empty, true);
  assert.deepEqual(r.total, { min: 0, max: 0, open: false });
  assert.equal(r.label, UI['est.empty'].en);

  const hidden = make({ services: services().map((s) => ({ ...s, visible: false })) });
  assert.equal(hidden.items().length, 0);
  assert.equal(hidden.result().empty, true);

  const priceListOnly = make({ services: services().map((s) => ({ ...s, inEstimator: false })) });
  assert.equal(priceListOnly.items().length, 0);
  assert.equal(priceListOnly.result().empty, true);

  const fresh = make();
  assert.equal(fresh.result().empty, true, 'nothing selected is also empty');
  assert.equal(plain(fresh.result()).lines.length, 0);
});

test('arabic format uses ar symbol and starts-from phrase', () => {
  const pricing = pricingOf();
  assert.equal(formatPrice(pricing, 3000, 4000, 'range', 'ar', UI), '3,000 - 4,000 ريال');
  assert.equal(formatPrice(pricing, 5000, null, 'from', 'ar', UI), 'تبدأ من 5,000 ريال');
  assert.equal(formatPrice(pricing, 2000, 2000, 'fixed', 'ar', UI), '2,000 ريال');
  assert.equal(formatPrice(pricing, 0, 0, 'ask', 'ar', UI), 'تواصل لمعرفة السعر');
  // a fixed price of 0 is a free item; a zero range (an empty estimate) still reads 0
  assert.equal(formatPrice(pricing, 0, 0, 'fixed', 'ar', UI), 'مجاناً');
  assert.equal(formatPrice(pricing, 0, 0, 'fixed', 'en', UI), 'Free');
  assert.equal(formatPrice(pricing, 0, 0, 'range', 'ar', UI), '0 ريال');
  assert.equal(formatPrice(pricing, 3000, 4000, 'range', 'en', UI), '3,000 - 4,000 SAR');
  assert.equal(formatPrice(pricing, 5000, null, 'from', 'en', UI), 'From 5,000 SAR');
  assert.ok(!formatPrice(pricing, 1, 2, 'range', 'ar', UI).includes(String.fromCharCode(0x2013)), 'no en-dash');
  assert.ok(!formatPrice(pricing, 1, 2, 'range', 'ar', UI).includes(String.fromCharCode(0x2014)), 'no em-dash');

  const est = make({ lang: 'ar' });
  est.set('dashboard-medium', true);
  assert.equal(est.result().label, 'تبدأ من 5,000 ريال');
  assert.equal(item(est, 'dashboard-medium').title, 'لوحة متوسطة');
  assert.equal(item(est, 'pages').unit, 'للصفحة');
});

test('message lists lines then total', () => {
  const est = make();
  est.set('website-basic', true);
  est.set('pages', 3);
  est.set('chatbot', true);
  assert.equal(
    est.message(),
    [
      'Hello Ahmed,',
      '',
      'I would like a quote for:',
      '- Basic website: 3,000 - 4,000 SAR',
      '- Extra pages x3: 300 - 600 SAR',
      '- Chatbot: 2,000 SAR',
      '',
      'Estimated range: 5,300 - 6,600 SAR',
    ].join('\n'),
  );
  est.setLang('ar');
  const lines = est.message().split('\n');
  assert.equal(lines[0], 'مرحباً أحمد،');
  assert.equal(lines[2], 'أرغب في عرض سعر لما يلي:');
  assert.equal(lines[4], '- صفحات إضافية x3: 300 - 600 ريال');
  assert.equal(lines.at(-1), 'النطاق التقديري: 5,300 - 6,600 ريال');
});

// Ported from the retired tests/calculator.test.mjs: a single unit reads as the plain title, several carry "x n".
test('a quantity of one is listed without a multiplier, in the result lines and the message', () => {
  const est = make();
  est.set('pages', 1);
  est.set('features', 2);
  const lines = est.message().split('\n');
  assert.ok(lines.includes('- Extra pages: 100 - 200 SAR'), lines.join('|'));
  assert.ok(lines.includes('- Extra features x2: 400 - 600 SAR'), lines.join('|'));
  assert.deepEqual(plain(est.result().lines.map((l) => [l.id, l.qty])), [['pages', 1], ['features', 2]]);
});

test('requires cycle in data does not hang',{ timeout: 5000 }, () => {
  const cyc = [
    svc('r', { price: fixed(10) }),
    svc('a', { price: fixed(20), requires: ['r', 'b'] }),
    svc('b', { price: fixed(30), requires: ['a'] }),
    svc('self', { price: fixed(40), requires: ['self'] }),
    svc('x', { price: fixed(60), requires: ['y'], qty: qty() }),
    svc('y', { price: fixed(70), requires: ['x'], qty: qty() }),
  ];
  const est = make({ services: cyc });
  for (const id of ['a', 'b', 'self', 'x', 'y']) est.set(id, id === 'x' || id === 'y' ? 3 : true);
  assert.equal(est.result().empty, true, 'unsatisfiable items stay unselected');
  est.set('r', true);
  est.set('a', true);
  est.set('b', true);
  est.set('r', false);
  assert.ok(Array.isArray(est.items()));
  assert.equal(typeof est.result().total.min, 'number');
  assert.equal(typeof est.message(), 'string');
  est.reset();
  assert.equal(est.result().empty, true);
});

test('a requires id that is not in the services at all is dropped, the schema rejects it on save', () => {
  const est = make({ services: [svc('ghost-dep', { price: fixed(50), requires: ['does-not-exist'] })] });
  assert.equal(item(est, 'ghost-dep').disabled, false);
  assert.equal(est.set('ghost-dep', true), true);
});

// ---------- extras ----------

test('items expose kind, state and price labels', () => {
  const est = make();
  const ids = plain(est.items().map((i) => i.id));
  assert.deepEqual(ids, ['website-basic', 'website-full', 'pages', 'features', 'dashboard-standard', 'dashboard-medium', 'dashboard-large', 'sections', 'chatbot']);
  const basic = item(est, 'website-basic');
  assert.equal(basic.kind, 'choice');
  assert.equal(basic.group, 'website');
  assert.equal(basic.selected, false);
  assert.equal(basic.priceLabel, '3,000 - 4,000 SAR');
  assert.equal(basic.title, 'Basic website');
  assert.equal(basic.text, 'Text website-basic');
  const pages = item(est, 'pages');
  assert.equal(pages.kind, 'quantity');
  assert.equal(pages.unit, 'per page');
  assert.equal(pages.selected, 0);
  assert.deepEqual([pages.qtyMin, pages.qtyMax, pages.step], [0, 20, 1]);
  assert.equal(pages.priceLabel, '100 - 200 SAR');
  const bot = item(est, 'chatbot');
  assert.equal(bot.kind, 'toggle');
  assert.equal(bot.group, null);
  assert.equal(bot.unit, null);
  assert.equal(bot.disabled, false);
  assert.equal(item(est, 'dashboard-medium').priceLabel, 'From 5,000 SAR');
  assert.equal(item(est, 'sections').disabled, true);
});

test('reset, on and setLang keep state consistent', () => {
  const est = make();
  let calls = 0;
  const off = est.on(() => { calls += 1; });
  est.set('chatbot', true);
  assert.equal(calls, 1);
  est.set('chatbot', true);
  assert.equal(calls, 1, 'no notification when nothing changed');
  est.setLang('ar');
  assert.equal(calls, 2);
  assert.equal(item(est, 'chatbot').selected, true, 'language change keeps the selection');
  assert.equal(item(est, 'chatbot').title, 'روبوت محادثة');
  est.setLang('en');
  est.reset();
  assert.equal(est.result().empty, true);
  assert.equal(calls, 4);
  off();
  est.set('chatbot', true);
  assert.equal(calls, 4, 'unsubscribed listener is not called');
});

test('formatPrice honours position, decimals and built-in phrases', () => {
  const pricing = pricingOf({ currency: { position: 'before', decimals: 2, code: 'USD', symbol: T('$', 'دولار') } });
  assert.equal(formatPrice(pricing, 1234.5, 2000, 'range', 'en'), '$ 1,234.50 - 2,000.00');
  assert.equal(formatPrice(pricing, 500, null, 'from', 'ar'), 'تبدأ من دولار 500.00');
  assert.equal(formatPrice(pricing, 0, 0, 'ask', 'en'), 'Contact for price');
  assert.equal(formatPrice(pricing, 0, 0, 'ask', 'ar'), 'تواصل لمعرفة السعر');
  assert.equal(formatPrice(pricing, 500, null, undefined, 'en'), 'From $ 500.00', 'mode is inferred from a null max');
  assert.equal(formatPrice(pricing, 500, 500, undefined, 'en'), '$ 500.00');
  const est = create({ services: services(), pricing: pricingOf(), lang: 'ar' });
  est.set('dashboard-large', true);
  assert.equal(est.result().label, 'تبدأ من 6,000 ريال', 'phrases fall back when ui is absent');
  assert.equal(est.result().empty, false);
});
