// Turn content paths such as `projects.2.summary.en` into words a person can read, and group paths by section.

const isObj = (v) => v !== null && typeof v === 'object';

/** The top-level section a path belongs to ('' -> 'other'). */
export const sectionOf = (path) => (path ? path.split('.')[0] : 'other');

/** Group paths by their top-level section, keeping first-seen order. @returns {Array<{section: string, paths: string[]}>} */
export function groupBySection(paths) {
  const groups = new Map();
  for (const p of paths) {
    const s = sectionOf(p);
    if (!groups.has(s)) groups.set(s, []);
    groups.get(s).push(p);
  }
  return [...groups].map(([section, list]) => ({ section, paths: list }));
}

/** Readable name of one list item or object: its name/title/label in the current language, else its id or code. */
function nameOf(node, t) {
  if (!isObj(node)) return '';
  for (const key of ['name', 'title', 'label']) {
    const v = node[key];
    const text = typeof v === 'string' ? v : isObj(v) ? t(v) : '';
    if (text) return text.length > 40 ? `${text.slice(0, 38)}...` : text;
  }
  return typeof node.id === 'string' ? node.id : typeof node.code === 'string' ? node.code : '';
}

/**
 * Human label for a section id, e.g. 'services' -> 'Services and prices'.
 * @param {string} section
 * @param {(key: string, vars?: object) => string} tr
 */
export function sectionLabel(section, tr) {
  const key = `section.${section}`;
  const label = tr(key);
  return label === key ? section : label;
}

/**
 * 'projects.2.name.en' -> 'Projects / Etar ERP / name / English'
 * @param {string} path
 * @param {{doc?: any, tr: (key: string, vars?: object) => string, t: (pair: any) => string}} ctx doc is used to name list items
 */
export function describePath(path, { doc, tr, t }) {
  if (!path) return sectionLabel('other', tr);
  const parts = [];
  let node = doc;
  path.split('.').forEach((seg, i) => {
    node = isObj(node) ? node[seg] : undefined;
    if (i === 0) parts.push(sectionLabel(seg, tr));
    else if (/^\d+$/.test(seg)) parts.push(nameOf(node, t) || tr('path.item', { n: Number(seg) + 1 }));
    else if (seg === 'en' || seg === 'ar') parts.push(tr(`path.${seg}`));
    else parts.push(seg);
  });
  return parts.join(' / ');
}
