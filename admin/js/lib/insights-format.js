// Pure helpers for the insights views (analytics, visitors, messages, privacy): formatting, row models,
// reply links, export URLs. No DOM and no network, so they run under `node --test` as they are.

import { countNoun } from './insights-charts.js';

const finite = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');
const locale = (lang) => (lang === 'ar' ? 'ar-u-nu-latn' : 'en');
const nf = (lang, n, opts) => new Intl.NumberFormat(locale(lang), opts).format(finite(n));

/** Whole percent of `n` in `total` (0 when total is not positive). */
export const pct = (n, total) => (finite(total) > 0 ? Math.round((finite(n) / finite(total)) * 100) : 0);

/** Visitor ids are 32 hex characters; the tables show the first 8. */
export const shortId = (id) => str(id, 64).slice(0, 8);

/* ------------------------------------------------------------------ durations, lists */

/**
 * Seconds as a short phrase: "45s", "1m 20s", "2h 5m" (Arabic: "45 ث", "1 د 20 ث", "2 س 5 د").
 * @param {number} seconds
 * @param {'en'|'ar'} [lang]
 */
export function formatDuration(seconds, lang = 'en') {
  const s = Math.max(0, Math.round(finite(seconds)));
  const ar = lang === 'ar';
  const u = ar ? { h: 'س', m: 'د', s: 'ث' } : { h: 'h', m: 'm', s: 's' };
  const part = (n, unit) => (ar ? `${nf(lang, n)} ${unit}` : `${nf(lang, n)}${unit}`);
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours) return mins ? `${part(hours, u.h)} ${part(mins, u.m)}` : part(hours, u.h);
  if (mins) return secs ? `${part(mins, u.m)} ${part(secs, u.s)}` : part(mins, u.m);
  return part(secs, u.s);
}

/**
 * The `n` largest `{k, n}` items; the rest are folded into one `{k: otherLabel, n: sum, other: true}` row.
 * @param {{k: string, n: number}[]} items
 * @param {number} n
 * @param {string} [otherLabel]
 */
export function topN(items, n, otherLabel = 'Other') {
  const list = (Array.isArray(items) ? items : []).filter((i) => isObj(i) && finite(i.n) > 0).sort((a, b) => finite(b.n) - finite(a.n));
  const keep = Math.max(0, Math.trunc(finite(n)));
  if (list.length <= keep) return list.map((i) => ({ ...i }));
  const rest = list.slice(keep).reduce((sum, i) => sum + finite(i.n), 0);
  return [...list.slice(0, keep).map((i) => ({ ...i })), { k: otherLabel, n: rest, other: true }];
}

/** Paging numbers for a result set: `pageInfo(130, 50, 50)` -> from 51, to 100, page 2 of 3. */
export function pageInfo(total, limit, offset) {
  const t = Math.max(0, Math.trunc(finite(total)));
  const l = Math.max(1, Math.trunc(finite(limit)) || 1);
  const o = Math.max(0, Math.trunc(finite(offset)));
  return {
    from: t && o < t ? o + 1 : 0,
    to: Math.min(t, o + l),
    page: Math.floor(o / l) + 1,
    pages: Math.max(1, Math.ceil(t / l)),
    hasPrev: o > 0,
    hasNext: o + l < t,
    prevOffset: Math.max(0, o - l),
    nextOffset: o + l,
  };
}

/* ------------------------------------------------------------------ labels */

const L = (en, ar) => ({ en, ar });
const LABELS = {
  device: { desktop: L('Desktop', 'حاسوب'), mobile: L('Phone', 'هاتف'), tablet: L('Tablet', 'جهاز لوحي') },
  lang: { en: L('English', 'الإنجليزية'), ar: L('Arabic', 'العربية') },
  event: {
    cta_whatsapp: L('WhatsApp clicks', 'نقرات واتساب'),
    cta_email: L('Email clicks', 'نقرات البريد'),
    cta_estimate: L('Estimate requests', 'طلبات التقدير'),
    project_open: L('Projects opened', 'مشاريع فُتحت'),
    estimator_use: L('Estimator used', 'استخدام حاسبة التقدير'),
    theme_change: L('Theme changes', 'تغييرات التصميم'),
    lang_change: L('Language changes', 'تغييرات اللغة'),
    message_sent: L('Messages sent', 'رسائل أُرسلت'),
  },
  section: {
    hero: L('Top of the page', 'أعلى الصفحة'),
    about: L('About', 'نبذة'),
    skills: L('Skills', 'المهارات'),
    projects: L('Projects', 'المشاريع'),
    log: L('Timeline', 'المسار الزمني'),
    services: L('Services and prices', 'الخدمات والأسعار'),
    contact: L('Contact', 'التواصل'),
    footer: L('Footer', 'أسفل الصفحة'),
  },
};
const UNKNOWN = L('Unknown', 'غير معروف');
const DIRECT = L('Direct', 'مباشر');

const regionNames = new Map();
/** "SA" -> "Saudi Arabia" / "السعودية". Unknown or missing codes give "Unknown" / "غير معروف". */
export function countryLabel(code, lang = 'en') {
  const c = str(code, 8).trim();
  if (!c || c.toLowerCase() === 'unknown') return UNKNOWN[lang] || UNKNOWN.en;
  if (!/^[A-Za-z]{2}$/.test(c)) return c;
  try {
    const key = lang === 'ar' ? 'ar' : 'en';
    if (!regionNames.has(key)) regionNames.set(key, new Intl.DisplayNames([key], { type: 'region' }));
    return regionNames.get(key).of(c.toUpperCase()) || c.toUpperCase();
  } catch {
    return c.toUpperCase();
  }
}

/** "Riyadh, SA" (the stats key) -> "Riyadh, Saudi Arabia". A city without a country comes back as it is. */
export function placeLabel(key, lang = 'en') {
  const s = str(key, 200);
  const at = s.lastIndexOf(', ');
  if (at < 0) return s || (UNKNOWN[lang] || UNKNOWN.en);
  const city = s.slice(0, at);
  const code = s.slice(at + 2);
  return /^[A-Za-z]{2}$/.test(code) ? `${city}${lang === 'ar' ? '، ' : ', '}${countryLabel(code, lang)}` : s;
}

/** Id -> {en, ar} name map from the themes manifest (`window.THEMES`); empty when it is not loaded. */
export function themeNameMap(themes = globalThis.THEMES) {
  const map = new Map();
  for (const t of Array.isArray(themes) ? themes : []) if (isObj(t) && typeof t.id === 'string') map.set(t.id, { en: str(t.en, 80) || t.id, ar: str(t.ar, 80) || str(t.en, 80) || t.id });
  return map;
}

/**
 * Readable label for a stats key: kind is device, lang, event, section, country, city, ref or theme.
 * Unknown keys come back unchanged (they are data, shown with textContent by the caller).
 * @param {'device'|'lang'|'event'|'section'|'country'|'city'|'ref'|'theme'} kind
 */
export function labelFor(kind, key, lang = 'en', names = null) {
  const k = str(key, 200);
  if (kind === 'country') return countryLabel(k, lang);
  if (kind === 'city') return placeLabel(k, lang);
  if (kind === 'ref') return k === 'direct' || k === '' ? DIRECT[lang] || DIRECT.en : k;
  if (kind === 'theme') {
    const n = names && names.get ? names.get(k) : null;
    return n ? n[lang] || n.en || k : k;
  }
  const table = LABELS[kind];
  const hit = table && Object.hasOwn(table, k) ? table[k] : null;
  return hit ? hit[lang] || hit.en : k;
}

/* ------------------------------------------------------------------ theme comparison */

/**
 * Per-theme comparison rows from `stats.themes`, most visits first. `share` is whole percent of all theme visits,
 * `eventsPerVisit` has one decimal. `name` is optional on the input (string or {en, ar}).
 * @param {{id: string, name?: any, visits?: number, avgDur?: number, events?: number}[]} themes
 */
export function themeRows(themes) {
  const rows = (Array.isArray(themes) ? themes : []).filter(isObj).map((t) => ({
    id: str(t.id, 40),
    name: t.name,
    visits: Math.max(0, Math.trunc(finite(t.visits))),
    avgDur: Math.max(0, Math.round(finite(t.avgDur))),
    events: Math.max(0, Math.trunc(finite(t.events))),
  }));
  const total = rows.reduce((s, r) => s + r.visits, 0);
  return rows
    .map((r) => ({ ...r, share: pct(r.visits, total), eventsPerVisit: r.visits ? Math.round((r.events / r.visits) * 10) / 10 : 0 }))
    .sort((a, b) => b.visits - a.visits || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function nameOf(row, lang) {
  const n = row.name;
  if (typeof n === 'string' && n) return n;
  if (isObj(n)) return n[lang] || n.en || n.ar || row.id;
  return row.id;
}

/**
 * A plain-language sentence about which theme leads and whether another one engages better.
 * Returns '' when there are no visits at all, so the caller can show an empty state instead.
 * @param {Parameters<typeof themeRows>[0]} themes
 * @param {'en'|'ar'} [lang]
 */
export function leaderSentence(themes, lang = 'en') {
  const rows = themeRows(themes);
  const total = rows.reduce((s, r) => s + r.visits, 0);
  if (total <= 0) return '';
  const ar = lang === 'ar';
  const n = (x, opts) => nf(lang, x, opts);
  const rate = (x) => n(x, { maximumFractionDigits: 1 });
  const visitsOf = (x) => countNoun(lang, x, ['visit', 'visits'], ['زيارة واحدة', 'زيارتان', 'زيارات', 'زيارة']);
  const perVisit = (x) => `${rate(x)} ${x === 1 ? 'event' : 'events'} per visit`;
  const lead = rows[0];
  const withVisits = rows.filter((r) => r.visits > 0);
  const tied = withVisits.filter((r) => r.visits === lead.visits);
  const A = nameOf(lead, lang);
  const out = [];

  if (withVisits.length === 1) {
    out.push(ar ? `${A} حصل على كل الزيارات حتى الآن (${n(total)}).` : total === 1 ? `${A} has the only visit so far.` : `${A} has all ${visitsOf(total)} so far.`);
  } else if (tied.length === 2) {
    const B = nameOf(tied[1], lang);
    out.push(ar ? `${A} و${B} متعادلان عند ${visitsOf(lead.visits)} لكل منهما (${n(lead.share)}% من الزيارات).` : `${A} and ${B} are tied with ${visitsOf(lead.visits)} each (${n(lead.share)}% of visits).`);
  } else if (tied.length > 2) {
    out.push(ar ? `${n(tied.length)} تصاميم متعادلة في المقدمة عند ${visitsOf(lead.visits)} لكل منها.` : `${n(tied.length)} themes are tied for first with ${visitsOf(lead.visits)} each.`);
  } else {
    const dur = lead.avgDur > 0 ? formatDuration(lead.avgDur, lang) : '';
    out.push(
      ar
        ? `${A} في المقدمة بنسبة ${n(lead.share)}% من الزيارات (${n(lead.visits)} من ${n(total)})${dur ? `، ومتوسط بقاء ${dur}` : ''}، وعدد الأحداث لكل زيارة ${rate(lead.eventsPerVisit)}.`
        : `${A} leads with ${n(lead.share)}% of visits (${n(lead.visits)} of ${n(total)})${dur ? `, ${dur} average time` : ''} and ${perVisit(lead.eventsPerVisit)}.`,
    );
  }

  // Another theme that does clearly better on engagement (only with enough visits to mean something).
  const rivals = rows.filter((r) => r !== lead && r.visits >= 5 && lead.visits >= 5 && !tied.includes(r));
  const byClicks = [...rivals].sort((a, b) => b.eventsPerVisit - a.eventsPerVisit)[0];
  if (byClicks && byClicks.eventsPerVisit >= 0.2 && byClicks.eventsPerVisit >= lead.eventsPerVisit * 1.25) {
    const B = nameOf(byClicks, lang);
    out.push(ar ? `${B} يحوّل زواراً أكثر إلى نقرات (عدد الأحداث لكل زيارة ${rate(byClicks.eventsPerVisit)}).` : `${B} turns more visitors into clicks (${perVisit(byClicks.eventsPerVisit)}).`);
  }
  const byTime = [...rivals].sort((a, b) => b.avgDur - a.avgDur)[0];
  if (byTime && byTime.avgDur >= 10 && byTime.avgDur >= lead.avgDur * 1.25) {
    const B = nameOf(byTime, lang);
    out.push(ar ? `${B} يُبقي الزوار وقتاً أطول (${formatDuration(byTime.avgDur, lang)} في المتوسط).` : `${B} keeps visitors longer (${formatDuration(byTime.avgDur, lang)} on average).`);
  }
  return out.join(' ');
}

/* ------------------------------------------------------------------ contact links */

/** Arabic-Indic and Persian digits to 0-9. */
const asciiDigits = (s) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/** The digits of a phone-like contact (leading "+" or "00" dropped), or '' when it is not a phone number. */
function phoneDigits(contact) {
  const s = asciiDigits(str(contact, 60).trim());
  if (!s || /[A-Za-z@]/.test(s) || !/^\+?[\d\s().-]+$/.test(s)) return '';
  let d = s.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  return d.length >= 7 && d.length <= 15 ? d : '';
}

/** True for "+967 777 123 456", "00967777123456", "(777) 123-456". False for e-mails, words and short numbers. */
export const looksLikePhone = (contact) => phoneDigits(contact) !== '';

const EMAIL_RE = /^[^\s@<>"',;:()[\]\\]+@[^\s@<>"',;:()[\]\\]+\.[A-Za-z]{2,}$/;
/** True for a single plain e-mail address. */
export const looksLikeEmail = (contact) => {
  const s = str(contact, 400).trim();
  return s.length <= 254 && EMAIL_RE.test(s);
};

/** `https://wa.me/<digits>` for a phone-like contact (optional prefilled text), else ''. */
export function whatsappHref(contact, text = '') {
  const d = phoneDigits(contact);
  if (!d) return '';
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(String(text).slice(0, 500))}` : ''}`;
}

/** `mailto:<address>` for an e-mail contact (optional subject), else ''. */
export function mailtoHref(contact, subject = '') {
  if (!looksLikeEmail(contact)) return '';
  return `mailto:${str(contact, 254).trim()}${subject ? `?subject=${encodeURIComponent(String(subject).slice(0, 200))}` : ''}`;
}

/* ------------------------------------------------------------------ models of API rows */

/**
 * A stored contact message ready to show. `unread` mirrors the API (read === false); `kind` says which reply
 * links exist. Anything missing becomes an empty value, never an exception.
 */
export function messageModel(raw) {
  const m = isObj(raw) ? raw : {};
  const contact = str(m.contact, 200).trim();
  const wa = whatsappHref(contact);
  const mail = mailtoHref(contact);
  return {
    id: str(m.id, 80),
    ts: Math.max(0, finite(m.ts)),
    name: str(m.name, 120).trim(),
    contact,
    message: str(m.message, 4000),
    estimate: str(m.estimate, 3000),
    lang: m.lang === 'ar' ? 'ar' : m.lang === 'en' ? 'en' : '',
    theme: str(m.theme, 40),
    unread: m.read === false,
    kind: wa ? 'phone' : mail ? 'email' : 'other',
    waHref: wa,
    mailHref: mail,
  };
}

/** Unread first, then newest first (ties keep their order). Does not change the input. */
export function sortMessages(list) {
  return (Array.isArray(list) ? list : [])
    .map((m, i) => ({ m, i }))
    .sort((a, b) => Number(Boolean(b.m && b.m.unread)) - Number(Boolean(a.m && a.m.unread)) || finite(b.m && b.m.ts) - finite(a.m && a.m.ts) || a.i - b.i)
    .map((x) => x.m);
}

/** A visitor row from `/api/admin/visitors` as a flat display model (all fields safe to render as text). */
export function visitorRowModel(raw) {
  const r = isObj(raw) ? raw : {};
  const themes = [];
  for (const t of [...(Array.isArray(r.themes) ? r.themes : []), r.theme]) if (typeof t === 'string' && t && !themes.includes(t)) themes.push(t);
  const events = isObj(r.events)
    ? Object.entries(r.events)
        .map(([k, v]) => ({ k: str(k, 40), n: Math.max(0, Math.trunc(finite(v))) }))
        .filter((e) => e.n > 0)
        .sort((a, b) => b.n - a.n || (a.k < b.k ? -1 : 1))
    : [];
  const utm = isObj(r.utm) ? { source: str(r.utm.source, 80), medium: str(r.utm.medium, 80), campaign: str(r.utm.campaign, 80) } : null;
  const scr = isObj(r.screen) && finite(r.screen.w) > 0 && finite(r.screen.h) > 0 ? `${Math.trunc(finite(r.screen.w))}x${Math.trunc(finite(r.screen.h))}` : '';
  const ref = str(r.ref, 120);
  const id = str(r.id, 64);
  return {
    id,
    short: shortId(id),
    first: Math.max(0, finite(r.first)),
    last: Math.max(0, finite(r.last)),
    visits: Math.max(0, Math.trunc(finite(r.visits))),
    country: str(r.country, 8),
    region: str(r.region, 40),
    city: str(r.city, 80),
    device: str(r.device, 20),
    browser: str(r.browser, 40),
    os: str(r.os, 40),
    lang: str(r.lang, 8),
    theme: str(r.theme, 40),
    themes,
    ref,
    utm: utm && (utm.source || utm.medium || utm.campaign) ? utm : null,
    refKind: ref ? 'host' : utm && utm.source ? 'utm' : 'direct',
    screen: scr,
    path: str(r.path, 200) || '/',
    dur: Math.max(0, Math.round(finite(r.dur))),
    sections: (Array.isArray(r.sections) ? r.sections : []).filter((s) => typeof s === 'string').slice(0, 12),
    events,
    eventCount: events.reduce((s, e) => s + e.n, 0),
  };
}

/** An entry of the recent visit log (`/api/admin/visitors?recent=1`) as a flat display model. */
export function visitEntryModel(raw) {
  const r = isObj(raw) ? raw : {};
  const v = visitorRowModel({ ...r, id: r.vid, first: r.t, last: r.t, visits: 1 });
  return { ...v, t: Math.max(0, finite(r.t)), isNew: r.new === true, vid: str(r.vid, 64), sid: str(r.sid, 64) };
}

/** Case-insensitive search over a visitor or visit model (id prefix, place, device, browser, OS, themes, referrer, language). */
export function visitMatches(model, needle) {
  const q = str(needle, 80).trim().toLowerCase();
  if (!q) return true;
  const id = str(model.id || model.vid, 64).toLowerCase();
  if (id.startsWith(q)) return true;
  const hay = [model.country, countryLabel(model.country, 'en'), model.city, model.device, model.browser, model.os, model.lang, model.theme, ...(model.themes || []), model.ref, model.utm && model.utm.source]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
  return hay.includes(q);
}

/* ------------------------------------------------------------------ exports */

const EXPORT_WHAT = ['visitors', 'messages', 'content'];
const EXPORT_FORMAT = ['json', 'csv'];

/** Same-origin path of an export. It carries no credentials: the admin cookie travels in the request, never in the URL. */
export function exportUrl(what, format) {
  if (!EXPORT_WHAT.includes(what)) throw new RangeError(`Unknown export "${what}"`);
  if (!EXPORT_FORMAT.includes(format)) throw new RangeError(`Unknown format "${format}"`);
  if (what === 'content' && format === 'csv') throw new RangeError('The content document is only available as json');
  return `/api/admin/export?what=${what}&format=${format}`;
}

/** File name from a Content-Disposition header (letters, digits, dot, dash and underscore only), else the fallback. */
export function filenameFromDisposition(header, fallback = 'export') {
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(String(header || ''));
  const name = m ? m[1].replace(/[^A-Za-z0-9._-]/g, '') : '';
  return name && !name.startsWith('.') ? name.slice(0, 80) : fallback;
}
