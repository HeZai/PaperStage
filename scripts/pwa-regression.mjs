/** Install from the production build, stop the origin, then read from a new Chromium process. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root, executablePath, files, json, checkCache } from './pwa-fixture.mjs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { observePlayer } from './book-checks.mjs';
import { bookHash, wordBankPaths } from './verification-reports.mjs';
import { checkedBook } from './release-fixture.mjs';

const { values } = parseArgs({ options: { sample: { type: 'string' } } });
const sample = values.sample?.split(',');
const catalog = json('/books/index.json').books;
assert.equal(catalog.length, 50);
assert.equal(new Set(catalog.map((b) => b.slug)).size, 50);
assert.ok(![...files.keys()].some((p) => p.endsWith('/cover.webp')), 'A legacy jacket was shipped');
const books = catalog.filter((b) => !sample || sample.includes(b.slug)).map(({ slug, spreadCount }) => {
  const book = checkedBook(files.get('/books/' + slug + '/book.json').body, slug);
  assert.equal(book.id, slug);
  assert.equal(book.spreads.length, spreadCount);
  return { book, bookSha256: bookHash(book, (path) => files.get(path).body) };
});
assert.equal(books.length, sample?.length ?? 50, 'Unknown or repeated sample slug');
const sounds = [...files.keys()].filter((p) => p.startsWith('/books/sounds/') && p.endsWith('.mp3'));
assert.equal(sounds.length, 11);

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  const file = files.get(path === '/' ? '/index.html' : path);
  if (!file) return res.writeHead(404).end();
  res.writeHead(200, {
    'Content-Type': file.type, 'Content-Length': file.body.length,
    'Cache-Control': path === '/sw.js' ? 'no-cache' : 'public, max-age=3600',
  });
  res.end(req.method === 'HEAD' ? undefined : file.body);
});
async function stopServer() {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
}

async function checkManifest(page) {
  const manifest = json('/manifest.webmanifest');
  const href = await page.locator('link[rel~="manifest"]').evaluate((el) => el.href);
  assert.equal(href, new URL('/manifest.webmanifest', page.url()).href);
  assert.deepEqual(await page.evaluate(async (url) => (await fetch(url)).json(), href), manifest);
  assert.ok(manifest.name || manifest.short_name);
  assert.match(manifest.lang, /^en(?:-|$)/);
  assert.doesNotMatch(JSON.stringify(manifest), /\p{Script=Han}/u);
  assert.ok(['standalone', 'fullscreen', 'minimal-ui'].includes(manifest.display));
  assert.ok(manifest.start_url, 'Missing start URL');
  const start = new URL(manifest.start_url, href);
  assert.equal(start.origin, new URL(page.url()).origin);
  assert.ok(start.href.startsWith(new URL(manifest.scope ?? './', href).href));
  assert.ok(start.pathname === '/' || files.get(start.pathname)?.type.startsWith('text/html'), 'Missing start document');
  const dimensions = [];
  for (const icon of manifest.icons) {
    const url = new URL(icon.src, href);
    assert.equal(url.origin, start.origin);
    assert.ok(files.has(url.pathname), 'Missing icon ' + url.pathname);
    if (icon.type) assert.equal(icon.type, files.get(url.pathname).type);
    const size = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth + 'x' + img.naturalHeight;
    }, url.href);
    assert.ok(icon.sizes.split(/\s+/).includes(size) || icon.sizes === 'any', 'Icon size mismatch ' + icon.src);
    dimensions.push(size);
  }
  for (const size of ['192x192', '512x512']) assert.ok(dimensions.includes(size), 'Missing app icon ' + size);
  return { startUrl: manifest.start_url, display: manifest.display, icons: dimensions };
}

async function checkSounds(paths) {
  const decoder = new OfflineAudioContext(1, 1, 24000);
  const results = [];
  for (const path of paths) {
    const response = await fetch(path);
    if (!response.ok) throw Error('Unavailable sound ' + path);
    const audio = await decoder.decodeAudioData(await response.arrayBuffer());
    const data = audio.getChannelData(0);
    let energy = 0;
    for (const sample of data) energy += sample * sample;
    if (!(Math.sqrt(energy / data.length) > .001)) throw Error('Silent clip ' + path);
    results.push({ path, durationMs: Math.round(audio.duration * 1000) });
  }
  return results;
}

async function checkSpeech(page, button, track) {
  await page.evaluate(() => { window.measure.calls.length = window.measure.sounds.length = 0 });
  await button.click();
  await page.waitForFunction(() => window.measure.calls.length || document.querySelector('.audio-error'));
  const clip = await page.evaluate(async ({ src, sha256 }) => {
    const { calls, buffer } = window.measure;
    if (calls.length !== 1 || calls[0].state !== 'running') throw Error('Speech did not start');
    await window.measure.assertSource(calls[0], src, sha256);
    const { offset, duration } = calls[0];
    const data = buffer.getChannelData(0);
    const from = Math.round(offset * buffer.sampleRate);
    const to = Math.round((offset + duration) * buffer.sampleRate);
    let energy = 0;
    for (let i = from; i < to; i++) energy += data[i] * data[i];
    return { startMs: Math.round(offset * 1000), durationMs: Math.round(duration * 1000), rms: Math.sqrt(energy / (to - from)) };
  }, { src: track.src, sha256: files.get(track.src).sha256 });
  assert.equal(clip.startMs, track.startMs);
  assert.equal(clip.durationMs, track.durationMs);
  assert.ok(clip.rms > .001, 'Silent speech');
  return { id: track.id, src: track.src, ...clip };
}

async function inspectSpread(el) {
  const image = el.querySelector('.page-art img');
  await image.decode();
  if (!image.naturalWidth || !image.clientWidth) throw Error('Missing illustration');
  if (el.querySelector('ruby, rt, .chinese, [lang|=zh]') || /\p{Script=Han}/u.test(el.textContent)) {
    throw Error('Unexpected non-English spread');
  }
  return {
    image: image.getAttribute('src'), english: el.querySelector('.english p').textContent,
    prompt: el.querySelector('.find-message').textContent,
  };
}

async function readBook(page, { book, bookSha256 }, reload) {
  const slug = book.id;
  const open = page.locator('#book-' + slug);
  await open.scrollIntoViewIfNeeded();
  const jacket = await open.locator('img').evaluate(async (img) => { await img.decode(); return img.getAttribute('src') });
  assert.equal(jacket, book.cover.coverArt.src);
  assert.ok(book.spreads.some((s) => s.sceneLayers[0].asset.src === jacket));
  await open.click();
  const reader = page.locator('.reader[data-book="' + slug + '"]');
  await reader.waitFor();
  const voice = '/books/' + slug + '/voice.mp3';
  const banks = wordBankPaths(book);
  const narrated = book.spreads.some((s) => s.sentences[0].audioTrackId);
  let pages = 0;
  let speech, sharedSpeech;
  for (const spread of book.spreads) {
    const number = spread.index + 1;
    const article = reader.locator('.spread[data-page="' + number + '"]');
    if (reload && number === 2) {
      await article.locator('.page-art img').evaluate((img) => img.decode());
      await page.waitForFunction((id) => JSON.parse(localStorage.getItem('paperstage.library.v1'))?.history?.[id]?.page === 1, slug);
      assert.equal(new URL(page.url()).hash, '#read/' + slug);
      const response = await page.reload({ waitUntil: 'domcontentloaded' });
      assert.ok(response?.fromServiceWorker(), 'Deep link did not reload from the service worker');
    }
    const line = spread.sentences[0];
    const clue = book.guide.discoveries[spread.index];
    assert.deepEqual(await article.evaluate(inspectSpread), {
      image: spread.sceneLayers[0].asset.src, english: line.text, prompt: clue.question,
    }, slug + ' page ' + number);
    // A decoded image alone can hide a missing lazy renderer in an offline installation.
    await article.locator('.scene-host[data-scene="' + spread.id + '"] canvas').waitFor();
    if (number === 1) {
      assert.equal(await reader.getAttribute('data-graphics'), 'software');
      await reader.locator('.graphics-note').waitFor();
      if (reload) {
        const driver = await article.locator('.scene-host canvas').evaluate((canvas) => {
          const gl = canvas.getContext('webgl2');
          if (!gl || gl.isContextLost()) throw Error('WebGL unavailable on the active canvas');
          const debug = gl.getExtension('WEBGL_debug_renderer_info');
          return gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
        });
        console.log('Offline WebGL renderer ·', driver);
      }
      await article.locator('.find-target').tap();
      await article.locator('.find-field[data-state=success]').waitFor();
      assert.equal(await article.locator('.find-message').textContent(), clue.feedback);
    }
    const tracks = new Map(spread.audioTracks.map((t) => [t.id, t]));
    const playWord = (index) => checkSpeech(page, article.locator('.read-word').nth(index),
      tracks.get(line.words[index].audioTrackId));
    if (!speech && line.audioTrackId) {
      speech = await checkSpeech(page, article.locator('.english .line-audio'), tracks.get(line.audioTrackId));
    } else if (!narrated && !pages) {
      // Shared-reading titles still have a local sprite with book-specific words.
      const local = line.words.findIndex((w) => tracks.get(w.audioTrackId)?.src === voice &&
        (slug !== 'grumpy-little-train' || w.audioTrackId === 'word-train'));
      assert.ok(local >= 0, 'Missing opening private word ' + slug);
      speech = await playWord(local);
    }
    if (!sharedSpeech && banks.length) {
      const shared = line.words.findIndex((w) => banks.includes(tracks.get(w.audioTrackId)?.src));
      if (shared >= 0) sharedSpeech = await playWord(shared);
    }
    await reader.locator('.next-page').click();
    pages++;
  }
  assert.equal(speech?.src, voice);
  if (banks.length) assert.ok(banks.includes(sharedSpeech?.src), 'No shared word played in ' + slug);
  const quiz = book.guide.quiz;
  assert.equal(await reader.locator('.book-quiz h2').textContent(), quiz.question);
  const options = reader.locator('.quiz-options button');
  assert.deepEqual((await options.allTextContents()).map((s) => s.slice(1)), quiz.choices);
  await options.nth(quiz.answer).click();
  await reader.locator('.quiz-options .answer-right').waitFor();
  assert.equal(await reader.locator('.quiz-feedback').textContent(), quiz.explanation);
  const cover = await reader.locator('.quiz-cover img').evaluate(async (img) => { await img.decode(); return img.getAttribute('src') });
  assert.equal(cover, book.cover.coverArt.src);
  await reader.locator('.quiz-actions .primary-action').click();
  assert.equal(await open.locator('.volume-status').textContent(), 'Finished');
  return { slug, pages, bookSha256, speech, sharedSpeech, quizVerified: true, scenes: pages, discoveryVerified: true };
}

const profile = mkdtempSync(join(tmpdir(), 'paperstage-pwa-'));
const errors = [];
const served = new Set();
let context;
async function openBrowser(origin, offline) {
  // The library must draw real WebGL frames offline. Keep CSS compositing
  // off SwiftShader so a headless runner only emulates the 3D scene.
  context = await chromium.launchPersistentContext(profile, {
    executablePath, args: ['--disable-dev-shm-usage', '--disable-gpu-compositing', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    serviceWorkers: 'allow', offline,
    viewport: { width: 1024, height: 768 }, locale: 'zh-CN', hasTouch: true, reducedMotion: 'reduce',
  });
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) errors.push('External dependency ' + url.href);
  });
  const page = context.pages()[0] ?? await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push(r.failure()?.errorText + ' ' + r.url()));
  page.on('response', (response) => {
    if (!response.url().startsWith(origin + '/')) return;
    if (!response.ok()) errors.push(response.status() + ' ' + response.url());
    if (!offline) return;
    if (!response.fromServiceWorker()) errors.push('Bypassed service worker ' + response.url());
    else served.add(new URL(response.url()).pathname);
  });
  if (offline) await page.addInitScript(observePlayer);
  const cdp = await context.newCDPSession(page);
  const { product } = await cdp.send('Browser.getVersion');
  if (offline) {
    await context.setOffline(true);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    // Some Chromium releases separate the OS connection indicator from request throttling.
    // Both must be offline, in addition to stopping the actual server.
    const disconnected = { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 };
    await cdp.send('Network.emulateNetworkConditions', disconnected);
    await cdp.send('Network.overrideNetworkState', disconnected).catch(() => {});
  }
  const response = await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  assert.equal(await page.evaluate(() => navigator.onLine), !offline);
  if (offline) assert.ok(response?.fromServiceWorker(), 'Cold navigation bypassed the service worker');
  await page.locator('.books-grid').waitFor();
  if (!offline) await page.locator('.offline-button[data-state="ready"]').waitFor({ timeout: 240000 });
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  const controller = await page.evaluate(() => navigator.serviceWorker.controller.scriptURL);
  assert.equal(new URL(controller).pathname, '/sw.js');
  return { page, cdp, browser: 'Chromium ' + product.split('/').at(-1) };
}

try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const online = await openBrowser(origin, false);
  const cache = await checkCache(online.page);
  assert.deepEqual(errors, []);
  console.log('PASS · fresh install ·', cache.files, 'verified cached files ·', cache.bytes, 'bytes');
  await online.cdp.send('Network.clearBrowserCache');
  await stopServer();
  await context.close();
  context = undefined;

  // No route stubs, open tabs or HTTP server survive the process boundary.
  const { page, browser } = await openBrowser(origin, true);
  assert.deepEqual(await checkCache(page), cache);
  const manifest = await checkManifest(page);
  const soundClips = await page.evaluate(checkSounds, sounds);
  const shelf = await page.locator('.volume').evaluateAll((cards) => cards.map((c) => c.dataset.slug));
  assert.deepEqual(shelf.sort(), catalog.map((b) => b.slug).sort());
  assert.deepEqual(errors, []);
  console.log('PASS · offline cold start · app manifest, icons and', soundClips.length, 'decoded sounds');
  const results = [];
  for (const item of books) {
    try {
      const result = await readBook(page, item, !results.length);
      assert.deepEqual(errors, []);
      const paths = ['/books/' + result.slug + '/book.json', ...item.book.spreads.map((s) => s.sceneLayers[0].asset.src)];
      for (const path of paths) assert.ok(served.has(path), 'Missing SW response ' + path);
      for (const clip of [result.speech, result.sharedSpeech].filter(Boolean)) {
        assert.ok(served.has(clip.src), 'Missing SW response ' + clip.src);
      }
      results.push(result);
      console.log('PASS ·', result.slug, '·', result.scenes, 'offline scenes, discovery, speech and quiz');
    } catch (error) {
      throw Error(item.book.id + ' · ' + error.message, { cause: error });
    }
  }
  for (const path of ['/books/index.json', '/manifest.webmanifest', ...sounds]) {
    assert.ok(served.has(path), 'Missing SW response ' + path);
  }
  if (!sample) {
    assert.equal(results.length, 50);
    assert.equal(results.reduce((n, row) => n + row.pages, 0), 360);
    const report = {
      verifiedAt: new Date().toISOString(), browser, serviceWorkerSha256: files.get('/sw.js').sha256,
      cache, manifest, soundClips, offlinePaths: served.size, deepLinkResumed: results[0].slug, results,
    };
    mkdirSync(join(root, 'dist'), { recursive: true });
    writeFileSync(join(root, 'dist/pwa-checks.json'), JSON.stringify(report, null, 2) + '\n');
  }
} finally {
  try {
    await stopServer();
    await context?.close();
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
