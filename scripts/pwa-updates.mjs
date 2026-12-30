/** Real service workers against an ephemeral origin. Faults and test editions live only in RAM. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { root, cacheName, executablePath, files, json, checkCache } from './pwa-fixture.mjs';

const brokenArt = '/books/city-of-swifts/page-9.webp';
const missingVoice = '/books/city-of-swifts/voice.mp3';
const original = files.get('/index.html');
const worker = files.get('/sw.js');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const changed = Buffer.concat([original.body, Buffer.from('\n<!-- new test edition -->')]);
const changedSHA = digest(changed);
const workerSource = worker.body.toString();
const replaceEntry = (sha, length) => {
  const entry = (hash, bytes) => JSON.stringify(['/index.html', Buffer.from(hash, 'hex').toString('base64'), bytes]);
  const next = workerSource.replace(entry(original.sha256, original.body.length), entry(sha, length));
  assert.notEqual(next, workerSource, 'Test requires a new index cache key');
  return Buffer.from(next);
};
const damaged = Buffer.from(files.get(brokenArt).body);
damaged[damaged.length - 12] ^= 1; // Equal length, different content.
const badWorker = replaceEntry(digest(Buffer.alloc(changed.length)), changed.length);
const newWorker = replaceEntry(changedSHA, changed.length);
const log = [];
let version = 'original';
let corrupt = false;
let slow = false;
let blockedChunk;
let pendingOpen;
const interrupted = [];
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  const key = path === '/' ? '/index.html' : path;
  const file = files.get(key);
  if (!file) return res.writeHead(404).end();
  if (blockedChunk && key.startsWith('/assets/PictureReader-') && key.endsWith(blockedChunk)) {
    interrupted.push(key);
    return res.writeHead(503, { 'Cache-Control': 'no-store' }).end();
  }
  log.push({ key, version });
  server.emit('file:' + key);
  let { body } = file;
  if (corrupt && key === brokenArt) body = damaged;
  if (key === '/index.html' && version !== 'original') body = changed;
  if (key === '/sw.js' && version !== 'original') body = version === 'bad' ? badWorker : newWorker;
  const compressed = /\.(?:html|js|css|json|webmanifest)$/.test(key);
  if (compressed) body = gzipSync(body);
  const headers = {
    'Content-Type': file.type, 'Content-Length': body.length, 'Cache-Control': 'no-store',
    ...(compressed ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}),
  };
  const send = () => { if (!res.destroyed) res.writeHead(200, headers).end(body) };
  if (pendingOpen?.key === key) {
    pendingOpen.request.resolve();
    pendingOpen.release.promise.then(send);
  } else if (slow && /\/books\/.*\.(?:mp3|webp)$/.test(key)) setTimeout(send, 45);
  else send();
});
const errors = [];
const launch = { executablePath, args: ['--disable-dev-shm-usage'] };
const report = { serviceWorkerSha256: worker.sha256 };
let browser, persistent;
const timeout = 150000;
const states = (page, name) => page.locator('.offline-button[data-state="' + name + '"]').waitFor({ timeout });
const count = async (page) => Number(await page.locator('.offline-button').getAttribute('data-count'));
const shelf = (page) => page.locator('.offline-button');
const open = async (page) => {
  await shelf(page).click();
  await page.locator('.offline-dialog[open]').waitFor();
};
const adjust = (page) => page.locator('.offline-control').click();
const keyCount = (page) => page.evaluate(async (name) => (await (await caches.open(name)).keys()).length, cacheName);
const cacheKey = (path) => path + '?__lf=' + files.get(path).sha256;
const watch = (page) => {
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(25000);
  return page;
};
const matchPage = (page) => page.evaluate(async () => (await fetch('/index.html')).text());

// Closing the final tab does not await activation. Observe the waiting worker
// from a neutral tab so a premature navigation cannot acquire the old one.
async function closeAndActivate(context, page, origin) {
  const observer = await context.newPage();
  const devtools = await context.newCDPSession(observer);
  const waiting = new Set();
  let resolve;
  const activated = new Promise((done) => { resolve = done });
  devtools.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
    for (const { scriptURL, status, versionId } of versions) {
      if (scriptURL !== origin + '/sw.js') continue;
      if (status === 'installed') waiting.add(versionId);
      if (status === 'activated' && waiting.has(versionId)) resolve();
    }
  });
  await devtools.send('ServiceWorker.enable');
  await page.close();
  let timer;
  try {
    await Promise.race([activated, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Waiting worker did not activate')), 25000);
    })]);
  } finally {
    clearTimeout(timer);
    await devtools.detach();
    await observer.close();
  }
}

async function verifyHeader(page) {
  const widths = [320, 336, 337, 360, 370, 371, 390, 440, 468, 469, 540, 610, 611, 768, 780, 781, 940, 941, 1024, 1080, 1081, 1240, 1280, 1440];
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 600 ? 740 : 820 });
    const problems = await page.evaluate(async () => {
      await document.fonts.ready;
      const bad = [];
      if (document.documentElement.scrollWidth > innerWidth) bad.push('document width');
      const boxes = [...document.querySelectorAll('.shelf-header .brand,.shelf-header nav>:is(a,button),.shelf-search')];
      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i].getBoundingClientRect();
        const name = boxes[i].className || boxes[i].textContent;
        if (a.left < 0 || a.right > innerWidth + .5 || !a.width || !a.height) bad.push(name + ' outside screen');
        if (boxes[i].closest('nav') && (a.height < 43.5 || a.width < 43.5)) bad.push(name + ' small target');
        for (const sibling of boxes.slice(i + 1)) {
          const b = sibling.getBoundingClientRect();
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > .6 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .6) bad.push(name + ' overlap ' + sibling.textContent);
        }
      }
      return bad;
    });
    assert.deepEqual(problems, [], 'Header at ' + width + 'px ' + problems.join(', '));
  }
  return widths;
}

async function checkDialog(page) {
  const sizes = [[320, 640], [390, 844], [568, 240], [768, 1024], [1440, 900]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await open(page);
    await page.keyboard.press('/');
    assert.ok(await page.evaluate(() => {
      const dialog = document.querySelector('.offline-dialog');
      const r = dialog.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth + .5 && r.top >= 0 && r.bottom <= innerHeight + .5 &&
        dialog.scrollWidth <= dialog.clientWidth && dialog.contains(document.activeElement);
    }), 'Dialog bounds or focus at ' + width + ' × ' + height);
    await page.keyboard.press('Escape');
    await page.locator('.offline-dialog').waitFor({ state: 'detached' });
    assert.ok(await shelf(page).evaluate((button) => button === document.activeElement), 'Focus must return to offline control');
  }
  return sizes;
}

async function testFirstVisit(context, page, origin) {
  // Save-Data models a metered connection. Nothing else injects preferences or modifies the app.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
  });
  await page.goto(origin + '/');
  await states(page, 'paused');
  assert.equal(await count(page), 0);
  assert.ok(!log.some(({ key }) => key.endsWith('voice.mp3')), 'Voice downloaded before consent on metered network');
  const cdp = await context.newCDPSession(page);
  const manifest = await cdp.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors.filter((e) => e.critical), []);
  assert.equal(manifest.url, origin + '/manifest.webmanifest');
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors, []);
  report.installability = { manifest: JSON.parse(manifest.data).name, errors: installabilityErrors };
  report.headerWidths = await verifyHeader(page);
  report.dialogSizes = await checkDialog(page);
  // Exercise the app's integration with the browser prompt, without installing
  // a native app or changing a desktop. Browser installability is checked above.
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = async () => { window.promptCalled = true };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await open(page);
  await page.locator('.install-action').click();
  assert.equal(await page.evaluate(() => window.promptCalled), true);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await page.locator('.install-box').getByText('Opened from Home Screen').waitFor();
  await page.mouse.click(2, 2);
  await page.locator('.offline-dialog').waitFor({ state: 'detached' });
  report.installEvents = 'simulated';
  report.meteredDefault = 'paused';
  console.log('PASS · manifest, installability, simulated prompt, responsive header and dialog');
}

async function testResumption(context, page, tab, origin) {
  slow = true;
  corrupt = true;
  await tab.goto(origin + '/');
  await states(tab, 'paused');
  await open(page);
  await adjust(page);
  await states(tab, 'saving');
  await page.waitForFunction(() => +document.querySelector('.offline-button').dataset.count >= 1, null, { timeout });
  await adjust(page);
  await Promise.all([states(page, 'paused'), states(tab, 'paused')]);
  await tab.reload();
  await states(tab, 'paused');
  const complete = await count(tab);
  assert.ok(complete > 0 && complete < 49, 'Expected partially saved shelf');
  const keys = await keyCount(tab);
  assert.ok(keys < files.size - 1);
  await page.locator('.saved-books summary').click();
  const available = page.locator('.saved-books button');
  await available.first().waitFor();
  await context.setOffline(true);
  await tab.locator('.saved-only').waitFor();
  const saved = await tab.locator('.volume').evaluateAll((cards) => cards.map((c) => c.dataset.slug));
  assert.equal(saved.length, await available.count());
  assert.ok(saved.includes('bear-borrows-the-moon') && !saved.includes('city-of-swifts'));
  await available.first().click();
  const cover = page.locator('.reader .page-art img');
  await cover.first().evaluate((img) => img.decode());
  await page.locator('.reader-back').click();
  await page.locator('.saved-only').waitFor();
  await context.setOffline(false);
  await page.locator('.saved-only').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.volume').count(), 50);
  await states(page, 'paused');
  report.pause = { keys, available: saved, openedOffline: true, persistedAcrossTabsAndReload: true };
  console.log('PASS · cross-tab pause, partial offline reading, reconnect and resume from', keys, 'files');
  slow = false;
  await open(page);
  await adjust(page);
  await states(page, 'error');
  assert.equal(await count(page), 49);
  assert.equal(await keyCount(page), files.size - 2);
  assert.equal(await page.evaluate(async ([name, key]) => !!await (await caches.open(name)).match(key),
    [cacheName, cacheKey(brokenArt)]), false, 'Damaged illustration was cached');
  const mark = log.length;
  corrupt = false;
  await adjust(page);
  await states(page, 'ready');
  assert.equal(await count(page), 50);
  const retried = log.slice(mark).filter(({ key }) => key.startsWith('/books/')).map(({ key }) => key);
  assert.deepEqual(retried, [brokenArt], 'Unnecessary book transfer on repair');
  report.corruption = { refused: brokenArt, readable: 49, retried };
  console.log('PASS · equal-length damaged art rejected, 49 other books available, only one file fetched on retry');
  await page.keyboard.press('Escape');
  await page.locator('.offline-dialog').waitFor({ state: 'detached' });
  const start = log.length;
  assert.ok(await page.evaluate(async ([name, key]) => (await caches.open(name)).delete(key),
    [cacheName, cacheKey(missingVoice)]));
  assert.equal(await keyCount(page), files.size - 2);
  const download = once(server, 'file:' + missingVoice, { signal: AbortSignal.timeout(25000) });
  await open(page);
  await download;
  // The server observes the request before the worker has validated and
  // written it. The button can still reflect the previous ready state.
  await page.waitForFunction(async ([name, key]) => !!await (await caches.open(name)).match(key),
    [cacheName, cacheKey(missingVoice)], { timeout, polling: 100 });
  await states(page, 'ready');
  assert.equal(await count(page), 50);
  assert.equal(await keyCount(page), files.size - 1);
  assert.deepEqual(log.slice(start).filter(({ key }) => key.startsWith('/books/')).map(({ key }) => key), [missingVoice]);
  report.repaired = missingVoice;
  report.cache = await checkCache(page);
  console.log('PASS · evicted speech restored and all gzip-decoded cache entries checked');
}

async function testUpdate(context, page, tab, origin) {
  const check = page.locator('.edition-check button');
  version = 'bad';
  await check.click();
  await page.locator('.saving-box').getByText('The update could not be saved.').waitFor({ timeout });
  assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting), false);
  assert.equal(await matchPage(tab), original.body.toString());
  assert.equal(await keyCount(page), files.size - 1);
  await states(tab, 'ready');
  console.log('PASS · corrupt upgrade rejected, saved version still active');
  version = 'good';
  await check.click();
  await page.locator('.saving-box').getByText('An update is ready.').waitFor({ timeout });
  assert.ok(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting));
  assert.equal(await matchPage(tab), original.body.toString(), 'Waiting version changed an open book');
  assert.equal(await keyCount(page), files.size);
  assert.ok(await tab.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state === 'installed'));
  await page.close();
  assert.equal(await matchPage(tab), original.body.toString());
  await closeAndActivate(context, tab, origin);
  const next = watch(await context.newPage());
  await next.goto(origin + '/');
  await states(next, 'ready');
  assert.equal(await next.evaluate(async ([name, key]) => !!await (await caches.open(name)).match(key),
    [cacheName, cacheKey('/index.html')]), false);
  assert.equal(await matchPage(next), changed.toString());
  assert.equal(await keyCount(next), files.size - 1);
  assert.deepEqual(log.filter(({ key, version }) => version !== 'original' && key.startsWith('/books/')), []);
  report.upgrade = {
    failedKeptOriginal: true, oldClientsUnchanged: true, changed: ['/index.html'],
    unchangedBookRequests: 0, unusedKeyRemoved: true, activeIndexSha256: changedSHA,
  };
  console.log('PASS · atomic update on last tab close, zero book downloads and stale key removed');
  await next.close();
}

async function testPausedUpdate(origin) {
  version = 'original';
  const context = await browser.newContext({ locale: 'zh-CN', reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
  });
  const page = watch(await context.newPage());
  slow = true;
  await page.goto(origin);
  await states(page, 'paused');
  await open(page);
  await adjust(page);
  await page.waitForFunction(() => +document.querySelector('.offline-button').dataset.count >= 1, null, { timeout });
  await adjust(page);
  await states(page, 'paused');
  slow = false;
  await page.reload();
  await states(page, 'paused');
  await open(page);
  const saved = await count(page);
  const keys = await keyCount(page);
  assert.ok(saved > 0 && saved < 50);
  const start = log.length;
  version = 'good';
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update() });
  await page.locator('.saving-box').getByText('An update is ready.').waitFor({ timeout });
  assert.equal(await keyCount(page), keys + 1, 'Update downloaded more than the changed index');
  assert.equal(await matchPage(page), original.body.toString());
  assert.equal(await page.locator('.offline-control').count(), 0);
  // A foreground request in an old window still works but does not make an
  // offline promise that the waiting edition cannot necessarily fulfil.
  const foreground = await page.evaluate(async ([name, choices]) => {
    const cache = await caches.open(name);
    for (const [path, key] of choices) {
      if (await cache.match(key)) continue;
      const response = await fetch(path);
      const bytes = await response.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      return { path, sha: Array.from(hash, (v) => v.toString(16).padStart(2, '0')).join('') };
    }
  }, [cacheName, [...files.keys()].filter((k) => k.endsWith('/page-2.webp')).map((k) => [k, cacheKey(k)])]);
  assert.equal(foreground.sha, files.get(foreground.path).sha256);
  assert.equal(await keyCount(page), keys + 1);
  assert.equal(await count(page), saved);
  await closeAndActivate(context, page, origin);
  const next = watch(await context.newPage());
  await next.goto(origin);
  await states(next, 'paused');
  assert.equal(await count(next), saved);
  assert.equal(await keyCount(next), keys);
  assert.equal(await matchPage(next), changed.toString());
  const requests = log.slice(start).filter(({ key }) => key.startsWith('/books/')).map(({ key }) => key);
  assert.deepEqual(requests, [foreground.path]);
  report.pausedUpgrade = { saved, keys, paused: true, unchangedBookRequests: 0, foreground: foreground.path };
  console.log('PASS · updating a paused collection keeps only its existing books without resuming');
  await context.close();
  version = 'original';
}

async function testQuota(origin) {
  version = 'original';
  const context = await browser.newContext({ locale: 'zh-CN', reducedMotion: 'reduce' });
  const page = watch(await context.newPage());
  const cdp = await context.newCDPSession(page);
  const quotaSize = 6_000_000;
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize });
  await page.goto(origin + '/');
  await states(page, 'quota');
  const first = await keyCount(page);
  assert.ok(first > 0 && first < files.size - 1);
  await open(page);
  await page.getByText('Not enough storage').waitFor();
  await cdp.send('Storage.overrideQuotaForOrigin', { origin });
  await adjust(page);
  await states(page, 'ready');
  assert.equal(await count(page), 50);
  const result = await checkCache(page);
  report.quota = { quotaSize, before: first, restored: result.files };
  console.log('PASS · quota warning, resumed after restoring space,', result.files, 'assets');
  await context.close();
}

async function testIntegrity(origin) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = watch(await context.newPage());
  const request = async (path) => {
    const buffer = Buffer.from(files.get(path).body);
    // One byte of trailing whitespace. JSON.parse would accept either response.
    buffer[buffer.length - 1] = 32;
    assert.deepEqual(JSON.parse(buffer), json(path));
    assert.notEqual(digest(buffer), files.get(path).sha256);
    await page.route(origin + path, (route) => route.fulfill({ body: buffer, contentType: 'application/json' }), { times: 1 });
  };
  const slug = 'bear-borrows-the-moon';
  const retry = page.locator('.library-state[role="alert"] button');
  await request('/books/index.json');
  await page.goto(origin);
  await retry.click();
  await page.locator('.books-grid').waitFor();
  await request('/books/' + slug + '/book.json');
  await page.locator('#book-' + slug).click();
  await retry.click();
  await page.locator('.reader .page-art img').first().evaluate((img) => img.decode());
  report.firstVisitIntegrity = ['catalog', 'book'];
  console.log('PASS · changed catalog and book detected on first visit, retry restores reading');
  await context.close();
}

async function testSlowOpen(origin) {
  const slug = 'bear-borrows-the-moon';
  const reader = [...files.keys()].find((key) => /^\/assets\/PictureReader-.*\.js$/.test(key));
  assert.ok(reader, 'Missing reader chunk');
  // Give each case a cold module cache. Hold all requests for the asset at
  // the origin, including any speculative modulepreload before import().
  for (const key of ['/books/' + slug + '/book.json', reader]) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    try {
      const page = watch(await context.newPage());
      pendingOpen = { key, request: Promise.withResolvers(), release: Promise.withResolvers() };
      await page.goto(origin);
      await page.locator('#book-' + slug).click();
      let timer;
      try {
        await Promise.race([pendingOpen.request.promise, new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('Missing held request: ' + key)), 20000);
        })]);
        await page.locator('.library-state[role="status"]').getByRole('button', { name: 'Back to library' }).click();
        await page.locator('.books-grid').waitFor();
      } finally {
        clearTimeout(timer);
        pendingOpen.release.resolve();
        pendingOpen = undefined;
      }
      await page.waitForLoadState('networkidle');
      assert.ok(await page.locator('.books-grid').isVisible());
      await page.locator('#book-' + slug).click();
      await page.locator('.reader .page-art img').first().evaluate((img) => img.decode());
    } finally {
      pendingOpen?.release.resolve();
      pendingOpen = undefined;
      await context.close();
    }
  }
  report.slowOpen = ['manifest', 'reader'];
  console.log('PASS · return to shelf while book or reader is pending and reopen');
}

// A reader can start the ZIP launcher with Wi-Fi already disabled.
// Override only the OS signal, leaving the actual loopback server reachable.
async function testLocalInstall(origin) {
  version = 'original';
  const context = await browser.newContext({ locale: 'zh-CN', reducedMotion: 'reduce' });
  const page = watch(await context.newPage());
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.overrideNetworkState', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });
  await page.addInitScript(() => localStorage.setItem('paperstage.library.offline', 'pause'));
  await page.goto(origin);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  await states(page, 'paused');
  assert.equal(await count(page), 0);
  await open(page);
  await page.getByRole('button', { name: 'Resume saving' }).waitFor();
  assert.equal(await page.locator('.volume').count(), 50);
  await adjust(page);
  await states(page, 'ready');
  assert.equal(await count(page), 50);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  const localCache = await checkCache(page);
  assert.deepEqual(localCache, report.cache);
  report.localStart = { online: false, pausedShelf: 50, saved: await count(page), files: localCache.files };
  await context.close();
  console.log('PASS · offline network indicator, local first visit, pause, resume and 50 saved books');
}

async function testChunkFailure(origin) {
  // A fresh document for each failure. The origin rejects both modulepreload
  // and import attempts until the reader can offer a retry.
  for (const ext of ['.js', '.css']) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = watch(await context.newPage());
    const slug = 'bear-borrows-the-moon';
    const saved = interrupted.length;
    blockedChunk = ext;
    await page.goto(origin);
    await page.locator('#book-' + slug).click();
    const alert = page.getByRole('alert').filter({ hasText: 'The reader could not load.' });
    await alert.waitFor();
    assert.equal(await alert.getByRole('link').getAttribute('href'), '#library');
    assert.ok(interrupted.length > saved);
    blockedChunk = undefined;
    await alert.getByRole('button', { name: 'Reload' }).click();
    await page.locator('.reader .page-art img').first().evaluate((img) => img.decode());
    assert.equal(new URL(page.url()).hash, '#read/' + slug);
    await context.close();
  }
  report.readerChunkRecovery = true;
  report.interruptions = [...new Set(interrupted)];
  console.log('PASS · interrupted reader script and style both return to the same story on retry');
}

try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  // Chromium suppresses installability in an incognito context.
  const context = persistent = await chromium.launchPersistentContext('', {
    ...launch, locale: 'zh-CN', reducedMotion: 'reduce', serviceWorkers: 'allow',
  });
  report.browser = 'Chromium ' + context.browser().version();
  context.on('request', (r) => {
    const url = new URL(r.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) errors.push('External request ' + url.href);
  });
  const page = watch(context.pages()[0] ?? await context.newPage());
  await testFirstVisit(context, page, origin);
  const tab = watch(await context.newPage());
  await testResumption(context, page, tab, origin);
  await testUpdate(context, page, tab, origin);
  await context.close();
  persistent = undefined;
  browser = await chromium.launch(launch);
  await testQuota(origin);
  await testPausedUpdate(origin);
  await testIntegrity(origin);
  await testChunkFailure(origin);
  await testSlowOpen(origin);
  await testLocalInstall(origin);
  assert.deepEqual(errors, []);
  report.verifiedAt = new Date().toISOString();
  mkdirSync(join(root, 'dist'), { recursive: true });
  writeFileSync(join(root, 'dist/pwa-update-checks.json'), JSON.stringify(report, null, 2) + '\n');
} catch (error) {
  for (const page of (persistent ? [persistent] : browser?.contexts() ?? []).flatMap((c) => c.pages())) {
    console.error(await page.evaluate(() => ({
      url: location.href, state: document.querySelector('.offline-button')?.dataset.state,
      label: document.querySelector('.saving-box')?.textContent || document.querySelector('.library-state')?.textContent,
    })).catch(() => '-'));
  }
  throw error;
} finally {
  server.closeAllConnections();
  server.close();
  await persistent?.close();
  await browser?.close();
}
