import './helpers/test-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createStore } from '../lib/store.mjs';

const script = fileURLToPath(new URL('../scripts/smoke-store.mjs', import.meta.url));
const probe = createStore({});
const METHODS = Object.keys(probe).filter((k) => typeof probe[k] === 'function' && !['clear', 'dump'].includes(k));

test('npm run smoke:store prints the store kind and one PASS line per method, and exits 0', () => {
  const env = { ...process.env };
  for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'DEV_DATA_DIR']) delete env[k];
  const text = execFileSync(process.execPath, [script], { env, encoding: 'utf8' });
  const lines = text.trim().split(/\r?\n/);
  assert.match(lines[0], /memory/);
  assert.ok(lines.slice(1).every((l) => /^PASS /.test(l)), text);
  for (const m of METHODS) assert.ok(lines.some((l) => l === `PASS ${m}` || l.startsWith(`PASS ${m} `)), `PASS line for ${m}`);
  assert.ok(!/FAIL/.test(text));
});

test('smoke-store exits non-zero and prints FAIL when the store cannot be reached', () => {
  const env = { ...process.env, KV_REST_API_URL: 'http://127.0.0.1:1', KV_REST_API_TOKEN: 'x' };
  let status = 0;
  let stdout = '';
  try {
    execFileSync(process.execPath, [script], { env, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    status = err.status;
    stdout = String(err.stdout);
  }
  assert.notEqual(status, 0);
  assert.match(stdout, /upstash/);
  assert.match(stdout, /FAIL/);
  assert.ok(!stdout.includes('"x"') && !/Bearer/.test(stdout), 'the token is never printed');
});
