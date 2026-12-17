# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML, CSS and vanilla JavaScript with no build step and no npm dependencies. Nine themes are classic-script pages (`themes/<id>/`) on one shared shell (`shared/shell.js`); the admin dashboard at `/admin/` is static ES modules. Backend: Vercel Functions in `/api` (Node `.mjs`) with Upstash Redis over REST, shared code in `lib/`. GSAP 3.12.5 + ScrollTrigger are used only by the cinematic theme and load from cdnjs (not vendored). Deploy target: Vercel (https://ahmed-alashwal.vercel.app); GitHub Pages works as a static fallback with the baked content only (no dashboard, analytics or inbox). The owner confirmed the Vercel server for dashboard storage.

## Users

- Decision makers at institutions and small companies in Yemen and the Gulf (institutes, funds, firms) who are choosing someone to build an ERP, website or dashboard. They scan fast, judge trust from craft and proof, and read Arabic first.
- Hiring managers and technical peers who open the site to judge the engineer.
- The owner himself, who must be able to edit prices, projects and copy without touching code (the dashboard).

## Product Purpose

Personal site and sales page of Ahmed Alashwal, a systems engineer (ERP, web and mobile) based in Sana'a. It proves the work through projects, quotes prices with a live estimator, and converts visitors into messages, WhatsApp chats or email. Success: a visitor remembers the site, trusts the engineer, requests an estimate or contacts him.

## Positioning

One engineer who builds the whole system from database to interface (ERPNext/Frappe, Laravel, NestJS, Flutter), in Arabic and English, with published prices. The site is itself the proof: it ships the kind of dashboard he sells. It offers nine switchable themes (the visitor picks one and the choice is remembered; the owner sets the default and which are enabled) over one body of content, and an admin dashboard where the owner edits and publishes everything himself.

## Operating Context

Bilingual: English default, Arabic with full RTL, `?lang=ar|en`. Prices are in SAR and come from the December 2026 list (fixed prices: three interface tiers with 5 side pages each, three dashboard tiers, per-page add-ons, chatbot and voice bot); any customisation not on the list is discussed outside the set budget. The printed price guide (a PDF, withdrawn from the website) carried a QR to the site. Command palette (Ctrl/Cmd K) already exists.

## Capabilities and Constraints

- Six content sections with fixed ids `about skills projects log services contact`: the owner can reorder or hide them in the dashboard; the hero and footer are fixed. Every theme renders all text from the content document and must survive added, removed and hidden content.
- Contact: aalashwal.sa@gmail.com, +967 774 007 288 (WhatsApp 967774007288), GitHub AhmedAl-Ashwal, LinkedIn ahmed-alashwal-b5605537a.
- Clients are shown by sector only, never by name.
- Service cards, the price list and the estimator must quote the same prices (they all read the same `services` data).
- The dashboard controls: profile, hero, about, skills, projects with detail, timeline, courses and languages; every shared string and each theme's own strings and colour tokens; sections order and visibility; SEO and availability; services and prices (add, edit, hide, delete, reorder, currency, VAT, discount, rounding); the default theme (or random), the enabled themes and the switcher; the message inbox; analytics and visitors; privacy mode and retention; versions with restore. Layout, motion and shaders stay in code.
- Analytics are first-party and collected behind a first-visit notice with a Decline button (Do Not Track counts as a decline); no raw IP address is stored and there are no third-party trackers. The owner can switch to opt-in or off.
- No image upload in v1 (project covers are generated per theme); one owner with one password, no multi-user accounts. The Keystone mark never changes.
- Undecided: whether a read-only demo of the admin is shown to visitors.

## Brand Commitments

The Keystone mark (white A with a cobalt block, `assets/images/mark.svg`) must not change. Owner allows colour changes. Brand name: "Ahmed Alashwal" / "أحمد الأشول".

## Evidence on Hand

Eight projects, skills, a work and education log, courses and languages in `lib/default-content.mjs`. The price guide PDF was withdrawn from the site on 2026-10-27 and is no longer served or linked. No testimonials, client logos, photos or screenshots exist and none may be invented. The personal photo was removed on purpose.

## Product Principles

1. Every claim links to a project that proves it; no invented numbers.
2. Arabic is a first-class language, not a translation.
3. The owner controls the content; the site never needs a code change for a price or a project.
4. Fast and accessible beats flashy: motion explains, and always has a reduced-motion path.

## Accessibility & Inclusion

WCAG AA contrast in both languages, keyboard operable, reduced-motion respected, usable at 360 px and on low-power phones with slow networks.
