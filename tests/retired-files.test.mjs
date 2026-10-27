import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../lib/store.mjs';
import { getPublished, withoutRetiredFiles, etagOf, RETIRED_FILES } from '../lib/content-store.mjs';
import { defaultContent } from '../lib/default-content.mjs';

test('a published document that still names the withdrawn price guide has the link dropped on read', async () => {
  const store = createStore({});
  const content = defaultContent();
  content.profile.guidePdf = RETIRED_FILES[0];
  await store.set('content:published', { content, etag: etagOf(content), updatedAt: '2026-10-27T00:00:00.000Z' });
  const pub = await getPublished(store);
  assert.equal(pub.content.profile.guidePdf, '');
  assert.equal(pub.etag, etagOf(content), 'the stored etag is unchanged so the admin can still publish');
  assert.equal(content.profile.guidePdf, RETIRED_FILES[0], 'the stored object is not mutated');
});

test('other guide links, query strings on the retired file, and missing profiles are handled', () => {
  const c = defaultContent();
  c.profile.guidePdf = 'https://example.com/guide.pdf';
  assert.equal(withoutRetiredFiles(c).profile.guidePdf, 'https://example.com/guide.pdf');
  c.profile.guidePdf = RETIRED_FILES[0] + '?v=4';
  assert.equal(withoutRetiredFiles(c).profile.guidePdf, '');
  assert.deepEqual(withoutRetiredFiles({}), {});
  assert.equal(withoutRetiredFiles(null), null);
});
