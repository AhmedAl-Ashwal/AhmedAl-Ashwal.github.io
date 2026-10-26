/* Quiet Aurora: behaviour. Classic script, no dependencies.
 * All content is read from window.SITE inside render(), which OPT.on() re-runs on every language change and on OPT.refresh().
 * render() is idempotent: lists are rebuilt, one-time wiring (observers, listeners, rAF scheduler) happens once at load. */
(function () {
  'use strict';
  var OPT = window.OPT;
  var SHELL = window.SHELL;
  if (!OPT || !SHELL) { return; }

  var doc = document;
  var root = doc.documentElement;
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mqFine = window.matchMedia('(hover: hover) and (pointer: fine)');
  var reduce = mqReduce.matches;
  var fine = mqFine.matches;
  mqReduce.addEventListener('change', function (e) { reduce = e.matches; });
  mqFine.addEventListener('change', function (e) { fine = e.matches; });

  /* ---------- Content and string helpers ---------- */
  function site() { return window.SITE || {}; }
  function ui(key) { return SHELL.ui(key); }
  /* Text of an {en, ar} pair (or plain string) in the current language; never an object. */
  function T(o) {
    if (o == null) { return ''; }
    if (typeof o === 'string') { return o; }
    if (typeof o === 'number') { return String(o); }
    var v = OPT.t(o);
    if (typeof v === 'string' && v) { return v; }
    return o && typeof o.en === 'string' ? o.en : '';
  }
  /* List of strings from {en: [], ar: []} (or a plain array). */
  function TL(o) {
    var a = o;
    if (o && !Array.isArray(o) && typeof o === 'object') { a = Array.isArray(o[OPT.lang]) && o[OPT.lang].length ? o[OPT.lang] : o.en; }
    return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x; }) : [];
  }
  /* Shared site string (SITE.ui) first, the theme default second; a theme override of the key wins over both. */
  function cu(common, own) {
    var S = site();
    var tt = S.themeText && S.themeText[SHELL.theme];
    if (tt && tt[own]) { return ui(own); }
    var v = S.ui && S.ui[common] ? T(S.ui[common]) : '';
    return v || ui(own);
  }
  function q(s, r) { return (r || doc).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); }
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }
  function path(o, p) { return p.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function safeUrl(u) { return /^(https?:\/\/|mailto:|tel:)/i.test(String(u || '')) ? String(u) : ''; }
  function wa(msg) {
    var n = String((site().profile || {}).whatsapp || '').replace(/\D/g, '');
    return 'https://wa.me/' + n + (msg ? '?text=' + encodeURIComponent(msg) : '');
  }
  function yrs(y) {
    y = String(y == null ? '' : y);
    return /-\s*$/.test(y) ? y.replace(/\s*-\s*$/, ' - ') + ui('present') : y;
  }
  function fmtDate(s) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(s || ''));
    if (!m) { return String(s || ''); }
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, 1));
    return d.toLocaleDateString(OPT.lang === 'ar' ? 'ar-u-nu-latn' : 'en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  function fadeIn(node, delay) {
    if (reduce || !node.animate) { return; }
    node.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 800, delay: delay || 0, easing: 'cubic-bezier(.22,.8,.24,1)', fill: 'backwards' });
  }
  /* Empty a rebuilt list, releasing its nodes from the reveal observer first. */
  function clear(box) {
    if (revealIO) { qa('.reveal', box).forEach(function (n) { revealIO.unobserve(n); }); }
    box.textContent = '';
  }
  function visibleProjects() { return (site().projects || []).filter(function (p) { return p && p.visible !== false; }); }
  function priceList() { return (site().services || []).filter(function (s) { return s && s.visible !== false && s.inPriceList; }); }
  function projectById(id) {
    var l = visibleProjects();
    for (var i = 0; i < l.length; i++) { if (l[i].id === id) { return l[i]; } }
    return null;
  }

  /* ---------- One shared rAF scheduler that sleeps when idle ---------- */
  var tasks = [];
  var running = false;
  function loop(now) {
    var cur = tasks;
    tasks = [];
    cur.forEach(function (fn) { if (fn(now) && tasks.indexOf(fn) < 0) { tasks.push(fn); } });
    if (tasks.length) { requestAnimationFrame(loop); } else { running = false; }
  }
  function wake(fn) {
    if (tasks.indexOf(fn) < 0) { tasks.push(fn); }
    if (!running) { running = true; requestAnimationFrame(loop); }
  }

  /* ---------- Pointer state, cursor light, hero fringe, magnets, preview card ---------- */
  var hero = q('#top');
  var sky = q('#sky');
  var light = q('#light');
  var P = { x: 0, y: 0, set: false };
  var L = { x: window.innerWidth * 0.6, y: window.innerHeight * 0.36 };
  var A = { cur: -24, px: 0, py: 0 };
  var C = { x: 0, y: 0, tx: 0, ty: 0, h: 260 };
  var heroOn = true;
  var magnets = [];
  var peek = q('#peek');

  if (!fine || reduce) { light.classList.add('light--idle'); }

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') { return; }
    P.x = e.clientX; P.y = e.clientY; P.set = true;
    wake(frame);
  }, { passive: true });

  function frame() {
    var busy = false;
    var follow = fine && !reduce && P.set;
    var hr = follow && heroOn ? hero.getBoundingClientRect() : null;
    var rects = magnets.map(function (m) { return follow && m.vis ? m.el.getBoundingClientRect() : null; });
    var i, m, r, k;

    if (follow) {
      L.x += (P.x - L.x) * 0.1;
      L.y += (P.y - L.y) * 0.1;
      if (Math.abs(P.x - L.x) > 0.4 || Math.abs(P.y - L.y) > 0.4) { busy = true; }
      light.style.setProperty('--lx', (L.x - 320).toFixed(1) + 'px');
      light.style.setProperty('--ly', (L.y - 320).toFixed(1) + 'px');
    }

    if (hr) {
      var cx = hr.left + hr.width * 0.5;
      var cy = hr.top + hr.height * 0.66;
      var tgt = Math.atan2(P.y - cy, P.x - cx) * 180 / Math.PI;
      var d = ((tgt - A.cur + 540) % 360) - 180;
      A.cur += d * 0.05;
      var nx = (P.x / window.innerWidth - 0.5) * 2;
      var ny = (P.y / window.innerHeight - 0.5) * 2;
      A.px += (nx - A.px) * 0.05;
      A.py += (ny - A.py) * 0.05;
      if (Math.abs(d) > 0.05 || Math.abs(nx - A.px) > 0.002 || Math.abs(ny - A.py) > 0.002) { busy = true; }
      sky.style.setProperty('--ang', A.cur.toFixed(2) + 'deg');
      sky.style.setProperty('--px', A.px.toFixed(4));
      sky.style.setProperty('--py', A.py.toFixed(4));
    }

    for (i = 0; i < magnets.length; i++) {
      m = magnets[i]; r = rects[i];
      if (r) {
        var bx = r.left + r.width / 2 - m.x;
        var by = r.top + r.height / 2 - m.y;
        var dx = P.x - bx; var dy = P.y - by;
        var reach = Math.max(r.width, r.height) / 2 + 70;
        if (Math.hypot(dx, dy) < reach) {
          m.tx = Math.max(-7, Math.min(7, dx * 0.16));
          m.ty = Math.max(-6, Math.min(6, dy * 0.22));
        } else { m.tx = 0; m.ty = 0; }
      } else { m.tx = 0; m.ty = 0; }
      k = Math.abs(m.tx - m.x) + Math.abs(m.ty - m.y);
      if (k > 0.03) {
        m.x += (m.tx - m.x) * 0.14; m.y += (m.ty - m.y) * 0.14;
        m.el.style.setProperty('--tx', m.x.toFixed(2) + 'px');
        m.el.style.setProperty('--ty', m.y.toFixed(2) + 'px');
        busy = true;
      } else if (m.x !== m.tx || m.y !== m.ty) {
        m.x = m.tx; m.y = m.ty;
        m.el.style.setProperty('--tx', m.x + 'px');
        m.el.style.setProperty('--ty', m.y + 'px');
      }
    }

    if (peek.classList.contains('is-on')) {
      if (reduce) { C.x = C.tx; C.y = C.ty; }
      C.x += (C.tx - C.x) * 0.16;
      C.y += (C.ty - C.y) * 0.16;
      if (Math.abs(C.tx - C.x) > 0.4 || Math.abs(C.ty - C.y) > 0.4) { busy = true; }
      peek.style.setProperty('--cx', C.x.toFixed(1) + 'px');
      peek.style.setProperty('--cy', C.y.toFixed(1) + 'px');
    }
    return busy;
  }

  /* Magnetic buttons: only the elements that exist in the static markup (rebuilt lists have none). */
  qa('[data-magnet]').forEach(function (n) {
    if (fine && !reduce) { magnets.push({ el: n, x: 0, y: 0, tx: 0, ty: 0, vis: false }); }
  });

  /* ---------- Reveal on scroll ---------- */
  var hasIO = 'IntersectionObserver' in window;
  var revealIO = hasIO ? new IntersectionObserver(function (es) {
    var n = 0;
    es.forEach(function (e) {
      if (!e.isIntersecting) { return; }
      var node = e.target;
      node.style.setProperty('--rd', (n++ * 0.09).toFixed(2) + 's');
      node.classList.add('in');
      revealIO.unobserve(node);
      if (node._onIn) { node._onIn(); }
      node.addEventListener('transitionend', function () { node.style.removeProperty('--rd'); }, { once: true });
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }) : null;
  var firstPassDone = false;
  /* Nodes built during the first render animate in on scroll; nodes rebuilt later (language, live edits) just appear. */
  function reveal(node) {
    if (revealIO && !firstPassDone) { revealIO.observe(node); } else { node.classList.add('in'); }
    return node;
  }
  qa('.reveal, .draw, .sec, .tl').forEach(function (n) {
    if (revealIO) { revealIO.observe(n); } else { n.classList.add('in'); }
  });

  /* ---------- Shared gliding highlight pill ---------- */
  function Glide(pill) { this.pill = pill; this.item = null; this.ready = false; }
  Glide.prototype.to = function (item) {
    var p = this.pill;
    this.item = item;
    if (!item || !item.isConnected) { p.classList.remove('is-on'); return; }
    p.style.setProperty('--x', item.offsetLeft + 'px');
    p.style.setProperty('--y', item.offsetTop + 'px');
    p.style.setProperty('--w', item.offsetWidth + 'px');
    p.style.setProperty('--h', item.offsetHeight + 'px');
    p.classList.add('is-on');
    if (!this.ready) {
      this.ready = true;
      requestAnimationFrame(function () { requestAnimationFrame(function () { p.classList.add('is-ready'); }); });
    }
  };
  Glide.prototype.refresh = function () { this.to(this.item); };
  var glides = [];

  /* ---------- Header: navigation pill, menu, language ---------- */
  var hdr = q('#hdr');
  var nav = q('#nav');
  var navLinks = [];
  var navGlide = new Glide(q('.pill', nav));
  glides.push(navGlide);
  var navActive = null;
  var navHover = null;
  var curSec = '';
  function navPlace() { navGlide.to(navHover || navActive); }
  nav.addEventListener('pointerleave', function () { navHover = null; navPlace(); });
  function setActive(id) {
    curSec = id;
    navActive = null;
    navLinks.forEach(function (a) {
      var on = a.getAttribute('href') === '#' + id;
      if (on) { a.setAttribute('aria-current', 'true'); navActive = a; } else { a.removeAttribute('aria-current'); }
    });
    navPlace();
  }

  var menuBtn = q('#menuBtn');
  function setMenu(on) { hdr.classList.toggle('is-menu', on); menuBtn.setAttribute('aria-expanded', on ? 'true' : 'false'); }
  menuBtn.addEventListener('click', function () { setMenu(!hdr.classList.contains('is-menu')); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) { setMenu(false); } });
  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && hdr.classList.contains('is-menu')) { setMenu(false); menuBtn.focus(); }
  });

  var langBtn = q('#langBtn');
  langBtn.addEventListener('click', function () { OPT.toggle(); });

  /* ---------- Sections: order, visibility, navigation ---------- */
  var SEC_IDS = ['about', 'skills', 'projects', 'log', 'services', 'contact'];
  function hasContent(id, S) {
    if (id === 'skills') { return (S.domains || []).length > 0; }
    if (id === 'projects') { return visibleProjects().length > 0; }
    if (id === 'log') { return (S.log || []).length > 0 || (S.courses || []).length > 0 || (S.languages || []).length > 0; }
    if (id === 'services') { return priceList().length > 0 || SHELL.estimator().items().length > 0; }
    return true;
  }
  /* Ordered list of the sections to show: visible in the content document and holding something to show. */
  function shownSections(S) {
    return SHELL.sections().filter(function (s) { return SEC_IDS.indexOf(s.id) >= 0 && hasContent(s.id, S); });
  }
  function layoutSections(shown) {
    var main = q('#main');
    var ids = shown.map(function (s) { return s.id; });
    var want = ['top'].concat(ids, SEC_IDS.filter(function (id) { return ids.indexOf(id) < 0; }));
    var cur = Array.prototype.map.call(main.children, function (n) { return n.id; }).join();
    if (cur !== want.join()) { want.forEach(function (id) { main.appendChild(q('#' + id)); }); }
    SEC_IDS.forEach(function (id) { q('#' + id).hidden = ids.indexOf(id) < 0; });
  }
  function renderNav(shown) {
    qa('a', nav).forEach(function (a) { nav.removeChild(a); });
    navHover = null;
    shown.forEach(function (s) {
      var a = el('a', null, T(s.label));
      a.href = '#' + s.id;
      a.addEventListener('pointerenter', function () { navHover = a; navPlace(); });
      a.addEventListener('focus', function () { navHover = a; navPlace(); });
      a.addEventListener('blur', function () { if (navHover === a) { navHover = null; navPlace(); } });
      nav.appendChild(a);
    });
    navLinks = qa('a', nav);
    setActive(curSec);
  }

  /* ---------- Static bindings ---------- */
  function bindStatic() {
    var S = site();
    qa('[data-site]').forEach(function (n) { n.textContent = T(path(S, n.dataset.site)); });
    qa('[data-ui]').forEach(function (n) { n.textContent = ui(n.dataset.ui); });
    qa('[data-ui-label]').forEach(function (n) { n.setAttribute('aria-label', ui(n.dataset.uiLabel)); });
  }

  /* ---------- Hero ---------- */
  var heroTitle = q('#heroTitle');
  var ctaEst = q('#ctaEst');
  var ctaProj = q('#ctaProj');
  ctaEst.addEventListener('click', function () { SHELL.track('cta_estimate'); });
  function renderHero(S, ids) {
    var title = T(S.hero && S.hero.title);
    var key = OPT.lang + '|' + title;
    if (heroTitle._k !== key) {
      heroTitle._k = key;
      heroTitle.textContent = '';
      var words = title.split(' ').filter(Boolean);
      words.forEach(function (w, i) {
        var s = el('span', 'w', w);
        s.style.setProperty('--i', i);
        heroTitle.appendChild(s);
        if (i < words.length - 1) { heroTitle.appendChild(doc.createTextNode(' ')); }
      });
    }
    var on = !!(S.status && S.status.on !== false && T(S.status.available));
    qa('.status, .avail').forEach(function (n) { n.hidden = !on; });
    ctaEst.hidden = ids.indexOf('services') < 0 || SHELL.estimator().items().length === 0;
    ctaProj.hidden = ids.indexOf('projects') < 0;
    langBtn.textContent = ui('langBtn');
    langBtn.setAttribute('lang', OPT.lang === 'en' ? 'ar' : 'en');
  }

  /* ---------- About: facts count up once ---------- */
  function renderAbout(S) {
    qa('[data-count]').forEach(function (dd) {
      var raw = String((S.profile || {})[dd.dataset.count] || '');
      dd.parentNode.hidden = !raw;
      dd._run = (dd._run || 0) + 1; /* cancels a count-up in flight */
      dd.textContent = raw;
      dd.parentNode._onIn = function () {
        if (reduce) { return; }
        var cur = String((site().profile || {})[dd.dataset.count] || '');
        var num = parseInt(cur, 10) || 0;
        var suf = cur.replace(/^\d+/, '');
        var run = ++dd._run;
        var t0 = performance.now();
        (function step(t) {
          if (dd._run !== run) { return; }
          var k = Math.min(1, (t - t0) / 1600);
          dd.textContent = Math.round(num * (1 - Math.pow(1 - k, 3))) + suf;
          if (k < 1) { requestAnimationFrame(step); }
        })(t0);
      };
    });
  }

  /* ---------- Skills: quiet text list with a gliding pill ---------- */
  var tabs = q('#tabs');
  var tabGlide = new Glide(q('.pill', tabs));
  glides.push(tabGlide);
  var tabEls = [];
  var skillIdx = -1;
  var skillKey = null;
  var panelIdx = q('#panelIdx');
  var panelLabel = q('#panelLabel');
  var panelSum = q('#panelSum');
  var panelChips = q('#panelChips');
  var panel = q('#skillPanel');

  function fillSkill() {
    var S = site();
    var doms = S.domains || [];
    var d = doms[skillIdx];
    if (!d) { return; }
    panelIdx.textContent = pad(skillIdx + 1) + ' / ' + pad(doms.length);
    panelLabel.textContent = T(d.label);
    panelSum.textContent = T(d.summary);
    panelChips.textContent = '';
    (S.skills || []).forEach(function (sk) {
      if (sk && sk.domain === d.id) { panelChips.appendChild(el('li', null, SHELL.skillName(sk.id))); }
    });
    panelChips.hidden = !panelChips.firstChild;
  }
  function selectSkill(i, focus, quiet) {
    var doms = site().domains || [];
    if (!doms[i] || !tabEls[i]) { return; }
    var changed = i !== skillIdx;
    skillIdx = i;
    skillKey = doms[i].id;
    tabEls.forEach(function (b, j) {
      b.setAttribute('aria-selected', j === i ? 'true' : 'false');
      b.tabIndex = j === i ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', tabEls[i].id);
    fillSkill();
    tabGlide.to(tabEls[i]);
    if (changed && !quiet) { fadeIn(panelLabel); fadeIn(panelSum, 90); }
    if (focus) { tabEls[i].focus(); }
  }
  function renderSkills(S) {
    var doms = S.domains || [];
    tabEls.forEach(function (b) { if (b.parentNode === tabs) { tabs.removeChild(b); } });
    tabEls = [];
    skillIdx = -1;
    var keep = 0;
    doms.forEach(function (d, i) {
      if (d.id === skillKey) { keep = i; }
      var b = el('button', 'tab');
      b.type = 'button';
      b.id = 'tab-' + i;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', 'skillPanel');
      b.appendChild(el('span', 'tab__n', pad(i + 1)));
      b.appendChild(el('span', 'tab__l', T(d.label)));
      b.addEventListener('click', function () { selectSkill(i); });
      b.addEventListener('focus', function () { selectSkill(i); });
      b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { selectSkill(i); } });
      b.addEventListener('keydown', function (e) {
        var n = doms.length;
        var rtl = OPT.lang === 'ar';
        var go = { ArrowDown: i + 1, ArrowRight: rtl ? i - 1 : i + 1, ArrowUp: i - 1, ArrowLeft: rtl ? i + 1 : i - 1, Home: 0, End: n - 1 }[e.key];
        if (go == null) { return; }
        e.preventDefault();
        selectSkill((go + n) % n, true);
      });
      tabs.appendChild(b);
      tabEls.push(b);
    });
    if (doms.length) { selectSkill(keep, false, true); } else { tabGlide.to(null); }
  }

  /* ---------- Projects: typographic rows, floating preview, detail sheet ---------- */
  var rows = q('#rows');
  var peekCard = q('#peekCard');
  var peekItems = [];
  var rowEls = [];
  var kbd = false;
  window.addEventListener('keydown', function () { kbd = true; }, true);
  window.addEventListener('pointerdown', function () { kbd = false; }, true);
  rows.addEventListener('pointerleave', function () { rowOff(); });

  function renderProjects() {
    var list = visibleProjects();
    rowOff();
    clear(rows);
    peekCard.textContent = '';
    peekItems = [];
    rowEls = [];
    list.forEach(function (p, i) {
      var li = reveal(el('li', 'reveal'));
      var b = el('button', 'row');
      b.type = 'button';
      b.setAttribute('aria-haspopup', 'dialog');
      b.appendChild(el('span', 'row__code', p.code || ''));
      b.appendChild(el('span', 'row__name', T(p.name)));
      var meta = el('span', 'row__meta');
      meta.appendChild(el('span', 'row__sector', T(p.sector)));
      meta.appendChild(el('span', 'row__years', yrs(p.years)));
      b.appendChild(meta);
      var ar = el('span', 'row__arrow');
      ar.setAttribute('aria-hidden', 'true');
      ar.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
      b.appendChild(ar);
      li.appendChild(b);
      rows.appendChild(li);
      rowEls.push(b);

      /* preview card item built from the highlights; without highlights it shows the sector */
      var it = el('div', 'peek__item');
      it.appendChild(el('p', 'peek__top', (p.code || '') + ' · ' + yrs(p.years)));
      it.appendChild(el('p', 'peek__name', T(p.name)));
      var hls = (p.highlights || []).filter(function (h) { return h && (h.value != null && h.value !== ''); });
      if (hls.length) {
        hls.slice(0, 3).forEach(function (h) {
          var st = el('div', 'peek__stat');
          st.appendChild(el('span', 'peek__v', String(h.value)));
          st.appendChild(el('span', 'peek__l', T(h.label)));
          it.appendChild(st);
        });
      } else {
        var sec = el('div', 'peek__stat');
        sec.appendChild(el('span', 'peek__l', T(p.sector)));
        it.appendChild(sec);
      }
      peekCard.appendChild(it);
      peekItems.push(it);

      b.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse') { return; }
        rowOn(i); peekSet(i, e.clientX, e.clientY);
      });
      b.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') { return; }
        peekAim(e.clientX, e.clientY); wake(frame);
      });
      b.addEventListener('focus', function () {
        if (!kbd) { return; }
        var r = b.getBoundingClientRect();
        rowOn(i); peekSet(i, r.left + r.width * 0.6, r.top + r.height / 2);
      });
      b.addEventListener('blur', rowOff);
      b.addEventListener('click', function () { openSheet(p.id, b); });
    });
  }
  function rowOn(i) {
    rows.classList.add('has-active');
    rowEls.forEach(function (b, j) { b.classList.toggle('is-active', j === i); });
  }
  function rowOff() {
    rows.classList.remove('has-active');
    rowEls.forEach(function (b) { b.classList.remove('is-active'); });
    peek.classList.remove('is-on');
  }
  function peekAim(x, y) {
    var w = 320;
    var tx = x + 28;
    if (tx + w > window.innerWidth - 12) { tx = x - 28 - w; }
    C.tx = Math.max(12, tx);
    C.ty = Math.min(Math.max(y - C.h / 2, 84), window.innerHeight - C.h - 90);
  }
  function peekSet(i, x, y) {
    var first = !peek.classList.contains('is-on');
    peekItems.forEach(function (n, j) { n.classList.toggle('is-on', j === i); });
    C.h = peekCard.offsetHeight || C.h;
    peekAim(x, y);
    if (first) { C.x = C.tx; C.y = C.ty; }
    peek.classList.add('is-on');
    wake(frame);
  }

  /* Detail sheet (native dialog, calm slide) */
  var sheet = q('#sheet');
  var sheetId = null;
  var sheetOpener = null;
  var closing = false;
  function renderSheet() {
    var p = projectById(sheetId);
    if (!p) { if (sheet.open) { closeSheet(); } return; }
    q('#sheetCode').textContent = (p.code || '') + ' · ' + yrs(p.years);
    q('#sheetName').textContent = T(p.name);
    q('#sheetSector').textContent = T(p.sector);
    q('#sheetRole').textContent = T(p.role);
    q('#sheetSum').textContent = T(p.summary);
    var hl = q('#sheetHl');
    hl.textContent = '';
    (p.highlights || []).forEach(function (h) {
      var d = el('div', 'hl');
      d.appendChild(el('span', 'hl__v' + (String(h.value).length > 6 ? ' is-long' : ''), String(h.value)));
      d.appendChild(el('span', 'hl__l', T(h.label)));
      hl.appendChild(d);
    });
    hl.hidden = !hl.firstChild;
    var det = q('#sheetDetail');
    det.textContent = '';
    det.appendChild(SHELL.projectDetail(p));
    det.hidden = !det.firstChild;
    var st = q('#sheetStack');
    st.textContent = '';
    (p.stack || []).forEach(function (id) { st.appendChild(el('li', null, SHELL.skillName(id))); });
    q('.sheet__lab', sheet).hidden = !st.firstChild;
    q('#sheetWa').href = wa(ui('discussMsg').replace('{code}', p.code || ''));
  }
  function openSheet(id, opener) {
    sheetId = id; sheetOpener = opener;
    renderSheet();
    if (!sheetId || !projectById(id)) { return; }
    rowOff();
    SHELL.track('project_open', { id: id });
    root.classList.add('sheet-open');
    if (sheet.showModal) { sheet.showModal(); } else { sheet.setAttribute('open', ''); }
    q('.sheet__in', sheet).scrollTop = 0;
    requestAnimationFrame(function () { requestAnimationFrame(function () { sheet.classList.add('is-open'); }); });
  }
  function closeSheet() {
    if (!sheet.open || closing) { return; }
    closing = true;
    sheet.classList.remove('is-open');
    setTimeout(function () { if (sheet.open) { sheet.close(); } closing = false; }, reduce ? 0 : 560);
  }
  sheet.addEventListener('cancel', function (e) { e.preventDefault(); closeSheet(); });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) { closeSheet(); } });
  sheet.addEventListener('close', function () {
    root.classList.remove('sheet-open');
    sheetId = null;
    if (sheetOpener && sheetOpener.isConnected) { sheetOpener.focus({ preventScroll: true }); }
    sheetOpener = null;
  });
  q('#sheetX').addEventListener('click', closeSheet);
  q('#sheetWa').addEventListener('click', function () { SHELL.track('cta_whatsapp', { from: 'project' }); });

  /* ---------- Experience timeline, courses, languages ---------- */
  var tl = q('#tl');
  var extras = q('#logExtra');
  function renderLog(S) {
    clear(tl);
    (S.log || []).forEach(function (e) {
      var li = reveal(el('li', 'tl__item reveal'));
      var dot = el('span', 'tl__dot');
      dot.setAttribute('aria-hidden', 'true');
      li.appendChild(dot);
      li.appendChild(el('p', 'tl__date', fmtDate(e.from) + ' - ' + (e.to ? fmtDate(e.to) : ui('present'))));
      li.appendChild(el('h3', 'tl__title', T(e.title)));
      li.appendChild(el('p', 'tl__org', T(e.org)));
      var pts = TL(e.points);
      if (pts.length) {
        var ul = el('ul', 'tl__pts');
        pts.forEach(function (t) { ul.appendChild(el('li', null, t)); });
        li.appendChild(ul);
      }
      tl.appendChild(li);
    });
    clear(extras);
    [['courses', 'log.courses', 'coursesTitle'], ['languages', 'log.languages', 'languagesTitle']].forEach(function (g) {
      var items = (S[g[0]] || []).map(T).filter(Boolean);
      if (!items.length) { return; }
      var box = reveal(el('section', 'extra reveal'));
      box.appendChild(el('h3', 'extra__t', cu(g[1], g[2])));
      var ul = el('ul', 'extra__l');
      items.forEach(function (t) { ul.appendChild(el('li', null, t)); });
      box.appendChild(ul);
      extras.appendChild(box);
    });
  }

  /* ---------- Services: asymmetric layout generated from the price list ---------- */
  function priceNode(s) {
    var p = s.price || {};
    var w = el('span', 'price');
    w.appendChild(el('span', 'price__n', SHELL.price(p.min, p.max == null ? null : p.max, p.mode)));
    var unit = T(s.unit);
    if (unit) { w.appendChild(el('span', 'price__unit', unit)); }
    return w;
  }
  function serviceBody(box, s) {
    var head = el('div', 'svc__top');
    head.appendChild(el('span', 'svc__code', s.code || ''));
    var badge = T(s.badge);
    if (badge) { head.appendChild(el('span', 'badge', badge)); }
    box.appendChild(head);
    box.appendChild(el('h3', 'svc__title', T(s.title)));
    var text = T(s.text);
    if (text) { box.appendChild(el('p', 'svc__text', text)); }
    var inc = (s.includes || []).map(T).filter(Boolean);
    if (inc.length) {
      var ul = el('ul', 'incl');
      inc.forEach(function (t) { ul.appendChild(el('li', null, t)); });
      box.appendChild(ul);
    }
  }
  function renderServices(S) {
    var list = priceList();
    var svc = q('#svc');
    var fe = q('#svcFeature');
    var ul = q('#svcList');
    fe.textContent = '';
    clear(ul);
    svc.hidden = !list.length;
    svc.classList.toggle('svc--solo', list.length === 1);
    if (list.length) {
      /* the first listed service is the feature; the others follow as rows, so any count fills cleanly */
      serviceBody(fe, list[0]);
      fe.appendChild(priceNode(list[0]));
      reveal(fe);
      list.slice(1).forEach(function (s) {
        var li = reveal(el('li', 'reveal'));
        var main = el('div', 'svc__main');
        serviceBody(main, s);
        li.appendChild(main);
        li.appendChild(priceNode(s));
        ul.appendChild(li);
      });
    }
    ul.hidden = list.length < 2;
    var pr = S.pricing || {};
    var note = [T(pr.notes), T(pr.validity)].filter(Boolean).join(' ');
    var noteEl = q('#svcNote');
    noteEl.textContent = note;
    noteEl.hidden = !note || !list.length;
    var guide = q('#svcGuide');
    var gp = String((S.profile || {}).guidePdf || '');
    var gu = /^(https?:\/\/|\/(?!\/))/i.test(gp) ? gp : '';
    guide.hidden = !gu || !list.length;
    if (gu) { guide.href = gu; guide.textContent = cu('services.guide', 'guide'); }
    q('#svcFoot').hidden = noteEl.hidden && guide.hidden;
  }

  /* ---------- Estimator: built only from SHELL.estimator() ---------- */
  var estBox = q('#est');
  var estItemsBox = q('#estItems');
  var estSig = '';
  var estSync = [];
  var estUsed = false;

  function estTouch() {
    if (estUsed) { return; }
    estUsed = true;
    SHELL.track('estimator_use');
  }
  function estSet(id, value) {
    estTouch();
    var est = SHELL.estimator();
    if (!est.set(id, value)) { renderEstimator(); }
  }
  function unitTxt(it) { return it.priceLabel + (it.unit ? ' ' + it.unit : ''); }
  function needsTxt(it) { return it.title + ' ' + ui('estNeeds'); }

  function buildQuantity(it, n) {
    var lo = it.qtyMin > 0 ? it.qtyMin : 0;
    var hi = Math.max(it.qtyMax == null ? lo + 1 : it.qtyMax, lo + 1);
    var id = 'estq-' + n;
    var wrap = el('div', 'eitem slider');
    var top = el('div', 'slider__top');
    var lab = el('label', null, it.title);
    lab.setAttribute('for', id);
    var out = el('output');
    out.setAttribute('for', id);
    var sw = null;
    top.appendChild(lab);
    top.appendChild(out);
    wrap.appendChild(top);
    var inp = el('input');
    inp.type = 'range'; inp.id = id; inp.min = String(lo); inp.max = String(hi); inp.step = String(it.step || 1);
    wrap.appendChild(inp);
    wrap.appendChild(el('p', 'slider__hint', unitTxt(it)));
    if (it.text) { wrap.appendChild(el('p', 'eitem__d', it.text)); }
    var note = el('p', 'eitem__n', needsTxt(it));
    wrap.appendChild(note);
    if (lo > 0) {
      /* the engine reads 0 as off, so a minimum above zero needs its own on/off switch */
      sw = el('button', 'sw');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-label', it.title);
      sw.appendChild(el('span', 'sw__knob'));
      top.insertBefore(sw, out);
      sw.addEventListener('click', function () { estSet(it.id, sw.getAttribute('aria-checked') === 'true' ? 0 : lo); });
    }
    inp.addEventListener('input', function () { estSet(it.id, +inp.value); });
    estSync.push(function (m) {
      var c = m[it.id];
      if (!c) { return; }
      var on = c.qty > 0;
      var v = on ? c.qty : lo;
      if (+inp.value !== v) { inp.value = String(v); }
      out.textContent = on || lo === 0 ? String(c.qty) : ui('estOff');
      inp.style.setProperty('--p', ((v - lo) / (hi - lo) * 100) + '%');
      inp.disabled = !!c.disabled;
      wrap.classList.toggle('is-disabled', !!c.disabled);
      note.hidden = !c.disabled;
      if (sw) { sw.setAttribute('aria-checked', on ? 'true' : 'false'); sw.disabled = !!c.disabled; }
    });
    return wrap;
  }

  function buildToggle(it, n) {
    var wrap = el('div', 'eitem eitem--toggle');
    var txt = el('div', 'eitem__txt');
    var t = el('span', 'eitem__t', it.title);
    t.id = 'estt-' + n;
    txt.appendChild(t);
    var d = null;
    if (it.text) { d = el('span', 'eitem__d', it.text); d.id = 'estd-' + n; txt.appendChild(d); }
    txt.appendChild(el('span', 'eitem__p', unitTxt(it)));
    var note = el('span', 'eitem__n', needsTxt(it));
    txt.appendChild(note);
    var sw = el('button', 'sw');
    sw.type = 'button';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-labelledby', t.id);
    if (d) { sw.setAttribute('aria-describedby', d.id); }
    sw.appendChild(el('span', 'sw__knob'));
    wrap.appendChild(txt);
    wrap.appendChild(sw);
    sw.addEventListener('click', function () { estSet(it.id, sw.getAttribute('aria-checked') !== 'true'); });
    estSync.push(function (m) {
      var c = m[it.id];
      if (!c) { return; }
      sw.setAttribute('aria-checked', c.selected ? 'true' : 'false');
      sw.disabled = !!c.disabled;
      wrap.classList.toggle('is-disabled', !!c.disabled);
      note.hidden = !c.disabled;
    });
    return wrap;
  }

  function buildChoice(opts, n) {
    var wrap = el('div', 'eitem eitem--choice');
    var cap = el('p', 'eitem__cap', ui('estChoose'));
    cap.id = 'estc-' + n;
    wrap.appendChild(cap);
    var seg = el('div', 'seg');
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-labelledby', cap.id);
    wrap.appendChild(seg);
    var buttons = [];
    function opt(label, price, cls) {
      var b = el('button', 'seg__o' + (cls ? ' ' + cls : ''));
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.appendChild(el('span', 'seg__t', label));
      if (price) { b.appendChild(el('span', 'seg__p', price)); }
      seg.appendChild(b);
      buttons.push(b);
      return b;
    }
    var noneBtn = opt(ui('estNone'), '', 'seg__o--none');
    var optBtns = opts.map(function (o) { return opt(o.title, unitTxt(o)); });
    var desc = el('p', 'eitem__d');
    var notes = el('p', 'eitem__n');
    wrap.appendChild(desc);
    wrap.appendChild(notes);
    var selId = null;
    noneBtn.addEventListener('click', function () { if (selId) { estSet(selId, false); } });
    optBtns.forEach(function (b, i) { b.addEventListener('click', function () { estSet(opts[i].id, true); }); });
    seg.addEventListener('keydown', function (e) {
      var rtl = OPT.lang === 'ar';
      var dir = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!dir) { return; }
      var live = buttons.filter(function (b) { return !b.disabled; });
      var at = live.indexOf(doc.activeElement);
      if (at < 0) { return; }
      e.preventDefault();
      var nxt = live[(at + dir + live.length) % live.length];
      nxt.focus();
      nxt.click();
    });
    estSync.push(function (m) {
      selId = null;
      var msgs = [];
      opts.forEach(function (o, i) {
        var c = m[o.id];
        if (!c) { return; }
        if (c.selected) { selId = o.id; desc.textContent = c.text || ''; }
        optBtns[i].setAttribute('aria-checked', c.selected ? 'true' : 'false');
        optBtns[i].disabled = !!c.disabled;
        optBtns[i].tabIndex = c.selected ? 0 : -1;
        if (c.disabled) { msgs.push(needsTxt(c)); }
      });
      if (!selId) { desc.textContent = ''; }
      noneBtn.setAttribute('aria-checked', selId ? 'false' : 'true');
      noneBtn.tabIndex = selId ? -1 : 0;
      desc.hidden = !desc.textContent;
      notes.textContent = msgs.join(' ');
      notes.hidden = !msgs.length;
    });
    return wrap;
  }

  function buildEstItems(items) {
    estItemsBox.textContent = '';
    estSync = [];
    var seen = {};
    items.forEach(function (it, i) {
      if (it.kind === 'choice') {
        var g = it.group || ('~' + it.id);
        if (seen[g]) { return; }
        seen[g] = true;
        estItemsBox.appendChild(buildChoice(items.filter(function (x) { return x.kind === 'choice' && (x.group || ('~' + x.id)) === g; }), i));
      } else if (it.kind === 'quantity') {
        estItemsBox.appendChild(buildQuantity(it, i));
      } else {
        estItemsBox.appendChild(buildToggle(it, i));
      }
    });
  }

  /* Rolling digits: the label is split into number runs (drawn left to right) and text runs (page direction). */
  function setRoll(box, str) {
    var sig = str.replace(/\d/g, '#');
    if (box._sig !== sig) {
      var had = box._sig != null;
      box._sig = sig;
      box.textContent = '';
      var re = /\d+(?:[.,]\d+)*/g;
      var last = 0;
      var m;
      while ((m = re.exec(str))) {
        if (m.index > last) { box.appendChild(el('span', 't', str.slice(last, m.index))); }
        var num = el('span', 'num');
        m[0].split('').forEach(function (ch) {
          if (/\d/.test(ch)) {
            var d = el('span', 'd');
            var col = el('span', 'd__c');
            for (var k = 0; k < 10; k++) { col.appendChild(el('i', null, String(k))); }
            d.appendChild(col);
            num.appendChild(d);
          } else { num.appendChild(el('span', 's', ch)); }
        });
        box.appendChild(num);
        last = m.index + m[0].length;
      }
      if (last < str.length) { box.appendChild(el('span', 't', str.slice(last))); }
      if (had && !reduce && box.animate) { box.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' }); }
    }
    var cols = qa('.d__c', box);
    var j = 0;
    str.split('').forEach(function (ch) { if (/\d/.test(ch)) { cols[j++].style.setProperty('--n', ch); } });
  }

  function amt(a) { return a.max == null ? SHELL.price(a.min, null, 'from') : SHELL.price(a.min, a.max, 'range'); }
  function pct(n) { return ' ' + n + '%'; }
  function lineRow(ul, label, value, cls) {
    var li = el('li', cls || '');
    li.appendChild(el('span', 'est__ln', label));
    li.appendChild(el('span', 'est__lv', value));
    ul.appendChild(li);
  }

  function renderResult(est) {
    var S = site();
    var pr = S.pricing || {};
    var res = est.result();
    q('#estOut').classList.toggle('is-empty', !!res.empty);
    var range = q('#estRange');
    range.hidden = !!res.empty;
    if (!res.empty) { setRoll(range, res.label); }
    var emptyEl = q('#estEmpty');
    emptyEl.hidden = !res.empty;
    emptyEl.textContent = res.empty ? res.label : '';
    q('#estSr').textContent = res.label;
    var ul = q('#estLines');
    ul.textContent = '';
    if (!res.empty) {
      res.lines.forEach(function (l) { lineRow(ul, l.title + (l.qty > 1 ? ' × ' + l.qty : ''), l.label); });
      if (res.discount || res.vat) {
        lineRow(ul, ui('estSubtotal'), amt(res.subtotal), 'is-sub');
      }
      if (res.discount) {
        lineRow(ul, (T(pr.discount && pr.discount.label) || ui('estDiscount')) + pct(res.discount.percent), '- ' + amt(res.discount.amount));
      }
      if (res.vat) {
        lineRow(ul, (T(pr.vat && pr.vat.label) || ui('estVat')) + pct(res.vat.percent), '+ ' + amt(res.vat.amount));
      }
    }
    ul.hidden = !!res.empty;
    q('#estActs').hidden = !!res.empty;
    var msg = res.empty ? '' : est.message();
    var subject = cu('msg.subject', 'estSubject');
    var email = String((S.profile || {}).email || '');
    q('#estWa').href = wa(msg);
    q('#estMail').href = 'mailto:' + email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(msg.replace(/\r?\n/g, '\r\n'));
  }

  function renderEstimator() {
    var S = site();
    var est = SHELL.estimator();
    var items = est.items();
    estBox.hidden = items.length === 0;
    if (!items.length) { estSig = ''; estItemsBox.textContent = ''; estSync = []; return; }
    var pr = S.pricing || {};
    q('#estTitle').textContent = T(pr.estimatorTitle) || ui('estTitle');
    q('#estHint').textContent = ui('estHint');
    q('#estLab').textContent = cu('est.result', 'estTotal');
    q('#estSendTxt').textContent = ui('estSend');
    q('#estWa').textContent = cu('est.sendWhatsapp', 'estWa');
    q('#estMail').textContent = cu('est.sendEmail', 'estMail');
    q('#estReset').textContent = cu('est.reset', 'estReset');
    var sig = OPT.lang + '|' + items.map(function (it) {
      return [it.id, it.kind, it.group, it.title, it.text, it.unit, it.priceLabel, it.qtyMin, it.qtyMax, it.step].join('~');
    }).join('|');
    if (sig !== estSig) { buildEstItems(items); estSig = sig; }
    var m = {};
    items.forEach(function (it) { m[it.id] = it; });
    estSync.forEach(function (f) { f(m); });
    renderResult(est);
  }
  q('#estSend').addEventListener('click', function () {
    var est = SHELL.estimator();
    var msg = est.message();
    SHELL.openContact({ subject: cu('msg.subject', 'estSubject'), message: msg, estimate: msg });
  });
  q('#estWa').addEventListener('click', function () { SHELL.track('cta_whatsapp', { from: 'estimator' }); });
  q('#estMail').addEventListener('click', function () { SHELL.track('cta_email', { from: 'estimator' }); });
  q('#estReset').addEventListener('click', function () { estTouch(); SHELL.estimator().reset(); renderEstimator(); });

  /* ---------- Contact ---------- */
  var mega = q('#mega');
  var chan = q('#chan');
  mega.addEventListener('click', function () { SHELL.track('cta_whatsapp', { from: 'contact' }); });
  q('#msgBtn').addEventListener('click', function () { SHELL.openContact(); });
  function renderContact(S) {
    var P0 = S.profile || {};
    mega.href = wa();
    mega.hidden = !String(P0.whatsapp || '');
    q('#megaText').textContent = P0.phone || '';
    q('#msgBtnTxt').textContent = cu('message.button', 'sendMessage');
    clear(chan);
    [
      { k: 'email', href: P0.email ? 'mailto:' + P0.email : '', v: P0.email, ext: false, track: 'cta_email' },
      { k: 'phone', href: P0.whatsapp ? 'tel:+' + String(P0.whatsapp).replace(/\D/g, '') : '', v: P0.phone, ext: false },
      { k: 'github', href: safeUrl(P0.github), v: String(P0.github || '').replace(/^https?:\/\//, ''), ext: true },
      { k: 'linkedin', href: safeUrl(P0.linkedin), v: String(P0.linkedin || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), ext: true }
    ].forEach(function (c) {
      if (!c.href || !c.v) { return; }
      var li = reveal(el('li', 'reveal'));
      var a = el('a');
      a.href = c.href;
      if (c.ext) { a.target = '_blank'; a.rel = 'noopener'; }
      if (c.track) { a.addEventListener('click', function () { SHELL.track(c.track, { from: 'contact' }); }); }
      a.appendChild(el('span', 'chan__k', ui(c.k)));
      var v = el('span', 'chan__v');
      var bdi = el('bdi', null, c.v);
      bdi.setAttribute('dir', 'ltr');
      v.appendChild(bdi);
      a.appendChild(v);
      li.appendChild(a);
      chan.appendChild(li);
    });
  }

  /* ---------- Observers: header state, active section, magnets ---------- */
  if (hasIO) {
    new IntersectionObserver(function (es) { hdr.classList.toggle('is-scrolled', !es[0].isIntersecting); }).observe(q('#sentinel'));
    new IntersectionObserver(function (es) {
      heroOn = es[0].isIntersecting;
      sky.classList.toggle('is-off', !heroOn);
    }).observe(hero);
    var secIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { setActive(e.target.id === 'top' ? '' : e.target.id); } });
    }, { rootMargin: '-40% 0px -55% 0px' });
    ['top'].concat(SEC_IDS).forEach(function (id) { secIO.observe(q('#' + id)); });
    var magIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        magnets.forEach(function (m) { if (m.el === e.target) { m.vis = e.isIntersecting; } });
      });
    });
    magnets.forEach(function (m) { magIO.observe(m.el); });
  } else {
    magnets.forEach(function (m) { m.vis = true; });
  }

  /* ---------- Render: now, on every language change and on OPT.refresh() ---------- */
  function relayout() {
    requestAnimationFrame(function () { glides.forEach(function (g) { g.refresh(); }); });
  }
  function render() {
    var S = site();
    bindStatic();
    var shown = shownSections(S);
    var ids = shown.map(function (s) { return s.id; });
    layoutSections(shown);
    renderNav(shown);
    renderHero(S, ids);
    renderAbout(S);
    renderSkills(S);
    renderProjects();
    if (sheet.open || sheetId) { renderSheet(); }
    renderLog(S);
    renderServices(S);
    renderEstimator();
    renderContact(S);
    firstPassDone = true;
    relayout();
  }
  OPT.on(render);
  SHELL.estimator().on(renderEstimator);
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(relayout);
    ro.observe(nav);
    ro.observe(tabs);
  }
  window.addEventListener('resize', relayout);
  if (doc.fonts && doc.fonts.ready) { doc.fonts.ready.then(relayout); }
})();
