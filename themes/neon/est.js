/* Neon Sign - estimator panel. Built only from SHELL.estimator(); classic script.
   app.js calls window.NeonEst.create(helpers) once; render() is safe to call any number of times. */
(function () {
  'use strict';

  function create(H) {
    var h = H.h, $ = H.$, t = H.t, ui = H.ui;
    var sig = '', ref = {}, noneRef = {}, used = false;

    function eng() { return window.SHELL.estimator(); }
    function svcById(id) {
      var l = H.S().services, i;
      if (!Array.isArray(l)) return null;
      for (i = 0; i < l.length; i++) if (l[i] && l[i].id === id) return l[i];
      return null;
    }
    function needsText(id) {
      var s = svcById(id), req = s && Array.isArray(s.requires) ? s.requires : [];
      var names = req.map(function (r) { var x = svcById(r); return x ? t(x.title) : String(r); });
      return names.length ? ui('estNeeds') + ': ' + names.join(', ') : '';
    }
    function markUsed() {
      if (used) return;
      used = true;
      window.SHELL.track('estimator_use');
    }
    // Run a state change, then repaint. Tracks the first real change only.
    function act(fn) {
      var changed = fn();
      if (changed !== false) markUsed();
      render();
    }

    /* ---------- controls ---------- */
    function btn(label, d, onClick) {
      var b = h('button', { type: 'button', 'aria-label': label });
      b.append(H.icon(d));
      b.addEventListener('click', onClick);
      return b;
    }
    function priceText(it) { return it.priceLabel + (it.unit ? ' ' + it.unit : ''); }

    function buildChoice(group, list) {
      var fs = h('fieldset', { class: 'choice' }), row = h('div', { class: 'opts' });
      fs.append(h('legend', { text: ui('estPickOne') }), row);
      list.forEach(function (it) {
        var inp = h('input', { type: 'radio', name: 'eg-' + group, 'data-fid': it.id });
        var need = h('span', { class: 'need' });
        var lab = h('label', { class: 'opt' }, inp,
          h('span', { class: 'opt-b' }, h('span', { class: 'opt-t', text: it.title }), h('span', { class: 'opt-p', text: priceText(it) }), need));
        inp.addEventListener('change', function () { if (inp.checked) act(function () { return eng().set(it.id, true); }); });
        ref[it.id] = { kind: 'choice', inp: inp, lab: lab, need: need };
        row.append(lab);
      });
      var none = h('input', { type: 'radio', name: 'eg-' + group, 'data-fid': 'none:' + group });
      none.addEventListener('change', function () {
        if (!none.checked) return;
        act(function () {
          var any = false;
          eng().items().forEach(function (x) { if (x.group === group && x.selected) any = eng().set(x.id, false) || any; });
          return any;
        });
      });
      noneRef[group] = none;
      row.append(h('label', { class: 'opt opt-none' }, none, h('span', { class: 'opt-b' }, h('span', { class: 'opt-t', text: ui('estNone') }))));
      return fs;
    }

    function buildQty(it) {
      var id = 'eq-' + it.id;
      var inp = h('input', { id: id, type: 'number', inputmode: 'numeric', min: 0, max: it.qtyMax, step: it.step, 'data-fid': it.id + ':i' });
      var r = { kind: 'quantity', qty: 0, inp: inp };
      r.minus = btn(ui('less') + ': ' + it.title, 'M6 12h12', function () {
        var n = r.qty - it.step;
        act(function () { return eng().set(it.id, n < it.qtyMin ? 0 : n); });
      });
      r.plus = btn(ui('more') + ': ' + it.title, 'M6 12h12M12 6v12', function () {
        act(function () { return eng().set(it.id, Math.min(it.qtyMax, r.qty + it.step)); });
      });
      r.minus.setAttribute('data-fid', it.id + ':-'); r.plus.setAttribute('data-fid', it.id + ':+');
      inp.addEventListener('input', function () {
        var v = parseInt(inp.value, 10);
        if (isFinite(v)) act(function () { return eng().set(it.id, v); });
      });
      inp.addEventListener('blur', function () { inp.value = String(r.qty); });
      r.need = h('span', { class: 'need' });
      r.line = h('div', { class: 'est-line' },
        h('label', { class: 'est-n', for: id, text: it.title }),
        h('span', { class: 'stepper' }, r.minus, inp, r.plus),
        h('span', { class: 'est-v', text: priceText(it) }), r.need);
      ref[it.id] = r;
      return r.line;
    }

    function buildToggle(it) {
      var inp = h('input', { type: 'checkbox', role: 'switch', 'data-fid': it.id });
      var need = h('span', { class: 'need' });
      var line = h('label', { class: 'est-line tog' },
        h('span', { class: 'est-n', text: it.title }),
        h('span', { class: 'est-v', text: priceText(it) }),
        h('span', { class: 'sw2' }, inp, h('i', { 'aria-hidden': 'true' })), need);
      inp.addEventListener('change', function () { act(function () { return eng().set(it.id, inp.checked); }); });
      ref[it.id] = { kind: 'toggle', inp: inp, line: line, need: need };
      return line;
    }

    function build(items) {
      var ctl = $('#estCtl'), groups = {}, done = {};
      ctl.textContent = ''; ref = {}; noneRef = {};
      items.forEach(function (it) { if (it.kind === 'choice') (groups[it.group] = groups[it.group] || []).push(it); });
      items.forEach(function (it) {
        if (it.kind === 'choice') {
          if (done[it.group]) return;
          done[it.group] = 1;
          ctl.append(buildChoice(it.group, groups[it.group]));
        } else ctl.append(it.kind === 'quantity' ? buildQty(it) : buildToggle(it));
      });
      ctl.classList.toggle('long', items.length > 12);
    }

    function sync(items) {
      var picked = {};
      items.forEach(function (it) {
        var r = ref[it.id], need = it.disabled ? needsText(it.id) : '';
        if (!r) return;
        r.need.textContent = need; r.need.hidden = !need;
        if (r.kind === 'choice') {
          r.inp.checked = !!it.selected; r.inp.disabled = !!it.disabled;
          r.lab.classList.toggle('is-on', !!it.selected); r.lab.classList.toggle('is-off', !!it.disabled);
          if (it.selected) picked[it.group] = 1;
        } else if (r.kind === 'quantity') {
          r.qty = it.qty;
          if (document.activeElement !== r.inp) r.inp.value = String(it.qty);
          r.inp.disabled = !!it.disabled;
          r.minus.disabled = !!it.disabled || it.qty <= 0;
          r.plus.disabled = !!it.disabled || it.qty >= it.qtyMax;
          r.line.classList.toggle('is-on', it.qty > 0); r.line.classList.toggle('is-off', !!it.disabled);
        } else {
          r.inp.checked = !!it.selected; r.inp.disabled = !!it.disabled;
          r.line.classList.toggle('is-on', !!it.selected); r.line.classList.toggle('is-off', !!it.disabled);
        }
      });
      Object.keys(noneRef).forEach(function (g) { noneRef[g].checked = !picked[g]; });
    }

    /* ---------- result ---------- */
    function amount(a) { return window.SHELL.price(a.min, a.max == null ? null : a.max, a.max == null ? 'from' : 'range'); }
    function pctLine(kind, d, sign) {
      var p = H.S().pricing, lab = p && p[kind] ? t(p[kind].label) : '';
      return { a: (lab || ui(kind === 'vat' ? 'estVat' : 'estDiscount')) + ' ' + d.percent + '%', b: sign + ' ' + amount(d.amount) };
    }
    function paintLines(r) {
      var ul = $('#estLines'), rows = [];
      ul.textContent = '';
      r.lines.forEach(function (l) { rows.push({ a: l.title + (l.qty > 1 ? ' x' + l.qty : ''), b: l.label }); });
      if (r.lines.length && (r.discount || r.vat)) rows.push({ a: ui('estSubtotal'), b: amount(r.subtotal), cls: 'sub' });
      if (r.discount) rows.push(pctLine('discount', r.discount, '-'));
      if (r.vat) rows.push(pctLine('vat', r.vat, '+'));
      rows.forEach(function (x) {
        ul.append(h('li', x.cls ? { class: x.cls } : {}, h('span', { class: 'l-a', text: x.a }), h('span', { class: 'l-b', text: x.b })));
      });
      ul.hidden = rows.length === 0;
    }
    function setLink(a, href) {
      if (href) { a.setAttribute('href', href); a.removeAttribute('aria-disabled'); a.removeAttribute('tabindex'); }
      else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); a.setAttribute('tabindex', '-1'); }
    }
    function subject() { var u = H.S().ui; return t(u && u['msg.subject']) || ui('estSubject'); }
    function paintResult(E) {
      var r = E.result(), prof = H.S().profile || {};
      $('#estEmpty').hidden = !r.empty; $('#estEmpty').textContent = r.empty ? r.label : '';
      $('#estLab').hidden = r.empty; $('#counterVis').hidden = r.empty;
      $('#counterSr').textContent = r.label;
      if (!r.empty) H.paintLabel($('#counterVis'), r.label);
      paintLines(r);
      var msg = r.empty ? '' : E.message(), wa = String(prof.whatsapp || '').replace(/\D/g, '');
      var mail = typeof prof.email === 'string' && /^[^\s@<>"?&]+@[^\s@<>"?&]+$/.test(prof.email) ? prof.email : '';
      $('#estSend').disabled = r.empty; $('#estReset').disabled = r.empty;
      setLink($('#estWa'), msg && wa ? 'https://wa.me/' + wa + '?text=' + encodeURIComponent(msg) : '');
      setLink($('#estMail'), msg && mail ? 'mailto:' + mail + '?subject=' + encodeURIComponent(subject()) + '&body=' + encodeURIComponent(msg.replace(/\r?\n/g, '\r\n')) : '');
    }

    /* ---------- render ---------- */
    function render(force) {
      var E = eng(), items = E.items(), box = $('#est'), s, a, fid, n;
      box.hidden = items.length === 0;
      if (!items.length) { sig = ''; return; }
      s = window.OPT.lang + JSON.stringify(items.map(function (i) { return [i.id, i.kind, i.group, i.title, i.unit, i.qtyMin, i.qtyMax, i.step, i.priceLabel]; }));
      if (force === true || s !== sig) {
        a = document.activeElement;
        fid = a && a.closest && a.closest('#estCtl') ? a.getAttribute('data-fid') : null;
        build(items); sig = s;
        var p = H.S().pricing;
        $('#estTitle').textContent = t(p && p.estimatorTitle) || ui('estTitle');
        $('#estLab').textContent = ui('estTotal');
        $('#estSend').textContent = ui('estSend'); $('#estWa').textContent = ui('estWa');
        $('#estMail').textContent = ui('estMail'); $('#estReset').textContent = ui('estReset');
        if (fid) {
          n = $('#estCtl [data-fid="' + String(fid).replace(/"/g, '') + '"]');
          if (n && !n.disabled) n.focus({ preventScroll: true });
        }
      }
      sync(items);
      paintResult(E);
    }

    /* ---------- one-time wiring ---------- */
    $('#estSend').addEventListener('click', function () {
      var m = eng().message();
      window.SHELL.openContact({ subject: subject(), message: m, estimate: m });
    });
    $('#estWa').addEventListener('click', function (e) {
      if (!this.getAttribute('href')) { e.preventDefault(); return; }
      window.SHELL.track('cta_whatsapp', { src: 'estimate' });
    });
    $('#estMail').addEventListener('click', function (e) {
      if (!this.getAttribute('href')) { e.preventDefault(); return; }
      window.SHELL.track('cta_email', { src: 'estimate' });
    });
    $('#estReset').addEventListener('click', function () { eng().reset(); render(); });
    eng().on(function () { render(); });

    return { render: render, count: function () { return eng().items().length; } };
  }

  window.NeonEst = { create: create };
})();
