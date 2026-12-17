import test from 'node:test';
import assert from 'node:assert/strict';
import { validateContent, defaultContent, migrate, THEME_IDS, SECTION_IDS, isSafeUrl } from '../lib/schema.mjs';

const has = (r, path) => r.errors.some((e) => e.path === path);
const check = (mutate) => {
  const doc = defaultContent();
  mutate(doc);
  return validateContent(doc);
};
const svc = (doc, id) => doc.services.find((s) => s.id === id);
const svcAt = (id) => defaultContent().services.findIndex((s) => s.id === id);
// the default prices are all fixed (min = max); tests about ranges set a range price first
const asRange = (doc, id, min = 100, max = 200) => { svc(doc, id).price = { mode: 'range', min, max }; };

test('defaultContent validates with no errors', () => {
  const r = validateContent(defaultContent());
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
});

test('the normalised default content equals the default content (idempotent)', () => {
  assert.deepEqual(validateContent(defaultContent()).content, defaultContent());
});

test('defaultContent returns a fresh copy each time', () => {
  const a = defaultContent();
  a.profile.email = 'changed@example.com';
  assert.notEqual(defaultContent().profile.email, 'changed@example.com');
});

test('THEME_IDS lists the nine themes in the fixed order', () => {
  assert.deepEqual([...THEME_IDS], ['ledger', 'guilloche', 'bench', 'cinematic', 'blueprint', 'broadside', 'desktop', 'neon', 'aurora']);
  assert.deepEqual(defaultContent().themes.enabled, [...THEME_IDS]);
});

test('rejects javascript: url in profile.github', () => {
  const r = check((d) => { d.profile.github = 'javascript:alert(1)'; });
  assert.equal(r.ok, false);
  assert.ok(has(r, 'profile.github'));
});

test('url allow-list: http, https, mailto and tel pass; script-like schemes fail', () => {
  for (const ok of ['https://example.com/a', 'http://example.com', 'mailto:a@b.co', 'tel:+967774007288']) assert.equal(isSafeUrl(ok), true, ok);
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', 'data:text/html,hi', 'vbscript:x', 'file:///etc/passwd', '//evil.example', 'https://exa mple.com', ' https://example.com ']) assert.equal(isSafeUrl(bad), false, bad);
});

test('whatsapp must be digits only and email must look like an address', () => {
  assert.ok(has(check((d) => { d.profile.whatsapp = '+967 774'; }), 'profile.whatsapp'));
  assert.ok(has(check((d) => { d.profile.whatsapp = 'javascript:1'; }), 'profile.whatsapp'));
  assert.ok(has(check((d) => { d.profile.email = 'not-an-email'; }), 'profile.email'));
  assert.equal(check((d) => { d.profile.whatsapp = '967774007288'; }).ok, true);
});

test('rejects duplicate project ids', () => {
  const r = check((d) => { d.projects[2].id = d.projects[0].id; });
  assert.equal(r.ok, false);
  assert.ok(has(r, 'projects.2.id'));
});

test('rejects stack id not in skills', () => {
  const r = check((d) => { d.projects[2].stack[1] = 'no-such-skill'; });
  assert.equal(r.ok, false);
  assert.ok(has(r, 'projects.2.stack.1'));
});

test('rejects a skill whose domain does not exist', () => {
  const r = check((d) => { d.skills[0].domain = 'nope'; });
  assert.ok(has(r, 'skills.0.domain'));
});

test('rejects duplicate ids in domains, skills and services', () => {
  assert.ok(has(check((d) => { d.domains[1].id = d.domains[0].id; }), 'domains.1.id'));
  assert.ok(has(check((d) => { d.skills[1].id = d.skills[0].id; }), 'skills.1.id'));
  assert.ok(has(check((d) => { d.services[1].id = d.services[0].id; }), 'services.1.id'));
});

test('service ids must be slug-safe', () => {
  assert.ok(has(check((d) => { d.services[0].id = 'Bad Id!'; }), 'services.0.id'));
});

test('rejects requires cycle', () => {
  const r = check((d) => {
    svc(d, 'dashboard-large').requires = ['sections'];
  });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /cycle/i.test(e.message)));
});

test('rejects a requires id that does not exist and a self-requirement', () => {
  assert.ok(check((d) => { svc(d, 'sections').requires = ['ghost']; }).errors.some((e) => e.path.startsWith('services.') && e.path.includes('requires')));
  assert.ok(check((d) => { svc(d, 'sections').requires = ['sections']; }).errors.some((e) => /itself|cycle/i.test(e.message)));
});

test('warns, but does not fail, when requires points at an item that is hidden or not in the estimator', () => {
  const hiddenWarnings = (r) => r.warnings.filter((w) => /requires an item that is hidden or not in the estimator/.test(w.message));
  assert.deepEqual(hiddenWarnings(validateContent(defaultContent())), []);
  const at = defaultContent().services.findIndex((s) => s.id === 'sections');
  for (const patch of [{ visible: false }, { inEstimator: false }]) {
    const r = check((d) => { Object.assign(svc(d, 'dashboard-large'), patch); });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.deepEqual(hiddenWarnings(r).map((w) => w.path), [`services.${at}.requires.0`], JSON.stringify(patch));
  }
});

test('rejects min>max', () => {
  const r = check((d) => { asRange(d, 'pages'); svc(d, 'pages').price.min = 300; });
  assert.equal(r.ok, false);
  assert.ok(has(r, `services.${svcAt('pages')}.price.max`) || has(r, `services.${svcAt('pages')}.price.min`));
});

test('range prices need a maximum; fixed, from and ask are normalised', () => {
  assert.ok(check((d) => { asRange(d, 'pages'); svc(d, 'pages').price.max = null; }).errors.length > 0);
  const r = check((d) => {
    svc(d, 'pages').price = { mode: 'fixed', min: 150, max: 99999 };
    svc(d, 'features').price = { mode: 'from', min: 200, max: 300 };
    svc(d, 'chatbot').price = { mode: 'ask', min: 50, max: 60 };
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.content.services.find((s) => s.id === 'pages').price, { mode: 'fixed', min: 150, max: 150 });
  assert.deepEqual(r.content.services.find((s) => s.id === 'features').price, { mode: 'from', min: 200, max: null });
  assert.deepEqual(r.content.services.find((s) => s.id === 'chatbot').price, { mode: 'ask', min: 50, max: 60 }, 'ask keeps its amounts');
});

test('ask keeps valid amounts for later and drops invalid ones without an error', () => {
  const askOf = (price) => {
    const r = check((d) => { svc(d, 'pages').price = { mode: 'ask', ...price }; });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    return r.content.services.find((s) => s.id === 'pages').price;
  };
  assert.deepEqual(askOf({ min: 3000, max: null }), { mode: 'ask', min: 3000, max: null });
  assert.deepEqual(askOf({ min: 500, max: 100 }), { mode: 'ask', min: 500, max: null }, 'max below min is dropped');
  assert.deepEqual(askOf({ min: -5, max: 10 }), { mode: 'ask', min: 0, max: 10 });
  assert.deepEqual(askOf({ min: 1.5, max: 20_000_000 }), { mode: 'ask', min: 0, max: null });
});

test('a missing, null or non-numeric price.min is an error unless the mode is ask', () => {
  const pathOf = (d) => `services.${d.services.findIndex((s) => s.id === 'pages')}.price.min`;
  for (const mode of ['range', 'fixed', 'from']) {
    for (const bad of [undefined, null, '', 'abc', NaN, {}]) {
      const r = check((d) => {
        const price = { mode, max: mode === 'range' ? 300 : null };
        if (bad !== undefined) price.min = bad;
        svc(d, 'pages').price = price;
      });
      const e = r.errors.filter((x) => x.path === pathOf(defaultContent()));
      assert.equal(r.ok, false, `${mode} ${String(bad)}`);
      assert.equal(e.length, 1, `${mode} ${String(bad)}: ${JSON.stringify(r.errors)}`);
      assert.equal(e[0].message, 'Enter a price.');
    }
  }
  for (const bad of [undefined, null, 'abc']) {
    const r = check((d) => { svc(d, 'pages').price = { mode: 'ask', min: bad, max: bad }; });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.deepEqual(r.content.services.find((s) => s.id === 'pages').price, { mode: 'ask', min: 0, max: null });
  }
  assert.equal(check((d) => { svc(d, 'pages').price = { mode: 'fixed', min: 0, max: null }; }).ok, true, 'zero is a price');
});

test('prices are non-negative integers up to 10,000,000', () => {
  assert.ok(check((d) => { asRange(d, 'pages'); svc(d, 'pages').price.min = -1; }).errors.length > 0);
  assert.ok(check((d) => { asRange(d, 'pages'); svc(d, 'pages').price.min = 10.5; }).errors.length > 0);
  assert.ok(check((d) => { asRange(d, 'pages'); svc(d, 'pages').price.max = 10000001; }).errors.length > 0);
  assert.ok(check((d) => { svc(d, 'pages').price.mode = 'bogus'; }).errors.some((e) => e.path === `services.${svcAt('pages')}.price.mode`));
  assert.equal(check((d) => { asRange(d, 'pages'); svc(d, 'pages').price.max = 10000000; }).ok, true);
});

test('rejects qty default outside min..max', () => {
  const r = check((d) => { svc(d, 'pages').qty.default = 25; });
  assert.equal(r.ok, false);
  assert.ok(has(r, `services.${svcAt('pages')}.qty.default`));
  assert.ok(has(check((d) => { svc(d, 'pages').qty.default = -1; }), `services.${svcAt('pages')}.qty.default`));
});

test('qty max may not exceed pricing.maxQty and min may not exceed max', () => {
  assert.ok(has(check((d) => { svc(d, 'pages').qty.max = 21; }), `services.${svcAt('pages')}.qty.max`));
  assert.equal(check((d) => { d.pricing.maxQty = 50; svc(d, 'pages').qty.max = 50; }).ok, true);
  assert.ok(check((d) => { svc(d, 'pages').qty.min = 5; svc(d, 'pages').qty.max = 4; svc(d, 'pages').qty.default = 5; }).errors.length > 0);
  assert.ok(check((d) => { svc(d, 'pages').qty.step = 0; }).errors.length > 0);
});

test('a group needs at least one estimator item', () => {
  const r = check((d) => {
    svc(d, 'website-basic').inEstimator = false;
    svc(d, 'website-full').inEstimator = false;
    svc(d, 'website-pro').inEstimator = false;
  });
  assert.ok(r.errors.some((e) => /estimator/i.test(e.message)));
});

test('pricing: vat and discount percent are 0-100, rounding is one of the allowed steps, dates are real', () => {
  assert.ok(has(check((d) => { d.pricing.vat.percent = 101; }), 'pricing.vat.percent'));
  assert.ok(has(check((d) => { d.pricing.vat.percent = -1; }), 'pricing.vat.percent'));
  assert.ok(has(check((d) => { d.pricing.discount.percent = 100.5; }), 'pricing.discount.percent'));
  assert.ok(has(check((d) => { d.pricing.rounding = 7; }), 'pricing.rounding'));
  assert.ok(has(check((d) => { d.pricing.discount.until = '2026-02-30'; }), 'pricing.discount.until'));
  assert.ok(has(check((d) => { d.pricing.currency.position = 'middle'; }), 'pricing.currency.position'));
  assert.equal(check((d) => { d.pricing.discount.until = '2026-12-31'; d.pricing.discount.percent = 10; d.pricing.rounding = 50; }).ok, true);
});

test('drops unknown keys', () => {
  const r = check((d) => {
    d.evil = { x: 1 };
    d.profile.extra = 'zzz';
    d.projects[0].note = 'zzz';
    d.services[0].legacy = 1;
    d.pricing.currency.flag = true;
  });
  assert.equal(r.ok, true);
  assert.equal('evil' in r.content, false);
  assert.equal('extra' in r.content.profile, false);
  assert.equal('note' in r.content.projects[0], false);
  assert.equal('legacy' in r.content.services[0], false);
  assert.equal('flag' in r.content.pricing.currency, false);
});

test('rejects themes.default not in enabled unless random', () => {
  assert.ok(has(check((d) => { d.themes.enabled = ['ledger', 'neon']; d.themes.default = 'aurora'; }), 'themes.default'));
  assert.equal(check((d) => { d.themes.enabled = ['ledger', 'neon']; d.themes.default = 'random'; }).ok, true);
  assert.ok(has(check((d) => { d.themes.enabled = []; }), 'themes.enabled'));
  assert.ok(check((d) => { d.themes.enabled = ['ledger', 'ghost']; d.themes.default = 'ledger'; }).errors.some((e) => e.path.startsWith('themes.enabled')));
  assert.ok(has(check((d) => { d.themes.default = 'ghost'; }), 'themes.default'));
});

test('strings over cap are rejected', () => {
  const r = check((d) => { d.projects[0].name.en = 'x'.repeat(161); });
  assert.equal(r.ok, false);
  assert.ok(has(r, 'projects.0.name.en'));
  assert.ok(has(check((d) => { d.about.p1.ar = 'y'.repeat(2001); }), 'about.p1.ar'));
  assert.equal(check((d) => { d.about.p1.ar = 'y'.repeat(2000); }).ok, true);
});

test('strings are trimmed in the normalised content', () => {
  const r = check((d) => { d.profile.name.en = '  Ahmed  '; });
  assert.equal(r.content.profile.name.en, 'Ahmed');
});

test('required text needs both languages; optional text only warns', () => {
  assert.ok(has(check((d) => { d.hero.title.ar = '   '; }), 'hero.title.ar'));
  const r = check((d) => { d.pricing.notes = { en: 'Only English', ar: '' }; });
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.path === 'pricing.notes.ar'));
});

test('script tags in text are rejected', () => {
  const r = check((d) => { d.about.p1.en = 'Hello <script>alert(1)</script>'; });
  assert.ok(has(r, 'about.p1.en'));
});

test('sections: ids limited to the six sections, no duplicates, missing ones are appended', () => {
  assert.deepEqual([...SECTION_IDS], ['about', 'skills', 'projects', 'log', 'services', 'contact']);
  assert.ok(has(check((d) => { d.sections[0].id = 'hero'; }), 'sections.0.id'));
  assert.ok(has(check((d) => { d.sections[1].id = 'about'; }), 'sections.1.id'));
  const r = check((d) => { d.sections = [{ id: 'contact', visible: false }, { id: 'about', visible: true }]; });
  assert.equal(r.ok, true);
  assert.deepEqual(r.content.sections.map((s) => s.id), ['contact', 'about', 'skills', 'projects', 'log', 'services']);
  assert.equal(r.content.sections[0].visible, false);
});

test('themeTokens: values are #rgb or #rrggbb and keys are css custom properties of known themes', () => {
  const ok = check((d) => { d.themeTokens = { ledger: { '--paper': '#EEF2F9', '--ink': '#abc' } }; });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.content.themeTokens.ledger, { '--paper': '#eef2f9', '--ink': '#abc' });
  assert.ok(has(check((d) => { d.themeTokens = { ledger: { '--paper': 'red' } }; }), 'themeTokens.ledger.--paper'));
  assert.ok(has(check((d) => { d.themeTokens = { ledger: { '--paper': 'url(javascript:1)' } }; }), 'themeTokens.ledger.--paper'));
  assert.ok(check((d) => { d.themeTokens = { ledger: { paper: '#fff' } }; }).errors.length > 0);
  assert.equal('ghost' in check((d) => { d.themeTokens = { ghost: { '--a': '#fff' } }; }).content.themeTokens, false);
});

test('themeTokens keys must be tokens the theme declares when the theme manifest is supplied', () => {
  const themeUi = { ledger: { ui: {}, tokens: [{ var: '--paper', label: { en: 'Paper', ar: 'ورق' }, default: '#eef2f9' }] } };
  const doc = defaultContent();
  doc.themeTokens = { ledger: { '--paper': '#fff', '--other': '#000' } };
  const r = validateContent(doc, { themeUi });
  assert.ok(has(r, 'themeTokens.ledger.--other'));
  assert.equal(has(r, 'themeTokens.ledger.--paper'), false);
});

test('themeText keeps only known themes and non-empty overrides', () => {
  const r = check((d) => {
    d.themeText = { ledger: { greeting: { en: 'Hi', ar: 'اهلا' }, empty: { en: '', ar: '' } }, ghost: { a: { en: 'x', ar: 'y' } } };
  });
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.content.themeText), ['ledger']);
  assert.deepEqual(Object.keys(r.content.themeText.ledger), ['greeting']);
});

test('privacy mode and retention are validated', () => {
  assert.ok(has(check((d) => { d.privacy.mode = 'spy'; }), 'privacy.mode'));
  assert.ok(has(check((d) => { d.privacy.retentionDays = 0; }), 'privacy.retentionDays'));
  assert.equal(check((d) => { d.privacy.mode = 'optin'; d.privacy.retentionDays = 30; }).ok, true);
});

test('timeline dates and status flag are validated', () => {
  assert.ok(has(check((d) => { d.log[0].from = 'last year'; }), 'log.0.from'));
  assert.ok(has(check((d) => { d.status.on = 'yes'; }), 'status.on'));
});

test('errors carry a path and a plain-English message', () => {
  const r = check((d) => { d.projects[2].stack[1] = 'no-such-skill'; });
  const e = r.errors.find((x) => x.path === 'projects.2.stack.1');
  assert.ok(e);
  assert.equal(typeof e.message, 'string');
  assert.ok(e.message.length > 10);
  assert.deepEqual(Object.keys(e).sort(), ['message', 'path']);
});

test('normalised content is returned even when invalid and the input is not mutated', () => {
  const doc = defaultContent();
  doc.profile.github = 'javascript:alert(1)';
  doc.junk = 1;
  const snapshot = JSON.stringify(doc);
  const r = validateContent(doc);
  assert.equal(r.ok, false);
  assert.equal(JSON.stringify(doc), snapshot);
  assert.equal('junk' in r.content, false);
  assert.equal(typeof r.content.projects[0].id, 'string');
});

test('garbage input does not throw', () => {
  for (const bad of [null, undefined, 42, 'x', [], {}]) {
    const r = validateContent(bad);
    assert.equal(r.ok, false, String(bad));
    assert.ok(Array.isArray(r.errors) && r.errors.length > 0);
    assert.equal(typeof r.content, 'object');
  }
  const r = check((d) => { d.projects = 'no'; d.services = [null, 3]; d.skills = {}; });
  assert.equal(r.ok, false);
});

test('empty lists are valid: no projects, no services, no skills', () => {
  const r = check((d) => { d.projects = []; d.services = []; d.skills = []; d.domains = []; d.log = []; });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test('forty projects and forty services are accepted', () => {
  const r = check((d) => {
    const p = d.projects[0];
    d.projects = Array.from({ length: 40 }, (_, i) => ({ ...structuredClone(p), id: 'p' + i, code: 'AA-WEB-' + String(i).padStart(2, '0') }));
    d.services = Array.from({ length: 40 }, (_, i) => ({ ...structuredClone(d.services[0]), id: 's' + i, group: null }));
  });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test('migrate adds missing new keys to an old document', () => {
  const old = defaultContent();
  for (const k of ['v', 'updatedAt', 'seo', 'sections', 'themes', 'privacy', 'skills', 'courses', 'languages', 'pricing', 'ui', 'themeText', 'themeTokens']) delete old[k];
  delete old.profile.title;
  delete old.profile.guidePdf;
  old.status = { available: old.status.available };
  old.projects.forEach((p) => { delete p.detail; delete p.visible; });
  old.log = old.log.map((e) => ({ from: e.from, to: e.to, title: e.title, org: e.org }));
  old.profile.name.en = 'Kept Name';
  const m = migrate(old);
  assert.equal(m.v, 1);
  assert.equal(m.profile.name.en, 'Kept Name');
  for (const k of ['seo', 'sections', 'themes', 'privacy', 'skills', 'courses', 'languages', 'pricing', 'ui', 'themeText', 'themeTokens']) assert.ok(k in m, k);
  assert.equal(m.status.on, true);
  assert.ok(m.profile.title.en && typeof m.profile.guidePdf === 'string');
  assert.ok(m.projects.every((p) => p.visible === true && p.detail && p.detail.context));
  assert.ok(m.log.every((e) => e.points && typeof e.edu === 'boolean'));
  assert.equal(validateContent(m).ok, true, JSON.stringify(validateContent(m).errors));
  assert.equal('v' in old, false, 'the input is not mutated');
});

test('migrate converts the prototype services (min, max, unit key) to price items', () => {
  const old = defaultContent();
  old.services = [
    { id: 'website', code: 'PKG-WEB', min: 3000, max: 4000, unit: null, title: { en: 'Website', ar: 'موقع' }, text: { en: 'A site.', ar: 'موقع.' } },
    { id: 'pages', code: 'ADD-PG', min: 100, max: 200, unit: 'page', title: { en: 'Pages', ar: 'صفحات' }, text: { en: 'Pages.', ar: 'صفحات.' } },
    { id: 'ai', code: 'AI-01', min: 2000, max: 2000, title: { en: 'Bot', ar: 'بوت' }, text: { en: 'Bot.', ar: 'بوت.' } },
    { id: 'dashboard-large', code: 'DSH-L3', min: 6000, max: null, title: { en: 'Large', ar: 'كبيرة' }, text: { en: 'Large.', ar: 'كبيرة.' } },
  ];
  const m = migrate(old);
  const by = Object.fromEntries(m.services.map((s) => [s.id, s]));
  assert.deepEqual(by.website.price, { mode: 'range', min: 3000, max: 4000 });
  assert.deepEqual(by.ai.price, { mode: 'fixed', min: 2000, max: 2000 });
  assert.deepEqual(by['dashboard-large'].price, { mode: 'from', min: 6000, max: null });
  assert.equal(by.pages.unit.en, 'per page');
  assert.equal('min' in by.pages, false);
  assert.equal(validateContent(m).ok, true, JSON.stringify(validateContent(m).errors));
});

test('migrate keeps a current document unchanged', () => {
  assert.deepEqual(migrate(defaultContent()), defaultContent());
});

test('a document saved by a newer version is rejected, and migrate does not hide it', () => {
  for (const v of [2, 7, 1.5]) {
    const doc = { ...defaultContent(), v };
    assert.equal(migrate(doc).v, v, 'migrate leaves a newer version alone');
    for (const r of [validateContent(doc), validateContent(migrate(doc))]) {
      assert.equal(r.ok, false);
      assert.deepEqual(r.errors.filter((e) => e.path === 'v'), [{ path: 'v', message: 'This document was saved by a newer version of the site.' }]);
    }
  }
  assert.equal(migrate({ ...defaultContent(), v: 2 }).v, 2);
  for (const v of [undefined, 0, 1, '2', null]) {
    const doc = defaultContent();
    if (v === undefined) delete doc.v;
    else doc.v = v;
    assert.equal(migrate(doc).v, 1, `v ${String(v)} is normalised to 1`);
  }
});
