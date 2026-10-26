// First-deploy smoke test for the key/value store (lib/store.mjs): runs EVERY method the app uses against
// throw-away keys `smoke:<random>:*` (the checks live in lib/diagnostics.mjs, the same ones the admin "System
// check" runs), deletes what it created and prints one line per method (`PASS <method>` / `FAIL <method>: <why>`)
// after a `store: memory|upstash` line. Exit code 0 only when everything passed.
//
//   npm run smoke:store                                     memory store (what the tests use)
//   KV_REST_API_URL=... KV_REST_API_TOKEN=... npm run smoke:store     the real Upstash database
//
// Run it once with the Upstash env vars before the first deploy, or press "Run check" in the admin overview after it.
import { randomBytes } from 'node:crypto';
import { runDiagnostics, safeMessage } from '../lib/diagnostics.mjs';
import { createStore } from '../lib/store.mjs';

const store = createStore(process.env);
console.log(`store: ${store.kind}`);
let checks;
try {
  ({ checks } = await runDiagnostics(store, { prefix: `smoke:${randomBytes(6).toString('hex')}:` }));
} catch (err) {
  checks = [{ name: 'smoke', ok: false, error: safeMessage(err) }];
}
for (const c of checks) console.log(c.ok ? `PASS ${c.name}` : `FAIL ${c.name}: ${c.error}`);
const failed = checks.filter((c) => !c.ok).length;
if (failed) console.error(`smoke:store FAILED: ${failed} of ${checks.length} checks`);
process.exitCode = failed ? 1 : 0;
