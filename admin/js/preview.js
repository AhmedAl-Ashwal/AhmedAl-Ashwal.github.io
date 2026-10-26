// Live preview: an iframe of `/?preview=1` that receives the working copy through postMessage({type:'site', content}).
// Wide screens: a resizable side panel. Narrow screens (and phones): a full-screen overlay.
import { button, h, icon, skeleton } from './ui.js';

const WIDTH_KEY = 'aa-admin-preview-w';
const OPEN_KEY = 'aa-admin-preview-open';
export const PREVIEW_URL = '/?preview=1';
const MIN_W = 320;
const DEFAULT_W = 420;
const OVERLAY_QUERY = '(max-width: 999px)';

/**
 * @param {{i18n: ReturnType<typeof import('./i18n.js').createI18n>, getContent: () => object, storage?: Storage|null, debounceMs?: number}} deps
 */
export function createPreview({ i18n, getContent, storage = null, debounceMs = 150 }) {
  const { tr } = i18n;
  const mq = window.matchMedia(OVERLAY_QUERY);
  const subs = new Set();
  let isOpen = false;
  let loaded = false;
  let timer = null;
  let returnFocus = null;
  const read = (k) => {
    try {
      return storage ? storage.getItem(k) : null;
    } catch {
      return null;
    }
  };
  const write = (k, v) => {
    try {
      if (storage) storage.setItem(k, v);
    } catch {
      /* not persisted */
    }
  };
  const maxWidth = () => Math.max(MIN_W + 40, Math.floor(window.innerWidth * 0.6));
  const clampW = (w) => Math.min(maxWidth(), Math.max(MIN_W, Math.round(w)));
  let width = clampW(Number(read(WIDTH_KEY)) || DEFAULT_W);

  const frame = h('iframe', { class: 'preview__frame', title: '' });
  const loading = h('div', { class: 'preview__loading' }, skeleton({ block: true, height: 160 }));
  const titleEl = h('span', { class: 'preview__title' });
  const reloadBtn = button('', { kind: 'ghost', iconOnly: true, icon: 'refresh', onClick: () => reload() });
  const closeBtn = button('', { kind: 'ghost', iconOnly: true, icon: 'close', onClick: () => api.close() });
  const handle = h('div', { class: 'preview__resize', role: 'separator', 'aria-orientation': 'vertical', tabindex: '0', 'aria-valuemin': String(MIN_W) });
  const el = h('aside', { class: 'preview', hidden: true }, handle, h('header', { class: 'preview__bar' }, icon('eye', { size: 16 }), titleEl, h('span', { class: 'preview__spacer' }), reloadBtn, closeBtn), h('div', { class: 'preview__body' }, loading, frame));

  function applyWidth() {
    document.documentElement.style.setProperty('--preview-w', `${width}px`);
    handle.setAttribute('aria-valuenow', String(width));
    handle.setAttribute('aria-valuemax', String(maxWidth()));
  }

  function post() {
    if (!isOpen || !loaded || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage({ type: 'site', content: getContent() }, window.location.origin);
    } catch {
      /* the preview page is not ready or not same-origin: the next change retries */
    }
  }

  function reload() {
    loaded = false;
    loading.hidden = false;
    frame.src = PREVIEW_URL;
  }

  frame.addEventListener('load', () => {
    if (!frame.getAttribute('src')) return;
    loaded = true;
    loading.hidden = true;
    post();
    setTimeout(post, 400); // a theme that wires its listener after load still gets the draft
  });
  window.addEventListener('message', (ev) => {
    if (ev.origin === window.location.origin && ev.source === frame.contentWindow && ev.data && ev.data.type === 'preview-ready') post();
  });

  // resize (pointer and keyboard)
  const dirSign = () => (document.documentElement.dir === 'rtl' ? -1 : 1);
  handle.addEventListener('pointerdown', (ev) => {
    if (mq.matches) return;
    ev.preventDefault();
    handle.setPointerCapture(ev.pointerId);
    const startX = ev.clientX;
    const startW = width;
    el.classList.add('is-resizing');
    const move = (e) => {
      width = clampW(startW + dirSign() * (startX - e.clientX));
      applyWidth();
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      el.classList.remove('is-resizing');
      write(WIDTH_KEY, String(width));
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  });
  handle.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight' && ev.key !== 'Home' && ev.key !== 'End') return;
    ev.preventDefault();
    const grow = (ev.key === 'ArrowLeft' ? 1 : -1) * dirSign() * (ev.shiftKey ? 96 : 24);
    width = ev.key === 'Home' ? MIN_W : ev.key === 'End' ? maxWidth() : clampW(width + grow);
    applyWidth();
    write(WIDTH_KEY, String(width));
  });
  window.addEventListener('resize', () => {
    width = clampW(width);
    applyWidth();
  });
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && mq.matches) api.close();
  });

  const notify = () => subs.forEach((fn) => fn(isOpen));

  const api = {
    el,
    get isOpen() {
      return isOpen;
    },
    get isOverlay() {
      return mq.matches;
    },
    open() {
      if (isOpen) return;
      isOpen = true;
      returnFocus = document.activeElement;
      el.hidden = false;
      if (!frame.getAttribute('src')) reload();
      else post();
      write(OPEN_KEY, '1');
      applyWidth();
      notify();
      if (mq.matches) closeBtn.focus();
    },
    close() {
      if (!isOpen) return;
      isOpen = false;
      el.hidden = true;
      write(OPEN_KEY, '0');
      notify();
      if (returnFocus && returnFocus.isConnected) returnFocus.focus();
    },
    toggle() {
      if (isOpen) api.close();
      else api.open();
    },
    /** Send the working copy to the preview now. */
    refresh() {
      clearTimeout(timer);
      post();
    },
    /** Send it after the debounce window (call on every change). */
    schedule() {
      if (!isOpen) return;
      clearTimeout(timer);
      timer = setTimeout(post, debounceMs);
    },
    /** True when the panel was open last time and the window is wide enough to restore it quietly. */
    shouldRestore() {
      return read(OPEN_KEY) === '1' && !mq.matches;
    },
    onToggle(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    relabel() {
      titleEl.textContent = tr('app.previewTitle');
      frame.title = tr('app.previewTitle');
      handle.setAttribute('aria-label', tr('app.previewResize'));
      reloadBtn.title = tr('ui.retry');
      reloadBtn.setAttribute('aria-label', tr('ui.retry'));
      closeBtn.title = tr('app.previewHide');
      closeBtn.setAttribute('aria-label', tr('app.previewHide'));
    },
  };
  applyWidth();
  api.relabel();
  return api;
}
