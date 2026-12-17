# Architecture

Vanilla JavaScript, no framework, no bundler, no npm dependencies (Node 22+ for the tools and functions). Nine theme pages, one shared shell and one content document. On Vercel the content is published from the dashboard into Redis; on a static host the baked copy is used.

## Runtime picture

```
visitor ── GET / ──> vercel.json route ──> api/page.mjs
                      pickTheme(?theme, cookie aa_theme, themes.default) ──> themes/<id>/index.html
                      + SEO head tags + the published content inlined (store down: baked shared/content.js)
theme page: themes.js, content.js, estimator.js, themes/<id>/ui.js, shell.js, themes/<id>/app.js
  shell.js: switcher, language, palette, contact modal, consent notice ──> POST /api/hit, POST /api/message
owner ── /admin/ (static ES modules) ──> /api/login, /api/admin/*  (cookie aa_admin + header X-Admin)
functions ──> lib/store.mjs: Upstash Redis over REST, or an in-memory store (dev, saved in .dev-data/)
```

Static fallback: `index.html` redirects to `/themes/<id>/` (query, cookie, local storage, then `cinematic`) and the theme loads the baked `shared/content.js`. No store there, so no dashboard, analytics or inbox.

## Modules

Kinds: pure (no I/O, runs in Node and browser), DOM (browser only), server (Node functions).

| Path | Kind | Responsibility |
|---|---|---|
| `lib/default-content.mjs` | pure | Default content document (source of the baked copy and of the first publish) |
| `lib/schema.mjs` | pure | `validateContent`, `defaultContent`, `migrate`, `THEME_IDS`; also used by the admin in the browser |
| `lib/theme-router.mjs` | pure | `pickTheme({query, cookie, settings, random})` |
| `lib/store.mjs` | server | Upstash REST client or memory store behind one interface: `get set del incr incrby hincrby hgetall hlen lpush ltrim lrange llen lrem zadd zrem zcard zrevrange zrangebyscore zremrangebyscore zremrangebyrank sadd srem scard pfadd pfcount expire pipeline` (plus `clear` and `dump` for tests and the dev server); `set` takes `{ex, xx}` (`xx` writes only an existing key and answers `null` when it did not) |
| `lib/content-store.mjs` | server | Store keys, published content, versions (keep 30), etag and the stale-etag rule (`checkEtag`), `requireStore`, `withoutHiddenPrices` (public output drops the kept amounts of `ask` prices) |
| `lib/http.mjs` | server | `handle`, `readJson`, cookies, `clientIp`, `ipKey` (an IPv6 address is its /64), `ipHash`, `geo`, `parseUa`, `sameOrigin` |
| `lib/auth.mjs` | server | Signed session token with a session epoch, constant-time password check, CSRF guard, `requireAdmin` |
| `lib/ratelimit.mjs` | server | Fixed-window limits on `ipHash` keys; INCR and EXPIRE NX in one pipeline |
| `lib/analytics.mjs` | server | Record hits, aggregate stats, visitors, erase, purge, CSV |
| `lib/routes.mjs` | pure | `ROUTE_TABLE` and `resolveApi(pathname)`: which `api/*.mjs` file and query a URL maps to; shared by the dev server and the test that compares `vercel.json` with it |
| `lib/handlers/*.mjs` | server | One handler per endpoint (`login`, `logout`, `session`, `admin-content`, `admin-versions`, `admin-restore`, `admin-messages`, `admin-stats`, `admin-visitors`, `admin-purge`, `admin-export`, `admin-diagnostics`), plus `dispatch.mjs` (picks one by the query param `r`) |
| `api/*.mjs` | server | The six Vercel functions: `page`, `content`, `hit`, `message`, `auth` (login, logout, session) and `admin` (the nine admin endpoints). See Deployment shape |
| `shared/shell.js` | DOM | `OPT` and `SHELL`: language, theme tokens, switcher pill, command palette, contact modal, consent, beacons |
| `shared/estimator.js` | pure | `EstimatorEngine`: the data-driven price estimator (classic script; also loads in Node) |
| `shared/themes.js` | pure | `window.THEMES` manifest (id, names, line, tags, accent, bg, fg) |
| `shared/content.js`, `shared/theme-ui.json` | generated | Baked content and every theme's declared strings and tokens |
| `shared/stress-content.js` | DOM | Localhost-only stress content (`?stress=` none, many or longtext) |
| `shared/option-bar.js` | DOM | Old prototype review bar, no longer loaded by any theme (see follow-ups) |
| `themes/<id>/` | DOM | `index.html`, `style.css`, `app.js` (cinematic also `hero.js`), `ui.js` |
| `admin/js/*.js`, `admin/js/views/*.js`, `admin/js/lib/*.js` | DOM and pure | Dashboard app, views, and pure helpers for each view group (tested in Node) |
| `scripts/build-content.mjs`, `scripts/dev-server.mjs`, `scripts/smoke-store.mjs` | tools | Bake content, run the site locally, `npm run smoke:store` (first-deploy check of every store method, see Known follow-ups; a thin wrapper over `lib/diagnostics.mjs`, which the admin System check shares) |

## Content document

One JSON document, normalised by `lib/schema.mjs` on every save (`validateContent` returns `{ok, errors, warnings, content}`). Text is `{en, ar}` pairs.

- Identity and copy: `v`, `updatedAt`, `profile`, `hero`, `nav`, `about`, `contact`, `status`, `titles`, `seo`.
- Structure: `sections` (order and visibility of the six sections), `themes` (`default`, `enabled`, `switcher`), `privacy` (`mode`, `retentionDays`).
- Portfolio data: `domains`, `skills`, `projects` (with `detail`), `log`, `courses`, `languages`.
- Prices: `services` items are both price-list cards and estimator options (price mode, quantity, group, `requires`, visibility flags); `pricing` holds currency, VAT, discount, rounding and notes.
- Strings and overrides: `ui` (shared interface strings), `themeText` and `themeTokens` (per-theme overrides).

Invariants enforced on every save: unique ids, every stack id is a skill, no `requires` cycle, price and length limits, `http(s)`, `mailto` and `tel` URLs only, unknown keys dropped.

## API

JSON errors are `{error, message}`. "Admin" means a valid `aa_admin` cookie; non-GET admin calls also need `X-Admin: 1` and a same-origin `Origin`.

| Endpoint | Method | Auth | Purpose |
|---|---|---|---|
| `/` and `/themes/<id>/` (`api/page.mjs`) | GET, HEAD | public | Theme page with SEO tags, a favicon link when the theme has none, and content; `?theme=`, `?lang=ar\|en` (title, description and Open Graph language; then cookie `aa_lang`, then `Accept-Language` starting with `ar`, then `en`), `?preview=1` (no cookie, no cache) |
| `/api/content` | GET | public | `{content, etag}`; edge cache 30 s; baked copy if nothing is published |
| `/api/hit` | POST | public | Analytics beacon (204); drops bots, DNT, GPC, declines; 60 per minute per `ipHash` |
| `/api/message` | POST | public | Contact message (201); honeypot `hp`; 5 per hour per `ipHash`, 100 per UTC day for everybody |
| `/api/login` (`api/auth.mjs`) | POST | public | Password to cookie (204); every attempt is counted before the password is checked: 429 after 5 per 15 minutes per `ipHash` or 200 per 15 minutes overall |
| `/api/logout` (`api/auth.mjs`) | POST | CSRF | Clear the cookie; a valid session also bumps `admin:epoch`, which revokes every earlier token |
| `/api/session` (`api/auth.mjs`) | GET | cookie | `{authenticated, expiresAt}` |
| `/api/admin/content` | GET, PUT | admin | Read, or validate and publish (409 stale etag, 422 invalid) |
| `/api/admin/versions` | GET | admin | List, or `?id=` one version |
| `/api/admin/restore` | POST | admin | Re-publish a version `{id}` |
| `/api/admin/messages` | GET, PATCH, DELETE | admin | Inbox; `{id, read}`; `?id=` |
| `/api/admin/stats` | GET | admin | `?range=` today, 7d, 30d or all; purges expired records on read |
| `/api/admin/visitors` | GET, DELETE | admin | Visitor table (`q`, `limit`, `offset`, `recent`); erase `?vid=` |
| `/api/admin/purge` | POST | admin | Delete records older than `{days}` (default: retention) |
| `/api/admin/export` | GET | admin | `?what=` visitors, messages or content, `&format=` json or csv; download |
| `/api/admin/diagnostics` | POST | admin | System check: runs every store command on `diag:<random>:*` keys of the live store (`lib/diagnostics.mjs`), answers `{store, ok, checks: [{name, ok, ms, error?}], env: {redisConfigured, adminPasswordSet, adminPasswordLongEnough, sessionSecretSet, sessionSecretLongEnough, production}, time}` (booleans only, no secret values); 429 after 6 runs in 10 minutes |

## Deployment shape

A Vercel Hobby deployment may hold at most 12 serverless functions, and every file under `api/` is one. The site has six, so the URLs the browser uses (`/api/login`, `/api/admin/stats`, ...) are mapped onto fewer files by `vercel.json` `routes`:

| URL | Function | Added query |
|---|---|---|
| `/`, `/themes/<id>`, `/themes/<id>/`, `/themes/<id>/index.html` | `api/page.mjs` | none, or `theme=<id>` |
| `/api/content`, `/api/hit`, `/api/message` | `api/content.mjs`, `api/hit.mjs`, `api/message.mjs` (filesystem match) | none |
| `/api/login`, `/api/logout`, `/api/session` | `api/auth.mjs` | `r=login`, `r=logout`, `r=session` |
| `/api/admin/<name>` (content, versions, restore, messages, stats, visitors, purge, export, diagnostics) | `api/admin.mjs` | `r=<name>` |

- `api/auth.mjs` and `api/admin.mjs` import their handlers statically from `lib/handlers/` (so Vercel's file tracing bundles them) and `lib/handlers/dispatch.mjs` picks one by `r`. An unknown, missing or repeated `r` answers 404 `{error: 'not_found'}`. If the platform drops the added query, the dispatcher falls back to `req.query.r` and then to the last path segment.
- `lib/routes.mjs` (`ROUTE_TABLE`, `resolveApi`) is the single list of these mappings. `scripts/dev-server.mjs` uses it directly; `tests/routes.test.mjs` replays the `vercel.json` `routes` (regex `src`, `$1` in `dest`, in order, then the filesystem) for every table path and every theme path and requires the same function and query. Adding an endpoint means: a handler in `lib/handlers/`, a name in `AUTH_ROUTES` or `ADMIN_ROUTES`, the import in the entry file, and the name in the `vercel.json` regex; the test fails until all four agree. `vercel.json` also pins `"regions": ["fra1"]` (a single function region, close to the Middle East audience), so keep the Upstash database in or near Frankfurt.
- `vercel.json` uses `routes` and `functions` only: `rewrites`, `redirects`, `headers`, `cleanUrls` and `trailingSlash` cannot be combined with `routes` (a test checks it). Routes in order: base security headers (`continue`), a site CSP for every path except `/admin` (`frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'`), `X-Robots-Tag` for `/admin` and `/api`, the strict admin CSP, the page and API routes, then `{"handle": "filesystem"}`. A test caps `api/` at 8 entry files.
- `functions`: `api/page.mjs` includes `themes/**` (it reads `themes/<id>/index.html` at run time; the baked content comes from `lib/default-content.mjs`, so `shared/content.js` is not needed) and every function has `maxDuration` 10.
- `.vercelignore` keeps `.dev-data`, `.claude`, `.superpowers`, `.env*`, `docs`, `tests`, `scripts`, `node_modules`, `*.log`, `DESIGN.md` and `PRODUCT.md` out of the upload; `lib`, `api`, `themes`, `shared`, `admin`, `assets`, the two HTML pages, `package.json` and `vercel.json` are what runs. A test fails if a secrets-bearing path is dropped from the file or a runtime path is added. `.gitignore` also lists `.env` and `.env.*`.
- The dev server (`npm run dev`) answers only `Host: localhost`, `127.0.0.1` or `[::1]` (421 otherwise, so a rebinding page cannot reach the dev admin), rejects any path segment with `~`, `:`, a backslash, NUL, a leading or trailing dot or a dot segment, resolves the real path (`fs.realpathSync.native`, so links and short names are followed) and requires it to stay inside the project root, and never serves `.dev-data`, `.git`, `node_modules`, `.claude`, `.superpowers`, `docs/superpowers`, `tests`, `scripts` or `.env*`, whatever the letter case. The guards (`resolveStatic`, `isBlockedPath`, `isAllowedHost`) are exported and covered by `tests/dev-server.test.mjs`.

## Store keys

- Content: `content:published` (`{content, etag, updatedAt}`), `content:versions` (list, newest first, 30), `content:version:<id>` (documents). A write needs the published etag; with nothing published, a missing etag or the baked default's etag is accepted (the stale-etag rule, `checkEtag`).
- Messages: one JSON key `msg:<id>` per message, the list `messages` of ids (newest first, max 1,000), the set `msgunread` of the ids of unread messages (`SADD` on create, `SREM` on mark-read, delete and eviction; its `SCARD` is the unread count, so there is no counter to drift), and `msgbudget:<day>` (100 accepted per UTC day). Marking a message read or unread is `SET ... XX`, so a message deleted meanwhile is never recreated. Reading, marking and deleting touch only that message's key or one list entry, so concurrent new messages are not lost.
- Rate limits: `rl:<key>` counters (INCR and EXPIRE NX in one pipeline, plus an `rl:<key>:t` window end for `Retry-After`) for `hit:<ipHash>`, `msg:<ipHash>`, `login:<ipHash>` and `login:all`. A login attempt is counted before the password is checked, so parallel guesses cannot pass; a correct password resets only that client's counter. `ipHash` hashes `ipKey(ip)`: IPv4 and IPv4-mapped IPv6 as they are, any other IPv6 address as its /64 prefix, so rotating addresses inside one network does not multiply a client. The overall login ceiling is 200 per 15 minutes: many IPs can fill it and lock the owner out until the window ends, so it is kept far above normal use and far below what guessing a 12+ character password would need. **Locked out: wait 15 minutes, or delete the keys `rl:login:all` and `rl:login:<hash>` (and their `:t` twins) in the Upstash console.**
- Session: `admin:epoch` (integer, missing = 0). A session token carries the epoch it was signed in; logout increments it, so every earlier token, including stolen copies, stops working at once. A token with a bad signature or past its expiry is rejected without touching the store; if the epoch of an otherwise valid token cannot be read, `/api/session` and the admin endpoints answer 503 `store_unavailable` instead of granting access.
- Analytics (`lib/analytics.mjs` header has the full layout): `stats:<YYYY-MM-DD>` hash with one counter field per dimension combination (visits `V|...`, theme views `T|`, seconds `D|` and `N|`, sections `S|`, events `E|`), TTL 400 days; `uniq:<day>` HyperLogLog of visitor ids; `budget:<day>` accepted hits (20,000 a day, the rest dropped); `visitor:<vid>` record with TTL = retention; `newrec:<ipHash>:<day>` counter of the new visitor records one client created that day (TTL 2 days; the first 30 are stored, later first visits still count in the stats and the unique HyperLogLog but get no record, index entry or visits entry); `visitors:index` sorted set (capped at 20,000; trimming also deletes the evicted visitors' records, at most 500 per trim); `visits` list (last 5,000); `purge:last`.
- Analytics growth is bounded: referrers beyond 1,500 fields in a day hash fold into `other`, the daily budget and the index cap limit the rest, and retention is enforced from public hits too (1% of hits run the purge, at most once a day), not only when the admin opens Analytics. A purge works the stale index range in up to 10 chunks of 500 (removing each member and its `visitor:` record, so nothing is orphaned; a bigger backlog continues on the next run) and removes stale `visits` entries one by one by their exact value (`LREM`), so entries added or removed by other requests meanwhile are untouched.
- Command budget per hit, reads included: returning visitor 11 (get, budget incr + expire, hincrby, set, zadd, lpush, ltrim, pfadd, two expire), first visit 13 (plus the `newrec` incr + expire), plus 1 when the referrer is not allow-listed and plus 2 (zcard, zrangebyscore) and one pipeline of up to 1,000 zrem/del on a 2% sample of first visits (index cap); theme view 7, ping up to 9, event 7, anonymous visit 4. The rate-limit pipeline (2 commands, 3 on the first call of a window) comes on top; the privacy setting is cached for 10 s.

## Cookies and storage

| Name | Purpose | Lifetime | Needs notice |
|---|---|---|---|
| `aa_theme` | Chosen theme (also in localStorage) | 1 year | no, functional |
| `aa_lang` | Chosen language (also in localStorage) | 1 year | no, functional |
| `aa_vid` | Random 128-bit visitor id | 1 year | yes, deleted on decline |
| `aa_consent` | `1` accepted, `0` declined | 1 year | yes |
| `aa_admin` | Admin session, HttpOnly, SameSite=Strict, Secure on https | 12 hours | no, owner only |

`sessionStorage.aa_sid` groups the pages of one tab. Privacy modes: `notice` (default), `optin`, `off`. `/privacy.html` lists exactly this.

## Environment variables

`ADMIN_PASSWORD`, `SESSION_SECRET` (16+ characters; signs sessions, salts `ipHash`), and Redis as `KV_REST_API_URL` + `KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`. Missing admin variables disable the admin (503 `admin_not_configured`); the memory store on Vercel answers 503 `store_not_configured`. Dev only: password `dev` when `VERCEL` is unset and `NODE_ENV` is not production; `PORT`, `HOST`, `DEV_DATA_DIR`, `DEV_RELOAD=1`.

## Theme contract

Script order at the end of `<body>`: `/shared/themes.js`, `/shared/content.js`, optionally `/shared/stress-content.js` (inert off localhost), `/shared/estimator.js`, `/themes/<id>/ui.js`, `/shared/shell.js` (with `data-id`), `/themes/<id>/app.js`. All URLs are root-absolute.

- `ui.js` sets `window.THEME_UI = {key: {en, ar}}` (the theme's own strings, overridable via `themeText`) and `window.THEME_TOKENS = [{var, label, default}]` (3 to 6 real CSS custom properties, overridable via `themeTokens`, applied to `<html>` before first paint).
  Colour tokens today:
  - ledger: `--cobalt --cobalt-t --ink --paper --t1 --t2`
  - guilloche: `--ink --cobalt --blue --ice --text --muted`
  - bench: `--ph --ph-ice --ph-dim --amber --bench --glass`
  - cinematic: `--bg --bg2 --fg --c --c2`
  - blueprint: `--blue --blue-d --blue-dd --ink --ink-2 --key`
  - broadside: `--paper --ink --cobalt --cobalt-lite --mute`
  - desktop: `--cobalt --accent --ink --ink-2 --paper --glass-base`
  - neon: `--wall --blue --core --warm --glass`
  - aurora: `--ink --bg --mint --rose --violet`
- `OPT`: `lang`, `t({en,ar})`, `on(fn)` (runs now, on language change and on refresh), `set`, `toggle`, `refresh()` (admin live preview).
- `SHELL`: `sections()`, `skillName(id)`, `projectDetail(project)`, `openContact(prefill)`, `track(name, data)`, `theme`, `themes()`, `ui(key)`, `price(min, max, mode)`, `estimator()` (items, `set`, `reset`, `result`, `message`, `on`).
- A theme renders everything from `window.SITE` inside a function re-run by `OPT.on`, never hard-codes counts, omits hidden sections, builds prices and the estimator from `SITE.services`, and calls `SHELL.track` for `cta_whatsapp`, `cta_email`, `cta_estimate`, `project_open`, `estimator_use`.
- Only cinematic uses GSAP 3.12.5 and ScrollTrigger, loaded from cdnjs and skipped under reduced motion. Fonts come from Google Fonts, per theme.

## Admin architecture

- `admin/index.html` loads `admin/js/main.js` (session check, sign-in, working copy, shell, router, publish flow) and a classic `boot.js` that sets the colour scheme and language before first paint (no inline scripts, because of the CSP).
- Views are modules listed in `admin/js/views/manifest.js`. Each exports `meta = {id, group, title{en,ar}, order, icon}` and `mount(root, ctx)`, which may return an unmount function; the router rebuilds the view on a language change.
- `ctx` gives `api`, `content` (the working copy: `get/set/replace/undo/redo/validate/issues`), `toast`, `confirm`, `schema`, `preview`, `publish`.
- The working copy is kept as a draft in localStorage with an unsaved-changes guard. Publish shows a change review, then PUTs with the etag (409 means someone else published first).
- The preview is an iframe of `/?preview=1` fed by `postMessage`; the shell calls `OPT.refresh()` and sends no analytics there.

Views: `overview`, `profile`, `about`, `hero`, `skills`, `projects`, `timeline`, `texts`, `sections`, `seo`, `pricing` (Services and prices, with a live estimator preview and price-change summary), `themes`, `analytics`, `visitors`, `messages`, `privacy`, `versions`. Charts are dependency-free inline SVG with a table alternative.

## Design tokens

`DESIGN.md` is the contract for the shell and the admin (the nine themes keep their own palettes). `admin/css/tokens.css` is generated from it: `python <design-md skill>/scripts/design_md.py export DESIGN.md --format css -o admin/css/tokens.css`; check with `design_md.py check DESIGN.md` and `design_md.py audit admin --design DESIGN.md`. Never edit `tokens.css` by hand.

## Tests

`npm test` runs `node --test "tests/*.test.mjs"` (Node 22+, no dependencies). Browser scripts run in `vm` sandboxes; handlers run against mock requests (`tests/helpers/`). `tests/fixtures/old-estimator.mjs` is the frozen pre-2026-10 engine, kept only as the parity oracle for `tests/estimator-engine.test.mjs`. The dev server (`npm run dev`) is the manual test bench. `tests/routes.test.mjs` checks the function count, `vercel.json`, the dispatchers and `.vercelignore`; `tests/dev-server.test.mjs` checks the dev server guards over real HTTP.

## Security notes

- Admin pages get a strict CSP from `vercel.json` (`script-src 'self'`; `frame-ancestors 'self'`), and `/admin`, `/api` send `X-Robots-Tag: noindex, nofollow`. The dev server does not send the CSP, so check the admin on a Vercel preview.
- Every state-changing admin call needs `X-Admin: 1` and a same-origin `Origin`; the cookie is HttpOnly and SameSite=Strict.
- Rate limits are atomic (INCR and EXPIRE NX in one pipeline, no read-then-write): login 5 attempts per 15 minutes per `ipHash` (an IPv6 client is its /64) and 200 overall (counted before the password is checked), hits 60 per minute, messages 5 per hour per `ipHash` and 100 per day overall.
- Logout revokes sessions server side through `admin:epoch`; the cookie alone is not the only thing that ends a session.
- Analytics beacons respect `consent`, Do Not Track and Global Privacy Control (`Sec-GPC`): all of them are dropped with a 204 when the visitor declined (or has not opted in, in `optin` mode).
- Every page except `/admin` carries a minimal CSP (`frame-ancestors`, `base-uri`, `object-src`, `form-action`); a full `script-src` policy is not set because the themes use inline scripts and Google Fonts.
- The dev server only answers localhost Host headers and refuses secrets-bearing folders (see Deployment shape).
- No raw IP is stored: `ipHash` is a salted SHA-256 (salt `SESSION_SECRET`), truncated to 16 hex characters.
- Content is untrusted text: the shell and the admin build DOM with `textContent`, never from strings; saved URLs are limited to `http(s)`, `mailto`, `tel` and same-site paths.
- Password check is constant time; sessions are HMAC-SHA256 signed with a 12 hour expiry.

## Known follow-ups

- Before the first deploy run `npm run smoke:store` once with the Upstash env vars (`KV_REST_API_URL` + `KV_REST_API_TOKEN`) set. It runs every store method against `smoke:<random>:*` keys, prints `PASS`/`FAIL` per method and the store kind, deletes what it created and exits non-zero on any failure. The unit tests only cover the memory store; this is the one check of the REST encoding against a real Redis (`SET ... XX`, `EXPIRE ... NX`, `ZRANGEBYSCORE ... LIMIT`, `PFCOUNT` over several keys, `LREM` by JSON value). The checks live in `lib/diagnostics.mjs` and also run from the admin Overview ("System check" card, `POST /api/admin/diagnostics`) after the deploy; `tests/diagnostics.test.mjs` runs them on the memory store and fails when a store method has no check.
- Known limits (accepted): a hit in flight during an erase can recreate the record; a returning visitor with the same cookie is recorded again unless they decline. An IP that created 30 visitor records in a day gets none for the rest of the UTC day (many people behind one shared address can hit that; their visits still count in the stats). Messages saved by a build before the `msgunread` set are not in it (nothing is migrated: the site had not been deployed), and message objects stored directly in `messages` by the first prototype are ignored, not cleaned up.
- Verify on the first deploy: `/api/session` answers JSON (`api/auth.mjs?r=session` reached through the `routes` regex), `/api/admin/stats` answers 401 JSON, `/` and `/themes/ledger/` reach `api/page.mjs` and set `aa_theme`, the function list in the dashboard shows exactly six functions, `themes/**` is in the page function (no `theme_missing` 500), and `.vercelignore` was applied (a Git-driven deploy builds from the repository, so the secrets-bearing folders are also kept out of Git by `.gitignore`). We assume Vercel adds the route's `?r=` to `req.url` (not confirmed); the dispatcher also reads `req.query.r` and the last path segment as fallbacks, and a test covers both.
- Comments in `admin/js/views/analytics.js`, `messages.js` and `visitors.js` still point to the old `api/admin/<name>.mjs` paths (now `lib/handlers/admin-<name>.mjs`).
- `shared/option-bar.js` and the `window.OPTIONS` alias in `shared/themes.js` are leftovers of the prototype review bar and can be removed.
- Ctrl/Cmd+K is matched by `event.key` only, so the Arabic keyboard layout does not open the palette, and the old `/` shortcut is gone. Neither is covered by a unit test.
- No image upload in v1; project covers are generated per theme. The printable `/prices.html` is not built.
