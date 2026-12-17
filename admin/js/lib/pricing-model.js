// Pure helpers for the pricing view (no DOM, no globals): they take and return plain arrays and objects and never
// mutate their input (working copy values are frozen). Every result passes the rules in lib/schema.mjs.
import { LIMITS } from '../../../lib/schema.mjs';

export const MODES = Object.freeze(['range', 'fixed', 'from', 'ask']);
export const ROUNDINGS = Object.freeze([1, 5, 10, 50, 100]);
export const MAX_PRICE = LIMITS.maxPrice;
export const MAX_SERVICES = LIMITS.services;
export const MAX_INCLUDES = LIMITS.includes;
export const MAX_QTY_LIMIT = 1000;

const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clone = (v) => structuredClone(v);

// ------------------------------------------------------------------------------------------------ ids

export const isSlug = (s) => typeof s === 'string' && SLUG.test(s);

/** 'Consulting hour!' -> 'consulting-hour'. Text with no Latin letters or digits (Arabic only) gives the fallback. */
export function slugify(text, fallback = 'item') {
  const s = String(text ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return s || fallback;
}

/** A slug that is not in `taken` (a Set or an array): base, base-2, base-3 ... always within 40 characters. */
export function uniqueId(base, taken) {
  const set = taken instanceof Set ? taken : new Set(taken);
  const root = slugify(base);
  if (!set.has(root)) return root;
  for (let n = 2; n < 10_000; n += 1) {
    const suffix = `-${n}`;
    const candidate = root.slice(0, 40 - suffix.length).replace(/-+$/, '') + suffix;
    if (!set.has(candidate)) return candidate;
  }
  return `${root.slice(0, 30)}-${Date.now().toString(36)}`;
}

// ------------------------------------------------------------------------------------------------ new, duplicate

export const NEW_TITLE = Object.freeze({ en: 'New service', ar: 'خدمة جديدة' });
export const NEW_TEXT = Object.freeze({ en: 'Describe what the customer gets.', ar: 'اكتب ما يحصل عليه العميل.' });

/**
 * A complete, schema-valid service for the end of the list. It starts as "Contact for price" so nothing wrong is
 * ever shown as a number; the owner chooses the price mode next.
 */
export function newService(services, { title } = {}) {
  const taken = new Set((services || []).map((s) => s.id));
  const t = title && title.en && title.ar ? { en: title.en, ar: title.ar } : { ...NEW_TITLE };
  return {
    id: uniqueId(t.en === NEW_TITLE.en ? 'new-service' : t.en, taken),
    code: '',
    title: t,
    text: { ...NEW_TEXT },
    includes: [],
    badge: null,
    price: { mode: 'ask', min: 0, max: null },
    unit: null,
    qty: null,
    group: null,
    requires: [],
    inPriceList: true,
    inEstimator: true,
    visible: true,
  };
}

/**
 * Insert a hidden copy right after the original. Hidden so that two identical items are never published by accident.
 * @returns {{services: any[], id: string}|null}
 */
export function duplicateService(services, index) {
  const src = services[index];
  if (!src) return null;
  const taken = new Set(services.map((s) => s.id));
  const id = uniqueId(`${src.id}-copy`, taken);
  const cut = (s, add) => (s + add).length > 160 ? s.slice(0, 160 - add.length) + add : s + add;
  const copy = clone(src);
  copy.id = id;
  copy.title = { en: cut(src.title.en, ' (copy)'), ar: cut(src.title.ar, ' (نسخة)') };
  copy.visible = false;
  const next = services.slice();
  next.splice(index + 1, 0, copy);
  return { services: next, id };
}

// ------------------------------------------------------------------------------------------------ price

const clampPrice = (n) => Math.min(MAX_PRICE, Math.max(0, Math.floor(isNum(n) ? n : 0)));

/**
 * Switch the price mode and return numbers that are valid in the new mode:
 *   range: min <= max, both set      fixed: one amount (max = min)      from: min only (max null)
 *   ask: the amounts are kept (min, and max null or >= min) but not shown, so leaving "ask" brings them back;
 *        the public site never receives them (`withoutHiddenPrices` in lib/content-store.mjs).
 * `memory` ({min, max}) overrides the kept amounts when leaving "ask" (an item saved before amounts were kept has 0/null).
 */
export function changePriceMode(price, mode, memory = null) {
  const cur = price && typeof price === 'object' ? price : { mode: 'ask', min: 0, max: null };
  if (!MODES.includes(mode)) return { mode: cur.mode, min: cur.min, max: cur.max };
  let lo = cur.min;
  let hi = cur.max;
  if (cur.mode === 'ask' && memory) {
    lo = memory.min;
    hi = memory.max;
  }
  lo = clampPrice(lo);
  hi = isNum(hi) ? clampPrice(hi) : null;
  if (mode === 'range') return { mode, min: lo, max: hi === null ? lo : Math.max(lo, hi) };
  if (mode === 'fixed') return { mode, min: lo, max: lo };
  if (mode === 'from') return { mode, min: lo, max: null };
  return { mode: 'ask', min: lo, max: hi === null ? null : Math.max(lo, hi) };
}

/** Set min or max as typed. In "fixed" mode the one amount is both. Values are not clamped: problems are reported instead. */
export function setPriceField(price, field, value) {
  if (field === 'min') {
    const min = isNum(value) ? value : 0;
    return price.mode === 'fixed' ? { ...price, min, max: min } : { ...price, min };
  }
  if (field === 'max') return { ...price, max: isNum(value) ? value : null };
  return { ...price };
}

/** Which fields of a price are not acceptable, as codes: negative, fraction, tooLarge, maxMissing, order. */
export function priceProblems(price) {
  const out = [];
  if (!price || price.mode === 'ask') return out;
  const check = (field, v) => {
    if (!isNum(v)) return;
    if (!Number.isInteger(v)) out.push({ field, code: 'fraction' });
    else if (v < 0) out.push({ field, code: 'negative' });
    else if (v > MAX_PRICE) out.push({ field, code: 'tooLarge', limit: MAX_PRICE });
  };
  check('min', price.min);
  if (price.mode === 'range') {
    if (!isNum(price.max)) out.push({ field: 'max', code: 'maxMissing' });
    else {
      check('max', price.max);
      if (isNum(price.min) && price.max < price.min && !out.some((p) => p.field === 'max')) out.push({ field: 'max', code: 'order' });
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ quantity

/** A sensible repeatable option: 0 to 10 (never above the global limit), one at a time. */
export function defaultQty(maxQty = 20) {
  return { min: 0, max: Math.max(1, Math.min(10, isNum(maxQty) ? maxQty : 20)), step: 1, default: 0 };
}

/** Problems of a quantity setup, as codes: negative, fraction, order, step, defaultRange, overLimit (with limit). */
export function qtyProblems(qty, maxQty = 20) {
  const out = [];
  if (!qty) return out;
  for (const f of ['min', 'max', 'step', 'default']) {
    if (!isNum(qty[f])) continue;
    if (!Number.isInteger(qty[f])) out.push({ field: f, code: 'fraction' });
    else if (qty[f] < 0) out.push({ field: f, code: 'negative' });
  }
  if (isNum(qty.step) && Number.isInteger(qty.step) && qty.step < 1 && !out.some((p) => p.field === 'step')) out.push({ field: 'step', code: 'step' });
  if (isNum(qty.min) && isNum(qty.max) && qty.max < qty.min) out.push({ field: 'max', code: 'order' });
  else if (isNum(qty.max) && qty.max > maxQty) out.push({ field: 'max', code: 'overLimit', limit: maxQty });
  if (isNum(qty.default) && isNum(qty.min) && isNum(qty.max) && !(qty.max < qty.min) && (qty.default < qty.min || qty.default > qty.max)) {
    out.push({ field: 'default', code: 'defaultRange' });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ requires

/** Map: service id -> Set of every id it needs, directly or through other items. */
export function requiresReach(services) {
  const direct = new Map(services.map((s) => [s.id, Array.isArray(s.requires) ? s.requires : []]));
  const reach = new Map();
  for (const id of direct.keys()) {
    const seen = new Set();
    const stack = [...direct.get(id)];
    while (stack.length) {
      const next = stack.pop();
      if (seen.has(next)) continue;
      seen.add(next);
      for (const r of direct.get(next) || []) stack.push(r);
    }
    reach.set(id, seen);
  }
  return reach;
}

/** True when "id requires candidate" would make items wait for each other (or an item wait for itself). */
export function wouldCycle(services, id, candidate) {
  if (candidate === id) return true;
  const reach = requiresReach(services);
  return (reach.get(candidate) || new Set()).has(id);
}

/**
 * The choices for the "needs" picker of one item: every other item, with `blocked` set (and reason 'cycle') for the
 * ones that would create a loop. An already selected choice is never blocked, so it can always be un-ticked.
 * @returns {Array<{id: string, selected: boolean, blocked: boolean, reason: 'cycle'|null}>}
 */
export function requiresChoices(services, id) {
  const reach = requiresReach(services);
  const me = services.find((s) => s.id === id);
  const chosen = new Set(me && Array.isArray(me.requires) ? me.requires : []);
  return services
    .filter((s) => s.id !== id)
    .map((s) => {
      const selected = chosen.has(s.id);
      const loop = (reach.get(s.id) || new Set()).has(id);
      return { id: s.id, selected, blocked: loop && !selected, reason: loop && !selected ? 'cycle' : null };
    });
}

/** Items that list `id` in their requires. */
export function requiredBy(services, id) {
  return services.filter((s) => s.id !== id && Array.isArray(s.requires) && s.requires.includes(id));
}

// ------------------------------------------------------------------------------------------------ groups

/**
 * Existing groups, in the order they first appear: [{name, count, estimatorCount}]. The owner picks one of these or
 * types a new name; items sharing a group are an exclusive choice in the estimator.
 */
export function groupSuggestions(services) {
  const map = new Map();
  for (const s of services || []) {
    if (typeof s.group !== 'string' || s.group === '') continue;
    const g = map.get(s.group) || { name: s.group, count: 0, estimatorCount: 0 };
    g.count += 1;
    if (s.inEstimator) g.estimatorCount += 1;
    map.set(s.group, g);
  }
  return [...map.values()];
}

/**
 * A group needs at least one item in the estimator (schema rule). Groups that lost them (the item was deleted or
 * taken out of the estimator) are dissolved: their remaining members become plain items.
 * @returns {{services: any[], dissolved: string[]}}
 */
export function repairGroups(services) {
  const dissolved = groupSuggestions(services).filter((g) => g.estimatorCount === 0).map((g) => g.name);
  if (dissolved.length === 0) return { services, dissolved };
  return { services: services.map((s) => (dissolved.includes(s.group) ? { ...s, group: null } : s)), dissolved };
}

// ------------------------------------------------------------------------------------------------ delete, move

/**
 * Delete an item and everything that would otherwise point at it: the `requires` of other items, and groups left
 * without an estimator item. Pure, so it also serves as the preview for the confirmation message.
 * @returns {{services: any[], removed: object|null, cleaned: string[], dissolved: string[]}}
 */
export function removeService(services, id) {
  const removed = services.find((s) => s.id === id) || null;
  if (!removed) return { services, removed: null, cleaned: [], dissolved: [] };
  const cleaned = [];
  const rest = services
    .filter((s) => s.id !== id)
    .map((s) => {
      if (!Array.isArray(s.requires) || !s.requires.includes(id)) return s;
      cleaned.push(s.id);
      return { ...s, requires: s.requires.filter((r) => r !== id) };
    });
  const fixed = repairGroups(rest);
  return { services: fixed.services, removed, cleaned, dissolved: fixed.dissolved };
}

/** Move the item `fromId` to the place where the item `toId` is now (used with a filtered list). */
export function moveService(services, fromId, toId) {
  const from = services.findIndex((s) => s.id === fromId);
  const to = services.findIndex((s) => s.id === toId);
  if (from < 0 || to < 0 || from === to) return services;
  const next = services.slice();
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

// ------------------------------------------------------------------------------------------------ warnings

/**
 * Things the schema allows but that leave a customer stuck, as codes (the view words them):
 *   neverAvailable   an estimator item needs an item that is not in the estimator or hidden, so it can never be picked
 *   zeroPrice        a range or "from" price of 0 (a fixed price of 0 is a deliberate free item, shown as "Free")
 *   quantityInGroup  a quantity inside a group is treated as a single choice
 * @returns {Array<{id: string, index: number, code: string, other?: string}>}
 */
export function pricingWarnings(services) {
  const out = [];
  const live = new Set(services.filter((s) => s.inEstimator && s.visible).map((s) => s.id));
  services.forEach((s, index) => {
    const here = s.inEstimator && s.visible;
    if (here) {
      const reqs = Array.isArray(s.requires) ? s.requires : [];
      if (reqs.length > 0 && !reqs.some((r) => live.has(r))) out.push({ id: s.id, index, code: 'neverAvailable', other: reqs[0] });
    }
    const p = s.price || {};
    if (p.mode !== 'ask' && p.mode !== 'fixed' && s.visible && isNum(p.min) && p.min === 0 && (p.max === null || p.max === 0 || p.max === undefined)) out.push({ id: s.id, index, code: 'zeroPrice' });
    if (s.group && s.qty) out.push({ id: s.id, index, code: 'quantityInGroup' });
  });
  return out;
}
