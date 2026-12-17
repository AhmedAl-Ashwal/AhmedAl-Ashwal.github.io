// GET /api/content -> { content, etag }. Public, edge cached.
import { store } from '../lib/store.mjs';
import { bakedContent, etagOf, getPublished, withoutHiddenPrices } from '../lib/content-store.mjs';
import { HttpError, handle, json, requireMethod } from '../lib/http.mjs';

export default handle(async (req, res) => {
  requireMethod(req, ['GET']);

  let published;
  try {
    published = await getPublished(store);
  } catch {
    // Redis down or not configured: serve the baked defaults, never cached.
    const baked = await bakedContent();
    if (!baked) throw new HttpError(503, 'store_unavailable', 'Content store is unavailable');
    return json(res, 200, { content: withoutHiddenPrices(baked), etag: etagOf(baked) }, { 'X-Content-Source': 'baked' });
  }
  if (!published) throw new HttpError(404, 'empty', 'Nothing has been published yet');
  json(res, 200, { content: withoutHiddenPrices(published.content), etag: published.etag }, {
    'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=300',
  });
});
