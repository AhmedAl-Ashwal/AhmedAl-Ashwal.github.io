// Admin entry point: session check, sign-in, then the working copy, shell, router and publish flow.
import * as schema from '/lib/schema.mjs';
import { createApi } from './api.js';
import { createI18n } from './i18n.js';
import { configureUi, confirmDialog, createToaster, errorState, h, skeleton } from './ui.js';
import { createPersistence, createWorkingCopy, deepEqual, mergeChanges } from './store.js';
import { createScheme } from './scheme.js';
import { createLogin } from './login.js';
import { createPreview } from './preview.js';
import { buildShell } from './shell.js';
import { createRouter, loadViews } from './views.js';
import { handleStale, openPublishDialog } from './publish.js';

const storage = (() => {
  try {
    const s = window.localStorage;
    s.getItem('aa-admin-probe');
    return s;
  } catch {
    return null; // blocked or unavailable: drafts and preferences last for this page only
  }
})();

const i18n = createI18n({ storage, navigatorLang: navigator.language });
const { tr } = i18n;
configureUi({ tr });
const scheme = createScheme({ storage });
const api = createApi();
const appRoot = document.getElementById('app');
const toastHost = h('div', { class: 'toasts', 'aria-live': 'polite' });
document.body.append(toastHost);
const toast = createToaster(toastHost);

/** @type {{booted: boolean, published: any, wc: any, persistence: any, shell: any, router: any, preview: any, dialogOpen: boolean}} */
const app = { booted: false, published: null, wc: null, persistence: null, shell: null, router: null, preview: null, dialogOpen: false };

function applyDocumentLang() {
  document.documentElement.lang = i18n.lang;
  document.documentElement.dir = i18n.dir;
}
applyDocumentLang();

// ---- sign-in layer
const login = createLogin({
  api,
  i18n,
  onSuccess() {
    login.hide();
    appRoot.inert = false;
    if (app.booted) toast(tr('app.title'), 'success', { timeout: 1200 });
    else boot();
  },
});
document.body.append(login.el);
api.setUnauthorizedHandler(() => {
  if (login.visible) return;
  appRoot.inert = true;
  login.show({ expired: app.booted });
});

i18n.subscribe(() => {
  applyDocumentLang();
  if (app.booted) {
    app.shell.relabel();
    app.router.remount();
  }
});

// ---- published content and the working copy
async function fetchPublished() {
  const res = await api.get('/api/admin/content');
  return { content: res.content, etag: res.etag ?? null, updatedAt: res.updatedAt ?? null, published: Boolean(res.published) };
}

function usePublished(p) {
  if (app.persistence) app.persistence.clear(); // the old draft belongs to the old version
  app.published = p;
  app.persistence = createPersistence(storage, { etag: p.etag });
  app.persistence.pruneOthers();
}

/**
 * Fetch the published content again. With merge, the person's edits are re-applied on top of it.
 * @returns {Promise<{applied: string[], conflicts: string[]}>}
 */
async function adoptPublished({ merge = false } = {}) {
  const { wc } = app;
  const mine = wc.get();
  const base = wc.baseline();
  const wasDirty = wc.dirty;
  const p = await fetchPublished();
  usePublished(p);
  let out = { applied: [], conflicts: [] };
  if (merge && wasDirty) {
    out = mergeChanges(base, mine, p.content);
    wc.reset(p.content);
    wc.replace(out.doc);
  } else {
    wc.reset(p.content);
  }
  app.shell.refresh();
  app.preview.refresh();
  return out;
}

const publishHost = {
  get wc() {
    return app.wc;
  },
  api,
  i18n,
  toast,
  getPublished: () => app.published,
  afterPublish: () => adoptPublished(),
  reloadLatest: (opts) => adoptPublished(opts),
};

async function publish() {
  if (app.dialogOpen || !app.booted) return;
  app.dialogOpen = true;
  try {
    await openPublishDialog(publishHost);
  } finally {
    app.dialogOpen = false;
    app.shell.refresh();
  }
}

async function signOut() {
  if (app.wc.dirty) {
    const ok = await confirmDialog({ title: tr('app.signOut'), message: tr('app.signOutConfirm'), confirmLabel: tr('app.signOut'), danger: true });
    if (!ok) return;
  }
  try {
    await api.post('/api/logout', {}, { silent: true });
  } catch {
    /* the cookie expires on its own */
  }
  await app.router.stop();
  app.booted = false;
  appRoot.replaceChildren();
  login.show();
}

// ---- boot
async function boot() {
  appRoot.replaceChildren(h('div', { class: 'boot', role: 'status' }, h('p', { class: 'boot__text' }, tr('app.loading')), skeleton({ lines: 3 })));
  let published;
  try {
    published = await fetchPublished();
  } catch (err) {
    if (err.status === 401) return; // the sign-in layer is already up
    appRoot.replaceChildren(h('div', { class: 'boot' }, errorState({ title: tr('app.loadFailed'), message: err.message, onRetry: boot })));
    return;
  }
  usePublished(published);
  const wc = createWorkingCopy(published.content, {
    validate: (doc) => schema.validateContent(doc),
    persist: { save: (doc) => app.persistence.save(doc), clear: () => app.persistence.clear() },
  });
  app.wc = wc;

  const draft = app.persistence.load();
  let restoredDraft = null;
  if (draft && !deepEqual(draft.doc, published.content)) {
    try {
      wc.replace(schema.migrate(draft.doc));
      restoredDraft = draft;
    } catch {
      app.persistence.clear();
    }
  }

  const preview = createPreview({ i18n, storage, getContent: () => wc.validate().content });
  app.preview = preview;
  const views = await loadViews();

  const ctx = {
    api,
    get lang() {
      return i18n.lang;
    },
    t: i18n.t,
    tr,
    fmt: i18n.fmt,
    content: wc,
    toast,
    confirm: (msg) => confirmDialog(typeof msg === 'string' ? { message: msg } : msg),
    h,
    schema,
    navigate: (id) => app.router.navigate(id),
    hasView: (id) => app.router.has(id),
    preview: {
      refresh: () => preview.refresh(),
      open: () => preview.open(),
      close: () => preview.close(),
      toggle: () => preview.toggle(),
      get isOpen() {
        return preview.isOpen;
      },
    },
    get publishedEtag() {
      return app.published.etag;
    },
    /** The last published version as loaded from the server: {content, etag, updatedAt, published}. */
    get published() {
      return app.published;
    },
    /** Open the review-and-publish dialog. */
    publish,
    /** Re-fetch the published content and reset the working copy to it (asks first when there are unsaved changes unless discard). */
    async reload({ discard = false } = {}) {
      if (wc.dirty && !discard && !(await confirmDialog({ message: tr('app.reloadConfirm'), danger: true }))) return false;
      await adoptPublished();
      await app.router.remount();
      return true;
    },
    /** Handle a 409 from a call that sent publishedEtag: offers reload / re-apply. */
    handleStale: () => handleStale(publishHost),
  };

  const shell = buildShell({ i18n, wc, scheme, preview, views, getPublished: () => app.published, actions: { publish, review: publish, signOut } });
  app.shell = shell;
  app.router = createRouter({ host: shell.host, scroller: shell.scroller, views, ctx, tr, onShow: (id) => shell.setActive(id) });
  appRoot.replaceChildren(shell.el);
  shell.relabel();

  wc.subscribe(() => {
    shell.refresh();
    preview.schedule();
  });
  app.booted = true;
  await app.router.start();
  if (preview.shouldRestore()) preview.open();
  if (restoredDraft) {
    toast(tr('app.restoredDraft', { when: i18n.fmt.relative(restoredDraft.savedAt) }), 'info', {
      timeout: 9000,
      action: { label: tr('app.discardDraft'), onClick: () => wc.reset(app.published.content) },
    });
  }
}

// ---- page-level behaviour
window.addEventListener('beforeunload', (ev) => {
  if (app.wc && app.wc.dirty) {
    ev.preventDefault();
    ev.returnValue = '';
  }
});
const flush = () => app.persistence && app.persistence.flush();
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
});

// Text-like fields keep the browser's own undo; checkboxes, buttons and the page body use the working copy's undo.
const isEditable = (el) => Boolean(el) && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(el.type)));
document.addEventListener('keydown', (ev) => {
  if (!app.booted || login.visible || !(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
  const key = ev.key.toLowerCase();
  if (key === 's') {
    ev.preventDefault();
    publish();
  } else if (!isEditable(ev.target) && !document.querySelector('dialog[open]')) {
    if (key === 'z' && !ev.shiftKey) {
      ev.preventDefault();
      app.wc.undo();
    } else if ((key === 'z' && ev.shiftKey) || key === 'y') {
      ev.preventDefault();
      app.wc.redo();
    }
  }
});

// ---- start
async function start() {
  try {
    await api.get('/api/session', { silent: true });
  } catch (err) {
    if (err.status === 503) login.show({ notConfigured: true });
    else if (err.status === 401) login.show();
    else appRoot.replaceChildren(h('div', { class: 'boot' }, errorState({ title: tr('app.loadFailed'), message: err.message, onRetry: start })));
    return;
  }
  await boot();
}
start();
