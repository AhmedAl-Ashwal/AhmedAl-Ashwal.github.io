/* Desktop OS theme: shared helpers (namespace window.DESK). Classic script, no build.
   Nothing here caches content: every function reads window.SITE when it is called. */
(function () {
  'use strict';
  var O = window.OPT, SH = window.SHELL, doc = document;
  var D = (window.DESK = { apps: {} });

  /* ---------- content access ---------- */
  D.site = function () { return window.SITE && typeof window.SITE === 'object' ? window.SITE : {}; };
  D.arr = function (v) { return Array.isArray(v) ? v : []; };
  D.t = function (o) { var v = O.t(o); return v == null ? '' : String(v); };
  D.U = function (k) { return SH.ui(k); };
  /* Common string from SITE.ui when the owner has one, else this theme's own default. */
  D.C = function (siteKey, themeKey) {
    var u = D.site().ui, v = u && u[siteKey] ? D.t(u[siteKey]) : '';
    return v || D.U(themeKey);
  };
  /* Array of strings for the current language from {en:[],ar:[]} (or a plain array). */
  D.tl = function (o) {
    var a = o;
    if (o && typeof o === 'object' && !Array.isArray(o)) a = Array.isArray(o[O.lang]) && o[O.lang].length ? o[O.lang] : o.en;
    return D.arr(a).filter(function (x) { return typeof x === 'string' && x !== ''; });
  };
  D.sections = function () { return D.arr(SH.sections()); };
  D.sectionOn = function (id) { return D.sections().some(function (s) { return s.id === id; }); };
  D.projects = function () { return D.arr(D.site().projects).filter(function (p) { return p && p.visible !== false; }); };
  D.priceList = function () { return D.arr(D.site().services).filter(function (s) { return s && s.visible && s.inPriceList; }); };
  D.est = function () { return SH.estimator(); };
  D.estItems = function () { try { return D.arr(D.est().items()); } catch (e) { return []; } };
  D.track = function (name, data) { try { SH.track(name, data); } catch (e) { /* analytics must never break the page */ } };
  D.profile = function () { var p = D.site().profile; return p && typeof p === 'object' ? p : {}; };
  D.statusOn = function () { var s = D.site().status; return !!(s && s.on !== false && D.t(s.available)); };
  D.statusText = function () { var s = D.site().status; return s ? D.t(s.available) : ''; };
  D.telHref = function () { return 'tel:' + String(D.profile().phone || '').replace(/[^\d+]/g, ''); };
  D.host = function (u) { return String(u || '').replace(/^https?:\/\//, '').replace(/\/$/, ''); };
  /* Only http(s), mailto and tel links reach an href. */
  D.safeUrl = function (u) { return /^(https?:|mailto:|tel:|\/)/i.test(String(u || '')) ? String(u) : ''; };
  D.waHref = function (text) {
    var n = String(D.profile().whatsapp || '').replace(/\D/g, '');
    return n ? 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '') : '';
  };
  D.mailHref = function (subject, body) {
    var e = String(D.profile().email || '');
    if (!e) return '';
    var q = [];
    if (subject) q.push('subject=' + encodeURIComponent(subject));
    if (body) q.push('body=' + encodeURIComponent(body));
    return 'mailto:' + e + (q.length ? '?' + q.join('&') : '');
  };

  /* ---------- environment ---------- */
  var mqMobile = window.matchMedia('(max-width: 759.98px)');
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mqHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  D.isMobile = function () { return mqMobile.matches; };
  D.reduced = function () { return mqReduce.matches; };
  D.canHover = function () { return mqHover.matches; };
  D.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  D.loc = function () { return O.lang === 'ar' ? 'ar-u-nu-latn' : 'en-US'; };

  /* ---------- DOM ---------- */
  D.h = function (tag, a, kids) {
    var e = doc.createElement(tag), k;
    if (a) {
      for (k in a) {
        var v = a[k];
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'on') { for (var ev in v) e.addEventListener(ev, v[ev]); }
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    if (kids) {
      (Array.isArray(kids) ? kids : [kids]).forEach(function (c) {
        if (c == null || c === false) return;
        e.appendChild(typeof c === 'string' ? doc.createTextNode(c) : c);
      });
    }
    return e;
  };
  var tpl = doc.createElement('template');
  D.svgFrom = function (markup) { tpl.innerHTML = markup; return tpl.content.firstChild; };
  D.stag = function (list) { list.forEach(function (el, i) { if (el) el.style.setProperty('--i', i); }); return list; };

  /* Static glyph markup (no content strings): simple geometric strokes on a 24 grid. */
  var ICON = {
    home: '<path d="M4 11.2 12 4.5l8 6.7"/><path d="M6.2 9.8v9.7h11.6V9.8"/><path d="M10 19.5v-5h4v5"/>',
    about: '<rect x="5" y="3.5" width="14" height="17" rx="2.2"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/>',
    skills: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="3.25"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="3.25"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
    projects: '<path d="M3.5 7.2c0-.9.7-1.7 1.7-1.7h4l2 2.2h7.6c1 0 1.7.8 1.7 1.7v7.9c0 1-.7 1.7-1.7 1.7H5.2c-1 0-1.7-.7-1.7-1.7z"/>',
    log: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.4"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><path d="M8 14h2M14 14h2M8 17h2"/>',
    services: '<path d="M5.5 8.5h13l-1 11.5h-11z"/><path d="M9 8.5V7.2a3 3 0 0 1 6 0v1.3"/>',
    contact: '<path d="M5 5.5h14a1.6 1.6 0 0 1 1.6 1.6v8.2a1.6 1.6 0 0 1-1.6 1.6h-7.2L8 20.5v-3.6H5a1.6 1.6 0 0 1-1.6-1.6V7.1A1.6 1.6 0 0 1 5 5.5z"/>',
    terminal: '<path d="m6.5 8.5 3.5 3.5-3.5 3.5M12.5 16h5"/>',
    web: '<rect x="3.5" y="5" width="17" height="14" rx="2.2"/><path d="M3.5 9.2h17M7 7.1h.01M9.6 7.1h.01"/>',
    backend: '<path d="m12 4 8 4-8 4-8-4z"/><path d="m4 12 8 4 8-4M4 16l8 4 8-4"/>',
    mobile: '<rect x="7" y="3" width="10" height="18" rx="2.4"/><path d="M10.5 18h3"/>',
    erp: '<path d="m12 3.5 7.5 4.3v8.4L12 20.5l-7.5-4.3V7.8z"/><path d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12.1v8.4"/>',
    data: '<ellipse cx="12" cy="6.5" rx="7" ry="2.8"/><path d="M5 6.5V12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6.5M5 12v5.5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V12"/>',
    ai: '<path d="M11 3.5c.7 4.7 2 6 6.5 6.5-4.5.5-5.8 1.8-6.5 6.5-.7-4.7-2-6-6.5-6.5C9 9.5 10.3 8.2 11 3.5z"/><path d="M18.2 14.5c.2 1.5.7 2 2.1 2.2-1.4.2-1.9.7-2.1 2.1-.2-1.4-.7-1.9-2.1-2.1 1.4-.2 1.9-.7 2.1-2.2z"/>',
    devops: '<path d="M4.5 12a7.5 7.5 0 0 1 13-5.1M19.5 12a7.5 7.5 0 0 1-13 5.1"/><path d="M17.8 3.5v3.7h-3.7M6.2 20.5v-3.7h3.7"/>',
    design: '<path d="M4 20l1.2-5L15.5 4.7a2 2 0 0 1 2.8 0l1 1a2 2 0 0 1 0 2.8L9 18.8z"/><path d="m13.5 6.7 3.8 3.8"/>',
    file: '<path d="M7 3.5h6.5L18 8v11.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M13.5 3.5V8H18"/>',
    phone: '<path d="M7.5 3.5h2.7l1.4 4-1.8 1.3a11 11 0 0 0 5.4 5.4l1.3-1.8 4 1.4v2.7a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 5.5 5.7a2 2 0 0 1 2-2.2z"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.2"/><path d="m4 7.5 8 6 8-6"/>',
    github: '<circle cx="7" cy="6" r="2.2"/><circle cx="7" cy="18" r="2.2"/><circle cx="17" cy="9" r="2.2"/><path d="M7 8.2v7.6M17 11.2c0 3-3 3.8-10 5"/>',
    linkedin: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 10.5V16M8 7.800v.01M11.500 16v-3.200a2 2 0 0 1 4 0V16M11.500 10.500V16"/>',
    wa: '<path d="M4 20l1.2-4.200A8 8 0 1 1 8.300 19z"/><path d="M9.200 8.800c.3 3 2.700 5.400 5.700 5.700l1.100-1.300-2-1-.9.800a4.300 4.300 0 0 1-1.800-1.800l.8-.9-1-2z"/>',
    user: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.6-3.600 3.400-5.600 7-5.600s6.400 2 7 5.600"/>',
    plus: '<path d="M12 5.500v13M5.500 12h13"/>',
    minus: '<path d="M5.500 12h13"/>',
    back: '<path d="m14.500 6-6 6 6 6"/>',
    send: '<path d="M4 12 20 4l-5 16-3.500-6.500z"/><path d="M11.500 13.500 20 4"/>',
    sparkle: '<path d="M12 4c.8 5 2.200 6.500 7 7.200-4.800.8-6.200 2.300-7 7.300-.8-5-2.200-6.500-7-7.300C9.800 10.500 11.200 9 12 4z"/>'
  };
  D.icon = function (name, size) {
    var s = size || 24;
    return D.svgFrom('<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICON[name] || ICON.sparkle) + '</svg>');
  };
  var CTL = {
    close: '<path d="M2.200 2.200l5.600 5.600M7.800 2.200 2.200 7.800"/>',
    min: '<path d="M2 5h6"/>',
    max: '<path d="M5 2v6M2 5h6"/>',
    restore: '<path d="M2.500 7.500v-5h5M7.500 2.500l-5 5"/>'
  };
  D.ctlIcon = function (name) {
    return D.svgFrom('<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" aria-hidden="true">' + CTL[name] + '</svg>');
  };

  /* ---------- colour families ---------- */
  var G = {
    home: ['#6E95F0', '#2F5FD0'], about: ['#FFD66B', '#F2A93B'], skills: ['#9A8CF7', '#5B4FD8'],
    projects: ['#5CC4F5', '#2D8FE0'], log: ['#FF8A7A', '#E5484D'], services: ['#FFB067', '#F27A2A'],
    contact: ['#52D68A', '#1FA463'], terminal: ['#22345E', '#0B1628']
  };
  var DG = {
    web: ['#6E95F0', '#2F5FD0'], backend: ['#7B8CF5', '#4A55D6'], mobile: ['#52D68A', '#1FA463'], erp: ['#FFB067', '#F27A2A'],
    data: ['#5CC4F5', '#2D8FE0'], ai: ['#C58BFF', '#8B4FE0'], devops: ['#4FD1C5', '#1E9E94'], design: ['#FF8A9B', '#E5484D']
  };
  var DG_KEYS = Object.keys(DG);
  var PCOL = { ERP: ['#6E95F0', '#2F5FD0'], WEB: ['#5CC4F5', '#2D8FE0'], MOB: ['#52D68A', '#1FA463'], SYS: ['#9A8CF7', '#5B4FD8'] };
  function lg(c) { return 'linear-gradient(145deg,' + c[0] + ',' + c[1] + ')'; }
  D.grad = function (key) { return lg(G[key] || G.home); };
  D.pairGrad = function (c) { return lg(c); };
  /* A domain the owner added later still gets a stable colour and an icon. */
  D.domainGrad = function (id, i) { return lg(DG[id] || DG[DG_KEYS[i % DG_KEYS.length]]); };
  D.domainIcon = function (id) { return ICON[id] && ['web', 'backend', 'mobile', 'erp', 'data', 'ai', 'devops', 'design'].indexOf(id) > -1 ? id : 'sparkle'; };
  D.projectGrad = function (p) {
    var part = String(p && p.code || '').split('-')[1];
    return lg(PCOL[part] || PCOL.ERP);
  };

  /* ---------- dates ---------- */
  D.fmtYears = function (y) {
    y = String(y == null ? '' : y);
    return /-\s*$/.test(y) ? y.replace(/\s*-\s*$/, '') + ' - ' + D.U('time.present') : y;
  };
  function monthName(ym) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
    if (!m) return '';
    return new Intl.DateTimeFormat(D.loc(), { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(+m[1], +m[2] - 1, 1)));
  }
  D.monthName = monthName;
  function dateText(ym) { var mn = monthName(ym); return (mn ? mn + ' ' : '') + String(ym || '').slice(0, 4); }
  D.logRange = function (e) { return dateText(e.from) + ' - ' + (e.to ? dateText(e.to) : D.U('time.present')); };
})();
