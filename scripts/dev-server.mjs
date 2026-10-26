// Local dev server: static files from the project root and the api/ functions, on the in-memory store persisted to .dev-data/.
// URLs reach the functions through lib/routes.mjs (the same table the test compares with vercel.json), so
// /api/login runs api/auth.mjs?r=login and /api/admin/stats runs api/admin.mjs?r=stats, as on Vercel.
//   node scripts/dev-server.mjs            (PORT, default 8787; HOST, default 127.0.0.1)
//   DEV_RELOAD=1 node scripts/dev-server.mjs   re-imports the api entry files on every request
// Editing files under lib/ still needs a restart (they are imported once).
// Guards (exported for tests): only localhost Host headers (421 otherwise), no `~ : \ NUL` or dot segments in paths,
// real paths must stay inside the project root, and secrets-bearing folders are never served.
import { createReadStream, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveApi } from '../lib/routes.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

/** First path segments that are never served (compared lower case: Windows and macOS file systems ignore case). */
export const BLOCKED_PREFIXES = Object.freeze(['.dev-data', '.git', 'node_modules', '.claude', '.superpowers', 'docs/superpowers', 'tests', 'scripts', '.env*']);

/**
 * True when a project-relative path (segments or a `/` or `\` separated string) is inside a blocked prefix.
 * A prefix ending in `*` matches any segment that starts with it (`.env`, `.env.local`).
 */
export function isBlockedPath(rel) {
  const parts = (Array.isArray(rel) ? rel : String(rel).split(/[\\/]+/)).filter(Boolean).map((p) => p.toLowerCase());
  return BLOCKED_PREFIXES.some((prefix) => {
    const want = prefix.split('/');
    if (parts.length < want.length) return false;
    return want.every((w, i) => (w.endsWith('*') ? parts[i].startsWith(w.slice(0, -1)) : parts[i] === w));
  });
}

/** Only the loopback names are served: a page on another origin cannot reach the dev admin by DNS rebinding. */
export function isAllowedHost(host) {
  const m = typeof host === 'string' ? /^(?:localhost|127\.0\.0\.1|\[::1\])(?::(\d{1,5}))?$/i.exec(host) : null;
  return Boolean(m) && (m[1] === undefined || Number(m[1]) <= 65535);
}

/** Environment the handlers need, set before they are imported. */
function prepareEnv() {
  const dataDir = process.env.DEV_DATA_DIR ? resolve(process.env.DEV_DATA_DIR) : join(ROOT, '.dev-data');
  process.env.DEV_DATA_DIR = dataDir;
  mkdirSync(dataDir, { recursive: true });
  if (!process.env.SESSION_SECRET) {
    const file = join(dataDir, 'secret');
    let secret = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
    if (secret.length < 32) {
      secret = randomBytes(32).toString('hex');
      writeFileSync(file, secret, { mode: 0o600 });
    }
    process.env.SESSION_SECRET = secret;
  }
}

const sameInside = (rel) => rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);

/**
 * Map a URL pathname to a file under root, or null when it must not be served.
 * Rejected before touching the disk: undecodable input, `~` (Windows 8.3 short names such as DEV-DA~1),
 * `:` (NTFS streams such as index.html::$DATA), backslashes, NUL, dot segments and dotfiles, names ending
 * in `.` or a space (Windows ignores them), and the blocked prefixes. Then the real path (symlinks,
 * junctions, short names resolved) must still be inside root and outside the blocked prefixes.
 * A path that does not exist comes back lexically resolved, so the caller's stat answers 404.
 */
export function resolveStatic(root, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (/[\0\\~:]/.test(decoded)) return null;
  const parts = decoded.split('/').filter(Boolean);
  if (parts.some((p) => p === '..' || p.startsWith('.') || /[. ]$/.test(p))) return null;
  if (isBlockedPath(parts)) return null;
  const file = resolve(root, ...parts);
  if (!sameInside(relative(root, file))) return null;

  let real;
  try {
    real = realpathSync.native(file);
  } catch {
    return file;
  }
  let realRoot;
  try {
    realRoot = realpathSync.native(root);
  } catch {
    return null;
  }
  const rel = relative(realRoot, real);
  if (!sameInside(rel) || isBlockedPath(rel)) return null;
  return real;
}

function send(res, status, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
  res.end(body);
}

async function loadHandler(relFile) {
  const url = pathToFileURL(join(ROOT, relFile)).href + (process.env.DEV_RELOAD === '1' ? `?t=${Date.now()}` : '');
  return (await import(url)).default;
}

const NOT_FOUND_JSON = JSON.stringify({ error: 'not_found', message: 'No such endpoint' });

async function route(req, res) {
  if (!isAllowedHost(req.headers.host)) return send(res, 421, 'Misdirected request: use http://localhost or http://127.0.0.1');
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return send(res, 400, 'Bad request');
  }
  const pathname = url.pathname;
  if (/[\0\\]/.test(req.url)) return send(res, 404, 'Not found'); // new URL() would turn a raw backslash into a slash

  // Same mapping as vercel.json: the route's query (r=login, theme=ledger) is set on the request URL.
  const api = resolveApi(pathname === '' ? '/' : pathname);
  if (api) {
    for (const [k, v] of Object.entries(api.query)) url.searchParams.set(k, v);
    req.url = url.pathname + url.search;
    return (await loadHandler(api.entry))(req, res);
  }
  if (pathname.startsWith('/api/')) return send(res, 404, NOT_FOUND_JSON, 'application/json; charset=utf-8');

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain; charset=utf-8', { Allow: 'GET, HEAD' });
  let file = resolveStatic(ROOT, pathname);
  if (!file) return send(res, 404, 'Not found');
  let st;
  try {
    st = statSync(file);
  } catch {
    return send(res, 404, 'Not found');
  }
  if (st.isDirectory()) {
    if (!pathname.endsWith('/')) return send(res, 301, '', 'text/plain; charset=utf-8', { Location: pathname + '/' + url.search });
    file = resolveStatic(ROOT, pathname + 'index.html'); // checked again: index.html may itself be a link out of the root
    try {
      st = file && statSync(file);
    } catch {
      st = null;
    }
    if (!st) return send(res, 404, 'Not found');
  }
  res.writeHead(200, {
    'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': st.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

export function startDevServer({ port = Number(process.env.PORT) || 8787, host = process.env.HOST || '127.0.0.1', log = console.log } = {}) {
  prepareEnv();
  const server = createServer((req, res) => {
    route(req, res).catch((err) => {
      console.error('[dev]', req.method, req.url, err && err.stack ? err.stack : err);
      if (!res.headersSent) send(res, 500, JSON.stringify({ error: 'internal', message: 'Internal server error' }), 'application/json; charset=utf-8');
      else res.end();
    });
  });
  server.listen(port, host, () => {
    log(`Dev server: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/`);
    log(`Admin: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/admin/`);
    log(process.env.ADMIN_PASSWORD ? 'Admin password: from ADMIN_PASSWORD' : 'Admin password (dev): dev');
    log(`Data: ${process.env.DEV_DATA_DIR} (memory store, persisted)`);
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startDevServer();
