// GET /api/admin/content -> { content, etag, updatedAt, published }
// PUT /api/admin/content { content, etag?, note? } -> { ok, etag, updatedAt, versionId }
//   422 { error:'invalid', errors } | 409 { error:'stale', etag } when a document is published and the etag is missing,
//   null or different. With nothing published, a null/missing etag or the etag of the baked default is accepted.
//   GET before the first publish answers { content: baked, etag: etagOf(baked), updatedAt: null, published: false }.
import { requireAdmin } from '../auth.mjs';
import { store } from '../store.mjs';
import { bakedContent, checkEtag, etagOf, getPublished, publishContent, requireStore } from '../content-store.mjs';
import { validateContent } from '../schema.mjs';
import { HttpError, handle, json, readJson, requireMethod } from '../http.mjs';

const unavailable = () => new HttpError(503, 'store_unavailable', 'The content store is unavailable. Check the Redis environment variables.');

export default handle(async (req, res) => {
  requireMethod(req, ['GET', 'PUT']);
  if (!(await requireAdmin(req, res))) return;
  requireStore(store);

  let current;
  if (req.method === 'GET') {
    try {
      current = await getPublished(store);
    } catch {
      throw unavailable();
    }
    if (current) return json(res, 200, { content: current.content, etag: current.etag, updatedAt: current.updatedAt, published: true });
    const baked = await bakedContent();
    return json(res, 200, { content: baked, etag: baked ? etagOf(baked) : null, updatedAt: null, published: false });
  }

  const body = await readJson(req, { maxBytes: 1024 * 1024 });
  if (!body || typeof body !== 'object' || !body.content || typeof body.content !== 'object') {
    throw new HttpError(400, 'invalid', 'Expected { content, etag? }');
  }
  const checked = validateContent(body.content);
  if (!checked.ok) {
    return json(res, 422, { error: 'invalid', message: 'The content has validation errors', errors: checked.errors });
  }
  try {
    current = await getPublished(store);
  } catch {
    throw unavailable();
  }
  const gate = await checkEtag(current, body.etag);
  if (!gate.ok) {
    return json(res, 409, { error: 'stale', message: 'The content changed since you loaded it. Reload and review before publishing.', etag: gate.etag });
  }
  let out;
  try {
    out = await publishContent(store, checked.content, { note: typeof body.note === 'string' ? body.note : undefined });
  } catch {
    throw unavailable();
  }
  json(res, 200, { ok: true, etag: out.etag, updatedAt: out.updatedAt, versionId: out.versionId });
});
