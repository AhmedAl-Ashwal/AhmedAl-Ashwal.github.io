import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SLUG_RE, addDomain, addSkill, addToStack, cleanStack, clearThemeText, countThemeOverrides, duplicateProject, hidesEstimator, moveDomainSkills,
  movePairRow, newProject, normalizeSearch, pairRows, projectMatches, removeDomain, removePairRow, removeSkill, reorderSections, sectionRows,
  searchSnippet, seoHint, setSectionVisible, setThemeText, sharedTextEntries, slugify, themeTextRows, toggleStack, truncateText, uniqueId,
  readEntry, resetEntry, writeEntry, filterEntries, unknownStackIds, addPairRow,
} from '../admin/js/lib/content-ops.js';
import { SECTION_IDS, defaultContent, validateContent } from '../lib/schema.mjs';

const doc = () => defaultContent();

test('slugify makes unique ids', () => {
  assert.equal(slugify('Machine Learning'), 'machine-learning');
  assert.equal(slugify('  C++ & C# '), 'c-plus-plus-and-c-sharp');
  assert.equal(slugify('Node.js'), 'nodejs');
  assert.equal(slugify('Café au lait'), 'cafe-au-lait');
  assert.equal(slugify('لارافيل'), '', 'Arabic-only text has no Latin slug');
  assert.equal(uniqueId('لارافيل', [], { fallback: 'skill' }), 'skill');
  assert.equal(uniqueId('Laravel', ['laravel']), 'laravel-2');
  assert.equal(uniqueId('Laravel', ['laravel', 'laravel-2']), 'laravel-3');
  const long = 'a'.repeat(60);
  const taken = [slugify(long)];
  const next = uniqueId(long, taken);
  assert.ok(next.length <= 40 && SLUG_RE.test(next) && !taken.includes(next));
  // ids generated while adding to a real document never collide and always pass the schema
  let d = doc();
  const before = d.skills.length;
  for (let i = 0; i < 3; i++) d = addSkill(d, { en: 'Laravel', ar: '', domain: d.domains[0].id }).doc;
  const ids = d.skills.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, before + 3);
  assert.ok(ids.every((id) => SLUG_RE.test(id)));
  assert.equal(d.skills.at(-1).name.ar, 'Laravel', 'an empty Arabic name falls back to the English one');
  const res = addDomain(d, { en: 'Data science', ar: 'علم البيانات' });
  assert.equal(res.id, 'data-science');
});

test('removing a skill removes it from every project stack', () => {
  const d = doc();
  const used = d.projects.filter((p) => p.stack.length > 0 && d.projects.filter((q) => q.stack.includes(p.stack[0])).length > 1)[0];
  const skillId = used ? used.stack[0] : d.projects[0].stack[0];
  const holders = d.projects.filter((p) => p.stack.includes(skillId)).map((p) => p.id);
  assert.ok(holders.length >= 1);
  const { doc: next, usedBy } = removeSkill(d, skillId);
  assert.deepEqual(usedBy, holders);
  assert.ok(!next.skills.some((s) => s.id === skillId));
  assert.ok(next.projects.every((p) => !p.stack.includes(skillId)));
  assert.equal(next.projects.length, d.projects.length);
  // the other stack entries are untouched and the whole document still validates
  const holder = d.projects.find((p) => p.id === holders[0]);
  assert.deepEqual(next.projects.find((p) => p.id === holders[0]).stack, holder.stack.filter((x) => x !== skillId));
  assert.equal(validateContent(next).errors.length, 0);
  assert.ok(d.projects.some((p) => p.stack.includes(skillId)), 'the input document is not mutated');
});

test("moving a domain's skills reassigns them", () => {
  const d = doc();
  const [from, to] = [d.domains[0].id, d.domains[1].id];
  const count = d.skills.filter((s) => s.domain === from).length;
  const toCount = d.skills.filter((s) => s.domain === to).length;
  assert.ok(count > 0);
  const r = moveDomainSkills(d, from, to);
  assert.equal(r.ok, true);
  assert.equal(r.moved, count);
  assert.equal(r.doc.skills.filter((s) => s.domain === from).length, 0);
  assert.equal(r.doc.skills.filter((s) => s.domain === to).length, count + toCount);
  assert.equal(r.doc.skills.length, d.skills.length);
  // unknown or identical targets change nothing
  assert.equal(moveDomainSkills(d, from, 'nope').ok, false);
  assert.equal(moveDomainSkills(d, from, from).ok, false);
  // after the move the emptied domain can be deleted and the document still validates
  const del = removeDomain(r.doc, from);
  assert.equal(del.ok, true);
  assert.equal(validateContent(del.doc).errors.length, 0);
});

test('deleting a domain with skills is refused', () => {
  const d = doc();
  const id = d.domains[0].id;
  const r = removeDomain(d, id);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'has-skills');
  assert.ok(r.skills.length > 0);
  assert.equal(r.doc, d, 'nothing changed');
  assert.equal(removeDomain(d, 'unknown-domain').ok, false);
  // an empty domain goes
  const added = addDomain(d, { en: 'Empty', ar: 'فارغ' });
  const gone = removeDomain(added.doc, added.id);
  assert.equal(gone.ok, true);
  assert.equal(gone.doc.domains.length, d.domains.length);
});

test('project stack picker rejects unknown skill ids', () => {
  const d = doc();
  const skills = d.skills;
  const real = skills[0].id;
  const r = addToStack(skills, [], 'not-a-skill');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'unknown');
  assert.deepEqual(r.stack, []);
  assert.deepEqual(addToStack(skills, [], real), { ok: true, stack: [real] });
  assert.equal(addToStack(skills, [real], real).reason, 'duplicate');
  assert.equal(toggleStack(skills, [], 'ghost').ok, false);
  assert.deepEqual(toggleStack(skills, [real], real).stack, [], 'a picked skill can be dropped again');
  assert.equal(toggleStack(skills, ['ghost'], 'ghost').ok, true, 'a stale id can always be removed');
  assert.deepEqual(cleanStack(skills, [real, 'ghost', real]), { stack: [real], dropped: ['ghost', real] });
  assert.deepEqual(unknownStackIds(skills, [real, 'ghost']), ['ghost']);
  // the schema agrees: a stack with an unknown id is an error at that index
  const bad = structuredClone(d);
  bad.projects[0].stack = [real, 'ghost'];
  const errs = validateContent(bad).errors.filter((e) => e.path === 'projects.0.stack.1');
  assert.equal(errs.length, 1);
});

test('new and duplicated projects are schema-valid with unique ids', () => {
  const d = doc();
  const fresh = newProject(d.projects, { year: 2026 });
  assert.ok(SLUG_RE.test(fresh.id));
  assert.equal(fresh.visible, false);
  const withNew = { ...d, projects: [...d.projects, fresh] };
  assert.equal(validateContent(withNew).errors.length, 0);
  const second = newProject(withNew.projects);
  assert.notEqual(second.id, fresh.id);
  const dup = duplicateProject(d.projects, 0);
  assert.equal(dup.projects.length, d.projects.length + 1);
  assert.equal(dup.projects[1].id, dup.id);
  assert.notEqual(dup.id, d.projects[0].id);
  assert.equal(dup.projects[1].visible, false);
  assert.equal(validateContent({ ...d, projects: dup.projects }).errors.length, 0);
  // search folds Arabic spelling and finds either language
  assert.equal(normalizeSearch('أحمد'), normalizeSearch('احمد'));
  assert.equal(projectMatches(d.projects[0], 'erp'), true);
  assert.equal(projectMatches(d.projects[0], 'منظومة'), true);
  assert.equal(projectMatches(d.projects[0], 'zzzz'), false);
  assert.equal(projectMatches(d.projects[0], ''), true);
});

test('themeText override removal when both languages are empty', () => {
  let tt = {};
  tt = setThemeText(tt, 'ledger', 'role', 'en', 'Engineer');
  assert.deepEqual(tt, { ledger: { role: { en: 'Engineer', ar: '' } } });
  tt = setThemeText(tt, 'ledger', 'role', 'ar', 'مهندس');
  tt = setThemeText(tt, 'ledger', 'menu', 'en', 'Menu');
  assert.equal(countThemeOverrides(tt, 'ledger'), 2);
  tt = setThemeText(tt, 'ledger', 'role', 'en', '');
  assert.deepEqual(tt.ledger.role, { en: '', ar: 'مهندس' }, 'one language left: the override stays');
  tt = setThemeText(tt, 'ledger', 'role', 'ar', '   ');
  assert.ok(!('role' in tt.ledger), 'both empty: the key is removed');
  assert.equal(countThemeOverrides(tt, 'ledger'), 1);
  tt = clearThemeText(tt, 'ledger', 'menu');
  assert.deepEqual(tt, {}, 'the theme entry goes when it has no overrides left');
  // other themes are left alone and the input is not mutated
  const base = { neon: { x: { en: 'a', ar: 'b' } } };
  const next = setThemeText(base, 'ledger', 'k', 'en', 'v');
  assert.deepEqual(base, { neon: { x: { en: 'a', ar: 'b' } } });
  assert.deepEqual(next.neon, base.neon);
  // rows show the theme default and the override, and filter by key or text
  const entry = { ui: { skip: { en: 'Skip to content', ar: 'تخط' }, menu: { en: 'Menu', ar: 'القائمة' } } };
  const rows = themeTextRows(entry, { menu: { en: 'Nav', ar: '' } });
  assert.equal(rows.length, 2);
  assert.equal(rows.find((r) => r.key === 'menu').overridden, true);
  assert.equal(rows.find((r) => r.key === 'skip').overridden, false);
  assert.deepEqual(themeTextRows(entry, {}, 'skip').map((r) => r.key), ['skip']);
  // the schema accepts what the helper produces
  const d = doc();
  d.themeText = setThemeText({}, 'ledger', 'skip', 'en', 'Jump');
  assert.equal(validateContent(d).errors.length, 0);
});

test('section reorder keeps ids unique and hero/footer fixed', () => {
  const sections = SECTION_IDS.map((id) => ({ id, visible: true }));
  const check = (list) => {
    const rows = sectionRows(list);
    assert.equal(rows.length, SECTION_IDS.length + 2);
    assert.equal(rows[0].id, 'hero');
    assert.equal(rows.at(-1).id, 'footer');
    assert.ok(rows[0].fixed && rows.at(-1).fixed);
    assert.deepEqual([...rows.slice(1, -1).map((r) => r.id)].sort(), [...SECTION_IDS].sort());
    assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  };
  check(sections);
  check(reorderSections(sections, 0, 3));
  check(reorderSections(sections, 5, 0));
  check(reorderSections(sections, -4, 99), 'out-of-range moves are clamped');
  assert.deepEqual(reorderSections(sections, 0, 2).map((s) => s.id), ['skills', 'projects', 'about', 'log', 'services', 'contact']);
  // damaged input is repaired: duplicates dropped, unknown ids ignored, missing ones appended
  check([{ id: 'contact', visible: false }, { id: 'contact', visible: true }, { id: 'hero', visible: true }, { id: 'about' }]);
  const hidden = setSectionVisible(sections, 'services', false);
  assert.equal(hidden.find((s) => s.id === 'services').visible, false);
  assert.equal(hidesEstimator(hidden), true);
  assert.equal(hidesEstimator(sections), false);
  const d = doc();
  d.sections = reorderSections(sections, 1, 4);
  assert.equal(validateContent(d).errors.length, 0);
});

test('seo length hints', () => {
  assert.equal(seoHint('title', '').state, 'empty');
  assert.equal(seoHint('title', 'Short').state, 'short');
  assert.equal(seoHint('title', 'A'.repeat(45)).state, 'good');
  assert.equal(seoHint('title', 'A'.repeat(60)).state, 'good');
  const long = seoHint('title', 'A'.repeat(72));
  assert.equal(long.state, 'long');
  assert.equal(long.over, 12);
  assert.equal(long.max, 60);
  assert.equal(seoHint('description', 'B'.repeat(160)).state, 'good');
  assert.equal(seoHint('description', 'B'.repeat(161)).state, 'long');
  assert.equal(seoHint('description', 'B'.repeat(40)).state, 'short');
  assert.equal(seoHint('description', 'x').max, 160);
  // counted in characters, not UTF-16 units (Arabic and emoji-free text, but also astral characters)
  assert.equal(seoHint('title', '\u{1D400}'.repeat(60)).state, 'good');
  assert.equal(truncateText('abcdef', 4), 'abc…');
  assert.equal(truncateText('abc', 4), 'abc');
  const snip = searchSnippet({ title: { en: 'T'.repeat(90), ar: '' }, description: { en: 'D'.repeat(200), ar: '' } }, 'https://ahmed-alashwal.vercel.app/', 'en');
  assert.equal(snip.titleCut, true);
  assert.equal(snip.descriptionCut, true);
  assert.equal(snip.crumbs, 'ahmed-alashwal.vercel.app');
  assert.ok([...snip.description].length <= 160);
});

test('shared text entries read, write and reset through the right path', () => {
  const d = doc();
  const defaults = defaultContent();
  const entries = sharedTextEntries(d, defaults);
  const nav = entries.find((e) => e.id === 'nav.about');
  const ui = entries.find((e) => e.id === 'ui.cmd.action');
  assert.ok(nav && ui);
  assert.equal(entries.filter((e) => e.group === 'nav').length, SECTION_IDS.length);
  assert.equal(ui.group, 'ui:cmd');
  // nav entries are addressed by dotted path; ui keys contain dots, so they are written through the whole dictionary
  assert.deepEqual(writeEntry(d, nav, 'ar', 'X'), { path: 'nav.about.ar', value: 'X' });
  const w = writeEntry(d, ui, 'en', 'Hello');
  assert.equal(w.path, 'ui');
  assert.equal(w.value['cmd.action'].en, 'Hello');
  assert.equal(w.value['cmd.action'].ar, d.ui['cmd.action'].ar);
  assert.equal(Object.keys(w.value).length, Object.keys(d.ui).length);
  const changed = { ...d, ui: w.value };
  assert.equal(readEntry(changed, ui).en, 'Hello');
  assert.deepEqual(resetEntry(changed, ui).value['cmd.action'], defaults.ui['cmd.action']);
  assert.ok(filterEntries(d, entries, 'cmd.action').some((e) => e.id === 'ui.cmd.action'));
  assert.ok(filterEntries(d, entries, 'nomatchzzz').length === 0);
});

test('bilingual line lists keep both languages in step', () => {
  const pl = { en: ['a', 'b', 'c'], ar: ['أ', 'ب'] };
  assert.equal(pairRows(pl).length, 3);
  assert.deepEqual(pairRows(pl)[2], { en: 'c', ar: '' });
  const added = addPairRow(pl);
  assert.equal(added.en.length, 4);
  assert.equal(added.ar.length, 4);
  assert.deepEqual(removePairRow(pl, 0), { en: ['b', 'c'], ar: ['ب', ''] });
  assert.deepEqual(movePairRow(pl, 0, 2), { en: ['b', 'c', 'a'], ar: ['ب', '', 'أ'] });
});

// ---- strings: every key a content view asks for exists in both languages
import { readFileSync } from 'node:fs';
import { FIELD, STR } from '../admin/js/lib/content-strings.js';

const VIEW_IDS = ['profile', 'about', 'hero', 'skills', 'projects', 'timeline', 'texts', 'sections', 'seo'];
const viewSource = (id) => readFileSync(new URL(`../admin/js/views/${id}.js`, import.meta.url), 'utf8');

test('every string key used by the content views exists in English and Arabic', () => {
  const sources = [...VIEW_IDS.map(viewSource), readFileSync(new URL('../admin/js/lib/content-ui.js', import.meta.url), 'utf8')];
  const used = new Set();
  for (const src of sources) for (const m of src.matchAll(/\bT\(\s*'([A-Za-z0-9_.]+)'/g)) used.add(m[1]);
  assert.ok(used.size > 150, `found ${used.size} keys`);
  const missing = [...used].filter((k) => !STR[k]);
  assert.deepEqual(missing, []);
  // keys built at run time
  for (const k of ['p1', 'p2']) assert.ok(STR[`about.${k}`] && STR[`about.${k}Desc`]);
  for (const id of [...SECTION_IDS, 'hero', 'footer']) assert.ok(STR[`sec.name.${id}`], id);
  for (const g of ['nav', 'titles', 'contact']) assert.ok(STR[`tx.g.${g}`], g);
  for (const st of ['empty', 'short', 'good', 'long']) assert.ok(STR[`seo.${st}`], st);
  for (const base of ['issues', 'hints']) for (const f of ['one', 'two', 'n']) assert.ok(STR[`${base}.${f}`], `${base}.${f}`);
  // the ui prefixes of the default document have a group name (others fall back to the prefix itself)
  const prefixes = new Set(Object.keys(defaultContent().ui).map((k) => (k.includes('.') ? k.slice(0, k.indexOf('.')) : 'general')));
  for (const p of prefixes) assert.ok(STR[`tx.ui.${p}`], `tx.ui.${p}`);
});

test('content view strings are complete, keep their placeholders and use no dashes', () => {
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const [key, v] of Object.entries(STR)) {
    assert.ok(v.en.trim() && v.ar.trim(), `${key} has both languages`);
    assert.equal(vars(v.en), vars(v.ar), `${key} placeholders match`);
    assert.ok(!/[–—]/.test(v.en + v.ar), `${key} has no en or em dash`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(v.en + v.ar), `${key} has no emoji`);
  }
  for (const [key, v] of Object.entries(FIELD)) assert.ok(v.en && v.ar, `field ${key}`);
  for (const id of VIEW_IDS) assert.ok(!/[–—]/.test(viewSource(id)), `${id}.js has no en or em dash`);
});
