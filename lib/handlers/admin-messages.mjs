// GET /api/admin/messages?limit&offset -> { items, total, unread }   (newest first)
// PATCH { id, read } -> { ok, unread }      DELETE ?id= -> { ok, unread }
// Each message is its own key `msg:<id>`; the list `messages` holds the ids (newest first, max 1,000) and the set
// `msgunread` the ids of the unread ones (its size is the unread count, so there is no counter to drift).
// PATCH rewrites only that key (SET ... XX, so a message deleted meanwhile is never recreated) and DELETE removes
// one id, so concurrent new messages are never lost.
import { requireAdmin } from '../auth.mjs';
import { store } from '../store.mjs';
import { KEYS, isMessageId, requireStore } from '../content-store.mjs';
import { HttpError, handle, json, queryOf, readJson, requireMethod } from '../http.mjs';

const unavailable = () => new HttpError(503, 'store_unavailable', 'The message store is unavailable.');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const intParam = (v, def, min, max) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export default handle(async (req, res) => {
  requireMethod(req, ['GET', 'PATCH', 'DELETE']);
  if (!(await requireAdmin(req, res))) return;
  requireStore(store);
  const q = queryOf(req);

  try {
    if (req.method === 'GET') {
      const limit = intParam(q.get('limit'), 50, 1, 200);
      const offset = intParam(q.get('offset'), 0, 0, 1_000_000);
      const [ids, total, unread] = await store.pipeline((p) => {
        p.lrange(KEYS.messages, offset, offset + limit - 1);
        p.llen(KEYS.messages);
        p.scard(KEYS.unread);
      });
      const page = ids.filter(isMessageId);
      const rows = page.length ? await store.pipeline((p) => page.forEach((id) => p.get(KEYS.message(id)))) : [];
      return json(res, 200, { items: rows.filter(isObj), total, unread: Number(unread) || 0 });
    }

    if (req.method === 'PATCH') {
      const body = await readJson(req, { maxBytes: 2048 });
      if (!body || typeof body.id !== 'string' || typeof body.read !== 'boolean') throw new HttpError(400, 'invalid', 'Expected { id, read }');
      const key = KEYS.message(body.id);
      const msg = isMessageId(body.id) ? await store.get(key) : null;
      if (!isObj(msg)) throw new HttpError(404, 'not_found', 'No such message');
      if (msg.read !== body.read) {
        // XX: if the message was deleted since the read above, nothing is written and nothing comes back
        if (!(await store.set(key, { ...msg, read: body.read }, { xx: true }))) throw new HttpError(404, 'not_found', 'No such message');
        if (body.read) {
          await store.srem(KEYS.unread, body.id);
        } else {
          // add the id, then make sure the message still exists: a DELETE that ran in between must not leave a ghost id
          const [, still] = await store.pipeline((p) => {
            p.sadd(KEYS.unread, body.id);
            p.get(key);
          });
          if (!isObj(still)) await store.srem(KEYS.unread, body.id);
        }
      }
      return json(res, 200, { ok: true, unread: Number(await store.scard(KEYS.unread)) || 0 });
    }

    const id = q.get('id');
    if (!id) throw new HttpError(400, 'invalid', 'Expected ?id=');
    if (!isMessageId(id)) throw new HttpError(404, 'not_found', 'No such message');
    const [removed, deleted, unreadGone, unread] = await store.pipeline((p) => {
      p.lrem(KEYS.messages, 0, id);
      p.del(KEYS.message(id));
      p.srem(KEYS.unread, id);
      p.scard(KEYS.unread);
    });
    if (!Number(removed) && !Number(deleted) && !Number(unreadGone)) throw new HttpError(404, 'not_found', 'No such message');
    json(res, 200, { ok: true, unread: Number(unread) || 0 });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw unavailable();
  }
});
