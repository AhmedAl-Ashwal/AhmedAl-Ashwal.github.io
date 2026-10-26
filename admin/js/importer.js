// Turns the text of an uploaded JSON file into either a valid, normalised content document or a list of
// plain-language problems. Pure: the schema functions are injected so this runs in Node tests.

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const MAX_IMPORT_BYTES = 1024 * 1024;
// A site backup has at least one of these at the top level.
const SITE_KEYS = ['profile', 'hero', 'projects', 'services', 'about'];

/**
 * @param {string} text the file contents
 * @param {{migrate: (doc: object) => object, validate: (doc: object) => {ok: boolean, errors: Array<{path: string, message: string}>, warnings?: Array<{path: string, message: string}>, content: object}}} schema
 * @returns {{ok: boolean, kind: 'ok'|'empty'|'too_big'|'json'|'shape'|'schema', errors: Array<{path: string, message: string}>, warnings: Array<{path: string, message: string}>, content: object|null}}
 */
export function parseImport(text, { migrate, validate }) {
  const fail = (kind, message) => ({ ok: false, kind, errors: [{ path: '', message }], warnings: [], content: null });
  if (typeof text !== 'string' || !text.trim()) return fail('empty', 'The file is empty.');
  if (text.length > MAX_IMPORT_BYTES) return fail('too_big', 'The file is larger than 1 MB, which is more than the site accepts.');
  let data;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch (err) {
    return fail('json', `This file is not valid JSON (${err && err.message ? err.message : 'it could not be read'}).`);
  }
  if (!isObj(data)) return fail('shape', 'The file must contain the site content as one JSON object, not a list or a single value.');
  // An export may wrap the document: { content, etag, ... }.
  if (isObj(data.content) && !('profile' in data) && !('hero' in data)) data = data.content;
  // A JSON object that has none of the site's top-level sections (a package.json, say) would otherwise become the default document.
  if (!SITE_KEYS.some((key) => key in data)) {
    return fail('shape', 'This file does not look like a site backup. It has none of the usual sections, such as profile, hero, projects, services or about.');
  }
  let migrated;
  try {
    migrated = migrate(data);
  } catch {
    return fail('shape', 'The file does not look like site content.');
  }
  const res = validate(migrated);
  return { ok: res.ok, kind: res.ok ? 'ok' : 'schema', errors: res.errors || [], warnings: res.warnings || [], content: res.ok ? res.content : null };
}
