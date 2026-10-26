// View registry and router. Views are `admin/js/views/<id>.js` modules listed in `views/manifest.js`:
//   export const meta = { id, group, title: {en, ar}, order, icon? };
//   export function mount(root, ctx) { ...; return unmount? }   // may be async
// Ids in the manifest whose file does not exist (or is malformed) are skipped, so other work can list them early.
//
// ctx (built in main.js), passed to mount():
//   api {get,put,post,del,patch}(path, body?) -> parsed JSON; adds X-Admin on writes; throws ApiError {status, code, message, data}; 401 shows sign-in
//   lang (getter), t({en,ar}) -> string, tr('key', vars) -> admin UI string, fmt {number,date,relative,bytes,duration}
//   content: the working copy. get(path?), set(path, value), replace(doc), undo(), redo(), subscribe(fn) -> off, dirty, canUndo, canRedo,
//            validate() -> {ok, errors[{path,message}], warnings, content}, issues(prefix) -> {errors, warnings}, baseline()
//   toast(msg, 'info'|'success'|'warn'|'error', {action, timeout}), confirm(msg | {title, message, confirmLabel, danger}) -> Promise<boolean>
//   h, schema (lib/schema.mjs), navigate(id), hasView(id), preview {refresh, open, close, toggle, isOpen}
//   publishedEtag, published {content, etag, updatedAt, published}, publish() (review dialog), reload({discard}), handleStale()
// The router rebuilds the view (unmount, mount) when the language changes. Return a function from mount to clean up.
import { errorState, h, skeleton } from './ui.js';

export const GROUP_ORDER = ['start', 'content', 'site', 'insights', 'system'];
const ID_RE = /^[a-z][a-z0-9-]*$/;

/** Import every listed view; returns the usable modules sorted by group then order. */
export async function loadViews() {
  let ids = [];
  try {
    const manifest = await import('./views/manifest.js');
    ids = Array.isArray(manifest.default) ? manifest.default : [];
  } catch (err) {
    console.error('The views manifest could not be loaded', err);
  }
  const loaded = await Promise.all(
    ids
      .filter((id) => typeof id === 'string' && ID_RE.test(id))
      .map(async (id) => {
        try {
          const mod = await import(`./views/${id}.js`);
          const ok = mod.meta && mod.meta.id === id && mod.meta.title && typeof mod.mount === 'function';
          if (!ok) {
            console.warn(`View "${id}" skipped: it must export meta {id, title} and mount(root, ctx).`);
            return null;
          }
          return mod;
        } catch {
          return null; // file not written yet
        }
      }),
  );
  const rank = (g) => {
    const i = GROUP_ORDER.indexOf(g);
    return i === -1 ? GROUP_ORDER.indexOf('site') + 0.5 : i;
  };
  return loaded.filter(Boolean).sort((a, b) => rank(a.meta.group) - rank(b.meta.group) || (a.meta.order ?? 0) - (b.meta.order ?? 0));
}

/**
 * Hash router: #/<id>. Mounts one view at a time into `host`, unmounting the previous one.
 * @param {{host: HTMLElement, scroller?: HTMLElement, views: any[], ctx: object, tr: Function, onShow?: (id: string) => void}} o
 */
export function createRouter({ host, scroller = host, views, ctx, tr, onShow = () => {} }) {
  const byId = new Map(views.map((m) => [m.meta.id, m]));
  let current = null;
  let seq = 0;

  const idFromHash = () => {
    const m = /^#\/([a-z][a-z0-9-]*)/.exec(window.location.hash);
    return m && byId.has(m[1]) ? m[1] : views.length ? views[0].meta.id : null;
  };

  async function unmountCurrent() {
    const c = current;
    current = null;
    if (c && c.unmount) {
      try {
        await c.unmount();
      } catch (err) {
        console.error(`View "${c.id}" failed to unmount`, err);
      }
    }
  }

  async function show(id, { focus = false } = {}) {
    const token = ++seq;
    await unmountCurrent();
    if (token !== seq) return;
    if (!id) {
      host.replaceChildren(errorState({ title: tr('app.viewMissing') }));
      return;
    }
    const mod = byId.get(id);
    const root = h('div', { class: 'view', dataset: { view: id } });
    const loading = h('div', { class: 'view-loading' }, skeleton({ lines: 4 }));
    host.replaceChildren(root, loading);
    onShow(id);
    let unmount = null;
    try {
      const out = await mod.mount(root, ctx);
      unmount = typeof out === 'function' ? out : null;
    } catch (err) {
      console.error(`View "${id}" failed to mount`, err);
      root.replaceChildren(errorState({ title: tr('app.viewFailed'), message: err && err.message, onRetry: () => show(id) }));
    }
    loading.remove();
    if (token !== seq) {
      if (unmount) try { unmount(); } catch { /* the view is already gone */ }
      return;
    }
    current = { id, unmount };
    scroller.scrollTop = 0;
    if (focus) (root.querySelector('h1') || host).focus({ preventScroll: true });
  }

  const onHash = () => show(idFromHash(), { focus: true });
  window.addEventListener('hashchange', onHash);

  return {
    get currentId() {
      return current ? current.id : idFromHash();
    },
    start() {
      const id = idFromHash();
      if (!/^#\/[a-z]/.test(window.location.hash) && id) window.history.replaceState(null, '', `#/${id}`);
      return show(id);
    },
    /** Remount the current view (language change, reload of content). */
    remount() {
      return show(idFromHash());
    },
    navigate(id) {
      if (!byId.has(id)) return false;
      if (window.location.hash === `#/${id}`) return true;
      window.location.hash = `#/${id}`;
      return true;
    },
    has: (id) => byId.has(id),
    stop() {
      window.removeEventListener('hashchange', onHash);
      seq++;
      return unmountCurrent();
    },
  };
}
