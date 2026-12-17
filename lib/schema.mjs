// Content schema: validation, normalisation and migration of the one site document (window.SITE).
// Pure ES module with no dependencies; the same file runs in Node (API, build) and in the browser (admin).
//
//   validateContent(doc, opts?) -> { ok, errors: [{path, message}], warnings: [{path, message}], content }
//   defaultContent()            -> a fresh copy of the default document
//   migrate(doc)                -> a copy of an older document with every later key filled, v set to 1
//                                (a v above 1 is kept, and validateContent rejects it as a newer document)
//   THEME_IDS                   -> the nine theme ids, in site order
//
// `content` is always the NORMALISED document (trimmed strings, defaults filled, unknown keys removed),
// even when `ok` is false, so an editor can show it next to the errors. The input is never mutated.
// `opts.themeUi` (optional) is the parsed shared/theme-ui.json; when given, themeTokens and themeText keys
// must be ones the theme declares.

import { defaultContent } from './default-content.mjs';

export { defaultContent };

export const THEME_IDS = Object.freeze(['ledger', 'guilloche', 'bench', 'cinematic', 'blueprint', 'broadside', 'desktop', 'neon', 'aurora']);
export const SECTION_IDS = Object.freeze(['about', 'skills', 'projects', 'log', 'services', 'contact']);

export const LIMITS = Object.freeze({
  title: 160,
  paragraph: 2000,
  url: 300,
  maxPrice: 10_000_000,
  projects: 200,
  skills: 400,
  domains: 30,
  services: 200,
  log: 60,
  courses: 40,
  languages: 20,
  highlights: 6,
  stack: 60,
  bullets: 30,
  includes: 20,
  requires: 20,
  dictionary: 300,
});

const PRICE_MODES = ['range', 'fixed', 'from', 'ask'];
const ROUNDINGS = [1, 5, 10, 50, 100];
const PRIVACY_MODES = ['notice', 'optin', 'off'];
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const DICT_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;
const CSS_VAR = /^--[A-Za-z][A-Za-z0-9-]{0,40}$/;
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/;
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;
const PHONE = /^\+?[0-9][0-9 ()\-.]{3,28}$/;
const WHATSAPP = /^\d{6,15}$/;
const PERIOD = /^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/;
const SERVICE_CODE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// eslint-disable-next-line no-control-regex -- stripping control characters from pasted text is the point
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
// eslint-disable-next-line no-control-regex -- whitespace and control characters can hide a scheme from naive checks
const URL_FORBIDDEN = /[\s\u0000-\u001F\u007F]/;
const SCRIPT_TAG = /<\s*\/?\s*script/i;
const WEB = ['http:', 'https:'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sub = (base, key) => (base === '' ? String(key) : `${base}.${key}`);
const clone = (v) => structuredClone(v);

/**
 * True when `value` is a safe link: http, https, mailto or tel (and, with allowPath, a same-site path
 * such as /assets/file.pdf). Anything else (javascript:, data:, vbscript:, file:, protocol-relative) is false.
 * @param {unknown} value
 * @param {{schemes?: string[], allowPath?: boolean}} [opts]
 */
export function isSafeUrl(value, { schemes = ['http:', 'https:', 'mailto:', 'tel:'], allowPath = false } = {}) {
  if (typeof value !== 'string' || value === '' || value.length > LIMITS.url) return false;
  if (URL_FORBIDDEN.test(value)) return false;
  if (allowPath && /^\/(?![/\\])/.test(value)) return !value.includes('\\');
  let u;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (!schemes.includes(u.protocol)) return false;
  if ((u.protocol === 'http:' || u.protocol === 'https:') && !u.hostname) return false;
  return true;
}

/** Collects errors and warnings while the document is walked. */
function makeCtx(themeUi) {
  const errors = [];
  const warnings = [];
  return {
    errors,
    warnings,
    themeUi: isObj(themeUi) ? themeUi : null,
    fail: (path, message) => { errors.push({ path, message }); },
    warn: (path, message) => { warnings.push({ path, message }); },
  };
}

// ---- primitive readers: each returns a clean value and reports problems on the context ----

function obj(x, path, v) {
  if (v === undefined || v === null) return {};
  if (!isObj(v)) {
    x.fail(path, 'This must be an object.');
    return {};
  }
  return v;
}

function text(x, path, v, { max = LIMITS.title, required = false, what = 'This text' } = {}) {
  if (v === undefined || v === null) {
    if (required) x.fail(path, `${what} is required.`);
    return '';
  }
  if (typeof v !== 'string') {
    x.fail(path, `${what} must be text.`);
    return '';
  }
  const s = v.replace(CONTROL, '').trim();
  if (required && s === '') x.fail(path, `${what} is required.`);
  if (s.length > max) x.fail(path, `${what} is too long: ${s.length} characters, the limit is ${max}.`);
  if (SCRIPT_TAG.test(s)) x.fail(path, `${what} may not contain script tags.`);
  return s;
}

function pair(x, path, v, { max = LIMITS.title, required = true } = {}) {
  if (v === undefined || v === null) {
    if (required) x.fail(path, 'English and Arabic text are both required.');
    return { en: '', ar: '' };
  }
  if (!isObj(v)) {
    x.fail(path, 'This needs an English text and an Arabic text.');
    return { en: '', ar: '' };
  }
  const en = text(x, sub(path, 'en'), v.en, { max, required, what: 'The English text' });
  const ar = text(x, sub(path, 'ar'), v.ar, { max, required, what: 'The Arabic text' });
  if (!required && (en === '') !== (ar === '')) {
    x.warn(sub(path, en === '' ? 'en' : 'ar'), `The ${en === '' ? 'English' : 'Arabic'} text is empty; add it so both languages match.`);
  }
  return { en, ar };
}

function list(x, path, v, max, item) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) {
    x.fail(path, 'This must be a list.');
    return [];
  }
  if (v.length > max) x.fail(path, `Too many items: ${v.length}, the limit is ${max}.`);
  return v.slice(0, max).map((it, i) => item(it, sub(path, i)));
}

// {en:[...], ar:[...]}: one list of lines per language; the lists should be the same length
function pairList(x, path, v, { max = LIMITS.bullets, maxLen = LIMITS.paragraph } = {}) {
  const o = obj(x, path, v);
  const one = (lang) => list(x, sub(path, lang), o[lang], max, (s, p) => text(x, p, s, { max: maxLen, required: true, what: 'This line' }));
  const out = { en: one('en'), ar: one('ar') };
  if (out.en.length !== out.ar.length) x.warn(path, 'The English and Arabic lists have a different number of lines.');
  return out;
}

function int(x, path, v, { min = 0, max = Number.MAX_SAFE_INTEGER, def = 0, required = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) x.fail(path, 'This number is required.');
    return def;
  }
  if (typeof v !== 'number' || !Number.isInteger(v)) {
    x.fail(path, 'This must be a whole number.');
    return def;
  }
  if (v < min || v > max) {
    x.fail(path, `This must be between ${min} and ${max}.`);
    return v;
  }
  return v;
}

function percent(x, path, v) {
  if (v === undefined || v === null) return 0;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) {
    x.fail(path, 'This must be a number between 0 and 100.');
    return 0;
  }
  return v;
}

function bool(x, path, v, def) {
  if (v === undefined || v === null) return def;
  if (typeof v !== 'boolean') {
    x.fail(path, 'This must be true or false.');
    return def;
  }
  return v;
}

function oneOf(x, path, v, allowed, def, what = 'This value') {
  if (v === undefined || v === null) return def;
  if (!allowed.includes(v)) {
    x.fail(path, `${what} must be one of: ${allowed.join(', ')}.`);
    return def;
  }
  return v;
}

function id(x, path, v) {
  const s = text(x, path, v, { max: 40, required: true, what: 'The id' });
  if (s !== '' && !SLUG.test(s)) x.fail(path, 'An id may use only lowercase letters, digits and hyphens (up to 40 characters).');
  return s;
}

function url(x, path, v, { allowPath = false, schemes } = {}) {
  const s = text(x, path, v, { max: LIMITS.url, what: 'The link' });
  if (s !== '' && !isSafeUrl(s, { allowPath, schemes })) {
    x.fail(path, `Use a full web address that starts with https://${allowPath ? ' (or a path that starts with /)' : ''}. Other kinds of link, such as javascript:, are not allowed.`);
  }
  return s;
}

// ---- section normalisers ----

function normProfile(x, v) {
  const o = obj(x, 'profile', v);
  const email = text(x, 'profile.email', o.email, { max: 120, required: true, what: 'The email address' });
  if (email !== '' && !EMAIL.test(email)) x.fail('profile.email', 'Enter a valid email address.');
  const phone = text(x, 'profile.phone', o.phone, { max: 30, what: 'The phone number' });
  if (phone !== '' && !PHONE.test(phone)) x.fail('profile.phone', 'Enter a phone number using digits, spaces, + and brackets only.');
  const whatsapp = text(x, 'profile.whatsapp', o.whatsapp, { max: 15, what: 'The WhatsApp number' });
  if (whatsapp !== '' && !WHATSAPP.test(whatsapp)) x.fail('profile.whatsapp', 'WhatsApp needs digits only, with the country code and no + sign (6 to 15 digits).');
  return {
    name: pair(x, 'profile.name', o.name),
    title: pair(x, 'profile.title', o.title),
    email,
    phone,
    whatsapp,
    github: url(x, 'profile.github', o.github, { schemes: WEB }),
    linkedin: url(x, 'profile.linkedin', o.linkedin, { schemes: WEB }),
    site: url(x, 'profile.site', o.site, { schemes: WEB }),
    years: text(x, 'profile.years', o.years, { max: 20 }),
    erpApps: text(x, 'profile.erpApps', o.erpApps, { max: 20 }),
    guidePdf: url(x, 'profile.guidePdf', o.guidePdf, { schemes: WEB, allowPath: true }),
  };
}

function pairs(x, path, v, keys, opts) {
  const o = obj(x, path, v);
  return Object.fromEntries(keys.map((k) => [k, pair(x, sub(path, k), o[k], opts)]));
}

function normHero(x, v) {
  const o = obj(x, 'hero', v);
  return {
    title: pair(x, 'hero.title', o.title),
    lede: pair(x, 'hero.lede', o.lede, { max: LIMITS.paragraph }),
    ctaEstimate: pair(x, 'hero.ctaEstimate', o.ctaEstimate),
    ctaProjects: pair(x, 'hero.ctaProjects', o.ctaProjects),
  };
}

function normAbout(x, v) {
  const o = obj(x, 'about', v);
  return { p1: pair(x, 'about.p1', o.p1, { max: LIMITS.paragraph }), p2: pair(x, 'about.p2', o.p2, { max: LIMITS.paragraph }) };
}

function normContact(x, v) {
  const o = obj(x, 'contact', v);
  return { title: pair(x, 'contact.title', o.title), lede: pair(x, 'contact.lede', o.lede, { max: LIMITS.paragraph }) };
}

function normStatus(x, v) {
  const o = obj(x, 'status', v);
  return { on: bool(x, 'status.on', o.on, true), available: pair(x, 'status.available', o.available) };
}

function normSeo(x, v) {
  const o = obj(x, 'seo', v);
  return {
    title: pair(x, 'seo.title', o.title),
    description: pair(x, 'seo.description', o.description, { max: LIMITS.paragraph }),
    ogImage: url(x, 'seo.ogImage', o.ogImage, { schemes: WEB, allowPath: true }),
  };
}

function normSections(x, v) {
  const seen = new Set();
  const out = [];
  list(x, 'sections', v, SECTION_IDS.length, (it, path) => {
    const o = obj(x, path, it);
    const sid = text(x, sub(path, 'id'), o.id, { max: 20, required: true, what: 'The section id' });
    const visible = bool(x, sub(path, 'visible'), o.visible, true);
    if (sid === '') return null;
    if (!SECTION_IDS.includes(sid)) {
      x.fail(sub(path, 'id'), `"${sid}" is not a section. The sections are: ${SECTION_IDS.join(', ')}.`);
      return null;
    }
    if (seen.has(sid)) {
      x.fail(sub(path, 'id'), `The section "${sid}" is listed twice.`);
      return null;
    }
    seen.add(sid);
    out.push({ id: sid, visible });
    return null;
  });
  // The list is the order of the page; a section left out of it is appended (shown) so none can go missing.
  for (const sid of SECTION_IDS) if (!seen.has(sid)) out.push({ id: sid, visible: true });
  return out;
}

function hasErrorAt(x, prefix) {
  return x.errors.some((e) => e.path === prefix || e.path.startsWith(prefix + '.'));
}

function normThemes(x, v) {
  const o = obj(x, 'themes', v);
  let def = text(x, 'themes.default', o.default, { max: 20, required: true, what: 'The default theme' });
  if (def !== '' && def !== 'random' && !THEME_IDS.includes(def)) {
    x.fail('themes.default', `"${def}" is not a theme. Use "random" or one of: ${THEME_IDS.join(', ')}.`);
    def = '';
  }
  const seen = new Set();
  const enabled = [];
  list(x, 'themes.enabled', o.enabled, THEME_IDS.length, (it, path) => {
    const tid = text(x, path, it, { max: 20, required: true, what: 'The theme id' });
    if (tid === '') return null;
    if (!THEME_IDS.includes(tid)) x.fail(path, `"${tid}" is not a theme. The themes are: ${THEME_IDS.join(', ')}.`);
    else if (seen.has(tid)) x.fail(path, `The theme "${tid}" is listed twice.`);
    else { seen.add(tid); enabled.push(tid); }
    return null;
  });
  if (enabled.length === 0 && !hasErrorAt(x, 'themes.enabled')) x.fail('themes.enabled', 'Enable at least one theme.');
  if (def !== '' && def !== 'random' && enabled.length > 0 && !seen.has(def)) {
    x.fail('themes.default', `The default theme "${def}" must be one of the enabled themes (or "random").`);
  }
  return { default: def, enabled, switcher: bool(x, 'themes.switcher', o.switcher, true) };
}

function normPrivacy(x, v) {
  const o = obj(x, 'privacy', v);
  return {
    mode: oneOf(x, 'privacy.mode', o.mode, PRIVACY_MODES, 'notice', 'The privacy mode'),
    retentionDays: int(x, 'privacy.retentionDays', o.retentionDays, { min: 1, max: 3650, def: 180 }),
  };
}

function normDomain(x, v, path) {
  const o = obj(x, path, v);
  return { id: id(x, sub(path, 'id'), o.id), label: pair(x, sub(path, 'label'), o.label), summary: pair(x, sub(path, 'summary'), o.summary, { max: LIMITS.paragraph }) };
}

function normSkill(x, v, path) {
  const o = obj(x, path, v);
  return {
    id: id(x, sub(path, 'id'), o.id),
    name: pair(x, sub(path, 'name'), o.name),
    domain: text(x, sub(path, 'domain'), o.domain, { max: 40, required: true, what: 'The domain' }),
    extra: bool(x, sub(path, 'extra'), o.extra, false),
  };
}

function normProject(x, v, path) {
  const o = obj(x, path, v);
  const d = obj(x, sub(path, 'detail'), o.detail);
  return {
    id: id(x, sub(path, 'id'), o.id),
    code: text(x, sub(path, 'code'), o.code, { max: 30, what: 'The code' }),
    years: text(x, sub(path, 'years'), o.years, { max: 30, what: 'The years' }),
    name: pair(x, sub(path, 'name'), o.name),
    sector: pair(x, sub(path, 'sector'), o.sector),
    role: pair(x, sub(path, 'role'), o.role),
    summary: pair(x, sub(path, 'summary'), o.summary, { max: LIMITS.paragraph }),
    highlights: list(x, sub(path, 'highlights'), o.highlights, LIMITS.highlights, (h, hp) => {
      const ho = obj(x, hp, h);
      return { value: text(x, sub(hp, 'value'), ho.value, { max: 20, required: true, what: 'The value' }), label: pair(x, sub(hp, 'label'), ho.label) };
    }),
    stack: list(x, sub(path, 'stack'), o.stack, LIMITS.stack, (s, sp) => text(x, sp, s, { max: 40, required: true, what: 'The skill id' })),
    detail: {
      context: pair(x, sub(path, 'detail.context'), d.context, { max: LIMITS.paragraph, required: false }),
      built: pairList(x, sub(path, 'detail.built'), d.built),
      engineering: pairList(x, sub(path, 'detail.engineering'), d.engineering),
    },
    visible: bool(x, sub(path, 'visible'), o.visible, true),
  };
}

function period(x, path, v, required) {
  const s = text(x, path, v, { max: 7, required, what: 'The date' });
  if (s !== '' && !PERIOD.test(s)) x.fail(path, 'Use a year (2024) or a year and month (2024-11).');
  return s;
}

function normLogEntry(x, v, path) {
  const o = obj(x, path, v);
  return {
    from: period(x, sub(path, 'from'), o.from, true),
    to: o.to === undefined || o.to === null || o.to === '' ? null : period(x, sub(path, 'to'), o.to, false),
    title: pair(x, sub(path, 'title'), o.title),
    org: pair(x, sub(path, 'org'), o.org),
    points: pairList(x, sub(path, 'points'), o.points),
    edu: bool(x, sub(path, 'edu'), o.edu, false),
    head: bool(x, sub(path, 'head'), o.head, false),
  };
}

/**
 * The amounts an "ask" (price on request) item keeps so the owner can show the price again later.
 * Never an error: an amount that is not a whole number from 0 to the price cap is dropped (min 0, max null),
 * and a max below min is dropped.
 */
function askPrice(o) {
  const ok = (n) => Number.isInteger(n) && n >= 0 && n <= LIMITS.maxPrice;
  const min = ok(o.min) ? o.min : 0;
  const max = ok(o.max) && o.max >= min ? o.max : null;
  return { mode: 'ask', min, max };
}

function normPrice(x, v, path) {
  const o = obj(x, path, v);
  const mode = oneOf(x, sub(path, 'mode'), o.mode, PRICE_MODES, 'range', 'The price mode');
  if (mode === 'ask') return askPrice(o); // ask: amounts are kept for later but shown nowhere and add nothing to totals
  const cap = { min: 0, max: LIMITS.maxPrice };
  // a missing, null or non-numeric amount is not "free": the owner has to type a price
  const hasMin = typeof o.min === 'number' && !Number.isNaN(o.min);
  if (!hasMin) x.fail(sub(path, 'min'), 'Enter a price.');
  const min = hasMin ? int(x, sub(path, 'min'), o.min, { ...cap, def: 0 }) : 0;
  let max = o.max === undefined || o.max === null ? null : int(x, sub(path, 'max'), o.max, { ...cap, def: null });
  if (mode === 'range') {
    if (max === null) x.fail(sub(path, 'max'), 'A price range needs a highest price.');
    else if (max < min) x.fail(sub(path, 'max'), 'The highest price cannot be lower than the lowest price.');
  } else if (mode === 'fixed') {
    max = min; // one price: only min is used
  } else {
    max = null; // from: open-ended
  }
  return { mode, min, max };
}

function normQty(x, v, path) {
  if (v === undefined || v === null) return null;
  const o = obj(x, path, v);
  const min = int(x, sub(path, 'min'), o.min, { def: 0 });
  const max = int(x, sub(path, 'max'), o.max, { def: min, required: true });
  const step = int(x, sub(path, 'step'), o.step, { min: 1, def: 1 });
  const def = int(x, sub(path, 'default'), o.default, { def: min });
  if (max < min) x.fail(sub(path, 'max'), 'The highest quantity cannot be lower than the lowest quantity.');
  else if (def < min || def > max) x.fail(sub(path, 'default'), 'The default quantity must be between the lowest and the highest quantity.');
  return { min, max, step, default: def };
}

function normService(x, v, path) {
  const o = obj(x, path, v);
  const code = text(x, sub(path, 'code'), o.code, { max: 24, what: 'The code' });
  if (code !== '' && !SERVICE_CODE.test(code)) x.fail(sub(path, 'code'), 'A code may use only letters, digits, dots, hyphens and underscores.');
  const hasGroup = o.group !== undefined && o.group !== null && o.group !== '';
  return {
    id: id(x, sub(path, 'id'), o.id),
    code,
    title: pair(x, sub(path, 'title'), o.title),
    text: pair(x, sub(path, 'text'), o.text, { max: LIMITS.paragraph }),
    includes: list(x, sub(path, 'includes'), o.includes, LIMITS.includes, (it, ip) => pair(x, ip, it)),
    badge: o.badge === undefined || o.badge === null ? null : pair(x, sub(path, 'badge'), o.badge),
    price: normPrice(x, o.price, sub(path, 'price')),
    unit: o.unit === undefined || o.unit === null ? null : pair(x, sub(path, 'unit'), o.unit),
    qty: normQty(x, o.qty, sub(path, 'qty')),
    group: hasGroup ? id(x, sub(path, 'group'), o.group) : null,
    requires: list(x, sub(path, 'requires'), o.requires, LIMITS.requires, (r, rp) => text(x, rp, r, { max: 40, required: true, what: 'The required item id' })),
    inPriceList: bool(x, sub(path, 'inPriceList'), o.inPriceList, true),
    inEstimator: bool(x, sub(path, 'inEstimator'), o.inEstimator, true),
    visible: bool(x, sub(path, 'visible'), o.visible, true),
  };
}

function isRealDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

function normPricing(x, v) {
  const o = obj(x, 'pricing', v);
  const cur = obj(x, 'pricing.currency', o.currency);
  const vat = obj(x, 'pricing.vat', o.vat);
  const disc = obj(x, 'pricing.discount', o.discount);
  const code = text(x, 'pricing.currency.code', cur.code, { max: 3, required: true, what: 'The currency code' });
  if (code !== '' && !/^[A-Z]{3}$/.test(code)) x.fail('pricing.currency.code', 'Use a three-letter currency code in capitals, such as SAR.');
  let until = null;
  if (disc.until !== undefined && disc.until !== null && disc.until !== '') {
    until = text(x, 'pricing.discount.until', disc.until, { max: 10, what: 'The end date' });
    if (!isRealDate(until)) x.fail('pricing.discount.until', 'Use a real date written as YYYY-MM-DD.');
  }
  const rounding = o.rounding === undefined || o.rounding === null ? 1 : o.rounding;
  if (!ROUNDINGS.includes(rounding)) x.fail('pricing.rounding', `Rounding must be one of: ${ROUNDINGS.join(', ')}.`);
  return {
    currency: {
      code,
      symbol: pair(x, 'pricing.currency.symbol', cur.symbol, { max: 12 }),
      position: oneOf(x, 'pricing.currency.position', cur.position, ['before', 'after'], 'after', 'The position'),
      decimals: int(x, 'pricing.currency.decimals', cur.decimals, { min: 0, max: 3, def: 0 }),
    },
    vat: { enabled: bool(x, 'pricing.vat.enabled', vat.enabled, false), percent: percent(x, 'pricing.vat.percent', vat.percent), label: pair(x, 'pricing.vat.label', vat.label) },
    discount: { enabled: bool(x, 'pricing.discount.enabled', disc.enabled, false), percent: percent(x, 'pricing.discount.percent', disc.percent), label: pair(x, 'pricing.discount.label', disc.label), until },
    rounding: ROUNDINGS.includes(rounding) ? rounding : 1,
    notes: pair(x, 'pricing.notes', o.notes, { max: LIMITS.paragraph, required: false }),
    validity: pair(x, 'pricing.validity', o.validity, { max: LIMITS.paragraph, required: false }),
    estimatorTitle: pair(x, 'pricing.estimatorTitle', o.estimatorTitle),
    maxQty: int(x, 'pricing.maxQty', o.maxQty, { min: 1, max: 1000, def: 20 }),
  };
}

const DICT_KEY_MESSAGE = 'This name may use only letters, digits, dots, hyphens and underscores.';

function normDictionary(x, path, v, valueFn, { key: keyPattern = DICT_KEY, keyMessage = DICT_KEY_MESSAGE } = {}) {
  const o = obj(x, path, v);
  const out = {};
  const keys = Object.keys(o);
  if (keys.length > LIMITS.dictionary) x.fail(path, `Too many entries: ${keys.length}, the limit is ${LIMITS.dictionary}.`);
  for (const k of keys.slice(0, LIMITS.dictionary)) {
    if (!keyPattern.test(k)) {
      x.fail(sub(path, k), keyMessage);
      continue;
    }
    const val = valueFn(o[k], sub(path, k), k);
    if (val !== undefined) out[k] = val;
  }
  return out;
}

function normUi(x, v) {
  return normDictionary(x, 'ui', v, (val, path) => pair(x, path, val, { max: LIMITS.paragraph }));
}

// themeText and themeTokens are keyed by theme id; ids that are not themes are dropped, empty themes are omitted
function knownThemes(x, path, v, perTheme) {
  const o = obj(x, path, v);
  const out = {};
  for (const tid of THEME_IDS) {
    if (o[tid] === undefined) continue;
    const inner = perTheme(o[tid], sub(path, tid), tid);
    if (Object.keys(inner).length > 0) out[tid] = inner;
  }
  return out;
}

function normThemeText(x, v) {
  return knownThemes(x, 'themeText', v, (val, path, tid) => {
    const declared = x.themeUi?.[tid]?.ui;
    return normDictionary(x, path, val, (entry, ep, key) => {
      const p = pair(x, ep, entry, { max: LIMITS.paragraph, required: false });
      if (p.en === '' && p.ar === '') return undefined; // no override
      if (isObj(declared) && !(key in declared)) x.fail(ep, `The theme "${tid}" has no interface string called "${key}".`);
      return p;
    });
  });
}

function normThemeTokens(x, v) {
  const keyMessage = 'A token name is a CSS custom property that starts with two hyphens, such as --paper.';
  return knownThemes(x, 'themeTokens', v, (val, path, tid) => {
    const declared = x.themeUi?.[tid]?.tokens;
    return normDictionary(x, path, val, (entry, ep, key) => {
      if (Array.isArray(declared) && !declared.some((t) => t && t.var === key)) x.fail(ep, `The theme "${tid}" has no colour token called "${key}".`);
      const c = text(x, ep, entry, { max: 7, required: true, what: 'The colour' }).toLowerCase();
      if (c !== '' && !COLOR.test(c)) {
        x.fail(ep, 'A colour must be written as #rgb or #rrggbb.');
        return undefined;
      }
      return c === '' ? undefined : c;
    }, { key: CSS_VAR, keyMessage });
  });
}

// ---- whole document ----

const NEW_KEYS = ['v', 'updatedAt', 'seo', 'sections', 'themes', 'privacy', 'skills', 'courses', 'languages', 'pricing', 'ui', 'themeText', 'themeTokens'];

function normalise(src, x) {
  // Keys that older documents lack are taken from the defaults when they are absent altogether
  // (use migrate() to fill the nested keys of an old document as well).
  let defaults = null;
  const get = (key) => {
    if (src[key] !== undefined || !NEW_KEYS.includes(key)) return src[key];
    defaults ??= defaultContent();
    return defaults[key];
  };

  const version = get('v');
  if (version !== 1) x.fail('v', typeof version === 'number' && version > 1 ? 'This document was saved by a newer version of the site.' : 'The document version must be 1.');
  const updatedAt = text(x, 'updatedAt', get('updatedAt'), { max: 40, what: 'The date' });
  if (updatedAt !== '' && Number.isNaN(Date.parse(updatedAt))) x.fail('updatedAt', 'This must be a date and time, or empty.');

  const content = {
    v: 1,
    updatedAt,
    profile: normProfile(x, src.profile),
    hero: normHero(x, src.hero),
    nav: pairs(x, 'nav', src.nav, SECTION_IDS),
    about: normAbout(x, src.about),
    contact: normContact(x, src.contact),
    status: normStatus(x, src.status),
    titles: pairs(x, 'titles', src.titles, ['projects', 'services', 'log']),
    seo: normSeo(x, get('seo')),
    sections: normSections(x, get('sections')),
    themes: normThemes(x, get('themes')),
    privacy: normPrivacy(x, get('privacy')),
    domains: list(x, 'domains', src.domains, LIMITS.domains, (d, p) => normDomain(x, d, p)),
    skills: list(x, 'skills', get('skills'), LIMITS.skills, (s, p) => normSkill(x, s, p)),
    projects: list(x, 'projects', src.projects, LIMITS.projects, (pr, p) => normProject(x, pr, p)),
    log: list(x, 'log', src.log, LIMITS.log, (e, p) => normLogEntry(x, e, p)),
    courses: list(x, 'courses', get('courses'), LIMITS.courses, (c, p) => pair(x, p, c)),
    languages: list(x, 'languages', get('languages'), LIMITS.languages, (c, p) => pair(x, p, c)),
    services: list(x, 'services', src.services, LIMITS.services, (s, p) => normService(x, s, p)),
    pricing: normPricing(x, get('pricing')),
    ui: normUi(x, get('ui')),
    themeText: normThemeText(x, get('themeText')),
    themeTokens: normThemeTokens(x, get('themeTokens')),
  };
  crossCheck(content, x);
  return content;
}

function uniqueIds(x, path, items, noun) {
  const seen = new Set();
  items.forEach((it, i) => {
    if (it.id === '') return;
    if (seen.has(it.id)) x.fail(sub(sub(path, i), 'id'), `Another ${noun} already uses the id "${it.id}". Ids must be unique.`);
    seen.add(it.id);
  });
  return seen;
}

function crossCheck(c, x) {
  const domainIds = uniqueIds(x, 'domains', c.domains, 'domain');
  const skillIds = uniqueIds(x, 'skills', c.skills, 'skill');
  uniqueIds(x, 'projects', c.projects, 'project');
  const serviceIds = uniqueIds(x, 'services', c.services, 'service');

  c.skills.forEach((s, i) => {
    if (s.domain !== '' && !domainIds.has(s.domain)) x.fail(`skills.${i}.domain`, `The domain "${s.domain}" does not exist. Add it under Domains first.`);
  });
  c.projects.forEach((p, i) => {
    const seen = new Set();
    p.stack.forEach((sid, j) => {
      if (sid === '') return;
      if (!skillIds.has(sid)) x.fail(`projects.${i}.stack.${j}`, `The skill "${sid}" does not exist. Add it under Skills first.`);
      else if (seen.has(sid)) x.fail(`projects.${i}.stack.${j}`, `The skill "${sid}" is listed twice.`);
      seen.add(sid);
    });
  });

  // services: requires references and cycles, groups, quantity ceiling
  const graph = new Map();
  c.services.forEach((s, i) => {
    const edges = [];
    s.requires.forEach((rid, j) => {
      if (rid === '') return;
      if (rid === s.id) x.fail(`services.${i}.requires.${j}`, 'An item cannot require itself.');
      else if (!serviceIds.has(rid)) x.fail(`services.${i}.requires.${j}`, `The item "${rid}" does not exist.`);
      else {
        edges.push(rid);
        // the estimator drops a requirement it cannot offer, so the dependent works but the rule does nothing
        const target = c.services.find((t) => t.id === rid);
        if (target && (!target.visible || !target.inEstimator)) x.warn(`services.${i}.requires.${j}`, 'This item requires an item that is hidden or not in the estimator, so the requirement is ignored.');
      }
    });
    if (s.id !== '' && !graph.has(s.id)) graph.set(s.id, { index: i, edges });
  });
  for (const { index, path } of findCycles(graph)) {
    x.fail(`services.${index}.requires`, `These items require each other in a cycle: ${path.join(' > ')}. Remove one requirement.`);
  }

  const groups = new Map();
  c.services.forEach((s, i) => {
    if (s.group === null) return;
    const g = groups.get(s.group) ?? { first: i, estimator: false };
    g.estimator ||= s.inEstimator;
    groups.set(s.group, g);
    if (s.qty !== null) x.warn(`services.${i}.group`, 'An item with a quantity inside a group behaves as a choice; usually only yes/no items share a group.');
  });
  for (const [name, g] of groups) {
    if (!g.estimator) x.fail(`services.${g.first}.group`, `The group "${name}" has no item shown in the estimator. Show at least one of its items in the estimator, or remove the group.`);
  }
  c.services.forEach((s, i) => {
    if (s.qty !== null && s.qty.max > c.pricing.maxQty) x.fail(`services.${i}.qty.max`, `The highest quantity cannot be more than ${c.pricing.maxQty}, the maximum quantity set under Pricing.`);
    if (!s.inPriceList && !s.inEstimator && s.visible) x.warn(`services.${i}`, 'This item is not shown in the price list or in the estimator.');
  });
}

// depth-first search; each cycle is reported once, at the lowest service index it contains
function findCycles(graph) {
  const state = new Map(); // id -> 1 while on the stack, 2 when finished
  const stack = [];
  const found = [];
  const seenCycles = new Set();
  const visit = (node) => {
    state.set(node, 1);
    stack.push(node);
    for (const next of graph.get(node).edges) {
      if (state.get(next) === 1) {
        const cycle = stack.slice(stack.indexOf(next));
        const key = [...cycle].sort().join('|');
        if (!seenCycles.has(key)) {
          seenCycles.add(key);
          found.push({ index: Math.min(...cycle.map((n) => graph.get(n).index)), path: [...cycle, next] });
        }
      } else if (!state.has(next)) {
        visit(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  };
  for (const node of graph.keys()) if (!state.has(node)) visit(node);
  return found;
}

/**
 * Validate and normalise a site document.
 * @param {unknown} doc
 * @param {{themeUi?: Record<string, {ui?: object, tokens?: Array<{var: string}>}>}} [opts]
 * @returns {{ok: boolean, errors: Array<{path: string, message: string}>, warnings: Array<{path: string, message: string}>, content: object}}
 */
export function validateContent(doc, opts = {}) {
  if (!isObj(doc)) {
    const content = normalise({}, makeCtx(null)); // an empty skeleton; the single error below is what the caller needs
    return { ok: false, errors: [{ path: '', message: 'The content must be an object.' }], warnings: [], content };
  }
  const x = makeCtx(opts?.themeUi);
  const content = normalise(doc, x);
  return { ok: x.errors.length === 0, errors: x.errors, warnings: x.warnings, content };
}

// ---- migration ----

function fillMissing(target, defaults) {
  for (const [k, dv] of Object.entries(defaults)) {
    if (target[k] === undefined) target[k] = clone(dv);
    else if (isObj(dv) && isObj(target[k])) fillMissing(target[k], dv);
  }
}

/**
 * Bring an older document up to the current shape: every key added in a later version is filled from
 * defaultContent(), prototype services (min, max, unit key) become price items, and v is set to 1,
 * unless v is a number above 1 (saved by a newer version): that is left as it is for validateContent to reject.
 * The input is not mutated.
 * @param {unknown} doc
 */
export function migrate(doc) {
  const defaults = defaultContent();
  const out = isObj(doc) ? clone(doc) : {};
  const defaultProjects = new Map(defaults.projects.map((p) => [p.id, p]));
  const unitOf = (serviceId) => defaults.services.find((s) => s.id === serviceId)?.unit ?? null;
  const legacyUnits = { page: unitOf('pages'), feature: unitOf('features'), section: unitOf('sections'), content: unitOf('content') };

  if (Array.isArray(out.services)) {
    out.services = out.services.map((s) => {
      if (!isObj(s) || s.price !== undefined || !('min' in s || 'max' in s)) return s;
      const min = Number.isInteger(s.min) ? s.min : 0;
      const mode = !Number.isInteger(s.max) ? 'from' : s.max === min ? 'fixed' : 'range';
      return {
        id: s.id,
        code: s.code ?? '',
        title: s.title,
        text: s.text,
        includes: [],
        badge: null,
        price: { mode, min, max: mode === 'range' ? s.max : mode === 'fixed' ? min : null },
        unit: typeof s.unit === 'string' ? clone(legacyUnits[s.unit] ?? null) : (s.unit ?? null),
        qty: null,
        group: null,
        requires: [],
        inPriceList: true,
        inEstimator: true,
        visible: true,
      };
    });
  }
  if (Array.isArray(out.projects)) {
    for (const p of out.projects) {
      if (!isObj(p)) continue;
      if (p.visible === undefined) p.visible = true;
      if (p.detail === undefined) {
        p.detail = clone(defaultProjects.get(p.id)?.detail ?? { context: { en: '', ar: '' }, built: { en: [], ar: [] }, engineering: { en: [], ar: [] } });
      }
    }
  }
  if (Array.isArray(out.log)) {
    for (const e of out.log) {
      if (!isObj(e)) continue;
      if (e.points === undefined) e.points = { en: [], ar: [] };
      if (e.edu === undefined) e.edu = false;
      if (e.head === undefined) e.head = false;
    }
  }
  fillMissing(out, defaults);
  // A document from a newer version keeps its number so validateContent can refuse it instead of passing it off as v1.
  if (!(typeof out.v === 'number' && out.v > 1)) out.v = 1;
  return out;
}
