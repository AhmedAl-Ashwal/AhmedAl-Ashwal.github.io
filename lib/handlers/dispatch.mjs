// Turns a { name: handler } map into one Vercel function that picks the handler from the query param `r`
// (vercel.json adds it: /api/login -> /api/auth.mjs?r=login). The entry file imports every handler
// statically so Vercel's file tracing bundles them; nothing is loaded by a computed path.
import { HttpError, handle, queryOf } from '../http.mjs';

/**
 * The handler name of a request. First `r` in the URL query (exactly one: a client-supplied extra `r`
 * is ambiguous, so it names nothing), then the platform-parsed `req.query.r`, then the last path segment
 * (/api/admin/stats) in case the platform hands the function the original path without the added query.
 */
function routeName(req) {
  const fromUrl = queryOf(req).getAll('r');
  if (fromUrl.length) return fromUrl.length === 1 ? fromUrl[0] : '';
  if (req.query && typeof req.query.r === 'string' && req.query.r) return req.query.r;
  try {
    return new URL(req.url || '/', 'http://localhost').pathname.split('/').filter(Boolean).pop() || '';
  } catch {
    return '';
  }
}

/**
 * @param {Record<string, (req: any, res: any) => Promise<void>|void>} handlers
 * @returns {(req: any, res: any) => Promise<void>}
 */
export function dispatcher(handlers) {
  const table = new Map(Object.entries(handlers));
  const notFound = handle(async () => {
    throw new HttpError(404, 'not_found', 'No such endpoint');
  });
  return function route(req, res) {
    const target = table.get(routeName(req));
    return target ? target(req, res) : notFound(req, res);
  };
}
