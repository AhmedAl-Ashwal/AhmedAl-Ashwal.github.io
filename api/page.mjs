// GET / -> the chosen theme page with SEO head tags and the published content injected.
// Precedence for the theme: ?theme= > cookie aa_theme > themes.default ('random' allowed) > cinematic.
// Language of the injected title, description and Open Graph tags: ?lang=ar|en > cookie aa_lang > Accept-Language starting with ar > en.
// Always answers 200 HTML: if the store throws, the baked defaults are used.
// Also serves /themes/<id>/ (vercel.json routes it here with ?theme=<id>) so that URL gets the cookie, SEO tags and live content too.
// ?preview=1 serves the theme as is (baked /shared/content.js, no cache, no cookie) for the admin iframe.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { store } from '../lib/store.mjs';
import { bakedContent, getPublished, withoutHiddenPrices } from '../lib/content-store.mjs';
import { DEFAULT_THEME_IDS, FALLBACK_THEME, pickTheme } from '../lib/theme-router.mjs';
import { HttpError, getCookie, handle, isHttps, queryOf, requireMethod, setCookie } from '../lib/http.mjs';

const MODULE_ROOT = fileURLToPath(new URL('../', import.meta.url));
const THEME_ID_RE = /^[a-z0-9-]{1,32}$/;
const ICON_LINK = '<link rel="icon" type="image/svg+xml" href="/assets/images/favicon.svg">';
// rel="icon" or rel="shortcut icon" in either quote style; "apple-touch-icon" alone does not count.
const ICON_RE = /<link\b[^>]*\brel=(?:"(?:[^"]*\s)?icon(?:\s[^"]*)?"|'(?:[^']*\s)?icon(?:\s[^']*)?')/i;
const SCRIPT_TAG_RE = /<script\b[^>]*\bsrc=["']\/shared\/content\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/i;

/** Escape for HTML text and attribute values. */
export function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** JSON that is safe inside an inline <script>: no `</script>`, no HTML comments, no line terminators. */
export function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Page language. An unknown ?lang or cookie value is skipped, not an error. An Accept-Language header only counts
 * when it starts with the code `ar` (ar, ar-SA, ar;q=...), so a language such as `arb` does not.
 * @param {{query?: string|null, cookie?: string|null, acceptLanguage?: string|null}} [input]
 * @returns {'ar'|'en'}
 */
export function pickLang({ query, cookie, acceptLanguage } = {}) {
  for (const v of [query, cookie]) if (v === 'ar' || v === 'en') return v;
  return /^\s*ar(?:[-_;,\s]|$)/i.test(String(acceptLanguage || '')) ? 'ar' : 'en';
}

const pick = (v, lang) => (typeof v === 'string' ? v : v && typeof v === 'object' ? v[lang] || v.en || v.ar || '' : '');
const httpUrl = (v) => (typeof v === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(v) ? v : '');

function siteOrigin(content, fallback) {
  const site = httpUrl(content && content.profile && content.profile.site);
  if (site) {
    try {
      return new URL(site).origin;
    } catch {
      /* fall through */
    }
  }
  return fallback;
}

/** Build the SEO block (title, description, canonical, Open Graph, JSON-LD) from the content document. */
function seoHead(content, { themeId, origin, lang }) {
  const profile = content.profile || {};
  const seo = content.seo || {};
  const name = pick(profile.name, lang) || String(profile.name || '');
  const role = pick(profile.title, lang);
  const title = (pick(seo.title, lang) || [name, role].filter(Boolean).join(' | ')).slice(0, 160);
  const description = (pick(seo.description, lang) || pick(content.hero && content.hero.lede, lang)).slice(0, 300);
  const url = origin + '/';
  let image = typeof seo.ogImage === 'string' ? seo.ogImage : '';
  if (image.startsWith('/') && !image.startsWith('//')) image = origin + image;
  image = httpUrl(image);

  const out = [];
  if (title) out.push(`<title>${escapeHtml(title)}</title>`);
  if (description) out.push(`<meta name="description" content="${escapeHtml(description)}">`);
  out.push(`<link rel="canonical" href="${escapeHtml(url)}">`);
  out.push('<meta property="og:type" content="website">');
  out.push(`<meta property="og:url" content="${escapeHtml(url)}">`);
  if (title) out.push(`<meta property="og:title" content="${escapeHtml(title)}">`);
  if (description) out.push(`<meta property="og:description" content="${escapeHtml(description)}">`);
  if (name) out.push(`<meta property="og:site_name" content="${escapeHtml(name)}">`);
  if (image) out.push(`<meta property="og:image" content="${escapeHtml(image)}">`);
  out.push(`<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`);
  out.push(`<meta name="aa-theme" content="${escapeHtml(themeId)}">`);

  const sameAs = [httpUrl(profile.github), httpUrl(profile.linkedin)].filter(Boolean);
  const person = { '@context': 'https://schema.org', '@type': 'Person', name, url, ...(role ? { jobTitle: role } : {}), ...(description ? { description } : {}), ...(sameAs.length ? { sameAs } : {}) };
  out.push(`<script type="application/ld+json">${safeJson(person)}</script>`);
  return out.join('\n');
}

/** Remove tags the theme <head> may already carry so the injected ones are not duplicated (body SVG titles stay). */
function stripSeo(html) {
  const end = html.search(/<\/head>/i);
  if (end < 0) return html;
  const head = html
    .slice(0, end)
    .replace(/<title[\s>][\s\S]*?<\/title>/gi, '')
    .replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*\b(?:name|property)=["'](?:description|og:[^"']*|twitter:[^"']*|aa-theme)["'][^>]*>/gi, '');
  return head + html.slice(end);
}

/** The favicon link, or '' when the theme head already declares an icon. */
function iconLink(html) {
  const end = html.search(/<\/head>/i);
  return ICON_RE.test(end < 0 ? html : html.slice(0, end)) ? '' : ICON_LINK;
}

function injectIntoHead(html, block) {
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, () => block + '\n</head>');
  return block + '\n' + html;
}

/**
 * Turn a theme page into the response body.
 * @param {string} html raw themes/<id>/index.html
 * @param {{content: object|null, themeId: string, origin: string, lang?: string, preview?: boolean}} o
 */
export function renderPage(html, { content, themeId, origin, lang = 'en', preview = false }) {
  const icon = iconLink(html);
  if (preview) {
    return injectIntoHead(html, `${icon}<meta name="robots" content="noindex"><meta name="aa-theme" content="${escapeHtml(themeId)}">`);
  }
  if (!content) return injectIntoHead(stripSeo(html), `${icon}<meta name="aa-theme" content="${escapeHtml(themeId)}">`);

  const inline = `<script>window.SITE=${safeJson(content)};window.AA_THEME=${safeJson(themeId)};</script>`;
  let out = stripSeo(html);
  if (SCRIPT_TAG_RE.test(out)) out = out.replace(SCRIPT_TAG_RE, () => inline);
  else if (/<script\b/i.test(out)) out = out.replace(/<script\b/i, (m) => inline + m);
  else if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, () => inline + '</body>');
  else out += inline;
  return injectIntoHead(out, icon + seoHead(content, { themeId, origin, lang }));
}

async function readTheme(id) {
  if (!THEME_ID_RE.test(id)) return null;
  for (const root of [process.cwd(), MODULE_ROOT]) {
    try {
      return await readFile(join(root, 'themes', id, 'index.html'), 'utf8');
    } catch {
      /* try the next root */
    }
  }
  return null;
}

export default handle(async (req, res) => {
  requireMethod(req, ['GET', 'HEAD']);
  const q = queryOf(req);
  const preview = q.get('preview') === '1';

  let published = null;
  if (!preview) {
    try {
      published = await getPublished(store);
    } catch {
      published = null; // Redis down or missing env: fall back to the baked defaults
    }
  }
  const content = withoutHiddenPrices(published ? published.content : preview ? null : await bakedContent());

  // Preview may show any theme (even a disabled one) so the owner can look before enabling it.
  const settings = preview ? { default: FALLBACK_THEME, enabled: DEFAULT_THEME_IDS } : content && content.themes;
  const choice = pickTheme({ query: q.get('theme'), cookie: getCookie(req, 'aa_theme'), settings });

  let themeId = choice.id;
  let html = await readTheme(themeId);
  for (const id of [FALLBACK_THEME, ...DEFAULT_THEME_IDS]) {
    if (html) break;
    themeId = id;
    html = await readTheme(id);
  }
  if (!html) throw new HttpError(500, 'theme_missing', 'Theme files are not available');

  const host = String(req.headers.host || '').replace(/[^A-Za-z0-9.:\-\[\]]/g, '');
  const origin = siteOrigin(content, `${isHttps(req) ? 'https' : 'http'}://${host || 'localhost'}`);
  const lang = pickLang({ query: q.get('lang'), cookie: getCookie(req, 'aa_lang'), acceptLanguage: req.headers['accept-language'] });
  const body = renderPage(html, { content, themeId, origin, lang, preview });

  if (choice.setCookie && !preview) {
    setCookie(res, 'aa_theme', themeId, { maxAge: 31536000, path: '/', sameSite: 'Lax', secure: isHttps(req) });
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', preview ? 'no-store' : 'private, no-cache');
  res.setHeader('Vary', 'Cookie, Accept-Language');
  if (req.method === 'HEAD') return res.end();
  res.end(body);
});
