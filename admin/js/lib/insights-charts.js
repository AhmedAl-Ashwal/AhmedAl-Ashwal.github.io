// Pure chart builders for the insights views: numbers in, numbers or strings out. No DOM, no network.
// The DOM side (SVG elements, tooltips, tables) lives in insights-dom.js and only calls these.

const finite = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Axis tick values from 0 up to a "nice" maximum that holds `max`: niceTicks(37) -> [0, 10, 20, 30, 40].
 * Counts are whole numbers, so the step never drops below 1. Garbage or zero gives [0, 1].
 * @param {number} max
 * @param {number} [count] target number of intervals
 * @returns {number[]}
 */
export function niceTicks(max, count = 4) {
  const m = finite(max);
  if (m <= 0) return [0, 1];
  const raw = m / Math.min(20, Math.max(1, Math.round(finite(count)) || 4));
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  let step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  if (step < 1) step = 1;
  const top = Math.ceil(m / step - 1e-9) * step;
  const out = [];
  for (let v = 0, guard = 0; v <= top + step / 1e6 && guard < 64; v += step, guard++) out.push(round2(v));
  return out;
}

/**
 * Pixel coordinates of a series inside a w x h box (y grows downward; the largest value touches y = 0).
 * One point sits in the middle; many points span the full width. `max` lets two series share one scale.
 * @param {number[]} values
 * @param {number} w
 * @param {number} h
 * @param {number} [max]
 * @returns {{x: number, y: number, v: number}[]}
 */
export function pointCoords(values, w, h, max) {
  const vs = Array.isArray(values) ? values.map((v) => Math.max(0, finite(v))) : [];
  const W = Math.max(0, finite(w));
  const H = Math.max(0, finite(h));
  const top = max === undefined || max === null ? Math.max(0, ...vs) : Math.max(0, finite(max));
  const n = vs.length;
  return vs.map((v, i) => ({
    x: round2(n === 1 ? W / 2 : (i * W) / (n - 1)),
    y: round2(top > 0 ? H - (Math.min(v, top) / top) * H : H),
    v,
  }));
}

/**
 * SVG path data ("M x y L x y ...") of a line through the values. '' for no values; one value draws a
 * zero-length segment (a dot with a round line cap). Never contains NaN.
 */
export function lineChartPath(values, w, h, max) {
  const pts = pointCoords(values, w, h, max);
  if (!pts.length) return '';
  const first = pts[0];
  return `M${first.x} ${first.y}` + pts.slice(pts.length === 1 ? 0 : 1).map((p) => ` L${p.x} ${p.y}`).join('');
}

/** Closed SVG path of the area under the same line (down to y = h). '' for no values. */
export function areaPath(values, w, h, max) {
  const pts = pointCoords(values, w, h, max);
  if (!pts.length) return '';
  const base = round2(Math.max(0, finite(h)));
  const last = pts[pts.length - 1];
  return `M${pts[0].x} ${base}` + pts.map((p) => ` L${p.x} ${p.y}`).join('') + ` L${last.x} ${base} Z`;
}

/**
 * Bar lengths in percent (0 to 100, one decimal) for `{n}` items or plain numbers, relative to the largest.
 * A non-zero value never gets less than 2 so it stays visible; all zero gives zeros.
 * @param {Array<{n?: number}|number>} items
 * @returns {number[]}
 */
export function barWidths(items) {
  const vals = (Array.isArray(items) ? items : []).map((it) => Math.max(0, finite(it !== null && typeof it === 'object' ? it.n : it)));
  const max = Math.max(0, ...vals);
  if (max <= 0) return vals.map(() => 0);
  return vals.map((v) => (v <= 0 ? 0 : Math.max(2, Math.round((v / max) * 1000) / 10)));
}

/** Index of the point nearest to pointer position x (0..w) for `count` evenly spread points. */
export function nearestIndex(x, count, w) {
  const n = Math.max(0, Math.trunc(finite(count)));
  if (n <= 1) return 0;
  const width = finite(w);
  if (width <= 0) return 0;
  return Math.min(n - 1, Math.max(0, Math.round((finite(x) / width) * (n - 1))));
}

/** Indexes to label on the x axis: first, last and evenly spaced ones between, at most `maxTicks`. */
export function xTickIndexes(count, maxTicks = 6) {
  const n = Math.max(0, Math.trunc(finite(count)));
  if (n === 0) return [];
  if (n === 1) return [0];
  const k = Math.max(2, Math.min(n, Math.trunc(finite(maxTicks)) || 6));
  if (n <= k) return Array.from({ length: n }, (_, i) => i); // few days: label every one
  const out = new Set();
  for (let i = 0; i < k; i++) out.add(Math.round((i * (n - 1)) / (k - 1)));
  return [...out];
}

const locale = (lang) => (lang === 'ar' ? 'ar-u-nu-latn' : 'en');

/** "Oct 22" (short) or "Oct 22, 2026" (long) for a 'YYYY-MM-DD' UTC day; the input comes back when it is not a date. */
export function dayLabel(day, lang = 'en', style = 'short') {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return String(day ?? '');
  const opts = style === 'long' ? { dateStyle: 'medium', timeZone: 'UTC' } : { month: 'short', day: 'numeric', timeZone: 'UTC' };
  return new Intl.DateTimeFormat(locale(lang), opts).format(d);
}

const nf = (lang, n) => new Intl.NumberFormat(locale(lang)).format(finite(n));

/**
 * A count with its noun in the right grammatical number. English: forms [one, other]. Arabic: forms
 * [one, two, few (3 to 10), many]; one and two carry no digit.
 * @param {'en'|'ar'} lang
 * @param {number} n
 * @param {string[]} en
 * @param {string[]} ar
 */
export function countNoun(lang, n, en, ar) {
  const v = Math.max(0, Math.trunc(finite(n)));
  const num = nf(lang, v);
  if (lang !== 'ar') return `${num} ${v === 1 ? en[0] : en[1]}`;
  if (v === 1) return ar[0];
  if (v === 2) return ar[1];
  const last = v % 100;
  return `${num} ${last >= 3 && last <= 10 ? ar[2] : ar[3]}`;
}

const VISITS = { en: ['visit', 'visits'], ar: ['زيارة واحدة', 'زيارتان', 'زيارات', 'زيارة'] };
const DAYS = { en: ['day', 'days'], ar: ['يوم واحد', 'يومين', 'أيام', 'يوماً'] };

/**
 * One-sentence summary of the per-day series for `aria-label` and the caption.
 * @param {{day: string, visits?: number, uniques?: number}[]} days
 * @param {'en'|'ar'} lang
 */
export function describeSeries(days, lang = 'en') {
  const rows = Array.isArray(days) ? days : [];
  const visits = rows.reduce((s, r) => s + Math.max(0, finite(r && r.visits)), 0);
  const ar = lang === 'ar';
  if (!rows.length || visits <= 0) return ar ? 'الزيارات اليومية. لا توجد زيارات في هذه الفترة.' : 'Visits per day. No visits in this range.';
  let peak = rows[0];
  for (const r of rows) if (finite(r.visits) > finite(peak.visits)) peak = r;
  const span = rows.length;
  const c = (n, f) => countNoun(lang, n, f.en, f.ar);
  return ar
    ? `الزيارات والزوار الفريدون يومياً خلال ${c(span, DAYS)}: ${c(visits, VISITS)} في المجموع. الذروة ${c(peak.visits, VISITS)} يوم ${dayLabel(peak.day, lang)}.`
    : `Visits and unique visitors per day over ${c(span, DAYS)}: ${c(visits, VISITS)} in total. Peak ${c(peak.visits, VISITS)} on ${dayLabel(peak.day, lang)}.`;
}
