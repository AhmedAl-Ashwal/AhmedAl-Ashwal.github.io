// Pure editing rules for the content views (Task 9): ids, cross-references, text overrides, sections, SEO hints.
// No DOM and no globals, so the same file runs in the browser and in Node tests. Every function takes plain
// documents or fragments and returns new ones; nothing is mutated (the working copy hands out frozen values).
import { LIMITS, SECTION_IDS } from '../../../lib/schema.mjs';

const arr = (v) => (Array.isArray(v) ? v : []);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : '');
const hasText = (v) => str(v).trim() !== '';

export const SLUG_MAX = 40;
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** A copy of the list with the item at `from` moved so that it ends up at index `to`. */
export function moveItem(list, from, to) {
  const out = arr(list).slice();
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
}

// ---------------------------------------------------------------------------------------------- ids

/** "Machine Learning" -> "machine-learning". Text with no Latin letters or digits gives "" (use uniqueId's fallback). */
export function slugify(text, { max = SLUG_MAX } = {}) {
  const s = String(text ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['.]/g, '')
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' plus ')
    .replace(/#/g, ' sharp ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s.slice(0, max).replace(/-+$/, '');
}

/** An id built from `base` that is not in `taken`: "laravel", then "laravel-2", "laravel-3" ... Always a valid schema slug. */
export function uniqueId(base, taken, { max = SLUG_MAX, fallback = 'item' } = {}) {
  const used = taken instanceof Set ? taken : new Set(arr(taken));
  const root = slugify(base, { max }) || fallback;
  if (!used.has(root)) return root;
  for (let n = 2; n < 10000; n++) {
    const suffix = `-${n}`;
    const candidate = root.slice(0, max - suffix.length).replace(/-+$/, '') + suffix;
    if (!used.has(candidate)) return candidate;
  }
  return `${fallback}-${Date.now().toString(36)}`.slice(0, max);
}

// ---------------------------------------------------------------------------------------------- domains and skills

export const skillsInDomain = (doc, domainId) => arr(doc.skills).filter((s) => s.domain === domainId);
export const projectsUsingSkill = (doc, skillId) => arr(doc.projects).filter((p) => arr(p.stack).includes(skillId));

/** Add a domain whose id comes from the English label. @returns {{doc: object, id: string}} */
export function addDomain(doc, { en, ar, summaryEn = '', summaryAr = '' }) {
  const id = uniqueId(en, arr(doc.domains).map((d) => d.id), { fallback: 'domain' });
  const domain = { id, label: { en: str(en).trim(), ar: str(ar).trim() }, summary: { en: summaryEn, ar: summaryAr } };
  return { doc: { ...doc, domains: [...arr(doc.domains), domain] }, id };
}

/** Add a skill to a domain; the id comes from the English name. @returns {{doc: object, id: string}} */
export function addSkill(doc, { en, ar, domain, extra = false }) {
  const id = uniqueId(en, arr(doc.skills).map((s) => s.id), { fallback: 'skill' });
  const name = { en: str(en).trim(), ar: hasText(ar) ? str(ar).trim() : str(en).trim() };
  return { doc: { ...doc, skills: [...arr(doc.skills), { id, name, domain, extra: Boolean(extra) }] }, id };
}

/** Remove a skill and take it out of the stack of every project that lists it. @returns {{doc: object, usedBy: string[]}} */
export function removeSkill(doc, skillId) {
  const usedBy = projectsUsingSkill(doc, skillId).map((p) => p.id);
  const projects = arr(doc.projects).map((p) => (arr(p.stack).includes(skillId) ? { ...p, stack: p.stack.filter((id) => id !== skillId) } : p));
  return { doc: { ...doc, skills: arr(doc.skills).filter((s) => s.id !== skillId), projects }, usedBy };
}

/** Reassign every skill of a domain to another existing domain. */
export function moveDomainSkills(doc, fromId, toId) {
  const known = new Set(arr(doc.domains).map((d) => d.id));
  if (!known.has(fromId) || !known.has(toId) || fromId === toId) return { ok: false, reason: 'bad-target', moved: 0, doc };
  let moved = 0;
  const skills = arr(doc.skills).map((s) => {
    if (s.domain !== fromId) return s;
    moved++;
    return { ...s, domain: toId };
  });
  return { ok: true, moved, doc: { ...doc, skills } };
}

/** Delete a domain. Refused (reason "has-skills") while any skill still belongs to it. */
export function removeDomain(doc, domainId) {
  const skills = skillsInDomain(doc, domainId).map((s) => s.id);
  if (skills.length > 0) return { ok: false, reason: 'has-skills', skills, doc };
  if (!arr(doc.domains).some((d) => d.id === domainId)) return { ok: false, reason: 'unknown', skills: [], doc };
  return { ok: true, skills: [], doc: { ...doc, domains: arr(doc.domains).filter((d) => d.id !== domainId) } };
}

// ---------------------------------------------------------------------------------------------- project stack

/** Add a skill id to a stack. Only ids that exist in `skills` are accepted; a duplicate is refused too. */
export function addToStack(skills, stack, skillId) {
  const current = arr(stack);
  if (!arr(skills).some((s) => s.id === skillId)) return { ok: false, reason: 'unknown', stack: current };
  if (current.includes(skillId)) return { ok: false, reason: 'duplicate', stack: current };
  if (current.length >= LIMITS.stack) return { ok: false, reason: 'full', stack: current };
  return { ok: true, stack: [...current, skillId] };
}

/** Pick or drop a skill. Dropping is always allowed (that is how a stale id gets cleaned up); picking needs a known id. */
export function toggleStack(skills, stack, skillId) {
  const current = arr(stack);
  if (current.includes(skillId)) return { ok: true, stack: current.filter((id) => id !== skillId), picked: false };
  const r = addToStack(skills, current, skillId);
  return r.ok ? { ...r, picked: true } : r;
}

/** Keep only ids that exist in `skills` (first occurrence wins). @returns {{stack: string[], dropped: string[]}} */
export function cleanStack(skills, stack) {
  const known = new Set(arr(skills).map((s) => s.id));
  const seen = new Set();
  const out = [];
  const dropped = [];
  for (const id of arr(stack)) {
    if (known.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    } else dropped.push(id);
  }
  return { stack: out, dropped };
}

/** Skill ids a stack lists that do not exist (shown as problems by the picker). */
export function unknownStackIds(skills, stack) {
  const known = new Set(arr(skills).map((s) => s.id));
  return arr(stack).filter((id) => !known.has(id));
}

// ---------------------------------------------------------------------------------------------- projects

const emptyPair = () => ({ en: '', ar: '' });

/** A project that already passes the schema. It starts hidden, so a half-written project never reaches the site. */
export function newProject(projects, { year = new Date().getFullYear() } = {}) {
  const id = uniqueId('new-project', arr(projects).map((p) => p.id), { fallback: 'project' });
  return {
    id,
    code: '',
    years: String(year),
    name: { en: 'New project', ar: 'مشروع جديد' },
    sector: { en: 'Sector', ar: 'القطاع' },
    role: { en: 'Role', ar: 'الدور' },
    summary: { en: 'What the system does and the result it delivered.', ar: 'ما يفعله النظام والنتيجة التي حققها.' },
    highlights: [],
    stack: [],
    detail: { context: emptyPair(), built: { en: [], ar: [] }, engineering: { en: [], ar: [] } },
    visible: false,
  };
}

/** A hidden copy of the project at `index`, inserted right after it, with its own unique id. */
export function duplicateProject(projects, index) {
  const list = arr(projects);
  const src = list[index];
  if (!src) return { projects: list, id: null };
  const id = uniqueId(`${src.id}-copy`, list.map((p) => p.id), { fallback: 'project' });
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = id;
  copy.visible = false;
  copy.name = { en: `${str(src.name?.en)} (copy)`.slice(0, 160), ar: `${str(src.name?.ar)} (نسخة)`.slice(0, 160) };
  const next = list.slice();
  next.splice(index + 1, 0, copy);
  return { projects: next, id };
}

/** Search text for matching: lower case, Arabic diacritics/tatweel removed, alef/yaa/taa-marbuta folded, Arabic digits to Latin. */
export function normalizeSearch(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

const bag = (...vals) => normalizeSearch(vals.map((v) => (isObj(v) ? `${str(v.en)} ${str(v.ar)}` : str(v))).join(' '));

/** True when every word of `query` appears in the project's id, code, name, sector, role or summary (either language). */
export function projectMatches(project, query) {
  const q = normalizeSearch(query);
  if (!q) return true;
  const hay = bag(project.id, project.code, project.years, project.name, project.sector, project.role, project.summary);
  return q.split(' ').every((w) => hay.includes(w));
}

// ---------------------------------------------------------------------------------------------- bilingual line lists ({en: [], ar: []})

/** The two parallel lists as rows [{en, ar}], as long as the longer one. */
export function pairRows(pl) {
  const en = arr(pl?.en);
  const ar = arr(pl?.ar);
  const n = Math.max(en.length, ar.length);
  return Array.from({ length: n }, (_, i) => ({ en: str(en[i]), ar: str(ar[i]) }));
}
const fromRows = (rows) => ({ en: rows.map((r) => r.en), ar: rows.map((r) => r.ar) });
export const addPairRow = (pl) => fromRows([...pairRows(pl), emptyPair()]);
export const removePairRow = (pl, i) => fromRows(pairRows(pl).filter((_, idx) => idx !== i));
export const movePairRow = (pl, from, to) => fromRows(moveItem(pairRows(pl), from, to));

// ---------------------------------------------------------------------------------------------- timeline

export const isOngoing = (entry) => entry?.to === null || entry?.to === undefined || entry?.to === '';

/** A log entry that is valid in shape (the title and organisation still have to be written). */
export const newLogEntry = ({ year = new Date().getFullYear() } = {}) => ({
  from: String(year),
  to: null,
  title: emptyPair(),
  org: emptyPair(),
  points: { en: [], ar: [] },
  edu: false,
  head: false,
});

/** The end date to offer when "ongoing" is switched off: the start date, or this year. */
export const defaultEnd = (entry, year = new Date().getFullYear()) => (/^\d{4}(-\d{2})?$/.test(str(entry?.from)) ? entry.from : String(year));

// ---------------------------------------------------------------------------------------------- shared texts (nav, titles, contact, ui)

const TEXT_SOURCES = [
  { group: 'nav', keys: SECTION_IDS, path: (k) => `nav.${k}` },
  { group: 'titles', keys: ['projects', 'services', 'log'], path: (k) => `titles.${k}` },
  { group: 'contact', keys: ['title', 'lede'], path: (k) => `contact.${k}`, multiline: (k) => k === 'lede' },
];

/** Group name for a ui key: the part before the first dot ("cmd.action" -> "cmd"); keys with no dot go to "general". */
export const uiGroupOf = (key) => (key.includes('.') ? key.slice(0, key.indexOf('.')) : 'general');
const isLong = (p) => p.en.length > 70 || p.ar.length > 70 || /\n/.test(p.en + p.ar);
const pairOr = (v) => ({ en: str(v?.en), ar: str(v?.ar) });

/**
 * Every shared editable string as an entry. `kind: 'path'` entries live at a dotted path (nav.about); `kind: 'ui'`
 * entries are keys of the dictionary `ui`, whose keys contain dots, so they are written through the whole object.
 * A ui key that only exists in the defaults is listed too (so a deleted string can be brought back).
 */
export function sharedTextEntries(doc, defaults) {
  const out = [];
  for (const src of TEXT_SOURCES) {
    const section = src.group;
    for (const k of src.keys) {
      const path = src.path(k);
      const def = pairOr(defaults?.[section]?.[k]);
      const cur = pairOr(doc?.[section]?.[k]);
      out.push({ id: path, group: section, key: path, kind: 'path', path, def, multiline: (src.multiline && src.multiline(k)) || isLong(def) || isLong(cur) });
    }
  }
  const keys = [...new Set([...Object.keys(isObj(doc?.ui) ? doc.ui : {}), ...Object.keys(isObj(defaults?.ui) ? defaults.ui : {})])].sort();
  for (const k of keys) {
    const def = pairOr(defaults?.ui?.[k]);
    const cur = pairOr(doc?.ui?.[k]);
    out.push({ id: `ui.${k}`, group: `ui:${uiGroupOf(k)}`, key: `ui.${k}`, uiKey: k, kind: 'ui', path: `ui.${k}`, def, multiline: isLong(def) || isLong(cur) });
  }
  return out;
}

/** The current {en, ar} of an entry. */
export function readEntry(doc, entry) {
  return entry.kind === 'ui' ? pairOr(doc?.ui?.[entry.uiKey]) : pairOr(entry.path.split('.').reduce((o, seg) => (o == null ? undefined : o[seg]), doc));
}

/** The change to apply for typing `value` into one language of an entry: {path, value} to pass to content.set. */
export function writeEntry(doc, entry, lang, value) {
  if (entry.kind === 'ui') {
    const ui = isObj(doc?.ui) ? doc.ui : {};
    return { path: 'ui', value: { ...ui, [entry.uiKey]: { ...pairOr(ui[entry.uiKey]), [lang]: value } } };
  }
  return { path: `${entry.path}.${lang}`, value };
}

/** The change that puts an entry back to its default text. */
export function resetEntry(doc, entry) {
  if (entry.kind === 'ui') {
    const ui = isObj(doc?.ui) ? doc.ui : {};
    return { path: 'ui', value: { ...ui, [entry.uiKey]: { ...entry.def } } };
  }
  return { path: entry.path, value: { ...entry.def } };
}

export const isChanged = (doc, entry) => {
  const cur = readEntry(doc, entry);
  return cur.en !== entry.def.en || cur.ar !== entry.def.ar;
};

/** Entries whose key, default or current text contains every word of the query. */
export function filterEntries(doc, entries, query) {
  const q = normalizeSearch(query);
  if (!q) return entries;
  return entries.filter((e) => {
    const cur = readEntry(doc, e);
    const hay = normalizeSearch(`${e.key} ${e.def.en} ${e.def.ar} ${cur.en} ${cur.ar}`);
    return q.split(' ').every((w) => hay.includes(w));
  });
}

// ---------------------------------------------------------------------------------------------- theme texts (themeText[theme][key] = {en, ar})

/**
 * Set one language of a theme string override. When both languages end up empty the key is removed, and the theme
 * entry goes with it when it has no overrides left. Returns a new themeText object.
 */
export function setThemeText(themeText, themeId, key, lang, value) {
  const all = isObj(themeText) ? themeText : {};
  const theme = isObj(all[themeId]) ? all[themeId] : {};
  const entry = { en: str(theme[key]?.en), ar: str(theme[key]?.ar), [lang]: str(value) };
  const nextTheme = { ...theme };
  if (entry.en.trim() === '' && entry.ar.trim() === '') delete nextTheme[key];
  else nextTheme[key] = entry;
  const next = { ...all };
  if (Object.keys(nextTheme).length === 0) delete next[themeId];
  else next[themeId] = nextTheme;
  return next;
}

export const clearThemeText = (themeText, themeId, key) => setThemeText(setThemeText(themeText, themeId, key, 'en', ''), themeId, key, 'ar', '');

/** How many strings of one theme are overridden. */
export const countThemeOverrides = (themeText, themeId) => Object.values(isObj(themeText?.[themeId]) ? themeText[themeId] : {}).filter((p) => hasText(p?.en) || hasText(p?.ar)).length;

/** Rows for the theme text table: [{key, def: {en, ar}, over: {en, ar}, overridden}] filtered by the query. */
export function themeTextRows(themeEntry, overrides, query = '') {
  const ui = isObj(themeEntry?.ui) ? themeEntry.ui : {};
  const over = isObj(overrides) ? overrides : {};
  const q = normalizeSearch(query);
  const rows = Object.keys(ui).map((key) => {
    const o = pairOr(over[key]);
    return { key, def: pairOr(ui[key]), over: o, overridden: hasText(o.en) || hasText(o.ar) };
  });
  if (!q) return rows;
  return rows.filter((r) => {
    const hay = normalizeSearch(`${r.key} ${r.def.en} ${r.def.ar} ${r.over.en} ${r.over.ar}`);
    return q.split(' ').every((w) => hay.includes(w));
  });
}

// ---------------------------------------------------------------------------------------------- sections

export const FIXED_FIRST = 'hero';
export const FIXED_LAST = 'footer';

/** The six movable sections: each id once, in the given order; unknown or repeated ids dropped; missing ones appended (shown). */
export function normalizeSections(sections) {
  const seen = new Set();
  const out = [];
  for (const s of arr(sections)) {
    if (!isObj(s) || !SECTION_IDS.includes(s.id) || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push({ id: s.id, visible: s.visible !== false });
  }
  for (const id of SECTION_IDS) if (!seen.has(id)) out.push({ id, visible: true });
  return out;
}

/** Every row of the page in order: hero (fixed), the movable sections, footer (fixed). */
export function sectionRows(sections) {
  return [{ id: FIXED_FIRST, fixed: true, visible: true }, ...normalizeSections(sections).map((s) => ({ ...s, fixed: false })), { id: FIXED_LAST, fixed: true, visible: true }];
}

/** Move a section within the movable list (indexes count only the six; the result is clamped). Hero and footer never move. */
export function reorderSections(sections, from, to) {
  const list = normalizeSections(sections);
  const clamp = (i) => Math.max(0, Math.min(list.length - 1, i));
  return moveItem(list, clamp(from), clamp(to));
}

export function setSectionVisible(sections, id, visible) {
  return normalizeSections(sections).map((s) => (s.id === id ? { ...s, visible: Boolean(visible) } : s));
}

/** The estimator sits inside the services section: hiding it hides the estimator too. */
export const hidesEstimator = (sections) => normalizeSections(sections).some((s) => s.id === 'services' && !s.visible);

// ---------------------------------------------------------------------------------------------- SEO

export const SEO_RECOMMENDED = Object.freeze({ title: 60, description: 160 });
export const SEO_SHORT = Object.freeze({ title: 30, description: 70 });
const chars = (s) => [...str(s).trim()].length;

/** Length guidance for a search title or description: state is empty, short, good or long. */
export function seoHint(kind, text) {
  const max = SEO_RECOMMENDED[kind];
  const min = SEO_SHORT[kind];
  const length = chars(text);
  const state = length === 0 ? 'empty' : length > max ? 'long' : length < min ? 'short' : 'good';
  return { kind, length, max, min, state, over: Math.max(0, length - max), hardLimit: kind === 'title' ? LIMITS.title : LIMITS.paragraph };
}

/** Cut text to at most `max` characters, ending in an ellipsis when it was shortened (like a search result does). */
export function truncateText(text, max) {
  const chs = [...str(text).trim().replace(/\s+/g, ' ')];
  if (chs.length <= max) return chs.join('');
  return `${chs.slice(0, Math.max(1, max - 1)).join('').trimEnd()}…`;
}

/** "ahmed-alashwal.vercel.app" from a full address; '' when it is not an address. */
export function hostOf(url) {
  try {
    return new URL(str(url)).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** What a search engine would show: title cut near 60, description near 160, and the address. */
export function searchSnippet(seo, site, lang) {
  const title = str(seo?.title?.[lang]);
  const description = str(seo?.description?.[lang]);
  let crumbs = '';
  try {
    const u = new URL(str(site));
    crumbs = [u.hostname.replace(/^www\./, ''), ...u.pathname.split('/').filter(Boolean)].join(' › ');
  } catch {
    crumbs = '';
  }
  return { title: truncateText(title, SEO_RECOMMENDED.title + 10), description: truncateText(description, SEO_RECOMMENDED.description), crumbs, titleCut: chars(title) > SEO_RECOMMENDED.title + 10, descriptionCut: chars(description) > SEO_RECOMMENDED.description };
}

/** What a chat app shows for the link: image, title, short description and the host. */
export function shareCard(seo, site, lang) {
  return { title: truncateText(seo?.title?.[lang], 70), description: truncateText(seo?.description?.[lang], 110), host: hostOf(site), image: str(seo?.ogImage) };
}
