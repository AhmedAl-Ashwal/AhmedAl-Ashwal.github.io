// POST /api/admin/purge { days? } -> { ok, days, visitors, visits }
// Deletes visitors last seen more than `days` days ago and older visit entries. `days` defaults to the
// published privacy.retentionDays. Aggregate day counters are kept.
import { requireAdmin } from '../auth.mjs';
import { store } from '../store.mjs';
import { purge, readPrivacy } from '../analytics.mjs';
import { requireStore } from '../content-store.mjs';
import { HttpError, handle, json, readJson, requireMethod } from '../http.mjs';

export default handle(async (req, res) => {
  requireMethod(req, ['POST']);
  if (!(await requireAdmin(req, res))) return;
  requireStore(store);
  const body = await readJson(req, { maxBytes: 1024 });
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid', 'Expected a JSON object');

  let days = body.days;
  if (days !== undefined && days !== null && (!Number.isInteger(days) || days < 1 || days > 3650)) {
    throw new HttpError(400, 'invalid', 'days must be a whole number from 1 to 3650');
  }
  try {
    if (days === undefined || days === null) days = (await readPrivacy(store, { fresh: true })).retentionDays;
    const out = await purge(store, days);
    json(res, 200, { ok: true, days, ...out });
  } catch {
    throw new HttpError(503, 'store_unavailable', 'The analytics store is unavailable.');
  }
});
