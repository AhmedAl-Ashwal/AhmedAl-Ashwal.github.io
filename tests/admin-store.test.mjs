import test from 'node:test';
import assert from 'node:assert/strict';
import { HISTORY_LIMIT, createPersistence, createWorkingCopy, deepEqual, diffPaths, getPath, mergeChanges, parsePath, setPath } from '../admin/js/store.js';
import { parseImport } from '../admin/js/importer.js';
import { defaultContent, migrate, validateContent } from '../lib/schema.mjs';

const sample = () => ({
  profile: { name: { en: 'Ahmed', ar: 'أحمد' }, email: 'a@b.co' },
  projects: [
    { id: 'p1', name: { en: 'One', ar: 'واحد' } },
    { id: 'p2', name: { en: 'Two', ar: 'اثنان' } },
    { id: 'p3', name: { en: 'Three', ar: 'ثلاثة' } },
  ],
  status: { on: true },
});

test('working copy undo/redo and dirty flag', () => {
  const wc = createWorkingCopy(sample(), { coalesceMs: 0 });
  assert.equal(wc.dirty, false);
  assert.equal(wc.canUndo, false);
  assert.equal(wc.set('status.on', false), true);
  assert.equal(wc.dirty, true);
  assert.equal(wc.set('projects.1.name.en', 'Deux'), true);
  assert.equal(wc.get('projects.1.name.en'), 'Deux');
  assert.equal(wc.undo(), true);
  assert.equal(wc.get('projects.1.name.en'), 'Two');
  assert.equal(wc.dirty, true);
  assert.equal(wc.undo(), true);
  assert.equal(wc.get('status.on'), true);
  assert.equal(wc.dirty, false, 'back at the saved state means clean');
  assert.equal(wc.undo(), false);
  assert.equal(wc.redo(), true);
  assert.equal(wc.redo(), true);
  assert.equal(wc.get('projects.1.name.en'), 'Deux');
  assert.equal(wc.redo(), false);
  wc.undo();
  wc.set('status.on', true); // a new edit clears the redo stack
  assert.equal(wc.canRedo, false);
  const seen = [];
  const off = wc.subscribe((e) => seen.push(e.kind));
  wc.markSaved();
  assert.equal(wc.dirty, false);
  assert.equal(wc.canUndo, true, 'saving keeps history');
  wc.set('status.on', false);
  assert.equal(wc.dirty, true);
  wc.reset();
  assert.equal(wc.get('status.on'), true);
  assert.equal(wc.dirty, false);
  assert.equal(wc.canUndo, false);
  off();
  wc.set('status.on', false);
  assert.deepEqual(seen, ['saved', 'set', 'reset']);
  wc.reset({ x: 1 });
  assert.deepEqual(wc.get(), { x: 1 });
});

test('typing in one field is one undo step, a different field starts a new one', () => {
  let t = 1000;
  const wc = createWorkingCopy(sample(), { coalesceMs: 500, now: () => t });
  for (const ch of ['A', 'Ah', 'Ahm']) {
    wc.set('profile.name.en', ch);
    t += 100;
  }
  wc.set('profile.email', 'x@y.co');
  assert.equal(wc.historySize, 2);
  wc.undo();
  assert.equal(wc.get('profile.name.en'), 'Ahm');
  wc.undo();
  assert.equal(wc.get('profile.name.en'), 'Ahmed');
  t += 5000;
  wc.set('profile.name.en', 'Z');
  wc.set('profile.name.en', 'ZZ');
  t += 5000;
  wc.set('profile.name.en', 'ZZZ');
  assert.equal(wc.historySize, 2, 'a pause longer than the window ends the step');
});

test('set creates immutable updates', () => {
  const start = sample();
  const wc = createWorkingCopy(start, { coalesceMs: 0 });
  const before = wc.get();
  wc.set('projects.1.name.en', 'Deux');
  const after = wc.get();
  assert.notEqual(before, after);
  assert.equal(before.projects[1].name.en, 'Two', 'the previous version is untouched');
  assert.notEqual(before.projects, after.projects);
  assert.notEqual(before.projects[1], after.projects[1]);
  assert.equal(before.projects[0], after.projects[0], 'untouched branches are shared');
  assert.equal(before.profile, after.profile);
  assert.equal(start.projects[1].name.en, 'Two', 'the caller object is not the stored object');
  assert.ok(Object.isFrozen(after) && Object.isFrozen(after.projects[1].name));
  assert.throws(() => {
    after.projects[0].id = 'x';
  }, TypeError);
  const item = { id: 'p9', name: { en: 'Nine', ar: 'تسعة' } };
  wc.set('projects.3', item); // append at the end of the list
  item.name.en = 'changed later';
  assert.equal(wc.get('projects.3.name.en'), 'Nine', 'values are copied on the way in');
  assert.equal(wc.get('projects').length, 4);
  wc.set('projects.0', undefined); // unset removes the element
  assert.deepEqual(wc.get('projects').map((p) => p.id), ['p2', 'p3', 'p9']);
  wc.set('profile.email', undefined);
  assert.equal('email' in wc.get('profile'), false);
  assert.equal(wc.set('status.on', true), false, 'setting the same value is a no-op');
  assert.equal(setPath(before, 'status.on', true), before, 'an unchanged setPath returns the same root');
  assert.throws(() => wc.set('projects.9.id', 'x'), RangeError);
  assert.throws(() => wc.set('__proto__.polluted', 1), TypeError);
  assert.throws(() => wc.set('a..b', 1), TypeError);
  assert.equal({}.polluted, undefined);
  assert.equal(getPath(before, 'projects.7.name'), undefined);
  assert.equal(getPath(before, 'toString'), undefined);
  assert.deepEqual(parsePath(''), []);
  wc.set('', { fresh: true });
  assert.deepEqual(wc.get(), { fresh: true });
  wc.undo();
  assert.equal(wc.get('status.on'), true);
});

test('diffPaths lists changed leaf paths', () => {
  const a = sample();
  assert.deepEqual(diffPaths(a, sample()), []);
  const b = sample();
  b.profile.name.ar = 'أحمد العشوال';
  b.projects[2].name.en = '3';
  b.status.on = false;
  assert.deepEqual(diffPaths(a, b), ['profile.name.ar', 'projects.2.name.en', 'status.on']);
  const c = sample();
  c.projects.push({ id: 'p4', name: { en: 'Four', ar: 'أربعة' } });
  c.profile.phone = '123';
  delete c.status;
  assert.deepEqual(diffPaths(a, c).sort(), ['profile.phone', 'projects.3', 'status']);
  const d = sample();
  d.projects.pop();
  assert.deepEqual(diffPaths(a, d), ['projects.2']);
  assert.deepEqual(diffPaths({ x: 1 }, { x: [1] }), ['x'], 'a type change is one path');
  assert.deepEqual(diffPaths(1, 2), ['']);
  assert.deepEqual(diffPaths(null, null), []);
  assert.equal(deepEqual(a, sample()), true);
});

test('history capped at 100', () => {
  assert.equal(HISTORY_LIMIT, 100);
  const wc = createWorkingCopy({ n: 0 }, { coalesceMs: 0 });
  for (let i = 1; i <= 150; i++) wc.set('n', i);
  assert.equal(wc.historySize, 100);
  let undone = 0;
  while (wc.undo()) undone++;
  assert.equal(undone, 100);
  assert.equal(wc.get('n'), 50, 'the oldest 50 steps were dropped');
  let redone = 0;
  while (wc.redo()) redone++;
  assert.equal(redone, 100);
  assert.equal(wc.get('n'), 150);
});

test('persistence helper tolerates unavailable storage', () => {
  const timers = [];
  const opts = { setTimer: (fn) => (timers.push(fn), timers.length), clearTimer: () => {} };
  // no storage at all
  const none = createPersistence(null, opts);
  assert.equal(none.load(), null);
  none.save({ a: 1 });
  timers.splice(0).forEach((fn) => fn());
  assert.equal(none.flush(), false);
  none.clear();
  none.pruneOthers();
  // a storage that throws on every call (Safari private mode, blocked cookies)
  const boom = new Proxy({}, { get: () => () => { throw new Error('SecurityError'); } });
  const broken = createPersistence(boom, opts);
  assert.equal(broken.load(), null);
  broken.save({ a: 1 });
  assert.doesNotThrow(() => timers.splice(0).forEach((fn) => fn()));
  broken.clear();
  broken.pruneOthers();
  // a working storage: round trip, corrupt data, other etags
  const data = new Map();
  const mem = { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), key: (i) => [...data.keys()][i] ?? null, get length() { return data.size; } };
  const p = createPersistence(mem, { ...opts, etag: 'abc', now: () => 42 });
  assert.equal(p.load(), null);
  p.save({ hello: 'world' });
  assert.equal(data.size, 0, 'writes are debounced');
  timers.splice(0).forEach((fn) => fn());
  assert.deepEqual(p.load(), { doc: { hello: 'world' }, savedAt: 42 });
  data.set('aa-admin-draft:old', '{}');
  data.set('aa-admin-draft:recent', JSON.stringify({ v: 1, savedAt: 42, doc: {} }));
  data.set('other', 'keep');
  p.pruneOthers(1); // the test clock reads 42, so anything saved before 41 is stale
  assert.deepEqual([...data.keys()].sort(), ['aa-admin-draft:abc', 'aa-admin-draft:recent', 'other'], 'unreadable drafts go, recent drafts of another version stay');
  data.delete('aa-admin-draft:recent');
  data.set(p.key, '{not json');
  assert.equal(p.load(), null);
  data.set(p.key, JSON.stringify({ v: 1, doc: [1] }));
  assert.equal(p.load(), null, 'a draft that is not an object is ignored');
  p.save({ x: 1 });
  assert.equal(p.flush(), true);
  assert.equal(p.load().doc.x, 1);
  p.clear();
  assert.equal(p.load(), null);
  // the working copy saves drafts through it and clears them when clean again
  const calls = [];
  const wc = createWorkingCopy({ a: 1 }, { coalesceMs: 0, persist: { save: (d) => calls.push(['save', d.a]), clear: () => calls.push(['clear']) } });
  wc.set('a', 2);
  wc.undo();
  assert.deepEqual(calls, [['save', 2], ['clear']]);
  const wc2 = createWorkingCopy({ a: 1 }, { persist: { save() { throw new Error('quota'); }, clear() {} } });
  assert.doesNotThrow(() => wc2.set('a', 5), 'a failing draft store does not break editing');
});

test('mergeChanges re-applies my edits on a newer document and reports conflicts', () => {
  const base = sample();
  const mine = sample();
  mine.profile.name.en = 'Mine';
  mine.status.on = false;
  mine.projects[0].name.en = 'Mine one';
  const latest = sample();
  latest.profile.email = 'new@b.co'; // changed elsewhere: fine
  latest.projects[0].name.en = 'Theirs one'; // changed in the same place: conflict
  const out = mergeChanges(base, mine, latest);
  assert.deepEqual(out.applied.sort(), ['profile.name.en', 'status.on']);
  assert.deepEqual(out.conflicts, ['projects.0.name.en']);
  assert.equal(out.doc.profile.email, 'new@b.co');
  assert.equal(out.doc.profile.name.en, 'Mine');
  assert.equal(out.doc.projects[0].name.en, 'Theirs one');
  // a list whose length changed is merged as a whole, and conflicts when the newer copy changed that list too
  const grown = sample();
  grown.projects.push({ id: 'p4', name: { en: 'Four', ar: 'أربعة' } });
  const onTop = mergeChanges(base, grown, sample());
  assert.deepEqual(onTop.applied, ['projects']);
  assert.equal(onTop.doc.projects.length, 4);
  const clash = sample();
  clash.projects.pop();
  assert.deepEqual(mergeChanges(base, grown, clash).conflicts, ['projects']);
});

test('import refuses a file that does not look like a site backup', () => {
  const schema = { migrate, validate: validateContent };
  const notBackups = [
    '{}',
    JSON.stringify({ name: 'site', version: '1.0.0', scripts: { test: 'node --test' }, dependencies: {} }),
    JSON.stringify({ content: {}, etag: 'x' }),
    JSON.stringify({ content: { name: 'site' } }),
    JSON.stringify({ title: 'Notes', body: 'hello' }),
  ];
  for (const text of notBackups) {
    const res = parseImport(text, schema);
    assert.equal(res.ok, false, text);
    assert.equal(res.kind, 'shape', text);
    assert.equal(res.content, null);
    assert.deepEqual(res.warnings, []);
    assert.equal(res.errors.length, 1);
    assert.equal(res.errors[0].path, '');
    assert.match(res.errors[0].message, /This file does not look like a site backup/);
  }
  // any one of the five top-level keys is enough to get to the real validation
  for (const key of ['profile', 'hero', 'projects', 'services', 'about']) {
    const res = parseImport(JSON.stringify({ [key]: defaultContent()[key] }), schema);
    assert.notEqual(res.kind, 'shape', key);
  }
  const partial = parseImport(JSON.stringify({ profile: defaultContent().profile }), schema);
  assert.equal(partial.ok, true, 'an older, partial backup is still migrated');
  assert.equal(partial.content.projects.length, defaultContent().projects.length);
});

test('import refuses a backup saved by a newer version of the site', () => {
  const res = parseImport(JSON.stringify({ ...defaultContent(), v: 2 }), { migrate, validate: validateContent });
  assert.equal(res.ok, false);
  assert.equal(res.kind, 'schema');
  assert.deepEqual(res.errors.filter((e) => e.path === 'v').map((e) => e.message), ['This document was saved by a newer version of the site.']);
});

test('import rejects invalid json with the schema errors', () => {
  const schema = { migrate, validate: validateContent };
  const bad = parseImport('{"profile": ', schema);
  assert.equal(bad.ok, false);
  assert.equal(bad.kind, 'json');
  assert.match(bad.errors[0].message, /not valid JSON/);
  assert.equal(parseImport('', schema).kind, 'empty');
  assert.equal(parseImport('[1,2]', schema).kind, 'shape');
  assert.equal(parseImport('"x"', schema).kind, 'shape');
  assert.equal(parseImport(' '.repeat(2 * 1024 * 1024) + 'x', schema).kind, 'too_big');

  const doc = defaultContent();
  doc.profile.email = 'not-an-email';
  doc.projects[0].name.en = '';
  const res = parseImport(JSON.stringify(doc), schema);
  assert.equal(res.ok, false);
  assert.equal(res.kind, 'schema');
  assert.equal(res.content, null);
  const paths = res.errors.map((e) => e.path);
  assert.ok(paths.includes('profile.email'), paths.join());
  assert.ok(paths.includes('projects.0.name.en'), paths.join());
  assert.ok(res.errors.every((e) => typeof e.message === 'string' && e.message.length > 0));

  const good = parseImport('﻿' + JSON.stringify(defaultContent()), schema);
  assert.equal(good.ok, true);
  assert.equal(good.content.profile.name.en, defaultContent().profile.name.en);
  const wrapped = parseImport(JSON.stringify({ content: defaultContent(), etag: 'x' }), schema);
  assert.equal(wrapped.ok, true, 'an export wrapper is unwrapped');
  // the working copy accepts the validated frozen result
  const wc = createWorkingCopy(defaultContent(), { validate: validateContent });
  assert.equal(wc.validate().ok, true);
  wc.set('profile.email', 'nope');
  assert.equal(wc.validate().ok, false);
  assert.deepEqual(wc.issues('profile').errors.map((e) => e.path), ['profile.email']);
  assert.deepEqual(wc.issues('projects').errors, []);
});
