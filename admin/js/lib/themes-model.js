// Pure helpers for the themes view: enabled set rules, colour token overrides, contrast grading, popularity numbers.
// No DOM and no globals; values may be frozen (working copy), so nothing is mutated.
import { THEME_IDS } from '../../../lib/schema.mjs';
import { contrastRatio, normalizeHex } from '../ui.js';

export { THEME_IDS };

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ------------------------------------------------------------------------------------------------ enabled set, default

/** Valid theme ids only, once each, in site order. */
export function orderEnabled(ids) {
  const set = new Set(Array.isArray(ids) ? ids : []);
  return THEME_IDS.filter((id) => set.has(id));
}

/** The themes setting with one theme switched on or off. The default is never changed here: a problem is reported instead. */
export function toggleEnabled(themes, id, on) {
  if (!THEME_IDS.includes(id)) return themes;
  const cur = new Set(themes && Array.isArray(themes.enabled) ? themes.enabled : []);
  if (on) cur.add(id);
  else cur.delete(id);
  return { ...themes, enabled: orderEnabled([...cur]) };
}

/**
 * What is wrong with the enabled set and the default, as codes at the schema's paths:
 *   noneEnabled (themes.enabled), unknownDefault and defaultNotEnabled (themes.default).
 * 'random' is always acceptable as the default while at least one theme is enabled.
 * @returns {Array<{path: string, code: string, id?: string}>}
 */
export function themeSettingsProblems(themes) {
  const out = [];
  const enabled = themes && Array.isArray(themes.enabled) ? themes.enabled.filter((id) => THEME_IDS.includes(id)) : [];
  const def = themes ? themes.default : '';
  if (enabled.length === 0) out.push({ path: 'themes.enabled', code: 'noneEnabled' });
  if (def !== 'random') {
    if (!THEME_IDS.includes(def)) out.push({ path: 'themes.default', code: 'unknownDefault', id: String(def ?? '') });
    else if (enabled.length > 0 && !enabled.includes(def)) out.push({ path: 'themes.default', code: 'defaultNotEnabled', id: def });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ colour tokens

const same = (a, b) => {
  const x = normalizeHex(a);
  return x !== null && x === normalizeHex(b);
};

/** The colour a token shows: its override when there is a valid one, else its default. */
export function tokenValue(overrides, token) {
  const o = isObj(overrides) ? overrides[token.var] : undefined;
  return normalizeHex(o) || normalizeHex(token.default) || token.default;
}

/**
 * The whole themeTokens setting with one override changed. An override equal to the theme's default is removed (an
 * override must be a real change), and a theme left with no overrides is dropped, as the schema does.
 */
export function setTokenOverride(all, themeId, varName, hex, defaultHex) {
  const color = normalizeHex(hex);
  if (!color) return all;
  const base = isObj(all) ? all : {};
  const mine = { ...(isObj(base[themeId]) ? base[themeId] : {}) };
  if (same(color, defaultHex)) delete mine[varName];
  else mine[varName] = color;
  const next = { ...base };
  if (Object.keys(mine).length === 0) delete next[themeId];
  else next[themeId] = mine;
  return next;
}

export function resetToken(all, themeId, varName) {
  const base = isObj(all) ? all : {};
  if (!isObj(base[themeId]) || !(varName in base[themeId])) return base;
  const mine = { ...base[themeId] };
  delete mine[varName];
  const next = { ...base };
  if (Object.keys(mine).length === 0) delete next[themeId];
  else next[themeId] = mine;
  return next;
}

export function resetTheme(all, themeId) {
  const base = isObj(all) ? all : {};
  if (!(themeId in base)) return base;
  const next = { ...base };
  delete next[themeId];
  return next;
}

/** Number of overrides a theme has. */
export const overrideCount = (all, themeId) => (isObj(all) && isObj(all[themeId]) ? Object.keys(all[themeId]).length : 0);

// ------------------------------------------------------------------------------------------------ contrast

/**
 * WCAG level of a contrast ratio: 'aaa' (7 and up), 'aa' (4.5, normal text), 'large' (3, large text and interface
 * parts only), 'fail' (below 3), 'unknown' (not a number).
 */
export function contrastLevel(ratio) {
  if (typeof ratio !== 'number' || !Number.isFinite(ratio)) return 'unknown';
  if (ratio >= 7) return 'aaa';
  if (ratio >= 4.5) return 'aa';
  if (ratio >= 3) return 'large';
  return 'fail';
}

/** {ratio, level} of one colour on another. */
export function contrastInfo(color, on) {
  const ratio = contrastRatio(color, on);
  return { ratio, level: contrastLevel(ratio) };
}

/**
 * The page background and text colours a token is compared with. They are the manifest `bg` and `fg`, except that
 * when the theme exposes a token whose default IS that colour, the token's current value is used, so editing the
 * background itself keeps the read-outs honest.
 * @returns {{bg: string, fg: string, bgVar: string|null, fgVar: string|null}}
 */
export function effectiveColors(manifest, tokens, overrides) {
  const list = Array.isArray(tokens) ? tokens : [];
  const pick = (colour) => {
    const t = list.find((x) => same(x.default, colour));
    return t ? { value: tokenValue(overrides, t), variable: t.var } : { value: normalizeHex(colour) || colour, variable: null };
  };
  const bg = pick(manifest && manifest.bg);
  const fg = pick(manifest && manifest.fg);
  return { bg: bg.value, fg: fg.value, bgVar: bg.variable, fgVar: fg.variable };
}

// ------------------------------------------------------------------------------------------------ popularity

/** From the stats `themes[]`: id -> {visits, avgDur, events, share (0 to 1 of all theme visits)}. Missing themes get zeros. */
export function mergePopularity(statsThemes) {
  const list = Array.isArray(statsThemes) ? statsThemes : [];
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  const total = list.reduce((sum, t) => sum + (t && THEME_IDS.includes(t.id) ? n(t.visits) : 0), 0);
  const out = new Map();
  for (const id of THEME_IDS) out.set(id, { visits: 0, avgDur: 0, events: 0, share: 0 });
  for (const t of list) {
    if (!t || !out.has(t.id)) continue;
    out.set(t.id, { visits: n(t.visits), avgDur: n(t.avgDur), events: n(t.events), share: total > 0 ? n(t.visits) / total : 0 });
  }
  return out;
}
