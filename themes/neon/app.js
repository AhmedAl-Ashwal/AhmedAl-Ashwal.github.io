/* Neon Sign - behaviour. Classic script, no dependencies.
   Content comes from window.SITE (read on every render), strings from SHELL.ui, prices from SHELL.price. */
(function () {
  'use strict';
  var OPT = window.OPT, SHELL = window.SHELL;
  var NS = 'http://www.w3.org/2000/svg';
  var html = document.documentElement;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var flickerOn = !reduced;

  var SEC = ['about', 'skills', 'projects', 'log', 'services', 'contact'];

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function S() { return window.SITE || {}; }
  function t(o) { var v = OPT.t(o); return v == null || typeof v === 'object' ? '' : String(v); }
  function ui(k) { return SHELL.ui(k); }
  function get(path) { return path.split('.').reduce(function (o, k) { return o && o[k]; }, S()); }
  function visProjects() { return (Array.isArray(S().projects) ? S().projects : []).filter(function (p) { return p && p.visible !== false; }); }
  function priceList() { return (Array.isArray(S().services) ? S().services : []).filter(function (s) { return s && s.visible !== false && s.inPriceList; }); }
  function safeUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : ''; }
  function h(tag, props) {
    var e = document.createElement(tag), k, i, c;
    if (props) for (k in props) {
      if (k === 'class') e.className = props[k];
      else if (k === 'text') e.textContent = props[k];
      else e.setAttribute(k, props[k]);
    }
    for (i = 2; i < arguments.length; i++) { c = arguments[i]; if (c) e.append(c); }
    return e;
  }
  function svg(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag), k;
    for (k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  }
  function caps(el) { el.append(h('i', { class: 'cap', 'aria-hidden': 'true' }), h('i', { class: 'cap end', 'aria-hidden': 'true' })); }
  function icon(d) {
    var s = svg('svg', { viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': 'true' });
    svg('path', { d: d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round' }, s);
    return s;
  }
  /* Keep box's children in step with list: reuse nodes by key, create missing ones, drop stale ones. */
  function reconcile(box, list, key, make, update) {
    var old = box._m || Object.create(null), next = Object.create(null), i, k, n;
    for (i = 0; i < list.length; i++) {
      k = String(key(list[i], i));
      if (next[k]) k += '#' + i;
      n = old[k] || make(list[i], i);
      next[k] = n;
      update(n, list[i], i);
      if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
    }
    Object.keys(old).forEach(function (kk) { if (!next[kk]) old[kk].remove(); });
    box._m = next;
  }
  function wrapTube(el) {
    var a = h('span', { class: 't' }), b = h('span', { class: 'l', 'aria-hidden': 'true' });
    el.textContent = ''; el.append(a, b); el._tube = [a, b];
  }
  function setTube(el, s) { if (!el._tube) wrapTube(el); el._tube[0].textContent = s; el._tube[1].textContent = s; }
  function mkTube(s, cls) { var e = h('span', { class: 'tube ' + (cls || '') }); setTube(e, s); return e; }
  function strike(el) {
    if (!flickerOn) return;
    el.classList.remove('strike'); void el.offsetWidth; el.classList.add('strike');
    clearTimeout(el._st); el._st = setTimeout(function () { el.classList.remove('strike'); }, 950);
  }
  function once(els, cb, opt) {
    if (!('IntersectionObserver' in window)) { els.forEach(cb); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); cb(e.target); } });
    }, opt || { threshold: 0.2 });
    els.forEach(function (e) { io.observe(e); });
  }
  /* One shared observer per behaviour; call the returned function on every new node. */
  function watcher(cb, opt) {
    if (!('IntersectionObserver' in window)) return function (e) { cb(e); };
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); cb(e.target); } });
    }, opt || { threshold: 0.2 });
    return function (e) { io.observe(e); };
  }
  var watchRv = reduced ? function (e) { e.classList.add('in'); } : watcher(function (e) { e.classList.add('in'); }, { threshold: 0.12 });
  var painters = [];

  /* ---------- static text binding ---------- */
  $$('.tube[data-s],.tube[data-u]').forEach(wrapTube);
  $$('.rule').forEach(caps);
  function paintStatic() {
    $$('[data-s],[data-u]').forEach(function (el) {
      var v = el.dataset.s ? t(get(el.dataset.s)) : ui(el.dataset.u);
      if (el._tube) setTube(el, v); else el.textContent = v;
    });
    $$('[data-u-label]').forEach(function (el) { el.setAttribute('aria-label', ui(el.dataset.uLabel)); });
    var lb = $('#langBtn'); lb.textContent = ui('langBtn'); lb.setAttribute('aria-label', ui('langLabel'));
    lb.lang = OPT.lang === 'en' ? 'ar' : 'en';
    $('#brandRole').textContent = t((S().profile || {}).title) || ui('role');
    document.title = t((S().seo || {}).title) || ui('docTitle');
    $$('.about-txt p').forEach(function (p) { p.hidden = !p.textContent; });
  }
  painters.push(paintStatic);

  /* ---------- header and sections (order, visibility and nav come from SHELL.sections()) ---------- */
  var nav = $('#nav'), menuBtn = $('#menuBtn'), sections = $$('main section[id]'), links = [], curId = 'top', navSig = '';
  var est = null;
  function closeMenu(focus) { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); if (focus) menuBtn.focus(); }
  menuBtn.addEventListener('click', function () { menuBtn.setAttribute('aria-expanded', String(nav.classList.toggle('open'))); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) closeMenu(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('open')) closeMenu(true); });
  $('#langBtn').addEventListener('click', function () { OPT.toggle(); });
  function layout() {
    var s = S(), main = $('#main'), shown = {}, order = [$('#top')], estOn = !!est && est.count() > 0;
    var has = {
      about: true, contact: true,
      skills: Array.isArray(s.domains) && s.domains.length > 0,
      projects: visProjects().length > 0,
      log: (Array.isArray(s.log) && s.log.length > 0) || (Array.isArray(s.courses) && s.courses.length > 0) || (Array.isArray(s.languages) && s.languages.length > 0),
      services: priceList().length > 0 || estOn
    };
    var list = SHELL.sections().filter(function (x) { return SEC.indexOf(x.id) >= 0 && has[x.id]; });
    list.forEach(function (x) { shown[x.id] = true; order.push($('#' + x.id)); });
    SEC.forEach(function (id) { if (!shown[id]) order.push($('#' + id)); });
    order.forEach(function (el, i) { if (main.children[i] !== el) main.insertBefore(el, main.children[i] || null); });
    SEC.forEach(function (id) { $('#' + id).hidden = !shown[id]; });
    var sig = OPT.lang + '|' + list.map(function (x) { return x.id + ':' + t(x.label); }).join('|');
    if (sig !== navSig) {
      navSig = sig; nav.textContent = '';
      list.forEach(function (x) {
        var nv = h('span', { class: 'nv', 'aria-hidden': 'true' }); caps(nv);
        nav.append(h('a', { href: '#' + x.id }, h('span', { text: t(x.label) }), nv));
      });
      links = $$('a', nav);
      links.forEach(function (a) { a.classList.toggle('cur', a.getAttribute('href') === '#' + curId); });
    }
    var estOk = !!shown.services && estOn;
    $('#ctaEst').hidden = !estOk; $('#ctaProj').hidden = !shown.projects;
    $('#heroCta').hidden = !estOk && !shown.projects;
  }
  $('#ctaEst').addEventListener('click', function () { SHELL.track('cta_estimate'); });

  /* ---------- hero: the key word is one glass tube ---------- */
  var heroTimers = [], fitKey = null;
  function later(fn, ms) { heroTimers.push(setTimeout(fn, ms)); }
  function inkBox(word, family) {
    var ctx = document.createElement('canvas').getContext('2d');
    ctx.font = '700 170px ' + family; ctx.direction = 'ltr'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    var m = ctx.measureText(word);
    if (m.actualBoundingBoxAscent === undefined) return { l: 0, r: m.width, a: 130, d: 40 };
    return { l: -m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
  }
  function buildKey(word) {
    var wrap = $('#keywrap');
    wrap.textContent = ''; wrap.className = 'keywrap';
    var dim = svg('svg', { class: 'k-dim', 'aria-hidden': 'true', focusable: 'false', viewBox: '0 0 600 220' });
    var lit = svg('svg', { class: 'k-lit', 'aria-hidden': 'true', focusable: 'false', viewBox: '0 0 600 220' });
    var defs = svg('defs', {}, lit);
    [['kb1', 6], ['kb2', 16]].forEach(function (f) {
      var fe = svg('filter', { id: f[0], x: '-25%', y: '-70%', width: '150%', height: '240%' }, defs);
      svg('feGaussianBlur', { stdDeviation: f[1] }, fe);
    });
    var gt = svg('g', { id: 'kT' }, defs);
    var txt = svg('text', { class: 'kt', x: 0, y: 0 }, gt); txt.textContent = word;
    var wire = svg('path', { id: 'kW', d: 'M0 0' }, defs);
    [[ 'kb2', 22, 'kl0', 0.55 ], [ 'kb1', 10, 'kl1', 0.9 ], [ '', 4.5, 'kl2', 1 ], [ '', 2, 'kl3', 1 ]].forEach(function (L) {
      var g = svg('g', { fill: 'none', class: L[2], 'stroke-width': L[1], opacity: L[3] }, lit);
      if (L[0]) g.setAttribute('filter', 'url(#' + L[0] + ')');
      svg('use', { href: '#kT' }, g); svg('use', { href: '#kW' }, g);
    });
    var capL = [], capD = [];
    [0, 1].forEach(function () {
      capL.push([[12, 0.22], [8, 0.4], [5, 1]].map(function (c) { return svg('circle', { class: 'capl', r: c[0], opacity: c[1] }, lit); }));
      capD.push(svg('circle', { class: 'capd', r: 5 }, dim));
    });
    svg('use', { href: '#kT', class: 'tr' }, dim); svg('use', { href: '#kW', class: 'tw' }, dim);
    wrap.append(dim, lit);

    fitKey = function () {
      var ink = inkBox(word, getComputedStyle(txt).fontFamily);
      var pad = 44, wy = ink.d + 38, x0 = ink.l + 8, x1 = ink.r - 8, w = x1 - x0;
      var vb = [ink.l - pad, -ink.a - pad * 0.6, ink.r - ink.l + pad * 2, ink.a + wy + pad * 1.4];
      [dim, lit].forEach(function (s) { s.setAttribute('viewBox', vb.join(' ')); });
      wrap.style.setProperty('--kar', (vb[2] / vb[3]).toFixed(3));
      wire.setAttribute('d', 'M' + x0 + ' ' + wy + ' C' + (x0 + w * 0.22) + ' ' + (wy - 13) + ' ' + (x0 + w * 0.3) + ' ' + (wy + 13) + ' ' + (x0 + w * 0.5) + ' ' + wy +
        ' C' + (x0 + w * 0.7) + ' ' + (wy - 13) + ' ' + (x0 + w * 0.78) + ' ' + (wy + 13) + ' ' + x1 + ' ' + wy);
      dim.style.setProperty('--wl', Math.ceil(wire.getTotalLength()) + 4);
      [x0, x1].forEach(function (cx, i) {
        capL[i].forEach(function (c) { c.setAttribute('cx', cx); c.setAttribute('cy', wy); });
        capD[i].setAttribute('cx', cx); capD[i].setAttribute('cy', wy);
      });
    };
    fitKey();
  }
  function buildHero(instant) {
    var title = t((S().hero || {}).title).trim(), words = title ? title.split(/\s+/) : [];
    $('#h1sr').textContent = title;
    $('.hero-vis').hidden = !words.length;
    var hw = $('#heroWords'); hw.textContent = '';
    if (!words.length) { fitKey = null; return; }
    words.slice(1).forEach(function (w) { hw.append(mkTube(w)); });
    buildKey(words[0]);
    playHero(instant);
  }
  function playHero(instant) {
    heroTimers.forEach(clearTimeout); heroTimers = [];
    var wrap = $('#keywrap'), ws = $$('#heroWords .tube');
    wrap.classList.remove('tracing', 'lit', 'fresh', 'settled'); ws.forEach(function (w) { w.classList.remove('on'); });
    if (instant || !flickerOn) {
      wrap.classList.add('lit'); ws.forEach(function (w) { w.classList.add('on'); });
      later(function () { wrap.classList.add('settled'); }, 100);
      return;
    }
    void wrap.offsetWidth;
    wrap.classList.add('tracing');
    later(function () { wrap.classList.add('lit', 'fresh'); }, 1750);
    later(function () { wrap.classList.remove('fresh'); wrap.classList.add('settled'); }, 3200);
    ws.forEach(function (w, i) {
      later(function () { w.classList.add('on', 'ign'); }, 2650 + i * 330);
      later(function () { w.classList.remove('ign'); }, 2650 + i * 330 + 1100);
    });
  }
  var heroFirst = true;
  painters.push(function () { buildHero(!heroFirst); heroFirst = false; });
  if (document.fonts && document.fonts.load) {
    Promise.all([document.fonts.load('700 170px Quicksand'), document.fonts.load('700 170px "Reem Kufi"', 'أنظمة')])
      .then(function () { if (fitKey) fitKey(); }, function () { /* offline: fallback fonts stay */ });
    document.fonts.ready.then(function () { if (fitKey) fitKey(); });
  }

  /* flicker toggle */
  var flickBtn = $('#flickBtn');
  function applyFlicker(replay) {
    html.dataset.flicker = flickerOn ? 'on' : 'off';
    flickBtn.setAttribute('aria-pressed', String(flickerOn));
    $('#flickState').textContent = reduced ? ui('off') : ui(flickerOn ? 'on' : 'off');
    if (replay) playHero(!flickerOn);
  }
  if (reduced) { flickBtn.setAttribute('aria-disabled', 'true'); }
  flickBtn.addEventListener('click', function () {
    if (reduced) return;
    flickerOn = !flickerOn; applyFlicker(true); scheduleStutter();
  });
  painters.push(function () {
    applyFlicker(false);
    flickBtn.title = reduced ? ui('flickerRM') : '';
  });
  html.dataset.flicker = flickerOn ? 'on' : 'off';

  /* ---------- digit tiles: any price label becomes CSS 3D flip digits ---------- */
  function flip(e, ch, delay, final) {
    if (reduced || !e.animate) { e.textContent = ch; return; }
    var a = e.animate([{ transform: 'perspective(260px) rotateX(0deg)' }, { transform: 'perspective(260px) rotateX(-88deg)' }],
      { duration: 150, delay: delay || 0, easing: 'ease-in', fill: 'forwards' });
    a.onfinish = function () {
      e.textContent = final ? e.dataset.c : ch;
      e.animate([{ transform: 'perspective(260px) rotateX(88deg)' }, { transform: 'perspective(260px) rotateX(0deg)' }], { duration: 180, easing: 'ease-out' });
      a.cancel();
    };
  }
  function tokens(str) {
    var out = [], re = /\d[\d,.]*\d|\d/g, last = 0, m, x;
    str = String(str == null ? '' : str);
    while ((m = re.exec(str))) {
      x = str.slice(last, m.index).trim(); if (x) out.push({ n: false, s: x });
      out.push({ n: true, s: m[0] }); last = re.lastIndex;
    }
    x = str.slice(last).trim(); if (x) out.push({ n: false, s: x });
    return out;
  }
  /* Digit runs become flip tiles, words stay plain text runs (Arabic letters never get split). Same shape: flip in place. */
  function paintLabel(host, str) {
    var tk = tokens(str);
    var sig = tk.map(function (k) { return k.n ? 'n' + k.s.replace(/\d/g, '0') : 'x' + k.s; }).join('|');
    if (host._sig === sig) {
      tk.forEach(function (k, i) {
        if (!k.n) return;
        var kids = host.children[i].children;
        k.s.split('').forEach(function (ch, j) {
          if (kids[j].dataset.c !== ch) { kids[j].dataset.c = ch; flip(kids[j], ch, j * 45, true); }
        });
      });
      return;
    }
    host._sig = sig; host.textContent = '';
    tk.forEach(function (k) {
      if (!k.n) { host.append(h('span', { class: k.s === '-' ? 'sep' : 'pl', text: k.s })); return; }
      var num = h('span', { class: 'num' });
      k.s.split('').forEach(function (ch) {
        var e = h('span', { class: /\d/.test(ch) ? 'fd' : 'fs', text: ch }); e.dataset.c = ch; num.append(e);
      });
      host.append(num);
    });
  }
  function roll(root) {
    if (reduced) return;
    $$('.fd', root).forEach(function (e, i) {
      flip(e, String(Math.floor(Math.random() * 10)), i * 40);
      setTimeout(function () { flip(e, e.dataset.c, 0, true); }, 420 + i * 40);
    });
  }

  /* ---------- about: facts ---------- */
  var factsEl = $('#facts'), watchFact = watcher(function (e) { e.classList.add('on'); }, { threshold: 0.5 });
  painters.push(function () {
    var P = S().profile || {}, list = [['years', P.years], ['erp', P.erpApps]].filter(function (f) { return f[1] != null && f[1] !== ''; });
    reconcile(factsEl, list, function (f) { return f[0]; },
      function () {
        var n = mkTube(''), l = h('span', { class: 'fact-l' }), el = h('div', { class: 'fact lit-box rv' }, n, l);
        el._n = n; el._l = l; watchRv(el); watchFact(el); return el;
      },
      function (el, f) { setTube(el._n, String(f[1])); el._l.textContent = ui(f[0]); });
    factsEl.hidden = !list.length;
  });

  /* ---------- skills: one switchable tube per domain ---------- */
  var lit = {}, litInit = false, tubesEl = $('#tubes'), roUl = $('#readout'), roEmpty = $('#roEmpty');
  function domains() { return Array.isArray(S().domains) ? S().domains : []; }
  function anyLit() { return domains().some(function (d) { return lit[d.id]; }); }
  function setSkill(id, on, anim) {
    var b = tubesEl._m && tubesEl._m[id];
    if (!b) return;
    lit[id] = on; b.setAttribute('aria-pressed', String(on)); b._li.hidden = !on;
    if (on && anim) strike(b);
    roEmpty.hidden = anyLit();
  }
  painters.push(function () {
    var ds = domains(), skills = Array.isArray(S().skills) ? S().skills : [];
    if (!litInit && ds.length) {
      var pre = ds.filter(function (d) { return d.id === 'erp' || d.id === 'web'; });
      (pre.length ? pre : ds.slice(0, 2)).forEach(function (d) { lit[d.id] = true; });
      litInit = true;
    }
    reconcile(tubesEl, ds, function (d) { return d.id; },
      function (d) {
        var b = h('button', { class: 'tube-btn lit-box', type: 'button' }), lab = h('span');
        caps(b); b.prepend(lab);
        var li = h('li'), h3 = h('h3'), p = h('p'), ul = h('ul', { class: 'sk' });
        li.append(h3, p, ul);
        b._lab = lab; b._li = li; b._h3 = h3; b._p = p; b._ul = ul;
        b.addEventListener('click', function () { setSkill(d.id, !lit[d.id], true); });
        return b;
      },
      function (b, d) {
        b._lab.textContent = t(d.label); b._h3.textContent = t(d.label); b._p.textContent = t(d.summary);
        b.setAttribute('aria-pressed', String(!!lit[d.id])); b._li.hidden = !lit[d.id];
        b._ul.textContent = '';
        skills.forEach(function (sk) { if (sk && sk.domain === d.id) b._ul.append(h('li', { text: SHELL.skillName(sk.id) })); });
        b._ul.hidden = !b._ul.children.length;
      });
    reconcile(roUl, ds, function (d) { return d.id; }, function (d) { return tubesEl._m[d.id]._li; }, function () {});
    roEmpty.hidden = anyLit();
  });
  $('#allOn').addEventListener('click', function () { domains().forEach(function (d, i) { setTimeout(function () { setSkill(d.id, true, true); }, reduced ? 0 : i * 70); }); });
  $('#allOff').addEventListener('click', function () { domains().forEach(function (d) { setSkill(d.id, false); }); });

  /* ---------- projects ---------- */
  var grid = $('#projGrid'), dlg = $('#dlg'), current = null;
  var watchProj = watcher(function (e) { setTimeout(function () { e.classList.add('on'); strike(e); }, reduced ? 0 : (e._idx % 4) * 120); }, { threshold: 0.3 });
  function yearsText(y) { y = String(y == null ? '' : y); return /-\s*$/.test(y) ? y.replace(/\s*-\s*$/, ' - ' + ui('present')) : y; }
  function makeProj() {
    var code = h('span'), yr = h('span'), name = h('span', { class: 'proj-name' }), sector = h('span', { class: 'proj-sector' });
    var sum = h('span', { class: 'proj-sum' }), hl = h('span', { class: 'hl' }), moreT = h('span');
    var more = h('span', { class: 'proj-more' }, moreT, icon('M5 12h14M13 6l6 6-6 6'));
    var btn = h('button', { class: 'proj lit-box', type: 'button', 'aria-haspopup': 'dialog' },
      h('span', { class: 'proj-in' },
        h('span', { class: 'proj-head' }, h('span', { class: 'proj-top' }, code, yr), name),
        h('span', { class: 'proj-body' }, sector, h('span', { class: 'proj-detail' }, sum, hl), more)));
    btn._n = { code: code, yr: yr, name: name, sector: sector, sum: sum, hl: hl, moreT: moreT };
    btn.addEventListener('click', function () { openProject(btn._p, btn); });
    watchProj(btn);
    return btn;
  }
  function updProj(btn, p, i) {
    var n = btn._n;
    btn._p = p; btn._idx = i;
    n.code.textContent = p.code || ''; n.yr.textContent = yearsText(p.years);
    n.name.textContent = t(p.name); n.sector.textContent = t(p.sector); n.sum.textContent = t(p.summary);
    n.moreT.textContent = ui('openDetail');
    n.hl.textContent = '';
    (Array.isArray(p.highlights) ? p.highlights : []).forEach(function (x) { n.hl.append(h('span', { class: 'hl-i' }, h('b', { text: String(x.value) }), h('span', { text: t(x.label) }))); });
  }
  painters.push(function () {
    var ps = visProjects();
    reconcile(grid, ps, function (p, i) { return p.id != null ? p.id : 'i' + i; }, makeProj, updProj);
    if (dlg.open && current != null) {
      var cur = ps.filter(function (p) { return p.id === current; })[0];
      if (cur) renderDialog(cur); else dlg.close();
    }
  });
  function renderDialog(p) {
    var body = $('#dlgBody'), name = mkTube(t(p.name), 'on ign pd-name'), hls = Array.isArray(p.highlights) ? p.highlights : [], stack = Array.isArray(p.stack) ? p.stack : [];
    name.id = 'dlgName'; name.setAttribute('role', 'heading'); name.setAttribute('aria-level', '2');
    body.textContent = '';
    body.append(h('div', { class: 'pd-top' }, h('span', { text: p.code || '' }), h('span', { text: yearsText(p.years) })), name,
      h('div', { class: 'pd-meta' },
        h('span', {}, h('b', { text: ui('role2') + ': ' }), document.createTextNode(t(p.role))),
        h('span', {}, h('b', { text: ui('sector') + ': ' }), document.createTextNode(t(p.sector)))),
      h('p', { class: 'pd-sum', text: t(p.summary) }));
    if (hls.length) {
      var hl = h('div', { class: 'pd-hl' });
      hls.forEach(function (x) { hl.append(h('div', {}, mkTube(String(x.value), 'on ign'), h('span', { text: t(x.label) }))); });
      body.append(hl);
    }
    var det = h('div', { class: 'pd-detail' });
    det.append(SHELL.projectDetail(p));
    if (det.childNodes.length) body.append(det);
    if (stack.length) {
      var chips = h('ul', { class: 'chips' });
      stack.forEach(function (id) { chips.append(h('li', { text: SHELL.skillName(id) })); });
      body.append(h('h3', { class: 'pd-h', text: ui('stack') }), chips);
    }
  }
  function openProject(p, opener) {
    current = p.id; renderDialog(p); dlg._opener = opener;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    $('#dlgX').focus({ preventScroll: true });
    SHELL.track('project_open', { id: p.id });
  }
  $('#dlgX').addEventListener('click', function () { dlg.close(); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', function () { current = null; if (dlg._opener && document.contains(dlg._opener)) dlg._opener.focus({ preventScroll: true }); });

  /* ---------- log: lit vertical tube with dated stops, then courses and languages ---------- */
  var logEl = $('#logList'), watchStop = watcher(function (e) { e.classList.add('on'); }, { threshold: 0.7 });
  function fmtDate(s) {
    s = String(s == null ? '' : s);
    var p = s.split('-'), d;
    if (p.length < 2 || isNaN(+p[0]) || isNaN(+p[1])) return s;
    d = new Date(+p[0], +p[1] - 1, 1);
    if (isNaN(d.getTime())) return s;
    return new Intl.DateTimeFormat(OPT.lang === 'ar' ? 'ar-u-nu-latn' : 'en', { month: 'short', year: 'numeric' }).format(d);
  }
  function pointsOf(pt) {
    if (!pt || typeof pt !== 'object') return [];
    var a = Array.isArray(pt[OPT.lang]) && pt[OPT.lang].length ? pt[OPT.lang] : pt.en;
    return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x; }) : [];
  }
  function fillPills(ul, list, box) {
    var arr = Array.isArray(list) ? list : [];
    ul.textContent = '';
    arr.forEach(function (x) { if (t(x)) ul.append(h('li', { text: t(x) })); });
    box.hidden = !ul.children.length;
  }
  painters.push(function () {
    var items = Array.isArray(S().log) ? S().log : [];
    reconcile(logEl, items, function (e, i) { return 'i' + i; },
      function () {
        var d = h('div', { class: 'stop-d' }), ti = h('div', { class: 'stop-t' }), o = h('div', { class: 'stop-o' }), pts = h('ul', { class: 'stop-pts' });
        var li = h('li', { class: 'stop' }, h('i', { class: 'stop-n', 'aria-hidden': 'true' }), h('i', { class: 'seg', 'aria-hidden': 'true' }), d, ti, o, pts);
        li._n = { d: d, t: ti, o: o, pts: pts }; watchStop(li); return li;
      },
      function (li, e) {
        var n = li._n;
        n.d.textContent = fmtDate(e.from) + ' - ' + (e.to ? fmtDate(e.to) : ui('present'));
        n.t.textContent = t(e.title); n.o.textContent = t(e.org);
        n.pts.textContent = '';
        pointsOf(e.points).forEach(function (x) { n.pts.append(h('li', { text: x })); });
        n.pts.hidden = !n.pts.children.length;
      });
    logEl.hidden = !items.length;
    $('#lxCoursesH').textContent = ui('courses'); $('#lxLangsH').textContent = ui('languages');
    fillPills($('#coursesList'), S().courses, $('#lxCourses')); fillPills($('#langsList'), S().languages, $('#lxLangs'));
    $('#logExtra').hidden = $('#lxCourses').hidden && $('#lxLangs').hidden;
  });

  /* ---------- services: price board (flip digits) ---------- */
  var rowsEl = $('#rows'), watchRow = watcher(roll, { threshold: 0.6 });
  function makeRow() {
    var code = h('div', { class: 'row-code' }), badge = h('span', { class: 'badge' }), title = h('h3', { class: 'row-title' });
    var text = h('p', { class: 'row-text' }), inc = h('ul', { class: 'inc' });
    var lab = h('span', { class: 'price-lab', 'aria-hidden': 'true' }), unit = h('span', { class: 'pl', 'aria-hidden': 'true' }), sr = h('span', { class: 'sr' });
    var row = h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('div', { class: 'row-meta' }, code, badge), title, text, inc), h('div', { class: 'price' }, lab, unit, sr));
    row._n = { code: code, badge: badge, title: title, text: text, inc: inc, lab: lab, unit: unit, sr: sr };
    watchRow(row);
    return row;
  }
  function updRow(row, s) {
    var n = row._n, p = s.price || {}, label = SHELL.price(p.min, p.max, p.mode), u = t(s.unit), b = t(s.badge);
    n.code.textContent = s.code || '';
    n.badge.textContent = b; n.badge.hidden = !b;
    n.title.textContent = t(s.title); n.text.textContent = t(s.text);
    n.inc.textContent = ''; n.inc.setAttribute('aria-label', ui('includes'));
    (Array.isArray(s.includes) ? s.includes : []).forEach(function (x) { if (t(x)) n.inc.append(h('li', { text: t(x) })); });
    n.inc.hidden = !n.inc.children.length;
    paintLabel(n.lab, label);
    n.unit.textContent = u;
    n.sr.textContent = label + (u ? ' ' + u : '');
  }
  painters.push(function () {
    var list = priceList(), p = S().pricing || {}, prof = S().profile || {}, note = [t(p.notes), t(p.validity)].filter(Boolean).join(' ');
    reconcile(rowsEl, list, function (s, i) { return s.id != null ? s.id : 'i' + i; }, makeRow, updRow);
    $('.price-board').hidden = !list.length;
    $('#priceNote').textContent = note; $('#priceNote').hidden = !note;
    var g = $('#guideLink'), ok = typeof prof.guidePdf === 'string' && /^(\/(?!\/)|https?:\/\/)/.test(prof.guidePdf);
    g.hidden = !ok; $('.guide').hidden = !ok;
    if (ok) { g.href = prof.guidePdf; g.textContent = ui('guide'); }
  });

  /* ---------- estimator (all logic in est.js, driven by SHELL.estimator()) ---------- */
  est = window.NeonEst.create({ h: h, $: $, t: t, ui: ui, S: S, icon: icon, paintLabel: paintLabel });
  painters.push(function () { est.render(true); });

  /* ---------- contact ---------- */
  var alt = $('#altLinks');
  function setHref(a, href) { if (href) a.setAttribute('href', href); else a.removeAttribute('href'); a.hidden = !href; }
  $('#cWa').addEventListener('click', function () { SHELL.track('cta_whatsapp'); });
  $('#cMail').addEventListener('click', function () { SHELL.track('cta_email'); });
  $('#cMsg').addEventListener('click', function () { SHELL.openContact(); });
  painters.push(function () {
    var P = S().profile || {}, st = S().status || {}, on = st.on !== false && !!t(st.available);
    var wa = String(P.whatsapp || '').replace(/\D/g, ''), mail = /^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(String(P.email || '')) ? P.email : '';
    var msgLabel = t((S().ui || {})['message.button']) || ui('sendMsg');
    setHref($('#cWa'), wa ? 'https://wa.me/' + wa : ''); $('#cWaSub').textContent = P.phone || '';
    setHref($('#cMail'), mail ? 'mailto:' + mail : ''); $('#cMailSub').textContent = mail;
    setTube($('#cMsg .sb-t'), msgLabel);
    setTube($('.open-word'), ui(st.on === false ? 'helloWord' : 'openWord'));
    $('#openStatus').hidden = !on;
    var links = [['github', safeUrl(P.github)], ['linkedin', safeUrl(P.linkedin)], ['phone', P.phone ? 'tel:' + String(P.phone).replace(/[^\d+]/g, '') : '']]
      .filter(function (a) { return a[1]; });
    reconcile(alt, links, function (a) { return a[0]; },
      function (a) {
        var link = h('a', { class: 'btn btn-sec' }), li = h('li', {}, link);
        if (a[0] !== 'phone') { link.target = '_blank'; link.rel = 'noopener'; }
        li._a = link; return li;
      },
      function (li, a) {
        var link = li._a;
        link.href = a[1];
        link.textContent = a[0] === 'phone' ? ui('phone') + ': ' : ui(a[0]);
        if (a[0] === 'phone') link.append(h('span', { dir: 'ltr', text: P.phone }));
      });
    alt.hidden = !links.length;
    $('#footL').textContent = '© ' + new Date().getFullYear() + ' ' + t(P.name);
    var site = safeUrl(P.site), fs = $('#footSite');
    fs.hidden = !site;
    if (site) { fs.href = site; fs.textContent = site.replace(/^https?:\/\//i, '').replace(/\/$/, ''); }
  });

  /* ---------- scroll-driven states (IntersectionObserver only) ---------- */
  $$('.rv').forEach(watchRv);
  once([$('#openSign')], function (e) { e.classList.add('on'); }, { threshold: 0.3 });

  function setActive(id) {
    curId = id;
    sections.forEach(function (s) { s.classList.toggle('is-active', s.id === id); });
    links.forEach(function (a) { a.classList.toggle('cur', a.getAttribute('href') === '#' + id); });
  }
  if ('IntersectionObserver' in window) {
    var sio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) setActive(e.target.id); });
    }, { rootMargin: '-40% 0px -55% 0px' });
    sections.forEach(function (s) { sio.observe(s); });
  } else { sections.forEach(function (s) { s.classList.add('is-active'); }); }

  /* ---------- tube stutter: now and then a lit sign hiccups ---------- */
  var seen = [], stT = 0;
  var stutTargets = [$('#keywrap'), $('#heroWords'), $('#openSign')];
  if ('IntersectionObserver' in window) {
    var vio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { var i = seen.indexOf(e.target); if (e.isIntersecting && i < 0) seen.push(e.target); if (!e.isIntersecting && i >= 0) seen.splice(i, 1); });
    });
    stutTargets.forEach(function (e) { vio.observe(e); });
  }
  function scheduleStutter() {
    clearTimeout(stT);
    if (!flickerOn) return;
    stT = setTimeout(function () {
      if (flickerOn && !document.hidden) {
        var visible = seen.filter(function (e) { return e.id === 'openSign' ? e.classList.contains('on') : true; });
        if (visible.length) {
          var el = visible[Math.floor(Math.random() * visible.length)];
          el.classList.remove('stut'); void el.offsetWidth; el.classList.add('stut');
          setTimeout(function () { el.classList.remove('stut'); }, 700);
        }
      }
      scheduleStutter();
    }, 4500 + Math.random() * 6500);
  }

  /* ---------- wall light follows the pointer (pointer devices) ---------- */
  var wl = $('#wallLight');
  if (!reduced && window.matchMedia('(hover:hover) and (pointer:fine)').matches) {
    var raf = 0, mx = 0, my = 0;
    window.addEventListener('pointermove', function (e) {
      mx = e.clientX; my = e.clientY;
      if (!raf) raf = requestAnimationFrame(function () { raf = 0; wl.style.setProperty('--mx', mx + 'px'); wl.style.setProperty('--my', my + 'px'); });
    }, { passive: true });
  }

  /* ---------- go ---------- */
  painters.push(layout);
  OPT.on(function () {
    painters.forEach(function (fn) {
      try { fn(); } catch (err) { if (window.console) console.error(err); }
    });
  });
  scheduleStutter();
  setActive('top');
})();
