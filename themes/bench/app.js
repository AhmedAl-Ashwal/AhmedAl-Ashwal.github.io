/* Signal Bench: oscilloscope portfolio. Classic script, no dependencies.
 * Every string comes from window.SITE (re-read on each render) or SHELL.ui; render() is idempotent and
 * subscribed with OPT.on, so OPT.refresh() never duplicates DOM, listeners, timers or animation loops. */
(function () {
  'use strict';
  var OPT = window.OPT, SHELL = window.SHELL;
  var S = window.SITE || {};
  var TAU = Math.PI * 2;
  var NS = 'http://www.w3.org/2000/svg';
  var mqRM = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mqCoarse = window.matchMedia('(pointer: coarse)');
  var RM = mqRM.matches;
  var booted = false;
  var statics = []; // knobs built once whose labels follow the language
  var SECTION_IDS = ['about', 'skills', 'projects', 'log', 'services', 'contact'];

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function sv(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) { if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]); }
    if (parent) parent.appendChild(n);
    return n;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function frac(v) { return v - Math.floor(v); }
  function get(path) { return path.split('.').reduce(function (o, k) { return o && o[k]; }, S); }
  function T(o) { var v = OPT.t(o); return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : ''; }
  function u(k) { return SHELL.ui(k); }
  /* common string from SITE.ui when the owner defined it, else the theme default */
  function cu(siteKey, themeKey) { var v = S.ui && S.ui[siteKey] ? T(S.ui[siteKey]) : ''; return v || u(themeKey); }
  function arr(o) {
    var a = o;
    if (o && !Array.isArray(o)) a = Array.isArray(o[OPT.lang]) && o[OPT.lang].length ? o[OPT.lang] : o.en;
    return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x; }) : [];
  }
  function ease(k) { return 1 - Math.pow(1 - k, 3); }
  function safeUrl(x) { return /^https?:\/\//i.test(String(x || '')) ? String(x) : ''; }
  function digitsOnly(x) { return String(x || '').replace(/\D/g, ''); }
  function hostOf(url) { return String(url || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, ''); }
  /* keep digit runs and numeric ranges in left-to-right order inside right-to-left text */
  function bidiNum(str) {
    if (OPT.lang !== 'ar') return str;
    return String(str).replace(/\d[\d.,]*(?:\s-\s\d[\d.,]*)?/g, function (m) { return '⁦' + m + '⁩'; });
  }

  /* ---------- palette: read from the CSS tokens so the admin colours drive the canvases too ---------- */
  var PAL = {};
  function hex2rgb(h) {
    h = String(h).trim().replace('#', '');
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    var n = parseInt(h.slice(0, 6), 16);
    return isNaN(n) ? [0, 0, 0] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mixHex(a, b, t) {
    var A = hex2rgb(a), B = hex2rgb(b);
    return 'rgb(' + [0, 1, 2].map(function (i) { return Math.round(A[i] + (B[i] - A[i]) * t); }).join(',') + ')';
  }
  function readPalette() {
    var cs = window.getComputedStyle(document.documentElement);
    function g(name, d) { var v = String(cs.getPropertyValue(name)).trim(); return /^#[0-9a-f]{3,8}$/i.test(v) ? v : d; }
    PAL.ph = g('--ph', '#6E95F0'); PAL.ice = g('--ph-ice', '#B9CCF8'); PAL.dim = g('--ph-dim', '#3A5FB8');
    PAL.core = mixHex(PAL.ph, PAL.ice, 0.8);
    PAL.traces = [PAL.ph, PAL.core, mixHex(PAL.dim, PAL.ph, 0.45), mixHex(PAL.ice, '#ffffff', 0.23), mixHex(PAL.ph, PAL.ice, 0.36), PAL.dim, mixHex(PAL.ph, PAL.ice, 0.93), mixHex(PAL.dim, PAL.ph, 0.7)];
  }
  readPalette();

  /* ---------- animation loop shared by every scope ---------- */
  var scopes = [], running = false, lastT = 0;
  function needsFrame() {
    for (var i = 0; i < scopes.length; i++) {
      if (scopes[i].visible && (!RM || scopes[i].dirty)) return true;
    }
    return false;
  }
  function frame(now) {
    var dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    for (var i = 0; i < scopes.length; i++) {
      var s = scopes[i];
      if (s.visible && (!RM || s.dirty)) { s.dirty = false; s.render(now / 1000, dt); }
    }
    if (needsFrame()) requestAnimationFrame(frame); else running = false;
  }
  function wake() {
    if (running) return;
    running = true; lastT = performance.now();
    requestAnimationFrame(frame);
  }
  function anim(dur, step, done) {
    if (RM || dur <= 0) { step(1); if (done) done(); return { cancel: function () {} }; }
    var t0 = performance.now(), id = 0, dead = false;
    function f(n) {
      if (dead) return;
      var k = Math.min(1, (n - t0) / dur);
      step(k);
      if (k < 1) id = requestAnimationFrame(f); else if (done) done();
    }
    id = requestAnimationFrame(f);
    return { cancel: function () { dead = true; cancelAnimationFrame(id); } };
  }

  /* ---------- Scope: graticule canvas + trace canvas ---------- */
  function Scope(host, draw) {
    var self = this;
    this.host = host; this.drawFn = draw;
    this.gc = $('.gridc', host); this.tc = $('.trace', host);
    this.gx = this.gc.getContext('2d'); this.tx = this.tc.getContext('2d');
    this.visible = false; this.dirty = true;
    this.W = 0; this.H = 0; this.w = 0; this.ux = 1; this.uy = 1; this.dpr = 1;
    scopes.push(this);
    if (window.ResizeObserver) new ResizeObserver(function () { self.resize(); }).observe(host);
    new IntersectionObserver(function (es) {
      self.visible = es[es.length - 1].isIntersecting;
      host.classList.toggle('vis', self.visible);
      if (self.visible) { self.dirty = true; wake(); }
    }, { rootMargin: '60px' }).observe(host);
    this.resize();
  }
  Scope.prototype.touch = function () { this.dirty = true; wake(); };
  Scope.prototype.resize = function () {
    var r = this.host.getBoundingClientRect();
    var w = Math.round(r.width), h = Math.round(r.height);
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr; this.w = w;
    this.W = this.gc.width = this.tc.width = Math.round(w * dpr);
    this.H = this.gc.height = this.tc.height = Math.round(h * dpr);
    this.ux = this.W / 10; this.uy = this.H / 8;
    this.drawGrid();
    this.touch();
  };
  Scope.prototype.drawGrid = function () {
    var g = this.gx, W = this.W, H = this.H, ux = this.ux, uy = this.uy, dpr = this.dpr, i, j, p;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.lineWidth = Math.max(1, Math.round(dpr));
    g.strokeStyle = 'rgba(140,165,220,0.12)';
    g.beginPath();
    for (i = 1; i < 10; i++) { p = Math.round(i * ux) + 0.5; g.moveTo(p, 0); g.lineTo(p, H); }
    for (j = 1; j < 8; j++) { p = Math.round(j * uy) + 0.5; g.moveTo(0, p); g.lineTo(W, p); }
    g.stroke();
    g.strokeStyle = 'rgba(150,175,230,0.30)';
    g.beginPath();
    p = Math.round(5 * ux) + 0.5; g.moveTo(p, 0); g.lineTo(p, H);
    p = Math.round(4 * uy) + 0.5; g.moveTo(0, p); g.lineTo(W, p);
    g.stroke();
    g.strokeStyle = 'rgba(150,175,230,0.34)';
    g.beginPath();
    var cx = Math.round(5 * ux) + 0.5, cy = Math.round(4 * uy) + 0.5, tk = 0.07 * uy;
    for (i = 0; i <= 50; i++) { p = Math.round(i * ux / 5) + 0.5; g.moveTo(p, cy - tk * (i % 5 ? 1 : 1.6)); g.lineTo(p, cy + tk * (i % 5 ? 1 : 1.6)); }
    for (j = 0; j <= 40; j++) { p = Math.round(j * uy / 5) + 0.5; g.moveTo(cx - tk * (j % 5 ? 1 : 1.6), p); g.lineTo(cx + tk * (j % 5 ? 1 : 1.6), p); }
    g.stroke();
  };
  Scope.prototype.begin = function (fade) {
    var c = this.tx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (fade >= 1) c.clearRect(0, 0, this.W, this.H);
    else {
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = 'rgba(0,0,0,' + fade.toFixed(3) + ')';
      c.fillRect(0, 0, this.W, this.H);
      c.globalCompositeOperation = 'source-over';
    }
    return c;
  };
  /* Stroke y = fn(x, i) over x in [x0, x1] divisions; glow passes only for the active trace. */
  Scope.prototype.strokeFn = function (fn, o) {
    var c = this.tx, dpr = this.dpr, a = o.x0 == null ? -5 : o.x0, b = o.x1 == null ? 5 : o.x1;
    var N = Math.max(80, Math.min(640, Math.round(this.w / 1.4)));
    if (b - a < 0.02) return;
    var al = o.alpha == null ? 1 : o.alpha;
    c.beginPath();
    for (var i = 0; i <= N; i++) {
      var x = a + (b - a) * i / N, y = fn(x, i);
      var X = this.W / 2 + x * this.ux, Y = this.H / 2 - y * this.uy;
      if (i) c.lineTo(X, Y); else c.moveTo(X, Y);
    }
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.setLineDash(o.dash ? o.dash.map(function (d) { return d * dpr; }) : []);
    c.strokeStyle = o.color;
    if (o.glow) {
      c.globalAlpha = 0.07 * al; c.lineWidth = 11 * dpr; c.stroke();
      c.globalAlpha = 0.2 * al; c.lineWidth = 4.6 * dpr; c.stroke();
    }
    c.globalAlpha = al; c.strokeStyle = o.core || o.color; c.lineWidth = (o.width || 1.8) * dpr; c.stroke();
    c.globalAlpha = 1; c.setLineDash([]);
  };
  Scope.prototype.render = function (t, dt) { this.drawFn(this, t, dt); };

  /* ---------- waveform library (p in cycles, returns about -1..1) ---------- */
  var BITS = [1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1];
  var SH = [
    function harm(p) { var x = p * TAU; return (Math.sin(x) * 0.7 + Math.sin(3 * x + 0.5) * 0.25 + Math.sin(5 * x) * 0.12) / 0.95; },
    function sqr(p) { return Math.tanh(4 * Math.sin(p * TAU)); },
    function tri(p) { var q = ((p + 0.25) % 1 + 1) % 1; return 1 - 4 * Math.abs(q - 0.5); },
    function saw(p) { var q = ((p + 0.5) % 1 + 1) % 1; return 2 * q - 1; },
    function bits(p) { return BITS[Math.floor(frac(p) * 12) % 12] ? 1 : -1; },
    function am(p) { return Math.sin(p * TAU * 6) * (0.5 + 0.5 * Math.cos(p * TAU)) * 1.15; },
    function rnd(p) { var x = p * TAU; return (Math.sin(x * 3) + Math.sin(x * 5 + 1) * 0.8 + Math.sin(x * 9 + 2) * 0.6 + Math.sin(x * 14 + 0.5) * 0.3) / 2.1; },
    function ring(p) { var q = frac(p); return Math.exp(-4 * q) * Math.sin(q * TAU * 7) * 1.15; }
  ];
  var CYC = [2.2, 2, 2.2, 2.2, 2, 2.4, 1.6, 2.6]; // cycles across the screen for each project shape
  function wavePath(fn, cycles, w, h, pad, n) {
    var d = '';
    for (var i = 0; i <= n; i++) {
      var x = pad + (w - 2 * pad) * i / n, y = h / 2 - (h / 2 - pad) * 0.9 * fn(cycles * i / n);
      d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    return d;
  }
  function sparkline(idx, w, h, cycles, cls) {
    var s = sv('svg', { viewBox: '0 0 ' + w + ' ' + h, 'aria-hidden': 'true', focusable: 'false', 'class': cls || 'spark' });
    sv('path', { d: wavePath(SH[idx], cycles, w, h, 2, 90), fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linejoin': 'round' }, s);
    return s;
  }

  /* ---------- reveal on scroll (IntersectionObserver only) ---------- */
  var revealIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      revealIO.unobserve(e.target);
      if (e.target._onin) e.target._onin();
    });
  }, { threshold: 0.06, rootMargin: '0px 0px -4% 0px' });
  function rv(node, i) {
    node.classList.add('rv');
    node.style.setProperty('--i', i || 0);
    if (booted) node.classList.add('in'); else revealIO.observe(node);
    return node;
  }

  /* ---------- detented rotary knob (role=slider) ---------- */
  var kid = 0;
  function Knob(o) {
    var self = this;
    this.o = o; this.n = Math.max(1, o.n | 0); this.i = clamp(o.idx || 0, 0, this.n - 1); this.acc = 0;
    this.tn = Math.min(this.n, 41); // drawn detents (the value range can be larger)
    var root = this.root = el('div', 'kn');
    root.setAttribute('role', 'slider');
    root.setAttribute('aria-valuemin', '0'); root.setAttribute('aria-valuemax', String(this.n - 1));
    var s = this.svg = sv('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true', focusable: 'false' }, root);
    var id = 'kg' + (++kid), defs = sv('defs', {}, s);
    var gr = sv('radialGradient', { id: id, cx: '38%', cy: '30%', r: '85%' }, defs);
    sv('stop', { offset: '0', 'stop-color': '#3d4454' }, gr);
    sv('stop', { offset: '0.6', 'stop-color': '#1f242e' }, gr);
    sv('stop', { offset: '1', 'stop-color': '#12151b' }, gr);
    this.ticks = [];
    for (var i = 0; i < this.tn; i++) {
      var a = this.angT(i) * Math.PI / 180, sn = Math.sin(a), cs = Math.cos(a);
      this.ticks.push(sv('line', { x1: 60 + 46 * sn, y1: 60 - 46 * cs, x2: 60 + 55 * sn, y2: 60 - 55 * cs, 'class': 'kt' }, s));
    }
    sv('circle', { cx: 60, cy: 60, r: 41, 'class': 'kbz' }, s);
    sv('circle', { cx: 60, cy: 60, r: 36, fill: 'url(#' + id + ')', 'class': 'kbody' }, s);
    sv('circle', { cx: 60, cy: 60, r: 36, 'class': 'kknurl' }, s);
    sv('circle', { cx: 60, cy: 60, r: 25, 'class': 'kcap' }, s);
    this.rot = sv('g', { 'class': 'rot' }, s);
    sv('line', { x1: 60, y1: 30, x2: 60, y2: 47, 'class': 'kptr' }, this.rot);
    this.setDisabled(!!o.disabled);
    this.paint();

    root.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || self.disabled) return;
      try { root.setPointerCapture(e.pointerId); } catch (x) { /* capture unsupported */ }
      root.classList.add('drag');
      root.focus({ preventScroll: true });
      self.fromPointer(e);
      e.preventDefault();
    });
    root.addEventListener('pointermove', function (e) { if (root.classList.contains('drag')) self.fromPointer(e); });
    function end() { root.classList.remove('drag'); }
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('keydown', function (e) {
      if (self.disabled) return;
      var d = 0, pg = Math.max(3, Math.round(self.n / 10));
      switch (e.key) {
        case 'ArrowRight': case 'ArrowUp': d = 1; break;
        case 'ArrowLeft': case 'ArrowDown': d = -1; break;
        case 'PageUp': d = pg; break;
        case 'PageDown': d = -pg; break;
        case 'Home': e.preventDefault(); self.set(0); return;
        case 'End': e.preventDefault(); self.set(self.n - 1); return;
        default: return;
      }
      e.preventDefault(); self.set(self.i + d);
    });
    root.addEventListener('wheel', function (e) {
      if (self.disabled || document.activeElement !== root) return; // never hijack page scroll unless the knob is focused
      e.preventDefault();
      self.acc += e.deltaY;
      if (Math.abs(self.acc) >= 40) { self.set(self.i + (self.acc < 0 ? 1 : -1)); self.acc = 0; }
    }, { passive: false });
  }
  Knob.prototype.ang = function (i) { return this.n > 1 ? -135 + 270 * i / (this.n - 1) : 0; };
  Knob.prototype.angT = function (j) { return this.tn > 1 ? -135 + 270 * j / (this.tn - 1) : 0; };
  Knob.prototype.setDisabled = function (d) {
    this.disabled = !!d;
    this.root.tabIndex = d ? -1 : 0;
    if (d) this.root.setAttribute('aria-disabled', 'true'); else this.root.removeAttribute('aria-disabled');
    this.root.classList.toggle('dis', !!d);
  };
  Knob.prototype.fromPointer = function (e) {
    var r = this.root.getBoundingClientRect();
    var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    if (dx * dx + dy * dy < 64) return;
    var a = clamp(Math.atan2(dx, -dy) * 180 / Math.PI, -135, 135);
    this.set((a + 135) / 270 * (this.n - 1));
  };
  Knob.prototype.paint = function () {
    this.rot.style.transform = 'rotate(' + this.ang(this.i) + 'deg)';
    var on = this.n > 1 ? Math.round(this.i * (this.tn - 1) / (this.n - 1)) : 0;
    for (var j = 0; j < this.tn; j++) this.ticks[j].classList.toggle('on', j === on);
    this.root.setAttribute('aria-valuenow', String(this.i));
    if (this.o.after) this.o.after(this.i);
  };
  Knob.prototype.tick = function () {
    if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) {
      try { navigator.vibrate(6); } catch (x) { /* ignore */ }
    }
    if (RM || !this.svg.animate) return;
    this.svg.animate([{ transform: 'scale(1)' }, { transform: 'scale(.93)' }, { transform: 'scale(1.025)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
  };
  Knob.prototype.set = function (i, silent) {
    i = clamp(Math.round(i), 0, this.n - 1);
    if (i === this.i) return;
    this.i = i; this.paint();
    if (!silent) { this.tick(); if (this.o.onChange) this.o.onChange(i); }
  };
  /* labelled knob cell: label above, value readout below, optional legend. host is an element. */
  function mkKnob(host, o) {
    var k = null, legend = null;
    host.textContent = '';
    host.className = 'kcell' + (o.cls ? ' ' + o.cls : '');
    var lab = el('div', 'kl'), val = el('div', 'kv mono');
    val.dir = o.dir || 'ltr';
    function upd() {
      if (!k) return;
      var txt = o.text(k.i);
      val.textContent = txt;
      k.root.setAttribute('aria-valuetext', o.vtext ? o.vtext(k.i) : txt);
      if (legend) legend.forEach(function (n, j) { n.classList.toggle('on', j === k.i); });
    }
    k = new Knob({ n: o.n, idx: o.idx, disabled: o.disabled, onChange: o.onChange, after: upd });
    host.appendChild(lab); host.appendChild(k.root); host.appendChild(val);
    if (o.legend) {
      var lg = el('div', 'klg');
      legend = o.legend.map(function (t) { return lg.appendChild(el('span', '', t)); });
      host.appendChild(lg);
    }
    k.lbl = function () {
      lab.textContent = o.label();
      if (o.tag) lab.appendChild(el('span', 'kg mono', o.tag));
      k.root.setAttribute('aria-label', o.aria ? o.aria() : o.label() + (o.tag ? ' ' + o.tag : ''));
      upd();
    };
    k.cell = host; k.val = val;
    k.lbl();
    return k;
  }

  /* ---------- seven-segment readout (cell count follows the number) ---------- */
  var SEGP = {
    a: '8,3 32,3 36,7 32,11 8,11 4,7', b: '36,9 40,13 40,29 36,33 32,29 32,13', c: '36,37 40,41 40,57 36,61 32,57 32,41',
    d: '8,59 32,59 36,63 32,67 8,67 4,63', e: '4,37 8,41 8,57 4,61 0,57 0,41', f: '4,9 8,13 8,29 4,33 0,29 0,13', g: '8,31 32,31 36,35 32,39 8,39 4,35'
  };
  var SEGM = { '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '' };
  function Seg(host) { this.host = host; this.cells = 0; this.d = []; this.cur = ''; }
  Seg.prototype.ensure = function (cells) {
    if (cells === this.cells) return;
    this.host.textContent = ''; this.d = []; this.cur = ''; this.cells = cells;
    for (var c = 0; c < cells; c++) {
      var s = sv('svg', { viewBox: '-1 0 42 70', 'aria-hidden': 'true', focusable: 'false' }), o = {};
      'abcdefg'.split('').forEach(function (k) { o[k] = sv('polygon', { points: SEGP[k] }, s); });
      this.host.appendChild(s); this.d.push(o);
      var left = cells - 1 - c;
      if (left > 0 && left % 3 === 0) this.host.appendChild(el('i', 'comma'));
    }
  };
  Seg.prototype.set = function (n, dash) {
    var str;
    if (dash) str = new Array(this.cells + 1).join('-');
    else { str = String(Math.max(0, Math.round(n))); while (str.length < this.cells) str = ' ' + str; str = str.slice(-this.cells); }
    if (str === this.cur) return;
    this.cur = str;
    for (var c = 0; c < this.cells; c++) {
      var on = SEGM[str.charAt(c)] || '', o = this.d[c];
      for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) o[k].classList.toggle('on', on.indexOf(k) >= 0); }
    }
  };

  /* ---------- headline: scrambled until the trigger locks ---------- */
  var HL = { el: null, real: null, scr: null, text: '', k: 0, done: false, locked: false, last: 0 };
  HL.init = function () { this.el = $('#h1'); this.real = $('.real', this.el); this.scr = $('.scr', this.el); };
  var G_UP = 'ABCDEFGHJKLMNPQRSTUVWXYZ', G_LO = 'abcdeghmnopqrsuvxyz', G_DG = '0123456789', G_SY = '#%&=+<>', G_AR = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
  HL.glyph = function (ch) { // same class and similar width as the real character, so the line breaks barely move
    var set = OPT.lang === 'ar' ? G_AR : /[A-Z]/.test(ch) ? G_UP : /[a-z]/.test(ch) ? G_LO : /[0-9]/.test(ch) ? G_DG : G_SY;
    return set.charAt(Math.floor(Math.random() * set.length));
  };
  HL.paint = function () {
    var s = this.text, k = Math.floor(this.k), out = s.slice(0, k);
    for (var i = k; i < s.length; i++) out += /[\s.,;:\-]/.test(s.charAt(i)) ? s.charAt(i) : this.glyph(s.charAt(i));
    this.scr.textContent = out;
  };
  HL.finish = function () {
    this.done = true; this.k = this.text.length;
    this.scr.textContent = this.text;
    this.el.classList.add('done');
  };
  HL.setText = function (txt) {
    this.text = txt; this.real.textContent = txt;
    if (RM || this.done) this.finish(); else this.paint();
  };
  HL.setLocked = function (l) {
    this.locked = l;
    this.el.classList.toggle('res', l);
    if (!l && !RM) { this.done = false; this.k = 0; this.el.classList.remove('done'); this.paint(); }
  };
  HL.tick = function (t, dt) {
    if (RM) { if (!this.done) this.finish(); return; }
    if (this.done) return;
    if (!this.locked) { if (t - this.last > 0.06) { this.last = t; this.paint(); } return; }
    this.k += dt * this.text.length / 0.85;
    if (this.k >= this.text.length) { this.finish(); return; }
    if (t - this.last > 0.045) { this.last = t; this.paint(); }
  };

  /* ---------- hero scope: trigger level, lock, free-run noise ---------- */
  var heroSec = $('#top'), heroScreen = $('#heroScreen'), tline = $('#tline'), tHandle = $('#tHandle');
  var rdLevel = $('#rdLevel'), rdState = $('#rdState'), hudState = $('#hudState');
  var HERO = { L: 3.7, target: 3.7, locked: false, noise: 1, phase: 0.2, jump: 0, touched: false, lastInput: 0, ls: '', M: 720, tab: null, lo: 0, hi: 0 };
  (function buildTable() {
    var M = HERO.M, tab = new Float32Array(M + 1), mn = 1e9, mx = -1e9, i;
    function raw(p) { var x = p * TAU; return Math.sin(x) + 0.42 * Math.sin(2 * x + 1.1) + 0.2 * Math.sin(3 * x + 0.4); }
    for (i = 0; i <= M; i++) { tab[i] = raw(i / M); mn = Math.min(mn, tab[i]); mx = Math.max(mx, tab[i]); }
    var amp = 2.2, off = 0.2;
    for (i = 0; i <= M; i++) tab[i] = off + amp * (2 * (tab[i] - mn) / (mx - mn) - 1);
    HERO.tab = tab; HERO.lo = off - amp; HERO.hi = off + amp;
  })();
  function sig1(p) {
    var q = frac(p) * HERO.M, i = Math.floor(q), k = q - i, tab = HERO.tab;
    return tab[i] * (1 - k) + tab[i + 1] * k;
  }
  function sig2(p) { return -3 + 0.62 * Math.tanh(3 * Math.sin(TAU * (2 * p + 0.1))); }
  function crossing(L) {
    var tab = HERO.tab, M = HERO.M;
    for (var i = 0; i < M; i++) { if (tab[i] <= L && tab[i + 1] > L) return (i + (L - tab[i]) / (tab[i + 1] - tab[i])) / M; }
    return null;
  }
  function levelStr(L) { return (L < 0 ? '-' : '+') + Math.abs(L).toFixed(2); }
  function setState() {
    var txt = u(HERO.locked ? 'state.locked' : 'state.armed');
    rdState.textContent = txt; hudState.textContent = txt;
    rdState.classList.toggle('warn', !HERO.locked);
    hudState.classList.toggle('warn', !HERO.locked);
    heroScreen.classList.toggle('locked', HERO.locked);
  }
  var hs = null, trigKnob = null, langKnob = null;
  function heroDraw(s, t, dt) {
    var H = HERO, rate = RM ? 60 : 10;
    H.L += (H.target - H.L) * (1 - Math.exp(-dt * rate));
    var L = H.L, was = H.locked;
    if (!H.locked && L > H.lo + 0.12 && L < H.hi - 0.12) H.locked = true;
    else if (H.locked && (L < H.lo + 0.04 || L > H.hi - 0.04)) H.locked = false;
    var p0 = H.locked ? crossing(L) : null;
    if (H.locked && p0 == null) H.locked = false;
    if (H.locked !== was) { setState(); HL.setLocked(H.locked); }
    H.noise += ((H.locked || RM ? 0 : 1) - H.noise) * (1 - Math.exp(-dt * (H.locked ? 8 : 6)));
    if (H.locked) {
      var d = ((p0 - H.phase + 0.5) % 1 + 1) % 1 - 0.5;
      H.phase += d * (1 - Math.exp(-dt * (RM ? 60 : 16)));
    } else if (!RM) {
      H.phase += dt * 0.9;
      if (t - H.jump > 0.13) { H.jump = t; H.phase += Math.random() * 0.35; }
    }
    var n = H.noise, nz = n * 0.42, ph = H.phase, cyc = 2.2;
    s.begin(RM ? 1 : 1 - Math.pow(0.7, dt * 60));
    s.strokeFn(function (x) {
      var y = sig2(ph + (x + 5) / 10 * cyc);
      return n > 0.01 ? y + (Math.random() - 0.5) * nz * 1.4 : y;
    }, { color: PAL.dim, width: 1.5 });
    s.strokeFn(function (x) {
      var y = sig1(ph + (x + 5) / 10 * cyc);
      return n > 0.01 ? y + (Math.random() - 0.5) * nz * 2 + n * 0.3 * Math.sin(x * 9 + t * 17) : y;
    }, { color: PAL.ph, core: PAL.core, glow: true, width: 1.8 });
    var ls = levelStr(L);
    if (ls !== H.ls) {
      H.ls = ls; rdLevel.textContent = ls;
      trigKnob.set((clamp(L, -4, 4) + 4) / 0.5, true);
    }
    tline.style.transform = 'translate3d(0,' + (-clamp(L, -4, 4) * s.uy / s.dpr).toFixed(1) + 'px,0)';
    HL.tick(t, dt);
  }
  function setTarget(L) {
    HERO.target = clamp(L, -4, 4); HERO.touched = true; HERO.lastInput = performance.now();
    if (hs) hs.touch();
  }
  function levelFromY(y) {
    var r = heroScreen.getBoundingClientRect();
    setTarget(4 - 8 * (y - r.top) / r.height);
  }
  function initHero() {
    HL.init();
    hs = new Scope(heroScreen, heroDraw);
    langKnob = mkKnob($('#kLang'), {
      n: 2, idx: OPT.lang === 'ar' ? 1 : 0, legend: ['CH1 EN', 'CH2 AR'],
      label: function () { return u('knob.input'); }, aria: function () { return u('knob.inputAria'); },
      text: function (i) { return i ? 'CH2 AR' : 'CH1 EN'; },
      onChange: function (i) { OPT.set(i ? 'ar' : 'en'); }
    });
    trigKnob = mkKnob($('#kTrig'), {
      n: 17, idx: 15,
      label: function () { return u('knob.trig'); },
      text: function (i) { return levelStr(-4 + i * 0.5) + ' DIV'; },
      onChange: function (i) { setTarget(-4 + i * 0.5); }
    });
    heroSec.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var r = heroSec.getBoundingClientRect();
      setTarget(3.9 - 7.8 * clamp((e.clientY - r.top) / r.height, 0, 1));
    });
    heroScreen.addEventListener('pointerdown', function (e) { if (e.target !== tHandle && !tHandle.contains(e.target)) levelFromY(e.clientY); });
    tHandle.addEventListener('pointerdown', function (e) {
      try { tHandle.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      tHandle.classList.add('drag'); levelFromY(e.clientY); e.preventDefault();
    });
    tHandle.addEventListener('pointermove', function (e) { if (tHandle.classList.contains('drag')) levelFromY(e.clientY); });
    tHandle.addEventListener('pointerup', function () { tHandle.classList.remove('drag'); });
    tHandle.addEventListener('pointercancel', function () { tHandle.classList.remove('drag'); });
    if (RM) { HERO.L = HERO.target = 0.3; }
    function nudge() {
      if (HERO.locked) return;
      if (!HERO.touched || performance.now() - HERO.lastInput > 3500) { HERO.target = 0.3; hs.touch(); }
    }
    setTimeout(nudge, mqCoarse.matches ? 2400 : 5200);
    setTimeout(nudge, 12000);
    statics.push(langKnob, trigKnob);
  }
  function renderHero() {
    statics.forEach(function (k) { k.lbl(); });
    setState();
    HL.setText(T(get('hero.title')));
    if (langKnob) langKnob.set(OPT.lang === 'ar' ? 1 : 0, true);
  }

  /* ---------- About: count readouts with one pip per unit ---------- */
  function renderMeter(id, value) {
    var node = $(id), str = String(value == null ? '' : value), num = parseInt(str, 10) || 0, plus = /\+/.test(str);
    var nEl = $('.n', node), pips = $('.pips', node), shown = Math.min(num, 40), i;
    node.hidden = !str;
    pips.textContent = '';
    for (i = 0; i < shown; i++) { var pp = el('i'); pp.style.setProperty('--p', i); pips.appendChild(pp); }
    if (plus || num > shown) { var q = el('i', 'open'); q.style.setProperty('--p', shown); pips.appendChild(q); }
    $('.plus', node).textContent = plus ? '+' : '';
    if (node._cnt) node._cnt.cancel();
    node._cnt = null;
    nEl.textContent = RM || node.classList.contains('in') ? String(num) : '0';
    node._onin = function () { node._cnt = anim(900, function (k) { nEl.textContent = String(Math.round(num * ease(k))); }); };
  }
  function renderAbout() {
    var P = S.profile || {};
    renderMeter('#mYears', P.years);
    renderMeter('#mApps', P.erpApps);
    $$('.prose p').forEach(function (p) { p.hidden = !p.textContent; });
  }

  /* ---------- Skills: one toggleable trace per domain on a shared graticule ---------- */
  var SKSHAPE = [0, 1, 2, 3, 4, 6, 7, 5];
  var SK = { on: {}, over: false, hov: -1, tr: [], doms: [], init: false, scope: null };
  function skDraw(s, t, dt) {
    var c = s.begin(1), n = 0, idx = 0, i, N = SK.tr.length;
    for (i = 0; i < N; i++) { if (SK.on[SK.tr[i].id]) n++; }
    var sp = n ? Math.min(1.9, 6.6 / n) : 0.82;
    var gsp = Math.min(0.82, 6.6 / Math.max(1, N)), gamp = Math.min(0.33, gsp * 0.4);
    var kk = 1 - Math.exp(-dt * (RM ? 60 : 9)), kr = 1 - Math.exp(-dt * (RM ? 60 : 5)), roll = RM ? 0 : t * 0.05;
    c.textBaseline = 'middle';
    c.font = Math.round(11 * s.dpr) + 'px "Share Tech Mono", monospace';
    for (i = 0; i < N; i++) {
      var o = SK.tr[i], on = !!SK.on[o.id], hov = SK.hov === i;
      var ta = on ? (SK.hov >= 0 && !hov ? 0.35 : 1) : (hov ? 0.3 : 0);
      o.a += (ta - o.a) * kk;
      o.rev += ((on || hov ? 1 : 0) - o.rev) * kr;
      var y, amp;
      if (SK.over) { y = 0; amp = 1.5; }
      else if (on) { y = ((n - 1) / 2 - idx) * sp; amp = Math.min(0.85, sp * 0.4); }
      else { y = ((N - 1) / 2 - i) * gsp; amp = gamp; }
      if (on) idx++;
      o.y += (y - o.y) * kk; o.amp += (amp - o.amp) * kk;
      if (o.a < 0.02 || o.rev < 0.01) continue;
      (function (o2, on2, hov2, col, i2) {
        s.strokeFn(function (x) { return o2.y + o2.amp * SH[o2.shape]((x + 5) / 10 * o2.cyc + o2.ph + roll); },
          { color: col, alpha: o2.a, glow: on2, width: on2 ? (hov2 ? 2.4 : 1.7) : 1.2, dash: on2 ? null : [5, 4], x0: -4.3, x1: -4.3 + 9.3 * Math.min(1, o2.rev) });
        if (on2 && !SK.over) {
          c.globalAlpha = o2.a; c.fillStyle = col;
          c.fillText('T' + (i2 + 1), 8 * s.dpr, s.H / 2 - o2.y * s.uy);
          c.globalAlpha = 1;
        }
      })(o, on, hov, PAL.traces[i % PAL.traces.length], i);
    }
  }
  function skCount() { var n = 0; SK.tr.forEach(function (o) { if (SK.on[o.id]) n++; }); return n; }
  function skSync() {
    var N = SK.tr.length, n = skCount();
    $('#tagSkills').textContent = N ? n + '/' + N + ' ' + u('sk.active') : '';
    $('#skWarn').hidden = n > 0;
    $('#skMode').textContent = u(SK.over ? 'sk.overlay' : 'sk.spread');
    $('#skOver').setAttribute('aria-pressed', SK.over ? 'true' : 'false');
    ['#skOver', '#skAll', '#skClr'].forEach(function (id) { $(id).disabled = !N; });
    $$('#doms .dom').forEach(function (b, j) {
      if (SK.tr[j]) b.setAttribute('aria-pressed', SK.on[SK.tr[j].id] ? 'true' : 'false');
    });
    SK.scope.touch();
  }
  function buildDoms() {
    var ul = $('#doms'), bySk = {};
    ul.textContent = '';
    (Array.isArray(S.skills) ? S.skills : []).forEach(function (k) {
      if (k && k.id && k.domain) (bySk[k.domain] = bySk[k.domain] || []).push(k);
    });
    SK.doms.forEach(function (d, j) {
      var li = el('li'), b = el('button', 'dom');
      b.type = 'button';
      b.setAttribute('aria-labelledby', 'dl' + j); b.setAttribute('aria-describedby', 'ds' + j);
      li.style.setProperty('--c', PAL.traces[j % PAL.traces.length]);
      var row = el('span', 'drow');
      row.appendChild(el('span', 'tg mono', 'T' + (j + 1)));
      var lb = el('span', 'dl', T(d.label)); lb.id = 'dl' + j;
      row.appendChild(lb);
      row.appendChild(sparkline(SKSHAPE[j % 8], 44, 20, 2, 'spark'));
      b.appendChild(row);
      var sum = el('span', 'sum'), p = el('span', 'sum-in', T(d.summary));
      p.id = 'ds' + j; sum.appendChild(p); b.appendChild(sum);
      b.addEventListener('click', function () { SK.on[d.id] = !SK.on[d.id]; skSync(); });
      b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { SK.hov = j; SK.scope.touch(); } });
      b.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { SK.hov = -1; SK.scope.touch(); } });
      b.addEventListener('focus', function () { if (b.matches(':focus-visible')) { SK.hov = j; SK.scope.touch(); } });
      b.addEventListener('blur', function () { SK.hov = -1; SK.scope.touch(); });
      li.appendChild(b);
      var skills = bySk[d.id];
      if (skills && skills.length) {
        var wrap = el('div', 'dsk'), inner = el('div', 'dsk-in'), sl = el('ul');
        sl.setAttribute('aria-label', u('sk.list') + ': ' + T(d.label));
        skills.forEach(function (k) { sl.appendChild(el('li', '', SHELL.skillName(k.id))); });
        inner.appendChild(sl); wrap.appendChild(inner); li.appendChild(wrap);
      }
      ul.appendChild(li);
      rv(li, j % 8);
    });
  }
  function renderSkills() {
    var doms = (Array.isArray(S.domains) ? S.domains : []).filter(function (d) { return d && d.id; });
    var N = doms.length, gsp = Math.min(0.82, 6.6 / Math.max(1, N)), old = {}, ids = {};
    SK.tr.forEach(function (o) { old[o.id] = o; });
    SK.doms = doms;
    SK.tr = doms.map(function (d, j) {
      ids[d.id] = 1;
      var o = old[d.id] || { id: d.id, a: 0, rev: 0, y: ((N - 1) / 2 - j) * gsp, amp: 0.33 };
      o.shape = SKSHAPE[j % 8]; o.cyc = 1.6 + (j % 4) * 0.4; o.ph = j * 0.37;
      return o;
    });
    if (!SK.init && N) {
      SK.init = true;
      var pre = ['web', 'erp', 'mobile'].filter(function (id) { return ids[id]; });
      if (!pre.length) pre = doms.slice(0, 3).map(function (d) { return d.id; });
      pre.forEach(function (id) { SK.on[id] = true; });
    }
    Object.keys(SK.on).forEach(function (id) { if (!ids[id]) delete SK.on[id]; });
    $('#doms').hidden = !N;
    var emp = $('#skEmpty'); emp.hidden = N > 0; emp.textContent = N ? '' : u('sk.empty');
    buildDoms(); skSync();
  }
  function initSkills() {
    SK.scope = new Scope($('#skScreen'), skDraw);
    $('#skOver').addEventListener('click', function () { SK.over = !SK.over; skSync(); });
    $('#skAll').addEventListener('click', function () { SK.tr.forEach(function (o) { SK.on[o.id] = true; }); skSync(); });
    $('#skClr').addEventListener('click', function () { SK.on = {}; skSync(); });
  }

  /* ---------- Projects: timebase knob, per-project waveform, data sheet ---------- */
  var PJ = { i: 0, from: 0, to: 0, m: 1, tw: null, scope: null, knob: null, list: [] };
  function yrs(y) {
    y = String(y == null ? '' : y);
    return /-\s*$/.test(y) ? y.replace(/\s*-\s*$/, '') + ' - ' + cu('log.present', 'pj.present') : y;
  }
  function pjDraw(s, t) {
    var c = s.begin(1);
    if (!PJ.list.length) { s.strokeFn(function () { return 0; }, { color: PAL.dim, width: 1.4, dash: [6, 5] }); return c; }
    var m = PJ.m, fa = PJ.from % SH.length, fb = PJ.to % SH.length, A = SH[fa], B = SH[fb], ca = CYC[fa], cb = CYC[fb], roll = RM ? 0 : t * 0.05;
    s.strokeFn(function (x) {
      var k = (x + 5) / 10;
      return 0.25 + 2.35 * ((1 - m) * A(k * ca + roll) + m * B(k * cb + roll));
    }, { color: PAL.ph, core: PAL.core, glow: true, width: 1.9 });
    s.strokeFn(function (x) {
      var k = (x + 5) / 10;
      return -3.0 + 0.7 * ((1 - m) * A(k * ca + roll + 0.25) + m * B(k * cb + roll + 0.25));
    }, { color: PAL.dim, width: 1.4 });
    return c;
  }
  function cell(label, value, cls) {
    var d = el('div', 'cell');
    d.appendChild(el('dt', '', label));
    d.appendChild(el('dd', cls || 'mono', String(value == null ? '' : value)));
    return d;
  }
  function hlClass(v) { return 'mono big' + (String(v).length > 7 ? ' long' : ''); }
  function renderProject() {
    var n = PJ.list.length, p = PJ.list[PJ.i], cells = $('#pjCells');
    $('#pjName').textContent = p ? T(p.name) : '';
    $('#pjSum').textContent = p ? T(p.summary) : u('pj.empty');
    $('#pjHudCode').textContent = p ? String(p.code || '') : '';
    var cnt = n ? (PJ.i + 1) + '/' + n : '';
    $('#pjHudN').textContent = cnt; $('#tagProjects').textContent = cnt;
    $('#pjOpen').hidden = !n;
    cells.textContent = '';
    if (p) {
      cells.appendChild(cell(u('pj.code'), p.code, 'mono big'));
      cells.appendChild(cell(u('pj.years'), yrs(p.years), 'mono'));
      cells.appendChild(cell(u('pj.sector'), T(p.sector), 'txt'));
      (Array.isArray(p.highlights) ? p.highlights : []).forEach(function (h) { cells.appendChild(cell(T(h.label), h.value, hlClass(h.value))); });
    }
    $$('#slots .slot').forEach(function (b, j) {
      if (j === PJ.i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    if (dlg.open) { if (n) dlgRender(); else dlg.close(); }
    PJ.scope.touch();
  }
  function selectProject(i) {
    if (i === PJ.i || !PJ.list[i]) return;
    PJ.from = PJ.m < 0.5 ? PJ.from : PJ.to;
    PJ.to = i; PJ.i = i; PJ.m = 0;
    if (PJ.tw) PJ.tw.cancel();
    PJ.tw = anim(520, function (k) { PJ.m = ease(k); PJ.scope.touch(); });
    renderProject();
  }
  function buildSlots() {
    var ul = $('#slots');
    ul.textContent = '';
    ul.hidden = !PJ.list.length;
    PJ.list.forEach(function (p, j) {
      var li = el('li'), b = el('button', 'slot');
      b.type = 'button';
      b.appendChild(sparkline(j % SH.length, 120, 34, CYC[j % SH.length], 'spark'));
      b.appendChild(el('span', 'sc mono', String(p.code || '')));
      b.appendChild(el('span', 'sn', T(p.name)));
      b.appendChild(el('span', 'sm', T(p.sector) + ' | ' + yrs(p.years)));
      b.addEventListener('click', function () { PJ.knob.set(j); openDlg(); });
      li.appendChild(b); ul.appendChild(li);
      rv(li, j % 4);
    });
  }
  var dlg = $('#dlg'), dlgBody = $('#dlgBody');
  function dlgRender(focusAct) {
    var p = PJ.list[PJ.i], n = PJ.list.length;
    if (!p) return;
    dlgBody.textContent = '';
    var head = el('div', 'dh');
    head.appendChild(el('span', 'dcode mono', String(p.code || '') + '  ' + (PJ.i + 1) + '/' + n));
    var x = el('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', cu('projects.close', 'pj.close')); x.dataset.act = 'close';
    var xs = sv('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true', focusable: 'false' }, x);
    sv('path', { d: 'M4 4 16 16M16 4 4 16', stroke: 'currentColor', 'stroke-width': '2', fill: 'none', 'stroke-linecap': 'square' }, xs);
    x.addEventListener('click', function () { dlg.close(); });
    head.appendChild(x);
    dlgBody.appendChild(head);
    var h = el('h2', 'dtitle', T(p.name)); h.id = 'dlgTitle'; dlgBody.appendChild(h);
    var wv = sparkline(PJ.i % SH.length, 240, 56, CYC[PJ.i % SH.length], 'dwave'); wv.setAttribute('preserveAspectRatio', 'none'); dlgBody.appendChild(wv);
    var meta = el('dl', 'dmeta');
    [[cu('projects.role', 'pj.role'), T(p.role), 'txt'], [u('pj.sector'), T(p.sector), 'txt'], [u('pj.years'), yrs(p.years), 'mono']].forEach(function (r) { meta.appendChild(cell(r[0], r[1], r[2])); });
    dlgBody.appendChild(meta);
    dlgBody.appendChild(el('p', 'dsum', T(p.summary)));
    var frag = SHELL.projectDetail(p);
    if (frag && frag.childNodes && frag.childNodes.length) { var fw = el('div', 'dfrag'); fw.appendChild(frag); dlgBody.appendChild(fw); }
    var hl = Array.isArray(p.highlights) ? p.highlights : [];
    if (hl.length) {
      dlgBody.appendChild(el('h3', 'dsub', u('pj.highlights')));
      var hi = el('ul', 'dhi');
      hl.forEach(function (hh) {
        var li = el('li');
        li.appendChild(el('b', 'mono' + (String(hh.value).length > 7 ? ' long' : ''), String(hh.value == null ? '' : hh.value)));
        li.appendChild(el('span', '', T(hh.label)));
        hi.appendChild(li);
      });
      dlgBody.appendChild(hi);
    }
    var stack = Array.isArray(p.stack) ? p.stack : [];
    if (stack.length) {
      dlgBody.appendChild(el('h3', 'dsub', cu('projects.stack', 'pj.stack')));
      var st = el('ul', 'dstack mono');
      stack.forEach(function (id) { st.appendChild(el('li', '', SHELL.skillName(id))); });
      dlgBody.appendChild(st);
    }
    if (n > 1) {
      var nav = el('div', 'dnav');
      [['pj.prev', 'prev', -1], ['pj.next', 'next', 1]].forEach(function (a) {
        var b = el('button', 'btn', u(a[0])); b.type = 'button'; b.dataset.act = a[1];
        b.addEventListener('click', function () { PJ.knob.set((PJ.i + a[2] + n) % n); dlgRender(a[1]); });
        nav.appendChild(b);
      });
      dlgBody.appendChild(nav);
    }
    if (focusAct) { var f = $('[data-act="' + focusAct + '"]', dlgBody); if (f) f.focus(); }
  }
  function openDlg() {
    var p = PJ.list[PJ.i];
    if (!p) return;
    dlgRender();
    if (dlg.open) return;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    document.documentElement.classList.add('lock');
    SHELL.track('project_open', { id: p.id });
  }
  function renderProjects() {
    PJ.list = (Array.isArray(S.projects) ? S.projects : []).filter(function (p) { return p && p.visible !== false; });
    var n = PJ.list.length, host = $('#kProj');
    PJ.i = n ? clamp(PJ.i, 0, n - 1) : 0;
    PJ.from = PJ.to = PJ.i; PJ.m = 1;
    if (PJ.tw) { PJ.tw.cancel(); PJ.tw = null; }
    if (PJ.knob && PJ.knob.n === Math.max(1, n)) {
      PJ.knob.setDisabled(!n); PJ.knob.set(PJ.i, true); PJ.knob.lbl();
    } else {
      PJ.knob = mkKnob(host, {
        n: Math.max(1, n), idx: PJ.i, disabled: !n,
        label: function () { return u('pj.timebase'); }, aria: function () { return u('pj.timebaseAria'); },
        text: function (i) { var p = PJ.list[i]; return p ? (i + 1) + '/' + PJ.list.length + ' ' + (p.code || '') : u('pj.none'); },
        vtext: function (i) { var p = PJ.list[i]; return p ? (p.code || '') + ', ' + T(p.name) : u('pj.none'); },
        onChange: selectProject
      });
    }
    buildSlots(); renderProject();
  }
  function initProjects() {
    PJ.scope = new Scope($('#pjScreen'), pjDraw);
    $('#pjOpen').addEventListener('click', openDlg);
    dlg.addEventListener('close', function () { document.documentElement.classList.remove('lock'); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  }

  /* ---------- Experience: recorded captures on a shared time axis ---------- */
  function ym(str, end) {
    var p = String(str == null ? '' : str).split('-'), y = +p[0], m = p[1] ? +p[1] - 1 : (end ? 11 : 0);
    return y + (m + (end ? 1 : 0)) / 12;
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function extraCol(title, items) {
    var col = el('div', 'xcol'), ul = el('ul');
    col.appendChild(el('h3', '', title));
    items.forEach(function (t) { ul.appendChild(el('li', '', t)); });
    col.appendChild(ul);
    return col;
  }
  function renderLog() {
    var L = (Array.isArray(S.log) ? S.log : []).filter(function (l) { return l && typeof l === 'object'; });
    var wrap = $('#tlWrap'), list = $('#caps'), ex = $('#extras'), now = new Date();
    var tMax = now.getFullYear() + (now.getMonth() + 1) / 12;
    var froms = L.map(function (l) { return ym(l.from, false); }).filter(isFinite);
    var axis = froms.length > 0, tMin = axis ? Math.floor(Math.min.apply(null, froms)) : 0;
    var span = Math.max(1, tMax - tMin), yStep = Math.max(1, Math.ceil((Math.floor(tMax) - tMin + 1) / 10));
    var present = cu('log.present', 'pj.present');
    function pct(v) { return clamp((v - tMin) / span * 100, 0, 100); }
    wrap.textContent = ''; list.textContent = ''; ex.textContent = '';
    wrap.hidden = !axis;
    if (axis) {
      var ax = el('div', 'lane ax');
      ax.appendChild(el('span', 'ln', ''));
      var axt = el('div', 'track');
      for (var y = tMin; y <= Math.floor(tMax); y += yStep) {
        var yl = el('span', 'yt mono', String(y)); yl.style.left = pct(y).toFixed(2) + '%';
        axt.appendChild(yl);
      }
      ax.appendChild(axt); wrap.appendChild(ax);
    }
    L.forEach(function (l, j) {
      var bar = null;
      if (axis) {
        var lane = el('div', 'lane'), track = el('div', 'track');
        lane.appendChild(el('span', 'ln mono', u('log.cap') + ' ' + pad2(j + 1)));
        for (var y2 = tMin; y2 <= Math.floor(tMax); y2 += yStep) {
          var g = el('i', 'yl'); g.style.left = pct(y2).toFixed(2) + '%'; track.appendChild(g);
        }
        var a = ym(l.from, false), b = l.to ? ym(l.to, true) : tMax;
        if (isFinite(a)) {
          if (!isFinite(b)) b = tMax;
          bar = el('span', 'bar' + (l.to ? '' : ' rec'));
          var left = pct(a);
          bar.style.left = left.toFixed(2) + '%';
          bar.style.width = Math.min(100 - left, Math.max(1.2, (b - a) / span * 100)).toFixed(2) + '%';
          track.appendChild(bar);
        }
        lane.appendChild(track); wrap.appendChild(lane);
      }
      var li = el('li', 'cap');
      var top = el('div', 'cap-h');
      top.appendChild(el('span', 'cap-id mono', u('log.cap') + ' ' + pad2(j + 1)));
      if (!l.to) {
        var r = el('span', 'cap-rec mono'); r.appendChild(el('i', 'dot')); r.appendChild(document.createTextNode(u('log.rec')));
        top.appendChild(r);
      }
      li.appendChild(top);
      li.appendChild(el('p', 'cap-time mono', String(l.from == null ? '' : l.from) + ' - ' + (l.to || present)));
      li.appendChild(el('h3', 'cap-t', T(l.title)));
      li.appendChild(el('p', 'cap-o', T(l.org)));
      var pts = arr(l.points);
      if (pts.length) {
        var pl = el('ul', 'cap-pts');
        pts.forEach(function (t) { pl.appendChild(el('li', '', t)); });
        li.appendChild(pl);
      }
      if (bar) {
        li.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') bar.classList.add('hl'); });
        li.addEventListener('pointerleave', function () { bar.classList.remove('hl'); });
      }
      list.appendChild(li);
      rv(li, j % 4);
    });
    var courses = (Array.isArray(S.courses) ? S.courses : []).map(T).filter(Boolean);
    var langs = (Array.isArray(S.languages) ? S.languages : []).map(T).filter(Boolean);
    if (courses.length) ex.appendChild(extraCol(cu('log.courses', 'log.courses'), courses));
    if (langs.length) ex.appendChild(extraCol(cu('log.languages', 'log.languages'), langs));
    $('#tagLog').textContent = L.length ? L.length + ' ' + u('log.captures') : '';
    var emp = $('#logEmpty'); emp.hidden = L.length > 0 || courses.length > 0 || langs.length > 0; emp.textContent = emp.hidden ? '' : u('log.empty');
  }

  /* ---------- Services: price list from SITE.services ---------- */
  function priceNode(s) {
    var p = s.price || {}, w = el('span', 'price');
    w.appendChild(el('span', 'pn mono', bidiNum(SHELL.price(p.min, typeof p.max === 'number' ? p.max : null, p.mode))));
    var un = T(s.unit);
    if (un) w.appendChild(el('span', 'pp', un));
    return w;
  }
  function renderPrices() {
    var list = (Array.isArray(S.services) ? S.services : []).filter(function (s) { return s && s.visible !== false && s.inPriceList; });
    var tb = $('#mtab'), pr = S.pricing || {};
    tb.textContent = '';
    $('#tblWrap').hidden = !list.length;
    var cur = pr.currency || {};
    $('#tagServices').textContent = String(cur.code || '');
    $('#svNote').textContent = [T(pr.notes), T(pr.validity)].filter(Boolean).join(' ');
    if (!list.length) return 0;
    var th = el('thead'), hr = el('tr');
    ['sv.code', 'sv.service', 'sv.range'].forEach(function (k) { var c = el('th', '', u(k)); c.scope = 'col'; hr.appendChild(c); });
    th.appendChild(hr); tb.appendChild(th);
    var body = el('tbody');
    list.forEach(function (s, j) {
      var tr = el('tr'), c = el('th', 'code mono', String(s.code || '')); c.scope = 'row';
      tr.appendChild(c);
      var d = el('td', 'svc'); d.appendChild(el('b', '', T(s.title))); d.appendChild(el('span', '', T(s.text)));
      var badge = T(s.badge);
      if (badge) d.appendChild(el('small', 'badge', badge));
      var inc = (Array.isArray(s.includes) ? s.includes : []).map(T).filter(Boolean);
      if (inc.length) {
        var il = el('ul', 'incl');
        il.setAttribute('aria-label', u('sv.includes'));
        inc.forEach(function (t) { il.appendChild(el('li', '', t)); });
        d.appendChild(il);
      }
      tr.appendChild(d);
      var p = el('td', 'pr'); p.appendChild(priceNode(s)); tr.appendChild(p);
      body.appendChild(tr);
      rv(tr, j % 6);
    });
    tb.appendChild(body);
    return list.length;
  }

  /* ---------- Estimator: knobs, selectors and switches generated from SHELL.estimator().items() ---------- */
  var EST = { sig: '', ctl: [], segMin: null, segMax: null, used: false, dMin: 0, dMax: 0, tw: null, uid: 0 };
  function estUsed() { if (!EST.used) { EST.used = true; SHELL.track('estimator_use'); } }
  function qtyValues(it) {
    var vals = [0], step = Math.max(1, it.step || 1), max = it.qtyMax || 0;
    for (var v = Math.max(1, it.qtyMin || 0); v <= max && vals.length < 500; v += step) vals.push(v);
    return vals;
  }
  function nearest(vals, q) {
    var best = 0;
    for (var i = 1; i < vals.length; i++) { if (Math.abs(vals[i] - q) < Math.abs(vals[best] - q)) best = i; }
    return best;
  }
  function subText(it) { return it.priceLabel + (it.unit ? ' ' + it.unit : ''); }
  function estSet(id, v) { SHELL.estimator().set(id, v); renderEstimator(); }

  function buildQty(it) {
    var host = el('div'), vals = qtyValues(it), id = it.id, n = ++EST.uid, sub = el('div', 'ksub', subText(it)), warn = el('div', 'kwarn', u('est.needs'));
    warn.id = 'esw' + n;
    var kn = mkKnob(host, {
      cls: 'ecell', dir: 'auto', n: vals.length, idx: nearest(vals, it.qty), disabled: it.disabled || vals.length < 2,
      label: function () { return it.title; },
      text: function (i) { return i === 0 ? u('est.off') : String(vals[i]); },
      vtext: function (i) { return it.title + ': ' + (i === 0 ? u('est.off') : vals[i]); },
      onChange: function (i) { estUsed(); estSet(id, vals[i]); }
    });
    warn.hidden = true;
    host.appendChild(sub); host.appendChild(warn);
    return {
      node: host,
      sync: function (cur) {
        kn.set(nearest(vals, cur.qty), true);
        kn.setDisabled(cur.disabled || vals.length < 2);
        if (cur.disabled) kn.root.setAttribute('aria-describedby', 'esw' + n); else kn.root.removeAttribute('aria-describedby');
        warn.hidden = !cur.disabled;
      }
    };
  }
  function buildToggle(it) {
    var host = el('div', 'kcell ecell'), n = ++EST.uid;
    var lab = el('div', 'kl', it.title); lab.id = 'esl' + n;
    var b = el('button', 'sw'); b.type = 'button'; b.setAttribute('role', 'switch'); b.setAttribute('aria-labelledby', 'esl' + n + ' esv' + n);
    var trk = el('span', 'trk'); trk.appendChild(el('span', 'thb')); b.appendChild(trk);
    var val = el('div', 'kv mono', ''); val.id = 'esv' + n; val.dir = 'auto';
    var sub = el('div', 'ksub', subText(it)), warn = el('div', 'kwarn', u('est.needs')); warn.id = 'esw' + n; warn.hidden = true;
    b.addEventListener('click', function () {
      if (b.getAttribute('aria-disabled') === 'true') return;
      estUsed(); estSet(it.id, b.getAttribute('aria-checked') !== 'true');
    });
    host.appendChild(lab); host.appendChild(b); host.appendChild(val); host.appendChild(sub); host.appendChild(warn);
    return {
      node: host,
      sync: function (cur) {
        b.setAttribute('aria-checked', cur.selected ? 'true' : 'false');
        if (cur.disabled) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('aria-describedby', 'esw' + n); }
        else { b.removeAttribute('aria-disabled'); b.removeAttribute('aria-describedby'); }
        val.textContent = cur.selected ? u('est.on') : u('est.off');
        warn.hidden = !cur.disabled;
      }
    };
  }
  function buildChoice(group, members) {
    var host = el('div'), n = ++EST.uid, selId = null;
    var sub = el('div', 'ksub'), warn = el('div', 'kwarn', u('est.needs')); warn.id = 'esw' + n; warn.hidden = true;
    function title(i) { return i ? members[i - 1].title : u('est.none'); }
    var kn = mkKnob(host, {
      cls: 'ecell', dir: 'auto', n: members.length + 1, idx: 0,
      label: function () { return u('est.choose'); }, tag: group,
      text: title, vtext: title,
      onChange: function (i) {
        estUsed();
        if (i === 0) { if (selId) estSet(selId, false); else renderEstimator(); } else estSet(members[i - 1].id, true);
      }
    });
    var opts = el('div', 'opts'), btns = [];
    opts.setAttribute('role', 'group'); opts.setAttribute('aria-label', u('est.choose') + ' ' + group);
    members.forEach(function (m) {
      var b = el('button', 'opt'); b.type = 'button'; b.tabIndex = -1; // the knob is the keyboard control
      b.appendChild(el('span', 'ot', m.title)); b.appendChild(el('span', 'op mono', m.priceLabel));
      b.addEventListener('click', function () {
        if (b.getAttribute('aria-disabled') === 'true') return;
        estUsed();
        estSet(m.id, selId !== m.id);
      });
      opts.appendChild(b); btns.push(b);
    });
    host.appendChild(sub); host.appendChild(opts); host.appendChild(warn);
    return {
      node: host,
      sync: function (byId) {
        var idx = 0, anyDis = false;
        selId = null;
        members.forEach(function (m, j) {
          var cur = byId[m.id];
          if (!cur) return;
          if (cur.selected) { idx = j + 1; selId = m.id; }
          btns[j].setAttribute('aria-pressed', cur.selected ? 'true' : 'false');
          if (cur.disabled) { anyDis = true; btns[j].setAttribute('aria-disabled', 'true'); btns[j].setAttribute('aria-describedby', 'esw' + n); }
          else { btns[j].removeAttribute('aria-disabled'); btns[j].removeAttribute('aria-describedby'); }
        });
        kn.set(idx, true);
        sub.textContent = idx ? subText(byId[members[idx - 1].id] || members[idx - 1]) : '';
        warn.hidden = !anyDis;
      }
    };
  }
  function buildEstCtl(items) {
    var box = $('#estCtl'), groups = {}, done = {};
    box.textContent = ''; EST.ctl = [];
    items.forEach(function (it) { if (it.kind === 'choice') (groups[it.group] = groups[it.group] || []).push(it); });
    items.forEach(function (it) {
      var c;
      if (it.kind === 'choice') {
        if (done[it.group]) return;
        done[it.group] = 1;
        c = buildChoice(it.group, groups[it.group]);
        c.groupIds = groups[it.group].map(function (m) { return m.id; });
      } else {
        c = it.kind === 'quantity' ? buildQty(it) : buildToggle(it);
        c.id = it.id;
      }
      box.appendChild(c.node); EST.ctl.push(c);
    });
  }
  function money(a) { return a.max == null ? SHELL.price(a.min, null, 'from') : SHELL.price(a.min, a.max, a.max > a.min ? 'range' : 'fixed'); }
  function renderEstOut(est) {
    var r = est.result(), out = $('#estOut'), pr = S.pricing || {}, P = S.profile || {};
    var cur = pr.currency ? (T(pr.currency.symbol) || String(pr.currency.code || '')) : '';
    $$('[data-cur]', out).forEach(function (n) { n.textContent = cur; });
    out.classList.toggle('idle', r.empty);
    var emp = $('#estEmpty'); emp.hidden = !r.empty; emp.textContent = r.empty ? (r.label || cu('est.empty', 'est.empty')) : '';
    var tot = $('#estTotal'); tot.hidden = r.empty; tot.textContent = r.empty ? '' : u('est.total') + ': ' + bidiNum(r.label);
    var ul = $('#estLines'); ul.textContent = '';
    ul.hidden = r.empty;
    function line(k, v, cls) {
      var li = el('li', cls || ''); li.appendChild(el('span', 'ek', k)); var b = el('b', 'ev', bidiNum(v)); li.appendChild(b); ul.appendChild(li);
    }
    if (!r.empty) {
      r.lines.forEach(function (l) { line(l.title + (l.qty > 1 ? ' x ' + l.qty : ''), l.label); });
      if (r.discount || r.vat) line(u('est.subtotal'), money({ min: r.subtotal.min, max: r.subtotal.open ? null : r.subtotal.max }));
      if (r.discount) line(T(pr.discount && pr.discount.label) + ' (-' + r.discount.percent + '%)', '- ' + money(r.discount.amount), 'adj');
      if (r.vat) line(T(pr.vat && pr.vat.label) + ' (+' + r.vat.percent + '%)', '+ ' + money(r.vat.amount), 'adj');
    }
    var open = !r.empty && r.total.open, tmin = r.empty ? 0 : r.total.min, tmax = r.empty || open ? tmin : r.total.max;
    var cells = clamp(String(Math.round(Math.max(tmin, tmax))).length, 5, 11);
    EST.segMin.ensure(cells); EST.segMax.ensure(cells);
    if (EST.tw) EST.tw.cancel();
    var a0 = EST.dMin, b0 = EST.dMax;
    EST.tw = anim(a0 === tmin && b0 === tmax ? 0 : 560, function (k) {
      var e = ease(k);
      EST.dMin = a0 + (tmin - a0) * e; EST.dMax = b0 + (tmax - b0) * e;
      EST.segMin.set(EST.dMin);
      if (open) EST.segMax.set(0, true); else EST.segMax.set(EST.dMax);
    });
    var msg = r.empty ? '' : est.message(), email = /^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(P.email || '') ? P.email : '', wan = digitsOnly(P.whatsapp);
    var send = $('#estSend'), wa = $('#estWa'), mail = $('#estMail');
    send.disabled = r.empty; $('#estReset').disabled = r.empty;
    wa.hidden = !wan; mail.hidden = !email;
    [wa, mail].forEach(function (a) { if (r.empty) a.setAttribute('aria-disabled', 'true'); else a.removeAttribute('aria-disabled'); });
    if (r.empty || !wan) wa.removeAttribute('href'); else wa.href = 'https://wa.me/' + wan + '?text=' + encodeURIComponent(msg);
    if (r.empty || !email) mail.removeAttribute('href');
    else mail.href = 'mailto:' + email + '?subject=' + encodeURIComponent(cu('msg.subject', 'est.subject')) + '&body=' + encodeURIComponent(msg.replace(/\r?\n/g, '\r\n'));
    $('#estNote').textContent = $('#tblWrap').hidden ? [T(pr.notes), T(pr.validity)].filter(Boolean).join(' ') : '';
  }
  function renderEstimator() {
    var est = SHELL.estimator(), items = est.items(), box = $('#est');
    box.hidden = !items.length;
    if (!items.length) { EST.sig = ''; EST.ctl = []; $('#estCtl').textContent = ''; return 0; }
    $('#est-h').textContent = T(S.pricing && S.pricing.estimatorTitle) || u('est.title');
    var sig = OPT.lang + '|' + items.map(function (it) {
      return [it.id, it.kind, it.group, it.title, it.unit, it.qtyMin, it.qtyMax, it.step, it.priceLabel].join('~');
    }).join('|');
    if (sig !== EST.sig) { buildEstCtl(items); EST.sig = sig; }
    var byId = {};
    items.forEach(function (it) { byId[it.id] = it; });
    EST.ctl.forEach(function (c) { c.sync(c.groupIds ? byId : byId[c.id] || {}); });
    renderEstOut(est);
    return items.length;
  }
  function renderServices() {
    var nPrice = renderPrices(), nEst = renderEstimator();
    var emp = $('#svEmpty'); emp.hidden = nPrice > 0 || nEst > 0; emp.textContent = emp.hidden ? '' : u('sv.empty');
    $('#ctaEst').hidden = !(nEst > 0 && NAV.want.services);
  }
  function initServices() {
    EST.segMin = new Seg($('#segMin')); EST.segMax = new Seg($('#segMax'));
    EST.segMin.ensure(5); EST.segMax.ensure(5);
    SHELL.estimator().on(renderEstimator);
    $('#estSend').addEventListener('click', function () {
      var est = SHELL.estimator();
      if (est.result().empty) return;
      var m = est.message();
      SHELL.openContact({ subject: cu('msg.subject', 'est.subject'), message: m, estimate: m });
    });
    $('#estWa').addEventListener('click', function () { SHELL.track('cta_whatsapp', { from: 'estimate' }); });
    $('#estMail').addEventListener('click', function () { SHELL.track('cta_email', { from: 'estimate' }); });
    $('#estReset').addEventListener('click', function () { SHELL.estimator().reset(); renderEstimator(); });
  }

  /* ---------- Contact ---------- */
  function setLink(a, href) { if (href) { a.href = href; a.hidden = false; } else { a.removeAttribute('href'); a.hidden = true; } }
  function renderContact() {
    var P = S.profile || {}, wa = digitsOnly(P.whatsapp), email = /^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(P.email || '') ? P.email : '';
    var gh = safeUrl(P.github), li = safeUrl(P.linkedin), tel = String(P.phone || '').replace(/[^\d+]/g, ''), site = safeUrl(P.site);
    setLink($('#cWa'), wa ? 'https://wa.me/' + wa : '');
    setLink($('#cMail'), email ? 'mailto:' + email : '');
    $('#cMsg').textContent = cu('message.button', 'ct.message');
    [['#cGh', gh], ['#cLi', li], ['#cTel', tel ? 'tel:' + tel : ''], ['#cMail2', email ? 'mailto:' + email : '']].forEach(function (x) {
      var a = $(x[0]); setLink(a, x[1]); a.parentNode.hidden = !x[1];
    });
    $('.pv', $('#cGh')).textContent = hostOf(gh); $('.pv', $('#cLi')).textContent = hostOf(li);
    $('#cTelV').textContent = String(P.phone || ''); $('#cMailV').textContent = email;
    var f = $('#fSite'); setLink(f, site); f.textContent = hostOf(site);
  }
  function initContact() {
    $('#cWa').addEventListener('click', function () { SHELL.track('cta_whatsapp'); });
    $('#cMail').addEventListener('click', function () { SHELL.track('cta_email'); });
    $('#cMail2').addEventListener('click', function () { SHELL.track('cta_email'); });
    $('#cMsg').addEventListener('click', function () { SHELL.openContact(); });
  }

  /* ---------- Chrome: channels from SHELL.sections(), text pass, language ---------- */
  var NAV = { cur: '', want: {} };
  function renderChrome() {
    var secs = SHELL.sections().filter(function (s) { return SECTION_IDS.indexOf(s.id) >= 0 && document.getElementById(s.id); });
    var prev = $('#top'), nav = $('#chs');
    NAV.want = {};
    secs.forEach(function (s, i) {
      NAV.want[s.id] = 1;
      var sec = document.getElementById(s.id);
      if (prev.nextElementSibling !== sec) prev.after(sec);
      prev = sec; sec.hidden = false;
      var chip = $('.chip', sec); if (chip) chip.textContent = 'CH' + (i + 1);
    });
    SECTION_IDS.forEach(function (id) { var sec = document.getElementById(id); if (sec && !NAV.want[id]) sec.hidden = true; });
    nav.textContent = '';
    nav.style.setProperty('--n', String(Math.max(1, secs.length)));
    nav.hidden = !secs.length;
    nav.setAttribute('aria-label', u('nav.channels'));
    secs.forEach(function (s, i) {
      var a = el('a'); a.href = '#' + s.id; a.dataset.sec = s.id;
      a.appendChild(el('span', 'c mono', 'CH' + (i + 1))); a.appendChild(el('span', 'l', T(s.label)));
      nav.appendChild(a);
    });
    markNav();
    $$('[data-s]').forEach(function (n) { n.textContent = T(get(n.getAttribute('data-s'))); });
    $$('[data-t]').forEach(function (n) { n.textContent = u(n.getAttribute('data-t')); });
    $('.skip').textContent = cu('skip', 'skip');
    var on = !(S.status && S.status.on === false) && !!T(S.status && S.status.available);
    $('#heroStatus').hidden = !on; $('#contactStatus').hidden = !on;
    $('#ctaProj').hidden = !NAV.want.projects;
    var lb = $('#langBtn');
    lb.textContent = cu('lang.switch', 'lang.btn');
    lb.setAttribute('lang', OPT.lang === 'ar' ? 'en' : 'ar');
    document.title = T(S.profile && S.profile.name) + ' | ' + u('doc.title');
  }
  function markNav() {
    $$('#chs a').forEach(function (a) {
      var on = a.dataset.sec === NAV.cur;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
  }
  function initNav() {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        NAV.cur = e.target.id === 'top' ? '' : e.target.id;
        markNav();
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    ['top'].concat(SECTION_IDS).forEach(function (id) { var n = document.getElementById(id); if (n) io.observe(n); });
    $('#langBtn').addEventListener('click', function () { OPT.toggle(); });
    $('#ctaEst').addEventListener('click', function () { SHELL.track('cta_estimate'); });
  }

  function render() {
    S = window.SITE || {};
    readPalette();
    renderChrome();
    renderHero();
    renderAbout();
    renderSkills();
    renderProjects();
    renderLog();
    renderServices();
    renderContact();
    scopes.forEach(function (s) { s.touch(); });
  }
  function boot() {
    initHero(); initSkills(); initProjects(); initServices(); initContact(); initNav();
    $$('.rv').forEach(function (n) { revealIO.observe(n); });
    OPT.on(render);
    booted = true;
    var onRM = function () {
      RM = mqRM.matches;
      if (RM) { HERO.target = 0.3; HL.finish(); }
      scopes.forEach(function (s) { s.touch(); });
    };
    if (mqRM.addEventListener) mqRM.addEventListener('change', onRM); else if (mqRM.addListener) mqRM.addListener(onRM);
  }
  boot();

})();
