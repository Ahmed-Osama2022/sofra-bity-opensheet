# Configuration via `.env`

All environment-specific values live in `.env`. The browser never loads `.env`; a build step bakes the values into `config.js`, which is the only config file that ships.

```
.env  ──(npm run build)──►  config.js  ──►  window.__APP_CONFIG__  ──►  main.js
(not served)                 (served)
```

## Setup

```bash
cp .env.example .env    # optional: npm run build creates it automatically if missing
# edit .env
npm run build           # regenerate config.js
npm run preview         # http://localhost:8080  (.env is blocked, like real hosting)
```

## Hosted builds (Vercel / Netlify / Cloudflare Pages)

`.env` is gitignored, so it does not exist on the build machine. The build script
then reads the **environment variables from the host** instead, and never writes
a `.env` there.

Add these in the host dashboard (Vercel → Project → Settings → Environment
Variables), for **all** environments (Production, Preview, Development):

| Key | Required |
|---|---|
| `SHEET_ID` | **yes** |
| `REGISTER_ORDER_URL` | no |
| `SHEET_HOST`, `MENU_TAB`/`*_TAB`, `RESTAURANT_PHONE` | no (defaults are used) |

The build fails with a clear message if `SHEET_ID` is missing or still the
placeholder.

## Variables

| Key | Used for |
|---|---|
| `RESTAURANT_PHONE` | **Optional** fallback only. Live numbers come from the sheet `Settings` tab (`Phone`, `WhatsApp`). |
| `SHEET_ID` | Google Sheet ID |
| `SHEET_HOST` | opensheet proxy base URL (default `https://opensheet.elk.sh`) |
| `MENU_TAB`, `BANNERS_TAB`, `BRANCHES_TAB`, `SOCIAL_TAB`, `STATUS_TAB`, `SETTINGS_TAB` | Tab names in the sheet |
| `REGISTER_ORDER_URL` | Apps Script web app for order registration (optional) |

### Sheet `Settings` tab (live values)

| Key | Used for |
|---|---|
| `Phone` | Header call button + item-modal call button (`tel:`) |
| `WhatsApp` | WhatsApp order messages (falls back to `Phone` if empty) |
| `MapURL` | Header location button (hidden while empty) |

The page reads this tab on every load (`fetchSettings()`), so changing a number in the sheet updates the site without redeploying.

`API_URL`, `BANNERS_API_URL`, `BRANCHES_API_URL`, `SOCIAL_API_URL`, `STATUS_API_URL`, `SETTINGS_API_URL` are **derived** — don't edit them anywhere but the build script.

## What gets deployed

`npm run build` writes `config.js` **and** copies the public files into `public/`.
That folder is the deploy artifact — point your host at it and nothing else ships.

| Public (inside `public/`) | Private (never upload) |
|---|---|
| `index.html` | `.env` |
| `style.css` | `.env.example` |
| `main.js`, `sw.js` | `scripts/` |
| `config.js` | `package.json` |
| `manifest.json` | `sheet-format/` |
| `robots.txt` | `*.md`, `*.xlsx`, `*.csv` |
| `assets/` | `.git/`, `node_modules/` |

`vercel.json` sets `outputDirectory: "public"` (Vercel's default for a static
project, made explicit). `.assetsignore` enforces the same list for Cloudflare
Workers static assets. The included `npm run preview` server applies the same
rules to the repo root, so you can confirm `.env` returns 404.

## Security reality check

This is a **static front-end app**. Anything the browser needs is visible to users:

- `.env` is not served — good.
- `config.js` **is** public, so `SHEET_ID`, the fallback phone and the Apps Script URL can be read with DevTools.
- The live phone numbers live in the public Google Sheet, so they are public by design.

That is unavoidable for client-side values, and it's why they must never be real secrets (API keys, passwords). If you ever need a true secret (e.g. a private API key), keep it in a Cloudflare Worker `env` binding and proxy the request server-side — it must never reach `config.js`.

## Deployment reminder

After changing `.env`, always run `npm run build` before uploading. If you deploy from git, add `npm run build` as the build command (`config.js` is gitignored because it is generated).

## PWA assets

The installable PWA needs a logo + icon set. When the logo (or any PWA asset) changes, run:

```bash
npm run pwa:assets
# or with a different source logo / background:
node scripts/regenerate-pwa-assets.mjs --logo path/to/logo.png --bg "#FDECF2"
```

It regenerates `favicon.ico`, `apple-touch-icon.png`, the 192/512 `any` icons, the 192/512 `maskable` icons and `placeholder.png`, then bumps `CACHE_VERSION` in `sw.js` so installed clients refresh. Requires ImageMagick.

Add `--no-cache-bump` to skip the service-worker version bump.

PWA files: `manifest.json`, `sw.js`, the `assets/icon-*` set, and the install banner in `index.html`/`main.js`.
