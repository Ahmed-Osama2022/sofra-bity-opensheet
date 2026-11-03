#!/usr/bin/env node
/**
 * Minimal static server that mimics hosting rules:
 * dotfiles, scripts/ and non-public files are NOT served.
 *
 * Usage: npm run preview   →  http://localhost:8080
 */

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8080;

const BLOCKED_PREFIXES = ['/scripts/', '/sheet-format/', '/.git'];
const BLOCKED_EXT = ['.md', '.xlsx', '.csv'];

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
};

createServer(async (req, res) => {
    try {
        const url = decodeURIComponent((req.url || '/').split('?')[0]);
        const path = url === '/' ? '/index.html' : url;

        const blocked =
            path.startsWith(BLOCKED_PREFIXES[0]) ||
            path.startsWith(BLOCKED_PREFIXES[1]) ||
            path.startsWith(BLOCKED_PREFIXES[2]) ||
            path.split('/').some((part) => part.startsWith('.')) ||
            BLOCKED_EXT.includes(extname(path).toLowerCase());

        if (blocked) {
            res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('Not found');
            return;
        }

        const filePath = normalize(join(ROOT, path));
        if (!filePath.startsWith(ROOT)) {
            res.writeHead(403).end('Forbidden');
            return;
        }

        await stat(filePath);
        const body = await readFile(filePath);
        res.writeHead(200, { 'content-type': TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream' });
        res.end(body);
    } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
    }
}).listen(PORT, () => {
    console.log(`Preview: http://localhost:${PORT}  (.env and scripts are blocked)`);
});
