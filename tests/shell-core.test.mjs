// Shell core (shared/shell.js) and stress content (shared/stress-content.js), run in node:vm with a stub DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const SHELL_SRC = read('shared/shell.js');
const STRESS_SRC = read('shared/stress-content.js');
const ESTIMATOR_PATH = path.join(root, 'shared', 'estimator.js');
const HAS_ESTIMATOR = fs.existsSync(ESTIMATOR_PATH);
const NO_ESTIMATOR = 'shared/estimator.js does not exist yet (Task 2); re-run once it lands';

// ---------- stub DOM ----------
function makeNode(tag) {
  const n = {
    tagName: String(tag).toUpperCase(),
    children: [],
    attrs: {},
    textContent: '',
    appendChild(c) { n.children.push(c); return c; },
    setAttribute(k, v) { n.attrs[k] = v; },
  };
  // Any HTML parsing path must fail the test loudly.
  for (const p of ['innerHTML', 'outerHTML']) {
    Object.defineProperty(n, p, { get() { throw new Error(p + ' read'); }, set() { throw new Error(p + ' used'); } });
  }
  n.insertAdjacentHTML = () => { throw new Error('insertAdjacentHTML used'); };
  return n;
}

function makeEnv(opts = {}) {
  const {
    href = 'http://localhost/themes/cinematic/', search = '', dnt = null, ls = {}, cookie = '',
    themeId = 'cinematic', site, themes, themeUi, themeTokens, withCookieWrites = true, lsBlocked = false,
  } = opts;
  const jar = new Map();
  for (const part of cookie.split(';').map((s) => s.trim()).filter(Boolean)) {
    const i = part.indexOf('=');
    jar.set(part.slice(0, i), part.slice(i + 1));
  }
  const cookieWrites = [];
  const store = new Map(Object.entries(ls));
  const listeners = {};
  const u = new URL(href);
  const styleProps = new Map();
  const sandbox = {
    console,
    location: {
      href, search: search || u.search, hostname: u.hostname, pathname: u.pathname, origin: u.origin, protocol: u.protocol,
    },
    navigator: { doNotTrack: dnt },
    localStorage: lsBlocked ? undefined : {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    document: {
      readyState: 'complete',
      currentScript: { dataset: { id: themeId }, getAttribute: () => themeId },
      documentElement: {
        lang: '', dir: '',
        style: {
          setProperty: (k, v) => styleProps.set(k, v),
          removeProperty: (k) => styleProps.delete(k),
          getPropertyValue: (k) => styleProps.get(k) || '',
        },
      },
      createElement: makeNode,
      createDocumentFragment: () => makeNode('#fragment'),
      addEventListener() {},
      get cookie() { return [...jar].map(([k, v]) => k + '=' + v).join('; '); },
      set cookie(raw) {
        if (withCookieWrites) cookieWrites.push(raw);
        const [pair, ...attrs] = raw.split(';').map((s) => s.trim());
        const i = pair.indexOf('=');
        const name = pair.slice(0, i);
        const age = attrs.find((a) => /^max-age=/i.test(a));
        if (age && Number(age.split('=')[1]) <= 0) jar.delete(name); else jar.set(name, pair.slice(i + 1));
      },
    },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
  };
  if (lsBlocked) {
    Object.defineProperty(sandbox, 'localStorage', { get() { throw new Error('storage blocked'); } });
  }
  sandbox.window = sandbox;
  if (site !== undefined) sandbox.SITE = site;
  if (themes !== undefined) sandbox.THEMES = themes;
  if (themeUi !== undefined) sandbox.THEME_UI = themeUi;
  if (themeTokens !== undefined) sandbox.THEME_TOKENS = themeTokens;
  const ctx = vm.createContext(sandbox);
  return {
    ctx, sandbox, cookieWrites, jar, store, styleProps, listeners,
    run(src, filename) { return vm.runInContext(src, ctx, { filename }); },
    loadShell() { vm.runInContext(SHELL_SRC, ctx, { filename: 'shell.js' }); return ctx; },
    loadStress() { vm.runInContext(STRESS_SRC, ctx, { filename: 'stress-content.js' }); return ctx; },
    loadEstimator() { vm.runInContext(fs.readFileSync(ESTIMATOR_PATH, 'utf8'), ctx, { filename: 'estimator.js' }); },
    message(data, origin = u.origin) { (listeners.message || []).forEach((fn) => fn({ data, origin })); },
  };
}

// Plain-data helper so assertions do not trip over vm-realm prototypes.
const plain = (v) => JSON.parse(JSON.stringify(v));

function walkText(n, out = []) {
  if (n.textContent) out.push({ tag: n.tagName, text: n.textContent });
  (n.children || []).forEach((c) => walkText(c, out));
  return out;
}

const P = (en, ar) => ({ en, ar });
function baseSite(extra = {}) {
  return {
    profile: { name: P('Ahmed', 'أحمد'), email: 'me@example.com', whatsapp: '967700000000' },
    nav: { about: P('About', 'نبذة'), skills: P('Skills', 'المهارات'), projects: P('Projects', 'المشاريع'), log: P('Experience', 'الخبرة'), services: P('Services', 'الخدمات'), contact: P('Contact', 'تواصل') },
    skills: [{ id: 'frappe', name: P('Frappe', 'فرابي'), domain: 'erp' }],
    pricing: { currency: { code: 'SAR', symbol: P('SAR', 'ر.س'), position: 'before', decimals: 0 }, rounding: 1, maxQty: 20 },
    services: [],
    ...extra,
  };
}

// ---------- tests ----------
test('sections() hides sections with visible:false and keeps order', () => {
  const env = makeEnv({
    site: baseSite({ sections: [{ id: 'contact', visible: true }, { id: 'projects', visible: false }, { id: 'about', visible: true }, { id: 'services', visible: false }, { id: 'log' }] }),
  });
  env.loadShell();
  const out = plain(env.sandbox.SHELL.sections());
  assert.deepEqual(out.map((s) => s.id), ['contact', 'about', 'log']);
  assert.deepEqual(out[0].label, P('Contact', 'تواصل'));
});

test('sections() falls back to the six default ids when SITE.sections is missing', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  assert.deepEqual(plain(env.sandbox.SHELL.sections()).map((s) => s.id), ['about', 'skills', 'projects', 'log', 'services', 'contact']);
  env.sandbox.SITE.sections = [];
  assert.deepEqual(plain(env.sandbox.SHELL.sections()), []);
});

test('ui(key) prefers themeText then THEME_UI then key', () => {
  const env = makeEnv({
    themeId: 'ledger',
    site: baseSite({ themeText: { ledger: { 'btn.go': P('Go now', 'انطلق الآن') }, neon: { 'btn.go': P('Neon go', 'نيون') } } }),
    themeUi: { 'btn.go': P('Go', 'اذهب'), 'btn.stop': P('Stop', 'قف') },
  });
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  assert.equal(SHELL.theme, 'ledger');
  assert.equal(SHELL.ui('btn.go'), 'Go now'); // override of this theme only
  assert.equal(SHELL.ui('btn.stop'), 'Stop'); // THEME_UI default
  assert.equal(SHELL.ui('btn.missing'), 'btn.missing'); // key itself
  OPT.set('ar');
  assert.equal(SHELL.ui('btn.go'), 'انطلق الآن');
  assert.equal(SHELL.ui('btn.stop'), 'قف');
  assert.equal(SHELL.ui('constructor'), 'constructor'); // prototype keys are not content
});

test('skillName falls back to the id', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  assert.equal(SHELL.skillName('frappe'), 'Frappe');
  assert.equal(SHELL.skillName('unknown-skill'), 'unknown-skill');
  OPT.set('ar');
  assert.equal(SHELL.skillName('frappe'), 'فرابي');
  delete env.sandbox.SITE.skills;
  assert.equal(SHELL.skillName('frappe'), 'frappe');
});

test('price delegates to EstimatorEngine.formatPrice(pricing, min, max, mode, lang, ui)', () => {
  const env = makeEnv({ site: baseSite({ ui: { 'est.ask': P('Ask me', 'اسألني') } }) });
  env.sandbox.EstimatorEngine = { formatPrice: (...a) => 'P:' + JSON.stringify(a) };
  env.loadShell();
  const { SHELL, OPT, SITE } = env.sandbox;
  assert.deepEqual(JSON.parse(SHELL.price(100, 200, 'range').slice(2)), [plain(SITE.pricing), 100, 200, 'range', 'en', plain(SITE.ui)]);
  OPT.set('ar');
  // JSON turns the undefined mode into null
  assert.deepEqual(JSON.parse(SHELL.price(500).slice(2)), [plain(SITE.pricing), 500, null, null, 'ar', plain(SITE.ui)]);
});

test('price still answers when EstimatorEngine is missing', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  assert.equal(SHELL.price(0, null, 'ask'), 'Contact for price');
  assert.equal(SHELL.price(3000, 4000, 'range'), 'SAR 3,000 - SAR 4,000');
  OPT.set('ar');
  assert.equal(SHELL.price(5000, null, 'from'), 'تبدأ من ر.س 5,000');
});

test('price formats range fixed from ask in en and ar', { skip: HAS_ESTIMATOR ? false : NO_ESTIMATOR }, () => {
  const env = makeEnv({ site: baseSite() });
  env.loadEstimator();
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  const en = {
    range: SHELL.price(3000, 4000, 'range'),
    fixed: SHELL.price(1000, null, 'fixed'),
    from: SHELL.price(5000, null, 'from'),
    ask: SHELL.price(0, null, 'ask'),
  };
  assert.match(en.range, /3,?000/);
  assert.match(en.range, /4,?000/);
  assert.match(en.fixed, /1,?000/);
  assert.match(en.from, /From/);
  assert.match(en.from, /5,?000/);
  assert.match(en.ask, /Contact for price/);
  OPT.set('ar');
  const ar = {
    range: SHELL.price(3000, 4000, 'range'),
    from: SHELL.price(5000, null, 'from'),
    ask: SHELL.price(0, null, 'ask'),
  };
  assert.match(ar.range, /ر\.س/);
  assert.match(ar.from, /تبدأ من/);
  assert.notEqual(ar.ask, en.ask);
  assert.match(ar.ask, /[؀-ۿ]/);
});

test('projectDetail contains no HTML from content (script tags stay text)', () => {
  const evil = '<script>alert(1)</script>';
  const env = makeEnv({
    site: baseSite({
      ui: { 'detail.context': P('Context', 'السياق') },
    }),
  });
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  const project = {
    detail: {
      context: P(evil + ' context', 'سياق ' + evil),
      built: { en: [evil, '<img src=x onerror=alert(1)>'], ar: ['بني ' + evil] },
      engineering: { en: [], ar: [] },
    },
  };
  const frag = SHELL.projectDetail(project); // the stub throws on any innerHTML use
  assert.equal(frag.tagName, '#FRAGMENT');
  const tags = frag.children.map((c) => c.tagName);
  assert.deepEqual(tags, ['H3', 'P', 'H3', 'UL']); // empty "engineering" part is skipped
  const texts = walkText(frag);
  assert.ok(texts.some((t) => t.tag === 'P' && t.text.includes('<script>alert(1)</script>')));
  assert.equal(frag.children[3].children.length, 2);
  assert.ok(frag.children[3].children.every((li) => li.tagName === 'LI'));
  assert.equal(frag.children[0].textContent, 'Context');
  assert.equal(frag.children[2].textContent, 'What I built'); // English fallback label
  assert.ok(!frag.children.some((c) => c.tagName === 'SCRIPT'));
  OPT.set('ar');
  const ar = SHELL.projectDetail(project);
  assert.equal(ar.children[0].textContent, 'السياق');
  assert.equal(ar.children[2].textContent, 'ما قمت ببنائه');
  assert.equal(plain(SHELL.projectDetail({}).children).length, 0);
  assert.equal(plain(SHELL.projectDetail(null).children).length, 0);
});

test('track does nothing when consent is 0 or DNT', () => {
  const run = (envOpts, siteExtra = {}) => {
    const env = makeEnv({ site: baseSite(siteExtra), ...envOpts });
    env.loadShell();
    const calls = [];
    env.sandbox.SHELL.__beacon = (n, d) => calls.push([n, d]);
    env.sandbox.SHELL.track('cta_email', { a: 1 });
    return { calls, env };
  };
  assert.deepEqual(plain(run({}).calls), [['cta_email', { a: 1 }]]); // allowed by default (notice mode)
  assert.equal(run({ cookie: 'aa_consent=0' }).calls.length, 0);
  assert.equal(run({ ls: { aa_consent: '0' } }).calls.length, 0);
  assert.equal(run({ cookie: 'aa_consent=1', ls: { aa_consent: '0' } }).calls.length, 0);
  assert.equal(run({ dnt: '1' }).calls.length, 0);
  assert.equal(run({ search: '?preview=1' }).calls.length, 0);
  assert.equal(run({ search: '?thumb=1' }).calls.length, 0);
  assert.equal(run({}, { privacy: { mode: 'off' } }).calls.length, 0);
  assert.equal(run({}, { privacy: { mode: 'optin' } }).calls.length, 0); // nothing before accept
  assert.equal(run({ cookie: 'aa_consent=1' }, { privacy: { mode: 'optin' } }).calls.length, 1);
  // without a beacon it is a harmless no-op, and a throwing beacon never reaches the theme
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  env.sandbox.SHELL.track('x');
  env.sandbox.SHELL.__beacon = () => { throw new Error('boom'); };
  const orig = console.error;
  console.error = () => {};
  try { env.sandbox.SHELL.track('x'); } finally { console.error = orig; }
});

test('refresh re-runs subscribers once', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  const { OPT } = env.sandbox;
  const seen = [];
  OPT.on((l) => seen.push(l));
  assert.deepEqual(seen, ['en']); // runs immediately
  OPT.refresh();
  assert.deepEqual(seen, ['en', 'en']); // exactly one extra call
  OPT.set('ar');
  assert.deepEqual(seen, ['en', 'en', 'ar']);
  OPT.refresh();
  assert.deepEqual(seen, ['en', 'en', 'ar', 'ar']);
  OPT.toggle();
  assert.equal(OPT.lang, 'en');
  // one failing subscriber does not stop the others
  const orig = console.error;
  console.error = () => {};
  try {
    let later = 0;
    OPT.on(() => { throw new Error('bad'); });
    OPT.on(() => { later++; });
    OPT.refresh();
    assert.equal(later, 2);
  } finally { console.error = orig; }
});

test('OPT keeps the prototype review-bar contract', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  const { OPT, document } = env.sandbox;
  assert.equal(OPT.lang, 'en');
  assert.equal(OPT.t(P('a', 'ب')), 'a');
  assert.equal(OPT.t('plain'), 'plain');
  assert.equal(OPT.t(null), null);
  OPT.set('ar');
  assert.equal(OPT.t(P('a', 'ب')), 'ب');
  assert.equal(document.documentElement.lang, 'ar');
  assert.equal(document.documentElement.dir, 'rtl');
  OPT.set('fr'); // anything else means English, like the old bar
  assert.equal(OPT.lang, 'en');
  assert.equal(document.documentElement.dir, 'ltr');
});

test('language persists to cookie', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  env.sandbox.OPT.set('ar');
  const w = env.cookieWrites.find((c) => c.startsWith('aa_lang='));
  assert.ok(w, 'aa_lang cookie written');
  assert.match(w, /^aa_lang=ar;/);
  assert.match(w, /Path=\//);
  assert.match(w, /SameSite=Lax/);
  assert.match(w, /Max-Age=31536000\b/);
  assert.doesNotMatch(w, /Secure/); // http
  assert.equal(env.store.get('aa_lang'), 'ar');
  assert.equal(env.sandbox.document.cookie.includes('aa_lang=ar'), true);
  // a new page load reads it back; ?lang= wins over cookie and storage
  assert.equal(makeEnv({ site: baseSite(), cookie: 'aa_lang=ar' }).loadShell().OPT.lang, 'ar');
  assert.equal(makeEnv({ site: baseSite(), ls: { aa_lang: 'ar' } }).loadShell().OPT.lang, 'ar');
  assert.equal(makeEnv({ site: baseSite(), search: '?lang=en', cookie: 'aa_lang=ar' }).loadShell().OPT.lang, 'en');
  assert.equal(makeEnv({ site: baseSite(), search: '?lang=zz', cookie: 'aa_lang=ar' }).loadShell().OPT.lang, 'ar');
  assert.equal(makeEnv({ site: baseSite() }).loadShell().OPT.lang, 'en');
  // https adds Secure
  const https = makeEnv({ site: baseSite(), href: 'https://ahmed-alashwal.vercel.app/' });
  https.loadShell();
  https.sandbox.OPT.set('ar');
  assert.match(https.cookieWrites.find((c) => c.startsWith('aa_lang=')), /; Secure/);
});

test('language works when storage is blocked and does not persist in preview', () => {
  const blocked = makeEnv({ site: baseSite(), lsBlocked: true });
  blocked.loadShell();
  blocked.sandbox.OPT.set('ar');
  assert.equal(blocked.sandbox.OPT.lang, 'ar');
  assert.ok(blocked.cookieWrites.some((c) => c.startsWith('aa_lang=ar')));
  const preview = makeEnv({ site: baseSite(), search: '?preview=1&lang=ar' });
  preview.loadShell();
  preview.sandbox.OPT.set('en');
  assert.equal(preview.cookieWrites.length, 0);
  assert.equal(preview.store.size, 0);
});

test('token override ignores non-hex values and undeclared vars', () => {
  const tokens = {
    '--accent': '#2F5FD0',
    '--bg': '#0a0',
    '--fg': 'red',
    '--ink': 'url(javascript:alert(1))',
    '--undeclared': '#123456',
    '--bad name': '#123456',
    'color': '#ffffff',
    '--long': '#12345678',
    '--toolong': '#123456789',
  };
  const mk = (themeTokens, declared) => makeEnv({
    themeId: 'ledger', site: baseSite({ themeTokens: { ledger: themeTokens, neon: { '--accent': '#000000' } } }),
    themeTokens: declared,
  });
  const decl = ['--accent', '--bg', '--fg', '--ink', '--long', '--toolong', 'color'].map((v) => ({ var: v, label: P(v, v), default: '#000000' }));
  const env = mk(tokens, decl);
  env.loadShell();
  assert.deepEqual(Object.fromEntries(env.styleProps), { '--accent': '#2F5FD0', '--bg': '#0a0', '--long': '#12345678' });
  // no declared list: any custom property is allowed, nothing else
  const open = mk(tokens, undefined);
  open.loadShell();
  assert.deepEqual(Object.fromEntries(open.styleProps), { '--accent': '#2F5FD0', '--bg': '#0a0', '--undeclared': '#123456', '--long': '#12345678' });
  // an empty declared list allows nothing
  const none = mk(tokens, []);
  none.loadShell();
  assert.equal(none.styleProps.size, 0);
  // refresh applies new tokens and drops the ones that disappeared
  env.sandbox.SITE = baseSite({ themeTokens: { ledger: { '--bg': '#112233' } } });
  env.sandbox.OPT.refresh();
  assert.deepEqual(Object.fromEntries(env.styleProps), { '--bg': '#112233' });
});

test('estimator survives missing EstimatorEngine', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  const e = SHELL.estimator();
  assert.deepEqual(plain(e.items()), []);
  assert.equal(e.result().empty, true);
  assert.equal(e.message(), '');
  e.set('anything', true);
  e.reset();
  const off = e.on(() => {});
  assert.equal(typeof off, 'function');
  OPT.set('ar');
  OPT.refresh();
  assert.equal(SHELL.estimator(), e); // stable object
  assert.deepEqual(plain(SHELL.estimator().items()), []);
});

function fakeEngineSource() {
  // Minimal engine with the documented surface; records how it is created and driven.
  return `
    globalThis.__created = [];
    globalThis.EstimatorEngine = {
      formatPrice: function () { return ''; },
      create: function (cfg) {
        var state = {}, ls = [];
        var inst = {
          cfg: cfg, lang: cfg.lang, langCalls: [],
          items: function () {
            return (cfg.services || []).filter(function (s) { return s.inEstimator && s.visible; }).map(function (s) {
              var kind = s.qty ? 'quantity' : 'toggle';
              var reqOk = !(s.requires && s.requires.length) || s.requires.some(function (r) { return state[r]; });
              return { id: s.id, title: s.title.en, kind: kind, selected: !!state[s.id], qty: state[s.id] || 0, disabled: !reqOk };
            });
          },
          set: function (id, v) { state[id] = v; ls.forEach(function (f) { f(); }); },
          reset: function () { state = {}; },
          result: function () { return { empty: false, lang: inst.lang }; },
          message: function () { return 'msg:' + inst.lang; },
          on: function (f) { ls.push(f); return function () { ls.splice(ls.indexOf(f), 1); }; },
          setLang: function (l) { inst.lang = l; inst.langCalls.push(l); },
          extra: function () { return 'extra'; },
        };
        globalThis.__created.push(inst);
        return inst;
      }
    };`;
}

test('estimator wraps the engine, follows language, and keeps the selection across refresh', () => {
  const svc = (id, extra = {}) => ({ id, title: P(id, id), inEstimator: true, visible: true, requires: [], ...extra });
  const site1 = baseSite({
    services: [svc('a'), svc('b', { qty: { min: 0, max: 20, step: 1, default: 0 } }), svc('c', { requires: ['a'] }), svc('d')],
    ui: { x: 1 },
  });
  const env = makeEnv({ site: site1 });
  env.run(fakeEngineSource(), 'fake-engine.js');
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  const e = SHELL.estimator();
  const created = () => env.run('globalThis.__created', 'q.js');
  assert.equal(created().length, 1);
  assert.deepEqual(plain(created()[0].cfg.services.map((s) => s.id)), ['a', 'b', 'c', 'd']);
  assert.equal(created()[0].cfg.pricing, site1.pricing);
  assert.equal(created()[0].cfg.lang, 'en');
  assert.equal(SHELL.estimator(), e);
  assert.equal(created().length, 1, 'cached while the content is unchanged');

  let notified = 0;
  e.on(() => { notified++; });
  e.set('a', true);
  e.set('b', 3);
  e.set('c', true);
  assert.equal(notified, 3);
  assert.equal(e.message(), 'msg:en');
  assert.equal(e.extra(), 'extra'); // extra engine methods pass through

  OPT.set('ar'); // follows the language through setLang, no rebuild
  assert.equal(created().length, 1);
  assert.deepEqual(plain(created()[0].langCalls), ['ar']);
  assert.equal(e.message(), 'msg:ar');

  // new content: "a" and "c" stay, "b" and "d" are gone/new, "c" now needs "a" (still selected)
  env.sandbox.SITE = baseSite({
    services: [svc('c', { requires: ['a'] }), svc('a'), svc('e'), svc('b', { qty: { min: 0, max: 5, step: 1, default: 0 } })],
  });
  const before = notified;
  OPT.refresh();
  assert.equal(created().length, 2, 're-created on refresh');
  assert.equal(created()[1].cfg.lang, 'ar');
  assert.equal(SHELL.estimator(), e, 'same wrapper object');
  const sel = plain(e.items()).filter((i) => i.selected).map((i) => [i.id, i.qty]);
  assert.deepEqual(sel.sort(), [['a', true], ['b', 3], ['c', true]].sort());
  assert.ok(notified > before, 'listeners registered before the refresh are notified');
  e.set('e', true); // the listener keeps working on the new engine
  assert.equal(notified > before + 1, true);
  // removing a selected id drops it quietly
  env.sandbox.SITE = baseSite({ services: [svc('a')] });
  OPT.refresh();
  assert.deepEqual(plain(e.items()).filter((i) => i.selected).map((i) => i.id), ['a']);
});

test('estimator is rebuilt when window.SITE is replaced without refresh', () => {
  const env = makeEnv({ site: baseSite({ services: [{ id: 'a', title: P('a', 'a'), inEstimator: true, visible: true }] }) });
  env.run(fakeEngineSource(), 'fake-engine.js');
  env.loadShell();
  const e = env.sandbox.SHELL.estimator();
  assert.equal(e.items().length, 1);
  env.sandbox.SITE = baseSite({ services: [] });
  assert.equal(e.items().length, 0);
});

test('estimator with the real engine lists items and survives refresh', { skip: HAS_ESTIMATOR ? false : NO_ESTIMATOR }, () => {
  const env = makeEnv({
    site: baseSite({
      services: [
        { id: 'basic', code: 'B', title: P('Basic', 'أساسي'), text: P('t', 't'), includes: [], badge: null, price: { mode: 'range', min: 3000, max: 4000 }, unit: null, qty: null, group: null, requires: [], inPriceList: true, inEstimator: true, visible: true },
      ],
    }),
  });
  env.loadEstimator();
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  const e = SHELL.estimator();
  assert.equal(e.items().length, 1);
  e.set('basic', true);
  assert.equal(e.items()[0].selected, true);
  OPT.refresh();
  assert.equal(SHELL.estimator().items()[0].selected, true);
  OPT.set('ar');
  assert.match(e.items()[0].title, /أساسي/);
});

test('real engine: choices, quantities and requires survive a content refresh', { skip: HAS_ESTIMATOR ? false : NO_ESTIMATOR }, () => {
  const svc = (id, extra) => ({
    id, code: id, title: P(id, id), text: P(id, id), includes: [], badge: null, unit: null, qty: null, group: null,
    requires: [], inPriceList: true, inEstimator: true, visible: true, price: { mode: 'fixed', min: 100, max: 100 }, ...extra,
  });
  const make = (basicMin) => baseSite({
    services: [
      svc('web-basic', { group: 'web', price: { mode: 'range', min: basicMin, max: basicMin + 1000 } }),
      svc('web-full', { group: 'web', price: { mode: 'range', min: 4000, max: 5000 } }),
      svc('pages', { qty: { min: 0, max: 20, step: 1, default: 0 }, price: { mode: 'range', min: 100, max: 200 } }),
      svc('dash', { price: { mode: 'from', min: 6000, max: null } }),
      svc('sections', { qty: { min: 0, max: 20, step: 1, default: 0 }, requires: ['dash'], price: { mode: 'fixed', min: 250, max: 250 } }),
    ],
  });
  const env = makeEnv({ site: make(3000) });
  env.loadEstimator();
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  const e = SHELL.estimator();
  assert.equal(plain(e.items()).find((i) => i.id === 'sections').disabled, true);
  e.set('web-full', true);
  e.set('pages', 7);
  e.set('dash', true);
  e.set('sections', 3);
  const picked = () => plain(e.items()).filter((i) => i.selected).map((i) => i.id + ':' + i.qty).sort();
  const expected = ['dash:1', 'pages:7', 'sections:3', 'web-full:1'];
  assert.deepEqual(picked(), expected);
  let calls = 0;
  e.on(() => { calls++; });
  env.sandbox.SITE = make(3500); // a price changed
  OPT.refresh();
  assert.deepEqual(picked(), expected);
  assert.ok(calls >= 1);
  OPT.set('ar');
  assert.deepEqual(picked(), expected);
  assert.equal(e.result().empty, false);
});

test('themes() lists manifests filtered by SITE.themes.enabled', () => {
  const themes = [{ id: 'ledger' }, { id: 'neon' }, { id: 'aurora' }];
  const env = makeEnv({ site: baseSite({ themes: { default: 'ledger', enabled: ['aurora', 'ledger'], switcher: true } }), themes });
  env.loadShell();
  assert.deepEqual(plain(env.sandbox.SHELL.themes()).map((t) => t.id), ['ledger', 'aurora']);
  delete env.sandbox.SITE.themes;
  assert.equal(env.sandbox.SHELL.themes().length, 3);
  const bare = makeEnv({ site: baseSite() });
  bare.loadShell();
  assert.deepEqual(plain(bare.sandbox.SHELL.themes()), []);
});

test('openContact uses the UI hook when present, else a mailto fallback', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  const { SHELL, location } = env.sandbox;
  SHELL.openContact({ subject: 'Hi there', message: 'Line 1\nLine 2', estimate: 'Total: 100' });
  assert.equal(location.href, 'mailto:me@example.com?subject=Hi%20there&body=Line%201%0D%0ALine%202%0D%0A%0D%0ATotal%3A%20100');
  location.href = 'x';
  SHELL.openContact();
  assert.equal(location.href, 'mailto:me@example.com');
  const calls = [];
  SHELL.__ui = { openContact: (p) => calls.push(plain(p)) };
  location.href = 'x';
  SHELL.openContact({ subject: 's' });
  assert.deepEqual(calls, [{ subject: 's' }]);
  assert.equal(location.href, 'x');
  // an unusable email does nothing
  SHELL.__ui = null;
  env.sandbox.SITE.profile.email = 'a@b.c?bcc=evil@x.y';
  SHELL.openContact({ subject: 's' });
  assert.equal(location.href, 'x');
});

test('track passes through to __beacon when allowed', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  const calls = [];
  env.sandbox.SHELL.__beacon = (n, d) => calls.push([n, d]);
  env.sandbox.SHELL.track('project_open', { id: 'p1' });
  env.sandbox.OPT.set('ar'); // lang_change goes through the same gate
  env.sandbox.OPT.set('ar'); // unchanged language: no event
  assert.deepEqual(plain(calls), [['project_open', { id: 'p1' }], ['lang_change', { lang: 'ar' }]]);
});

test('preview mode applies same-origin site messages and refreshes once', () => {
  const env = makeEnv({ site: baseSite(), search: '?preview=1' });
  env.loadShell();
  const { OPT } = env.sandbox;
  let runs = 0;
  OPT.on(() => { runs++; });
  assert.equal(runs, 1);
  const next = baseSite({ hero: { title: P('New', 'جديد') } });
  env.message({ type: 'site', content: next }, 'https://evil.example');
  assert.equal(runs, 1, 'other origins are ignored');
  env.message({ type: 'other', content: next });
  env.message({ type: 'site', content: 'nope' });
  env.message({ type: 'site', content: [1] });
  env.message(null);
  env.message('text');
  assert.equal(runs, 1);
  env.message({ type: 'site', content: next });
  assert.equal(runs, 2);
  assert.equal(env.sandbox.SITE, next);
  // outside preview mode no listener exists
  const live = makeEnv({ site: baseSite() });
  live.loadShell();
  assert.equal((live.listeners.message || []).length, 0);
});

test('core helpers: cookies, theme cookie and Arabic normalisation', () => {
  const env = makeEnv({ site: baseSite() });
  env.loadShell();
  const core = env.sandbox.SHELL.__core;
  assert.equal(core.getCookie('nope'), null);
  assert.equal(core.setCookie('k', 'a b;c', 2), true);
  assert.equal(core.getCookie('k'), 'a b;c');
  assert.match(env.cookieWrites.at(-1), /Max-Age=172800/);
  core.setCookie('k', 'x', 0); // expire
  assert.equal(core.getCookie('k'), null);
  assert.equal(core.setCookie('bad name', 'x'), false);
  assert.equal(core.setThemeCookie('neon'), true);
  assert.equal(core.getCookie('aa_theme'), 'neon');
  assert.match(env.cookieWrites.find((c) => c.startsWith('aa_theme=')), /Max-Age=31536000; ?|Max-Age=31536000$/);
  assert.equal(env.store.get('aa_theme'), 'neon');
  assert.equal(core.setThemeCookie('../etc'), false);
  assert.equal(core.setThemeCookie('Neon'), false);
  assert.equal(core.getCookie('aa_theme'), 'neon');
  // Arabic: diacritics, tatweel, alef/ya/ta marbuta variants, Arabic-Indic digits
  assert.equal(core.normalizeArabic('  أَحْمَد  '), 'احمد');
  assert.equal(core.normalizeArabic('إدارة'), core.normalizeArabic('ادارة'));
  assert.equal(core.normalizeArabic('مدرسة'), core.normalizeArabic('مدرسه'));
  assert.equal(core.normalizeArabic('على'), core.normalizeArabic('علي'));
  assert.equal(core.normalizeArabic('مــشــروع'), 'مشروع');
  assert.equal(core.normalizeArabic('مشروع ١٢٣'), 'مشروع 123');
  assert.equal(core.normalizeArabic('ERP  Systems'), 'erp systems');
  assert.equal(core.normalizeArabic(null), '');
});

test('data-id names the theme; the path is the fallback', () => {
  const a = makeEnv({ site: baseSite(), themeId: 'neon' });
  a.loadShell();
  assert.equal(a.sandbox.SHELL.theme, 'neon');
  const b = makeEnv({ site: baseSite(), themeId: '', href: 'http://localhost/themes/aurora/index.html' });
  b.loadShell();
  assert.equal(b.sandbox.SHELL.theme, 'aurora');
  const c = makeEnv({ site: baseSite(), themeId: '', href: 'http://localhost/' });
  c.loadShell();
  assert.equal(c.sandbox.SHELL.theme, 'cinematic');
});

test('the shell tolerates a missing SITE', () => {
  const env = makeEnv({});
  env.loadShell();
  const { SHELL, OPT } = env.sandbox;
  assert.equal(SHELL.sections().length, 6);
  assert.equal(SHELL.ui('k'), 'k');
  assert.equal(SHELL.skillName('x'), 'x');
  OPT.refresh();
  assert.deepEqual(plain(SHELL.estimator().items()), []);
});

// ---------- stress-content.js ----------
function stressEnv(search, hostname = 'localhost') {
  const site = JSON.parse(JSON.stringify(baseSite({
    domains: [{ id: 'erp', label: P('ERP', 'ERP'), summary: P('s', 's') }],
    hero: { title: P('Systems', 'أنظمة'), lede: P('A lede that is a normal sentence long enough to count as a paragraph here.', 'جملة عادية طويلة بما يكفي لتعد فقرة هنا.') },
    ui: { 'btn.go': P('Go', 'اذهب') },
    projects: [{ id: 'p1', name: P('One', 'واحد'), stack: ['frappe'], summary: P('S', 'م'), detail: { context: P('c', 'س'), built: { en: ['b'], ar: ['ب'] }, engineering: { en: [], ar: [] } } }],
    services: [{ id: 's1', title: P('S', 'س') }],
    log: [{ title: P('t', 't') }],
    courses: [P('c', 'c')],
    sections: [{ id: 'about', visible: false }],
  })));
  const env = makeEnv({ site, href: 'http://' + hostname + '/themes/cinematic/?' + search.replace(/^\?/, '') });
  return { env, original: JSON.stringify(site) };
}

test('stress: does nothing unless localhost and a known mode', () => {
  for (const [search, host] of [['stress=many', 'ahmed-alashwal.vercel.app'], ['stress=many', 'localhost.evil.com'], ['stress=weird', 'localhost'], ['', 'localhost'], ['xstress=many', 'localhost']]) {
    const { env, original } = stressEnv(search, host);
    env.loadStress();
    assert.equal(JSON.stringify(env.sandbox.SITE), original, search + ' on ' + host);
  }
  const { env } = stressEnv('a=1&stress=none', '127.0.0.1');
  env.loadStress();
  assert.equal(env.sandbox.SITE.projects.length, 0);
});

test('stress=none empties lists and hides projects and services', () => {
  const { env } = stressEnv('stress=none');
  env.loadStress();
  const S = plain(env.sandbox.SITE);
  for (const k of ['projects', 'services', 'skills', 'log', 'courses']) assert.deepEqual(S[k], [], k);
  assert.deepEqual(S.sections.map((s) => s.id), ['about', 'skills', 'projects', 'log', 'services', 'contact']);
  assert.deepEqual(S.sections.filter((s) => !s.visible).map((s) => s.id), ['projects', 'services']);
  env.loadShell();
  assert.deepEqual(plain(env.sandbox.SHELL.sections()).map((s) => s.id), ['about', 'skills', 'log', 'contact']);
});

test('stress=many generates 40 projects, 40 services and 60 skills with valid references', () => {
  const { env } = stressEnv('stress=many');
  env.loadStress();
  const S = plain(env.sandbox.SITE);
  assert.equal(S.projects.length, 40);
  assert.equal(S.services.length, 40);
  assert.equal(S.skills.length, 60);
  const skillIds = new Set(S.skills.map((s) => s.id));
  const domainIds = new Set(S.domains.map((d) => d.id));
  assert.equal(skillIds.size, 60);
  assert.ok(S.skills.every((s) => domainIds.has(s.domain)));
  assert.equal(new Set(S.projects.map((p) => p.id)).size, 40);
  for (const p of S.projects) {
    assert.ok(p.stack.length >= 3 && p.stack.every((id) => skillIds.has(id)), p.id);
    assert.ok(p.name.en && p.name.ar && p.detail.context.en);
  }
  const ids = new Set(S.services.map((s) => s.id));
  assert.equal(ids.size, 40);
  assert.deepEqual([...new Set(S.services.map((s) => s.price.mode))].sort(), ['ask', 'fixed', 'from', 'range']);
  assert.ok(S.services.some((s) => s.qty && s.qty.max === 20));
  assert.ok(S.services.some((s) => s.group));
  assert.ok(S.services.some((s) => !s.group && !s.qty), 'yes/no items exist');
  assert.ok(S.services.some((s) => s.requires.length));
  assert.ok(S.services.every((s) => s.requires.every((r) => ids.has(r) && r < s.id)), 'requires point at earlier items only');
  assert.ok(S.services.every((s) => /^[a-z0-9-]+$/.test(s.id)));
  const groups = {};
  for (const s of S.services) if (s.group) (groups[s.group] = groups[s.group] || []).push(s);
  assert.ok(Object.values(groups).every((g) => g.some((s) => s.inEstimator)));
  assert.ok(S.services.every((s) => s.title.en && s.title.ar && s.text.en && s.text.ar));
  // the rest of the document is untouched
  assert.deepEqual(S.ui, { 'btn.go': P('Go', 'اذهب') });
});

test('stress=longtext lengthens titles and paragraphs in both languages and leaves the UI alone', () => {
  const { env } = stressEnv('stress=longtext');
  env.loadStress();
  const S = plain(env.sandbox.SITE);
  assert.ok(S.projects[0].name.en.length >= 250 && S.projects[0].name.ar.length >= 230);
  assert.ok(S.hero.lede.en.length >= 1400 && S.hero.lede.ar.length >= 1300);
  assert.ok(S.projects[0].detail.built.en[0].length >= 600 && S.projects[0].detail.built.ar[0].length >= 600);
  assert.ok(S.projects[0].name.en.startsWith('One'));
  assert.equal(S.projects.length, 1);
  assert.deepEqual(S.ui, { 'btn.go': P('Go', 'اذهب') });
  assert.deepEqual(S.nav.about, P('About', 'نبذة'));
  assert.equal(S.profile.email, 'me@example.com');
  assert.deepEqual(S.sections, [{ id: 'about', visible: false }]);
});

test('source files contain no em or en dashes', () => {
  for (const src of [SHELL_SRC, STRESS_SRC]) assert.doesNotMatch(src, /[–—]/);
});
