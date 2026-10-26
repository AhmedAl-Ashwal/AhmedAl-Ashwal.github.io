// Global pricing settings: currency, VAT, discount, rounding, maximum quantity, estimator title and notes.
// Everything is bound to the working copy under `pricing.*`; problems appear next to the field they belong to.
import { bilingual, bindContent, boundNumber, boundSelect, boundToggle, card, field, h, select, textInput, toggle } from '../ui.js';
import { ROUNDINGS } from './pricing-model.js';
import { P, fill } from './pricing-text.js';

const todayIso = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);

/** @returns {HTMLElement} a card */
export function createGlobalPanel(ctx) {
  const { content } = ctx;
  const T = (key, vars) => fill(ctx.t(P[key]), vars);
  const firstError = (path) => (content.issues(path).errors[0] || {}).message || '';

  // A field whose control writes through `write` and is refreshed from `read`; schema errors at `path` show under it.
  function bound(label, control, path, read, { hint } = {}) {
    const f = field(label, control, { hint });
    bindContent(content, f, () => {
      control.setValue(read(content.get(path)));
      f.setError(firstError(path));
    });
    return f;
  }

  // ---- currency
  const codeInput = textInput({ value: content.get('pricing.currency.code') || '', maxLength: 3, autocomplete: 'off', onInput: (v) => content.set('pricing.currency.code', v.toUpperCase()) });
  codeInput.classList.add('input--mono');
  const code = bound(T('gCode'), codeInput, 'pricing.currency.code', (v) => v || '', { hint: T('gCodeHint') });
  const symbol = bilingual(content, 'pricing.currency.symbol', { label: T('gSymbol') });
  const position = boundSelect(content, 'pricing.currency.position', {
    label: T('gPosition'),
    options: [
      { value: 'after', label: T('gAfter') },
      { value: 'before', label: T('gBefore') },
    ],
  });
  const decimals = boundNumber(content, 'pricing.currency.decimals', { label: T('gDecimals'), min: 0, max: 3, step: 1, integer: true });

  // ---- VAT
  const vatOn = boundToggle(content, 'pricing.vat.enabled', { label: T('gVatOn') });
  const vatPct = boundNumber(content, 'pricing.vat.percent', { label: T('gVatPct'), min: 0, max: 100, step: 1, unit: '%' });
  const vatLabel = bilingual(content, 'pricing.vat.label', { label: T('gVatLabel') });

  // ---- discount
  const discOn = boundToggle(content, 'pricing.discount.enabled', { label: T('gDiscOn') });
  const discPct = boundNumber(content, 'pricing.discount.percent', { label: T('gDiscPct'), min: 0, max: 100, step: 1, unit: '%' });
  const discLabel = bilingual(content, 'pricing.discount.label', { label: T('gDiscLabel') });
  const untilSwitch = toggle({ checked: Boolean(content.get('pricing.discount.until')), label: T('gDiscUntilOn'), onChange: (on) => content.set('pricing.discount.until', on ? content.get('pricing.discount.until') || todayIso(30) : null) });
  const dateInput = h('input', { type: 'date', class: 'input', min: '2000-01-01', max: '2099-12-31', onchange: () => content.set('pricing.discount.until', dateInput.value || null) });
  const untilField = field(T('gDiscUntil'), dateInput);
  const untilNote = h('p', { class: 'field__hint', 'aria-live': 'polite' });
  const untilBox = h('div', { class: 'pr-until' }, untilSwitch, untilField, untilNote);
  bindContent(content, untilBox, () => {
    const until = content.get('pricing.discount.until');
    untilSwitch.setValue(Boolean(until));
    untilField.hidden = !until;
    if (until && dateInput.value !== until) dateInput.value = until;
    const err = firstError('pricing.discount.until');
    untilField.setError(err);
    const enabled = Boolean(content.get('pricing.discount.enabled'));
    const ended = Boolean(until) && until < todayIso();
    untilNote.hidden = !(until && enabled);
    untilNote.textContent = until && enabled ? T(ended ? 'gDiscEnded' : 'gDiscActive') : '';
    untilNote.classList.toggle('is-warn', ended);
  });

  // ---- estimator
  const rounding = select({ options: ROUNDINGS.map((n) => ({ value: String(n), label: String(n) })), value: String(content.get('pricing.rounding') ?? 1), onChange: (v) => content.set('pricing.rounding', Number(v)) });
  const roundingField = bound(T('gRounding'), rounding, 'pricing.rounding', (v) => String(v ?? 1), { hint: T('gRoundingHint') });
  const maxQty = boundNumber(content, 'pricing.maxQty', { label: T('gMaxQty'), hint: T('gMaxQtyHint'), min: 1, max: 1000, step: 1, integer: true });
  const estTitle = bilingual(content, 'pricing.estimatorTitle', { label: T('gEstTitle') });
  const notes = bilingual(content, 'pricing.notes', { label: T('gNotes'), multiline: true, rows: 3, required: false });
  const validity = bilingual(content, 'pricing.validity', { label: T('gValidity'), multiline: true, rows: 3, required: false });

  const section = (title, ...kids) => h('section', { class: 'pr-sub' }, h('h3', { class: 'pr-sub__title' }, title), h('div', { class: 'pr-sub__body' }, kids));
  return card(
    { title: T('gTitle'), description: T('gDesc'), className: 'pr-global' },
    section(T('gCurrency'), h('div', { class: 'pr-grid' }, code, position, decimals), symbol),
    section(T('gTax'), h('div', { class: 'pr-grid' }, vatOn, vatPct), vatLabel, h('hr', { class: 'pr-rule' }), h('div', { class: 'pr-grid' }, discOn, discPct), discLabel, untilBox, h('p', { class: 'field__hint' }, T('gOrder'))),
    section(T('gEstimator'), h('div', { class: 'pr-grid' }, roundingField, maxQty), estTitle),
    section(T('gTexts'), notes, validity),
  );
}
