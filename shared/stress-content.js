/*
 * Local stress-test content for theme development. Classic script, no effect in production.
 *
 * Runs ONLY on localhost / 127.0.0.1 and ONLY when the query has stress=none|many|longtext.
 * Replaces window.SITE (already loaded) with a derived copy; the baked content file is never touched.
 *   none     zero projects, services, skills, log entries and courses; every section visible except projects and services
 *   many     40 projects, 40 services (mixed price modes, groups, quantity items, requires), 60 skills
 *   longtext extremely long titles and paragraphs in both languages (user interface strings are left alone)
 *
 * Script order: /shared/content.js, then /shared/stress-content.js, then /shared/shell.js.
 */
(function () {
  'use strict';

  var loc = window.location;
  if (!loc || (loc.hostname !== 'localhost' && loc.hostname !== '127.0.0.1')) return;
  var m = /[?&]stress=(none|many|longtext)(?:&|$)/.exec(String(loc.search || ''));
  if (!m || !window.SITE || typeof window.SITE !== 'object') return;
  var mode = m[1];

  var site;
  try { site = JSON.parse(JSON.stringify(window.SITE)); } catch (e) { return; }

  var SECTION_IDS = ['about', 'skills', 'projects', 'log', 'services', 'contact'];

  function P(en, ar) { return { en: en, ar: ar }; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function pick(list, i) { return list[i % list.length]; }

  // ---------- none ----------
  function makeNone() {
    site.projects = [];
    site.services = [];
    site.skills = [];
    site.log = [];
    site.courses = [];
    site.sections = SECTION_IDS.map(function (id) {
      return { id: id, visible: id !== 'projects' && id !== 'services' };
    });
  }

  // ---------- many ----------
  var ADJ_EN = ['Adaptive', 'Resilient', 'Federated', 'Audited', 'Streamlined', 'Distributed', 'Hardened', 'Modular'];
  var ADJ_AR = ['مرن', 'متين', 'موحد', 'مدقق', 'مبسط', 'موزع', 'محصن', 'متكامل'];
  var NOUN_EN = ['Ledger', 'Portal', 'Workflow', 'Registry', 'Dashboard', 'Gateway', 'Scheduler', 'Archive'];
  var NOUN_AR = ['دفتر', 'بوابة', 'سير عمل', 'سجل', 'لوحة', 'منصة', 'جدولة', 'أرشيف'];
  var SECTOR_EN = ['Public fund', 'Logistics', 'Health', 'Education', 'Retail'];
  var SECTOR_AR = ['صندوق عام', 'الخدمات اللوجستية', 'الصحة', 'التعليم', 'التجزئة'];

  function ensureDomains() {
    if (Array.isArray(site.domains) && site.domains.length) return;
    site.domains = [];
    for (var i = 0; i < 6; i++) {
      site.domains.push({ id: 'gen-d-' + pad(i + 1), label: P('Domain ' + (i + 1), 'مجال ' + (i + 1)), summary: P('Generated domain ' + (i + 1) + '.', 'مجال مولد ' + (i + 1) + '.') });
    }
  }

  function makeMany() {
    ensureDomains();
    var domainIds = site.domains.map(function (d) { return d.id; });

    var skills = [];
    for (var s = 0; s < 60; s++) {
      skills.push({ id: 'gen-sk-' + pad(s + 1), name: P('Skill ' + pad(s + 1) + ' ' + pick(NOUN_EN, s), 'مهارة ' + pad(s + 1) + ' ' + pick(NOUN_AR, s)), domain: pick(domainIds, s) });
    }
    site.skills = skills;

    var projects = [];
    for (var p = 0; p < 40; p++) {
      var stack = [];
      var n = 3 + (p % 4);
      for (var k = 0; k < n; k++) stack.push(skills[(p * 3 + k) % skills.length].id);
      var name = P(pick(ADJ_EN, p) + ' ' + pick(NOUN_EN, p + 3) + ' ' + pad(p + 1), pick(NOUN_AR, p + 3) + ' ' + pick(ADJ_AR, p) + ' ' + pad(p + 1));
      projects.push({
        id: 'gen-p-' + pad(p + 1),
        code: 'AA-GEN-' + pad(p + 1),
        years: pick(['2024 -', '2022 - 2023', '2021'], p),
        name: name,
        sector: P(pick(SECTOR_EN, p), pick(SECTOR_AR, p)),
        role: P(p % 2 ? 'Lead developer' : 'Contributor', p % 2 ? 'المطور الرئيسي' : 'مساهم'),
        summary: P('Generated project number ' + (p + 1) + ' that exists to fill the grid with realistic amounts of text.', 'مشروع مولد رقم ' + (p + 1) + ' وجد لملء الشبكة بكمية واقعية من النص.'),
        highlights: [
          { value: String(10 + p), label: P('records handled', 'سجلا تمت معالجته') },
          { value: String(1 + (p % 9)), label: P('modules shipped', 'وحدات منجزة') },
        ],
        stack: stack,
        detail: {
          context: P('Context for generated project ' + (p + 1) + '.', 'سياق المشروع المولد ' + (p + 1) + '.'),
          built: { en: ['Built part one of project ' + (p + 1), 'Built part two'], ar: ['بنيت الجزء الأول من المشروع ' + (p + 1), 'بنيت الجزء الثاني'] },
          engineering: { en: ['Engineering note for project ' + (p + 1)], ar: ['ملاحظة هندسية للمشروع ' + (p + 1)] },
        },
        visible: true,
      });
    }
    site.projects = projects;

    var MODES = ['range', 'fixed', 'from', 'ask'];
    var services = [];
    for (var i = 0; i < 40; i++) {
      var priceMode = MODES[i % 4];
      var base = 500 + (i % 10) * 250;
      var grouped = i < 12; // three exclusive groups of four tiers
      var quantity = !grouped && i % 4 === 0;
      var prev = services[i - 1];
      var svc = {
        id: 'gen-s-' + pad(i + 1),
        code: 'GEN-S-' + pad(i + 1),
        title: P(pick(ADJ_EN, i + 2) + ' ' + pick(NOUN_EN, i) + ' service ' + pad(i + 1), 'خدمة ' + pick(NOUN_AR, i) + ' ' + pick(ADJ_AR, i + 2) + ' ' + pad(i + 1)),
        text: P('Generated service ' + (i + 1) + ' with a short description of what is included.', 'خدمة مولدة ' + (i + 1) + ' مع وصف قصير لما تتضمنه.'),
        includes: [P('First inclusion ' + (i + 1), 'البند الأول ' + (i + 1)), P('Second inclusion', 'البند الثاني')],
        badge: i % 6 === 0 ? P('Popular', 'الأكثر طلبا') : null,
        price: priceMode === 'range' ? { mode: 'range', min: base, max: base + 500 }
          : priceMode === 'fixed' ? { mode: 'fixed', min: base, max: null }
          : priceMode === 'from' ? { mode: 'from', min: base, max: null }
          : { mode: 'ask', min: 0, max: null },
        unit: quantity ? P('per item', 'لكل عنصر') : null,
        qty: quantity ? { min: 0, max: 20, step: 1, default: 0 } : null,
        group: grouped ? 'gen-group-' + (Math.floor(i / 4) + 1) : null,
        requires: [],
        inPriceList: i % 11 !== 10,
        inEstimator: i % 9 !== 8,
        visible: true,
      };
      // requirement on the previous item only (never a cycle) and only when that item can be selected
      if (i % 7 === 3 && prev && prev.inEstimator) svc.requires = [prev.id];
      services.push(svc);
    }
    site.services = services;
  }

  // ---------- longtext ----------
  var EXCLUDED = { ui: 1, nav: 1, themeText: 1, themeTokens: 1, pricing: 1, themes: 1, privacy: 1, seo: 1, sections: 1, status: 1 };
  var FILL_EN = ' extraordinarily detailed and deliberately verbose copy that keeps going without any natural place to stop,';
  var FILL_AR = ' نص عربي طويل جدا ومتعمد لاختبار التفاف الأسطر وحدود العناصر دون أي مكان طبيعي للتوقف،';
  var WORD_EN = 'Supercalifragilisticexpialidocious_Unbreakable_Identifier_0123456789';
  var WORD_AR = 'استخدامهمالمتواصلالمتكررللمنظومةالمؤسسيةالمتكاملةالموحدة';

  function stretch(text, fill, word, target) {
    var s = String(text) + ' ' + word;
    while (s.length < target) s += fill;
    return s;
  }
  function isStrings(a) { return Array.isArray(a) && a.every(function (x) { return typeof x === 'string'; }); }
  function stretchPair(v) {
    var title = typeof v.en === 'string' && v.en.length < 70;
    var tEn = title ? 260 : 1500;
    var tAr = title ? 240 : 1400;
    var out = {};
    Object.keys(v).forEach(function (k) { out[k] = v[k]; });
    if (typeof v.en === 'string' && typeof v.ar === 'string') {
      out.en = stretch(v.en, FILL_EN, WORD_EN, tEn);
      out.ar = stretch(v.ar, FILL_AR, WORD_AR, tAr);
    } else {
      out.en = v.en.map(function (x) { return stretch(x, FILL_EN, WORD_EN, 700); });
      out.ar = v.ar.map(function (x) { return stretch(x, FILL_AR, WORD_AR, 650); });
    }
    return out;
  }
  function isPair(v) {
    return (typeof v.en === 'string' && typeof v.ar === 'string') || (isStrings(v.en) && isStrings(v.ar));
  }
  function walk(v) {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      if (isPair(v)) return stretchPair(v);
      var out = {};
      Object.keys(v).forEach(function (k) { out[k] = walk(v[k]); });
      return out;
    }
    return v;
  }
  function makeLongText() {
    Object.keys(site).forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(EXCLUDED, k)) site[k] = walk(site[k]);
    });
  }

  if (mode === 'none') makeNone();
  else if (mode === 'many') makeMany();
  else makeLongText();

  window.SITE = site;
})();
