// Colour token editor for one theme at a time: picker + hex per token, reset, a live WCAG contrast read-out against the
// theme's page background and text colours, and an optional live preview frame that is fed the working copy.
import { badge, button, colorInput, errorState, h, replaceChildren, skeleton } from '../ui.js';
import { contrastInfo, effectiveColors, overrideCount, resetToken, resetTheme, setTokenOverride, tokenValue } from './themes-model.js';
import { S, fill } from './themes-text.js';

let themeUiPromise = null;

/** The declared tokens of every theme (shared/theme-ui.json), loaded once; a failure is not cached so Retry works. */
export function loadThemeUi() {
  if (themeUiPromise) return themeUiPromise;
  themeUiPromise = fetch('/shared/theme-ui.json', { credentials: 'same-origin' })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .catch((err) => {
      themeUiPromise = null;
      throw err;
    });
  return themeUiPromise;
}

const LEVEL = {
  aaa: ['lvAaa', 'lvHintAaa', 'ok'],
  aa: ['lvAa', 'lvHintAa', 'ok'],
  large: ['lvLarge', 'lvHintLarge', 'warn'],
  fail: ['lvFail', 'lvHintFail', 'danger'],
};

export const previewUrl = (id) => `/?preview=1&theme=${encodeURIComponent(id)}`;

/**
 * @param {object} ctx view context
 * @param {{manifests: Array<{id: string, en: string, ar: string, bg: string, fg: string}>, initial: string}} o
 * @returns {{el: HTMLElement, show(themeId: string): void, destroy(): void}}
 */
export function createTokenEditor(ctx, { manifests, initial }) {
  const { content } = ctx;
  const T = (key, vars) => fill(ctx.t(S[key]), vars);
  const nameOf = (m) => ctx.t({ en: m.en, ar: m.ar });
  let themeId = manifests.some((m) => m.id === initial) ? initial : manifests[0].id;
  let themeUi = null;
  let loadError = null;
  let rows = [];
  let frameOpen = !window.matchMedia('(max-width: 899px)').matches;
  let frameTimer = null;
  let frameLoaded = false;
  let dead = false;

  const manifest = () => manifests.find((m) => m.id === themeId);
  const overrides = () => (content.get('themeTokens') || {})[themeId] || {};
  const write = (next) => content.set('themeTokens', next);

  // ---- theme pills
  const pills = h('div', { class: 'th-pills', role: 'group', 'aria-label': T('colPick') });
  function renderPills() {
    const all = content.get('themeTokens') || {};
    replaceChildren(
      pills,
      manifests.map((m) => {
        const n = overrideCount(all, m.id);
        return h('button', { type: 'button', class: 'th-pill', 'aria-pressed': String(m.id === themeId), onclick: () => show(m.id) }, h('span', { class: 'th-pill__name' }, nameOf(m)), n ? badge(String(n), 'accent') : null);
      }),
    );
  }

  // ---- token rows
  const body = h('div', { class: 'th-tokens' });
  const resetAll = button(T('colResetAll'), { kind: 'secondary', icon: 'undo', onClick: () => {
    const name = nameOf(manifest());
    write(resetTheme(content.get('themeTokens') || {}, themeId));
    ctx.toast(T('colResetDone', { name }), 'info', { action: { label: T('undo'), onClick: () => content.undo() } });
  } });

  function readout(info, role, isSelf) {
    if (isSelf) return h('span', { class: 'th-read__self muted' }, T(role === 'bg' ? 'isBg' : 'isFg'));
    if (info.level === 'unknown') return null;
    const [label, hint, kind] = LEVEL[info.level];
    const where = T(role === 'bg' ? 'onBg' : 'onFg');
    const b = badge(`${info.ratio}:1 ${T(label)}`, kind);
    b.setAttribute('title', `${where}. ${T(hint)}`);
    b.setAttribute('aria-label', `${where}: ${info.ratio} to 1, ${T(label)}`);
    return h('span', { class: 'th-read__item' }, h('span', { class: 'th-read__where' }, where), b);
  }

  function buildRows() {
    rows = [];
    const tokens = (themeUi && themeUi[themeId] && themeUi[themeId].tokens) || [];
    if (tokens.length === 0) {
      replaceChildren(body, h('p', { class: 'muted' }, T('colNone')));
      resetAll.hidden = true;
      return;
    }
    resetAll.hidden = false;
    const list = h('ul', { class: 'th-list' });
    for (const token of tokens) {
      const label = ctx.t(token.label);
      const picker = colorInput({ value: tokenValue(overrides(), token), ariaLabel: T('colorOf', { name: label }), onChange: (hex) => write(setTokenOverride(content.get('themeTokens') || {}, themeId, token.var, hex, token.default)) });
      const reset = button(T('colReset'), { kind: 'ghost', icon: 'undo', ariaLabel: T('colResetOf', { name: label }), onClick: () => write(resetToken(content.get('themeTokens') || {}, themeId, token.var)) });
      const defaultNote = h('span', { class: 'th-token__default muted small' });
      const reads = h('div', { class: 'th-read' });
      list.append(h('li', { class: 'th-token' }, h('div', { class: 'th-token__name' }, h('span', { class: 'th-token__label' }, label), h('code', null, token.var)), h('div', { class: 'th-token__control' }, picker, reset), defaultNote, reads));
      rows.push({ token, picker, reset, defaultNote, reads });
    }
    replaceChildren(body, list);
  }

  function updateRows() {
    if (rows.length === 0) return;
    const ov = overrides();
    const tokens = rows.map((r) => r.token);
    const eff = effectiveColors(manifest(), tokens, ov);
    for (const row of rows) {
      const value = tokenValue(ov, row.token);
      row.picker.setValue(value);
      row.reset.disabled = !(row.token.var in ov);
      row.defaultNote.textContent = T('colDefault', { hex: tokenValue({}, row.token) });
      const isBg = row.token.var === eff.bgVar;
      const isFg = row.token.var === eff.fgVar;
      // two read-outs: against the page background and against the text colour; a token that IS one of them says so
      const vsBg = isBg ? readout(null, 'bg', true) : readout(contrastInfo(value, eff.bg), 'bg', false);
      const vsFg = isFg ? readout(null, 'fg', true) : readout(contrastInfo(value, eff.fg), 'fg', false);
      replaceChildren(row.reads, vsBg, vsFg);
    }
    resetAll.disabled = overrideCount(content.get('themeTokens') || {}, themeId) === 0;
  }

  // ---- live preview frame
  const frame = h('iframe', { class: 'th-frame', title: '', loading: 'lazy' });
  const frameBox = h('div', { class: 'th-livebox', hidden: !frameOpen }, frame);
  const toggleFrame = button('', { kind: 'secondary', icon: 'eye', onClick: () => {
    frameOpen = !frameOpen;
    syncFrameUi();
  } });
  const openTab = button(T('openTab'), { kind: 'ghost', icon: 'external', onClick: () => window.open(previewUrl(themeId), '_blank', 'noopener') });
  function post() {
    if (!frameOpen || !frameLoaded || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage({ type: 'site', content: content.validate().content }, window.location.origin);
    } catch {
      /* the page is not ready; the next change retries */
    }
  }
  frame.addEventListener('load', () => {
    if (!frame.getAttribute('src')) return;
    frameLoaded = true;
    post();
    setTimeout(post, 400);
  });
  function loadFrame() {
    frameLoaded = false;
    frame.title = T('liveTitle', { name: nameOf(manifest()) });
    frame.src = previewUrl(themeId);
  }
  function syncFrameUi() {
    frameBox.hidden = !frameOpen;
    toggleFrame.querySelector('.btn__text').textContent = T(frameOpen ? 'liveHide' : 'liveShow');
    toggleFrame.setAttribute('aria-pressed', String(frameOpen));
    if (frameOpen && frame.getAttribute('src') !== previewUrl(themeId)) loadFrame();
    else post();
  }

  // ---- assemble
  const stateBox = h('div', { class: 'th-state' });
  const el = h('div', { class: 'th-colours' }, pills, h('div', { class: 'btn-row' }, resetAll, toggleFrame, openTab), stateBox, h('div', { class: 'th-colours__main' }, body, frameBox));

  function renderState() {
    if (themeUi) {
      stateBox.replaceChildren();
      return;
    }
    if (loadError) {
      replaceChildren(stateBox, errorState({ title: T('colFail'), message: loadError.message, onRetry: load }));
      return;
    }
    replaceChildren(stateBox, skeleton({ lines: 3 }));
  }

  function load() {
    loadError = null;
    renderState();
    loadThemeUi().then(
      (ui) => {
        if (dead) return;
        themeUi = ui;
        renderState();
        buildRows();
        updateRows();
      },
      (err) => {
        if (dead) return;
        loadError = err;
        renderState();
      },
    );
  }

  function show(id) {
    if (!manifests.some((m) => m.id === id)) return;
    themeId = id;
    renderPills();
    if (themeUi) {
      buildRows();
      updateRows();
    }
    if (frameOpen) loadFrame();
  }

  const off = content.subscribe(() => {
    if (dead) return;
    renderPills();
    updateRows();
    clearTimeout(frameTimer);
    frameTimer = setTimeout(post, 150);
  });
  renderPills();
  syncFrameUi();
  load();

  return {
    el,
    show,
    destroy() {
      dead = true;
      clearTimeout(frameTimer);
      off();
    },
  };
}
