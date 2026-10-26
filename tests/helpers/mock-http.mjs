// Mock Node req/res for handler tests (no sockets). Shared by the API test files.
import { Readable } from 'node:stream';

/**
 * Build a request. A `body` that is not a string/Buffer is sent as JSON. By default the body
 * is readable from the stream; pass `preparsed: true` to mimic Vercel, which sets `req.body`.
 * @param {{method?: string, url?: string, headers?: Record<string,string>, body?: unknown, cookies?: Record<string,string>, preparsed?: boolean, ip?: string}} [opts]
 */
export function mockReq({ method = 'GET', url = '/', headers = {}, body, cookies, preparsed = false, ip = '203.0.113.7' } = {}) {
  const h = {};
  for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = String(v);
  if (!h.host) h.host = 'site.test';
  if (cookies) {
    const c = Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
    h.cookie = [h.cookie, ...c].filter(Boolean).join('; ');
  }
  let raw;
  if (body !== undefined) {
    if (typeof body === 'string' || Buffer.isBuffer(body)) raw = Buffer.from(body);
    else {
      raw = Buffer.from(JSON.stringify(body));
      if (!h['content-type']) h['content-type'] = 'application/json';
    }
    h['content-length'] = String(raw.length);
  }
  const req = Readable.from(raw !== undefined && !preparsed ? [raw] : []);
  Object.assign(req, { method, url, headers: h, socket: { remoteAddress: ip } });
  if (preparsed && body !== undefined) req.body = body;
  return req;
}

/** Build a response that records status, headers (lower-case keys) and body. */
export function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: '',
    ended: false,
    get headersSent() {
      return this.ended;
    },
    get writableEnded() {
      return this.ended;
    },
    setHeader(k, v) {
      this.headers[String(k).toLowerCase()] = v;
      return this;
    },
    getHeader(k) {
      return this.headers[String(k).toLowerCase()];
    },
    removeHeader(k) {
      delete this.headers[String(k).toLowerCase()];
    },
    hasHeader(k) {
      return String(k).toLowerCase() in this.headers;
    },
    writeHead(status, hdrs = {}) {
      this.statusCode = status;
      for (const [k, v] of Object.entries(hdrs)) this.setHeader(k, v);
      return this;
    },
    write(chunk) {
      this.body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      return true;
    },
    end(chunk) {
      if (chunk !== undefined && chunk !== null) this.write(chunk);
      this.ended = true;
    },
    json() {
      return JSON.parse(this.body);
    },
  };
  return res;
}

/** Run a handler against a fresh mock req/res and return the res. */
export async function invoke(handler, reqOpts) {
  const res = mockRes();
  await handler(mockReq(reqOpts), res);
  return res;
}

/** The `name=value` pairs of every Set-Cookie header on a response. */
export function setCookies(res) {
  const v = res.getHeader('set-cookie');
  return v ? (Array.isArray(v) ? v : [v]) : [];
}
