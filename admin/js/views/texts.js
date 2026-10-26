// Texts: every shared string the visitor reads (navigation, section titles, contact block, shell interface) and, on a second
// tab, each theme's own interface strings with an override per language.
import { badge, bindContent, button, card, emptyState, errorState, field, h, select, skeleton, table, textInput } from '../ui.js';
import { clearThemeText, countThemeOverrides, filterEntries, isChanged, readEntry, resetEntry, setThemeText, sharedTextEntries, themeTextRows, writeEntry } from '../lib/content-ops.js';
import { createT, searchBox, startView, tabView, tagPath } from '../lib/content-ui.js';

export const meta = { id: 'texts', group: 'content', title: { en: 'Texts', ar: 'النصوص' }, order: 80, icon: 'text' };

const GROUPS = ['nav', 'titles', 'contact'];
let lastTheme = null;
let themeUiPromise = null;

/** shared/theme-ui.json, fetched once per page load (a failure is not cached, so Retry works). */
function loadThemeUi() {
  if (!themeUiPromise) {
    themeUiPromise = fetch('/shared/theme-ui.json', { credentials: 'same-origin' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .catch((err) => {
        themeUiPromise = null;
        throw err;
      });
  }
  return themeUiPromise;
}

const LANGS = [
  ['en', 'English'],
  ['ar', 'العربية'],
];

export function mount(root, ctx) {
  const { content, fmt } = ctx;
  const T = createT(ctx);
  const doc = () => content.get();
  const n = (v) => fmt.number(v);
  let alive = true;
  let tabs = null;

  startView(root, ctx, T, { title: ctx.t(meta.title), description: T('tx.desc'), prefixes: ['nav', 'titles', 'contact', 'ui', 'themeText'], reveal });

  /** A two-input cell with an inline error; `sync()` follows the working copy. */
  function cell({ path, lang, multiline, placeholder, ariaLabel, read, write }) {
    const input = textInput({ value: read(), lang, multiline, rows: 2, placeholder, ariaLabel, onInput: (v) => write(v) });
    const err = h('p', { class: 'field__error', hidden: true });
    const el = tagPath(h('div', { class: 'ccell' }, input, err), path);
    el.sync = () => {
      input.setValue(read());
      const found = content.issues(path);
      const e = found.errors[0] || found.warnings[0];
      err.hidden = !e;
      err.textContent = e ? e.message : '';
      const isErr = Boolean(found.errors[0]);
      err.classList.toggle('field__hint', Boolean(e) && !isErr);
      if (isErr) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    };
    return el;
  }

  // ================================================================ shared texts
  const groupLabel = (g) => {
    if (GROUPS.includes(g)) return T(`tx.g.${g}`);
    const prefix = g.slice(3);
    const known = `tx.ui.${prefix}`;
    return `${T('tx.g.ui')}: ${prefix === 'general' ? T('tx.ui.general') : T(known) === known ? prefix : T(known)}`;
  };

  function buildShared() {
    const defaults = ctx.schema.defaultContent();
    const entries = sharedTextEntries(doc(), defaults);
    const order = [...GROUPS, ...[...new Set(entries.filter((e) => e.group.startsWith('ui:')).map((e) => e.group))]];
    let query = '';
    const countBadge = h('span', { class: 'cbadge' });
    const none = h('div', { hidden: true }, emptyState({ title: T('tx.noMatch'), text: T('tx.noMatchText'), icon: 'search' }));
    const groups = order.map((g) => {
      const reg = new Map();
      const cols = [
        { key: 'key', label: T('tx.key'), render: (e) => h('code', { class: 'mono ckey' }, e.key) },
        ...LANGS.map(([lang, name]) => ({
          key: lang,
          label: name,
          render: (e) => {
            const c = cell({
              path: `${e.path}.${lang}`,
              lang,
              multiline: e.multiline,
              placeholder: e.def[lang],
              ariaLabel: `${e.key} (${name})`,
              read: () => readEntry(doc(), e)[lang],
              write: (v) => {
                const w = writeEntry(doc(), e, lang, v);
                content.set(w.path, w.value);
              },
            });
            reg.set(`${e.id}|${lang}`, c);
            return c;
          },
        })),
        {
          key: 'reset',
          label: '',
          align: 'end',
          render: (e) => {
            const b = button(T('tx.reset'), { kind: 'ghost', iconOnly: true, icon: 'undo', title: T('tx.resetTitle'), onClick: () => {
              const w = resetEntry(doc(), e);
              content.set(w.path, w.value);
            } });
            reg.set(`${e.id}|reset`, b);
            b.sync = () => {
              b.disabled = !isChanged(doc(), e);
            };
            return b;
          },
        },
      ];
      const tbl = table({ columns: cols, rows: [], caption: groupLabel(g), rowKey: (e) => e.id });
      const title = h('span', null, groupLabel(g));
      const el = card({ title, className: 'ctexts__group' }, tbl);
      return { g, el, tbl, reg, title };
    });
    const host = h('div', { class: 'cstack' }, groups.map((x) => x.el));

    function render() {
      const filtered = filterEntries(doc(), entries, query);
      let any = false;
      for (const grp of groups) {
        const rows = filtered.filter((e) => e.group === grp.g);
        grp.reg.clear();
        grp.tbl.update(rows);
        grp.el.hidden = rows.length === 0;
        if (rows.length) any = true;
      }
      none.hidden = any;
      syncValues();
    }
    function syncValues() {
      for (const grp of groups) for (const c of grp.reg.values()) c.sync();
      const changed = entries.filter((e) => isChanged(doc(), e)).length;
      countBadge.replaceChildren(badge(T('tx.changedCount', { n: n(changed), total: n(entries.length) }), changed ? 'accent' : 'neutral'));
    }
    const search = searchBox({
      placeholder: T('tx.search'),
      ariaLabel: T('tx.search'),
      onInput: (v) => {
        query = v;
        render();
      },
    });
    const el = h('div', { class: 'cstack' }, h('div', { class: 'ctoolbar' }, search, countBadge), host, none);
    el.clearQuery = () => {
      query = '';
      search.input.setValue('');
      render();
    };
    render();
    bindContent(content, el, syncValues);
    return el;
  }

  // ================================================================ theme texts
  function buildThemes() {
    const wrap = h('div', { class: 'cstack' }, skeleton({ lines: 4 }));
    const start = () => {
      wrap.replaceChildren(skeleton({ lines: 4 }));
      loadThemeUi().then(
        (data) => {
          if (alive) wrap.replaceChildren(themePanel(data));
        },
        (err) => {
          if (alive) wrap.replaceChildren(errorState({ title: T('tx.themeFail'), message: err.message, onRetry: start }));
        },
      );
    };
    start();
    return wrap;
  }

  function themePanel(data) {
    const names = new Map((Array.isArray(window.THEMES) ? window.THEMES : []).map((x) => [x.id, ctx.t({ en: x.en, ar: x.ar })]));
    const ids = Object.keys(data).filter((id) => data[id] && data[id].ui && Object.keys(data[id].ui).length > 0);
    if (ids.length === 0) return emptyState({ title: T('tx.themeNone'), text: T('tx.themeNoneText'), icon: 'palette' });
    let themeId = ids.includes(lastTheme) ? lastTheme : ids[0];
    let query = '';
    const reg = new Map();
    const sel = select({ options: ids.map((id) => ({ value: id, label: names.get(id) || id })), value: themeId, ariaLabel: T('tx.theme'), onChange: (v) => {
      themeId = v;
      lastTheme = v;
      query = '';
      search.input.setValue('');
      render();
    } });
    const countEl = h('span', { class: 'cbadge' });
    const clearAll = button(T('tx.clearAll'), { kind: 'danger', icon: 'trash', onClick: async () => {
      const cnt = countThemeOverrides(content.get('themeText'), themeId);
      if (!cnt) return;
      const ok = await ctx.confirm({ title: T('tx.clearAll'), message: T('tx.clearAllText', { n: n(cnt), theme: names.get(themeId) || themeId }), confirmLabel: T('tx.clearAll'), danger: true });
      if (!ok) return;
      const rest = { ...(content.get('themeText') || {}) };
      delete rest[themeId];
      content.set('themeText', rest);
    } });
    const search = searchBox({
      placeholder: T('tx.search'),
      ariaLabel: T('tx.search'),
      onInput: (v) => {
        query = v;
        render();
      },
    });
    const cols = [
      { key: 'key', label: T('tx.key'), render: (r) => h('code', { class: 'mono ckey' }, r.key) },
      ...LANGS.map(([lang, name]) => ({
        key: lang,
        label: name,
        render: (r) => {
          const long = r.def.en.length > 60 || r.def.ar.length > 60;
          const c = cell({
            path: `themeText.${themeId}.${r.key}.${lang}`,
            lang,
            multiline: long,
            placeholder: r.def[lang],
            ariaLabel: `${r.key} (${name})`,
            read: () => ((content.get('themeText') || {})[themeId] || {})[r.key]?.[lang] ?? '',
            write: (v) => content.set('themeText', setThemeText(content.get('themeText') || {}, themeId, r.key, lang, v)),
          });
          reg.set(`${r.key}|${lang}`, c);
          return c;
        },
      })),
      {
        key: 'reset',
        label: '',
        align: 'end',
        render: (r) => {
          const b = button(T('tx.clear'), { kind: 'ghost', iconOnly: true, icon: 'undo', title: T('tx.clearTitle'), onClick: () => content.set('themeText', clearThemeText(content.get('themeText') || {}, themeId, r.key)) });
          b.sync = () => {
            const o = ((content.get('themeText') || {})[themeId] || {})[r.key];
            b.disabled = !(o && ((o.en || '').trim() || (o.ar || '').trim()));
          };
          reg.set(`${r.key}|reset`, b);
          return b;
        },
      },
    ];
    const tbl = table({ columns: cols, rows: [], caption: T('tx.themeTable'), rowKey: (r) => r.key });
    const none = h('div', { hidden: true }, emptyState({ title: T('tx.noMatch'), text: T('tx.noMatchText'), icon: 'search' }));

    function syncValues() {
      for (const c of reg.values()) c.sync();
      const total = Object.keys((data[themeId] || {}).ui || {}).length;
      const over = countThemeOverrides(content.get('themeText'), themeId);
      countEl.replaceChildren(badge(T('tx.overridden', { n: n(over), total: n(total) }), over ? 'accent' : 'neutral'));
      clearAll.disabled = over === 0;
    }
    function render() {
      const rows = themeTextRows(data[themeId], (content.get('themeText') || {})[themeId], query);
      reg.clear();
      tbl.update(rows);
      none.hidden = rows.length > 0;
      tbl.hidden = rows.length === 0;
      syncValues();
    }
    const el = h(
      'div',
      { class: 'cstack' },
      card(
        { title: T('tx.themeTitle'), description: T('tx.themeDesc') },
        h('div', { class: 'ctoolbar' }, field(T('tx.theme'), sel), h('div', { class: 'ctoolbar__grow' }, search), countEl, clearAll),
        tbl,
        none,
      ),
    );
    el.pick = (id) => {
      if (!ids.includes(id)) return;
      themeId = id;
      lastTheme = id;
      sel.setValue(id);
      query = '';
      search.input.setValue('');
      render();
    };
    render();
    bindContent(content, el, syncValues);
    return el;
  }

  let sharedEl = null;
  let themesEl = null;
  tabs = tabView(
    'texts',
    [
      { id: 'shared', label: T('tx.tabShared'), build: () => (sharedEl = buildShared()) },
      { id: 'themes', label: T('tx.tabThemes'), build: () => (themesEl = buildThemes()) },
    ],
    { ariaLabel: T('tx.tabs') },
  );
  root.append(tabs.bar, tabs.panels);

  function reveal(path) {
    if (path.startsWith('themeText.')) {
      tabs.select('themes');
      const tid = path.split('.')[1];
      // the panel may still be loading: pick the theme once it exists
      const tryPick = (left) => {
        const panel = themesEl && themesEl.firstElementChild;
        if (panel && panel.pick) panel.pick(tid);
        else if (left > 0 && alive) setTimeout(() => tryPick(left - 1), 120);
      };
      tryPick(10);
      return;
    }
    tabs.select('shared');
    if (sharedEl) sharedEl.clearQuery();
  }

  return () => {
    alive = false;
  };
}
