/* Cobalt Cinema - app.js (classic script, no build).
 * Content comes from window.SITE and is re-read by render() on every OPT.on / OPT.refresh call. render() is idempotent:
 * it rebuilds the lists, reorders sections, and re-creates the scroll triggers; observers, listeners, the WebGL context
 * (hero.js) and the rAF loops are created once. GSAP 3.12.5 + ScrollTrigger come from cdnjs; if they are blocked the
 * page stays fully usable without the pinned storytelling. */
(function () {
  'use strict';
  var OPT = window.OPT, SHELL = window.SHELL;
  if (!OPT || !SHELL || !window.SITE) return;
  var SITE = window.SITE;
  var noop = function () {};
  var Hero = window.CineHero || { setTitle: noop, measure: noop, palette: noop, setScroll: noop, setReady: noop };
  var doc = document, root = doc.documentElement;
  var BAR = 64;
  var GSAP_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/';
  var $ = function (s, r) { return (r || doc).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); };
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)');
  var HOVER = window.matchMedia('(hover: hover)');
  var PINQ = window.matchMedia('(min-width: 900px) and (min-height: 600px)');
  var T = function (o) { var v = OPT.t(o); return v == null ? '' : String(v); };
  var U = function (k) { return SHELL.ui(k); };
  /* shared interface string from SITE.ui (owner-editable, common to all themes), else this theme's default */
  var C = function (shared, own) { var v = SITE.ui && SITE.ui[shared]; return (v ? T(v) : '') || U(own || shared); };
  var isAr = function () { return OPT.lang === 'ar'; };
  var isRtl = function () { return root.dir === 'rtl'; };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var EASE = 'cubic-bezier(.2,.8,.2,1)';
  var heroEl = $('#top');

  function el(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svgEl(markup) {
    var t = doc.createElement('template');
    t.innerHTML = markup;
    return t.content.firstElementChild;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function langList(o) {
    if (Array.isArray(o)) return o;
    if (!o || typeof o !== 'object') return [];
    var a = o[OPT.lang];
    return Array.isArray(a) && a.length ? a : arr(o.en);
  }
  function waLink(text) {
    return 'https://wa.me/' + String((SITE.profile || {}).whatsapp || '') + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  function stripUrl(u) { return String(u || '').replace(/^https?:\/\//, '').replace(/\/$/, ''); }

  var ARROW = '<svg class="arr" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 10h13M11 4.5 16.5 10 11 15.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var MINUS = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10h12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var PLUS = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10h12M10 4v12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var DECO = '<svg class="deco" viewBox="0 0 48 48" aria-hidden="true"><path d="M8 43 24 5l16 38" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="19" y="26" width="10" height="10" fill="currentColor"/></svg>';
  var GLYPHS = [
    '<svg class="glyph" viewBox="0 0 28 28" aria-hidden="true"><path d="M5 7h18M5 14h12M5 21h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    '<svg class="glyph" viewBox="0 0 28 28" aria-hidden="true"><rect x="8" y="4" width="15" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 9v15h13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    '<svg class="glyph" viewBox="0 0 28 28" aria-hidden="true"><rect x="4" y="4" width="20" height="20" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 9v10M9 14h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    '<svg class="glyph" viewBox="0 0 28 28" aria-hidden="true"><path d="M14 3c1 6 4 9 11 11-7 2-10 5-11 11-1-6-4-9-11-11 7-2 10-5 11-11Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'
  ];

  /* ---------- content lists (always read fresh) ---------- */
  var MONTHS = {
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
  };
  function present() { return C('log.present', 'log.present'); }
  function fmtDate(d) {
    if (!d) return present();
    var m = /^(\d{4})-(\d{2})$/.exec(d);
    return m && MONTHS[OPT.lang][+m[2] - 1] ? MONTHS[OPT.lang][+m[2] - 1] + ' ' + m[1] : String(d);
  }
  function fmtYears(y) {
    y = String(y == null ? '' : y);
    return /-\s*$/.test(y) ? y.replace(/\s*-\s*$/, '') + ' - ' + present() : y;
  }
  function projectList() { return arr(SITE.projects).filter(function (p) { return p && p.visible !== false; }); }
  function projectById(id) { return projectList().filter(function (p) { return p.id === id; })[0] || null; }
  function domainList() { return arr(SITE.domains).filter(Boolean); }
  function logList() { return arr(SITE.log).filter(Boolean); }
  function courseList() { return arr(SITE.courses).filter(Boolean); }
  function languageList() { return arr(SITE.languages).filter(Boolean); }
  function priceList() { return arr(SITE.services).filter(function (s) { return s && s.visible !== false && s.inPriceList && s.price; }); }
  var est = SHELL.estimator();
  function estItems() { try { return est.items() || []; } catch (e) { return []; } }

  /* split a formatted price into [prefix][number][suffix] so the number can be set big */
  var NUM_RE = /[0-9٠-٩][0-9٠-٩,٬.٫  -]*[0-9٠-٩]|[0-9٠-٩]/;
  function splitPrice(str) {
    var m = NUM_RE.exec(str);
    if (!m) return null;
    return { pre: str.slice(0, m.index).trim(), num: m[0], post: str.slice(m.index + m[0].length).trim() };
  }

  /* ---------- state ---------- */
  var ready = false, didRender = false, renderTok = 0;
  var currentSec = '';
  var ctx = null, pinST = null, savedY = -1, gsapP = null;
  var aboutWords = [], cards = [], factNodes = [];
  var dlgId = null, lastCard = null, closing = false;

  /* ---------- static wiring (runs once) ---------- */
  var nav = $('#nav'), menuBtn = $('#menu'), bar = $('#bar'), mainEl = $('#main');
  var SEC_IDS = ['about', 'skills', 'projects', 'log', 'services', 'contact'];
  $('#lang').addEventListener('click', function () { OPT.toggle(); });

  function setMenu(open) {
    nav.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    root.classList.toggle('lock', open);
    ['main', '.foot'].forEach(function (s) { var n = $(s); if (n) n.inert = open; });
  }
  menuBtn.addEventListener('click', function () { setMenu(!nav.classList.contains('open')); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menuBtn.focus(); }
  });
  window.matchMedia('(min-width: 1000px)').addEventListener('change', function (e) { if (e.matches) setMenu(false); });

  /* header solid state + scrollspy (IntersectionObserver only) */
  var spy = null;
  function markCurrent() {
    $$('a', nav).forEach(function (a) {
      if (a.getAttribute('href') === '#' + currentSec) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { bar.classList.toggle('solid', !es[0].isIntersecting); }).observe($('#sentinel'));
    spy = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (en.isIntersecting) { currentSec = en.target.id; markCurrent(); } });
    }, { rootMargin: '-45% 0px -50% 0px' });
  }

  /* in-page links glide with an instant-scroll tween (CSS smooth scrolling breaks ScrollTrigger measuring) */
  var glideRaf = 0;
  function glideTo(y) {
    cancelAnimationFrame(glideRaf);
    var y0 = window.scrollY, d = y - y0, t0 = performance.now(), dur = clamp(Math.abs(d) / 3, 450, 1100);
    if (RM.matches || Math.abs(d) < 4) { window.scrollTo({ top: y, behavior: 'instant' }); return; }
    (function step(now) {
      var p = clamp((now - t0) / dur, 0, 1), e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      window.scrollTo({ top: y0 + d * e, behavior: 'instant' });
      if (p < 1) glideRaf = requestAnimationFrame(step);
    })(t0);
  }
  doc.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || a.id === 'skip' || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var id = a.getAttribute('href').slice(1), t = id && doc.getElementById(id);
    if (!t || t.hidden) return;
    e.preventDefault();
    var y = id === 'top' ? 0 : t.getBoundingClientRect().top + window.scrollY - BAR;
    if (id === 'projects' && pinST) y = pinST.start - 6;
    glideTo(Math.max(0, y));
    try { history.replaceState(null, '', '#' + id); } catch (err) { /* file:// or sandboxed frame */ }
  });
  $('#cta-est').addEventListener('click', function () { SHELL.track('cta_estimate'); });

  /* ---------- sections: order, visibility, numbering ---------- */
  var HAS = {
    about: function () { return true; },
    skills: function () { return domainList().length > 0; },
    projects: function () { return projectList().length > 0; },
    log: function () { return logList().length > 0 || courseList().length > 0 || languageList().length > 0; },
    services: function () { return priceList().length > 0 || estItems().length > 0; },
    contact: function () { return true; }
  };
  var shownSecs = {};
  function renderSections() {
    var list = SHELL.sections().filter(function (s) { return HAS[s.id] && HAS[s.id](); });
    shownSecs = {};
    list.forEach(function (s, i) {
      shownSecs[s.id] = true;
      var sec = $('#' + s.id);
      sec.hidden = false;
      var n = $('.ey-n', sec);
      if (n) n.textContent = pad2(i + 1);
    });
    var target = list.map(function (s) { return s.id; });
    SEC_IDS.forEach(function (id) { if (!shownSecs[id]) { $('#' + id).hidden = true; target.push(id); } });
    var cur = $$('main > section', doc).filter(function (s) { return s.id !== 'top'; }).map(function (s) { return s.id; });
    if (cur.join() !== target.join()) target.forEach(function (id) { mainEl.appendChild($('#' + id)); });
    return list;
  }

  /* ---------- header, hero, footer ---------- */
  function renderChrome(list) {
    nav.textContent = '';
    list.forEach(function (s) {
      var a = el('a', null, T(s.label));
      a.href = '#' + s.id;
      nav.appendChild(a);
    });
    nav.setAttribute('aria-label', U('nav.aria'));
    markCurrent();
    if (spy) { spy.disconnect(); list.forEach(function (s) { spy.observe($('#' + s.id)); }); }
    $('#b-name').textContent = T((SITE.profile || {}).name);
    $('#skip').textContent = C('skip');
    var lb = $('#lang');
    lb.textContent = C('lang.switch', 'lang.label');
    lb.setAttribute('aria-label', C('lang.aria'));
    lb.setAttribute('lang', isAr() ? 'en' : 'ar');
    $('#menu-l').textContent = U('menu');
  }
  function renderHero() {
    var on = !SITE.status || SITE.status.on !== false;
    var avail = T((SITE.status || {}).available);
    ['#h-status', '#c-status'].forEach(function (id) {
      var n = $(id);
      n.textContent = avail;
      n.parentNode.hidden = !on || !avail;
    });
    Hero.setTitle(T((SITE.hero || {}).title));
    $('#h-lede').textContent = T((SITE.hero || {}).lede);
    var ce = $('#cta-est'), cp = $('#cta-proj');
    $('span', ce).textContent = T((SITE.hero || {}).ctaEstimate);
    $('span', cp).textContent = T((SITE.hero || {}).ctaProjects);
    ce.hidden = !(shownSecs.services && estItems().length > 0);
    cp.hidden = !shownSecs.projects;
    $('#c-lede').textContent = T((SITE.contact || {}).lede);
  }
  function renderFooter() {
    var P = SITE.profile || {};
    $('#f-name').textContent = T(P.name);
    var f = $('#f-site');
    f.hidden = !P.site;
    if (P.site && /^https?:\/\//i.test(P.site)) { f.href = P.site; f.target = '_blank'; f.rel = 'noopener'; }
    f.textContent = stripUrl(P.site);
  }

  /* ---------- about ---------- */
  function setCount(node, target, k) {
    var n = parseInt(target, 10), suffix = String(target).replace(/^\d+/, '');
    if (isNaN(n)) { node.textContent = String(target); return; }
    node.textContent = String(Math.round(n * k));
    if (suffix && k >= 1) node.appendChild(el('i', null, suffix));
  }
  function countUp(item) {
    var node = item.node;
    if (RM.matches || !window.requestAnimationFrame) return;
    var t0 = performance.now(), dur = 1300;
    setCount(node, item.value, 0);
    (function step(now) {
      var p = clamp((now - t0) / dur, 0, 1), k = 1 - Math.pow(1 - p, 3);
      if (!node.isConnected) return;
      setCount(node, item.value, k >= 1 ? 1 : k);
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }
  var countIO = null;
  function renderAbout(first) {
    var A = SITE.about || {}, P = SITE.profile || {};
    $('#about-h').textContent = T((SITE.nav || {}).about);
    aboutWords = [];
    [['#about-p1', A.p1], ['#about-p2', A.p2]].forEach(function (pair) {
      var p = $(pair[0]), text = T(pair[1]);
      p.textContent = '';
      p.hidden = !text;
      text.split(/\s+/).filter(Boolean).forEach(function (w, i, a) {
        var s = el('span', 'w', w);
        p.appendChild(s);
        aboutWords.push(s);
        if (i < a.length - 1) p.appendChild(doc.createTextNode(' '));
      });
    });
    var facts = $('#facts');
    facts.textContent = '';
    factNodes = [];
    [[P.years, U('about.years')], [P.erpApps, U('about.erp')]].forEach(function (f) {
      if (f[0] == null || f[0] === '') return;
      var li = el('li', 'fact rv'), num = el('span', 'num'), lbl = el('span', 'lbl', f[1]);
      li.appendChild(num); li.appendChild(lbl);
      facts.appendChild(li);
      setCount(num, f[0], 1);
      factNodes.push({ node: num, value: f[0], li: li });
    });
    facts.hidden = !factNodes.length;
    if (first && 'IntersectionObserver' in window) {
      countIO = new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          if (!en.isIntersecting) return;
          countIO.unobserve(en.target);
          factNodes.forEach(function (f) { if (f.li === en.target) countUp(f); });
        });
      }, { threshold: 0.6 });
      factNodes.forEach(function (f) { countIO.observe(f.li); });
    }
  }

  /* ---------- skills: constellation generated from the domain list ---------- */
  var stage = $('#stage'), skCv = $('#sk-cv'), skCtx = skCv.getContext('2d'), skBox = $('#sk-nodes'), skGrid = $('.sk-grid');
  var skNodes = [], skById = {}, skEdges = [], skActive = '', skW = 0, skH = 0, skDpr = 1, skRaf = 0, skVis = false;
  var skPtr = { x: 0, y: 0, tx: 0, ty: 0 };
  var stars = [];
  for (var si = 0; si < 64; si++) stars.push({ x: ((si * 0.6180339) % 1), y: ((si * si * 0.381966 + si * 0.17) % 1), r: 0.6 + (si % 3) * 0.45, ph: si * 1.7 });
  var pal = { c2: [110, 149, 240] };
  function readPal() {
    var v = window.getComputedStyle(root).getPropertyValue('--c2').trim(), m = /^#([0-9a-f]{6})$/i.exec(v);
    pal.c2 = m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : [110, 149, 240];
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function hash01(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  function renderSkills() {
    var domains = domainList();
    $('#skills-h').textContent = T((SITE.nav || {}).skills);
    skBox.textContent = '';
    skBox.setAttribute('aria-label', U('domains'));
    skNodes = []; skById = {}; skEdges = [];
    domains.forEach(function (d, i) {
      var b = el('button', 'node');
      b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      b.dataset.id = d.id;
      b.appendChild(el('span', 'dt'));
      b.appendChild(el('span', 'lb', T(d.label)));
      skBox.appendChild(b);
      var n = { id: d.id, i: i, btn: b, bx: 0, by: 0, x: 0, y: 0, ph: i * 1.9, depth: 6 + (i % 4) * 4 };
      skNodes.push(n); skById[d.id] = n;
      b.addEventListener('click', function () { setSkill(d.id, true); });
      b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && HOVER.matches) setSkill(d.id, true); });
      b.addEventListener('focus', function () { if (skActive !== d.id) setSkill(d.id, true); });
    });
    if (!skById[skActive]) skActive = skById.erp ? 'erp' : (domains[0] ? domains[0].id : '');
    setSkill(skActive, false);
    skLayout();
  }
  function setSkill(id, animate) {
    var changed = id !== skActive;
    skActive = id;
    skNodes.forEach(function (n) { n.btn.setAttribute('aria-pressed', n.id === id ? 'true' : 'false'); });
    renderSkillPanel();
    if (changed && animate && !RM.matches) {
      var panel = $('.sk-panel');
      if (panel.animate) panel.animate([{ opacity: 0.55, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
    }
    if (RM.matches) skDraw(0);
  }
  function renderSkillPanel() {
    var domains = domainList();
    var d = domains.filter(function (x) { return x.id === skActive; })[0];
    if (!d) return;
    $('#sk-n').textContent = pad2(domains.indexOf(d) + 1) + ' / ' + pad2(domains.length);
    $('#sk-t').textContent = T(d.label);
    $('#sk-s').textContent = T(d.summary);
    var chips = $('#sk-chips');
    chips.textContent = '';
    arr(SITE.skills).filter(function (s) { return s && s.domain === d.id; }).forEach(function (s) {
      chips.appendChild(el('li', s.extra ? 'x' : '', SHELL.skillName(s.id)));
    });
    var cl = $('#sk-cl');
    cl.textContent = chips.children.length ? U('domain.skills') : '';
  }
  /* base positions: a jittered grid whose rows and columns follow the node count; a zigzag on narrow stages */
  function skLayout() {
    var n = skNodes.length;
    var w = stage.clientWidth;
    if (!n || !w) return;
    var narrow = w < 560, rtl = isRtl(), H, cols, rows;
    if (narrow) { rows = Math.ceil(n / 2); H = Math.max(440, rows * 96 + 90); }
    else {
      rows = Math.ceil(n / Math.max(2, Math.floor(w / 170)));
      cols = Math.ceil(n / rows);
      H = Math.max(540, rows * 150 + 120);
    }
    skGrid.style.setProperty('--sk-h', H + 'px');
    skW = w; skH = stage.clientHeight || H;
    skDpr = Math.min(window.devicePixelRatio || 1, 2);
    skCv.width = Math.round(skW * skDpr); skCv.height = Math.round(skH * skDpr);
    skNodes.forEach(function (nd, i) {
      var x, y;
      if (narrow) {
        var row = Math.floor(i / 2), col = i % 2, alone = col === 0 && i === n - 1;
        x = alone ? w * 0.5 : (col ? 0.73 : 0.27) * w + (hash01(i + 3) - 0.5) * w * 0.08;
        y = 46 + row * 96 + (col ? 30 : 0) + (hash01(i + 9) - 0.5) * 14;
      } else {
        var r2 = Math.floor(i / cols), c2 = i % cols, inRow = Math.min(cols, n - r2 * cols);
        var cw = (w - 130) / cols, ch = (H - 120) / rows;
        x = 65 + (cols - inRow) * cw / 2 + (c2 + 0.5) * cw + (r2 % 2 ? 0.2 : -0.2) * cw * (rows > 1 ? 1 : 0) + (hash01(i * 2 + 1) - 0.5) * cw * 0.45;
        y = 52 + (r2 + 0.5) * ch + (hash01(i * 2 + 2) - 0.5) * ch * 0.7;
      }
      x = clamp(x, 52, w - 52);
      nd.bx = rtl ? w - x : x;
      nd.by = y;
    });
    /* edges: minimum spanning tree plus short extra links, so any node count stays one connected web */
    skEdges = [];
    var inT = {}, key = {}, best = {}, i, j;
    function dist(a, b) { return Math.hypot(a.bx - b.bx, a.by - b.by); }
    inT[0] = true;
    for (j = 1; j < n; j++) { key[j] = dist(skNodes[0], skNodes[j]); best[j] = 0; }
    var lens = [];
    for (i = 1; i < n; i++) {
      var m = -1;
      for (j = 1; j < n; j++) if (!inT[j] && (m < 0 || key[j] < key[m])) m = j;
      inT[m] = true; lens.push(key[m]);
      skEdges.push([skNodes[best[m]], skNodes[m]]);
      for (j = 1; j < n; j++) if (!inT[j]) { var dd = dist(skNodes[m], skNodes[j]); if (dd < key[j]) { key[j] = dd; best[j] = m; } }
    }
    if (n > 3) {
      lens.sort(function (a, b) { return a - b; });
      var lim = lens[Math.floor(lens.length / 2)] * 1.22, have = {};
      skEdges.forEach(function (e) { have[e[0].i + '-' + e[1].i] = have[e[1].i + '-' + e[0].i] = true; });
      for (i = 0; i < n && skEdges.length < n * 1.6; i++) for (j = i + 1; j < n; j++) {
        if (!have[i + '-' + j] && dist(skNodes[i], skNodes[j]) < lim) { skEdges.push([skNodes[i], skNodes[j]]); have[i + '-' + j] = true; }
      }
    }
    if (RM.matches || !skRaf) skDraw(0);
  }
  function skDraw(t) {
    var c = skCtx, W = skW, H = skH;
    if (!W) return;
    c.setTransform(skDpr, 0, 0, skDpr, 0, 0);
    c.clearRect(0, 0, W, H);
    var motion = !RM.matches, p2 = pal.c2;
    skPtr.x += (skPtr.tx - skPtr.x) * 0.06; skPtr.y += (skPtr.ty - skPtr.y) * 0.06;
    stars.forEach(function (s) {
      var a = 0.18 + (motion ? 0.16 * Math.sin(t * 0.9 + s.ph) : 0.08);
      c.fillStyle = 'rgba(190,210,250,' + a.toFixed(3) + ')';
      c.fillRect(s.x * W, s.y * H, s.r, s.r);
    });
    skNodes.forEach(function (n) {
      var ox = motion ? Math.sin(t * 0.45 + n.ph) * 7 + skPtr.x * n.depth : 0;
      var oy = motion ? Math.cos(t * 0.37 + n.ph * 1.3) * 7 + skPtr.y * n.depth : 0;
      n.x = n.bx + ox; n.y = n.by + oy;
      n.btn.style.transform = 'translate3d(' + n.x.toFixed(1) + 'px,' + n.y.toFixed(1) + 'px,0)';
    });
    var act = skById[skActive];
    if (act) {
      var g = c.createRadialGradient(act.x, act.y, 0, act.x, act.y, 170);
      g.addColorStop(0, rgba(p2, 0.3)); g.addColorStop(1, rgba(p2, 0));
      c.fillStyle = g; c.fillRect(act.x - 170, act.y - 170, 340, 340);
    }
    skEdges.forEach(function (e, k) {
      var a = e[0], b = e[1];
      var hot = a.id === skActive || b.id === skActive;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
      c.strokeStyle = hot ? rgba(p2, 0.85) : rgba(p2, 0.2);
      c.lineWidth = hot ? 1.6 : 1;
      c.stroke();
      if (hot && motion) {
        var from = a.id === skActive ? a : b, to = from === a ? b : a;
        for (var j = 0; j < 2; j++) {
          var u = (t * 0.32 + j * 0.5 + k * 0.13) % 1;
          var px = from.x + (to.x - from.x) * u, py = from.y + (to.y - from.y) * u;
          c.beginPath(); c.arc(px, py, 2.4, 0, 6.2832);
          c.fillStyle = 'rgba(224,232,255,' + (0.9 - Math.abs(u - 0.5) * 0.9).toFixed(2) + ')';
          c.fill();
        }
      }
    });
  }
  function skFrame(now) { skRaf = requestAnimationFrame(skFrame); skDraw(now / 1000); }
  function skStart() { if (skRaf || !skVis || RM.matches || doc.hidden) return; skRaf = requestAnimationFrame(skFrame); }
  function skStop() { if (skRaf) cancelAnimationFrame(skRaf); skRaf = 0; }
  stage.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch' || RM.matches) return;
    var r = stage.getBoundingClientRect();
    skPtr.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    skPtr.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
  });
  stage.addEventListener('pointerleave', function () { skPtr.tx = 0; skPtr.ty = 0; });
  if ('ResizeObserver' in window) new ResizeObserver(function () { skLayout(); }).observe(stage);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { skVis = es[0].isIntersecting; if (skVis) skStart(); else skStop(); }, { rootMargin: '80px' }).observe(stage);
  }
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) skStop(); else skStart(); });

  /* ---------- projects ---------- */
  var track = $('#track'), reel = $('#reel');
  function renderProjects() {
    var list = projectList();
    $('#projects-h').textContent = T((SITE.titles || {}).projects) || T((SITE.nav || {}).projects);
    track.textContent = '';
    cards = [];
    list.forEach(function (p, i) {
      var li = el('li', 'card-li rv');
      li.style.setProperty('--d', String(Math.min(i, 5)));
      var card = el('article', 'card');
      card.dataset.id = p.id;
      card.appendChild(el('span', 'ring'));
      var big = el('span', 'big', pad2(i + 1));
      big.setAttribute('aria-hidden', 'true');
      card.appendChild(big);
      var top = el('div', 'card-top mono');
      top.appendChild(el('span', 'code', p.code || ''));
      top.appendChild(el('span', null, fmtYears(p.years)));
      card.appendChild(top);
      var h = el('h3', 'card-name');
      var btn = el('button', 'card-btn', T(p.name));
      btn.type = 'button';
      btn.dataset.id = p.id;
      h.appendChild(btn);
      card.appendChild(h);
      card.appendChild(el('p', 'card-sec', T(p.sector)));
      card.appendChild(el('p', 'card-sum', T(p.summary)));
      var hl = el('ul', 'hl');
      arr(p.highlights).forEach(function (h2) {
        var l = el('li');
        l.appendChild(el('b', null, h2.value));
        l.appendChild(el('span', null, T(h2.label)));
        hl.appendChild(l);
      });
      card.appendChild(hl);
      var op = el('div', 'card-open');
      op.setAttribute('aria-hidden', 'true');
      op.appendChild(el('span', null, U('project.open')));
      op.appendChild(svgEl(ARROW));
      card.appendChild(op);
      li.appendChild(card); track.appendChild(li);
      cards.push(card);
    });
    $('#count').textContent = pad2(Math.min(1, cards.length)) + ' / ' + pad2(cards.length);
  }
  track.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch' || !HOVER.matches) return;
    var card = e.target.closest('.card');
    if (!card) return;
    var r = card.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    card.style.setProperty('--mx', x.toFixed(0) + 'px');
    card.style.setProperty('--my', y.toFixed(0) + 'px');
    if (!RM.matches) {
      card.style.setProperty('--ry', ((x / r.width - 0.5) * 7).toFixed(2) + 'deg');
      card.style.setProperty('--rx', (-(y / r.height - 0.5) * 7).toFixed(2) + 'deg');
    }
  });
  track.addEventListener('pointerout', function (e) {
    var card = e.target.closest('.card');
    if (card && !card.contains(e.relatedTarget)) { card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); }
  });
  track.addEventListener('click', function (e) {
    var b = e.target.closest('.card-btn');
    if (b) openProject(b.dataset.id, b.closest('.card'));
  });
  track.addEventListener('focusin', function (e) {
    if (!pinST) return;
    var li = e.target.closest('.card-li');
    if (!li) return;
    reel.scrollLeft = 0;
    var r = li.getBoundingClientRect(), vw = root.clientWidth, pad = 32, dy = 0;
    if (!isRtl()) { if (r.right > vw - pad) dy = r.right - (vw - pad); else if (r.left < pad) dy = r.left - pad; }
    else { if (r.left < pad) dy = pad - r.left; else if (r.right > vw - pad) dy = -(r.right - (vw - pad)); }
    if (dy) window.scrollBy({ top: dy, behavior: 'instant' });
  });

  /* ---------- project dialog ---------- */
  var dlg = $('#dlg'), dpanel = $('#dlg-panel'), dbody = $('.dlg-body');
  function fillDialog() {
    var p = dlgId != null ? projectById(dlgId) : null;
    $('#dlg-rl').textContent = C('projects.role', 'project.role');
    $('#dlg-sl').textContent = C('projects.stack', 'project.stack');
    $('#dlg-xl').textContent = U('close');
    $('#dlg-x').setAttribute('aria-label', U('close'));
    $('span', $('#dlg-wa')).textContent = U('project.discuss');
    if (!p) return false;
    $('#dlg-code').textContent = p.code || '';
    $('#dlg-t').textContent = T(p.name);
    $('#dlg-meta').textContent = T(p.sector) + ' / ' + fmtYears(p.years);
    $('#dlg-r').textContent = T(p.role);
    $('#dlg-sum').textContent = T(p.summary);
    var detail = $('#dlg-detail');
    detail.textContent = '';
    detail.appendChild(SHELL.projectDetail(p));
    var hl = $('#dlg-hl'); hl.textContent = '';
    arr(p.highlights).forEach(function (h) {
      var l = el('li'); l.appendChild(el('b', null, h.value)); l.appendChild(el('span', null, T(h.label))); hl.appendChild(l);
    });
    var st = $('#dlg-stack'); st.textContent = '';
    arr(p.stack).forEach(function (s) { st.appendChild(el('li', null, SHELL.skillName(s))); });
    var wa = $('#dlg-wa');
    wa.href = waLink(U('project.hello') + ' ' + T(p.name));
    return true;
  }
  function openProject(id, card) {
    dlgId = id; lastCard = card;
    SHELL.track('project_open', { id: id });
    fillDialog();
    dpanel.getAnimations().concat(dbody.getAnimations()).forEach(function (a) { a.cancel(); });
    root.classList.add('lock');
    dlg.showModal();
    dpanel.scrollTop = 0;
    if (RM.matches || !dpanel.animate) return;
    var pr = dpanel.getBoundingClientRect(), cr = card.getBoundingClientRect();
    var from = 'inset(' + (cr.top - pr.top).toFixed(1) + 'px ' + (pr.right - cr.right).toFixed(1) + 'px ' + (pr.bottom - cr.bottom).toFixed(1) + 'px ' + (cr.left - pr.left).toFixed(1) + 'px round 24px)';
    dpanel.animate([{ clipPath: from }, { clipPath: 'inset(0px 0px 0px 0px round 28px)' }], { duration: 640, easing: EASE });
    dbody.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 220, easing: EASE, fill: 'backwards' });
  }
  function finishClose() {
    if (dlg.open) dlg.close();
    closing = false;
    root.classList.remove('lock');
    var back = lastCard && lastCard.isConnected && $('.card-btn', lastCard);
    if (back && doc.activeElement !== back) back.focus({ preventScroll: true });
  }
  function closeProject() {
    if (closing || !dlg.open) return;
    closing = true;
    if (RM.matches || !dpanel.animate || !lastCard || !lastCard.isConnected) { finishClose(); return; }
    var pr = dpanel.getBoundingClientRect(), cr = lastCard.getBoundingClientRect();
    var to = 'inset(' + (cr.top - pr.top).toFixed(1) + 'px ' + (pr.right - cr.right).toFixed(1) + 'px ' + (pr.bottom - cr.bottom).toFixed(1) + 'px ' + (cr.left - pr.left).toFixed(1) + 'px round 24px)';
    dbody.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    var a = dpanel.animate([{ clipPath: 'inset(0px 0px 0px 0px round 28px)' }, { clipPath: to }], { duration: 440, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' });
    a.onfinish = finishClose;
    a.oncancel = finishClose;
  }
  dlg.addEventListener('cancel', function (e) { e.preventDefault(); closeProject(); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) closeProject(); });
  dlg.addEventListener('close', function () { root.classList.remove('lock'); closing = false; });
  $('#dlg-x').addEventListener('click', closeProject);
  $('#dlg-wa').addEventListener('click', function () { SHELL.track('cta_whatsapp', { from: 'project' }); });
  /* after a re-render the open dialog follows the content: refilled, or closed when its project is gone */
  function syncDialog() {
    fillDialog();
    if (!dlg.open) return;
    var i = -1;
    cards.forEach(function (c, k) { if (c.dataset.id === dlgId) i = k; });
    if (i < 0) { lastCard = null; closeProject(); return; }
    lastCard = cards[i];
  }

  /* ---------- experience ---------- */
  var tl = $('#tl'), tlWrap = $('#tl-wrap'), tlSvg = $('#tl-svg'), tlBg = $('#tl-bg'), tlFg = $('#tl-fg');
  var tlDots = [], tlLen = 0, tlProgress = 1;
  function renderLog() {
    $('#log-h').textContent = T((SITE.titles || {}).log) || T((SITE.nav || {}).log);
    tl.textContent = '';
    var list = logList();
    tlWrap.hidden = !list.length;
    list.forEach(function (e, i) {
      var li = el('li', 'ev rv');
      li.style.gridRow = String(i + 1);
      var dot = el('span', 'dot'); dot.setAttribute('aria-hidden', 'true');
      li.appendChild(dot);
      li.appendChild(el('p', 'when mono', fmtDate(e.from) + ' - ' + fmtDate(e.to)));
      li.appendChild(el('h3', null, T(e.title)));
      li.appendChild(el('p', 'org', T(e.org)));
      var pts = langList(e.points).filter(function (x) { return typeof x === 'string' && x; });
      if (pts.length) {
        var ul = el('ul', 'ev-pts');
        pts.forEach(function (x) { ul.appendChild(el('li', null, x)); });
        li.appendChild(ul);
      }
      tl.appendChild(li);
    });
    [['#cl-c', '#cl-ch', '#cl-cl', 'log.courses', courseList()], ['#cl-g', '#cl-gh', '#cl-gl', 'log.languages', languageList()]].forEach(function (b) {
      $(b[0]).hidden = !b[4].length;
      $(b[1]).textContent = C(b[3], b[3]);
      var ul = $(b[2]);
      ul.textContent = '';
      b[4].forEach(function (x) { ul.appendChild(el('li', null, T(x))); });
    });
    $('#cl').hidden = !courseList().length && !languageList().length;
    tlDots = []; tlLen = 0;
  }
  function layoutLog() {
    var evs = $$('.ev', tl);
    if (!evs.length || !tlWrap.offsetWidth) return;
    var pts = evs.map(function (ev) {
      var d = $('.dot', ev);
      return { x: tl.offsetLeft + ev.offsetLeft + d.offsetLeft + d.offsetWidth / 2, y: tl.offsetTop + ev.offsetTop + d.offsetTop + d.offsetHeight / 2 };
    });
    tlDots = pts;
    var W = tlWrap.offsetWidth, H = tlWrap.offsetHeight;
    tlSvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var d = 'M' + pts[0].x.toFixed(1) + ' ' + Math.max(0, pts[0].y - 64).toFixed(1) + 'L' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], my = ((a.y + b.y) / 2).toFixed(1);
      d += 'C' + a.x.toFixed(1) + ' ' + my + ' ' + b.x.toFixed(1) + ' ' + my + ' ' + b.x.toFixed(1) + ' ' + b.y.toFixed(1);
    }
    var last = pts[pts.length - 1];
    d += 'L' + last.x.toFixed(1) + ' ' + Math.min(H, last.y + 64).toFixed(1);
    tlBg.setAttribute('d', d); tlFg.setAttribute('d', d);
    tlLen = tlFg.getTotalLength();
    tlFg.style.strokeDasharray = tlLen + ' ' + tlLen;
    drawLog(tlProgress);
  }
  function drawLog(p) {
    tlProgress = p;
    if (!tlLen) return;
    tlFg.style.strokeDashoffset = String(tlLen * (1 - p));
    var front = p >= 1 ? Infinity : tlFg.getPointAtLength(tlLen * p).y;
    $$('.ev', tl).forEach(function (ev, i) { ev.classList.toggle('on', !!tlDots[i] && tlDots[i].y <= front + 2); });
  }

  /* ---------- services: price list as a generated bento ---------- */
  /* Each block is a full 12-column rectangle: [colSpan, rowSpan, variant]. Blocks are chosen in a rhythm and the
   * tail is closed with an exact-size block, so any count from 1 to 40 and beyond fills the grid with no empty cell. */
  var BLOCKS = {
    '1': [[12, 1, 'wide']],
    '2': [[7, 1, 'dots'], [5, 1, 'stack']],
    '3': [[4, 1, 'tier'], [4, 1, 'plain'], [4, 1, 'glow']],
    '4a': [[6, 2, 'hero'], [3, 1, 'dots'], [3, 1, 'stack'], [6, 1, 'light']],
    '4b': [[4, 2, 'tier'], [8, 1, 'light'], [4, 1, 'plain'], [4, 1, 'glow']],
    '3b': [[6, 1, 'glow'], [3, 1, 'plain'], [3, 1, 'dots']],
    '2b': [[5, 1, 'light'], [7, 1, 'wide']]
  };
  var RHYTHM = ['4a', '3', '2b', '4b', '3b', '2'];
  function planBento(n) {
    var cells = [], i = 0, first = true;
    while (n > 0) {
      var key = RHYTHM[i % RHYTHM.length], blk = BLOCKS[key];
      if (blk.length > n) { key = String(n); blk = BLOCKS[key]; }
      blk.forEach(function (c, k) {
        cells.push({ cols: c[0], rows: c[1], variant: first && k === 0 ? 'hero' : c[2] });
      });
      n -= blk.length; i++; first = false;
    }
    return cells;
  }
  var bento = $('#bento');
  function priceNodes(host, str) {
    var sp = splitPrice(str);
    if (!sp) { host.appendChild(el('b', 't-num t-ask', str)); return; }
    if (sp.pre) host.appendChild(el('small', null, sp.pre));
    var b = el('b', 't-num'), bd = el('bdi', null, sp.num);
    bd.dir = 'ltr'; b.appendChild(bd);
    host.appendChild(b);
    if (sp.post) host.appendChild(el('small', null, sp.post));
  }
  function renderServices() {
    $('#services-h').textContent = T((SITE.titles || {}).services) || T((SITE.nav || {}).services);
    var list = priceList(), plan = planBento(list.length);
    bento.textContent = '';
    list.forEach(function (s, i) {
      var cell = plan[i];
      var cls = 'tile rv v-' + cell.variant + ' s-' + cell.cols + (cell.rows > 1 ? ' r-2' : '');
      if (i === 0 || (i === list.length - 1 && i % 2 === 1)) cls += ' w2';
      var li = el('li', cls);
      li.style.setProperty('--d', String(i % 4));
      if (cell.variant === 'hero') li.appendChild(svgEl(DECO));
      var top = el('div', 't-top');
      top.appendChild(el('span', 'mono', s.code || ''));
      var badge = T(s.badge);
      if (badge) top.appendChild(el('span', 't-badge', badge));
      else top.appendChild(svgEl(GLYPHS[i % GLYPHS.length]));
      li.appendChild(top);
      var mid = el('div');
      mid.appendChild(el('h3', 't-title', T(s.title)));
      mid.appendChild(el('p', 't-text', T(s.text)));
      var inc = langList(s.includes).map(T).filter(Boolean);
      if (inc.length) {
        var ul = el('ul', 't-inc');
        inc.forEach(function (t) { ul.appendChild(el('li', null, t)); });
        mid.appendChild(ul);
      }
      li.appendChild(mid);
      var pr = el('p', 't-price');
      priceNodes(pr, SHELL.price(s.price.min, s.price.max, s.price.mode));
      var unit = T(s.unit);
      if (unit) pr.appendChild(el('small', 't-unit', unit));
      li.appendChild(pr);
      bento.appendChild(li);
    });
  }
  bento.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch' || !HOVER.matches) return;
    var t = e.target.closest('.tile');
    if (!t) return;
    var r = t.getBoundingClientRect();
    t.style.setProperty('--mx', (e.clientX - r.left).toFixed(0) + 'px');
    t.style.setProperty('--my', (e.clientY - r.top).toFixed(0) + 'px');
  });

  /* ---------- estimator: built from SHELL.estimator() only ---------- */
  function Roller(host) { this.host = host; this.len = -1; this.slots = []; }
  Roller.prototype.set = function (s) {
    var h = this.host, self = this, i, ch;
    if (s.length !== this.len) {
      h.textContent = ''; this.slots = []; this.len = s.length;
      for (i = 0; i < s.length; i++) {
        ch = s.charAt(i);
        if (/\d/.test(ch)) {
          var dg = el('span', 'dg'), strip = el('span', 'strip');
          for (var d = 0; d < 10; d++) strip.appendChild(el('span', null, String(d)));
          dg.appendChild(strip); h.appendChild(dg); self.slots.push(strip);
        } else { h.appendChild(el('span', 'cm', ch)); self.slots.push(null); }
      }
      void h.offsetWidth;
    }
    for (i = 0; i < s.length; i++) {
      if (self.slots[i]) self.slots[i].style.transform = 'translateY(' + (-(+s.charAt(i)) * 1.1) + 'em)';
    }
  };
  var roll = new Roller($('#roll-a'));
  var estUsed = false, estRefs = null;
  function markUsed() { if (!estUsed) { estUsed = true; SHELL.track('estimator_use'); } }
  function estSignature(items) {
    return OPT.lang + '#' + items.map(function (it) {
      return [it.id, it.kind, it.group || '', it.title, it.text, it.unit || '', it.priceLabel, it.qtyMin, it.qtyMax, it.step].join('~');
    }).join('|');
  }
  function itemById(id) { return estItems().filter(function (it) { return it.id === id; })[0] || null; }
  function serviceTitle(id) {
    var it = itemById(id);
    if (it) return it.title;
    var s = arr(SITE.services).filter(function (x) { return x && x.id === id; })[0];
    return s ? T(s.title) : id;
  }
  function optBody(it, withText) {
    var b = el('span', 'opt-b');
    b.appendChild(el('span', 'opt-t', it.title));
    if (withText && it.text) b.appendChild(el('span', 'opt-x', it.text));
    b.appendChild(el('span', 'opt-p', it.priceLabel + (it.unit ? ' ' + it.unit : '')));
    return b;
  }
  function buildEstimator(items, sig) {
    var host = $('#est-opts'), refs = { sig: sig, items: {}, groups: {} };
    host.textContent = '';
    var done = {};
    items.forEach(function (it) {
      var uid = 'eo-' + String(it.id).replace(/[^A-Za-z0-9_-]/g, '_');
      if (it.kind === 'choice') {
        var g = it.group || it.id;
        if (done[g]) return;
        done[g] = true;
        var members = items.filter(function (x) { return x.kind === 'choice' && (x.group || x.id) === g; });
        var fs = el('fieldset', 'opt-group');
        fs.appendChild(el('legend', 'sr', members.map(function (m) { return m.title; }).join(' / ')));
        var name = 'eg-' + String(g).replace(/[^A-Za-z0-9_-]/g, '_');
        var rows = [{ id: '', title: U('est.none') }].concat(members);
        refs.groups[g] = { members: members, none: null };
        rows.forEach(function (m) {
          var lab = el('label', 'opt'), inp = el('input');
          inp.type = 'radio'; inp.name = name; inp.value = m.id;
          lab.appendChild(inp);
          lab.appendChild(el('span', 'rd'));
          if (m.id) {
            var ob = optBody(m, true), why = el('em', 'opt-why');
            why.hidden = true; ob.appendChild(why);
            lab.appendChild(ob);
            refs.items[m.id] = { it: m, lab: lab, inp: inp, why: why };
          } else {
            lab.classList.add('none');
            var nb = el('span', 'opt-b'); nb.appendChild(el('span', 'opt-t', m.title));
            lab.appendChild(nb);
            refs.groups[g].none = { lab: lab, inp: inp };
          }
          inp.addEventListener('change', function () {
            if (!inp.checked) return;
            markUsed();
            if (m.id) est.set(m.id, true);
            else members.forEach(function (x) { var cur = itemById(x.id); if (cur && cur.selected) est.set(x.id, false); });
          });
          fs.appendChild(lab);
        });
        host.appendChild(fs);
        return;
      }
      var wrap = el('div', 'opt-single');
      if (it.kind === 'toggle') {
        var lab2 = el('label', 'opt'), cb = el('input');
        cb.type = 'checkbox'; cb.setAttribute('role', 'switch');
        lab2.appendChild(cb);
        var ob2 = optBody(it, true), why2 = el('em', 'opt-why');
        why2.hidden = true; ob2.appendChild(why2);
        lab2.appendChild(ob2);
        lab2.appendChild(el('span', 'sw'));
        cb.addEventListener('change', function () { markUsed(); est.set(it.id, cb.checked); });
        wrap.appendChild(lab2);
        refs.items[it.id] = { it: it, lab: lab2, inp: cb, why: why2 };
      } else {
        var row = el('div', 'opt opt-q'), body = optBody(it, true);
        body.firstChild.id = uid + '-t';
        var why3 = el('em', 'opt-why'); why3.hidden = true;
        body.appendChild(why3);
        var ctl = el('div', 'ctl'), dec = el('button'), inc = el('button'), inp2 = el('input');
        dec.type = 'button'; inc.type = 'button';
        dec.appendChild(svgEl(MINUS)); inc.appendChild(svgEl(PLUS));
        dec.setAttribute('aria-label', C('est.decrease', 'est.dec') + ': ' + it.title);
        inc.setAttribute('aria-label', C('est.increase', 'est.inc') + ': ' + it.title);
        inp2.type = 'number'; inp2.inputMode = 'numeric';
        inp2.min = '0'; inp2.max = String(it.qtyMax); inp2.step = String(it.step || 1);
        inp2.setAttribute('aria-labelledby', uid + '-t');
        ctl.appendChild(dec); ctl.appendChild(inp2); ctl.appendChild(inc);
        row.appendChild(body); row.appendChild(ctl);
        var step = function () { var c = itemById(it.id); return c && c.step ? c.step : 1; };
        dec.addEventListener('click', function () {
          var c = itemById(it.id); if (!c) return;
          markUsed(); est.set(it.id, c.selected <= (c.qtyMin || 0) ? 0 : c.selected - step());
        });
        inc.addEventListener('click', function () {
          var c = itemById(it.id); if (!c) return;
          markUsed(); est.set(it.id, c.selected <= 0 ? Math.max(c.qtyMin || 0, step()) : c.selected + step());
        });
        inp2.addEventListener('input', function () {
          var v = parseInt(inp2.value, 10);
          if (!isNaN(v)) { markUsed(); est.set(it.id, Math.max(0, v)); }
        });
        inp2.addEventListener('change', function () {
          var v = parseInt(inp2.value, 10);
          est.set(it.id, isNaN(v) ? 0 : Math.max(0, v));
          var c = itemById(it.id); inp2.value = String(c ? c.selected : 0);
        });
        wrap.appendChild(row);
        refs.items[it.id] = { it: it, lab: row, inp: inp2, dec: dec, inc: inc, why: why3 };
      }
      host.appendChild(wrap);
    });
    estRefs = refs;
  }
  function renderEstimator() {
    var items = estItems(), box = $('#est');
    box.hidden = !items.length;
    if (!items.length) { estRefs = null; $('#est-opts').textContent = ''; return; }
    var sig = estSignature(items);
    if (!estRefs || estRefs.sig !== sig) buildEstimator(items, sig);
    updateEstimator(items);
  }
  function updateEstimator(items) {
    var pr = SITE.pricing || {};
    $('#est-h').textContent = T(pr.estimatorTitle) || U('est.title');
    items.forEach(function (it) {
      var ref = estRefs.items[it.id];
      if (!ref) return;
      var off = !!it.disabled;
      ref.lab.classList.toggle('is-off', off);
      ref.lab.classList.toggle('on', it.kind === 'quantity' ? it.selected > 0 : !!it.selected);
      ref.inp.disabled = off;
      ref.why.hidden = !off;
      if (off) {
        var svc = arr(SITE.services).filter(function (x) { return x && x.id === it.id; })[0];
        ref.why.textContent = U('est.requires').replace('{x}', arr(svc && svc.requires).map(serviceTitle).join(', '));
      }
      if (it.kind === 'quantity') {
        if (doc.activeElement !== ref.inp) ref.inp.value = String(it.selected);
        ref.dec.disabled = off || it.selected <= 0;
        ref.inc.disabled = off || it.selected >= it.qtyMax;
      } else ref.inp.checked = !!it.selected;
    });
    $$('.opt-group', $('#est-opts')).forEach(function (fs) {
      var any = $$('input[type=radio]', fs).some(function (r) { return r.value && r.checked; });
      var none = $$('input[type=radio]', fs).filter(function (r) { return !r.value; })[0];
      if (none) { none.checked = !any; none.closest('.opt').classList.toggle('on', !any); }
    });
    var r = est.result(), P = SITE.profile || {};
    $('#est-l').textContent = U('est.total');
    var empty = !!r.empty;
    $('#est-total').hidden = empty;
    $('#est-empty').hidden = !empty;
    $('#est-lines').hidden = empty;
    $('#est-act').hidden = empty;
    $('#est-empty').textContent = r.label || C('est.empty', 'est.empty');
    var lines = $('#est-lines');
    lines.textContent = '';
    if (!empty) {
      var sp = splitPrice(r.label);
      $('#est-pre').textContent = sp ? sp.pre : r.label;
      $('#est-post').textContent = sp ? sp.post : '';
      $('#roll-a').hidden = !sp;
      if (sp) { $('#est-total').style.setProperty('--len', String(sp.num.length)); roll.set(sp.num); }
      $('#est-sr').textContent = U('est.total') + ': ' + r.label;
      r.lines.forEach(function (ln) {
        var li = el('li');
        li.appendChild(el('span', 'ln-t', ln.title + (ln.qty > 1 ? ' x ' + ln.qty : '')));
        li.appendChild(el('span', 'ln-v', ln.label));
        lines.appendChild(li);
      });
      [[r.discount, pr.discount, '-'], [r.vat, pr.vat, '+']].forEach(function (a) {
        if (!a[0]) return;
        var li = el('li', 'adj');
        li.appendChild(el('span', 'ln-t', T(a[1] && a[1].label) + ' ' + a[0].percent + '%'));
        var v = el('span', 'ln-v');
        v.appendChild(doc.createTextNode(a[2]));
        var bd = el('bdi', null, SHELL.price(a[0].amount.min, a[0].amount.max, a[0].amount.max == null ? 'from' : 'range'));
        v.appendChild(bd);
        li.appendChild(v);
        lines.appendChild(li);
      });
    } else $('#est-sr').textContent = r.label || '';
    $('#est-note').textContent = [T(pr.notes), T(pr.validity)].filter(Boolean).join(' ');
    $('span', $('#est-send')).textContent = U('est.send');
    $('span', $('#est-wa')).textContent = C('est.sendWhatsapp', 'est.whatsapp');
    $('span', $('#est-mail')).textContent = C('est.sendEmail', 'est.email');
    $('#est-reset').textContent = C('est.reset', 'est.reset');
    var msg = est.message();
    $('#est-wa').href = P.whatsapp ? waLink(msg) : '#';
    $('#est-mail').href = P.email ? 'mailto:' + P.email + '?subject=' + encodeURIComponent(C('msg.subject', 'est.subject')) + '&body=' + encodeURIComponent(msg.replace(/\r?\n/g, '\r\n')) : '#';
  }
  $('#est-send').addEventListener('click', function () {
    var msg = est.message();
    SHELL.openContact({ subject: C('msg.subject', 'est.subject'), message: msg, estimate: msg });
  });
  $('#est-wa').addEventListener('click', function () { SHELL.track('cta_whatsapp', { from: 'estimate' }); });
  $('#est-mail').addEventListener('click', function () { SHELL.track('cta_email', { from: 'estimate' }); });
  $('#est-reset').addEventListener('click', function () { est.reset(); });
  est.on(function () { renderEstimator(); });

  /* ---------- contact ---------- */
  var magnet = $('#magnet'), magIn = $('.mag-in', magnet), magTxt = el('span');
  magIn.appendChild(magTxt); magIn.appendChild(svgEl(ARROW));
  magIn.style.display = 'inline-flex'; magIn.style.alignItems = 'center'; magIn.style.gap = '12px';
  var msgBtn = $('#msg-btn');
  msgBtn.addEventListener('click', function () { SHELL.openContact(); });
  magnet.addEventListener('click', function () { SHELL.track('cta_whatsapp', { from: 'contact' }); });
  $('#links').addEventListener('click', function (e) {
    var a = e.target.closest('a[data-track]');
    if (a) SHELL.track(a.dataset.track, { from: 'contact' });
  });
  function renderContact() {
    var P = SITE.profile || {};
    var ct = $('#contact-h'), ctt = T((SITE.contact || {}).title);
    ct.textContent = ctt;
    ct.style.setProperty('--ts', clamp(Math.sqrt(30 / Math.max(ctt.length, 1)), 0.22, 1).toFixed(3));
    ct.style.maxWidth = ctt.length > 30 ? 'none' : '';
    magnet.href = waLink('');
    magnet.hidden = !P.whatsapp;
    magTxt.textContent = U('cta.whatsapp');
    msgBtn.textContent = C('message.button', 'cta.message');
    var links = $('#links');
    links.textContent = '';
    [
      ['whatsapp', P.whatsapp ? waLink('') : '', U('cta.chat'), false, 'cta_whatsapp'],
      ['email', P.email ? 'mailto:' + P.email : '', P.email, true, 'cta_email'],
      ['github', P.github, stripUrl(P.github), true, ''],
      ['linkedin', P.linkedin, stripUrl(P.linkedin), true, ''],
      ['phone', P.phone ? 'tel:' + String(P.phone).replace(/\s+/g, '') : '', P.phone, true, '']
    ].forEach(function (r, i) {
      if (!r[1] || !/^(https?:|mailto:|tel:)/.test(r[1])) return;
      var li = el('li', 'rv'); li.style.setProperty('--d', String(i));
      var a = el('a'); a.href = r[1];
      if (r[4]) a.dataset.track = r[4];
      if (/^https?:/.test(r[1])) { a.target = '_blank'; a.rel = 'noopener'; }
      a.appendChild(el('span', 'k', U('link.' + r[0])));
      var v = el('span', 'v', r[2]); if (r[3]) v.dir = 'ltr';
      a.appendChild(v); li.appendChild(a); links.appendChild(li);
    });
  }

  /* magnetic primary CTA (rAF runs only while it is moving) */
  (function () {
    var sec = $('#contact'), tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    function loop() {
      cx += (tx - cx) * 0.15; cy += (ty - cy) * 0.15;
      magnet.style.transform = 'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0)';
      magIn.style.transform = 'translate3d(' + (cx * 0.3).toFixed(2) + 'px,' + (cy * 0.3).toFixed(2) + 'px,0)';
      if (tx === 0 && ty === 0 && Math.abs(cx) < 0.05 && Math.abs(cy) < 0.05) {
        magnet.style.transform = ''; magIn.style.transform = ''; raf = 0; return;
      }
      raf = requestAnimationFrame(loop);
    }
    sec.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' || !HOVER.matches || RM.matches) return;
      var r = magnet.getBoundingClientRect();
      var mx = r.left - cx + r.width / 2, my = r.top - cy + r.height / 2;
      var dx = e.clientX - mx, dy = e.clientY - my;
      var inside = Math.abs(dx) < r.width / 2 + 90 && Math.abs(dy) < r.height / 2 + 90;
      tx = inside ? dx * 0.32 : 0; ty = inside ? dy * 0.4 : 0;
      if (!raf) raf = requestAnimationFrame(loop);
    });
    sec.addEventListener('pointerleave', function () { tx = 0; ty = 0; if (!raf) raf = requestAnimationFrame(loop); });
  })();

  /* ---------- reveal (IntersectionObserver; later renders skip the entrance so nothing replays) ---------- */
  var revealIO = null;
  function observeReveals(first) {
    var items = $$('.rv:not(.in)');
    if (!('IntersectionObserver' in window) || !first) { items.forEach(function (n) { n.classList.add('in', 'nr'); }); return; }
    if (!revealIO) {
      revealIO = new IntersectionObserver(function (es) {
        es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); revealIO.unobserve(en.target); } });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    }
    items.forEach(function (n) { revealIO.observe(n); });
  }

  /* ---------- GSAP: pinned storytelling (created once per build, reverted before every rebuild) ---------- */
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = doc.createElement('script');
      s.src = src; s.async = false; s.onload = res; s.onerror = rej;
      doc.head.appendChild(s);
    });
  }
  function whenGsap() {
    if (RM.matches && !gsapP) return Promise.resolve(false); /* reduced motion never downloads GSAP */
    if (!gsapP) {
      gsapP = (window.gsap && window.ScrollTrigger ? Promise.resolve() : loadScript(GSAP_BASE + 'gsap.min.js').then(function () { return loadScript(GSAP_BASE + 'ScrollTrigger.min.js'); }))
        .then(function () {
          window.gsap.registerPlugin(window.ScrollTrigger);
          window.ScrollTrigger.config({ ignoreMobileResize: true });
          return true;
        }).catch(function () { gsapP = null; return false; /* blocked or offline: the page stays fully usable without pinned storytelling */ });
    }
    return gsapP;
  }
  function killScroll() {
    if (ctx) { ctx.revert(); ctx = null; }
    pinST = null;
    Hero.setScroll(0);
    root.classList.remove('pinned');
    $('#about').classList.remove('scrub');
    $('#log').classList.remove('scrubbing');
    $('#prog').style.transform = '';
    $('#count').textContent = pad2(Math.min(1, cards.length)) + ' / ' + pad2(cards.length);
    drawLog(1);
  }
  /* called at the start of render(): triggers must not outlive the DOM they measured */
  function teardownScroll() {
    if (!ctx) return;
    if (savedY < 0) savedY = window.scrollY;
    killScroll();
  }
  function buildScroll() {
    if (!ready || RM.matches || !window.gsap || !window.ScrollTrigger) return;
    var y = savedY >= 0 ? savedY : window.scrollY;
    savedY = -1;
    killScroll();
    if (y > 0) window.scrollTo({ top: 0, behavior: 'instant' }); /* build from the top so pin offsets measure cleanly */
    var aboutSec = $('#about'), logSec = $('#log'), projSec = $('#projects');
    ctx = window.gsap.context(function () {
      ScrollTrigger.create({
        trigger: heroEl, start: 'top top', end: 'bottom top',
        onUpdate: function (self) { Hero.setScroll(self.progress); },
        onLeave: function () { Hero.setScroll(1); }, onLeaveBack: function () { Hero.setScroll(0); }
      });
      window.gsap.to('.hero-in', { yPercent: -7, opacity: 0.25, ease: 'none', scrollTrigger: { trigger: heroEl, start: 'top top', end: 'bottom top', scrub: true } });

      /* about: words scrub from dim to bright */
      if (!aboutSec.hidden && aboutWords.length) {
        aboutSec.classList.add('scrub');
        window.gsap.fromTo(aboutWords, { opacity: 0.17 }, {
          opacity: 1, ease: 'none', stagger: 1, duration: 5,
          scrollTrigger: { trigger: '#about-p1', start: 'top 82%', endTrigger: aboutWords.length && !$('#about-p2').hidden ? '#about-p2' : '#about-p1', end: 'bottom 58%', scrub: 0.5 }
        });
      }

      /* projects: pinned horizontal reel; its width follows the number of cards */
      if (PINQ.matches && !projSec.hidden && cards.length) {
        root.classList.add('pinned');
        var dist = function () { return Math.max(0, track.offsetWidth - reel.clientWidth); };
        if (dist() > 8) {
          var prog = $('#prog'), count = $('#count'), n = cards.length;
          var tw = window.gsap.to(track, {
            x: function () { return (isRtl() ? 1 : -1) * dist(); }, ease: 'none',
            scrollTrigger: {
              trigger: '#pin', start: 'top top+=' + BAR, end: function () { return '+=' + dist(); },
              pin: true, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true,
              onUpdate: function (self) {
                prog.style.transform = 'scaleX(' + self.progress.toFixed(4) + ')';
                var txt = pad2(Math.round(self.progress * (n - 1)) + 1) + ' / ' + pad2(n);
                if (count.textContent !== txt) count.textContent = txt;
              }
            }
          });
          pinST = tw.scrollTrigger;
          count.textContent = pad2(1) + ' / ' + pad2(n);
        } else root.classList.remove('pinned');
      }

      /* experience: scroll-drawn path */
      if (!logSec.hidden && !tlWrap.hidden && tl.children.length) {
        logSec.classList.add('scrubbing');
        layoutLog();
        drawLog(0);
        ScrollTrigger.create({ trigger: tlWrap, start: 'top 68%', end: 'bottom 58%', onUpdate: function (self) { drawLog(self.progress); } });
      }
    });
    ScrollTrigger.refresh();
    if (y > 0) window.scrollTo({ top: y, behavior: 'instant' });
  }

  /* ---------- fonts, layout ---------- */
  function loadFonts() {
    if (!doc.fonts || !doc.fonts.load) return Promise.resolve();
    var jobs = isAr()
      ? [doc.fonts.load("500 1em 'Readex Pro'", 'أحمد'), doc.fonts.load("700 1em 'Readex Pro'", 'أحمد')]
      : [doc.fonts.load("700 1em 'Bricolage Grotesque'", 'Ag'), doc.fonts.load("400 1em 'Bricolage Grotesque'", 'Ag')];
    jobs.push(doc.fonts.load("500 1em 'JetBrains Mono'", 'A1'));
    return Promise.race([Promise.all(jobs).catch(function () {}), new Promise(function (r) { setTimeout(r, 1800); })]);
  }
  function layoutAll() { Hero.measure(); layoutLog(); skLayout(); }
  var layoutT = 0;
  function layoutSoon(refresh) {
    clearTimeout(layoutT);
    layoutT = setTimeout(function () { layoutAll(); if (refresh && ctx && window.ScrollTrigger) window.ScrollTrigger.refresh(); }, 140);
  }
  window.addEventListener('resize', function () { layoutSoon(false); });
  if (doc.fonts && doc.fonts.addEventListener) doc.fonts.addEventListener('loadingdone', function () { layoutSoon(true); });

  function onMotionPref() {
    skStop();
    if (RM.matches) { killScroll(); skDraw(0); }
    else { skStart(); whenGsap().then(function (ok) { if (ok) buildScroll(); }); }
  }
  if (RM.addEventListener) RM.addEventListener('change', onMotionPref);
  if (PINQ.addEventListener) PINQ.addEventListener('change', function () {
    if (ready && !RM.matches) whenGsap().then(function (ok) { if (ok) buildScroll(); });
  });

  /* ---------- render: the one function OPT.on / OPT.refresh drive ---------- */
  function render() {
    SITE = window.SITE || SITE;
    var first = !didRender;
    teardownScroll();
    Hero.palette();
    readPal();
    var list = renderSections();
    renderChrome(list);
    renderHero();
    renderAbout(first);
    renderSkills();
    renderProjects();
    renderLog();
    renderServices();
    renderEstimator();
    renderContact();
    renderFooter();
    syncDialog();
    observeReveals(first);
    didRender = true;
    var tok = ++renderTok;
    if (!ready) return;
    loadFonts().then(function () {
      if (tok !== renderTok) return;
      layoutAll();
      if (!RM.matches) whenGsap().then(function (ok) { if (ok && tok === renderTok) buildScroll(); });
    });
  }

  /* ---------- init ---------- */
  OPT.on(render);
  var initTok = renderTok;
  loadFonts().then(function () {
    ready = true;
    layoutAll();
    root.classList.add('ready');
    Hero.setReady();
    if (!RM.matches) { skStart(); whenGsap().then(function (ok) { if (ok && initTok <= renderTok) buildScroll(); }); }
  });
})();
