# Sofra Bity · سفرة بيتي

<img src="./assets/brand-logo.png" alt="Sofra Bity logo" width="120" align="right" />

An Arabic-first (RTL) restaurant menu and ordering **PWA** built with plain HTML, CSS and JavaScript.
All content — menu, banners, branches, social links, contact details and order statuses — comes from a
**Google Sheet**. The site is static: customers build a cart and send the order to the restaurant over
**WhatsApp**; an optional Apps Script endpoint records orders in the sheet for status tracking.

- **Brand:** Sofra Bity / سفرة بيتي
- **Palette:** maroon `#9A172B`, gold `#B8913F`, cream `#FAF7F1`
- **Stack:** HTML, CSS, vanilla JS, Google Sheets/opensheet, WhatsApp deep links, PWA

## Features

- Menu loaded from a Google Sheet: categories, prices, sale prices, images, badges, availability.
- Live search and category filtering.
- Promo banner carousel (autoplay, dots, arrows, swipe).
- Item modal with quantity picker, size/variant selection and a call button.
- Cart with quantity controls, per-item notes and persisted state.
- Two order types: **WhatsApp order** and **pickup order** (name, phone, notes).
- Order history (last 10) with one-tap reorder.
- Order tracking by ID, with a visual progress tracker.
- Favorites, branches selector, live phone/WhatsApp/map settings.
- Installable PWA with offline app shell and install prompt.
- Responsive RTL layout, Cairo font, optional GA4 events.

## Architecture

```text
┌──────────────────────────┐
│       Google Sheet       │
│ Menu · Banners · Branches│
│ Social · Status · Settings│
└────────────┬─────────────┘
             │ read-only JSON via opensheet.elk.sh
             ▼
┌──────────────────────────┐      wa.me deep link      ┌───────────────┐
│  Static frontend         │ ────────────────────────► │   WhatsApp    │
│  index.html · style.css  │                           │  (restaurant) │
│  main.js · config.js     │                           └───────────────┘
└────────────┬─────────────┘
             │ optional GET (no-cors)
             ▼
┌──────────────────────────┐
│ Google Apps Script       │ ── appends orders ──► Status tab
└──────────────────────────┘
```

**Read:** each sheet tab is fetched through [opensheet](https://github.com/benborgers/opensheet)
(`https://opensheet.elk.sh/<SHEET_ID>/<TAB>`). No API keys; the sheet must be shared
“Anyone with the link → Viewer”.

**Write:** there is no backend. Orders go to WhatsApp, and the optional Apps Script appends a row to the
`Status` tab so tracking has data.

**Config:** `.env` (or the host's environment variables) is baked into `config.js` at build time as
`window.__APP_CONFIG__`.

## Tech stack

| Layer | Choice |
|---|---|
| Markup / styling | `index.html`, custom `style.css` + Tailwind CDN utilities |
| Behaviour | Vanilla JavaScript, no framework or bundler |
| Data | Google Sheets via opensheet |
| Ordering | WhatsApp `wa.me` links |
| Order recording | Optional Google Apps Script |
| Offline / install | Manifest + service worker |
| Build | Small Node.js scripts, no dependencies |

## Project structure

```text
.
├── index.html                     # App shell, drawers, modals
├── style.css                      # Palette, layout, components
├── main.js                        # All application logic
├── manifest.json                  # PWA metadata and icons
├── sw.js                          # Precache + offline fallback
├── config.js                      # Generated — do not edit
├── .env.example                   # Config template
├── vercel.json / .assetsignore    # Hosting setup
├── assets/                        # Logo, PWA icons, placeholder
├── scripts/
│   ├── build-config.mjs           # .env → config.js + rebuild public/
│   ├── preview.mjs                # Local server (port 8080)
│   └── regenerate-pwa-assets.mjs  # Logo → icons + SW cache bump
├── sheet-format/                  # Local-only templates + Apps Script
├── public/                        # Deploy artifact — generated, gitignored
└── CONFIG.md                      # Detailed configuration notes
```

`public/` is rebuilt from scratch on every `npm run build`; never edit files there.

## Getting started

Requires **Node.js 18+**. ImageMagick is needed only for regenerating PWA icons. There are no
dependencies, so `npm install` is optional.

```bash
cp .env.example .env      # set SHEET_ID at minimum
npm run build             # generate config.js + rebuild public/
npm run preview           # http://localhost:8080
```

The preview server serves the repo root (not `public/`) and blocks `.env`, `scripts/`,
`sheet-format/` and other non-public files, like hosting does.

| Command | What it does |
|---|---|
| `npm run build` | Generates `config.js` and rebuilds `public/` |
| `npm run preview` | Serves the repo root on port `8080` |
| `npm run pwa:assets` | Regenerates icons and bumps the SW cache version |

No test suite, linter or bundler is configured.

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `SHEET_ID` | **yes** | Google Sheet ID |
| `RESTAURANT_PHONE` | no | Fallback phone; `Settings` tab overrides it |
| `SHEET_HOST` | no | opensheet base URL (default `https://opensheet.elk.sh`) |
| `MENU_TAB`, `BANNERS_TAB`, `BRANCHES_TAB`, `SOCIAL_TAB`, `STATUS_TAB`, `SETTINGS_TAB` | no | Tab names |
| `REGISTER_ORDER_URL` | no | Apps Script URL for recording orders |

Generated `config.js` exports `RESTAURANT_PHONE`, the six endpoint URLs and `REGISTER_ORDER_URL`.
It is **public** — never put real secrets in it.

### Live `Settings` tab

| Key | Used for |
|---|---|
| `Phone` | Header/item call buttons (`tel:`) |
| `WhatsApp` | Order destination (falls back to `Phone`) |
| `MapURL` | Header map button; hidden while empty |

Fetched on every load with `cache: 'no-store'`, so sheet changes need no redeploy.

## Google Sheet data model

Import `sheet-format/template.xlsx`, then share it as **Anyone with the link → Viewer**.

| Tab | Purpose | Columns |
|---|---|---|
| `Menu` | Items | `Name, Category, Price, sale_price, Variants, Description, Available, ImageURL, badge` |
| `Banners` | Promo images | `ImageURL` |
| `Branches` | Branch WhatsApp numbers; empty disables the picker | `Name, Phone` |
| `Social` | Social icons; blank URL hides the icon | `Platform, URL` |
| `Status` | Orders + tracking; written by Apps Script | `OrderID, Status, Notes, CustomerName, Phone, OrderType, Items, Total, CustomerNotes, Time` |
| `Settings` | Live values | `Key, Value` |

`Menu` should be the first tab. Menu rules:

- `Available`: `متاح` / `غير متاح` (anything except `غير متاح`/`false`/`no` is available).
- `sale_price`: must be lower than `Price` to show a discount; the Offers tab uses this.
- `Variants`: `صغير:25,وسط:35,كبير:45`; empty means no picker.
- `ImageURL`: a direct image URL; Drive share links do not work. Broken images use `placeholder.png`.
- `badge`: `جديد`/`new`, `الأكثر طلباً`/`popular`, or a value containing `حار`/`spicy`.
- Rows of the same category must be consecutive or section headers repeat.

Order statuses must be one of: `قيد الانتظار`, `جاري التحضير`, `جاهز للاستلام`, `في الطريق`,
`تم التسليم`, `ملغي`. They map to a four-step tracker; `ملغي` shows a cancelled state.

## How the app works

**Boot:** register the service worker and install prompt → fetch social links and settings in parallel →
fetch/normalise the menu → build categories → render → wire search, modal, back-to-top and bottom nav →
restore cart/favorites → fetch banners and branches asynchronously.

**Rendering:** `renderMenu()` filters by category and search, injects cards as HTML strings, and inserts
a section header whenever the category changes (only in “All” without search). Cards use lazy images,
staggered fade-in and skeleton placeholders; unavailable items get an overlay and disabled button.

**Cart:** an array of line items (`name`, original/sale/display price, parsed price, currency, quantity,
notes), merged by name and mirrored to `localStorage` on every change.

**WhatsApp order:** if `Branches` has valid rows, the customer picks a branch first; otherwise the order
goes to `Settings.WhatsApp`. The message contains the order ID, items (with sale info and notes), cart
notes, payment method and total, and opens `https://wa.me/<phone>?text=...`.

**Pickup order:** requires a customer name; optional phone and notes. It sends a pickup-specific message
to `Settings.WhatsApp`.

Both flows generate an order ID (`#1000`–`#9999`), optionally call `registerOrderInSheet(...)`, append to
local history (max 10) and clear the cart.

**Tracking:** fetches the `Status` tab and matches `OrderID` case-insensitively, then renders the status,
staff notes and progress steps. It only works for orders that reached the sheet.

**Other UI:** header call/map buttons, social icons, offers filter (`sale_price > 0 && < price`),
favorites drawer, branches picker, install banner, and optional GA4 events (`trackEvent` no-ops unless
the GA4 snippet in `index.html` is enabled).

## Local storage

| Key | Contents |
|---|---|
| `qr_menu_cart` | Current cart |
| `qr_menu_favorites` | Favorite item names |
| `qr_order_history` | Last 10 orders |
| `sofrabity_install_dismissed_at` | Install-banner dismissal timestamp (7 days) |

Data is per browser/device; nothing syncs.

## Branding and theming

| What | Where |
|---|---|
| Logo / PWA source | `assets/brand-logo.png` |
| Title, meta, theme color | `index.html` `<head>` |
| App name, colors, icons | `manifest.json` |
| Palette and styles | `style.css` `:root` |

```css
:root {
  --bg: #FAF7F1;          /* warm cream */
  --text-1: #2E171B;      /* maroon-black */
  --text-2: #9C8579;      /* warm brown */
  --border: #EEE0D3;      /* sand */
  --brand: #9A172B;       /* maroon */
  --brand-dark: #64161B;
  --brand-gold: #B8913F;  /* gold accent */
  --brand-soft: rgba(154, 23, 43, 0.08);
}
```

The layout is mobile-first, capped at 960px, RTL (`<html lang="ar" dir="rtl">`) and uses Cairo. Tailwind
is loaded from its CDN for utilities; design tokens live in `style.css`.

**Rebuild PWA icons** after changing the logo:

```bash
npm run pwa:assets
# or: node scripts/regenerate-pwa-assets.mjs --logo path/to/logo.png --bg "#FAF7F1"
```

This regenerates the favicon, Apple touch icon, 192/512 `any` and `maskable` icons and
`placeholder.png`, then bumps `CACHE_VERSION` in `sw.js`. Requires ImageMagick;
`--no-cache-bump` skips the version bump.

## PWA and offline behaviour

- `manifest.json`: standalone display, portrait, theme/background colors, icon set.
- `sw.js` precaches the app shell on install.
- Static assets and data requests are **network-first**, with cache as offline fallback, so a deploy is
  picked up without waiting for a version bump.
- Navigations fall back to the cached `index.html`; old caches are deleted on activation.
- Install banner uses `beforeinstallprompt` on Chrome/Edge/Android and manual Safari instructions on iOS;
  dismissal lasts 7 days.
- Service workers require HTTPS or `localhost`.

## Deployment

`npm run build` is the only build step; point the host at `public/`.

- **Vercel:** `vercel.json` sets `buildCommand: "npm run build"` and `outputDirectory: "public"`.
  Add `SHEET_ID` (and optional values) in the project's environment variables.
- **Cloudflare Pages/Workers:** build with `npm run build`, output `public`; `.assetsignore` excludes
  private files.
- **Any static host:** upload the contents of `public/`.

On hosted builds there is no `.env`; the script reads the host's environment variables and fails clearly
if `SHEET_ID` is missing or still a placeholder.

## Security model

This is a client-side app, so everything the browser needs is public:

- `.env` is never served, but `config.js` **is** — sheet ID, fallback phone and Apps Script URL are visible.
- The sheet is public read-only by design; so are the phone numbers in it.
- There is no authentication or payment layer; orders are sent via WhatsApp.
- `registerOrderInSheet()` uses `fetch(..., { mode: 'no-cors' })`, so the page cannot read the response.
- Never store API keys or passwords here; proxy real secrets through a serverless function.
- `Code.gs` includes an optional `SHARED_KEY`; enabling it requires sending `&key=` from `main.js`.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| CSS/JS changes don't appear | Host serves `public/`; run `npm run build`. Also hard-reload and clear the service worker cache. |
| Empty menu / “فشل تحميل البيانات” | Bad `SHEET_ID`, sheet not public, wrong tab names, or stale `config.js`. Check the console. |
| Images broken | Not a direct image URL, or hotlinking blocked. Fallback is `placeholder.png`. |
| Category headers repeat | Category rows are not consecutive. |
| Sale price missing | `sale_price` empty, zero, or not lower than `Price`. |
| Tracking says “not found” | `REGISTER_ORDER_URL` unset, Apps Script not deployed, or order never reached `Status`. |
| PWA icons stale | Run `npm run pwa:assets`, then reload twice / reinstall. |
| Install banner missing | Already installed, dismissed within 7 days, unsupported browser, or not HTTPS. |

## Further documentation

- [`CONFIG.md`](./CONFIG.md) — environment variables, hosted builds, deployment and security.
- `sheet-format/README.md` — sheet template, tab schemas and data rules (**local only**; the whole
  `sheet-format/` folder is gitignored).
- `sheet-format/apps-script/README.md` — order-intake Apps Script setup (same caveat).
