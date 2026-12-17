/*
 * Headless price estimator. Pure arithmetic over the content document, no DOM and no window access.
 * Classic script: it runs through <script> in a browser and through node:vm or a globalThis side effect in Node.
 *
 *   const est = EstimatorEngine.create({ services, pricing, lang, ui, now });
 *   est.items()   -> options to render (inEstimator && visible), localised
 *   est.set(id, value), est.reset(), est.setLang(lang), est.on(fn)
 *   est.result()  -> { lines, subtotal, discount, vat, total, label, empty }
 *   est.message() -> localised plain-text summary
 *   EstimatorEngine.formatPrice(pricing, min, max, mode, lang, ui?) -> string
 *
 * items() fields: id, title, text, kind ('choice' | 'quantity' | 'toggle'), group, unit, qty (current quantity, 0 when
 * off, 1 for a selected toggle or choice), qtyMin, qtyMax, step (null unless kind is 'quantity'), selected (integer
 * for quantity items, boolean otherwise), disabled (requires unmet), priceLabel (unit price, without the unit text).
 * A quantity of 0 always means "off"; any positive value is clamped to qty.min..min(qty.max, pricing.maxQty).
 * The list is derived from the passed objects on every call, so editing services in place is picked up.
 * A `requires` id that is not selectable (hidden, not in the estimator, or unknown) is ignored; when none of an item's
 * listed ids is selectable, the item has no requirement and is never disabled for that reason.
 * The discount end date is compared as a UTC calendar day and stays valid through that whole day.
 */
(function (g) {
  'use strict';

  const DEFAULT_MAX_QTY = 20;
  const MODES = ['range', 'fixed', 'from', 'ask'];

  // Used when the content document has no ui string for the key.
  const FALLBACK = {
    'est.from': { en: 'From', ar: 'تبدأ من' },
    'est.ask': { en: 'Contact for price', ar: 'تواصل لمعرفة السعر' },
    'est.free': { en: 'Free', ar: 'مجاناً' },
    'est.empty': { en: 'Pick at least one item to see an estimate.', ar: 'اختر بنداً واحداً على الأقل لترى التقدير.' },
    'msg.hello': { en: 'Hello,', ar: 'مرحباً،' },
    'msg.intro': { en: 'I would like a quote for:', ar: 'أرغب في عرض سعر لما يلي:' },
    'msg.total': { en: 'Estimated total', ar: 'الإجمالي التقديري' },
  };

  const isObj = (v) => v !== null && typeof v === 'object';
  const normLang = (l) => (l === 'ar' ? 'ar' : 'en');
  const isStr = (v) => typeof v === 'string' && v !== '';

  // {en, ar} pair (or plain string) -> string in the requested language, falling back to the other one.
  function local(v, lang) {
    if (typeof v === 'string') return v;
    if (!isObj(v)) return '';
    if (isStr(v[lang])) return v[lang];
    if (isStr(v.en)) return v.en;
    return isStr(v.ar) ? v.ar : '';
  }

  function phrase(ui, key, lang) {
    const s = local(ui ? ui[key] : null, lang);
    return s || local(FALLBACK[key], lang);
  }

  // Finite number from anything, else the default.
  function num(v, d) {
    if (typeof v !== 'number' && typeof v !== 'string') return d;
    if (v === '') return d;
    const n = Number(v);
    return Number.isFinite(n) ? n : d;
  }

  // Remove binary floating point noise (2550.0000000000005 -> 2550) before rounding decisions.
  const clean = (n) => Math.round(n * 1e6) / 1e6;
  const roundUp = (n, step) => {
    const s = step > 0 ? step : 1;
    return Math.ceil(clean(clean(n) / s)) * s;
  };
  const clampPct = (v) => Math.min(100, Math.max(0, num(v, 0)));

  const formatters = {};
  function digits(decimals) {
    if (!formatters[decimals]) {
      formatters[decimals] = new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    }
    return formatters[decimals];
  }

  function formatPrice(pricing, min, max, mode, lang, ui) {
    const L = normLang(lang);
    const cur = isObj(pricing) && isObj(pricing.currency) ? pricing.currency : {};
    const decimals = Math.min(6, Math.max(0, Math.floor(num(cur.decimals, 0))));
    const lo = Math.max(0, num(min, 0));
    const hasMax = typeof max === 'number' && Number.isFinite(max);
    const hi = hasMax ? Math.max(lo, max) : null;
    let m = MODES.indexOf(mode) >= 0 ? mode : null;
    if (m === null) m = hi === null ? 'from' : 'range';
    if (m === 'ask') return phrase(ui, 'est.ask', L);
    if (m === 'fixed' && lo === 0) return phrase(ui, 'est.free', L); // a free item; a zero total is passed as 'range'

    const sym = local(cur.symbol, L) || (isStr(cur.code) ? cur.code : '');
    const fmt = (n) => digits(decimals).format(n);
    const wrap = (body) => {
      if (!sym) return body;
      return cur.position === 'before' ? sym + ' ' + body : body + ' ' + sym;
    };
    if (m === 'from') return phrase(ui, 'est.from', L) + ' ' + wrap(fmt(lo));
    if (m === 'fixed' || hi === null || hi === lo) return wrap(fmt(lo));
    return wrap(fmt(lo) + ' - ' + fmt(hi));
  }

  // Normalised unit price of one service: { mode, min, max (null when open), open }.
  function priceOf(s) {
    const p = isObj(s.price) ? s.price : {};
    const mode = MODES.indexOf(p.mode) >= 0 ? p.mode : 'range';
    const min = Math.max(0, num(p.min, 0));
    const hasMax = typeof p.max === 'number' && Number.isFinite(p.max);
    const max = hasMax ? Math.max(min, p.max) : null;
    if (mode === 'ask') return { mode, min: 0, max: 0, open: false };
    if (mode === 'from') return { mode, min, max: null, open: true };
    if (mode === 'fixed') return { mode, min, max: min, open: false };
    return { mode, min, max: max === null ? min : max, open: false };
  }

  function create(options) {
    const opts = isObj(options) ? options : {};
    let lang = normLang(opts.lang);
    const state = Object.create(null); // id -> integer, 0 means off
    const listeners = [];

    const pricing = () => (isObj(opts.pricing) ? opts.pricing : {});
    const ui = () => (isObj(opts.ui) ? opts.ui : null);

    function maxQty() {
      const n = Math.floor(num(pricing().maxQty, DEFAULT_MAX_QTY));
      return n > 0 ? n : DEFAULT_MAX_QTY;
    }

    function nowMs() {
      let n = typeof opts.now === 'function' ? opts.now() : opts.now;
      if (Object.prototype.toString.call(n) === '[object Date]') n = n.getTime();
      return typeof n === 'number' && Number.isFinite(n) ? n : Date.now();
    }

    // Estimator options derived from the current content: first entry wins for a repeated id.
    function view() {
      const cap = maxQty();
      const list = [];
      const byId = Object.create(null);
      (Array.isArray(opts.services) ? opts.services : []).forEach((s) => {
        if (!isObj(s) || !isStr(s.id) || byId[s.id] || !s.inEstimator || s.visible === false) return;
        const group = isStr(s.group) ? s.group : null;
        const kind = group ? 'choice' : isObj(s.qty) ? 'quantity' : 'toggle';
        let q = null;
        if (kind === 'quantity') {
          const max = Math.max(0, Math.min(cap, Math.floor(num(s.qty.max, cap))));
          q = {
            max,
            min: Math.min(max, Math.max(0, Math.floor(num(s.qty.min, 0)))),
            step: Math.max(1, Math.floor(num(s.qty.step, 1))),
            def: Math.max(0, Math.floor(num(s.qty.default, 0))),
          };
        }
        const requires = Array.isArray(s.requires) ? s.requires.filter(isStr) : [];
        const entry = { id: s.id, svc: s, kind, group, q, requires };
        list.push(entry);
        byId[s.id] = entry;
      });
      // A requirement on an item that is hidden, left out of the estimator or missing can never be met by the
      // visitor, so it is dropped; an item whose listed ids are all unselectable has no requirement left.
      list.forEach((e) => {
        e.requires = e.requires.filter((r) => byId[r]);
      });
      return { list, byId };
    }

    const count = (v, id) => (v.byId[id] && state[id] > 0 ? state[id] : 0);
    const unmet = (v, e) => e.requires.length > 0 && !e.requires.some((r) => count(v, r) > 0);

    // Clears every selected item whose requirements are no longer met. Bounded: a pass that changes
    // something clears at least one item, so list.length + 1 passes always reach a fixed point.
    function cascade(v) {
      for (let pass = 0; pass <= v.list.length; pass += 1) {
        let changed = false;
        v.list.forEach((e) => {
          if (state[e.id] > 0 && unmet(v, e)) {
            state[e.id] = 0;
            changed = true;
          }
        });
        if (!changed) return;
      }
    }

    function toCount(e, value) {
      if (e.kind !== 'quantity') {
        const on = value === true || value === 'true' || value === '1' || (typeof value === 'number' && value > 0);
        return on ? 1 : 0;
      }
      let raw = value;
      if (raw === true) raw = e.q.def > 0 ? e.q.def : Math.max(e.q.min, 1);
      if (typeof raw !== 'number' && typeof raw !== 'string') return 0;
      const n = Math.floor(Number(raw));
      if (!(n > 0)) return 0; // NaN, negative, zero and empty all mean off
      return Math.min(Math.max(n, e.q.min, 1), e.q.max);
    }

    const signature = (v) => v.list.map((e) => state[e.id] || 0).join(',');

    function notify() {
      listeners.slice().forEach((fn) => {
        try {
          fn();
        } catch (err) {
          // a failing listener must not break the others
        }
      });
    }

    function discountPercent(now) {
      const d = pricing().discount;
      if (!isObj(d) || !d.enabled) return 0;
      const pct = clampPct(d.percent);
      if (pct <= 0) return 0;
      if (d.until !== null && d.until !== undefined && d.until !== '') {
        const until = String(d.until);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) return 0;
        const at = new Date(now);
        const today = (Number.isNaN(at.getTime()) ? new Date() : at).toISOString().slice(0, 10);
        if (until < today) return 0;
      }
      return pct;
    }

    function vatPercent() {
      const t = pricing().vat;
      return isObj(t) && t.enabled ? clampPct(t.percent) : 0;
    }

    const hasPriced = (lines) => lines.some((l) => l.mode !== 'ask');

    function totalText(r) {
      if (hasPriced(r.lines)) return formatPrice(pricing(), r.total.min, r.total.open ? null : r.total.max, r.total.open ? 'from' : 'range', lang, ui());
      if (r.lines.length > 0) return phrase(ui(), 'est.ask', lang);
      return formatPrice(pricing(), 0, 0, 'range', lang, ui()); // 'range': an empty estimate reads 0, not "Free"
    }

    function result() {
      const v = view();
      cascade(v);
      const pr = pricing();
      const lines = [];
      v.list.forEach((e) => {
        const q = state[e.id] || 0;
        if (q <= 0) return;
        const p = priceOf(e.svc);
        const min = p.min * q;
        const max = p.max === null ? null : p.max * q;
        lines.push({
          id: e.id,
          title: local(e.svc.title, lang),
          qty: q,
          min,
          max,
          open: p.open,
          label: formatPrice(pr, min, max, p.mode, lang, ui()),
          mode: p.mode,
        });
      });

      const open = lines.some((l) => l.open);
      const subtotal = {
        min: lines.reduce((sum, l) => sum + l.min, 0),
        max: open ? null : lines.reduce((sum, l) => sum + l.max, 0),
        open,
      };

      let min = subtotal.min;
      let max = subtotal.max;
      let discount = null;
      let vat = null;
      if (hasPriced(lines)) {
        const dp = discountPercent(nowMs());
        if (dp > 0) {
          discount = {
            percent: dp,
            amount: { min: clean((min * dp) / 100), max: open ? null : clean((max * dp) / 100) },
          };
          min = clean(min - discount.amount.min);
          max = open ? null : clean(max - discount.amount.max);
        }
        const vp = vatPercent();
        if (vp > 0) {
          vat = {
            percent: vp,
            amount: { min: clean((min * vp) / 100), max: open ? null : clean((max * vp) / 100) },
          };
          min = clean(min + vat.amount.min);
          max = open ? null : clean(max + vat.amount.max);
        }
      }
      const step = num(pr.rounding, 1);
      const total = {
        min: roundUp(min, step),
        max: open ? null : roundUp(max, step),
        open,
      };

      const out = { lines, subtotal, discount, vat, total, label: '', empty: lines.length === 0 };
      out.label = out.empty ? phrase(ui(), 'est.empty', lang) : totalText(out);
      return out;
    }

    const api = {
      items() {
        const v = view();
        cascade(v);
        return v.list.map((e) => {
          const n = state[e.id] || 0;
          const p = priceOf(e.svc);
          const isQty = e.kind === 'quantity';
          return {
            id: e.id,
            title: local(e.svc.title, lang),
            text: local(e.svc.text, lang),
            kind: e.kind,
            group: e.group,
            unit: local(e.svc.unit, lang) || null,
            qty: n,
            qtyMin: isQty ? e.q.min : null,
            qtyMax: isQty ? e.q.max : null,
            step: isQty ? e.q.step : null,
            selected: isQty ? n : n > 0,
            disabled: unmet(v, e),
            priceLabel: formatPrice(pricing(), p.min, p.max, p.mode, lang, ui()),
          };
        });
      },

      // Returns true when the selection changed. A disabled item cannot be switched on.
      set(id, value) {
        const v = view();
        cascade(v);
        const e = v.byId[id];
        if (!e) return false;
        const before = signature(v);
        const n = toCount(e, value);
        if (n > 0 && unmet(v, e)) return false;
        if (n > 0 && e.kind === 'choice') {
          v.list.forEach((m) => {
            if (m !== e && m.group === e.group) state[m.id] = 0;
          });
        }
        state[e.id] = n;
        cascade(v);
        const changed = signature(v) !== before;
        if (changed) notify();
        return changed;
      },

      reset() {
        const v = view();
        const before = signature(v);
        Object.keys(state).forEach((k) => {
          state[k] = 0;
        });
        if (signature(v) !== before) notify();
      },

      result,

      message() {
        const r = result();
        const rows = r.lines.map((l) => '- ' + l.title + (l.qty > 1 ? ' x' + l.qty : '') + ': ' + l.label);
        return [
          phrase(ui(), 'msg.hello', lang),
          '',
          phrase(ui(), 'msg.intro', lang),
          ...rows,
          '',
          phrase(ui(), 'msg.total', lang) + ': ' + totalText(r),
        ].join('\n');
      },

      on(fn) {
        if (typeof fn !== 'function') return function () {};
        listeners.push(fn);
        return function () {
          const i = listeners.indexOf(fn);
          if (i >= 0) listeners.splice(i, 1);
        };
      },

      setLang(next) {
        const l = normLang(next);
        if (l === lang) return;
        lang = l;
        notify();
      },
    };
    return api;
  }

  g.EstimatorEngine = { create: create, formatPrice: formatPrice };
})(typeof globalThis !== 'undefined' ? globalThis : this);
