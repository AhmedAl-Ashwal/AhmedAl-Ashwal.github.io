// Import this FIRST in any test that touches lib/store.mjs or the api handlers:
// it forces the memory store (never a real Redis) and sets known admin credentials.
for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'DEV_DATA_DIR', 'VERCEL']) delete process.env[k];
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret-0123456789abcdef';
process.env.ADMIN_PASSWORD = 'correct horse';

export const SECRET = process.env.SESSION_SECRET;
export const PASSWORD = process.env.ADMIN_PASSWORD;
/** Headers every state-changing admin call needs (mockReq defaults host to site.test). */
export const ADMIN_HEADERS = { 'x-admin': '1', origin: 'http://site.test' };
