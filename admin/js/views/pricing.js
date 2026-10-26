// Services and prices: the price list items, the estimator options and every global pricing setting, with a live
// customer preview and a summary of what changed since the last publish. Edits go through ctx.content only.
import { badge, button, card, emptyState, field, h, icon, listEditor, pageHeader, replaceChildren, textInput } from '../ui.js';
import { summarizePricingChanges } from '../lib/pricing-diff.js';
import { buildItemEditor } from '../lib/pricing-editor.js';
import { createCustomerPreview } from '../lib/pricing-estimator.js';
import { createGlobalPanel } from '../lib/pricing-global.js';
import { MAX_SERVICES, duplicateService, moveService, newService, pricingWarnings, removeService } from '../lib/pricing-model.js';
import { ensureStylesheet, loadEstimator } from '../lib/pricing-assets.js';
import { P, fill } from '../lib/pricing-text.js';

export const meta = { id: 'pricing', group: 'content', title: P.title, order: 15, icon: 'tag' };

/** The plain-language summary of price changes between two documents (also used by the publish flow). */
export { summarizePricingChanges };

const KINDS = {
  added: [{ en: 'Added', ar: 'جديدة' }, 'ok'],
  removed: [{ en: 'Removed', ar: 'محذوفة' }, 'danger'],
  price: [{ en: 'Price', ar: 'السعر' }, 'accent'],
  hidden: [{ en: 'Hidden', ar: 'مخفية' }, 'warn'],
  shown: [{ en: 'Shown', ar: 'ظاهرة' }, 'ok'],
  edited: [{ en: 'Edited', ar: 'تعديل' }, 'neutral'],
  order: [{ en: 'Order', ar: 'الترتيب' }, 'neutral'],
  global: [{ en: 'Setting', ar: 'إعداد' }, 'neutral'],
};
const SUMMARY_CAP = 10;

export async function mount(root, ctx) {
  const styled = ensureStylesheet('/admin/css/views/pricing.css');
  const { content } = ctx;
  const T = (key, vars) => fill(ctx.t(P[key]), vars);
  const num = (n) => ctx.fmt.number(n);
  let engine = null;
  try {
    engine = await loadEstimator();
  } catch {
    engine = null; // rows fall back to plain numbers; the customer preview shows its own error with a retry
  }
  await styled; // the view is drawn with its styles, not before them

  let alive = true;
  let selectedId = null;
  let query = '';
  let editorKey = '';
  let showAllChanges = false;
  const autoIds = new Set();

  const services = () => content.get('services') || [];
  const indexOf = (id) => services().findIndex((s) => s.id === id);
  const nameOf = (s) => (s && s.title && (s.title[ctx.lang] || s.title.en || s.title.ar)) || T('noTitle');

  // Amounts printed exactly as the site prints them.
  function priceText(price, service, lang = ctx.lang) {
    const p = price || { mode: 'ask', min: 0, max: null };
    const pricing = content.get('pricing') || {};
    const ui = content.get('ui') || {};
    if (!engine) return p.mode === 'ask' ? '' : String(p.min) + (p.mode === 'range' ? `-${p.max}` : '');
    const text = engine.formatPrice(pricing, p.min, p.mode === 'range' ? p.max : null, p.mode, lang, ui);
    const unit = service && service.unit ? service.unit[lang] || service.unit.en : '';
    return unit ? `${text} ${unit}` : text;
  }

  // ---------------------------------------------------------------- changes since published
  const changesList = h('ul', { class: 'pr-changes__list' });
  const changesMore = button('', { kind: 'ghost', onClick: () => {
    showAllChanges = !showAllChanges;
    renderChanges();
  } });
  const changesCount = h('span', { class: 'pr-changes__count' });
  const changesEmpty = h('p', { class: 'muted' }, T('changesNone'));
  const changes = card({ title: h('span', { class: 'pr-changes__head' }, T('changesTitle'), ' ', changesCount), description: T('changesHint'), className: 'pr-changes' }, changesEmpty, changesList, h('div', { class: 'btn-row' }, changesMore));
  function renderChanges() {
    const base = ctx.published && ctx.published.content ? ctx.published.content : null;
    const sum = summarizePricingChanges(base, { services: services(), pricing: content.get('pricing') }, { lang: ctx.lang, formatPrice: (price, svc, lang) => priceText(price, svc, lang) });
    changesEmpty.hidden = !sum.empty;
    changesList.hidden = sum.empty;
    const prices = sum.counts.price || 0;
    replaceChildren(changesCount, sum.empty ? null : badge(sum.count === 1 ? T('changesOne') : T('changesCount', { n: num(sum.count) }), 'accent'), prices ? badge(prices === 1 ? T('changesPriceOne') : T('changesPrices', { n: num(prices) }), 'warn') : null);
    const shown = showAllChanges ? sum.items : sum.items.slice(0, SUMMARY_CAP);
    changesList.replaceChildren(...shown.map((it) => h('li', { class: 'pr-change' }, badge(ctx.t(KINDS[it.kind][0]), KINDS[it.kind][1]), h('span', { class: 'pr-change__text' }, it.text))));
    changesMore.hidden = sum.items.length <= SUMMARY_CAP;
    changesMore.querySelector('.btn__text').textContent = showAllChanges ? ctx.t({ en: 'Show fewer', ar: 'عرض أقل' }) : ctx.t({ en: 'Show all {n}', ar: 'عرض الكل ({n})' }).replace('{n}', num(sum.items.length));
  }

  // ---------------------------------------------------------------- service list
  const filtered = () => {
    const q = query.trim().toLowerCase();
    if (!q) return services();
    return services().filter((s) => [s.id, s.code, s.group, s.title && s.title.en, s.title && s.title.ar].some((v) => typeof v === 'string' && v.toLowerCase().includes(q)));
  };

  function rowTitle(item) {
    const i = indexOf(item.id);
    const errs = i < 0 ? 0 : content.issues(`services.${i}`).errors.length;
    const warns = (i < 0 ? 0 : content.issues(`services.${i}`).warnings.length) + pricingWarnings(services()).filter((w) => w.id === item.id).length;
    const sel = item.id === selectedId;
    const main = h(
      'button',
      { type: 'button', class: ['pr-row__main', sel && 'is-selected'], 'aria-current': sel ? 'true' : undefined, title: T('select', { name: nameOf(item) }), onclick: () => choose(item.id, true) },
      h('span', { class: 'pr-row__name' }, nameOf(item)),
      h('span', { class: 'pr-row__sub' }, item.code ? h('code', null, item.code) : null, h('span', { class: 'pr-row__price' }, priceText(item.price, item) || '-')),
      h('span', { class: 'pr-row__badges' }, item.inPriceList ? badge(T('badgeList'), 'accent') : null, item.inEstimator ? badge(T('badgeEstimator'), 'accent') : null, item.visible ? null : badge(T('badgeHidden'), 'warn'), errs ? badge(T('badgeProblems', { n: num(errs) }), 'danger') : null, !errs && warns ? badge(T('badgeWarnings', { n: num(warns) }), 'warn') : null),
    );
    const eye = h('button', { type: 'button', class: 'btn btn--ghost btn--icon', title: item.visible ? T('hide') : T('show'), 'aria-label': `${item.visible ? T('hide') : T('show')}: ${nameOf(item)}`, 'aria-pressed': String(!item.visible), onclick: () => {
      const at = indexOf(item.id);
      if (at >= 0) content.set(`services.${at}.visible`, !item.visible);
    } }, icon(item.visible ? 'eye' : 'lock', { size: 18 }));
    return h('span', { class: 'pr-row' }, main, eye);
  }

  const list = listEditor({
    items: filtered(),
    label: T('listTitle'),
    collapsible: false,
    keyOf: (s) => s.id,
    rowTitle,
    renderItem: () => h('span', { class: 'sr-only' }),
    emptyText: T('noMatch'),
    onMove: (from, to) => {
      const shown = filtered();
      if (!shown[from] || !shown[to]) return;
      content.set('services', moveService(services(), shown[from].id, shown[to].id));
    },
    onDuplicate: (from) => {
      const shown = filtered();
      const at = shown[from] ? indexOf(shown[from].id) : -1;
      if (at < 0) return;
      const out = duplicateService(services(), at);
      if (!out) return;
      selectedId = out.id;
      content.set('services', out.services);
      ctx.toast(T('tCopied'), 'info');
    },
    onRemove: (from) => {
      const shown = filtered();
      if (shown[from]) removeFlow(shown[from].id);
    },
  });

  const searchInput = textInput({ type: 'search', placeholder: T('searchHint'), ariaLabel: T('search'), onInput: (v) => {
    query = v;
    refreshList();
  } });
  const countEl = h('span', { class: 'muted small', 'aria-live': 'polite' });
  const emptyBox = emptyState({ title: T('empty'), text: T('emptyText'), action: { label: T('add'), onClick: () => addService() }, icon: 'tag' });
  const addBtn = button(T('add'), { kind: 'primary', icon: 'plus', onClick: () => addService() });
  const listCard = card({ title: T('listTitle'), actions: addBtn, className: 'pr-list' }, field(T('search'), searchInput), countEl, h('p', { class: 'field__hint' }, T('reorderHint')), emptyBox, list);

  function refreshList() {
    const all = services();
    const shown = filtered();
    // the rows are redrawn on every change; put the keyboard focus back on the control it was on
    const a = document.activeElement;
    const row = a && list.contains(a) ? a.closest('li.row') : null;
    const again = row && a.closest('.pr-row') ? { key: row.dataset.key, sel: a.classList.contains('pr-row__main') ? '.pr-row__main' : '.pr-row .btn' } : null;
    emptyBox.hidden = all.length > 0;
    list.hidden = all.length === 0;
    countEl.hidden = all.length === 0;
    countEl.textContent = T('count', { shown: num(shown.length), total: num(all.length) });
    list.update(shown);
    if (again) list.querySelector(`li.row[data-key="${CSS.escape(again.key)}"] ${again.sel}`)?.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- selection and editor
  const editorHost = h('div', { class: 'pr-editorhost' });
  const noSelection = emptyState({ title: T('pick'), text: T('pickText'), icon: 'tag' });

  function choose(id, scroll = false) {
    selectedId = id;
    refreshList();
    ensureEditor();
    const stacked = editorHost.getBoundingClientRect().top > listCard.getBoundingClientRect().top + 40;
    if (scroll && stacked) editorHost.scrollIntoView({ block: 'start' });
  }

  function ensureEditor() {
    let at = selectedId === null ? -1 : indexOf(selectedId);
    if (at < 0 && services().length > 0) {
      at = Math.min(Math.max(0, editorKey ? Number(editorKey.split('@')[1]) : 0), services().length - 1);
      selectedId = services()[at].id;
    }
    if (at < 0) {
      selectedId = null;
      editorKey = '';
      if (editorHost.firstChild !== noSelection) replaceChildren(editorHost, noSelection);
      return;
    }
    const key = `${selectedId}@${at}`;
    if (key === editorKey && editorHost.firstChild && editorHost.firstChild !== noSelection) return;
    editorKey = key;
    replaceChildren(
      editorHost,
      buildItemEditor(ctx, at, {
        isAuto: (id) => autoIds.has(id),
        setAuto: (id, on) => (on ? autoIds.add(id) : autoIds.delete(id)),
        willRename: (next) => {
          if (autoIds.delete(selectedId)) autoIds.add(next);
          selectedId = next;
          editorKey = `${next}@${at}`;
        },
        duplicate: () => {
          const out = duplicateService(services(), indexOf(selectedId));
          if (!out) return;
          selectedId = out.id;
          content.set('services', out.services);
          ctx.toast(T('tCopied'), 'info');
        },
        remove: () => removeFlow(selectedId),
        fmt: num,
      }),
    );
  }

  function addService() {
    const all = services();
    if (all.length >= MAX_SERVICES) {
      ctx.toast(ctx.t({ en: 'The list is full ({n} services).', ar: 'القائمة ممتلئة ({n} خدمة).' }).replace('{n}', num(MAX_SERVICES)), 'warn');
      return;
    }
    const item = newService(all);
    query = '';
    searchInput.setValue('');
    autoIds.add(item.id);
    selectedId = item.id;
    content.set('services', [...all, item]);
    ctx.toast(T('tAdded'), 'success');
    const first = editorHost.querySelector('.pr-sec input[lang="en"]');
    if (first) {
      first.focus();
      first.select();
    }
    editorHost.scrollIntoView({ block: 'nearest' });
  }

  async function removeFlow(id) {
    const at = indexOf(id);
    if (at < 0) return;
    const plan = removeService(services(), id);
    const target = plan.removed;
    const names = plan.cleaned.map((c) => nameOf(services().find((s) => s.id === c)));
    const body = h('div', { class: 'pr-confirm' }, h('p', null, T('delText')), names.length ? h('p', { class: 'pr-confirm__warn' }, T('delRequired', { names: names.join(', ') })) : null, plan.dissolved.map((g) => h('p', { class: 'pr-confirm__warn' }, T('delGroup', { name: g }))));
    const ok = await ctx.confirm({ title: T('delTitle', { name: nameOf(target) }), message: body, confirmLabel: T('delConfirm'), danger: true });
    if (!ok || !alive) return;
    const rest = plan.services;
    const next = rest[Math.min(at, rest.length - 1)];
    if (selectedId === id) selectedId = next ? next.id : null;
    content.set('services', rest);
    ctx.toast(T('tDeleted', { name: nameOf(target) }), 'info', { action: { label: T('tUndo'), onClick: () => content.undo() } });
  }

  // ---------------------------------------------------------------- assemble
  const preview = createCustomerPreview(ctx);
  const previewCard = card({ title: T('cpTitle'), description: T('cpDesc'), className: 'pr-preview' }, preview.el);
  const openSite = button(T('openSite'), { kind: 'secondary', icon: 'eye', onClick: () => ctx.preview.open() });
  const globalCard = createGlobalPanel(ctx);
  const jump = (el) => () => el.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const jumps = [button(T('cpTitle'), { kind: 'ghost', icon: 'layout', onClick: jump(previewCard) }), button(T('gTitle'), { kind: 'ghost', icon: 'settings', onClick: jump(globalCard) }), openSite];

  root.append(
    pageHeader({ title: T('title'), description: T('desc'), actions: jumps }),
    changes,
    h('div', { class: 'pr-layout' }, listCard, editorHost),
    previewCard,
    globalCard,
  );

  const off = content.subscribe(() => {
    if (!alive) return;
    refreshList();
    ensureEditor();
    renderChanges();
  });
  refreshList();
  ensureEditor();
  renderChanges();

  return () => {
    alive = false;
    off();
    preview.destroy();
  };
}
