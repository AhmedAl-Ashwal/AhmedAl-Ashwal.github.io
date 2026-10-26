// Publish flow: review dialog (changed paths grouped by section, validation errors), PUT, and the 409/422 outcomes.
import { diffPaths } from './store.js';
import { describePath, groupBySection, sectionLabel } from './paths.js';
import { badge, dialog, field, h, textInput } from './ui.js';

const PER_GROUP = 10;

/**
 * What the app gives the publish flow.
 * @typedef {object} PublishHost
 * @property {any} wc working copy
 * @property {any} api
 * @property {any} i18n
 * @property {(msg: string, type?: string, opts?: object) => void} toast
 * @property {() => {content: object, etag: string|null, updatedAt: number|null, published: boolean}} getPublished
 * @property {() => Promise<void>} afterPublish reloads the published copy and resets the working copy
 * @property {(opts: {merge: boolean}) => Promise<{applied: string[], conflicts: string[]}>} reloadLatest
 */

function issueList(items, { doc, tr, t }, kind) {
  return h(
    'ul',
    { class: `issues issues--${kind}` },
    items.map((it) => h('li', { class: 'issues__item' }, h('span', { class: 'issues__where' }, describePath(it.path, { doc, tr, t })), h('span', { class: 'issues__what' }, it.message))),
  );
}

function changeGroups(paths, ctx) {
  const { doc, tr, t } = ctx;
  return h(
    'div',
    { class: 'changes' },
    groupBySection(paths).map(({ section, paths: list }) => {
      const shown = list.slice(0, PER_GROUP);
      return h(
        'section',
        { class: 'changes__group' },
        h('h3', { class: 'changes__title' }, sectionLabel(section, tr), ' ', h('span', { class: 'changes__count' }, String(list.length))),
        h(
          'ul',
          { class: 'changes__list' },
          shown.map((p) => h('li', null, h('span', { class: 'changes__label' }, describePath(p, { doc, tr, t })), ' ', h('code', { class: 'mono' }, p))),
          list.length > shown.length ? h('li', { class: 'changes__more' }, tr('publish.more', { n: list.length - shown.length })) : null,
        ),
      );
    }),
  );
}

/** Open the review-and-publish dialog. Resolves when it closes. */
export async function openPublishDialog(/** @type {PublishHost} */ host) {
  const { wc, api, i18n, toast } = host;
  const { tr, t } = i18n;
  const pub = host.getPublished();
  const check = wc.validate();
  const doc = wc.get();
  const changes = diffPaths(wc.baseline(), doc);
  const firstPublish = !pub.published;
  const ctx = { doc, tr, t };
  const sections = groupBySection(changes).length;

  const body = h('div', { class: 'publish' });
  if (firstPublish) body.append(h('p', { class: 'publish__lede' }, tr('publish.first')));
  if (changes.length) {
    body.append(h('p', { class: 'publish__lede' }, changes.length === 1 && sections === 1 ? tr('publish.summaryOne') : tr('publish.summary', { n: i18n.fmt.number(changes.length), m: i18n.fmt.number(sections) })), changeGroups(changes, ctx));
  } else if (!firstPublish) {
    body.append(h('p', { class: 'publish__lede' }, tr('publish.none')));
  }
  const errorHost = h('div', { class: 'publish__errors' });
  const renderErrors = (errors) => {
    errorHost.replaceChildren();
    if (errors.length) errorHost.append(h('h3', { class: 'publish__h' }, badge(String(errors.length), 'danger'), ' ', tr('publish.errors')), issueList(errors.slice(0, 30), ctx, 'error'));
  };
  renderErrors(check.errors);
  body.append(errorHost);
  if (check.warnings && check.warnings.length) {
    body.append(h('details', { class: 'publish__warn' }, h('summary', null, badge(String(check.warnings.length), 'warn'), ' ', tr('publish.warnings')), issueList(check.warnings.slice(0, 30), ctx, 'warn')));
  }
  const note = textInput({ placeholder: tr('publish.notePlaceholder'), maxLength: 200 });
  const canPublish = check.ok && (changes.length > 0 || firstPublish);
  if (canPublish) body.append(field(tr('publish.note'), note, {}));

  const d = dialog({
    title: firstPublish && !changes.length ? tr('publish.titleFirst') : tr('publish.title'),
    size: 'lg',
    body,
    actions: [
      { label: tr('ui.cancel'), kind: 'secondary', value: false },
      {
        label: tr('publish.confirm'),
        kind: 'primary',
        value: true,
        onClick: async (ev, dlg) => {
          if (!canPublish) return false;
          const label = ev.currentTarget.querySelector('.btn__text');
          dlg.busy(true);
          label.textContent = tr('publish.working');
          try {
            const text = note.value.trim();
            await api.put('/api/admin/content', { content: wc.get(), etag: pub.etag, ...(text ? { note: text } : {}) });
            await host.afterPublish();
            toast(tr('publish.done'), 'success');
            return true;
          } catch (err) {
            dlg.busy(false);
            label.textContent = tr('publish.confirm');
            if (err.status === 409) {
              queueMicrotask(() => dlg.close('stale'));
              return false;
            }
            if (err.status === 422 && err.data && Array.isArray(err.data.errors)) {
              renderErrors(err.data.errors);
              toast(tr('publish.invalid'), 'error');
            } else if (err.status !== 401) {
              toast(`${tr('publish.failed')} ${err.message || ''}`.trim(), 'error');
            }
            return false;
          }
        },
        closes: true,
      },
    ],
  });
  const confirmBtn = d.el.querySelector('.dlg__foot .btn--primary');
  if (!canPublish) confirmBtn.disabled = true;
  const outcome = await d.result;
  if (outcome === 'stale') await handleStale(host);
  return outcome === true;
}

/** The server says someone published since this page loaded: offer reload, reload and re-apply, or keep editing. */
export async function handleStale(/** @type {PublishHost} */ host) {
  const { i18n, toast } = host;
  const { tr } = i18n;
  const d = dialog({
    title: tr('publish.stale.title'),
    size: 'md',
    body: h('p', { class: 'dlg__text' }, tr('publish.stale.text')),
    actions: [
      { label: tr('publish.stale.keep'), value: 'keep' },
      { label: tr('publish.stale.reload'), kind: 'danger', value: 'reload' },
      { label: tr('publish.stale.merge'), kind: 'primary', value: 'merge' },
    ],
  });
  const choice = await d.result;
  if (choice !== 'merge' && choice !== 'reload') return;
  try {
    const out = await host.reloadLatest({ merge: choice === 'merge' });
    if (choice === 'reload') {
      toast(tr('publish.stale.reloaded'), 'success');
      return;
    }
    toast(tr('publish.stale.merged', { n: out.applied.length }), 'success');
    if (out.conflicts.length) {
      const labels = out.conflicts.slice(0, 5).map((p) => describePath(p, { doc: host.wc.get(), tr, t: i18n.t })).join('; ');
      toast(tr('publish.stale.conflicts', { n: out.conflicts.length, paths: labels }), 'warn', { timeout: 15000 });
    }
  } catch (err) {
    if (err.status !== 401) toast(`${tr('app.loadFailed')} ${err.message || ''}`.trim(), 'error');
  }
}
