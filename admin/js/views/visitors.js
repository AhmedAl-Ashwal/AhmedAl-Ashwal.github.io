// Visitors: a searchable, pageable table of visitors, a log of recent visits, a detail dialog per visitor
// with erase, and CSV/JSON export. Data: GET|DELETE /api/admin/visitors (see api/admin/visitors.mjs).
import { badge, button, dialog, emptyState, errorState, field, h, pageHeader, select, skeleton, table, textInput } from '../ui.js';
import { barList, copyText, descList, ensureInsightsCss, exportButtons, timeEl, viewToggle } from '../lib/insights-dom.js';
import { formatDuration, labelFor, pageInfo, themeNameMap, visitEntryModel, visitMatches, visitorRowModel, countryLabel } from '../lib/insights-format.js';
import { createText } from '../lib/insights-strings.js';

export const meta = { id: 'visitors', group: 'insights', title: { en: 'Visitors', ar: 'الزوار' }, order: 1, icon: 'users' };

const LIMITS = ['25', '50', '100'];
const list = (v) => (Array.isArray(v) ? v : []);

export async function mount(root, ctx) {
  await ensureInsightsCss();
  const tx = createText(ctx);
  const { api, fmt } = ctx;
  const lang = ctx.lang === 'ar' ? 'ar' : 'en';
  const names = themeNameMap();
  const num = (n) => fmt.number(n);
  const themeName = (id) => labelFor('theme', id, lang, names);

  let alive = true;
  let tab = 'visitors';
  let q = '';
  let limit = 25;
  let offset = 0;
  let seq = 0;
  let recentAll = [];

  // ---- small renderers
  const dash = () => h('span', { class: 'ins-muted-cell' }, '-');
  const place = (m) => {
    if (m.city && m.country) return `${m.city}${lang === 'ar' ? '، ' : ', '}${countryLabel(m.country, lang)}`;
    if (m.city) return m.city;
    return countryLabel(m.country, lang);
  };
  const refText = (m) => (m.refKind === 'host' ? m.ref : m.refKind === 'utm' ? `utm: ${m.utm.source}` : labelFor('ref', 'direct', lang));
  const tech = (m) => {
    const rest = [m.browser, m.os].filter(Boolean).join(' / ');
    return h('div', null, h('div', null, m.device ? labelFor('device', m.device, lang) : countryLabel('', lang)), rest ? h('div', { class: 'ins-note' }, rest) : null);
  };
  const themeChips = (ids) => (ids.length ? h('div', { class: 'ins-chips' }, ids.map((id) => badge(themeName(id)))) : dash());
  const idCell = (m) => h('span', { class: 'ins-id', title: m.id }, m.short);

  // ---- controls
  const tabs = viewToggle({
    label: tx('v.view'),
    options: [
      { id: 'visitors', label: tx('v.tab.visitors') },
      { id: 'recent', label: tx('v.tab.recent') },
    ],
    value: tab,
    onChange: (v) => {
      tab = v;
      offset = 0;
      load();
    },
  });
  let timer = null;
  const searchInput = textInput({
    type: 'search',
    ariaLabel: tx('v.search'),
    placeholder: tx('v.search.ph'),
    autocomplete: 'off',
    onInput: (v) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        q = v.trim();
        offset = 0;
        if (tab === 'recent') renderRecent();
        else load();
      }, 300);
    },
  });
  const searchField = field(tx('v.search'), searchInput, { hint: tx('v.search.hint') });
  searchField.classList.add('ins-search');
  const perPage = select({
    options: LIMITS,
    value: String(limit),
    ariaLabel: tx('v.perPage'),
    onChange: (v) => {
      limit = Number(v);
      offset = 0;
      load();
    },
  });
  const refreshBtn = button(tx('c.refresh'), { icon: 'refresh', onClick: () => load() });
  const controls = h(
    'div',
    { class: 'ins-toolbar' },
    h('div', { class: 'ins-toolbar__group' }, tabs),
    h('div', { class: 'ins-toolbar__group' }, h('label', { class: 'ins-perpage' }, tx('v.perPage'), perPage), refreshBtn),
  );
  const resultBox = h('div', { class: 'ins-stack' });
  const pager = h('div', { class: 'ins-pager', hidden: true });

  root.append(
    pageHeader({ title: tx('v.title'), description: tx('v.desc'), actions: exportButtons(ctx, tx, 'visitors') }),
    h('div', { class: 'ins-stack' }, controls, searchField, resultBox, pager),
  );

  // ---- detail dialog and erase
  function openDetail(m) {
    const none = () => h('span', { class: 'muted' }, tx('v.f.none'));
    const orNone = (v) => (v ? v : none());
    const copyBtn = button(tx('v.copyId'), {
      kind: 'ghost',
      icon: 'copy',
      onClick: async () => ctx.toast((await copyText(m.id)) ? tx('c.copied') : tx('c.copyFail'), 'info', { timeout: 1800 }),
    });
    const body = descList([
      [tx('v.f.id'), h('div', null, h('code', null, m.id), h('div', null, copyBtn))],
      [tx('v.f.first'), m.first ? fmt.date(m.first) : none()],
      [tx('v.f.last'), m.last ? fmt.date(m.last) : none()],
      [tx('v.f.visits'), num(m.visits)],
      [tx('v.f.country'), m.country ? `${countryLabel(m.country, lang)} (${m.country})` : none()],
      [tx('v.f.region'), orNone(m.region)],
      [tx('v.f.city'), orNone(m.city)],
      [tx('v.f.device'), m.device ? labelFor('device', m.device, lang) : none()],
      [tx('v.f.browser'), orNone(m.browser)],
      [tx('v.f.os'), orNone(m.os)],
      [tx('v.f.lang'), m.lang ? labelFor('lang', m.lang, lang) : none()],
      [tx('v.f.theme'), m.theme ? themeName(m.theme) : none()],
      [tx('v.f.themes'), m.themes.length ? themeChips(m.themes) : none()],
      [tx('v.f.ref'), m.refKind === 'direct' ? labelFor('ref', 'direct', lang) : refText(m)],
      [tx('v.f.utm'), m.utm ? [m.utm.source, m.utm.medium, m.utm.campaign].filter(Boolean).join(' / ') : none()],
      [tx('v.f.screen'), orNone(m.screen)],
      [tx('v.f.path'), h('code', null, m.path)],
      [tx('v.f.dur'), m.dur ? formatDuration(m.dur, lang) : none()],
      [tx('v.f.sections'), m.sections.length ? h('div', { class: 'ins-chips' }, m.sections.map((s) => badge(labelFor('section', s, lang)))) : none()],
      [tx('v.f.events'), m.events.length ? barList({ items: m.events, total: 0, label: (k) => labelFor('event', k, lang), fmtNumber: num, empty: '' }) : none()],
    ]);
    dialog({
      title: tx('v.detail.title', { id: m.short }),
      size: 'lg',
      body,
      actions: [
        { label: tx('v.erase'), kind: 'danger', closes: false, onClick: (ev, dlg) => erase(m, dlg) },
        { label: ctx.tr('ui.close'), kind: 'secondary', value: true },
      ],
    });
  }

  async function erase(m, dlg) {
    const ok = await ctx.confirm({ title: tx('v.erase.title'), message: tx('v.erase.text', { id: m.short }), confirmLabel: tx('v.erase.ok'), danger: true });
    if (!ok) return false;
    dlg.busy(true);
    try {
      const res = await api.del(`/api/admin/visitors?vid=${encodeURIComponent(m.id)}`);
      ctx.toast(tx('v.erase.done', { n: num(res && Number.isFinite(res.visits) ? res.visits : 0) }), 'success');
      dlg.close(true);
      if (alive) await reloadAndFocus();
    } catch (err) {
      dlg.busy(false);
      if (err.status === 404) {
        ctx.toast(tx('v.erase.gone'), 'info');
        dlg.close(true);
        if (alive) await reloadAndFocus();
      } else if (err.status !== 401) {
        ctx.toast(tx('v.erase.fail', { msg: err.message }), 'error');
      }
    }
    return false;
  }

  /** Reload after an erase and put the keyboard focus on the table again (the row it was on is gone). */
  async function reloadAndFocus() {
    await load();
    const target = resultBox.querySelector('.table-wrap') || resultBox.querySelector('.btn') || searchInput;
    if (alive && target) target.focus({ preventScroll: true });
  }

  async function openByVid(vid) {
    try {
      const res = await api.get(`/api/admin/visitors?q=${encodeURIComponent(vid)}&limit=5`);
      const row = list(res && res.items).find((i) => i && i.id === vid);
      if (row) openDetail(visitorRowModel(row));
      else ctx.toast(tx('v.recent.gone'), 'info');
    } catch (err) {
      if (err.status !== 401) ctx.toast(tx('c.loadFail'), 'error');
    }
  }

  // ---- states
  const emptyAll = () =>
    emptyState({
      icon: 'users',
      title: tx('v.empty.title'),
      text: tx('v.empty.text'),
      action: ctx.hasView('privacy') ? { label: tx('c.openPrivacy'), onClick: () => ctx.navigate('privacy') } : undefined,
    });
  const noMatch = () =>
    emptyState({
      icon: 'search',
      title: tx('v.noMatch.title', { q }),
      text: tx('v.noMatch.text'),
      action: {
        label: tx('v.noMatch.clear'),
        onClick: () => {
          q = '';
          offset = 0;
          searchInput.setValue('');
          if (tab === 'recent') renderRecent();
          else load();
        },
      },
    });

  // ---- visitors table
  function renderVisitors(rows, total) {
    if (!rows.length) {
      pager.hidden = true;
      resultBox.replaceChildren(q ? noMatch() : emptyAll());
      return;
    }
    const tbl = table({
      caption: tx('v.caption'),
      columns: [
        { key: 'short', label: tx('v.col.id'), render: idCell },
        { key: 'first', label: tx('v.col.first'), sortable: true, render: (m) => timeEl(ctx, m.first) },
        { key: 'last', label: tx('v.col.last'), sortable: true, render: (m) => timeEl(ctx, m.last) },
        { key: 'visits', label: tx('v.col.visits'), numeric: true, sortable: true, render: (m) => num(m.visits) },
        { key: 'place', label: tx('v.col.place'), render: place },
        { key: 'tech', label: tx('v.col.tech'), render: tech },
        { key: 'lang', label: tx('v.col.lang'), render: (m) => (m.lang ? labelFor('lang', m.lang, lang) : dash()) },
        { key: 'themes', label: tx('v.col.themes'), render: (m) => themeChips(m.themes) },
        { key: 'ref', label: tx('v.col.ref'), render: refText },
        { key: 'dur', label: tx('v.col.dur'), numeric: true, sortable: true, render: (m) => (m.dur ? formatDuration(m.dur, lang) : dash()) },
        { key: 'eventCount', label: tx('v.col.events'), numeric: true, sortable: true, render: (m) => num(m.eventCount) },
      ],
      rows,
      rowKey: (m) => m.id,
      onRowClick: openDetail,
      sortBy: 'last',
      sortDir: 'desc',
    });
    resultBox.replaceChildren(tbl, h('p', { class: 'ins-note' }, tx('v.sortNote')));
    const info = pageInfo(total, limit, offset);
    pager.replaceChildren(
      h('span', { class: 'ins-pager__info', role: 'status' }, `${tx('v.showing', { from: num(info.from), to: num(info.to), total: num(total) })}. ${tx('v.page', { page: num(info.page), pages: num(info.pages) })}`),
      h(
        'div',
        { class: 'btn-row' },
        button(tx('v.prev'), { disabled: !info.hasPrev, onClick: () => ((offset = info.prevOffset), load()) }),
        button(tx('v.next'), { disabled: !info.hasNext, onClick: () => ((offset = info.nextOffset), load()) }),
      ),
    );
    pager.hidden = false;
  }

  // ---- recent visits table
  function renderRecent() {
    pager.hidden = true;
    const rows = recentAll.filter((m) => visitMatches(m, q));
    if (!rows.length) {
      resultBox.replaceChildren(q ? noMatch() : emptyState({ icon: 'list', title: tx('v.recent.empty.title'), text: tx('v.recent.empty.text') }));
      return;
    }
    const tbl = table({
      caption: tx('v.captionRecent'),
      columns: [
        { key: 't', label: tx('v.col.time'), sortable: true, render: (m) => timeEl(ctx, m.t) },
        { key: 'short', label: tx('v.col.id'), render: idCell },
        { key: 'isNew', label: tx('v.col.kind'), render: (m) => badge(m.isNew ? tx('v.new') : tx('v.returning'), m.isNew ? 'accent' : 'neutral'), sortValue: (m) => Number(m.isNew) },
        { key: 'place', label: tx('v.col.place'), render: place },
        { key: 'tech', label: tx('v.col.tech'), render: tech },
        { key: 'lang', label: tx('v.col.lang'), render: (m) => (m.lang ? labelFor('lang', m.lang, lang) : dash()) },
        { key: 'theme', label: tx('v.col.theme'), render: (m) => (m.theme ? themeName(m.theme) : dash()) },
        { key: 'ref', label: tx('v.col.ref'), render: refText },
        { key: 'path', label: tx('v.col.path'), render: (m) => h('code', null, m.path) },
        { key: 'screen', label: tx('v.col.screen'), render: (m) => m.screen || dash() },
      ],
      rows,
      rowKey: (m, i) => `${m.vid}-${m.t}-${i}`,
      onRowClick: (m) => openByVid(m.vid),
      sortBy: 't',
      sortDir: 'desc',
    });
    resultBox.replaceChildren(tbl, h('p', { class: 'ins-note' }, tx('v.showingRecent', { n: num(rows.length) })));
  }

  // ---- loading
  async function load() {
    const token = ++seq;
    resultBox.replaceChildren(skeleton({ lines: 5 }));
    pager.hidden = true;
    try {
      if (tab === 'recent') {
        const res = await api.get(`/api/admin/visitors?recent=1&limit=${limit}`);
        if (!alive || token !== seq) return;
        recentAll = list(res && res.items).map(visitEntryModel);
        renderRecent();
        return;
      }
      const res = await api.get(`/api/admin/visitors?limit=${limit}&offset=${offset}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      if (!alive || token !== seq) return;
      const rows = list(res && res.items).map(visitorRowModel);
      const total = Number.isFinite(res && res.total) ? res.total : rows.length;
      if (!rows.length && offset > 0 && total > 0) {
        offset = Math.max(0, offset - limit); // the last row of the last page was erased
        load();
        return;
      }
      renderVisitors(rows, total);
    } catch (err) {
      if (!alive || token !== seq) return;
      resultBox.replaceChildren(
        err.status === 404 || err.status === 501
          ? emptyState({ icon: 'info', title: tx('c.unavailable') })
          : errorState({ title: tx('c.loadFail'), message: err.status === 401 ? '' : err.message, onRetry: () => load() }),
      );
    }
  }

  load();

  return () => {
    alive = false;
    clearTimeout(timer);
  };
}
