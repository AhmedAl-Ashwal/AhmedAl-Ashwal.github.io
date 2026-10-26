// Skills and domains: the domains list, and the skills grouped by domain. Deleting a skill that projects use asks first and
// removes it from their stacks; a domain that still has skills cannot be deleted until they are moved.
import { arrayMove, badge, bindContent, boundToggle, button, card, dialog, field, h, listEditor, select, textInput } from '../ui.js';
import { addDomain, addSkill, moveDomainSkills, normalizeSearch, projectsUsingSkill, removeDomain, removeSkill, skillsInDomain } from '../lib/content-ops.js';
import { biText, createT, grid, infoRow, openRow, searchBox, startView, tagPath } from '../lib/content-ui.js';

export const meta = { id: 'skills', group: 'content', title: { en: 'Skills and domains', ar: 'المهارات والمجالات' }, order: 40, icon: 'tools' };

export function mount(root, ctx) {
  const { content, fmt } = ctx;
  const T = createT(ctx);
  const doc = () => content.get();
  const pick = (pair) => (pair ? pair[ctx.lang] || pair.en || pair.ar || '' : '');
  const n = (v) => fmt.number(v);
  /** One undo step for a change that touches several parts of the document. */
  const apply = (next) => content.set('', next);
  const undoToast = (message) => ctx.toast(message, 'info', { action: { label: ctx.tr('app.undo'), onClick: () => content.undo() } });
  let query = '';

  startView(root, ctx, T, { title: ctx.t(meta.title), description: T('skills.desc'), prefixes: ['domains', 'skills'], reveal: (path) => reveal(path) });

  // ---- inline "add" form: English name, Arabic name, button
  function addForm({ enPlaceholder, arPlaceholder, submit, requireAr, onAdd }) {
    const en = textInput({ lang: 'en', placeholder: enPlaceholder, ariaLabel: enPlaceholder, maxLength: 160 });
    const ar = textInput({ lang: 'ar', placeholder: arPlaceholder, ariaLabel: arPlaceholder, maxLength: 160 });
    const err = h('p', { class: 'field__error', hidden: true, role: 'alert' });
    const form = h('form', { class: 'cadd', novalidate: true }, h('div', { class: 'cadd__inputs' }, en, ar), button(submit, { type: 'submit', icon: 'plus' }), err);
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const e = en.value.trim();
      const a = ar.value.trim();
      if (!e || (requireAr && !a)) {
        err.textContent = requireAr ? T('skills.needBoth') : T('skills.needName');
        err.hidden = false;
        (e ? ar : en).focus();
        return;
      }
      err.hidden = true;
      onAdd(e, a);
      en.setValue('');
      ar.setValue('');
      en.focus();
    });
    return form;
  }

  // ---- a domain picker whose options follow the domains list
  function domainSelect(path, label) {
    const sel = select({ options: [], value: content.get(path) || '', onChange: (v) => content.set(path, v), ariaLabel: label });
    const f = tagPath(field(label, sel), path);
    let shown = '';
    bindContent(content, f, () => {
      const cur = content.get(path) || '';
      const domains = doc().domains || [];
      const opts = domains.map((d) => [d.id, pick(d.label) || d.id]);
      if (cur && !domains.some((d) => d.id === cur)) opts.push([cur, `${cur} (${T('skills.missing')})`]);
      const key = JSON.stringify(opts);
      if (key !== shown) {
        shown = key;
        sel.select.replaceChildren(...opts.map(([v, l]) => h('option', { value: v }, l)));
      }
      sel.setValue(cur);
      const err = content.issues(path).errors[0];
      f.setError(err ? err.message : '');
    });
    return f;
  }

  // ---- domains
  const domainItems = () => doc().domains || [];
  const countBadge = (id) => badge(T('skills.count', { n: n(skillsInDomain(doc(), id).length) }), skillsInDomain(doc(), id).length ? 'neutral' : 'warn');

  function moveDialog(domain) {
    const others = domainItems().filter((d) => d.id !== domain.id);
    const count = skillsInDomain(doc(), domain.id).length;
    const sel = select({ options: others.map((d) => ({ value: d.id, label: pick(d.label) || d.id })), value: others[0] ? others[0].id : '', ariaLabel: T('skills.moveTo') });
    const body = h('div', { class: 'cstack' }, h('p', { class: 'dlg__text' }, T('skills.moveText', { name: pick(domain.label), n: n(count) })), others.length ? field(T('skills.moveTo'), sel) : h('p', { class: 'muted' }, T('skills.noOther')));
    dialog({
      title: T('skills.moveTitle'),
      size: 'sm',
      body,
      actions: [
        { label: ctx.tr('ui.cancel'), value: false },
        ...(others.length && count
          ? [
              {
                label: T('skills.moveAction'),
                kind: 'primary',
                onClick: () => {
                  const r = moveDomainSkills(doc(), domain.id, sel.select.value);
                  if (!r.ok) return false;
                  apply(r.doc);
                  const to = others.find((d) => d.id === sel.select.value);
                  ctx.toast(T('skills.moved', { n: n(r.moved), to: pick(to && to.label) }), 'success');
                  return undefined;
                },
              },
            ]
          : []),
      ],
    });
  }

  async function deleteDomain(i) {
    const d = domainItems()[i];
    if (!d) return;
    const r = removeDomain(doc(), d.id);
    if (!r.ok && r.reason === 'has-skills') {
      const others = domainItems().filter((x) => x.id !== d.id);
      const names = r.skills.slice(0, 5).map((id) => pick((doc().skills.find((s) => s.id === id) || {}).name) || id);
      const body = h('div', { class: 'cstack' }, h('p', { class: 'dlg__text' }, T('skills.blocked', { name: pick(d.label), n: n(r.skills.length) })), h('p', { class: 'muted small' }, names.join(', ') + (r.skills.length > 5 ? ` +${n(r.skills.length - 5)}` : '')), others.length ? null : h('p', { class: 'muted' }, T('skills.noOther')));
      const dlg = dialog({
        title: T('skills.blockedTitle'),
        size: 'sm',
        body,
        actions: [{ label: ctx.tr('ui.cancel'), value: false }, ...(others.length ? [{ label: T('skills.moveBtn'), kind: 'primary', value: true }] : [])],
      });
      if ((await dlg.result) === true) moveDialog(d);
      return;
    }
    if (!r.ok) return;
    const ok = await ctx.confirm({ title: T('skills.delDomain'), message: T('skills.delDomainText', { name: pick(d.label) }), confirmLabel: ctx.tr('ui.remove'), danger: true });
    if (ok) {
      apply(r.doc);
      undoToast(T('skills.deleted', { name: pick(d.label) }));
    }
  }

  const renderDomain = (d, i) => {
    const info = h('div', { class: 'cinfo-row' }, infoRow('ID', h('code', { class: 'mono' }, d.id)));
    const moveBtn = button(T('skills.moveBtn'), { onClick: () => moveDialog(domainItems()[i] || d) });
    bindContent(content, info, () => {
      const c = skillsInDomain(doc(), d.id).length;
      moveBtn.hidden = c === 0 || domainItems().length < 2;
    });
    return h('div', { class: 'cstack' }, biText(ctx, `domains.${i}.label`, { label: T('skills.domainName') }), biText(ctx, `domains.${i}.summary`, { label: T('skills.domainSummary'), multiline: true, rows: 3 }), info, h('div', { class: 'btn-row' }, moveBtn));
  };
  const domainList = listEditor({
    items: domainItems(),
    keyOf: (d, i) => `${d.id}@${i}`,
    collapsible: true,
    label: T('skills.domains'),
    emptyText: T('skills.noDomains'),
    renderItem: renderDomain,
    rowTitle: (d) => h('span', { class: 'ctitle' }, h('span', { class: 'ctitle__text' }, pick(d.label) || d.id), countBadge(d.id)),
    onMove: (from, to) => content.set('domains', arrayMove(domainItems(), from, to)),
    onRemove: deleteDomain,
  });
  const domainAdd = addForm({
    enPlaceholder: T('skills.newDomainEn'),
    arPlaceholder: T('skills.newDomainAr'),
    submit: T('skills.addDomain'),
    requireAr: true,
    onAdd: (en, ar) => {
      const r = addDomain(doc(), { en, ar });
      apply(r.doc);
      ctx.toast(T('skills.addedDomain', { name: en }), 'success', { timeout: 2500 });
    },
  });
  const domainsCard = card({ title: T('skills.domains'), description: T('skills.domainsDesc') }, domainList, domainAdd);

  // ---- skills, grouped by domain
  async function deleteSkill(item) {
    const used = projectsUsingSkill(doc(), item.id);
    const label = pick(item.name) || item.id;
    if (used.length) {
      const names = used.slice(0, 4).map((p) => pick(p.name) || p.id).join(', ') + (used.length > 4 ? ` +${n(used.length - 4)}` : '');
      const ok = await ctx.confirm({ title: T('skills.delSkill'), message: T('skills.delSkillUsed', { name: label, n: n(used.length), projects: names }), confirmLabel: ctx.tr('ui.remove'), danger: true });
      if (!ok) return;
    }
    const r = removeSkill(doc(), item.id);
    apply(r.doc);
    undoToast(r.usedBy.length ? T('skills.deletedFrom', { name: label, n: n(r.usedBy.length) }) : T('skills.deleted', { name: label }));
  }

  const renderSkill = (item) => {
    const p = `skills.${item.gi}`;
    const usage = h('span');
    const info = infoRow(T('skills.usage'), usage);
    bindContent(content, info, () => {
      const c = projectsUsingSkill(doc(), item.id).length;
      usage.textContent = c ? T('skills.usedBy', { n: n(c) }) : T('skills.unused');
    });
    return h(
      'div',
      { class: 'cstack' },
      biText(ctx, `${p}.name`, { label: T('skills.name') }),
      grid(2, domainSelect(`${p}.domain`, T('skills.domain')), boundToggle(content, `${p}.extra`, { label: T('skills.extra'), hint: T('skills.extraHint') })),
      h('div', { class: 'cinfo-row' }, infoRow('ID', h('code', { class: 'mono' }, item.id)), info),
    );
  };

  const groupsHost = h('div', { class: 'cstack' });
  const groups = new Map(); // domain id ('' = unassigned) -> { el, list, items, title, badge }
  let sig = null;

  function buildGroup(domainId) {
    const g = { items: [] };
    g.title = h('span', null);
    g.badge = h('span', { class: 'cgroup__count' });
    g.list = listEditor({
      items: [],
      keyOf: (it) => `${it.id}@${it.gi}`,
      collapsible: true,
      label: T('skills.skills'),
      emptyText: T('skills.noSkills'),
      renderItem: renderSkill,
      rowTitle: (it) => h('span', { class: 'ctitle' }, h('span', { class: 'ctitle__text' }, pick(it.name) || it.id), it.extra ? badge(T('skills.extraBadge')) : null),
      onMove: (from, to) => {
        const a = g.items[from];
        const b = g.items[to];
        if (a && b) content.set('skills', arrayMove(doc().skills, a.gi, b.gi));
      },
      onRemove: (i) => g.items[i] && deleteSkill(g.items[i]),
    });
    const add =
      domainId === ''
        ? h('p', { class: 'muted small' }, T('skills.unassignedHint'))
        : addForm({
            enPlaceholder: T('skills.newSkillEn'),
            arPlaceholder: T('skills.newSkillAr'),
            submit: T('skills.addSkill'),
            requireAr: false,
            onAdd: (en, ar) => {
              const r = addSkill(doc(), { en, ar, domain: domainId });
              apply(r.doc);
              ctx.toast(T('skills.addedSkill', { name: en }), 'success', { timeout: 2500 });
            },
          });
    g.el = h('section', { class: 'cgroup' }, h('header', { class: 'cgroup__head' }, h('h3', { class: 'cgroup__title' }, g.title), g.badge), g.list, add);
    return g;
  }

  function renderGroups() {
    const d = doc();
    const domains = d.domains || [];
    const skills = d.skills || [];
    const ids = domains.map((x) => x.id);
    const orphan = skills.some((s) => !ids.includes(s.domain));
    const nextSig = ids.join('|') + (orphan ? '|?' : '');
    if (nextSig !== sig) {
      sig = nextSig;
      groups.clear();
      const order = [...ids, ...(orphan ? [''] : [])];
      for (const id of order) groups.set(id, buildGroup(id));
      groupsHost.replaceChildren(...[...groups.values()].map((g) => g.el));
    }
    const q = normalizeSearch(query);
    const match = (s) => !q || q.split(' ').every((w) => normalizeSearch(`${s.id} ${s.name && s.name.en} ${s.name && s.name.ar}`).includes(w));
    let shown = 0;
    for (const [id, g] of groups) {
      const dom = domains.find((x) => x.id === id);
      g.title.textContent = id === '' ? T('skills.unassigned') : pick(dom && dom.label) || id;
      const all = skills.map((s, gi) => ({ ...s, gi })).filter((s) => (id === '' ? !ids.includes(s.domain) : s.domain === id));
      g.items = all.filter(match);
      g.badge.textContent = q ? T('skills.matches', { n: n(g.items.length), total: n(all.length) }) : T('skills.count', { n: n(all.length) });
      g.list.update(g.items);
      g.el.hidden = Boolean(q) && g.items.length === 0;
      shown += g.items.length;
    }
    noMatch.hidden = !q || shown > 0;
  }

  const filter = searchBox({
    placeholder: T('skills.filter'),
    ariaLabel: T('skills.filter'),
    onInput: (v) => {
      query = v;
      renderGroups();
    },
  });
  const noMatch = h('p', { class: 'muted', hidden: true }, T('skills.noMatch'));
  const skillsCard = card({ title: T('skills.skills'), description: T('skills.skillsDesc'), actions: filter }, groupsHost, noMatch);

  root.append(h('div', { class: 'cstack' }, domainsCard, skillsCard));
  bindContent(content, root, () => {
    domainList.update(domainItems());
    renderGroups();
  });

  function reveal(path) {
    const m = /^(domains|skills)\.(\d+)/.exec(path);
    if (!m) return;
    const d = doc();
    if (m[1] === 'domains') {
      const dom = (d.domains || [])[Number(m[2])];
      if (dom) openRow(domainsCard, `${dom.id}@${m[2]}`);
      return;
    }
    const s = (d.skills || [])[Number(m[2])];
    if (!s) return;
    if (query) {
      query = '';
      filter.input.setValue('');
      renderGroups();
    }
    openRow(skillsCard, `${s.id}@${m[2]}`);
  }
}
