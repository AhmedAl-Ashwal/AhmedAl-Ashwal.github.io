// DOM builders shared by the insights views: SVG chart, bar lists, toggles, downloads. Every value reaches
// the page through textContent or attributes; the geometry comes from the pure helpers in insights-charts.js.
import { button, h } from '../ui.js';
import { areaPath, dayLabel, describeSeries, lineChartPath, nearestIndex, niceTicks, pointCoords, xTickIndexes, barWidths } from './insights-charts.js';
import { exportUrl, filenameFromDisposition, pct } from './insights-format.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const CSS_HREF = '/admin/css/views/insights.css';

/** Create an SVG element (document.createElementNS). attrs with null, undefined or false are skipped. */
export function svgEl(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : String(v));
  for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}

/** Append the insights stylesheet to <head> once; resolves when it has loaded (or failed, or 1.5 s passed). */
export function ensureInsightsCss() {
  let link = document.head.querySelector('link[data-insights-css]');
  if (!link) {
    link = h('link', { rel: 'stylesheet', href: CSS_HREF, 'data-insights-css': '' });
    document.head.append(link);
  }
  if (link.sheet) return Promise.resolve();
  return new Promise((resolve) => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => resolve(), { once: true });
    setTimeout(resolve, 1500);
  });
}

/** <time> showing a relative phrase, with the full date as its title. */
export function timeEl(ctx, ts) {
  const n = Number(ts);
  if (!(n > 0)) return h('span', { class: 'muted' }, '-');
  return h('time', { datetime: new Date(n).toISOString(), title: ctx.fmt.date(n) }, ctx.fmt.relative(n));
}

/** Two or more buttons where exactly one is pressed. options: [{id, label}] */
export function viewToggle({ label, options, value, onChange }) {
  const box = h('div', { class: 'seg', role: 'group', 'aria-label': label });
  const btns = options.map((o) =>
    h('button', {
      type: 'button',
      class: 'seg__btn',
      'aria-pressed': String(o.id === value),
      onclick: () => {
        if (value === o.id) return;
        value = o.id;
        btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].id === value)));
        onChange(value);
      },
    }, o.label),
  );
  box.append(...btns);
  box.set = (id) => {
    value = id;
    btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].id === value)));
  };
  return box;
}

/**
 * A chart and its table alternative behind a Chart / Table toggle.
 * `chart` may have refresh() (called when it becomes visible again so it can measure itself).
 */
export function chartWithTable({ chart, tableNode, tx }) {
  const chartBox = h('div', { class: 'chart-box' }, chart.el);
  const tableBox = h('div', { class: 'chart-table', hidden: true }, tableNode);
  const toggle = viewToggle({
    label: tx('c.showAs'),
    options: [
      { id: 'chart', label: tx('c.chart') },
      { id: 'table', label: tx('c.table') },
    ],
    value: 'chart',
    onChange: (v) => {
      chartBox.hidden = v !== 'chart';
      tableBox.hidden = v !== 'table';
      if (v === 'chart' && chart.refresh) chart.refresh();
    },
  });
  return { el: h('div', { class: 'chart-panel' }, h('div', { class: 'chart-panel__bar' }, toggle), chartBox, tableBox), toggle };
}

/**
 * Line and area chart of visits (solid line, circles) and unique visitors (dashed line, squares) per day.
 * Hover, touch and the arrow keys show a tooltip; a polite live region announces the day for screen readers.
 * @param {{days: {day: string, visits: number, uniques: number}[], lang: 'en'|'ar', fmtNumber: (n: number) => string, labels: {visits: string, uniques: string, tip: (day: string, v: string, u: string) => string, keys: string}}} o
 */
export function dailyChart({ days, lang, fmtNumber, labels }) {
  const H = 230;
  const M = { t: 14, r: 14, b: 30, l: 46 };
  let data = Array.isArray(days) ? days : [];
  let W = 0;
  let active = -1;
  let g = null; // geometry of the last render

  const root = h('div', { class: 'chart' });
  const plot = h('div', { class: 'chart__plot', dir: 'ltr' });
  const tip = h('div', { class: 'chart__tip', 'aria-hidden': 'true', hidden: true, dir: lang === 'ar' ? 'rtl' : 'ltr' });
  const live = h('p', { class: 'sr-only', 'aria-live': 'polite' });
  const help = h('p', { class: 'sr-only', id: `chart-help-${Math.random().toString(36).slice(2, 8)}` }, labels.keys);
  root.append(plot, live, help);

  function hide() {
    active = -1;
    tip.hidden = true;
    if (g) {
      g.guide.setAttribute('visibility', 'hidden');
      g.dotV.setAttribute('visibility', 'hidden');
      g.dotU.setAttribute('visibility', 'hidden');
    }
  }

  function show(i, announce) {
    if (!g || !data.length) return;
    active = Math.max(0, Math.min(data.length - 1, i));
    const d = data[active];
    const v = g.v[active];
    const u = g.u[active];
    g.guide.setAttribute('x1', v.x);
    g.guide.setAttribute('x2', v.x);
    g.guide.setAttribute('visibility', 'visible');
    g.dotV.setAttribute('cx', v.x);
    g.dotV.setAttribute('cy', v.y);
    g.dotV.setAttribute('visibility', 'visible');
    g.dotU.setAttribute('x', u.x - 4);
    g.dotU.setAttribute('y', u.y - 4);
    g.dotU.setAttribute('visibility', 'visible');
    tip.replaceChildren(
      h('strong', { class: 'chart__tip-day' }, dayLabel(d.day, lang, 'long')),
      h('span', { class: 'chart__tip-row' }, h('i', { class: 'key key--visits', 'aria-hidden': 'true' }), `${labels.visits}: `, h('b', null, fmtNumber(d.visits))),
      h('span', { class: 'chart__tip-row' }, h('i', { class: 'key key--uniques', 'aria-hidden': 'true' }), `${labels.uniques}: `, h('b', null, fmtNumber(d.uniques))),
    );
    tip.hidden = false;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    const px = M.l + v.x;
    const left = Math.max(0, Math.min(W - tw, px - tw / 2));
    const top = Math.max(0, M.t + Math.min(v.y, u.y) - th - 12);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    if (announce) live.textContent = labels.tip(dayLabel(d.day, lang, 'long'), fmtNumber(d.visits), fmtNumber(d.uniques));
  }

  function render() {
    const hadFocus = plot.contains(document.activeElement);
    const keep = active;
    W = Math.max(280, Math.floor(root.clientWidth || 640));
    const iw = W - M.l - M.r;
    const ih = H - M.t - M.b;
    const visits = data.map((d) => d.visits);
    const uniques = data.map((d) => d.uniques);
    const ticks = niceTicks(Math.max(0, ...visits, ...uniques));
    const top = ticks[ticks.length - 1];
    const v = pointCoords(visits, iw, ih, top);
    const u = pointCoords(uniques, iw, ih, top);
    const yOf = (t) => Math.round((ih - (t / top) * ih) * 100) / 100;

    const svg = svgEl('svg', {
      class: 'chart__svg',
      viewBox: `0 0 ${W} ${H}`,
      width: W,
      height: H,
      role: 'img',
      tabindex: '0',
      'aria-label': describeSeries(data, lang),
      'aria-describedby': help.id,
      dir: 'ltr',
    });
    const grid = svgEl('g', { class: 'chart__grid' });
    for (const t of ticks) {
      grid.append(svgEl('line', { x1: M.l, x2: W - M.r, y1: M.t + yOf(t), y2: M.t + yOf(t) }));
      grid.append(svgEl('text', { class: 'chart__tick', x: M.l - 8, y: M.t + yOf(t) + 4, 'text-anchor': 'end' }, fmtNumber(t)));
    }
    svg.append(grid);
    const idxs = xTickIndexes(data.length, W < 460 ? 4 : 8);
    for (const i of idxs) {
      const anchor = data.length === 1 ? 'middle' : i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle';
      svg.append(svgEl('text', { class: 'chart__tick', x: M.l + v[i].x, y: H - 8, 'text-anchor': anchor }, dayLabel(data[i].day, lang)));
    }
    const inner = svgEl('g', { transform: `translate(${M.l} ${M.t})` });
    inner.append(
      svgEl('path', { class: 'chart__area', d: areaPath(visits, iw, ih, top) }),
      svgEl('path', { class: 'chart__line chart__line--uniques', d: lineChartPath(uniques, iw, ih, top) }),
      svgEl('path', { class: 'chart__line chart__line--visits', d: lineChartPath(visits, iw, ih, top) }),
    );
    if (data.length <= 14) {
      u.forEach((p) => inner.append(svgEl('rect', { class: 'chart__mark chart__mark--uniques', x: p.x - 3, y: p.y - 3, width: 6, height: 6 })));
      v.forEach((p) => inner.append(svgEl('circle', { class: 'chart__mark chart__mark--visits', cx: p.x, cy: p.y, r: 3 })));
    }
    const guide = svgEl('line', { class: 'chart__guide', x1: 0, x2: 0, y1: 0, y2: ih, visibility: 'hidden' });
    const dotV = svgEl('circle', { class: 'chart__dot chart__dot--visits', r: 5, visibility: 'hidden' });
    const dotU = svgEl('rect', { class: 'chart__dot chart__dot--uniques', width: 8, height: 8, visibility: 'hidden' });
    const hit = svgEl('rect', { class: 'chart__hit', x: 0, y: 0, width: iw, height: ih });
    inner.append(guide, dotV, dotU, hit);
    svg.append(inner);

    const fromPointer = (ev) => {
      const box = hit.getBoundingClientRect();
      const scale = box.width ? box.width / iw : 1;
      show(nearestIndex((ev.clientX - box.left) / scale, data.length, iw), false);
    };
    hit.addEventListener('pointermove', fromPointer);
    hit.addEventListener('pointerdown', fromPointer);
    hit.addEventListener('pointerleave', (ev) => {
      if (ev.pointerType !== 'touch' && document.activeElement !== svg) hide();
    });
    svg.addEventListener('focus', () => show(active >= 0 ? active : data.length - 1, true));
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', (ev) => {
      if (!data.length) return;
      const at = active < 0 ? data.length - 1 : active;
      const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: data.length - 1 }[ev.key];
      if (ev.key === 'Escape') {
        hide();
        return;
      }
      if (next === undefined) return;
      ev.preventDefault();
      show(next, true);
    });

    g = { guide, dotV, dotU, v, u };
    plot.replaceChildren(svg, tip);
    tip.hidden = true;
    if (hadFocus) svg.focus({ preventScroll: true });
    else if (keep >= 0 && data.length) show(keep, false);
  }

  let lastWidth = 0;
  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
        const w = root.clientWidth;
        if (w && Math.abs(w - lastWidth) > 2) {
          lastWidth = w;
          render();
        }
      })
    : null;
  if (ro) ro.observe(root);
  render();

  return {
    el: root,
    update(next) {
      data = Array.isArray(next) ? next : [];
      active = -1;
      render();
    },
    refresh() {
      lastWidth = 0;
      render();
    },
    destroy() {
      if (ro) ro.disconnect();
    },
  };
}

/**
 * Horizontal bars with a label, a count and a share on the first line; the bar is decoration (aria-hidden),
 * the numbers are text, so the list is its own table alternative.
 * @param {{items: {k: string, n: number, other?: boolean}[], total?: number, label: (k: string) => string, fmtNumber: (n: number) => string, empty: string}} o
 */
export function barList({ items, total = 0, label, fmtNumber, empty }) {
  if (!items.length) return h('p', { class: 'muted bars__empty' }, empty);
  const widths = barWidths(items);
  return h(
    'ul',
    { class: 'bars' },
    items.map((it, i) => {
      const name = it.other ? it.k : label(it.k);
      const share = total > 0 ? ` (${pct(it.n, total)}%)` : '';
      const fill = h('span', { class: 'bars__fill' });
      fill.style.setProperty('--w', `${widths[i]}%`);
      return h(
        'li',
        { class: ['bars__item', it.other && 'is-other'] },
        h('div', { class: 'bars__head' }, h('span', { class: 'bars__label', title: name }, name), h('span', { class: 'bars__value' }, `${fmtNumber(it.n)}${share}`)),
        h('div', { class: 'bars__track', 'aria-hidden': 'true' }, fill),
      );
    }),
  );
}

/** <dl> of label / value pairs; values may be strings or nodes. Rows with a null value are skipped. */
export function descList(rows) {
  return h(
    'dl',
    { class: 'desc' },
    rows
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([label, value]) => h('div', { class: 'desc__row' }, h('dt', null, label), h('dd', null, value))),
  );
}

/** Copy text to the clipboard. Resolves true on success. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { class: 'sr-only', 'aria-hidden': 'true', tabindex: '-1' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/**
 * Download an export through fetch and a blob link. The admin cookie travels with the request
 * (same origin); the URL carries only `what` and `format`. A GET needs no X-Admin header.
 * @returns {Promise<string>} the file name
 */
export async function downloadExport(ctx, what, format) {
  const res = await fetch(exportUrl(what, format), { credentials: 'same-origin', cache: 'no-store' });
  if (res.status === 401) {
    ctx.api.get('/api/session').catch(() => {}); // lets the app show its sign-in screen
    throw Object.assign(new Error('unauthorized'), { status: 401 });
  }
  if (!res.ok) {
    let message = '';
    try {
      message = ((await res.json()) || {}).message || '';
    } catch {
      message = '';
    }
    throw new Error(message || `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const name = filenameFromDisposition(res.headers.get('Content-Disposition'), `${what}.${format}`);
  const href = URL.createObjectURL(blob);
  const a = h('a', { href, download: name, class: 'sr-only' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
  return name;
}

/** JSON and CSV buttons for one export. */
export function exportButtons(ctx, tx, what) {
  const row = h('div', { class: 'btn-row' });
  const make = (format, key) => {
    const b = button(tx(key), {
      kind: 'secondary',
      icon: 'download',
      onClick: async () => {
        row.querySelectorAll('button').forEach((x) => (x.disabled = true));
        try {
          const name = await downloadExport(ctx, what, format);
          ctx.toast(tx('c.exportDone', { name }), 'success');
        } catch (err) {
          ctx.toast(tx('c.exportFail', { msg: err && err.status === 401 ? tx('c.sessionEnded') : err && err.message ? err.message : '' }), 'error');
        } finally {
          row.querySelectorAll('button').forEach((x) => (x.disabled = false));
        }
      },
    });
    return b;
  };
  row.append(make('json', 'c.exportJson'), make('csv', 'c.exportCsv'));
  return row;
}
