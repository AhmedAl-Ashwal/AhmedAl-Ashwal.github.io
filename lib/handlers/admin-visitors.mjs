// GET /api/admin/visitors?q&limit&offset -> { items, total }   (newest first; limit max 100)
// GET /api/admin/visitors?recent=1&limit -> { items }            (the recent visit log, newest first)
// DELETE /api/admin/visitors?vid= -> { ok, visits }              (erases the visitor and their visit entries)
import { requireAdmin } from '../auth.mjs';
import { store } from '../store.mjs';
import { VID_RE, eraseVisitor, listVisitors, recentVisits } from '../analytics.mjs';
import { requireStore } from '../content-store.mjs';
import { HttpError, handle, json, queryOf, requireMethod } from '../http.mjs';

const unavailable = () => new HttpError(503, 'store_unavailable', 'The analytics store is unavailable.');
const intParam = (v, def, min, max) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export default handle(async (req, res) => {
  requireMethod(req, ['GET', 'DELETE']);
  if (!(await requireAdmin(req, res))) return;
  requireStore(store);
  const q = queryOf(req);

  try {
    if (req.method === 'GET') {
      if (q.get('recent')) return json(res, 200, { items: await recentVisits(store, intParam(q.get('limit'), 100, 1, 500)) });
      return json(res, 200, await listVisitors(store, { q: q.get('q') || '', limit: intParam(q.get('limit'), 50, 1, 100), offset: intParam(q.get('offset'), 0, 0, 1_000_000) }));
    }
    const vid = q.get('vid') || '';
    if (!VID_RE.test(vid)) throw new HttpError(400, 'invalid', 'Expected ?vid= with a 32 character visitor id');
    const out = await eraseVisitor(store, vid);
    if (!out.removed && !out.visits) throw new HttpError(404, 'not_found', 'No such visitor');
    json(res, 200, { ok: true, visits: out.visits });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw unavailable();
  }
});
