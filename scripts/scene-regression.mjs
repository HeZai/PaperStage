/** Render the released Three.js prints in Chromium. Capture the actual GL
 * buffer at a fixed point on each spring, independently of machine speed. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { executablePath, files, json, root } from './pwa-fixture.mjs';
import { checkedBook } from './release-fixture.mjs';
import { loadDocument, offlineFiles, offlineRoute, offlineUrl } from './offline-fixture.mjs';
import { verifyImage } from './book-checks.mjs';
import { bookHash } from './verification-reports.mjs';
import { grip } from '../apps/web/src/library/discovery.ts';

const { values } = parseArgs({ options: {
  sample: { type: 'string' }, update: { type: 'boolean' }, offline: { type: 'string' },
} });
assert.ok(!values.offline || !values.update, 'Only the web edition can generate new reference sheets');
const standalone = values.offline;
const documentBytes = standalone && readFileSync(standalone);
const releaseFile = documentBytes ? offlineFiles(documentBytes) : (path) => files.get(path).body;
const edition = documentBytes
  ? { offlineSha256: createHash('sha256').update(documentBytes).digest('hex') }
  : { serviceWorkerSha256: files.get('/sw.js').sha256 };
const sample = values.sample?.split(',');
assert.ok(releaseFile('/books/index.json').equals(files.get('/books/index.json').body), 'Stale catalog');
const books = json('/books/index.json').books.filter(({ slug }) => !sample || sample.includes(slug));
assert.equal(books.length, sample?.length ?? 50, 'Unknown or repeated slug');
const output = join(root, 'dist');
const references = join(root, 'e2e/__screenshots__/library');
const failures = join(output, 'scene-failures');
mkdirSync(output, { recursive: true });
if (values.update) mkdirSync(references, { recursive: true });
const env = { viewport: { width: 414, height: 896 }, hasTouch: true, locale: 'en-US',
  reducedMotion: 'no-preference', serviceWorkers: 'block' };
const width = 112, height = 84;
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  const file = files.get(path === '/' ? '/index.html' : path);
  if (!file) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': file.type, 'Content-Length': file.body.length });
  res.end(file.body);
});

// Preserve the GL framebuffer in the test process only. Collect real draws,
// independently of the React events and the renderer’s own scene counters.
function observe() {
  localStorage.setItem('paperstage.library.v1', JSON.stringify({ effects: false }));
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, opts) {
    if (type !== 'webgl2' || this.hasAttribute('data-turn-sheet')) return get.call(this, type, opts);
    return get.call(this, type, { ...opts, preserveDrawingBuffer: true });
  };
  const probe = window.probe = { draws: 0, instanced: 0 };
  const gl = WebGL2RenderingContext.prototype;
  for (const call of ['drawElements', 'drawArrays', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const raw = gl[call];
    gl[call] = function (...args) {
      if (this.canvas.parentElement?.classList.contains('scene-host')) {
        probe.draws++;
        if (call.endsWith('Instanced')) probe.instanced++;
      }
      return raw.apply(this, args);
    };
  }
}

const browser = await chromium.launch({ executablePath, args: [
  '--disable-dev-shm-usage', '--disable-gpu-compositing', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
] });
const page = await browser.newPage({ ...env, offline: !!standalone });
page.setDefaultTimeout(60000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('response', (r) => { if (r.status() >= 400) errors.push(r.url()) });
const click = (selector) => page.locator(selector).evaluate((button) => button.click());
const advance = (ms) => page.clock.fastForward(ms);
const results = [];

async function tapProjected(selector) {
  const pos = await page.locator(selector).evaluate((target) => {
    const box = target.getBoundingClientRect();
    const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
    const surface = target.matches('.pull-tab') ? target : target.parentElement;
    if (box.width < 44 || box.height < 44 || !surface.contains(document.elementFromPoint(x, y))) {
      throw Error('Obscured grip ' + target.className);
    }
    return [x, y];
  });
  await page.touchscreen.tap(...pos);
}

async function tap(point) {
  const pos = await page.evaluate(({ x, y }) => {
    const field = document.querySelector('.find-field');
    const box = field.getBoundingClientRect();
    const u = Math.round(box.x + x * box.width / 1000), v = Math.round(box.y + y * box.height / 1000);
    if (!field.contains(document.elementFromPoint(u, v))) throw Error('Obscured paper at ' + [u, v]);
    return [u, v];
  }, point);
  await page.touchscreen.tap(...pos);
}

async function capture(scene, part, view) {
  const stats = await page.evaluate(({ scene, part, width, height, view }) => {
    const field = document.querySelector('.find-field'), host = field.querySelector('.scene-host');
    const canvas = host.querySelector('canvas');
    const probe = window.probe;
    const d = host.dataset;
    if (!canvas || d.view !== view || d.scene !== scene || canvas !== probe.gl.canvas) throw Error('Stale scene ' + JSON.stringify(d));
    if (part && (d.phase !== 'playing' || d.effect !== 'active' || field.dataset.action !== part)) {
      throw Error('Wrong response ' + JSON.stringify([part, d, field.dataset]));
    }
    if (!part && (d.phase !== 'ready' || d.effect !== 'idle')) throw Error('Not at rest ' + JSON.stringify(d));
    const gl = probe.gl;
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('WebGL drawing error');
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let min = 255, max = 0, changed = 0, opaque = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] >= 252) opaque++;
      min = Math.min(pixels[i], min);
      max = Math.max(pixels[i], max);
      if (probe.rest && Math.abs(pixels[i] - probe.rest[i]) + Math.abs(pixels[i+1] - probe.rest[i+1]) +
        Math.abs(pixels[i+2] - probe.rest[i+2]) > 36) changed++;
    }
    // Corners around a real book are transparent. A full-bleed print has
    // no holes, and the middle of the bound spread must be solid as well.
    if (view === 'pop-up') {
      if (opaque < width * height * .47 || opaque > width * height * .94) throw Error('Wrong page coverage ' + opaque);
      for (let y = 16; y < height - 15; y++) for (let x = 28; x < width - 28; x++) {
        if (pixels[(y * width + x) * 4 + 3] < 249) throw Error('Unprinted at ' + [x, y]);
      }
    } else if (opaque !== width * height) {
      const first = pixels.findIndex((alpha, i) => i % 4 === 3 && alpha < 252) >> 2;
      throw Error('Transparent backing ' + JSON.stringify({ opaque, x: first % width, y: Math.floor(first / width),
        alpha: pixels[4 * first + 3], width: canvas.width, height: canvas.height, draws: probe.draws, d }));
    }
    const input = new Uint8ClampedArray(pixels);
    if (!part) probe.rest = input;
    const drawn = probe.draws;
    const instanced = probe.instanced;
    probe.draws = probe.instanced = 0;
    return { view, opaque, action: field.dataset.state, drawn, instanced, textures: +d.textures, geometries: +d.geometries,
      triangles: +d.triangles, calls: +d.draws, contrast: max - min, changed, image: c.toDataURL().split(',')[1] };
  }, { scene, part, width, height, view });
  assert.ok(stats.contrast > 24, 'Blank scene');
  const raised = view === 'pop-up';
  assert.ok(stats.drawn >= 5 && stats.calls >= (raised ? 14 : 9) && stats.calls <= (raised ? 16 : 11), 'Draws ' + JSON.stringify([stats.drawn, stats.calls]));
  assert.ok(stats.textures === 7 && stats.geometries >= 14 && stats.geometries <= 20,
    'Stale GPU resources ' + JSON.stringify([stats.geometries, stats.textures]));
  assert.ok(stats.triangles >= (raised ? 10500 : 100) && stats.triangles < (raised ? 23500 : 12000),
    'Triangle count ' + stats.triangles);
  if (part) {
    assert.equal(stats.action, part === 'main' ? 'success' : 'new');
    assert.ok(stats.instanced > 0 && stats.changed >= 5, 'No visible paper response');
  }
  const frame = PNG.sync.read(Buffer.from(stats.image, 'base64'));
  delete stats.image;
  return { frame, stats };
}

function compare(actual, expected, label) {
  assert.equal(expected.width, width);
  assert.equal(expected.height, height);
  let sum = 0, large = 0;
  for (let i = 0; i < actual.data.length; i += 4) {
    const d = Math.abs(actual.data[i] - expected.data[i]) + Math.abs(actual.data[i+1] - expected.data[i+1]) +
      Math.abs(actual.data[i+2] - expected.data[i+2]);
    sum += d;
    if (d > 100) large++;
  }
  const mean = sum / (3 * width * height);
  if (mean > 1.5 || large / (width * height) > .007) {
    mkdirSync(failures, { recursive: true });
    writeFileSync(join(failures, label + '.png'), PNG.sync.write(actual));
    throw Error(label + ' changed, mean ' + mean.toFixed(3) + ', ' + large + ' pixels above threshold');
  }
  return +mean.toFixed(3);
}

// Sample the actual bound volume on the journey to each print. Its leaves
// remain visible at mid-turn even though the illustrated panel is flat.
async function turn(spread, back) {
  await click(back ? '.previous-page' : '.next-page');
  const image = page.locator('.spread[data-page="' + (spread.index + 1) + '"] .find-field img');
  assert.ok(await image.evaluate(verifyImage, spread.sceneLayers[0].asset.src));
  const coverage = [];
  for (const delta of [75, 210, 365]) {
    await advance(delta);
    const area = await page.evaluate(({ id, back }) => {
      const host = document.querySelector('.scene-host');
      const field = document.querySelector('.find-field');
      const gl = window.probe.gl;
      if (host.dataset.scene !== id || host.dataset.phase !== 'opening' || host.dataset.view !== 'pop-up' ||
          !document.querySelector('.turn-surface').hidden || !host.contains(gl.canvas) || gl.isContextLost()) {
        throw Error('Expected a bound turn to ' + id);
      }
      if (field.dataset.action || field.dataset.state !== (back ? 'success' : 'new')) {
        throw Error('Input reached a hidden print on ' + id);
      }
      const copy = document.createElement('canvas');
      copy.width = 80;
      copy.height = 60;
      const ctx = copy.getContext('2d');
      ctx.drawImage(gl.canvas, 0, 0, 80, 60);
      const pixels = ctx.getImageData(0, 0, 80, 60).data;
      let opaque = 0, min = 255, max = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 252) continue;
        opaque++;
        min = Math.min(min, pixels[i]);
        max = Math.max(max, pixels[i]);
      }
      if (max - min <= 24) throw Error('Blank paper at ' + id);
      return opaque / (80 * 60);
    }, { id: spread.id, back });
    coverage.push(area);
    if (delta === 75) await tapProjected('.pull-tab');
  }
  const [fold, curl, rise] = coverage;
  assert.ok(curl > .1 && curl < .9 * Math.min(fold, rise), 'No visible fold and rise on ' + spread.id);
  await advance(550);
  return { fold, curl, rise };
}

async function exercise({ slug, spreadCount }) {
  const book = checkedBook(releaseFile('/books/' + slug + '/book.json'), slug);
  const path = join(references, slug + '.png');
  const sheet = new PNG({ width: 6 * width, height: spreadCount * height });
  const expected = values.update ? null : PNG.sync.read(readFileSync(path));
  if (expected) assert.deepEqual([expected.width, expected.height], [sheet.width, sheet.height]);
  await click('#book-' + slug);
  await page.locator('.reader[data-book="' + slug + '"] .scene-host canvas').waitFor({ state: 'attached' });
  const driver = await page.evaluate(() => {
    const probe = window.probe;
    if (probe.gl && !probe.gl.isContextLost()) throw Error('Previous context still active');
    const gl = probe.gl = document.querySelector('.scene-host canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      quality: document.querySelector('.reader').dataset.graphics, notice: !!document.querySelector('.graphics-note') };
  });
  if (/swiftshader|llvmpipe/i.test(driver.renderer)) assert.equal(driver.quality, 'software');
  if (driver.quality === 'software') {
    assert.ok(driver.notice);
    await click('.graphics-close');
  }
  const pages = [], turns = [], originals = [];
  for (const [i, spread] of book.spreads.entries()) {
    const clue = book.guide.discoveries[i];
    const label = slug + '-' + (i + 1);
    try {
      if (i) turns.push({ to: i + 1, ...await turn(spread, false) });
      else assert.ok(await page.locator('.find-field img').evaluate(verifyImage, spread.sceneLayers[0].asset.src));
      const pairs = [];
      const drift = [];
      for (const view of ['pop-up', 'close-up']) {
        const raised = view === 'pop-up';
        if (!raised) await click('.switch-view');
        if (!raised || !i) await advance(1200);
        const still = await capture(spread.id, null, view);
        if (raised) originals.push(still.frame);
        const idle = await page.evaluate(() => window.probe.draws);
        await advance(160);
        if (driver.quality === 'software') assert.equal(await page.evaluate(() => window.probe.draws), idle);
        if (raised) await tapProjected('.scene-partner');
        else await tap(grip(clue.layer));
        await advance(504);
        const partner = await capture(spread.id, 'partner', view);
        await advance(1100);
        if (raised) await tapProjected('.find-target');
        else await tap(grip(clue.cut));
        await advance(504);
        const main = await capture(spread.id, 'main', view);
        assert.ok(!main.frame.data.equals(partner.frame.data), 'Identical responses');
        assert.equal(await page.locator('.find-message').textContent(), clue.feedback);
        await advance(1100);
        const reset = await capture(spread.id, null, view);
        drift.push(compare(reset.frame, still.frame, label + '-' + view + '-drift'));
        pairs.push(still, main, partner);
        if (raised) await click('.find-again');
      }
      await click('.switch-view');
      const frames = pairs.map(({ frame, stats }, col) => {
        PNG.bitblt(frame, sheet, 0, 0, width, height, col * width, i * height);
        if (expected) {
          const ref = new PNG({ width, height });
          PNG.bitblt(expected, ref, col * width, i * height, width, height, 0, 0);
          stats.meanError = compare(frame, ref, label + '-' + col);
        }
        return stats;
      });
      pages.push({ id: spread.id, drift, frames });
    } catch (e) {
      throw Error(label + ' ' + e.message, { cause: e });
    }
  }
  for (let i = spreadCount - 2; i >= 0; --i) {
    const spread = book.spreads[i];
    const timing = await turn(spread, true);
    const back = await capture(spread.id, null, 'pop-up');
    const drift = compare(back.frame, originals[i], slug + '-' + (i + 1) + '-return');
    turns.push({ to: i + 1, ...timing, drift });
  }
  assert.equal(turns.length, 2 * (spreadCount - 1));
  await click('.reader-back');
  await page.locator('.books-grid').waitFor();
  assert.ok(await page.evaluate(() => window.probe.gl.isContextLost()), 'Unreleased context ' + slug);
  assert.deepEqual(errors, []);
  if (values.update) writeFileSync(path, PNG.sync.write(sheet));
  return { slug, pages, turns, driver, bookSha256: bookHash(book, releaseFile) };
}

try {
  if (!standalone) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  await page.addInitScript(observe);
  if (!standalone) {
    await page.goto('http://127.0.0.1:' + server.address().port);
  } else if (process.env.CI) {
    // Hosted Chrome can exercise the actual file origin, including blob URLs.
    page.on('request', (r) => { if (/^https?:/.test(r.url())) errors.push(r.url()) });
    await page.goto(pathToFileURL(standalone).href, { timeout: 120_000 });
  } else {
    await offlineRoute(page.context(), offlineUrl, errors);
    await loadDocument(page, offlineUrl, documentBytes);
  }
  await page.locator('.books-grid').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const epoch = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: epoch });
  await page.clock.pauseAt(new Date(+epoch + 10000));
  for (const item of books) {
    const row = await exercise(item);
    results.push(row);
    console.log('PASS ·', results.length + '/' + books.length, item.title, row.pages.length, 'scenes ·', row.driver.quality);
  }
  const pages = results.flatMap((book) => book.pages);
  if (!sample) assert.equal(pages.length, 360);
  if (!sample && !values.update) {
    writeFileSync(join(output, standalone ? 'scene-offline-checks.json' : 'scene-checks.json'), JSON.stringify({
      browser: 'Chromium ' + browser.version(), verifiedAt: new Date().toISOString(),
      ...edition, viewport: env.viewport, results,
      pages: pages.length, frames: pages.length * 6, interactions: pages.length * 4,
      boundTurns: results.reduce((n, row) => n + row.turns.length, 0),
    }, null, 2) + '\n');
  }
  console.log(values.update ? 'Captured' : 'Matched', pages.length * 6, 'WebGL reference frames');
} finally {
  await browser.close();
  if (server.listening) {
    server.closeAllConnections();
    server.close();
  }
}
