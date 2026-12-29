/** On the installed, disconnected PWA, turn every leaf forwards and backwards.
 * Inspect the actual WebGL pipeline, both rendered faces and renderer lifetimes. */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { checkCache, executablePath, files, json, root } from './pwa-fixture.mjs';
import { checkedBook } from './release-fixture.mjs';
import { bookHash } from './verification-reports.mjs';
import { faceError, observe } from './three-checks.mjs';

const { values } = parseArgs({ options: { sample: { type: 'string' } } });
const sample = values.sample?.split(',');
const list = json('/books/index.json').books.filter((book) => !sample || sample.includes(book.slug));
assert.equal(list.length, sample?.length ?? 50);
const viewport = { width: 1366, height: 960 };

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  const file = files.get(path === '/' ? '/index.html' : path);
  if (!file) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': file.type, 'Cache-Control': 'no-store' });
  res.end(file.body);
});
async function stop() {
  if (!server.listening) return;
  const closed = once(server, 'close');
  server.close();
  server.closeAllConnections();
  await closed;
}

const browser = await chromium.launch({
  executablePath, args: ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
const page = await browser.newPage({ viewport, reducedMotion: 'no-preference', locale: 'en-US' });
page.setDefaultTimeout(45000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('response', (r) => { if (r.status() >= 400) errors.push(r.url()) });
const click = (selector) => page.locator(selector).evaluate((element) => element.click());
const spread = async (n, id) => {
  const src = await page.locator('.spread[data-page="' + n + '"] .page-art img').evaluate(async (image) => {
    await image.decode();
    return image.getAttribute('src');
  });
  assert.equal(src, '/books/' + id + '/page-' + n + '.webp');
};
async function face(unit, label) {
  const differences = await page.evaluate(faceError, unit);
  assert.ok(differences && differences[0] < 9 && differences[0] < Math.min(...differences.slice(1)),
    label + ' / ' + (unit ? 'picture' : 'text') + ' texture ' + differences);
  return +differences[0].toFixed(3);
}
async function turn(slug, target, forward) {
  const label = slug + ' / ' + (forward ? 'forward ' : 'back ') + target;
  const unit = forward ? 0 : 1;
  const base = await page.evaluate(() => window.qa.draws.length);
  await click(forward ? '.next-page' : '.previous-page');
  await spread(target, slug);
  const renderer = await page.locator('.turn-surface').evaluate((canvas) =>
    !canvas.hidden && [canvas.dataset.turn, canvas.dataset.renderer]);
  assert.deepEqual(renderer, [forward ? 'next' : 'back', 'three'], label);
  const first = await face(unit, label);
  await page.clock.fastForward(325);
  const middle = await page.evaluate(() => window.qa.draws.at(-1));
  assert.ok(middle.depth > 300, label + ' no depth');
  await page.clock.fastForward(321);
  const last = await face(1 - unit, label);
  await page.clock.fastForward(30);
  const draws = await page.evaluate((base) => {
    const qa = window.qa;
    const surface = document.querySelector('.turn-surface');
    if (!surface.hidden || surface.height || surface.width) throw Error('Sheet still active');
    if (qa.resources.Texture.created !== qa.resources.Texture.deleted) throw Error('Unreleased textures');
    return qa.draws.slice(base);
  }, base);
  assert.ok(draws.length >= 3 && draws.every((draw) => draw.zTest && draw.triangles === 768), label);
  return { target, front: forward ? first : last, back: forward ? last : first,
    depth: Math.round(middle.depth), draws: draws.length };
}
async function exercise(slug, spreadCount, index) {
  const book = checkedBook(files.get('/books/' + slug + '/book.json').body, slug);
  const hash = bookHash(book, (path) => files.get(path).body);
  assert.equal(book.spreads.length, spreadCount);
  await click('#book-' + slug);
  await spread(1, slug);
  assert.equal(await page.locator('.reader ruby, .reader rt, .pinyin-toggle').count(), 0);
  const forward = [], reverse = [];
  for (let n = 2; n <= spreadCount; n++) forward.push(await turn(slug, n, true));
  for (let n = spreadCount - 1; n >= 1; n--) reverse.push(await turn(slug, n, false));
  await click('.reader-back');
  await page.locator('.books-grid').waitFor();
  const lifetime = await page.evaluate(() => {
    const { contexts, resources, errors, projection, gl } = window.qa;
    return { contexts, errors, resources, projection, lost: gl.isContextLost() };
  });
  assert.equal(lifetime.contexts, index + 1);
  assert.ok(lifetime.lost && lifetime.projection);
  assert.deepEqual(lifetime.errors, []);
  for (const { created, deleted } of Object.values(lifetime.resources)) assert.equal(created, deleted, slug);
  assert.deepEqual(errors, []);
  return { slug, bookSha256: hash, pages: spreadCount, forward, reverse, lifetime };
}
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  await page.addInitScript(observe, 'three');
  await page.goto(origin);
  await page.locator('.offline-button[data-state=ready][data-count="50"]').waitFor({ timeout: 240000 });
  const cache = await checkCache(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.clearBrowserCache');
  await stop();
  await page.context().setOffline(true);
  const response = await page.reload({ waitUntil: 'domcontentloaded' });
  assert.ok(response?.fromServiceWorker());
  await page.locator('.offline-button[data-state=ready]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:00:05Z'));
  const results = [];
  for (const { slug, title, spreadCount } of list) {
    const row = await exercise(slug, spreadCount, results.length);
    results.push(row);
    console.log('PASS ·', results.length + '/' + list.length, title, row.forward.length, 'forward,',
      row.reverse.length, 'reverse, all textures and buffers released');
  }
  const turns = results.flatMap(({ forward, reverse }) => [...forward, ...reverse]);
  const report = {
    browser: 'Chromium ' + browser.version(), verifiedAt: new Date().toISOString(),
    serviceWorkerSha256: files.get('/sw.js').sha256, viewport, cache,
    offline: true, language: 'en', turns: turns.length, faces: turns.length * 2,
    triangles: 768, draws: turns.reduce((n, r) => n + r.draws, 0), results,
  };
  if (!sample) {
    assert.equal(report.turns, 620);
    assert.equal(report.results.at(-1).lifetime.resources.Texture.deleted, report.turns * 2);
    mkdirSync(join(root, 'dist'), { recursive: true });
    writeFileSync(join(root, 'dist', 'three-library-checks.json'), JSON.stringify(report, null, 2) + '\n');
  }
  console.log('PASS ·', list.length, 'offline books,', report.turns, 'turns and', report.faces, 'upright faces');
} finally {
  await browser.close();
  await stop();
}
