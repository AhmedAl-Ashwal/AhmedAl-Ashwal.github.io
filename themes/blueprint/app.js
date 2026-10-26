/* Cyanotype Plate - interaction layer. Classic script, no dependencies. */
(function () {
  'use strict';
  var OPT = window.OPT, SHELL = window.SHELL;
  var NS = 'http://www.w3.org/2000/svg';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var booted = false;      /* true after the first full render: rebuilt blocks then appear without the reveal animation */
  var SEC_IDS = ['about', 'skills', 'projects', 'log', 'services', 'contact'];

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function S() { return window.SITE || {}; }               /* read on every use: the admin preview swaps the document */
  function t(o) { return OPT.t(o); }
  function str(o) { var v = t(o); return v == null ? '' : String(v); }
  function ui(k) { return SHELL.ui(k); }
  function uiN(k, n) { return ui(k).replace('{n}', String(n)); }
  /* common interface string from SITE.ui (owner editable), theme default as the fallback */
  function cs(siteKey, themeKey) { var u = S().ui, v = u && u[siteKey] ? str(u[siteKey]) : ''; return v || ui(themeKey); }
  function get(path) { return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, S()); }
  function list(o) {
    var a = o;
    if (o && typeof o === 'object' && !Array.isArray(o)) a = o[OPT.lang] && o[OPT.lang].length ? o[OPT.lang] : o.en;
    return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x; }) : [];
  }
  function h(tag, cls, text, attrs) {
    var e = document.createElement(tag), k;
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (attrs) for (k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function sv(tag, attrs) {
    var e = document.createElementNS(NS, tag), k;
    for (k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function rvc() { return 'rv' + (booted ? ' in' : ''); }

  function words(el, text) {
    if (el.getAttribute('data-src') === text) return;
    el.setAttribute('data-src', text);
    el.textContent = '';
    text.split(' ').forEach(function (w, i, a) {
      var s = h('span', 'w', w);
      s.style.setProperty('--i', i);
      el.appendChild(s);
      if (i < a.length - 1) el.appendChild(document.createTextNode(' '));
    });
  }
  function applyText(root) {
    $$('[data-site]', root).forEach(function (el) {
      var v = get(el.getAttribute('data-site'));
      v = v == null ? '' : str(v);
      if (el.hasAttribute('data-split')) words(el, v); else el.textContent = v;
    });
    $$('[data-ui]', root).forEach(function (el) { el.textContent = ui(el.getAttribute('data-ui')); });
    $$('[data-uiaria]', root).forEach(function (el) { el.setAttribute('aria-label', ui(el.getAttribute('data-uiaria'))); });
  }
  function yearsText(y) { y = String(y == null ? '' : y).trim(); return /-$/.test(y) ? y + ' ' + ui('proj.present') : y; }

  /* ---------- content views (always derived from the current document) ---------- */
  function visibleProjects() { return (S().projects || []).filter(function (p) { return p && p.visible !== false; }); }
  function priceItems() { return (S().services || []).filter(function (s) { return s && s.visible && s.inPriceList; }); }
  function estimator() { return SHELL.estimator(); }
  function estItems() { try { return estimator().items(); } catch (e) { return []; } }
  function svcOf(id) {
    var l = S().services || [], i;
    for (i = 0; i < l.length; i++) if (l[i] && l[i].id === id) return l[i];
    return null;
  }
  function hasContent(id) {
    var s = S();
    if (id === 'skills') return (s.domains || []).length > 0;
    if (id === 'projects') return visibleProjects().length > 0;
    if (id === 'log') return (s.log || []).length > 0;
    if (id === 'services') return priceItems().length > 0 || estItems().length > 0;
    return true;
  }

  /* ---------- sections: nav, order and visibility follow SHELL.sections() ---------- */
  var currentSec = '';
  function renderSections() {
    var main = $('#main');
    var want = SHELL.sections().filter(function (x) { return SEC_IDS.indexOf(x.id) >= 0 && document.getElementById(x.id) && hasContent(x.id); });
    var ids = want.map(function (x) { return x.id; });
    SEC_IDS.forEach(function (id) { var el = document.getElementById(id); if (el) el.hidden = ids.indexOf(id) < 0; });
    var cur = $$('#main > .sec').filter(function (el) { return !el.hidden; }).map(function (el) { return el.id; });
    if (cur.join() !== ids.join()) ids.forEach(function (id) { main.appendChild(document.getElementById(id)); });
    $$('#main > .sec').forEach(function (el) { el.classList.remove('sec-last'); });
    if (ids.length) document.getElementById(ids[ids.length - 1]).classList.add('sec-last');
    var nav = $('#nav');
    nav.textContent = '';
    want.forEach(function (x) {
      var a = h('a', null, null, { href: '#' + x.id });
      a.appendChild(h('span', 'nl', str(x.label)));
      a.setAttribute('aria-current', x.id === currentSec ? 'true' : 'false');
      nav.appendChild(a);
    });
    var canEst = ids.indexOf('services') >= 0 && estItems().length > 0, canProj = ids.indexOf('projects') >= 0;
    $('#ctaEst').hidden = !canEst;
    $('#ctaProj').hidden = !canProj;
    $('.hero .cta').hidden = !canEst && !canProj;
    var st = S().status, on = !!(st && st.on !== false && str(st.available));
    $('#heroStatus').hidden = !on;
    $('#contactStatus').hidden = !on;
  }

  /* ---------- skills: legend of hand-built symbols ---------- */
  var SYM = {
    web: ['M6 9H42V39H6Z', 'M6 17H42', 'M11 13h.01M16 13h.01', 'M12 24H26M12 30H22', 'M30 24H36V32H30Z'],
    backend: ['M8 12H40V20H8Z', 'M8 22H40V30H8Z', 'M8 32H40V40H8Z', 'M13 16h.01M13 26h.01M13 36h.01', 'M28 16H35M28 26H35M28 36H35'],
    mobile: ['M15 5H33a3 3 0 0 1 3 3V40a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Z', 'M20 9H28', 'M17 15H31V31H17Z', 'M24 38h.01'],
    erp: ['M41 24 32.5 38.7 15.5 38.7 7 24 15.5 9.3 32.5 9.3Z', 'M31 24a7 7 0 1 0-14 0 7 7 0 1 0 14 0Z', 'M24 2V9M24 39V46M2 24H7M41 24H46'],
    data: ['M10 12a14 5 0 1 0 28 0 14 5 0 1 0-28 0Z', 'M10 12V36a14 5 0 0 0 28 0V12', 'M10 24a14 5 0 0 0 28 0'],
    ai: ['M28 24a4 4 0 1 0-8 0 4 4 0 1 0 8 0Z', 'M27 8a3 3 0 1 0-6 0 3 3 0 1 0 6 0Z', 'M13 34a3 3 0 1 0-6 0 3 3 0 1 0 6 0Z', 'M41 34a3 3 0 1 0-6 0 3 3 0 1 0 6 0Z', 'M24 20V11M20.7 26.3 12.4 32.3M27.3 26.3 35.6 32.3', 'M22.6 10.6 11.4 31.4M25.4 10.6 36.6 31.4M13 34H35'],
    devops: ['M38 24A14 14 0 0 0 14.1 14.1', 'M21.3 12.9 14.1 14.1 15.3 6.9', 'M10 24A14 14 0 0 0 33.9 33.9', 'M26.7 35.1 33.9 33.9 32.7 41.1'],
    design: ['M24 7 12 41M24 7 36 41', 'M26.5 7a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0Z', 'M17 28Q24 33 31 28', 'M10 41H14M34 41H38', 'M24 2V4.5']
  };
  var SYM_GENERIC = ['M10 10H38V38H10Z', 'M10 10 38 38M38 10 10 38', 'M24 19a5 5 0 1 0 0 10 5 5 0 1 0 0-10Z'];
  function symbolSVG(id, cls) {
    var s = sv('svg', { viewBox: '0 0 48 48', 'class': 'symb ' + cls, 'aria-hidden': 'true', focusable: 'false' });
    (SYM[id] || SYM_GENERIC).forEach(function (d) { s.appendChild(sv('path', { d: d, pathLength: 1, 'class': 'dr' })); });
    return s;
  }
  var skillBtns = [], skillActive = null;   /* skillActive: domain id, '' = all collapsed (narrow screens) */
  function selectSkill(id) {
    skillActive = id;
    skillBtns.forEach(function (b) { b.btn.setAttribute('aria-expanded', b.id === id ? 'true' : 'false'); });
  }
  function renderSkills() {
    var ul = $('#skillList'), doms = S().domains || [], skills = S().skills || [];
    ul.textContent = '';
    skillBtns = [];
    ul.style.setProperty('--n', String(Math.max(1, doms.length)));
    if (skillActive !== '' && !doms.some(function (d) { return d && d.id === skillActive; })) skillActive = doms.length && doms[0] ? doms[0].id : null;
    doms.forEach(function (d, i) {
      if (!d) return;
      var li = h('li', 'lg-item');
      var b = h('button', 'lg-btn', null, { type: 'button', id: 'skb' + i, 'aria-controls': 'skn' + i, 'aria-expanded': d.id === skillActive ? 'true' : 'false' });
      b.appendChild(symbolSVG(d.id, 'sym-s'));
      b.appendChild(h('span', 'lg-name', str(d.label)));
      var n = h('div', 'lg-note', null, { id: 'skn' + i, role: 'region', 'aria-labelledby': 'skb' + i });
      n.appendChild(symbolSVG(d.id, 'sym-l'));
      n.appendChild(h('p', 'id mono', String(d.id).toUpperCase()));
      n.appendChild(h('h3', null, str(d.label)));
      n.appendChild(h('p', null, str(d.summary)));
      var mine = skills.filter(function (k) { return k && k.domain === d.id; });
      if (mine.length) {
        var parts = h('div', 'parts');
        parts.appendChild(h('span', 'parts-h mono', ui('skills.parts')));
        var cl = h('ul', 'chips');
        mine.forEach(function (k) { cl.appendChild(h('li', null, SHELL.skillName(k.id))); });
        parts.appendChild(cl); n.appendChild(parts);
      }
      b.addEventListener('click', function () {
        var narrow = window.matchMedia('(max-width: 899px)').matches;
        if (narrow && skillActive === d.id) selectSkill(''); else selectSkill(d.id);
      });
      b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && window.matchMedia('(min-width: 900px)').matches) selectSkill(d.id); });
      li.appendChild(b); li.appendChild(n); ul.appendChild(li);
      skillBtns.push({ id: d.id, btn: b });
    });
  }

  /* ---------- projects: "details" with balloons and a section view ---------- */
  function glyph(i) {
    var s = sv('svg', { viewBox: '0 0 240 150', 'class': 'dglyph', 'aria-hidden': 'true', focusable: 'false' });
    s.style.setProperty('--d', i % 4);
    var cx = 134, cy = 80, n = 5 + (i % 2), rot = (i * 29) % 60, pts = [], k, a, d = '';
    for (k = 0; k < n; k++) {
      a = (rot + k * 360 / n) * Math.PI / 180;
      pts.push([cx + 50 * Math.cos(a), cy + 33 * Math.sin(a)]);
    }
    var angs = [188 + (i % 4) * 6, 352 - (i % 3) * 8, 270 + ((i * 17) % 40) - 20];
    angs.forEach(function (deg) {
      var rad = deg * Math.PI / 180, c = Math.cos(rad), si = Math.sin(rad);
      var R = Math.min(Math.abs(c) > 0.01 ? 100 / Math.abs(c) : 999, Math.abs(si) > 0.01 ? 68 / Math.abs(si) : 999);
      var px = -si * 6, py = c * 6, ex = cx + c * R, ey = cy + si * R;
      d += 'M' + r1(cx + px) + ' ' + r1(cy + py) + 'L' + r1(ex + px) + ' ' + r1(ey + py) + 'L' + r1(ex - px) + ' ' + r1(ey - py) + 'L' + r1(cx - px) + ' ' + r1(cy - py);
    });
    s.appendChild(sv('path', { d: d }));
    var poly = pts.map(function (p) { return r1(p[0]) + ',' + r1(p[1]); }).join(' ');
    s.appendChild(sv('polygon', { points: poly, 'class': 'bl' }));
    s.appendChild(sv('polygon', { points: poly, 'class': 'pl' }));
    var g = sv('g', { 'class': 'bolts' }), nb = 3 + (i % 3);
    for (k = 0; k < nb; k++) {
      a = (k * 360 / nb + i * 20) * Math.PI / 180;
      var bx = cx + 27 * Math.cos(a), by = cy + 15 * Math.sin(a);
      g.appendChild(sv('circle', { cx: r1(bx), cy: r1(by), r: 4.5, 'class': 'bn' }));
      g.appendChild(sv('path', { d: 'M' + r1(bx - 8) + ' ' + r1(by) + 'H' + r1(bx + 8) + 'M' + r1(bx) + ' ' + r1(by - 8) + 'V' + r1(by + 8) }));
    }
    s.appendChild(g);
    s.appendChild(sv('path', { d: 'M' + (cx - 50) + ' 138H' + (cx + 50), 'marker-start': 'url(#ah)', 'marker-end': 'url(#ah)' }));
    var best = pts[0], bd = 1e9;
    pts.forEach(function (p) { var dd = Math.pow(p[0] - 26, 2) + Math.pow(p[1] - 28, 2); if (dd < bd) { bd = dd; best = p; } });
    var vx = best[0] - 26, vy = best[1] - 28, vl = Math.sqrt(vx * vx + vy * vy);
    s.appendChild(sv('path', { d: 'M' + r1(26 + vx / vl * 13) + ' ' + r1(28 + vy / vl * 13) + 'L' + r1(best[0]) + ' ' + r1(best[1]), pathLength: 1, 'class': 'ld' }));
    s.appendChild(sv('circle', { cx: r1(best[0]), cy: r1(best[1]), r: 2.4, 'class': 'dot' }));
    s.appendChild(sv('circle', { cx: 26, cy: 28, r: 13, 'class': 'bl' }));
    var tx = sv('text', { x: 26, y: 28 }); tx.textContent = String(i + 1); s.appendChild(tx);
    return s;
  }
  var dlg = $('#sv'), curProjId = null, lastProjId = null;
  function projById(id) {
    var l = visibleProjects(), i;
    for (i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }
  function tileOf(id) {
    return $$('.detail').filter(function (el) { return el.getAttribute('data-pid') === String(id); })[0] || null;
  }
  function renderProjects() {
    var grid = $('#projGrid'), ps = visibleProjects();
    grid.textContent = '';
    ps.forEach(function (p, i) {
      var w = h('div', rvc(), null, { style: '--d:' + (i % 4) });
      var b = h('button', 'detail', null, { type: 'button', 'aria-haspopup': 'dialog', 'data-pid': String(p.id) });
      b.appendChild(glyph(i));
      var m = h('span', 'dmeta mono'); m.appendChild(h('span', null, p.code || '')); m.appendChild(h('span', 'dyears', yearsText(p.years))); b.appendChild(m);
      b.appendChild(h('span', 'dname', str(p.name)));
      b.appendChild(h('span', 'dsector', str(p.sector)));
      var o = h('span', 'dopen'); o.appendChild(h('span', null, ui('proj.open')));
      var ar = sv('svg', { width: 14, height: 14, viewBox: '0 0 18 18', 'aria-hidden': 'true' });
      ar.appendChild(sv('path', { d: 'M2 9h13M10 4l5 5-5 5', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }));
      o.appendChild(ar); b.appendChild(o);
      b.addEventListener('click', function () { openProj(p.id, b); });
      w.appendChild(b); grid.appendChild(w);
    });
  }
  function fillDlg() {
    if (curProjId == null) return;
    var p = projById(curProjId);
    if (!p) { dismissDlg(); return; }
    var hl = $('#svHl'), st = $('#svStack'), dt = $('#svDetail');
    $('#svCode').textContent = p.code || '';
    $('#svName').textContent = str(p.name);
    $('#svSector').textContent = str(p.sector);
    $('#svYears').textContent = yearsText(p.years);
    $('#svRole').textContent = str(p.role);
    $('#svSum').textContent = str(p.summary);
    hl.textContent = ''; st.textContent = ''; dt.textContent = '';
    (p.highlights || []).forEach(function (x) {
      var li = h('li');
      li.appendChild(h('div', 'val', x.value));
      var d = h('div', 'dim', null, { 'aria-hidden': 'true' }); d.appendChild(h('span', 'dl')); d.appendChild(h('span', 'dl')); li.appendChild(d);
      li.appendChild(h('div', 'lab', str(x.label)));
      hl.appendChild(li);
    });
    (p.stack || []).forEach(function (x) { st.appendChild(h('li', null, SHELL.skillName(x))); });
    dt.appendChild(SHELL.projectDetail(p));
  }
  function openProj(id, tile) {
    curProjId = id; lastProjId = id; fillDlg();
    var r = tile.getBoundingClientRect();
    dlg.style.setProperty('--dx', Math.round(r.left + r.width / 2 - window.innerWidth / 2) + 'px');
    dlg.style.setProperty('--dy', Math.round(r.top + r.height / 2 - window.innerHeight / 2) + 'px');
    dlg.classList.remove('closing');
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    dlg.scrollTop = 0;
    SHELL.track('project_open', { id: id });
  }
  function dismissDlg() {
    dlg.classList.remove('closing');
    if (dlg.open) dlg.close();
    curProjId = null;
  }
  function finishDlg() {
    var id = lastProjId;
    dismissDlg();
    var tile = id == null ? null : tileOf(id);
    if (tile) tile.focus();
  }
  function closeDlg() {
    if (!dlg.open || dlg.classList.contains('closing')) return;
    if (reduce.matches) finishDlg(); else { dlg.classList.add('closing'); setTimeout(finishDlg, 200); }
  }

  /* ---------- log: revision table, courses, languages ---------- */
  function revName(k) { return (k >= 26 ? revName(Math.floor(k / 26) - 1) : '') + String.fromCharCode(65 + (k % 26)); }
  function renderLog() {
    var box = $('#revRows'), log = S().log || [], n = log.length, more = $('#revMore');
    box.textContent = '';
    log.forEach(function (e, i) {
      var row = h('div', 'rev-row ' + rvc(), null, { role: 'row', style: '--d:' + (i % 4) });
      row.appendChild(h('span', 'rv-rev', revName(n - 1 - i), { role: 'cell' }));
      row.appendChild(h('span', 'rv-date', (e.from || '') + ' - ' + (e.to ? e.to : cs('log.present', 'log.present')), { role: 'cell' }));
      var main = h('span', 'rv-main', null, { role: 'cell' });
      main.appendChild(h('span', 'rv-title', str(e.title)));
      var pts = list(e.points);
      if (pts.length) {
        var ul = h('ul', 'rv-pts');
        pts.forEach(function (x) { ul.appendChild(h('li', null, x)); });
        main.appendChild(ul);
      }
      row.appendChild(main);
      row.appendChild(h('span', 'rv-org', str(e.org), { role: 'cell' }));
      box.appendChild(row);
    });
    more.textContent = '';
    [['log.courses', S().courses], ['log.languages', S().languages]].forEach(function (pair, i) {
      var items = (pair[1] || []).map(str).filter(Boolean);
      if (!items.length) return;
      var b = h('div', 'more-box ' + rvc(), null, { style: '--d:' + i });
      b.appendChild(h('p', 'cap', cs(pair[0], pair[0])));
      var ul = h('ul', 'more-list');
      items.forEach(function (x) { ul.appendChild(h('li', null, x)); });
      b.appendChild(ul); more.appendChild(b);
    });
    more.hidden = !more.firstChild;
  }

  /* ---------- contact ---------- */
  function safeUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : ''; }
  function renderContact() {
    var p = S().profile || {}, ul = $('#contactList');
    var rows = [
      { k: 'contact.waLabel', href: p.whatsapp ? 'https://wa.me/' + p.whatsapp : '', v: p.phone, ext: true, ev: 'cta_whatsapp' },
      { k: 'contact.emailLabel', href: p.email ? 'mailto:' + p.email : '', v: p.email, ev: 'cta_email' },
      { k: 'contact.ghLabel', href: safeUrl(p.github), v: String(p.github || '').replace(/^https?:\/\//, ''), ext: true },
      { k: 'contact.liLabel', href: safeUrl(p.linkedin), v: String(p.linkedin || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), ext: true },
      { k: 'contact.phLabel', href: p.phone ? 'tel:' + String(p.phone).replace(/[^\d+]/g, '') : '', v: p.phone }
    ].filter(function (c) { return c.href && c.v; });
    ul.textContent = '';
    rows.forEach(function (c) {
      var li = h('li'), a = h('a', null, null, { href: c.href });
      if (c.ext) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
      if (c.ev) a.setAttribute('data-ev', c.ev);
      a.appendChild(h('span', 'l', ui(c.k)));
      a.appendChild(h('span', 'val', c.v));
      var ar = sv('svg', { width: 18, height: 18, viewBox: '0 0 18 18', 'aria-hidden': 'true' });
      ar.appendChild(sv('path', { d: 'M4 14 14 4M6 4h8v8', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }));
      a.appendChild(ar); li.appendChild(a); ul.appendChild(li);
    });
    var wa = $('#waBtn');
    if (p.whatsapp) wa.setAttribute('href', 'https://wa.me/' + p.whatsapp); else wa.removeAttribute('href');
    wa.hidden = !p.whatsapp;
    $('span', wa).textContent = cs('contact.whatsapp', 'contact.wa');
    $('#msgLbl').textContent = cs('message.button', 'contact.send');
  }

  /* ---------- services: schedule of rates (price list) ---------- */
  function renderPrices() {
    var items = priceItems(), box = $('#priceRows'), pr = S().pricing || {};
    $('#priceBlk').hidden = !items.length;
    box.textContent = '';
    $('#priceH').textContent = ui('price.title');
    items.forEach(function (s, i) {
      var row = h('div', 'price-r', null, { role: 'row' });
      row.appendChild(h('span', 'b-code', s.code || pad2(i + 1), { role: 'cell' }));
      var d = h('span', 'b-desc', null, { role: 'cell' });
      var head = h('span', 'b-head');
      head.appendChild(h('b', null, str(s.title)));
      var badge = str(s.badge);
      if (badge) head.appendChild(h('em', 'badge', badge));
      d.appendChild(head);
      if (str(s.text)) d.appendChild(h('small', null, str(s.text)));
      var inc = (s.includes || []).map(str).filter(Boolean);
      if (inc.length) {
        var ul = h('ul', 'incl', null, { 'aria-label': ui('price.includes') });
        inc.forEach(function (x) { ul.appendChild(h('li', null, x)); });
        d.appendChild(ul);
      }
      row.appendChild(d);
      var rate = h('span', 'b-rate', null, { role: 'cell' }), pz = s.price || {};
      rate.appendChild(h('span', null, SHELL.price(pz.min, pz.max == null ? null : pz.max, pz.mode)));
      var unit = str(s.unit);
      if (unit) rate.appendChild(h('small', null, unit));
      row.appendChild(rate);
      box.appendChild(row);
    });
    var note = $('#priceNote');
    note.textContent = str(pr.validity);
    note.hidden = !note.textContent || !items.length;
  }

  /* ---------- services: bill of materials = the estimator, generated from SHELL.estimator().items() ---------- */
  var estSig = '', estRows = {}, estNones = [], estUsed = false, tAnim = 0, shown = { lo: 0, hi: 0 };
  function itemNow(id) {
    var a = estItems(), i;
    for (i = 0; i < a.length; i++) if (a[i].id === id) return a[i];
    return null;
  }
  function touchEst() { if (!estUsed) { estUsed = true; SHELL.track('estimator_use'); } }
  function needText(it) {
    var s = svcOf(it.id), names = [];
    ((s && s.requires) || []).forEach(function (rid) { var o = svcOf(rid); names.push(o ? str(o.title) : rid); });
    return ui('est.needs').replace('{x}', names.join(' / '));
  }
  function pickBox(type, name, label, onChange) {
    var lab = h('label', 'pick'), inp = h('input', null, null, { type: type, 'aria-label': label });
    if (name) inp.setAttribute('name', name);
    if (type === 'checkbox') inp.setAttribute('role', 'switch');
    inp.addEventListener('change', onChange);
    lab.appendChild(inp); lab.appendChild(h('span', 'pick-box', null, { 'aria-hidden': 'true' }));
    var txt = h('span', 'pick-t'); lab.appendChild(txt);
    return { lab: lab, inp: inp, txt: txt };
  }
  function buildEstRows(items) {
    var box = $('#bomRows'), groups = Object.create(null), gi = 0;
    box.textContent = ''; estRows = {}; estNones = [];
    items.forEach(function (it, i) {
      var g = null;
      if (it.kind === 'choice') {
        g = groups[it.group];
        if (!g) {
          g = groups[it.group] = { el: h('div', 'bom-grp', null, { role: 'radiogroup' }), name: 'bomg' + (gi++), ids: [], titles: [] };
          g.el.appendChild(h('div', 'grp-cap mono', ui('est.chooseOne'), { 'aria-hidden': 'true' }));
          box.appendChild(g.el);
        }
        g.ids.push(it.id); g.titles.push(it.title);
      }
      var svc = svcOf(it.id), row = h('div', 'bom-r', null, { 'data-id': String(it.id) }), ref = { row: row, kind: it.kind };
      row.appendChild(h('span', 'b-code', (svc && svc.code) || pad2(i + 1)));
      var d = h('span', 'b-desc');
      d.appendChild(h('b', null, it.title));
      if (it.text) d.appendChild(h('small', null, it.text));
      ref.need = h('small', 'need'); ref.need.hidden = true; d.appendChild(ref.need);
      row.appendChild(d);
      var rate = h('span', 'b-rate'); rate.appendChild(h('span', null, it.priceLabel || ''));
      if (it.unit) rate.appendChild(h('small', null, it.unit));
      row.appendChild(rate);
      var q = h('span', 'b-qty');
      if (it.kind === 'quantity') {
        var stp = h('div', 'step', null, { role: 'group', 'aria-label': it.title });
        ref.minus = h('button', null, '-', { type: 'button', 'aria-label': cs('est.decrease', 'est.less') + ': ' + it.title });
        ref.out = h('output', null, '0'); ref.plus = h('button', null, '+', { type: 'button', 'aria-label': cs('est.increase', 'est.more') + ': ' + it.title });
        ref.minus.addEventListener('click', function () {
          var c = itemNow(it.id); if (!c) return;
          var n = c.qty - (c.step || 1); if (n < c.qtyMin) n = 0;
          touchEst(); estimator().set(it.id, Math.max(0, n));
        });
        ref.plus.addEventListener('click', function () {
          var c = itemNow(it.id); if (!c) return;
          touchEst(); estimator().set(it.id, Math.min(c.qty + (c.step || 1), c.qtyMax));
        });
        stp.appendChild(ref.minus); stp.appendChild(ref.out); stp.appendChild(ref.plus); q.appendChild(stp);
      } else if (it.kind === 'toggle') {
        var sw = pickBox('checkbox', '', it.title, function () { touchEst(); estimator().set(it.id, sw.inp.checked); });
        ref.inp = sw.inp; ref.txt = sw.txt; q.appendChild(sw.lab);
      } else {
        var rd = pickBox('radio', g.name, it.title, function () { if (rd.inp.checked) { touchEst(); estimator().set(it.id, true); } });
        ref.inp = rd.inp; q.appendChild(rd.lab);
      }
      row.appendChild(q);
      ref.amt = h('span', 'b-amt', '-'); row.appendChild(ref.amt);
      estRows[it.id] = ref;
      (g ? g.el : box).appendChild(row);
    });
    Object.keys(groups).forEach(function (k) {
      var g = groups[k], row = h('div', 'bom-r bom-none'), ref = { row: row, ids: g.ids };
      g.el.setAttribute('aria-label', ui('est.chooseOne') + ': ' + g.titles.join(' / '));
      row.appendChild(h('span', 'b-code', '-'));
      var d = h('span', 'b-desc'); d.appendChild(h('b', null, ui('est.none'))); row.appendChild(d);
      row.appendChild(h('span', 'b-rate'));
      var q = h('span', 'b-qty');
      var nn = pickBox('radio', g.name, ui('est.none'), function () {
        if (!nn.inp.checked) return;
        touchEst();
        g.ids.forEach(function (id) { var c = itemNow(id); if (c && c.selected) estimator().set(id, false); });
      });
      q.appendChild(nn.lab); row.appendChild(q); row.appendChild(h('span', 'b-amt'));
      ref.inp = nn.inp;
      g.el.appendChild(row);
      estNones.push(ref);
    });
  }
  function fmtAmt(a) { return SHELL.price(a.min, a.max == null ? null : a.max, a.max == null ? 'from' : 'range'); }
  function sumRow(box, label, value) {
    var r = h('div', 'sum-r'); r.appendChild(h('span', 'sum-l', label)); r.appendChild(h('span', 'sum-v mono', value)); box.appendChild(r);
  }
  function animateTotal(res) {
    cancelAnimationFrame(tAnim);
    var el = $('#total'), tl = res.total, open = !!tl.open, toLo = tl.min, toHi = open ? tl.min : tl.max;
    var fLo = shown.lo, fHi = shown.hi, t0 = performance.now(), dur = reduce.matches ? 0 : 600;
    function done() {
      shown.lo = toLo; shown.hi = toHi;
      el.textContent = res.label;
      $('#totalSR').textContent = ui('est.totalSub') + ': ' + res.label;
    }
    function tick(now) {
      var k = dur ? clamp((now - t0) / dur, 0, 1) : 1, e = 1 - Math.pow(1 - k, 3);
      if (k >= 1) { done(); return; }
      shown.lo = Math.round(fLo + (toLo - fLo) * e);
      shown.hi = Math.round(fHi + (toHi - fHi) * e);
      el.textContent = SHELL.price(shown.lo, open ? null : shown.hi, open ? 'from' : 'range');
      tAnim = requestAnimationFrame(tick);
    }
    if (dur && (fLo !== toLo || fHi !== toHi)) tAnim = requestAnimationFrame(tick); else done();
  }
  function paintEst() {
    var items = estItems(), blk = $('#estBlk');
    blk.hidden = !items.length;
    if (!items.length) { estSig = ''; return; }
    var sig = items.map(function (it) { return it.id + ':' + it.kind + ':' + (it.group || ''); }).join('|');
    if (sig !== estSig) { buildEstRows(items); estSig = sig; }
    var res = estimator().result(), lineBy = {}, pr = S().pricing || {}, empty = !!res.empty;
    (res.lines || []).forEach(function (l) { lineBy[l.id] = l; });
    items.forEach(function (it) {
      var ref = estRows[it.id]; if (!ref) return;
      ref.row.classList.toggle('on', !!it.selected);
      ref.row.classList.toggle('dis', !!it.disabled);
      ref.need.hidden = !it.disabled;
      ref.need.textContent = it.disabled ? needText(it) : '';
      if (it.kind === 'quantity') {
        ref.out.textContent = String(it.qty);
        ref.minus.disabled = !!it.disabled || it.qty <= 0;
        ref.plus.disabled = !!it.disabled || it.qty >= it.qtyMax;
      } else {
        ref.inp.checked = !!it.selected;
        ref.inp.disabled = !!it.disabled;
        if (ref.txt) ref.txt.textContent = it.selected ? ui('est.on') : ui('est.off');
      }
      ref.amt.textContent = lineBy[it.id] ? lineBy[it.id].label : '-';
    });
    estNones.forEach(function (ref) {
      var any = ref.ids.some(function (id) { var c = items.filter(function (x) { return x.id === id; })[0]; return c && c.selected; });
      ref.inp.checked = !any; ref.row.classList.toggle('on', !any);
    });
    var sum = $('#bomSum'), tEl = $('#total');
    sum.textContent = '';
    if (!empty && (res.discount || res.vat)) {
      sumRow(sum, ui('est.subtotal'), fmtAmt(res.subtotal));
      if (res.discount) sumRow(sum, (str(pr.discount && pr.discount.label) || ui('est.discount')) + ' ' + res.discount.percent + '%', '(' + fmtAmt(res.discount.amount) + ')');
      if (res.vat) sumRow(sum, (str(pr.vat && pr.vat.label) || ui('est.vat')) + ' ' + res.vat.percent + '%', '+ ' + fmtAmt(res.vat.amount));
    }
    sum.hidden = !sum.firstChild;
    $('#bom').classList.toggle('is-empty', empty);
    if (empty) { cancelAnimationFrame(tAnim); shown.lo = 0; shown.hi = 0; tEl.textContent = res.label; $('#totalSR').textContent = res.label; }
    else animateTotal(res);
    var p = S().profile || {}, msg = estimator().message(), subj = cs('msg.subject', 'est.subject');
    var wa = $('#estWa'), ml = $('#estMail');
    if (p.whatsapp) wa.setAttribute('href', 'https://wa.me/' + p.whatsapp + '?text=' + encodeURIComponent(msg)); else wa.removeAttribute('href');
    if (p.email) ml.setAttribute('href', 'mailto:' + p.email + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(msg.replace(/\r?\n/g, '\r\n'))); else ml.removeAttribute('href');
    wa.hidden = !p.whatsapp; ml.hidden = !p.email;
    $('#bomAct').hidden = empty;
    var pn = $('#estNote');
    pn.textContent = str(pr.notes);
    pn.hidden = !pn.textContent;
  }
  function renderEst() {
    var items = estItems();
    $('#estH').textContent = str((S().pricing || {}).estimatorTitle) || ui('est.title');
    $('#estSend span').textContent = ui('est.send');
    $('#estReset span').textContent = cs('est.reset', 'est.reset');
    $('#estWa span').textContent = cs('est.sendWhatsapp', 'est.wa');
    $('#estMail span').textContent = cs('est.sendEmail', 'est.mail');
    estSig = '';
    paintEst();
    return items.length;
  }

  /* ---------- structural engine: Warren truss, spring relaxation solver ---------- */
  /* ENGINE-START */
  var TG = { x0: 70, x1: 690, yb: 380, ax: 380, ay: 36, bays: 6 };
  var Truss = (function () {
    var EA = 52000, MASS = 0.012, GDAMP = 0.15, MDAMP = 0.4, EX = 50;
    var nodes = [], members = [], B = [], T = [], APEX = 0;
    var span = TG.x1 - TG.x0, bw = span / TG.bays, half = span / 2;
    function roofY(x) { return TG.ay + (TG.yb - TG.ay) * Math.abs(x - TG.ax) / half; }
    function addNode(x, y, fx, fy) {
      nodes.push({ x0: x, y0: y, x: x, y: y, vx: 0, vy: 0, fx: 0, fy: 0, ex: 0, ey: 0, fixX: !!fx, fixY: !!fy });
      return nodes.length - 1;
    }
    function addMember(a, b, kind) {
      var dx = nodes[b].x0 - nodes[a].x0, dy = nodes[b].y0 - nodes[a].y0, L = Math.sqrt(dx * dx + dy * dy);
      members.push({ a: a, b: b, kind: kind, L0: L, k: EA / L, F: 0 });
    }
    var i;
    for (i = 0; i <= TG.bays; i++) B.push(addNode(TG.x0 + bw * i, TG.yb, i === 0, i === 0 || i === TG.bays));
    for (i = 0; i < TG.bays; i++) { var tx = TG.x0 + bw * (i + 0.5); T.push(addNode(tx, roofY(tx))); }
    APEX = addNode(TG.ax, TG.ay);
    for (i = 0; i < TG.bays; i++) addMember(B[i], B[i + 1], 'bot');
    for (i = 0; i < TG.bays; i++) { addMember(T[i], B[i], i === 0 ? 'top' : 'dia'); addMember(T[i], B[i + 1], i === TG.bays - 1 ? 'top' : 'dia'); }
    addMember(T[0], T[1], 'top'); addMember(T[1], T[2], 'top'); addMember(T[2], APEX, 'top');
    addMember(APEX, T[3], 'top'); addMember(T[3], T[4], 'top'); addMember(T[4], T[5], 'top');
    addMember(B[3], APEX, 'post');
    var load = { u: 0.4, P: 20 };

    function applyLoad() {
      var k = Math.min(TG.bays - 1, Math.floor(load.u * TG.bays)), t = load.u * TG.bays - k;
      for (var n = 0; n < B.length; n++) nodes[B[n]].ey = 0;
      nodes[B[k]].ey = load.P * (1 - t);
      nodes[B[k + 1]].ey = load.P * t;
    }
    function step(dt, gd) {
      var n, m, a, b, dx, dy, L, nx, ny, F, rel, Fd, f;
      for (n = 0; n < nodes.length; n++) { a = nodes[n]; a.fx = a.ex; a.fy = a.ey; }
      for (m = 0; m < members.length; m++) {
        f = members[m]; a = nodes[f.a]; b = nodes[f.b];
        dx = b.x - a.x; dy = b.y - a.y; L = Math.sqrt(dx * dx + dy * dy) || 1e-6; nx = dx / L; ny = dy / L;
        F = f.k * (L - f.L0); f.F = F;
        rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; Fd = MDAMP * rel;
        a.fx += (F + Fd) * nx; a.fy += (F + Fd) * ny; b.fx -= (F + Fd) * nx; b.fy -= (F + Fd) * ny;
      }
      var c = GDAMP * (gd || 1);
      for (n = 0; n < nodes.length; n++) {
        a = nodes[n];
        if (!a.fixX) { a.vx += (a.fx - c * a.vx) / MASS * dt; a.x += a.vx * dt; } else a.vx = 0;
        if (!a.fixY) { a.vy += (a.fy - c * a.vy) / MASS * dt; a.y += a.vy * dt; } else a.vy = 0;
      }
    }
    function reactions() {
      /* member forces on a support node plus any load applied straight to it: upward reaction (+) */
      var out = [0, 0], idx = [B[0], B[TG.bays]], s, m, f, a, b, dx, dy, L;
      for (s = 0; s < 2; s++) {
        var sum = nodes[idx[s]].ey;
        for (m = 0; m < members.length; m++) {
          f = members[m];
          if (f.a !== idx[s] && f.b !== idx[s]) continue;
          a = nodes[f.a]; b = nodes[f.b]; dx = b.x - a.x; dy = b.y - a.y; L = Math.sqrt(dx * dx + dy * dy) || 1e-6;
          sum += (f.a === idx[s] ? 1 : -1) * f.F * dy / L;
        }
        out[s] = sum;
      }
      return out;
    }
    return {
      nodes: nodes, members: members, B: B, T: T, APEX: APEX, load: load, EX: EX, span: span, step: step, reactions: reactions, applyLoad: applyLoad,
      setLoad: function (u, P) { load.u = u; load.P = P; applyLoad(); },
      px: function (n) { return n.x0 + EX * (n.x - n.x0); },
      py: function (n) { return n.y0 + EX * (n.y - n.y0); },
      energy: function () { var e = 0; for (var n = 0; n < nodes.length; n++) e += Math.abs(nodes[n].vx) + Math.abs(nodes[n].vy); return e; },
      maxSag: function () { var s = 0; for (var n = 0; n < B.length; n++) s = Math.max(s, nodes[B[n]].y - nodes[B[n]].y0); return s; },
      settle: function () {
        for (var s = 0; s < 4000; s++) step(1 / 600, 12);
        for (var n = 0; n < nodes.length; n++) { nodes[n].vx = 0; nodes[n].vy = 0; }
      }
    };
  })();
  /* ENGINE-END */


  /* ---------- hero: live truss ---------- */
  var plateAPI = null;
  function initPlate() {
    var T = Truss, svgEl = $('#plate'), gM = $('#mem'), gN = $('#nod'), gD = $('#dims');
    var HMIN = 40, HMAX = 88, PMIN = 4, PMAX = 40, UMIN = 0.07, UMAX = 0.93, H0 = 66, FREF = 40;
    var tgt = { u: 0.4, h: HMIN }, cur = { u: 0.4, h: HMIN };
    var nodes = T.nodes, members = T.members, bays = TG.bays;
    var hot = -1, drag = null, bx = 0, by = 0, chordY = 0;
    var raf = 0, last = 0, introT = 0, introDone = false, loadIn = false, roT = 0, idle = 0, visible = true;
    var block = $('#block'), hanger = $('#hanger'), larrow = $('#larrow'), lt = $('#lt'), loadG = $('#loadG');
    var rA = $('#rA'), rB = $('#rB'), rAt = $('#rAt'), rBt = $('#rBt');
    var ro = { P: $('#roP'), X: $('#roX'), A: $('#roA'), B: $('#roB'), D: $('#roD'), T: $('#roT'), C: $('#roC'), M: $('#roM'), Mn: $('#roMn') };
    var KIND = { bot: 'plate.kBot', top: 'plate.kTop', dia: 'plate.kDia', post: 'plate.kPost' };
    function hToP(hh) { return PMIN + (hh - HMIN) / (HMAX - HMIN) * (PMAX - PMIN); }

    /* dimension lines: chain (L/6) and overall (L) */
    function dpath(d, cls, mk) {
      var p = sv('path', { d: d }); if (cls) p.setAttribute('class', cls);
      if (mk) { p.setAttribute('marker-start', 'url(#ah)'); p.setAttribute('marker-end', 'url(#ah)'); }
      gD.appendChild(p);
    }
    function dtext(x, y, s) { var e = sv('text', { x: x, y: y }); e.textContent = s; gD.appendChild(e); }
    var bw = (TG.x1 - TG.x0) / bays, i, x;
    for (i = 0; i <= bays; i++) {
      x = TG.x0 + bw * i;
      dpath('M' + x + ' 504V' + ((i === 0 || i === bays) ? 588 : 562), 'ext');
      if (i < bays) { dpath('M' + (x + 1) + ' 556H' + (x + bw - 1), '', true); dtext(x + bw / 2, 549, 'L/' + bays); }
    }
    dpath('M' + (TG.x0 + 1) + ' 580H' + (TG.x1 - 1), '', true); dtext(TG.ax, 573, 'L');

    /* members + joints */
    var MR = members.map(function (m, j) {
      var g = sv('g', {}), line = sv('path', { 'class': 'line' }), arw = sv('path', { 'class': 'arw' }), hit = sv('path', { 'class': 'hit' });
      g.appendChild(line); g.appendChild(arw); g.appendChild(hit); gM.appendChild(g);
      function on() { hot = j; g.classList.add('hot'); readouts(); }
      hit.addEventListener('pointerenter', on);
      hit.addEventListener('pointerdown', on);
      hit.addEventListener('pointerleave', function () { hot = -1; g.classList.remove('hot'); readouts(); });
      return { g: g, line: line, arw: arw, hit: hit, st: 9, w: '', o: '' };
    });
    var NR = nodes.map(function () { var c = sv('circle', { r: 0, cx: 0, cy: 0 }); gN.appendChild(c); return c; });

    function chevron(x, y, dx, dy, s) {
      var ax = x - dx * s, ay = y - dy * s, nx = -dy * s * 0.6, ny = dx * s * 0.6;
      return 'M' + r1(ax + nx) + ' ' + r1(ay + ny) + 'L' + r1(x) + ' ' + r1(y) + 'L' + r1(ax - nx) + ' ' + r1(ay - ny);
    }
    function introF(j) { return introDone || reduce.matches ? 1 : clamp((introT - 0.1 - j * 0.045) / 0.45, 0, 1); }

    function render() {
      var j, m, a, b, R, f, x1, y1, x2, y2, d, F, mag, st, w, o, L, ux, uy, s, p1x, p1y, p2x, p2y, n;
      for (j = 0; j < nodes.length; j++) { n = nodes[j]; n.rx = T.px(n); n.ry = T.py(n); }
      for (j = 0; j < members.length; j++) {
        m = members[j]; a = nodes[m.a]; b = nodes[m.b]; R = MR[j]; f = introF(j);
        x1 = a.rx; y1 = a.ry; x2 = b.rx; y2 = b.ry;
        L = Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1)) || 1;
        ux = (x2 - x1) / L; uy = (y2 - y1) / L;
        if (f < 1) { x2 = x1 + (x2 - x1) * f; y2 = y1 + (y2 - y1) * f; }
        d = 'M' + r1(x1) + ' ' + r1(y1) + 'L' + r1(x2) + ' ' + r1(y2);
        R.line.setAttribute('d', d); R.hit.setAttribute('d', d);
        F = m.F; mag = Math.abs(F); st = mag < 0.35 ? 0 : (F > 0 ? 1 : -1);
        w = (1.2 + Math.min(mag / FREF, 1) * 2.8).toFixed(1); o = (0.5 + Math.min(mag / FREF, 1) * 0.5).toFixed(2);
        if (w !== R.w) { R.line.setAttribute('stroke-width', w); R.w = w; }
        if (o !== R.o) { R.line.setAttribute('stroke-opacity', o); R.o = o; }
        if (st !== R.st) {
          if (st === -1) R.line.setAttribute('stroke-dasharray', '9 5');
          else if (st === 0) R.line.setAttribute('stroke-dasharray', '1.5 5');
          else R.line.removeAttribute('stroke-dasharray');
          R.st = st;
        }
        if (st !== 0 && f >= 1 && L > 40) {
          s = 4.5 + Math.min(mag / FREF, 1) * 4;
          p1x = x1 + ux * L * 0.24; p1y = y1 + uy * L * 0.24; p2x = x1 + ux * L * 0.76; p2y = y1 + uy * L * 0.76;
          d = st === 1
            ? chevron(p1x, p1y, -ux, -uy, s) + chevron(p2x, p2y, ux, uy, s)
            : chevron(p1x, p1y, ux, uy, s) + chevron(p2x, p2y, -ux, -uy, s);
          R.arw.setAttribute('d', d);
        } else R.arw.setAttribute('d', '');
      }
      for (j = 0; j < nodes.length; j++) {
        n = nodes[j];
        NR[j].setAttribute('cx', r1(n.rx)); NR[j].setAttribute('cy', r1(n.ry));
        NR[j].setAttribute('r', (4.3 * (reduce.matches || introDone ? 1 : clamp((introT - 0.15 - j * 0.05) / 0.3, 0, 1))).toFixed(2));
      }
      /* load point on the deflected bottom chord */
      var kk = Math.min(bays - 1, Math.floor(cur.u * bays)), tt = cur.u * bays - kk;
      var n1 = nodes[T.B[kk]], n2 = nodes[T.B[kk + 1]];
      var cx = n1.rx + (n2.rx - n1.rx) * tt, cy = n1.ry + (n2.ry - n1.ry) * tt;
      chordY = cy; bx = cx; by = cy + cur.h;
      hanger.setAttribute('d', 'M' + r1(cx) + ' ' + r1(cy) + 'V' + r1(by - 20));
      block.setAttribute('transform', 'translate(' + r1(cx) + ' ' + r1(by) + ')');
      var P = hToP(cur.h), len = P * 0.55;
      larrow.setAttribute('d', len > 8 ? 'M' + r1(cx) + ' ' + r1(by + 25) + 'V' + r1(by + 25 + len) : '');
      lt.setAttribute('x', r1(cx + 12)); lt.setAttribute('y', r1(by + 25 + len / 2 + 4));
      var rc = T.reactions(), la = clamp(rc[0] + 10, 0, 50), lb = clamp(rc[1] + 10, 0, 50);
      rA.setAttribute('d', rc[0] > 0.5 ? 'M70 478V' + r1(478 - la) : ''); rB.setAttribute('d', rc[1] > 0.5 ? 'M690 478V' + r1(478 - lb) : '');
      if (!introDone && !reduce.matches) loadG.style.opacity = clamp((introT - 0.8) / 0.5, 0, 1).toFixed(2);
      else if (loadG.style.opacity) loadG.style.opacity = '';
    }

    function sgn(v) { return (v > 0.049 ? '+' : v < -0.049 ? '-' : '') + Math.abs(v).toFixed(1); }
    function mid(j) { return 'M' + (j < 9 ? '0' : '') + (j + 1); }
    function readouts() {
      var P = hToP(cur.h), rc = T.reactions(), j, mx = 0, mn = 0, jx = -1, jn = -1, sag = T.maxSag();
      ro.P.textContent = P.toFixed(1) + ' kN';
      ro.X.textContent = cur.u.toFixed(2) + ' L';
      ro.A.textContent = Math.max(0, rc[0]).toFixed(1) + ' kN';
      ro.B.textContent = Math.max(0, rc[1]).toFixed(1) + ' kN';
      ro.D.textContent = sag > 0.004 ? 'L/' + Math.min(99999, Math.round(T.span / sag)) : '-';
      for (j = 0; j < members.length; j++) {
        if (members[j].F > mx) { mx = members[j].F; jx = j; }
        if (members[j].F < mn) { mn = members[j].F; jn = j; }
      }
      ro.T.textContent = jx >= 0 ? mid(jx) + ' ' + sgn(mx) + ' kN' : '-';
      ro.C.textContent = jn >= 0 ? mid(jn) + ' ' + sgn(mn) + ' kN' : '-';
      if (hot >= 0) {
        ro.Mn.textContent = mid(hot) + ' ' + ui(KIND[members[hot].kind]);
        ro.M.textContent = sgn(members[hot].F) + ' kN';
      } else { ro.Mn.textContent = ui('plate.hover'); ro.M.textContent = '-'; }
    }
    function a11y() {
      var P = hToP(tgt.h);
      block.setAttribute('aria-valuenow', String(Math.round(tgt.u * 100)));
      block.setAttribute('aria-valuetext', ui('plate.sliderText').replace('{p}', P.toFixed(1)).replace('{x}', tgt.u.toFixed(2)));
      block.setAttribute('aria-label', ui('plate.sliderLabel'));
    }

    function frame(ts) {
      raf = 0;
      if (!visible) return;
      var dt = clamp((ts - last) / 1000, 0.001, 0.04), k, n, s, sdt;
      last = ts;
      if (!introDone) {
        introT += dt;
        if (!loadIn && introT > 1.0) { loadIn = true; tgt.h = H0; }
        if (introT > 2.6) introDone = true;
      }
      k = 1 - Math.exp(-dt * 14);
      cur.u += (tgt.u - cur.u) * k; cur.h += (tgt.h - cur.h) * k;
      T.setLoad(cur.u, hToP(cur.h));
      n = Math.min(24, Math.ceil(dt * 600)); sdt = dt / n;
      for (s = 0; s < n; s++) T.step(sdt);
      render();
      roT += dt; if (roT > 0.1) { roT = 0; readouts(); }
      if (T.energy() > 0.02 || Math.abs(tgt.u - cur.u) > 0.0005 || Math.abs(tgt.h - cur.h) > 0.05 || drag || !introDone) idle = 0; else idle++;
      if (idle < 20) raf = requestAnimationFrame(frame); else { render(); readouts(); }
    }
    function wake() { if (!raf && visible) { idle = 0; last = performance.now(); raf = requestAnimationFrame(frame); } }
    function staticSolve() {
      cur.u = tgt.u; cur.h = tgt.h; T.setLoad(cur.u, hToP(cur.h)); T.settle(); introDone = true; render(); readouts();
    }
    function onInput() {
      if (!loadIn) { loadIn = true; if (!drag) tgt.h = Math.max(tgt.h, H0); }
      block.classList.add('used');
      if (reduce.matches) staticSolve(); else wake();
    }

    /* pointer drag on the keystone block */
    var pt = svgEl.createSVGPoint();
    function toSvg(e) {
      var m = svgEl.getScreenCTM();
      if (!m) return { x: 0, y: 0 };
      pt.x = e.clientX; pt.y = e.clientY;
      return pt.matrixTransform(m.inverse());
    }
    block.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      e.preventDefault();
      var p = toSvg(e);
      drag = { id: e.pointerId, ox: bx - p.x, oy: by - p.y };
      try { block.setPointerCapture(e.pointerId); } catch (err) { /* capture is optional */ }
      block.classList.add('drag');
      block.focus({ preventScroll: true });
      onInput();
    });
    block.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var p = toSvg(e);
      tgt.u = clamp((p.x + drag.ox - TG.x0) / (TG.x1 - TG.x0), UMIN, UMAX);
      tgt.h = clamp(p.y + drag.oy - chordY, HMIN, HMAX);
      onInput();
    });
    function endDrag(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      drag = null; block.classList.remove('drag'); a11y(); wake();
    }
    block.addEventListener('pointerup', endDrag);
    block.addEventListener('pointercancel', endDrag);
    block.addEventListener('lostpointercapture', endDrag);
    block.addEventListener('keydown', function (e) {
      var big = e.shiftKey, du = big ? 0.1 : 0.03, dh = big ? 16 : 5, ok = true;
      switch (e.key) {
        case 'ArrowLeft': tgt.u -= du; break;
        case 'ArrowRight': tgt.u += du; break;
        case 'ArrowUp': tgt.h -= dh; break;
        case 'ArrowDown': tgt.h += dh; break;
        case 'Home': tgt.u = UMIN; break;
        case 'End': tgt.u = UMAX; break;
        default: ok = false;
      }
      if (!ok) return;
      e.preventDefault();
      tgt.u = clamp(tgt.u, UMIN, UMAX); tgt.h = clamp(tgt.h, HMIN, HMAX);
      onInput(); a11y();
    });

    /* pause when offscreen */
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        visible = es[0].isIntersecting;
        if (visible) wake(); else if (raf) { cancelAnimationFrame(raf); raf = 0; }
      }, { threshold: 0.01 }).observe($('#plateWrap'));
    }

    /* start */
    T.setLoad(cur.u, hToP(cur.h));
    if (reduce.matches) { tgt.h = H0; staticSolve(); } else { render(); readouts(); wake(); }
    a11y();
    plateAPI = { readouts: readouts, a11y: a11y };
  }

  /* ---------- page chrome: header, nav, reveals (listeners and observers are created once) ---------- */
  var bar = $('#bar'), menuBtn = $('#menuBtn'), langBtn = $('#langBtn'), rvIO = null;
  function setMenu(open) {
    bar.classList.toggle('menu-open', open);
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function observeRv() {
    $$('.rv').forEach(function (el) {
      if (el.hasAttribute('data-o')) return;
      el.setAttribute('data-o', '1');
      if (el.classList.contains('in')) return;
      if (rvIO && !reduce.matches) rvIO.observe(el); else el.classList.add('in');
    });
  }
  function bootChrome() {
    menuBtn.addEventListener('click', function () { setMenu(!bar.classList.contains('menu-open')); });
    $('#nav').addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && bar.classList.contains('menu-open')) { setMenu(false); menuBtn.focus(); }
    });
    langBtn.addEventListener('click', function () { OPT.toggle(); });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); closeDlg(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) closeDlg(); });
    $('#svClose').addEventListener('click', closeDlg);
    /* tracked calls to action */
    $('#ctaEst').setAttribute('data-ev', 'cta_estimate');
    $('#waBtn').setAttribute('data-ev', 'cta_whatsapp');
    $('#estWa').setAttribute('data-ev', 'cta_whatsapp');
    $('#estMail').setAttribute('data-ev', 'cta_email');
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('[data-ev]') : null;
      if (a) SHELL.track(a.getAttribute('data-ev'));
    });
    $('#msgBtn').addEventListener('click', function () { SHELL.openContact(); });
    $('#estSend').addEventListener('click', function () {
      var m = estimator().message();
      SHELL.openContact({ subject: cs('msg.subject', 'est.subject'), message: m, estimate: m });
    });
    $('#estReset').addEventListener('click', function () { estimator().reset(); });
    estimator().on(paintEst);
    if ('IntersectionObserver' in window) {
      rvIO = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); rvIO.unobserve(e.target); } });
      }, { threshold: 0.1, rootMargin: '0px 0px -5% 0px' });
      new IntersectionObserver(function (es) { bar.classList.toggle('scrolled', !es[0].isIntersecting); }).observe($('#sentinel'));
      var so = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          currentSec = e.target.id;
          $$('#nav a').forEach(function (a) { a.setAttribute('aria-current', a.getAttribute('href') === '#' + currentSec ? 'true' : 'false'); });
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      SEC_IDS.forEach(function (id) { var el = document.getElementById(id); if (el) so.observe(el); });
    }
  }

  /* ---------- render: idempotent, re-run by OPT.on (language) and OPT.refresh (new content) ---------- */
  function render() {
    var s = S(), p = s.profile || {};
    applyText(document);
    langBtn.textContent = ui('lang.btn');
    langBtn.setAttribute('lang', OPT.lang === 'ar' ? 'en' : 'ar');
    langBtn.setAttribute('aria-label', ui('lang.aria'));
    menuBtn.setAttribute('aria-label', ui('nav.menu'));
    renderSections();
    $('#dSkills').textContent = uiN('skills.count', (s.domains || []).length);
    $('#dProjects').textContent = uiN('proj.count', visibleProjects().length);
    $('#dLog').textContent = uiN('log.count', (s.log || []).length);
    var nPrice = priceItems().length;
    $('#dServices').textContent = uiN('svc.count', nPrice || estItems().length);
    renderSkills(); renderProjects(); renderLog(); renderContact(); renderPrices(); renderEst();
    fillDlg();
    $('#exag').textContent = ui('plate.exag').replace('{n}', String(Truss.EX));
    if (plateAPI) { plateAPI.readouts(); plateAPI.a11y(); }
    $$('[data-date]').forEach(function (el) { el.textContent = new Date().toISOString().slice(0, 10); });
    $('#footUrl').textContent = String(p.site || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
    observeRv();
    booted = true;
  }

  /* ---------- boot ---------- */
  bootChrome();
  initPlate();
  OPT.on(render);
})();
