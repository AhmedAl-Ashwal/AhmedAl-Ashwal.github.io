# ahmedal-ashwal.github.io

Personal site of **Ahmed Alashwal**, a systems engineer (ERP, web and mobile) based in Sana'a.

**Live:** [ahmed-alashwal.vercel.app](https://ahmed-alashwal.vercel.app) (Arabic: [?lang=ar](https://ahmed-alashwal.vercel.app/?lang=ar))

A bilingual (English and Arabic, full RTL) portfolio and price list with **nine switchable themes** that all read one content document, first-party **visitor analytics** with a privacy notice, and an **admin dashboard** at `/admin/` that edits and publishes everything (content, prices, themes, sections, SEO) without a redeploy. No frameworks, no bundler and no npm dependencies.

## Quick start

Needs Node 22 or newer.

```
npm run dev      # http://localhost:8787
```

- Site: http://localhost:8787 (add `?theme=<id>` or `?lang=ar`).
- Admin: http://localhost:8787/admin/ with the dev password `dev` (set `ADMIN_PASSWORD` to change it).
- The dev server maps URLs to the `api/*.mjs` functions exactly like `vercel.json` (through `lib/routes.mjs`) on an in-memory store saved under `.dev-data/` (gitignored), so nothing else is needed. It answers only `localhost`, `127.0.0.1` and `[::1]`, and never serves `.dev-data`, `tests`, `scripts`, `node_modules`, `.git` or `.env*`.
- Stress the themes on localhost with `?stress=none`, `?stress=many` or `?stress=longtext`.

`npm run build:content` regenerates `shared/content.js` and `shared/theme-ui.json` from `lib/default-content.mjs` and `themes/*/ui.js`. Run it after editing either source.

## Tests

```
npm test         # node --test "tests/*.test.mjs"
```

Pure Node tests with no dependencies: schema, default content, estimator engine, shell (in a `vm` sandbox), theme router, auth, rate limit, store, analytics, user agents, every API handler (mock request and response), the route table against `vercel.json`, the dev server guards and the admin logic.

## Themes

One site, nine worlds. The visitor switches from the floating pill; the choice is kept in the `aa_theme` cookie. The owner picks the default (or random) and which themes are enabled in the dashboard.

| Id | Name | In one line |
|---|---|---|
| `ledger` | Live Ledger | Your site as a double-entry ledger: carbon-blue paper, stamps, tear-off sheets. |
| `guilloche` | Security Print | Banknote-grade guilloche rosettes that bend around your cursor. |
| `bench` | Signal Bench | An oscilloscope bench: live waveform, detented knobs, glowing readouts. |
| `cinematic` | Cobalt Cinema | The familiar dark portfolio, played at full volume: shader field, giant kinetic type. |
| `blueprint` | Cyanotype Plate | A drenched-blue engineering plate: white linework, a truss that flexes under load. |
| `broadside` | Broadside Poster | Type-only poster: full-width bands slam in and overprint off-register. |
| `desktop` | Desktop OS | The site is an operating system: draggable windows, a dock, a terminal. |
| `neon` | Neon Sign | A night street sign: glass tubes ignite word by word, with a flicker you can switch off. |
| `aurora` | Quiet Aurora | Calm and premium: whisper-thin type and a pastel iridescent edge. |

## Project layout

```
index.html        static-host router (client redirect to a theme); on Vercel "/" is api/page.mjs
themes/<id>/      index.html, style.css, app.js, ui.js (interface strings and colour tokens) per theme
shared/           shell.js (switcher, palette, contact, consent, beacons), estimator.js, themes.js,
                  content.js and theme-ui.json (generated), stress-content.js
admin/            the dashboard: static ES modules (js/views/*), css/tokens.css from DESIGN.md
api/              the six Vercel functions: page, content, hit, message, auth (login, logout, session), admin (eight endpoints)
lib/              store, auth, http, rate limit, analytics, schema, default content, theme router, routes
lib/handlers/     one handler per login and admin endpoint, behind api/auth.mjs and api/admin.mjs
scripts/          dev-server.mjs, build-content.mjs
privacy.html      what is collected (English and Arabic)
assets/           images/ (Keystone mark, favicon) and files/ (empty: the price guide PDF was withdrawn)
tests/            *.test.mjs, helpers/, fixtures/ (frozen old estimator, the parity oracle)
docs/             ARCHITECTURE.md, CHANGELOG.md
DESIGN.md         design tokens of the shell and admin; PRODUCT.md: product context
```

## Deployment

Hosted on Vercel with Upstash Redis for storage. Without Redis the public site still works from the baked content, but the admin, publishing and messages answer 503 (`store_not_configured`) and analytics hits are dropped.

| Variable | Purpose |
|---|---|
| `ADMIN_PASSWORD` | Admin password. Never committed. |
| `SESSION_SECRET` | At least 16 characters. Signs the admin session and salts the visitor hash. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Redis over REST (added by the Upstash integration), or |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | the same pair under Upstash's own names. |

First-deploy checklist:

1. Import the repository in Vercel (no build command; the repository root is served). The project has six serverless functions, inside the 12 a Hobby deployment allows; `.vercelignore` keeps secrets-bearing and non-runtime folders out of the upload.
2. Add the Upstash Redis integration to the project.
3. Set `ADMIN_PASSWORD` and `SESSION_SECRET` for Production and Preview.
4. Run `npm run smoke:store` once with the Upstash env vars (`KV_REST_API_URL` and `KV_REST_API_TOKEN`) set, before the first deploy. It exercises every store method on throw-away `smoke:*` keys and must print `PASS` for all of them (non-zero exit otherwise).
5. Deploy, then check: `/` returns a theme and sets `aa_theme`; `/api/session` answers JSON and `/api/admin/stats` answers 401 JSON (prove `api/auth.mjs` and `api/admin.mjs` are routed), `/themes/ledger/` serves the same page as `/?theme=ledger`; `/admin/` signs in; publish one edit and see it on `/`; send a test message and read it in the inbox; open the Analytics view after a visit.
6. Confirm the `routes` in `vercel.json` (security headers and the site CSP, the `/`, `/themes/<id>/`, `/api/<name>` routes) took effect, and that the dashboard lists six functions.

On a static host such as GitHub Pages, `index.html` redirects to a theme using the cookie, local storage or `?theme=`. The baked content is used; the dashboard, analytics and messages need the Vercel functions.

## Privacy

First-party only: `aa_theme` and `aa_lang` (functional), `aa_vid` and `aa_consent` (analytics). No raw IP address is stored, only a salted hash used for rate limits. No third-party analytics or ad trackers. A first-visit notice explains this with a Decline button; Do Not Track counts as a decline. The owner can switch the mode to opt-in or off and set the retention (180 days by default). Details for visitors: [privacy.html](privacy.html).

Architecture, API and modules: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Changes: [docs/CHANGELOG.md](docs/CHANGELOG.md).
