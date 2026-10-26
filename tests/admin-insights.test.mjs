import './helpers/test-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { areaPath, barWidths, countNoun, describeSeries, dayLabel, lineChartPath, nearestIndex, niceTicks, pointCoords, xTickIndexes } from '../admin/js/lib/insights-charts.js';
import {
  countryLabel, exportUrl, filenameFromDisposition, formatDuration, labelFor, leaderSentence, looksLikeEmail, looksLikePhone, mailtoHref,
  messageModel, pageInfo, pct, placeLabel, sortMessages, themeNameMap, themeRows, topN, visitEntryModel, visitMatches, visitorRowModel, whatsappHref,
} from '../admin/js/lib/insights-format.js';
import { S, createText, fill } from '../admin/js/lib/insights-strings.js';
import { createStore } from '../lib/store.mjs';
import { getStats, listVisitors, recentVisits, recordHit } from '../lib/analytics.mjs';

const ARABIC = /[؀-ۿ]/;
const noNaN = (s) => assert.ok(!/NaN|undefined|Infinity/.test(s), `path must not contain NaN: ${s}`);
const PATH_RE = /^M-?[\d.]+ -?[\d.]+( L-?[\d.]+ -?[\d.]+)*( Z)?$/;

/* ------------------------------------------------------------------ charts */

test('chart builders return valid paths for empty and single-point data', () => {
  assert.equal(lineChartPath([], 600, 200), '');
  assert.equal(areaPath([], 600, 200), '');
  assert.equal(lineChartPath(undefined, 600, 200), '');

  const one = lineChartPath([7], 600, 200);
  assert.match(one, PATH_RE);
  noNaN(one);
  assert.ok(one.startsWith('M300 0'), `a single point sits in the middle at the top: ${one}`);
  const oneArea = areaPath([7], 600, 200);
  assert.match(oneArea, PATH_RE);
  noNaN(oneArea);

  const many = lineChartPath([0, 5, 10, 5, 0], 400, 100);
  assert.equal(many, 'M0 100 L100 50 L200 0 L300 50 L400 100');
  const area = areaPath([0, 5, 10, 5, 0], 400, 100);
  assert.ok(area.startsWith('M0 100 L0 100') && area.endsWith('L400 100 Z'));
  assert.match(area, PATH_RE);

  // garbage never produces NaN
  for (const bad of [[NaN, 1, 2], [undefined, null, 'x'], [-5, 3], [Infinity, 2], ['4', '8']]) {
    noNaN(lineChartPath(bad, 300, 120));
    noNaN(areaPath(bad, 300, 120));
  }
  noNaN(lineChartPath([1, 2, 3], NaN, NaN));
  // all zero: a flat line on the baseline, and a shared max keeps two series on one scale
  assert.equal(lineChartPath([0, 0, 0], 200, 80), 'M0 80 L100 80 L200 80');
  assert.equal(lineChartPath([5, 5], 100, 100, 10), 'M0 50 L100 50');
});

test('pointCoords keeps every point inside the box and the largest value on the top edge', () => {
  const pts = pointCoords([3, 9, 0, 6], 300, 90);
  assert.deepEqual(pts.map((p) => p.x), [0, 100, 200, 300]);
  assert.equal(Math.min(...pts.map((p) => p.y)), 0);
  assert.equal(pts[2].y, 90);
  for (const p of pts) assert.ok(p.x >= 0 && p.x <= 300 && p.y >= 0 && p.y <= 90);
  assert.deepEqual(pointCoords([], 100, 100), []);
  assert.equal(pointCoords([4], 100, 100)[0].x, 50);
});

test('niceTicks gives whole, increasing ticks that cover the maximum', () => {
  assert.deepEqual(niceTicks(37), [0, 10, 20, 30, 40]);
  assert.deepEqual(niceTicks(3), [0, 1, 2, 3]);
  assert.deepEqual(niceTicks(1), [0, 1]);
  assert.deepEqual(niceTicks(10), [0, 5, 10]);
  for (const bad of [0, -4, NaN, undefined, null, Infinity, 'x']) assert.deepEqual(niceTicks(bad), [0, 1], `bad input ${bad}`);
  for (const max of [1, 2, 7, 13, 99, 100, 101, 480, 1234, 98765]) {
    const t = niceTicks(max);
    assert.equal(t[0], 0);
    assert.ok(t[t.length - 1] >= max, `ticks for ${max} reach it: ${t}`);
    assert.ok(t.length <= 8, `few ticks for ${max}: ${t}`);
    for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1] && Number.isInteger(t[i]));
  }
});

test('barWidths scales to the largest, keeps tiny values visible and handles empty and zero data', () => {
  assert.deepEqual(barWidths([]), []);
  assert.deepEqual(barWidths(undefined), []);
  assert.deepEqual(barWidths([{ n: 0 }, { n: 0 }]), [0, 0]);
  assert.deepEqual(barWidths([{ k: 'a', n: 50 }, { k: 'b', n: 25 }, { k: 'c', n: 0 }]), [100, 50, 0]);
  assert.deepEqual(barWidths([1000, 1]), [100, 2], 'a non-zero value never shrinks below 2 percent');
  assert.deepEqual(barWidths([{ n: NaN }, { n: 4 }, { n: -3 }]), [0, 100, 0]);
});

test('pointer and axis helpers stay in range', () => {
  assert.equal(nearestIndex(0, 7, 600), 0);
  assert.equal(nearestIndex(600, 7, 600), 6);
  assert.equal(nearestIndex(300, 7, 600), 3);
  assert.equal(nearestIndex(-50, 7, 600), 0);
  assert.equal(nearestIndex(9999, 7, 600), 6);
  assert.equal(nearestIndex(10, 1, 600), 0);
  assert.equal(nearestIndex(NaN, 5, 600), 0);
  assert.deepEqual(xTickIndexes(0), []);
  assert.deepEqual(xTickIndexes(1), [0]);
  assert.deepEqual(xTickIndexes(2, 6), [0, 1]);
  const idx = xTickIndexes(30, 6);
  assert.equal(idx[0], 0);
  assert.equal(idx[idx.length - 1], 29);
  assert.ok(idx.length <= 6);
});

test('describeSeries summarises the days in English and Arabic, with an honest empty text', () => {
  const days = [
    { day: '2026-10-20', visits: 4, uniques: 3 },
    { day: '2026-10-21', visits: 12, uniques: 9 },
    { day: '2026-10-22', visits: 6, uniques: 5 },
  ];
  const en = describeSeries(days, 'en');
  assert.match(en, /22 visits in total/);
  assert.match(en, /Peak 12 visits on Oct 21/);
  const ar = describeSeries(days, 'ar');
  assert.match(ar, ARABIC);
  assert.match(ar, /22/);
  assert.match(describeSeries([], 'en'), /No visits/);
  assert.match(describeSeries([{ day: '2026-10-20', visits: 0, uniques: 0 }], 'ar'), ARABIC);
  assert.equal(dayLabel('not a day'), 'not a day');
  assert.match(dayLabel('2026-10-21', 'ar'), ARABIC);
});

test('counts agree with their nouns in English and Arabic', () => {
  const en = ['visit', 'visits'];
  const ar = ['زيارة واحدة', 'زيارتان', 'زيارات', 'زيارة'];
  assert.equal(countNoun('en', 1, en, ar), '1 visit');
  assert.equal(countNoun('en', 0, en, ar), '0 visits');
  assert.equal(countNoun('en', 1200, en, ar), '1,200 visits');
  assert.deepEqual([1, 2, 3, 10, 11, 25, 102].map((n) => countNoun('ar', n, en, ar)), ['زيارة واحدة', 'زيارتان', '3 زيارات', '10 زيارات', '11 زيارة', '25 زيارة', '102 زيارة']);
  assert.equal(countNoun('en', NaN, en, ar), '0 visits');
  assert.match(describeSeries([{ day: '2026-10-20', visits: 1, uniques: 1 }], 'en'), /over 1 day: 1 visit in total\. Peak 1 visit on Oct 20\./);
  assert.match(leaderSentence([{ id: 'a', visits: 4, avgDur: 0, events: 4 }, { id: 'b', visits: 1, avgDur: 0, events: 0 }], 'en'), /and 1 event per visit\.$/);
  assert.match(leaderSentence([{ id: 'a', visits: 1 }, { id: 'b', visits: 1 }], 'en'), /tied with 1 visit each/);
});

/* ------------------------------------------------------------------ format helpers */

test('formatDuration reads naturally in English and Arabic', () => {
  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(45), '45s');
  assert.equal(formatDuration(80), '1m 20s');
  assert.equal(formatDuration(120), '2m');
  assert.equal(formatDuration(3725), '1h 2m');
  assert.equal(formatDuration(7200), '2h');
  assert.equal(formatDuration(-5), '0s');
  assert.equal(formatDuration(NaN), '0s');
  assert.equal(formatDuration('90'), '1m 30s');
  assert.equal(formatDuration(80, 'ar'), '1 د 20 ث');
  assert.equal(formatDuration(45, 'ar'), '45 ث');
  assert.equal(formatDuration(3725, 'ar'), '1 س 2 د');
});

test('topN keeps the largest and folds the rest into one Other row', () => {
  const items = [{ k: 'c', n: 1 }, { k: 'a', n: 9 }, { k: 'b', n: 4 }, { k: 'd', n: 2 }];
  assert.deepEqual(topN(items, 2, 'Other'), [{ k: 'a', n: 9 }, { k: 'b', n: 4 }, { k: 'Other', n: 3, other: true }]);
  assert.deepEqual(topN(items, 10, 'Other').map((i) => i.k), ['a', 'b', 'd', 'c'], 'nothing to fold: no Other row');
  assert.deepEqual(topN([], 3, 'Other'), []);
  assert.deepEqual(topN(undefined, 3, 'Other'), []);
  assert.deepEqual(topN([{ k: 'x', n: 0 }, null, { k: 'y', n: 2 }], 5), [{ k: 'y', n: 2 }], 'zero and invalid rows are dropped');
  assert.deepEqual(topN(items, 0, 'Rest'), [{ k: 'Rest', n: 16, other: true }]);
  assert.equal(items.length, 4, 'the input is not changed');
});

test('themeRows computes share and events per visit, most visits first', () => {
  const rows = themeRows([
    { id: 'neon', visits: 10, avgDur: 30, events: 5 },
    { id: 'ledger', visits: 30, avgDur: 61, events: 9 },
    { id: 'aurora', visits: 0, avgDur: 0, events: 0 },
  ]);
  assert.deepEqual(rows.map((r) => r.id), ['ledger', 'neon', 'aurora']);
  assert.equal(rows[0].share, 75);
  assert.equal(rows[0].eventsPerVisit, 0.3);
  assert.equal(rows[2].eventsPerVisit, 0);
  assert.deepEqual(themeRows(undefined), []);
  assert.deepEqual(themeRows([null, 5]), []);
});

test('leaderSentence is plain language, handles empty, single and tied themes, and speaks Arabic', () => {
  assert.equal(leaderSentence([], 'en'), '');
  assert.equal(leaderSentence([{ id: 'neon', visits: 0, avgDur: 0, events: 0 }], 'ar'), '');
  assert.equal(leaderSentence(undefined), '');

  assert.equal(leaderSentence([{ id: 'neon', visits: 1, avgDur: 0, events: 0 }], 'en'), 'neon has the only visit so far.');
  assert.equal(leaderSentence([{ id: 'neon', visits: 6, avgDur: 0, events: 0 }], 'en'), 'neon has all 6 visits so far.');

  const names = { cinematic: { en: 'Cobalt Cinema', ar: 'السينمائي الداكن' }, ledger: { en: 'Live Ledger', ar: 'دفتر الأستاذ الحي' } };
  const themes = [
    { id: 'ledger', name: names.ledger, visits: 15, avgDur: 40, events: 3 },
    { id: 'cinematic', name: names.cinematic, visits: 45, avgDur: 80, events: 27 },
  ];
  const en = leaderSentence(themes, 'en');
  assert.equal(en, 'Cobalt Cinema leads with 75% of visits (45 of 60), 1m 20s average time and 0.6 events per visit.');
  const ar = leaderSentence(themes, 'ar');
  assert.match(ar, ARABIC);
  assert.ok(ar.includes('السينمائي الداكن') && ar.includes('75%'));
  assert.ok(!ar.includes('Cobalt Cinema'), 'Arabic uses the Arabic theme name');

  const tied = leaderSentence([{ id: 'a', visits: 5, avgDur: 0, events: 0 }, { id: 'b', visits: 5, avgDur: 0, events: 0 }], 'en');
  assert.match(tied, /a and b are tied with 5 visits each \(50% of visits\)/);
  assert.match(leaderSentence([{ id: 'a', visits: 5 }, { id: 'b', visits: 5 }, { id: 'c', visits: 5 }], 'en'), /3 themes are tied for first/);

  // another theme clearly engages better (enough visits to count)
  const rival = leaderSentence(
    [
      { id: 'a', visits: 40, avgDur: 30, events: 4 },
      { id: 'b', visits: 10, avgDur: 90, events: 12 },
    ],
    'en',
  );
  assert.match(rival, /b turns more visitors into clicks \(1\.2 events per visit\)/);
  assert.match(rival, /b keeps visitors longer \(1m 30s on average\)/);
  // tiny samples are not compared
  assert.doesNotMatch(leaderSentence([{ id: 'a', visits: 40, avgDur: 30, events: 4 }, { id: 'b', visits: 2, avgDur: 300, events: 9 }], 'en'), /keeps visitors longer|more visitors into clicks/);
  assert.doesNotMatch(en + ar + tied + rival, /[–—]/, 'no en or em dashes');
});

test('looksLikePhone and looksLikeEmail accept real contacts and reject the rest', () => {
  for (const ok of ['+967 777 123 456', '00967777123456', '(777) 123-456', '0555 123 456', '٠٠٩٦٧٧٧٧١٢٣٤٥٦', '+1.202.555.0123']) assert.equal(looksLikePhone(ok), true, ok);
  for (const bad of ['ahmed@example.com', '12345', 'call me', '+', '', null, undefined, 'abc 1234567', '1234567890123456789', '+967 7x7 123 456']) assert.equal(looksLikePhone(bad), false, String(bad));
  for (const ok of ['a@b.co', 'first.last+tag@example.com', 'x@sub.domain.org']) assert.equal(looksLikeEmail(ok), true, ok);
  for (const bad of ['a@b', '@b.com', 'a b@c.com', 'a@b.c', 'a@b.com, c@d.com', '<a@b.com>', 'javascript:alert(1)', '', null, 'a@@b.com']) assert.equal(looksLikeEmail(bad), false, String(bad));
});

test('reply links are built only from validated contacts', () => {
  assert.equal(whatsappHref('+967 777 123 456'), 'https://wa.me/967777123456');
  assert.equal(whatsappHref('00967777123456'), 'https://wa.me/967777123456');
  assert.equal(whatsappHref('٠٠٩٦٧٧٧٧١٢٣٤٥٦'), 'https://wa.me/967777123456');
  assert.equal(whatsappHref('ahmed@example.com'), '');
  assert.equal(whatsappHref('javascript:alert(1)'), '');
  assert.equal(whatsappHref('+967 777 123 456', 'Hi there'), 'https://wa.me/967777123456?text=Hi%20there');
  assert.equal(mailtoHref('a@b.co'), 'mailto:a@b.co');
  assert.equal(mailtoHref('a@b.co', 'Re: your message'), 'mailto:a@b.co?subject=Re%3A%20your%20message');
  assert.equal(mailtoHref('+967 777 123 456'), '');
  assert.equal(mailtoHref('a@b.co?cc=evil@x.com'), '', 'no extra mailto parameters sneak in');
});

test('messageModel and sortMessages: unread first, newest first, safe on bad rows', () => {
  const raw = [
    { id: 'a', ts: 100, name: 'Old read', contact: 'x@y.co', message: 'hello there', read: true },
    { id: 'b', ts: 300, name: 'New read', contact: '', message: 'hi again', read: true },
    { id: 'c', ts: 200, name: 'Unread', contact: '+967 777 123 456', message: 'call me', read: false, estimate: 'Total 500', lang: 'ar', theme: 'neon' },
    { id: 'd', ts: 50, name: 'Older unread', contact: 'nope', message: 'x', read: false },
  ];
  const models = raw.map(messageModel);
  assert.deepEqual(sortMessages(models).map((m) => m.id), ['c', 'd', 'b', 'a']);
  assert.equal(models[2].kind, 'phone');
  assert.equal(models[2].waHref, 'https://wa.me/967777123456');
  assert.equal(models[2].estimate, 'Total 500');
  assert.equal(models[2].lang, 'ar');
  assert.equal(models[0].kind, 'email');
  assert.equal(models[0].mailHref, 'mailto:x@y.co');
  assert.equal(models[3].kind, 'other');
  assert.equal(models[3].waHref + models[3].mailHref, '');
  assert.equal(models[3].unread, true);
  assert.equal(raw.length, 4);
  for (const bad of [null, undefined, 5, 'x', [], {}]) {
    const m = messageModel(bad);
    assert.equal(m.unread, false);
    assert.equal(m.contact, '');
  }
  assert.deepEqual(sortMessages(undefined), []);
});

test('visitorRowModel flattens an API row and survives garbage', () => {
  const m = visitorRowModel({
    id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
    first: 1000,
    last: 5000,
    visits: 4,
    country: 'SA',
    region: '01',
    city: 'Riyadh',
    device: 'mobile',
    browser: 'Chrome',
    os: 'Android',
    lang: 'ar',
    theme: 'neon',
    themes: ['ledger', 'neon'],
    ref: 'google.com',
    utm: { source: 'newsletter', medium: '', campaign: '' },
    screen: { w: 390, h: 844 },
    path: '/',
    dur: 83,
    secs: ['ignored'],
    sections: ['hero', 'about'],
    events: { cta_whatsapp: 2, project_open: 5, theme_change: 0 },
  });
  assert.equal(m.short, 'a1b2c3d4');
  assert.deepEqual(m.themes, ['ledger', 'neon'], 'the current theme is not repeated');
  assert.deepEqual(m.events, [{ k: 'project_open', n: 5 }, { k: 'cta_whatsapp', n: 2 }]);
  assert.equal(m.eventCount, 7);
  assert.equal(m.screen, '390x844');
  assert.equal(m.refKind, 'host');
  assert.deepEqual(m.sections, ['hero', 'about']);
  assert.equal(m.dur, 83);

  const direct = visitorRowModel({ id: 'f'.repeat(32), utm: { source: 'ad' } });
  assert.equal(direct.refKind, 'utm');
  assert.equal(visitorRowModel({ id: 'f'.repeat(32) }).refKind, 'direct');
  for (const bad of [null, undefined, 3, 'x', [], { events: 'no', themes: 'no', screen: 'no', visits: 'many', first: NaN }]) {
    const g = visitorRowModel(bad);
    assert.equal(g.visits, 0);
    assert.deepEqual(g.events, []);
    assert.deepEqual(g.themes, []);
    assert.equal(g.screen, '');
    assert.equal(g.path, '/');
    assert.equal(g.first, 0);
  }
});

test('visit log entries and search work on the same fields', () => {
  const v = visitEntryModel({ t: 5000, vid: 'ab'.repeat(16), new: true, theme: 'neon', lang: 'en', path: '/x', ref: '', country: 'SA', city: 'Jeddah', device: 'desktop', browser: 'Firefox', os: 'Linux', screen: { w: 1280, h: 720 } });
  assert.equal(v.isNew, true);
  assert.equal(v.t, 5000);
  assert.equal(v.short, 'abababab');
  assert.equal(v.vid, 'ab'.repeat(16));
  assert.equal(visitMatches(v, 'jeddah'), true);
  assert.equal(visitMatches(v, 'SAUDI'), true, 'matches the English country name');
  assert.equal(visitMatches(v, 'firefox'), true);
  assert.equal(visitMatches(v, 'abab'), true);
  assert.equal(visitMatches(v, 'safari'), false);
  assert.equal(visitMatches(v, ''), true);
});

test('labels: countries, places, events, themes and unknown keys', () => {
  assert.equal(countryLabel('SA', 'en'), 'Saudi Arabia');
  assert.match(countryLabel('SA', 'ar'), ARABIC);
  assert.equal(countryLabel('Unknown', 'en'), 'Unknown');
  assert.equal(countryLabel('', 'ar'), 'غير معروف');
  assert.equal(countryLabel('zz9', 'en'), 'zz9');
  assert.equal(placeLabel('Riyadh, SA', 'en'), 'Riyadh, Saudi Arabia');
  assert.equal(placeLabel('Sanaa', 'en'), 'Sanaa');
  assert.equal(placeLabel('', 'en'), 'Unknown');
  assert.equal(labelFor('event', 'cta_whatsapp', 'en'), 'WhatsApp clicks');
  assert.match(labelFor('event', 'cta_whatsapp', 'ar'), ARABIC);
  assert.equal(labelFor('event', 'something_new', 'en'), 'something_new');
  assert.equal(labelFor('ref', 'direct', 'en'), 'Direct');
  assert.equal(labelFor('ref', 'news.example.com', 'en'), 'news.example.com');
  assert.equal(labelFor('device', 'mobile', 'en'), 'Phone');
  assert.equal(labelFor('section', 'log', 'en'), 'Timeline');
  assert.equal(labelFor('device', '__proto__', 'en'), '__proto__', 'prototype keys are just data');
  const names = themeNameMap([{ id: 'neon', en: 'Neon Night', ar: 'ليل النيون' }, { id: 5 }, null]);
  assert.equal(names.size, 1);
  assert.equal(labelFor('theme', 'neon', 'ar', names), 'ليل النيون');
  assert.equal(labelFor('theme', 'unknown', 'en', names), 'unknown');
  assert.equal(themeNameMap(undefined).size, 0);
  assert.equal(pct(1, 3), 33);
  assert.equal(pct(5, 0), 0);
});

test('pageInfo describes pages of any total', () => {
  assert.deepEqual(pageInfo(130, 50, 50), { from: 51, to: 100, page: 2, pages: 3, hasPrev: true, hasNext: true, prevOffset: 0, nextOffset: 100 });
  const last = pageInfo(130, 50, 100);
  assert.equal(last.to, 130);
  assert.equal(last.hasNext, false);
  const none = pageInfo(0, 25, 0);
  assert.equal(none.from, 0);
  assert.equal(none.pages, 1);
  assert.equal(none.hasNext, false);
  assert.equal(pageInfo(NaN, 0, -3).page, 1);
});

/* ------------------------------------------------------------------ exports */

test('csv download link is built without including the admin cookie', () => {
  const url = exportUrl('visitors', 'csv');
  assert.equal(url, '/api/admin/export?what=visitors&format=csv');
  assert.ok(url.startsWith('/') && !url.startsWith('//'), 'same-origin path, no host');
  assert.doesNotMatch(url, /cookie|aa_admin|token|secret|password|x-admin|session/i);
  const parsed = new URL(url, 'http://admin.test');
  assert.deepEqual([...parsed.searchParams.keys()].sort(), ['format', 'what']);
  assert.equal(parsed.username + parsed.password, '');
  assert.equal(exportUrl('messages', 'json'), '/api/admin/export?what=messages&format=json');
  assert.throws(() => exportUrl('visitors', 'xlsx'), RangeError);
  assert.throws(() => exportUrl('../etc/passwd', 'csv'), RangeError);
  assert.throws(() => exportUrl('content', 'csv'), RangeError);
  assert.throws(() => exportUrl('visitors&format=csv#', 'json'), RangeError);
});

test('filenameFromDisposition keeps safe file names only', () => {
  assert.equal(filenameFromDisposition('attachment; filename="visitors-2026-10-26.csv"', 'x.csv'), 'visitors-2026-10-26.csv');
  assert.equal(filenameFromDisposition('attachment; filename="../../evil.sh"', 'x.csv'), 'x.csv', 'path tricks fall back');
  assert.equal(filenameFromDisposition(null, 'fallback.json'), 'fallback.json');
  assert.equal(filenameFromDisposition('attachment', 'fallback.json'), 'fallback.json');
  assert.doesNotMatch(filenameFromDisposition('attachment; filename="a/b\\c.csv"', 'f'), /[\\/]/);
});

/* ------------------------------------------------------------------ strings */

test('every view string has English and Arabic text, matching placeholders and no dashes or emoji', () => {
  const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
  for (const [key, pair] of Object.entries(S)) {
    assert.ok(pair.en && pair.en.trim(), `${key} has English`);
    assert.ok(pair.ar && pair.ar.trim(), `${key} has Arabic`);
    assert.match(pair.ar, ARABIC, `${key} Arabic text contains Arabic letters`);
    assert.equal(holes(pair.en), holes(pair.ar), `${key} placeholders match`);
    assert.doesNotMatch(pair.en + pair.ar, /[–—]/, `${key} has no en or em dash`);
    assert.doesNotMatch(pair.en + pair.ar, /\p{Extended_Pictographic}/u, `${key} has no emoji`);
    assert.doesNotMatch(pair.ar, /\u0640/, `${key} has no tatweel (kashida) stretching`);
  }
  assert.equal(fill('{a} and {b}', { a: 1 }), '1 and {b}');
  const tx = createText({ t: (o) => o.ar });
  assert.equal(tx('v.new'), 'جديد');
  assert.equal(tx('no.such.key'), 'no.such.key');
  assert.match(tx('v.showing', { from: 1, to: 25, total: 130 }), /1.*25.*130/);
});

/* ------------------------------------------------------------------ the real analytics API shapes */

test('helpers accept the real stats, visitors and visit log shapes', async () => {
  const store = createStore({});
  const now = Date.UTC(2026, 9, 20, 10, 0, 0);
  const vid = (n) => n.toString(16).padStart(32, '0');
  const ctx = (over = {}) => ({ ipHash: 'x', geo: { country: 'SA', region: '01', city: 'Riyadh' }, ua: { device: 'mobile', browser: 'Chrome', os: 'Android', bot: false }, now, privacy: { mode: 'notice', retentionDays: 180 }, ...over });
  for (let i = 1; i <= 6; i++) {
    const theme = i <= 4 ? 'cinematic' : 'ledger';
    const v = vid(i);
    await recordHit(store, { type: 'visit', vid: v, sid: `s-${i}`, theme, lang: i % 2 ? 'en' : 'ar', path: '/', ref: i === 1 ? 'https://www.google.com/' : '' }, ctx({ geo: i === 6 ? {} : { country: 'SA', region: '01', city: 'Riyadh' } }));
    await recordHit(store, { type: 'ping', vid: v, sid: `s-${i}`, theme, dur: 20 + i * 10, sections: ['hero', 'about'] }, ctx({ now: now + 5000 }));
    if (i % 2) await recordHit(store, { type: 'event', vid: v, sid: `s-${i}`, theme, event: { name: 'cta_whatsapp' } }, ctx({ now: now + 6000 }));
  }
  const stats = await getStats(store, 'today', now + 10000);
  assert.equal(stats.totals.visits, 6);
  assert.ok(stats.countries.some((c) => c.k === 'Unknown'), 'a visit without a country is counted as Unknown');
  assert.ok(stats.referrers.some((r) => r.k === 'direct'));
  assert.ok(stats.cities.some((c) => c.k === 'Riyadh, SA'));
  assert.equal(placeLabel(stats.cities[0].k, 'en'), 'Riyadh, Saudi Arabia');
  assert.equal(labelFor('country', 'Unknown', 'en'), 'Unknown');

  const rows = themeRows(stats.themes);
  assert.equal(rows[0].id, 'cinematic');
  assert.equal(rows[0].share, 67);
  assert.match(leaderSentence(stats.themes, 'en'), /^cinematic leads with 67% of visits \(4 of 6\)/);
  assert.match(leaderSentence(stats.themes, 'ar'), ARABIC);
  assert.equal(barWidths(stats.countries)[0], 100);
  assert.equal(topN(stats.referrers, 1, 'Other').length, stats.referrers.length > 1 ? 2 : 1);
  noNaN(lineChartPath(stats.byDay.map((d) => d.visits), 600, 200));

  const { items, total } = await listVisitors(store, { limit: 25 });
  assert.equal(total, 6);
  const models = items.map(visitorRowModel);
  assert.ok(models.every((m) => m.short.length === 8 && m.visits === 1));
  assert.ok(models.some((m) => m.eventCount === 1 && m.events[0].k === 'cta_whatsapp'));
  assert.ok(models.every((m) => m.dur > 0 && m.sections.includes('hero')));

  const recent = (await recentVisits(store, 10)).map(visitEntryModel);
  assert.equal(recent.length, 6);
  assert.ok(recent.every((r) => r.vid.length === 32 && r.t === now));
  assert.equal(recent.filter((r) => r.isNew).length, 6);
});

/* ------------------------------------------------------------------ view modules */

test('the four views export a valid meta and are listed in the manifest', async () => {
  const manifest = (await import('../admin/js/views/manifest.js')).default;
  const expect = { analytics: 'insights', visitors: 'insights', messages: 'insights', privacy: 'system' };
  for (const [id, group] of Object.entries(expect)) {
    assert.ok(manifest.includes(id), `${id} is in the manifest`);
    const mod = await import(`../admin/js/views/${id}.js`);
    assert.equal(mod.meta.id, id);
    assert.equal(mod.meta.group, group);
    assert.ok(mod.meta.title.en && ARABIC.test(mod.meta.title.ar));
    assert.equal(typeof mod.mount, 'function');
  }
});
