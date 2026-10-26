// "Changes since published" for services and pricing: a plain-language list built from two content documents.
// Pure and reusable (the publish dialog can call summarizePricingChanges too). Wording is a {en, ar} pair per kind.
import { deepEqual } from '../store.js';

const STR = {
  added: { en: 'Added "{title}" ({price})', ar: 'أُضيفت الخدمة «{title}» ({price})' },
  removed: { en: 'Removed "{title}"', ar: 'حُذفت الخدمة «{title}»' },
  price: { en: '"{title}": price changed {from} to {to}', ar: '«{title}»: تغيّر السعر من {from} إلى {to}' },
  hidden: { en: 'Hidden "{title}"', ar: 'أُخفيت الخدمة «{title}»' },
  shown: { en: 'Shown again "{title}"', ar: 'أُعيد إظهار الخدمة «{title}»' },
  edited: { en: '"{title}": changed {fields}', ar: '«{title}»: تغيّر {fields}' },
  order: { en: 'The order of the services changed', ar: 'تغيّر ترتيب الخدمات' },
  currency: { en: 'Currency changed from {from} to {to}', ar: 'تغيّرت العملة من {from} إلى {to}' },
  currencyShape: { en: 'Currency symbol, position or decimals changed', ar: 'تغيّر رمز العملة أو موضعه أو الخانات العشرية' },
  vatOn: { en: 'VAT turned on at {to}%', ar: 'فُعّلت ضريبة القيمة المضافة بنسبة {to}%' },
  vatOff: { en: 'VAT turned off', ar: 'أُوقفت ضريبة القيمة المضافة' },
  vatPercent: { en: 'VAT changed from {from}% to {to}%', ar: 'تغيّرت الضريبة من {from}% إلى {to}%' },
  vatLabel: { en: 'The VAT label changed', ar: 'تغيّر عنوان الضريبة' },
  discountOn: { en: 'Discount turned on at {to}%{until}', ar: 'فُعّل الخصم بنسبة {to}%{until}' },
  discountOff: { en: 'Discount turned off', ar: 'أُوقف الخصم' },
  discountPercent: { en: 'Discount changed from {from}% to {to}%', ar: 'تغيّر الخصم من {from}% إلى {to}%' },
  discountUntil: { en: 'Discount end date changed from {from} to {to}', ar: 'تغيّر تاريخ انتهاء الخصم من {from} إلى {to}' },
  discountLabel: { en: 'The discount label changed', ar: 'تغيّر عنوان الخصم' },
  untilClause: { en: ' until {until}', ar: ' حتى {until}' },
  rounding: { en: 'Rounding changed from {from} to {to}', ar: 'تغيّر التقريب من {from} إلى {to}' },
  maxQty: { en: 'Maximum quantity changed from {from} to {to}', ar: 'تغيّر الحد الأعلى للكمية من {from} إلى {to}' },
  estimatorTitle: { en: 'The estimator title changed', ar: 'تغيّر عنوان الحاسبة' },
  notes: { en: 'The pricing notes changed', ar: 'تغيّرت ملاحظات الأسعار' },
  validity: { en: 'The validity text changed', ar: 'تغيّر نص مدة الصلاحية' },
  none: { en: 'No pricing changes', ar: 'لا توجد تغييرات في الأسعار' },
  noDate: { en: 'no end date', ar: 'بلا تاريخ انتهاء' },
  priceAsk: { en: 'on request', ar: 'عند الطلب' },
  priceFrom: { en: 'from {min}', ar: 'من {min}' },
};

const FIELDS = {
  code: { en: 'code', ar: 'الرمز' },
  title: { en: 'title', ar: 'العنوان' },
  text: { en: 'description', ar: 'الوصف' },
  includes: { en: 'included items', ar: 'المشمولات' },
  badge: { en: 'badge', ar: 'الشارة' },
  unit: { en: 'unit', ar: 'الوحدة' },
  qty: { en: 'quantity options', ar: 'خيارات الكمية' },
  group: { en: 'group', ar: 'المجموعة' },
  requires: { en: 'requirements', ar: 'المتطلبات' },
  inPriceList: { en: 'price list visibility', ar: 'الظهور في قائمة الأسعار' },
  inEstimator: { en: 'estimator visibility', ar: 'الظهور في الحاسبة' },
};

const lng = (lang) => (lang === 'ar' ? 'ar' : 'en');
const fill = (template, vars) => template.replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? String(vars[k]) : m));
const say = (key, lang, vars) => fill(STR[key][lng(lang)], vars);
const titleOf = (s, lang) => (s && s.title && (s.title[lng(lang)] || s.title.en || s.title.ar)) || (s && s.id) || '';

/** Unit price as short plain text: "3000-4000", "1000", "from 5000", "on request". */
export function plainPrice(price, lang = 'en') {
  const p = price || {};
  if (p.mode === 'ask') return say('priceAsk', lang);
  if (p.mode === 'from') return say('priceFrom', lang, { min: p.min });
  if (p.mode === 'fixed' || p.max === null || p.max === undefined || p.max === p.min) return String(p.min);
  return `${p.min}-${p.max}`;
}

const priceChanged = (a, b) => {
  const norm = (p) => (p && p.mode === 'ask' ? { mode: 'ask' } : p && p.mode === 'fixed' ? { mode: 'fixed', min: p.min } : p && p.mode === 'from' ? { mode: 'from', min: p.min } : { mode: p ? p.mode : 'ask', min: p ? p.min : 0, max: p ? p.max : null });
  return !deepEqual(norm(a), norm(b));
};

function serviceItems(before, after, lang, fmtPrice) {
  const items = [];
  const a = Array.isArray(before) ? before : [];
  const b = Array.isArray(after) ? after : [];
  const byId = new Map(a.map((s) => [s.id, s]));
  const nowIds = new Set(b.map((s) => s.id));
  const priceText = (s) => fmtPrice(s.price, s, lang);

  for (const s of b) {
    const old = byId.get(s.id);
    if (!old) {
      items.push({ kind: 'added', id: s.id, text: say('added', lang, { title: titleOf(s, lang), price: priceText(s) }) });
      continue;
    }
    if (priceChanged(old.price, s.price)) {
      items.push({ kind: 'price', id: s.id, text: say('price', lang, { title: titleOf(s, lang), from: priceText(old), to: priceText(s) }) });
    }
    if (old.visible !== s.visible) {
      items.push({ kind: s.visible ? 'shown' : 'hidden', id: s.id, text: say(s.visible ? 'shown' : 'hidden', lang, { title: titleOf(s, lang) }) });
    }
    const changed = Object.keys(FIELDS).filter((f) => !deepEqual(old[f] ?? null, s[f] ?? null));
    if (changed.length) {
      items.push({ kind: 'edited', id: s.id, text: say('edited', lang, { title: titleOf(s, lang), fields: changed.map((f) => FIELDS[f][lng(lang)]).join(', ') }) });
    }
  }
  for (const s of a) {
    if (!nowIds.has(s.id)) items.push({ kind: 'removed', id: s.id, text: say('removed', lang, { title: titleOf(s, lang) }) });
  }
  const common = (list, other) => list.filter((s) => other.has(s.id)).map((s) => s.id);
  if (!deepEqual(common(a, nowIds), common(b, new Set(a.map((s) => s.id))))) items.push({ kind: 'order', id: '', text: say('order', lang) });
  return items;
}

function pricingItems(before, after, lang) {
  const items = [];
  const push = (key, vars) => items.push({ kind: 'global', id: '', text: say(key, lang, vars) });
  const a = before || {};
  const b = after || {};
  const cur = (p) => p.currency || {};
  if (cur(a).code !== cur(b).code) push('currency', { from: cur(a).code, to: cur(b).code });
  else if (!deepEqual({ ...cur(a), code: 0 }, { ...cur(b), code: 0 })) push('currencyShape');

  const va = a.vat || {};
  const vb = b.vat || {};
  if (!va.enabled && vb.enabled) push('vatOn', { to: vb.percent });
  else if (va.enabled && !vb.enabled) push('vatOff');
  else if (vb.enabled && va.percent !== vb.percent) push('vatPercent', { from: va.percent, to: vb.percent });
  if (!deepEqual(va.label ?? null, vb.label ?? null)) push('vatLabel');

  const da = a.discount || {};
  const db = b.discount || {};
  const untilText = (d) => (d.until ? d.until : say('noDate', lang));
  if (!da.enabled && db.enabled) push('discountOn', { to: db.percent, until: db.until ? say('untilClause', lang, { until: db.until }) : '' });
  else if (da.enabled && !db.enabled) push('discountOff');
  else {
    if (db.enabled && da.percent !== db.percent) push('discountPercent', { from: da.percent, to: db.percent });
    if (db.enabled && (da.until ?? null) !== (db.until ?? null)) push('discountUntil', { from: untilText(da), to: untilText(db) });
  }
  if (!deepEqual(da.label ?? null, db.label ?? null)) push('discountLabel');

  if (a.rounding !== b.rounding) push('rounding', { from: a.rounding, to: b.rounding });
  if (a.maxQty !== b.maxQty) push('maxQty', { from: a.maxQty, to: b.maxQty });
  if (!deepEqual(a.estimatorTitle ?? null, b.estimatorTitle ?? null)) push('estimatorTitle');
  if (!deepEqual(a.notes ?? null, b.notes ?? null)) push('notes');
  if (!deepEqual(a.validity ?? null, b.validity ?? null)) push('validity');
  return items;
}

/**
 * Compare the services and pricing of two documents.
 * @param {{services?: any[], pricing?: object}|null} before usually the published document
 * @param {{services?: any[], pricing?: object}|null} after usually the working copy
 * @param {{lang?: 'en'|'ar', formatPrice?: (price: object, service: object, lang: string) => string}} [opts]
 *   formatPrice lets the caller print amounts like the site does (currency, separators); the default is plain text.
 * @returns {{items: Array<{kind: string, id: string, text: string}>, count: number, counts: Record<string, number>, text: string, empty: boolean}}
 *   counts: how many items of each kind (added, removed, price, hidden, shown, edited, order, global), e.g. counts.price = 3 prices changed
 */
export function summarizePricingChanges(before, after, { lang = 'en', formatPrice = null } = {}) {
  const fmt = typeof formatPrice === 'function' ? formatPrice : (price, svc, l) => plainPrice(price, l);
  const items = [...serviceItems(before && before.services, after && after.services, lang, fmt), ...pricingItems(before && before.pricing, after && after.pricing, lang)];
  const counts = {};
  for (const it of items) counts[it.kind] = (counts[it.kind] || 0) + 1;
  return { items, count: items.length, counts, text: items.length ? items.map((i) => i.text).join('\n') : say('none', lang), empty: items.length === 0 };
}
