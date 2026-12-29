import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'apps/web/dist');
export const cacheName = 'paperstage-library-v1';
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.jpg': 'image/jpeg',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
};

// Serve and verify one immutable snapshot. The expected file list is independent of sw.js.
export const files = new Map();
function collect(dir, prefix) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = prefix + '/' + item.name;
    if (path === '/stage') continue; // Pip’s separate story is outside the 50-book library cache.
    const file = join(dir, item.name);
    if (item.isDirectory()) collect(file, path);
    else {
      const type = mime[extname(path)];
      assert.ok(item.isFile() && type, 'Unexpected build entry ' + path);
      const body = readFileSync(file);
      assert.ok(body.length, 'Empty file ' + path);
      files.set(path, { body, type, sha256: createHash('sha256').update(body).digest('hex') });
    }
  }
}
assert.ok(existsSync(join(dist, 'sw.js')), 'Build the PWA before running the offline regression');
collect(dist, '');
export const json = (path) => JSON.parse(files.get(path).body.toString('utf8'));
export const executablePath = process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);

export async function checkCache(page) {
  const entries = await page.evaluate(async (name) => {
    if (!await caches.has(name)) throw Error('Missing cache ' + name);
    const cache = await caches.open(name);
    const requests = await cache.keys();
    const rows = [];
    for (let i = 0; i < requests.length; i += 6) {
      rows.push(...await Promise.all(requests.slice(i, i + 6).map(async (request) => {
        const response = await cache.match(request);
        if (response?.status !== 200) throw Error('Invalid cache entry ' + request.url);
        const bytes = await response.arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const sha256 = Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('');
        return { url: request.url, size: bytes.byteLength, sha256 };
      })));
    }
    return rows;
  }, cacheName);
  const unseen = new Set(files.keys());
  unseen.delete('/sw.js');
  let bytes = 0;
  for (const row of entries) {
    const url = new URL(row.url);
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    assert.ok(unseen.delete(path), 'Unexpected or duplicated cache key ' + row.url);
    const file = files.get(path);
    assert.equal(url.href, new URL(url.pathname + '?__lf=' + file.sha256, page.url()).href, 'Cache key ' + path);
    assert.equal(row.sha256, file.sha256, 'Cached bytes differ for ' + path);
    assert.equal(row.size, file.body.length, path);
    bytes += row.size;
  }
  assert.deepEqual([...unseen], [], 'Missing production files in Cache Storage');
  return { name: cacheName, files: entries.length, bytes };
}
