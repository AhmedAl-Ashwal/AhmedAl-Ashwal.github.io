/* Desktop OS theme: the Terminal window. A working shell whose every output line comes from SITE / SHELL.
   Built once and kept across re-renders so the scrollback survives OPT.refresh() and language changes. */
(function () {
  'use strict';
  var D = window.DESK, SH = window.SHELL, O = window.OPT;
  var h = D.h, t = D.t, U = D.U;

  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
  function col(s, n) { s = String(s); return s.length >= n ? s + '  ' : pad(s, n); }
  function coarse() { return window.matchMedia('(pointer: coarse)').matches; }

  function build(w) {
    var out = h('div', { class: 'term-out', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', 'data-keep': 'term-out' });
    var input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go' });
    var ps = h('span', { class: 'term-ps', 'aria-hidden': 'true' });
    var form = h('form', { class: 'term-in' }, [ps, input]);
    var chips = h('div', { class: 'term-chips' });
    var hello = h('div', { class: 'tr tr-d', dir: 'auto' });
    out.appendChild(hello);
    var hist = [], hi = 0;

    function line(text, cls) {
      var d = h('div', { class: 'tr' + (cls ? ' ' + cls : ''), dir: 'auto' });
      d.textContent = text;
      out.appendChild(d);
      return d;
    }
    function hidden() { line(U('term.hidden'), 'tr-e'); }
    function findProject(q) {
      var P = D.projects();
      q = String(q).toLowerCase();
      return P.filter(function (x) { return String(x.id).toLowerCase() === q || String(x.code || '').toLowerCase() === q; })[0] ||
        P.filter(function (x) { return String(x.id).toLowerCase().indexOf(q) === 0; })[0];
    }

    /* name -> { on(): is it available, run(args) } */
    var C = {
      help: { on: function () { return true; }, run: function () {
        names().forEach(function (k) { line('  ' + col(k, 10) + U('term.h.' + k)); });
      } },
      about: { sec: 'about', run: function () {
        var S = D.site(), prof = D.profile(), a = S.about || {};
        line(t(prof.name), 'tr-h');
        if (t(prof.title)) line(t(prof.title), 'tr-d');
        if (t(a.p1)) { line(t(a.p1)); line(''); }
        if (t(a.p2)) { line(t(a.p2)); line(''); }
        var bits = [];
        if (prof.years) bits.push(prof.years + ' ' + U('about.years'));
        if (prof.erpApps) bits.push(prof.erpApps + ' ' + U('about.apps'));
        if (bits.length) line(bits.join('  |  '), 'tr-k');
      } },
      projects: { sec: 'projects', run: function (a) {
        var P = D.projects();
        if (!a[0]) {
          if (!P.length) { line(U('projects.empty'), 'tr-d'); return; }
          P.forEach(function (p) { line(col(p.id, 12) + col(p.code || '', 11) + col(D.fmtYears(p.years), 14) + t(p.name)); });
          line(U('term.projHint'), 'tr-d');
          return;
        }
        var p = findProject(a[0]);
        if (!p) { line(U('term.noProject') + ' ' + a[0], 'tr-e'); return; }
        line(t(p.name), 'tr-h');
        line([p.code, t(p.sector), D.fmtYears(p.years)].filter(Boolean).join('  '), 'tr-d');
        if (t(p.role)) line(U('projects.role') + ': ' + t(p.role));
        if (t(p.summary)) line(t(p.summary));
        D.arr(p.highlights).forEach(function (x) { line('  * ' + (x.value == null ? '' : x.value) + ' - ' + t(x.label), 'tr-k'); });
        if (D.arr(p.stack).length) line(U('projects.stack') + ': ' + D.arr(p.stack).map(function (s) { return SH.skillName(s); }).join(', '), 'tr-d');
        var det = SH.projectDetail(p);
        Array.prototype.forEach.call(det.childNodes, function (n) {
          if (n.nodeName === 'H3') line(n.textContent, 'tr-h');
          else if (n.nodeName === 'P') line(n.textContent);
          else if (n.nodeName === 'UL') Array.prototype.forEach.call(n.childNodes, function (li) { line('  * ' + li.textContent, 'tr-k'); });
        });
      } },
      skills: { sec: 'skills', run: function () {
        var S = D.site();
        D.arr(S.domains).forEach(function (d) {
          line(col(d.id, 9) + t(d.label) + ': ' + t(d.summary));
          var names = D.arr(S.skills).filter(function (k) { return k && k.domain === d.id; }).map(function (k) { return SH.skillName(k.id); });
          if (names.length) line('  ' + names.join(', '), 'tr-d');
        });
      } },
      log: { sec: 'log', run: function () {
        var S = D.site();
        D.arr(S.log).forEach(function (e) {
          line(D.logRange(e), 'tr-k'); line('  ' + t(e.title)); line('  ' + t(e.org), 'tr-d');
          D.tl(e.points).forEach(function (p) { line('    * ' + p, 'tr-d'); });
        });
        [['courses', 'log.courses'], ['languages', 'log.languages']].forEach(function (x) {
          var l = D.arr(S[x[0]]).map(function (c) { return t(c); }).filter(Boolean);
          if (!l.length) return;
          line(''); line(D.C(x[1], x[1]), 'tr-h');
          l.forEach(function (c) { line('  ' + c); });
        });
      } },
      contact: { sec: 'contact', run: function () {
        var S = D.site(), prof = D.profile(), c = S.contact || {};
        if (t(c.title)) line(t(c.title), 'tr-h');
        if (t(c.lede)) { line(t(c.lede)); line(''); }
        if (D.waHref('')) line(col(U('c.whatsapp'), 10) + D.waHref(''));
        if (prof.email) line(col(U('c.email'), 10) + prof.email);
        if (prof.github) line(col(U('c.github'), 10) + prof.github);
        if (prof.linkedin) line(col(U('c.linkedin'), 10) + prof.linkedin);
        if (prof.phone) line(col(U('c.phone'), 10) + prof.phone);
        if (D.statusOn()) { line(''); line(D.statusText(), 'tr-k'); }
      } },
      price: { sec: 'services', run: function () {
        var list = D.priceList();
        if (!list.length) { line(U('term.noPrices'), 'tr-d'); return; }
        list.forEach(function (s) {
          var p = s.price || {};
          line(col(s.code || s.id, 9) + col(t(s.title), 22) + SH.price(p.min, p.max, p.mode) + (t(s.unit) ? ' / ' + t(s.unit) : ''));
        });
        var n = (D.site().pricing || {}).notes;
        if (t(n)) { line(''); line(t(n), 'tr-d'); }
      } },
      estimate: { sec: 'services', on: function () { return D.sectionOn('services') && D.estItems().length > 0; }, run: function (a) {
        var est = D.est(), items = D.estItems();
        if (!items.length) { line(U('term.noEstimator'), 'tr-e'); return; }
        var r;
        if (a[0] === 'reset') { est.reset(); line(U('term.estReset'), 'tr-k'); return; }
        if (a[0] === 'send') {
          r = est.result();
          if (r.empty) { line(r.label, 'tr-d'); return; }
          var m = est.message();
          SH.openContact({ subject: D.C('msg.subject', 'msg.subject'), message: m, estimate: m });
          line(U('term.msgOpen'), 'tr-k');
          return;
        }
        a.forEach(function (tok) {
          var m2 = /^([^=\s]+)(?:=(\d+))?$/.exec(tok);
          var it = m2 ? items.filter(function (i) { return i.id === m2[1]; })[0] : null;
          if (!it) { line(U('term.estUnknown') + ' ' + tok, 'tr-e'); return; }
          var val;
          if (it.kind === 'quantity') val = m2[2] != null ? +m2[2] : true;
          else val = m2[2] != null ? +m2[2] > 0 : true;
          if (est.set(it.id, val)) D.markEstUsed();
          else if (it.disabled) line(U('term.estBlocked') + ' ' + it.id, 'tr-e');
        });
        r = est.result();
        if (r.empty) {
          line(r.label, 'tr-d');
          line(U('term.estItems') + ' ' + items.map(function (i) { return i.id + (i.kind === 'quantity' ? '=<n>' : ''); }).join('  '), 'tr-d');
          line(U('term.estHint'), 'tr-d');
          return;
        }
        r.lines.forEach(function (l) { line(col(l.title + (l.qty > 1 ? ' x ' + l.qty : ''), 30) + l.label); });
        if (r.discount) line(col((t(((D.site().pricing || {}).discount || {}).label) || '') + ' ' + r.discount.percent + '%', 30), 'tr-d');
        if (r.vat) line(col((t(((D.site().pricing || {}).vat || {}).label) || '') + ' ' + r.vat.percent + '%', 30), 'tr-d');
        line(col(U('est.total'), 30) + r.label, 'tr-h');
      } },
      message: { on: function () { return true; }, run: function () { line(U('term.msgOpen'), 'tr-k'); SH.openContact(); } },
      theme: { on: function () { return true; }, run: function (a) {
        var list = D.arr(SH.themes());
        if (!a[0]) {
          line(U('term.themeNow') + ' ' + SH.theme, 'tr-k');
          list.forEach(function (m) { line((m.id === SH.theme ? '* ' : '  ') + col(m.id, 11) + (m[O.lang] || m.en || '')); });
          line(U('term.themeUse'), 'tr-d');
          return;
        }
        var id = String(a[0]).toLowerCase();
        var m = list.filter(function (x) { return x.id === id; })[0];
        if (!m) { line(U('term.themeNo') + ' ' + a[0], 'tr-e'); return; }
        if (m.id === SH.theme) { line(U('term.themeSame') + ' ' + m.id, 'tr-d'); return; }
        line(U('term.themeSwitch') + ' ' + (m[O.lang] || m.en || m.id) + ' ...', 'tr-k');
        var ok = false;
        try { ok = SH.__core.setThemeCookie(m.id); } catch (e) { ok = false; }
        setTimeout(function () { window.location.assign(ok ? '/' : '/?theme=' + encodeURIComponent(m.id)); }, 280);
      } },
      lang: { on: function () { return true; }, run: function (a) {
        var l = (a[0] || '').toLowerCase();
        if (l !== 'ar' && l !== 'en') { line(U('term.langUse'), 'tr-e'); return; }
        O.set(l);
        line(U('term.langDone') + ' ' + l, 'tr-k');
      } },
      open: { on: function () { return true; }, run: function (a) {
        var id = a[0] ? D.resolveApp(a[0]) : null;
        if (!id) { line(U('term.noApp') + ' ' + (a[0] || ''), 'tr-e'); line(D.appNames().join('  '), 'tr-d'); return; }
        line(U('term.opening') + ' ' + D.titleOf(id) + ' ...', 'tr-k');
        D.open(id);
      } },
      clear: { on: function () { return true; }, run: function () { out.replaceChildren(); } }
    };
    var ORDER = ['help', 'about', 'projects', 'skills', 'log', 'contact', 'price', 'estimate', 'message', 'theme', 'lang', 'open', 'clear'];
    function avail(k) {
      var c = C[k];
      if (c.on) return c.on();
      return !c.sec || D.sectionOn(c.sec);
    }
    function names() { return ORDER.filter(avail); }

    function run(raw) {
      var src = raw.trim();
      var echo = line(raw, 'tr-c');
      echo.setAttribute('data-ps', U('term.prompt')); echo.setAttribute('dir', 'ltr');
      if (!src) return;
      hist.push(src); hi = hist.length;
      var parts = src.split(/\s+/), name = parts[0].toLowerCase();
      if (Object.prototype.hasOwnProperty.call(C, name)) {
        if (avail(name)) C[name].run(parts.slice(1));
        else if (C[name].sec && !D.sectionOn(C[name].sec)) hidden();
        else line(U('term.noEstimator'), 'tr-e');
      } else { line(U('term.notFound') + ' ' + parts[0], 'tr-e'); line(U('term.tryHelp'), 'tr-d'); }
      out.scrollTop = out.scrollHeight;
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); var v = input.value; input.value = ''; run(v); });
    input.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k === 'ArrowUp') {
        e.preventDefault();
        if (hi > 0) { hi--; input.value = hist[hi]; setTimeout(function () { input.setSelectionRange(input.value.length, input.value.length); }, 0); }
      } else if (k === 'ArrowDown') {
        e.preventDefault();
        if (hi < hist.length - 1) { hi++; input.value = hist[hi]; } else { hi = hist.length; input.value = ''; }
      } else if (k === 'Tab' && input.value) {
        e.preventDefault();
        var v = input.value.toLowerCase(), pool, head = '', m;
        if (v.indexOf(' ') < 0) pool = names();
        else if (/^open\s+\S*$/.test(v)) { pool = D.appNames(); head = 'open '; v = v.replace(/^open\s+/, ''); }
        else if (/^lang\s+\S*$/.test(v)) { pool = ['ar', 'en']; head = 'lang '; v = v.replace(/^lang\s+/, ''); }
        else if (/^theme\s+\S*$/.test(v)) { pool = D.arr(SH.themes()).map(function (x) { return x.id; }); head = 'theme '; v = v.replace(/^theme\s+/, ''); }
        else if (/^projects\s+\S*$/.test(v)) { pool = D.projects().map(function (x) { return String(x.id).toLowerCase(); }); head = 'projects '; v = v.replace(/^projects\s+/, ''); }
        else if (/^estimate\s+\S*$/.test(v)) { pool = D.estItems().map(function (x) { return x.id; }).concat(['reset', 'send']); head = 'estimate '; v = v.replace(/^estimate\s+/, ''); }
        else return;
        m = pool.filter(function (x) { return x.indexOf(v) === 0; });
        if (m.length === 1) input.value = head + m[0] + (head ? '' : ' ');
        else if (m.length > 1) line(m.join('  '), 'tr-d');
      } else if (e.ctrlKey && (k === 'l' || k === 'L')) {
        e.preventDefault(); C.clear.run();
      }
    });
    out.addEventListener('click', function () {
      if (!coarse() && !String(window.getSelection()).length) input.focus();
    });

    function update() {
      hello.textContent = U('term.hello');
      ps.textContent = U('term.prompt');
      input.setAttribute('aria-label', U('term.input'));
      var cs = ['help', 'about', 'projects', 'skills', 'log', 'contact', 'price', 'message'].filter(avail);
      chips.replaceChildren.apply(chips, cs.map(function (c) {
        return h('button', { type: 'button', text: c, on: { click: function () { run(c); } } });
      }));
    }
    w.api = { input: input };
    return { root: h('div', { class: 'pane pane-dark term' }, [out, chips, form]), update: update };
  }

  D.apps.terminal = {
    key: 'terminal', w: 740, h: 480,
    focus: function (w) { return w.api && !coarse() ? w.api.input : null; },
    render: function (w) {
      var first = !w.term;
      if (first) w.term = build(w);
      w.term.update();
      return first ? w.term.root : null;
    }
  };
})();
