/* Desktop OS theme: Services (price list + calculator-style estimator) and Contact (messages).
   The estimator is built only from SHELL.estimator(): items, set, result, message, on. */
(function () {
  'use strict';
  var D = window.DESK, SH = window.SHELL;
  var h = D.h, icon = D.icon, t = D.t, U = D.U;

  var used = false;
  D.markEstUsed = function () { if (!used) { used = true; D.track('estimator_use'); } };

  /* ---------- estimator controller ---------- */
  var ui = null; // references to the calculator that is currently on screen
  function curItem(id) { return D.estItems().filter(function (i) { return i.id === id; })[0]; }
  function setQty(id, dir) {
    var it = curItem(id);
    if (!it || it.kind !== 'quantity' || (it.disabled && dir > 0)) return;
    var cur = it.qty || 0, step = it.step || 1, min = it.qtyMin || 0, next;
    if (dir > 0) next = cur === 0 ? Math.max(min, step) : cur + step;
    else next = cur - step;
    if (next < min || next < 0) next = 0;
    next = Math.min(next, it.qtyMax);
    if (next !== cur && D.est().set(id, next)) D.markEstUsed();
  }
  function hold(btn, fn) {
    var t1 = 0, t2 = 0;
    function stop() { clearTimeout(t1); clearInterval(t2); t1 = t2 = 0; }
    btn.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      fn(); stop();
      t1 = setTimeout(function () { t2 = setInterval(fn, 85); }, 420);
    });
    ['pointerup', 'pointercancel', 'pointerleave', 'blur'].forEach(function (ev) { btn.addEventListener(ev, stop); });
    btn.addEventListener('click', function (e) { if (e.detail === 0) fn(); });
  }

  function buildCalc() {
    var est = D.est(), items = D.estItems();
    var S = D.site();
    var refs = {}, groups = [], addBtns = {}, order = [], seen = {};
    items.forEach(function (it) {
      if (it.kind === 'choice') {
        if (!seen[it.group]) { seen[it.group] = { group: it.group, items: [] }; order.push({ type: 'group', g: seen[it.group] }); }
        seen[it.group].items.push(it);
      } else order.push({ type: it.kind, it: it });
    });

    var amt = h('div', { class: 'calc-amt' });
    var live = h('span', { class: 'sr', 'aria-live': 'polite' });
    var disp = h('div', { class: 'calc-disp' }, [h('div', { class: 'calc-lab', text: D.C('est.result', 'est.label') }), amt, live]);

    function priceText(it) { return it.priceLabel + (it.unit ? ' ' + it.unit : ''); }
    function note(it) { return h('p', { class: 'est-note', hidden: true, text: U('est.requires') }); }

    var rows = h('div', { class: 'calc-rows' });
    order.forEach(function (o, oi) {
      if (o.type === 'group') {
        var gid = 'est-g' + oi;
        var box = h('div', { class: 'est-group', role: 'radiogroup', 'aria-labelledby': gid + '-l' }, [h('div', { class: 'est-lg', id: gid + '-l', text: U('est.pickOne') })]);
        var noneIn = h('input', { type: 'radio', name: gid, class: 'est-radio' });
        noneIn.addEventListener('change', function () {
          if (!noneIn.checked) return;
          var changed = false;
          o.g.items.forEach(function (it) { if (curItem(it.id) && curItem(it.id).selected && est.set(it.id, false)) changed = true; });
          if (changed) D.markEstUsed();
        });
        box.appendChild(h('label', { class: 'est-opt' }, [noneIn, h('span', { class: 'est-opt-t' }, h('b', { text: U('est.none') }))]));
        o.g.items.forEach(function (it) {
          var inp = h('input', { type: 'radio', name: gid, class: 'est-radio' });
          inp.addEventListener('change', function () { if (inp.checked && est.set(it.id, true)) D.markEstUsed(); });
          var nt = note(it);
          var row = h('div', { class: 'est-optrow' }, [
            h('label', { class: 'est-opt' }, [inp, h('span', { class: 'est-opt-t' }, [h('b', { text: it.title }), h('small', { text: priceText(it) })])]), nt
          ]);
          refs[it.id] = { kind: 'choice', input: inp, note: nt, row: row };
          box.appendChild(row);
        });
        groups.push({ group: o.g.group, none: noneIn, ids: o.g.items.map(function (i) { return i.id; }) });
        rows.appendChild(box);
      } else if (o.type === 'quantity') {
        var it = o.it;
        var val = h('output', { class: 'calc-val', 'data-fid': 'q:' + it.id });
        var dec = h('button', { class: 'calc-key', type: 'button', 'aria-label': U('est.dec') + ': ' + it.title }, icon('minus', 20));
        var inc = h('button', { class: 'calc-key', type: 'button', 'aria-label': U('est.inc') + ': ' + it.title }, icon('plus', 20));
        hold(dec, function () { setQty(it.id, -1); });
        hold(inc, function () { setQty(it.id, 1); });
        var nt = note(it);
        var row = h('div', { class: 'est-optrow' }, [
          h('div', { class: 'calc-row' }, [
            h('div', null, [h('strong', { text: it.title }), h('small', { text: priceText(it) })]),
            h('div', { class: 'calc-step' }, [dec, val, inc])
          ]), nt
        ]);
        refs[it.id] = { kind: 'quantity', val: val, dec: dec, inc: inc, note: nt, row: row };
        rows.appendChild(row);
      } else {
        var it2 = o.it;
        var sw = h('input', { type: 'checkbox', role: 'switch', class: 'est-switch' });
        sw.addEventListener('change', function () { if (est.set(it2.id, sw.checked)) D.markEstUsed(); else paint(); });
        var nt2 = note(it2);
        var row2 = h('div', { class: 'est-optrow' }, [
          h('label', { class: 'est-sw' }, [h('span', { class: 'est-opt-t' }, [h('b', { text: it2.title }), h('small', { text: priceText(it2) })]), sw]), nt2
        ]);
        refs[it2.id] = { kind: 'toggle', input: sw, note: nt2, row: row2 };
        rows.appendChild(row2);
      }
    });

    var reset = h('button', { class: 'calc-key calc-reset', type: 'button', 'aria-label': D.C('est.reset', 'est.reset'), text: 'C' });
    reset.addEventListener('click', function () { est.reset(); });
    var send = h('button', { class: 'calc-eq calc-send', type: 'button' }, [icon('send', 18), h('span', { text: U('est.send') })]);
    send.addEventListener('click', function () {
      if (est.result().empty) return;
      var m = est.message();
      SH.openContact({ subject: D.C('msg.subject', 'msg.subject'), message: m, estimate: m });
    });
    var wa = h('a', { class: 'calc-sec', target: '_blank', rel: 'noopener' }, [icon('wa', 17), h('span', { text: U('est.whatsapp') })]);
    var ml = h('a', { class: 'calc-sec' }, [icon('mail', 17), h('span', { text: U('est.email') })]);
    wa.addEventListener('click', function (e) { if (wa.getAttribute('aria-disabled') === 'true') { e.preventDefault(); return; } D.track('cta_whatsapp'); });
    ml.addEventListener('click', function (e) { if (ml.getAttribute('aria-disabled') === 'true') { e.preventDefault(); return; } D.track('cta_email'); });
    var calc = h('div', { class: 'calc' }, [disp, rows, h('div', { class: 'calc-act' }, [reset, send]), h('div', { class: 'calc-alt' }, [wa, ml])]);

    var invList = h('ul');
    var inv = h('div', { class: 'inv' }, [h('h3', { text: U('est.estimate') }), invList]);
    var pr = S.pricing || {};
    var foot = [];
    if (t(pr.notes)) foot.push(h('p', { class: 'svc-note', text: t(pr.notes) }));
    if (t(pr.validity)) foot.push(h('p', { class: 'svc-note', text: t(pr.validity) }));

    ui = { refs: refs, groups: groups, addBtns: addBtns, amt: amt, live: live, inv: inv, invList: invList, wa: wa, ml: ml, send: send, reset: reset, raf: 0, liveT: 0, shown: null };
    return { calc: calc, inv: inv, foot: foot, addBtns: addBtns };
  }

  function showAmount(r) {
    var amt = ui.amt;
    cancelAnimationFrame(ui.raf);
    amt.classList.toggle('is-empty', r.empty);
    if (r.empty) { amt.textContent = r.label; ui.shown = null; return; }
    var tg = r.total;
    if (tg.open || D.reduced()) { amt.textContent = r.label; ui.shown = tg.open ? null : { min: tg.min, max: tg.max }; return; }
    var from = ui.shown || { min: 0, max: 0 }, t0 = performance.now();
    if (from.min === tg.min && from.max === tg.max) { amt.textContent = r.label; return; }
    var local = ui;
    function f(now) {
      if (local !== ui) return;
      var k = Math.min(1, (now - t0) / 460), e = 1 - Math.pow(1 - k, 3);
      if (k < 1) {
        amt.textContent = SH.price(Math.round(from.min + (tg.min - from.min) * e), Math.round(from.max + (tg.max - from.max) * e), 'range');
        local.raf = requestAnimationFrame(f);
      } else {
        amt.textContent = r.label;
        local.shown = { min: tg.min, max: tg.max };
      }
    }
    ui.shown = { min: tg.min, max: tg.max };
    ui.raf = requestAnimationFrame(f);
  }

  function money(a) { return SH.price(a.min, a.open || a.max == null ? null : a.max, a.open || a.max == null ? 'from' : 'range'); }
  function paint() {
    if (!ui) return;
    var est = D.est(), items = D.estItems(), r = est.result(), pr = D.site().pricing || {};
    items.forEach(function (it) {
      var rf = ui.refs[it.id];
      if (rf) {
        if (rf.kind === 'quantity') {
          rf.val.textContent = String(it.qty);
          rf.dec.setAttribute('aria-disabled', it.qty <= 0 ? 'true' : 'false');
          rf.inc.setAttribute('aria-disabled', it.qty >= it.qtyMax || it.disabled ? 'true' : 'false');
        } else {
          rf.input.checked = !!it.selected;
          rf.input.disabled = !!it.disabled;
        }
        rf.note.hidden = !it.disabled;
        rf.row.classList.toggle('is-off', !!it.disabled);
      }
      var ab = ui.addBtns[it.id];
      if (ab) ab.setAttribute('aria-disabled', it.disabled ? 'true' : 'false');
    });
    ui.groups.forEach(function (g) {
      g.none.checked = !items.some(function (i) { return i.group === g.group && i.selected; });
    });
    showAmount(r);
    ui.inv.hidden = r.empty;
    var lis = [];
    if (!r.empty) {
      r.lines.forEach(function (l) {
        lis.push(h('li', null, [h('span', { text: l.title + (l.qty > 1 ? ' × ' + l.qty : '') }), h('span', { text: l.label })]));
      });
      if (r.discount || r.vat) lis.push(h('li', { class: 'sub' }, [h('span', { text: U('est.subtotal') }), h('span', { text: money(r.subtotal) })]));
      if (r.discount) lis.push(h('li', null, [h('span', { text: (t((pr.discount || {}).label) || '') + ' ' + r.discount.percent + '%' }), h('span', { text: '- ' + money(r.discount.amount) })]));
      if (r.vat) lis.push(h('li', null, [h('span', { text: (t((pr.vat || {}).label) || '') + ' ' + r.vat.percent + '%' }), h('span', { text: '+ ' + money(r.vat.amount) })]));
      lis.push(h('li', { class: 'tot' }, [h('span', { text: U('est.total') }), h('span', { text: r.label })]));
    }
    ui.invList.replaceChildren.apply(ui.invList, lis);
    var m = r.empty ? '' : est.message();
    var subj = D.C('msg.subject', 'msg.subject');
    [[ui.wa, D.waHref(m)], [ui.ml, D.mailHref(subj, m)]].forEach(function (p) {
      if (p[1] && !r.empty) p[0].setAttribute('href', p[1]); else p[0].removeAttribute('href');
      p[0].setAttribute('aria-disabled', r.empty ? 'true' : 'false');
    });
    ui.send.setAttribute('aria-disabled', r.empty ? 'true' : 'false');
    ui.reset.setAttribute('aria-disabled', r.empty ? 'true' : 'false');
    var local = ui;
    clearTimeout(ui.liveT);
    ui.liveT = setTimeout(function () { local.live.textContent = D.C('est.result', 'est.label') + ': ' + r.label; }, 600);
  }
  /* Subscribed once: the engine keeps its listeners across OPT.refresh(). */
  D.est().on(paint);

  /* ---------- Services (#services) ---------- */
  D.apps.services = {
    key: 'services', w: 980, h: 610,
    render: function (w) {
      var S = D.site(), list = D.priceList(), hasEst = D.estItems().length > 0, st = w.st;
      ui = null;
      if (!list.length && !hasEst) return D.emptyPane(U('services.empty'));
      var tab = st.tab === 'calc' && hasEst ? 'calc' : 'list';
      if (!list.length) tab = 'calc';
      var root = h('div', { class: 'pane svc' + (hasEst ? '' : ' no-est') + (list.length ? '' : ' no-list'), 'data-tab': tab });
      var tabs = null;

      if (hasEst && list.length) {
        var tabList = h('button', { type: 'button', role: 'tab', id: 'svc-tab-list', 'aria-controls': 'svc-p-list', 'aria-selected': 'true', text: U('services.priceList') });
        var tabCalc = h('button', { type: 'button', role: 'tab', id: 'svc-tab-calc', 'aria-controls': 'svc-p-calc', 'aria-selected': 'false', tabindex: '-1', text: U('services.estimator') });
        var setTab = function (n, focus) {
          root.setAttribute('data-tab', n); st.tab = n;
          [[tabList, 'list'], [tabCalc, 'calc']].forEach(function (p) {
            p[0].setAttribute('aria-selected', p[1] === n ? 'true' : 'false');
            p[0].tabIndex = p[1] === n ? 0 : -1;
            if (focus && p[1] === n) p[0].focus();
          });
        };
        tabList.addEventListener('click', function () { setTab('list'); });
        tabCalc.addEventListener('click', function () { setTab('calc'); });
        [tabList, tabCalc].forEach(function (b) {
          b.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
              e.preventDefault();
              setTab(root.getAttribute('data-tab') === 'list' ? 'calc' : 'list', true);
            }
          });
        });
        tabs = h('div', { class: 'svc-tabs', role: 'tablist' }, [tabList, tabCalc]);
        root.appendChild(tabs);
        setTab(tab);
        root.setTab = setTab;
      }

      var calcParts = hasEst ? buildCalc() : null;

      if (list.length) {
        var pl = h('div', { class: 'svc-list', role: hasEst ? 'tabpanel' : null, id: hasEst ? 'svc-p-list' : null, 'aria-labelledby': hasEst ? 'svc-tab-list' : null, 'data-keep': 'svc-list' });
        var hd = h('div', { class: 'svc-hd rv' }, [h('span', { text: t((S.titles || {}).services) || D.secLabel('services') }), h('span', { text: list.length + ' ' + U('services.items') })]);
        var rvs = [hd];
        pl.appendChild(hd);
        list.forEach(function (s) {
          var p = s.price || {};
          var pr = h('div', { class: 'svc-pr' }, [h('span', { text: SH.price(p.min, p.max, p.mode) })]);
          if (t(s.unit)) pr.appendChild(h('small', { text: t(s.unit) }));
          var kids = [h('span', { class: 'svc-code', text: s.code || '' }), h('h3', { class: 'svc-t', text: t(s.title) }), pr];
          if (t(s.badge)) kids.splice(3, 0, h('span', { class: 'svc-badge', text: t(s.badge) }));
          if (t(s.text)) kids.push(h('p', { class: 'svc-d', text: t(s.text) }));
          var inc = D.arr(s.includes).map(function (x) { return t(x); }).filter(Boolean);
          if (inc.length) kids.push(h('ul', { class: 'svc-inc', 'aria-label': U('services.includes') }, inc.map(function (x) { return h('li', { text: x }); })));
          var it = hasEst ? curItem(s.id) : null;
          if (it) {
            var add = h('button', { class: 'svc-add', type: 'button', 'aria-label': U('est.add') + ': ' + t(s.title) }, [icon('plus', 16), h('span', { text: U('est.add') })]);
            add.addEventListener('click', function () {
              var cur = curItem(s.id);
              if (!cur || cur.disabled) return;
              if (cur.kind === 'quantity') setQty(s.id, 1);
              else if (D.est().set(s.id, true)) D.markEstUsed();
              if (root.setTab && tabs && tabs.offsetParent !== null) root.setTab('calc');
            });
            calcParts.addBtns[s.id] = add;
            kids.push(add);
          }
          var row = h('article', { class: 'svc-row rv' }, kids);
          rvs.push(row); pl.appendChild(row);
        });
        var prof = D.profile();
        if (D.safeUrl(prof.guidePdf)) {
          pl.appendChild(h('a', { class: 'svc-guide rv', href: prof.guidePdf, target: '_blank', rel: 'noopener' }, [icon('file', 18), h('span', { text: D.C('services.guide', 'services.guide') })]));
        }
        D.stag(rvs.map(function (r, i) { if (i > 12) return null; return r; }));
        root.appendChild(pl);
      }

      if (hasEst) {
        var side = h('div', { class: 'svc-side', role: list.length ? 'tabpanel' : null, id: list.length ? 'svc-p-calc' : null, 'aria-labelledby': list.length ? 'svc-tab-calc' : null, 'data-keep': 'svc-side' }, [calcParts.calc, calcParts.inv].concat(calcParts.foot));
        root.appendChild(side);
        ui.shown = null;
        paint();
      }
      return root;
    }
  };

  /* ---------- Contact (#contact): messages ---------- */
  D.apps.contact = {
    key: 'contact', w: 540, h: 600,
    render: function (w) {
      var S = D.site(), prof = D.profile(), c = S.contact || {}, st = w.st;
      st.sent = st.sent || [];
      var sub = D.statusOn()
        ? h('small', null, [h('span', { class: 'dot' }), h('span', { text: D.statusText() })])
        : (t(prof.title) ? h('small', { class: 'plain' }, h('span', { text: t(prof.title) })) : null);
      var head = h('div', { class: 'msg-h' }, [
        h('div', { class: 'msg-av' }, icon('user', 24)),
        h('div', null, [h('b', { text: t(prof.name) }), sub])
      ]);
      var th = h('div', { class: 'msg-th', role: 'log', 'aria-live': 'polite', 'data-keep': 'msg-th' });
      var rvs = [];
      if (t(c.title)) { var b1 = h('div', { class: 'bub in rv' }, h('b', { text: t(c.title) })); rvs.push(b1); th.appendChild(b1); }
      if (t(c.lede)) { var b2 = h('div', { class: 'bub in rv', text: t(c.lede) }); rvs.push(b2); th.appendChild(b2); }
      var spec = [
        { ic: 'wa', g: ['#52D68A', '#1FA463'], label: 'c.whatsapp', value: prof.phone, href: D.waHref(''), ext: true, ev: 'cta_whatsapp' },
        { ic: 'mail', g: ['#6E95F0', '#2F5FD0'], label: 'c.email', value: prof.email, href: D.mailHref('', ''), ev: 'cta_email' },
        { ic: 'github', g: ['#44546F', '#1B2842'], label: 'c.github', value: D.host(prof.github), href: D.safeUrl(prof.github), ext: true },
        { ic: 'linkedin', g: ['#4A90E2', '#1F5FBF'], label: 'c.linkedin', value: D.host(prof.linkedin), href: D.safeUrl(prof.linkedin), ext: true },
        { ic: 'phone', g: ['#FFB067', '#F27A2A'], label: 'c.phone', value: prof.phone, href: prof.phone ? D.telHref() : '' }
      ].filter(function (r) { return r.value && r.href; });
      var card = h('div', { class: 'msg-card rv' }, spec.map(function (r) {
        var ri = h('span', { class: 'ri' }, icon(r.ic, 18));
        ri.style.setProperty('--g', D.pairGrad(r.g));
        var a = h('a', { class: 'msg-row', href: r.href, target: r.ext ? '_blank' : null, rel: r.ext ? 'noopener' : null }, [
          ri, h('span', null, [h('b', { text: U(r.label) }), h('span', { class: 'v', text: r.value })])
        ]);
        if (r.ev) a.addEventListener('click', function () { D.track(r.ev); });
        return a;
      }));
      if (spec.length) { rvs.push(card); th.appendChild(card); }
      var openBtn = h('button', { class: 'btn btn-primary msg-send rv', type: 'button' }, [icon('send', 18), h('span', { text: D.C('message.button', 'c.send') })]);
      openBtn.addEventListener('click', function () { SH.openContact(); });
      rvs.push(openBtn); th.appendChild(openBtn);
      D.stag(rvs);
      st.sent.forEach(function (txt) { th.appendChild(h('div', { class: 'bub out', text: txt })); });

      var input = h('input', { type: 'text', autocomplete: 'off', enterkeyhint: 'send', placeholder: U('msg.placeholder'), 'aria-label': U('msg.label') });
      var bWa = h('button', { class: 'btn btn-primary', type: 'submit' }, [icon('wa', 18), h('span', { text: U('c.whatsapp') })]);
      var bMail = h('button', { class: 'btn btn-light', type: 'button' }, [icon('mail', 18), h('span', { text: U('c.email') })]);
      var form = h('form', { class: 'msg-c' }, [input, bMail, bWa]);
      function send(kind) {
        var txt = input.value.trim() || U('msg.default');
        st.sent.push(txt);
        if (st.sent.length > 30) st.sent.shift();
        th.appendChild(h('div', { class: 'bub out', text: txt }));
        th.scrollTop = th.scrollHeight;
        input.value = '';
        if (kind === 'wa') {
          D.track('cta_whatsapp');
          var u = D.waHref(txt);
          if (u) window.open(u, '_blank', 'noopener');
        } else {
          D.track('cta_email');
          var m = D.mailHref(U('msg.subject'), txt);
          if (m) { var ml = h('a', { href: m }); document.body.appendChild(ml); ml.click(); ml.remove(); }
        }
      }
      form.addEventListener('submit', function (e) { e.preventDefault(); send('wa'); });
      bMail.addEventListener('click', function () { send('mail'); });
      return h('div', { class: 'pane msg' }, [head, th, form]);
    }
  };
})();
