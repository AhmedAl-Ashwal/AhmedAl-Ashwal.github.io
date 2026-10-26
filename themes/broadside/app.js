/* Broadside Poster - production theme. Renders the page from window.SITE (re-read on every render),
   fits type edge to edge, prints bands in. Classic script, no build. All content goes in through textContent.
   Re-render is idempotent: OPT.on(render) rebuilds the DOM, persistent listeners are installed once. */
(function () {
  'use strict';
  var OPT = window.OPT, SHELL = window.SHELL;
  if (!OPT || !SHELL || !window.SITE) return;
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduced = function () { return reduceMQ.matches; };

  /* refreshed at the top of every render, never used to cache derived data */
  var S = window.SITE, P = S.profile || {};
  var shown = {}, secList = [];
  var state = { proj: null, skill: null, current: null };

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function t(o) { var v = OPT.t(o); return v == null || typeof v === 'object' ? '' : String(v); }
  function tl(o) {
    if (!o) return [];
    var a = Array.isArray(o) ? o : (Array.isArray(o[OPT.lang]) && o[OPT.lang].length ? o[OPT.lang] : o.en);
    return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x; }) : [];
  }
  function ui(key) { return SHELL.ui(key); }
  /* common interface string: the site-wide value wins, this theme's default is the fallback */
  function cu(key) { var v = S.ui && S.ui[key] ? t(S.ui[key]) : ''; return v || SHELL.ui(key); }
  function el(tag, cls, text, attrs) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (attrs) for (var k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    return n;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function isAr() { return OPT.lang === 'ar'; }
  function safe(id) { return String(id).replace(/[^A-Za-z0-9_-]/g, '_'); }
  function projList() { return (S.projects || []).filter(function (p) { return p && p.visible !== false; }); }
  function priceList() { return (S.services || []).filter(function (s) { return s && s.visible !== false && s.inPriceList; }); }
  function estItems() { try { return SHELL.estimator().items(); } catch (e) { return []; } }
  function svgEl(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  /* ---------- overprint + fit-text ---------- */
  var OFFS = [[3, 2], [-3, 2], [2, -3], [4, 3], [-2, 3], [3, -2]];
  var offI = 0;
  var FACES = {
    anton: { font: '400 100px "Anton"', ar: false, em: 0.46 },
    slab: { font: '400 100px "Alfa Slab One"', ar: false, em: 0.8 },
    shoulders: { font: '900 100px "Big Shoulders Display"', ar: false, em: 0.5 },
    lalezar: { font: '400 100px "Lalezar"', ar: true, em: 0.46 },
    kufi: { font: '700 100px "Reem Kufi"', ar: true, em: 0.52 }
  };
  var LATIN = ['anton', 'slab', 'shoulders'], ARABIC = ['lalezar', 'kufi'];
  function arText(s) { return /[؀-ۿ]/.test(s); }
  function facesFor(s) { return arText(s) ? ARABIC : LATIN; }
  function numFace(s) { return arText(s) ? 'lalezar' : 'anton'; }

  function pickFace(text, target, avoid) {
    var set = facesFor(text), best = set[0], bs = 1e9, n = Math.max(text.length, 1);
    set.forEach(function (f) {
      if (f === avoid && set.length > 1) return;
      var sc = Math.abs(Math.log((1 / (n * FACES[f].em)) / target));
      if (sc < bs) { bs = sc; best = f; }
    });
    return best;
  }
  function heroFaces(lines) {
    var set = facesFor(lines.join(' ')), n = lines.length, best = null, bs = 1e12;
    (function rec(i, acc) {
      if (i === n) {
        var worst = 0, sq = 0;
        acc.forEach(function (f, k) { var w = lines[k].length * FACES[f].em; worst = Math.max(worst, w); sq += w * w; });
        var sc = worst * 1000 + sq - new Set(acc).size * 5;
        if (sc < bs) { bs = sc; best = acc.slice(); }
        return;
      }
      set.forEach(function (f) { if (i > 0 && acc[i - 1] === f) return; acc.push(f); rec(i + 1, acc); acc.pop(); });
    })(0, []);
    return best || [set[0]];
  }
  /* split into n lines of balanced length; very long texts use a greedy split to stay cheap */
  function splitLines(text, n) {
    var words = text.trim().split(/\s+/);
    n = Math.min(n, words.length);
    if (n <= 1) return [text.trim()];
    var best = null, bs = 1e9;
    if (words.length > 60) {
      var per = Math.ceil(words.join(' ').length / n), out = [], cur = [];
      words.forEach(function (w) {
        if (cur.length && (cur.join(' ') + ' ' + w).length > per && out.length < n - 1) { out.push(cur.join(' ')); cur = []; }
        cur.push(w);
      });
      out.push(cur.join(' '));
      return out;
    }
    (function rec(start, left, cuts) {
      if (left === 1) {
        var all = cuts.concat([words.length]), prev = 0, lens = [];
        all.forEach(function (c) { lens.push(words.slice(prev, c).join(' ')); prev = c; });
        var mx = 0, sq = 0;
        lens.forEach(function (l) { mx = Math.max(mx, l.length); sq += l.length * l.length; });
        var sc = mx * 1000 + sq;
        if (sc < bs) { bs = sc; best = lens; }
        return;
      }
      for (var i = start + 1; i <= words.length - left + 1; i++) rec(i, left - 1, cuts.concat([i]));
    })(0, n, []);
    return best;
  }

  /* a line that prints twice: ink pass + cobalt pass */
  function mkLine(text, face, opt, li) {
    opt = opt || {};
    var s = el('span', 'fit-line ov f-' + face + (opt.noUp ? ' no-up' : ''));
    s.dataset.face = face;
    if (opt.capk) s.dataset.capk = opt.capk;
    if (opt.cap) s.dataset.cap = opt.cap;
    if (opt.mode) s.dataset.mode = opt.mode;
    s.setAttribute('dir', arText(text) ? 'rtl' : 'ltr'); /* start/end margins and tracking follow the text, not the page */
    var o = OFFS[offI++ % OFFS.length];
    s.style.setProperty('--ox', o[0]);
    s.style.setProperty('--oy', o[1]);
    s.style.setProperty('--li', li || 0);
    add(s, el('span', 'ink', text), el('span', 'cob', text, { 'aria-hidden': 'true' }));
    return s;
  }

  var cv = document.createElement('canvas').getContext('2d');
  var mcache = {};
  function measure(face, text) {
    var key = face + '|' + text;
    if (mcache[key]) return mcache[key];
    cv.font = FACES[face].font;
    var m = cv.measureText(text);
    var r = {
      asc: m.actualBoundingBoxAscent / 100, desc: m.actualBoundingBoxDescent / 100,
      fa: (m.fontBoundingBoxAscent || 0) / 100, fd: (m.fontBoundingBoxDescent || 0) / 100,
      lb: 0, rb: 0
    };
    if (!FACES[face].ar && m.actualBoundingBoxLeft != null) {
      r.lb = -m.actualBoundingBoxLeft / 100;
      r.rb = (m.width - m.actualBoundingBoxRight) / 100;
    }
    mcache[key] = r;
    return r;
  }
  /* size the line box to the glyphs: cap top and baseline sit a hair inside the box */
  function geom(l) {
    var ink = l.firstChild, txt = ink.textContent;
    var m = measure(l.dataset.face, l.classList.contains('no-up') ? txt : txt.toUpperCase());
    var g = 0.04, lh = 1, dy = 0;
    if (m.fa) {
      var asc = Math.max(m.asc, 0.3), desc = Math.max(m.desc, 0);
      lh = asc + desc + 2 * g;
      dy = (g + asc) - (lh / 2 + (m.fa - m.fd) / 2);
    }
    l.style.setProperty('--lh', lh.toFixed(4));
    l.style.setProperty('--dy', dy.toFixed(4));
    l._lh = lh; l._lb = m.lb; l._rb = m.rb;
  }
  function capOf(l, wm) {
    var cap = Infinity;
    if (l.dataset.cap) cap = +l.dataset.cap;
    if (l.dataset.capk) cap = Math.min(cap, +l.dataset.capk * wm);
    return cap;
  }
  /* smallest size a fitted line may take; text that would need less wraps onto more lines at this size */
  function floorOf(l, wm) {
    var cap = capOf(l, wm);
    return Math.max(22, Math.min(0.045 * wm, isFinite(cap) ? 0.45 * cap : 1e9));
  }

  var heroOther = 270;
  /* fit every line of the given groups (all groups by default) to its group width */
  function fitAll(only) {
    var groups = (only || $$('.fit-group')).filter(function (g) { return g.isConnected; });
    var items = groups.map(function (g) { return { g: g, lines: $$('.fit-line', g) }; });
    items.forEach(function (it) {            /* A: write */
      it.g.style.removeProperty('--measure');
      it.lines.forEach(function (l) {
        geom(l);
        l.classList.remove('wrap');
        l.style.fontSize = '100px'; l.style.letterSpacing = ''; l.style.marginInlineEnd = '';
        l.style.marginInlineStart = ''; l.style.transform = '';
      });
    });
    var desktop = window.innerWidth >= 760;
    items.forEach(function (it) {            /* B: read */
      it.W = it.g.getBoundingClientRect().width;
      it.w = it.lines.map(function (l) {
        var w = l.getBoundingClientRect().width;
        return Math.max(w - (l._lb + l._rb) * 100, 10);
      });
      if (it.g.dataset.hero && it.W > 0) {
        var hero = document.getElementById('top');
        it.budget = window.innerHeight - document.getElementById('header').offsetHeight -
          (hero.getBoundingClientRect().height - it.g.getBoundingClientRect().height);
        it.gap = parseFloat(getComputedStyle(it.g.firstElementChild).rowGap) || 8;
        heroOther = Math.max(120, hero.getBoundingClientRect().height - it.g.getBoundingClientRect().height);
      }
    });
    items.forEach(function (it) {            /* C: write */
      var W = it.W, Wm = W, ar = isAr();
      if (!(W > 0)) return;
      function sizes(wm) {
        return it.lines.map(function (l, i) { return Math.min(100 * wm / it.w[i], capOf(l, wm)); });
      }
      var sz = sizes(Wm);
      var needsWrap = it.lines.some(function (l, i) { return sz[i] < floorOf(l, Wm); });
      if (it.g.dataset.hero && desktop && it.budget > 120 && !needsWrap) {
        var gaps = it.gap * (it.lines.length - 1), h = gaps;
        it.lines.forEach(function (l, i) { h += sz[i] * l._lh; });
        if (h > it.budget) {
          var f = Math.max(0.5, Math.min(1, (it.budget - gaps) / (h - gaps)));
          Wm = W * f; sz = sizes(Wm);
        }
      }
      if (Wm < W - 1) it.g.style.setProperty('--measure', Wm + 'px');
      it.Wm = Wm;
      it.lines.forEach(function (l, i) {
        var size = sz[i], fl = floorOf(l, Wm);
        if (size < fl) {                       /* too long for one line: floor size, wrap onto more lines */
          l.classList.add('wrap');
          l.style.fontSize = fl.toFixed(2) + 'px';
          return;
        }
        var w = it.w[i] * size / 100;
        l.style.fontSize = size.toFixed(2) + 'px';
        if (l._lb) l.style.marginInlineStart = (-l._lb * size).toFixed(2) + 'px';
        var gap = Wm - w, txt = l.firstChild.textContent;
        if (gap > 1.5 && l.dataset.mode !== 'num') {
          if (!arText(txt)) {
            var n = txt.length;
            if (n > 1) {
              var ls = Math.min(gap / (n - 1), size * 0.5);
              if (ls > 0.5) { l.style.letterSpacing = ls.toFixed(2) + 'px'; l.style.marginInlineEnd = (-ls).toFixed(2) + 'px'; }
            }
          } else {
            var sx = Math.min(Wm / w, 1.35);
            if (sx > 1.02) { l.style.transform = 'scaleX(' + sx.toFixed(3) + ')'; l.style.transformOrigin = ar ? '100% 50%' : '0 50%'; }
          }
        }
      });
    });
    /* D: verify what was written (font metrics can differ from the measure pass) and shrink any line still too wide */
    var fixes = [];
    items.forEach(function (it) {
      if (!(it.W > 0)) return;
      it.lines.forEach(function (l) {
        if (l.classList.contains('wrap')) return;
        var size = parseFloat(l.style.fontSize) || 0, ls = parseFloat(l.style.letterSpacing) || 0;
        var ink = l.getBoundingClientRect().width - ls - (l._lb + l._rb) * size;
        if (size && ink > it.Wm + 2) fixes.push({ l: l, size: size * it.Wm / ink * 0.996 });
      });
    });
    fixes.forEach(function (f) {
      f.l.style.fontSize = f.size.toFixed(2) + 'px';
      f.l.style.letterSpacing = ''; f.l.style.marginInlineEnd = ''; f.l.style.transform = '';
      f.l.style.marginInlineStart = f.l._lb ? (-f.l._lb * f.size).toFixed(2) + 'px' : '';
    });
  }

  function loadFaces() {
    var jobs = [];
    Object.keys(FACES).forEach(function (k) {
      var f = FACES[k];
      if (f.ar && !isAr()) return;
      jobs.push(document.fonts.load(f.font, f.ar ? 'أحمد الأشول' : 'Ahmed 0123'));
    });
    jobs.push(document.fonts.load('400 16px "Archivo"'), document.fonts.load('700 16px "Cairo"'));
    var timeout = new Promise(function (res) { setTimeout(res, 1800); });
    return Promise.race([Promise.all(jobs).catch(function () {}), timeout]).then(function () { mcache = {}; });
  }

  /* ---------- headings ---------- */
  function buildHeading(sel, main, sub) {
    var g = $(sel), h = clear($('.fit-h', g));
    $$('.fit-sub', g).forEach(function (n) { n.parentNode.removeChild(n); });
    var prev = null, li = 0;
    main = main.filter(Boolean);
    main.forEach(function (tx) {
      var f = pickFace(tx, 0.26, prev); prev = f;
      h.appendChild(mkLine(tx, f, { capk: main.length > 1 ? 0.5 : 0.34, mode: 'track' }, li++));
    });
    if (sub) {
      var f2 = pickFace(sub, 0.1, prev);
      var p = el('p', 'fit-sub');
      p.appendChild(mkLine(sub, f2, { capk: 0.105, mode: 'track' }, li));
      g.appendChild(p);
    }
  }

  /* ---------- sections: which exist, in which order ---------- */
  function computeShown() {
    var doms = S.domains || [];
    shown = {
      about: true,
      skills: doms.length > 0,
      projects: projList().length > 0,
      log: (S.log || []).length > 0 || (S.courses || []).length > 0 || (S.languages || []).length > 0,
      services: priceList().length > 0 || estItems().length > 0,
      contact: true
    };
    secList = SHELL.sections().filter(function (s) { return shown[s.id]; });
  }
  function applySections() {
    var ids = secList.map(function (s) { return s.id; });
    var main = $('#main'), all = $$('main > section.sec');
    var want = ids.map(function (id) { return document.getElementById(id); }).filter(Boolean);
    var rest = all.filter(function (n) { return ids.indexOf(n.id) < 0; });
    var order = want.concat(rest);
    var cur = $$('main > section').map(function (n) { return n.id; }).join();
    var next = ['top'].concat(order.map(function (n) { return n.id; })).join();
    if (cur !== next) order.forEach(function (n) { main.appendChild(n); });
    all.forEach(function (n) {
      n.hidden = ids.indexOf(n.id) < 0;
      n.classList.toggle('sec-last', n === want[want.length - 1]);
    });
    var nav = clear($('#nav'));
    nav.setAttribute('aria-label', cu('nav.aria'));
    secList.forEach(function (s, i) {
      var a = el('a', 'rv', t(s.label), { href: '#' + s.id });
      a.style.setProperty('--i', i);
      if (state.current === s.id) a.setAttribute('aria-current', 'true');
      nav.appendChild(a);
    });
  }

  /* ---------- hero ---------- */
  var heroCount = 0;
  /* choose the line count whose stack fills the most width inside the viewport budget */
  function heroN() {
    var w = window.innerWidth, h = window.innerHeight;
    if (w < 700) return 4;
    var title = t(S.hero && S.hero.title), W = Math.min(w, 1680) - 2 * Math.min(48, Math.max(16, w * 0.034));
    var budget = h - 76 - heroOther, best = 3, bf = -1;
    [3, 2].forEach(function (n) {
      var lines = splitLines(title, n), faces = heroFaces(lines), H = (n - 1) * 8;
      lines.forEach(function (l, i) { H += Math.min(W / (l.length * FACES[faces[i]].em), 0.9 * W) * 0.95; });
      var f = Math.min(1, budget / H);
      if (f > bf + 0.03) { bf = f; best = n; }
    });
    return best;
  }
  function buildHero() {
    var h1 = clear($('#heroTitle'));
    heroCount = heroN();
    var lines = splitLines(t(S.hero && S.hero.title), heroCount), faces = heroFaces(lines);
    lines.forEach(function (tx, i) { h1.appendChild(mkLine(tx, faces[i], { capk: 0.9 }, i)); });
  }
  function regSvg(cls) {
    var s = svgEl('svg', { viewBox: '0 0 30 30', 'aria-hidden': 'true' });
    if (cls) s.setAttribute('class', cls);
    s.appendChild(svgEl('circle', { cx: 15, cy: 15, r: 9, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4 }));
    s.appendChild(svgEl('path', { d: 'M15 1v28M1 15h28', stroke: 'currentColor', 'stroke-width': 2.4 }));
    return s;
  }
  function renderHero() {
    var H = S.hero || {};
    buildHero();
    $('#heroLede').textContent = t(H.lede);
    var ce = $('#ctaEstimate'), cp = $('#ctaProjects');
    ce.textContent = t(H.ctaEstimate);
    cp.textContent = t(H.ctaProjects);
    ce.hidden = !(shown.services && estItems().length);
    cp.hidden = !shown.projects;
    var b = clear($('#repress'));
    add(b, add(el('span', 'reg'), regSvg(), regSvg('reg-c')), el('span', null, ui('hero.repress')));
  }
  function randOff() {
    var a = 2 + Math.random() * 2.2, b = 2 + Math.random() * 2.2;
    return [(Math.random() < 0.5 ? -1 : 1) * a, (Math.random() < 0.5 ? -1 : 1) * b];
  }
  function repress(g) {
    g.classList.remove('in');
    void g.offsetWidth;
    g.classList.add('in');
  }
  function pressAgain() {
    var g = $('#heroFit');
    $$('.fit-line', g).forEach(function (l) {
      var o = randOff();
      l.style.setProperty('--ox', o[0].toFixed(2));
      l.style.setProperty('--oy', o[1].toFixed(2));
    });
    repress(g);
  }
  function initHeroPointer() {
    var hero = $('#top'), grp = $('#heroFit');
    var tx = 0, ty = 0, cx = 0, cy = 0, run = false;
    function loop() {
      cx += (tx - cx) * 0.16; cy += (ty - cy) * 0.16;
      grp.style.setProperty('--px', cx.toFixed(2) + 'px');
      grp.style.setProperty('--py', cy.toFixed(2) + 'px');
      var reg = $('#repress .reg');
      if (reg) { reg.style.setProperty('--rx', (2 + cx * 0.4).toFixed(2) + 'px'); reg.style.setProperty('--ry', (2 + cy * 0.4).toFixed(2) + 'px'); }
      if (Math.abs(tx - cx) > 0.05 || Math.abs(ty - cy) > 0.05) requestAnimationFrame(loop); else run = false;
    }
    function kick() { if (!run) { run = true; requestAnimationFrame(loop); } }
    hero.addEventListener('pointermove', function (e) {
      if (reduced()) return;
      var r = hero.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2 * 12;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2 * 9;
      kick();
    });
    hero.addEventListener('pointerleave', function () { tx = 0; ty = 0; kick(); });
    $('#repress').addEventListener('click', pressAgain);
  }

  /* ---------- chrome ---------- */
  function renderChrome() {
    var name = t(P.name);
    $('#skip').textContent = cu('skip');
    $('#brandName').textContent = name;
    $('.brand').setAttribute('aria-label', name);
    var lb = $('#langBtn');
    lb.textContent = cu('lang.switch');
    lb.setAttribute('aria-label', cu('lang.aria'));
    lb.setAttribute('lang', isAr() ? 'en' : 'ar');
    $('#footName').textContent = '© ' + new Date().getFullYear() + ' ' + name;
    $('#footTop').textContent = ui('foot.top');
  }

  /* ---------- about ---------- */
  function fact(num, label, dark, i) {
    var f = el('div', 'fact rv' + (dark ? ' fact-b' : ''));
    f.style.setProperty('--i', i);
    var g = el('div', 'fit-group');
    g.appendChild(mkLine(num, 'anton', { capk: 0.7, mode: 'num', noUp: true }, 0));
    return add(f, g, el('p', 'fact-lbl', label));
  }
  function renderAbout() {
    var A = S.about || {};
    buildHeading('[data-sec="about"]', [t(S.nav && S.nav.about)], t(P.name));
    $('#aboutP1').textContent = t(A.p1);
    $('#aboutP2').textContent = t(A.p2);
    var facts = clear($('#facts'));
    if (P.years) facts.appendChild(fact(String(P.years), ui('about.years'), false, 0));
    if (P.erpApps) facts.appendChild(fact(String(P.erpApps), ui('about.apps'), true, 1));
    facts.hidden = !facts.firstChild;
  }

  /* ---------- skills: word wall ---------- */
  function domSkills(d) { return (S.skills || []).filter(function (k) { return k && k.domain === d.id; }); }
  function chips(d, cls) {
    var ul = el('ul', 'tags ' + cls), list = domSkills(d);
    list.forEach(function (k) { ul.appendChild(el('li', null, SHELL.skillName(k.id))); });
    if (!list.length) ul.appendChild(el('li', 'tag-none', ui('skills.none')));
    return ul;
  }
  function pickSkill() {
    var ids = (S.domains || []).map(function (d) { return d.id; });
    if (state.skill && ids.indexOf(state.skill) >= 0) return state.skill;
    return ids.indexOf('erp') >= 0 ? 'erp' : ids[0];
  }
  function renderWallDetail() {
    var box = clear($('#wallDetail')), d = (S.domains || []).filter(function (x) { return x.id === state.skill; })[0];
    box.hidden = !d;
    if (!d) return;
    add(box, el('p', 'lbl', ui('skills.inDomain') + ' ' + t(d.label)), chips(d, 'wd-chips'));
  }
  function setSkill(id) {
    state.skill = id;
    $$('.cell').forEach(function (c) {
      var on = c.dataset.id === id;
      c.classList.toggle('is-on', on);
      $('.word', c).setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    renderWallDetail();
  }
  /* rows of about three cells, balanced, generated from the list length */
  function rowSizes(n) {
    var rows = Math.ceil(n / 3), base = Math.floor(n / rows), rem = n % rows, out = [];
    for (var r = 0; r < rows; r++) out.push(base + (r < rem ? 1 : 0));
    return out;
  }
  function renderSkills() {
    if (!shown.skills) return;
    var doms = S.domains || [];
    state.skill = pickSkill();
    buildHeading('[data-sec="skills"]', [t(S.nav && S.nav.skills)], doms.length + ' ' + ui('skills.domains'));
    var wall = clear($('#wall')), at = 0;
    rowSizes(doms.length).forEach(function (n, r) {
      var row = el('div', 'wall-row rv');
      row.style.setProperty('--i', Math.min(r, 5));
      for (var k = 0; k < n && at < doms.length; k++, at++) {
        var d = doms[at], label = t(d.label), on = d.id === state.skill, sid = safe(d.id);
        var cell = el('div', 'cell inv-host' + (on ? ' is-on' : ''));
        cell.dataset.id = d.id;
        cell.style.setProperty('--g', Math.min(4 + label.length * 0.55, 24).toFixed(2));
        var longest = Math.max.apply(null, label.split(/\s+/).map(function (w) { return w.length; }));
        var face = arText(label) ? (at % 2 ? 'd2' : 'd1') : (longest <= 4 ? 'd2' : (longest <= 7 ? 'd3' : 'd1'));
        var btn = el('button', 'word', null, { type: 'button', id: 'w-' + sid, 'aria-controls': 'sum-' + sid, 'aria-expanded': on ? 'true' : 'false' });
        var lab = el('span', 'w-label ' + face, label);
        lab.style.setProperty('--k', { d1: 1, d2: 1.1, d3: 1.22 }[face]);
        add(btn, el('span', 'w-idx', pad2(at + 1)), lab);
        var sw = el('div', 'w-sumw');
        add(sw, add(el('div', 'w-sumbox'), el('p', 'w-sum', t(d.summary), { id: 'sum-' + sid }), chips(d, 'w-chips')));
        add(cell, btn, sw);
        row.appendChild(cell);
      }
      wall.appendChild(row);
    });
    renderWallDetail();
  }

  /* ---------- projects: ranked rows ---------- */
  function yearsText(y) { y = String(y || ''); return /-\s*$/.test(y) ? y.replace(/\s*-\s*$/, '') + ' - ' + cu('log.present') : y; }
  function openProj(id, focusRow) {
    var prev = state.proj;
    state.proj = id;
    $$('.proj').forEach(function (li) {
      var open = li.dataset.id === id;
      if (!open && li.classList.contains('open')) { li.classList.add('instant'); setTimeout(function () { li.classList.remove('instant'); }, 60); }
      li.classList.toggle('open', open);
      var row = $('.row', li);
      row.classList.toggle('is-on', open);
      row.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    if (id && id !== prev) SHELL.track('project_open', { id: id });
    if (id) {
      var r = $('.proj.open .row');
      if (r) setTimeout(function () { r.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }); }, 80);
    } else if (focusRow) {
      var row2 = $('#r-' + safe(focusRow));
      if (row2) row2.focus();
    }
  }
  function detail(p) {
    var wrap = el('div', 'detail-body');
    var main = el('div', 'd-main');
    add(main, el('p', 'lbl', cu('projects.role')), el('p', 'd-role', t(p.role)), el('p', 'd-sum', t(p.summary)));
    var hl = el('ul', 'd-hl');
    (p.highlights || []).forEach(function (h) {
      var li = el('li');
      add(li, el('p', 'd-val', String(h.value == null ? '' : h.value)), el('p', null, t(h.label)));
      hl.appendChild(li);
    });
    var st = el('div', 'd-stack');
    var tags = el('ul', 'tags');
    (p.stack || []).forEach(function (s) { tags.appendChild(el('li', null, SHELL.skillName(s))); });
    add(st, el('p', 'lbl', cu('projects.stack')), tags);
    add(wrap, main, hl.firstChild ? hl : null, tags.firstChild ? st : null);
    var frag = SHELL.projectDetail(p);
    if (frag && frag.childNodes.length) wrap.appendChild(add(el('div', 'd-more'), frag));
    var act = el('div', 'd-act');
    var wa = el('a', 'btn btn-ink', ui('projects.discuss'), {
      href: 'https://wa.me/' + P.whatsapp + '?text=' + encodeURIComponent(ui('projects.waMsg') + t(p.name)), target: '_blank', rel: 'noopener'
    });
    wa.addEventListener('click', function () { SHELL.track('cta_whatsapp', { from: 'project' }); });
    var cl = el('button', 'btn btn-line', cu('projects.close'), { type: 'button', 'data-close': p.id });
    add(act, wa, cl);
    return add(wrap, act);
  }
  function renderProjects() {
    var list = projList();
    if (!shown.projects) { state.proj = null; return; }
    if (state.proj && !list.some(function (p) { return p.id === state.proj; })) state.proj = null;
    var codes = [list[0].code, list[list.length - 1].code].filter(Boolean);
    buildHeading('[data-sec="projects"]', [t(S.titles && S.titles.projects)], list.length > 1 && codes.length > 1 ? codes[0] + ' - ' + codes[1] : (codes[0] || ''));
    var ol = clear($('#rank'));
    list.forEach(function (p, i) {
      var open = state.proj === p.id, sid = safe(p.id);
      var li = el('li', 'proj rv' + (open ? ' open' : ''));
      li.dataset.id = p.id;
      li.style.setProperty('--i', Math.min(i, 5));
      var row = el('button', 'row inv-host' + (open ? ' is-on' : ''), null, { type: 'button', id: 'r-' + sid, 'aria-expanded': open ? 'true' : 'false', 'aria-controls': 'd-' + sid });
      var num = el('span', 'num ov');
      add(num, el('span', 'ink', pad2(i + 1)), el('span', 'cob', pad2(i + 1), { 'aria-hidden': 'true' }));
      var o = OFFS[i % OFFS.length];
      num.style.setProperty('--ox', o[0]); num.style.setProperty('--oy', o[1]);
      var main = el('span', 'rmain');
      add(main,
        add(el('span', 'rtop'), p.code ? el('span', 'code lat', p.code) : null, p.years ? el('span', 'ryears lat', yearsText(p.years)) : null),
        el('span', 'rname', t(p.name)),
        el('span', 'rsector', t(p.sector)));
      add(row, num, main, el('span', 'plus', null, { 'aria-hidden': 'true' }));
      var det = el('div', 'detail', null, { id: 'd-' + sid, role: 'region', 'aria-label': t(p.name) });
      add(det, add(el('div', 'detail-in'), detail(p)));
      add(li, row, det);
      ol.appendChild(li);
    });
  }

  /* ---------- log: printed schedule ---------- */
  var mFmt = {};
  function fmtDate(s) {
    if (!s) return cu('log.present');
    var p = String(s).split('-');
    if (p.length < 2) return p[0];
    var k = isAr() ? 'ar-u-nu-latn' : 'en-GB';
    mFmt[k] = mFmt[k] || new Intl.DateTimeFormat(k, { month: 'short', year: 'numeric' });
    return mFmt[k].format(new Date(+p[0], +p[1] - 1, 1));
  }
  function renderLog() {
    if (!shown.log) return;
    var log = S.log || [];
    var years = log.map(function (e) { return parseInt(String(e.from || '').slice(0, 4), 10); }).filter(isFinite);
    var sub = years.length ? Math.min.apply(null, years) + ' - ' + cu('log.present') : '';
    buildHeading('[data-sec="log"]', [t(S.titles && S.titles.log)], sub);
    var ol = $('#sched'), parent = ol.parentNode;
    $$('.shead', parent).forEach(function (n) { parent.removeChild(n); });
    clear(ol);
    if (log.length) {
      var head = el('div', 'shead', null, { 'aria-hidden': 'true' });
      add(head, el('span', 'lbl', ui('log.when')), el('span', 'lbl', ui('log.position')), el('span', 'lbl', ui('log.org')));
      parent.insertBefore(head, ol);
    }
    log.forEach(function (e, i) {
      var li = el('li', 'srow rv');
      li.style.setProperty('--i', Math.min(i, 5));
      var when = el('div', 's-when');
      add(when, el('span', 's-year', String(e.from || '').slice(0, 4)),
        el('span', 's-range lat', fmtDate(e.from) + ' - ' + fmtDate(e.to)));
      if (!e.to) when.appendChild(el('span', 's-now', ui('log.now')));
      var mainc = el('div', 's-main');
      add(mainc, e.edu ? el('p', 'lbl s-edu', ui('log.edu')) : null, el('h3', 's-title', t(e.title)));
      var pts = tl(e.points);
      if (pts.length) {
        var ul = el('ul', 's-points');
        pts.forEach(function (x) { ul.appendChild(el('li', null, x)); });
        mainc.appendChild(ul);
      }
      add(li, when, mainc, el('p', 's-org', t(e.org)));
      ol.appendChild(li);
    });
    ol.hidden = !log.length;
    var lc = clear($('#lc'));
    [[cu('log.courses'), (S.courses || []).map(t).filter(Boolean)], [cu('log.languages'), (S.languages || []).map(t).filter(Boolean)]].forEach(function (x, i) {
      if (!x[1].length) return;
      var box = el('div', 'lc-box rv'), ul2 = el('ul', 'lc-list');
      box.style.setProperty('--i', i);
      x[1].forEach(function (s) { ul2.appendChild(el('li', null, s)); });
      lc.appendChild(add(box, el('p', 'lbl', x[0]), ul2));
    });
    lc.hidden = !lc.firstChild;
  }

  /* ---------- services: price-list posters ---------- */
  function priceSpan(list) {
    var priced = list.filter(function (s) { return s.price && s.price.mode !== 'ask'; });
    if (!priced.length) return '';
    var lo = Math.min.apply(null, priced.map(function (s) { return +s.price.min || 0; }));
    var open = priced.some(function (s) { return s.price.mode === 'from'; });
    var hi = Math.max.apply(null, priced.map(function (s) { return s.price.max == null ? +s.price.min || 0 : +s.price.max; }));
    if (open) return SHELL.price(lo, null, 'from');
    return SHELL.price(lo, hi > lo ? hi : null, hi > lo ? 'range' : 'fixed');
  }
  function renderServices() {
    if (!shown.services) return;
    var list = priceList(), pr = S.pricing || {};
    buildHeading('[data-sec="services"]', [t(S.titles && S.titles.services)], priceSpan(list));
    var ul = clear($('#prices'));
    ul.hidden = !list.length;
    list.forEach(function (sv, i) {
      var p = sv.price || {};
      var li = el('li', 'price rv inv-host');
      li.style.setProperty('--i', i % 2);
      var head = add(el('div', 'p-head'), sv.code ? el('span', 'lbl code lat', sv.code) : el('span'),
        sv.badge && t(sv.badge) ? el('span', 'badge', t(sv.badge)) : null);
      var label = SHELL.price(p.min, p.max, p.mode);
      var g = el('div', 'fit-group p-fit');
      g.appendChild(mkLine(label, numFace(label), { cap: 132, mode: 'num', noUp: true }, 0));
      add(li, head, el('h3', 'p-title', t(sv.title)), t(sv.text) ? el('p', 'p-text', t(sv.text)) : null);
      var inc = (sv.includes || []).map(t).filter(Boolean);
      if (inc.length) {
        var iu = el('ul', 'p-inc');
        inc.forEach(function (x) { iu.appendChild(el('li', null, x)); });
        li.appendChild(iu);
      }
      li.appendChild(g);
      if (sv.unit && t(sv.unit)) li.appendChild(add(el('p', 'p-meta'), el('span', null, t(sv.unit))));
      ul.appendChild(li);
    });
    var foot = clear($('#pFoot'));
    var notes = [t(pr.notes), t(pr.validity)].filter(Boolean);
    notes.forEach(function (n) { foot.appendChild(el('p', 'p-note', n)); });
    if (P.guidePdf && /^(\/|https?:)/.test(P.guidePdf)) {
      foot.appendChild(el('a', 'btn btn-line', cu('services.guide'), { href: P.guidePdf, target: '_blank', rel: 'noopener' }));
    }
    foot.hidden = !foot.firstChild;
    renderEst(false);
  }

  /* ---------- estimator (built only from SHELL.estimator()) ---------- */
  var estUsed = false;
  function estTouch() { if (!estUsed) { estUsed = true; SHELL.track('estimator_use'); } }
  function itemById(id) { return estItems().filter(function (x) { return x.id === id; })[0]; }
  function priceWithUnit(it) { return it.priceLabel + (it.unit ? ' / ' + it.unit : ''); }
  function reqText(it) {
    var svc = (S.services || []).filter(function (s) { return s.id === it.id; })[0];
    var names = ((svc && svc.requires) || []).map(function (id) {
      var r = (S.services || []).filter(function (x) { return x.id === id; })[0];
      return r ? t(r.title) : id;
    });
    return ui('est.requires') + (names.length ? ' ' + names.join(', ') : '');
  }
  function optBody(it, price) {
    var b = el('span', 'opt-b');
    add(b, add(el('span', 'opt-h'), el('span', 'opt-t', it.title), el('span', 'opt-p', price == null ? priceWithUnit(it) : price)),
      it.text ? el('span', 'opt-x', it.text) : null,
      it.disabled ? el('span', 'opt-r', reqText(it)) : null);
    return b;
  }
  function choiceCell(opts) {
    var g = opts[0].group, gid = 'g-' + safe(g), any = opts.some(function (o) { return o.selected; });
    var cell = el('div', 'est-cell est-group', null, { role: 'radiogroup', 'aria-labelledby': gid + '-l' });
    cell.appendChild(el('span', 'lbl', ui('est.choose'), { id: gid + '-l' }));
    function opt(it, none) {
      var on = none ? !any : !!it.selected;
      var lab = el('label', 'opt' + (on ? ' is-on' : '') + (!none && it.disabled ? ' is-dis' : ''));
      var inp = el('input', null, null, { type: 'radio', name: gid, value: none ? '' : it.id, 'data-ctl': none ? gid + ':none' : it.id, 'data-group': g });
      inp.checked = on; inp.disabled = !none && !!it.disabled;
      lab.appendChild(inp);
      if (none) lab.appendChild(add(el('span', 'opt-b'), add(el('span', 'opt-h'), el('span', 'opt-t', ui('est.none')))));
      else lab.appendChild(optBody(it));
      return lab;
    }
    cell.appendChild(opt(null, true));
    opts.forEach(function (it) { cell.appendChild(opt(it, false)); });
    return cell;
  }
  function stepperCell(it) {
    var c = el('div', 'est-cell' + (it.disabled ? ' is-dis' : ''), null, { role: 'group', 'aria-labelledby': 'eq-' + safe(it.id) });
    var step = it.step || 1, qty = +it.selected || 0, ctl = el('div', 'step-ctl');
    var minus = el('button', 'sbtn', null, { type: 'button', 'data-id': it.id, 'data-d': '-1', 'data-ctl': it.id + ':dec', 'aria-label': cu('est.decrease') + ': ' + it.title });
    var plus = el('button', 'sbtn plus-b', null, { type: 'button', 'data-id': it.id, 'data-d': '1', 'data-ctl': it.id + ':inc', 'aria-label': cu('est.increase') + ': ' + it.title });
    minus.disabled = it.disabled || qty <= 0;
    plus.disabled = it.disabled || !(it.qtyMax > 0) || qty >= it.qtyMax;
    var out = el('output', 'step-val', String(qty), { 'aria-live': 'off' });
    add(ctl, minus, out, plus);
    return add(c, el('span', 'lbl', it.title, { id: 'eq-' + safe(it.id) }), el('span', 'step-sub', priceWithUnit(it)),
      it.text ? el('span', 'step-sub', it.text) : null, it.disabled ? el('span', 'opt-r', reqText(it)) : null, ctl);
  }
  function toggleCell(it) {
    var on = !!it.selected;
    var c = el('label', 'est-cell tog' + (on ? ' is-on' : '') + (it.disabled ? ' is-dis' : ''));
    var inp = el('input', null, null, { type: 'checkbox', role: 'switch', 'data-ctl': it.id, 'data-id': it.id });
    inp.checked = on; inp.disabled = !!it.disabled;
    var sw = el('span', 'sw', null, { 'aria-hidden': 'true' });
    var body = el('span', 'tog-b');
    add(body, el('span', 'lbl', it.title), el('span', 'step-sub', priceWithUnit(it)),
      it.text ? el('span', 'step-sub', it.text) : null, it.disabled ? el('span', 'opt-r', reqText(it)) : null);
    return add(c, inp, sw, body);
  }
  function amt(a) { return SHELL.price(a.min, a.max); }
  function renderEst(animate) {
    var box = $('#est'), live = $('#estLive');
    var api = SHELL.estimator(), items = api.items();
    if (!shown.services || !items.length) { box.hidden = true; clear(box); live.textContent = ''; return; }
    box.hidden = false;
    var ae = document.activeElement, key = ae && box.contains(ae) ? ae.getAttribute('data-ctl') : null;
    clear(box);
    var res = api.result(), pr = S.pricing || {};
    box.appendChild(el('h3', 'est-title', t(pr.estimatorTitle) || t(S.hero && S.hero.ctaEstimate)));
    var grid = el('div', 'est-grid'), done = {};
    items.forEach(function (it) {
      if (it.kind === 'choice') {
        if (done[it.group]) return;
        done[it.group] = 1;
        grid.appendChild(choiceCell(items.filter(function (x) { return x.kind === 'choice' && x.group === it.group; })));
      } else if (it.kind === 'quantity') grid.appendChild(stepperCell(it));
      else grid.appendChild(toggleCell(it));
    });
    box.appendChild(grid);

    var out = el('div', 'est-out');
    if (!res.empty) {
      var ul = el('ul', 'est-lines', null, { 'aria-label': ui('est.selection') });
      function line(cls, a, b) { ul.appendChild(add(el('li', cls), el('span', null, a), el('span', 'lat', b))); }
      res.lines.forEach(function (l) { line('', l.title + (l.qty > 1 ? ' x ' + l.qty : ''), l.label); });
      if (res.discount || res.vat) line('ln-sub', ui('est.subtotal'), SHELL.price(res.subtotal.min, res.subtotal.open ? null : res.subtotal.max, res.subtotal.open ? 'from' : undefined));
      if (res.discount) line('ln-d', t(pr.discount && pr.discount.label) + ' ' + res.discount.percent + '%', '- ' + amt(res.discount.amount));
      if (res.vat) line('ln-d', t(pr.vat && pr.vat.label) + ' ' + res.vat.percent + '%', '+ ' + amt(res.vat.amount));
      out.appendChild(ul);
    }
    var big = res.empty ? SHELL.price(0, 0, 'fixed') : res.label;
    var tot = el('div', 'est-total');
    var fg = el('div', 'fit-group est-fit');
    fg.appendChild(mkLine(big, numFace(big), { cap: 240, mode: 'num', noUp: true }, 0));
    add(tot, el('p', 'lbl', ui('est.total')), fg);
    var hint = res.empty ? res.label : t(pr.notes);
    if (hint) tot.appendChild(el('p', 'est-hint', hint));
    var msg = api.message(), subj = cu('msg.subject'), act = el('div', 'est-act');
    var send = el('button', 'btn btn-paper', ui('est.send'), { type: 'button', 'data-act': 'send', 'data-ctl': 'act:send' });
    send.disabled = res.empty;
    var wa = el('a', 'btn btn-line' + (res.empty ? ' is-dis' : ''), cu('est.sendWhatsapp'), { 'data-act': 'wa', 'data-ctl': 'act:wa' });
    var ml = el('a', 'btn btn-line' + (res.empty ? ' is-dis' : ''), cu('est.sendEmail'), { 'data-act': 'mail', 'data-ctl': 'act:mail' });
    if (res.empty) { wa.setAttribute('aria-disabled', 'true'); ml.setAttribute('aria-disabled', 'true'); }
    else {
      wa.href = 'https://wa.me/' + P.whatsapp + '?text=' + encodeURIComponent(msg); wa.target = '_blank'; wa.rel = 'noopener';
      ml.href = 'mailto:' + P.email + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(msg);
    }
    var reset = el('button', 'btn-text', cu('est.reset'), { type: 'button', 'data-act': 'reset', 'data-ctl': 'act:reset' });
    add(act, send, wa, ml, reset);
    tot.appendChild(act);
    out.appendChild(tot);
    box.appendChild(out);
    live.textContent = ui('est.total') + ': ' + big;
    if (box.classList.contains('in') || animate) fg.classList.add('in');
    fitAll([fg]);
    if (key) {
      var nodes = $$('[data-ctl]', box);
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].getAttribute('data-ctl') === key && !nodes[i].disabled) { nodes[i].focus({ preventScroll: true }); break; }
      }
    }
  }
  function onEstClick(e) {
    var api = SHELL.estimator();
    var b = e.target.closest && e.target.closest('.sbtn');
    if (b) {
      if (b.disabled) return;
      var it = itemById(b.dataset.id);
      if (!it) return;
      var step = it.step || 1, cur = +it.selected || 0, next;
      if (b.dataset.d === '1') next = cur === 0 ? Math.max(step, it.qtyMin || 0, 1) : Math.min(it.qtyMax, cur + step);
      else { next = cur - step; if (next < Math.max(it.qtyMin || 0, 1)) next = 0; }
      estTouch();
      api.set(it.id, next);
      return;
    }
    var a = e.target.closest && e.target.closest('[data-act]');
    if (!a) return;
    var act = a.dataset.act;
    if (act === 'reset') { estTouch(); api.reset(); }
    else if (act === 'send') {
      if (a.disabled) return;
      var m = api.message();
      SHELL.openContact({ subject: cu('msg.subject'), message: m, estimate: m });
    } else if (act === 'wa') { if (a.getAttribute('aria-disabled') === 'true') e.preventDefault(); else SHELL.track('cta_whatsapp', { from: 'estimate' }); }
    else if (act === 'mail') { if (a.getAttribute('aria-disabled') === 'true') e.preventDefault(); else SHELL.track('cta_email', { from: 'estimate' }); }
  }
  function onEstChange(e) {
    var inp = e.target;
    if (!inp || inp.tagName !== 'INPUT') return;
    var api = SHELL.estimator();
    estTouch();
    if (inp.type === 'radio') {
      var changed = false;
      if (inp.value) changed = api.set(inp.value, true);
      else {
        var cur = estItems().filter(function (x) { return x.kind === 'choice' && x.group === inp.getAttribute('data-group') && x.selected; })[0];
        changed = cur ? api.set(cur.id, false) : false;
      }
      if (!changed) renderEst(false);
    } else if (inp.type === 'checkbox') {
      if (!api.set(inp.getAttribute('data-id'), inp.checked)) renderEst(false);
    }
  }

  /* ---------- contact ---------- */
  function bandLine(text, opt, target) {
    var g = el('div', 'fit-group');
    g.appendChild(mkLine(text, pickFace(text, target, null), opt, 0));
    return g;
  }
  function renderContact() {
    var C = S.contact || {};
    buildHeading('[data-sec="contact"]', splitLines(t(C.title), 2));
    $('#contactLede').textContent = t(C.lede);
    var av = $('#avail');
    av.textContent = t(S.status && S.status.available);
    av.hidden = !(S.status && S.status.on) || !av.textContent;
    var box = clear($('#bands'));
    var wa = el('a', 'band band-wa dark rv', null, { href: 'https://wa.me/' + P.whatsapp, target: '_blank', rel: 'noopener' });
    add(wa, add(el('span', 'band-k'), el('span', null, ui('contact.openWa')), el('span', 'lat', P.phone || '')),
      bandLine(ui('contact.wa'), { capk: 0.34, mode: 'track' }, 0.3));
    wa.addEventListener('click', function () { SHELL.track('cta_whatsapp', { from: 'contact' }); });
    var msg = el('button', 'band band-m band-msg inv-host rv', null, { type: 'button' });
    msg.style.setProperty('--i', 1);
    add(msg, add(el('span', 'band-k'), el('span', null, ui('contact.write'))), bandLine(cu('message.button'), { capk: 0.34, mode: 'track' }, 0.3));
    msg.addEventListener('click', function () { SHELL.openContact(); });
    var mail = el('a', 'band band-m inv-host rv', null, { href: 'mailto:' + P.email });
    mail.style.setProperty('--i', 2);
    var mg = el('div', 'fit-group');
    mg.appendChild(mkLine(P.email || '', 'slab', { capk: 0.2, mode: 'track', noUp: true }, 0));
    add(mail, add(el('span', 'band-k'), el('span', null, ui('contact.email'))), mg);
    mail.addEventListener('click', function () { SHELL.track('cta_email', { from: 'contact' }); });
    var pair = el('div', 'band-pair');
    [['github', P.github, 3], ['linkedin', P.linkedin, 4]].forEach(function (x) {
      if (!x[1]) return;
      var a = el('a', 'band band-m inv-host rv', null, { href: x[1], target: '_blank', rel: 'noopener' });
      a.style.setProperty('--i', x[2]);
      var tx = ui('contact.' + x[0]);
      add(a, add(el('span', 'band-k'), el('span', null, tx)), bandLine(tx, { capk: 0.5, mode: 'track' }, 0.2));
      pair.appendChild(a);
    });
    pair.classList.toggle('solo', pair.childNodes.length < 2);
    var tel = el('a', 'tel rv', null, { href: 'tel:' + String(P.phone || '').replace(/\s+/g, '') });
    tel.style.setProperty('--i', 5);
    add(tel, el('span', 'lbl', ui('contact.phone')), el('span', 'tel-n', P.phone || ''));
    add(box, wa, msg, mail, pair.firstChild ? pair : null, P.phone ? tel : null);
  }

  /* ---------- reveals (IntersectionObserver, no scroll listeners) ---------- */
  var io = null, navIO = null;
  function watch() {
    if (!('IntersectionObserver' in window)) { $$('.rv, .fit-group').forEach(function (n) { n.classList.add('in'); }); return; }
    if (io) io.disconnect();
    io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.1, rootMargin: '0px 0px -5% 0px' });
    $$('.rv:not(.in), .fit-group:not(.in)').forEach(function (n) { io.observe(n); });
  }
  function repressVisible() {
    $$('.fit-group.in').forEach(function (g) {
      var r = g.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight) repress(g);
    });
  }
  function initNavSpy() {
    if (!('IntersectionObserver' in window)) return;
    navIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        state.current = e.target.id;
        $$('#nav a').forEach(function (a) {
          if (a.getAttribute('href') === '#' + state.current) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-35% 0px -60% 0px' });
    $$('main section.sec').forEach(function (s) { navIO.observe(s); });
  }

  /* ---------- events (installed once) ---------- */
  function initEvents() {
    $('#langBtn').addEventListener('click', function () { OPT.toggle(); });
    $('#ctaEstimate').addEventListener('click', function () { SHELL.track('cta_estimate'); });
    var wall = $('#wall');
    wall.addEventListener('pointerover', function (e) {
      if (e.pointerType !== 'mouse') return;
      var c = e.target.closest && e.target.closest('.cell');
      if (c && c.dataset.id !== state.skill) setSkill(c.dataset.id);
    });
    wall.addEventListener('focusin', function (e) {
      var c = e.target.closest && e.target.closest('.cell');
      if (c && c.dataset.id !== state.skill) setSkill(c.dataset.id);
    });
    wall.addEventListener('click', function (e) {
      var c = e.target.closest && e.target.closest('.cell');
      if (c) setSkill(c.dataset.id);
    });
    $('#rank').addEventListener('click', function (e) {
      var cl = e.target.closest && e.target.closest('[data-close]');
      if (cl) { openProj(null, cl.dataset.close); return; }
      var row = e.target.closest && e.target.closest('.row');
      if (!row) return;
      var id = row.parentNode.dataset.id;
      openProj(state.proj === id ? null : id);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !state.proj) return;
      var a = document.activeElement;
      if (a === document.body || ($('#rank') && $('#rank').contains(a))) { var id = state.proj; openProj(null, id); }
    });
    var eb = $('#est');
    eb.addEventListener('click', onEstClick);
    eb.addEventListener('change', onEstChange);
    SHELL.estimator().on(function () { renderEst(true); });
    var raf = 0, lw = window.innerWidth, lh = window.innerHeight;
    window.addEventListener('resize', function () {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        var w = window.innerWidth, h = window.innerHeight;
        if (w === lw && (w < 760 || h === lh)) return;
        lw = w; lh = h;
        if (heroN() !== heroCount) buildHero();
        fitAll();
      });
    });
    initHeroPointer();
  }

  /* ---------- render ---------- */
  var first = true;
  function render() {
    S = window.SITE || {}; P = S.profile || {};
    computeShown();
    applySections();
    renderChrome(); renderHero(); renderAbout(); renderSkills(); renderProjects();
    renderLog(); renderServices(); renderContact();
    document.title = (S.seo && t(S.seo.title)) || (t(P.name) + ' | ' + ui('title.suffix'));
    fitAll();
    var wasFirst = first; first = false;
    loadFaces().then(function () {
      fitAll(); watch();
      if (!wasFirst) repressVisible();
    });
  }

  initEvents();
  OPT.on(render);
  initNavSpy();
  if (document.fonts && document.fonts.addEventListener) {
    var tid = 0;
    document.fonts.addEventListener('loadingdone', function () {
      clearTimeout(tid); tid = setTimeout(function () { mcache = {}; fitAll(); }, 60);
    });
  }
})();
