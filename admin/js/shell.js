// The signed-in layout: top bar (mark, view title, undo/redo, state, language, preview, Publish), left rail
// (a drawer on phones), main area for the views, and the preview panel.
import { GROUP_ORDER } from './views.js';
import { h, icon, keystone } from './ui.js';

const ICON_BY_ID = {
  overview: 'home',
  versions: 'history',
  profile: 'user',
  about: 'info',
  hero: 'spark',
  skills: 'tools',
  projects: 'folder',
  timeline: 'timeline',
  texts: 'text',
  sections: 'layout',
  seo: 'search',
  pricing: 'tag',
  themes: 'palette',
  analytics: 'chart',
  visitors: 'users',
  messages: 'mail',
  privacy: 'shield',
};

const PHONE_QUERY = '(max-width: 759px)';

/**
 * @param {{i18n: any, wc: any, scheme: any, preview: any, views: any[], getPublished: () => {published: boolean}, actions: {publish: () => void, review: () => void, signOut: () => void}}} deps
 */
export function buildShell({ i18n, wc, scheme, preview, views, getPublished, actions }) {
  const { tr, t } = i18n;
  const phone = window.matchMedia(PHONE_QUERY);
  const labels = []; // [el, () => string, attr] so a language switch can relabel without rebuilding (the preview iframe stays put)
  const label = (el, fn, attr = 'text') => {
    labels.push([el, fn, attr]);
    return el;
  };
  const setLabel = ([el, fn, attr]) => {
    const v = fn();
    if (attr === 'text') el.textContent = v;
    else el.setAttribute(attr, v);
  };

  // ---- top bar
  const menuBtn = h('button', { type: 'button', class: 'btn btn--ghost btn--icon topbar__menu', 'aria-controls': 'rail', 'aria-expanded': 'false' }, icon('menu', { size: 20 }));
  label(menuBtn, () => tr('app.menu'), 'aria-label');
  const viewTitle = h('span', { class: 'topbar__view' });
  const brandName = label(h('span', { class: 'brand__name' }), () => tr('app.title'));
  const brand = h('a', { class: 'brand', href: '#/overview' }, keystone({ size: 26 }), brandName);

  const undoBtn = h('button', { type: 'button', class: 'btn btn--ghost btn--icon', onclick: () => wc.undo() }, icon('undo', { flip: true }));
  const redoBtn = h('button', { type: 'button', class: 'btn btn--ghost btn--icon', onclick: () => wc.redo() }, icon('redo', { flip: true }));
  label(undoBtn, () => `${tr('app.undo')} (Ctrl+Z)`, 'title');
  label(undoBtn, () => tr('app.undo'), 'aria-label');
  label(redoBtn, () => `${tr('app.redo')} (Ctrl+Shift+Z)`, 'title');
  label(redoBtn, () => tr('app.redo'), 'aria-label');

  const chipBtn = h('button', { type: 'button', class: 'chip', onclick: () => actions.review() });
  const chipStatic = h('span', { class: 'chip' });
  const chipWrap = h('span', { class: 'chip-wrap' }, chipBtn, chipStatic);

  const langBtn = h('button', { type: 'button', class: 'btn btn--ghost topbar__lang', onclick: () => i18n.toggle() });
  label(langBtn, () => tr('app.lang'));
  label(langBtn, () => tr('app.langTitle'), 'title');
  label(langBtn, () => (i18n.lang === 'ar' ? 'en' : 'ar'), 'lang');

  const previewBtn = h('button', { type: 'button', class: 'btn btn--secondary preview-toggle', onclick: () => preview.toggle() }, icon('eye'), h('span', { class: 'btn__text' }));
  const publishBtn = h('button', { type: 'button', class: 'btn btn--primary publish-btn', onclick: () => actions.publish() }, icon('upload'), h('span', { class: 'btn__text' }));

  const toolsBox = h('div', { class: 'topbar__tools' }, langBtn);
  const actionsBox = h('div', { class: 'actions' }, undoBtn, redoBtn, chipWrap, previewBtn, publishBtn);
  const topbar = h('header', { class: 'topbar' }, menuBtn, brand, viewTitle, h('span', { class: 'topbar__spacer' }), toolsBox, actionsBox);

  // ---- rail
  const rail = h('nav', { class: 'rail', id: 'rail' });
  label(rail, () => tr('app.nav'), 'aria-label');
  const scroll = h('div', { class: 'rail__scroll' });
  const items = new Map();
  const groups = [...new Set(views.map((m) => m.meta.group || 'content'))].sort((a, b) => {
    const rank = (g) => (GROUP_ORDER.includes(g) ? GROUP_ORDER.indexOf(g) : GROUP_ORDER.indexOf('site') + 0.5);
    return rank(a) - rank(b);
  });
  for (const g of groups) {
    const list = h('ul', { class: 'rail__list' });
    for (const mod of views.filter((m) => (m.meta.group || 'content') === g)) {
      const { id } = mod.meta;
      const text = h('span', { class: 'rail__text' });
      label(text, () => t(mod.meta.title));
      const a = h('a', { class: 'rail__item', href: `#/${id}`, dataset: { view: id } }, icon(mod.meta.icon || ICON_BY_ID[id] || 'file', { size: 18 }), text);
      items.set(id, a);
      list.append(h('li', null, a));
    }
    const heading = h('h2', { class: ['rail__group', g === 'start' && 'rail__group--quiet'] });
    label(heading, () => {
      const key = `group.${g}`;
      const s = tr(key);
      return s === key ? g : s;
    });
    scroll.append(h('div', { class: 'rail__section' }, heading, list));
  }
  const schemeBtn = h('button', { type: 'button', class: 'rail__tool', onclick: () => scheme.toggle() });
  const schemeIcon = h('span', { class: 'rail__tool-icon' });
  const schemeText = h('span', { class: 'rail__text' });
  schemeBtn.append(schemeIcon, schemeText);
  const outBtn = h('button', { type: 'button', class: 'rail__tool', onclick: () => actions.signOut() }, icon('logout', { size: 18, flip: true }), label(h('span', { class: 'rail__text' }), () => tr('app.signOut')));
  rail.append(scroll, h('div', { class: 'rail__foot' }, schemeBtn, outBtn));
  const scrim = h('div', { class: 'scrim', hidden: true, onclick: () => setDrawer(false) });

  // ---- main
  const host = h('div', { class: 'main__inner' });
  const main = h('main', { class: 'main', id: 'main', tabindex: '-1' }, host);
  const skip = h('a', { class: 'skip', href: '#main', onclick: (ev) => {
    ev.preventDefault();
    main.focus();
  } });
  label(skip, () => tr('app.skip'));

  const el = h('div', { class: 'app', dataset: { preview: 'closed', drawer: 'closed' } }, skip, topbar, rail, scrim, main, preview.el);

  // ---- drawer (phones)
  function setDrawer(open) {
    const on = Boolean(open) && phone.matches;
    el.dataset.drawer = on ? 'open' : 'closed';
    menuBtn.setAttribute('aria-expanded', String(on));
    scrim.hidden = !on;
    main.inert = on;
    if (on) (rail.querySelector('[aria-current="page"]') || rail.querySelector('a'))?.focus();
  }
  menuBtn.addEventListener('click', () => setDrawer(el.dataset.drawer !== 'open'));
  rail.addEventListener('click', (ev) => {
    if (ev.target.closest('a.rail__item')) setDrawer(false);
  });
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && el.dataset.drawer === 'open') {
      setDrawer(false);
      menuBtn.focus();
    }
  });
  phone.addEventListener('change', () => setDrawer(false));

  // ---- state
  function refresh() {
    const check = wc.validate();
    const errs = check.errors.length;
    const dirty = wc.dirty;
    const published = getPublished().published;
    const state = errs ? 'invalid' : dirty ? 'dirty' : !published ? 'draft' : 'clean';
    const interactive = state === 'invalid' || state === 'dirty';
    const text = tr(`app.state.${state}`, { n: i18n.fmt.number(errs) });
    for (const node of [chipBtn, chipStatic]) {
      node.className = `chip chip--${state}`;
      node.textContent = text;
    }
    chipBtn.hidden = !interactive;
    chipStatic.hidden = interactive;
    chipBtn.title = state === 'invalid' ? tr('app.stateTitle.invalid') : '';
    undoBtn.disabled = !wc.canUndo;
    redoBtn.disabled = !wc.canRedo;
    const canPublish = !errs && (dirty || !published);
    publishBtn.disabled = !canPublish;
    publishBtn.title = errs ? tr('app.stateTitle.invalid') : '';
  }

  function refreshPreviewButton() {
    const open = preview.isOpen;
    el.dataset.preview = open ? 'open' : 'closed';
    previewBtn.setAttribute('aria-pressed', String(open));
    previewBtn.querySelector('.btn__text').textContent = open ? tr('app.previewHide') : tr('app.previewShow');
  }
  preview.onToggle(refreshPreviewButton);

  function refreshScheme() {
    const dark = scheme.effective === 'dark';
    schemeIcon.replaceChildren(icon(dark ? 'sun' : 'moon', { size: 18 }));
    schemeText.textContent = tr(dark ? 'app.schemeLight' : 'app.schemeDark');
  }
  scheme.subscribe(refreshScheme);

  function relabel() {
    labels.forEach(setLabel);
    publishBtn.querySelector('.btn__text').textContent = tr('app.publish');
    refreshPreviewButton();
    refreshScheme();
    refresh();
    preview.relabel();
    const activeId = [...items].find(([, a]) => a.getAttribute('aria-current'))?.[0];
    const active = views.find((m) => m.meta.id === activeId);
    viewTitle.textContent = active ? t(active.meta.title) : '';
  }

  return {
    el,
    host,
    scroller: main,
    refresh,
    relabel,
    closeDrawer: () => setDrawer(false),
    setActive(id) {
      for (const [key, a] of items) {
        if (key === id) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      }
      const mod = views.find((m) => m.meta.id === id);
      viewTitle.textContent = mod ? t(mod.meta.title) : '';
      document.title = `${mod ? t(mod.meta.title) : tr('app.title')} - ${tr('app.title')}`;
    },
  };
}
