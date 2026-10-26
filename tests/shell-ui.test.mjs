// Shell UI logic (shared/shell.js: consent, beacon, palette, contact payload), privacy.html and the root router (index.html).
// The scripts run in node:vm with a stub DOM, as in shell-core.test.mjs. No real DOM is mounted here: the shadow-root UI is
// covered by the manual browser check; these tests cover the pure helpers exposed on SHELL.__core and SHELL.__ui.__test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const SHELL_SRC = read('shared/shell.js');
const THEMES_SRC = read('shared/themes.js');
const PRIVACY_HTML = read('privacy.html');
const INDEX_HTML = read('index.html');

const plain = (v) => JSON.parse(JSON.stringify(v));
const P = (en, ar) => ({ en, ar });
const ALL_THEMES = ['ledger', 'guilloche', 'bench', 'cinematic', 'blueprint', 'broadside', 'desktop', 'neon', 'aurora'];

function baseSite(extra = {}) {
  return {
    profile: {
      name: P('Ahmed Alashwal', 'أحمد الأشول'), email: 'me@example.com', whatsapp: '967700000000',
      github: 'https://github.com/example', linkedin: 'javascript:alert(1)', guidePdf: '/assets/files/guide.pdf',
    },
    nav: { about: P('About', 'نبذة'), projects: P('Projects', 'المشاريع'), contact: P('Contact', 'تواصل') },
    sections: [{ id: 'about', visible: true }, { id: 'projects', visible: true }, { id: 'contact', visible: true }],
    skills: [{ id: 'laravel', name: P('Laravel', 'لارافيل'), domain: 'web' }],
    projects: [
      { id: 'erp-school', name: P('School ERP', 'نظام إدارة المدارس'), sector: P('Education', 'التعليم'), code: 'P-01', stack: ['laravel'], visible: true },
      { id: 'secret-draft', name: P('Hidden project', 'مشروع مخفي'), visible: false },
    ],
    themes: { default: 'cinematic', enabled: ALL_THEMES, switcher: true },
    privacy: { mode: 'notice', retentionDays: 180 },
    ...extra,
  };
}

// ---------- stub environment ----------
function makeEnv(opts = {}) {
  const {
    href = 'http://localhost/themes/cinematic/', search, dnt = null, gpc, ls = {}, ss = {}, cookie = '', themeId = 'cinematic',
    site, referrer = '', screen = { width: 1440, height: 900 }, sendBeacon = true, crypto = true, elements = {}, withIO = false,
  } = opts;
  const jar = new Map();
  for (const part of cookie.split(';').map((s) => s.trim()).filter(Boolean)) {
    const i = part.indexOf('=');
    jar.set(part.slice(0, i), part.slice(i + 1));
  }
  const cookieWrites = [];
  const store = new Map(Object.entries(ls));
  const session = new Map(Object.entries(ss));
  const docListeners = {};
  const winListeners = {};
  const beacons = []; // parsed JSON bodies that went out
  const fetches = []; // fetch() calls (fallback path)
  const assigns = [];
  const observers = [];
  const u = new URL(href);
  let seed = 7;
  const sandbox = {
    console,
    location: {
      href, search: search !== undefined ? search : u.search, hostname: u.hostname, pathname: u.pathname, origin: u.origin, protocol: u.protocol,
      assign: (url) => { assigns.push(url); },
    },
    navigator: gpc === undefined ? { doNotTrack: dnt } : { doNotTrack: dnt, globalPrivacyControl: gpc },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    sessionStorage: {
      getItem: (k) => (session.has(k) ? session.get(k) : null),
      setItem: (k, v) => { session.set(k, String(v)); },
      removeItem: (k) => { session.delete(k); },
    },
    screen,
    Blob: class { constructor(parts, o) { this.parts = parts; this.type = o && o.type; } },
    fetch: (url, init) => { fetches.push({ url, init }); return Promise.resolve({ status: 204 }); },
    document: {
      readyState: 'complete',
      referrer,
      visibilityState: 'visible',
      currentScript: { dataset: { id: themeId }, getAttribute: () => themeId },
      documentElement: { lang: '', dir: '', style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' } },
      createElement: (tag) => ({ tagName: String(tag).toUpperCase(), children: [], appendChild(c) { this.children.push(c); return c; }, setAttribute() {} }),
      createDocumentFragment: () => ({ children: [], appendChild(c) { this.children.push(c); return c; } }),
      getElementById: (id) => elements[id] || null,
      addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
      get cookie() { return [...jar].map(([k, v]) => k + '=' + v).join('; '); },
      set cookie(raw) {
        cookieWrites.push(raw);
        const [pair, ...attrs] = raw.split(';').map((s) => s.trim());
        const i = pair.indexOf('=');
        const age = attrs.find((a) => /^max-age=/i.test(a));
        if (age && Number(age.split('=')[1]) <= 0) jar.delete(pair.slice(0, i)); else jar.set(pair.slice(0, i), pair.slice(i + 1));
      },
    },
    addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
  };
  if (crypto) {
    sandbox.crypto = { getRandomValues(a) { for (let i = 0; i < a.length; i++) { seed = (seed * 48271 + 11) % 2147483647; a[i] = seed & 255; } return a; } };
  }
  if (sendBeacon) {
    sandbox.navigator.sendBeacon = (url, blob) => { beacons.push({ url, type: blob.type, data: JSON.parse(blob.parts[0]) }); return true; };
  }
  if (withIO) {
    sandbox.IntersectionObserver = class {
      constructor(cb, o) { this.cb = cb; this.opts = o; this.targets = []; observers.push(this); }
      observe(el) { this.targets.push(el); }
      unobserve(el) { this.targets = this.targets.filter((t) => t !== el); }
      disconnect() { this.targets = []; }
    };
  }
  sandbox.window = sandbox;
  if (site !== undefined) sandbox.SITE = site;
  const ctx = vm.createContext(sandbox);
  vm.runInContext('globalThis.__t = 1000000; Date.now = function () { return globalThis.__t; };', ctx);
  vm.runInContext(THEMES_SRC, ctx, { filename: 'themes.js' });
  return {
    ctx, sandbox, jar, store, session, cookieWrites, beacons, fetches, assigns, observers, docListeners, winListeners,
    loadShell() { vm.runInContext(SHELL_SRC, ctx, { filename: 'shell.js' }); return this; },
    setNow(ms) { sandbox.__t = ms; },
    fireDoc(type, extra = {}) { (docListeners[type] || []).forEach((fn) => fn({ type, ...extra })); },
    fireWin(type, extra = {}) { (winListeners[type] || []).forEach((fn) => fn({ type, ...extra })); },
    hide() { sandbox.document.visibilityState = 'hidden'; this.fireDoc('visibilitychange'); },
  };
}
const load = (opts = {}) => makeEnv({ site: baseSite(), ...opts }).loadShell();
const HEX32 = /^[0-9a-f]{32}$/;
const types = (env) => env.beacons.map((b) => b.data.type);

// ---------- consent and beacon ----------
test('decline removes aa_vid and sends nothing', () => {
  const env = load();
  const { SHELL } = env.sandbox;
  assert.deepEqual(types(env), ['visit']);
  assert.match(env.jar.get('aa_vid'), HEX32);
  assert.ok(env.session.has('aa_sid'));
  assert.equal(SHELL.__core.setConsent('0'), true);
  assert.equal(env.jar.has('aa_vid'), false, 'visitor cookie deleted');
  assert.equal(env.session.has('aa_sid'), false, 'tab id deleted');
  assert.equal(env.jar.get('aa_consent'), '0');
  assert.equal(env.store.get('aa_consent'), '0');
  assert.match(env.cookieWrites.find((c) => c.startsWith('aa_consent=')), /Max-Age=31536000/);
  const sent = env.beacons.length;
  SHELL.track('cta_email', { via: 'x' });
  SHELL.__beacon('cta_email', {});
  env.hide();
  env.fireWin('pagehide');
  assert.equal(env.beacons.length, sent, 'no beacon after decline');
  assert.equal(env.jar.has('aa_vid'), false, 'nothing recreates the visitor id');
  // a later page load honours the stored decline and removes a stale id
  const stale = makeEnv({ site: baseSite(), cookie: 'aa_consent=0; aa_vid=' + 'a'.repeat(32) }).loadShell();
  assert.equal(stale.jar.has('aa_vid'), false);
  assert.equal(stale.beacons.length, 0);
});

test('optin sends nothing before accept', () => {
  const env = load({ site: baseSite({ privacy: { mode: 'optin' } }) });
  const { SHELL } = env.sandbox;
  assert.equal(SHELL.__ui.__test.noticeNeeded(), true, 'the notice asks first');
  SHELL.track('cta_email', {});
  env.hide();
  env.fireWin('pagehide');
  assert.equal(env.beacons.length, 0);
  assert.equal(env.cookieWrites.length, 0, 'no cookie of any kind before accept');
  assert.equal(env.jar.has('aa_vid'), false);
  assert.equal(SHELL.__core.setConsent('1'), true);
  assert.equal(env.jar.get('aa_consent'), '1');
  assert.match(env.jar.get('aa_vid'), HEX32);
  assert.deepEqual(types(env), ['visit']);
  SHELL.track('cta_email', {});
  assert.deepEqual(types(env), ['visit', 'event']);
  assert.equal(SHELL.__ui.__test.noticeNeeded(), false);
});

test('dnt means no cookie and no beacon', () => {
  for (const dnt of ['1', 'yes']) {
    const env = load({ dnt });
    const { SHELL } = env.sandbox;
    SHELL.track('cta_email', {});
    env.hide();
    env.fireWin('pagehide');
    assert.equal(SHELL.__core.setConsent('1'), false, 'consent cannot override DNT');
    assert.equal(env.beacons.length, 0);
    assert.equal(env.fetches.length, 0);
    assert.equal(env.cookieWrites.length, 0, 'not even aa_consent is written');
    assert.equal(SHELL.__ui.__test.noticeNeeded(), false, 'no notice for DNT');
  }
  // a visitor id left over from before DNT is removed, and that is the only cookie write
  const stale = makeEnv({ site: baseSite(), dnt: '1', cookie: 'aa_vid=' + 'b'.repeat(32) }).loadShell();
  assert.equal(stale.jar.has('aa_vid'), false);
  assert.equal(stale.cookieWrites.length, 1);
  assert.match(stale.cookieWrites[0], /^aa_vid=; .*Max-Age=0/);
});

test('privacy mode off, preview and thumb never track and never write', () => {
  const off = load({ site: baseSite({ privacy: { mode: 'off' } }) });
  off.sandbox.SHELL.track('cta_email', {});
  assert.equal(off.beacons.length, 0);
  assert.equal(off.cookieWrites.length, 0);
  assert.equal(off.sandbox.SHELL.__core.setConsent('1'), false);
  assert.equal(off.sandbox.SHELL.__ui.__test.noticeNeeded(), false);
  for (const search of ['?preview=1', '?thumb=1']) {
    const env = load({ search });
    env.sandbox.SHELL.track('cta_email', {});
    env.hide();
    assert.equal(env.beacons.length, 0, search);
    assert.equal(env.cookieWrites.length, 0, search);
    assert.equal(env.sandbox.SHELL.__ui.__test.noticeNeeded(), false, search);
  }
});

test('notice state machine: unset shows the notice, a stored answer hides it', () => {
  assert.equal(load().sandbox.SHELL.__ui.__test.noticeNeeded(), true);
  assert.equal(load({ cookie: 'aa_consent=1' }).sandbox.SHELL.__ui.__test.noticeNeeded(), false);
  assert.equal(load({ ls: { aa_consent: '0' } }).sandbox.SHELL.__ui.__test.noticeNeeded(), false);
  const env = load();
  env.sandbox.SHELL.__core.setConsent('1');
  assert.equal(env.sandbox.SHELL.__ui.__test.noticeNeeded(), false);
  assert.equal(env.sandbox.SHELL.__core.setConsent('maybe'), false);
});

test('visit payload fields and vid format', () => {
  const env = load({
    href: 'https://ahmed-alashwal.vercel.app/themes/neon/?utm_source=newsletter&utm_medium=email&utm_campaign=oct26&secret=1',
    referrer: 'https://news.example.org/post/1?x=1#top', themeId: 'neon',
  });
  assert.equal(env.beacons.length, 1);
  const b = env.beacons[0];
  assert.equal(b.url, '/api/hit');
  assert.equal(b.type, 'application/json');
  assert.deepEqual(Object.keys(b.data).sort(), ['consent', 'lang', 'path', 'ref', 'screen', 'sid', 'theme', 'type', 'utm', 'vid']);
  assert.match(b.data.vid, HEX32);
  assert.match(b.data.sid, HEX32);
  assert.equal(b.data.type, 'visit');
  assert.equal(b.data.theme, 'neon');
  assert.equal(b.data.lang, 'en');
  assert.equal(b.data.path, '/themes/neon/', 'path without the query string');
  assert.equal(b.data.ref, 'news.example.org', 'host only');
  assert.deepEqual(b.data.utm, { source: 'newsletter', medium: 'email', campaign: 'oct26' });
  assert.deepEqual(b.data.screen, { w: 1440, h: 900 });
  assert.equal(b.data.consent, true);
  // the cookie: random id, one year, Path=/, SameSite=Lax, Secure on https
  const w = env.cookieWrites.find((c) => c.startsWith('aa_vid='));
  assert.equal(w.split(';')[0], 'aa_vid=' + b.data.vid);
  assert.match(w, /Path=\//);
  assert.match(w, /SameSite=Lax/);
  assert.match(w, /Max-Age=31536000\b/);
  assert.match(w, /; Secure/);
  // the same session id within a tab, the same visitor id across loads
  const second = makeEnv({ site: baseSite(), cookie: 'aa_vid=' + b.data.vid, ss: { aa_sid: b.data.sid } }).loadShell();
  assert.equal(second.beacons[0].data.vid, b.data.vid);
  assert.equal(second.beacons[0].data.sid, b.data.sid);
  assert.equal(second.cookieWrites.filter((c) => c.startsWith('aa_vid=')).length, 0, 'an existing id is not rewritten');
  // an internal referrer is not a source, no referrer is the empty string
  assert.equal(load({ referrer: 'http://localhost/privacy.html' }).beacons[0].data.ref, '');
  assert.equal(load().beacons[0].data.ref, '');
  assert.deepEqual(load().beacons[0].data.utm, {});
});

test('opt-in mode: visit, ping and event payloads all carry consent:true', () => {
  const env = load({ site: baseSite({ privacy: { mode: 'optin' } }) });
  const { SHELL } = env.sandbox;
  assert.equal(env.beacons.length, 0, 'nothing before accept');
  assert.equal(SHELL.__core.setConsent('1'), true);
  SHELL.track('cta_email', { via: 'hero' });
  env.setNow(1000000 + 5000);
  env.hide();
  const byType = (t) => env.beacons.map((b) => b.data).find((d) => d.type === t);
  assert.equal(byType('visit').consent, true);
  assert.equal(byType('event').consent, true);
  assert.equal(byType('ping').consent, true);
  assert.deepEqual(types(env), ['visit', 'event', 'ping']);
});

test('decline sticks for the page life when cookies and localStorage are both blocked', () => {
  const env = makeEnv({ site: baseSite() });
  const blocked = () => { throw new Error('storage blocked'); };
  Object.defineProperty(env.sandbox.document, 'cookie', { get: blocked, set: blocked, configurable: true });
  env.sandbox.localStorage = { getItem: blocked, setItem: blocked, removeItem: blocked };
  env.loadShell();
  const { SHELL } = env.sandbox;
  assert.deepEqual(types(env), ['visit'], 'tracking starts in notice mode');
  assert.equal(SHELL.__core.setConsent('0'), true);
  assert.equal(SHELL.__core.consent(), '0', 'the in-memory choice is read first');
  const sent = env.beacons.length;
  SHELL.track('cta_email', { via: 'x' });
  SHELL.__beacon('cta_email', {});
  env.setNow(1000000 + 9000);
  env.hide();
  env.fireWin('pagehide');
  env.sandbox.document.visibilityState = 'visible';
  env.fireDoc('visibilitychange');
  SHELL.track('cta_whatsapp', {});
  assert.equal(env.beacons.length, sent, 'zero beacons after the decline');
  assert.equal(env.fetches.length, 0);
  // the last choice in this page wins: accepting again resumes tracking
  assert.equal(SHELL.__core.setConsent('1'), true);
  assert.equal(SHELL.__core.consent(), '1');
  assert.equal(env.beacons.length, sent + 1);
  assert.equal(env.beacons.at(-1).data.type, 'visit');
});

test('Global Privacy Control is treated exactly like Do Not Track', () => {
  const env = load({ gpc: true });
  const { SHELL } = env.sandbox;
  SHELL.track('cta_email', {});
  env.hide();
  env.fireWin('pagehide');
  assert.equal(SHELL.__core.setConsent('1'), false, 'consent cannot override GPC');
  assert.equal(SHELL.__core.dnt(), true);
  assert.equal(env.beacons.length, 0);
  assert.equal(env.fetches.length, 0);
  assert.equal(env.cookieWrites.length, 0, 'no aa_vid, no aa_consent');
  assert.equal(SHELL.__ui.__test.noticeNeeded(), false, 'no notice for GPC');
  // a stale visitor id is removed and that is the only cookie write
  const stale = makeEnv({ site: baseSite(), gpc: true, cookie: 'aa_vid=' + 'c'.repeat(32) }).loadShell();
  assert.equal(stale.jar.has('aa_vid'), false);
  assert.equal(stale.cookieWrites.length, 1);
  assert.equal(stale.beacons.length, 0);
  // only a literal true counts; false or absent tracks as usual
  for (const gpc of [false, undefined]) {
    const ok = load({ gpc });
    assert.deepEqual(types(ok), ['visit'], String(gpc));
    assert.equal(ok.sandbox.SHELL.__ui.__test.noticeNeeded(), true, String(gpc));
  }
});

// ---------- page title ----------
function titleEnv(siteExtra = {}) {
  const s = baseSite(siteExtra);
  if (!s.profile.title) s.profile.title = P('Systems Developer', 'مطور أنظمة');
  const env = makeEnv({ site: s });
  env.sandbox.document.title = 'static title';
  return env;
}

test('document.title follows SITE.seo.title in the current language on load, language change and refresh', () => {
  const env = titleEnv({ seo: { title: P('Ahmed | Software', 'أحمد | برمجيات') } });
  env.loadShell();
  const { OPT, SITE, document } = env.sandbox;
  assert.equal(document.title, 'Ahmed | Software');
  OPT.set('ar');
  assert.equal(document.title, 'أحمد | برمجيات');
  OPT.set('en');
  assert.equal(document.title, 'Ahmed | Software');
  SITE.seo.title = P('Renamed', 'اسم جديد');
  OPT.refresh();
  assert.equal(document.title, 'Renamed');
});

test('document.title falls back to profile name and title when seo.title is missing or empty', () => {
  const none = titleEnv();
  none.loadShell();
  assert.equal(none.sandbox.document.title, 'Ahmed Alashwal | Systems Developer');
  none.sandbox.OPT.set('ar');
  assert.equal(none.sandbox.document.title, 'أحمد الأشول | مطور أنظمة');
  for (const empty of ['', '   ', P('', ''), null, 5]) {
    const env = titleEnv({ seo: { title: empty } });
    env.loadShell();
    assert.equal(env.sandbox.document.title, 'Ahmed Alashwal | Systems Developer', JSON.stringify(empty));
  }
  // without a role the name alone; without anything the title is left untouched
  const s = baseSite();
  const nameOnly = makeEnv({ site: s });
  nameOnly.sandbox.document.title = 'static title';
  nameOnly.loadShell();
  assert.equal(nameOnly.sandbox.document.title, 'Ahmed Alashwal');
  const blank = makeEnv({ site: { privacy: { mode: 'off' } } });
  blank.sandbox.document.title = 'static title';
  blank.loadShell();
  assert.equal(blank.sandbox.document.title, 'static title');
});

test('a theme that sets its own title still wins after the shell on every pass', () => {
  const env = titleEnv({ seo: { title: P('Shell title', 'عنوان الشل') } });
  env.loadShell();
  const { OPT, document } = env.sandbox;
  OPT.on((l) => { document.title = 'Theme ' + l; }); // registered after the shell, like a theme app.js
  assert.equal(document.title, 'Theme en');
  OPT.set('ar');
  assert.equal(document.title, 'Theme ar');
  OPT.refresh();
  assert.equal(document.title, 'Theme ar');
});

test('events use sendBeacon, fall back to fetch keepalive and never throw', () => {
  const env = load({ sendBeacon: false });
  assert.equal(env.beacons.length, 0);
  assert.equal(env.fetches.length, 1, 'visit went through fetch');
  const f = env.fetches[0];
  assert.equal(f.url, '/api/hit');
  assert.equal(f.init.method, 'POST');
  assert.equal(f.init.keepalive, true);
  assert.equal(f.init.headers['Content-Type'], 'application/json');
  assert.equal(JSON.parse(f.init.body).type, 'visit');
  env.sandbox.SHELL.track('lang_change', { lang: 'ar' });
  assert.equal(JSON.parse(env.fetches[1].init.body).event.name, 'lang_change');
  // no crypto: no id, no cookie, no beacon, no error
  const bare = load({ crypto: false });
  bare.sandbox.SHELL.track('cta_email', {});
  assert.equal(bare.beacons.length, 0);
  assert.equal(bare.cookieWrites.length, 0);
  // a throwing sendBeacon and a missing fetch are swallowed
  const bad = makeEnv({ site: baseSite() });
  bad.sandbox.navigator.sendBeacon = () => { throw new Error('boom'); };
  delete bad.sandbox.fetch;
  bad.loadShell();
  bad.sandbox.SHELL.track('cta_email', {});
});

test('beacon payload has no content strings', () => {
  const env = load();
  env.beacons.length = 0;
  env.sandbox.SHELL.track('cta_email', {
    id: 'erp-school', n: 3, ok: true, ids: ['a', 'b c', 'd'],
    message: 'hello world', name: 'Ahmed', text: 'abc', note: 'a b c', title: 'School ERP', free: 'Some free text here', nested: { x: 1 },
  });
  const ev = env.beacons[0].data;
  assert.equal(ev.type, 'event');
  assert.match(ev.vid, HEX32);
  assert.match(ev.sid, HEX32);
  assert.equal(ev.event.name, 'cta_email');
  assert.deepEqual(ev.event.data, { id: 'erp-school', n: 3, ok: true, ids: ['a', 'd'] });
  // content never reaches the wire, in any beacon
  env.sandbox.SHELL.track('project_open', { id: 'erp-school', label: 'School ERP' });
  env.hide();
  const wire = JSON.stringify(env.beacons.map((b) => b.data));
  for (const secret of ['hello world', 'Ahmed', 'School ERP', 'me@example.com', '967700000000', 'Some free text here']) {
    assert.ok(!wire.includes(secret), 'leaked: ' + secret);
  }
  // bad event names are dropped
  const before = env.beacons.length;
  env.sandbox.SHELL.__beacon('Bad Name', {});
  env.sandbox.SHELL.__beacon('', {});
  assert.equal(env.beacons.length, before);
});

test('ping carries the visible seconds and the sections reached', () => {
  const elements = { about: { id: 'about', isConnected: true }, projects: { id: 'projects', isConnected: true }, contact: { id: 'contact', isConnected: true } };
  const env = load({ elements, withIO: true });
  const io = env.observers[0];
  assert.ok(io, 'an observer exists');
  assert.deepEqual(io.targets.map((t) => t.id), ['about', 'projects', 'contact'], 'only #id of visible sections');
  io.cb([{ isIntersecting: true, target: elements.about }, { isIntersecting: false, target: elements.contact }, { isIntersecting: true, target: elements.projects }, { isIntersecting: true, target: elements.about }]);
  env.setNow(1000000 + 12400);
  env.hide();
  const ping = env.beacons.at(-1).data;
  assert.equal(ping.type, 'ping');
  assert.match(ping.vid, HEX32);
  assert.equal(ping.dur, 12);
  assert.deepEqual(ping.sections, ['about', 'projects']);
  // pagehide right after hidden carries nothing new
  env.fireWin('pagehide');
  assert.equal(env.beacons.filter((b) => b.data.type === 'ping').length, 1);
  // visible again for 5 s, then pagehide: a new ping with the total
  env.sandbox.document.visibilityState = 'visible';
  env.setNow(1000000 + 20000);
  env.fireDoc('visibilitychange');
  env.setNow(1000000 + 25000);
  env.fireWin('pagehide');
  assert.equal(env.beacons.at(-1).data.dur, 17);
});

test('theme change sets aa_theme for one year', () => {
  const env = load();
  const { SHELL } = env.sandbox;
  env.beacons.length = 0;
  const choose = SHELL.__ui.__test.chooseTheme;
  assert.equal(choose('neon'), true);
  const w = env.cookieWrites.find((c) => c.startsWith('aa_theme='));
  assert.equal(w.split(';')[0], 'aa_theme=neon');
  assert.match(w, /Path=\//);
  assert.match(w, /SameSite=Lax/);
  assert.match(w, /Max-Age=31536000\b/);
  assert.equal(env.store.get('aa_theme'), 'neon');
  assert.deepEqual(env.assigns, ['/?theme=neon']);
  const ev = env.beacons.find((b) => b.data.type === 'event');
  assert.equal(ev.data.event.name, 'theme_change');
  assert.deepEqual(ev.data.event.data, { from: 'cinematic', to: 'neon' });
  // not the current theme, unknown ids, junk and disabled themes change nothing
  env.assigns.length = 0;
  for (const bad of ['cinematic', 'nope', '../etc', 'Neon', '', null, 42]) assert.equal(choose(bad), false, String(bad));
  const some = load({ site: baseSite({ themes: { default: 'cinematic', enabled: ['cinematic', 'ledger'], switcher: true } }) });
  assert.equal(some.sandbox.SHELL.__ui.__test.chooseTheme('neon'), false);
  assert.equal(some.assigns.length, 0);
  // preview keeps the preview flag and never touches the owner's cookie
  const prev = load({ search: '?preview=1' });
  assert.equal(prev.sandbox.SHELL.__ui.__test.chooseTheme('ledger'), true);
  assert.deepEqual(prev.assigns, ['/?theme=ledger&preview=1']);
  assert.equal(prev.cookieWrites.length, 0);
  // the switcher is hidden when switcher is false or a single theme is enabled
  const t = (themes) => load({ site: baseSite({ themes }) }).sandbox.SHELL.__ui.__test.switcherOn();
  assert.equal(t({ default: 'cinematic', enabled: ALL_THEMES, switcher: true }), true);
  assert.equal(t({ default: 'cinematic', enabled: ALL_THEMES, switcher: false }), false);
  assert.equal(t({ default: 'cinematic', enabled: ['cinematic'], switcher: true }), false);
});

// ---------- palette ----------
test('arabic normalisation matches ya and alef variants', () => {
  const env = load();
  const { rank } = env.sandbox.SHELL.__ui.__test;
  const items = [
    { label: 'إدارة المشاريع' },
    { label: 'على الخريطة' },
    { label: 'أحمد' },
    { label: 'مدرسة' },
    { label: 'Laravel' },
    { label: 'بريد' },
  ];
  const find = (q) => plain(rank(items, q).map((i) => i.label));
  assert.deepEqual(find('اداره'), ['إدارة المشاريع'], 'alef with hamza and ta marbuta');
  assert.deepEqual(find('علي'), ['على الخريطة'], 'alef maqsura and ya');
  assert.deepEqual(find('احمد'), ['أحمد']);
  assert.deepEqual(find('مَدْرَسَه'), ['مدرسة'], 'tashkeel and ha for ta marbuta');
  assert.deepEqual(find('LARAVEL'), ['Laravel'], 'Latin case');
  assert.deepEqual(find('بر'), ['بريد'], 'prefix');
  assert.deepEqual(find('zzz'), []);
});

test('palette ranks exact before prefix before substring', () => {
  const env = load();
  const { rank, scoreItem } = env.sandbox.SHELL.__ui.__test;
  const items = [
    { label: 'Subprojects' },
    { label: 'Hosting projects' },
    { label: 'Project Alpha' },
    { label: 'Projects' },
    { label: 'Billing', keys: 'projects invoices' },
    { label: 'Unrelated' },
  ];
  assert.deepEqual(plain(rank(items, 'projects').map((i) => i.label)), ['Projects', 'Hosting projects', 'Subprojects', 'Billing']);
  assert.deepEqual(plain(rank(items, 'proj').map((i) => i.label)), ['Project Alpha', 'Projects', 'Hosting projects', 'Subprojects', 'Billing']);
  assert.equal(scoreItem('Projects', '', 'projects'), 0);
  assert.equal(scoreItem('Project Alpha', '', 'proj'), 1);
  assert.equal(scoreItem('Hosting projects', '', 'proj'), 2);
  assert.equal(scoreItem('Subprojects', '', 'proj'), 3);
  assert.equal(scoreItem('Billing', 'projects', 'proj'), 4);
  assert.equal(scoreItem('Unrelated', '', 'proj'), -1);
  // empty query keeps the original order; several words must all match
  assert.deepEqual(plain(rank(items, '  ').map((i) => i.label)), items.map((i) => i.label));
  assert.deepEqual(plain(rank(items, 'alpha project').map((i) => i.label)), ['Project Alpha']);
});

test('palette commands: sections, visible projects, other themes, safe actions only', () => {
  const env = load();
  const { buildCommands } = env.sandbox.SHELL.__ui.__test;
  const cmds = buildCommands();
  const kinds = (k) => plain(cmds.filter((c) => c.kind === k).map((c) => c.id));
  assert.deepEqual(kinds('section'), ['section:about', 'section:projects', 'section:contact']);
  assert.deepEqual(kinds('project'), ['project:erp-school'], 'hidden projects are not offered');
  assert.equal(kinds('theme').length, 8);
  assert.ok(!kinds('theme').includes('theme:cinematic'), 'the current theme is not offered');
  const actions = kinds('action');
  for (const id of ['action:lang', 'action:message', 'action:copy', 'action:guide', 'action:github', 'action:whatsapp', 'action:privacy']) assert.ok(actions.includes(id), id);
  assert.ok(!actions.includes('action:linkedin'), 'a javascript: link is dropped');
  const project = cmds.find((c) => c.id === 'project:erp-school');
  assert.match(project.keys, /Laravel/, 'projects are found by their skills');
  const { rank } = env.sandbox.SHELL.__ui.__test;
  assert.equal(rank(cmds, 'laravel')[0].id, 'project:erp-school');
  // no switcher: no theme commands
  const none = load({ site: baseSite({ themes: { default: 'cinematic', enabled: ALL_THEMES, switcher: false } }) });
  assert.equal(none.sandbox.SHELL.__ui.__test.buildCommands().filter((c) => c.kind === 'theme').length, 0);
  // Arabic labels
  env.sandbox.OPT.set('ar');
  assert.equal(env.sandbox.SHELL.__ui.__test.buildCommands().find((c) => c.id === 'section:about').label, 'نبذة');
  // URL helpers
  const { safeUrl, waUrl } = env.sandbox.SHELL.__ui.__test;
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('//evil.example/x'), '');
  assert.equal(safeUrl('https://a.example/x'), 'https://a.example/x');
  assert.equal(safeUrl('/assets/files/guide.pdf'), '/assets/files/guide.pdf');
  assert.equal(waUrl('+967 700 000 000', ''), 'https://wa.me/967700000000');
  assert.equal(waUrl('abc', ''), '');
});

// Ported from the retired tests/search.test.mjs and tests/estimator.test.mjs (palette lookups, outbound links).
test('palette finds projects by code and Arabic sections without the article, and no match is empty', () => {
  const env = load();
  const { buildCommands, rank } = env.sandbox.SHELL.__ui.__test;
  assert.equal(rank(buildCommands(), 'P-01')[0].id, 'project:erp-school');
  assert.deepEqual(plain(rank(buildCommands(), 'zzzz-nothing')), []);
  env.sandbox.OPT.set('ar');
  const ar = env.sandbox.SHELL.__ui.__test;
  assert.ok(plain(ar.rank(ar.buildCommands(), 'مشاريع')).some((c) => c.id === 'section:projects'));
  const all = ar.rank(ar.buildCommands(), '');
  assert.ok(all.length >= 3 && all.some((c) => c.kind === 'section') && all.some((c) => c.kind === 'action'), 'an empty query lists sections and actions');
});

test('WhatsApp links keep digits only and percent-encode Arabic text and line breaks', () => {
  const { waUrl } = load().sandbox.SHELL.__ui.__test;
  const wa = waUrl('+967 774 007 288', 'سطر\nثانٍ');
  assert.ok(wa.startsWith('https://wa.me/967774007288?text='));
  assert.doesNotMatch(wa, /[؀-ۿ\n ]/);
});

test('SITE.ui overrides the built-in text and every fallback key has both languages', () => {
  const env = load({ site: baseSite({ ui: { 'themes.button': P('Designs', 'التصميمات') } }) });
  const { S, FALLBACK, noticeText } = env.sandbox.SHELL.__ui.__test;
  assert.equal(S('themes.button'), 'Designs');
  assert.equal(S('cmd.open'), 'Commands');
  assert.equal(S('unknown.key'), 'unknown.key');
  env.sandbox.OPT.set('ar');
  assert.equal(S('themes.button'), 'التصميمات');
  for (const [k, v] of Object.entries(plain(FALLBACK))) {
    assert.ok(v.en && v.ar, k);
    assert.doesNotMatch(v.en + v.ar, /[–—]/, k);
  }
  assert.match(noticeText(), /^يتذكر هذا الموقع/);
  env.sandbox.OPT.set('en');
  assert.equal(noticeText(), 'This site remembers your theme and counts visits with a first-party cookie. No ads, no third parties.');
  env.sandbox.SITE.ui['notice.text'] = P('Seeded text', 'نص');
  assert.equal(noticeText(), 'Seeded text');
  env.sandbox.SITE.ui['privacy.notice'] = P('Edited text', 'نص معدل');
  assert.equal(noticeText(), 'Edited text');
});

// ---------- contact modal ----------
test('contact payload honeypot and limits', () => {
  const env = load();
  const { buildMessagePayload, fallbackLinks, sendMessage } = env.sandbox.SHELL.__ui.__test;
  const ok = plain(buildMessagePayload({ name: '  Sara  ', contact: ' sara@example.com ', message: '  Hello there  ', estimate: 'Total: 100', attach: true, hp: '' }));
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.payload, { name: 'Sara', contact: 'sara@example.com', message: 'Hello there', estimate: 'Total: 100', lang: 'en', theme: 'cinematic', hp: '' });
  assert.deepEqual(Object.keys(ok.payload), ['name', 'contact', 'message', 'estimate', 'lang', 'theme', 'hp']);
  // the honeypot value is passed through untouched (the server drops those messages)
  assert.equal(buildMessagePayload({ contact: 'c', message: 'Hello', hp: 'http://spam.example' }).payload.hp, 'http://spam.example');
  assert.equal(buildMessagePayload({ contact: 'c', message: 'Hello' }).payload.hp, '');
  // limits mirror the server: name 80, contact 1-120, message 5-2000, estimate 1500
  const f = (o) => plain(buildMessagePayload({ contact: 'c', message: 'Hello', ...o }));
  assert.equal(f({ name: 'n'.repeat(80) }).ok, true);
  assert.deepEqual(f({ name: 'n'.repeat(81) }).errors, { name: 'long' });
  assert.deepEqual(f({ contact: '' }).errors, { contact: 'required' });
  assert.deepEqual(f({ contact: '   ' }).errors, { contact: 'required' });
  assert.equal(f({ contact: 'c'.repeat(120) }).ok, true);
  assert.deepEqual(f({ contact: 'c'.repeat(121) }).errors, { contact: 'long' });
  assert.deepEqual(f({ message: 'abcd' }).errors, { message: 'short' });
  assert.equal(f({ message: 'abcde' }).ok, true);
  assert.equal(f({ message: 'm'.repeat(2000) }).ok, true);
  assert.deepEqual(f({ message: 'm'.repeat(2001) }).errors, { message: 'long' });
  assert.deepEqual(f({ message: '    a  ' }).errors, { message: 'short' }, 'spaces do not count');
  assert.equal(f({ estimate: 'e'.repeat(3000), attach: true }).payload.estimate.length, 1500);
  assert.equal(f({ estimate: 'Total: 100', attach: false }).payload.estimate, '');
  assert.equal(f({ estimate: 'Total: 100' }).payload.estimate, '', 'not attached unless asked');
  assert.deepEqual(plain(buildMessagePayload(null).errors), { contact: 'required', message: 'short' });
  env.sandbox.OPT.set('ar');
  assert.equal(buildMessagePayload({ contact: 'c', message: 'Hello' }).payload.lang, 'ar');
  // fallback links for an unreachable API
  const links = plain(fallbackLinks({ name: 'Sara', contact: '0777', message: 'Need a quote\nplease', estimate: 'Total: 100' }, 'Quote'));
  assert.match(links.mailto, /^mailto:me@example\.com\?subject=Quote&body=/);
  assert.ok(links.mailto.includes(encodeURIComponent('Need a quote\r\nplease')), 'line breaks are CRLF');
  assert.match(links.whatsapp, /^https:\/\/wa\.me\/967700000000\?text=/);
  assert.ok(decodeURIComponent(links.whatsapp.split('text=')[1]).includes('Total: 100'));
  const long = plain(fallbackLinks({ name: '', contact: 'c', message: 'x'.repeat(5000) }));
  assert.ok(decodeURIComponent(long.whatsapp.split('text=')[1]).length <= 700);
  env.sandbox.SITE.profile = { name: P('A', 'ا') };
  assert.deepEqual(plain(fallbackLinks({ message: 'hello there' })), { mailto: '', whatsapp: '' });
  assert.ok(typeof sendMessage === 'function');
});

test('sendMessage posts JSON to /api/message and classifies every outcome', async () => {
  const env = load();
  const { sendMessage } = env.sandbox.SHELL.__ui.__test;
  const calls = [];
  const answer = (status) => { env.sandbox.fetch = (url, init) => { calls.push({ url, init }); return status === 'reject' ? Promise.reject(new Error('offline')) : Promise.resolve({ status }); }; };
  const payload = { name: '', contact: 'c', message: 'Hello', estimate: '', lang: 'en', theme: 'cinematic', hp: '' };
  const kinds = {};
  for (const [status, kind] of [[201, 'ok'], [400, 'invalid'], [429, 'limit'], [500, 'server'], [503, 'server'], ['reject', 'network']]) {
    answer(status);
    kinds[status] = (await sendMessage(payload)).kind;
    assert.equal(kinds[status], kind, String(status));
  }
  const c = calls[0];
  assert.equal(c.url, '/api/message');
  assert.equal(c.init.method, 'POST');
  assert.equal(c.init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(c.init.body), payload);
  delete env.sandbox.fetch;
  assert.equal((await sendMessage(payload)).kind, 'network');
});

test('the shell never builds markup from strings (content stays inert text)', () => {
  assert.doesNotMatch(SHELL_SRC, /\.innerHTML|insertAdjacentHTML|\.outerHTML|document\.write|\beval\(|new Function/);
  assert.doesNotMatch(SHELL_SRC, /setAttribute\(\s*['"]on/, 'no inline event handler attributes');
  // hostile content is only ever passed through safeUrl: a project named like markup stays a plain label
  const env = load({ site: baseSite({ projects: [{ id: 'x1', name: P('<img src=x onerror=alert(1)>', '<b>x</b>'), visible: true }] }) });
  const item = env.sandbox.SHELL.__ui.__test.buildCommands().find((c) => c.id === 'project:x1');
  assert.equal(item.label, '<img src=x onerror=alert(1)>');
});

// ---------- privacy.html ----------
test('privacy.html names every cookie the shell sets', () => {
  const names = [...new Set(SHELL_SRC.match(/\baa_[a-z]+\b/g))].sort();
  for (const must of ['aa_theme', 'aa_lang', 'aa_vid', 'aa_consent', 'aa_sid']) assert.ok(names.includes(must), 'shell.js uses ' + must);
  for (const n of names) assert.ok(PRIVACY_HTML.includes('<code>' + n + '</code>'), 'privacy.html lists ' + n);
  // every cookie the shell writes is one of the documented four
  const written = new Set([...SHELL_SRC.matchAll(/setCookie\('(aa_[a-z]+)'/g)].map((m) => m[1]));
  assert.deepEqual([...written].sort(), ['aa_consent', 'aa_lang', 'aa_theme', 'aa_vid']);
  // the promises the shell keeps
  for (const text of ['180 days', 'raw IP', 'Do Not Track', 'aalashwal.sa@gmail.com', 'Path=/', 'SameSite=Lax']) assert.ok(PRIVACY_HTML.includes(text), text);
  assert.match(PRIVACY_HTML, /href="\/"/, 'back link');
  assert.match(PRIVACY_HTML, /lang=/);
  assert.match(PRIVACY_HTML, /dir="rtl"/);
  assert.match(PRIVACY_HTML, /<style>/);
  assert.doesNotMatch(PRIVACY_HTML, /<link[^>]+rel="stylesheet"/, 'no external CSS');
  assert.doesNotMatch(PRIVACY_HTML, /src="https?:/, 'no external scripts');
});

test('privacy.html and index.html contain no em or en dashes', () => {
  assert.doesNotMatch(PRIVACY_HTML, /[–—]/);
  assert.doesNotMatch(INDEX_HTML, /[–—]/);
});

// ---------- index.html router ----------
function routeWith({ search = '', hash = '', cookie = '', ls = {} } = {}) {
  const scripts = [...INDEX_HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1, 'exactly one inline router script (JSON-LD has a type)');
  const replaced = [];
  const ctx = vm.createContext({
    location: { search, hash, replace: (u) => replaced.push(u) },
    document: { cookie },
    localStorage: { getItem: (k) => (k in ls ? ls[k] : null) },
  });
  vm.runInContext(scripts[0], ctx);
  assert.equal(replaced.length, 1);
  return replaced[0];
}

test('index.html router picks cookie then default and rejects unknown ids', () => {
  assert.equal(routeWith(), '/themes/cinematic/', 'default');
  assert.equal(routeWith({ cookie: 'aa_theme=neon' }), '/themes/neon/', 'cookie');
  assert.equal(routeWith({ cookie: 'a=1; aa_theme=ledger; b=2' }), '/themes/ledger/', 'cookie among others');
  assert.equal(routeWith({ ls: { aa_theme: 'aurora' } }), '/themes/aurora/', 'localStorage');
  assert.equal(routeWith({ cookie: 'aa_theme=neon', ls: { aa_theme: 'aurora' } }), '/themes/neon/', 'cookie beats localStorage');
  assert.equal(routeWith({ search: '?theme=bench', cookie: 'aa_theme=neon' }), '/themes/bench/?theme=bench', 'query beats cookie and is kept');
  assert.equal(routeWith({ search: '?lang=ar&theme=desktop', hash: '#projects' }), '/themes/desktop/?lang=ar&theme=desktop#projects', 'query and hash survive');
  // unknown, malformed and hostile ids fall through to the next source, then to the default
  assert.equal(routeWith({ cookie: 'aa_theme=nope' }), '/themes/cinematic/');
  assert.equal(routeWith({ cookie: 'aa_theme=../admin' }), '/themes/cinematic/');
  assert.equal(routeWith({ cookie: 'aa_theme=%E0%A4%A' }), '/themes/cinematic/', 'bad escape');
  assert.equal(routeWith({ search: '?theme=nope', cookie: 'aa_theme=neon' }), '/themes/neon/?theme=nope', 'bad query falls to the cookie');
  assert.equal(routeWith({ search: '?theme=nope', cookie: 'aa_theme=zzz', ls: { aa_theme: 'broadside' } }), '/themes/broadside/?theme=nope');
  assert.equal(routeWith({ search: '?theme=Neon' }), '/themes/cinematic/?theme=Neon', 'ids are lower case');
  // all nine ids are accepted
  for (const id of ALL_THEMES) assert.equal(routeWith({ cookie: 'aa_theme=' + id }), '/themes/' + id + '/');
});

test('index.html keeps the SEO head, the Person data and links to all nine themes', () => {
  assert.match(INDEX_HTML, /<title>[^<]+<\/title>/);
  assert.match(INDEX_HTML, /<meta name="description" content="[^"]{40,}">/);
  assert.match(INDEX_HTML, /<link rel="canonical" href="https:\/\/ahmed-alashwal\.vercel\.app\/">/);
  assert.doesNotMatch(INDEX_HTML, /name="robots"/, 'stays indexable');
  const ld = INDEX_HTML.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ld);
  const person = JSON.parse(ld[1]);
  assert.equal(person['@type'], 'Person');
  assert.equal(person.name, 'Ahmed Alashwal');
  const noscript = INDEX_HTML.match(/<noscript>([\s\S]*?)<\/noscript>/)[1];
  for (const id of ALL_THEMES) assert.ok(noscript.includes('href="/themes/' + id + '/"'), id);
  // the ids the router accepts are exactly the manifest ids
  const ids = INDEX_HTML.match(/var IDS = \[([^\]]+)\]/)[1].match(/'([a-z]+)'/g).map((s) => s.slice(1, -1));
  assert.deepEqual(ids, ALL_THEMES);
});
