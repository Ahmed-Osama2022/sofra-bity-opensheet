#!/usr/bin/env node
/**
 * Regenerates every PWA raster asset from the brand logo and bumps the
 * service-worker cache so installed clients pick up the new files.
 *
 * Usage:
 *   node scripts/regenerate-pwa-assets.mjs
 *   node scripts/regenerate-pwa-assets.mjs --logo assets/brand-logo.png
 *   node scripts/regenerate-pwa-assets.mjs --bg "#FAF7F1"
 *   node scripts/regenerate-pwa-assets.mjs --no-cache-bump
 *
 * Requires ImageMagick (`magick` or `convert`).
 *
 * Files written:
 *   assets/favicon.ico                   16 / 32 / 48
 *   assets/apple-touch-icon.png          180
 *   assets/icon-192x192.png              any
 *   assets/icon-512x512.png              any
 *   assets/icon-maskable-192x192.png     maskable (72% safe zone)
 *   assets/icon-maskable-512x512.png     maskable (72% safe zone)
 *   assets/placeholder.png               600 (missing-image fallback)
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(ROOT, 'assets');
const SW_FILE = join(ROOT, 'sw.js');
const MANIFEST_FILE = join(ROOT, 'manifest.json');

// ── args ───────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const getArg = (name, fallback = null) => {
    const i = args.indexOf(name);
    return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};

const logoArg = getArg('--logo', 'assets/brand-logo.png');
const bgArg = getArg('--bg', null);
const bumpCache = !args.includes('--no-cache-bump');

const LOGO = resolve(ROOT, logoArg);

function fail(message) {
    console.error(`\n✖ ${message}\n`);
    process.exit(1);
}

if (!existsSync(LOGO)) fail(`Logo not found: ${LOGO}`);

// ── ImageMagick ────────────────────────────────────────────────────────────
function findImageMagick() {
    for (const bin of ['magick', 'convert']) {
        try {
            const version = execFileSync(bin, ['-version'], { encoding: 'utf8' });
            if (/ImageMagick/i.test(version)) return bin;
        } catch {
            /* not installed */
        }
    }
    return null;
}

const IM = findImageMagick();
if (!IM) fail('ImageMagick not found. Install it (e.g. `sudo apt install imagemagick`) and retry.');

// ── helpers ────────────────────────────────────────────────────────────────
const run = (params) => execFileSync(IM, params, { stdio: ['ignore', 'pipe', 'pipe'] });

function toHex(pixel) {
    if (/^#[0-9a-f]{6}$/i.test(pixel)) return pixel.toUpperCase();
    const m = pixel.match(/srgb\((\d+),(\d+),(\d+)\)/i);
    if (!m) return null;
    return (
        '#' +
        [m[1], m[2], m[3]]
            .map((n) => Number(n).toString(16).padStart(2, '0'))
            .join('')
            .toUpperCase()
    );
}

function detectBackground() {
    if (bgArg) {
        if (!/^#[0-9a-f]{6}$/i.test(bgArg)) fail(`--bg must be a hex colour like "#FAF7F1" (got ${bgArg})`);
        return bgArg.toUpperCase();
    }
    try {
        const pixel = run([LOGO, '-format', '%[pixel:p{0,0}]', 'info:']).toString().trim();
        return toHex(pixel) || '#FAF7F1';
    } catch {
        return '#FAF7F1';
    }
}

const BG = detectBackground();

/** Square icon: cover + centre-crop so nothing is distorted. */
function square(size, out) {
    run([
        LOGO,
        '-background', BG,
        '-gravity', 'center',
        '-filter', 'Lanczos',
        '-resize', `${size}x${size}^`,
        '-extent', `${size}x${size}`,
        '-depth', '8',
        '-strip',
        out,
    ]);
}

/** Maskable / padded icon: artwork inside the 72% safe zone on a solid background. */
function maskable(size, out) {
    const inner = Math.round(size * 0.72);
    run([
        '-size', `${size}x${size}`, `xc:${BG}`,
        '(', LOGO, '-filter', 'Lanczos', '-resize', `${inner}x${inner}^`, '-extent', `${inner}x${inner}`, ')',
        '-gravity', 'center',
        '-composite',
        '-depth', '8',
        '-strip',
        out,
    ]);
}

function favicon(out) {
    run([
        LOGO,
        '-background', BG,
        '-gravity', 'center',
        '-filter', 'Lanczos',
        '-resize', '256x256^',
        '-extent', '256x256',
        '-define', 'icon:auto-resize=48,32,16',
        '-depth', '8',
        out,
    ]);
}

// ── generate ───────────────────────────────────────────────────────────────
console.log(`\nSofra Bity (سفرة بيتي) — regenerating PWA assets`);
console.log(`  logo : ${LOGO}`);
console.log(`  bg   : ${BG}`);

favicon(join(ASSETS, 'favicon.ico'));
square(180, join(ASSETS, 'apple-touch-icon.png'));
square(192, join(ASSETS, 'icon-192x192.png'));
square(512, join(ASSETS, 'icon-512x512.png'));
maskable(192, join(ASSETS, 'icon-maskable-192x192.png'));
maskable(512, join(ASSETS, 'icon-maskable-512x512.png'));
maskable(600, join(ASSETS, 'placeholder.png'));

// ── service worker cache bump ──────────────────────────────────────────────
if (bumpCache) {
    if (!existsSync(SW_FILE)) fail('sw.js not found — cannot bump the cache version.');

    const sw = readFileSync(SW_FILE, 'utf8');
    const match = sw.match(/const CACHE_VERSION = '([^']*)';/);
    if (!match) fail('Could not find CACHE_VERSION in sw.js.');

    const current = match[1];
    const versioned = current.match(/^(.*)-v(\d+)$/);
    const next = versioned ? `${versioned[1]}-v${Number(versioned[2]) + 1}` : `${current}-v2`;

    writeFileSync(SW_FILE, sw.replace(match[0], `const CACHE_VERSION = '${next}';`), 'utf8');
    console.log(`  cache: ${current}  →  ${next}`);
} else {
    console.log('  cache: unchanged (--no-cache-bump)');
}

// ── sanity check against the manifest ──────────────────────────────────────
if (existsSync(MANIFEST_FILE)) {
    try {
        const manifest = JSON.parse(readFileSync(MANIFEST_FILE, 'utf8'));
        const missing = (manifest.icons || [])
            .map((icon) => resolve(ROOT, icon.src))
            .filter((file) => !existsSync(file));
        if (missing.length) {
            console.warn(`\n⚠ manifest.json points to missing files:`);
            missing.forEach((file) => console.warn(`  - ${file}`));
        }
    } catch (error) {
        console.warn(`\n⚠ manifest.json is not valid JSON: ${error.message}`);
    }
}

console.log('\n✔ PWA assets regenerated:');
console.log('  assets/favicon.ico                 16 / 32 / 48');
console.log('  assets/apple-touch-icon.png        180×180');
console.log('  assets/icon-192x192.png            192×192  (any)');
console.log('  assets/icon-512x512.png            512×512  (any)');
console.log('  assets/icon-maskable-192x192.png   192×192  (maskable)');
console.log('  assets/icon-maskable-512x512.png   512×512  (maskable)');
console.log('  assets/placeholder.png             600×600  (fallback)');
console.log('\nReload the site twice, or close/reopen the installed app, to pick up the new cache.\n');
