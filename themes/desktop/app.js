/* Desktop OS theme: window manager, menu bar, dock and routing. Classic script, no build.
   Window frames, positions and small UI state live across re-renders; window contents are rebuilt from
   window.SITE on every OPT.on / OPT.refresh (see apps.js, apps2.js, terminal.js). */
(function () {
  'use strict';
  var D = window.DESK, SH = window.SHELL, O = window.OPT;
  var doc = document, body = doc.body;
  body.classList.add('js');
  var h = D.h, icon = D.icon, ctlIcon = D.ctlIcon, t = D.t, U = D.U, clamp = D.clamp;

  var MENU = 48;            // menu bar height (matches --menu-h)
  var RESERVE = 150;        // bottom space kept free for the dock and the shell pill
  var ALL = ['top', 'about', 'skills', 'projects', 'log', 'services', 'contact', 'terminal'];
  var ALIAS = { welcome: 'top', home: 'top', experience: 'log', exp: 'log', timeline: 'log', term: 'terminal', shell: 'terminal', price: 'services', prices: 'services' };

  var wins = {}, order = [], zTop = 20, activeId = null, cascade = 0;
  var avail = {}, availList = [];
  var desktop = doc.getElementById('desktop');
  var dockIn = doc.getElementById('dock-in');
  var dockBg = doc.getElementById('dock-bg');
  var menu = doc.getElementById('menu');

  /* ---------- app registry ---------- */
  function isAvail(id) { return !!(wins[id] && avail[id]); }
  D.titleOf = function (id) {
    if (id === 'top') return U('win.welcome');
    if (id === 'terminal') return U('win.terminal');
    return D.secLabel(id);
  };
  D.resolveApp = function (name) {
    name = String(name || '').toLowerCase();
    if (isAvail(name)) return name;
    return ALIAS[name] && isAvail(ALIAS[name]) ? ALIAS[name] : null;
  };
  D.appNames = function () { return availList.map(function (id) { return id === 'top' ? 'home' : id; }); };
  D.open = function (id) { openApp(id); };

  /* ---------- window manager ---------- */
  function work() {
    var vw = window.innerWidth, vh = window.innerHeight;
    return { x0: 8, y0: MENU + 6, x1: vw - 8, y1: Math.max(MENU + 280, vh - RESERVE) };
  }
  function apply(w) {
    var s = w.el.style;
    s.setProperty('--x', Math.round(w.x) + 'px');
    s.setProperty('--y', Math.round(w.y) + 'px');
    s.setProperty('--w', Math.round(w.w) + 'px');
    s.setProperty('--h', Math.round(w.h) + 'px');
  }
  function place(w) {
    var a = work(), vw = window.innerWidth, vh = window.innerHeight;
    w.w = Math.min(w.app.w * (vw >= 1600 ? 1.12 : 1), a.x1 - a.x0);
    w.h = Math.min(w.app.h + clamp((vh - 760) * 0.6, 0, 200), a.y1 - a.y0);
    var x, y, n = cascade++ % 6;
    if (w.id === 'top') {
      x = (vw - w.w) / 2 - (vw > 1300 ? 50 : 0);
      y = a.y0 + Math.max(0, (a.y1 - a.y0 - w.h) / 2 - 8);
    } else {
      x = a.x0 + 36 + n * 38;
      y = a.y0 + 6 + n * 30;
      if (O.lang === 'ar' || doc.documentElement.dir === 'rtl') x = vw - w.w - x;
    }
    w.x = clamp(x, a.x0, Math.max(a.x0, a.x1 - w.w));
    w.y = clamp(y, a.y0, Math.max(a.y0, a.y1 - w.h));
    apply(w);
  }
  function keepOn(w) {
    var vw = window.innerWidth, vh = window.innerHeight;
    w.w = Math.min(w.w, vw - 16);
    w.h = Math.min(w.h, Math.max(260, vh - MENU - 16));
    w.x = clamp(w.x, 100 - w.w, vw - 100);
    w.y = clamp(w.y, MENU, vh - 48);
  }
  function setOrigin(w) {
    if (!w.dk || !w.dk.isConnected) return;
    var r = w.dk.getBoundingClientRect();
    if (!r.width) return;
    var px = D.isMobile() ? 6 : w.x, py = D.isMobile() ? MENU + 4 : w.y;
    w.el.style.transformOrigin = (r.left + r.width / 2 - px) + 'px ' + (r.top + r.height / 2 - py) + 'px';
  }

  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      var host = e.target.closest('.win'), w = host && wins[host.id];
      if (!w || !w.open || w.min) return;
      e.target.classList.add('in');
      io.unobserve(e.target);
    });
  }, { threshold: 0.05 }) : null;
  function revealIn(w) {
    w.revealed = true;
    var list = w.el.querySelectorAll('.rv:not(.in)');
    for (var i = 0; i < list.length; i++) {
      if (!io || D.reduced()) { list[i].classList.add('in'); continue; }
      io.unobserve(list[i]);
      io.observe(list[i]);
    }
  }

  function updateDock() {
    order.forEach(function (w) {
      var front = w.open && !w.min && activeId === w.id;
      w.dk.classList.toggle('is-run', w.open);
      w.dk.classList.toggle('is-min', w.open && w.min);
      w.dk.classList.toggle('is-front', front);
      w.dk.setAttribute('aria-expanded', w.open && !w.min ? 'true' : 'false');
      w.el.classList.toggle('is-active', front);
      if (w.mi) w.mi.setAttribute('aria-current', front ? 'true' : 'false');
    });
  }
  function renorm() {
    var open = order.filter(function (w) { return w.open; }).sort(function (a, b) { return a.z - b.z; });
    open.forEach(function (w, i) { w.z = i + 1; w.el.style.zIndex = w.z; });
    zTop = open.length + 1;
  }
  function focusWin(w, move) {
    if (zTop > 3000) renorm();
    w.z = ++zTop;
    w.el.style.zIndex = w.z;
    activeId = w.id;
    updateDock();
    if (move) {
      var f = w.app.focus ? w.app.focus(w) : null;
      (f || w.el).focus({ preventScroll: true });
    }
  }
  function frontmost() {
    var best = null;
    order.forEach(function (w) { if (w.open && !w.min && (!best || w.z > best.z)) best = w; });
    return best;
  }
  function openApp(id, o) {
    var w = isAvail(id) ? wins[id] : null;
    if (!w) return;
    var quiet = o && o.quiet;
    var hidden = !w.open || w.min;
    if (!w.placed) { place(w); w.placed = true; }
    if (hidden) {
      var launching = !w.open;
      setOrigin(w);
      w.open = true; w.min = false;
      w.el.classList.remove('is-hidden');
      revealIn(w);
      if (w.app.onOpen) w.app.onOpen(w);
      if (launching && !D.reduced()) {
        w.dk.classList.remove('bounce');
        void w.dk.offsetWidth;
        w.dk.classList.add('bounce');
      }
    }
    focusWin(w, !quiet);
  }
  function hideWin(w, minimize) {
    if (!w.open || w.min) return;
    var had = w.el.contains(doc.activeElement);
    setOrigin(w);
    if (minimize) w.min = true; else { w.open = false; w.min = false; }
    w.el.classList.add('is-hidden');
    if (activeId === w.id) { activeId = null; var nx = frontmost(); if (nx) activeId = nx.id; }
    updateDock();
    if (had && w.dk.isConnected) w.dk.focus({ preventScroll: true });
  }
  function forceClose(w) {
    w.open = false; w.min = false;
    w.el.classList.add('is-hidden');
    if (activeId === w.id) { activeId = null; var nx = frontmost(); if (nx) activeId = nx.id; }
  }
  function closeWin(w) { hideWin(w, false); }
  function minWin(w) { hideWin(w, true); }

  function syncCtl(w) {
    var lab = w.max ? U('win.restore') : U('win.max');
    w.bMax.setAttribute('aria-label', lab);
    w.bMax.replaceChildren(ctlIcon(w.max ? 'restore' : 'max'));
  }
  function toggleMax(w) {
    if (D.isMobile()) return;
    var a = work();
    w.el.classList.add('animating');
    clearTimeout(w.animT);
    w.animT = setTimeout(function () { w.el.classList.remove('animating'); }, 420);
    if (w.max) {
      var r = w.restore; w.x = r.x; w.y = r.y; w.w = r.w; w.h = r.h; w.max = false;
    } else {
      w.restore = { x: w.x, y: w.y, w: w.w, h: w.h };
      w.x = a.x0; w.y = a.y0; w.w = a.x1 - a.x0; w.h = a.y1 - a.y0; w.max = true;
    }
    w.el.classList.toggle('is-max', w.max);
    syncCtl(w);
    apply(w);
  }

  function dragInit(w) {
    var bar = w.bar;
    bar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || D.isMobile() || w.max || e.target.closest('.wc')) return;
      focusWin(w, false);
      var sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y;
      try { bar.setPointerCapture(e.pointerId); } catch (err) { /* capture not available */ }
      w.el.classList.add('dragging');
      function mv(ev) {
        w.x = clamp(ox + ev.clientX - sx, 100 - w.w, window.innerWidth - 100);
        w.y = clamp(oy + ev.clientY - sy, MENU, window.innerHeight - 48);
        apply(w);
      }
      function up() {
        bar.removeEventListener('pointermove', mv);
        bar.removeEventListener('pointerup', up);
        bar.removeEventListener('pointercancel', up);
        w.el.classList.remove('dragging');
        try { bar.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
      }
      bar.addEventListener('pointermove', mv);
      bar.addEventListener('pointerup', up);
      bar.addEventListener('pointercancel', up);
    });
    bar.addEventListener('dblclick', function (e) {
      if (e.target.closest('.wc')) return;
      toggleMax(w);
    });
    var g = w.grip;
    g.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || D.isMobile() || w.max) return;
      e.preventDefault();
      focusWin(w, false);
      var rtl = doc.documentElement.dir === 'rtl';
      var sx = e.clientX, sy = e.clientY, sw = w.w, sh = w.h, edge = w.x + w.w, vw = window.innerWidth, vh = window.innerHeight;
      try { g.setPointerCapture(e.pointerId); } catch (err) { /* capture not available */ }
      w.el.classList.add('dragging');
      function mv(ev) {
        var dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (rtl) {
          w.w = clamp(sw - dx, 340, edge - 4);
          w.x = edge - w.w;
        } else {
          w.w = clamp(sw + dx, 340, vw - w.x - 4);
        }
        w.h = clamp(sh + dy, 260, vh - w.y - 4);
        apply(w);
      }
      function up() {
        g.removeEventListener('pointermove', mv);
        g.removeEventListener('pointerup', up);
        g.removeEventListener('pointercancel', up);
        w.el.classList.remove('dragging');
      }
      g.addEventListener('pointermove', mv);
      g.addEventListener('pointerup', up);
      g.addEventListener('pointercancel', up);
    });
  }

  /* One window per app, created once. Its dock icon and menu item are created here too and attached by renderChrome. */
  function makeWindow(app, id) {
    var bClose = h('button', { class: 'wc wc-close', type: 'button' }, ctlIcon('close'));
    var bMin = h('button', { class: 'wc wc-min', type: 'button' }, ctlIcon('min'));
    var bMax = h('button', { class: 'wc wc-max', type: 'button' }, ctlIcon('max'));
    var titleText = h('span');
    var bar = h('header', { class: 'win-bar' }, [
      h('div', { class: 'win-ctl' }, [bClose, bMin, bMax]),
      h('h2', { class: 'win-title', id: id + '-t' }, [icon(app.key, 16), titleText]),
      h('div', { class: 'win-spacer' })
    ]);
    var bodyEl = h('div', { class: 'win-body' });
    var grip = h('div', { class: 'win-grip', role: 'separator', 'aria-orientation': 'horizontal' });
    var el = h('section', { class: 'win is-hidden', id: id, role: 'dialog', 'aria-labelledby': id + '-t', tabindex: '-1' }, [bar, bodyEl, grip]);
    var w = { id: id, app: app, el: el, bar: bar, body: bodyEl, grip: grip, bMax: bMax, bMin: bMin, bClose: bClose, titleText: titleText, st: {}, open: false, min: false, max: false, placed: false, revealed: false, x: 0, y: 0, w: app.w, h: app.h, z: 0 };
    wins[id] = w; order.push(w);
    bClose.addEventListener('click', function () { closeWin(w); });
    bMin.addEventListener('click', function () { minWin(w); });
    bMax.addEventListener('click', function () { toggleMax(w); });
    el.addEventListener('pointerdown', function () { if (activeId !== id || !el.classList.contains('is-active')) focusWin(w, false); }, true);
    dragInit(w);
    desktop.appendChild(el);

    var tip = h('span', { class: 'dk-tip', 'aria-hidden': 'true' });
    var ic = h('span', { class: 'dk-ic' }, icon(app.key, 24));
    ic.style.setProperty('--g', D.grad(app.key));
    if (app.fg) ic.style.setProperty('--fg', app.fg);
    var dk = h('button', { class: 'dk', type: 'button', 'data-app': id, 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, [ic, tip, h('i', { class: 'dk-run', 'aria-hidden': 'true' })]);
    dk.addEventListener('click', function () {
      if (!w.open || w.min) openApp(id);
      else if (activeId === id) minWin(w);
      else focusWin(w, true);
    });
    w.dk = dk; w.tip = tip;
    if (id !== 'top' && id !== 'terminal') w.mi = h('a', { class: 'mi', href: '#' + id, 'aria-current': 'false' });
    return w;
  }

  /* ---------- rendering ---------- */
  function placeKids(parent, want) {
    want.forEach(function (el, i) { if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] || null); });
    while (parent.children.length > want.length) parent.removeChild(parent.lastElementChild);
  }

  function renderChrome() {
    var prof = D.profile();
    doc.querySelector('.skip').textContent = U('skip');
    doc.querySelector('.brand-name').textContent = t(prof.name);
    doc.querySelector('.brand-role').textContent = U('brand.role');
    menu.setAttribute('aria-label', U('menu.aria'));
    doc.getElementById('dock').setAttribute('aria-label', U('dock.aria'));
    placeKids(menu, availList.map(function (id) { return wins[id].mi; }).filter(Boolean));
    var dks = [dockBg], idx = 0;
    availList.forEach(function (id) {
      var w = wins[id];
      if (id === 'terminal') dks.push(dockIn.querySelector('.dk-sep') || h('span', { class: 'dk-sep', 'aria-hidden': 'true' }));
      w.dk.style.setProperty('--n', idx++);
      w.dk.setAttribute('aria-label', D.titleOf(id));
      w.tip.textContent = D.titleOf(id);
      if (w.mi) w.mi.textContent = D.titleOf(id);
      dks.push(w.dk);
    });
    placeKids(dockIn, dks);

    var cmd = doc.getElementById('cmd');
    cmd.replaceChildren(h('span', { text: U('cmd.btn') }), h('kbd', { text: U('cmd.kbd') }));
    var lang = doc.getElementById('lang');
    lang.textContent = U('lang.btn');
    lang.setAttribute('lang', O.lang === 'ar' ? 'en' : 'ar');
    lang.setAttribute('aria-label', U('lang.aria'));

    var wd = doc.getElementById('widget');
    wd.setAttribute('aria-label', U('widget.aria'));
    var kids = [h('div', { class: 'wd-k', text: t(prof.name) })];
    if (D.statusOn()) kids.push(h('div', { class: 'wd-st' }, [h('span', { class: 'dot' }), h('span', { text: D.statusText() })]));
    var acts = [];
    if (D.waHref('')) acts.push(h('a', { href: D.waHref(''), target: '_blank', rel: 'noopener', text: U('c.whatsapp'), on: { click: function () { D.track('cta_whatsapp'); } } }));
    if (D.mailHref('', '')) acts.push(h('a', { href: D.mailHref('', ''), text: U('c.email'), on: { click: function () { D.track('cta_email'); } } }));
    if (acts.length) kids.push(h('div', { class: 'wd-act' }, acts));
    wd.replaceChildren.apply(wd, kids);
  }

  function renderWin(w) {
    var app = w.app;
    w.titleText.textContent = D.titleOf(w.id);
    w.bClose.setAttribute('aria-label', U('win.close'));
    w.bMin.setAttribute('aria-label', U('win.min'));
    w.grip.setAttribute('aria-label', U('win.resize'));
    syncCtl(w);
    var keep = {}, fid = null;
    w.body.querySelectorAll('[data-keep]').forEach(function (el) { keep[el.getAttribute('data-keep')] = el.scrollTop; });
    var ae = doc.activeElement;
    if (ae && ae !== doc.body && w.body.contains(ae)) fid = ae.getAttribute('data-fid');
    var node = null;
    try { node = app.render(w); } catch (err) { if (window.console) console.error(err); node = h('div', { class: 'pane empty-pane' }); }
    if (!node) return;
    w.body.replaceChildren(node);
    if (w.revealed) {
      w.body.querySelectorAll('.rv').forEach(function (el) { el.classList.add('in'); });
    }
    w.body.querySelectorAll('[data-keep]').forEach(function (el) {
      var k = el.getAttribute('data-keep');
      if (keep[k]) el.scrollTop = keep[k];
    });
    if (fid) {
      var cands = w.body.querySelectorAll('[data-fid]');
      for (var i = 0; i < cands.length; i++) {
        if (cands[i].getAttribute('data-fid') === fid) { cands[i].focus({ preventScroll: true }); break; }
      }
    }
  }

  function tickClock() {
    var d = new Date(), el = doc.getElementById('clock');
    el.textContent = new Intl.DateTimeFormat(D.loc(), { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    el.setAttribute('datetime', d.toISOString());
  }

  function renderAll() {
    var ids = D.sections().map(function (s) { return s.id; }).filter(function (id) { return ALL.indexOf(id) > -1 && id !== 'top' && id !== 'terminal'; });
    availList = ['top'].concat(ids, ['terminal']);
    avail = {};
    availList.forEach(function (id) { avail[id] = true; if (!wins[id]) makeWindow(D.apps[id], id); });
    order.forEach(function (w) { if (!avail[w.id] && w.open) forceClose(w); });
    renderChrome();
    availList.forEach(function (id) { renderWin(wins[id]); });
    tickClock();
    updateDock();
  }

  /* macOS-style dock magnification: gaussian falloff written to CSS variables, eased in rAF. */
  function initMagnify() {
    var MAXS = 1.7, SIG = 62, BASE = 52;
    var items = [], cur = [], centers = [], seq = [], left = 0, dockW = 1;
    var mx = null, raf = 0;
    function measure() {
      var r = dockIn.getBoundingClientRect();
      items = [].slice.call(dockIn.querySelectorAll('.dk'));
      cur = items.map(function (it) { return it._m || 1; });
      left = r.left; dockW = r.width || 1;
      centers = items.map(function (it) { return it.offsetLeft + it.offsetWidth / 2; });
      seq = items.map(function (_, i) { return i; }).sort(function (a, b) { return centers[a] - centers[b]; });
    }
    function tick() {
      raf = 0;
      var moving = false, i, total = 0, extra = [];
      for (i = 0; i < items.length; i++) {
        var d = mx == null ? 9999 : Math.abs(mx - (left + centers[i]));
        var tg = 1 + (MAXS - 1) * Math.exp(-(d * d) / (2 * SIG * SIG));
        cur[i] += (tg - cur[i]) * 0.3;
        if (Math.abs(tg - cur[i]) > 0.002) moving = true; else cur[i] = tg;
        extra[i] = (cur[i] - 1) * BASE;
        total += extra[i];
      }
      var acc = 0;
      seq.forEach(function (idx) {
        var tx = acc + extra[idx] / 2 - total / 2;
        acc += extra[idx];
        items[idx]._m = cur[idx];
        items[idx].style.setProperty('--m', cur[idx].toFixed(3));
        items[idx].style.setProperty('--tx', tx.toFixed(2) + 'px');
      });
      dockBg.style.setProperty('--bgx', (1 + total / dockW).toFixed(4));
      if (moving) raf = requestAnimationFrame(tick);
    }
    function kick() { if (!raf) raf = requestAnimationFrame(tick); }
    function ok(e) { return e.pointerType === 'mouse' && D.canHover() && !D.reduced() && !D.isMobile(); }
    dockIn.addEventListener('pointerenter', function (e) { if (!ok(e)) return; measure(); mx = e.clientX; kick(); });
    dockIn.addEventListener('pointermove', function (e) { if (!ok(e)) return; if (mx == null) measure(); mx = e.clientX; kick(); });
    dockIn.addEventListener('pointerleave', function () { mx = null; kick(); });
    window.addEventListener('resize', function () { if (mx == null) return; measure(); });
  }

  /* ---------- boot ---------- */
  function init() {
    doc.getElementById('lang').addEventListener('click', function () { O.toggle(); });
    doc.getElementById('cmd').addEventListener('click', function () { openApp('terminal'); });
    initMagnify();
    O.on(renderAll);
    setInterval(tickClock, 20000);

    doc.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      var id = D.resolveApp(a.getAttribute('href').slice(1));
      if (!id) return;
      e.preventDefault();
      openApp(id);
      try { history.replaceState(null, '', '#' + id); } catch (err) { /* history may be blocked on file:// */ }
    });
    window.addEventListener('hashchange', function () {
      var id = D.resolveApp(location.hash.slice(1));
      if (id) openApp(id);
    });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        var w = null;
        order.forEach(function (x) { if (x.open && !x.min && x.el.contains(doc.activeElement)) w = x; });
        if (!w && activeId && wins[activeId] && wins[activeId].open && !wins[activeId].min) w = wins[activeId];
        if (!w) return;
        e.preventDefault();
        if (w.app.escape && w.app.escape(w)) return;
        closeWin(w);
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'Backquote' || e.key === '`')) {
        e.preventDefault();
        openApp('terminal');
      }
    });
    var rt = 0;
    window.addEventListener('resize', function () {
      cancelAnimationFrame(rt);
      rt = requestAnimationFrame(function () {
        order.forEach(function (w) {
          if (!w.placed) return;
          if (w.max) { var a = work(); w.x = a.x0; w.y = a.y0; w.w = a.x1 - a.x0; w.h = a.y1 - a.y0; } else keepOn(w);
          apply(w);
        });
      });
    });
    if (D.canHover()) {
      var px = 0, py = 0, pr = 0;
      doc.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse' || D.reduced()) return;
        px = e.clientX / window.innerWidth - 0.5; py = e.clientY / window.innerHeight - 0.5;
        if (pr) return;
        pr = requestAnimationFrame(function () {
          pr = 0;
          doc.documentElement.style.setProperty('--px', px.toFixed(3));
          doc.documentElement.style.setProperty('--py', py.toFixed(3));
        });
      });
    }
    var start = D.resolveApp(location.hash.slice(1)) || 'top';
    setTimeout(function () { openApp(start, { quiet: true }); }, D.reduced() ? 0 : 420);
    setTimeout(function () { body.classList.remove('is-intro'); }, 1800);
  }
  init();
})();
