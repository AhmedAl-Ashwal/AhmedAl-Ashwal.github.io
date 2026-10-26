// Pure theme choice for GET /. No I/O, no redirects, so a bad cookie can never loop.

/** Ids and order of the nine themes (same as THEME_IDS in lib/schema.mjs). */
export const DEFAULT_THEME_IDS = ['ledger', 'guilloche', 'bench', 'cinematic', 'blueprint', 'broadside', 'desktop', 'neon', 'aurora'];
export const FALLBACK_THEME = 'cinematic';

/**
 * Precedence: `?theme=` (valid and enabled) > cookie `aa_theme` > `settings.default`
 * (`'random'` picks among the enabled themes for a new visitor and asks for a cookie) >
 * `cinematic` (or the first enabled theme when cinematic is disabled).
 * Unknown or disabled ids are ignored at every step.
 *
 * @param {{query?: string|{theme?: string}|null, cookie?: string|null, settings?: {default?: string, enabled?: string[]}|null, random?: (() => number)|number}} input
 * @returns {{id: string, setCookie: boolean, source: 'query'|'cookie'|'default'|'random'|'fallback'}}
 */
export function pickTheme({ query, cookie, settings, random = Math.random } = {}) {
  const enabled = Array.isArray(settings && settings.enabled) && settings.enabled.length
    ? [...new Set(settings.enabled.filter((x) => typeof x === 'string'))]
    : DEFAULT_THEME_IDS;
  const ok = (id) => typeof id === 'string' && enabled.includes(id);

  const q = query && typeof query === 'object' ? query.theme : query;
  if (ok(q)) return { id: q, setCookie: q !== cookie, source: 'query' };
  if (ok(cookie)) return { id: cookie, setCookie: false, source: 'cookie' };

  const def = settings && settings.default;
  if (def === 'random') {
    const r = typeof random === 'function' ? random() : Number(random);
    const i = Math.min(enabled.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * enabled.length)));
    return { id: enabled[i], setCookie: true, source: 'random' };
  }
  if (ok(def)) return { id: def, setCookie: false, source: 'default' };
  return { id: enabled.includes(FALLBACK_THEME) ? FALLBACK_THEME : enabled[0], setCookie: false, source: 'fallback' };
}
