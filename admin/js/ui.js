// Admin UI kit. Plain DOM builders: data only ever reaches the page through textContent and attributes.
// Every control returned here has setValue(v) so a view can keep it in step with the working copy.
// Views import what they need: import { h, field, bilingual, listEditor } from '../ui.js';
import { icon, keystone } from './icons.js';

export { icon, keystone };

// ---------------------------------------------------------------------------------------------- core

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'rect', 'circle', 'line', 'polyline', 'polygon', 'g', 'ellipse']);
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'indeterminate', 'readOnly', 'htmlFor', 'hidden', 'multiple']);
let counter = 0;

/** A page-unique id for wiring label/for and aria-describedby. */
export const uid = (prefix = 'u') => `${prefix}${++counter}`;

let translate = (key) => key;
/** main.js calls this once so the kit's own labels (Move up, Remove, ...) follow the interface language. */
export function configureUi({ tr }) {
  translate = tr;
}
const T = (key, vars) => translate(key, vars);

const isNode = (v) => typeof Node !== 'undefined' && v instanceof Node;

function appendKid(parent, kid) {
  if (kid === null || kid === undefined || kid === false || kid === true) return;
  if (Array.isArray(kid)) {
    for (const k of kid) appendKid(parent, k);
    return;
  }
  parent.append(isNode(kid) ? kid : document.createTextNode(String(kid)));
}

function applyAttrs(el, attrs, isSvg) {
  const entries = Object.entries(attrs);
  entries.sort((a, b) => (a[0] === 'type' ? -1 : b[0] === 'type' ? 1 : 0)); // type before value on inputs
  for (const [name, v] of entries) {
    if (v === null || v === undefined) continue;
    if (name === 'class' || name === 'className') {
      const cls = Array.isArray(v) ? v.filter(Boolean).join(' ') : String(v);
      if (cls) el.setAttribute('class', cls);
    } else if (name === 'style') {
      if (typeof v === 'string') el.style.cssText = v;
      else for (const [k, val] of Object.entries(v)) (k.startsWith('--') ? el.style.setProperty(k, String(val)) : (el.style[k] = val));
    } else if (name === 'dataset') {
      Object.assign(el.dataset, v);
    } else if (name.length > 2 && name.startsWith('on') && typeof v === 'function') {
      el.addEventListener(name.slice(2).toLowerCase(), v);
    } else if (!isSvg && (PROPS.has(name) || name === 'for')) {
      el[name === 'for' ? 'htmlFor' : name] = v;
    } else if (v === false) {
      continue;
    } else {
      el.setAttribute(name, v === true ? '' : String(v));
    }
  }
}

/**
 * Create an element. h('button', { class: 'btn', onclick: fn, 'aria-label': 'x' }, 'Text', child, [more])
 * attrs: class/className (string or array), style (object or string), dataset, on<event> functions, value/checked/disabled
 * as properties, anything else as attributes (false/null/undefined skip). Children: strings, numbers, Nodes, arrays.
 * @returns {HTMLElement}
 */
export function h(tag, attrs, ...kids) {
  const plain = attrs && typeof attrs === 'object' && !Array.isArray(attrs) && !isNode(attrs);
  if (!plain) kids.unshift(attrs);
  const isSvg = SVG_TAGS.has(tag);
  const el = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  if (plain) applyAttrs(el, attrs, isSvg);
  for (const kid of kids) appendKid(el, kid);
  return el;
}

/** Remove all children of a node and put new ones in. */
export function replaceChildren(node, ...kids) {
  node.replaceChildren();
  for (const k of kids) appendKid(node, k);
  return node;
}

/** Return a new array with the item at `from` moved so that it ends up at index `to`. */
export function arrayMove(list, from, to) {
  const out = list.slice();
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
}

const controlOf = (el) => {
  if (!el) return null;
  if (el.control) return el.control;
  if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName)) return el;
  return el.querySelector ? el.querySelector('input,select,textarea,button') : null;
};

/**
 * Keep a widget in step with the working copy. fn runs now and after every change; the subscription
 * ends by itself once the widget has been attached and later removed from the page.
 */
export function bindContent(content, el, fn) {
  let attached = false;
  const off = content.subscribe((ev) => {
    if (el.isConnected) attached = true;
    else if (attached) {
      off();
      return;
    }
    fn(ev);
  });
  fn({ kind: 'init' });
  return off;
}

const withSetValue = (el, setter) => {
  el.setValue = setter;
  return el;
};

// ---------------------------------------------------------------------------------------------- buttons, badges, states

/**
 * @param {string|Node|null} label
 * @param {{kind?: 'primary'|'secondary'|'danger'|'ghost', icon?: string, iconOnly?: boolean, onClick?: (ev: MouseEvent) => void, disabled?: boolean, title?: string, type?: string, ariaLabel?: string, pressed?: boolean, className?: string}} [opts]
 */
export function button(label, { kind = 'secondary', icon: iconName, iconOnly = false, onClick, disabled = false, title, type = 'button', ariaLabel, pressed, className } = {}) {
  const text = typeof label === 'string' ? label : '';
  const el = h(
    'button',
    {
      type,
      class: ['btn', `btn--${kind}`, iconOnly && 'btn--icon', className],
      disabled,
      title: title || (iconOnly ? text : undefined),
      'aria-label': ariaLabel || (iconOnly ? text : undefined),
      'aria-pressed': pressed === undefined ? undefined : String(Boolean(pressed)),
    },
    iconName ? icon(iconName) : null,
    iconOnly ? null : h('span', { class: 'btn__text' }, label),
  );
  if (onClick) el.addEventListener('click', onClick);
  return el;
}

/** @param {string} text @param {'neutral'|'ok'|'warn'|'danger'|'accent'} [kind] */
export function badge(text, kind = 'neutral') {
  return h('span', { class: `badge badge--${kind}` }, text);
}

/** @param {{title: string, text?: string, action?: {label: string, onClick: () => void}, icon?: string}} o */
export function emptyState({ title, text, action, icon: iconName = 'info' }) {
  return h(
    'div',
    { class: 'state state--empty' },
    h('span', { class: 'state__icon' }, icon(iconName, { size: 22 })),
    h('p', { class: 'state__title' }, title),
    text ? h('p', { class: 'state__text' }, text) : null,
    action ? button(action.label, { kind: 'primary', onClick: action.onClick }) : null,
  );
}

/** Placeholder with the final shape while data loads. @param {{lines?: number, block?: boolean, height?: number}} [o] */
export function skeleton({ lines = 3, block = false, height = 96 } = {}) {
  const el = h('div', { class: 'skeleton', role: 'status', 'aria-busy': 'true', 'aria-label': T('ui.loading') });
  if (block) el.append(h('span', { class: 'skeleton__block', style: { height: `${height}px` } }));
  else for (let i = 0; i < lines; i++) el.append(h('span', { class: 'skeleton__line', style: { width: i === lines - 1 ? '60%' : '100%' } }));
  return el;
}

/** @param {{title?: string, message?: string, onRetry?: () => void, retryLabel?: string}} o */
export function errorState({ title, message, onRetry, retryLabel }) {
  return h(
    'div',
    { class: 'state state--error', role: 'alert' },
    h('span', { class: 'state__icon' }, icon('alert', { size: 22 })),
    h('p', { class: 'state__title' }, title || T('ui.error')),
    message ? h('p', { class: 'state__text' }, message) : null,
    onRetry ? button(retryLabel || T('ui.retry'), { icon: 'refresh', onClick: onRetry }) : null,
  );
}

/** @param {{title?: string|Node, description?: string, actions?: Node|Node[]}} o @param {...any} kids */
export function card({ title, description, actions, className } = {}, ...kids) {
  const hasHead = title || actions;
  return h(
    'section',
    { class: ['card', className] },
    hasHead ? h('header', { class: 'card__head' }, h('div', null, title ? h('h2', { class: 'card__title' }, title) : null, description ? h('p', { class: 'card__desc' }, description) : null), actions ? h('div', { class: 'card__actions' }, actions) : null) : null,
    h('div', { class: 'card__body' }, kids),
  );
}

/** Page heading used at the top of every view. */
export function pageHeader({ title, description, actions }) {
  return h('header', { class: 'page-head' }, h('div', { class: 'page-head__text' }, h('h1', { class: 'page-head__title', tabindex: '-1' }, title), description ? h('p', { class: 'page-head__desc' }, description) : null), actions ? h('div', { class: 'page-head__actions' }, actions) : null);
}

/** A key number. @param {{label: string, value: string|number, hint?: string, kind?: 'neutral'|'ok'|'warn'|'danger', onClick?: () => void}} o */
export function stat({ label, value, hint, kind = 'neutral', onClick }) {
  const body = [h('span', { class: 'stat__label' }, label), h('span', { class: 'stat__value' }, value), hint ? h('span', { class: 'stat__hint' }, hint) : null];
  return onClick ? h('button', { type: 'button', class: ['stat', `stat--${kind}`, 'stat--link'], onclick: onClick }, body) : h('div', { class: ['stat', `stat--${kind}`] }, body);
}

// ---------------------------------------------------------------------------------------------- fields

function wireField(root, controlEl, label, { hint, error, lang, id, required }) {
  const ctl = controlOf(controlEl);
  const controlId = (ctl && (ctl.id || (ctl.id = id || uid('f')))) || undefined;
  if (lang && ctl) {
    ctl.setAttribute('lang', lang);
    ctl.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
  }
  const labelEl = h('label', { class: 'field__label', for: controlId }, label, required ? h('span', { class: 'field__req', 'aria-hidden': 'true' }, ' *') : null);
  const hintEl = h('p', { class: 'field__hint', id: `${controlId || uid('f')}-hint`, hidden: !hint }, hint || '');
  const errEl = h('p', { class: 'field__error', id: `${controlId || uid('f')}-err`, 'aria-live': 'polite', hidden: !error }, error || '');
  const describe = () => {
    if (!ctl) return;
    const ids = [!hintEl.hidden && hintEl.id, !errEl.hidden && errEl.id].filter(Boolean).join(' ');
    if (ids) ctl.setAttribute('aria-describedby', ids);
    else ctl.removeAttribute('aria-describedby');
    if (errEl.hidden) ctl.removeAttribute('aria-invalid');
    else ctl.setAttribute('aria-invalid', 'true');
  };
  root.setError = (msg) => {
    errEl.textContent = msg || '';
    errEl.hidden = !msg;
    root.classList.toggle('field--invalid', Boolean(msg));
    describe();
  };
  root.setHint = (msg) => {
    hintEl.textContent = msg || '';
    hintEl.hidden = !msg;
    describe();
  };
  root.control = ctl;
  root.append(labelEl, controlEl, hintEl, errEl);
  describe();
  return root;
}

/**
 * Label + control + hint + error. The control can be any element from this kit (or a plain input).
 * The result has setError(msg), setHint(msg) and .control.
 * @param {string|Node} label
 * @param {HTMLElement} input
 * @param {{hint?: string, error?: string, lang?: 'en'|'ar', id?: string, required?: boolean}} [opts]
 */
export function field(label, input, opts = {}) {
  return wireField(h('div', { class: 'field' }), input, label, opts);
}

/**
 * Single-line or multi-line text control.
 * @param {{value?: string, onInput?: (value: string, ev: Event) => void, onChange?: (value: string, ev: Event) => void, placeholder?: string, type?: string, lang?: 'en'|'ar', id?: string, ariaLabel?: string, multiline?: boolean, rows?: number, disabled?: boolean, inputmode?: string, autocomplete?: string, name?: string, maxLength?: number}} [o]
 */
export function textInput({ value = '', onInput, onChange, placeholder, type = 'text', lang, id, ariaLabel, multiline = false, rows = 3, disabled = false, inputmode, autocomplete, name, maxLength } = {}) {
  const el = h(multiline ? 'textarea' : 'input', {
    class: multiline ? 'input input--area' : 'input',
    type: multiline ? undefined : type,
    id,
    name,
    rows: multiline ? rows : undefined,
    placeholder,
    disabled,
    inputmode,
    autocomplete,
    maxlength: maxLength,
    'aria-label': ariaLabel,
    lang,
    dir: lang ? (lang === 'ar' ? 'rtl' : 'ltr') : undefined,
    spellcheck: lang === 'ar' ? 'false' : undefined,
  });
  el.value = value ?? '';
  if (onInput) el.addEventListener('input', (ev) => onInput(el.value, ev));
  if (onChange) el.addEventListener('change', (ev) => onChange(el.value, ev));
  return withSetValue(el, (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    if (el.value !== s) el.value = s;
  });
}

/**
 * @param {{checked?: boolean, onChange?: (checked: boolean) => void, label?: string|Node, disabled?: boolean, ariaLabel?: string, id?: string}} [o]
 */
export function toggle({ checked = false, onChange, label, disabled = false, ariaLabel, id } = {}) {
  const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch__input', checked, disabled, id, 'aria-label': ariaLabel });
  const el = h('label', { class: ['switch', disabled && 'is-disabled'] }, input, h('span', { class: 'switch__track', 'aria-hidden': 'true' }, h('span', { class: 'switch__thumb' })), label ? h('span', { class: 'switch__text' }, label) : null);
  if (onChange) input.addEventListener('change', () => onChange(input.checked));
  el.input = input; // el.control (HTMLLabelElement) already resolves to this input
  return withSetValue(el, (v) => {
    input.checked = Boolean(v);
  });
}

/**
 * @param {{options: Array<string|{value: string, label: string, disabled?: boolean}>, value?: string, onChange?: (value: string) => void, id?: string, ariaLabel?: string, disabled?: boolean}} o
 */
export function select({ options = [], value = '', onChange, id, ariaLabel, disabled = false } = {}) {
  const sel = h('select', { class: 'input input--select', id, disabled, 'aria-label': ariaLabel });
  for (const opt of options) {
    const o = typeof opt === 'string' ? { value: opt, label: opt } : opt;
    sel.append(h('option', { value: o.value, disabled: o.disabled }, o.label));
  }
  sel.value = value ?? '';
  const el = h('span', { class: 'select' }, sel, icon('down', { size: 16 }));
  if (onChange) sel.addEventListener('change', () => onChange(sel.value));
  el.select = sel;
  el.control = sel;
  return withSetValue(el, (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    if (sel.value !== s) sel.value = s;
  });
}

const DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };

/** Parse a typed number: Latin or Arabic-Indic digits, "," "،" "٬" as thousands marks, "٫" as the decimal point. null when invalid. */
export function parseNumber(text) {
  const s = String(text ?? '')
    .replace(/[٠-٩۰-۹]/g, (d) => DIGITS[d])
    .replace(/[\s,،٬_]/g, '')
    .replace(/٫/g, '.')
    .replace(/[−–]/g, '-');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/**
 * Numeric text field (accepts Arabic digits). Arrow keys step (Shift = x10). onChange gets a number, or null when emptied and allowEmpty.
 * @param {{value?: number|null, onChange?: (value: number|null) => void, min?: number, max?: number, step?: number, unit?: string, id?: string, ariaLabel?: string, allowEmpty?: boolean, integer?: boolean, placeholder?: string, disabled?: boolean}} [o]
 */
export function numberInput({ value = null, onChange, min, max, step = 1, unit, id, ariaLabel, allowEmpty = false, integer = false, placeholder, disabled = false } = {}) {
  const input = h('input', { class: 'input input--num', type: 'text', inputmode: integer ? 'numeric' : 'decimal', autocomplete: 'off', id, placeholder, disabled, 'aria-label': ariaLabel, dir: 'ltr' });
  const show = (v) => (v === null || v === undefined || Number.isNaN(v) ? '' : String(v));
  input.value = show(value);
  let last = value;
  const clamp = (n) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  const emit = (n) => {
    last = n;
    if (onChange) onChange(n);
  };
  input.addEventListener('input', () => {
    const raw = input.value.trim();
    if (raw === '') {
      input.removeAttribute('aria-invalid');
      if (allowEmpty) emit(null);
      return;
    }
    const n = parseNumber(raw);
    if (n === null || (integer && !Number.isInteger(n))) {
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    input.removeAttribute('aria-invalid');
    emit(n);
  });
  input.addEventListener('blur', () => {
    input.removeAttribute('aria-invalid');
    input.value = show(last);
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
    ev.preventDefault();
    const base = parseNumber(input.value) ?? last ?? 0;
    const delta = (ev.key === 'ArrowUp' ? 1 : -1) * step * (ev.shiftKey ? 10 : 1);
    const n = clamp(Math.round((base + delta) * 1e6) / 1e6);
    input.value = show(n);
    input.removeAttribute('aria-invalid');
    emit(n);
  });
  const el = h('span', { class: ['num', disabled && 'is-disabled'] }, input, unit ? h('span', { class: 'num__unit' }, unit) : null);
  el.input = input;
  el.control = input;
  return withSetValue(el, (v) => {
    last = v ?? null;
    if (document.activeElement !== input) input.value = show(last);
  });
}

// ---- colour helpers (also used by the theme editor for its AA check)

/** '#rgb' or '#rrggbb' (with or without #) -> '#rrggbb' lower case, else null. */
export function normalizeHex(text) {
  let s = String(text ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = [...s].map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(s) ? `#${s.toLowerCase()}` : null;
}

const luminance = (hex) => {
  const n = normalizeHex(hex);
  if (!n) return null;
  const ch = [1, 3, 5].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};

/** WCAG contrast ratio between two hex colours (1 to 21), or null when either is not a colour. */
export function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

/**
 * Colour picker plus a hex field. onChange gets '#rrggbb'.
 * @param {{value?: string, onChange?: (hex: string) => void, id?: string, ariaLabel?: string, disabled?: boolean}} [o]
 */
export function colorInput({ value = '#000000', onChange, id, ariaLabel, disabled = false } = {}) {
  const start = normalizeHex(value) || '#000000';
  const picker = h('input', { type: 'color', class: 'color__picker', value: start, disabled, 'aria-label': ariaLabel ? `${ariaLabel} (${T('ui.picker')})` : T('ui.picker') });
  const text = h('input', { type: 'text', class: 'input input--mono color__hex', id, value: start, maxlength: '7', spellcheck: 'false', autocomplete: 'off', disabled, 'aria-label': ariaLabel, dir: 'ltr' });
  picker.addEventListener('input', () => {
    text.value = picker.value;
    text.removeAttribute('aria-invalid');
    if (onChange) onChange(picker.value);
  });
  text.addEventListener('input', () => {
    const hex = normalizeHex(text.value);
    if (!hex) {
      text.setAttribute('aria-invalid', 'true');
      return;
    }
    text.removeAttribute('aria-invalid');
    picker.value = hex;
    if (onChange) onChange(hex);
  });
  text.addEventListener('blur', () => {
    text.removeAttribute('aria-invalid');
    text.value = picker.value;
  });
  const el = h('span', { class: 'color' }, picker, text);
  el.control = text;
  return withSetValue(el, (v) => {
    const hex = normalizeHex(v);
    if (!hex) return;
    picker.value = hex;
    if (document.activeElement !== text) text.value = hex;
  });
}

// ---------------------------------------------------------------------------------------------- bound fields (working copy)

function boundField(content, path, label, control, readValue, { hint, lang, required, errorPaths = [path] } = {}) {
  const f = field(label, control, { hint, lang, required });
  bindContent(content, f, () => {
    control.setValue(readValue(content.get(path)));
    const err = errorPaths.flatMap((p) => content.issues(p).errors)[0];
    f.setError(err ? err.message : '');
  });
  return f;
}

/** Text input bound to content[path]. opts: label, hint, type, lang, multiline, rows, placeholder, required, maxLength */
export function boundText(content, path, { label, hint, type, lang, multiline, rows, placeholder, required, maxLength, inputmode, autocomplete } = {}) {
  const input = textInput({ value: content.get(path) ?? '', type, lang, multiline, rows, placeholder, inputmode, autocomplete, onInput: (v) => content.set(path, v) });
  const f = boundField(content, path, label, input, (v) => v ?? '', { hint, lang, required });
  if (maxLength) attachCounter(f, input, maxLength);
  return f;
}

/** Number input bound to content[path]. opts: label, hint, min, max, step, unit, integer, allowEmpty */
export function boundNumber(content, path, { label, hint, min, max, step, unit, integer, allowEmpty, required } = {}) {
  const input = numberInput({ value: content.get(path) ?? null, min, max, step, unit, integer, allowEmpty, onChange: (n) => content.set(path, n) });
  return boundField(content, path, label, input, (v) => v ?? null, { hint, required });
}

/** Select bound to content[path]. opts: label, hint, options */
export function boundSelect(content, path, { label, hint, options, required } = {}) {
  const input = select({ options, value: content.get(path) ?? '', onChange: (v) => content.set(path, v) });
  return boundField(content, path, label, input, (v) => v ?? '', { hint, required });
}

/** Colour input bound to content[path]. opts: label, hint */
export function boundColor(content, path, { label, hint } = {}) {
  const input = colorInput({ value: content.get(path) || '#000000', ariaLabel: typeof label === 'string' ? label : undefined, onChange: (v) => content.set(path, v) });
  return boundField(content, path, label, input, (v) => v ?? '#000000', { hint });
}

/** Switch bound to content[path]. opts: label, hint (hint sits under the switch) */
export function boundToggle(content, path, { label, hint } = {}) {
  const sw = toggle({ checked: Boolean(content.get(path)), label, onChange: (v) => content.set(path, v) });
  const hintEl = hint ? h('p', { class: 'field__hint' }, hint) : null;
  const root = h('div', { class: 'field field--switch' }, sw, hintEl);
  bindContent(content, root, () => sw.setValue(Boolean(content.get(path))));
  return root;
}

function attachCounter(f, input, max) {
  const counter = h('span', { class: 'field__counter', 'aria-hidden': 'true' });
  const update = () => {
    const n = [...input.value].length;
    counter.textContent = `${n}/${max}`;
    counter.classList.toggle('is-over', n > max);
    counter.hidden = n < max * 0.8;
  };
  input.addEventListener('input', update);
  const orig = input.setValue;
  input.setValue = (v) => {
    orig(v);
    update();
  };
  f.append(counter);
  update();
}

/**
 * The {en, ar} pair at `path` as two side-by-side inputs (single line or textarea), bound to `${path}.en` and `${path}.ar`.
 * Inline schema errors show under each side. opts: label, hint, multiline, rows, maxLength, placeholder, required
 */
export function bilingual(content, path, { label, hint, multiline = false, rows = 3, maxLength, placeholder, required = true } = {}) {
  const root = h('fieldset', { class: 'bi' }, h('legend', { class: 'bi__legend' }, label, required ? h('span', { class: 'field__req', 'aria-hidden': 'true' }, ' *') : null));
  if (hint) root.append(h('p', { class: 'field__hint bi__hint' }, hint));
  const cols = h('div', { class: 'bi__cols' });
  const sides = [
    ['en', 'English'],
    ['ar', 'العربية'],
  ];
  const parts = sides.map(([lang, name]) => {
    const p = `${path}.${lang}`;
    const input = textInput({ value: content.get(p) ?? '', lang, multiline, rows, placeholder, onInput: (v) => content.set(p, v) });
    const f = field(h('span', { class: 'bi__lang' }, name), input, {});
    f.classList.add('bi__col');
    if (maxLength) attachCounter(f, input, maxLength);
    cols.append(f);
    return { p, input, f };
  });
  root.append(cols);
  bindContent(content, root, () => {
    for (const { p, input, f } of parts) {
      input.setValue(content.get(p) ?? '');
      const err = content.issues(p).errors[0];
      f.setError(err ? err.message : '');
    }
  });
  return root;
}

// ---------------------------------------------------------------------------------------------- list editor

/**
 * Editable list with add, remove, duplicate, move up/down (buttons, arrow keys on the grip, and drag by the grip).
 * The editor never changes data itself: it calls the callbacks, you update the working copy, and the list follows
 * through update(items) (call it from content.subscribe). Rows are rebuilt only when the keys of the items change,
 * so typing inside a row keeps the focus.
 *
 * onMove(from, to): `to` is the index the item will have afterwards (use arrayMove(items, from, to)).
 * onDuplicate is optional; without it there is no duplicate button.
 *
 * @param {{items: any[], renderItem: (item: any, index: number) => Node, onAdd?: () => void, onRemove?: (index: number) => void, onMove?: (from: number, to: number) => void, onDuplicate?: (index: number) => void, addLabel?: string, rowTitle?: (item: any, index: number) => string|Node, keyOf?: (item: any, index: number) => string|number, collapsible?: boolean, emptyText?: string, min?: number, max?: number, label?: string}} o
 * @returns {HTMLElement & {update(items: any[]): void}}
 */
export function listEditor({ items = [], renderItem, onAdd, onRemove, onMove, onDuplicate, addLabel, rowTitle, keyOf, collapsible = Boolean(rowTitle), emptyText, min = 0, max = Infinity, label } = {}) {
  let current = items;
  let keys = [];
  const open = new Set();
  let pendingFocus = null;
  const ol = h('ol', { class: 'list__items', 'aria-label': label });
  const empty = h('p', { class: 'list__empty' }, emptyText || T('ui.listEmpty'));
  const addBtn = onAdd ? button(addLabel || T('ui.add'), { kind: 'secondary', icon: 'plus', onClick: () => {
    pendingFocus = { last: true };
    onAdd();
  } }) : null;
  const root = h('div', { class: 'list' }, empty, ol, addBtn ? h('div', { class: 'list__foot' }, addBtn) : null);

  const keyFor = (item, i) => String(keyOf ? keyOf(item, i) : item && typeof item === 'object' && item.id !== undefined ? item.id : `#${i}`);

  function move(from, to, focusAction) {
    if (!onMove || to < 0 || to >= current.length || from === to) return;
    pendingFocus = { index: to, action: focusAction };
    onMove(from, to);
  }

  function buildRow(item, i) {
    const k = keys[i];
    const row = h('li', { class: 'row', dataset: { key: k } });
    const grip = h('button', { type: 'button', class: 'row__grip', 'aria-label': T('ui.drag'), title: T('ui.drag'), disabled: !onMove || current.length < 2 }, icon('grip', { size: 18 }));
    const titleNode = rowTitle ? rowTitle(item, i) : h('span', { class: 'row__index' }, String(i + 1));
    const toggleBtn = collapsible
      ? h('button', { type: 'button', class: 'row__title row__title--btn', 'aria-expanded': String(open.has(k)) }, icon('chevron', { size: 16, flip: true }), h('span', { class: 'row__label' }, titleNode))
      : h('span', { class: 'row__title' }, h('span', { class: 'row__label' }, titleNode));
    const tool = (name, ic, fn, disabled) => h('button', { type: 'button', class: 'btn btn--ghost btn--icon', 'data-action': name, title: T(`ui.${name}`), 'aria-label': T(`ui.${name}`), disabled, onclick: fn }, icon(ic));
    const tools = h(
      'div',
      { class: 'row__tools' },
      onMove ? tool('up', 'up', () => move(i, i - 1, 'up'), i === 0) : null,
      onMove ? tool('down', 'down', () => move(i, i + 1, 'down'), i === current.length - 1) : null,
      onDuplicate && current.length < max ? tool('duplicate', 'copy', () => onDuplicate(i), false) : null,
      onRemove ? tool('remove', 'trash', () => onRemove(i), current.length <= min) : null,
    );
    const head = h('div', { class: 'row__head' }, grip, toggleBtn, tools);
    const body = h('div', { class: 'row__body' });
    row.append(head, body);
    let rendered = false;
    const renderBody = () => {
      if (rendered) return;
      rendered = true;
      body.append(renderItem(current[i], i));
    };
    if (collapsible) {
      const sync = () => {
        const isOpen = open.has(k);
        row.classList.toggle('is-open', isOpen);
        toggleBtn.setAttribute('aria-expanded', String(isOpen));
        body.hidden = !isOpen;
        if (isOpen) renderBody();
      };
      toggleBtn.addEventListener('click', () => {
        if (open.has(k)) open.delete(k);
        else open.add(k);
        sync();
      });
      row.syncOpen = sync;
      sync();
    } else {
      renderBody();
    }
    row.setTitle = (it, idx) => {
      if (rowTitle) toggleBtn.querySelector('.row__label')?.replaceChildren(rowTitle(it, idx));
    };
    // keyboard on the grip
    grip.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        pendingFocus = { index: i + (ev.key === 'ArrowUp' ? -1 : 1), action: 'grip' };
        move(i, i + (ev.key === 'ArrowUp' ? -1 : 1), 'grip');
      }
    });
    // pointer drag (mouse, pen and touch)
    grip.addEventListener('pointerdown', (ev) => {
      if (!onMove || current.length < 2 || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      ev.preventDefault();
      const rows = [...ol.children];
      const from = rows.indexOf(row);
      let to = from;
      grip.setPointerCapture(ev.pointerId);
      row.classList.add('is-dragging');
      ol.classList.add('is-sorting');
      const mark = () => {
        rows.forEach((r) => r.classList.remove('drop-before', 'drop-after'));
        const others = rows.filter((r) => r !== row);
        if (to < others.length) others[to].classList.add('drop-before');
        else if (others.length) others[others.length - 1].classList.add('drop-after');
      };
      const onMoveEv = (e) => {
        const y = e.clientY;
        to = rows.filter((r, idx) => idx !== from && r.getBoundingClientRect().top + r.getBoundingClientRect().height / 2 < y).length;
        mark();
        if (y < 56) window.scrollBy(0, -12);
        else if (y > window.innerHeight - 56) window.scrollBy(0, 12);
      };
      const finish = (e) => {
        grip.removeEventListener('pointermove', onMoveEv);
        grip.removeEventListener('pointerup', finish);
        grip.removeEventListener('pointercancel', finish);
        rows.forEach((r) => r.classList.remove('drop-before', 'drop-after', 'is-dragging'));
        ol.classList.remove('is-sorting');
        if (e.type === 'pointerup' && to !== from) move(from, to, 'grip');
      };
      grip.addEventListener('pointermove', onMoveEv);
      grip.addEventListener('pointerup', finish);
      grip.addEventListener('pointercancel', finish);
    });
    return row;
  }

  function applyFocus() {
    if (!pendingFocus) return;
    const f = pendingFocus;
    pendingFocus = null;
    const rows = [...ol.children];
    if (f.last) {
      const row = rows[rows.length - 1];
      if (!row) return;
      if (collapsible && !row.classList.contains('is-open')) {
        open.add(row.dataset.key);
        row.syncOpen();
      }
      const first = row.querySelector('.row__body input, .row__body textarea, .row__body select');
      (first || row.querySelector('.row__title--btn'))?.focus();
      row.scrollIntoView({ block: 'nearest' });
      return;
    }
    const row = rows[f.index];
    if (!row) return;
    const target = f.action === 'grip' ? row.querySelector('.row__grip') : row.querySelector(`[data-action="${f.action}"]:not(:disabled)`) || row.querySelector('.row__grip');
    target?.focus();
  }

  function rebuild() {
    ol.replaceChildren(...current.map((item, i) => buildRow(item, i)));
  }

  function update(next) {
    current = next || [];
    const nextKeys = current.map(keyFor);
    const same = nextKeys.length === keys.length && nextKeys.every((k, i) => k === keys[i]);
    keys = nextKeys;
    const dupes = new Set(keys).size !== keys.length;
    if (dupes) keys = current.map((it, i) => `#${i}`); // ids that collide: fall back to positions
    empty.hidden = current.length > 0;
    ol.hidden = current.length === 0;
    if (addBtn) addBtn.hidden = current.length >= max;
    if (same && !dupes) {
      if (rowTitle) [...ol.children].forEach((row, i) => row.setTitle(current[i], i));
    } else {
      rebuild();
    }
    applyFocus();
  }

  root.update = update;
  update(items);
  return root;
}

// ---------------------------------------------------------------------------------------------- dialog

/**
 * Modal dialog on the native <dialog> element (focus trap, Escape, inert page come from the browser).
 * actions: [{label, kind, value, closes = true, onClick(ev, dialogApi) -> void|false|Promise}]; returning false keeps it open.
 * @param {{title: string, body?: Node|Node[]|string, actions?: Array<{label: string, kind?: string, value?: any, closes?: boolean, onClick?: Function}>, size?: 'sm'|'md'|'lg', dismissible?: boolean, initialFocus?: string}} o
 * @returns {{el: HTMLDialogElement, result: Promise<any>, close(value?: any): void, busy(on: boolean): void}}
 */
export function dialog({ title, body, actions = [], size = 'md', dismissible = true, initialFocus } = {}) {
  const titleId = uid('dlg');
  let settle;
  const result = new Promise((res) => {
    settle = res;
  });
  let value;
  const api = { el: null, result, close: null, busy: null };
  const el = h('dialog', { class: `dlg dlg--${size}`, 'aria-labelledby': titleId });
  const buttons = actions.map((a, i) => {
    const b = button(a.label, { kind: a.kind || 'secondary', onClick: async (ev) => {
      if (a.onClick) {
        const r = await a.onClick(ev, api);
        if (r === false) return;
      }
      if (a.closes !== false) api.close(a.value);
    } });
    if (a.autofocus || (!initialFocus && a.kind === 'primary' && !actions.some((x) => x.autofocus))) b.setAttribute('autofocus', '');
    b.dataset.index = String(i);
    return b;
  });
  const panel = h(
    'div',
    { class: 'dlg__panel' },
    h('header', { class: 'dlg__head' }, h('h2', { class: 'dlg__title', id: titleId }, title), dismissible ? button(T('ui.close'), { kind: 'ghost', iconOnly: true, icon: 'close', onClick: () => api.close(undefined) }) : null),
    h('div', { class: 'dlg__body' }, body),
    buttons.length ? h('footer', { class: 'dlg__foot' }, buttons) : null,
  );
  el.append(panel);
  api.el = el;
  api.close = (v) => {
    value = v;
    if (el.open) el.close();
    else finish();
  };
  api.busy = (on) => {
    el.setAttribute('aria-busy', String(on));
    buttons.forEach((b) => (b.disabled = on));
  };
  const finish = () => {
    if (!el.isConnected) return;
    el.remove();
    settle(value);
  };
  el.addEventListener('close', finish);
  el.addEventListener('cancel', (ev) => {
    if (!dismissible) ev.preventDefault();
  });
  el.addEventListener('click', (ev) => {
    if (ev.target === el && dismissible) api.close(undefined);
  });
  document.body.append(el);
  el.showModal();
  if (initialFocus) el.querySelector(initialFocus)?.focus();
  return api;
}

/**
 * Ask for confirmation. Resolves true or false. Danger confirmations focus Cancel first.
 * @param {{title?: string, message: string|Node, confirmLabel?: string, cancelLabel?: string, danger?: boolean}} o
 * @returns {Promise<boolean>}
 */
export function confirmDialog({ title, message, confirmLabel, cancelLabel, danger = false } = {}) {
  const d = dialog({
    title: title || T('ui.confirmTitle'),
    size: 'sm',
    body: typeof message === 'string' ? h('p', { class: 'dlg__text' }, message) : message,
    actions: [
      { label: cancelLabel || T('ui.cancel'), value: false, autofocus: danger },
      { label: confirmLabel || T('ui.ok'), kind: danger ? 'danger' : 'primary', value: true },
    ],
  });
  return d.result.then((v) => v === true);
}

// ---------------------------------------------------------------------------------------------- table

/**
 * Data table with sortable columns and a stacked layout on phones (cells carry data-label).
 * columns: [{key, label, render?(row, i) -> Node|string, numeric?, sortable?, sortValue?(row), align?}]
 * @param {{columns: Array<object>, rows: any[], caption?: string, rowKey?: (row: any, i: number) => string, onRowClick?: (row: any) => void, empty?: Node, sortBy?: string, sortDir?: 'asc'|'desc'}} o
 * @returns {HTMLElement & {update(rows: any[]): void}}
 */
export function table({ columns, rows = [], caption, rowKey, onRowClick, empty, sortBy, sortDir = 'asc' } = {}) {
  let data = rows;
  let sort = sortBy ? { key: sortBy, dir: sortDir } : null;
  const tbody = h('tbody');
  const headCells = columns.map((c) => {
    const th = h('th', { scope: 'col', class: [c.numeric && 'is-num', c.align === 'end' && 'is-end'] });
    if (c.sortable) {
      const btn = h('button', { type: 'button', class: 'th-sort', onclick: () => {
        sort = sort && sort.key === c.key && sort.dir === 'asc' ? { key: c.key, dir: 'desc' } : { key: c.key, dir: 'asc' };
        render();
      } }, c.label, icon('down', { size: 14 }));
      th.append(btn);
    } else th.append(c.label);
    return th;
  });
  const thead = h('thead', null, h('tr', null, headCells));
  const tbl = h('table', { class: 'table' }, caption ? h('caption', { class: 'sr-only' }, caption) : null, thead, tbody);
  const emptyWrap = h('div', { class: 'table-empty', hidden: true }, empty || null);
  const root = h('div', { class: 'table-wrap', role: 'region', tabindex: '0', 'aria-label': caption }, tbl, emptyWrap);

  function render() {
    let list = data.slice();
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      const val = (r) => (col && col.sortValue ? col.sortValue(r) : r[sort.key]);
      list.sort((a, b) => {
        const x = val(a);
        const y = val(b);
        const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true });
        return sort.dir === 'asc' ? r : -r;
      });
    }
    headCells.forEach((th, i) => {
      const c = columns[i];
      if (c.sortable) th.setAttribute('aria-sort', sort && sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
    });
    tbody.replaceChildren(
      ...list.map((row, i) => {
        const tr = h('tr', { dataset: rowKey ? { key: rowKey(row, i) } : undefined, tabindex: onRowClick ? '0' : undefined, class: onRowClick ? 'is-link' : undefined });
        columns.forEach((c) => {
          const content = c.render ? c.render(row, i) : row[c.key];
          tr.append(h('td', { 'data-label': c.label, class: [c.numeric && 'is-num', c.align === 'end' && 'is-end'] }, content));
        });
        if (onRowClick) {
          tr.addEventListener('click', (ev) => {
            if (!ev.target.closest('button,a,input,select,textarea')) onRowClick(row);
          });
          tr.addEventListener('keydown', (ev) => {
            if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === tr) {
              ev.preventDefault();
              onRowClick(row);
            }
          });
        }
        return tr;
      }),
    );
    const none = list.length === 0;
    tbl.hidden = none && Boolean(empty);
    emptyWrap.hidden = !(none && empty);
  }
  root.update = (next) => {
    data = next || [];
    render();
  };
  render();
  return root;
}

// ---------------------------------------------------------------------------------------------- toasts

/**
 * Toast stack. toast(message, 'info'|'success'|'error'|'warn', { action: {label, onClick}, timeout }) -> dismiss().
 * @param {HTMLElement} container an element with aria-live
 */
export function createToaster(container) {
  return function toast(message, type = 'info', { action, timeout } = {}) {
    const ms = timeout ?? (type === 'error' ? 8000 : 4500);
    const el = h(
      'div',
      { class: `toast toast--${type}`, role: type === 'error' ? 'alert' : 'status' },
      icon(type === 'error' || type === 'warn' ? 'alert' : type === 'success' ? 'check' : 'info', { size: 18 }),
      h('span', { class: 'toast__text' }, message),
      action ? button(action.label, { kind: 'ghost', className: 'toast__action', onClick: () => {
        dismiss();
        action.onClick();
      } }) : null,
      button(T('ui.close'), { kind: 'ghost', iconOnly: true, icon: 'close', onClick: () => dismiss() }),
    );
    let timer = null;
    const dismiss = () => {
      clearTimeout(timer);
      el.remove();
    };
    container.append(el);
    while (container.children.length > 4) container.firstElementChild.remove();
    if (ms > 0) timer = setTimeout(dismiss, ms);
    el.addEventListener('pointerenter', () => clearTimeout(timer));
    return dismiss;
  };
}
