// HTTP helpers shared by every api/*.mjs handler (plain Node (req, res) functions).
import { createHash, randomBytes } from 'node:crypto';

/** Error that handle() turns into a JSON `{error, message}` response. */
export class HttpError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} code machine readable code, e.g. `rate_limited`
   * @param {string} [message] human readable message (never put secrets or stacks here)
   * @param {Record<string,string>} [headers] extra response headers, e.g. Retry-After
   */
  constructor(status, code, message, headers) {
    super(message || code);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    if (headers) this.headers = headers;
  }
}

function tooLarge(maxBytes) {
  return new HttpError(413, 'payload_too_large', `Request body is larger than ${maxBytes} bytes`, { Connection: 'close' });
}

/**
 * Parse a JSON request body. Works when Vercel already parsed `req.body` and when the
 * body has to be read from the stream. Empty body gives `{}`.
 * @param {import('node:http').IncomingMessage & {body?: unknown}} req
 * @param {{maxBytes?: number}} [opts] size cap, default 64 KB (413 on excess)
 * @returns {Promise<any>}
 */
export async function readJson(req, { maxBytes = 65536 } = {}) {
  const declared = Number(req.headers && req.headers['content-length']);
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge(maxBytes);

  let pre;
  try {
    pre = req.body; // Vercel exposes a lazy getter that throws on invalid JSON
  } catch {
    throw new HttpError(400, 'bad_json', 'Request body is not valid JSON');
  }

  let raw;
  if (pre !== undefined && pre !== null) {
    if (Buffer.isBuffer(pre)) raw = pre.toString('utf8');
    else if (typeof pre === 'string') raw = pre;
    else {
      if (Buffer.byteLength(JSON.stringify(pre)) > maxBytes) throw tooLarge(maxBytes);
      return pre;
    }
    if (Buffer.byteLength(raw) > maxBytes) throw tooLarge(maxBytes);
  } else {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      total += buf.length;
      if (total > maxBytes) throw tooLarge(maxBytes);
      chunks.push(buf);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }

  if (raw.trim() === '') return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'bad_json', 'Request body is not valid JSON');
  }
}

/** Query string of a request as URLSearchParams. */
export function queryOf(req) {
  try {
    return new URL(req.url || '/', 'http://localhost').searchParams;
  } catch {
    return new URLSearchParams();
  }
}

/** Throw 405 unless the request method is in `methods`. */
export function requireMethod(req, methods) {
  if (!methods.includes(req.method)) {
    throw new HttpError(405, 'method_not_allowed', `Use ${methods.join(' or ')}`, { Allow: methods.join(', ') });
  }
}

/** Send a JSON response (no-store by default). */
export function json(res, status, body, headers = {}) {
  const payload = JSON.stringify(body === undefined ? null : body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(payload);
}

/** Send an empty 204. */
export function noContent(res, headers = {}) {
  res.statusCode = 204;
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end();
}

/** Read one cookie value (URI-decoded) or null. */
export function getCookie(req, name) {
  const header = req.headers && req.headers.cookie;
  if (!header) return null;
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() !== name) continue;
    const v = part.slice(i + 1).trim();
    try {
      return decodeURIComponent(v);
    } catch {
      return v;
    }
  }
  return null;
}

/**
 * Append a Set-Cookie header (keeps cookies set earlier on the same response).
 * @param {import('node:http').ServerResponse} res
 * @param {string} name
 * @param {string} value
 * @param {{maxAge?: number, httpOnly?: boolean, sameSite?: 'Strict'|'Lax'|'None', secure?: boolean, path?: string}} [opts]
 */
export function setCookie(res, name, value, { maxAge, httpOnly = false, sameSite = 'Lax', secure = false, path = '/' } = {}) {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) throw new Error('invalid cookie name');
  let c = `${name}=${encodeURIComponent(value)}; Path=${path}`;
  if (typeof maxAge === 'number') c += `; Max-Age=${Math.floor(maxAge)}`;
  if (httpOnly) c += '; HttpOnly';
  if (sameSite) c += `; SameSite=${sameSite}`;
  if (secure) c += '; Secure';
  const prev = res.getHeader && res.getHeader('Set-Cookie');
  const list = prev ? (Array.isArray(prev) ? prev : [String(prev)]) : [];
  res.setHeader('Set-Cookie', [...list, c]);
}

/** True when the request reached us over https (Vercel sets x-forwarded-proto). */
export function isHttps(req) {
  const proto = String((req.headers && req.headers['x-forwarded-proto']) || '').split(',')[0].trim();
  return proto === 'https' || Boolean(req.socket && req.socket.encrypted);
}

const first = (v) => String(v || '').split(',')[0].trim();

/** Best effort client IP (only ever used to derive ipHash, never stored). */
export function clientIp(req) {
  const h = req.headers || {};
  const ip = first(h['x-vercel-forwarded-for']) || first(h['x-real-ip']) || first(h['x-forwarded-for']) || (req.socket && req.socket.remoteAddress) || '';
  return ip.replace(/^::ffff:/, '');
}

/** Random salt drawn once per process: production without SESSION_SECRET still gets an unguessable salt. */
const PROCESS_SALT = randomBytes(16).toString('hex');

/**
 * Salt for ipHash. Order: the configured secret (SESSION_SECRET); on Vercel or in production a random
 * per-process salt (hashes then differ between processes, which is safe: rate limits just reset);
 * in dev a fixed `dev` salt. Never empty.
 * @param {string|null|undefined} secret
 * @param {Record<string, string|undefined>} [env]
 */
export function ipSalt(secret, env = process.env) {
  if (secret) return String(secret);
  return env.VERCEL || env.NODE_ENV === 'production' ? PROCESS_SALT : 'dev';
}

const HEX16 = /^[0-9a-f]{1,4}$/;

/** The eight 16-bit groups of an IPv6 address, or null when it is not a well formed one. */
function ipv6Groups(s) {
  let text = s;
  const v4 = /(^|:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text); // embedded IPv4 tail: two groups
  if (v4) {
    const o = v4.slice(2).map(Number);
    if (o.some((n) => n > 255)) return null;
    text = text.slice(0, v4.index) + v4[1] + ((o[0] << 8) | o[1]).toString(16) + ':' + ((o[2] << 8) | o[3]).toString(16);
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const side = (h) => (h === '' ? [] : h.split(':'));
  const head = side(halves[0]);
  const tail = halves.length === 2 ? side(halves[1]) : [];
  const all = [...head, ...tail];
  if (!all.every((g) => HEX16.test(g))) return null;
  if (halves.length === 1) return head.length === 8 ? head.map((g) => parseInt(g, 16)) : null;
  if (head.length + tail.length > 7) return null; // `::` stands for at least one group
  return [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail].map((g) => parseInt(g, 16));
}

/**
 * The rate-limit identity of a client address. An IPv6 address maps to its /64 prefix (the unit a network
 * hands to one subscriber, so one client cannot spread itself over billions of addresses); IPv4, IPv4-mapped
 * IPv6 (`::ffff:a.b.c.d`) and anything that does not parse are returned unchanged.
 * @param {string} ip
 */
export function ipKey(ip) {
  const raw = String(ip || '');
  if (!raw.includes(':') || /^::ffff:/i.test(raw)) return raw;
  const text = raw.trim().replace(/^\[|\]$/g, '').replace(/%.*$/, '').toLowerCase();
  const groups = ipv6Groups(text);
  return groups ? groups.slice(0, 4).map((g) => g.toString(16).padStart(4, '0')).join(':') + '::/64' : raw;
}

/**
 * Salted SHA-256 of the client identity (ipKey: the address, or the /64 prefix of an IPv6 address), 16 hex
 * chars. Never returns the IP; `secret` falls back as in ipSalt.
 */
export function ipHash(ip, secret, env = process.env) {
  return createHash('sha256').update(`${ipSalt(secret, env)}|${ipKey(ip)}`).digest('hex').slice(0, 16);
}

function decodeHeader(v) {
  const s = first(v);
  if (!s) return '';
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Coarse geo from Vercel headers: `{country, region, city}` (empty strings when unknown). */
export function geo(req) {
  const h = req.headers || {};
  const country = decodeHeader(h['x-vercel-ip-country']).toUpperCase();
  return {
    country: /^[A-Z]{2}$/.test(country) ? country : '',
    region: decodeHeader(h['x-vercel-ip-country-region']).slice(0, 10),
    city: decodeHeader(h['x-vercel-ip-city']).slice(0, 60),
  };
}

const BOT_RE = new RegExp(
  [
    '\\b(?!cubot\\b)\\w*bot\\b', 'crawl', 'spider', 'slurp', 'facebookexternalhit', 'facebot', 'bingpreview',
    'mediapartners', 'lighthouse', 'pagespeed', 'headless', 'phantomjs', 'puppeteer', 'playwright', 'pingdom',
    'uptimerobot', 'statuscake', 'monitor', 'curl/', 'wget/', 'python-', 'httpclient', 'http_request', 'axios/',
    'node-fetch', 'undici', 'go-http-client', 'java/', 'okhttp', 'libwww', 'scrapy', 'postman', 'insomnia',
    'whatsapp', 'skypeuripreview', 'embedly', 'vkshare', 'outbrain', 'pinterest', 'flipboard', 'w3c_validator',
    'applebot', 'yandex', 'baidu', 'duckduck', 'sogou', 'semrush', 'ahrefs', 'mj12', 'petalbot',
  ].join('|'),
  'i',
);

/**
 * Small user-agent classifier.
 * @param {string} ua
 * @returns {{device: 'mobile'|'tablet'|'desktop', browser: string, os: string, bot: boolean}}
 */
export function parseUa(ua) {
  const s = String(ua || '');
  const bot = s === '' || BOT_RE.test(s);

  let os = 'Other';
  if (/Windows/i.test(s)) os = 'Windows';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(s)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS';
  else if (/CrOS/i.test(s)) os = 'ChromeOS';
  else if (/Linux|X11/i.test(s)) os = 'Linux';

  let device = 'desktop';
  if (/iPad|Tablet|PlayBook|Kindle|Silk\//i.test(s) || (/Android/i.test(s) && !/Mobile/i.test(s))) device = 'tablet';
  else if (/Mobi|iPhone|iPod|Windows Phone/i.test(s)) device = 'mobile';

  let browser = 'Other';
  if (/Edg(e|A|iOS)?\//.test(s)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(s)) browser = 'Opera';
  else if (/SamsungBrowser/.test(s)) browser = 'Samsung Internet';
  else if (/FxiOS|Firefox\//.test(s)) browser = 'Firefox';
  else if (/CriOS|Chrome\//.test(s)) browser = 'Chrome';
  else if (/AppleWebKit/.test(s) && /Version\//.test(s)) browser = 'Safari';

  return { device, browser, os, bot };
}

/** True when the Origin (or Sec-Fetch-Site) says the request came from this site. */
export function sameOrigin(req) {
  const h = req.headers || {};
  if (h.origin) {
    try {
      return new URL(h.origin).host === h.host;
    } catch {
      return false;
    }
  }
  return h['sec-fetch-site'] === 'same-origin';
}

/**
 * Wrap a handler: HttpError -> JSON `{error, message}` with its status, anything else ->
 * 500 `{error:'internal'}`. Stacks go to the server log only, never into the response.
 * @param {(req: any, res: any) => Promise<void>|void} fn
 */
export function handle(fn) {
  return async function handler(req, res) {
    try {
      await fn(req, res);
    } catch (err) {
      const known = err instanceof HttpError;
      if (!known) console.error('[api]', req && req.method, req && req.url, err && err.stack ? err.stack : err);
      if (res.headersSent || res.writableEnded) {
        try {
          res.end();
        } catch {
          /* response already gone */
        }
        return;
      }
      json(
        res,
        known ? err.status : 500,
        { error: known ? err.code : 'internal', message: known ? err.message : 'Internal server error' },
        known ? err.headers : undefined,
      );
    }
  };
}
