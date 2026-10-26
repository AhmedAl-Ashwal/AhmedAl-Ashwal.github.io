// Timeline: the experience and education log, the courses and the spoken languages.
import { badge, bindContent, boundText, boundToggle, button, card, h, listEditor, toggle } from '../ui.js';
import { defaultEnd, moveItem, newLogEntry } from '../lib/content-ops.js';
import { biText, createT, grid, openRow, pairArrayEditor, pairListEditor, startView, tabView, tagPath } from '../lib/content-ui.js';

export const meta = { id: 'timeline', group: 'content', title: { en: 'Timeline', ar: 'المسار المهني' }, order: 60, icon: 'timeline' };

export function mount(root, ctx) {
  const { content } = ctx;
  const T = createT(ctx);
  const { LIMITS } = ctx.schema;
  const pick = (pair) => (pair ? pair[ctx.lang] || pair.en || pair.ar || '' : '');
  const logNow = () => content.get('log') || [];
  let tabs = null;

  startView(root, ctx, T, { title: ctx.t(meta.title), description: T('tl.desc'), prefixes: ['log', 'courses', 'languages'], reveal });

  const text = (path, opts) => tagPath(boundText(content, path, opts), path);

  // ---- log entries
  function renderEntry(_item, i) {
    const p = `log.${i}`;
    const entry = () => logNow()[i] || {};
    const from = text(`${p}.from`, { label: T('tl.from'), hint: T('tl.periodHint'), lang: 'en', placeholder: '2024-11', required: true });
    const to = text(`${p}.to`, { label: T('tl.to'), hint: T('tl.toHint'), lang: 'en', placeholder: '2025-06' });
    const ongoing = toggle({
      checked: entry().to === null || entry().to === undefined,
      label: T('tl.ongoing'),
      onChange: (on) => content.set(`${p}.to`, on ? null : defaultEnd(entry())),
    });
    bindContent(content, ongoing, () => {
      const on = entry().to === null || entry().to === undefined;
      ongoing.setValue(on);
      to.control.disabled = on;
    });
    return h(
      'div',
      { class: 'cstack' },
      grid(3, from, h('div', { class: 'field field--switch' }, ongoing), to),
      biText(ctx, `${p}.title`, { label: T('tl.title') }),
      biText(ctx, `${p}.org`, { label: T('tl.org') }),
      grid(2, boundToggle(content, `${p}.head`, { label: T('tl.head'), hint: T('tl.headHint') }), boundToggle(content, `${p}.edu`, { label: T('tl.edu'), hint: T('tl.eduHint') })),
      h('h3', { class: 'csub' }, T('tl.points')),
      pairListEditor(ctx, T, `${p}.points`, { label: T('tl.points'), addLabel: T('tl.pointAdd'), emptyText: T('tl.pointsNone'), multiline: true }),
    );
  }

  const logList = listEditor({
    items: logNow(),
    collapsible: true,
    label: T('tl.log'),
    emptyText: T('tl.logNone'),
    max: LIMITS.log,
    renderItem: renderEntry,
    rowTitle: (e) =>
      h(
        'span',
        { class: 'ctitle' },
        h('span', { class: 'mono ctitle__when' }, T('tl.range', { from: e.from || '?', to: e.to ? e.to : T('tl.present') })),
        h('span', { class: 'ctitle__text' }, pick(e.title) || T('tl.untitled')),
        e.head ? badge(T('tl.headBadge'), 'accent') : null,
        e.edu ? badge(T('tl.eduBadge')) : null,
      ),
    onMove: (from, to) => content.set('log', moveItem(logNow(), from, to)),
    onRemove: async (i) => {
      const e = logNow()[i];
      if (!e) return;
      const ok = await ctx.confirm({ title: T('tl.delete'), message: T('tl.deleteText', { name: pick(e.title) || e.from }), confirmLabel: ctx.tr('ui.remove'), danger: true });
      if (ok) {
        content.set('log', logNow().filter((_, k) => k !== i));
        ctx.toast(T('tl.deleted'), 'info', { action: { label: ctx.tr('app.undo'), onClick: () => content.undo() } });
      }
    },
  });

  function addEntry() {
    if (logNow().length >= LIMITS.log) {
      ctx.toast(T('tl.limit', { n: ctx.fmt.number(LIMITS.log) }), 'warn');
      return;
    }
    content.set('log', [newLogEntry(), ...logNow()]);
    requestAnimationFrame(() => {
      const row = openRow(logList, '#0');
      const first = row && row.querySelector('.row__body input');
      if (first) first.focus();
    });
  }

  const buildLog = () => {
    const el = h('div', { class: 'cstack' }, card({ title: T('tl.log'), description: T('tl.logDesc'), actions: button(T('tl.add'), { kind: 'primary', icon: 'plus', onClick: addEntry }) }, tagPath(logList, 'log')));
    bindContent(content, el, () => logList.update(logNow()));
    return el;
  };
  const buildCourses = () =>
    card({ title: T('tl.courses'), description: T('tl.coursesDesc') }, pairArrayEditor(ctx, T, 'courses', { label: T('tl.courses'), addLabel: T('tl.courseAdd'), emptyText: T('tl.coursesNone'), max: LIMITS.courses }));
  const buildLanguages = () =>
    card({ title: T('tl.languages'), description: T('tl.languagesDesc') }, pairArrayEditor(ctx, T, 'languages', { label: T('tl.languages'), addLabel: T('tl.languageAdd'), emptyText: T('tl.languagesNone'), max: LIMITS.languages }));

  tabs = tabView(
    'timeline',
    [
      { id: 'log', label: T('tl.tabLog'), build: buildLog },
      { id: 'courses', label: T('tl.tabCourses'), build: buildCourses },
      { id: 'languages', label: T('tl.tabLanguages'), build: buildLanguages },
    ],
    { ariaLabel: T('tl.tabs') },
  );
  root.append(tabs.bar, tabs.panels);

  function reveal(path) {
    const m = /^(log|courses|languages)(?:\.(\d+))?/.exec(path);
    if (!m) return;
    tabs.select(m[1]);
    if (m[1] === 'log' && m[2] !== undefined) openRow(logList, `#${m[2]}`);
  }
}
