#!/usr/bin/env node
/**
 * Builds config.js from .env, or from the host's environment variables.
 *
 * Local:  .env          → config.js
 * Host:   process.env   → config.js   (Vercel/Netlify/Pages inject at build)
 *
 * .env            → local only, never uploaded (see .assetsignore)
 * config.js       → generated, loaded by the browser
 *
 * Usage: npm run build
 */

import {
    readFileSync,
    writeFileSync,
    existsSync,
    copyFileSync,
    cpSync,
    mkdirSync,
    rmSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = join(ROOT, '.env');
const ENV_EXAMPLE_FILE = join(ROOT, '.env.example');
const OUT_FILE = join(ROOT, 'config.js');
const PUBLIC_DIR = join(ROOT, 'public');

/**
 * The only files that ship. Mirrors the "Public" column in CONFIG.md.
 * Everything else (scripts/, sheet-format/, .env*, *.md) stays out of the build.
 */
const PUBLIC_FILES = [
    'index.html',
    'style.css',
    'main.js',
    'sw.js',
    'config.js',
    'manifest.json',
    'robots.txt',
];

const PUBLIC_DIRS = ['assets'];

// Local-only asset folders that must never be deployed.
const PUBLIC_DIR_EXCLUDES = ['fetched-images'];

/** Values the build understands. Anything else is ignored. */
const ENV_KEYS = [
    'RESTAURANT_PHONE',
    'SHEET_ID',
    'SHEET_HOST',
    'MENU_TAB',
    'BANNERS_TAB',
    'BRANCHES_TAB',
    'SOCIAL_TAB',
    'STATUS_TAB',
    'SETTINGS_TAB',
    'REGISTER_ORDER_URL',
];

/** True on Vercel/Netlify/Cloudflare Pages/any CI — there is no .env there. */
const IS_HOSTED_BUILD = ['VERCEL', 'NETLIFY', 'CF_PAGES', 'CI'].some(
    (key) => process.env[key]
);

function envFromProcess() {
    const env = {};
    for (const key of ENV_KEYS) {
        const value = process.env[key];
        if (value != null && value !== '') env[key] = value;
    }
    return env;
}

function parseEnv(source) {
    const env = {};
    for (const rawLine of source.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;

        const eq = line.indexOf('=');
        if (eq === -1) continue;

        const key = line.slice(0, eq).trim().replace(/^export\s+/, '');
        let value = line.slice(eq + 1).trim();

        const quoted =
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"));
        if (quoted) {
            value = value.slice(1, -1);
        } else {
            const hash = value.indexOf(' #');
            if (hash !== -1) value = value.slice(0, hash).trim();
        }

        if (key) env[key] = value;
    }
    return env;
}

function fail(message) {
    console.error(`\n✖ ${message}\n`);
    process.exit(1);
}

if (!existsSync(ENV_FILE) && !IS_HOSTED_BUILD) {
    if (!existsSync(ENV_EXAMPLE_FILE)) {
        fail('No .env file found, and no .env.example to copy from.');
    }
    copyFileSync(ENV_EXAMPLE_FILE, ENV_FILE);
    console.log('ℹ No .env found — created one from .env.example.');
    console.log('  Fill in your values in .env, then run: npm run build again.\n');
}

// .env wins locally; the host's env vars win when there is no .env.
const env = existsSync(ENV_FILE)
    ? parseEnv(readFileSync(ENV_FILE, 'utf8'))
    : {
          ...(existsSync(ENV_EXAMPLE_FILE)
              ? parseEnv(readFileSync(ENV_EXAMPLE_FILE, 'utf8'))
              : {}),
          ...envFromProcess(),
      };

if (!existsSync(ENV_FILE)) {
    console.log('ℹ No .env file — using the environment variables from the host.');
}

const CONFIG_SOURCE = existsSync(ENV_FILE) ? '.env' : 'host environment variables';

const required = ['SHEET_ID'];
const missing = required.filter((key) => !env[key] || env[key] === 'your_google_sheet_id');
if (missing.length) {
    fail(
        IS_HOSTED_BUILD
            ? `Missing required value(s): ${missing.join(', ')}. Add them to your host's ` +
                  'Environment Variables (Vercel → Project → Settings → Environment Variables), ' +
                  'then redeploy.'
            : `Missing required value(s) in .env: ${missing.join(', ')}.`
    );
}

const sheetHost = (env.SHEET_HOST || 'https://opensheet.elk.sh').replace(/\/+$/, '');
const sheetId = env.SHEET_ID.trim();

if (sheetId === 'your_google_sheet_id') {
    fail(
        IS_HOSTED_BUILD
            ? 'SHEET_ID is still the placeholder. Set the real sheet ID in your host environment variables.'
            : 'SHEET_ID in .env is still the placeholder. Set it to your real sheet ID.'
    );
}

if (!/^[A-Za-z0-9_-]+$/.test(sheetId)) {
    fail(`SHEET_ID looks invalid: "${sheetId}". Use only the ID between /d/ and /edit.`);
}

const tabs = {
    MENU_TAB: env.MENU_TAB || 'Menu',
    BANNERS_TAB: env.BANNERS_TAB || 'Banners',
    BRANCHES_TAB: env.BRANCHES_TAB || 'Branches',
    SOCIAL_TAB: env.SOCIAL_TAB || 'Social',
    STATUS_TAB: env.STATUS_TAB || 'Status',
    SETTINGS_TAB: env.SETTINGS_TAB || 'Settings',
};

const sheetUrl = (tab) => `${sheetHost}/${sheetId}/${encodeURIComponent(tab)}`;

const config = {
    RESTAURANT_PHONE: (env.RESTAURANT_PHONE || '').trim(),
    API_URL: sheetUrl(tabs.MENU_TAB),
    BANNERS_API_URL: sheetUrl(tabs.BANNERS_TAB),
    BRANCHES_API_URL: sheetUrl(tabs.BRANCHES_TAB),
    SOCIAL_API_URL: sheetUrl(tabs.SOCIAL_TAB),
    STATUS_API_URL: sheetUrl(tabs.STATUS_TAB),
    SETTINGS_API_URL: sheetUrl(tabs.SETTINGS_TAB),
    REGISTER_ORDER_URL: (env.REGISTER_ORDER_URL || '').trim(),
};

const output = `/* AUTO-GENERATED FILE — do not edit.
 * Source: ${CONFIG_SOURCE} (never committed). Regenerate with: npm run build
 */
window.__APP_CONFIG__ = Object.freeze(${JSON.stringify(config, null, 2)});
`;

writeFileSync(OUT_FILE, output, 'utf8');

/** Rebuild public/ from scratch so it always matches the current config.js. */
function buildPublicDir() {
    rmSync(PUBLIC_DIR, { recursive: true, force: true });
    mkdirSync(PUBLIC_DIR, { recursive: true });

    let files = 0;

    for (const file of PUBLIC_FILES) {
        const src = join(ROOT, file);
        if (!existsSync(src)) continue;
        copyFileSync(src, join(PUBLIC_DIR, file));
        files++;
    }

    for (const dir of PUBLIC_DIRS) {
        const src = join(ROOT, dir);
        if (!existsSync(src)) continue;

        cpSync(src, join(PUBLIC_DIR, dir), {
            recursive: true,
            filter: (path) => {
                const name = path.slice(src.length).replace(/^[/\\]/, '').split(/[/\\]/)[0];
                return !PUBLIC_DIR_EXCLUDES.includes(name);
            },
        });
        files++;
    }

    return files;
}

const published = buildPublicDir();

console.log(`✔ public/ rebuilt (${published} entries)`);
console.log(`✔ config.js generated from ${CONFIG_SOURCE}`);
console.log(`  RESTAURANT_PHONE : ${config.RESTAURANT_PHONE}`);
console.log(`  API_URL          : ${config.API_URL}`);
console.log(`  BANNERS/Branches : ${config.BANNERS_API_URL} | ${config.BRANCHES_API_URL}`);
console.log(`  SOCIAL/Status    : ${config.SOCIAL_API_URL} | ${config.STATUS_API_URL}`);
console.log(`  SETTINGS         : ${config.SETTINGS_API_URL}`);
console.log(`  REGISTER_ORDER   : ${config.REGISTER_ORDER_URL ? 'set' : 'empty (disabled)'}`);
