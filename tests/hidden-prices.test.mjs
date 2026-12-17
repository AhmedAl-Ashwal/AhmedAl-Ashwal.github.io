import { ADMIN_HEADERS, SECRET } from './helpers/test-env.mjs';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { signSession } from '../lib/auth.mjs';
import { withoutHiddenPrices } from '../lib/content-store.mjs';
import { defaultContent } from '../lib/default-content.mjs';
import { store } from '../lib/store.mjs';
import content from '../api/content.mjs';
import page from '../api/page.mjs';
import adminContent from '../lib/handlers/admin-content.mjs';
import { renderContentJs } from '../scripts/build-content.mjs';
import { invoke } from './helpers/mock-http.mjs';

beforeEach(() => store.clear());

const cookies = () => ({ aa_admin: signSession(SECRET) });
const priceOf = (doc, id) => doc.services.find((s) => s.id === id).price;
const siteJson = (body) => JSON.parse(/window\.SITE=(.*?);window\.AA_THEME=/s.exec(body)[1]);

/** The default document with two services hidden ("on request") that keep their amounts. */
function withHidden() {
  const doc = defaultContent();
  doc.services.find((s) => s.id === 'website-basic').price = { mode: 'ask', min: 3000, max: 4000 };
  doc.services.find((s) => s.id === 'chatbot').price = { mode: 'ask', min: 2000, max: 2000 };
  return doc;
}

async function publishHidden() {
  const res = await invoke(adminContent, { method: 'PUT', url: '/api/admin/content', body: { content: withHidden() }, cookies: cookies(), headers: ADMIN_HEADERS });
  assert.equal(res.statusCode, 200, res.body);
}

test('a hidden price keeps its amounts in the store and the admin gets them back', async () => {
  await publishHidden();
  const res = await invoke(adminContent, { url: '/api/admin/content', cookies: cookies() });
  assert.deepEqual(priceOf(res.json().content, 'website-basic'), { mode: 'ask', min: 3000, max: 4000 });
  assert.deepEqual(priceOf(res.json().content, 'chatbot'), { mode: 'ask', min: 2000, max: 2000 });
});

test('GET /api/content never sends the amounts of a hidden price', async () => {
  await publishHidden();
  const doc = (await invoke(content, { url: '/api/content' })).json().content;
  assert.deepEqual(priceOf(doc, 'website-basic'), { mode: 'ask', min: 0, max: null });
  assert.deepEqual(priceOf(doc, 'chatbot'), { mode: 'ask', min: 0, max: null });
  assert.deepEqual(priceOf(doc, 'pages'), priceOf(defaultContent(), 'pages'), 'shown prices are untouched');
});

test('the page never embeds the amounts of a hidden price', async () => {
  await publishHidden();
  const res = await invoke(page, { url: '/' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(priceOf(siteJson(res.body), 'website-basic'), { mode: 'ask', min: 0, max: null });
});

test('withoutHiddenPrices blanks only hidden amounts and returns the same object when nothing is hidden', () => {
  const plain = defaultContent();
  assert.equal(withoutHiddenPrices(plain), plain);
  assert.equal(withoutHiddenPrices(null), null);
  const doc = withHidden();
  const out = withoutHiddenPrices(doc);
  assert.deepEqual(priceOf(out, 'website-basic'), { mode: 'ask', min: 0, max: null });
  assert.deepEqual(priceOf(doc, 'website-basic'), { mode: 'ask', min: 3000, max: 4000 }, 'the input is not changed');
  assert.equal(out.services.find((s) => s.id === 'pages'), doc.services.find((s) => s.id === 'pages'));
});

test('the baked public file leaves hidden amounts out', () => {
  const js = renderContentJs(withHidden());
  const doc = JSON.parse(js.slice(js.indexOf('=') + 1, js.lastIndexOf(';')));
  assert.deepEqual(priceOf(doc, 'chatbot'), { mode: 'ask', min: 0, max: null });
});
