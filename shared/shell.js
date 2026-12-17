/*
 * Shell core: language state, theme tokens, content helpers and the analytics gate
 * shared by every theme. Classic script (IIFE, no modules). Defines window.OPT and window.SHELL.
 *
 * Required script order at the END of the theme's body:
 *   <script src="/shared/themes.js"></script>      window.THEMES (manifest)
 *   <script src="/shared/content.js"></script>     window.SITE   (baked content document)
 *   <script src="/shared/estimator.js"></script>   window.EstimatorEngine
 *   <script src="/themes/ID/ui.js"></script>       window.THEME_UI + window.THEME_TOKENS (read when the shell loads)
 *   <script src="/shared/shell.js" data-id="ID"></script>
 *   <script src="/themes/ID/app.js"></script>
 * Local stress testing only: <script src="/shared/stress-content.js"></script> goes after content.js and before shell.js.
 *
 * OPT   (backward compatible with the prototype review bar): lang, t(obj), on(fn), set(lang), toggle(), refresh()
 * SHELL: sections(), skillName(id), projectDetail(project), openContact(prefill), track(name, data), theme,
 *        themes(), ui(key), price(min, max, mode), estimator()
 * Internals: SHELL.__ui (openContact hook once the UI is mounted, plus __test helpers), SHELL.__beacon(name, data)
 * (analytics sink), SHELL.__core (pure helpers, consent state machine).
 *
 * Shell UI, consent and beacon (Task 6). All UI lives in a shadow root on document.body, so no theme CSS leaks in or out.
 *   Pill (bottom centre, the theme keeps 72 px free): Themes, language, Message, Commands. Icon-only under 560 px.
 *   Ctrl/Cmd+K opens the command palette. SHELL.openContact(prefill) opens the contact modal (POST /api/message).
 *   ?thumb=1 mounts no UI. ?preview=1 mounts the UI but writes no cookies, sends no analytics and no messages.
 * Event for themes: window 'shell:open-project' (CustomEvent, detail {id, handled:false}, cancelable). A theme that opens
 *   the project itself calls event.preventDefault() (or sets event.detail.handled = true); otherwise the shell scrolls to #projects.
 * SITE.ui keys read (the admin edits them; English and Arabic fallbacks are in FALLBACK below):
 *   shell.aria themes.button themes.title themes.aria lang.switch lang.aria
 *   message.pill message.title message.name message.optional message.contact message.contactHint message.body
 *   message.estimate message.send message.sending message.sent message.error message.needContact message.needBody
 *   message.preview message.fallback message.mailSubject message.close
 *   cmd.open cmd.close cmd.placeholder cmd.empty cmd.navigate cmd.sections cmd.projects cmd.themes cmd.actions cmd.results
 *   cmd.switchLang cmd.copyEmail cmd.guide cmd.github cmd.linkedin cmd.whatsapp contact.copied contact.write contact.whatsapp
 *   privacy.link privacy.notice (alias notice.text) notice.ok notice.accept notice.decline notice.more notice.on notice.off notice.dnt
 * Other content read: SITE.profile {email, whatsapp, github, linkedin, guidePdf}, SITE.themes {switcher, enabled},
 *   SITE.privacy {mode}, SITE.projects {id, name, sector, code, stack, visible} (palette), window.THEMES (bg, accent, fg, en, ar, line).
 * Storage written by the shell: cookies aa_lang and aa_theme (functional), aa_vid and aa_consent (analytics), and
 *   sessionStorage aa_sid (one random id per tab). Beacons go to POST /api/hit. See /privacy.html.
 */
(function () {
  'use strict';

  var win = window;
  var doc = document;
  var me = doc.currentScript;

  // ---------- small helpers ----------
  function isObj(v) { return v !== null && typeof v === 'object'; }
  function has(o, k) { return isObj(o) && Object.prototype.hasOwnProperty.call(o, k); }
  function site() { return isObj(win.SITE) ? win.SITE : {}; }
  function warn(e) { try { if (win.console && win.console.error) win.console.error(e); } catch (x) { /* ignore */ } }
  function safeDecode(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }

  function query(name) {
    var s = '';
    try { s = String(win.location.search || ''); } catch (e) { return null; }
    var parts = s.replace(/^\?/, '').split('&');
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i];
      var p = kv.indexOf('=');
      var k = safeDecode((p < 0 ? kv : kv.slice(0, p)).replace(/\+/g, ' '));
      if (k === name) return p < 0 ? '' : safeDecode(kv.slice(p + 1).replace(/\+/g, ' '));
    }
    return null;
  }

  function lsGet(k) { try { return win.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { win.localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }

  function getCookie(name) {
    var raw = '';
    try { raw = String(doc.cookie || ''); } catch (e) { return null; }
    var parts = raw.split(';');
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i].replace(/^\s+/, '');
      var p = s.indexOf('=');
      if (p > 0 && s.slice(0, p) === name) return safeDecode(s.slice(p + 1));
    }
    return null;
  }

  // days defaults to 365; days <= 0 expires the cookie.
  function setCookie(name, value, days) {
    if (!/^[A-Za-z0-9_-]+$/.test(String(name))) return false;
    var d = days === undefined ? 365 : +days;
    if (!isFinite(d)) d = 365;
    var secs = d > 0 ? Math.round(d * 86400) : 0;
    var c = name + '=' + encodeURIComponent(secs > 0 ? value : '') + '; Path=/; SameSite=Lax; Max-Age=' + secs;
    try { if (win.location.protocol === 'https:') c += '; Secure'; } catch (e) { /* ignore */ }
    try { doc.cookie = c; return true; } catch (e) { return false; }
  }

  function setThemeCookie(id) {
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,32}$/.test(id)) return false;
    var ok = setCookie('aa_theme', id, 365);
    lsSet('aa_theme', id);
    return ok;
  }

  function normalizeArabic(str) {
    var s = String(str == null ? '' : str);
    if (typeof s.normalize === 'function') s = s.normalize('NFKC');
    return s
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[آأإٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x6F0); })
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/^ | $/g, '');
  }

  // ---------- mode, theme id, language ----------
  var isPreview = query('preview') === '1';
  var isThumb = query('thumb') === '1';
  var passive = isPreview || isThumb; // preview and thumbnails never write visitor state or send analytics

  var theme = '';
  if (me) theme = (me.dataset && me.dataset.id) || (me.getAttribute && me.getAttribute('data-id')) || '';
  if (!theme && typeof win.SHELL_THEME === 'string') theme = win.SHELL_THEME;
  if (!theme) {
    var pm = /\/themes\/([a-z0-9-]+)\//.exec(String((win.location && win.location.pathname) || ''));
    theme = pm ? pm[1] : 'cinematic';
  }
  theme = String(theme).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'cinematic';

  function normLang(v) {
    var s = String(v == null ? '' : v).toLowerCase();
    if (/^ar([-_]|$)/.test(s)) return 'ar';
    if (/^en([-_]|$)/.test(s)) return 'en';
    return null;
  }
  var langFromQuery = normLang(query('lang'));
  var lang = langFromQuery || normLang(getCookie('aa_lang')) || normLang(lsGet('aa_lang')) || 'en';

  function persistLang() {
    if (passive) return;
    setCookie('aa_lang', lang, 365);
    lsSet('aa_lang', lang);
  }
  function applyDir() {
    var h = doc.documentElement;
    if (!h) return;
    h.lang = lang;
    h.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }

  // Text in the current language; falls back to English, then ''. Arrays are not handled here (see trList).
  function tr(o) {
    if (o == null) return '';
    if (typeof o === 'string') return o;
    if (typeof o === 'number') return String(o);
    if (isObj(o) && !Array.isArray(o)) {
      var v = o[lang];
      if (v != null && v !== '' && !isObj(v)) return String(v);
      v = o.en;
      return v != null && !isObj(v) ? String(v) : '';
    }
    return '';
  }
  function trList(o) {
    var arr = o;
    if (isObj(o) && !Array.isArray(o)) arr = Array.isArray(o[lang]) && o[lang].length ? o[lang] : o.en;
    if (!Array.isArray(arr)) return [];
    return arr.filter(function (x) { return typeof x === 'string' && x !== ''; });
  }

  // ---------- OPT (language state, subscribers) ----------
  var subs = [];
  var rev = 0; // content revision, bumped by OPT.refresh()

  function runSubs() {
    subs.slice().forEach(function (f) {
      try { f(lang); } catch (e) { warn(e); }
    });
  }

  var OPT = (win.OPT = {
    get lang() { return lang; },
    t: function (o) {
      return o && typeof o === 'object' && 'en' in o ? (o[lang] != null ? o[lang] : o.en) : o;
    },
    on: function (fn) {
      if (typeof fn !== 'function') return;
      subs.push(fn);
      try { fn(lang); } catch (e) { warn(e); }
    },
    set: function (l) {
      var prev = lang;
      lang = normLang(l) || 'en';
      persistLang();
      applyDir();
      estimatorLangChanged();
      runSubs();
      if (prev !== lang) SHELL.track('lang_change', { lang: lang });
    },
    toggle: function () { OPT.set(lang === 'en' ? 'ar' : 'en'); },
    // Re-reads window.SITE: tokens, estimator, then every subscriber exactly once.
    refresh: function () {
      rev++;
      applyTokens();
      applyDir();
      var rebuilt = estimatorRefresh();
      runSubs();
      if (rebuilt) notifyEstimator();
    },
  });
  applyDir();
  if (langFromQuery) persistLang();

  // ---------- page title ----------
  // SITE.seo.title in the current language, else "name | role" from the profile (same fallback as api/page.mjs).
  // Registered here, before any theme script runs, so on every OPT pass it runs first and a theme that sets its own
  // document.title afterwards still wins. A value that is not text, or is blank, leaves the title alone.
  function titleText(o) {
    return typeof o === 'string' || (isObj(o) && !Array.isArray(o)) ? tr(o).replace(/^\s+|\s+$/g, '') : '';
  }
  function applyTitle() {
    try {
      var s = site();
      var t = titleText(isObj(s.seo) ? s.seo.title : null);
      if (!t) {
        var p = isObj(s.profile) ? s.profile : {};
        t = [titleText(p.name), titleText(p.title)].filter(Boolean).join(' | ');
      }
      if (t) doc.title = t.slice(0, 160);
    } catch (e) { warn(e); }
  }
  OPT.on(applyTitle);

  // ---------- theme tokens (inline custom properties on <html>) ----------
  var appliedTokens = {};
  function declaredTokens() {
    var list = win.THEME_TOKENS;
    if (!Array.isArray(list)) return null; // absent: any custom property is allowed
    var d = {};
    list.forEach(function (t) { if (t && typeof t['var'] === 'string') d[t['var']] = 1; });
    return d;
  }
  function applyTokens() {
    var h = doc.documentElement;
    if (!h || !h.style) return;
    var s = site();
    var map = isObj(s.themeTokens) && isObj(s.themeTokens[theme]) ? s.themeTokens[theme] : {};
    var declared = declaredTokens();
    var next = {};
    Object.keys(map).forEach(function (name) {
      var val = map[name];
      if (!/^--[A-Za-z0-9_-]+$/.test(name)) return;
      if (declared && !declared[name]) return;
      if (typeof val !== 'string' || !/^#[0-9a-fA-F]{3,8}$/.test(val)) return;
      h.style.setProperty(name, val);
      next[name] = 1;
    });
    Object.keys(appliedTokens).forEach(function (name) {
      if (!next[name]) h.style.removeProperty(name);
    });
    appliedTokens = next;
  }
  applyTokens(); // the script sits at the end of body: apply immediately
  if (doc.readyState === 'loading' && doc.addEventListener) doc.addEventListener('DOMContentLoaded', applyTokens);

  // ---------- consent and analytics gate ----------
  // consentMem is the choice made in this page (setConsent). It is read first, so a Decline holds for the rest of the
  // page life even when cookies and localStorage are both blocked and nothing could be stored.
  var consentMem = null;
  function consentValue() {
    if (consentMem !== null) return consentMem;
    var c = getCookie('aa_consent');
    var l = lsGet('aa_consent');
    if (c === '0' || l === '0') return '0';
    if (c === '1' || l === '1') return '1';
    return null;
  }
  function trackAllowed() {
    if (passive) return false;
    var p = site().privacy;
    var mode = isObj(p) ? p.mode : null;
    if (mode === 'off') return false;
    if (dntOn()) return false; // Do Not Track and Global Privacy Control
    var c = consentValue();
    if (c === '0') return false;
    if (mode === 'optin' && c !== '1') return false;
    return true;
  }

  // ---------- estimator (stable wrapper around EstimatorEngine) ----------
  var inertResult = function () {
    return { lines: [], subtotal: { min: 0, max: 0, open: false }, discount: null, vat: null, total: { min: 0, max: 0, open: false }, label: '', empty: true };
  };
  function inertEngine() {
    return {
      items: function () { return []; },
      set: function () {},
      reset: function () {},
      result: inertResult,
      message: function () { return ''; },
      on: function () { return function () {}; },
      setLang: function () {},
    };
  }
  var est = { inner: null, inert: false, site: null, rev: -1, off: null, fns: [] };

  function buildEngine() {
    var E = win.EstimatorEngine;
    var s = site();
    if (E && typeof E.create === 'function') {
      try {
        return { engine: E.create({ services: s.services, pricing: s.pricing, lang: lang, ui: s.ui }), inert: false };
      } catch (e) { warn(e); }
    }
    return { engine: inertEngine(), inert: true };
  }
  function snapshot(engine) {
    try {
      return engine.items().filter(function (it) { return it && it.selected; }).map(function (it) {
        return { id: it.id, kind: it.kind, qty: it.qty };
      });
    } catch (e) { return []; }
  }
  // Re-select what still exists; a few passes so items that "require" another can follow it.
  function restore(engine, snap) {
    var pending = snap.slice();
    for (var pass = 0; pass < 4 && pending.length; pass++) {
      var left = [];
      var items = [];
      try { items = engine.items(); } catch (e) { return; }
      pending.forEach(function (s) {
        var it = null;
        for (var i = 0; i < items.length; i++) if (items[i] && items[i].id === s.id) { it = items[i]; break; }
        if (!it) return; // id no longer exists: drop it
        if (it.disabled) { left.push(s); return; }
        try { engine.set(s.id, it.kind === 'quantity' ? (s.kind === 'quantity' && typeof s.qty === 'number' ? s.qty : 1) : true); } catch (e) { /* ignore */ }
        try { items = engine.items(); } catch (e) { return; }
      });
      if (left.length === pending.length) break;
      pending = left;
    }
  }
  function subscribeEngine(engine) {
    if (typeof engine.on !== 'function') return null;
    var off = engine.on(function () {
      var args = arguments;
      est.fns.slice().forEach(function (f) {
        try { f.apply(null, args); } catch (e) { warn(e); }
      });
    });
    return typeof off === 'function' ? off : null;
  }
  function rebuildEstimator() {
    var snap = est.inner && !est.inert ? snapshot(est.inner) : [];
    if (est.off) { try { est.off(); } catch (e) { /* ignore */ } est.off = null; }
    var b = buildEngine();
    if (snap.length) restore(b.engine, snap);
    est.inner = b.engine;
    est.inert = b.inert;
    est.site = win.SITE;
    est.rev = rev;
    est.off = subscribeEngine(b.engine);
    // pass through any extra methods the engine offers
    Object.keys(b.engine).forEach(function (k) {
      if (typeof b.engine[k] === 'function' && !has(estimatorApi, k)) {
        estimatorApi[k] = function () {
          ensureEstimator();
          var f = est.inner[k];
          return typeof f === 'function' ? f.apply(est.inner, arguments) : undefined;
        };
      }
    });
  }
  function ensureEstimator() {
    if (!est.inner || est.site !== win.SITE || est.rev !== rev || (est.inert && win.EstimatorEngine)) rebuildEstimator();
  }
  function estimatorRefresh() {
    if (!est.inner) return false; // never requested: nothing to keep in sync
    rebuildEstimator();
    return true;
  }
  function estimatorLangChanged() {
    if (!est.inner || est.inert) return;
    if (typeof est.inner.setLang === 'function') {
      try { est.inner.setLang(lang); } catch (e) { warn(e); }
    } else {
      rebuildEstimator();
    }
  }
  function notifyEstimator() {
    est.fns.slice().forEach(function (f) {
      try { f(); } catch (e) { warn(e); }
    });
  }

  var estimatorApi = {
    on: function (fn) {
      if (typeof fn !== 'function') return function () {};
      est.fns.push(fn);
      return function () {
        var i = est.fns.indexOf(fn);
        if (i >= 0) est.fns.splice(i, 1);
      };
    },
  };
  ['items', 'set', 'reset', 'result', 'message'].forEach(function (k) {
    estimatorApi[k] = function () {
      ensureEstimator();
      var f = est.inner[k];
      if (typeof f === 'function') return f.apply(est.inner, arguments);
      return k === 'items' ? [] : k === 'message' ? '' : k === 'result' ? inertResult() : undefined;
    };
  });

  // ---------- content helpers ----------
  var DEFAULT_SECTIONS = ['about', 'skills', 'projects', 'log', 'services', 'contact'];

  function sections() {
    var s = site();
    var list = Array.isArray(s.sections)
      ? s.sections
      : DEFAULT_SECTIONS.map(function (id) { return { id: id, visible: true }; });
    var nav = isObj(s.nav) ? s.nav : {};
    var seen = {};
    var out = [];
    list.forEach(function (x) {
      if (!isObj(x) || typeof x.id !== 'string' || !x.id || x.visible === false || has(seen, x.id)) return;
      seen[x.id] = 1;
      var label = nav[x.id];
      if (typeof label === 'string') label = { en: label, ar: label };
      if (!isObj(label)) label = { en: x.id, ar: x.id };
      out.push({ id: x.id, label: label });
    });
    return out;
  }

  function skillName(id) {
    var list = site().skills;
    if (Array.isArray(list)) {
      for (var i = 0; i < list.length; i++) {
        if (isObj(list[i]) && list[i].id === id) {
          var n = tr(list[i].name);
          if (n) return n;
          break;
        }
      }
    }
    return id == null ? '' : String(id);
  }

  function ui(key) {
    key = String(key);
    var s = site();
    var v;
    var tt = isObj(s.themeText) && isObj(s.themeText[theme]) ? s.themeText[theme] : null;
    if (tt && has(tt, key)) { v = tr(tt[key]); if (v) return v; }
    if (has(win.THEME_UI, key)) { v = tr(win.THEME_UI[key]); if (v) return v; }
    return key;
  }

  function lookup(obj, key) {
    if (has(obj, key)) return obj[key];
    var cur = obj;
    var parts = key.split('.');
    for (var i = 0; i < parts.length; i++) {
      if (!has(cur, parts[i])) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }
  var DETAIL_LABELS = {
    'detail.context': { en: 'Context', ar: 'السياق' },
    'detail.built': { en: 'What I built', ar: 'ما قمت ببنائه' },
    'detail.engineering': { en: 'Engineering notes', ar: 'ملاحظات هندسية' },
  };
  function detailLabel(key) {
    return tr(lookup(site().ui, key)) || tr(DETAIL_LABELS[key]);
  }
  function node(tag, text) {
    var n = doc.createElement(tag);
    if (text != null) n.textContent = text;
    return n;
  }
  function projectDetail(project) {
    var frag = doc.createDocumentFragment();
    var d = isObj(project) && isObj(project.detail) ? project.detail : {};
    var ctx = tr(d.context);
    if (ctx) {
      frag.appendChild(node('h3', detailLabel('detail.context')));
      frag.appendChild(node('p', ctx));
    }
    [['detail.built', d.built], ['detail.engineering', d.engineering]].forEach(function (part) {
      var items = trList(part[1]);
      if (!items.length) return;
      frag.appendChild(node('h3', detailLabel(part[0])));
      var ul = node('ul');
      items.forEach(function (t) { ul.appendChild(node('li', t)); });
      frag.appendChild(ul);
    });
    return frag;
  }

  function themes() {
    var all = Array.isArray(win.THEMES) ? win.THEMES : [];
    var t = site().themes;
    var enabled = isObj(t) && Array.isArray(t.enabled) ? t.enabled : null;
    if (!enabled) return all.slice();
    return all.filter(function (m) { return isObj(m) && enabled.indexOf(m.id) >= 0; });
  }

  // Used only when EstimatorEngine is missing.
  function fallbackPrice(min, max, mode) {
    var ar = lang === 'ar';
    if (mode === 'ask') return ar ? 'تواصل للسعر' : 'Contact for price';
    if (mode === 'fixed' && !(+min)) return ar ? 'مجاناً' : 'Free';
    var p = site().pricing;
    var cur = isObj(p) && isObj(p.currency) ? p.currency : {};
    var sym = tr(cur.symbol) || String(cur.code || '');
    function fmt(n) {
      var s = String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      if (!sym) return s;
      return cur.position === 'after' ? s + ' ' + sym : sym + ' ' + s;
    }
    if (mode === 'from') return (ar ? 'تبدأ من ' : 'From ') + fmt(min);
    if (typeof max === 'number' && max > min) return fmt(min) + ' - ' + fmt(max);
    return fmt(min);
  }
  function price(min, max, mode) {
    var E = win.EstimatorEngine;
    if (E && typeof E.formatPrice === 'function') {
      var s = site();
      // 6th argument: SITE.ui, so the owner can edit the "From" and "Contact for price" wording
      try { return String(E.formatPrice(s.pricing, min, max === undefined ? null : max, mode, lang, isObj(s.ui) ? s.ui : undefined)); } catch (e) { warn(e); }
    }
    return fallbackPrice(min, max, mode);
  }

  function openContact(prefill) {
    var hook = SHELL.__ui;
    if (hook && typeof hook.openContact === 'function') { hook.openContact(prefill); return; }
    var p = isObj(prefill) ? prefill : {};
    var prof = site().profile;
    var email = isObj(prof) && typeof prof.email === 'string' ? prof.email : '';
    if (!/^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(email)) return;
    var body = typeof p.message === 'string' ? p.message : '';
    if (typeof p.estimate === 'string' && p.estimate) body += (body ? '\n\n' : '') + p.estimate;
    var q = [];
    if (typeof p.subject === 'string' && p.subject) q.push('subject=' + encodeURIComponent(p.subject));
    if (body) q.push('body=' + encodeURIComponent(body.replace(/\r?\n/g, '\r\n')));
    try { win.location.href = 'mailto:' + email + (q.length ? '?' + q.join('&') : ''); } catch (e) { warn(e); }
  }

  function track(name, data) {
    if (typeof name !== 'string' || !name) return;
    if (typeof SHELL.__beacon !== 'function') return; // Task 6 wires the beacon
    if (!trackAllowed()) return;
    try { SHELL.__beacon(name, data); } catch (e) { warn(e); }
  }

  var SHELL = (win.SHELL = {
    theme: theme,
    themes: themes,
    sections: sections,
    skillName: skillName,
    projectDetail: projectDetail,
    openContact: openContact,
    track: track,
    ui: ui,
    price: price,
    estimator: function () { ensureEstimator(); return estimatorApi; },
    __ui: null,
    __core: {
      getCookie: getCookie,
      setCookie: setCookie,
      setThemeCookie: setThemeCookie,
      normalizeArabic: normalizeArabic,
      trackAllowed: trackAllowed,
      consent: consentValue,
      applyTokens: applyTokens,
      query: query,
      preview: isPreview,
      thumb: isThumb,
    },
  });

  // ---------- preview: the admin pushes content in with postMessage ----------
  if (isPreview && typeof win.addEventListener === 'function') {
    win.addEventListener('message', function (e) {
      var origin = '';
      try { origin = win.location.origin; } catch (x) { /* ignore */ }
      if (!e || !origin || origin === 'null' || e.origin !== origin) return;
      var d = e.data;
      if (!isObj(d) || d.type !== 'site' || !isObj(d.content) || Array.isArray(d.content)) return;
      win.SITE = d.content;
      OPT.refresh();
    });
  }

  // =====================================================================
  // Task 6: texts, consent state machine, analytics beacon
  // =====================================================================
  function P(en, ar) { return { en: en, ar: ar }; }

  // SITE.ui keys with fallbacks, so the shell works with an empty `ui` block.
  var FALLBACK = {
    'shell.aria': P('Site controls', 'أدوات الموقع'),
    'themes.button': P('Themes', 'التصاميم'),
    'themes.title': P('Choose a theme', 'اختر تصميماً'),
    'themes.aria': P('Theme switcher', 'مبدّل التصاميم'),
    'lang.switch': P('العربية', 'English'),
    'lang.aria': P('Switch to Arabic', 'التبديل إلى الإنجليزية'),
    'message.pill': P('Message', 'رسالة'),
    'message.title': P('Send a message', 'أرسل رسالة'),
    'message.name': P('Your name', 'اسمك'),
    'message.optional': P('optional', 'اختياري'),
    'message.contact': P('Email or phone', 'البريد أو الهاتف'),
    'message.contactHint': P('A phone number, email or WhatsApp number so I can reply.', 'رقم هاتف أو بريد إلكتروني أو رقم واتساب لأتمكن من الرد.'),
    'message.body': P('Your message', 'رسالتك'),
    'message.estimate': P('Attach my estimate', 'إرفاق تقديري'),
    'message.send': P('Send', 'إرسال'),
    'message.sending': P('Sending...', 'جارٍ الإرسال...'),
    'message.sent': P('Thank you. Your message was sent and I will reply soon.', 'شكراً لك. وصلت رسالتك وسأرد عليك قريباً.'),
    'message.error': P('The message could not be sent. Please try again, or write by email or WhatsApp.', 'تعذر إرسال الرسالة. حاول مرة أخرى أو راسلني عبر البريد أو واتساب.'),
    'message.needContact': P('Please add a phone number, email or WhatsApp so I can reply.', 'يرجى إضافة رقم هاتف أو بريد أو واتساب لأتمكن من الرد.'),
    'message.needBody': P('Please write at least 5 characters.', 'يرجى كتابة 5 أحرف على الأقل.'),
    'message.preview': P('Preview mode: messages are not sent.', 'وضع المعاينة: لا تُرسل الرسائل.'),
    'message.fallback': P('You can also reach me directly:', 'يمكنك أيضاً التواصل معي مباشرة:'),
    'message.mailSubject': P('Message from your website', 'رسالة من موقعك'),
    'message.close': P('Close', 'إغلاق'),
    'cmd.open': P('Commands', 'الأوامر'),
    'cmd.close': P('Close commands', 'إغلاق الأوامر'),
    'cmd.placeholder': P('Search sections, projects, skills...', 'ابحث في الأقسام والمشاريع والمهارات...'),
    'cmd.empty': P('No matches. Try a project or a section name.', 'لا نتائج. جرّب اسم مشروع أو قسم.'),
    'cmd.navigate': P('Up and down to move, Enter to open, Esc to close', 'الأسهم للتنقل، Enter للفتح، Esc للإغلاق'),
    'cmd.sections': P('Sections', 'الأقسام'),
    'cmd.projects': P('Projects', 'المشاريع'),
    'cmd.themes': P('Themes', 'التصاميم'),
    'cmd.actions': P('Actions', 'إجراءات'),
    'cmd.results': P('{n} results', '{n} نتيجة'),
    'cmd.switchLang': P('Switch language to Arabic', 'تبديل اللغة إلى الإنجليزية'),
    'cmd.copyEmail': P('Copy email address', 'نسخ البريد الإلكتروني'),
    'cmd.guide': P('Download the price guide (PDF)', 'تنزيل دليل الأسعار (PDF)'),
    'cmd.github': P('Open GitHub', 'فتح GitHub'),
    'cmd.linkedin': P('Open LinkedIn', 'فتح LinkedIn'),
    'cmd.whatsapp': P('Message on WhatsApp', 'راسلني عبر واتساب'),
    'contact.copied': P('Copied', 'نُسخ'),
    'contact.write': P('Write an email', 'اكتب بريداً'),
    'contact.whatsapp': P('Message on WhatsApp', 'راسلني عبر واتساب'),
    'privacy.link': P('Privacy', 'الخصوصية'),
    'privacy.notice': P('This site remembers your theme and counts visits with a first-party cookie. No ads, no third parties.', 'يتذكر هذا الموقع تصميمك المفضل ويحصي الزيارات بملف تعريف ارتباط خاص به. بلا إعلانات وبلا أطراف ثالثة.'),
    'notice.ok': P('OK', 'حسناً'),
    'notice.accept': P('Accept', 'موافق'),
    'notice.decline': P('Decline', 'رفض'),
    'notice.more': P('Privacy details', 'تفاصيل الخصوصية'),
    'notice.on': P('Visit counting is on.', 'احتساب الزيارات مفعّل.'),
    'notice.off': P('Visit counting is off.', 'احتساب الزيارات متوقف.'),
    'notice.dnt': P('Your browser asks sites not to track you, so nothing is recorded.', 'متصفحك يطلب عدم التتبع، لذلك لا يُسجَّل شيء.'),
  };
  function uiRaw(key) {
    var u = site().ui;
    return isObj(u) && has(u, key) ? tr(u[key]) : '';
  }
  // Text for a shell string: SITE.ui first, then the built-in fallback, then the key.
  function S(key) { return uiRaw(key) || (has(FALLBACK, key) ? tr(FALLBACK[key]) : '') || key; }
  function noticeText() { return uiRaw('privacy.notice') || uiRaw('notice.text') || tr(FALLBACK['privacy.notice']); }

  // ---------- URL helpers (content is untrusted: only http(s), mailto, tel and same-site paths) ----------
  function safeUrl(u) {
    var s = typeof u === 'string' ? u.trim() : '';
    if (/^(https?:\/\/|mailto:|tel:)[^\s<>"\\]+$/i.test(s)) return s;
    if (/^\/(?!\/)[^\s<>"\\]*$/.test(s)) return s;
    return '';
  }
  function waUrl(number, text) {
    var d = String(number == null ? '' : number).replace(/\D/g, '');
    if (d.length < 6 || d.length > 16) return '';
    return 'https://wa.me/' + d + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  function emailOk(e) { return typeof e === 'string' && /^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(e); }
  function profile() { var p = site().profile; return isObj(p) ? p : {}; }

  // ---------- consent state machine ----------
  // consentValue() (above) is null (unset), '1' or '0'. trackAllowed() combines it with privacy.mode, DNT and preview/thumb.
  var an = { started: false, vid: '', sid: '', sections: [], seen: {}, dur: 0, visSince: 0, lastPing: '', io: null, observed: [], wired: false, timer: 0 };
  var HEX32 = /^[0-9a-f]{32}$/;

  // The browser's opt-out signals: Do Not Track ('1' or 'yes') and Global Privacy Control (literally true). The server
  // already drops Sec-GPC requests, so the client sends nothing either.
  function dntOn() {
    try {
      var n = win.navigator;
      return !!n && (n.doNotTrack === '1' || n.doNotTrack === 'yes' || n.globalPrivacyControl === true);
    } catch (e) { return false; }
  }
  function privacyMode() {
    var p = site().privacy;
    var m = isObj(p) ? p.mode : null;
    return m === 'off' || m === 'optin' ? m : 'notice';
  }
  // Automatic first-visit notice: only while no choice is stored, and never for off, DNT, preview or thumb.
  function noticeNeeded() {
    if (passive || dntOn() || privacyMode() === 'off') return false;
    return consentValue() === null;
  }
  function clearVisitor() {
    an.vid = '';
    an.sid = '';
    if (getCookie('aa_vid') !== null) setCookie('aa_vid', '', 0);
    try { win.sessionStorage.removeItem('aa_sid'); } catch (e) { /* ignore */ }
  }
  // v is '1' (accept) or '0' (decline). Decline deletes aa_vid and stops every beacon. Returns false when nothing may be stored.
  function setConsent(v) {
    if (passive || dntOn() || privacyMode() === 'off' || (v !== '1' && v !== '0')) return false;
    consentMem = v;
    setCookie('aa_consent', v, 365);
    lsSet('aa_consent', v);
    if (v === '0') { stopAnalytics(); clearVisitor(); } else startAnalytics();
    return true;
  }
  // A visitor id left over from before a decline, DNT, mode change to off or opt-in is removed at once.
  function enforceStartup() {
    if (passive) return;
    if (!trackAllowed() && getCookie('aa_vid') !== null) clearVisitor();
  }

  // ---------- beacon ----------
  function randHex(bytes) {
    var c = win.crypto;
    if (!c || typeof c.getRandomValues !== 'function') return '';
    try {
      var a = new Uint8Array(bytes);
      c.getRandomValues(a);
      var s = '';
      for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? '0' : '') + a[i].toString(16);
      return s;
    } catch (e) { return ''; }
  }
  function ssGet(k) { try { return win.sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { win.sessionStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }

  // The visitor id exists only while tracking is allowed (never created or returned otherwise).
  function getVid() {
    if (!trackAllowed()) return '';
    if (an.vid) return an.vid;
    var v = getCookie('aa_vid');
    if (!(typeof v === 'string' && HEX32.test(v))) {
      v = randHex(16);
      if (!v) return '';
      setCookie('aa_vid', v, 365);
    }
    an.vid = v;
    return v;
  }
  function getSid() {
    if (!trackAllowed()) return '';
    if (an.sid) return an.sid;
    var s = ssGet('aa_sid');
    if (!(typeof s === 'string' && HEX32.test(s))) {
      s = randHex(16);
      if (!s) return '';
      ssSet('aa_sid', s);
    }
    an.sid = s;
    return s;
  }
  function ids() {
    var vid = getVid();
    if (!vid) return null;
    var sid = getSid();
    return sid ? { vid: vid, sid: sid } : null;
  }

  function post(obj) {
    var body;
    try { body = JSON.stringify(obj); } catch (e) { return false; }
    try {
      var nav = win.navigator;
      if (nav && typeof nav.sendBeacon === 'function' && typeof win.Blob === 'function' &&
          nav.sendBeacon('/api/hit', new win.Blob([body], { type: 'application/json' }))) return true;
    } catch (e) { /* fall through to fetch */ }
    try {
      if (typeof win.fetch === 'function') {
        var p = win.fetch('/api/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true, credentials: 'same-origin' });
        if (p && typeof p['catch'] === 'function') p['catch'](function () { /* beacons are best effort */ });
        return true;
      }
    } catch (e) { /* never throw */ }
    return false;
  }

  function refHost() {
    var r = '';
    try { r = String(doc.referrer || ''); } catch (e) { return ''; }
    var m = /^https?:\/\/(?:[^\/?#@]*@)?([^\/?#:]+)/i.exec(r);
    if (!m) return '';
    var host = m[1].toLowerCase().slice(0, 100);
    var own = '';
    try { own = String(win.location.hostname || '').toLowerCase(); } catch (e) { /* ignore */ }
    return host === own ? '' : host; // an internal referrer (theme switch, privacy page) is not a source
  }
  function cleanTag(v) {
    return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>"'`\\]/g, '').replace(/\s+/g, ' ').replace(/^ | $/g, '').slice(0, 64);
  }
  function utmParams() {
    var out = {};
    [['source', 'utm_source'], ['medium', 'utm_medium'], ['campaign', 'utm_campaign']].forEach(function (p) {
      var v = cleanTag(query(p[1]));
      if (v) out[p[0]] = v;
    });
    return out;
  }
  function intOf(n) { n = Math.round(+n); return isFinite(n) && n > 0 && n < 100000 ? n : 0; }

  function buildVisit(id) {
    var scr = win.screen || {};
    var path = '/';
    try { path = String(win.location.pathname || '/').slice(0, 200); } catch (e) { /* ignore */ }
    return {
      type: 'visit', vid: id.vid, sid: id.sid, theme: theme, lang: lang, path: path, ref: refHost(),
      utm: utmParams(), screen: { w: intOf(scr.width), h: intOf(scr.height) }, consent: true,
    };
  }

  // Event data may carry ids, numbers and booleans only: never names, messages or other free text.
  var DENY_KEYS = /^(message|name|contact|email|phone|text|body|title|subject|estimate|note|content|label|summary|query|q)$/i;
  var ID_VALUE = /^[A-Za-z0-9_.:-]{1,64}$/;
  function cleanData(d) {
    var out = {};
    var n = 0;
    if (!isObj(d) || Array.isArray(d)) return out;
    Object.keys(d).forEach(function (k) {
      if (n >= 8 || !/^[a-z][A-Za-z0-9_]{0,31}$/.test(k) || DENY_KEYS.test(k)) return;
      var v = d[k];
      if (typeof v === 'number' && isFinite(v)) out[k] = Math.round(v * 100) / 100;
      else if (typeof v === 'boolean') out[k] = v;
      else if (typeof v === 'string' && ID_VALUE.test(v)) out[k] = v;
      else if (Array.isArray(v)) {
        var arr = v.filter(function (x) { return typeof x === 'string' && ID_VALUE.test(x); }).slice(0, 12);
        if (!arr.length) return;
        out[k] = arr;
      } else return;
      n++;
    });
    return out;
  }

  function beacon(name, data) { // SHELL.__beacon: gated by SHELL.track and again here
    try {
      if (typeof name !== 'string' || !/^[a-z][a-z0-9_]{0,31}$/.test(name) || !trackAllowed()) return;
      startAnalytics(); // the visit always goes first
      var id = ids();
      if (!id) return;
      post({ type: 'event', vid: id.vid, sid: id.sid, consent: true, event: { name: name, data: cleanData(data) } });
    } catch (e) { warn(e); }
  }

  function accrue() {
    if (!an.visSince) return;
    var now = Date.now();
    an.dur = Math.min(86400, an.dur + Math.max(0, now - an.visSince) / 1000);
    an.visSince = now;
  }
  function flushPing() {
    try {
      if (!an.started || !trackAllowed()) return;
      accrue();
      var id = ids();
      if (!id) return;
      var dur = Math.round(an.dur);
      var sig = dur + '|' + an.sections.join(',');
      if (sig === an.lastPing) return;
      an.lastPing = sig;
      post({ type: 'ping', vid: id.vid, sid: id.sid, consent: true, dur: dur, sections: an.sections.slice() });
    } catch (e) { warn(e); }
  }
  function onVisibility() {
    if (!an.started) return;
    if (doc.visibilityState === 'hidden') { accrue(); an.visSince = 0; flushPing(); } else if (!an.visSince) an.visSince = Date.now();
  }
  function onPageHide() {
    if (!an.started) return;
    accrue();
    an.visSince = 0;
    flushPing();
  }
  function onPageShow(e) { if (e && e.persisted && an.started && !an.visSince) an.visSince = Date.now(); }

  function markSection(id) {
    if (typeof id !== 'string' || has(an.seen, id) || an.sections.length >= 12) return;
    an.seen[id] = 1;
    an.sections.push(id);
  }
  // Watches the #id elements of the visible sections. Themes build them after this script, so it is re-run later.
  function scanSections() {
    try {
      if (!an.started || !trackAllowed() || typeof win.IntersectionObserver !== 'function' || typeof doc.getElementById !== 'function') return;
      if (!an.io) {
        an.io = new win.IntersectionObserver(function (entries) {
          entries.forEach(function (en) { if (en && en.isIntersecting && en.target && en.target.id) markSection(en.target.id); });
        }, { rootMargin: '0px 0px -35% 0px', threshold: 0 });
      }
      an.observed = an.observed.filter(function (el) {
        if (el && el.isConnected === false) { try { an.io.unobserve(el); } catch (e) { /* ignore */ } return false; }
        return true;
      });
      sections().forEach(function (s) {
        var el = doc.getElementById(s.id);
        if (el && an.observed.indexOf(el) < 0) { an.observed.push(el); an.io.observe(el); }
      });
    } catch (e) { warn(e); }
  }
  function scheduleScan() {
    if (typeof win.setTimeout !== 'function') { scanSections(); return; }
    if (an.timer) win.clearTimeout(an.timer);
    an.timer = win.setTimeout(scanSections, 250);
  }

  function startAnalytics() {
    try {
      if (an.started || !trackAllowed()) return;
      var id = ids();
      if (!id) return;
      an.started = true;
      an.sections = [];
      an.seen = {};
      an.dur = 0;
      an.lastPing = '';
      an.visSince = doc.visibilityState === 'hidden' ? 0 : Date.now();
      post(buildVisit(id));
      if (!an.wired) {
        an.wired = true;
        if (typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', onVisibility);
        if (typeof win.addEventListener === 'function') {
          win.addEventListener('pagehide', onPageHide);
          win.addEventListener('pageshow', onPageShow);
          win.addEventListener('load', scheduleScan);
        }
      }
      scanSections();
      if (typeof win.setTimeout === 'function') win.setTimeout(scanSections, 1500);
    } catch (e) { warn(e); }
  }
  function stopAnalytics() {
    an.started = false;
    an.visSince = 0;
    if (an.io) { try { an.io.disconnect(); } catch (e) { /* ignore */ } an.io = null; }
    an.observed = [];
  }

  SHELL.__beacon = beacon;
  SHELL.__core.dnt = dntOn;
  SHELL.__core.privacyMode = privacyMode;
  SHELL.__core.setConsent = setConsent;
  SHELL.__core.noticeNeeded = noticeNeeded;
  SHELL.__core.startAnalytics = startAnalytics;
  SHELL.__core.stopAnalytics = stopAnalytics;

  // =====================================================================
  // Task 6: shell UI (everything below runs only when a real DOM with shadow roots exists)
  // =====================================================================
  var THEME_ID = /^[a-z0-9-]{1,32}$/;
  var HEXCOLOR = /^#[0-9a-fA-F]{3,8}$/;

  var CSS = [
    ':host{all:initial}',
    '*,*::before,*::after{box-sizing:border-box}',
    '[hidden]{display:none!important}',
    '.ui{color-scheme:dark;--solid:#0C111E;--ink:rgba(10,14,24,.92);--line:rgba(255,255,255,.16);--text:#F2F5FA;--mute:#B7C1D6;--cobalt:#2F5FD0;--cobalt-hi:#3F72E6;--ring:#8FB0FF;--bad:#FFA3AB;--field:#141B2D;' +
      'font:500 14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue","Noto Sans Arabic",Tahoma,"Geeza Pro",Arial,sans-serif;color:var(--text);text-align:start;-webkit-text-size-adjust:100%}',
    '.ui[dir=rtl]{font-family:"Segoe UI","Noto Sans Arabic",Tahoma,"Geeza Pro",system-ui,Arial,sans-serif}',
    '.ui[dir=rtl] *{letter-spacing:0!important}',
    'button,a,input,textarea{font:inherit;color:inherit;margin:0}',
    'button,a{cursor:pointer;-webkit-tap-highlight-color:transparent}',
    'button{appearance:none;border:0;background:none;padding:0}',
    'a{text-decoration:none}',
    ':focus{outline:none}',
    ':focus-visible{outline:2px solid var(--ring);outline-offset:2px}',
    '.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
    // pill
    '.dock{position:fixed;inset-inline:0;bottom:max(12px,env(safe-area-inset-bottom));display:flex;justify-content:center;padding-inline:8px;pointer-events:none}',
    '.pill{pointer-events:auto;display:flex;align-items:center;gap:2px;padding:6px;border-radius:999px;background:var(--ink);box-shadow:0 8px 30px rgba(0,0,0,.35),inset 0 0 0 1px var(--line);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);max-width:100%}',
    '.btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;min-width:44px;padding-inline:14px;border-radius:999px;font-weight:600;white-space:nowrap}',
    '.btn svg{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}',
    '.btn[aria-expanded=true]{background:rgba(255,255,255,.18)}',
    '.btn.primary{background:var(--cobalt);color:#fff}',
    '.kbd{font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;padding:4px 6px;border-radius:6px;color:var(--mute);box-shadow:inset 0 0 0 1px rgba(255,255,255,.28)}',
    '.short{display:none}',
    '@media (hover:hover){.btn:hover{background:rgba(255,255,255,.14)}.btn.primary:hover{background:var(--cobalt-hi)}.row:hover:not(.act){background:rgba(255,255,255,.08)}.opt:hover:not(.act){background:rgba(255,255,255,.06)}}',
    '@media (hover:none){.kbd,.hintbar{display:none}}',
    '@media (max-width:559.98px){.pill{gap:0}.btn{padding-inline:0;width:44px}.btn .lbl,.btn .full{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.btn .short{display:inline}.kbd{display:none}}',
    // theme panel
    '.panel{position:fixed;inset-inline:0;margin-inline:auto;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 64px);width:min(400px,calc(100vw - 16px));max-height:min(72vh,560px);display:flex;flex-direction:column;background:var(--solid);border-radius:20px;box-shadow:0 20px 60px rgba(0,0,0,.5),inset 0 0 0 1px var(--line);pointer-events:auto;overflow:hidden}',
    '.ph{padding:14px 18px 6px;font-weight:700;font-size:13px;color:var(--mute)}',
    '.list{flex:1;min-height:0;overflow:auto;padding:4px 8px 8px;overscroll-behavior:contain;border-radius:12px}',
    '.opt{display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 10px;border-radius:12px;cursor:pointer}',
    '.opt.act{background:rgba(255,255,255,.1);outline:2px solid var(--ring);outline-offset:-2px}',
    '.sw{display:flex;flex:none;overflow:hidden;border-radius:8px;box-shadow:0 0 0 1px rgba(255,255,255,.4)}',
    '.sw i{display:block;width:14px;height:28px;background:#888}',
    '.tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}',
    '.nm{font-weight:650}',
    '.tg{color:var(--mute);font-size:12.5px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.opt svg{width:18px;height:18px;flex:none;fill:none;stroke:#8FB0FF;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}',
    '.pf{display:flex;justify-content:flex-end;padding:4px 8px;border-top:1px solid var(--line)}',
    '.link{display:inline-flex;align-items:center;min-height:44px;padding-inline:12px;border-radius:10px;color:#A9C2FF;font-weight:600;text-decoration:underline;text-underline-offset:3px}',
    // palette and modal
    '.scrim{position:fixed;inset:0;display:flex;justify-content:center;align-items:flex-start;padding:min(14vh,110px) 12px 12px;background:rgba(3,6,12,.62);pointer-events:auto;overscroll-behavior:contain}',
    // the form modal scrolls as a whole (the overlay), so any focused control is always reachable; margin:auto centres it safely
    '.scrim.mid{align-items:stretch;overflow:auto;padding-block:12px}',
    '.scrim.mid .dlg{margin:auto;max-height:none;overflow:visible}',
    '.scrim.mid .fm{overflow:visible}',
    '.dlg{width:min(640px,100%);max-height:100%;display:flex;flex-direction:column;background:var(--solid);border-radius:20px;box-shadow:0 24px 80px rgba(0,0,0,.6),inset 0 0 0 1px var(--line);overflow:hidden}',
    '.dlg.form{width:min(520px,100%)}',
    '.sb{display:flex;align-items:center;gap:6px;padding-inline:16px 6px;border-bottom:1px solid var(--line)}',
    '.sb svg{width:20px;height:20px;flex:none;fill:none;stroke:var(--mute);stroke-width:1.8;stroke-linecap:round}',
    '.q{flex:1;min-width:0;height:56px;border:0;background:transparent;font-size:16px}',
    '.q::placeholder{color:var(--mute);opacity:1}',
    '.x{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;flex:none;border-radius:12px;color:var(--mute)}',
    '.x svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}',
    '@media (hover:hover){.x:hover{background:rgba(255,255,255,.1);color:var(--text)}}',
    '.res{flex:1;min-height:0;overflow:auto;padding:6px 8px 8px;overscroll-behavior:contain;max-height:min(52vh,420px)}',
    '.gh{padding:10px 10px 4px;font-size:12px;font-weight:700;color:var(--mute)}',
    '.row{display:flex;flex-direction:column;justify-content:center;gap:1px;min-height:44px;padding:6px 12px;border-radius:12px;cursor:pointer}',
    '.row.act{background:var(--cobalt);color:#fff}',
    '.row .sub{font-size:12.5px;color:var(--mute)}',
    '.row.act .sub{color:#E3EBFF}',
    '.empty{padding:22px 14px;color:var(--mute);text-align:center}',
    '.hintbar{padding:8px 16px;border-top:1px solid var(--line);font-size:12px;color:var(--mute)}',
    '.dh{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 8px 4px;padding-inline:20px 8px}',
    '.dh h2{margin:0;font-size:18px;font-weight:700}',
    '.fm{padding:8px 20px 20px;overflow:auto;display:flex;flex-direction:column;gap:14px}',
    '.fld>label{display:block;margin-bottom:6px;font-weight:600;font-size:13.5px}',
    '.fld .ot{font-weight:500;color:var(--mute)}',
    '.in{display:block;width:100%;min-height:44px;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.45);background:var(--field);color:var(--text);font-size:16px}',
    'textarea.in{min-height:132px;resize:vertical;line-height:1.5}',
    '.in[aria-invalid=true]{border-color:var(--bad)}',
    '.hnt{margin-top:6px;font-size:12.5px;color:var(--mute)}',
    '.err{margin-top:6px;font-size:13px;color:var(--bad);font-weight:600}',
    '.cnt{margin-top:4px;font-size:12px;color:var(--mute);text-align:end}',
    '.est{padding:4px 12px 10px;border-radius:12px;background:var(--field);box-shadow:inset 0 0 0 1px var(--line)}',
    '.chk{display:flex;align-items:center;gap:10px;min-height:44px;font-weight:600;cursor:pointer}',
    '.chk input{width:20px;height:20px;accent-color:var(--cobalt)}',
    '.est pre{margin:0;max-height:110px;overflow:auto;white-space:pre-wrap;font:12.5px/1.45 ui-monospace,Menlo,Consolas,monospace;color:var(--mute)}',
    '.hpw{position:absolute;inset-inline-start:-10000px;width:1px;height:1px;overflow:hidden}',
    '.st{font-weight:600}',
    '.st.bad{color:var(--bad)}',
    '.fb{display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:12px;background:var(--field);box-shadow:inset 0 0 0 1px var(--line)}',
    '.fb p{margin:0;color:var(--mute)}',
    '.fb .r2{display:flex;flex-wrap:wrap;gap:8px}',
    '.acts{display:flex;justify-content:flex-end;gap:8px}',
    '.cta,.sec{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding-inline:20px;border-radius:999px;font-weight:700;text-align:center}',
    '.cta{background:var(--cobalt);color:#fff}',
    '.sec{background:rgba(255,255,255,.12);color:var(--text)}',
    '.cta[disabled]{opacity:.7;cursor:progress}',
    '.done{display:flex;flex-direction:column;align-items:center;gap:14px;padding:28px 24px 24px;text-align:center}',
    '.done h3{margin:0;font-size:17px;font-weight:700}',
    // notice and toast
    // Compact single-row card stacked right above the pill (bottom centre), so it covers the least content.
    '.note{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(max(12px,env(safe-area-inset-bottom)) + 60px);width:min(620px,calc(100vw - 24px));display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:10px 40px 10px 16px;border-radius:14px;background:var(--solid);box-shadow:0 14px 44px rgba(0,0,0,.5),inset 0 0 0 1px var(--line);pointer-events:auto}',
    '[dir=rtl] .note{padding:10px 16px 10px 40px}',
    '.note p{margin:0;flex:1 1 260px;line-height:1.45;font-size:13.5px}',
    '.note .nst{color:var(--mute);font-size:13px}',
    '.note .nb{display:flex;flex-wrap:wrap;align-items:center;gap:6px}',
    '.note .x{position:absolute;inset-block-start:4px;inset-inline-end:4px}',
    '@media (max-width:559.98px){.note{left:12px;right:12px;transform:none;width:auto}}',
    '.list:focus-visible{outline:none}',
    '.toast{position:fixed;inset-inline:0;margin-inline:auto;width:max-content;max-width:calc(100vw - 24px);bottom:calc(max(12px,env(safe-area-inset-bottom)) + 72px);padding:10px 18px;border-radius:999px;background:#F2F5FA;color:#0B1628;font-weight:700;text-align:center;pointer-events:none}',
    '@media (prefers-reduced-motion:no-preference){.panel,.dlg,.note,.toast{animation:rise .16s cubic-bezier(.2,.8,.2,1)}@keyframes rise{from{opacity:0;transform:translateY(8px)}}.btn{transition:background-color .15s}}',
    '@media (forced-colors:active){.pill,.panel,.dlg,.note{border:1px solid CanvasText}.opt.act,.row.act{outline:2px solid Highlight}.btn.primary,.cta{border:1px solid ButtonText}}',
  ].join('\n');

  var U = {
    host: null, root: null, ui: null, dock: null, binds: [], layer: '', restoreTo: null, inerted: [],
    themesBtn: null, langBtn: null, msgBtn: null, cmdBtn: null,
    panel: null, panelList: null, themeOpts: [], activeIdx: 0,
    pal: null, cmds: [], results: [], palActive: 0,
    m: null, note: null, noteForced: false, toastEl: null, liveEl: null, toastTimer: 0,
  };

  // ---------- DOM helpers (text goes through textContent only) ----------
  var SVGNS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    themes: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    message: 'M4 5h16v11h-9l-5 4v-4H4z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4.2-4.2',
    close: 'M6 6l12 12M18 6L6 18',
    check: 'M5 12.5l4.5 4.5L19 7.5',
  };
  function h(tag, attrs, kids) {
    var el = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    if (kids) kids.forEach(function (c) { if (c) el.appendChild(c); });
    return el;
  }
  function icon(name) {
    var svg = doc.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var p = doc.createElementNS(SVGNS, 'path');
    p.setAttribute('d', ICONS[name]);
    svg.appendChild(p);
    return svg;
  }
  function clearNode(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  // Elements whose text or attribute comes from a SITE.ui key; refreshed on every language change and content refresh.
  function applyBind(b) {
    var v = S(b.key);
    if (b.kind === 'text') b.el.textContent = v; else b.el.setAttribute(b.kind, v);
  }
  function bindLabel(el, kind, key) {
    var b = { el: el, kind: kind, key: key };
    U.binds.push(b);
    applyBind(b);
    return el;
  }
  function isMac() {
    try { return /Mac|iPhone|iPad|iPod/.test(String(win.navigator.platform || win.navigator.userAgent || '')); } catch (e) { return false; }
  }
  function reducedMotion() {
    try { return !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function activeEl() { return (U.root && U.root.activeElement) || doc.activeElement || null; }
  function focusBack() {
    var t = U.restoreTo;
    U.restoreTo = null;
    if (t && typeof t.focus === 'function' && t.isConnected !== false) { try { t.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  function toast(msg) {
    if (!U.toastEl) return;
    U.liveEl.textContent = '';
    U.liveEl.textContent = msg;
    U.toastEl.textContent = msg;
    U.toastEl.hidden = false;
    if (typeof win.setTimeout === 'function') {
      win.clearTimeout(U.toastTimer);
      U.toastTimer = win.setTimeout(function () { U.toastEl.hidden = true; }, 2200);
    }
  }
  // Modal layers make everything behind them inert (page children and the pill) so focus cannot leave.
  function lockPage() {
    U.inerted = [];
    Array.prototype.forEach.call(doc.body.children, function (c) {
      if (c === U.host || c.hasAttribute('inert')) return;
      c.setAttribute('inert', '');
      U.inerted.push(c);
    });
    U.dock.setAttribute('inert', '');
  }
  function unlockPage() {
    U.inerted.forEach(function (c) { c.removeAttribute('inert'); });
    U.inerted = [];
    U.dock.removeAttribute('inert');
  }
  function focusables(scope) {
    var out = [];
    var nodes = scope.querySelectorAll('button,[href],input,textarea,select,[tabindex]');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.disabled || n.getAttribute('tabindex') === '-1' || n.closest('[hidden]') || n.closest('[aria-hidden="true"]')) continue;
      out.push(n);
    }
    return out;
  }
  function trapTab(e, scope) {
    var f = focusables(scope);
    if (!f.length) { e.preventDefault(); return; }
    var first = f[0];
    var last = f[f.length - 1];
    var a = U.root.activeElement;
    var inside = a && scope.contains(a);
    if (e.shiftKey && (a === first || !inside)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && (a === last || !inside)) { e.preventDefault(); first.focus(); }
  }

  // ---------- themes ----------
  function switcherOn() {
    var t = site().themes;
    if (isObj(t) && t.switcher === false) return false;
    return themes().length > 1;
  }
  // Remember the theme (cookie + localStorage), count it, then go to "/" which routes to the chosen theme.
  function chooseTheme(id) {
    if (typeof id !== 'string' || !THEME_ID.test(id) || id === theme) return false;
    if (!themes().some(function (m) { return m && m.id === id; })) return false;
    if (!passive) setThemeCookie(id); // preview never changes the owner's own theme cookie
    SHELL.track('theme_change', { from: theme, to: id });
    var url = '/?theme=' + encodeURIComponent(id) + (isPreview ? '&preview=1' : '');
    try { win.location.assign(url); } catch (e) { try { win.location.href = url; } catch (x) { warn(x); } }
    return true;
  }

  // ---------- layers ----------
  function closeLayer(restore) {
    if (U.layer === 'panel') closePanel(restore);
    else if (U.layer === 'palette') closePalette(restore);
    else if (U.layer === 'modal') closeModal(restore);
  }

  function ensurePanel() {
    if (U.panel) return;
    var list = h('div', { class: 'list', role: 'listbox', tabindex: '0', id: 'themelist' });
    bindLabel(list, 'aria-label', 'themes.title');
    var priv = h('a', { class: 'link', href: '/privacy.html' });
    bindLabel(priv, 'text', 'privacy.link');
    var panel = h('div', { class: 'panel', id: 'themepanel', hidden: true }, [
      bindLabel(h('div', { class: 'ph', 'aria-hidden': 'true' }), 'text', 'themes.title'),
      list,
      h('div', { class: 'pf' }, [priv]),
    ]);
    U.panel = panel;
    U.panelList = list;
    list.addEventListener('keydown', function (e) {
      var n = U.themeOpts.length;
      if (!n || e.isComposing) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveOpt(U.activeIdx + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveOpt(U.activeIdx - 1); } else if (e.key === 'Home') { e.preventDefault(); setActiveOpt(0); } else if (e.key === 'End') { e.preventDefault(); setActiveOpt(n - 1); } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pickActiveTheme();
      }
    });
    priv.addEventListener('click', function (e) {
      if (privacyMode() === 'off') return; // nothing to reopen: follow the link to the privacy page
      e.preventDefault();
      closePanel(false);
      showNotice(true);
    });
    panel.addEventListener('focusout', function (e) {
      var to = e.relatedTarget;
      if (U.layer === 'panel' && to && !panel.contains(to) && to !== U.themesBtn) closePanel(false);
    });
    U.ui.appendChild(panel);
  }
  function setActiveOpt(i, noScroll) {
    var n = U.themeOpts.length;
    if (!n) return;
    i = (i + n) % n;
    U.activeIdx = i;
    U.themeOpts.forEach(function (o, j) { o.el.classList.toggle('act', j === i); });
    U.panelList.setAttribute('aria-activedescendant', U.themeOpts[i].el.id);
    if (!noScroll && typeof U.themeOpts[i].el.scrollIntoView === 'function') U.themeOpts[i].el.scrollIntoView({ block: 'nearest' });
  }
  function pickActiveTheme() {
    var o = U.themeOpts[U.activeIdx];
    if (!o) return;
    if (o.id === theme) { closePanel(true); return; }
    chooseTheme(o.id);
  }
  function swatch(color) {
    var s = h('i');
    if (typeof color === 'string' && HEXCOLOR.test(color)) s.style.background = color;
    return s;
  }
  function renderThemes() {
    var list = U.panelList;
    clearNode(list);
    U.themeOpts = [];
    var cur = 0;
    themes().forEach(function (m) {
      if (!isObj(m) || typeof m.id !== 'string') return;
      var isCur = m.id === theme;
      var name = (lang === 'ar' ? m.ar || m.en : m.en || m.ar) || m.id;
      var opt = h('div', { class: 'opt', role: 'option', id: 'to-' + m.id, 'aria-selected': isCur ? 'true' : 'false' }, [
        h('span', { class: 'sw', 'aria-hidden': 'true' }, [swatch(m.bg), swatch(m.accent), swatch(m.fg)]),
        h('span', { class: 'tx' }, [h('span', { class: 'nm', text: name }), h('span', { class: 'tg', text: isObj(m.line) ? tr(m.line) : '' })]),
        isCur ? icon('check') : null,
      ]);
      opt.addEventListener('click', function () {
        if (m.id === theme) closePanel(true); else chooseTheme(m.id);
      });
      opt.addEventListener('pointermove', function () {
        for (var j = 0; j < U.themeOpts.length; j++) if (U.themeOpts[j].el === opt) { if (U.activeIdx !== j) setActiveOpt(j, true); break; }
      });
      if (isCur) cur = U.themeOpts.length;
      U.themeOpts.push({ id: m.id, el: opt });
      list.appendChild(opt);
    });
    setActiveOpt(cur);
  }
  function openPanel() {
    if (!switcherOn()) return;
    ensurePanel();
    closeLayer(false);
    U.panel.hidden = false;
    U.layer = 'panel';
    U.themesBtn.setAttribute('aria-expanded', 'true');
    if (U.note) U.note.card.style.visibility = 'hidden'; // the first-visit card must not cover the open list
    renderThemes();
    U.panelList.focus();
  }
  function closePanel(restore) {
    if (U.layer !== 'panel') return;
    U.panel.hidden = true;
    U.layer = '';
    U.themesBtn.setAttribute('aria-expanded', 'false');
    if (U.note) U.note.card.style.visibility = '';
    if (restore) U.themesBtn.focus();
  }

  // ---------- notice and consent card ----------
  function ensureNotice() {
    if (U.note) return;
    var n = {
      text: h('p'),
      status: h('p', { class: 'nst', role: 'status' }),
      accept: h('button', { type: 'button', class: 'cta' }),
      decline: h('button', { type: 'button', class: 'sec' }),
      more: h('a', { class: 'link', href: '/privacy.html' }),
      close: h('button', { type: 'button', class: 'x' }, [icon('close')]),
    };
    bindLabel(n.close, 'aria-label', 'message.close');
    bindLabel(n.more, 'text', 'notice.more');
    n.card = h('div', { class: 'note', role: 'region', hidden: true }, [n.text, n.status, h('div', { class: 'nb' }, [n.accept, n.decline, n.more]), n.close]);
    bindLabel(n.card, 'aria-label', 'privacy.link');
    n.accept.addEventListener('click', function () { setConsent('1'); hideNotice(); });
    n.decline.addEventListener('click', function () { setConsent('0'); hideNotice(); });
    n.close.addEventListener('click', function () { hideNotice(); });
    U.note = n;
    U.ui.appendChild(n.card);
  }
  function renderNotice() {
    var n = U.note;
    if (!n) return;
    var dnt = dntOn();
    var c = consentValue();
    var optin = privacyMode() === 'optin';
    n.text.textContent = dnt ? S('notice.dnt') : noticeText();
    var on = c === '1' || (c === null && !optin);
    n.status.textContent = U.noteForced && !dnt ? (on ? S('notice.on') : S('notice.off')) : '';
    n.status.hidden = !n.status.textContent;
    n.accept.hidden = n.decline.hidden = dnt;
    n.accept.textContent = optin || c === '0' ? S('notice.accept') : S('notice.ok');
    n.decline.textContent = S('notice.decline');
    n.close.hidden = !U.noteForced;
  }
  // force=true reopens the card from the Privacy entry (also after a decision); false is the automatic first-visit card.
  function showNotice(force) {
    if (!U.ui || passive || privacyMode() === 'off') return;
    ensureNotice();
    U.noteForced = !!force;
    renderNotice();
    U.note.card.hidden = false;
    if (force) {
      var f = focusables(U.note.card);
      if (f.length) f[0].focus();
    }
  }
  function hideNotice() {
    if (!U.note || U.note.card.hidden) return;
    var hadFocus = U.root.activeElement && U.note.card.contains(U.root.activeElement);
    U.note.card.hidden = true;
    if (hadFocus) { var t = !U.themesBtn.hidden ? U.themesBtn : U.cmdBtn; t.focus(); }
  }

  // ---------- pill ----------
  function buildPill() {
    U.themesBtn = h('button', { type: 'button', class: 'btn', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-controls': 'themepanel' },
      [icon('themes'), bindLabel(h('span', { class: 'lbl' }), 'text', 'themes.button')]);
    U.langBtn = h('button', { type: 'button', class: 'btn' }, [h('span', { class: 'full' }), h('span', { class: 'short', 'aria-hidden': 'true' })]);
    U.msgBtn = h('button', { type: 'button', class: 'btn primary', 'aria-haspopup': 'dialog' },
      [icon('message'), bindLabel(h('span', { class: 'lbl' }), 'text', 'message.pill')]);
    U.cmdBtn = h('button', { type: 'button', class: 'btn', 'aria-haspopup': 'dialog', 'aria-keyshortcuts': 'Control+K Meta+K' },
      [icon('search'), bindLabel(h('span', { class: 'lbl' }), 'text', 'cmd.open'), h('span', { class: 'kbd', 'aria-hidden': 'true', text: isMac() ? '⌘K' : 'Ctrl K' })]);
    var pill = h('div', { class: 'pill', role: 'group' }, [U.themesBtn, U.langBtn, U.msgBtn, U.cmdBtn]);
    bindLabel(pill, 'aria-label', 'shell.aria');
    U.dock = h('div', { class: 'dock' }, [pill]);
    U.ui.appendChild(U.dock);
    U.themesBtn.addEventListener('click', function () { if (U.layer === 'panel') closePanel(true); else openPanel(); });
    U.themesBtn.addEventListener('keydown', function (e) {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && U.layer !== 'panel') { e.preventDefault(); openPanel(); }
    });
    U.langBtn.addEventListener('click', function () { OPT.toggle(); });
    U.msgBtn.addEventListener('click', function () { openContactUi(null, U.msgBtn); });
    U.cmdBtn.addEventListener('click', function () { openPalette(U.cmdBtn); });
  }

  // Runs on every language change and content refresh (OPT.on).
  function relabel() {
    if (!U.ui) return;
    U.ui.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    U.ui.setAttribute('lang', lang);
    U.binds = U.binds.filter(function (b) { return b.el.isConnected !== false; });
    U.binds.forEach(applyBind);
    var target = lang === 'ar' ? 'en' : 'ar';
    U.langBtn.setAttribute('lang', target);
    U.langBtn.firstChild.textContent = S('lang.switch');
    U.langBtn.lastChild.textContent = target === 'ar' ? 'ع' : 'EN';
    var sw = switcherOn();
    U.themesBtn.hidden = !sw;
    if (!sw && U.layer === 'panel') closePanel(false);
    if (U.layer === 'panel') renderThemes();
    if (U.layer === 'palette') { U.cmds = buildCommands(); renderResults(); }
    if (U.m) paintModal();
    if (U.note && !U.note.card.hidden) renderNotice();
  }

  function onDocKey(e) {
    if (!e || e.isComposing) return;
    var key = e.key;
    // `code` as well as `key`: with an Arabic keyboard layout the K key reports an Arabic letter.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (String(key).toLowerCase() === 'k' || e.code === 'KeyK')) {
      if (U.layer === 'modal') return;
      e.preventDefault();
      if (U.layer === 'palette') closePalette(true); else openPalette(null);
      return;
    }
    if (key === 'Escape' && U.layer) { e.preventDefault(); closeLayer(true); return; }
    if (key === 'Escape' && U.noteForced && U.note && !U.note.card.hidden) { hideNotice(); return; } // the reopened privacy card is not modal
    if (key === 'Tab' && U.layer === 'palette') trapTab(e, U.pal.dlg);
    else if (key === 'Tab' && U.layer === 'modal') trapTab(e, U.m.dlg);
  }
  function onDocPointer(e) {
    if (U.layer !== 'panel') return;
    var path = e && typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (path.indexOf(U.panel) < 0 && path.indexOf(U.themesBtn) < 0) closePanel(false);
  }

  function ensureViewTransition() {
    if (passive || !doc.head || typeof doc.querySelector !== 'function' || doc.querySelector('style[data-shell-vt]')) return;
    var st = h('style', { 'data-shell-vt': '' });
    st.textContent = '@view-transition{navigation:auto}@media (prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}}';
    doc.head.appendChild(st);
  }

  function mountUi() {
    if (U.host || isThumb || !doc.body || typeof doc.createElementNS !== 'function') return;
    var host = doc.createElement('div');
    if (typeof host.attachShadow !== 'function') return;
    host.setAttribute('data-shell-ui', '');
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;';
    var root = host.attachShadow({ mode: 'open' });
    U.host = host;
    U.root = root;
    root.appendChild(h('style', { text: CSS }));
    U.ui = h('div', { class: 'ui', dir: lang === 'ar' ? 'rtl' : 'ltr', lang: lang });
    root.appendChild(U.ui);
    buildPill();
    ensurePanel(); // so the Themes button's aria-controls always points at an element
    U.toastEl = h('div', { class: 'toast', 'aria-hidden': 'true', hidden: true });
    U.liveEl = h('div', { class: 'vh', role: 'status', 'aria-live': 'polite' });
    U.ui.appendChild(U.toastEl);
    U.ui.appendChild(U.liveEl);
    doc.addEventListener('keydown', onDocKey);
    doc.addEventListener('pointerdown', onDocPointer, true);
    doc.body.appendChild(host);
    ensureViewTransition();
    SHELL.__ui.openContact = function (prefill) { openContactUi(prefill, null); };
    OPT.on(relabel); // runs once now, then on every language change and refresh
    if (noticeNeeded()) showNotice(false);
  }

  // ---------- command palette ----------
  var GROUPS = { section: 'cmd.sections', project: 'cmd.projects', theme: 'cmd.themes', action: 'cmd.actions' };
  function fmt(s, n) { return String(s).replace('{n}', String(n)); }

  // 0 exact, 1 prefix, 2 word prefix, 3 substring, 4 every word found in label or keywords, -1 no match, 5 empty query.
  function scoreItem(label, keys, q) {
    if (!q) return 5;
    var n = normalizeArabic(label);
    if (n === q) return 0;
    var i = n.indexOf(q);
    if (i === 0) return 1;
    if (i > 0) return n.charAt(i - 1) === ' ' ? 2 : 3;
    var hay = n + ' ' + normalizeArabic(keys);
    var toks = q.split(' ');
    for (var t = 0; t < toks.length; t++) if (hay.indexOf(toks[t]) < 0) return -1;
    return 4;
  }
  // Arabic-normalised search (tashkeel, alef/ya/ta marbuta variants, Latin case); stable within equal scores.
  function rank(items, rawQuery) {
    var q = normalizeArabic(rawQuery);
    var out = [];
    items.forEach(function (it, idx) {
      var s = scoreItem(it.label, it.keys || '', q);
      if (s >= 0) out.push({ it: it, s: s, i: idx });
    });
    out.sort(function (a, b) { return a.s - b.s || a.i - b.i; });
    return out.map(function (x) { return x.it; });
  }

  function goSection(id) {
    if (typeof doc.getElementById !== 'function') return;
    var el = doc.getElementById(id);
    if (!el) return;
    try { el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
    var head = el.querySelector('h1,h2,h3,[role=heading]') || el;
    if (!head.hasAttribute('tabindex')) head.setAttribute('tabindex', '-1');
    try { head.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function openProject(id) {
    var ev = null;
    try { ev = new win.CustomEvent('shell:open-project', { detail: { id: id, handled: false }, cancelable: true }); } catch (e) { /* old browser */ }
    if (ev) {
      var notCancelled = win.dispatchEvent(ev);
      if (!notCancelled || (ev.detail && ev.detail.handled)) return; // the theme opened it
    }
    goSection('projects');
  }
  function openUrl(u) {
    var url = safeUrl(u);
    if (!url) return;
    if (/^(mailto|tel):/i.test(url)) { win.location.href = url; return; }
    try { win.open(url, '_blank', 'noopener'); } catch (e) { warn(e); }
  }
  function legacyCopy(text) {
    var ok = false;
    var ta = h('textarea', { readonly: '', tabindex: '-1', 'aria-hidden': 'true', class: 'vh' });
    ta.value = text;
    U.ui.appendChild(ta);
    try { ta.select(); ok = !!doc.execCommand('copy'); } catch (e) { /* ignore */ }
    U.ui.removeChild(ta);
    return ok;
  }
  function copyEmail(email) {
    var done = function (ok) { toast(ok ? S('contact.copied') : email); };
    SHELL.track('cta_email', { via: 'palette' });
    try {
      var cb = win.navigator && win.navigator.clipboard;
      if (cb && typeof cb.writeText === 'function') {
        cb.writeText(email).then(function () { done(true); }, function () { done(legacyCopy(email)); });
        return;
      }
    } catch (e) { /* fall through */ }
    done(legacyCopy(email));
  }
  function openPrivacy() {
    if (privacyMode() === 'off') { try { win.location.assign('/privacy.html'); } catch (e) { warn(e); } return; }
    showNotice(true);
  }

  function buildCommands() {
    var s = site();
    var prof = profile();
    var items = [];
    sections().forEach(function (sec) {
      items.push({ kind: 'section', id: 'section:' + sec.id, label: tr(sec.label) || sec.id, run: function () { goSection(sec.id); } });
    });
    (Array.isArray(s.projects) ? s.projects : []).forEach(function (p) {
      if (!isObj(p) || typeof p.id !== 'string' || !p.id || p.visible === false) return;
      var stack = Array.isArray(p.stack) ? p.stack.map(function (k) { return skillName(k); }).join(' ') : '';
      items.push({
        kind: 'project', id: 'project:' + p.id, label: tr(p.name) || p.id, sub: tr(p.sector),
        keys: [tr(p.sector), p.code, tr(p.role), stack].filter(function (x) { return typeof x === 'string' && x; }).join(' '),
        run: function () { openProject(p.id); },
      });
    });
    if (switcherOn()) {
      themes().forEach(function (m) {
        if (!isObj(m) || typeof m.id !== 'string' || m.id === theme) return;
        items.push({
          kind: 'theme', id: 'theme:' + m.id, label: (lang === 'ar' ? m.ar || m.en : m.en || m.ar) || m.id,
          sub: isObj(m.line) ? tr(m.line) : '', keys: String(m.en || '') + ' ' + String(m.ar || ''), run: function () { chooseTheme(m.id); },
        });
      });
    }
    items.push({ kind: 'action', id: 'action:lang', label: S('cmd.switchLang'), keys: 'language arabic english لغة عربي', run: function () { OPT.toggle(); } });
    items.push({ kind: 'action', id: 'action:message', label: S('message.title'), keys: 'contact write email تواصل', run: function () { openContactUi(null, null); } });
    if (emailOk(prof.email)) items.push({ kind: 'action', id: 'action:copy', label: S('cmd.copyEmail'), sub: prof.email, keys: 'email mail', run: function () { copyEmail(prof.email); } });
    var guide = safeUrl(prof.guidePdf);
    if (guide) items.push({ kind: 'action', id: 'action:guide', label: S('cmd.guide'), keys: 'prices pricing pdf أسعار', run: function () { openUrl(guide); } });
    var gh = safeUrl(prof.github);
    if (gh) items.push({ kind: 'action', id: 'action:github', label: S('cmd.github'), run: function () { openUrl(gh); } });
    var li = safeUrl(prof.linkedin);
    if (li) items.push({ kind: 'action', id: 'action:linkedin', label: S('cmd.linkedin'), run: function () { openUrl(li); } });
    var wa = waUrl(prof.whatsapp, '');
    if (wa) items.push({ kind: 'action', id: 'action:whatsapp', label: S('cmd.whatsapp'), keys: 'wa phone call واتساب', run: function () { SHELL.track('cta_whatsapp', { via: 'palette' }); openUrl(wa); } });
    items.push({ kind: 'action', id: 'action:privacy', label: S('privacy.link'), keys: 'cookies analytics خصوصية', run: openPrivacy });
    return items;
  }

  function ensurePalette() {
    if (U.pal) return;
    var input = h('input', {
      type: 'text', class: 'q', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'cmdlist', 'aria-autocomplete': 'list',
      autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go',
    });
    bindLabel(input, 'placeholder', 'cmd.placeholder');
    bindLabel(input, 'aria-label', 'cmd.placeholder');
    var close = bindLabel(h('button', { type: 'button', class: 'x' }, [icon('close')]), 'aria-label', 'cmd.close');
    var list = bindLabel(h('div', { class: 'res', role: 'listbox', id: 'cmdlist' }), 'aria-label', 'cmd.open');
    var live = h('div', { class: 'vh', role: 'status', 'aria-live': 'polite' });
    var dlg = h('div', { class: 'dlg', role: 'dialog', 'aria-modal': 'true' }, [
      h('div', { class: 'sb' }, [icon('search'), input, close]),
      list,
      bindLabel(h('div', { class: 'hintbar' }), 'text', 'cmd.navigate'),
      live,
    ]);
    bindLabel(dlg, 'aria-label', 'cmd.open');
    var scrim = h('div', { class: 'scrim', hidden: true }, [dlg]);
    U.pal = { scrim: scrim, dlg: dlg, input: input, list: list, live: live };
    input.addEventListener('input', function () { U.palActive = 0; renderResults(); });
    input.addEventListener('keydown', function (e) {
      if (e.isComposing) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); setPalActive(U.palActive + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); setPalActive(U.palActive - 1); } else if (e.key === 'Enter') {
        e.preventDefault();
        var r = U.results[U.palActive];
        if (r) runCommand(r.c);
      }
    });
    close.addEventListener('click', function () { closePalette(true); });
    scrim.addEventListener('pointerdown', function (e) { if (e.target === scrim) closePalette(true); });
    U.ui.appendChild(scrim);
  }
  function setPalActive(i, noScroll) {
    var n = U.results.length;
    if (!n) return;
    i = (i + n) % n;
    U.palActive = i;
    U.results.forEach(function (r, j) {
      r.el.classList.toggle('act', j === i);
      r.el.setAttribute('aria-selected', j === i ? 'true' : 'false');
    });
    U.pal.input.setAttribute('aria-activedescendant', U.results[i].el.id);
    if (noScroll) return;
    if (i === 0) U.pal.list.scrollTop = 0;
    else if (typeof U.results[i].el.scrollIntoView === 'function') U.results[i].el.scrollIntoView({ block: 'nearest' });
  }
  function renderResults() {
    var p = U.pal;
    var ranked = rank(U.cmds, p.input.value);
    clearNode(p.list);
    U.results = [];
    if (!ranked.length) {
      p.list.appendChild(h('div', { class: 'empty', text: S('cmd.empty') }));
      p.input.removeAttribute('aria-activedescendant');
      p.live.textContent = fmt(S('cmd.results'), 0);
      return;
    }
    var order = [];
    var by = {};
    ranked.forEach(function (c) {
      if (!has(by, c.kind)) { by[c.kind] = []; order.push(c.kind); }
      by[c.kind].push(c);
    });
    order.forEach(function (k) {
      var gl = S(GROUPS[k]);
      var g = h('div', { role: 'group', 'aria-label': gl }, [h('div', { class: 'gh', 'aria-hidden': 'true', text: gl })]);
      by[k].forEach(function (c) {
        var i = U.results.length;
        var row = h('div', { class: 'row', role: 'option', id: 'cmd-' + i, 'aria-selected': 'false' }, [h('span', { text: c.label })]);
        if (c.sub) row.appendChild(h('span', { class: 'sub', text: c.sub }));
        row.addEventListener('click', function () { runCommand(c); });
        row.addEventListener('pointermove', function () { if (U.palActive !== i) setPalActive(i, true); });
        U.results.push({ c: c, el: row });
        g.appendChild(row);
      });
      p.list.appendChild(g);
    });
    p.live.textContent = fmt(S('cmd.results'), ranked.length);
    setPalActive(Math.min(U.palActive, U.results.length - 1), true);
  }
  function runCommand(c) {
    closePalette(true); // focus goes back first, so a command that moves focus (a section heading) wins
    try { c.run(); } catch (e) { warn(e); }
  }
  function openPalette(trigger) {
    if (!U.ui) return;
    ensurePalette();
    if (U.layer === 'palette') return;
    var rt = trigger || activeEl();
    closeLayer(false);
    U.restoreTo = rt;
    U.cmds = buildCommands();
    U.pal.input.value = '';
    U.palActive = 0;
    lockPage();
    U.pal.scrim.hidden = false;
    U.layer = 'palette';
    renderResults();
    U.pal.input.focus();
  }
  function closePalette(restore) {
    if (U.layer !== 'palette') return;
    U.pal.scrim.hidden = true;
    unlockPage();
    U.layer = '';
    if (restore) focusBack(); else U.restoreTo = null;
  }

  // ---------- contact modal ----------
  var LIM = { name: 80, contact: 120, msgMin: 5, msgMax: 2000, estimate: 1500 };

  // Pure: validates the form and builds the exact POST body for /api/message (limits mirror the server).
  function buildMessagePayload(f) {
    f = isObj(f) ? f : {};
    var str = function (v) { return typeof v === 'string' ? v.replace(/^\s+|\s+$/g, '') : ''; };
    var name = str(f.name);
    var contact = str(f.contact);
    var message = str(f.message);
    var errors = {};
    if (name.length > LIM.name) errors.name = 'long';
    if (!contact) errors.contact = 'required'; else if (contact.length > LIM.contact) errors.contact = 'long';
    if (message.length < LIM.msgMin) errors.message = 'short'; else if (message.length > LIM.msgMax) errors.message = 'long';
    var estimate = f.attach ? str(f.estimate).slice(0, LIM.estimate) : '';
    return {
      ok: Object.keys(errors).length === 0,
      errors: errors,
      payload: { name: name, contact: contact, message: message, estimate: estimate, lang: lang, theme: theme, hp: typeof f.hp === 'string' ? f.hp : '' },
    };
  }
  // Pure: mailto and WhatsApp links with the message prefilled, for when the API cannot be reached.
  function fallbackLinks(p, subject) {
    var prof = profile();
    var parts = [];
    if (p.name) parts.push(p.name);
    if (p.contact) parts.push(p.contact);
    if (parts.length) parts.push('');
    parts.push(p.message || '');
    if (p.estimate) { parts.push(''); parts.push(p.estimate); }
    var text = parts.join('\n').slice(0, 1800);
    var mail = '';
    if (emailOk(prof.email)) {
      mail = 'mailto:' + prof.email + '?subject=' + encodeURIComponent(subject || S('message.mailSubject')) + '&body=' + encodeURIComponent(text.replace(/\r?\n/g, '\r\n'));
    }
    return { mailto: mail, whatsapp: waUrl(prof.whatsapp, text.slice(0, 700)) };
  }

  // Resolves {kind: 'ok' | 'invalid' | 'limit' | 'server' | 'network'}; never rejects.
  function sendMessage(payload) {
    return new Promise(function (resolve) {
      if (typeof win.fetch !== 'function') { resolve({ kind: 'network' }); return; }
      var ctl = typeof win.AbortController === 'function' ? new win.AbortController() : null;
      var timer = 0;
      if (ctl && typeof win.setTimeout === 'function') timer = win.setTimeout(function () { ctl.abort(); }, 15000);
      win.fetch('/api/message', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), credentials: 'same-origin', signal: ctl ? ctl.signal : undefined,
      }).then(function (r) {
        if (timer) win.clearTimeout(timer);
        var s = r && r.status;
        resolve({ kind: s >= 200 && s < 300 ? 'ok' : s === 429 ? 'limit' : s >= 500 ? 'server' : 'invalid' });
      }, function () {
        if (timer) win.clearTimeout(timer);
        resolve({ kind: 'network' });
      });
    });
  }

  function ensureModal() {
    if (U.m) return;
    var e = {};
    e.title = h('h2', { id: 'mt' });
    e.close = h('button', { type: 'button', class: 'x' }, [icon('close')]);
    e.lbName = h('label', { 'for': 'f-name' });
    e.name = h('input', { class: 'in', id: 'f-name', name: 'name', type: 'text', maxlength: LIM.name, autocomplete: 'name' });
    e.lbContact = h('label', { 'for': 'f-contact' });
    e.contact = h('input', { class: 'in', id: 'f-contact', name: 'contact', type: 'text', maxlength: LIM.contact, autocomplete: 'email', required: true, 'aria-describedby': 'h-contact e-contact' });
    e.hContact = h('div', { class: 'hnt', id: 'h-contact' });
    e.eContact = h('div', { class: 'err', id: 'e-contact' });
    e.lbMsg = h('label', { 'for': 'f-msg' });
    e.msg = h('textarea', { class: 'in', id: 'f-msg', name: 'message', rows: '5', maxlength: LIM.msgMax, required: true, 'aria-describedby': 'c-msg e-msg' });
    e.cnt = h('div', { class: 'cnt', id: 'c-msg' });
    e.eMsg = h('div', { class: 'err', id: 'e-msg' });
    e.attach = h('input', { type: 'checkbox', checked: true });
    e.estLabel = h('span');
    e.estPre = h('pre');
    e.estBox = h('div', { class: 'est', hidden: true }, [h('label', { class: 'chk' }, [e.attach, e.estLabel]), e.estPre]);
    e.hp = h('input', { type: 'text', name: 'hp', tabindex: '-1', autocomplete: 'off' });
    e.hpBox = h('div', { class: 'hpw', 'aria-hidden': 'true' }, [h('label', { text: 'Leave this field empty' }, [e.hp])]);
    e.status = h('div', { class: 'st', role: 'status', 'aria-live': 'polite' });
    e.alert = h('div', { class: 'st bad', role: 'alert' });
    e.fbText = h('p');
    e.fbMail = h('a', { class: 'sec' });
    e.fbWa = h('a', { class: 'sec', target: '_blank', rel: 'noopener' });
    e.fb = h('div', { class: 'fb', hidden: true }, [e.fbText, h('div', { class: 'r2' }, [e.fbMail, e.fbWa])]);
    e.send = h('button', { type: 'submit', class: 'cta' });
    e.form = h('form', { class: 'fm', novalidate: true }, [
      h('div', { class: 'fld' }, [e.lbName, e.name]),
      h('div', { class: 'fld' }, [e.lbContact, e.contact, e.hContact, e.eContact]),
      h('div', { class: 'fld' }, [e.lbMsg, e.msg, e.cnt, e.eMsg]),
      e.estBox, e.hpBox, e.status, e.alert, e.fb,
      h('div', { class: 'acts' }, [e.send]),
    ]);
    e.doneText = h('h3', { tabindex: '-1' });
    e.doneClose = h('button', { type: 'button', class: 'sec' });
    e.done = h('div', { class: 'done', hidden: true }, [e.doneText, e.doneClose]);
    var dlg = h('div', { class: 'dlg form', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'mt' }, [h('div', { class: 'dh' }, [e.title, e.close]), e.form, e.done]);
    var scrim = h('div', { class: 'scrim mid', hidden: true }, [dlg]);
    var m = { e: e, dlg: dlg, scrim: scrim, state: 'idle', kind: '', subject: '', estimate: '', errors: {}, last: null };
    U.m = m;
    e.form.addEventListener('submit', submitMessage);
    e.close.addEventListener('click', function () { closeModal(true); });
    e.doneClose.addEventListener('click', function () { closeModal(true); });
    scrim.addEventListener('pointerdown', function (ev) { if (ev.target === scrim) closeModal(true); });
    e.msg.addEventListener('input', function () { clearFieldError('message'); paintCounter(); });
    e.contact.addEventListener('input', function () { clearFieldError('contact'); });
    U.ui.appendChild(scrim);
  }
  function paintCounter() {
    var e = U.m.e;
    e.cnt.textContent = e.msg.value.length + ' / ' + LIM.msgMax;
  }
  function clearFieldError(field) {
    var m = U.m;
    delete m.errors[field];
    paintErrors();
  }
  function paintErrors() {
    var m = U.m;
    var e = m.e;
    e.eContact.textContent = m.errors.contact ? S('message.needContact') : '';
    e.eMsg.textContent = m.errors.message ? S('message.needBody') : '';
    e.contact.setAttribute('aria-invalid', m.errors.contact ? 'true' : 'false');
    e.msg.setAttribute('aria-invalid', m.errors.message ? 'true' : 'false');
    e.name.setAttribute('aria-invalid', m.errors.name ? 'true' : 'false');
  }
  // Redraws every text and state of the modal (language change, content refresh, state change).
  function paintModal() {
    var m = U.m;
    var e = m.e;
    e.title.textContent = S('message.title');
    e.close.setAttribute('aria-label', S('message.close'));
    clearNode(e.lbName);
    e.lbName.appendChild(h('span', { text: S('message.name') + ' ' }));
    e.lbName.appendChild(h('span', { class: 'ot', text: '(' + S('message.optional') + ')' }));
    e.lbContact.textContent = S('message.contact');
    e.hContact.textContent = S('message.contactHint');
    e.lbMsg.textContent = S('message.body');
    e.estLabel.textContent = S('message.estimate');
    e.estPre.textContent = m.estimate;
    e.estBox.hidden = !m.estimate;
    e.fbText.textContent = S('message.fallback');
    e.fbMail.textContent = S('contact.write');
    e.fbWa.textContent = S('contact.whatsapp');
    e.send.textContent = S('message.send');
    e.doneText.textContent = S('message.sent');
    e.doneClose.textContent = S('message.close');
    var sending = m.state === 'sending';
    e.send.disabled = sending;
    if (sending) e.send.setAttribute('aria-busy', 'true'); else e.send.removeAttribute('aria-busy');
    e.status.textContent = sending ? S('message.sending') : '';
    e.alert.textContent = m.state === 'error' ? (m.kind === 'preview' ? S('message.preview') : S('message.error')) : '';
    e.form.hidden = m.state === 'success';
    e.done.hidden = m.state !== 'success';
    e.fb.hidden = !(m.state === 'error' && (m.kind === 'network' || m.kind === 'server' || m.kind === 'limit'));
    paintErrors();
    paintCounter();
  }
  function updateFallback(payload) {
    var e = U.m.e;
    var links = fallbackLinks(payload, U.m.subject);
    if (links.mailto) e.fbMail.setAttribute('href', links.mailto); else e.fbMail.removeAttribute('href');
    if (links.whatsapp) e.fbWa.setAttribute('href', links.whatsapp); else e.fbWa.removeAttribute('href');
    e.fbMail.hidden = !links.mailto;
    e.fbWa.hidden = !links.whatsapp;
  }
  function submitMessage(ev) {
    if (ev) ev.preventDefault();
    var m = U.m;
    var e = m.e;
    if (m.state === 'sending') return; // one submit at a time
    var res = buildMessagePayload({ name: e.name.value, contact: e.contact.value, message: e.msg.value, estimate: m.estimate, attach: !!m.estimate && e.attach.checked, hp: e.hp.value });
    m.errors = res.errors;
    m.state = 'idle';
    m.kind = '';
    paintModal();
    if (!res.ok) {
      var first = res.errors.name ? e.name : res.errors.contact ? e.contact : e.msg;
      first.focus();
      return;
    }
    if (isPreview) { m.state = 'error'; m.kind = 'preview'; paintModal(); return; }
    m.state = 'sending';
    m.last = res.payload;
    paintModal();
    sendMessage(res.payload).then(function (r) {
      if (r.kind === 'ok') {
        SHELL.track('message_sent', { withEstimate: !!res.payload.estimate });
        e.name.value = '';
        e.contact.value = '';
        e.msg.value = '';
        m.estimate = '';
        m.state = 'success';
        m.kind = '';
        paintModal();
        if (U.layer === 'modal') e.doneText.focus();
        return;
      }
      m.state = 'error';
      m.kind = r.kind;
      updateFallback(res.payload);
      paintModal();
      if (U.layer === 'modal') {
        // show the message and the fallback links, then put focus back on the (re-enabled) button so the visitor can retry
        try { (e.fb.hidden ? e.alert : e.fb).scrollIntoView({ block: 'nearest' }); } catch (x) { /* ignore */ }
        e.send.blur();
        e.send.focus();
      }
    });
  }
  function openContactUi(prefill, trigger) {
    if (!U.ui) return;
    ensureModal();
    var m = U.m;
    var e = m.e;
    var p = isObj(prefill) ? prefill : {};
    if (U.layer !== 'modal') {
      var rt = trigger || activeEl();
      closeLayer(false);
      U.restoreTo = rt;
    }
    if (m.state === 'success') { e.name.value = ''; e.contact.value = ''; e.msg.value = ''; }
    if (m.state !== 'sending') { m.state = 'idle'; m.kind = ''; }
    m.errors = {};
    var msg = typeof p.message === 'string' ? p.message.replace(/^\s+|\s+$/g, '') : '';
    var subj = typeof p.subject === 'string' ? p.subject.replace(/^\s+|\s+$/g, '').slice(0, 160) : '';
    m.subject = subj;
    if (msg) e.msg.value = msg.slice(0, LIM.msgMax); else if (subj && !e.msg.value.replace(/\s+/g, '')) e.msg.value = subj;
    m.estimate = typeof p.estimate === 'string' ? p.estimate.replace(/^\s+|\s+$/g, '').slice(0, LIM.estimate) : '';
    e.attach.checked = true;
    e.hp.value = '';
    paintModal();
    if (U.layer !== 'modal') {
      lockPage();
      m.scrim.hidden = false;
      U.layer = 'modal';
    }
    var focusTarget = !e.name.value ? e.name : !e.contact.value ? e.contact : e.msg;
    if (m.state === 'success') focusTarget = e.doneText;
    focusTarget.focus();
  }
  function closeModal(restore) {
    if (U.layer !== 'modal') return;
    U.m.scrim.hidden = true;
    unlockPage();
    U.layer = '';
    if (restore) focusBack(); else U.restoreTo = null;
  }

  // ---------- start ----------
  SHELL.__ui = {
    openContact: null, // set by mountUi once the DOM exists; until then SHELL.openContact falls back to mailto
    __test: {
      FALLBACK: FALLBACK, S: S, safeUrl: safeUrl, waUrl: waUrl, scoreItem: scoreItem, rank: rank, buildCommands: buildCommands,
      buildMessagePayload: buildMessagePayload, fallbackLinks: fallbackLinks, cleanData: cleanData, refHost: refHost, buildVisit: buildVisit,
      ids: ids, chooseTheme: chooseTheme, noticeNeeded: noticeNeeded, switcherOn: switcherOn, noticeText: noticeText, sendMessage: sendMessage,
    },
  };

  function onReady(fn) {
    if (doc.readyState === 'loading' && typeof doc.addEventListener === 'function') doc.addEventListener('DOMContentLoaded', fn);
    else fn();
  }
  onReady(function () {
    try { enforceStartup(); startAnalytics(); } catch (e) { warn(e); }
    try { OPT.on(function () { if (an.started) scheduleScan(); }); } catch (e) { warn(e); }
    try { mountUi(); } catch (e) { warn(e); }
  });
})();
