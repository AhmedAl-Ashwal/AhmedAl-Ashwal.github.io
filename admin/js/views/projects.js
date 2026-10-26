// Projects: a searchable list (reorder, duplicate, delete, show or hide) and a per-project editor with highlights,
// a stack picker limited to the skills that exist, and the case-study detail.
import { badge, bindContent, boundText, boundToggle, button, card, emptyState, h, icon, listEditor } from '../ui.js';
import { duplicateProject, moveItem, newProject, normalizeSearch, projectMatches, toggleStack, unknownStackIds } from '../lib/content-ops.js';
import { biText, createT, grid, limitMeter, pairListEditor, searchBox, startView, tagPath } from '../lib/content-ui.js';

export const meta = { id: 'projects', group: 'content', title: { en: 'Projects', ar: 'المشاريع' }, order: 50, icon: 'folder' };

let lastSelected = null; // survives the remount that a language switch causes

export function mount(root, ctx) {
  const { content, fmt } = ctx;
  const T = createT(ctx);
  const { LIMITS } = ctx.schema;
  const doc = () => content.get();
  const projects = () => doc().projects || [];
  const pick = (pair) => (pair ? pair[ctx.lang] || pair.en || pair.ar || '' : '');
  const n = (v) => fmt.number(v);
  let selectedId = lastSelected;
  let query = '';
  let editorSig = null;

  startView(root, ctx, T, { title: ctx.t(meta.title), description: T('proj.desc'), prefixes: ['projects'], reveal });

  const text = (path, opts) => tagPath(boundText(content, path, opts), path);
  const undoToast = (message) => ctx.toast(message, 'info', { action: { label: ctx.tr('app.undo'), onClick: () => content.undo() } });

  // ================================================================ list pane
  const listPane = h('div', { class: 'cstack' });
  const emptyHost = h('div', { hidden: true });
  const noMatch = h('p', { class: 'muted', hidden: true }, T('proj.noMatch'));
  const countEl = h('span', { class: 'muted small' });

  function addProject() {
    const ps = projects();
    if (ps.length >= LIMITS.projects) {
      ctx.toast(T('proj.limit', { n: n(LIMITS.projects) }), 'warn');
      return;
    }
    const p = newProject(ps);
    content.set(`projects.${ps.length}`, p);
    query = '';
    search.input.setValue('');
    openProject(p.id);
    ctx.toast(T('proj.added'), 'info');
  }

  const search = searchBox({
    placeholder: T('proj.search'),
    ariaLabel: T('proj.search'),
    onInput: (v) => {
      query = v;
      applyFilter();
    },
  });
  const addBtn = button(T('proj.add'), { kind: 'primary', icon: 'plus', onClick: addProject });

  const renderRow = (item, i) => {
    const p = `projects.${i}`;
    const metaLine = h('p', { class: 'cproj__meta muted small' });
    const edit = button(T('proj.edit'), { icon: 'edit', onClick: () => openProject(item.id) });
    bindContent(content, metaLine, () => {
      const pr = projects()[i];
      if (!pr) return;
      metaLine.textContent = [pick(pr.sector), pick(pr.role), pr.years, T('proj.stackCount', { n: n((pr.stack || []).length) })].filter(Boolean).join(' · ');
    });
    return h('div', { class: 'cproj' }, metaLine, h('div', { class: 'cproj__actions' }, boundToggle(content, `${p}.visible`, { label: T('proj.visible') }), edit));
  };

  const list = listEditor({
    items: projects(),
    collapsible: false,
    label: T('proj.list'),
    emptyText: T('proj.none'),
    max: LIMITS.projects,
    renderItem: renderRow,
    rowTitle: (pr) =>
      h('span', { class: 'ctitle' }, pr.code ? h('code', { class: 'mono' }, pr.code) : null, h('span', { class: 'ctitle__text' }, pick(pr.name) || pr.id), pr.visible === false ? badge(T('proj.hidden'), 'warn') : null),
    onMove: (from, to) => content.set('projects', moveItem(projects(), from, to)),
    onDuplicate: (i) => {
      const r = duplicateProject(projects(), i);
      if (!r.id) return;
      content.set('projects', r.projects);
      ctx.toast(T('proj.duplicated'), 'success', { timeout: 2500 });
    },
    onRemove: async (i) => {
      const pr = projects()[i];
      if (!pr) return;
      const ok = await ctx.confirm({ title: T('proj.delete'), message: T('proj.deleteText', { name: pick(pr.name) || pr.id }), confirmLabel: ctx.tr('ui.remove'), danger: true });
      if (!ok) return;
      content.set('projects', projects().filter((_, k) => k !== i));
      undoToast(T('proj.deleted', { name: pick(pr.name) || pr.id }));
    },
  });

  /** Hide rows that do not match the search, and freeze the order while searching (the list is then partial). */
  function applyFilter() {
    const ps = projects();
    const rows = [...list.querySelectorAll('li.row')];
    let shown = 0;
    rows.forEach((row, i) => {
      const hit = !ps[i] || projectMatches(ps[i], query);
      row.hidden = !hit;
      if (hit) shown++;
      const up = row.querySelector('[data-action="up"]');
      const down = row.querySelector('[data-action="down"]');
      const grip = row.querySelector('.row__grip');
      if (up) up.disabled = Boolean(query) || i === 0;
      if (down) down.disabled = Boolean(query) || i === rows.length - 1;
      if (grip) grip.disabled = Boolean(query) || rows.length < 2;
    });
    noMatch.hidden = !(query && ps.length > 0 && shown === 0);
    countEl.textContent = query ? T('proj.shown', { n: n(shown), total: n(ps.length) }) : T('proj.total', { n: n(ps.length) });
  }

  emptyHost.append(emptyState({ title: T('proj.none'), text: T('proj.noneText'), action: { label: T('proj.add'), onClick: addProject }, icon: 'folder' }));
  listPane.append(h('div', { class: 'ctoolbar' }, search, addBtn), h('div', { class: 'ctoolbar__meta' }, countEl), list, noMatch, emptyHost);

  // ================================================================ editor pane
  const editorPane = h('div', { class: 'cstack', hidden: true });

  function openProject(id) {
    selectedId = id;
    lastSelected = id;
    sync();
    root.scrollIntoView({ block: 'start' });
    const title = editorPane.querySelector('.ceditor__title');
    if (title) title.focus({ preventScroll: true });
  }
  function closeEditor() {
    selectedId = null;
    lastSelected = null;
    sync();
    const btn = list.querySelector('.cproj button');
    if (btn) btn.focus({ preventScroll: true });
  }

  function stackPicker(idx) {
    const path = `projects.${idx}.stack`;
    const skillsNow = () => doc().skills || [];
    const stackNow = () => content.get(path) || [];
    let q = '';
    let catSig = null;
    const selected = h('ul', { class: 'cchips', 'aria-label': T('proj.stackPicked') });
    const empty = h('p', { class: 'muted small' }, T('proj.stackEmpty'));
    const catalog = h('div', { class: 'cpick' });
    const errors = h('div', { class: 'cpicker__errors' });
    const countEl2 = h('span', { class: 'muted small' });
    const filter = searchBox({
      placeholder: T('proj.stackFilter'),
      ariaLabel: T('proj.stackFilter'),
      onInput: (v) => {
        q = normalizeSearch(v);
        applyFilter();
      },
    });
    const chips = new Map();

    const toggleSkill = (id) => {
      const r = toggleStack(skillsNow(), stackNow(), id);
      if (!r.ok) {
        ctx.toast(r.reason === 'unknown' ? T('proj.stackUnknown') : r.reason === 'full' ? T('proj.stackFull', { n: n(LIMITS.stack) }) : T('proj.stackDup'), 'warn');
        return;
      }
      content.set(path, r.stack);
    };

    function applyFilter() {
      for (const g of catalog.querySelectorAll('.cpick__group')) {
        let any = false;
        for (const b of g.querySelectorAll('.cchip')) {
          const hit = !q || q.split(' ').every((w) => b.dataset.q.includes(w));
          b.hidden = !hit;
          if (hit) any = true;
        }
        g.hidden = !any;
      }
    }

    function buildCatalog() {
      chips.clear();
      const domains = doc().domains || [];
      const skills = skillsNow();
      const byDomain = new Map(domains.map((d) => [d.id, []]));
      const rest = [];
      for (const s of skills) (byDomain.has(s.domain) ? byDomain.get(s.domain) : rest).push(s);
      const groupEl = (title, list) =>
        list.length === 0
          ? null
          : h(
              'fieldset',
              { class: 'cpick__group' },
              h('legend', { class: 'cpick__legend' }, title),
              h(
                'div',
                { class: 'cpick__chips' },
                list.map((s) => {
                  const b = h('button', { type: 'button', class: 'cchip', 'aria-pressed': 'false', 'data-id': s.id, 'data-q': normalizeSearch(`${s.id} ${s.name && s.name.en} ${s.name && s.name.ar}`), onclick: () => toggleSkill(s.id) }, h('span', { class: 'cchip__text' }, pick(s.name) || s.id));
                  chips.set(s.id, b);
                  return b;
                }),
              ),
            );
      catalog.replaceChildren(...domains.map((d) => groupEl(pick(d.label) || d.id, byDomain.get(d.id))).filter(Boolean), ...(rest.length ? [groupEl(T('skills.unassigned'), rest)] : []));
      applyFilter();
    }

    const wrap = h('fieldset', { class: 'cpicker' }, h('legend', { class: 'sr-only' }, T('proj.stack')), h('p', { class: 'field__hint' }, T('proj.stackHint')), h('div', { class: 'cpicker__bar' }, countEl2), selected, empty, filter, catalog, errors);
    tagPath(wrap, path);

    bindContent(content, wrap, () => {
      const skills = skillsNow();
      const sig = JSON.stringify([(doc().domains || []).map((d) => [d.id, d.label]), skills.map((s) => [s.id, s.name, s.domain])]);
      if (sig !== catSig) {
        catSig = sig;
        buildCatalog();
      }
      const stack = stackNow();
      const bad = new Set(unknownStackIds(skills, stack));
      for (const [id, b] of chips) {
        const on = stack.includes(id);
        b.setAttribute('aria-pressed', String(on));
        b.disabled = !on && stack.length >= LIMITS.stack;
      }
      selected.replaceChildren(
        ...stack.map((id) => {
          const sk = skills.find((s) => s.id === id);
          const isBad = bad.has(id);
          const b = h(
            'button',
            { type: 'button', class: ['cchip', 'is-on', isBad && 'is-bad'], title: isBad ? T('proj.stackBad') : T('proj.stackRemove'), 'aria-label': `${T('proj.stackRemove')}: ${sk ? pick(sk.name) : id}`, onclick: () => {
              toggleSkill(id);
              filter.input.focus();
            } },
            h('span', { class: 'cchip__text' }, sk ? pick(sk.name) : id),
            icon(isBad ? 'alert' : 'close', { size: 14 }),
          );
          return h('li', null, b);
        }),
      );
      empty.hidden = stack.length > 0;
      countEl2.textContent = T('proj.stackCount', { n: n(stack.length) });
      const errs = content.issues(path).errors;
      errors.replaceChildren(...errs.map((e) => h('p', { class: 'field__error' }, e.message)));
    });
    return wrap;
  }

  function buildEditor(idx) {
    const p = `projects.${idx}`;
    const project = projects()[idx];
    const back = button(T('proj.back'), { kind: 'ghost', icon: 'chevron', className: 'cback', onClick: closeEditor });
    const title = h('h2', { class: 'ceditor__title', tabindex: '-1' });
    const idLine = h('code', { class: 'mono' }, project.id);
    bindContent(content, title, () => {
      const pr = projects()[idx];
      title.textContent = pr ? pick(pr.name) || pr.id : '';
    });
    const head = h('div', { class: 'ceditor__head' }, back, h('div', { class: 'ceditor__id' }, title, idLine), boundToggle(content, `${p}.visible`, { label: T('proj.visible'), hint: T('proj.visibleHint') }));

    const basics = card(
      { title: T('proj.basics') },
      grid(2, text(`${p}.code`, { label: T('proj.code'), hint: T('proj.codeHint'), lang: 'en', placeholder: 'AA-ERP-01' }), text(`${p}.years`, { label: T('proj.years'), hint: T('proj.yearsHint'), lang: 'en', placeholder: '2024 -' })),
      biText(ctx, `${p}.name`, { label: T('proj.name') }),
      grid(1, biText(ctx, `${p}.sector`, { label: T('proj.sector') }), biText(ctx, `${p}.role`, { label: T('proj.role') })),
    );
    const summary = card({ title: T('proj.summary'), description: T('proj.summaryDesc') }, biText(ctx, `${p}.summary`, { label: T('proj.summary'), multiline: true, rows: 4, meter: limitMeter(LIMITS.paragraph) }));

    const hlPath = `${p}.highlights`;
    const hlNow = () => content.get(hlPath) || [];
    const hlList = listEditor({
      items: hlNow(),
      collapsible: false,
      label: T('proj.highlights'),
      emptyText: T('proj.highlightsNone'),
      addLabel: T('proj.highlightAdd'),
      max: LIMITS.highlights,
      renderItem: (_it, i) => grid(2, text(`${hlPath}.${i}.value`, { label: T('proj.hlValue'), hint: T('proj.hlValueHint'), lang: 'en', maxLength: 20, placeholder: '18' }), biText(ctx, `${hlPath}.${i}.label`, { label: T('proj.hlLabel') })),
      onAdd: () => content.set(hlPath, [...hlNow(), { value: '', label: { en: '', ar: '' } }]),
      onRemove: (i) => content.set(hlPath, hlNow().filter((_, k) => k !== i)),
      onMove: (from, to) => content.set(hlPath, moveItem(hlNow(), from, to)),
    });
    bindContent(content, hlList, () => hlList.update(hlNow()));
    const highlights = card({ title: T('proj.highlights'), description: T('proj.highlightsDesc', { n: n(LIMITS.highlights) }) }, tagPath(hlList, hlPath));

    const stack = card({ title: T('proj.stack') }, stackPicker(idx));

    const detail = card(
      { title: T('proj.detail'), description: T('proj.detailDesc') },
      biText(ctx, `${p}.detail.context`, { label: T('proj.context'), hint: T('proj.contextHint'), multiline: true, rows: 3, required: false, meter: limitMeter(LIMITS.paragraph) }),
      h('div', { class: 'cstack' }, h('h3', { class: 'csub' }, T('proj.built')), pairListEditor(ctx, T, `${p}.detail.built`, { label: T('proj.built'), addLabel: T('proj.lineAdd'), emptyText: T('proj.builtNone'), multiline: true })),
      h('div', { class: 'cstack' }, h('h3', { class: 'csub' }, T('proj.engineering')), pairListEditor(ctx, T, `${p}.detail.engineering`, { label: T('proj.engineering'), addLabel: T('proj.lineAdd'), emptyText: T('proj.engineeringNone'), multiline: true })),
    );
    editorPane.replaceChildren(head, basics, summary, highlights, stack, detail);
  }

  // ================================================================ keeping both panes in step
  function sync() {
    const ps = projects();
    let idx = selectedId ? ps.findIndex((pr) => pr.id === selectedId) : -1;
    if (selectedId && idx < 0) {
      selectedId = null;
      lastSelected = null;
      idx = -1;
    }
    listPane.hidden = idx >= 0;
    editorPane.hidden = idx < 0;
    if (idx >= 0) {
      const sig = `${selectedId}|${ps.map((pr) => pr.id).join(',')}`;
      if (sig !== editorSig) {
        editorSig = sig;
        buildEditor(idx);
      }
    } else editorSig = null;
    emptyHost.hidden = ps.length > 0;
    list.hidden = ps.length === 0;
  }

  root.append(listPane, editorPane);
  bindContent(content, root, () => {
    list.update(projects());
    applyFilter();
    sync();
  });

  function reveal(path) {
    const m = /^projects\.(\d+)/.exec(path);
    if (!m) return;
    const pr = projects()[Number(m[1])];
    if (pr && pr.id !== selectedId) {
      selectedId = pr.id;
      lastSelected = pr.id;
      sync();
    }
  }
}
