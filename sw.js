/* Sofra Bity (سفرة بيتي) — service worker
 * Makes the app installable and usable offline:
 *  - app shell (HTML/CSS/JS/icons) is precached on install
 *  - same-origin files are refreshed network-first, with the cache as
 *    an offline fallback (so a deploy is picked up without a version bump)
 *  - menu API responses are cached as a fallback for offline use
 */

const CACHE_VERSION = 'sofrabity-v1';
const CACHE = CACHE_VERSION;

const SHELL_FILES = [
    './',
    './index.html',
    './style.css',
    './main.js',
    './config.js',
    './manifest.json',
    './assets/brand-logo.png',
    './assets/favicon.ico',
    './assets/apple-touch-icon.png',
    './assets/icon-192x192.png',
    './assets/icon-512x512.png',
    './assets/icon-maskable-192x192.png',
    './assets/icon-maskable-512x512.png',
    './assets/placeholder.png',
];

/** Google Sheets / Apps Script endpoints — data changes, never serve stale first. */
function isDataRequest(url) {
    return (
        url.hostname === 'opensheet.elk.sh' ||
        url.hostname === 'script.google.com' ||
        url.hostname === 'docs.google.com' ||
        url.hostname.endsWith('googleusercontent.com')
    );
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        (async () => {
            const cache = await caches.open(CACHE);
            // One at a time so a single missing file can't break the install.
            await Promise.all(
                SHELL_FILES.map((file) =>
                    cache.add(new Request(file, { cache: 'reload' })).catch(() => { })
                )
            );
            await self.skipWaiting();
        })()
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            const keys = await caches.keys();
            await Promise.all(
                keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))
            );
            await self.clients.claim();
        })()
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;

    if (request.method !== 'GET') return;

    const url = new URL(request.url);

    // Menu / settings data: network first, cached copy when offline.
    if (isDataRequest(url)) {
        event.respondWith(
            (async () => {
                try {
                    const response = await fetch(request);
                    if (response && response.ok) {
                        const cache = await caches.open(CACHE);
                        cache.put(request, response.clone()).catch(() => { });
                    }
                    return response;
                } catch (error) {
                    const cached = await caches.match(request);
                    if (cached) return cached;
                    throw error;
                }
            })()
        );
        return;
    }

    // Everything else must be our own origin.
    if (url.origin !== self.location.origin) return;

    // Navigations: network first, fall back to the cached shell.
    if (request.mode === 'navigate') {
        event.respondWith(
            (async () => {
                try {
                    const response = await fetch(request);
                    if (response && response.ok) {
                        const cache = await caches.open(CACHE);
                        cache.put('./index.html', response.clone()).catch(() => { });
                    }
                    return response;
                } catch (error) {
                    const cached =
                        (await caches.match(request)) ||
                        (await caches.match('./index.html')) ||
                        (await caches.match('./'));
                    return cached || Response.error();
                }
            })()
        );
        return;
    }

    // Static assets: network first (always fresh), cache as offline fallback.
    event.respondWith(
        (async () => {
            const cache = await caches.open(CACHE);
            try {
                const response = await fetch(request);
                if (response && response.ok) cache.put(request, response.clone()).catch(() => { });
                return response;
            } catch (error) {
                const cached = await cache.match(request);
                return cached || Response.error();
            }
        })()
    );
});

// Allow the page to trigger activation of a waiting worker.
self.addEventListener('message', (event) => {
    if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
