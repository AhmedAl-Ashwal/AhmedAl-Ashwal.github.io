// Published content, versions and message keys on top of the store (shared by the api/ handlers).
import { createHash, randomBytes } from 'node:crypto';
import { HttpError } from './http.mjs';

export const KEYS = {
  published: 'content:published',
  versions: 'content:versions',
  version: (id) => `content:version:${id}`,
  messages: 'messages', // list of message ids, newest first
  message: (id) => `msg:${id}`, // one JSON key per message
  msgBudget: (day) => `msgbudget:${day}`, // messages accepted that UTC day
  unread: 'msgunread', // set of the ids of unread messages (its size is the unread count)
};
export const MAX_VERSIONS = 30;
export const MAX_MESSAGES = 1000;
export const MESSAGE_DAILY_CAP = 100;
export const isMessageId = (id) => typeof id === 'string' && /^[a-z0-9]{1,40}$/.test(id);
export const isVersionId = (id) => typeof id === 'string' && /^[a-z0-9]{6,24}$/.test(id);

/**
 * On Vercel the memory store is per instance and forgets everything, so writes would silently
 * vanish. Throw a clear 503 instead of pretending to save (admin, messages, login).
 */
export function requireStore(store, env = process.env) {
  if (store.kind === 'memory' && env.VERCEL) {
    throw new HttpError(503, 'store_not_configured', 'Redis is not configured. Add the Upstash Redis integration (KV_REST_API_URL and KV_REST_API_TOKEN).');
  }
}

/** JSON with object keys sorted, so equal documents always serialise identically. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().filter((k) => value[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}

/** First 16 hex chars of SHA-256 over the canonical JSON. */
export function etagOf(content) {
  return createHash('sha256').update(canonicalJson(content)).digest('hex').slice(0, 16);
}

/** The baked default document (lib/default-content.mjs), loaded lazily; null when unavailable. */
export async function bakedContent() {
  try {
    const mod = await import('./default-content.mjs');
    return mod.defaultContent ? mod.defaultContent() : mod.default;
  } catch {
    return null;
  }
}

/**
 * `{content, etag, updatedAt}` or null. Throws when the store is unreachable. A document stored without an
 * etag (published by an older version) gets `etagOf(content)`, so the admin always has an etag to send.
 */
export async function getPublished(store) {
  const pub = await store.get(KEYS.published);
  if (!pub || typeof pub !== 'object' || !pub.content) return null;
  const etag = typeof pub.etag === 'string' && pub.etag ? pub.etag : etagOf(pub.content);
  return { ...pub, etag, content: withoutRetiredFiles(pub.content) };
}

/** Files removed from the site. A published document may still name one; the link is dropped on read so no visitor sees a dead link. */
export const RETIRED_FILES = Object.freeze(['/assets/files/web-pricing-guide-2026.pdf']);

/**
 * `content` as visitors may see it: a service priced "on request" (mode `ask`) keeps its amounts in the store so the
 * owner can show them again, but they are blanked here (min 0, max null). Use it on every public response, never in
 * the admin. Returns the same object when nothing is hidden.
 */
export function withoutHiddenPrices(content) {
  const list = content && Array.isArray(content.services) ? content.services : null;
  const leaks = (s) => s && s.price && s.price.mode === 'ask' && (s.price.min !== 0 || s.price.max !== null);
  if (!list || !list.some(leaks)) return content;
  return { ...content, services: list.map((s) => (leaks(s) ? { ...s, price: { mode: 'ask', min: 0, max: null } } : s)) };
}

/** `content` with any `profile.guidePdf` that names a retired file blanked (the stored document and its etag are untouched). */
export function withoutRetiredFiles(content) {
  const g = content && content.profile && content.profile.guidePdf;
  if (typeof g !== 'string' || !RETIRED_FILES.includes(g.split(/[?#]/)[0])) return content;
  return { ...content, profile: { ...content.profile, guidePdf: '' } };
}

/**
 * The write gate shared by PUT /api/admin/content and POST /api/admin/restore.
 * With a published document the caller must present exactly its etag: a missing, null or different one is
 * stale. With nothing published yet, null/missing or the etag of the baked default (what GET hands out) pass.
 * @param {{etag: string}|null} current the published document, or null
 * @param {unknown} given the `etag` of the request body
 * @returns {Promise<{ok: boolean, etag: string|null}>} `etag` is the one a client should reload with
 */
export async function checkEtag(current, given) {
  if (current) return { ok: given === current.etag, etag: current.etag };
  const baked = await bakedContent();
  const etag = baked ? etagOf(baked) : null;
  return { ok: given === undefined || given === null || given === etag, etag };
}

/**
 * Publish an already validated document: writes the version snapshot, prepends it to the
 * version list (newest first, max 30, evicted snapshots are deleted) and replaces the
 * published document last, so a failure half way never changes what visitors see.
 * @returns {Promise<{etag: string, updatedAt: string, versionId: string}>}
 */
export async function publishContent(store, content, { note, now = Date.now() } = {}) {
  const updatedAt = new Date(now).toISOString();
  const doc = { ...content, updatedAt };
  const etag = etagOf(doc);
  const versionId = now.toString(36) + randomBytes(3).toString('hex');
  const entry = { id: versionId, ts: now, size: Buffer.byteLength(JSON.stringify(doc)), etag };
  if (note) entry.note = String(note).slice(0, 200);

  const old = await store.lrange(KEYS.versions, 0, -1);
  const evicted = old.slice(MAX_VERSIONS - 1);
  await store.pipeline((p) => {
    p.set(KEYS.version(versionId), doc);
    p.lpush(KEYS.versions, entry);
    p.ltrim(KEYS.versions, 0, MAX_VERSIONS - 1);
    for (const e of evicted) if (e && isVersionId(e.id)) p.del(KEYS.version(e.id));
    p.set(KEYS.published, { content: doc, etag, updatedAt });
  });
  return { etag, updatedAt, versionId };
}

/** The newest messages (objects, newest first): the page of ids, then the keys in one pipeline. */
export async function readMessages(store, offset = 0, limit = MAX_MESSAGES) {
  const ids = (await store.lrange(KEYS.messages, offset, offset + limit - 1)).filter(isMessageId);
  if (!ids.length) return [];
  const rows = await store.pipeline((p) => ids.forEach((id) => p.get(KEYS.message(id))));
  return rows.filter((m) => m && typeof m === 'object' && !Array.isArray(m));
}
