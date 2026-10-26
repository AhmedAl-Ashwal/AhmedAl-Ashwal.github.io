// GET /api/admin/export?what=visitors|messages|content&format=json|csv  -> attachment download
// (content is JSON only). CSV is UTF-8 with a BOM so Excel reads Arabic; formula starters are neutralised.
import { requireAdmin } from '../auth.mjs';
import { store } from '../store.mjs';
import { exportVisitors, toCsv, visitorsToCsv } from '../analytics.mjs';
import { bakedContent, getPublished, readMessages, requireStore } from '../content-store.mjs';
import { HttpError, handle, queryOf, requireMethod } from '../http.mjs';

const BOM = String.fromCharCode(0xfeff); // UTF-8 byte order mark
const WHAT = ['visitors', 'messages', 'content'];
const FORMATS = ['json', 'csv'];
const iso = (ms) => (Number(ms) > 0 ? new Date(Number(ms)).toISOString() : '');
const MESSAGE_COLUMNS = [
  { key: 'id' },
  { key: 'ts', get: (m) => iso(m.ts) },
  { key: 'name' },
  { key: 'contact' },
  { key: 'message' },
  { key: 'estimate' },
  { key: 'lang' },
  { key: 'theme' },
  { key: 'read' },
];

function send(res, body, type, filename) {
  res.statusCode = 200;
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(body);
}

export default handle(async (req, res) => {
  requireMethod(req, ['GET']);
  if (!(await requireAdmin(req, res))) return;
  requireStore(store);
  const q = queryOf(req);
  const what = q.get('what') || 'visitors';
  const format = q.get('format') || 'json';
  if (!WHAT.includes(what)) throw new HttpError(400, 'invalid', `what must be one of ${WHAT.join(', ')}`);
  if (!FORMATS.includes(format)) throw new HttpError(400, 'invalid', `format must be one of ${FORMATS.join(', ')}`);
  if (what === 'content' && format === 'csv') throw new HttpError(400, 'invalid', 'The content document is only available as json');

  let data;
  try {
    if (what === 'visitors') data = await exportVisitors(store);
    else if (what === 'messages') data = await readMessages(store);
    else data = ((await getPublished(store)) || {}).content || (await bakedContent());
  } catch {
    throw new HttpError(503, 'store_unavailable', 'The store is unavailable.');
  }
  if (data === null || data === undefined) throw new HttpError(404, 'empty', 'Nothing to export');

  const name = `${what}-${new Date().toISOString().slice(0, 10)}.${format}`;
  if (format === 'json') return send(res, JSON.stringify(data, null, 2), 'application/json; charset=utf-8', name);
  const csv = what === 'visitors' ? visitorsToCsv(data) : toCsv(MESSAGE_COLUMNS, data);
  send(res, BOM + csv, 'text/csv; charset=utf-8', name);
});
