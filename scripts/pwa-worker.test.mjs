/** Run the real worker listeners with small, deterministic Cache Storage and client doubles. */
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../apps/web/pwa/worker.js', import.meta.url), 'utf8');
const origin = 'https://library.invalid';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const key = (path, bytes) => origin + path + '?__lf=' + sha(bytes);
const index = '/books/index.json';
const sound = '/books/sounds/page.mp3';

function edition(version, extra = false, illustratedJackets = false) {
  const files = new Map();
  const add = (path, body = path) => files.set(path, Buffer.from(body));
  const books = [];
  const titles = [];
  add('/index.html', version);
  add('/reader.js');
  add(sound);
  for (const slug of extra ? ['a', 'b', 'c', 'd'] : ['a', 'b', 'c']) {
    const changed = version === 'B' && slug === 'a';
    const folder = '/books/' + slug;
    const cover = folder + (illustratedJackets ? (changed ? '/page-2.webp' : '/page-1.webp') : '/cover.webp');
    const voice = folder + '/voice.mp3';
    const bank = '/books/words/' + (changed ? '02' : '01') + '.mp3';
    const manifest = folder + '/book.json';
    add(cover);
    add(voice);
    add(bank);
    const paths = [manifest, cover, voice, bank];
    const spreads = Array.from({ length: changed ? 2 : 1 }, (_, i) => {
      const src = folder + '/page-' + (i + 1) + '.webp';
      add(src, changed ? 'updated-' + src : src);
      paths.push(src);
      return { sceneLayers: [{ asset: { src } }], audioTracks: [{ src: voice }, { src: bank }] };
    });
    add(manifest, JSON.stringify({ id: slug, cover: { coverArt: { src: cover } }, spreads }));
    titles.push({ slug, spreadCount: spreads.length });
    books.push([slug, [...new Set(paths)]]);
  }
  add(index, JSON.stringify({ books: titles }));
  const entries = [...files].map(([path, bytes]) => [path, Buffer.from(sha(bytes), 'hex').toString('base64'), bytes.length]);
  const ids = new Map(entries.map(([path], i) => [path, i]));
  const library = { entries, books: books.map(([slug, paths]) => [slug, paths.map((path) => ids.get(path))]) };
  const seed = (include = () => true) => new Map([...files].filter(([path]) => include(path))
    .map(([path, bytes]) => [key(path, bytes), bytes]));
  return { files, library, version, seed };
}

function worker(build, store, { upgrading = false, reply, beforePost, beforePut,
  hostname = new URL(origin).hostname, online = true, probe } = {}) {
  const requests = [];
  const messages = [];
  const handlers = {};
  let posts = 0;
  const self = {
    location: { origin, hostname }, navigator: { onLine: online }, registration: { active: upgrading ? {} : null },
    addEventListener: (name, fn) => { handlers[name] = fn },
    clients: {
      claim: async () => {},
      matchAll: async () => {
        await beforePost?.(++posts);
        return [{ postMessage: (message) => messages.push(structuredClone(message)) }];
      },
    },
  };
  const cache = {
    keys: async () => [...store.keys()].map((url) => new Request(url)),
    match: async (url) => store.has(url) ? new Response(store.get(url)) : undefined,
    put: async (url, response) => {
      const bytes = Buffer.from(await response.arrayBuffer());
      await beforePut?.(new URL(url).pathname);
      store.set(url, bytes);
    },
    delete: async (request) => store.delete(request.url ?? request),
  };
  async function fetch(path, { cache, method, redirect, signal }) {
    if (method === 'HEAD') return probe({ path, cache, redirect, signal });
    requests.push({ path, cache });
    const bytes = build.files.get(path);
    assert.ok(bytes, 'Unexpected origin request ' + path);
    const response = await reply?.(path, cache, bytes);
    return { type: 'basic', status: 200, headers: {}, arrayBuffer: async () => bytes, ...response };
  }
  runInNewContext(source, {
    __LIBRARY__: build.library, __EDITION__: build.version, self, URL, Headers, Response, atob,
    fetch, caches: { open: async () => cache }, crypto: webcrypto, AbortController, AbortSignal, setTimeout, clearTimeout,
  });
  function dispatch(type, data) {
    const tasks = [];
    handlers[type]({ data, waitUntil: (promise) => tasks.push(promise) });
    return Promise.all(tasks);
  }
  function retrieve(path) {
    let response;
    handlers.fetch({ request: new Request(origin + path), respondWith: (p) => { response = p } });
    return response;
  }
  return { requests, messages, dispatch, retrieve, registration: self.registration,
    message: (type) => dispatch('message', { type }) };
}

const old = edition('A');
const next = edition('B');
const shell = (path) => !path.startsWith('/books/') || path === index;

test('a saved library upgrades to interior artwork jackets without retaining old covers or fetching unchanged pages', async () => {
  const modern = edition('B', false, true);
  const store = old.seed();
  const app = worker(modern, store, { upgrading: true });
  await app.dispatch('install');
  for (const [key, bytes] of old.seed()) assert.deepEqual(store.get(key), bytes, 'Removed an active file ' + key);
  const art = app.requests.map((r) => r.path).filter((path) => path.endsWith('.webp'));
  assert.deepEqual(art.sort(), ['/books/a/page-1.webp', '/books/a/page-2.webp']);
  await app.dispatch('activate');
  assert.deepEqual(store, modern.seed());
  assert.equal(app.messages.at(-1).state, 'ready');
  assert.deepEqual(app.messages.at(-1).available, ['a', 'b', 'c']);
});

test('an offline public site or a complete local copy never probes the origin', async () => {
  for (const [hostname, complete] of [['library.invalid', false], ['localhost.invalid', false],
    ['localhost', true], ['127.0.0.1', true], ['[::1]', true]]) {
    const store = complete ? old.seed() : old.seed(shell);
    let probes = 0;
    const app = worker(old, store, {
      online: false, hostname, probe: () => { probes++; return { ok: true } },
    });
    await app.message('library-sync');
    assert.equal(app.messages.at(-1).state, complete ? 'ready' : 'waiting');
    assert.equal(probes, 0);
    assert.deepEqual(app.requests, []);
  }
});

test('a local server can reappear while the device remains offline, without overriding a pause', async () => {
  for (const hostname of ['127.0.0.1', 'localhost', '[::1]']) {
    const store = old.seed(shell);
    const probes = [];
    let reachable = false;
    const app = worker(old, store, {
      online: false, hostname, probe: (request) => {
        probes.push(request);
        if (!reachable) throw new Error('Launcher closed');
        return { ok: true };
      },
    });
    await app.message('library-sync');
    assert.equal(app.messages.at(-1).state, 'waiting');
    assert.equal(app.messages.at(-1).local, false);
    reachable = true;
    await app.message('library-pause');
    assert.equal(app.messages.at(-1).state, 'paused');
    assert.equal(app.messages.at(-1).local, true);
    assert.deepEqual(app.requests, []);
    await app.message('library-sync');
    assert.equal(app.messages.at(-1).state, 'ready');
    assert.deepEqual(store, old.seed());
    assert.equal(probes.length, 3);
    for (const request of probes) {
      assert.equal(request.path, '/index.html');
      assert.equal(request.cache, 'no-store');
      assert.equal(request.redirect, 'error');
      assert.ok(request.signal instanceof AbortSignal);
    }
  }
});

test('stopping a local server during sync preserves previously saved books and retries only missing assets', async () => {
  const missing = '/books/b/page-1.webp';
  const store = old.seed((path) => path !== missing);
  let reachable = true;
  let stop = true;
  const app = worker(old, store, {
    online: false, hostname: '127.0.0.1', probe: () => ({ ok: reachable }),
    reply: () => {
      if (stop) {
        reachable = false;
        throw Error('Lost the local server');
      }
    },
  });
  await app.message('library-sync');
  assert.equal(app.messages.at(-1).local, false);
  assert.equal(app.messages.at(-1).state, 'waiting');
  assert.deepEqual(app.messages.at(-1).available, ['a', 'c']);
  await app.message('library-sync');
  assert.equal(app.requests.length, 1);
  reachable = true;
  stop = false;
  await app.message('library-sync');
  assert.equal(app.messages.at(-1).state, 'ready');
  assert.deepEqual(app.requests.map((r) => r.path), [missing, missing]);
  assert.deepEqual(store, old.seed());
});

test('a negatively cached shell file is retried against the origin, and pause survives a shell-only upgrade', async () => {
  const store = new Map();
  const app = worker(old, store, {
    reply: (path, mode) => path === '/index.html' && mode === 'force-cache' ? { status: 404 } : {},
  });
  await app.dispatch('install');
  assert.deepEqual(app.requests.filter((r) => r.path === '/index.html').map((r) => r.cache), ['force-cache', 'no-store']);
  await app.dispatch('activate');
  await app.message('library-pause');
  assert.deepEqual(store, old.seed(shell));
  const upgrade = worker(next, store, { upgrading: true });
  await upgrade.dispatch('install');
  await upgrade.dispatch('activate');
  await upgrade.message('library-pause');
  assert.ok(upgrade.requests.every(({ path }) => shell(path)));
  assert.deepEqual(store, next.seed(shell));
  assert.equal(upgrade.messages.at(-1).state, 'paused');
});

test('a partial upgrade keeps the complete title and its new dependencies without filling unopened books', async () => {
  const stored = (path) => shell(path) || path === sound || path.startsWith('/books/a/') ||
    path.endsWith('/cover.webp') || path === '/books/b/book.json' || path === '/books/words/01.mp3';
  const store = old.seed(stored);
  const app = worker(next, store, { upgrading: true });
  await app.dispatch('install');
  for (const [url, bytes] of old.seed(stored)) assert.deepEqual(store.get(url), bytes, 'Old edition removed before activation');
  await app.dispatch('activate');
  await app.message('library-pause');
  assert.deepEqual(store, next.seed((path) => stored(path) || path === '/books/words/02.mp3'));
  assert.deepEqual(app.messages.at(-1).available, ['a']);
  assert.equal(app.messages.at(-1).state, 'paused');
  assert.deepEqual(app.requests.map(({ path }) => path).sort(), [
    '/index.html', index, '/books/a/book.json', '/books/a/page-1.webp', '/books/a/page-2.webp', '/books/words/02.mp3',
  ].sort());
});

test('a complete edition requires all new books and rolls back damaged or over-quota candidates', async () => {
  const store = old.seed();
  const expanded = edition('B', true);
  const missing = '/books/d/voice.mp3';
  for (const fault of [
    { reply: (path, mode, bytes) => path === missing ? { arrayBuffer: async () => Buffer.alloc(bytes.length) } : {} },
    { beforePut: (path) => { if (path === missing) throw new DOMException('No space', 'QuotaExceededError') } },
  ]) {
    const failed = worker(expanded, store, { upgrading: true, ...fault });
    await assert.rejects(failed.dispatch('install'), /mismatched resource|No space/);
    assert.ok(failed.requests.length > 1);
    assert.deepEqual(store, old.seed(), 'Failed upgrade must not alter the active snapshot');
  }
  const good = worker(expanded, store, { upgrading: true });
  await good.dispatch('install');
  await good.dispatch('activate');
  assert.deepEqual(store, expanded.seed());
  assert.equal(good.messages.at(-1).state, 'ready');
});

test('missing previous catalog cannot silently downgrade the saved collection', async () => {
  const store = old.seed((path) => path !== index);
  const app = worker(next, store, { upgrading: true });
  await assert.rejects(app.dispatch('install'), /previous offline metadata/);
  assert.deepEqual(app.requests, []);
  assert.deepEqual(store, old.seed((path) => path !== index));
});

test('a concurrent old-edition write is retained if the new worker cannot serve that title yet', async () => {
  const store = old.seed((path) => shell(path) || path === sound || path === '/books/a/book.json');
  const finished = old.seed((path) => path.startsWith('/books/a/') || path === '/books/words/01.mp3');
  const expected = new Map([...store, ...finished]);
  const candidate = worker(next, store, {
    upgrading: true,
    beforePut: (path) => {
      if (path === '/index.html') for (const [url, bytes] of finished) store.set(url, bytes);
    },
  });
  await assert.rejects(candidate.dispatch('install'), /changed during update/);
  assert.deepEqual(store, expected);
  const retry = worker(next, store, { upgrading: true });
  await retry.dispatch('install');
  await retry.dispatch('activate');
  assert.deepEqual(retry.messages.at(-1).available, ['a']);
  assert.ok(retry.requests.every(({ path }) => !path.startsWith('/books/b/') && !path.startsWith('/books/c/')));
});

test('two tabs starting together share work and a manual repair retries only the corrupt file', async () => {
  const store = old.seed(shell);
  const damaged = '/books/b/page-1.webp';
  let good = false;
  const app = worker(old, store, {
    reply: (path) => !good && path === damaged ? { status: 404 } : {},
  });
  await Promise.all([app.message('library-sync'), app.message('library-sync')]);
  assert.equal(app.messages.at(-1).state, 'error');
  assert.equal(app.requests.filter(({ path }) => path === damaged).length, 1);
  const mark = app.requests.length;
  good = true;
  await app.message('library-sync');
  assert.deepEqual(app.requests.slice(mark).map((r) => r.path), [damaged]);
  assert.deepEqual(store, old.seed());
});

test('pausing in flight keeps the current writes without scheduling additional requests', async () => {
  const store = old.seed(shell);
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const app = worker(old, store, {
    reply: async () => { started.resolve(); await release.promise },
  });
  const save = app.message('library-sync');
  await started.promise;
  const pause = app.message('library-pause');
  release.resolve();
  await Promise.all([save, pause]);
  assert.equal(app.messages.at(-1).state, 'paused');
  assert.ok(app.requests.length > 0 && app.requests.length <= 4);
  assert.equal(store.size, old.seed(shell).size + app.requests.length);
  await app.message('library-sync');
  assert.equal(app.requests.length, old.files.size - old.seed(shell).size);
  assert.deepEqual(store, old.seed());
});

test('resume arriving during the final pause broadcast drains once, even with a second tab', async () => {
  const store = old.seed(shell);
  const held = Promise.withResolvers();
  const release = Promise.withResolvers();
  const app = worker(old, store, {
    beforePost: (n) => {
      if (n !== 2) return;
      held.resolve();
      return release.promise;
    },
  });
  const pause = app.message('library-pause');
  await held.promise;
  const resume = app.message('library-sync');
  const tab = app.message('library-sync');
  release.resolve();
  await Promise.all([pause, resume, tab]);
  assert.deepEqual(store, old.seed());
  assert.equal(app.messages.at(-1).state, 'ready');
  assert.equal(app.requests.length, old.files.size - old.seed(shell).size);
});

test('active clients keep reading without expanding the saved collection during an upgrade', async () => {
  const store = old.seed(shell);
  const began = Promise.withResolvers();
  const release = Promise.withResolvers();
  const app = worker(old, store, {
    reply: async () => { began.resolve(); await release.promise },
  });
  const save = app.message('library-sync');
  await began.promise;
  app.registration.installing = {};
  release.resolve();
  await save;
  assert.deepEqual(store, old.seed(shell));
  const count = app.requests.length;
  app.registration.installing = null;
  app.registration.waiting = {};
  await app.message('library-sync');
  assert.equal(app.requests.length, count);
  const missing = '/books/a/page-1.webp';
  assert.equal(await (await app.retrieve(missing)).text(), old.files.get(missing).toString());
  assert.equal(await (await app.retrieve(index)).text(), old.files.get(index).toString());
  assert.deepEqual(store, old.seed(shell));
  app.registration.waiting = null;
  await app.message('library-sync');
  assert.deepEqual(store, old.seed());
});

test('a third candidate leaves a waiting snapshot intact', async () => {
  const store = old.seed();
  const app = worker(next, store, { upgrading: true });
  app.registration.waiting = {};
  await assert.rejects(app.dispatch('install'), /already waiting/);
  assert.deepEqual(store, old.seed());
  assert.deepEqual(app.requests, []);
});
