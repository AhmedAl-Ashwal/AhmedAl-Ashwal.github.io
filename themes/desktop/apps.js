/* Desktop OS theme: window contents for Welcome, About, Skills, Projects and Experience.
   Each render(w) builds fresh DOM from window.SITE and returns the node to show; the window frame,
   its position and its small UI state (w.st) survive a re-render. */
(function () {
  'use strict';
  var D = window.DESK, SH = window.SHELL, O = window.OPT;
  var h = D.h, icon = D.icon, t = D.t, U = D.U;

  function secLabel(id) {
    var s = D.sections().filter(function (x) { return x.id === id; })[0];
    return s ? t(s.label) : id;
  }
  D.secLabel = secLabel;
  function emptyPane(text) {
    return h('div', { class: 'pane empty-pane' }, h('p', { class: 'empty rv', text: text }));
  }
  D.emptyPane = emptyPane;

  /* ---------- Welcome (#top) ---------- */
  D.apps.top = {
    key: 'home', w: 700, h: 440,
    render: function () {
      var S = D.site(), hero = S.hero || {};
      var live = D.statusOn() ? h('p', { class: 'chip-live rv' }, [h('span', { class: 'dot' }), h('span', { text: D.statusText() })]) : null;
      var title = h('h1', { class: 'wel-h rv', text: t(hero.title) });
      var lede = h('p', { class: 'wel-p rv', text: t(hero.lede) });
      var ctaList = [], shown = {};
      if (D.sectionOn('services') && D.estItems().length && t(hero.ctaEstimate)) {
        shown.services = true;
        ctaList.push(h('a', { class: 'btn btn-primary', href: '#services', text: t(hero.ctaEstimate), on: { click: function () { D.track('cta_estimate'); } } }));
      }
      if (D.sectionOn('projects') && t(hero.ctaProjects)) {
        shown.projects = true;
        ctaList.push(h('a', { class: 'btn btn-ghost', href: '#projects', text: t(hero.ctaProjects) }));
      }
      var cta = h('div', { class: 'wel-cta rv' }, ctaList);
      var launch = h('div', { class: 'launch' });
      var ids = D.sections().map(function (s) { return s.id; }).filter(function (id) { return !shown[id] && D.apps[id]; });
      ids.push('terminal');
      ids.forEach(function (id) {
        var app = D.apps[id];
        var b = h('button', { class: 'lc', type: 'button' }, [icon(app.key, 17), h('span', { text: D.titleOf(id) })]);
        b.addEventListener('click', function () { D.open(id); });
        launch.appendChild(b);
      });
      var tip = h('div', { class: 'pane wel-tip rv' }, [
        h('p', { text: D.isMobile() || !D.canHover() ? U('hint.touch') : U('hint.pointer') }),
        launch
      ]);
      var parts = [live, title, lede, ctaList.length ? cta : null, tip];
      D.stag(parts);
      return h('div', { class: 'wel-wrap' }, [h('div', { class: 'wel' }, [live, title, lede, ctaList.length ? cta : null]), tip]);
    }
  };

  /* ---------- About (#about): notes ---------- */
  function countUp(el, str) {
    var m = /^(\d+)(.*)$/.exec(str);
    if (!m || D.reduced()) { el.textContent = str; return; }
    var to = +m[1], suffix = m[2], t0 = performance.now(), dur = 900;
    el.textContent = '0' + suffix;
    function f(now) {
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(to * e) + suffix;
      if (k < 1 && el.isConnected) requestAnimationFrame(f);
      else el.textContent = str;
    }
    requestAnimationFrame(f);
  }
  D.apps.about = {
    key: 'about', fg: '#3A2A00', w: 740, h: 520,
    render: function (w) {
      var S = D.site(), prof = D.profile(), about = S.about || {};
      var kids = [], rvs = [];
      function add(el) { kids.push(el); rvs.push(el); return el; }
      add(h('div', { class: 'sheet-k rv', text: U('about.notes') + ' / ' + secLabel('about') }));
      add(h('h3', { class: 'rv', text: t(prof.name) }));
      if (t(prof.title)) add(h('p', { class: 'sheet-sub rv', text: t(prof.title) }));
      if (t(about.p1)) add(h('p', { class: 'rv', text: t(about.p1) }));
      if (t(about.p2)) add(h('p', { class: 'rv', text: t(about.p2) }));
      var pins = [], counters = [];
      [['a', prof.years, 'about.years'], ['b', prof.erpApps, 'about.apps']].forEach(function (x, i) {
        var str = x[1] == null ? '' : String(x[1]);
        if (!str) return;
        var v = h('span', { class: 'pin-v', text: str });
        counters.push({ el: v, str: str });
        var pin = h('div', { class: 'pin ' + x[0] + ' rv' }, [v, h('span', { class: 'pin-l', text: U(x[2]) })]);
        pin.style.setProperty('--i', rvs.length + i);
        pins.push(pin);
      });
      D.stag(rvs);
      if (pins.length) kids.push(h('div', { class: 'pins' }, pins));
      w.counters = counters;
      if (w.counted) counters.forEach(function (c) { c.el.textContent = c.str; });
      return h('div', { class: 'pane notes' }, h('article', { class: 'sheet' }, kids));
    },
    onOpen: function (w) {
      if (w.counted || !w.counters) return;
      w.counted = true;
      w.counters.forEach(function (c) { countUp(c.el, c.str); });
    }
  };

  /* ---------- Skills (#skills): preference-pane grid ---------- */
  D.apps.skills = {
    key: 'skills', w: 720, h: 500,
    render: function (w) {
      var S = D.site(), doms = D.arr(S.domains).filter(function (d) { return d && d.id; });
      if (!doms.length) return emptyPane(U('skills.empty'));
      var st = w.st, hov = null, last = null, tiles = {};
      function dom(id) { return doms.filter(function (d) { return d.id === id; })[0]; }
      if (!dom(st.pin)) st.pin = doms[0].id;
      function idx(id) { for (var i = 0; i < doms.length; i++) if (doms[i].id === id) return i; return 0; }
      var sIc = h('div', { class: 'sk-show-ic' }), sH = h('h3'), sP = h('p');
      var toolsH = h('h4', { class: 'sk-tools-h', text: U('skills.tools') });
      var tools = h('ul', { class: 'sk-tools' });
      var toolsBox = h('div', { class: 'sk-tools-box' }, [toolsH, tools]);
      var show = h('div', { class: 'sk-show rv', 'aria-live': 'polite' }, [sIc, h('div', { class: 'sk-show-t' }, [sH, sP, toolsBox])]);
      var hint = h('p', { class: 'sk-hint rv', text: U('skills.hint') });
      var grid = h('div', { class: 'sk-grid', role: 'group', 'aria-label': secLabel('skills') });
      function paint() {
        var id = hov || st.pin, d = dom(id), i = idx(id);
        sIc.style.setProperty('--g', D.domainGrad(id, i));
        sIc.replaceChildren(icon(D.domainIcon(id), 34));
        sH.textContent = t(d.label);
        sP.textContent = t(d.summary);
        var names = D.arr(S.skills).filter(function (k) { return k && k.domain === id; }).map(function (k) { return SH.skillName(k.id); });
        tools.replaceChildren.apply(tools, names.map(function (n) { return h('li', { text: n, dir: 'auto' }); }));
        toolsBox.hidden = !names.length;
        doms.forEach(function (x) { tiles[x.id].setAttribute('aria-pressed', x.id === st.pin ? 'true' : 'false'); });
        if (last !== id) { show.classList.remove('swap'); void show.offsetWidth; show.classList.add('swap'); last = id; }
      }
      var rvs = [show, hint];
      doms.forEach(function (d, i) {
        var ic = h('span', { class: 'sk-ic' }, icon(D.domainIcon(d.id), 24));
        ic.style.setProperty('--g', D.domainGrad(d.id, i));
        var b = h('button', { class: 'sk-tile rv', type: 'button', 'aria-pressed': 'false', 'data-fid': 'd:' + d.id }, [ic, h('span', { text: t(d.label) })]);
        b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { hov = d.id; paint(); } });
        b.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { hov = null; paint(); } });
        b.addEventListener('focus', function () { if (b.matches(':focus-visible')) { hov = d.id; paint(); } });
        b.addEventListener('blur', function () { hov = null; paint(); });
        b.addEventListener('click', function () { st.pin = d.id; paint(); });
        tiles[d.id] = b; rvs.push(b); grid.appendChild(b);
      });
      D.stag(rvs);
      paint();
      last = st.pin;
      show.classList.remove('swap');
      return h('div', { class: 'pane sk', 'data-keep': 'sk' }, [show, hint, grid]);
    }
  };

  /* ---------- Projects (#projects): finder ---------- */
  D.apps.projects = {
    key: 'projects', w: 960, h: 580,
    escape: function (w) { return w.api ? w.api.escape() : false; },
    focus: function (w) { return w.api ? w.api.focusEl() : null; },
    render: function (w) {
      var S = D.site(), P = D.projects(), st = w.st;
      w.api = null;
      if (!P.length) return emptyPane(U('projects.empty'));
      var sel = 0;
      P.forEach(function (p, i) { if (p.id === st.selId) sel = i; });
      st.selId = P[sel].id;
      var fm = h('div', { class: 'pane fm', 'data-view': st.view === 'prev' ? 'prev' : 'list' });
      var list = h('ul', { class: 'fm-list', role: 'listbox', 'aria-label': t((S.titles || {}).projects) || secLabel('projects') });
      function narrow() { return fm.clientWidth <= 600; }
      var items = P.map(function (p, i) {
        var ic = h('span', { class: 'fm-ic' }, icon('file', 18));
        ic.style.setProperty('--g', D.projectGrad(p));
        var li = h('li', { class: 'fm-it rv', role: 'option', tabindex: i === sel ? '0' : '-1', 'aria-selected': i === sel ? 'true' : 'false', 'data-fid': 'p:' + p.id }, [
          ic, h('span', null, [h('span', { class: 'fm-nm', text: t(p.name) }), h('span', { class: 'fm-cd', text: p.code || '' })])
        ]);
        li.style.setProperty('--i', Math.min(i, 12));
        li.addEventListener('click', function () { select(i, true, false); });
        li.addEventListener('dblclick', function () { select(i, false, false); openInfo(); });
        list.appendChild(li);
        return li;
      });
      var back = h('button', { class: 'fm-back', type: 'button' }, [icon('back', 18), h('span', { text: t((S.titles || {}).projects) || secLabel('projects') })]);
      var prev = h('div', { class: 'fm-prev' });
      var main = h('div', { class: 'fm-main', 'data-keep': 'fm-main' }, [back, prev]);
      var stCode = h('span', { text: P[sel].code || '' });
      var info = h('div', { class: 'fm-info', role: 'dialog', 'aria-labelledby': 'proj-info-t', 'data-keep': 'fm-info' });
      var infoBody = h('div');
      var done = h('button', { class: 'btn btn-light', type: 'button', text: U('projects.done'), 'data-fid': 'info-done' });
      info.appendChild(h('div', { class: 'fm-info-h' }, [h('h3', { id: 'proj-info-t', text: U('projects.info') }), done]));
      info.appendChild(infoBody);
      var side = h('div', { class: 'fm-side', 'data-keep': 'fm-side' }, [h('div', { class: 'fm-sh', text: t((S.titles || {}).projects) || secLabel('projects') }), list]);
      fm.appendChild(side);
      fm.appendChild(main);
      fm.appendChild(h('div', { class: 'fm-status' }, [h('span', { text: P.length + ' ' + U('projects.items') }), stCode]));
      fm.appendChild(info);

      var infoBtn = null;
      function docIcon(p, big) {
        var d = h('div', { class: 'fm-doc' }, icon('file', big ? 40 : 28));
        d.style.setProperty('--g', D.projectGrad(p));
        return d;
      }
      function renderPrev() {
        var p = P[sel];
        infoBtn = h('button', { class: 'btn btn-primary', type: 'button', text: U('projects.getInfo'), 'data-fid': 'info-open', on: { click: openInfo } });
        var hl = D.arr(p.highlights);
        prev.replaceChildren(
          h('div', { class: 'fm-top' }, [docIcon(p, true), h('div', null, [
            h('span', { class: 'fm-code', text: p.code || '' }),
            h('h3', { text: t(p.name) }),
            h('p', { class: 'fm-meta', text: [t(p.sector), D.fmtYears(p.years)].filter(Boolean).join(' · ') })
          ])]),
          h('p', { class: 'fm-sum', text: t(p.summary) }),
          hl.length ? h('div', { class: 'fm-hl' }, hl.map(function (x) {
            return h('div', { class: 'fm-stat' }, [h('b', { text: x.value == null ? '' : String(x.value) }), h('span', { text: t(x.label) })]);
          })) : null,
          h('div', { class: 'fm-act' }, infoBtn)
        );
      }
      function row(label, content) { return h('div', null, [h('dt', { text: label }), h('dd', null, content)]); }
      function renderInfo() {
        var p = P[sel], hl = D.arr(p.highlights), rows = [];
        if (t(p.role)) rows.push(row(U('projects.role'), t(p.role)));
        if (t(p.sector)) rows.push(row(U('projects.sector'), t(p.sector)));
        if (p.years) rows.push(row(U('projects.period'), D.fmtYears(p.years)));
        if (t(p.summary)) rows.push(row(U('projects.summary'), t(p.summary)));
        if (hl.length) rows.push(row(U('projects.highlights'), h('ul', { class: 'hl-list' }, hl.map(function (x) { return h('li', null, [h('b', { text: x.value == null ? '' : String(x.value) }), ' ' + t(x.label)]); }))));
        if (D.arr(p.stack).length) rows.push(row(U('projects.stack'), h('ul', { class: 'stack' }, D.arr(p.stack).map(function (s) { return h('li', { text: SH.skillName(s), dir: 'auto' }); }))));
        var frag = SH.projectDetail(p);
        var detail = h('div', { class: 'detail' });
        detail.appendChild(frag);
        infoBody.replaceChildren(
          h('div', { class: 'fm-ih' }, [docIcon(p, false), h('div', null, [h('h4', { text: t(p.name) }), h('p', { text: [p.code, t(p.sector)].filter(Boolean).join(' · ') })])]),
          rows.length ? h('dl', { class: 'fm-dl' }, rows) : null,
          detail.childNodes.length ? detail : null
        );
      }
      function openInfo() {
        renderInfo();
        info.classList.add('open'); st.infoOpen = true;
        info.scrollTop = 0;
        done.focus({ preventScroll: true });
        D.track('project_open', { id: P[sel].id });
      }
      function closeInfo() {
        info.classList.remove('open'); st.infoOpen = false;
        var back2 = infoBtn && infoBtn.isConnected && infoBtn.offsetParent ? infoBtn : items[sel];
        back2.focus({ preventScroll: true });
      }
      function select(i, activate, focus) {
        i = D.clamp(i, 0, P.length - 1);
        items.forEach(function (li, j) { li.setAttribute('aria-selected', j === i ? 'true' : 'false'); li.tabIndex = j === i ? 0 : -1; });
        if (i !== sel) { sel = i; st.selId = P[i].id; main.classList.remove('swap'); void main.offsetWidth; main.classList.add('swap'); }
        renderPrev();
        stCode.textContent = P[i].code || '';
        if (focus) items[i].focus();
        if (activate && narrow()) { fm.setAttribute('data-view', 'prev'); st.view = 'prev'; main.scrollTop = 0; }
      }
      list.addEventListener('keydown', function (e) {
        var k = e.key, i = sel;
        if (k === 'ArrowDown') i++; else if (k === 'ArrowUp') i--; else if (k === 'Home') i = 0; else if (k === 'End') i = P.length - 1;
        else if (k === 'Enter' || k === ' ') { e.preventDefault(); if (narrow()) select(sel, true, false); else openInfo(); return; }
        else return;
        e.preventDefault();
        select(i, false, true);
      });
      back.addEventListener('click', function () { fm.setAttribute('data-view', 'list'); st.view = 'list'; items[sel].focus(); });
      done.addEventListener('click', closeInfo);
      renderPrev();
      if (st.infoOpen) { renderInfo(); info.classList.add('open'); }
      w.api = {
        escape: function () { if (st.infoOpen) { closeInfo(); return true; } return false; },
        focusEl: function () { return narrow() && fm.getAttribute('data-view') === 'prev' ? back : items[sel]; }
      };
      return fm;
    }
  };

  /* ---------- Experience (#log): calendar timeline ---------- */
  D.apps.log = {
    key: 'log', w: 660, h: 540,
    render: function () {
      var S = D.site(), log = D.arr(S.log), rvs = [];
      var head = h('div', { class: 'tml-h rv', text: t((S.titles || {}).log) || secLabel('log') });
      rvs.push(head);
      var track = h('ol', { class: 'tml-track' });
      log.forEach(function (e) {
        if (!e) return;
        var from = String(e.from || '');
        var mn = D.monthName(from);
        var cm = h('div', { class: 'cal-m' + (mn ? '' : ' nomonth'), text: mn });
        var dateLine = h('div', { class: 'tml-date' }, [h('span', { text: from ? D.logRange(e) : '' })]);
        if (!e.to && from) dateLine.appendChild(h('span', { class: 'tml-now' }, [h('i', { class: 'dot' }), h('span', { text: U('time.current') })]));
        var pts = D.tl(e.points);
        var card = [h('h3', { text: t(e.title) }), h('p', { text: t(e.org) })];
        if (pts.length) card.push(h('ul', { class: 'tml-pts' }, pts.map(function (x) { return h('li', { text: x }); })));
        card.push(dateLine);
        var it = h('li', { class: 'tml-it rv' }, [
          h('div', { class: 'cal', 'aria-hidden': 'true' }, [cm, h('div', { class: 'cal-y', text: from.slice(0, 4) })]),
          h('div', { class: 'tml-card' }, card)
        ]);
        rvs.push(it); track.appendChild(it);
      });
      var kids = [head];
      if (log.length) kids.push(track);
      [['courses', 'log.courses'], ['languages', 'log.languages']].forEach(function (x) {
        var items = D.arr(S[x[0]]).map(function (c) { return t(c); }).filter(Boolean);
        if (!items.length) return;
        var box = h('section', { class: 'tml-x rv' }, [
          h('h3', { class: 'tml-xh', text: D.C(x[1], x[1]) }),
          h('ul', { class: 'tml-chips' }, items.map(function (c) { return h('li', { text: c }); }))
        ]);
        rvs.push(box); kids.push(box);
      });
      if (!log.length && kids.length === 1) {
        var em = h('p', { class: 'empty rv', text: U('log.empty') });
        rvs.push(em); kids.push(em);
      }
      D.stag(rvs);
      return h('div', { class: 'pane tml', 'data-keep': 'tml' }, kids);
    }
  };
})();
