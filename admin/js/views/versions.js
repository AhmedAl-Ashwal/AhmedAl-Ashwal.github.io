// Versions and backup: publish history with restore, JSON export of the published or draft content, JSON import
// that is checked against the schema (problems listed in plain language) before it replaces the working copy.
import { parseImport } from '../importer.js';
import { describePath } from '../paths.js';
import { badge, button, card, emptyState, errorState, h, pageHeader, skeleton, table } from '../ui.js';

export const meta = { id: 'versions', group: 'system', title: { en: 'Versions and backup', ar: 'النسخ والنسخ الاحتياطي' }, order: 10, icon: 'history' };

const MAX_LISTED = 50;

function download(filename, data) {
  const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function mount(root, ctx) {
  const { content, tr, t, fmt, api, schema, toast } = ctx;
  let alive = true;
  const today = new Date().toISOString().slice(0, 10);

  // ---- history
  const historyBody = h('div', null, skeleton({ lines: 4 }));
  const historyCard = card({ title: tr('versions.history'), description: tr('versions.historyDesc'), actions: button(tr('ui.retry'), { kind: 'ghost', iconOnly: true, icon: 'refresh', onClick: () => loadHistory() }) }, historyBody);

  async function restore(item) {
    const when = fmt.date(item.ts);
    const message = tr('versions.restoreText', { when }) + (content.dirty ? tr('versions.restoreDirty') : '');
    if (!(await ctx.confirm({ title: tr('versions.restoreTitle'), message, confirmLabel: tr('versions.restore'), danger: content.dirty }))) return;
    try {
      await api.post('/api/admin/restore', { id: item.id, etag: ctx.publishedEtag });
      toast(tr('versions.restored'), 'success');
      await ctx.reload({ discard: true });
    } catch (err) {
      if (err.status === 409) ctx.handleStale();
      else if (err.status !== 401) toast(`${tr('versions.restoreFailed')} ${err.message || ''}`.trim(), 'error');
    }
  }

  async function openAsDraft(item) {
    try {
      const res = await api.get(`/api/admin/versions?id=${encodeURIComponent(item.id)}`);
      const checked = parseImport(JSON.stringify(res.content), { migrate: schema.migrate, validate: schema.validateContent });
      if (!checked.ok) {
        showProblems(checked);
        return;
      }
      content.replace(checked.content);
      toast(tr('versions.drafted'), 'success');
    } catch (err) {
      if (err.status !== 401) toast(`${tr('versions.restoreFailed')} ${err.message || ''}`.trim(), 'error');
    }
  }

  async function loadHistory() {
    historyBody.replaceChildren(skeleton({ lines: 4 }));
    try {
      const res = await api.get('/api/admin/versions');
      if (!alive) return;
      const items = Array.isArray(res && res.items) ? res.items : [];
      const current = (res && res.current) || ctx.publishedEtag;
      if (!items.length) {
        historyBody.replaceChildren(emptyState({ title: tr('versions.empty'), text: tr('versions.emptyText'), icon: 'history' }));
        return;
      }
      historyBody.replaceChildren(
        table({
          caption: tr('versions.history'),
          rowKey: (r) => r.id,
          columns: [
            { key: 'ts', label: tr('versions.time'), render: (r) => h('span', null, fmt.date(r.ts), ' ', h('span', { class: 'muted small' }, fmt.relative(r.ts))), sortable: true, sortValue: (r) => r.ts },
            { key: 'size', label: tr('versions.size'), numeric: true, render: (r) => h('bdi', null, fmt.bytes(r.size || 0)), sortable: true },
            { key: 'note', label: tr('versions.note'), render: (r) => r.note || '' },
            { key: 'state', label: '', render: (r) => (r.etag && r.etag === current ? badge(tr('versions.live'), 'ok') : '') },
            {
              key: 'actions',
              label: tr('versions.actions'),
              align: 'end',
              render: (r) => h('div', { class: 'btn-row btn-row--end' }, button(tr('versions.loadDraft'), { kind: 'ghost', onClick: () => openAsDraft(r) }), r.etag === current ? null : button(tr('versions.restore'), { kind: 'secondary', icon: 'history', onClick: () => restore(r) })),
            },
          ],
          rows: items,
          sortBy: 'ts',
          sortDir: 'desc',
        }),
      );
    } catch (err) {
      if (!alive) return;
      historyBody.replaceChildren(errorState({ title: tr('versions.loadFailed'), message: err.status === 401 ? '' : err.message, onRetry: loadHistory }));
    }
  }

  // ---- backup: export
  async function exportPublished() {
    try {
      const res = await api.get('/api/admin/content');
      download(`ahmed-alashwal-content-published-${today}.json`, res.content);
      toast(tr('versions.exported'), 'success');
    } catch (err) {
      if (err.status !== 401) toast(`${tr('versions.exportFailed')} ${err.message || ''}`.trim(), 'error');
    }
  }
  function exportDraft() {
    download(`ahmed-alashwal-content-draft-${today}.json`, content.get());
    toast(tr('versions.exported'), 'success');
  }

  // ---- backup: import
  const result = h('div', { class: 'import-result', 'aria-live': 'polite' });
  const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, tabindex: '-1' });

  function showProblems(checked) {
    const doc = content.get();
    const list = checked.errors.slice(0, MAX_LISTED);
    result.replaceChildren(
      h(
        'div',
        { class: 'import-result__bad', role: 'alert' },
        h('h3', { class: 'import-result__title' }, badge(String(checked.errors.length), 'danger'), ' ', tr('versions.importBad')),
        checked.kind === 'schema' ? h('p', { class: 'muted' }, tr('versions.importCount', { n: fmt.number(checked.errors.length) })) : null,
        h(
          'ul',
          { class: 'issues issues--error' },
          list.map((e) =>
            h('li', { class: 'issues__item' }, e.path ? h('span', { class: 'issues__where' }, describePath(e.path, { doc, tr, t }), ' ', h('code', { class: 'mono' }, e.path)) : null, h('span', { class: 'issues__what' }, e.message)),
          ),
          checked.errors.length > list.length ? h('li', { class: 'issues__item muted' }, tr('publish.more', { n: checked.errors.length - list.length })) : null,
        ),
      ),
    );
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    let text = '';
    try {
      text = await file.text();
    } catch {
      text = '';
    }
    if (!alive) return;
    const checked = parseImport(text, { migrate: schema.migrate, validate: schema.validateContent });
    if (!checked.ok) {
      showProblems(checked);
      return;
    }
    result.replaceChildren(h('p', { class: 'import-result__ok' }, badge(checked.warnings.length ? tr('versions.importWarn', { n: fmt.number(checked.warnings.length) }) : tr('versions.importOk'), checked.warnings.length ? 'warn' : 'ok')));
    const go = await ctx.confirm({ title: tr('versions.importConfirmTitle'), message: tr('versions.importConfirmText'), confirmLabel: tr('versions.importReplace'), danger: content.dirty });
    if (!go) return;
    content.replace(checked.content);
    result.replaceChildren();
    toast(tr('versions.imported'), 'success');
  });

  const backupCard = card(
    { title: tr('versions.backup'), description: tr('versions.backupDesc') },
    h(
      'div',
      { class: 'btn-row' },
      button(tr('versions.exportPublished'), { icon: 'download', onClick: exportPublished }),
      button(tr('versions.exportDraft'), { icon: 'download', onClick: exportDraft }),
      button(tr('versions.import'), { icon: 'upload', onClick: () => fileInput.click() }),
      fileInput,
    ),
    h('p', { class: 'field__hint' }, tr('versions.importHint')),
    result,
  );

  root.append(pageHeader({ title: tr('versions.title'), description: tr('versions.desc') }), h('div', { class: 'stack' }, historyCard, backupCard));
  loadHistory();
  return () => {
    alive = false;
  };
}
