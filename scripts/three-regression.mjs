// After npm run build, or --offline=dist/offline/index.html after build:offline.
// Set THREE_SCREENSHOTS to retain the test frames.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { faceError, observe } from './three-checks.mjs';

const root = fileURLToPath(new URL('../apps/web', import.meta.url));
const { values } = parseArgs({ options: { offline: { type: 'string' } } });
const { CHROMIUM_PATH, THREE_SCREENSHOTS } = process.env;
if (THREE_SCREENSHOTS) mkdirSync(THREE_SCREENSHOTS, { recursive: true });
const executablePath = CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);

async function exercise(browser, url, mode) {
  const page = await browser.newPage({
    offline: !!values.offline, viewport: { width: 1180, height: 820 }, locale: 'en-US', reducedMotion: 'no-preference', serviceWorkers: 'block',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (e) => { if (e.type() === 'error') errors.push(e.text().slice(0, 200)) });
  page.setDefaultTimeout(30_000);
  await page.addInitScript(observe, mode);
  const snap = async (name) => {
    if (THREE_SCREENSHOTS) await page.screenshot({ path: join(THREE_SCREENSHOTS, mode + '-' + name + '.png') });
  };
  const advance = (ms) => page.clock.fastForward(ms);
  async function move(n, direction, engine) {
    await page.evaluate((d) => document.querySelector('.' + d + '-page').click(), direction);
    await page.locator('.spread[data-page="' + n + '"] .page-art img').evaluate((img) => img.decode());
    const info = await page.locator('.turn-surface').evaluate((el) =>
      !el.hidden && el.width > 500 && el.height > 250 && [el.dataset.turn, el.dataset.renderer]);
    assert.deepEqual(info, engine && [direction === 'next' ? 'next' : 'back', engine]);
  }
  const cleared = async () => {
    assert.ok(await page.locator('.turn-surface').evaluate((el) => el.hidden && !el.width && !el.height));
  };
  const pixels = () => page.locator('.turn-surface').evaluate((surface) => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 16;
    const context = c.getContext('2d');
    context.drawImage(surface, 0, 0, 32, 16);
    const data = context.getImageData(0, 0, 32, 16).data;
    return [data[4 * (8 * 32 + 8) + 3], data[4 * (8 * 32 + 30) + 3]];
  });
  const face = async (index) => {
    const errors = await page.evaluate(faceError, index);
    assert.ok(errors && errors[0] < 8 && errors[0] * 2 < Math.min(errors[1], errors[2]),
      'Expected an upright ' + (index ? 'picture' : 'text') + ' texture. Errors ' + errors);
  };
  try {
    if (values.offline) {
      // Match book-regression on Chromium installs that block file: navigation.
      // Feed the release HTML verbatim, without remote dependencies or a server.
      await page.route('**/*', (route) => {
        if (route.request().url() === url && route.request().isNavigationRequest()) {
          return route.fulfill({ body: '<!doctype html>', contentType: 'text/html; charset=utf-8' });
        }
        errors.push('Offline request to ' + route.request().url().slice(0, 120));
        return route.abort();
      });
      await page.goto(url);
      await page.evaluate(() => { document.open() });
      for await (const part of createReadStream(values.offline, { encoding: 'utf8', highWaterMark: 2 ** 21 })) {
        await page.evaluate((chunk) => document.write(chunk), part);
      }
      await page.evaluate(() => document.close());
    } else {
      await page.goto(url);
    }
    await page.locator('#book-bear-borrows-the-moon').evaluate((e) => e.click());
    await page.locator('.spread[data-page="1"] .page-art img').evaluate((img) => img.decode());
    await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T12:00:05Z'));
    const gpu = mode === 'three';
    const engine = gpu ? 'three' : 'canvas';
    await move(2, 'next', engine);
    if (gpu) await face(0);
    assert.deepEqual(await pixels(), [255, 255], 'Both pages visible at rest');
    await snap('start');
    await advance(gpu ? 220 : 255);
    await snap('front');
    assert.deepEqual(await pixels(), [255, 0], 'Moving right page reveals live text underneath');
    if (gpu) {
      await advance(105);
      await snap('curl');
      await advance(86);
      await snap('reverse');
      await advance(235);
      await face(1);
    }
    await advance(400);
    await cleared();
    await move(1, 'previous', engine);
    if (gpu) {
      await face(1);
      await advance(643);
      await face(0);
    }
    await move(2, 'next', engine);
    await move(3, 'next', engine);
    await move(2, 'previous', engine);
    await advance(700);
    await cleared();
    const qa = await page.evaluate(() => {
      const { draws, contexts, projection, errors } = window.qa;
      return { draws, contexts, projection, errors };
    });
    assert.equal(qa.contexts, mode === 'limited' ? 0 : 1);
    assert.deepEqual(qa.errors, []);
    if (gpu) {
      assert.ok(qa.projection && qa.draws.length >= 9);
      assert.ok(qa.draws.every((d) => d.zTest && d.triangles >= 100));
      assert.ok(qa.draws[0].depth === 0 && qa.draws.some((d) => d.depth > 300));
      await move(1, 'previous', engine);
      await page.evaluate(() => window.qa.gl.getExtension('WEBGL_lose_context').loseContext());
      await advance(140);
      assert.equal(await page.locator('.turn-surface').getAttribute('data-renderer'), 'canvas');
      await advance(700);
      await cleared();
      await move(2, 'next', 'canvas');
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await advance(20);
    await cleared();
    await move(1, 'previous', false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    await move(2, 'next', false);
    await cleared();
    assert.deepEqual(errors, []);
    const result = {
      mode, engine, contexts: qa.contexts, draws: qa.draws.length,
      maxDepth: Math.max(0, ...qa.draws.map((d) => d.depth)),
      triangles: Math.max(0, ...qa.draws.map((d) => d.triangles)),
      contextLossFallback: gpu, forward: true, reverse: true, rapid: true, portrait: true, reducedMotion: true,
    };
    console.log('PASS · ' + mode + ' · contexts ' + qa.contexts + ', depth-tested draws ' + qa.draws.length +
      ', forward, backward, rapid, reduced motion and portrait');
    return result;
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({
  executablePath, args: ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
let server;
try {
  if (!values.offline) {
    server = await preview({ root, configFile: false, preview: { host: '127.0.0.1', port: 4205, strictPort: true } });
  }
  const url = server ? server.resolvedUrls.local[0] : 'https://books.invalid/index.html';
  const results = [];
  for (const mode of ['three', 'blocked', 'limited']) results.push(await exercise(browser, url, mode));
  const target = values.offline || join(root, 'dist/sw.js');
  const proof = {
    verifiedAt: new Date().toISOString(), browser: 'Chromium ' + browser.version(), results,
    sha256: createHash('sha256').update(readFileSync(target)).digest('hex'),
    edition: values.offline ? 'offline' : 'web',
  };
  const folder = join(root, '../../dist');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, values.offline ? 'three-offline-checks.json' : 'three-checks.json'),
    JSON.stringify(proof, null, 2) + '\n');
} finally {
  await browser.close();
  await server?.close();
}
