/* Generated at build time. Content keys allow an updating worker to reuse unchanged
 * audio and art without replacing any response needed by the current reader. */
const { entries, books } = __LIBRARY__;
const edition = __EDITION__;
const name = 'paperstage-library-v1';
const origin = self.location.origin;
const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(self.location.hostname);
let local = false;
// Keep cache keys compatible with previously installed editions, even though
// the build now stores each complete 32-byte digest in base64.
const toHex = (bytes) => Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
const files = entries.map(([path, hash, bytes]) => {
  const sha = toHex(Uint8Array.from(atob(hash), (ch) => ch.charCodeAt(0)));
  return { path, sha, bytes, key: origin + path + '?__lf=' + sha };
});
const names = new Map(files.map((file) => [file.path, file]));
const keys = new Set(files.map((file) => file.key));
const shell = files.filter(({ path }) => !path.startsWith('/books/') || path === '/books/index.json');
const total = files.reduce((sum, file) => sum + file.bytes, 0);
const catalog = new Map(books.map(([slug, ids]) => [slug, ids.map((id) => files[id])]));
// Each title starts with its manifest and the illustration chosen for the jacket.
const covers = [...catalog.values()].map((parts) => parts[1]);
const music = files.filter((f) => f.path.startsWith('/books/sounds/'));
const common = [...shell, ...covers, ...music];
const order = [...new Set([...common, ...[...catalog.values()].flat(), ...files])];
const pending = new Map();
// A candidate builds a snapshot of the books the active worker has saved.
// Keep that snapshot stable through the last tab closing. During this time
// new online reads still get checked bytes, without promising a new offline book.
const updating = () => self.registration.installing || self.registration.waiting;
let saved = new Set();
let running;
let resync = false;
let paused = false;
let priority;
let issue;
let active = false;
let updated = 0;
let publication = 0;

function ready(list) {
  return list.every((file) => saved.has(file.key));
}
async function inspect(cache) {
  const found = await cache.keys();
  saved = new Set(found.map((req) => req.url).filter((url) => keys.has(url)));
  return found;
}
async function publish(force = false) {
  const now = Date.now();
  if (!active || (!force && now - updated < 220)) return;
  updated = now;
  const loaded = files.reduce((sum, file) => sum + (saved.has(file.key) ? file.bytes : 0), 0);
  const complete = loaded === total;
  const available = ready(shell) && ready(music)
    ? [...catalog].filter(([, list]) => ready(list)).map(([id]) => id) : [];
  const state = complete ? 'ready' : paused ? 'paused' : issue ?? 'saving';
  const status = { type: 'library-progress', edition, state, loaded, total, available, local };
  const id = ++publication;
  const clients = await self.clients.matchAll({ type: 'window' });
  if (id === publication) for (const client of clients) client.postMessage(status);
}

async function load(file) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    // Reuse the browser's initial shelf responses when possible. A stale HTTP-cache
    // entry can never enter Cache Storage. Retry that URL once against the origin.
    // The full audio and page library belongs only in Cache Storage. A second
    // copy in the regular HTTP cache would nearly double on-device use.
    const visible = shell.includes(file) || covers.includes(file);
    for (const cache of visible ? ['force-cache', 'no-store'] : ['no-store']) {
      const response = await fetch(file.path, { cache, credentials: 'same-origin', redirect: 'error', signal: controller.signal });
      if (response.status !== 200 || response.type !== 'basic') continue;
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== file.bytes) continue;
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const sha = toHex(new Uint8Array(digest));
      if (sha !== file.sha) continue;
      const headers = new Headers(response.headers);
      // Fetch has already decoded any origin gzip/Brotli content encoding.
      for (const key of ['content-encoding', 'transfer-encoding', 'content-range', 'vary', 'set-cookie']) headers.delete(key);
      headers.set('Content-Length', String(bytes.byteLength));
      headers.set('Cache-Control', 'no-store');
      return { bytes, headers };
    }
    throw Error('Incomplete or mismatched resource: ' + file.path);
  } finally {
    clearTimeout(timeout);
  }
}

async function obtain(cache, file, required = true, written) {
  const hit = await cache.match(file.key);
  if (hit) {
    saved.add(file.key);
    return hit;
  }
  const wasSaved = saved.delete(file.key);
  if (wasSaved) await publish(true);
  if (!pending.has(file)) {
    const request = load(file).then(async ({ bytes, headers }) => {
      if (!written && updating()) return { bytes, headers };
      try {
        await cache.put(file.key, new Response(bytes, { headers }));
        written?.add(file.key);
        saved.add(file.key);
      } catch (error) {
        // Online reading still works when quota or browser settings prevent writes.
        return { bytes, headers, error };
      }
      return { bytes, headers };
    }).finally(() => pending.delete(file));
    pending.set(file, request);
  }
  const item = await pending.get(file);
  if (item.error && required) throw item.error;
  if (item.error) issue = item.error.name === 'QuotaExceededError' ? 'quota' : 'error';
  if (active) await publish(saved.size === files.length || !!item.error);
  return new Response(item.bytes, { headers: item.headers });
}

async function populate(cache, list, background, written) {
  const missing = new Set(list.filter((file) => !saved.has(file.key)));
  const failed = [];
  async function take() {
    while (missing.size && !(background && (paused || updating()))) {
      const file = (background && priority && (music.find((f) => missing.has(f)) ||
        catalog.get(priority)?.find((f) => missing.has(f)))) || missing.values().next().value;
      missing.delete(file);
      try {
        await obtain(cache, file, true, written);
      } catch (error) {
        failed.push(error);
        // A missing illustration should not prevent saving other complete books.
        // Stop on quota or loss of connectivity instead of issuing hundreds of retries.
        if (error.name === 'QuotaExceededError' || (!self.navigator.onLine && !local) || failed.length >= 6 || !background) {
          missing.clear();
        }
      }
    }
  }
  await Promise.all([take(), take(), take(), take()]);
  if (failed.length) throw failed.find((e) => e.name === 'QuotaExceededError') ?? failed[0];
}

// An automatic browser update can start while the active worker is paused.
// Preserve the paths already on disk. A cached cover or an opened first page
// alone does not imply permission to download the rest of a book.
async function upgradeFiles(cache, before) {
  const previous = new Map();
  for (const request of before) {
    const url = new URL(request.url);
    if (url.origin === origin && !previous.has(url.pathname)) previous.set(url.pathname, request.url);
  }
  async function readPrevious(path) {
    const key = previous.get(path);
    const response = key && await cache.match(key);
    if (!response?.ok) throw Error('Missing previous offline metadata: ' + path);
    return response.json();
  }
  const index = await readPrevious('/books/index.json');
  if (!Array.isArray(index.books) || !index.books.length) throw Error('Unknown previous offline catalog');
  const required = new Set(shell);
  for (const file of files) if (previous.has(file.path)) required.add(file);
  let complete = 0;
  for (const { slug } of index.books) {
    if (!slug) throw Error('Unknown previous offline title');
    const path = '/books/' + slug + '/book.json';
    if (!previous.has(path)) continue;
    const next = catalog.get(slug);
    if (next && previous.get(path) === names.get(path)?.key) {
      if (!next.every((file) => previous.has(file.path))) continue;
    } else {
      // The book changed. Its former dependencies can include different
      // shared word banks, so checking against the new file list would lose it.
      const old = await readPrevious(path);
      if (old.id !== slug || !old.spreads?.length) throw Error('Unknown previous book: ' + slug);
      const paths = [old.cover.coverArt.src];
      for (const page of old.spreads) {
        for (const { asset } of page.sceneLayers) if (asset) paths.push(asset.src);
        for (const track of page.audioTracks) paths.push(track.src);
      }
      if (!paths.every((src) => previous.has(src))) continue;
    }
    if (!next) throw Error('Offline title missing from new catalog: ' + slug);
    for (const file of next) required.add(file);
    complete++;
  }
  if (complete === index.books.length) return order;
  if (complete) for (const file of music) required.add(file);
  return order.filter((file) => required.has(file));
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(name);
    const before = await inspect(cache);
    const upgrading = !!self.registration.active;
    if (upgrading && self.registration.waiting) throw Error('An edition is already waiting');
    const required = upgrading ? await upgradeFiles(cache, before) : shell;
    const written = new Set();
    try {
      await populate(cache, required, false, written);
      const after = await inspect(cache);
      if (!ready(required)) throw Error('Offline install incomplete');
      // A reader can finish saving another title during this installation.
      // Check its dependencies again without mistaking our new files for the
      // active edition's snapshot or starting a second background download.
      if (upgrading && !ready(files)) {
        const prior = new Set(before.map((request) => request.url));
        const additions = after.filter((r) => !prior.has(r.url) && !written.has(r.url));
        if (additions.length && !ready(await upgradeFiles(cache, before.concat(additions)))) {
          throw Error('Saved collection changed during update');
        }
      }
    } catch (error) {
      // All four lanes have settled. Only roll back this candidate's writes,
      // leaving the active edition and any previously waiting edition intact.
      if (upgrading) {
        for (const request of before) written.delete(request.url);
        await Promise.allSettled([...written].map((key) => cache.delete(key)));
      }
      throw error;
    }
    // Keep the current version in every open tab until all old clients have closed.
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(name);
    const stale = (await cache.keys()).filter((r) => !keys.has(r.url));
    await Promise.all(stale.map((r) => cache.delete(r)));
    await inspect(cache);
    active = true;
    await self.clients.claim();
    await publish(true);
  })());
});

// A laptop can serve the ZIP locally even with all network adapters disabled.
// Do not assume the server still runs after the app has been installed.
async function localServer() {
  try {
    const response = await fetch('/index.html', {
      method: 'HEAD', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function sync() {
  active = true;
  issue = undefined;
  try {
    const cache = await caches.open(name);
    await inspect(cache);
    local = loopback && !self.navigator.onLine && !ready(files) && await localServer();
    await publish(true);
    if (!paused && !updating() && !ready(files)) {
      // This pass handles any tabs that requested sync during the initial scan.
      resync = false;
      if (!self.navigator.onLine && !local) issue = 'waiting';
      else {
        await populate(cache, order, true);
        await inspect(cache);
        if (!paused && !updating() && !ready(files)) issue = 'error';
      }
    }
  } catch (error) {
    if (local && error.name !== 'QuotaExceededError') local = await localServer();
    issue = error.name === 'QuotaExceededError' ? 'quota' : self.navigator.onLine || local ? 'error' : 'waiting';
  }
  if (!resync || paused) await publish(true);
}

self.addEventListener('message', (event) => {
  const { type, slug } = event.data ?? {};
  if (!['library-sync', 'library-pause', 'library-priority'].includes(type)) return;
  if (catalog.has(slug)) priority = slug;
  if (type === 'library-priority') return;
  paused = type === 'library-pause';
  if (!running) {
    running = (async () => {
      try {
        do {
          resync = false;
          await sync();
        } while (resync && !paused);
      } finally {
        running = null;
      }
    })();
  } else {
    // A resume/retry can arrive while sync() is posting its final status.
    // Coalesce pending requests, including a later pause that cancels a retry.
    resync = !paused;
    event.waitUntil(publish(true));
  }
  event.waitUntil(running);
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== origin || request.method !== 'GET' || request.headers.has('Range')) return;
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = names.get(path);
  if (!file) return;
  event.respondWith((async () => {
    let cache;
    try {
      cache = await caches.open(name);
    } catch {
      return fetch(request);
    }
    try {
      return await obtain(cache, file, false);
    } catch {
      // Never serve a new edition's unverified book or voice through an old worker.
      if (active) {
        issue = self.navigator.onLine || local ? 'error' : 'waiting';
        await publish(true);
      }
      return new Response('This book is not saved yet. Reconnect and try again.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
  })());
});
