/*
 * Security Print ("guilloche") theme. Classic script, no dependencies.
 * Every string, list and number comes from window.SITE / SHELL; render() rebuilds the dynamic regions and is
 * idempotent. The WebGL hero, the frame loop, the observers and all window listeners are created exactly once.
 */
(function () {
  'use strict';
  var OPT = window.OPT, SHELL = window.SHELL, doc = document;
  var S = window.SITE || {};
  var TAU = Math.PI * 2;
  var NS = 'http://www.w3.org/2000/svg';
  var mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  var mqFine = matchMedia('(hover: hover) and (pointer: fine)');

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || doc).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); }
  function el(tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function sv(tag, attrs, parent) {
    var e = doc.createElementNS(NS, tag);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function reduce() { return mqReduce.matches; }
  function T(o) { var v = OPT.t(o); return v == null ? '' : String(v); }
  function get(o, path) { return path.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pad(n, l) { n = String(n); while (n.length < (l || 2)) n = '0' + n; return n; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? '' : String(v); }
  function setVar(e, k, v) {
    var c = e.__v || (e.__v = {});
    if (c[k] !== v) { c[k] = v; e.style.setProperty(k, v); }
  }
  function ui(k) { return SHELL.ui(k); }
  /* common string from SITE.ui (owner editable), else this theme's own default */
  function cm(key, themeKey) { var v = S.ui && S.ui[key] ? T(S.ui[key]) : ''; return v || ui(themeKey); }
  function httpUrl(u) { u = str(u).trim(); return /^https?:\/\//i.test(u) ? u : ''; }
  function localUrl(u) { u = str(u).trim(); return /^(\/(?!\/)|https?:\/\/)/i.test(u) ? u : ''; }
  function digits(u) { return str(u).replace(/\D/g, ''); }
  function lastSeg(url) { return str(url).replace(/\/+$/, '').split('/').pop(); }
  function listT(o) {
    if (!o || typeof o !== 'object') return [];
    var a = arr(o[OPT.lang]);
    return a.length ? a : arr(o.en);
  }

  /* ---------- palette: the theme tokens as numbers, for WebGL, canvas and generated SVG ---------- */
  var DEFAULT_PAL = { '--ink': '#060B18', '--cobalt': '#2F5FD0', '--blue': '#6E95F0', '--ice': '#CFE0FF' };
  var PAL = {}, HEXP = {};
  function hexRgb(s) {
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(str(s).trim());
    if (!m) return null;
    var h = m[1];
    if (h.length === 3) h = h.replace(/./g, function (c) { return c + c; });
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function readPalette() {
    var cs = getComputedStyle(doc.documentElement);
    Object.keys(DEFAULT_PAL).forEach(function (k) {
      var c = hexRgb(cs.getPropertyValue(k)) || hexRgb(DEFAULT_PAL[k]);
      PAL[k] = c;
      HEXP[k] = '#' + c.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join('');
    });
  }
  function rgba(k, a) { var c = PAL[k]; return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  /* ---------- text binding ---------- */
  function applyStatic() {
    $$('[data-site]').forEach(function (e) { e.textContent = T(get(S, e.dataset.site)); });
    $$('[data-ui]').forEach(function (e) {
      var k = e.dataset.ui;
      if (k === 'lamp.hint' && !mqFine.matches) k = 'lamp.hintTouch';
      e.textContent = ui(k);
    });
    $$('[data-aria-ui]').forEach(function (e) { e.setAttribute('aria-label', ui(e.dataset.ariaUi)); });
    $$('[data-aria-site]').forEach(function (e) { e.setAttribute('aria-label', T(get(S, e.dataset.ariaSite))); });
  }

  /* ---------- guilloche geometry (hypotrochoid / epitrochoid families) ---------- */
  /* z(t) = A e^{it} + B e^{ikt}: k < 0 hypotrochoid-like, k > 1 epitrochoid-like. */
  var FAM = [[.56, .40, -7], [.5, .46, 5], [.62, .34, -4], [.52, .44, 8], [.6, .38, -9], [.5, .48, 3], [.64, .32, -6], [.54, .42, 7]];
  function rosetteD(f, steps, sc) {
    var d = '';
    for (var i = 0; i <= steps; i++) {
      var t = i / steps * TAU;
      var x = sc * (f[0] * Math.cos(t) + f[1] * Math.cos(f[2] * t));
      var y = sc * (f[0] * Math.sin(t) + f[1] * Math.sin(f[2] * t));
      d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    return d + 'Z';
  }
  function copyAngle(f, j, n) { return j * (360 / Math.abs(f[2] - 1)) / n; }
  var uid = 0;

  /* ---------- braid separators (built once, the bands are static) ---------- */
  function buildBraid() {
    var host = $('#braid');
    var P = 240, N = 11, mid = 22;
    for (var set = 0; set < 2; set++) {
      for (var k = 0; k < N; k++) {
        var ph = k / N * TAU + (set ? 1.2 : 0), d = '';
        for (var x = -240; x <= 1440; x += 12) {
          var y = mid + (set ? 9 : 17) * Math.sin(TAU * x / P * (set ? -1 : 1) + ph);
          d += (d ? 'L' : 'M') + x + ' ' + y.toFixed(1);
        }
        sv('path', { d: d, 'class': set ? 'bw2' : 'bw1', fill: 'none', 'stroke-width': set ? .6 : .85, 'vector-effect': 'non-scaling-stroke' }, host);
      }
    }
    $$('.band').forEach(function (b) {
      var s = sv('svg', { viewBox: '0 0 1200 44', preserveAspectRatio: 'none', focusable: 'false' }, b);
      sv('use', { href: '#braid' }, s);
    });
  }

  /* ---------- microtext ornament ---------- */
  function microStr(n) {
    var nm = T((S.profile || {}).name);
    if (OPT.lang === 'en') nm = nm.toUpperCase();
    var unit = nm + '  -  ', s = '';
    for (var i = 0; i < n; i++) s += unit;
    return s;
  }
  function fillMicro() {
    var s = microStr(26);
    $$('.micro').forEach(function (m) { m.textContent = s; });
    var f = $('#footMicro'); if (f) f.textContent = microStr(40);
  }
  function xmlEsc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&apos;').replace(/"/g, '&quot;'); }
  /* the UV reveal pattern on every document panel carries the real name; CSS reads it from --uv-pattern */
  function applyPattern() {
    var en = OPT.lang !== 'ar';
    var nm = T((S.profile || {}).name);
    if (en) nm = nm.toUpperCase();
    var unit = nm.slice(0, 36) + ' - ' + ui('micro.role') + ' - ' + ui('serial') + ' - ', line = '';
    while (line.length < 64) line += unit;
    line = xmlEsc(line.slice(0, 64));
    var attr = en ? " textLength='340' lengthAdjust='spacing'" : '';
    function t(x, y) { return "<text x='" + x + "' y='" + y + "'" + attr + '>' + line + '</text>'; }
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' width='340' height='24'><g font-family='monospace' font-size='6.5' fill='" + HEXP['--ice'] + "'" + (en ? " letter-spacing='1.5'" : '') + '>' + t(0, 9) + t(-170, 21) + t(170, 21) + '</g></svg>';
    doc.documentElement.style.setProperty('--uv-pattern', 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '")');
  }

  /* ---------- observers: reveal, panels near the viewport, counters, nav state ---------- */
  var rio = null, dio = null, cio = null, bio = null, nio = null, sio = null;
  var visDocs = new Set();
  var heroVisible = true;
  var curNav = '';
  function reveal(root) {
    var list = $$('.rv', root);
    if (root.classList && root.classList.contains('rv')) list.push(root);
    list.forEach(function (e) {
      var sec = e.closest('.sec');
      if (!rio || (sec && sec.dataset.seen)) e.classList.add('in'); else rio.observe(e);
    });
  }
  function trackDocs(root) {
    if (!dio) return;
    $$('.doc', root).forEach(function (d) { dio.observe(d); });
  }
  function clearBox(box) {
    $$('.doc', box).forEach(function (d) { if (dio) dio.unobserve(d); visDocs.delete(d); });
    $$('.rv', box).forEach(function (e) { if (rio) rio.unobserve(e); });
    while (box.firstChild) box.removeChild(box.firstChild);
  }
  function markNav() {
    $$('.nav a').forEach(function (a) {
      if (a.getAttribute('href') === '#' + curNav) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
  }
  function setupObservers() {
    if (!('IntersectionObserver' in window)) { $$('.rv').forEach(function (e) { e.classList.add('in'); }); return; }
    rio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } });
    }, { threshold: .1, rootMargin: '0px 0px -6% 0px' });
    dio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) visDocs.add(e.target); else visDocs.delete(e.target); });
      kick();
    }, { rootMargin: '120px' });
    cio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        cio.unobserve(e.target); e.target.dataset.counted = '1'; countUp(e.target);
      });
    }, { threshold: .6 });
    bio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { e.target.classList.toggle('off', !e.isIntersecting); });
    });
    sio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) e.target.dataset.seen = '1'; });
    });
    nio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        curNav = e.target.id; markNav();
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    reveal($('#main'));
    trackDocs(doc);
    $$('#factYears,#factApps').forEach(function (e) { cio.observe(e); });
    $$('.band').forEach(function (b) { bio.observe(b); });
    Object.keys(SEC).forEach(function (id) { sio.observe(SEC[id].el); nio.observe(SEC[id].el); });
  }
  function countUp(e) {
    var n = +e.dataset.count;
    if (!isFinite(n) || reduce()) return;
    var suf = e.dataset.suffix || '', t0 = performance.now(), dur = 1300;
    (function step(now) {
      var p = clamp((now - t0) / dur, 0, 1), v = 1 - Math.pow(1 - p, 3);
      if (+e.dataset.count !== n) return; /* content changed meanwhile: setFact already wrote the final text */
      e.textContent = Math.round(n * v) + (p >= 1 ? suf : '');
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }
  function setFact(id, value) {
    var node = $('#' + id), box = node.closest('.fact'), v = str(value).trim();
    box.hidden = !v;
    if (!v) return;
    var m = /^(\d+)(\D*)$/.exec(v);
    if (m) { node.dataset.count = m[1]; node.dataset.suffix = m[2]; } else { delete node.dataset.count; delete node.dataset.suffix; }
    node.textContent = v;
  }

  /* ---------- sections: order and visibility come from SHELL.sections() ---------- */
  var ORDER = ['about', 'skills', 'projects', 'log', 'services', 'contact'];
  var SEC = {};
  function initSections() {
    ORDER.forEach(function (id) {
      var e = doc.getElementById(id);
      SEC[id] = { el: e, band: $('.band[data-for="' + id + '"]'), eyebrow: $('.eyebrow', e) };
    });
  }
  function applySections(avail) {
    var main = $('#main');
    var vis = SHELL.sections().filter(function (x) { return SEC[x.id] && avail[x.id]; });
    var shown = {}, want = [], rest = [];
    vis.forEach(function (x, i) {
      shown[x.id] = true; want.push(SEC[x.id].band, SEC[x.id].el);
      SEC[x.id].eyebrow.textContent = pad(i + 1);
    });
    ORDER.forEach(function (id) { if (!shown[id]) rest.push(SEC[id].band, SEC[id].el); });
    var all = want.concat(rest);
    var have = $$('.band[data-for], section.sec', main);
    var same = have.length === all.length && all.every(function (n, i) { return have[i] === n; });
    if (!same) all.forEach(function (n) { main.appendChild(n); });
    ORDER.forEach(function (id) { var h = !shown[id]; SEC[id].el.hidden = h; SEC[id].band.hidden = h; });
    return { vis: vis, shown: shown };
  }
  function renderNav(vis) {
    var nav = $('#nav');
    while (nav.firstChild) nav.removeChild(nav.firstChild);
    vis.forEach(function (x) { var a = el('a', '', T(x.label)); a.href = '#' + x.id; nav.appendChild(a); });
    markNav();
  }

  /* ---------- skills: feature index + rosette specimen ---------- */
  var skillId = null, drawnKey = '';
  function renderSkills(domains) {
    var tabs = $('#tabs'), specArt = $('#specArt'), idx = $('#specIdx'), title = $('#specTitle'), text = $('#specText'), panel = $('#specimen'), chips = $('#specSkills');
    clearBox(tabs);
    if (!domains.length) return;
    var cur = 0;
    domains.forEach(function (d, i) { if (d.id === skillId) cur = i; });
    var btns = domains.map(function (d, i) {
      var b = el('button', 'tab'); b.type = 'button'; b.id = 'tab-' + i;
      b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'specimen');
      var ico = sv('svg', { viewBox: '-100 -100 200 200', 'aria-hidden': 'true', focusable: 'false' });
      var f = FAM[i % FAM.length];
      sv('path', { d: rosetteD(f, 150, 92), 'vector-effect': 'non-scaling-stroke' }, ico);
      sv('path', { d: rosetteD([f[0] * .6, f[1] * .6, f[2]], 120, 92), 'vector-effect': 'non-scaling-stroke', opacity: '.6' }, ico);
      b.appendChild(ico);
      b.appendChild(el('span', 'tab-l', T(d.label)));
      b.addEventListener('click', function () { select(i); });
      b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') select(i); });
      b.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') n = (i + 1) % domains.length;
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') n = (i - 1 + domains.length) % domains.length;
        else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = domains.length - 1;
        if (n != null) { e.preventDefault(); select(n); btns[n].focus(); }
      });
      tabs.appendChild(b);
      return b;
    });
    function drawSpecimen(i) {
      var key = str(domains[i].id) + ':' + i;
      if (key === drawnKey && specArt.firstChild) return; /* same domain after a re-render: keep the drawing */
      drawnKey = key;
      while (specArt.firstChild) specArt.removeChild(specArt.firstChild);
      var s = sv('svg', { viewBox: '-100 -100 200 200', focusable: 'false' }, specArt);
      var f = FAM[i % FAM.length], n = 6, d = rosetteD(f, 260, 94);
      for (var j = 0; j < n; j++) {
        var p = sv('path', { d: d, pathLength: '1', transform: 'rotate(' + copyAngle(f, j, n).toFixed(2) + ')' }, s);
        if (!reduce()) { p.setAttribute('class', 'dr'); p.style.setProperty('--k', j); }
      }
      sv('circle', { r: 98, 'class': 'sp-ring' }, s);
    }
    function paint() {
      var d = domains[cur];
      idx.textContent = pad(cur + 1) + ' / ' + pad(domains.length);
      title.textContent = T(d.label); text.textContent = T(d.summary);
      while (chips.firstChild) chips.removeChild(chips.firstChild);
      arr(S.skills).forEach(function (k) {
        if (k && k.domain === d.id) chips.appendChild(el('li', 'latin', SHELL.skillName(k.id)));
      });
      chips.hidden = !chips.firstChild;
    }
    function select(i) {
      cur = i; skillId = domains[i].id;
      btns.forEach(function (b, k) { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); b.tabIndex = k === i ? 0 : -1; });
      panel.setAttribute('aria-labelledby', btns[i].id);
      paint(); drawSpecimen(i);
    }
    select(cur);
  }

  /* ---------- projects: tilt cards + document dialog ---------- */
  function sealSvg(i, cls) {
    var s = sv('svg', { viewBox: '-100 -100 200 200', 'aria-hidden': 'true', focusable: 'false', 'class': cls });
    var defs = sv('defs', {}, s), id = 'rs' + (uid++);
    var f = FAM[i % FAM.length], n = 5;
    sv('path', { id: id, d: rosetteD(f, 180, 92) }, defs);
    for (var j = 0; j < n; j++) sv('use', { href: '#' + id, transform: 'rotate(' + copyAngle(f, j, n).toFixed(2) + ')' }, s);
    sv('circle', { r: 97, fill: 'none', 'vector-effect': 'non-scaling-stroke' }, s);
    return s;
  }
  function tilt(b) {
    var r = null, raf = 0, nx = 0, ny = 0;
    function apply() { raf = 0; b.style.setProperty('--rx', nx.toFixed(3)); b.style.setProperty('--ry', ny.toFixed(3)); }
    b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') r = b.getBoundingClientRect(); });
    b.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || reduce() || !r) return;
      nx = clamp((e.clientX - r.left) / r.width - .5, -.5, .5) * 2;
      ny = clamp((e.clientY - r.top) / r.height - .5, -.5, .5) * 2;
      b.classList.add('tilting');
      if (!raf) raf = requestAnimationFrame(apply);
    });
    b.addEventListener('pointerleave', function () {
      r = null; b.classList.remove('tilting');
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      b.style.setProperty('--rx', 0); b.style.setProperty('--ry', 0);
    });
  }
  var openId = null, openIdx = 0;
  function visibleProjects() { return arr(S.projects).filter(function (p) { return p && p.visible !== false; }); }
  function renderProjects(list) {
    var box = $('#cards');
    clearBox(box);
    list.forEach(function (p, i) {
      var wrap = el('div', 'rv'); wrap.style.setProperty('--i', i % 4);
      var b = el('button', 'idcard'); b.type = 'button'; b.setAttribute('aria-haspopup', 'dialog');
      b.appendChild(sealSvg(i, 'ic-seal'));
      var inn = el('span', 'ic-in'), top = el('span', 'ic-top');
      top.appendChild(el('span', 'latin', p.code)); top.appendChild(el('span', 'latin', p.years));
      var mid = el('span', 'ic-mid');
      mid.appendChild(el('span', 'ic-name', T(p.name))); mid.appendChild(el('span', 'ic-sector', T(p.sector)));
      var row = el('span', 'ic-row'); row.appendChild(el('span', 'ic-chip'));
      var hl = arr(p.highlights)[0];
      if (hl) {
        var den = el('span', 'ic-den');
        den.appendChild(el('b', 'latin', hl.value)); den.appendChild(el('small', '', T(hl.label)));
        row.appendChild(den);
      }
      inn.appendChild(top); inn.appendChild(mid); inn.appendChild(row);
      b.appendChild(inn); wrap.appendChild(b); box.appendChild(wrap);
      b.addEventListener('click', function () { openProject(p, i); });
      tilt(b);
    });
    reveal(box);
    /* an open dialog follows the new content, or closes when its project is gone or hidden */
    var dlg = $('#dlg');
    if (openId != null && dlg.open) {
      var at = -1;
      list.forEach(function (p, i) { if (p.id === openId) at = i; });
      if (at < 0) dlg.close(); else { openIdx = at; buildDialog(list[at], at); }
    }
  }
  function buildDialog(p, i) {
    var body = $('#dlgBody');
    while (body.firstChild) body.removeChild(body.firstChild);
    var top = el('div', 'dlg-top'), left = el('div');
    left.appendChild(el('div', 'dlg-code latin', p.code));
    var h = el('h2', 'dlg-name', T(p.name)); h.id = 'dlgName'; left.appendChild(h);
    var meta = el('div', 'dlg-meta');
    if (T(p.sector)) meta.appendChild(el('span', '', T(p.sector)));
    if (p.years) meta.appendChild(el('span', 'latin', p.years));
    if (T(p.role)) meta.appendChild(el('span', '', cm('projects.role', 'proj.role') + ': ' + T(p.role)));
    left.appendChild(meta);
    var seal = el('div', 'dlg-seal'), s = sv('svg', { viewBox: '-100 -100 200 200', 'aria-hidden': 'true', focusable: 'false' }, seal);
    var f = FAM[i % FAM.length], d = rosetteD(f, 220, 90), n = 5;
    sv('circle', { r: 97, pathLength: '1', style: '--k:0' }, s);
    for (var j = 0; j < n; j++) sv('path', { d: d, pathLength: '1', style: '--k:' + (j + 1), transform: 'rotate(' + copyAngle(f, j, n).toFixed(2) + ')' }, s);
    top.appendChild(left); top.appendChild(seal);
    body.appendChild(top);
    if (T(p.summary)) body.appendChild(el('p', 'dlg-sum', T(p.summary)));
    var hls = arr(p.highlights);
    if (hls.length) {
      body.appendChild(el('div', 'dlg-sub', ui('proj.highlights')));
      var hl = el('div', 'dlg-hl');
      hls.forEach(function (x) {
        var c = el('div', 'hl'); c.appendChild(el('b', 'latin', x.value)); c.appendChild(el('span', '', T(x.label))); hl.appendChild(c);
      });
      body.appendChild(hl);
    }
    var frag = SHELL.projectDetail(p);
    if (frag && frag.childNodes.length) { var dt = el('div', 'dlg-detail'); dt.appendChild(frag); body.appendChild(dt); }
    var stack = arr(p.stack);
    if (stack.length) {
      body.appendChild(el('div', 'dlg-sub', cm('projects.stack', 'proj.stack')));
      var st = el('ul', 'stack');
      stack.forEach(function (id) { st.appendChild(el('li', 'latin', SHELL.skillName(id))); });
      body.appendChild(st);
    }
    var cta = el('button', 'btn btn-primary'), arrow = sv('svg', { viewBox: '0 0 24 24', 'class': 'arr', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'aria-hidden': 'true' });
    cta.type = 'button'; sv('path', { d: 'M5 12h14M13 6l6 6-6 6' }, arrow);
    cta.appendChild(el('span', '', ui('proj.discuss'))); cta.appendChild(arrow);
    cta.addEventListener('click', function () {
      $('#dlg').close();
      SHELL.openContact({ subject: T(p.name), message: ui('proj.discussMsg') });
    });
    body.appendChild(cta);
  }
  function openProject(p, i) {
    var dlg = $('#dlg');
    openId = p.id; openIdx = i; buildDialog(p, i);
    doc.body.classList.add('lock');
    dlg.showModal();
    dlg.scrollTop = 0; $('.dlg-doc', dlg).scrollTop = 0;
    SHELL.track('project_open', { id: p.id });
  }
  function setupDialog() {
    var dlg = $('#dlg');
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    $('#dlgX').addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('close', function () { doc.body.classList.remove('lock'); openId = null; });
  }

  /* ---------- log (experience) ---------- */
  function renderLog(list) {
    var ol = $('#logList'), extra = $('#logExtra');
    clearBox(ol); clearBox(extra);
    ol.hidden = !list.length;
    list.forEach(function (l, i) {
      var li = el('li', 'log-item rv'); li.style.setProperty('--i', i % 4);
      var cur = !l.to && i === 0;
      var node = el('span', 'log-node' + (cur ? ' cur' : '')); node.setAttribute('aria-hidden', 'true');
      var s = sv('svg', { viewBox: '0 0 20 20' }, node);
      sv('rect', { 'class': 'ln-a', x: 4, y: 4, width: 12, height: 12, transform: 'rotate(45 10 10)' }, s);
      sv('rect', { 'class': 'ln-b', x: 7.5, y: 7.5, width: 5, height: 5, transform: 'rotate(45 10 10)' }, s);
      var d = el('div', 'doc log-doc');
      if (i === 0) d.appendChild(el('span', 'foil'));
      var b = el('div', 'doc-body'), box = el('div');
      b.appendChild(el('div', 'log-date latin', str(l.from) + ' - ' + (l.to ? str(l.to) : cm('log.present', 'present'))));
      box.appendChild(el('h3', '', T(l.title))); box.appendChild(el('p', '', T(l.org)));
      var pts = listT(l.points);
      if (pts.length) {
        var ul = el('ul', 'log-pts');
        pts.forEach(function (t) { ul.appendChild(el('li', '', t)); });
        box.appendChild(ul);
      }
      b.appendChild(box); d.appendChild(b);
      li.appendChild(node); li.appendChild(d); ol.appendChild(li);
    });
    [['courses', 'log.courses', 'log.courses'], ['languages', 'log.languages', 'log.languages']].forEach(function (g, k) {
      var items = arr(S[g[0]]);
      if (!items.length) return;
      var d = el('div', 'doc xt rv'); d.style.setProperty('--i', k);
      d.appendChild(el('span', 'foil'));
      var b = el('div', 'doc-body');
      b.appendChild(el('div', 'est-sub', cm(g[1], g[2])));
      var ul = el('ul', 'xt-list');
      items.forEach(function (it) { ul.appendChild(el('li', '', T(it))); });
      b.appendChild(ul); d.appendChild(b); extra.appendChild(d);
    });
    extra.hidden = !extra.firstChild;
    reveal(ol); reveal(extra); trackDocs(ol); trackDocs(extra);
  }

  /* ---------- services: price list ---------- */
  function renderServices(list) {
    var grid = $('#svcGrid'), meta = $('#svcMeta'), pr = S.pricing || {};
    clearBox(grid); clearBox(meta);
    grid.hidden = !list.length;
    list.forEach(function (s, i) {
      var a = el('article', 'doc svc rv'); a.style.setProperty('--i', i % 4);
      a.appendChild(el('span', 'corner'));
      var m = el('div', 'micro'); m.setAttribute('aria-hidden', 'true'); a.appendChild(m);
      var b = el('div', 'doc-body');
      if (s.code) b.appendChild(el('div', 'svc-code latin', s.code));
      if (T(s.badge)) b.appendChild(el('span', 'badge', T(s.badge)));
      b.appendChild(el('h3', '', T(s.title)));
      b.appendChild(el('p', '', T(s.text)));
      var inc = arr(s.includes);
      if (inc.length) {
        var ul = el('ul', 'svc-inc');
        ul.setAttribute('aria-label', ui('svc.includes'));
        inc.forEach(function (x) { ul.appendChild(el('li', '', T(x))); });
        b.appendChild(ul);
      }
      var p = s.price || {}, row = el('div', 'svc-price');
      row.appendChild(el('b', '', SHELL.price(p.min, p.max, p.mode)));
      if (T(s.unit)) row.appendChild(el('span', '', T(s.unit)));
      b.appendChild(row); a.appendChild(b); grid.appendChild(a);
    });
    if (T(pr.validity) && list.length) meta.appendChild(el('p', 'svc-note', T(pr.validity)));
    var guide = localUrl((S.profile || {}).guidePdf);
    if (guide) {
      var g = el('a', 'btn btn-ghost', cm('services.guide', 'svc.guide'));
      g.href = guide; g.target = '_blank'; g.rel = 'noopener';
      meta.appendChild(g);
    }
    meta.hidden = !meta.firstChild;
    reveal(grid); trackDocs(grid);
  }

  /* ---------- estimator + quote certificate (SHELL.estimator() only) ---------- */
  var est = null, E = null, issued = null, usedEst = false, tw = 0, liveT = 0, curTot = { min: 0, max: 0 }, qUid = 0;
  function markUsed() { if (!usedEst) { usedEst = true; SHELL.track('estimator_use'); } }
  function sigOf(r) { return r.lines.map(function (l) { return l.id + ':' + l.qty; }).join('|'); }
  function money(o) { return SHELL.price(o.min, o.max == null ? null : o.max, (o.max == null || o.open) ? 'from' : 'range'); }
  function reqText(id) {
    var all = arr(S.services), svc = null;
    all.forEach(function (s) { if (s && s.id === id) svc = s; });
    var names = [];
    if (svc) arr(svc.requires).forEach(function (rid) { all.forEach(function (s) { if (s && s.id === rid && T(s.title)) names.push(T(s.title)); }); });
    return names.length ? ui('est.requires') + ': ' + names.join(' / ') : ui('est.requiresGeneric');
  }
  function optRow(type, title, priceTxt, text) {
    var label = el('label', 'opt'), input = el('input');
    input.type = type;
    var boxi = el('span', 'opt-box'); boxi.setAttribute('aria-hidden', 'true');
    var body = el('span', 'opt-body'), line = el('span', 'opt-line');
    line.appendChild(el('span', 'opt-t', title));
    if (priceTxt) line.appendChild(el('span', 'opt-p', priceTxt));
    body.appendChild(line);
    if (text) body.appendChild(el('span', 'opt-d', text));
    var note = el('span', 'opt-note'); note.hidden = true; body.appendChild(note);
    label.appendChild(input); label.appendChild(boxi); label.appendChild(body);
    return { label: label, input: input, note: note };
  }
  function priceOf(it) { return it.priceLabel + (it.unit ? ' ' + it.unit : ''); }

  function renderEstimator(items) {
    var box = $('#est'), pr = S.pricing || {}, P = S.profile || {};
    cancelAnimationFrame(tw); clearTimeout(liveT);
    clearBox(box); E = null;
    box.hidden = !items.length;
    if (!items.length) return;
    E = { byId: {}, groups: [] };

    /* controls panel */
    var ctl = el('div', 'doc est-ctl rv');
    ctl.appendChild(el('span', 'foil'));
    var m1 = el('div', 'micro'); m1.setAttribute('aria-hidden', 'true'); ctl.appendChild(m1);
    var cb = el('div', 'doc-body'); ctl.appendChild(cb);
    cb.appendChild(el('div', 'est-sub', ui('est.sub')));
    cb.appendChild(el('h3', '', T(pr.estimatorTitle) || ui('est.title')));
    var list = el('div', 'est-list'); cb.appendChild(list);
    var grp = {};
    items.forEach(function (it, n) {
      var f;
      if (it.kind === 'choice') {
        var gk = it.group || ('_' + it.id), g = grp[gk];
        if (!g) {
          var root = el('div', 'est-row est-grp'), lab = el('div', 'est-sub', ui('est.pick'));
          lab.id = 'estg-' + (qUid++); root.setAttribute('role', 'radiogroup'); root.setAttribute('aria-labelledby', lab.id);
          root.appendChild(lab);
          var none = optRow('radio', ui('est.none'), '', '');
          none.input.name = lab.id; none.input.checked = true;
          none.input.addEventListener('change', function () {
            markUsed();
            g.ids.forEach(function (id) { if (E.byId[id].on) est.set(id, false); });
            updateEst();
          });
          root.appendChild(none.label);
          g = grp[gk] = { root: root, name: lab.id, ids: [], none: none };
          E.groups.push(g); list.appendChild(root);
        }
        var o = optRow('radio', it.title, priceOf(it), it.text);
        o.input.name = g.name;
        o.input.addEventListener('change', function () { markUsed(); est.set(it.id, true); updateEst(); });
        o.note.textContent = reqText(it.id);
        g.root.appendChild(o.label); g.ids.push(it.id);
        f = { on: false, sync: function (x) { f.on = !!x.selected; o.input.checked = f.on; o.input.disabled = !!x.disabled; o.label.classList.toggle('is-off', !!x.disabled); o.note.hidden = !x.disabled; } };
      } else if (it.kind === 'quantity') {
        var row = el('div', 'est-row est-q'), line = el('div', 'est-line'), lb = el('label', '', it.title), out = el('output', 'latin');
        var rid = 'estq-' + (qUid++), mx = Math.max(1, it.qtyMax || 1), st = it.step || 1;
        lb.htmlFor = rid; line.appendChild(lb); line.appendChild(out); row.appendChild(line);
        var qc = el('div', 'q-ctl'), dec = el('button', 'q-btn', '-'), inc = el('button', 'q-btn', '+'), inp = el('input', 'rng');
        dec.type = inc.type = 'button';
        dec.setAttribute('aria-label', cm('est.decrease', 'est.decrease') + ': ' + it.title);
        inc.setAttribute('aria-label', cm('est.increase', 'est.increase') + ': ' + it.title);
        inp.type = 'range'; inp.min = 0; inp.max = mx; inp.step = st; inp.value = 0; inp.id = rid;
        qc.appendChild(dec); qc.appendChild(inp); qc.appendChild(inc); row.appendChild(qc);
        row.appendChild(el('div', 'est-hint', priceOf(it)));
        var qn = el('span', 'opt-note', reqText(it.id)); qn.hidden = true; row.appendChild(qn);
        list.appendChild(row);
        inp.addEventListener('input', function () { markUsed(); est.set(it.id, +inp.value); updateEst(); });
        dec.addEventListener('click', function () {
          var v = f.qty - st; if (v < (it.qtyMin || 0)) v = 0;
          markUsed(); est.set(it.id, Math.max(0, v)); updateEst();
        });
        inc.addEventListener('click', function () {
          var v = f.qty === 0 ? Math.max(it.qtyMin || 0, st) : f.qty + st;
          markUsed(); est.set(it.id, Math.min(mx, v)); updateEst();
        });
        f = {
          on: false, qty: 0,
          sync: function (x) {
            f.qty = +x.selected || 0; f.on = f.qty > 0;
            if (+inp.value !== f.qty) inp.value = f.qty;
            inp.style.setProperty('--p', (f.qty / mx * 100) + '%');
            out.textContent = f.qty; inp.disabled = !!x.disabled;
            dec.disabled = !!x.disabled || f.qty <= 0; inc.disabled = !!x.disabled || f.qty >= mx;
            row.classList.toggle('is-off', !!x.disabled); qn.hidden = !x.disabled;
          }
        };
      } else {
        var t = optRow('checkbox', it.title, priceOf(it), it.text);
        t.input.setAttribute('role', 'switch'); t.label.classList.add('sw');
        t.note.textContent = reqText(it.id);
        t.input.addEventListener('change', function () { markUsed(); est.set(it.id, t.input.checked); updateEst(); });
        list.appendChild(t.label);
        f = { on: false, sync: function (x) { f.on = !!x.selected; t.input.checked = f.on; t.input.disabled = !!x.disabled; t.label.classList.toggle('is-off', !!x.disabled); t.note.hidden = !x.disabled; } };
      }
      E.byId[it.id] = f;
    });

    var totBox = el('div', 'est-total'), totV = el('b');
    totBox.appendChild(el('div', 'est-sub', cm('est.result', 'est.total'))); totBox.appendChild(totV); cb.appendChild(totBox);
    var live = el('div', 'sr'); live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite'); cb.appendChild(live);
    var act = el('div', 'est-act');
    var issueBtn = el('button', 'btn btn-primary'), resetBtn = el('button', 'btn btn-ghost');
    issueBtn.type = resetBtn.type = 'button';
    issueBtn.appendChild(el('span', '', ui('cert.issue'))); resetBtn.appendChild(el('span', '', cm('est.reset', 'est.reset')));
    act.appendChild(issueBtn); act.appendChild(resetBtn); cb.appendChild(act);

    /* certificate panel */
    var cc = el('div', 'doc cert empty rv'); cc.style.setProperty('--i', 2);
    cc.appendChild(el('span', 'foil'));
    var m2 = el('div', 'micro'); m2.setAttribute('aria-hidden', 'true'); cc.appendChild(m2);
    var m3 = el('div', 'micro b'); m3.setAttribute('aria-hidden', 'true'); cc.appendChild(m3);
    var cbd = el('div', 'doc-body'); cc.appendChild(cbd);
    var ctop = el('div', 'cert-top'), cleft = el('div'), cSer = el('div', 'cert-serial latin'), cDate = el('div', 'cert-date');
    cleft.appendChild(el('h3', '', ui('cert.sub'))); cleft.appendChild(cSer); cleft.appendChild(cDate);
    var sealBox = el('div', 'cert-seal'); sealBox.setAttribute('aria-hidden', 'true');
    ctop.appendChild(cleft); ctop.appendChild(sealBox); cbd.appendChild(ctop);
    cbd.appendChild(el('p', 'cert-empty-msg', ui('cert.empty')));
    var rows = el('dl', 'cert-rows'); cbd.appendChild(rows);
    var tot = el('div', 'cert-total'), tV = el('b'); tot.appendChild(el('span', 'est-sub', ui('cert.range'))); tot.appendChild(tV); cbd.appendChild(tot);
    cbd.appendChild(el('p', 'cert-note', T(pr.notes) || ui('cert.note')));
    var cact = el('div', 'cert-act');
    var send = el('button', 'btn btn-primary'), wa = el('a', 'btn btn-ghost'), ml = el('a', 'btn btn-ghost');
    send.type = 'button'; send.appendChild(el('span', '', ui('cert.send')));
    wa.target = '_blank'; wa.rel = 'noopener noreferrer'; wa.appendChild(el('span', '', ui('cert.wa')));
    ml.appendChild(el('span', '', ui('cert.mail')));
    cact.appendChild(send); cact.appendChild(wa); cact.appendChild(ml); cbd.appendChild(cact);
    box.appendChild(ctl); box.appendChild(cc);

    /* seal drawn by SVG stroke animation */
    var seal = sv('svg', { viewBox: '-100 -100 200 200', focusable: 'false' }, sealBox);
    var defs = sv('defs', {}, seal), arcId = 'sealArc' + (uid++);
    sv('path', { id: arcId, d: 'M0 -84A84 84 0 1 1 -0.01 -84' }, defs);
    sv('circle', { 'class': 'dr', r: 95, pathLength: '1', style: '--k:0' }, seal);
    sv('circle', { 'class': 'dr', r: 74, pathLength: '1', style: '--k:1' }, seal);
    var txt = sv('text', {}, seal), tp = sv('textPath', { href: '#' + arcId }, txt);
    var rf = FAM[0], rd = rosetteD(rf, 200, 58);
    for (var j = 0; j < 6; j++) sv('path', { d: rd, pathLength: '1', style: '--k:' + (j + 2), transform: 'rotate(' + copyAngle(rf, j, 6).toFixed(2) + ')' }, seal);
    sv('path', { d: 'M-18 24L0 -24l18 48', pathLength: '1', style: '--k:9', fill: 'none', 'stroke-width': 2.6, 'stroke-linejoin': 'miter' }, seal);
    sv('rect', { 'class': 'sq', x: -6, y: 4, width: 12, height: 12 }, seal);
    var nm = T(P.name); if (OPT.lang === 'en') nm = nm.toUpperCase();
    var su = nm + ' - ' + ui('cert.seal') + ' - ', sx = '';
    while (sx.length < 90) sx += su;
    tp.textContent = sx.slice(0, 84);

    E.cert = cc; E.rows = rows; E.tV = tV; E.totBox = totBox; E.totV = totV; E.cSer = cSer; E.cDate = cDate;
    E.issueBtn = issueBtn; E.resetBtn = resetBtn; E.wa = wa; E.ml = ml; E.live = live; E.send = send;

    resetBtn.addEventListener('click', function () { est.reset(); updateEst(); });
    send.addEventListener('click', function () {
      var m = est.message();
      SHELL.openContact({ subject: cm('msg.subject', 'est.subject'), message: m, estimate: m });
    });
    wa.addEventListener('click', function () { SHELL.track('cta_whatsapp'); });
    ml.addEventListener('click', function () { SHELL.track('cta_email'); });
    issueBtn.addEventListener('click', function () {
      var r = est.result();
      if (r.empty) return;
      var d = new Date(), ymd = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()), sig = sigOf(r), h = 0;
      for (var i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) % 9973;
      var n = 1000 + ((h + d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) * 7 % 9000);
      issued = { serial: ui('cert.prefix') + '-' + ymd + '-' + n, date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), sig: sig };
      updateEst();
      cc.classList.remove('issued', 'settled'); void cc.offsetWidth; cc.classList.add('issued');
      live.textContent = ui('cert.live') + ' ' + issued.serial;
      if (cc.getBoundingClientRect().top > innerHeight * .6) cc.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'center' });
    });
    reveal(box); trackDocs(box);
    curTot = { min: 0, max: 0 };
    updateEst();
    if (issued) cc.classList.add('issued', 'settled');
  }

  function setTotal(r) {
    var tgt = r.total, totV = E.totV;
    cancelAnimationFrame(tw);
    E.totBox.classList.toggle('is-empty', r.empty);
    if (r.empty) { totV.textContent = r.label; curTot = { min: 0, max: 0 }; return; }
    var tmax = tgt.max == null ? tgt.min : tgt.max;
    var numeric = tgt.min > 0 || tmax > 0;
    if (!numeric || reduce() || (curTot.min === tgt.min && curTot.max === tmax)) {
      totV.textContent = r.label; curTot = { min: tgt.min, max: tmax }; return;
    }
    var f = { min: curTot.min, max: curTot.max }, t0 = performance.now(), mode = tgt.open ? 'from' : 'range';
    (function step(now) {
      var p = clamp((now - t0) / 520, 0, 1), e = 1 - Math.pow(1 - p, 3);
      curTot.min = f.min + (tgt.min - f.min) * e; curTot.max = f.max + (tmax - f.max) * e;
      totV.textContent = p >= 1 ? r.label : SHELL.price(Math.round(curTot.min), tgt.open ? null : Math.round(curTot.max), mode);
      if (p < 1) tw = requestAnimationFrame(step);
    })(t0);
  }
  function updateEst() {
    if (!E) return;
    var pr = S.pricing || {}, P = S.profile || {};
    var items = est.items(), r = est.result();
    items.forEach(function (it) { var f = E.byId[it.id]; if (f) f.sync(it); });
    E.groups.forEach(function (g) { g.none.input.checked = !g.ids.some(function (id) { return E.byId[id].on; }); });
    var sig = sigOf(r);
    if (issued && (issued.sig !== sig || r.empty)) issued = null;
    E.issueBtn.disabled = r.empty; E.resetBtn.disabled = r.empty;
    setTotal(r);
    var cc = E.cert;
    cc.classList.toggle('empty', r.empty);
    if (!issued) cc.classList.remove('issued', 'settled');
    E.cSer.textContent = issued ? issued.serial : (r.empty ? '' : ui('cert.draft'));
    E.cDate.textContent = issued ? ui('cert.issued') + ' ' + issued.date : '';
    var dl = E.rows;
    while (dl.firstChild) dl.removeChild(dl.firstChild);
    function row(a, b) { var d = el('div'); d.appendChild(el('dt', '', a)); d.appendChild(el('dd', '', b)); dl.appendChild(d); }
    r.lines.forEach(function (l) { row(l.title + (l.qty > 1 ? ' x ' + l.qty : ''), l.label); });
    if (r.discount || r.vat) row(ui('cert.subtotal'), money(r.subtotal));
    if (r.discount) row(T((pr.discount || {}).label) + ' ' + r.discount.percent + '%', '-' + money(r.discount.amount));
    if (r.vat) row(T((pr.vat || {}).label) + ' ' + r.vat.percent + '%', '+' + money(r.vat.amount));
    E.tV.textContent = r.label;
    var msg = est.message(), wn = digits(P.whatsapp), mail = str(P.email);
    if (wn) E.wa.href = 'https://wa.me/' + wn + '?text=' + encodeURIComponent(msg);
    E.wa.hidden = !wn;
    var okMail = /^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(mail);
    if (okMail) E.ml.href = 'mailto:' + mail + '?subject=' + encodeURIComponent(cm('msg.subject', 'est.subject')) + '&body=' + encodeURIComponent(msg.replace(/\r?\n/g, '\r\n'));
    E.ml.hidden = !okMail;
    clearTimeout(liveT);
    var liveEl = E.live;
    liveT = setTimeout(function () {
      var rr = est.result();
      if (!rr.empty) liveEl.textContent = cm('est.result', 'est.total') + ': ' + rr.label;
    }, 350);
  }

  /* ---------- contact ---------- */
  function renderContact() {
    var box = $('#links'), P = S.profile || {};
    clearBox(box);
    var wa = digits(P.whatsapp), mail = str(P.email), tel = str(P.phone).replace(/[^\d+]/g, '');
    var okMail = /^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(mail);
    var items = [];
    if (wa) items.push({ label: ui('contact.whatsapp'), v: str(P.phone), href: 'https://wa.me/' + wa, main: true, ext: true, ev: 'cta_whatsapp' });
    if (okMail) items.push({ label: ui('contact.email'), v: mail, href: 'mailto:' + mail, ev: 'cta_email' });
    if (tel) items.push({ label: ui('contact.phone'), v: str(P.phone), href: 'tel:' + tel });
    if (httpUrl(P.github)) items.push({ label: ui('contact.github'), v: lastSeg(P.github), href: httpUrl(P.github), ext: true });
    if (httpUrl(P.linkedin)) items.push({ label: ui('contact.linkedin'), v: lastSeg(P.linkedin), href: httpUrl(P.linkedin), ext: true });
    items.forEach(function (it) {
      var a = el('a', 'link-row' + (it.main ? ' main' : '')); a.href = it.href;
      if (it.ext) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      var w = el('span');
      w.appendChild(el('small', '', it.label)); w.appendChild(el('span', 'v latin', it.v)); a.appendChild(w);
      var ar = sv('svg', { viewBox: '0 0 24 24', 'class': 'arr', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'aria-hidden': 'true' });
      sv('path', { d: 'M5 12h14M13 6l6 6-6 6' }, ar); a.appendChild(ar);
      if (it.ev) a.addEventListener('click', function () { SHELL.track(it.ev); });
      box.appendChild(a);
    });
    $('#msgTxt').textContent = cm('message.button', 'msg.button');
  }

  /* ---------- header menu, lamp toggle, one-time listeners ---------- */
  function setupHeader() {
    var nav = $('#nav'), mb = $('#menuBtn');
    function close() { nav.classList.remove('open'); mb.setAttribute('aria-expanded', 'false'); }
    mb.addEventListener('click', function () {
      var o = nav.classList.toggle('open'); mb.setAttribute('aria-expanded', o ? 'true' : 'false');
    });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) close(); });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('open')) { close(); mb.focus(); } });
    doc.addEventListener('pointerdown', function (e) { if (nav.classList.contains('open') && !e.target.closest('#nav,#menuBtn')) close(); });
    $('#langBtn').addEventListener('click', function () { OPT.toggle(); });
    var uv = $('#uvBtn');
    uv.addEventListener('click', function () {
      uvOn = !uvOn; uv.setAttribute('aria-pressed', uvOn ? 'true' : 'false');
      doc.body.classList.toggle('uv-off', !uvOn); kick();
    });
    $('#ctaEst').addEventListener('click', function () { SHELL.track('cta_estimate'); });
    $('#msgBtn').addEventListener('click', function () { SHELL.openContact(); });
  }

  /* ---------- UV lamp (pointer-following), shared by hero shader and document panels ---------- */
  var uvOn = true;
  var Lamp = { x: innerWidth * .6, y: innerHeight * .5, tx: 0, ty: 0, on: 0, ton: .7, active: false };
  var ptr = { x: 0, y: 0 };
  var raf = 0, last = 0, ring = null, rest = 0, slowAt = 0;
  function kick() { if (!raf && !doc.hidden) raf = requestAnimationFrame(tick); }

  function setupPointer() {
    ring = $('#lampRing');
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' && !e.isPrimary) return;
      ptr.x = e.clientX; ptr.y = e.clientY; Lamp.active = true; clearTimeout(rest);
      if (e.pointerType === 'touch') rest = setTimeout(function () { Lamp.active = false; kick(); }, 1800);
      kick();
    }, { passive: true });
    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch') return;
      ptr.x = e.clientX; ptr.y = e.clientY; Lamp.active = true; clearTimeout(rest);
      rest = setTimeout(function () { Lamp.active = false; kick(); }, 1800); kick();
    }, { passive: true });
    doc.documentElement.addEventListener('pointerleave', function () { Lamp.active = false; kick(); });
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden) { last = performance.now(); kick(); } });
    window.addEventListener('blur', function () { Lamp.active = false; });
  }

  function tick(now) {
    raf = 0;
    if (doc.hidden) return;
    var dt = clamp((now - last) / 1000 || .016, .001, .05); last = now;
    var t = now / 1000, still = reduce(), vw = innerWidth, vh = innerHeight;
    /* read pass */
    var hr = heroVisible ? Hero.sec.getBoundingClientRect() : null;
    if (!hr && !Lamp.active && !still && now - slowAt < 60) { kick(); return; }
    slowAt = now;
    var rects = [];
    visDocs.forEach(function (d) {
      if (!d.isConnected) { visDocs.delete(d); return; }
      rects.push([d, d.getBoundingClientRect()]);
    });
    /* lamp target */
    var fine = mqFine.matches;
    if (Lamp.active) { Lamp.tx = ptr.x; Lamp.ty = ptr.y; Lamp.ton = 1; }
    else if (hr) {
      var a = still ? 0 : t;
      Lamp.tx = hr.left + Hero.wm.x + Math.cos(a * .55) * Hero.wm.s * .8;
      Lamp.ty = hr.top + Hero.wm.cy + Math.sin(a * .43) * Hero.wm.s * .55;
      Lamp.ton = .7;
    } else Lamp.ton = 0;
    if (!uvOn) Lamp.ton = 0;
    var k = still ? 1 : 1 - Math.exp(-dt * 11);
    Lamp.x += (Lamp.tx - Lamp.x) * k; Lamp.y += (Lamp.ty - Lamp.y) * k;
    Lamp.on += (Lamp.ton - Lamp.on) * (still ? 1 : 1 - Math.exp(-dt * 6));
    /* write pass */
    rects.forEach(function (it) {
      var d = it[0], r = it[1], lx = Lamp.x - r.left, ly = Lamp.y - r.top;
      var near = Lamp.on > .04 && lx > -170 && lx < r.width + 170 && ly > -170 && ly < r.height + 170;
      setVar(d, '--lx', near ? Math.round(lx) + 'px' : '-999px'); setVar(d, '--ly', near ? Math.round(ly) + 'px' : '-999px');
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2, tx, ty;
      if (still) { tx = .25; ty = 0; }
      else if (fine && Lamp.active) { tx = clamp((Lamp.x - cx) / (vw * .5), -1, 1); ty = clamp((Lamp.y - cy) / (vh * .5), -1, 1); }
      else { tx = Math.sin(t * .5 + cy * .004) * .7; ty = clamp((cy - vh / 2) / (vh / 2), -1, 1); }
      setVar(d, '--tx', tx.toFixed(2)); setVar(d, '--ty', ty.toFixed(2));
    });
    if (ring) {
      ring.style.transform = 'translate3d(' + Lamp.x.toFixed(1) + 'px,' + Lamp.y.toFixed(1) + 'px,0)';
      ring.classList.toggle('on', fine && Lamp.active && uvOn);
    }
    if (hr) Hero.draw(now, hr);
    var easing = Math.abs(Lamp.tx - Lamp.x) > .4 || Math.abs(Lamp.ty - Lamp.y) > .4 || Math.abs(Lamp.ton - Lamp.on) > .01;
    if (!still || easing) kick();
  }

  /* ---------- hero: WebGL guilloche (Canvas2D fallback) ---------- */
  var Hero = (function () {
    var sec = $('#top'), cv = $('#heroCv'), gl = null, prog = null, U = {}, tex = null, ctx2 = null, cache = null;
    var W = 1, H = 1, px = 1, q = 1, mode = 'none', t0 = 0, lastDraw = 0, slow = 0, fast = 0;
    var wm = { x: 0, y: 0, cy: 0, s: 100 }, sat = { x: 0, y: 0, cy: 0, s: 30 };

    var VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
    var FS = [
      '#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif',
      'uniform vec2 uRes;uniform float uPx;uniform float uTime;uniform vec2 uWm;uniform float uWs;uniform vec2 uSat;uniform float uSatS;',
      'uniform vec2 uLamp;uniform float uLampR;uniform float uLampOn;uniform float uIntro;uniform sampler2D uTex;uniform float uTile;',
      'uniform vec3 uCo;uniform vec3 uBl;uniform vec3 uIc;uniform vec3 uInk;',
      'const float TAU=6.2831853;',
      /* palette comes from the theme tokens: uCo cobalt, uBl blue, uIc ice, uInk ground */
      'vec3 foil(float t){t=clamp(t,0.,1.);return t<.5?mix(uCo,uBl,t*2.):mix(uBl,uIc,t*2.-1.);}',
      'vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}',
      'float ln(float v,float w){return 1.-smoothstep(0.,w,.5-abs(fract(v)-.5));}',
      'float sdSeg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h);}',
      /* Keystone mark in logo space (x right, y up, -1..1) */
      'float keystone(vec2 w){float dA=min(sdSeg(w,vec2(-.667,-.792),vec2(0.,.792)),sdSeg(w,vec2(0.,.792),vec2(.667,-.792)))-.1;',
      'vec2 b=abs(w-vec2(0.,-.2917))-vec2(.2083);float dB=length(max(b,0.))+min(max(b.x,b.y),0.);return min(dA,dB);}',
      /* family of circles whose centres run along A e^{it} + B e^{ikt}: the envelope is a rosette */
      'float roset(vec2 p,float A,float B,float k,float rho,float N){float dt=TAU/N;vec2 z1=vec2(A,0.),z2=vec2(B,0.);',
      'vec2 w1=vec2(cos(dt),sin(dt)),w2=vec2(cos(k*dt),sin(k*dt));float acc=0.;',
      'for(int i=0;i<64;i++){if(float(i)>=N)break;acc+=1.-smoothstep(0.,1.15,abs(length(p-z1-z2)-rho));',
      'z1=vec2(z1.x*w1.x-z1.y*w1.y,z1.x*w1.y+z1.y*w1.x);z2=vec2(z2.x*w2.x-z2.y*w2.y,z2.x*w2.y+z2.y*w2.x);}return acc;}',
      'void main(){',
      'vec2 q=gl_FragCoord.xy/uPx;vec2 d=q-uLamp;',
      'float g=exp(-dot(d,d)/(2.*120.*120.))*uLampOn;',
      'vec2 qw=uLamp+rot(d,.34*g)*(1.-.26*g);',
      'float lamp=1.-smoothstep(0.,uLampR,length(d));lamp=lamp*lamp*(3.-2.*lamp)*uLampOn;',
      'float t=uTime;vec2 pc=qw-uWm;float rm=length(pc);float rn=rm/uWs;float th=atan(pc.y,pc.x+.0001);',
      'float dk=keystone(pc/uWs)*uWs;float inK=1.-smoothstep(-1.2,1.2,dk);',
      'float nd=length(q-uWm)/(uRes.x/uPx);float rv=smoothstep(0.,.3,uIntro*1.7-nd);',
      /* background engraving: two offset wave rulings, moire between them */
      'float l0=ln(qw.y/7.+.9*sin(qw.x/110.+t*.18)+.5*sin(qw.x/41.-qw.y/150.-t*.14),.17)+ln(qw.y/7.18+.9*sin(qw.x/110.+t*.18+.35)+.5*sin(qw.x/41.-qw.y/150.-t*.14+.5),.17);',
      'float lm=0.;if(rn<1.5){lm+=roset(rot(pc,t*.05),.34*uWs,.20*uWs,-7.,.60*uWs,56.)*.5;lm+=roset(rot(pc,-t*.035+.2),.30*uWs,.24*uWs,5.,.56*uWs,44.)*.45;}',
      'float rb=smoothstep(1.04,1.1,rn)*(1.-smoothstep(1.32,1.4,rn));float lr=0.;',
      'if(rb>0.){float u=rn*28.;lr=(ln(u+1.1*sin(36.*th+t*.3),.2)+ln(u+1.1*sin(36.*th+t*.3+3.1416),.2))*rb;}',
      'float ls=0.;vec2 ps=qw-uSat;if(length(ps)<uSatS*1.5)ls=roset(rot(ps,-t*.06),.34*uSatS,.20*uSatS,-5.,.60*uSatS,36.)*.5;',
      /* watermark: density of fine rulings inside the keystone */
      'float hatch=ln(rm/3.+1.6*sin(th*5.+t*.1),.3)*.9+ln((qw.x+qw.y)*.7071/3.6,.28)*.5;',
      'float ang=.5+.5*sin(th*3.+rn*4.-t*.4);',
      'lm*=1.+.8*inK;',
      'vec3 col=foil(.1+.08*sin(qw.x/300.+t*.1))*l0*.085;',
      'col+=foil(.28+.42*ang+.3*lamp)*lm*.17;col+=foil(.55+.3*ang)*lr*.3;col+=foil(.35+.3*ang)*ls*.14;',
      'col+=foil(.62+.3*lamp)*hatch*inK*(.3+1.1*lamp)*.55;',
      'col+=foil(.9)*(1.-smoothstep(0.,1.6,abs(dk)))*(.16+.7*lamp)*.5;',
      /* hidden microtext, only under the lamp */
      'col+=foil(.92)*texture2D(uTex,qw/uTile).a*lamp*1.05;',
      'col*=rv;col*=1.+.7*lamp;col+=foil(.6)*.05*lamp*lamp;',
      'col=1.-exp(-col*1.7);',
      'vec3 base=uInk;gl_FragColor=vec4(base+col*(vec3(1.)-base),1.);}'
    ].join('\n');

    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    function microTexture() {
      var c = doc.createElement('canvas'); c.width = c.height = 1024;
      var x = c.getContext('2d');
      var ar = OPT.lang === 'ar';
      x.fillStyle = '#fff'; x.textBaseline = 'top';
      x.font = ar ? '500 13px "Noto Kufi Arabic", sans-serif' : '500 13px "IBM Plex Mono", monospace';
      if ('letterSpacing' in x) x.letterSpacing = ar ? '0px' : '2px';
      var nm = T((S.profile || {}).name) || '';
      var unit = (ar ? nm : nm.toUpperCase()) + '  -  ' + ui('micro.role') + '  -  ' + ui('serial') + '  -  ', line = '';
      while (line.length < 260) line += unit;
      for (var r = 0; r < 56; r++) x.fillText(line, -((r * 137) % 330), r * 18 + 3);
      return c;
    }
    function uploadTex() {
      if (!gl) return;
      if (!tex) tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, microTexture());
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    }
    function setPalette() {
      if (!gl) return;
      function n(k) { var c = PAL[k]; return [c[0] / 255, c[1] / 255, c[2] / 255]; }
      var co = n('--cobalt'), bl = n('--blue'), ic = n('--ice'), ink = n('--ink');
      gl.uniform3f(U.uCo, co[0], co[1], co[2]); gl.uniform3f(U.uBl, bl[0], bl[1], bl[2]);
      gl.uniform3f(U.uIc, ic[0], ic[1], ic[2]); gl.uniform3f(U.uInk, ink[0], ink[1], ink[2]);
    }
    function freshCanvas() {
      var c = cv.cloneNode(false); cv.parentNode.replaceChild(c, cv); cv = c;
    }
    function initGL() {
      try {
        gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
        if (!gl) return false;
        prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        gl.useProgram(prog);
        var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        var loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        ['uRes', 'uPx', 'uTime', 'uWm', 'uWs', 'uSat', 'uSatS', 'uLamp', 'uLampR', 'uLampOn', 'uIntro', 'uTex', 'uTile', 'uCo', 'uBl', 'uIc', 'uInk'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
        uploadTex(); gl.uniform1i(U.uTex, 0); gl.uniform1f(U.uTile, 512); setPalette();
        cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); toFallback(); });
        mode = 'gl'; return true;
      } catch (err) {
        gl = null; return false;
      }
    }
    function toFallback() {
      gl = null; freshCanvas(); ctx2 = cv.getContext('2d'); mode = ctx2 ? '2d' : 'none'; layout();
    }

    function layout() {
      var r = sec.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
      var dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 1.25 : 1.5); px = dpr * q;
      cv.width = Math.max(1, Math.round(W * px)); cv.height = Math.max(1, Math.round(H * px));
      var rtl = OPT.lang === 'ar', hdr = 68;
      if (W >= 980) {
        wm.s = Math.min(W * .2, (H - hdr) * .36); wm.x = W * (rtl ? .31 : .69); wm.cy = hdr + (H - hdr) * .5 - 6;
      } else {
        var ta = Math.max(hdr + 200, innerHeight * .36);
        wm.s = Math.max(60, Math.min(W * .3, (ta - hdr) * .44)); wm.x = W * .5; wm.cy = hdr + (ta - hdr) * .5;
      }
      wm.y = H - wm.cy;
      var dir = rtl ? -1 : 1;
      sat.s = wm.s * .34; sat.x = wm.x + dir * wm.s * 1.2; sat.cy = wm.cy + wm.s * .9; sat.y = H - sat.cy;
      if (gl) { gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U.uRes, cv.width, cv.height); gl.uniform1f(U.uPx, px); gl.uniform2f(U.uWm, wm.x, wm.y); gl.uniform1f(U.uWs, wm.s); gl.uniform2f(U.uSat, sat.x, sat.y); gl.uniform1f(U.uSatS, sat.s); }
      if (mode === '2d') build2d();
      kick();
    }

    /* ----- Canvas2D fallback: same composition from real hypotrochoid / epitrochoid curves ----- */
    function curve(c, cx, cy, R, f, copies, alpha) {
      c.strokeStyle = rgba('--blue', alpha); c.lineWidth = .8;
      for (var j = 0; j < copies; j++) {
        var rot = copyAngle(f, j, copies) * Math.PI / 180;
        c.beginPath();
        for (var i = 0; i <= 360; i++) {
          var t = i / 360 * TAU, x = f[0] * Math.cos(t) + f[1] * Math.cos(f[2] * t), y = f[0] * Math.sin(t) + f[1] * Math.sin(f[2] * t);
          var X = cx + R * (x * Math.cos(rot) - y * Math.sin(rot)), Y = cy + R * (x * Math.sin(rot) + y * Math.cos(rot));
          if (i) c.lineTo(X, Y); else c.moveTo(X, Y);
        }
        c.stroke();
      }
    }
    var wmCv = null;
    function build2d() {
      cache = cache || doc.createElement('canvas'); cache.width = cv.width; cache.height = cv.height;
      var c = cache.getContext('2d'); c.setTransform(px, 0, 0, px, 0, 0);
      c.fillStyle = rgba('--ink', 1); c.fillRect(0, 0, W, H);
      c.strokeStyle = rgba('--cobalt', .16); c.lineWidth = .7;
      for (var y = 0; y < H; y += 9) {
        c.beginPath();
        for (var x = 0; x <= W; x += 12) { var yy = y + Math.sin(x / 110 + y / 60) * 3 + Math.sin(x / 41) * 1.5; if (x) c.lineTo(x, yy); else c.moveTo(x, yy); }
        c.stroke();
      }
      curve(c, wm.x, wm.cy, wm.s * 1.05, FAM[0], 12, .45);
      curve(c, wm.x, wm.cy, wm.s * .95, FAM[1], 10, .35);
      curve(c, wm.x, wm.cy, wm.s * .62, FAM[4], 8, .3);
      curve(c, sat.x, sat.cy, sat.s * 1.2, FAM[3], 8, .35);
      c.strokeStyle = rgba('--blue', .45); c.beginPath(); c.arc(wm.x, wm.cy, wm.s * 1.2, 0, TAU); c.stroke();
      c.beginPath(); c.arc(wm.x, wm.cy, wm.s * 1.28, 0, TAU); c.stroke();
      /* watermark: keystone shape filled with fine concentric rulings */
      var sz = Math.ceil(wm.s * 2), m = doc.createElement('canvas'); m.width = m.height = sz; wmCv = m;
      var k = m.getContext('2d'), u24 = wm.s / 24;
      k.translate(sz / 2, sz / 2); k.scale(u24, u24); k.translate(-24, -24);
      k.fillStyle = k.strokeStyle = '#fff'; k.lineWidth = 4.9; k.lineJoin = 'miter';
      k.beginPath(); k.moveTo(8, 43); k.lineTo(24, 5); k.lineTo(40, 43); k.stroke(); k.fillRect(19, 26, 10, 10);
      k.setTransform(1, 0, 0, 1, 0, 0);
      var rg = doc.createElement('canvas'); rg.width = rg.height = sz; var rc = rg.getContext('2d');
      rc.strokeStyle = rgba('--ice', 1); rc.lineWidth = 1.2;
      for (var r = 2; r < sz; r += 3.2) { rc.beginPath(); rc.arc(sz / 2, sz / 2, r, 0, TAU); rc.stroke(); }
      k.globalCompositeOperation = 'source-in'; k.drawImage(rg, 0, 0);
      c.globalAlpha = .55; c.drawImage(m, wm.x - sz / 2, wm.cy - sz / 2); c.globalAlpha = 1;
    }
    function draw2d(lx, ly) {
      var c = ctx2; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(cache, 0, 0);
      c.setTransform(px, 0, 0, px, 0, 0);
      var a = Lamp.on; if (a < .02) return;
      var g = c.createRadialGradient(lx, ly, 0, lx, ly, 190);
      g.addColorStop(0, rgba('--ice', .2 * a)); g.addColorStop(1, rgba('--ice', 0));
      c.fillStyle = g; c.fillRect(lx - 190, ly - 190, 380, 380);
      if (wmCv) {
        c.save(); c.beginPath(); c.arc(lx, ly, 150, 0, TAU); c.clip(); c.globalAlpha = .75 * a;
        c.drawImage(wmCv, wm.x - wmCv.width / 2, wm.cy - wmCv.height / 2); c.restore();
      }
    }

    /* ----- per frame ----- */
    function draw(now, hr) {
      if (mode === 'none') return;
      var still = reduce();
      if (!t0) t0 = now;
      var lx = Lamp.x - hr.left, ly = Lamp.y - hr.top;
      if (mode === '2d') { draw2d(lx, ly); return; }
      if (!gl) return;
      gl.uniform1f(U.uTime, still ? 40 : now / 1000 + 20);
      gl.uniform2f(U.uLamp, lx, H - ly);
      gl.uniform1f(U.uLampR, 190);
      gl.uniform1f(U.uLampOn, Lamp.on);
      gl.uniform1f(U.uIntro, still ? 1 : clamp((now - t0) / 2200, 0, 1));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      /* adaptive resolution: drop the render scale if the GPU cannot hold ~45fps */
      if (!still && lastDraw) {
        var dt = now - lastDraw;
        if (dt > 26 && dt < 200) { slow++; fast = 0; } else if (dt < 19) { fast++; slow = Math.max(0, slow - 1); }
        if (slow > 40 && q > .55) { q = Math.max(.55, q - .15); slow = 0; layout(); }
      }
      lastDraw = now;
    }

    /* tokens or language changed: new palette uniforms, new microtext texture, new 2D cache */
    function retheme() {
      if (gl) { setPalette(); uploadTex(); } else if (mode === '2d') build2d();
      kick();
    }
    var started = false;
    function init() {
      if (started) return; /* the GL context, observers and the frame loop exist exactly once */
      started = true;
      if (!initGL()) { if (gl === null && cv.getContext) { freshCanvas(); ctx2 = cv.getContext('2d'); mode = ctx2 ? '2d' : 'none'; } }
      if ((window.devicePixelRatio || 1) > 1.25) q = .8;
      layout();
      if ('ResizeObserver' in window) new ResizeObserver(function () { layout(); }).observe(sec);
      else window.addEventListener('resize', layout);
      new IntersectionObserver(function (es) { heroVisible = es[0].isIntersecting; if (heroVisible) kick(); }).observe(sec);
      if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { if (gl) { uploadTex(); kick(); } });
    }
    return { sec: sec, wm: wm, init: init, layout: layout, draw: draw, retheme: retheme };
  })();

  /* ---------- render: idempotent, runs on language change and on OPT.refresh() ---------- */
  var firstRender = true;
  function render() {
    S = window.SITE || {};
    readPalette();
    applyPattern();
    applyStatic();
    var P = S.profile || {}, A = S.about || {};
    var domains = arr(S.domains), projects = visibleProjects(), log = arr(S.log);
    var priceList = arr(S.services).filter(function (s) { return s && s.visible !== false && s.inPriceList; });
    var items = est.items();
    var hasText = !!(T(A.p1) || T(A.p2));
    var avail = {
      about: hasText || !!(str(P.years).trim() || str(P.erpApps).trim()),
      skills: domains.length > 0,
      projects: projects.length > 0,
      log: log.length > 0 || arr(S.courses).length > 0 || arr(S.languages).length > 0,
      services: priceList.length > 0 || items.length > 0,
      contact: true
    };
    var sec = applySections(avail);
    renderNav(sec.vis);

    /* hero: calls to action only when their target exists */
    $('#ctaEst').hidden = !(items.length > 0 && sec.shown.services);
    $('#ctaProj').hidden = !sec.shown.projects;
    var on = !(S.status && S.status.on === false) && !!T(S.status && S.status.available);
    $$('.avail').forEach(function (a) { a.hidden = !on; });

    /* about */
    $$('.about-text p').forEach(function (p) { p.hidden = !p.textContent; });
    $('.about-text').hidden = !hasText;
    setFact('factYears', P.years); setFact('factApps', P.erpApps);
    var noFacts = $('[data-fact="years"]').hidden && $('[data-fact="apps"]').hidden;
    $('#facts').hidden = noFacts;
    $('.about-grid').classList.toggle('solo', noFacts || !hasText);

    renderSkills(domains);
    renderProjects(projects);
    renderLog(log);
    renderServices(priceList);
    renderEstimator(items);
    renderContact();
    fillMicro();
    $('#langBtn').setAttribute('lang', OPT.lang === 'ar' ? 'en' : 'ar');
    if (!firstRender) Hero.retheme();
    firstRender = false;
    Hero.layout();
  }

  /* ---------- boot ---------- */
  initSections(); buildBraid();
  setupDialog(); setupHeader(); setupPointer(); setupObservers();
  readPalette();
  est = SHELL.estimator();
  Hero.init();
  OPT.on(render);
  est.on(updateEst);
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', function () { kick(); });
  Lamp.tx = Lamp.x; Lamp.ty = Lamp.y;
  kick();
})();
