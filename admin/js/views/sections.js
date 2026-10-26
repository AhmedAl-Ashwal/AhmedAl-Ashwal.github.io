// Sections and navigation: order and show/hide the six sections, and the navigation label of each one.
// Hero (first) and footer (last) are fixed.
import { badge, bindContent, button, card, h, icon, listEditor, toggle } from '../ui.js';
import { hidesEstimator, normalizeSections, reorderSections, sectionRows, setSectionVisible } from '../lib/content-ops.js';
import { biText, createT, startView } from '../lib/content-ui.js';

export const meta = { id: 'sections', group: 'content', title: { en: 'Sections and navigation', ar: 'الأقسام والتنقل' }, order: 90, icon: 'layout' };

export function mount(root, ctx) {
  const { content } = ctx;
  const T = createT(ctx);
  const { SECTION_IDS } = ctx.schema;
  const pick = (pair) => (pair ? pair[ctx.lang] || pair.en || pair.ar || '' : '');
  const rowsNow = () => normalizeSections(content.get('sections'));
  const label = (id) => pick(content.get(`nav.${id}`)) || T(`sec.name.${id}`);

  startView(root, ctx, T, { title: ctx.t(meta.title), description: T('sec.desc'), prefixes: ['sections', 'nav'] });

  const warn = h('div', { class: 'cwarn', role: 'status', hidden: true }, icon('alert', { size: 18 }), h('p', null, T('sec.servicesWarn')));

  const renderItem = (item) => {
    const sw = toggle({
      checked: item.visible,
      label: T('sec.visible'),
      onChange: (v) => content.set('sections', setSectionVisible(rowsNow(), item.id, v)),
    });
    const note = h('p', { class: 'field__hint', hidden: true }, T('sec.servicesNote'));
    const box = h('div', { class: 'field field--switch' }, sw, note);
    bindContent(content, box, () => {
      const cur = rowsNow().find((s) => s.id === item.id);
      sw.setValue(cur ? cur.visible : true);
      note.hidden = !(item.id === 'services' && cur && !cur.visible);
    });
    return h('div', { class: 'cstack' }, box, biText(ctx, `nav.${item.id}`, { label: T('sec.navLabel'), hint: T('sec.navHint') }));
  };

  const list = listEditor({
    items: rowsNow(),
    keyOf: (s) => s.id,
    collapsible: false,
    label: T('sec.order'),
    renderItem,
    rowTitle: (s) => h('span', { class: 'ctitle' }, h('span', { class: 'ctitle__text' }, label(s.id)), h('code', { class: 'mono' }, s.id), s.visible ? null : badge(T('sec.hidden'), 'warn')),
    onMove: (from, to) => content.set('sections', reorderSections(rowsNow(), from, to)),
  });

  const fixedRow = (id) => {
    const link = id === 'hero' && ctx.hasView('hero') ? h('a', { href: '#/hero', class: 'small' }, T('sec.editHero')) : null;
    return h('div', { class: 'cfixed' }, icon('lock', { size: 16 }), h('span', { class: 'cfixed__name' }, T(`sec.name.${id}`)), h('code', { class: 'mono' }, id), badge(id === 'hero' ? T('sec.first') : T('sec.last')), link);
  };

  const navPreview = h('ol', { class: 'cnav', 'aria-label': T('sec.navPreview') });

  const restore = button(T('sec.restore'), {
    icon: 'refresh',
    onClick: () => {
      content.set('sections', SECTION_IDS.map((id) => ({ id, visible: true })));
      ctx.toast(T('sec.restored'), 'info', { action: { label: ctx.tr('app.undo'), onClick: () => content.undo() } });
    },
  });

  const order = card({ title: T('sec.order'), description: T('sec.orderDesc'), actions: restore }, warn, fixedRow('hero'), list, fixedRow('footer'));
  const navCard = card({ title: T('sec.navPreview'), description: T('sec.navPreviewDesc') }, navPreview);
  root.append(h('div', { class: 'cstack' }, order, navCard));

  bindContent(content, root, () => {
    const rows = rowsNow();
    list.update(rows);
    warn.hidden = !hidesEstimator(content.get('sections'));
    navPreview.replaceChildren(
      ...sectionRows(content.get('sections'))
        .filter((r) => !r.fixed && r.visible)
        .map((r) => h('li', { class: 'cnav__item' }, label(r.id))),
    );
    if (!navPreview.children.length) navPreview.append(h('li', { class: 'muted' }, T('sec.navEmpty')));
  });
}
