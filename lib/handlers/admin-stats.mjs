// GET /api/admin/stats?range=today|7d|30d|all (default 7d)
// -> { range, totals{visits,uniques,newVisitors,returning,avgDur}, byDay[{day,visits,uniques}], countries[{k,n}],
//      cities, devices, browsers, os, languages, themes[{id,visits,avgDur,events}], referrers, sections, events, live{now} }
// Also purges records older than the published retention, at most once a day.
import { requireAdmin } from '../auth.mjs';
import { store } from '../store.mjs';
import { getStats, maybePurge } from '../analytics.mjs';
import { requireStore } from '../content-store.mjs';
import { HttpError, handle, json, queryOf, requireMethod } from '../http.mjs';

const RANGES = ['today', '7d', '30d', 'all'];

export default handle(async (req, res) => {
  requireMethod(req, ['GET']);
  if (!(await requireAdmin(req, res))) return;
  requireStore(store);
  const range = queryOf(req).get('range') || '7d';
  if (!RANGES.includes(range)) throw new HttpError(400, 'invalid', `range must be one of ${RANGES.join(', ')}`);

  let stats;
  try {
    stats = await getStats(store, range);
  } catch {
    throw new HttpError(503, 'store_unavailable', 'The analytics store is unavailable.');
  }
  await maybePurge(store); // never throws
  json(res, 200, stats);
});
