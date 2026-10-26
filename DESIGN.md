---
version: alpha
name: alashwal-shell-and-admin
description: >-
  The design system of Ahmed Alashwal's site shell and admin dashboard. Operate mode: calm, dense and
  fast, built for one owner editing bilingual content. A neutral dark and light pair that follows the
  system setting (with a manual toggle), hairlines instead of shadows, and one chromatic accent, cobalt,
  reserved for the primary action, the focus ring, the active rail item and the Keystone mark's block.
  System sans for English and Arabic with a monospace for ids, paths and numbers, 8px grid, 6px and
  10px radii, one shadow for floating layers only. The nine visitor themes keep their own palettes
  (listed under Themes); the shell pill and the admin are the only surfaces this system styles.

colors:
  primary: "#2F5FD0"
  primary-strong: "#2451C7"
  primary-bright: "#6E95F0"
  on-primary: "#FFFFFF"
  tile: "#0B1628"
  tile-ink: "#F2F5FA"
  shadow-ink: "#05070D"
  dark-canvas: "#0F1218"
  dark-surface-1: "#161A22"
  dark-surface-2: "#1D222C"
  dark-surface-3: "#262C38"
  dark-hairline: "#2A303C"
  dark-hairline-strong: "#3C4454"
  dark-ink: "#E9EDF3"
  dark-ink-muted: "#B6BECC"
  dark-ink-subtle: "#8C96A8"
  dark-ink-tertiary: "#667082"
  dark-primary-wash: "#1A2747"
  dark-ok: "#4CC38A"
  dark-warn: "#E3A94B"
  dark-danger: "#FF7B85"
  light-canvas: "#F3F5F8"
  light-surface-1: "#FFFFFF"
  light-surface-2: "#EDF0F5"
  light-surface-3: "#E2E7EF"
  light-hairline: "#DCE1EA"
  light-hairline-strong: "#C2C9D6"
  light-ink: "#131821"
  light-ink-muted: "#394353"
  light-ink-subtle: "#586377"
  light-ink-tertiary: "#8A93A4"
  light-primary-wash: "#E5ECFB"
  light-ok: "#146B45"
  light-warn: "#855400"
  light-danger: "#B42A36"

typography:
  title-lg:
    fontFamily: 'system-ui, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif'
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: -0.2px
  title:
    fontFamily: 'system-ui, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif'
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: 0
  body:
    fontFamily: 'system-ui, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif'
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  body-sm:
    fontFamily: 'system-ui, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif'
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: 0
  label:
    fontFamily: 'system-ui, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif'
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 0
  button:
    fontFamily: 'system-ui, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif'
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0
  stat:
    fontFamily: 'system-ui, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif'
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: -0.4px
  mono:
    fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, monospace'
    fontSize: 12.5px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0

rounded:
  sm: 6px
  md: 10px
  pill: 999px

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
  control: 36px
  touch: 44px
  rail: 232px
  bar: 56px

components:
  top-bar:
    backgroundColor: "{colors.dark-surface-1}"
    textColor: "{colors.dark-ink}"
    typography: "{typography.body}"
    height: "{spacing.bar}"
  top-bar-light:
    backgroundColor: "{colors.light-surface-1}"
    textColor: "{colors.light-ink}"
    typography: "{typography.body}"
    height: "{spacing.bar}"
  keystone-tile:
    backgroundColor: "{colors.tile}"
    textColor: "{colors.tile-ink}"
    rounded: "{rounded.sm}"
    size: "{spacing.touch}"
  rail:
    backgroundColor: "{colors.dark-surface-1}"
    textColor: "{colors.dark-ink-muted}"
    typography: "{typography.body}"
    width: "{spacing.rail}"
  rail-light:
    backgroundColor: "{colors.light-surface-1}"
    textColor: "{colors.light-ink-muted}"
    typography: "{typography.body}"
    width: "{spacing.rail}"
  rail-item-active:
    backgroundColor: "{colors.dark-primary-wash}"
    textColor: "{colors.primary-bright}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    height: "{spacing.control}"
  rail-item-active-light:
    backgroundColor: "{colors.light-primary-wash}"
    textColor: "{colors.primary-strong}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    height: "{spacing.control}"
  card:
    backgroundColor: "{colors.dark-surface-1}"
    textColor: "{colors.dark-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 16px
  card-light:
    backgroundColor: "{colors.light-surface-1}"
    textColor: "{colors.light-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 16px
  card-meta:
    backgroundColor: "{colors.dark-surface-1}"
    textColor: "{colors.dark-ink-subtle}"
    typography: "{typography.body-sm}"
  card-meta-light:
    backgroundColor: "{colors.light-surface-1}"
    textColor: "{colors.light-ink-subtle}"
    typography: "{typography.body-sm}"
  stat-value:
    backgroundColor: "{colors.dark-surface-1}"
    textColor: "{colors.dark-ink}"
    typography: "{typography.stat}"
  stat-value-light:
    backgroundColor: "{colors.light-surface-1}"
    textColor: "{colors.light-ink}"
    typography: "{typography.stat}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    height: "{spacing.control}"
  button-primary-hover:
    backgroundColor: "{colors.primary-strong}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    height: "{spacing.control}"
  button-secondary:
    backgroundColor: "{colors.dark-surface-2}"
    textColor: "{colors.dark-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    height: "{spacing.control}"
  button-secondary-light:
    backgroundColor: "{colors.light-surface-2}"
    textColor: "{colors.light-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    height: "{spacing.control}"
  button-danger:
    backgroundColor: "{colors.dark-surface-2}"
    textColor: "{colors.dark-danger}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
  button-danger-light:
    backgroundColor: "{colors.light-surface-2}"
    textColor: "{colors.light-danger}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
  button-disabled:
    backgroundColor: "{colors.dark-surface-2}"
    textColor: "{colors.dark-ink-tertiary}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
  text-input:
    backgroundColor: "{colors.dark-canvas}"
    textColor: "{colors.dark-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    height: "{spacing.control}"
  text-input-light:
    backgroundColor: "{colors.light-surface-1}"
    textColor: "{colors.light-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    height: "{spacing.control}"
  field-error:
    backgroundColor: "{colors.dark-canvas}"
    textColor: "{colors.dark-danger}"
    typography: "{typography.body-sm}"
  field-error-light:
    backgroundColor: "{colors.light-canvas}"
    textColor: "{colors.light-danger}"
    typography: "{typography.body-sm}"
  badge-ok:
    backgroundColor: "{colors.dark-surface-2}"
    textColor: "{colors.dark-ok}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
  badge-ok-light:
    backgroundColor: "{colors.light-surface-2}"
    textColor: "{colors.light-ok}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
  badge-warn:
    backgroundColor: "{colors.dark-surface-2}"
    textColor: "{colors.dark-warn}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
  badge-warn-light:
    backgroundColor: "{colors.light-surface-2}"
    textColor: "{colors.light-warn}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
  badge-danger:
    backgroundColor: "{colors.dark-surface-2}"
    textColor: "{colors.dark-danger}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
  badge-danger-light:
    backgroundColor: "{colors.light-surface-2}"
    textColor: "{colors.light-danger}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
  table-head:
    backgroundColor: "{colors.dark-surface-2}"
    textColor: "{colors.dark-ink-muted}"
    typography: "{typography.label}"
  table-head-light:
    backgroundColor: "{colors.light-surface-2}"
    textColor: "{colors.light-ink-muted}"
    typography: "{typography.label}"
  table-row:
    backgroundColor: "{colors.dark-surface-1}"
    textColor: "{colors.dark-ink}"
    typography: "{typography.body}"
  table-row-light:
    backgroundColor: "{colors.light-surface-1}"
    textColor: "{colors.light-ink}"
    typography: "{typography.body}"
  mono-id:
    backgroundColor: "{colors.dark-surface-2}"
    textColor: "{colors.dark-ink-muted}"
    typography: "{typography.mono}"
    rounded: "{rounded.sm}"
  mono-id-light:
    backgroundColor: "{colors.light-surface-2}"
    textColor: "{colors.light-ink-muted}"
    typography: "{typography.mono}"
    rounded: "{rounded.sm}"
  dialog:
    backgroundColor: "{colors.dark-surface-2}"
    textColor: "{colors.dark-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 24px
  dialog-light:
    backgroundColor: "{colors.light-surface-1}"
    textColor: "{colors.light-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 24px
  toast:
    backgroundColor: "{colors.dark-surface-3}"
    textColor: "{colors.dark-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
  toast-light:
    backgroundColor: "{colors.tile}"
    textColor: "{colors.tile-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
  link:
    backgroundColor: "{colors.dark-surface-1}"
    textColor: "{colors.primary-bright}"
    typography: "{typography.body}"
  link-light:
    backgroundColor: "{colors.light-surface-1}"
    textColor: "{colors.primary-strong}"
    typography: "{typography.body}"
  shell-pill:
    backgroundColor: "{colors.tile}"
    textColor: "{colors.tile-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "{spacing.touch}"
  shell-pill-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "{spacing.touch}"
---

## Overview

An operating console, not a showcase. The admin is used by one person, often on a phone, to change
words and prices and to read numbers. It should feel like a well-kept instrument: quiet surfaces, tight
rhythm, every control where the hand expects it, and nothing animated that does not explain a change.

**Key Characteristics:**
- Neutral dark and light pair. The page follows `prefers-color-scheme`; a toggle in the rail stores an explicit choice in `localStorage`.
- Hierarchy comes from the surface ladder (canvas, surface-1, surface-2, surface-3) and 1px hairlines. Shadow exists only on floating layers.
- One accent, cobalt `#2F5FD0`. It marks what can be pressed now (Publish and other primary actions), where you are (active rail item) and where the keyboard is (focus ring).
- Bilingual by construction: logical CSS properties everywhere, `dir` flips the whole layout, Arabic gets more line height and is never letter-spaced.
- Dense but touchable: 36px controls with a mouse, 44px controls on touch and on phones.
- Tabular numerals on every number so prices, counts and times align.
- The Keystone mark stays exactly as drawn (path, rect, colours) and always sits on the ink tile `#0B1628`.

## Colors

All colours are tokens; code reads them as `--color-*` from `admin/css/tokens.css` (generated from this
file) and maps them to semantic variables (`--bg`, `--surface-1`, `--ink`) with `light-dark()`. Never write a hex value in a stylesheet.

### Brand & Accent
- **primary** `#2F5FD0`: fill of the primary button, the toggle track when on, the Keystone block, the drop indicator when reordering.
- **primary-strong** `#2451C7`: hover and pressed fill of the primary button; accent text and links on light surfaces (contrast 6.8:1 on white).
- **primary-bright** `#6E95F0`: accent text, links and the focus ring on dark surfaces.
- **on-primary** `#FFFFFF`: text on the primary fill (5.7:1).
- **tile** `#0B1628` and **tile-ink** `#F2F5FA`: the ink tile behind the Keystone mark, the shell pill, and the toast on light mode.
- **shadow-ink** `#05070D`: only as the base of the one floating shadow and the dialog scrim, mixed with transparency in CSS.

### Surface
Dark: **dark-canvas** page, **dark-surface-1** rail, top bar and cards, **dark-surface-2** inputs on cards, hover rows, table heads and dialogs, **dark-surface-3** toasts and the pressed state. **dark-hairline** (1px dividers, card borders) and **dark-hairline-strong** (input borders, hover borders).
Light mirrors it: **light-canvas**, **light-surface-1** (white cards), **light-surface-2**, **light-surface-3**, **light-hairline**, **light-hairline-strong**. **dark-primary-wash** and **light-primary-wash** tint the active rail item.

Token map for the steps that no single component names: hairlines `{colors.dark-hairline}` and `{colors.light-hairline}`; stronger input and hover borders `{colors.dark-hairline-strong}` and `{colors.light-hairline-strong}`; the pressed and inset step in light mode `{colors.light-surface-3}`; disabled and placeholder text in light mode `{colors.light-ink-tertiary}`; the base of the single floating shadow and the dialog scrim `{colors.shadow-ink}`.

### Text
**ink** (primary text), **ink-muted** (secondary text and table heads), **ink-subtle** (hints, captions, timestamps; 4.5:1 or better on every surface it sits on), **ink-tertiary** (disabled only; exempt from contrast, never carries meaning alone). Each exists as `dark-*` and `light-*`.

### Semantic
**ok**, **warn**, **danger** in dark and light variants, used as text and 1px outlines on a tinted surface (`color-mix` at 14% over the surface). Colour is never the only signal: every status has a word or an icon next to it.

## Typography

### Font Family
System stacks only (the admin runs under a CSP that allows no external fonts):
`system-ui, "Segoe UI", Tahoma, "Noto Sans Arabic", sans-serif` and `ui-monospace, "Cascadia Mono", Consolas, monospace`.

### Hierarchy
| Token | Size / weight / leading | Use |
|---|---|---|
| title-lg | 20 / 600 / 1.3 | page title |
| title | 16 / 600 / 1.35 | card and dialog titles |
| body | 14 / 400 / 1.5 | default text, inputs, table cells |
| body-sm | 13 / 400 / 1.45 | hints, errors, secondary lines |
| label | 12 / 600 / 1.3 | field labels, table heads, badges |
| button | 14 / 600 / 1.2 | buttons and rail items |
| stat | 28 / 600 / 1.1 | key numbers, tabular |
| mono | 12.5 / 500 / 1.4 | ids, paths, file sizes |

### Principles
- `font-variant-numeric: tabular-nums` on the whole app.
- Arabic text uses line height 1.75 and zero letter spacing; inputs that hold Arabic carry `dir="rtl"` and `lang="ar"` whatever the interface language is.
- Sentence case. No uppercase transforms (they break Arabic and add nothing).

### Note on Font Substitutes
There are none: the system stacks are the design. Theme pages load their own faces; the admin never does.

## Layout

### Spacing System
8px grid with a 4px half step: `xxs` 4, `xs` 8, `sm` 12, `md` 16, `lg` 24, `xl` 32, `xxl` 48. Sizes: `control` 36 (mouse), `touch` 44 (touch and phones), `bar` 56 (top bar), `rail` 232.

### Grid & Container
Desktop: rail (232) + main column; main content has a 960px measure and centres in the free space. With the preview open the preview takes a resizable side panel (default 420px, min 320px, max 60% of the window) on the inline-end side. Phones: single column, top bar, bottom action bar, navigation in a drawer.

### Whitespace Philosophy
Dense inside a card (12px gaps), generous between cards (16px to 24px). A form row is label, control, hint; one blank 8px between rows.

## Elevation & Depth

| Level | Treatment | Use |
|---|---|---|
| 0 | canvas | page background |
| 1 | surface-1 + 1px hairline | rail, top bar, cards |
| 2 | surface-2 | inputs on cards, hover rows, table heads |
| 3 | surface-2 or surface-1 + the floating shadow | dialogs, toasts, drawer, preview overlay |

One shadow only: `0 8px 24px` of `shadow-ink` at 45%. Nothing else casts a shadow. Dark mode relies on the surface ladder; light mode on hairlines.

### Decorative Depth
None. No gradients, blurs, glass or glow.

## Shapes

### Border Radius Scale
| Token | Value | Use |
|---|---|---|
| sm | 6px | buttons, inputs, rail items, chips, the ink tile |
| md | 10px | cards, dialogs, toasts, panels |
| pill | 999px | badges, switches, the shell pill |

Icons are 1.75px stroke line icons on a 24 grid, drawn inline (no icon font, no images).

## Components

- **Top bar** (`top-bar`): Keystone mark on the ink tile, view title, then undo, redo, save state chip, language toggle, Preview toggle and the Publish button. On phones the actions move to a fixed bottom bar.
- **Rail** (`rail`, `rail-item-active`): grouped view links, 36px rows (44px on touch); the active row gets the primary wash, accent text and a 3px accent bar on the inline-start edge. Footer: colour scheme toggle and Sign out.
- **Card** (`card`, `card-meta`): the only container. Header row with title and optional actions; body; no nested cards.
- **Buttons**: primary (one per view region), secondary, danger (text in danger colour, confirms before acting), ghost (icon buttons). Pressed state darkens one step; disabled uses ink-tertiary and `not-allowed`.
- **Inputs** (`text-input`, `field-error`): label above, hint and error below. Error = danger border plus text, announced through `aria-describedby`. English and Arabic fields sit side by side on wide screens and stack on phones.
- **Switch**: 36 by 20 track, primary when on, with a text label; role `switch`.
- **List editor**: rows with a drag handle, move up and down, duplicate and delete buttons; an insertion line in primary while dragging.
- **Table** (`table-head`, `table-row`): header on surface-2, rows on surface-1, hairline separators, numeric columns end-aligned and tabular; below 640px rows become labelled stacked cards.
- **Badge** (`badge-ok`, `badge-warn`, `badge-danger`): pill with a word; neutral and accent variants use surface-3 and the wash.
- **Dialog** (`dialog`): native `<dialog>`, focus trapped by the browser, Escape closes, scrim of shadow-ink at 60%.
- **Toast** (`toast`): bottom, stacked, 4.5s (8s for errors), `role=status`/`alert`, dismissible.
- **Empty, loading and error states**: every async surface has all three. Loading is a skeleton with the final shape; empty explains what to do next; error says what failed and offers Retry.
- **Shell pill** (`shell-pill`, `shell-pill-active`): the visitor-facing floating pill; ink tile surface, near-white text, the active control in primary. It stays 72px clear of the page bottom and does not use theme colours.

## Do's and Don'ts

### Do
- Use the primary accent for exactly three things: the primary action, the focus ring, the active navigation item (plus the Keystone block and a drop indicator).
- Give every interactive element a visible `:focus-visible` ring (2px accent, 2px offset) and a hit area of at least 36px with a mouse and 44px on touch.
- Use logical properties (`margin-inline-start`, `inset-inline-end`, `text-align: start`) so the layout mirrors in Arabic; mirror directional icons.
- Build each async surface with loading, empty and error states.
- Respect `prefers-reduced-motion`: transitions drop to near zero and nothing slides.
- Use `textContent` and attributes to place data in the DOM; the admin never sets `innerHTML` with data.

### Don't
- Don't introduce a second chromatic accent, gradients, glass, glow or decorative illustration.
- Don't use the accent as a card fill, a section background or body text colour.
- Don't write hex values, `font-family` lists or `px` radii outside `tokens.css`; regenerate the tokens instead.
- Don't signal state with colour alone, don't use uppercase transforms, don't letter-space Arabic.
- Don't add a shadow to cards, inputs or buttons; the floating layers own the shadow.
- Don't load fonts, scripts, styles or images from another origin, and don't add inline scripts or inline event handlers (the CSP forbids them).
- Don't use em or en dashes in any visible string.

## Responsive Behavior

### Breakpoints
| Name | Rule | Layout |
|---|---|---|
| phone | up to 759px | top bar, bottom action bar, drawer navigation, one column, preview as a full-screen overlay |
| tablet | 760px to 999px | rail visible, preview as an overlay panel |
| desktop | 1000px and up | rail, main, resizable preview side panel |

### Touch Targets
Controls are 36px with a fine pointer and 44px with a coarse pointer or on phones. Hit areas of icon buttons are padded to the same size.

### Collapsing Strategy
Rail to drawer, top-bar actions to the bottom bar, side-by-side language fields to stacked, tables to labelled cards, preview panel to overlay. Nothing scrolls horizontally at 360px.

## Themes

The nine visitor themes are standalone pages with their own palettes; this system does not restyle them. Their identity colours (from `shared/themes.js`, which is the source of truth) are recorded here so the admin can draw swatches and so a new theme starts from a known contrast pair. Each theme additionally exposes 3 to 6 editable colour tokens through `THEME_TOKENS` in its `ui.js`.

| Order | Id | Name | accent | bg | fg |
|---|---|---|---|---|---|
| 1 | ledger | Live Ledger | #2F5FD0 | #EEF2F9 | #0B1628 |
| 2 | guilloche | Security Print | #6E95F0 | #060B18 | #E6EEFF |
| 3 | bench | Signal Bench | #6E95F0 | #07090D | #DCE6F7 |
| 4 | cinematic | Cobalt Cinema | #2F5FD0 | #05070D | #F2F5FA |
| 5 | blueprint | Cyanotype Plate | #EAF1FF | #0F3A9A | #EAF1FF |
| 6 | broadside | Broadside Poster | #2F5FD0 | #ECEEF2 | #0A0C10 |
| 7 | desktop | Desktop OS | #5B8DEF | #16264A | #F2F5FA |
| 8 | neon | Neon Sign | #4D86FF | #0A0C14 | #EAF0FF |
| 9 | aurora | Quiet Aurora | #8B7BE8 | #F6F7FB | #2B3446 |

The default theme is `cinematic`. The Keystone mark is identical in every theme; on light backgrounds it sits on the ink tile.

## Iteration Guide

1. Need a colour, size or radius the system lacks: add it to the front matter, run `python scripts/design_md.py check DESIGN.md`, regenerate `admin/css/tokens.css`, then use the variable.
2. New component: add a recipe (dark and `-light` variant when the surfaces differ) built only from `{token}` references and write its states here.
3. Run `python scripts/design_md.py audit admin --design DESIGN.md` before finishing; zero drift is the bar.

## Known Gaps

- Charts (inline SVG) have no documented palette beyond the accent, ink-subtle and hairline; derive series colours by varying lightness of the accent and add dash patterns, never new hues.
- Reordering by drag uses pointer events (mouse, pen and touch) on the grip; the move buttons and the arrow keys on the grip are the accessible paths. There is no multi-select or cross-list drag.
- The shell's command palette and contact modal are styled by the shell with the same tokens but are not specified as components here.
