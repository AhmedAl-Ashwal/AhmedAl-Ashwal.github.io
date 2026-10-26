// Themes: which design is the default (or random for an A/B test), which designs visitors may use with their
// popularity, the theme switcher on or off, and the colour tokens of each design with a live contrast check.
import { badge, bindContent, boundToggle, button, card, errorState, field, h, pageHeader, replaceChildren, select, skeleton } from '../ui.js';
import { ensureStylesheet } from '../lib/pricing-assets.js';
import { THEME_IDS, mergePopularity, overrideCount, themeSettingsProblems, toggleEnabled } from '../lib/themes-model.js';
import { createTokenEditor, previewUrl } from '../lib/themes-tokens.js';
import { S, fill } from '../lib/themes-text.js';

export const meta = { id: 'themes', group: 'site', title: S.title, order: 10, icon: 'palette' };

export async function mount(root, ctx) {
  await ensureStylesheet('/admin/css/views/themes.css'); // the view is drawn with its styles, not before them
  const { content } = ctx;
  const T = (key, vars) => fill(ctx.t(S[key]), vars);
  const num = (n) => ctx.fmt.number(n);
  const manifests = (Array.isArray(window.THEMES) ? window.THEMES : []).filter((m) => THEME_IDS.includes(m.id));
  const nameOf = (id) => {
    const m = manifests.find((x) => x.id === id);
    return m ? ctx.t({ en: m.en, ar: m.ar }) : id;
  };
  let alive = true;

  if (manifests.length === 0) {
    root.append(pageHeader({ title: T('title'), description: T('desc') }), errorState({ title: T('colFail') }));
    return () => {};
  }

  const settings = () => content.get('themes') || { default: '', enabled: [], switcher: true };

  // ---------------------------------------------------------------- default theme
  const defSelect = select({ options: [], value: settings().default || '', ariaLabel: T('defLabel'), onChange: (v) => content.set('themes.default', v) });
  const defField = field(T('defLabel'), defSelect);
  const defCard = card({ title: T('defTitle'), className: 'th-default' }, defField);
  const problemText = (p) => {
    if (p.code === 'noneEnabled') return T('pNone');
    if (p.code === 'defaultNotEnabled') return T('pDefaultOff', { name: nameOf(p.id) });
    return T('pUnknown');
  };
  function renderDefault() {
    const st = settings();
    const enabled = Array.isArray(st.enabled) ? st.enabled : [];
    const options = [h('option', { value: 'random' }, T('defRandom')), ...manifests.map((m) => h('option', { value: m.id, disabled: !enabled.includes(m.id) && m.id !== st.default }, enabled.includes(m.id) || m.id === 'random' ? nameOf(m.id) : T('defOff', { name: nameOf(m.id) })))];
    defSelect.select.replaceChildren(...options);
    defSelect.setValue(st.default || '');
    defField.setHint(st.default === 'random' ? T('defRandomText') : st.default ? T('defSpecific', { name: nameOf(st.default) }) : '');
    const problems = themeSettingsProblems(st).filter((p) => p.path === 'themes.default');
    const fallback = problems.length === 0 ? content.issues('themes.default').errors : [];
    const msg = problems.length ? problems.map(problemText).join(' ') : fallback.map((e) => e.message).join(' ');
    defField.setError(msg);
  }

  // ---------------------------------------------------------------- switcher
  const switcherCard = card({ title: T('swTitle'), className: 'th-switcher' }, boundToggle(content, 'themes.switcher', { label: T('swLabel'), hint: T('swHint') }));

  // ---------------------------------------------------------------- available designs
  let stats = { state: 'loading', data: mergePopularity([]) };
  let statsSeq = 0;
  const setError = h('p', { class: 'field__error', role: 'alert', hidden: true });
  const statsNote = h('div', { class: 'th-statsnote' });
  const cards = new Map();

  function previewTab(id) {
    const w = window.open(previewUrl(id), '_blank');
    if (!w) {
      ctx.toast(ctx.t({ en: 'The browser blocked the new tab. Allow pop-ups for this site.', ar: 'منع المتصفح التبويب الجديد. اسمح بالنوافذ المنبثقة لهذا الموقع.' }), 'warn');
      return;
    }
    // the new tab shows the saved site first; hand it the draft so colour edits show up there too
    const push = () => {
      try {
        w.postMessage({ type: 'site', content: content.validate().content }, window.location.origin);
      } catch {
        /* the tab is closed or not ready */
      }
    };
    [700, 1600, 3200].forEach((ms) => setTimeout(push, ms));
  }

  function buildCard(m) {
    const name = ctx.t({ en: m.en, ar: m.ar });
    const check = h('input', { type: 'checkbox', class: 'th-card__check', dataset: { theme: m.id }, onchange: () => content.set('themes', toggleEnabled(settings(), m.id, check.checked)) });
    const swatch = h('span', { class: 'th-swatch', 'aria-hidden': 'true' }, [m.accent, m.bg, m.fg].map((c) => h('i', { style: { background: c } })));
    const defaultBadge = h('span', { class: 'th-card__badge' });
    const head = h('label', { class: 'th-card__head' }, check, swatch, h('span', { class: 'th-card__name' }, name), defaultBadge);
    const stat = h('div', { class: 'th-card__stats', 'aria-live': 'polite' });
    const colours = h('span', { class: 'th-card__changed small muted' });
    const colourBtn = button(T('colours'), { kind: 'secondary', icon: 'palette', ariaLabel: T('coloursOf', { name }), onClick: () => {
      tokens.show(m.id);
      coloursCard.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } });
    const previewBtn = button(T('preview'), { kind: 'secondary', icon: 'eye', ariaLabel: T('previewOf', { name }), onClick: () => previewTab(m.id) });
    const li = h('li', { class: 'th-card' }, head, h('p', { class: 'th-card__line' }, ctx.t(m.line)), h('p', { class: 'th-card__tags small muted' }, ctx.t(m.tags)), stat, colours, h('div', { class: 'btn-row' }, previewBtn, colourBtn));
    cards.set(m.id, { li, check, defaultBadge, stat, colours });
    return li;
  }

  function renderStats(id) {
    const c = cards.get(id);
    if (stats.state === 'loading') return replaceChildren(c.stat, skeleton({ lines: 2 }));
    if (stats.state !== 'ok') return replaceChildren(c.stat);
    const d = stats.data.get(id);
    if (!d || d.visits === 0) return replaceChildren(c.stat, h('p', { class: 'muted small' }, T('statsNone')));
    return replaceChildren(
      c.stat,
      h('p', { class: 'th-stat__line' }, h('strong', null, d.visits === 1 ? T('visitsOne') : T('visits', { n: num(d.visits) })), d.avgDur ? ` · ${T('avg', { t: ctx.fmt.duration(d.avgDur) })}` : '', ` · ${T('actions', { n: num(d.events) })}`),
      h('div', { class: 'th-bar', role: 'img', 'aria-label': T('share', { p: num(Math.round(d.share * 100)) }) }, h('span', { style: { width: `${Math.max(2, Math.round(d.share * 100))}%` } })),
      h('p', { class: 'muted small' }, T('share', { p: num(Math.round(d.share * 100)) })),
    );
  }

  function renderCards() {
    const st = settings();
    const enabled = Array.isArray(st.enabled) ? st.enabled : [];
    const all = content.get('themeTokens') || {};
    for (const m of manifests) {
      const c = cards.get(m.id);
      const on = enabled.includes(m.id);
      c.check.checked = on;
      c.li.classList.toggle('is-on', on);
      replaceChildren(c.defaultBadge, st.default === m.id ? badge(T('isDefault'), 'accent') : null);
      const n = overrideCount(all, m.id);
      c.colours.textContent = n ? (n === 1 ? T('changedOne') : T('changedN', { n: num(n) })) : '';
      renderStats(m.id);
    }
    const problems = themeSettingsProblems(st).filter((p) => p.path === 'themes.enabled');
    const msg = problems.map(problemText).join(' ');
    setError.textContent = msg;
    setError.hidden = !msg;
  }

  const setList = h('ul', { class: 'th-grid' }, manifests.map(buildCard));
  const setCard = card({ title: T('setTitle'), description: T('setDesc'), className: 'th-set' }, statsNote, setError, setList);

  async function loadStats() {
    const token = ++statsSeq;
    stats = { state: 'loading', data: stats.data };
    renderCards();
    statsNote.replaceChildren();
    try {
      const res = await ctx.api.get('/api/admin/stats?range=30d');
      if (!alive || token !== statsSeq) return;
      stats = { state: 'ok', data: mergePopularity(res && res.themes) };
    } catch (err) {
      if (!alive || token !== statsSeq) return;
      const off = err && (err.status === 404 || err.status === 501);
      stats = { state: off ? 'off' : 'fail', data: mergePopularity([]) };
      if (!(err && err.status === 401)) {
        replaceChildren(statsNote, h('p', { class: 'muted small' }, T(off ? 'statsOff' : 'statsFail')), off ? null : button(ctx.tr('ui.retry'), { kind: 'ghost', icon: 'refresh', onClick: loadStats }));
      }
    }
    renderCards();
  }

  // ---------------------------------------------------------------- colours
  const startTheme = settings().default && settings().default !== 'random' ? settings().default : (settings().enabled || [])[0];
  const tokens = createTokenEditor(ctx, { manifests, initial: startTheme });
  const coloursCard = card({ title: T('colTitle'), description: T('colDesc'), className: 'th-colours-card' }, tokens.el);

  root.append(pageHeader({ title: T('title'), description: T('desc') }), h('div', { class: 'th-top' }, defCard, switcherCard), setCard, coloursCard);
  bindContent(content, root, () => {
    renderDefault();
    renderCards();
  });
  loadStats();

  return () => {
    alive = false;
    tokens.destroy();
  };
}
