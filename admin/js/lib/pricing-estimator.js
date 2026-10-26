// "Customer preview": a working estimator built with the same engine the site uses (shared/estimator.js), from the
// CURRENT working copy, rebuilt on every edit. What the customer picks is kept across rebuilds so editing a price
// does not reset the demo. All text reaches the page through textContent.
import { button, errorState, h, replaceChildren, skeleton, toggle } from '../ui.js';
import { loadEstimator } from './pricing-assets.js';
import { P, fill } from './pricing-text.js';

const LANGS = [
  ['en', 'English'],
  ['ar', 'العربية'],
];

/**
 * @param {object} ctx the view context (content, t, lang)
 * @returns {{el: HTMLElement, destroy(): void, rebuild(): void}}
 */
export function createCustomerPreview(ctx) {
  const { content } = ctx;
  const T = (key, vars) => fill(ctx.t(P[key]), vars);
  // text inside the stage follows the language being previewed, not the admin language
  const TL = (key, vars) => fill(P[key][lang], vars);
  let lang = ctx.lang === 'ar' ? 'ar' : 'en';
  let engine = null;
  let est = null;
  let doc = null;
  let timer = null;
  let dead = false;

  const stage = h('div', { class: 'cp__stage' });
  const langBtns = LANGS.map(([code, name]) =>
    h('button', { type: 'button', class: 'seg__btn', lang: code, 'aria-pressed': String(code === lang), onclick: () => {
      lang = code;
      langBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(LANGS[i][0] === lang)));
      if (est) est.setLang(lang);
      rebuild();
    } }, name),
  );
  const resetBtn = button(T('cpReset'), { kind: 'secondary', icon: 'refresh', onClick: () => {
    if (est) est.reset();
    render();
  } });
  const bar = h('div', { class: 'cp__bar' }, h('div', { class: 'seg', role: 'group', 'aria-label': T('cpLang') }, langBtns), resetBtn);
  const el = h('div', { class: 'cp' }, bar, stage);

  // ---- money, using the engine's own formatter so it reads exactly like the site
  const money = (min, max, mode) => engine.formatPrice(doc.pricing, min, max, mode, lang, doc.ui);
  const range = (a) => money(a.min, a.max === null ? null : a.max, a.max === null ? 'from' : 'range');
  const titleOf = (id) => {
    const s = doc.services.find((x) => x.id === id);
    return s ? s.title[lang] || s.title.en || id : id;
  };
  const sep = lang === 'ar' ? ' أو ' : ' or ';

  function control(item) {
    const fk = (role) => `${item.id}:${role}`;
    if (item.kind === 'quantity') {
      const n = item.qty;
      const dec = h('button', { type: 'button', class: 'cp-step__btn', dataset: { fk: fk('dec') }, 'aria-label': TL('cpDec', { name: item.title }), disabled: item.disabled || n === 0, onclick: () => {
        const next = n - item.step;
        est.set(item.id, next < item.qtyMin ? 0 : next);
        render();
      } }, '-');
      const inc = h('button', { type: 'button', class: 'cp-step__btn', dataset: { fk: fk('inc') }, 'aria-label': TL('cpInc', { name: item.title }), disabled: item.disabled || n >= item.qtyMax, onclick: () => {
        est.set(item.id, n === 0 ? Math.max(item.qtyMin, item.step) : n + item.step);
        render();
      } }, '+');
      return h('div', { class: 'cp-step', role: 'group', 'aria-label': item.title }, dec, h('output', { class: 'cp-step__n', 'aria-live': 'polite' }, String(n)), inc);
    }
    const sw = toggle({ checked: item.selected === true, disabled: item.disabled, ariaLabel: item.title, onChange: (on) => {
      est.set(item.id, on);
      render();
    } });
    sw.input.dataset.fk = fk('sw');
    return sw;
  }

  function itemCard(item) {
    const reqs = doc.services.find((s) => s.id === item.id)?.requires || [];
    const price = h('span', { class: 'cp-item__price' }, item.priceLabel, item.unit ? h('span', { class: 'muted' }, ` ${item.unit}`) : null);
    const head = h('div', { class: 'cp-item__head' }, h('span', { class: 'cp-item__title' }, item.title), price);
    const text = item.text ? h('p', { class: 'cp-item__text' }, item.text) : null;
    const needs = item.disabled && reqs.length ? h('p', { class: 'cp-item__needs' }, TL('cpNeeds', { names: reqs.map(titleOf).join(sep) })) : null;
    if (item.kind === 'choice') {
      return h('button', { type: 'button', class: ['cp-item', 'cp-item--choice', item.selected && 'is-on'], dataset: { fk: `${item.id}:choice` }, 'aria-pressed': String(item.selected === true), disabled: item.disabled, onclick: () => {
        est.set(item.id, !item.selected);
        render();
      } }, head, text, needs);
    }
    return h('div', { class: ['cp-item', item.qty > 0 && 'is-on', item.disabled && 'is-disabled'] }, h('div', { class: 'cp-item__main' }, head, text, needs), control(item));
  }

  function controls(items) {
    const out = [];
    const done = new Set();
    for (const item of items) {
      if (done.has(item.id)) continue;
      if (item.group) {
        const mates = items.filter((x) => x.group === item.group);
        mates.forEach((m) => done.add(m.id));
        out.push(h('fieldset', { class: 'cp-group' }, h('legend', { class: 'cp-group__legend' }, item.group, ' ', h('span', { class: 'muted' }, `(${TL('cpPickOne')})`)), mates.map(itemCard)));
      } else {
        done.add(item.id);
        out.push(itemCard(item));
      }
    }
    return out;
  }

  function row(label, value, cls) {
    return h('div', { class: ['cp-row', cls] }, h('span', { class: 'cp-row__label' }, label), h('span', { class: 'cp-row__value' }, value));
  }

  function result() {
    const r = est.result();
    const pricing = doc.pricing;
    const box = h('div', { class: 'cp-result', 'aria-live': 'polite' }, h('h4', { class: 'cp-result__title' }, TL('cpResult')));
    if (r.empty) {
      box.append(h('p', { class: 'muted' }, r.label));
      return box;
    }
    box.append(h('div', { class: 'cp-lines' }, r.lines.map((l) => row(l.qty > 1 ? `${l.title} x${l.qty}` : l.title, l.label, 'cp-row--line'))));
    if (r.discount || r.vat) box.append(row(TL('cpSubtotal'), range(r.subtotal), 'cp-row--sub'));
    if (r.discount) box.append(row(`${pricing.discount.label[lang] || pricing.discount.label.en} ${r.discount.percent}%`, `- ${range(r.discount.amount)}`, 'cp-row--adj'));
    if (r.vat) box.append(row(`${pricing.vat.label[lang] || pricing.vat.label.en} ${r.vat.percent}%`, `+ ${range(r.vat.amount)}`, 'cp-row--adj'));
    box.append(row(TL('cpTotal'), r.label, 'cp-row--total'));
    return box;
  }

  function render() {
    if (dead || !est) return;
    const focused = document.activeElement && el.contains(document.activeElement) ? document.activeElement.dataset.fk : null;
    const items = est.items();
    const p = doc.pricing;
    stage.setAttribute('lang', lang);
    stage.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    resetBtn.disabled = items.length === 0;
    if (items.length === 0) {
      replaceChildren(stage, h('p', { class: 'cp__empty', role: 'status' }, T('cpEmpty')));
      return;
    }
    const msg = est.message();
    const notes = [p.notes && (p.notes[lang] || p.notes.en), p.validity && (p.validity[lang] || p.validity.en)].filter(Boolean);
    replaceChildren(
      stage,
      h('h3', { class: 'cp__title' }, (p.estimatorTitle && (p.estimatorTitle[lang] || p.estimatorTitle.en)) || ''),
      h('div', { class: 'cp__body' }, h('div', { class: 'cp__controls' }, controls(items)), h('div', { class: 'cp__side' }, result(), est.result().empty ? null : h('div', { class: 'cp-msg' }, h('p', { class: 'cp-msg__label' }, TL('cpMessage')), h('pre', { class: 'cp-msg__text' }, msg)))),
      notes.length ? h('div', { class: 'cp__notes' }, notes.map((n) => h('p', { class: 'small muted' }, n))) : null,
    );
    if (focused) {
      const again = stage.querySelector(`[data-fk="${CSS.escape(focused)}"]`);
      if (again && !again.disabled) again.focus({ preventScroll: true });
    }
  }

  function rebuild() {
    if (dead || !engine) return;
    const res = content.validate();
    doc = res.content;
    const keep = est ? est.items().filter((i) => i.qty > 0).map((i) => [i.id, i.qty]) : [];
    est = engine.create({ services: doc.services, pricing: doc.pricing, lang, ui: doc.ui });
    // put the customer's picks back; an item that needs another one is set again until nothing more changes
    for (let pass = 0; pass <= keep.length; pass += 1) {
      let changed = false;
      for (const [id, qty] of keep) if (est.set(id, qty)) changed = true;
      if (!changed) break;
    }
    render();
  }

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 60);
  };
  const off = content.subscribe(schedule);

  function load() {
    replaceChildren(stage, skeleton({ lines: 4 }));
    loadEstimator().then(
      (e) => {
        if (dead) return;
        engine = e;
        rebuild();
      },
      (err) => {
        if (dead) return;
        replaceChildren(stage, errorState({ title: T('cpFailed'), message: err && err.message, onRetry: load }));
      },
    );
  }
  load();

  return {
    el,
    rebuild,
    destroy() {
      dead = true;
      clearTimeout(timer);
      off();
    },
  };
}

