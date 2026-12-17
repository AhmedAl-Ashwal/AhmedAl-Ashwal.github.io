import test from 'node:test';
import assert from 'node:assert/strict';
import '../shared/estimator.js';
import { defaultContent, validateContent } from '../lib/schema.mjs';
import {
  MODES,
  changePriceMode,
  defaultQty,
  duplicateService,
  groupSuggestions,
  moveService,
  newService,
  priceProblems,
  pricingWarnings,
  qtyProblems,
  removeService,
  repairGroups,
  requiredBy,
  requiresChoices,
  setPriceField,
  slugify,
  uniqueId,
  wouldCycle,
} from '../admin/js/lib/pricing-model.js';
import { plainPrice, summarizePricingChanges } from '../admin/js/lib/pricing-diff.js';

const clone = (v) => structuredClone(v);
const withServices = (services) => ({ ...defaultContent(), services });
const errorsOf = (doc) => validateContent(doc).errors.map((e) => `${e.path}: ${e.message}`);

const svc = (id, extra = {}) => ({ ...newService([], { title: { en: id, ar: id } }), id, ...extra });

test('new service has valid defaults and unique id', () => {
  const doc = defaultContent();
  const a = newService(doc.services);
  assert.equal(a.id, 'new-service');
  assert.deepEqual(a.price, { mode: 'ask', min: 0, max: null });
  const b = newService([...doc.services, a]);
  assert.equal(b.id, 'new-service-2');
  const c = newService([...doc.services, a, b], { title: { en: 'Consulting hour', ar: 'ساعة استشارة' } });
  assert.equal(c.id, 'consulting-hour');
  const ids = new Set(doc.services.map((s) => s.id));
  assert.equal(ids.has(a.id), false);

  const next = { ...doc, services: [...doc.services, a, b, c] };
  assert.deepEqual(errorsOf(next), []);
  assert.equal(new Set(next.services.map((s) => s.id)).size, next.services.length);

  // ids are slugs even for awkward titles; Arabic-only titles fall back to a safe id
  assert.equal(slugify('  Pages & Features!! '), 'pages-features');
  assert.equal(slugify('خدمة'), 'item');
  assert.equal(uniqueId('x', ['x', 'x-2']), 'x-3');
  assert.ok(uniqueId('a'.repeat(60), ['a'.repeat(40)]).length <= 40);
});

test('price mode transitions keep min and max valid', () => {
  const starts = [
    { mode: 'range', min: 3000, max: 4000 },
    { mode: 'fixed', min: 1000, max: 1000 },
    { mode: 'from', min: 5000, max: null },
    { mode: 'ask', min: 0, max: null },
    { mode: 'range', min: 500, max: 100 }, // already wrong
    { mode: 'range', min: -5, max: 20_000_000 }, // already wrong
  ];
  for (const from of starts) {
    for (const to of MODES) {
      const p = changePriceMode(from, to);
      assert.equal(p.mode, to);
      assert.deepEqual(priceProblems(p), [], `${from.mode} -> ${to}`);
      if (to === 'range') assert.ok(p.max >= p.min);
      if (to === 'fixed') assert.equal(p.max, p.min);
      if (to === 'from') assert.equal(p.max, null);
      if (to === 'ask') assert.ok(p.max === null || p.max >= p.min, `${from.mode} -> ask keeps ordered amounts`);
      const doc = withServices([svc('probe', { price: p })]);
      assert.deepEqual(errorsOf(doc).filter((e) => e.startsWith('services.0.price')), []);
    }
  }
  // "ask" keeps the amounts, so they come back after a trip through it even without memory (and after a save)
  for (const start of starts.slice(0, 3)) {
    const hidden = changePriceMode(start, 'ask');
    assert.deepEqual([hidden.min, hidden.max], [start.min, start.max], `${start.mode} -> ask`);
    assert.deepEqual(changePriceMode(hidden, start.mode), start, `${start.mode} -> ask -> ${start.mode}`);
  }
  // memory still wins for an item saved before amounts were kept (0/null)
  const memory = { min: 150, max: 250 };
  assert.deepEqual(changePriceMode({ mode: 'ask', min: 0, max: null }, 'range', memory), { mode: 'range', min: 150, max: 250 });
  assert.deepEqual(changePriceMode({ mode: 'ask', min: 0, max: null }, 'from', memory), { mode: 'from', min: 150, max: null });
  // unknown mode changes nothing
  assert.equal(changePriceMode({ mode: 'range', min: 1, max: 2 }, 'nope').mode, 'range');
  // editing: fixed keeps one amount; invalid typing is reported rather than hidden
  assert.deepEqual(setPriceField({ mode: 'fixed', min: 10, max: 10 }, 'min', 20), { mode: 'fixed', min: 20, max: 20 });
  assert.deepEqual(setPriceField({ mode: 'range', min: 10, max: 30 }, 'max', null), { mode: 'range', min: 10, max: null });
  assert.deepEqual(priceProblems({ mode: 'range', min: 500, max: 100 }), [{ field: 'max', code: 'order' }]);
  assert.deepEqual(priceProblems({ mode: 'range', min: 10, max: null }), [{ field: 'max', code: 'maxMissing' }]);
  assert.equal(priceProblems({ mode: 'fixed', min: -1, max: -1 })[0].code, 'negative');
  assert.equal(priceProblems({ mode: 'from', min: 10_000_001, max: null })[0].code, 'tooLarge');
  assert.equal(priceProblems({ mode: 'from', min: 1.5, max: null })[0].code, 'fraction');
  assert.deepEqual(priceProblems({ mode: 'ask', min: -9, max: 3 }), []);
});

test('quantity problems are explained by code', () => {
  assert.deepEqual(qtyProblems(defaultQty(20), 20), []);
  assert.equal(defaultQty(5).max, 5);
  assert.deepEqual(qtyProblems({ min: 1, max: 40, step: 1, default: 1 }, 20), [{ field: 'max', code: 'overLimit', limit: 20 }]);
  assert.deepEqual(qtyProblems({ min: 5, max: 2, step: 1, default: 5 }, 20), [{ field: 'max', code: 'order' }]);
  assert.deepEqual(qtyProblems({ min: 1, max: 5, step: 1, default: 9 }, 20), [{ field: 'default', code: 'defaultRange' }]);
  assert.deepEqual(qtyProblems({ min: 0, max: 5, step: 0, default: 0 }, 20), [{ field: 'step', code: 'step' }]);
  assert.deepEqual(qtyProblems(null), []);
});

test('requires picker excludes ids that would create a cycle', () => {
  const list = [svc('a'), svc('b', { requires: ['a'] }), svc('c', { requires: ['b'] }), svc('d')];
  const state = (id) => Object.fromEntries(requiresChoices(list, id).map((c) => [c.id, c.blocked ? 'blocked' : c.selected ? 'selected' : 'free']));
  // a is needed (through b) by c, so a cannot need b or c; d is free
  assert.deepEqual(state('a'), { b: 'blocked', c: 'blocked', d: 'free' });
  assert.deepEqual(state('b'), { a: 'selected', c: 'blocked', d: 'free' });
  assert.deepEqual(state('c'), { a: 'free', b: 'selected', d: 'free' });
  assert.deepEqual(state('d'), { a: 'free', b: 'free', c: 'free' });
  assert.equal(requiresChoices(list, 'a').some((c) => c.id === 'a'), false, 'an item is never offered itself');
  assert.equal(wouldCycle(list, 'a', 'c'), true);
  assert.equal(wouldCycle(list, 'a', 'a'), true);
  assert.equal(wouldCycle(list, 'd', 'c'), false);
  // every offered (not blocked) choice keeps the document free of cycles
  for (const id of list.map((s) => s.id)) {
    for (const choice of requiresChoices(list, id).filter((c) => !c.blocked)) {
      const next = list.map((s) => (s.id === id ? { ...s, requires: [...new Set([...s.requires, choice.id])] } : s));
      assert.deepEqual(errorsOf(withServices(next)).filter((e) => /cycle/.test(e)), [], `${id} needs ${choice.id}`);
    }
  }
  assert.deepEqual(requiredBy(list, 'a').map((s) => s.id), ['b']);
});

test('deleting a service cleans requires references', () => {
  const doc = defaultContent();
  const before = doc.services.find((s) => s.id === 'sections');
  assert.deepEqual(before.requires, ['dashboard-large']);
  const out = removeService(doc.services, 'dashboard-large');
  assert.equal(out.removed.id, 'dashboard-large');
  assert.deepEqual(out.cleaned, ['sections']);
  assert.deepEqual(out.services.find((s) => s.id === 'sections').requires, []);
  assert.equal(out.services.some((s) => s.id === 'dashboard-large'), false);
  assert.deepEqual(errorsOf(withServices(out.services)), []);
  assert.equal(doc.services.find((s) => s.id === 'sections').requires.length, 1, 'the input is not changed');

  // a group left without an estimator item is dissolved so the estimator is never broken
  const grouped = [svc('x', { group: 'g', inEstimator: true }), svc('y', { group: 'g', inEstimator: false })];
  assert.deepEqual(errorsOf(withServices(grouped)), []);
  const gone = removeService(grouped, 'x');
  assert.deepEqual(gone.dissolved, ['g']);
  assert.equal(gone.services[0].group, null);
  assert.deepEqual(errorsOf(withServices(gone.services)), []);
  const toggled = repairGroups(grouped.map((s) => (s.id === 'x' ? { ...s, inEstimator: false } : s)));
  assert.deepEqual(toggled.dissolved, ['g']);
  assert.deepEqual(errorsOf(withServices(toggled.services)), []);

  // unknown ids and ids nobody needs change nothing else
  assert.equal(removeService(doc.services, 'nope').removed, null);
  const free = removeService(doc.services, 'chatbot');
  assert.deepEqual(free.cleaned, []);
  assert.equal(free.services.length, doc.services.length - 1);
});

test('diff summary lists price changes, additions, removals and hides', () => {
  const before = defaultContent();
  // the default prices are all fixed; give the item a range price first so the range change is covered
  before.services.find((s) => s.id === 'website-basic').price = { mode: 'range', min: 3000, max: 4000 };
  const after = clone(before);
  const basic = after.services.find((s) => s.id === 'website-basic');
  basic.price = { mode: 'range', min: 3500, max: 4500 };
  after.services.find((s) => s.id === 'chatbot').visible = false;
  after.services = after.services.filter((s) => s.id !== 'content');
  after.services.push({ ...newService(after.services, { title: { en: 'Consulting hour', ar: 'ساعة استشارة' } }), price: { mode: 'range', min: 150, max: 250 }, unit: { en: 'per hour', ar: 'للساعة' } });
  after.pricing.vat = { ...after.pricing.vat, enabled: true, percent: 15 };
  after.pricing.discount = { ...after.pricing.discount, enabled: true, percent: 10, until: '2026-12-31' };

  const s = summarizePricingChanges(before, after);
  const text = s.items.map((i) => `${i.kind}|${i.text}`);
  assert.ok(text.includes('price|"Standard interface": price changed 3000-4000 to 3500-4500'), text.join('\n'));
  assert.ok(text.some((t) => t.startsWith('added|') && t.includes('Consulting hour') && t.includes('150-250')));
  assert.ok(text.some((t) => t.startsWith('removed|') && t.includes('Content preparation')));
  assert.ok(text.some((t) => t.startsWith('hidden|') && t.includes('Hidden "AI chatbot')));
  assert.ok(text.some((t) => t.includes('VAT turned on at 15%')));
  assert.ok(text.some((t) => t.includes('Discount turned on at 10% until 2026-12-31')));
  assert.equal(s.count, s.items.length);
  assert.equal(s.counts.price, 1, 'one price changed');
  assert.equal(s.counts.added, 1);
  assert.equal(s.counts.removed, 1);
  assert.equal(s.counts.hidden, 1);
  assert.equal(s.text.split('\n').length, s.count);
  assert.equal(s.empty, false);

  // nothing changed
  const same = summarizePricingChanges(before, clone(before));
  assert.equal(same.empty, true);
  assert.equal(same.count, 0);
  // shown again, reorder, details and the Arabic wording
  const moved = clone(before);
  moved.services = moveService(moved.services, 'chatbot', 'website-basic');
  moved.services[1].text = { en: 'x', ar: 'y' };
  const m = summarizePricingChanges(before, moved, { lang: 'ar' });
  assert.ok(m.items.some((i) => i.kind === 'order'));
  assert.ok(m.items.some((i) => i.kind === 'edited'));
  assert.ok(/[؀-ۿ]/.test(m.text));
  const back = summarizePricingChanges(after, before);
  assert.ok(back.items.some((i) => i.kind === 'shown'));
  // a caller can print amounts like the site does
  const custom = summarizePricingChanges(before, after, { formatPrice: (p) => `<${p.mode}:${p.min}>` });
  assert.ok(custom.items.some((i) => i.text.includes('<range:3000>') && i.text.includes('<range:3500>')));
  assert.equal(plainPrice({ mode: 'from', min: 5000, max: null }), 'from 5000');
  assert.equal(plainPrice({ mode: 'ask', min: 0, max: null }), 'on request');
  assert.equal(plainPrice({ mode: 'fixed', min: 1000, max: 1000 }), '1000');
});

test('group suggestions come from existing groups', () => {
  const doc = defaultContent();
  const groups = groupSuggestions(doc.services);
  assert.deepEqual(groups.map((g) => g.name), ['website', 'dashboard']);
  assert.deepEqual(groups.map((g) => g.count), [3, 3]);
  assert.deepEqual(groups.map((g) => g.estimatorCount), [3, 3]);
  assert.deepEqual(groupSuggestions([svc('a'), svc('b')]), [], 'items without a group suggest nothing');
  const extra = [...doc.services, svc('t', { group: 'tier' })];
  assert.deepEqual(groupSuggestions(extra).map((g) => g.name), ['website', 'dashboard', 'tier']);
  assert.deepEqual(groupSuggestions([]), []);
});

test('helpers keep a real document valid through add, duplicate, move, mode change and delete', () => {
  let doc = defaultContent();
  let services = doc.services;
  const added = { ...newService(services, { title: { en: 'Consulting hour', ar: 'ساعة استشارة' } }), price: changePriceMode({ mode: 'ask', min: 0, max: null }, 'range'), unit: { en: 'per hour', ar: 'للساعة' }, qty: { min: 1, max: 40, step: 1, default: 1 } };
  added.price = setPriceField(setPriceField(added.price, 'min', 150), 'max', 250);
  services = [...services, added];
  // quantity 40 is above the default ceiling of 20 until the global limit is raised
  assert.ok(errorsOf({ ...doc, services }).some((e) => e.startsWith(`services.${services.length - 1}.qty.max`)));
  assert.deepEqual(qtyProblems(added.qty, 20), [{ field: 'max', code: 'overLimit', limit: 20 }]);
  doc = { ...doc, services, pricing: { ...doc.pricing, maxQty: 40 } };
  assert.deepEqual(errorsOf(doc), []);

  const dup = duplicateService(doc.services, doc.services.length - 1);
  assert.equal(dup.id, 'consulting-hour-copy');
  assert.equal(dup.services[dup.services.length - 1].visible, false);
  assert.equal(dup.services.length, doc.services.length + 1);
  doc = { ...doc, services: moveService(dup.services, dup.id, 'website-basic') };
  assert.equal(doc.services[0].id, 'consulting-hour-copy');
  assert.deepEqual(errorsOf(doc), []);

  doc = { ...doc, services: removeService(doc.services, 'website-basic').services };
  assert.deepEqual(errorsOf(doc), []);
  assert.deepEqual(pricingWarnings(doc.services).filter((w) => w.code === 'neverAvailable'), []);
  assert.equal(duplicateService(doc.services, 999), null);

  // the engine the site uses accepts the edited document
  const est = globalThis.EstimatorEngine.create({ services: doc.services, pricing: doc.pricing, lang: 'en', ui: doc.ui });
  assert.ok(est.items().some((i) => i.id === 'consulting-hour'));
  est.set('consulting-hour', 4);
  assert.equal(est.result().lines[0].min, 600);
  assert.equal(est.result().lines[0].max, 1000);
});

test('warnings flag items a customer could never pick', () => {
  const list = [svc('base', { inEstimator: false }), svc('addon', { requires: ['base'], price: { mode: 'fixed', min: 10, max: 10 } }), svc('zero', { price: { mode: 'range', min: 0, max: 0 } }), svc('free', { price: { mode: 'fixed', min: 0, max: 0 } })];
  const codes = pricingWarnings(list).map((w) => `${w.id}:${w.code}`);
  assert.deepEqual(codes, ['addon:neverAvailable', 'zero:zeroPrice'], 'a fixed 0 is a deliberate free item');
  assert.deepEqual(pricingWarnings(defaultContent().services), []);
});
