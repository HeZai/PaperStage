import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { TOPICS } from '@paperstage/schema';
import {
  root, booksPath, editions, catalogEntry, assembleEdition, readVoiceIndex,
} from '../packages/pipeline/src/library.ts';
import { assertEnglishPage, checkVolume, observePlayer } from './book-checks.mjs';
import { checkJourney, checkRecovery } from './reader-journey.mjs';
import { expectedFile } from './release-fixture.mjs';

const { values } = parseArgs({ options: {
  sample: { type: 'string' }, report: { type: 'boolean' }, offline: { type: 'string' }, journey: { type: 'boolean' },
} });
const { BOOKS_BASE, CHROMIUM_PATH } = process.env;
if (values.report && (values.sample || values.offline || BOOKS_BASE)) throw Error('Reports require all books in the local production build.');
const publicRoot = join(root, 'apps/web/public');
const dist = join(root, 'apps/web/dist');
const releaseHash = () => createHash('sha256').update(readFileSync(join(dist, 'sw.js'))).digest('hex');
const all = editions();
const selected = values.sample ? values.sample.split(',') : all.map(({ story }) => story.slug);
const volumes = all.filter(({ story }) => selected.includes(story.slug));
assert.equal(volumes.length, selected.length, 'Unknown or repeated book requested');
assert.ok(volumes.length);
const index = JSON.parse(readFileSync(join(booksPath, 'index.json'), 'utf8')).books;
assert.doesNotMatch(JSON.stringify(index), /\p{Script=Han}|pinyin|cover\.webp/iu);
assert.deepEqual(index.sort((a, b) => a.rank - b.rank), all.map(catalogEntry), 'Catalog and manuscripts differ');
if (!BOOKS_BASE && !values.offline && !existsSync(join(dist, 'index.html'))) throw Error('Run npm run build before testing the bookshelf.');
const serviceWorkerSha256 = values.report ? releaseHash() : undefined;
const filesChecked = new Set();
const offlineBytes = values.offline ? readFileSync(values.offline) : null;
const bundled = new Map();
if (offlineBytes) {
  // Match the actual shipped bytes to the source before the network-disabled run.
  const tag = Buffer.from('<script type="application/octet-stream" id="resource:');
  let start = 0;
  while ((start = offlineBytes.indexOf(tag, start)) !== -1) {
    start += tag.length;
    const end = offlineBytes.indexOf('">', start);
    const next = offlineBytes.indexOf('</script>', end + 2);
    assert.ok(end > start && next > end);
    const path = offlineBytes.toString('utf8', start, end);
    assert.ok(!bundled.has(path), 'Duplicate bundled resource ' + path);
    bundled.set(path, offlineBytes.subarray(end + 2, next));
    start = next + 9;
  }
}
function checkAsset(path) {
  if (filesChecked.has(path)) return;
  if (values.offline) {
    const resource = bundled.get(path);
    assert.ok(resource, 'Missing offline resource ' + path);
    const original = expectedFile(path);
    if (path.endsWith('.json')) {
      assert.ok(resource.equals(original), 'Stale offline manifest ' + path);
    } else {
      assert.ok(Buffer.from(resource.toString('ascii'), 'base64').equals(original), 'Stale offline media ' + path);
    }
  }
  if (!BOOKS_BASE && !values.offline) {
    assert.ok(expectedFile(path).equals(readFileSync(join(dist, path))), 'Stale build: ' + path);
  }
  filesChecked.add(path);
}
checkAsset('/books/index.json');
for (const sound of ['open', 'page', 'back', 'heart', 'success', 'finish', 'moonlight', 'garden', 'harbor', 'workshop', 'sky']) {
  checkAsset('/books/sounds/' + sound + '.mp3');
}
for (const file of ['fox', 'topics', 'fox-above-the-clouds', 'bear-borrows-the-moon', 'leaf-boat-ahoy']) {
  checkAsset('/library/' + file + '.webp');
}
const books = volumes.map((volume) => {
  const voice = readVoiceIndex(volume);
  const book = assembleEdition(volume, voice);
  const path = '/books/' + book.id + '/book.json';
  assert.equal(book.locale, 'en-US');
  assert.doesNotMatch(JSON.stringify(book), /\p{Script=Han}|pinyin|"translation"|cover\.webp/iu, book.id);
  assert.equal(book.spreads.length, book.guide.discoveries.length, 'Every page needs a scene');
  assert.equal(new Set(book.guide.discoveries.map((d) => d.question)).size, book.spreads.length, 'Repeated prompt in ' + book.id);
  assert.deepEqual(JSON.parse(readFileSync(join(publicRoot, path), 'utf8')), book);
  checkAsset(path);
  checkAsset(book.cover.coverArt.src);
  for (const spread of book.spreads) {
    for (const layer of spread.sceneLayers) checkAsset(layer.asset.src);
    for (const audio of spread.audioTracks) checkAsset(audio.src);
  }
  return { book, voice, results: [] };
});
const scenes = books.flatMap(({ book }) => book.guide.discoveries);
const outlines = scenes.flatMap(({ cut, layer, foreground }) => [cut, layer, foreground]);
assert.equal(new Set(outlines.map(String)).size, 3 * scenes.length, 'Repeated paper outline in the library');

const sizes = [{ width: 1180, height: 820 }, { width: 390, height: 844 }];
const executablePath = CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
// Exercise every page in the lightweight fallback, including the standalone
// edition. The Three.js suite separately exercises normal motion and WebGL.
const browser = await chromium.launch({
  executablePath, args: ['--disable-dev-shm-usage', '--disable-webgl', '--disable-gpu-compositing'],
});
let server;
try {
  server = BOOKS_BASE || values.offline ? null : await preview({
    root: join(root, 'apps/web'), configFile: false,
    preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  });
  const base = values.offline ? 'https://books.invalid/index.html' : BOOKS_BASE || server.resolvedUrls.local[0];
  let sound;
  if (values.offline && (!values.sample || values.journey)) {
    const { checkSound } = await import('./sound-regression.mjs');
    const context = await browser.newContext({
      locale: 'en-US', hasTouch: true, isMobile: true, reducedMotion: 'reduce', offline: true,
    });
    const page = await context.newPage();
    const requests = [];
    try {
      await offlineRoute(context, base, requests);
      sound = await checkSound(page, (reload) => loadDocument(page, base, reload));
      assert.deepEqual(requests, []);
      console.log('PASS · offline music, effects, English speech and quiet page turns');
    } finally {
      await context.close();
    }
  }
  for (const [i, viewport] of sizes.entries()) {
    const tablet = i === 0;
    const context = await browser.newContext({
      viewport, locale: tablet ? 'en-US' : 'zh-CN', hasTouch: true, isMobile: true, reducedMotion: 'reduce',
      offline: !!values.offline || base.startsWith('file:'),
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    if (values.offline) {
      await offlineRoute(context, base, errors);
    }
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 300)) });
    page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url().slice(0, 120)) });
    await page.addInitScript(observePlayer);
    const loadPage = (reload = false) => loadDocument(page, base, reload);
    let name = 'shelf';
    try {
      await loadPage();
      await page.locator('.books-grid').waitFor();
      await checkShelf(page);
      assert.deepEqual(errors, []);
      for (const [idx, row] of books.entries()) {
        name = row.book.id;
        const result = await checkVolume(page, row.book, row.voice, idx === 0);
        assert.deepEqual(errors, [], name + ' console / network errors: ' + errors.join(', '));
        row.results.push(result);
        console.log(viewport.width + '×' + viewport.height, (idx + 1) + '/' + books.length,
          row.book.title, result.spreadCountVerified + ' pages', result.scenePartsVerified + ' pieces', result.clipsVerified + ' clips ✓');
      }
      name = 'history';
      await loadPage(true);
      await checkHistory(page, books);
      if (!values.sample || values.journey) {
        name = 'autoplay';
        await checkJourney(page, books[0].book, tablet);
      }
      assert.deepEqual(errors, []);
    } catch (e) {
      const folder = join(tmpdir(), 'paperstage-regression');
      mkdirSync(folder, { recursive: true });
      const file = join(folder, name + '-' + viewport.width + '.png');
      await page.screenshot({ path: file, fullPage: true, timeout: 10000 }).catch(() => {});
      console.error({ name, viewport, file, errors });
      throw e;
    } finally {
      await context.close();
    }
  }
  if (!values.offline && !BOOKS_BASE) await checkRecovery(browser, base, books[0].book);
  if (values.report) {
    const { writeReports } = await import('./verification-reports.mjs');
    assert.equal(releaseHash(), serviceWorkerSha256, 'The release changed while the browser was reading it.');
    writeReports(books, browser.version(), serviceWorkerSha256);
  }
  if (values.offline && !values.sample) {
    const { bookHash } = await import('./verification-reports.mjs');
    const proof = {
      browser: 'Chromium ' + browser.version(), verifiedAt: new Date().toISOString(),
      sha256: createHash('sha256').update(offlineBytes).digest('hex'), sound,
      results: books.map(({ book, results }) => ({ slug: book.id, bookSha256: bookHash(book), results })),
    };
    const dest = join(dirname(values.offline), 'offline-checks.json');
    writeFileSync(dest, JSON.stringify(proof, null, 2) + '\n');
  }
  const turns = books.flatMap((row) => row.results).reduce((n, result) => n + result.spreadCountVerified, 0);
  console.log('PASS · ' + books.length + ' titles × ' + sizes.length + ' viewports · ' + turns + ' pages and games without WebGL');
} finally {
  await browser.close();
  if (server) await server.close();
}

async function offlineRoute(context, base, errors) {
  // Reserve a stable origin for local storage. No page content or other resource
  // is fetched by this browser. Each navigation starts with an empty document.
  await context.route('**/*', (route) => {
    const request = route.request();
    if (request.isNavigationRequest() && request.url().split('#')[0] === base) {
      return route.fulfill({ body: '<!doctype html>', contentType: 'text/html; charset=utf-8' });
    }
    errors.push('Offline dependency ' + request.url().slice(0, 100));
    return route.abort();
  });
}

async function loadDocument(page, base, reload = false) {
  const options = { waitUntil: 'domcontentloaded', timeout: 120_000 };
  if (reload) await page.reload(options);
  else await page.goto(base, options);
  if (!offlineBytes) return;
  // The 100+ MiB file is too large for a single Chromium protocol message.
  // Stream the unchanged UTF-8 document to the HTML parser in smaller pieces.
  await page.evaluate(() => { document.open() });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const step = 2 ** 21;
  for (let i = 0; i < offlineBytes.length; i += step) {
    const text = decoder.decode(offlineBytes.subarray(i, i + step), { stream: true });
    await page.evaluate((part) => { document.write(part) }, text);
  }
  await page.evaluate((tail) => { document.write(tail); document.close() }, decoder.decode());
}

async function checkShelf(page) {
  const slugs = () => page.locator('.volume').evaluateAll((elements) => elements.map((el) => el.dataset.slug));
  const ids = index.map((book) => book.slug);
  await assertEnglishPage(page);
  assert.deepEqual(await slugs(), ids);
  assert.equal(await page.locator('.result-count').textContent(), '50 books');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
  for (const [i, slug] of ['fox-above-the-clouds', 'bear-borrows-the-moon', 'leaf-boat-ahoy'].entries()) {
    await page.locator('.feature-dots button').nth(i).click();
    await page.locator('.feature-' + slug + ' .feature-art').evaluate((img) => img.decode());
    assert.equal(await page.locator('.feature h1').textContent(), index.find((b) => b.slug === slug).title);
  }
  const age = page.locator('[aria-label="Filter by age"]');
  for (let level = 1; level <= 5; level++) {
    await age.selectOption(String(level));
    const found = await slugs();
    assert.deepEqual(found, ids.filter((id) => index.find((b) => b.slug === id).summary.level === level));
    assert.equal(found.length, 10);
  }
  await age.selectOption('0');
  for (const topic of TOPICS) {
    await page.locator('.topic-strip button').filter({ hasText: topic }).click();
    assert.deepEqual(await slugs(), index.filter((b) => b.summary.topic === topic).map((b) => b.slug));
  }
  await page.locator('.reset-filters').click();
  const sort = page.locator('[aria-label="Sort books"]');
  await sort.selectOption('oldest');
  assert.deepEqual(await slugs(), index.toSorted((a, b) => b.summary.level - a.summary.level).map((b) => b.slug));
  await sort.selectOption('title');
  assert.deepEqual(await slugs(), index.toSorted((a, b) => a.title.localeCompare(b.title, 'en')).map((b) => b.slug));
  await sort.selectOption('default');
  await page.locator('button[aria-label="List view"]').click();
  await page.locator('.books-list').waitFor();
  await page.locator('button[aria-label="Grid view"]').click();
  const search = page.locator('input[type="search"]');
  await search.fill('No such story 123789');
  await page.locator('.shelf-empty').waitFor();
  assert.equal((await slugs()).length, 0);
  await page.locator('.shelf-empty button').click();
  assert.deepEqual(await slugs(), ids);
  await search.fill(index[0].summary.keywords[0].toUpperCase() + ' ' + index[0].summary.topic);
  assert.ok((await slugs()).includes(ids[0]));
  await search.fill('Age 2 BEAR');
  assert.ok((await slugs()).includes('bear-borrows-the-moon'));
  await search.fill('Grade 3');
  assert.deepEqual(await slugs(), index.filter((b) => b.summary.level === 4).map((b) => b.slug));
  await page.locator('.shelf-search button').click();
}

async function checkHistory(page, books) {
  const expected = books.map(({ book }) => book.id).reverse();
  const found = await page.evaluate(() => JSON.parse(localStorage.getItem('paperstage.library.v1')).discoveries);
  assert.deepEqual(found, Object.fromEntries(books.map(({ book }) => [book.id, book.spreads.map((_, i) => i)])));
  await page.locator('.shelf-header a[href="#history"]').click();
  await page.locator('nav a[aria-current][href="#history"]').waitFor();
  const opened = await page.locator('.volume').evaluateAll((volumes) => volumes.map((v) => v.dataset.slug));
  assert.deepEqual(opened, expected);
  assert.equal(await page.locator('.volume-status').filter({ hasText: 'Finished' }).count(), expected.length);
  await page.locator('.shelf-header a[href="#favorites"]').click();
  await page.locator('nav a[aria-current][href="#favorites"]').waitFor();
  assert.deepEqual(await page.locator('.volume').evaluateAll((els) => els.map((v) => v.dataset.slug)), expected);
  await page.locator('.volume-open').first().click();
  await page.locator('.spread[data-page="1"]').waitFor();
  const game = page.locator('.picture-page');
  const lastBook = books.at(-1).book;
  const total = lastBook.spreads.length;
  assert.equal(await game.locator('.find-count').textContent(), total + ' / ' + total);
  assert.equal(await game.locator('.find-message').textContent(), lastBook.guide.discoveries[0].feedback);
  assert.equal(await game.locator('.find-field').getAttribute('data-state'), 'success');
  await page.keyboard.press('ArrowRight');
  await page.locator('.spread[data-page="2"]').waitFor();
  await page.keyboard.press('ArrowLeft');
  await page.locator('.spread[data-page="1"]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.volume-favorite').first().click();
  assert.equal(await page.locator('.volume').count(), expected.length - 1);
}
