// GET /api/admin/versions -> { items: [{id,ts,size,note?,etag}], current } (newest first, max 30)
// GET /api/admin/versions?id=<id>  -> { item, content } for previewing or diffing one version
import { requireAdmin } from '../auth.mjs';
import { store } from '../store.mjs';
import { KEYS, getPublished, isVersionId, requireStore } from '../content-store.mjs';
import { HttpError, handle, json, queryOf, requireMethod } from '../http.mjs';

export default handle(async (req, res) => {
  requireMethod(req, ['GET']);
  if (!(await requireAdmin(req, res))) return;
  requireStore(store);
  const id = queryOf(req).get('id');
  try {
    const items = await store.lrange(KEYS.versions, 0, -1);
    if (id !== null) {
      const item = isVersionId(id) ? items.find((v) => v && v.id === id) : null;
      const content = item ? await store.get(KEYS.version(id)) : null;
      if (!item || !content) throw new HttpError(404, 'not_found', 'No such version');
      return json(res, 200, { item, content });
    }
    const published = await getPublished(store);
    json(res, 200, { items, current: published ? published.etag : null });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'store_unavailable', 'The content store is unavailable.');
  }
});
