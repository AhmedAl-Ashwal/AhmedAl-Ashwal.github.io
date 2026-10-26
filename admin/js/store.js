// Working copy of the content document. Pure (no DOM, no globals except an optional clock), so it runs in Node tests.
//
//   const wc = createWorkingCopy(doc, { validate, persist });
//   wc.get('projects.2.name.en'); wc.set('projects.2.name.en', 'x'); wc.undo(); wc.dirty;
//
// Paths are dot strings; numeric segments index arrays. '' is the whole document.
// Documents are immutable: every set returns new containers along the path and shares the rest, and all
// values handed out by get() are frozen, so a view that mutates one fails loudly instead of corrupting history.

export const HISTORY_LIMIT = 100;
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isIndex = (s) => /^(0|[1-9]\d*)$/.test(s);

/** 'a.b.2' -> ['a','b','2']; '' or null -> []. Throws on empty or prototype-polluting segments. */
export function parsePath(path) {
  if (path === '' || path === null || path === undefined) return [];
  const segs = Array.isArray(path) ? path.map(String) : String(path).split('.');
  for (const s of segs) {
    if (s === '' || FORBIDDEN.has(s)) throw new TypeError(`Invalid path segment "${s}" in "${segs.join('.')}"`);
  }
  return segs;
}

export function deepEqual(a, b) {
  if (a === b || (a !== a && b !== b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const aArr = Array.isArray(a);
  if (aArr !== Array.isArray(b)) return false;
  if (aArr) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) if (!hasOwn(b, k) || !deepEqual(a[k], b[k])) return false;
  return true;
}

export function deepFreeze(v) {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

const cloneJson = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Read a value; undefined when any step is missing. */
export function getPath(root, path) {
  let cur = root;
  for (const seg of parsePath(path)) {
    if (cur === null || typeof cur !== 'object' || !hasOwn(cur, seg)) return undefined;
    cur = cur[seg];
  }
  return cur;
}

function assoc(node, segs, i, value) {
  const seg = segs[i];
  const base = node !== null && typeof node === 'object' ? node : isIndex(seg) ? [] : {};
  const isArr = Array.isArray(base);
  if (isArr && !isIndex(seg)) throw new TypeError(`"${seg}" is not an array index`);
  if (isArr && Number(seg) > base.length) throw new RangeError(`Index ${seg} is past the end of the list (${base.length} items)`);
  const present = hasOwn(base, seg);
  const child = present ? base[seg] : undefined;
  const last = i === segs.length - 1;
  let next;
  if (last) {
    if (value === undefined) {
      if (!present) return base;
      if (isArr) {
        const copy = base.slice();
        copy.splice(Number(seg), 1);
        return Object.freeze(copy);
      }
      const copy = { ...base };
      delete copy[seg];
      return Object.freeze(copy);
    }
    if (present && Object.is(child, value)) return base;
    next = value;
  } else {
    next = assoc(child, segs, i + 1, value);
    if (next === child) return base;
  }
  const copy = isArr ? base.slice() : { ...base };
  copy[seg] = next;
  return Object.freeze(copy);
}

/**
 * Immutable update. Returns a new root (or the same root when nothing changes).
 * `undefined` as value removes the key (objects) or the element (arrays). Throws on holes and bad segments.
 */
export function setPath(root, path, value) {
  const segs = parsePath(path);
  if (!segs.length) return value;
  return assoc(root, segs, 0, value);
}

const join = (path, seg) => (path === '' ? String(seg) : `${path}.${seg}`);

function walk(a, b, path, out) {
  if (a === b || (a !== a && b !== b)) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      if (i >= a.length || i >= b.length) out.push(join(path, i)); // element added or removed
      else walk(a[i], b[i], join(path, i), out);
    }
    return;
  }
  if (isObj(a) && isObj(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!hasOwn(a, k) || !hasOwn(b, k)) out.push(join(path, k)); // key added or removed
      else walk(a[k], b[k], join(path, k), out);
    }
    return;
  }
  out.push(path); // primitive change or a type change (the path is '' when the roots differ)
}

/**
 * Changed leaf paths between two documents, in document order. Lists are compared by index; an element or
 * key that exists on one side only is reported at its own path ('projects.8'), not as its inner leaves.
 */
export function diffPaths(a, b) {
  const out = [];
  walk(a, b, '', out);
  return out;
}

// Change units for merging: like diffPaths, but a list whose length changed is one unit (its path), because
// index paths into a list that grew or shrank do not mean the same element in another copy.
function units(a, b, path, out) {
  if (deepEqual(a, b)) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      out.push(path);
      return;
    }
    for (let i = 0; i < a.length; i++) units(a[i], b[i], join(path, i), out);
    return;
  }
  if (isObj(a) && isObj(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!hasOwn(a, k) || !hasOwn(b, k)) out.push(join(path, k));
      else units(a[k], b[k], join(path, k), out);
    }
    return;
  }
  out.push(path);
}

/**
 * Re-apply my edits (base -> mine) on top of a newer document (latest). A change is applied when the newer
 * document did not touch that spot; when both changed it differently the newer value is kept and the path is
 * reported as a conflict so the person can redo it deliberately.
 * @returns {{doc: any, applied: string[], conflicts: string[]}}
 */
export function mergeChanges(base, mine, latest) {
  const paths = [];
  units(base, mine, '', paths);
  let doc = latest;
  const applied = [];
  const conflicts = [];
  for (const p of paths) {
    const mineV = getPath(mine, p);
    const latestV = getPath(latest, p);
    if (deepEqual(latestV, mineV)) {
      applied.push(p);
    } else if (!deepEqual(latestV, getPath(base, p))) {
      conflicts.push(p);
    } else {
      try {
        doc = setPath(doc, p, cloneJson(mineV));
        applied.push(p);
      } catch {
        conflicts.push(p);
      }
    }
  }
  return { doc: deepFreeze(doc), applied, conflicts };
}

/**
 * Debounced draft storage for one published version. `storage` is injected (window.localStorage in the app,
 * a fake in tests) and may be null or throw on every call: all methods then do nothing and never throw.
 */
export function createPersistence(storage, { etag = null, delay = 400, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now, prefix = 'aa-admin-draft:' } = {}) {
  const key = `${prefix}${etag ?? 'baked'}`;
  let timer = null;
  let pending;
  const safe = (fn, fallback) => {
    try {
      return storage ? fn() : fallback;
    } catch {
      return fallback;
    }
  };
  const write = (doc) => safe(() => (storage.setItem(key, JSON.stringify({ v: 1, savedAt: now(), doc })), true), false);
  return {
    key,
    /** @returns {{doc: object, savedAt: number}|null} */
    load() {
      const raw = safe(() => storage.getItem(key), null);
      if (typeof raw !== 'string') return null;
      try {
        const data = JSON.parse(raw);
        return data && data.v === 1 && isObj(data.doc) ? { doc: data.doc, savedAt: Number(data.savedAt) || 0 } : null;
      } catch {
        return null;
      }
    },
    save(doc) {
      pending = doc;
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => {
        timer = null;
        write(pending);
      }, delay);
    },
    /** Write a pending save now (pagehide). Returns true when something was written. */
    flush() {
      if (timer === null) return false;
      clearTimer(timer);
      timer = null;
      return write(pending);
    },
    clear() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      safe(() => storage.removeItem(key), null);
    },
    /** Remove drafts kept for other published versions once they are older than maxAgeMs (default 14 days). */
    pruneOthers(maxAgeMs = 14 * 24 * 3600 * 1000) {
      safe(() => {
        const stale = [];
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (typeof k !== 'string' || !k.startsWith(prefix) || k === key) continue;
          let savedAt = 0;
          try {
            savedAt = Number(JSON.parse(storage.getItem(k)).savedAt) || 0;
          } catch {
            savedAt = 0; // unreadable: treat as old
          }
          if (savedAt < now() - maxAgeMs) stale.push(k);
        }
        for (const k of stale) storage.removeItem(k);
      }, null);
    },
  };
}

/**
 * @param {object} initial the document the working copy starts from (also the saved baseline)
 * @param {{validate?: (doc: object) => any, persist?: {save(doc: object): void, clear(): void}, coalesceMs?: number, now?: () => number, limit?: number}} [opts]
 *   validate: validateContent from the schema (injected so this file stays free of imports)
 *   persist: called after every change with the draft, or clear() when the copy is clean again
 *   coalesceMs: consecutive sets of the same path within this window share one undo step (typing)
 */
export function createWorkingCopy(initial, { validate = null, persist = null, coalesceMs = 600, now = Date.now, limit = HISTORY_LIMIT } = {}) {
  let saved = deepFreeze(cloneJson(initial));
  let present = saved;
  let past = [];
  let future = [];
  let rev = 0;
  let lastKey = null;
  let lastAt = 0;
  const subs = new Set();
  let dirtyCache = { rev: -1, value: false };
  let validCache = { rev: -1, value: null };

  const emit = (kind, path = '') => {
    for (const fn of [...subs]) {
      try {
        fn({ kind, path, doc: present });
      } catch (err) {
        if (typeof reportError === 'function') reportError(err);
        else console.error(err);
      }
    }
  };
  const isDirty = () => {
    if (dirtyCache.rev !== rev) dirtyCache = { rev, value: present !== saved && !deepEqual(present, saved) };
    return dirtyCache.value;
  };
  const persistNow = () => {
    if (!persist) return;
    try {
      if (isDirty()) persist.save(present);
      else persist.clear();
    } catch {
      /* a failing draft store must never break editing */
    }
  };

  const api = {
    /** Whole document, or the value at a path. Values are frozen: copy before editing. */
    get(path = '') {
      return getPath(present, path);
    },
    /** @returns {boolean} false when the value was already there */
    set(path, value) {
      const segs = parsePath(path);
      const v = value === undefined ? undefined : deepFreeze(cloneJson(value));
      const next = setPath(present, segs, v);
      if (next === present || deepEqual(next, present)) return false;
      const key = segs.join('.');
      const t = now();
      const coalesce = key !== '' && key === lastKey && t - lastAt < coalesceMs && past.length > 0;
      if (!coalesce) {
        past.push(present);
        if (past.length > limit) past.shift();
      }
      future = [];
      present = next;
      lastKey = key;
      lastAt = t;
      rev++;
      persistNow();
      emit('set', key);
      return true;
    },
    /** Replace the whole document as one undoable step (import, restore as draft). */
    replace(doc) {
      return api.set('', doc);
    },
    undo() {
      if (!past.length) return false;
      future.push(present);
      present = past.pop();
      lastKey = null;
      rev++;
      persistNow();
      emit('undo');
      return true;
    },
    redo() {
      if (!future.length) return false;
      past.push(present);
      present = future.pop();
      lastKey = null;
      rev++;
      persistNow();
      emit('redo');
      return true;
    },
    /** Make the given document (default: the current one) the saved baseline. History is kept. */
    markSaved(doc) {
      saved = doc === undefined ? present : deepFreeze(cloneJson(doc));
      lastKey = null;
      rev++;
      persistNow();
      emit('saved');
    },
    /** Start over from a document (default: the saved baseline): discards edits and history. */
    reset(doc) {
      if (doc !== undefined) saved = deepFreeze(cloneJson(doc));
      present = saved;
      past = [];
      future = [];
      lastKey = null;
      rev++;
      persistNow();
      emit('reset');
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    /** The last saved (published) document. */
    baseline() {
      return saved;
    },
    /** Schema result for the current document, cached per revision: {ok, errors[{path,message}], warnings, content}. */
    validate() {
      if (!validate) throw new Error('createWorkingCopy was created without a validate function');
      if (validCache.rev !== rev) validCache = { rev, value: validate(present) };
      return validCache.value;
    },
    /** Errors and warnings at a path or below it ('' = everything). */
    issues(prefix = '') {
      const res = api.validate();
      const under = (p) => prefix === '' || p === prefix || p.startsWith(`${prefix}.`);
      return { errors: res.errors.filter((e) => under(e.path)), warnings: (res.warnings || []).filter((e) => under(e.path)) };
    },
    get dirty() {
      return isDirty();
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    get revision() {
      return rev;
    },
    get historySize() {
      return past.length;
    },
  };
  return api;
}
