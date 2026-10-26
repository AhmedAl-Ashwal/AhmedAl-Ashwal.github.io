import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultContent, validateContent, THEME_IDS } from '../lib/schema.mjs';
import {
  contrastInfo,
  contrastLevel,
  effectiveColors,
  mergePopularity,
  orderEnabled,
  overrideCount,
  resetTheme,
  resetToken,
  setTokenOverride,
  themeSettingsProblems,
  toggleEnabled,
  tokenValue,
} from '../admin/js/lib/themes-model.js';

const themeUi = JSON.parse(readFileSync(new URL('../shared/theme-ui.json', import.meta.url), 'utf8'));
const errorsOf = (doc) => validateContent(doc, { themeUi }).errors.map((e) => `${e.path}: ${e.message}`);
const cinematic = () => themeUi.cinematic.tokens;

test('token override removed when equal to default', () => {
  const tokens = cinematic();
  const def = tokens.find((t) => t.var === '--c').default; // #2f5fd0
  let all = setTokenOverride({}, 'cinematic', '--c', '#FF0000', def);
  assert.deepEqual(all, { cinematic: { '--c': '#ff0000' } }, 'stored lower case');
  all = setTokenOverride(all, 'cinematic', '--bg', '#101010', tokens.find((t) => t.var === '--bg').default);
  assert.equal(overrideCount(all, 'cinematic'), 2);
  // typing the default colour back removes the key (an override must be a real change)
  all = setTokenOverride(all, 'cinematic', '--c', def.toUpperCase(), def);
  assert.deepEqual(all, { cinematic: { '--bg': '#101010' } });
  // shorthand hex is accepted and expanded
  assert.equal(setTokenOverride({}, 'cinematic', '--c', '#f00', def).cinematic['--c'], '#ff0000');
  // and the theme entry disappears with its last override
  all = setTokenOverride(all, 'cinematic', '--bg', '#05070D', tokens.find((t) => t.var === '--bg').default);
  assert.deepEqual(all, {});
  // not a colour: unchanged
  const keep = { cinematic: { '--c': '#ff0000' } };
  assert.equal(setTokenOverride(keep, 'cinematic', '--c', 'red', def), keep);

  // reset one token / one theme, without touching the others or the input
  const two = { cinematic: { '--c': '#ff0000', '--bg': '#101010' }, ledger: { '--cobalt': '#123456' } };
  const one = resetToken(two, 'cinematic', '--c');
  assert.deepEqual(one, { cinematic: { '--bg': '#101010' }, ledger: { '--cobalt': '#123456' } });
  assert.deepEqual(resetToken(one, 'cinematic', '--bg'), { ledger: { '--cobalt': '#123456' } });
  assert.deepEqual(resetTheme(two, 'cinematic'), { ledger: { '--cobalt': '#123456' } });
  assert.equal(two.cinematic['--c'], '#ff0000');
  assert.equal(resetTheme(two, 'neon'), two);

  // what the editor shows
  assert.equal(tokenValue({ '--c': '#ff0000' }, { var: '--c', default: '#2F5FD0' }), '#ff0000');
  assert.equal(tokenValue({}, { var: '--c', default: '#2F5FD0' }), '#2f5fd0');
  assert.equal(tokenValue({ '--c': 'nonsense' }, { var: '--c', default: '#2F5FD0' }), '#2f5fd0');

  // the result is accepted by the schema, and only for tokens the theme declares
  const doc = { ...defaultContent(), themeTokens: setTokenOverride({}, 'cinematic', '--c', '#ff0000', def) };
  assert.deepEqual(errorsOf(doc), []);
  assert.ok(errorsOf({ ...defaultContent(), themeTokens: { cinematic: { '--not-a-token': '#ff0000' } } }).length > 0);
});

test('contrast badge thresholds (4.5 text, 3 large/UI)', () => {
  assert.equal(contrastLevel(21), 'aaa');
  assert.equal(contrastLevel(7), 'aaa');
  assert.equal(contrastLevel(6.99), 'aa');
  assert.equal(contrastLevel(4.5), 'aa');
  assert.equal(contrastLevel(4.49), 'large');
  assert.equal(contrastLevel(3), 'large');
  assert.equal(contrastLevel(2.99), 'fail');
  assert.equal(contrastLevel(1), 'fail');
  assert.equal(contrastLevel(null), 'unknown');
  assert.equal(contrastLevel(Number.NaN), 'unknown');

  assert.deepEqual(contrastInfo('#000000', '#ffffff'), { ratio: 21, level: 'aaa' });
  assert.equal(contrastInfo('#777777', '#ffffff').level, 'large'); // 4.48
  assert.equal(contrastInfo('#767676', '#ffffff').level, 'aa'); // 4.54
  assert.equal(contrastInfo('#bbbbbb', '#ffffff').level, 'fail');
  assert.equal(contrastInfo('nope', '#ffffff').level, 'unknown');

  // the colours a token is compared with follow the token that IS the background
  const manifest = { bg: '#05070D', fg: '#F2F5FA' };
  const base = effectiveColors(manifest, cinematic(), {});
  assert.deepEqual([base.bg, base.fg, base.bgVar, base.fgVar], ['#05070d', '#f2f5fa', '--bg', '--fg']);
  const edited = effectiveColors(manifest, cinematic(), { '--bg': '#ffffff', '--fg': '#111111' });
  assert.deepEqual([edited.bg, edited.fg], ['#ffffff', '#111111']);
  const plain = effectiveColors({ bg: '#123456', fg: '#abcdef' }, [{ var: '--x', default: '#999999' }], {});
  assert.deepEqual([plain.bg, plain.fg, plain.bgVar], ['#123456', '#abcdef', null]);
});

test('enabled set must contain the default unless random', () => {
  const base = defaultContent().themes;
  assert.deepEqual(themeSettingsProblems(base), []);
  // turning the default off is reported at themes.default; the default is not changed for the owner
  const off = toggleEnabled(base, 'cinematic', false);
  assert.equal(off.default, 'cinematic');
  assert.equal(off.enabled.includes('cinematic'), false);
  assert.deepEqual(themeSettingsProblems(off), [{ path: 'themes.default', code: 'defaultNotEnabled', id: 'cinematic' }]);
  // random needs no particular theme
  assert.deepEqual(themeSettingsProblems({ ...off, default: 'random' }), []);
  // nothing enabled is always a problem, even for random
  const none = { default: 'random', enabled: [], switcher: true };
  assert.deepEqual(themeSettingsProblems(none), [{ path: 'themes.enabled', code: 'noneEnabled' }]);
  assert.ok(themeSettingsProblems({ default: 'ledger', enabled: [], switcher: true }).some((p) => p.code === 'noneEnabled'));
  assert.equal(themeSettingsProblems({ default: 'mystery', enabled: ['ledger'] })[0].code, 'unknownDefault');

  // the schema agrees with the helper on every one of these
  const schemaPaths = (themes) => validateContent({ ...defaultContent(), themes }).errors.map((e) => e.path).filter((p) => p.startsWith('themes')).sort();
  assert.deepEqual(schemaPaths(base), []);
  assert.deepEqual(schemaPaths(off), ['themes.default']);
  assert.deepEqual(schemaPaths({ ...off, default: 'random' }), []);
  assert.deepEqual(schemaPaths(none), ['themes.enabled']);

  // the enabled list keeps site order, ignores unknown ids and never repeats
  assert.deepEqual(orderEnabled(['aurora', 'ledger', 'ledger', 'x']), ['ledger', 'aurora']);
  const on = toggleEnabled({ default: 'ledger', enabled: ['ledger'], switcher: false }, 'bench', true);
  assert.deepEqual(on.enabled, ['ledger', 'bench']);
  assert.equal(on.switcher, false);
  assert.equal(toggleEnabled(on, 'unknown', true), on);
  assert.deepEqual(THEME_IDS.length, 9);
});

test('popularity numbers are merged per theme and tolerate missing data', () => {
  const m = mergePopularity([{ id: 'neon', visits: 30, avgDur: 90, events: 4 }, { id: 'ledger', visits: 10, avgDur: 20, events: 0 }, { id: 'bogus', visits: 99 }]);
  assert.equal(m.size, 9);
  assert.deepEqual(m.get('neon'), { visits: 30, avgDur: 90, events: 4, share: 0.75 });
  assert.equal(m.get('ledger').share, 0.25);
  assert.deepEqual(m.get('aurora'), { visits: 0, avgDur: 0, events: 0, share: 0 });
  assert.equal(m.has('bogus'), false);
  assert.equal(mergePopularity(undefined).get('neon').visits, 0);
  assert.equal(mergePopularity([{ id: 'neon', visits: -3 }]).get('neon').visits, 0);
});
