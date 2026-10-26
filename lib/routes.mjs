// URL to function map shared by scripts/dev-server.mjs and the test that keeps vercel.json in step.
// Pure: no I/O. Vercel has one function per api/*.mjs file and the Hobby plan caps those at 12, so the
// auth and admin endpoints share api/auth.mjs and api/admin.mjs and are told apart by the query param `r`.
// The browser-facing URLs never change (/api/login, /api/admin/stats, ...); vercel.json maps them here.

/** `r` values api/auth.mjs dispatches on (handlers in lib/handlers/<r>.mjs). */
export const AUTH_ROUTES = Object.freeze(['login', 'logout', 'session']);
/** `r` values api/admin.mjs dispatches on (handlers in lib/handlers/admin-<r>.mjs). */
export const ADMIN_ROUTES = Object.freeze(['content', 'versions', 'restore', 'messages', 'stats', 'visitors', 'purge', 'export', 'diagnostics']);
/** Standalone functions that keep their own file: URL path to entry. */
export const PUBLIC_ROUTES = Object.freeze({
  '/': 'api/page.mjs',
  '/api/content': 'api/content.mjs',
  '/api/hit': 'api/hit.mjs',
  '/api/message': 'api/message.mjs',
});

/**
 * Every fixed path and where it goes. `query` holds the params vercel.json adds to the request.
 * @type {ReadonlyArray<Readonly<{path: string, entry: string, query: Readonly<Record<string, string>>}>>}
 */
export const ROUTE_TABLE = Object.freeze([
  ...Object.entries(PUBLIC_ROUTES).map(([path, entry]) => Object.freeze({ path, entry, query: Object.freeze({}) })),
  ...AUTH_ROUTES.map((r) => Object.freeze({ path: `/api/${r}`, entry: 'api/auth.mjs', query: Object.freeze({ r }) })),
  ...ADMIN_ROUTES.map((r) => Object.freeze({ path: `/api/admin/${r}`, entry: 'api/admin.mjs', query: Object.freeze({ r }) })),
]);

const BY_PATH = new Map(ROUTE_TABLE.map((row) => [row.path, row]));
// /themes/<id>, /themes/<id>/ and /themes/<id>/index.html are the static-host redirect target: the page function
// serves them with ?theme=<id> so they also get the cookie, the SEO tags and the live content.
const THEME_RE = /^\/themes\/([a-z]+)(?:\/|\/index\.html)?$/;

/**
 * Which function answers a URL pathname (no query string), or null when none does (a static file or a 404).
 * @param {string} pathname
 * @returns {{entry: string, query: Record<string, string>} | null}
 */
export function resolveApi(pathname) {
  if (typeof pathname !== 'string') return null;
  const row = BY_PATH.get(pathname);
  if (row) return { entry: row.entry, query: { ...row.query } };
  const theme = THEME_RE.exec(pathname);
  if (theme) return { entry: 'api/page.mjs', query: { theme: theme[1] } };
  return null;
}
