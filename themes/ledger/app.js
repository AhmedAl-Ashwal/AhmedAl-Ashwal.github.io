/* Live Ledger - production theme. Classic script, no dependencies.
 * Visible text comes from window.SITE (read fresh on every render) or SHELL.ui (defaults in ui.js).
 * render() is idempotent: the structure is rebuilt only when the content changed, a language change only rewrites text. */
(function () {
  'use strict';
  var OPT = window.OPT, SHELL = window.SHELL;
  if (!OPT || !SHELL) return;
  var S = window.SITE || {};
  var JMAX = 8; // rows shown in the hero journal (a layout limit; all projects stay in the projects section)
  var KNOWN = ['about', 'skills', 'projects', 'log', 'services', 'contact'];

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)');
  function reduced() { return RM.matches; }
  function h(tag, props, kids) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    (kids || []).forEach(function (c) { if (c) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function icon(d, size, cls) {
    var NS = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('width', size || 16); s.setAttribute('height', size || 16); s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2.4'); p.setAttribute('stroke-linecap', 'square');
    s.appendChild(p); return s;
  }
  var ARROW = 'M3 10h13M11 4l6 6-6 6';
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  var today = (function () { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); })();
  function T(o) { var v = OPT.t(o); return typeof v === 'string' ? v : ''; }
  function TL(o) { var v = OPT.t(o); return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string' && x; }) : []; }
  function u(k, vars) {
    var s = SHELL.ui(k);
    if (vars) Object.keys(vars).forEach(function (n) { s = s.split('{' + n + '}').join(String(vars[n])); });
    return s;
  }
  // Common wording from SITE.ui when the owner has it, otherwise this theme's default.
  function cui(commonKey, themeKey) {
    var v = S.ui && S.ui[commonKey];
    return (v ? T(v) : '') || u(themeKey);
  }
  function safeUrl(v) { return typeof v === 'string' && /^(https?:\/\/|mailto:|tel:)/i.test(v) ? v : ''; }
  function validWa(v) { return typeof v === 'string' && /^\d{5,20}$/.test(v); }
  function validMail(v) { return typeof v === 'string' && /^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(v); }
  function enc(s) { return encodeURIComponent(s); }
  function availOn() { return !!(S.status && S.status.on !== false && T(S.status.available)); }

  /* ---------- timers and bindings (text that follows the language) ---------- */
  var timers = [];
  function later(fn, ms) {
    var id = setTimeout(function () { var i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1); fn(); }, ms);
    timers.push(id); return id;
  }
  var sBinds = [], dBinds = []; // static (index.html) and generated (reset on rebuild)
  function bindTo(list, el, fn) { var f = function () { el.textContent = fn(); }; list.push(f); f(); return el; }
  function bt(el, fn) { return bindTo(dBinds, el, fn); }
  function ba(el, attr, fn) { var f = function () { el.setAttribute(attr, fn()); }; dBinds.push(f); f(); return el; }
  function bl(ul, getList) {
    var f = function () {
      ul.textContent = '';
      getList().forEach(function (t) { ul.appendChild(h('li', { text: t })); });
      ul.hidden = !ul.firstChild;
    };
    dBinds.push(f); f(); return ul;
  }

  /* ---------- odometer ---------- */
  function Odo(el) { this.el = el; this.shape = ''; this.cells = []; }
  Odo.prototype.build = function (text) {
    var el = this.el; el.textContent = ''; this.cells = [];
    var rank = (text.match(/\d/g) || []).length;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (/\d/.test(c)) {
        rank--;
        var strip = h('span', { class: 'od-s' });
        for (var k = 0; k < 10; k++) strip.appendChild(h('span', { text: String(k) }));
        strip.style.setProperty('--k', String(rank));
        el.appendChild(h('span', { class: 'od' }, [strip]));
        this.cells.push({ digit: true, strip: strip });
      } else {
        var n = h('span', { class: 'od-c', text: c }); el.appendChild(n);
        this.cells.push({ digit: false, node: n });
      }
    }
  };
  Odo.prototype.set = function (text, instant) {
    var shape = text.replace(/\d/g, '0');
    if (shape !== this.shape || !this.cells.length) { this.build(text); this.shape = shape; void this.el.offsetWidth; }
    var inst = instant || reduced();
    for (var i = 0; i < text.length; i++) {
      var cell = this.cells[i], c = text.charAt(i);
      if (cell.digit) {
        if (inst) cell.strip.style.transition = 'none';
        cell.strip.style.transform = 'translateY(' + (-Number(c) * 1.1) + 'em)';
        if (inst) { void cell.strip.offsetWidth; cell.strip.style.transition = ''; }
      } else if (cell.node.textContent !== c) cell.node.textContent = c;
    }
  };

  /* ---------- reveal on scroll (IntersectionObserver only) ---------- */
  var onIn = new Map();
  var instantReveal = false; // after the first build, rebuilt blocks appear at once
  var rvIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('in'); rvIO.unobserve(e.target);
      var cb = onIn.get(e.target); if (cb) { onIn.delete(e.target); cb(); }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' });
  function reveal(el, cb) {
    if (instantReveal) { el.classList.add('in'); if (cb) later(cb, 0); return; }
    if (cb) onIn.set(el, cb);
    rvIO.observe(el);
  }

  /* ---------- content selectors ---------- */
  function visibleProjects() { return arr(S.projects).filter(function (p) { return p && typeof p === 'object' && p.visible !== false && p.id != null; }); }
  function priceList() { return arr(S.services).filter(function (s) { return s && s.visible && s.inPriceList; }); }
  function findService(id) { var l = arr(S.services); for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === id) return l[i]; return null; }
  function activeSections() {
    var hasProjects = visibleProjects().length > 0;
    var hasPrices = priceList().length > 0 || SHELL.estimator().items().length > 0;
    var hasLog = arr(S.log).length + arr(S.courses).length + arr(S.languages).length > 0;
    return SHELL.sections().filter(function (s) {
      if (KNOWN.indexOf(s.id) < 0) return false;
      if (s.id === 'projects') return hasProjects;
      if (s.id === 'services') return hasPrices;
      if (s.id === 'skills') return arr(S.domains).length > 0;
      if (s.id === 'log') return hasLog;
      return true;
    });
  }
  function titleOf(id) {
    var t = id === 'contact' ? (S.contact && S.contact.title) : (S.titles && S.titles[id]);
    return T(t) || T(S.nav && S.nav[id]) || id;
  }

  /* ---------- static pieces (index.html) ---------- */
  var nav = $('#nav'), menuBtn = $('#menuBtn'), main = $('#main'), heroSheet = $('.sheet--hero');
  var bandsEl = $('#bands'), heroTitle = $('#heroTitle');
  $$('[data-ui]').forEach(function (el) { bindTo(sBinds, el, function () { return u(el.getAttribute('data-ui')); }); });
  $$('[data-ui-aria]').forEach(function (el) { var f = function () { el.setAttribute('aria-label', u(el.getAttribute('data-ui-aria'))); }; sBinds.push(f); f(); });
  $$('[data-site]').forEach(function (el) {
    bindTo(sBinds, el, function () {
      var o = S; el.getAttribute('data-site').split('.').forEach(function (k) { o = o && o[k]; });
      return T(o);
    });
  });
  bindTo(sBinds, $('#brandName'), function () { return T(S.profile && S.profile.name); });
  var langBtn = $('#langBtn');
  langBtn.addEventListener('click', function () { OPT.toggle(); });
  sBinds.push(function () { langBtn.textContent = u('langBtn'); langBtn.setAttribute('lang', OPT.lang === 'en' ? 'ar' : 'en'); });
  $('#ctaEstimate').addEventListener('click', function () { SHELL.track('cta_estimate'); });

  function setMenu(o) { nav.classList.toggle('open', o); menuBtn.setAttribute('aria-expanded', String(o)); }
  menuBtn.addEventListener('click', function () { setMenu(!nav.classList.contains('open')); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menuBtn.focus(); } });

  /* ---------- hero: full-measure headline bands ---------- */
  function splitLines(text, n) {
    var w = text.trim().split(/\s+/);
    if (w.length <= n) return w;
    var best = null, bestScore = Infinity;
    function score(all) {
      var mx = 0, sq = 0;
      all.forEach(function (l) { mx = Math.max(mx, l.length); sq += l.length * l.length; });
      var sc = mx * 1000 + sq; if (sc < bestScore) { bestScore = sc; best = all; }
    }
    (function rec(i, parts) {
      if (parts.length === n - 1) { score(parts.concat([w.slice(i).join(' ')])); return; }
      for (var j = i + 1; j <= w.length - (n - 1 - parts.length); j++) rec(j, parts.concat([w.slice(i, j).join(' ')]));
    })(0, []);
    return best;
  }
  function bandCount() { return OPT.lang === 'ar' ? 2 : (bandsEl.clientWidth >= 760 ? 2 : 3); }
  var bandsKey = '';
  function renderBands() {
    var text = T(S.hero && S.hero.title).trim();
    var key = OPT.lang + '|' + bandCount() + '|' + text;
    if (key === bandsKey && bandsEl.firstChild) { fitBands(true); return; }
    bandsKey = key;
    bandsEl.textContent = '';
    heroTitle.setAttribute('aria-label', text);
    if (!text) return;
    splitLines(text, bandCount()).forEach(function (l, i) {
      var bt1 = h('span', { class: 'bt' }, [h('span', { class: 'bt-m', text: l }), h('span', { class: 'bt-i', 'aria-hidden': 'true', text: l })]);
      bandsEl.appendChild(h('span', { class: 'band', style: '--i:' + i, 'data-t': l }, [bt1]));
    });
    fitBands(true);
  }
  /* Arabic has no width axis: stretch each line with kashida (tatweel) so it still fills the measure. */
  var NOJOIN = 'اأإآدذرزوؤةىء';
  function kashida(text, n) {
    var pos = [], i;
    for (i = 0; i < text.length - 1; i++) {
      var c = text.charAt(i), nx = text.charAt(i + 1);
      if (/[ء-ي]/.test(c) && NOJOIN.indexOf(c) < 0 && /[ء-ي]/.test(nx)) pos.push(i);
    }
    if (!pos.length || n <= 0) return text;
    var cnt = pos.map(function () { return Math.floor(n / pos.length); });
    for (i = 0; i < n % pos.length; i++) cnt[Math.floor(i * pos.length / (n % pos.length))]++;
    var out = '', pi = 0;
    for (i = 0; i < text.length; i++) { out += text.charAt(i); if (pos[pi] === i) { out += new Array(cnt[pi] + 1).join('ـ'); pi++; } }
    return out;
  }
  function setLine(bt1, txt) { $('.bt-m', bt1).textContent = txt; $('.bt-i', bt1).textContent = txt; }
  function fitBands(fromRender) {
    var W = bandsEl.clientWidth; if (!W) return;
    if (!fromRender && $$('.band', bandsEl).length !== bandCount()) { renderBands(); return; }
    var ar = OPT.lang === 'ar', bands = $$('.band', bandsEl), lh = ar ? 1.3 : 0.92;
    if (!bands.length) return;
    var wide = window.innerWidth > 1100;
    var gridH = $('#heroGrid').offsetHeight; // the journal and copy below the headline
    var B = wide ? Math.max(150, Math.min(360, window.innerHeight - 188 - gridH)) : Math.max(200, Math.min(330, window.innerHeight * 0.4));
    function meas(b, bt1, fs, wd) { b.style.fontSize = fs + 'px'; bt1.style.fontVariationSettings = '"wdth" ' + wd; return bt1.offsetWidth; }
    bands.forEach(function (b) { var t = b.getAttribute('data-t'), bt1 = $('.bt', b); bt1.style.wordSpacing = ''; setLine(bt1, t); });
    if (ar) {
      var maxW = 0;
      bands.forEach(function (b) { maxW = Math.max(maxW, meas(b, $('.bt', b), 100, 100)); });
      var fs = Math.max(30, Math.min(W * 100 / maxW, B / (lh * bands.length)));
      bands.forEach(function (b) {
        var bt1 = $('.bt', b), t = b.getAttribute('data-t');
        var w = meas(b, bt1, fs, 100);
        var tw = meas(b, bt1, fs, 100) && (function () { setLine(bt1, 'ــــــــــ'); var x = bt1.offsetWidth / 10; setLine(bt1, t); return x; })();
        var k = Math.max(0, Math.floor((W - w) / tw));
        setLine(bt1, kashida(t, k)); w = bt1.offsetWidth;
        while (w > W && k > 0) { k--; setLine(bt1, kashida(t, k)); w = bt1.offsetWidth; }
        var spaces = (t.match(/ /g) || []).length, extra = W - w;
        if (extra > 1 && spaces) bt1.style.wordSpacing = (extra / spaces - 0.5) + 'px';
      });
      return;
    }
    var lo = [], hi = [];
    bands.forEach(function (b) {
      var bt1 = $('.bt', b);
      lo.push(100 * W / meas(b, bt1, 100, 125)); hi.push(100 * W / meas(b, bt1, 100, 62));
    });
    function total(sv) { return lo.reduce(function (a, l, i) { return a + (l + sv * (hi[i] - l)) * lh; }, 0); }
    var sv = total(0) >= B ? 0 : total(1) <= B ? 1 : (B - total(0)) / (total(1) - total(0));
    bands.forEach(function (b, i) {
      var bt1 = $('.bt', b), fs2 = lo[i] + sv * (hi[i] - lo[i]);
      var a = 62, z = 125;
      for (var k = 0; k < 12; k++) { var m = (a + z) / 2; if (meas(b, bt1, fs2, m) > W) z = m; else a = m; }
      meas(b, bt1, fs2, a);
    });
  }
  var fitQueued = false;
  function queueFit() { if (fitQueued) return; fitQueued = true; requestAnimationFrame(function () { fitQueued = false; fitBands(); }); }
  var lastW = 0;
  new ResizeObserver(function () { var w = bandsEl.clientWidth; if (w !== lastW) { lastW = w; queueFit(); } }).observe(bandsEl);
  window.addEventListener('resize', queueFit);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', queueFit);
  function bandsReady() { fitBands(); bandsEl.classList.add('ready'); }
  function loadHeroFonts() {
    Promise.all([
      document.fonts.load('800 100px Archivo', 'SYSTEMS'),
      document.fonts.load('900 100px "Noto Kufi Arabic"', 'أنظمة'),
      document.fonts.load('600 12px "Martian Mono"', '2024')
    ]).then(bandsReady, bandsReady);
  }
  if (document.fonts && document.fonts.load) {
    var fontCss = $('link[href*="fonts.googleapis.com"]');
    if (!fontCss || (fontCss.sheet && fontCss.media === 'all')) loadHeroFonts();
    else fontCss.addEventListener('load', function () { setTimeout(loadHeroFonts, 0); });
  }
  setTimeout(function () { if (!bandsEl.classList.contains('ready')) bandsReady(); }, 3000);
  /* warm the Arabic faces in the background so the language toggle does not flash a fallback font */
  window.addEventListener('load', function () {
    setTimeout(function () {
      if (!document.fonts || !document.fonts.load) return;
      document.fonts.load('900 100px "Noto Kufi Arabic"', 'أ');
      document.fonts.load('700 20px "Noto Kufi Arabic"', 'أ');
      document.fonts.load('400 17px "Readex Pro"', 'أ');
    }, 1200);
  });

  /* ---------- stamps, posted state ---------- */
  var postedIds = {}; // project id -> true (kept across rebuilds)
  var lis = {};       // project id -> { hero, entry }
  var PL = [];        // projects shown by the journal, the entries and the voucher
  var postedEl = null;
  function makeStamp() {
    return h('span', { class: 'stamp', 'aria-hidden': 'true' }, [h('span', { class: 'st-w', text: u('posted') }), h('span', { class: 'st-d', text: today })]);
  }
  function slam(host, animate) {
    var s = host.querySelector(':scope > .stamp');
    if (!s) { s = makeStamp(); host.appendChild(s); }
    s.classList.remove('slam'); host.classList.remove('thud');
    if (animate && !reduced()) {
      void s.offsetWidth; s.classList.add('slam'); host.classList.add('thud');
      later(function () { host.classList.remove('thud'); }, 300);
    }
    host.classList.add('is-posted');
  }
  function updateCount() {
    if (!postedEl) return;
    var n = PL.filter(function (p) { return postedIds[p.id]; }).length;
    postedEl.textContent = u('postedOf', { n: n, m: PL.length });
  }
  function markPosted(id, srcLi) {
    var rec = lis[id]; if (!rec) return;
    [rec.hero, rec.entry].forEach(function (li) { if (li) slam(li, li === srcLi); });
    postedIds[id] = true; updateCount();
  }

  /* ---------- voucher dialog ---------- */
  var dlg = $('#voucher'), vSheet = $('.v-sheet', dlg), curId = null, openT = 0, stampT = 0;
  function curProject() { for (var i = 0; i < PL.length; i++) if (PL[i].id === curId) return PL[i]; return null; }
  function fillVoucher() {
    var p = curProject(); if (!p) return;
    $('#vCode').textContent = p.code == null ? '' : String(p.code);
    $('#v-title').textContent = T(p.name);
    $('#vSector').textContent = T(p.sector);
    $('#vYears').textContent = p.years == null ? '' : String(p.years);
    $('#vRole').textContent = T(p.role);
    $('#vSummary').textContent = T(p.summary);
    var det = $('#vDetail'); det.textContent = ''; det.appendChild(SHELL.projectDetail(p));
    var led = $('#vLedger'); led.textContent = '';
    arr(p.highlights).forEach(function (hl, i) {
      if (!hl) return;
      led.appendChild(h('div', { class: 'vl' }, [h('p', { class: 'vl-h', text: u(i % 2 ? 'colCredit' : 'colDebit') }), h('p', { class: 'vl-v', text: hl.value == null ? '' : String(hl.value) }), h('p', { class: 'vl-l', text: T(hl.label) })]));
    });
    led.hidden = !led.firstChild;
    var st = $('#vStack'); st.textContent = '';
    arr(p.stack).forEach(function (id) { st.appendChild(h('li', { text: SHELL.skillName(id) })); });
    $('.v-stackw').hidden = !st.firstChild;
    var multi = PL.length > 1;
    $('#vPrev').hidden = !multi; $('#vNext').hidden = !multi;
  }
  function openVoucher(id) {
    curId = id; fillVoucher();
    var old = vSheet.querySelector(':scope > .stamp'); if (old) old.remove();
    if (!dlg.open) {
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      document.documentElement.classList.add('dlg-open');
    }
    vSheet.scrollTop = 0;
    clearTimeout(stampT);
    stampT = later(function () { slam(vSheet, true); }, reduced() ? 0 : 340);
    SHELL.track('project_open', { id: id });
  }
  function go(d) {
    var i = 0; PL.forEach(function (p, n) { if (p.id === curId) i = n; });
    if (!PL.length) return;
    curId = PL[(i + d + PL.length) % PL.length].id; fillVoucher();
    markPosted(curId, null);
    var old = vSheet.querySelector(':scope > .stamp'); if (old) old.remove();
    vSheet.scrollTop = 0;
    clearTimeout(stampT); stampT = later(function () { slam(vSheet, true); }, reduced() ? 0 : 120);
    SHELL.track('project_open', { id: curId });
  }
  dlg.addEventListener('close', function () { document.documentElement.classList.remove('dlg-open'); clearTimeout(stampT); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); dlg.close(); } });
  $('#vClose').addEventListener('click', function () { dlg.close(); });
  $('#vPrev').addEventListener('click', function () { go(-1); });
  $('#vNext').addEventListener('click', function () { go(1); });
  function pick(id, li) {
    markPosted(id, li);
    clearTimeout(openT);
    openT = later(function () { openVoucher(id); }, reduced() ? 0 : 430);
  }

  /* ---------- hero journal: rows type in, balance rolls ---------- */
  var jRows = [], balOdo = new Odo($('#balOdo')), balance = 0, jStarted = false;
  function jAmt(cls, key, hl) {
    var s = h('span', { class: cls + ' num' });
    var pre = h('span', { class: 'pre', text: u(key) });
    var sr = h('span', { class: 'sr', text: hl ? ': ' + T(hl.label) : '' });
    s.append(pre, h('span', { class: 'v', text: hl && hl.value != null ? String(hl.value) : '' }), sr);
    return s;
  }
  function finishRow(r, instant) {
    r.state = 'done'; r.nameEl.classList.remove('typing'); r.nameEl.textContent = T(r.p.name);
    r.li.classList.remove('is-pending'); r.li.classList.add('is-in', 'is-done');
    balance++; balOdo.set(pad2(balance), instant);
  }
  function startJournal() {
    if (jStarted) return; jStarted = true;
    if (reduced()) { jRows.forEach(function (r) { finishRow(r, true); }); return; }
    var i = 0;
    (function nextRow() {
      if (i >= jRows.length) return;
      var r = jRows[i++]; r.li.classList.remove('is-pending'); r.li.classList.add('is-in');
      r.state = 'typing'; r.nameEl.classList.add('typing');
      var k = 0;
      (function tick() {
        var full = T(r.p.name); k++;
        r.nameEl.textContent = full.slice(0, k);
        if (k < full.length) later(tick, 13);
        else { finishRow(r); later(nextRow, 80); }
      })();
    })();
  }
  var jIO = new IntersectionObserver(function (es) {
    if (es.some(function (e) { return e.isIntersecting; })) { jIO.disconnect(); later(startJournal, reduced() ? 0 : 1000); }
  }, { threshold: 0.2 });
  function buildJournal() {
    var jEl = $('#journal'), rowsEl = $('#jRows');
    rowsEl.textContent = ''; jRows = []; balance = 0; balOdo.set('00', true);
    jEl.hidden = !PL.length;
    $('#heroGrid').classList.toggle('hero-grid--solo', !PL.length);
    PL.slice(0, JMAX).forEach(function (p) {
      var li = h('li', { class: 'jr is-pending', 'data-id': p.id });
      var name = h('span', { class: 'j-name' });
      var hls = arr(p.highlights);
      var btn = h('button', { type: 'button', class: 'jrow' }, [
        h('span', { class: 'j-date', text: p.years == null ? '' : String(p.years) }), name, jAmt('j-amt j-dr', 'dr', hls[0]), jAmt('j-amt j-cr', 'cr', hls[1])
      ]);
      btn.addEventListener('click', function () { pick(p.id, li); });
      li.appendChild(btn); rowsEl.appendChild(li);
      lis[p.id] = { hero: li, entry: null };
      jRows.push({ p: p, li: li, nameEl: name, state: 'pending' });
    });
    if (PL.length > JMAX) {
      var more = h('a', { class: 'j-more', href: '#projects' });
      bt(more, function () { return u('moreEntries', { n: PL.length - JMAX }); });
      rowsEl.appendChild(h('li', { class: 'jr j-moreli' }, [more]));
    }
    if (jStarted) jRows.forEach(function (r) { finishRow(r, true); });
    else if (PL.length) jIO.observe(jEl);
  }

  /* ---------- estimator (invoice builder), built only from SHELL.estimator() ---------- */
  var est = SHELL.estimator();
  var estUsed = false;
  function usedEst() { if (!estUsed) { estUsed = true; SHELL.track('estimator_use'); } }
  function freshE() {
    return { root: null, ctl: null, lines: null, total: null, live: null, send: null, wa: null, mail: null, resetBtn: null, sig: '', kinds: '', segs: [], prev: {}, shown: false, ctrls: {}, groups: {} };
  }
  var E = freshE();
  function priceLine(it) { return (it.priceLabel || '') + (it.unit ? ' ' + it.unit : ''); }
  function needsText(id) {
    var svc = findService(id), names = [];
    arr(svc && svc.requires).forEach(function (rid) { var r = findService(rid); names.push(r ? T(r.title) : rid); });
    return names.length ? u('needs', { names: names.join(', ') }) : u('needsGeneric');
  }
  function setNote(note, it) {
    if (it.disabled) { note.textContent = needsText(it.id); note.hidden = false; } else { note.textContent = ''; note.hidden = true; }
  }
  function optBody(it, note) {
    return h('span', { class: 'opt-main' }, [h('span', { class: 'opt-t', text: it.title }), h('span', { class: 'opt-p', text: priceLine(it) }), it.text ? h('span', { class: 'opt-x', text: it.text }) : null, note]);
  }
  function choiceGroup(group, members) {
    var name = 'est-' + String(group).replace(/[^A-Za-z0-9_-]/g, '_');
    var wrap = h('div', { class: 'opt-group', role: 'radiogroup', 'aria-label': u('chooseOne') + ': ' + members[0].title });
    members.forEach(function (it) {
      var inp = h('input', { type: 'radio', name: name, value: it.id });
      var note = h('span', { class: 'opt-note', hidden: true });
      var lab = h('label', { class: 'opt' }, [inp, h('span', { class: 'opt-box opt-box--r', 'aria-hidden': 'true' }), optBody(it, note)]);
      inp.addEventListener('change', function () { if (inp.checked) { est.set(it.id, true); usedEst(); syncEstimator(); } });
      E.ctrls[it.id] = function (n) { inp.checked = !!n.selected; inp.disabled = !!n.disabled; lab.classList.toggle('is-off', !!n.disabled); setNote(note, n); };
      wrap.appendChild(lab);
    });
    var none = h('input', { type: 'radio', name: name, value: '' });
    none.addEventListener('change', function () {
      if (!none.checked) return;
      est.items().forEach(function (x) { if (x.group === group && x.selected) est.set(x.id, false); });
      usedEst(); syncEstimator();
    });
    wrap.appendChild(h('label', { class: 'opt opt--none' }, [none, h('span', { class: 'opt-box opt-box--r', 'aria-hidden': 'true' }), h('span', { class: 'opt-main' }, [h('span', { class: 'opt-t', text: u('optNone') })])]));
    E.groups[group] = function (items) {
      none.checked = !items.some(function (x) { return x.kind === 'choice' && x.group === group && x.selected; });
    };
    return wrap;
  }
  function toggleRow(it) {
    var inp = h('input', { type: 'checkbox', role: 'switch' });
    var note = h('span', { class: 'opt-note', hidden: true });
    var lab = h('label', { class: 'opt opt--switch' }, [inp, h('span', { class: 'opt-sw', 'aria-hidden': 'true' }), optBody(it, note)]);
    inp.addEventListener('change', function () { est.set(it.id, inp.checked); usedEst(); syncEstimator(); });
    E.ctrls[it.id] = function (n) { inp.checked = !!n.selected; inp.disabled = !!n.disabled; lab.classList.toggle('is-off', !!n.disabled); setNote(note, n); };
    return lab;
  }
  function qtyRow(it) {
    var cur = it;
    var note = h('span', { class: 'opt-note', hidden: true });
    var dec = h('button', { type: 'button', 'aria-label': it.title + ': ' + u('fewer') }, [icon('M4 10h12')]);
    var inc = h('button', { type: 'button', 'aria-label': it.title + ': ' + u('more') }, [icon('M4 10h12M10 4v12')]);
    var out = h('output', { text: '0' });
    var grp = h('div', { class: 'stepper', role: 'group', 'aria-label': it.title }, [dec, out, inc]);
    var row = h('div', { class: 'step-row' }, [h('div', { class: 'step-main' }, [h('span', { class: 'step-l', text: it.title }), h('span', { class: 'step-s', text: priceLine(it) }), it.text ? h('span', { class: 'opt-x', text: it.text }) : null, note]), grp]);
    function move(dir) {
      var q = cur.qty, step = cur.step || 1, min = cur.qtyMin || 0, n;
      if (dir > 0) n = q <= 0 ? (min > 0 ? min : step) : Math.min(cur.qtyMax, q + step);
      else n = (q - step < min || q - step <= 0) ? 0 : q - step;
      est.set(cur.id, n); usedEst(); syncEstimator();
    }
    dec.addEventListener('click', function () { move(-1); });
    inc.addEventListener('click', function () { move(1); });
    E.ctrls[it.id] = function (n) {
      cur = n; out.textContent = String(n.qty);
      dec.disabled = n.qty <= 0; inc.disabled = !!n.disabled || n.qty >= n.qtyMax;
      row.classList.toggle('is-off', !!n.disabled); setNote(note, n);
    };
    return row;
  }
  function buildControls(items) {
    E.ctl.textContent = ''; E.ctrls = {}; E.groups = {};
    var done = {};
    items.forEach(function (it) {
      if (it.kind === 'choice') {
        if (done[it.group]) return; done[it.group] = true;
        E.ctl.appendChild(choiceGroup(it.group, items.filter(function (x) { return x.kind === 'choice' && x.group === it.group; })));
      } else if (it.kind === 'quantity') E.ctl.appendChild(qtyRow(it));
      else E.ctl.appendChild(toggleRow(it));
    });
  }
  function itemsSig(items) {
    return OPT.lang + JSON.stringify(items.map(function (it) { return [it.id, it.kind, it.group, it.title, it.text, it.unit, it.qtyMin, it.qtyMax, it.step, it.priceLabel]; }));
  }
  function setTotal(text, instant) {
    var parts = text.match(/\d[\d,.]*|[^\d]+/g) || [];
    var kinds = parts.map(function (p) { return /^\d/.test(p) ? 'n' : 't'; }).join('');
    if (kinds !== E.kinds) {
      E.total.textContent = ''; E.kinds = kinds;
      E.segs = parts.map(function (p) {
        var el = h('span', { class: /^\d/.test(p) ? 'odo' : 'tt' }); E.total.appendChild(el);
        return /^\d/.test(p) ? { o: new Odo(el) } : { t: el };
      });
    }
    parts.forEach(function (p, i) {
      var sg = E.segs[i];
      if (sg.o) sg.o.set(p, instant); else if (sg.t.textContent !== p) sg.t.textContent = p;
    });
  }
  function moneyOpen(o) { return o.open || o.max == null ? SHELL.price(o.min, null, 'from') : SHELL.price(o.min, o.max, 'range'); }
  function setLink(a, href) {
    if (href) { a.setAttribute('href', href); a.removeAttribute('aria-disabled'); } else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); }
  }
  function estSubject() { return T(S.ui && S.ui['msg.subject']) || u('sendEst'); }
  function renderResult(all) {
    var r = est.result(), cur = {}, k = 0;
    E.lines.textContent = '';
    function add(id, label, amount, cls) {
      var li = h('li', { class: 'pl' + (cls ? ' ' + cls : '') }, [h('span', { text: label }), h('span', { class: 'pl-a', text: amount })]);
      if (E.shown && !reduced() && (all || E.prev[id] !== label + '|' + amount)) { li.style.setProperty('--k', String(all ? k : 0)); li.classList.add('print'); }
      E.lines.appendChild(li); cur[id] = label + '|' + amount; k++;
    }
    if (r.empty) {
      E.lines.appendChild(h('li', { class: 'pl pl-empty' }, [h('span', { text: r.label })]));
    } else {
      r.lines.forEach(function (l) { add('l:' + l.id, l.title + (l.qty > 1 ? ' x ' + l.qty : ''), l.label); });
      if (r.discount || r.vat) add('sub', u('subtotal'), moneyOpen(r.subtotal), 'pl-sub');
      if (r.discount) add('dsc', (T(S.pricing && S.pricing.discount && S.pricing.discount.label) || u('discount')) + ' ' + r.discount.percent + '%', moneyOpen(r.discount.amount), 'pl-adj');
      if (r.vat) add('vat', (T(S.pricing && S.pricing.vat && S.pricing.vat.label) || u('vat')) + ' ' + r.vat.percent + '%', moneyOpen(r.vat.amount), 'pl-adj');
    }
    E.prev = cur;
    var text = r.empty ? SHELL.price(0, 0, 'range') : r.label;
    if (E.shown) setTotal(text, false); else setTotal(text.replace(/\d/g, '0'), true);
    E.live.textContent = u('total') + ': ' + text;
    var msg = est.message(), P = S.profile || {};
    E.send.disabled = r.empty; E.resetBtn.disabled = r.empty;
    E.wa.hidden = !validWa(P.whatsapp); E.mail.hidden = !validMail(P.email);
    setLink(E.wa, r.empty || !validWa(P.whatsapp) ? '' : 'https://wa.me/' + P.whatsapp + '?text=' + enc(msg));
    setLink(E.mail, r.empty || !validMail(P.email) ? '' : 'mailto:' + P.email + '?subject=' + enc(estSubject()) + '&body=' + enc(msg.replace(/\n/g, '\r\n')));
  }
  function syncEstimator(all) {
    if (!E.root || !E.root.isConnected) return;
    var items = est.items();
    var sig = itemsSig(items);
    if (sig !== E.sig) { buildControls(items); E.sig = sig; }
    items.forEach(function (it) { var f = E.ctrls[it.id]; if (f) f(it); });
    Object.keys(E.groups).forEach(function (g) { E.groups[g](items); });
    renderResult(all);
  }
  est.on(function () { syncEstimator(); });
  function buildBuilder() {
    E = freshE();
    var ttl = bt(h('h3', { class: 'bld-h', id: 'bld-h' }), function () { return T(S.pricing && S.pricing.estimatorTitle) || u('builder'); });
    var note = bt(h('p', { class: 'bld-note' }), function () { return u('builderHint'); });
    E.ctl = h('div', { class: 'bld-ctl' });
    E.lines = h('ul', { class: 'bld-lines' });
    E.total = h('span', { class: 'bt-v', 'aria-hidden': 'true' });
    var tot = h('div', { class: 'bld-total' }, [bt(h('span', { class: 'bt-l' }), function () { return u('total'); }), E.total]);
    var fine = bt(h('p', { class: 'bld-est' }), function () { return T(S.pricing && S.pricing.notes) || u('estOnly'); });
    E.send = h('button', { type: 'button', class: 'btn btn--primary bld-send' }, [bt(h('span'), function () { return u('sendEst'); }), icon(ARROW, 18, 'arr')]);
    E.send.addEventListener('click', function () {
      var m = est.message();
      SHELL.openContact({ subject: estSubject(), message: m, estimate: m });
    });
    E.wa = h('a', { class: 'btn btn--ghost btn--sm', target: '_blank', rel: 'noopener' });
    bt(E.wa, function () { return cui('est.sendWhatsapp', 'estWa'); });
    E.wa.addEventListener('click', function () { if (E.wa.getAttribute('href')) SHELL.track('cta_whatsapp'); });
    E.mail = h('a', { class: 'btn btn--ghost btn--sm' });
    bt(E.mail, function () { return cui('est.sendEmail', 'estMail'); });
    E.mail.addEventListener('click', function () { if (E.mail.getAttribute('href')) SHELL.track('cta_email'); });
    E.resetBtn = h('button', { type: 'button', class: 'btn-link' });
    bt(E.resetBtn, function () { return cui('est.reset', 'estReset'); });
    E.resetBtn.addEventListener('click', function () { est.reset(); syncEstimator(); });
    E.live = h('span', { class: 'sr', 'aria-live': 'polite' });
    var act = h('div', { class: 'bld-act' }, [E.send, h('div', { class: 'bld-alt' }, [E.wa, E.mail, E.resetBtn])]);
    E.root = h('aside', { class: 'builder paper zig rv', id: 'builder', 'aria-labelledby': 'bld-h' }, [ttl, note, E.ctl, E.lines, tot, fine, act, E.live]);
    reveal(E.root, function () { E.shown = true; later(function () { syncEstimator(true); }, 250); });
    return E.root;
  }

  /* ---------- sections ---------- */
  var SEC = {};
  function emptyNote() {
    var p = bt(h('p', { class: 'empty-note rv' }), function () { return u('empty'); });
    reveal(p); return p;
  }

  SEC.about = function (inner) {
    var P = S.profile || {};
    var facts = [['factYears', P.years], ['factApps', P.erpApps]].filter(function (f) { return f[1] != null && String(f[1]) !== ''; });
    var copy = h('div', { class: 'about-copy' });
    copy.appendChild(bt(h('p', { class: 'lead rv' }), function () { return T(S.about && S.about.p1); }));
    if (T(S.about && S.about.p2)) copy.appendChild(bt(h('p', { class: 'rv', style: '--d:1' }), function () { return T(S.about && S.about.p2); }));
    var grid = h('div', { class: 'about-grid' + (facts.length ? '' : ' about-grid--solo') }, [copy]);
    if (facts.length) {
      var odos = [];
      var tot = h('div', { class: 'totals paper rv', style: '--d:2', role: 'group', 'aria-labelledby': 'tot-h' }, [bt(h('p', { class: 'tot-h', id: 'tot-h' }), function () { return u('aboutTotals'); })]);
      facts.forEach(function (f) {
        var span = h('span', { class: 'odo' }), o = new Odo(span);
        o.set(String(f[1]).replace(/\d/g, '0'), true); odos.push({ o: o, v: String(f[1]) });
        var n = h('p', { class: 'tot-n' }, [span, h('span', { class: 'sr', text: String(f[1]) })]);
        span.setAttribute('aria-hidden', 'true');
        tot.appendChild(h('div', { class: 'tot' }, [bt(h('p', { class: 'tot-l' }), function () { return u(f[0]); }), n]));
      });
      grid.appendChild(tot);
      reveal(tot, function () { later(function () { odos.forEach(function (f) { f.o.set(f.v); }); }, 350); });
    }
    inner.appendChild(grid);
  };

  SEC.skills = function (inner) {
    inner.appendChild(h('p', { class: 'sec-note rv' }, [bt(h('span'), function () { return u('coa'); }), ' ', h('span', { class: 'sep', 'aria-hidden': 'true', text: '/' }), ' ', bt(h('span'), function () { return u('coaHint'); })]));
    var domains = arr(S.domains), half = Math.ceil(domains.length / 2);
    var cols = [h('ol', { class: 'coa' }), h('ol', { class: 'coa' })];
    domains.forEach(function (d, i) {
      var code = 1100 + i * 100, pid = 'coa-p-' + i;
      var members = arr(S.skills).filter(function (sk) { return sk && sk.domain === d.id; });
      var codeEl = bt(h('span', { class: 'coa-code' }), function () { return u('account') + ' ' + code; });
      var nameEl = bt(h('span', { class: 'coa-name' }), function () { return T(d.label); });
      var btn = h('button', { type: 'button', class: 'coa-btn', 'aria-expanded': 'false', 'aria-controls': pid }, [codeEl, nameEl, h('span', { class: 'coa-pm', 'aria-hidden': 'true' })]);
      var sum = bt(h('p'), function () { return T(d.summary); });
      var chips = h('ul', { class: 'coa-chips' });
      ba(chips, 'aria-label', function () { return u('coaSkills'); });
      bl(chips, function () { return members.map(function (sk) { return SHELL.skillName(sk.id); }); });
      var panel = h('div', { class: 'coa-panel', id: pid, role: 'group' }, [h('div', { class: 'coa-in' }, [sum, chips, h('div', { class: 'coa-pad' })])]);
      ba(panel, 'aria-label', function () { return T(d.label); });
      var li = h('li', { class: 'coa-i rv', style: '--d:' + (i % half) }, [btn, panel]);
      btn.addEventListener('click', function () {
        var open = li.classList.toggle('is-open'); btn.setAttribute('aria-expanded', String(open));
      });
      if (i === 0) { li.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); }
      cols[i < half ? 0 : 1].appendChild(li);
      reveal(li);
    });
    inner.appendChild(h('div', { class: 'coa-cols' }, cols));
  };

  SEC.projects = function (inner) {
    postedEl = h('span', { 'aria-live': 'polite' });
    inner.appendChild(h('p', { class: 'sec-note rv' }, [postedEl, ' ', h('span', { class: 'sep', 'aria-hidden': 'true', text: '/' }), ' ', bt(h('span'), function () { return u('entriesHint'); })]));
    inner.appendChild(h('div', { class: 'e-head', 'aria-hidden': 'true' }, [bt(h('span'), function () { return u('colDate'); }), bt(h('span'), function () { return u('colEntry'); }), bt(h('span', { class: 'h-amt' }), function () { return u('colDebit'); }), bt(h('span', { class: 'h-amt' }), function () { return u('colCredit'); })]));
    var host = h('ol', { class: 'entries' });
    function eAmt(key, hl) {
      var pre = h('span', { class: 'pre', text: u(key) });
      var l = h('span', { class: 'l' });
      if (hl) bt(l, function () { return T(hl.label); });
      return h('span', { class: 'e-amt' }, [pre, h('span', { class: 'v', text: hl && hl.value != null ? String(hl.value) : '' }), l]);
    }
    PL.forEach(function (p, i) {
      var hls = arr(p.highlights);
      var nm = bt(h('span', { class: 'e-name' }), function () { return T(p.name); });
      var sc = bt(h('span', { class: 'e-sector' }), function () { return T(p.sector); });
      var sm = bt(h('span', { class: 'e-sum' }), function () { return T(p.summary); });
      var cta = bt(h('span', { class: 'e-cta', 'aria-hidden': 'true' }), function () { return u('openVoucher'); });
      var btn = h('button', { type: 'button', class: 'entry-btn' }, [
        h('span', { class: 'e-date' }, [h('span', { class: 'num', text: p.years == null ? '' : String(p.years) }), h('b', { class: 'num', text: p.code == null ? '' : String(p.code) })]),
        h('span', { class: 'e-main' }, [nm, sc, sm, cta]),
        eAmt('dr', hls[0]), eAmt('cr', hls[1])
      ]);
      var li = h('li', { class: 'entry rv', 'data-id': p.id, style: '--d:' + (i % 2) }, [btn]);
      btn.addEventListener('click', function () { pick(p.id, li); });
      host.appendChild(li);
      if (!lis[p.id]) lis[p.id] = { hero: null, entry: null };
      lis[p.id].entry = li; reveal(li);
    });
    inner.appendChild(host);
  };

  SEC.log = function (inner) {
    var logs = arr(S.log);
    if (logs.length) {
      var host = h('ol', { class: 'log' });
      logs.forEach(function (l, i) {
        var toEl = bt(h('span', { class: 'l-to' }), function () { return l.to ? u('to') + ' ' + l.to : u('present'); });
        var t = bt(h('span', { class: 'l-t' }), function () { return T(l.title); });
        var o = bt(h('span', { class: 'l-o' }), function () { return T(l.org); });
        var pts = bl(h('ul', { class: 'l-pts' }), function () { return TL(l.points); });
        var tag = bt(h('span', { class: 'l-tag' + (l.to ? '' : ' is-open'), 'aria-hidden': 'true' }), function () { return l.to ? u('closedItem') : u('openItem'); });
        var li = h('li', { class: 'rv', style: '--d:' + Math.min(i, 4) }, [
          h('span', { class: 'l-date' }, [h('span', { class: 'num', text: l.from == null ? '' : String(l.from) }), toEl]),
          h('span', { class: 'l-main' }, [t, o, pts]), tag
        ]);
        host.appendChild(li); reveal(li);
      });
      inner.appendChild(host);
    }
    var extras = [['courses', 'log.courses', function () { return arr(S.courses).map(T).filter(Boolean); }], ['languages', 'log.languages', function () { return arr(S.languages).map(T).filter(Boolean); }]]
      .filter(function (x) { return x[2]().length; });
    if (extras.length) {
      var box = h('div', { class: 'log-extra paper rv' });
      extras.forEach(function (x) {
        box.appendChild(h('div', {}, [bt(h('h3', { class: 'lx-h' }), function () { return cui(x[1], x[0]); }), bl(h('ul', { class: 'lx-l' }), x[2])]));
      });
      inner.appendChild(box); reveal(box);
    }
  };

  function buildInvoice(list) {
    var meta = h('dl', { class: 'inv-meta' }, [
      h('div', {}, [bt(h('dt'), function () { return u('issued'); }), h('dd', { class: 'num', text: today })]),
      h('div', {}, [bt(h('dt'), function () { return u('billedTo'); }), bt(h('dd'), function () { return u('yourOrg'); })])
    ]);
    var top = h('div', { class: 'inv-top' }, [bt(h('h3', { class: 'inv-h', id: 'inv-h' }), function () { return u('invoice'); }), meta]);
    var head = h('div', { class: 'inv-head', 'aria-hidden': 'true' }, [bt(h('span'), function () { return u('colCode'); }), bt(h('span'), function () { return u('colItem'); }), bt(h('span', { class: 'h-amt' }), function () { return u('colAmount'); })]);
    var ul = h('ul', { class: 'inv-lines' });
    list.forEach(function (s, i) {
      var title = h('span', { class: 'il-t' }, [bt(h('span'), function () { return T(s.title); })]);
      if (s.badge && T(s.badge)) title.appendChild(bt(h('span', { class: 'il-badge' }), function () { return T(s.badge); }));
      var line = h('div', { class: 'inv-line' }, [h('span', { class: 'il-code num', text: s.code == null ? '' : String(s.code) }), title]);
      line.appendChild(bt(h('span', { class: 'il-p' }), function () { var p = s.price || {}; return SHELL.price(p.min, p.max, p.mode); }));
      line.appendChild(bt(h('span', { class: 'il-x' }), function () { return T(s.text); }));
      if (s.unit && T(s.unit)) line.appendChild(bt(h('span', { class: 'il-u' }), function () { return T(s.unit); }));
      if (arr(s.includes).length) {
        line.appendChild(bl(h('ul', { class: 'il-inc' }), function () { return arr(s.includes).map(T).filter(Boolean); }));
      }
      ul.appendChild(h('li', { class: 'rv', style: '--d:' + (i % 3) }, [line]));
    });
    var inv = h('article', { class: 'invoice paper rv', 'aria-labelledby': 'inv-h' }, [top, head, ul]);
    var foot = h('div', { class: 'inv-foot' });
    foot.appendChild(bt(h('p', { class: 'inv-note' }), function () { return T(S.pricing && S.pricing.validity); }));
    var pdf = safeUrl(S.profile && S.profile.guidePdf) || (S.profile && typeof S.profile.guidePdf === 'string' && /^\/[A-Za-z0-9._\/-]+$/.test(S.profile.guidePdf) ? S.profile.guidePdf : '');
    if (pdf) foot.appendChild(bt(h('a', { class: 'inv-pdf', href: pdf, target: '_blank', rel: 'noopener' }), function () { return cui('services.guide', 'guide'); }));
    inv.appendChild(foot);
    $$('.rv', ul).forEach(function (li) { reveal(li); }); // the lines reveal one by one
    reveal(inv);
    return inv;
  }
  SEC.services = function (inner) {
    var list = priceList(), hasEst = est.items().length > 0;
    var grid = h('div', { class: 'svc-grid' + (list.length && hasEst ? '' : ' svc-grid--solo') });
    if (list.length) grid.appendChild(buildInvoice(list));
    if (hasEst) grid.appendChild(buildBuilder());
    inner.appendChild(grid);
  };

  SEC.contact = function (inner) {
    var P = S.profile || {}, wa = validWa(P.whatsapp) ? 'https://wa.me/' + P.whatsapp : '';
    var copy = h('div', { class: 'contact-copy' });
    copy.appendChild(bt(h('p', { class: 'lead rv' }), function () { return T(S.contact && S.contact.lede); }));
    if (availOn()) copy.appendChild(h('p', { class: 'avail rv', style: '--d:1' }, [h('span', { class: 'dot', 'aria-hidden': 'true' }), bt(h('span'), function () { return T(S.status && S.status.available); })]));
    var svg = 'http://www.w3.org/2000/svg';
    var sig = document.createElementNS(svg, 'svg');
    sig.setAttribute('class', 'sig'); sig.setAttribute('viewBox', '0 0 240 72'); sig.setAttribute('aria-hidden', 'true'); sig.setAttribute('focusable', 'false');
    ['M8 52C16 20 28 8 32 30C35 50 40 58 48 40C54 26 60 24 62 36C64 48 72 52 82 40S98 22 106 38S122 54 136 36S162 24 178 40S198 48 216 30', 'M22 62C92 54 162 60 228 52'].forEach(function (d, i) {
      var p = document.createElementNS(svg, 'path'); p.setAttribute('pathLength', '1'); p.setAttribute('d', d); if (i) p.setAttribute('class', 'sig-u'); sig.appendChild(p);
    });
    var sign = h('div', { class: 'sign rv', style: '--d:2' }, [
      sig, bt(h('span', { class: 'sign-x', 'aria-hidden': 'true' }), function () { return u('signX'); }), h('span', { class: 'sign-line', 'aria-hidden': 'true' }),
      h('p', { class: 'sign-cap' }, [bt(h('span'), function () { return u('signCap'); }), ' ', bt(h('span', { class: 'sign-n' }), function () { return T(P.name); })])
    ]);
    copy.appendChild(sign); reveal(sign);

    var rows = [];
    if (wa) rows.push(['rWhatsApp', wa, 'wa.me/' + P.whatsapp, true, 'cta_whatsapp']);
    if (validMail(P.email)) rows.push(['rEmail', 'mailto:' + P.email, P.email, false, 'cta_email']);
    if (safeUrl(P.github)) rows.push(['rGithub', P.github, P.github.replace(/^https?:\/\/(www\.)?/, ''), true, null]);
    if (safeUrl(P.linkedin)) rows.push(['rLinkedin', P.linkedin, P.linkedin.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), true, null]);
    if (typeof P.phone === 'string' && /\d/.test(P.phone)) rows.push(['rPhone', 'tel:' + P.phone.replace(/[^\d+]/g, ''), P.phone, false, null]);
    var rcRows = h('ul', { class: 'rc-rows' });
    rows.forEach(function (r) {
      var a = h('a', { class: 'rc-row', href: r[1], target: r[3] ? '_blank' : false, rel: r[3] ? 'noopener' : false }, [bt(h('span', { class: 'rc-l' }), function () { return u(r[0]); }), h('span', { class: 'rc-d', 'aria-hidden': 'true' }), h('span', { class: 'rc-v', text: r[2] })]);
      if (r[4]) a.addEventListener('click', function () { SHELL.track(r[4]); });
      rcRows.appendChild(h('li', {}, [a]));
    });
    var cta = h('div', { class: 'rc-cta' });
    if (wa) {
      var bw = h('a', { class: 'btn btn--primary', href: wa, target: '_blank', rel: 'noopener' }, [bt(h('span'), function () { return u('btnWhatsApp'); }), icon(ARROW, 18, 'arr')]);
      bw.addEventListener('click', function () { SHELL.track('cta_whatsapp'); }); cta.appendChild(bw);
    }
    if (validMail(P.email)) {
      var be = h('a', { class: 'btn btn--ghost', href: 'mailto:' + P.email }, [bt(h('span'), function () { return u('btnEmail'); })]);
      be.addEventListener('click', function () { SHELL.track('cta_email'); }); cta.appendChild(be);
    }
    var bm = h('button', { type: 'button', class: 'btn btn--ghost' }, [bt(h('span'), function () { return cui('message.button', 'sendMsg'); })]);
    bm.addEventListener('click', function () { SHELL.openContact(); }); cta.appendChild(bm);
    var rc = h('div', { class: 'receipt paper zig rv', style: '--d:2', role: 'group', 'aria-labelledby': 'rc-h' }, [
      bt(h('h3', { class: 'rc-h', id: 'rc-h' }), function () { return u('receipt'); }), rcRows, cta,
      bt(h('p', { class: 'rc-note' }), function () { return u('receiptNote'); })
    ]);
    inner.appendChild(h('div', { class: 'contact-grid' }, [copy, rc]));
  };

  /* ---------- sheets: the triplicate stack ---------- */
  var sheets = [], secs = [], activeOrder = [], peelIOs = [], activeSet = {};
  var sro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function (es) {
    es.forEach(function (e) { e.target.style.setProperty('--h', e.target.offsetHeight + 'px'); });
  }) : null;
  var navIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) { activeSet[e.target.getAttribute('data-sec')] = e.isIntersecting; });
    var cur2 = null;
    activeOrder.forEach(function (s) { if (activeSet[s]) cur2 = s; });
    $$('a[data-sec]', nav).forEach(function (a) { if (a.getAttribute('data-sec') === cur2) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }, { rootMargin: '-45% 0px -50% 0px' });

  function makeSheet(id, idx, total, prevTitle) {
    var n = idx + 1, tier = idx % 3;
    var sh = h('section', { class: 'sheet sheet--t' + tier + (idx === total - 1 ? ' sheet--last' : ''), 'data-sec': id, 'data-gen': '', 'aria-labelledby': 'h-' + id });
    var fb = bt(h('b'), function () { return u('folio') + ' ' + pad2(n); });
    var cs = bt(h('span'), function () { return u(tier === 1 ? 'dup' : tier === 2 ? 'trip' : 'orig'); });
    sh.appendChild(h('div', { class: 'sheet-tab', 'aria-hidden': 'true' }, [fb, cs]));
    sh.appendChild(h('div', { class: 'carbon-wrap', 'aria-hidden': 'true' }, [bt(h('span', { class: 'carbon' }), prevTitle)]));
    sh.appendChild(h('div', { class: 'shade', 'aria-hidden': 'true' }));
    var kick = bt(h('p', { class: 'kick' }), function () { return u('folio') + ' ' + pad2(n); });
    var head = h('header', { class: 'sec-head rv' }, [kick, h('h2', { class: 'h2', id: 'h-' + id }, [bt(h('span', { class: 'imp-m' }), function () { return titleOf(id); }), bt(h('span', { class: 'imp-i', 'aria-hidden': 'true' }), function () { return titleOf(id); })])]);
    reveal(head);
    var inner = h('div', { class: 'wrap sheet-in' }, [head]);
    sh.appendChild(inner);
    return { sheet: sh, inner: inner, anchor: h('div', { class: 'anchor', id: id, 'data-gen': '' }) };
  }
  function teardown() {
    rvIO.disconnect(); onIn.clear();
    navIO.disconnect(); activeSet = {};
    if (sro) sro.disconnect();
    peelIOs.forEach(function (io) { io.disconnect(); }); peelIOs = [];
    jIO.disconnect();
    timers.forEach(clearTimeout); timers = [];
    dBinds = []; lis = {}; postedEl = null; E = freshE();
    $$('[data-gen]').forEach(function (n) { n.remove(); });
    nav.textContent = '';
    heroSheet.style.removeProperty('--p'); heroSheet.style.removeProperty('--h');
  }
  function stack() {
    if (reduced() || !sro) return;
    sheets.forEach(function (sh) { sro.observe(sh); });
    var steps = []; for (var q = 0; q <= 50; q++) steps.push(q / 50);
    sheets.forEach(function (sh, idx) {
      if (!idx) return;
      var prev = sheets[idx - 1], sen = h('span', { class: 'peel', 'aria-hidden': 'true' });
      sh.insertBefore(sen, sh.firstChild);
      var io = new IntersectionObserver(function (es) {
        var e = es[es.length - 1];
        var p = 1 - e.boundingClientRect.top / window.innerHeight;
        prev.style.setProperty('--p', Math.max(0, Math.min(1, p)).toFixed(3));
      }, { threshold: steps });
      io.observe(sen); peelIOs.push(io);
    });
  }
  function rebuild() {
    teardown();
    secs = activeSections();
    activeOrder = secs.map(function (s) { return s.id; });
    PL = activeOrder.indexOf('projects') >= 0 ? visibleProjects() : [];
    if (curId != null && !curProject() && dlg.open) dlg.close();
    secs.forEach(function (sec) {
      var a = h('a', { href: '#' + sec.id, 'data-sec': sec.id }, [bt(h('span'), function () { return T(sec.label) || sec.id; })]);
      a.addEventListener('click', function () { setMenu(false); });
      nav.appendChild(a);
    });
    menuBtn.hidden = !secs.length;
    buildJournal();
    $('#ctaEstimate').hidden = !(activeOrder.indexOf('services') >= 0 && est.items().length > 0);
    $('#ctaProjects').hidden = !PL.length;
    $('#heroCta').hidden = $('#ctaEstimate').hidden && $('#ctaProjects').hidden;
    secs.forEach(function (sec, i) {
      var prevTitle = i === 0 ? function () { return T(S.hero && S.hero.title); } : (function (pid) { return function () { return titleOf(pid); }; })(secs[i - 1].id);
      var made = makeSheet(sec.id, i, secs.length, prevTitle);
      SEC[sec.id](made.inner);
      main.appendChild(made.anchor); main.appendChild(made.sheet);
    });
    sheets = [heroSheet].concat($$('.sheet[data-gen]'));
    stack();
    sheets.forEach(function (sh) { if (sh.getAttribute('data-sec')) navIO.observe(sh); });
    PL.forEach(function (p) { if (postedIds[p.id] && lis[p.id]) [lis[p.id].hero, lis[p.id].entry].forEach(function (li) { if (li) slam(li, false); }); });
    updateCount();
    instantReveal = true;
  }

  /* ---------- render: idempotent, subscribed with OPT.on ---------- */
  var builtSig = null;
  function structSig() {
    return JSON.stringify([SHELL.sections(), S.nav, S.titles, S.hero, S.about, S.contact, S.profile, S.status, S.domains, S.skills, S.projects, S.log, S.courses, S.languages, S.services, S.pricing, S.ui, S.themeText]);
  }
  function updateStatics() {
    var P = S.profile || {};
    $('#footName').textContent = '© ' + T(P.name);
    var site = safeUrl(P.site), fs = $('#footSite');
    fs.hidden = !site;
    if (site) { fs.setAttribute('href', site); fs.textContent = site.replace(/^https?:\/\//, '').replace(/\/$/, ''); }
    $('#availHero').hidden = !availOn();
  }
  function render() {
    S = window.SITE || {};
    sBinds.forEach(function (f) { f(); });
    var sig = structSig(), rebuilt = sig !== builtSig;
    if (rebuilt) { rebuild(); builtSig = sig; } else dBinds.forEach(function (f) { f(); });
    updateStatics();
    $$('.st-w').forEach(function (el) { el.textContent = u('posted'); });
    renderBands();
    jRows.forEach(function (r) { if (r.state === 'done') r.nameEl.textContent = T(r.p.name); });
    updateCount();
    if (dlg.open) fillVoucher();
    syncEstimator();
  }
  OPT.on(render);
})();
