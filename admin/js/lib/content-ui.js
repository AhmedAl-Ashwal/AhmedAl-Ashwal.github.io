// Shared DOM helpers of the content views: strings, validation summary, field lookup by path, counters,
// bilingual line lists, tabs and search. Built on the admin kit (ui.js); all text reaches the page through
// textContent or attributes, and the only stylesheet is admin/css/views/content.css.
import { bilingual, bindContent, field, h, icon, listEditor, pageHeader, textInput } from '../ui.js';
import { FIELD, STR } from './content-strings.js';
import { addPairRow, movePairRow, moveItem, pairRows, removePairRow } from './content-ops.js';

const chars = (s) => [...String(s ?? '')].length;

// ---------------------------------------------------------------------------------------------- css and strings

/** Append the stylesheet of the content views once (style-src 'self' allows it). */
export function loadContentCss() {
  if (document.querySelector('link[data-content-css]')) return;
  const link = h('link', { rel: 'stylesheet', href: '/admin/css/views/content.css', 'data-content-css': '' });
  document.head.append(link);
}

/** T(key, vars) gives the string in the interface language. Unknown keys return the key and warn once. */
export function createT(ctx) {
  const missing = new Set();
  return (key, vars) => {
    const entry = STR[key];
    if (!entry) {
      if (!missing.has(key)) {
        missing.add(key);
        console.warn(`Content view: missing string "${key}"`);
      }
      return key;
    }
    const s = ctx.t(entry);
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
  };
}

/** "3 problems" / "مشكلتان": picks the one, two or n form of a string family. */
export function countText(T, base, n, fmtNumber = String) {
  return T(`${base}.${n === 1 ? 'one' : n === 2 ? 'two' : 'n'}`, { n: fmtNumber(n) });
}

// ---------------------------------------------------------------------------------------------- finding fields by path

export const tagPath = (el, path) => {
  el.dataset.path = path;
  return el;
};

const isControl = (el) => /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName);

/** Open a collapsed list row (by its data-key) so the field inside it exists. */
export function openRow(root, key) {
  for (const row of root.querySelectorAll('.row[data-key]')) {
    if (row.dataset.key !== String(key)) continue;
    const btn = row.querySelector('.row__title--btn[aria-expanded="false"]');
    if (btn) btn.click();
    return row;
  }
  return null;
}

/** Scroll to and focus the control that edits `path` (the longest data-path that is the path or one of its parents). */
export function focusPath(root, path) {
  let best = null;
  for (const el of root.querySelectorAll('[data-path]')) {
    const p = el.dataset.path;
    if ((path === p || path.startsWith(`${p}.`)) && (!best || p.length > best.dataset.path.length)) best = el;
  }
  if (!best) return false;
  const rest = path.slice(best.dataset.path.length);
  const lang = /(?:^|\.)(en|ar)(?:\.|$)/.exec(rest)?.[1];
  const ctl = (lang && best.querySelector(`[lang="${lang}"]`)) || (isControl(best) ? best : best.querySelector('input,textarea,select,button'));
  if (!ctl) return false;
  ctl.scrollIntoView({ block: 'center' });
  ctl.focus({ preventScroll: true });
  return true;
}

// ---------------------------------------------------------------------------------------------- describing a path in words

const isIndex = (s) => /^\d+$/.test(s);
const pairText = (v, lang) => (v && typeof v === 'object' ? v[lang] || v.en || v.ar || '' : '');

function itemLabel(item, lang) {
  if (!item || typeof item !== 'object') return '';
  return pairText(item.name, lang) || pairText(item.title, lang) || pairText(item.label, lang) || pairText(item, lang) || item.id || '';
}

/** "Projects › ERP fund › Summary › English" for a validation path. */
export function describePath(doc, path, ctx) {
  const lang = ctx.lang;
  const segs = String(path).split('.');
  const out = [];
  let node = doc;
  let i = 0;
  const label = (seg) => (FIELD[seg] ? ctx.t(FIELD[seg]) : seg);
  while (i < segs.length) {
    const seg = segs[i];
    if ((seg === 'ui' || seg === 'themeText') && i === 0) {
      // keys of these dictionaries contain dots: everything up to the language is the key
      out.push(label(seg));
      let rest = segs.slice(1);
      const last = rest[rest.length - 1];
      const langSuffix = last === 'en' || last === 'ar' ? last : null;
      if (langSuffix) rest = rest.slice(0, -1);
      if (rest.length) out.push(rest.join('.'));
      if (langSuffix) out.push(label(langSuffix));
      return out.join(' › ');
    }
    if (Array.isArray(node) && isIndex(seg)) {
      const item = node[Number(seg)];
      out.push(itemLabel(item, lang) || `#${Number(seg) + 1}`);
      node = item;
    } else {
      out.push(label(seg));
      node = node && typeof node === 'object' ? node[seg] : undefined;
    }
    i++;
  }
  return out.join(' › ');
}

// ---------------------------------------------------------------------------------------------- validation summary

/**
 * "2 problems" at the top of a view, each linking to its field. prefixes: the document paths this view owns.
 * @returns {HTMLElement}
 */
export function issueSummary(ctx, T, { prefixes, jump }) {
  const { content } = ctx;
  const fmtN = (n) => ctx.fmt.number(n);
  const head = h('div', { class: 'cissues__head' }, icon('alert', { size: 18 }), h('strong', { class: 'cissues__count', 'aria-live': 'polite' }), h('span', { class: 'cissues__note muted small' }));
  const list = h('ul', { class: 'cissues__list' });
  const more = h('p', { class: 'cissues__more muted small' });
  const hints = h('details', { class: 'cissues__hints' }, h('summary', { class: 'small' }), h('ul', { class: 'cissues__list' }));
  const el = h('section', { class: 'cissues', 'aria-label': T('issues.region'), hidden: true }, head, list, more, hints);
  const MAX = 6;

  const collect = () => {
    const seen = new Set();
    const errors = [];
    const warnings = [];
    for (const p of prefixes) {
      const r = content.issues(p);
      for (const e of r.errors) {
        const k = `${e.path}|${e.message}`;
        if (!seen.has(k)) {
          seen.add(k);
          errors.push(e);
        }
      }
      for (const w of r.warnings) {
        const k = `w|${w.path}|${w.message}`;
        if (!seen.has(k)) {
          seen.add(k);
          warnings.push(w);
        }
      }
    }
    return { errors, warnings };
  };
  const item = (e) => {
    const where = describePath(content.get(), e.path, ctx);
    return h('li', null, h('button', { type: 'button', class: 'cissues__link', onclick: () => jump(e.path) }, h('span', { class: 'cissues__where' }, where), h('span', { class: 'cissues__what' }, e.message)));
  };

  bindContent(content, el, () => {
    const { errors, warnings } = collect();
    el.hidden = errors.length === 0 && warnings.length === 0;
    el.classList.toggle('cissues--warn', errors.length === 0);
    head.querySelector('.cissues__count').textContent = errors.length ? countText(T, 'issues', errors.length, fmtN) : countText(T, 'hints', warnings.length, fmtN);
    head.querySelector('.cissues__note').textContent = errors.length ? T('issues.note') : '';
    list.replaceChildren(...errors.slice(0, MAX).map(item));
    more.hidden = errors.length <= MAX;
    more.textContent = errors.length > MAX ? T('issues.more', { n: fmtN(errors.length - MAX) }) : '';
    hints.hidden = errors.length === 0 || warnings.length === 0;
    hints.querySelector('summary').textContent = countText(T, 'hints', warnings.length, fmtN);
    hints.querySelector('ul').replaceChildren(...warnings.map(item));
    if (errors.length === 0) list.replaceChildren(...warnings.slice(0, MAX).map(item));
  });
  return el;
}

/**
 * The top of a view: heading, optional actions and the validation summary.
 * `reveal(path)` may open a tab or a row first; focus follows on the next frame.
 * @returns {{jump: (path: string) => void, summary: HTMLElement, header: HTMLElement}}
 */
export function startView(root, ctx, T, { title, description, prefixes, actions, reveal }) {
  loadContentCss();
  root.classList.add('cview');
  const header = pageHeader({ title, description, actions });
  const jump = (path) => {
    if (reveal) reveal(path);
    requestAnimationFrame(() => {
      if (!focusPath(root, path)) requestAnimationFrame(() => focusPath(root, path));
    });
  };
  const summary = issueSummary(ctx, T, { prefixes, jump });
  root.append(header, summary);
  return { jump, summary, header };
}

// ---------------------------------------------------------------------------------------------- counters and bound fields

/** Default meter: "123 / 2000", turning amber near the limit and red above it. */
export const limitMeter = (max) => (value) => {
  const n = chars(value);
  return { text: `${n} / ${max}`, state: n > max ? 'over' : n > max * 0.9 ? 'warn' : 'muted' };
};

/**
 * The {en, ar} pair at `path` as two inputs, with a live counter under each (meter(value, lang) -> {text, state}).
 * opts: label, hint, multiline, rows, required, meter
 */
export function biText(ctx, path, { label, hint, multiline = false, rows = 4, required = true, meter } = {}) {
  const root = bilingual(ctx.content, path, { label, hint, multiline, rows, required });
  tagPath(root, path);
  if (meter) {
    const cols = [...root.querySelectorAll('.bi__col')];
    ['en', 'ar'].forEach((lang, i) => {
      const out = h('span', { class: 'cmeter', 'data-state': 'muted' });
      cols[i]?.append(out);
      bindContent(ctx.content, out, () => {
        const m = meter(ctx.content.get(`${path}.${lang}`) ?? '', lang);
        out.textContent = m.text;
        out.dataset.state = m.state;
      });
    });
  }
  return root;
}

export const grid = (cols, ...kids) => h('div', { class: ['cgrid', `cgrid--${cols}`] }, kids);

/** A small label + value row (read-only information). */
export const infoRow = (label, value) => h('div', { class: 'cinfo' }, h('span', { class: 'cinfo__k' }, label), h('span', { class: 'cinfo__v' }, value));

// ---------------------------------------------------------------------------------------------- bilingual line lists

/**
 * A list of lines in both languages ({en: [], ar: []} at `path`): one row per line with an English and an Arabic input,
 * add, remove and reorder. Every change is one write of the pair, so undo steps over whole actions.
 * opts: label (aria), addLabel, emptyText, multiline
 */
export function pairListEditor(ctx, T, path, { label, addLabel, emptyText, multiline = false } = {}) {
  const { content } = ctx;
  const read = () => content.get(path) ?? { en: [], ar: [] };
  const setCell = (i, lang, value) => {
    const list = content.get(`${path}.${lang}`);
    if (Array.isArray(list) && i < list.length) content.set(`${path}.${lang}.${i}`, value);
    else {
      const rows = pairRows(read());
      if (rows[i]) rows[i] = { ...rows[i], [lang]: value };
      content.set(path, { en: rows.map((r) => r.en), ar: rows.map((r) => r.ar) });
    }
  };
  const renderItem = (_item, i) => {
    const mk = (lang) => {
      const p = `${path}.${lang}.${i}`;
      const input = textInput({ value: pairRows(read())[i]?.[lang] ?? '', lang, multiline, rows: 2, onInput: (v) => setCell(i, lang, v) });
      const f = field(h('span', { class: 'bi__lang' }, lang === 'en' ? 'English' : 'العربية'), input, {});
      f.classList.add('bi__col');
      tagPath(f, p);
      bindContent(content, f, () => {
        input.setValue(pairRows(read())[i]?.[lang] ?? '');
        const err = content.issues(p).errors[0];
        f.setError(err ? err.message : '');
      });
      return f;
    };
    return h('div', { class: 'bi__cols' }, mk('en'), mk('ar'));
  };
  const list = listEditor({
    items: pairRows(read()),
    renderItem,
    addLabel,
    emptyText,
    label,
    onAdd: () => content.set(path, addPairRow(read())),
    onRemove: (i) => content.set(path, removePairRow(read(), i)),
    onMove: (from, to) => content.set(path, movePairRow(read(), from, to)),
  });
  const note = h('p', { class: 'field__hint', hidden: true });
  const root = h('div', { class: 'cpairs' }, list, note);
  tagPath(root, path);
  bindContent(content, root, () => {
    list.update(pairRows(read()));
    const w = content.issues(path).warnings.find((x) => x.path === path);
    note.hidden = !w;
    note.textContent = w ? w.message : '';
  });
  return root;
}

/** One language of a text at `p` (a dotted path to a string), with its inline error. */
export function pairCell(ctx, p, lang, { multiline = false } = {}) {
  const { content } = ctx;
  const input = textInput({ value: content.get(p) ?? '', lang, multiline, rows: 2, onInput: (v) => content.set(p, v) });
  const f = field(h('span', { class: 'bi__lang' }, lang === 'en' ? 'English' : 'العربية'), input, {});
  f.classList.add('bi__col');
  tagPath(f, p);
  bindContent(content, f, () => {
    input.setValue(content.get(p) ?? '');
    const err = content.issues(p).errors[0];
    f.setError(err ? err.message : '');
  });
  return f;
}

/** A list of {en, ar} pairs at `path` (courses, languages): one row each with both languages, add, remove, reorder. */
export function pairArrayEditor(ctx, T, path, { label, addLabel, emptyText, max } = {}) {
  const { content } = ctx;
  const read = () => content.get(path) || [];
  const list = listEditor({
    items: read(),
    collapsible: false,
    label,
    addLabel,
    emptyText,
    max,
    renderItem: (_it, i) => h('div', { class: 'bi__cols' }, pairCell(ctx, `${path}.${i}.en`, 'en'), pairCell(ctx, `${path}.${i}.ar`, 'ar')),
    onAdd: () => content.set(path, [...read(), { en: '', ar: '' }]),
    onRemove: (i) => content.set(path, read().filter((_, k) => k !== i)),
    onMove: (from, to) => content.set(path, moveItem(read(), from, to)),
  });
  tagPath(list, path);
  bindContent(content, list, () => list.update(read()));
  return list;
}

// ---------------------------------------------------------------------------------------------- tabs

const lastTab = new Map();

/**
 * Tabs with lazily built panels. items: [{id, label, build() -> Node, badge?: () => string|null}].
 * Remembers the last tab per view id, so a language switch (which remounts the view) keeps your place.
 * @returns {{bar: HTMLElement, panels: HTMLElement, select(id: string): void, current(): string}}
 */
export function tabView(viewId, items, { ariaLabel, onChange } = {}) {
  const bar = h('div', { class: 'ctabs', role: 'tablist', 'aria-label': ariaLabel });
  const panels = h('div', { class: 'ctabs__panels' });
  const built = new Set();
  let active = lastTab.get(viewId);
  if (!items.some((x) => x.id === active)) active = items[0].id;
  const tabs = items.map((it) => {
    const b = h('button', { type: 'button', role: 'tab', class: 'ctabs__tab', id: `ctab-${viewId}-${it.id}`, 'aria-controls': `cpanel-${viewId}-${it.id}` }, h('span', null, it.label));
    return b;
  });
  const panelEls = items.map((it) => h('div', { role: 'tabpanel', class: 'ctabs__panel', id: `cpanel-${viewId}-${it.id}`, 'aria-labelledby': `ctab-${viewId}-${it.id}`, tabindex: '-1', hidden: true }));
  bar.append(...tabs);
  panels.append(...panelEls);

  function select(id, { focus = false } = {}) {
    const idx = items.findIndex((x) => x.id === id);
    if (idx < 0) return;
    active = id;
    lastTab.set(viewId, id);
    items.forEach((it, i) => {
      const on = i === idx;
      tabs[i].setAttribute('aria-selected', String(on));
      tabs[i].tabIndex = on ? 0 : -1;
      panelEls[i].hidden = !on;
      if (on && !built.has(it.id)) {
        built.add(it.id);
        panelEls[i].append(it.build());
      }
    });
    if (focus) tabs[idx].focus();
    if (onChange) onChange(id);
  }
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => select(items[i].id));
    b.addEventListener('keydown', (ev) => {
      const rtl = document.documentElement.dir === 'rtl';
      const step = ev.key === 'ArrowRight' ? (rtl ? -1 : 1) : ev.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0;
      if (ev.key === 'Home' || ev.key === 'End') {
        ev.preventDefault();
        select(items[ev.key === 'Home' ? 0 : items.length - 1].id, { focus: true });
      } else if (step) {
        ev.preventDefault();
        select(items[(i + step + items.length) % items.length].id, { focus: true });
      }
    });
  });
  select(active);
  return { bar, panels, select, current: () => active };
}

// ---------------------------------------------------------------------------------------------- search box

/** A search field with an icon. @returns {HTMLElement & {input: HTMLInputElement}} */
export function searchBox({ placeholder, ariaLabel, onInput }) {
  const input = textInput({ type: 'search', placeholder, ariaLabel, onInput, autocomplete: 'off' });
  const el = h('div', { class: 'csearch' }, icon('search', { size: 16 }), input);
  el.input = input;
  return el;
}
