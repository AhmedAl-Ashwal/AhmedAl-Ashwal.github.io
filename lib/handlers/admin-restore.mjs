// POST /api/admin/restore { id, etag? } -> { ok, etag, updatedAt, versionId }
// Publishes a stored version again (as a new newest version). 404 unknown id, 422 if it no longer validates,
// 409 { error:'stale', etag } when a document is published and the etag is missing, null or different
// (with nothing published, null/missing or the baked default's etag is accepted).
import { requireAdmin } from '../auth.mjs';
import { store } from '../store.mjs';
import { KEYS, checkEtag, getPublished, isVersionId, publishContent, requireStore } from '../content-store.mjs';
import { validateContent } from '../schema.mjs';
import { HttpError, handle, json, readJson, requireMethod } from '../http.mjs';

export default handle(async (req, res) => {
  requireMethod(req, ['POST']);
  if (!(await requireAdmin(req, res))) return;
  requireStore(store);
  const body = await readJson(req, { maxBytes: 2048 });
  if (!body || !isVersionId(body.id)) throw new HttpError(400, 'invalid', 'Expected { id }');

  try {
    const stored = await store.get(KEYS.version(body.id));
    if (!stored || typeof stored !== 'object') throw new HttpError(404, 'not_found', 'No such version');
    const checked = validateContent(stored);
    if (!checked.ok) return json(res, 422, { error: 'invalid', message: 'That version no longer passes validation', errors: checked.errors });

    const current = await getPublished(store);
    const gate = await checkEtag(current, body.etag);
    if (!gate.ok) {
      return json(res, 409, { error: 'stale', message: 'The content changed since you loaded it. Reload and try again.', etag: gate.etag });
    }
    const out = await publishContent(store, checked.content, { note: `Restored ${body.id}` });
    json(res, 200, { ok: true, etag: out.etag, updatedAt: out.updatedAt, versionId: out.versionId });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'store_unavailable', 'The content store is unavailable.');
  }
});
