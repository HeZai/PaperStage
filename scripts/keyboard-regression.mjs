/** Navigate the complete library without a pointer, including modal focus and the return trip. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { editions, root } from '../packages/pipeline/src/library.ts';
import { bookHash } from './verification-reports.mjs';
import { checkedBook } from './release-fixture.mjs';

const web = join(root, 'apps/web');
const out = join(root, 'dist');
const executablePath = process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
const stories = editions().map(({ story }) => {
  const file = join('books', story.slug, 'book.json');
  const bytes = readFileSync(join(web, 'dist', file));
  const book = checkedBook(bytes, story.slug);
  assert.equal(book.title, story.title);
  assert.equal(book.spreads.length, story.pages.length);
  return book;
});
const viewports = [{ width: 1366, height: 768 }, { width: 768, height: 1024 }];
const trips = [];
const errors = [];

async function checkKeyboard(page, url, viewport) {
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) });
  page.on('request', (r) => {
    if (!r.url().startsWith(url) && !/^(blob|data):/.test(r.url())) errors.push('Off-site request ' + r.url());
  });
  page.setDefaultTimeout(18000);
  let presses = 0;
  async function key(name) {
    presses++;
    await page.keyboard.press(name);
  }
  const appear = (sel) => page.locator(sel).first().waitFor();
  const focusOn = (sel) => page.evaluate((s) => document.activeElement.matches(s), sel);
  async function tabTo(selector, reverse = false) {
    for (let i = 0; i <= 65; i++) {
      if (await focusOn(selector)) return;
      await key(reverse ? 'Shift+Tab' : 'Tab');
    }
    throw Error('Keyboard cannot reach ' + selector);
  }
  async function activate(selector, press = 'Enter') {
    await appear(selector);
    await tabTo(selector);
    const visible = await page.evaluate(() => {
      const r = document.activeElement.getBoundingClientRect();
      return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
    });
    assert.ok(visible, 'Focus outside viewport ' + selector);
    await key(press);
  }
  async function openDialog(trigger, dialog) {
    await activate(trigger);
    await appear('dialog[open]' + dialog);
    await key('ArrowRight');
    assert.ok(await focusOn('dialog[open], dialog[open] *'), 'Focus escaped modal');
  }
  async function closeDialog(trigger) {
    await key('Escape');
    await page.waitForFunction((sel) => !document.querySelector('dialog[open]') && document.activeElement.matches(sel), trigger);
  }

  await page.goto(url);
  await appear('.books-grid');
  assert.equal(await page.locator('.volume').count(), 50);
  await openDialog('.audio-settings', '.sound-dialog');
  await activate('[aria-label="Sound effects"]', 'Space');
  await appear('[aria-label="Sound effects"][aria-checked="false"]');
  await closeDialog('.audio-settings');
  for (const [i, book] of stories.entries()) {
    const start = presses;
    try {
      await key('/');
      assert.ok(await focusOn('input[type=search]'));
      await key('Control+a');
      await page.keyboard.insertText(book.title);
      await page.waitForFunction((slug) => document.querySelectorAll('.volume').length === 1 &&
        document.querySelector('.volume')?.dataset.slug === slug, book.id);
      const origin = '#book-' + book.id;
      await activate(origin);
      await appear('.reader[data-book="' + book.id + '"] .spread[data-page="1"]');
      assert.equal(await page.locator('.english p').textContent(), book.spreads[0].sentences[0].text);
      await activate('.reader-favorite');
      await appear('.reader-favorite[aria-pressed=true]');
      await activate('.scene-partner', 'Space');
      await appear('.find-field[data-state=new][data-action=partner]');
      await activate(i % 2 === 0 ? '.find-target' : '.pull-tab');
      await appear('.find-target[aria-pressed=true]');
      await appear('.find-field[data-state=success][data-action=main]');
      assert.equal(await page.locator('.find-message').textContent(), book.guide.discoveries[0].feedback);
      await openDialog('.zoom-trigger', '.zoom-panel');
      await closeDialog('.zoom-trigger');
      assert.equal(await page.locator('.spread').getAttribute('data-page'), '1');

      const target = book.spreads[0].hotspots[0].spokenWord;
      await activate('.word-card');
      await appear('.word-card[aria-expanded=true]');
      await openDialog('.task-start', '.word-panel');
      const options = await page.locator('.word-options button').allTextContents();
      const index = options.indexOf(target);
      assert.ok(index >= 0);
      await activate('.word-options button:nth-child(' + (index + 1) + ')');
      await appear('dialog[open] .answer-right');
      await closeDialog('.task-start');
      await key('ArrowLeft');
      assert.equal(await page.locator('.spread').getAttribute('data-page'), '1');
      for (let n = 2; n <= book.spreads.length; n++) {
        await key('ArrowRight');
        await appear('.spread[data-page="' + n + '"]');
      }
      await key('ArrowRight');
      await appear('.book-quiz');
      await page.waitForFunction(() => document.activeElement.matches('.quiz-content h2'));
      await activate('.quiz-options button:nth-child(' + (book.guide.quiz.answer + 1) + ')');
      await appear('.quiz-options .answer-right');
      assert.equal(await page.locator('.quiz-feedback').textContent(), book.guide.quiz.explanation);
      await key('Escape');
      await appear(origin);
      await page.waitForFunction((sel) => document.activeElement.matches(sel), origin);
      assert.equal(await page.locator('input[type=search]').inputValue(), book.title);
      assert.equal(await page.locator('.volume-status').textContent(), 'Finished');
      assert.deepEqual(errors, []);
      trips.push({
        viewport, title: book.title, slug: book.id, bookSha256: bookHash(book), keys: presses - start,
        pages: book.spreads.length, search: true, quiz: true, picture: true, word: true,
        returnedToResult: true, modalFocusRestored: true,
      });
      console.log(viewport.width + '×' + viewport.height, (i + 1) + '/50', book.title, presses - start, 'keys ✓');
    } catch (e) {
      const target = await page.evaluate(() => document.activeElement.outerHTML.slice(0, 180));
      throw Error(book.title + ' · ' + viewport.width + ' · ' + target, { cause: e });
    }
  }
  await page.reload();
  await appear('.volume-favorite[aria-pressed=true]');
  await key('/');
  await key('Escape');
  await page.waitForFunction(() => document.querySelectorAll('.volume').length === 50);
  await tabTo('a[href="#favorites"]', true);
  await key('Enter');
  await appear('a[href="#favorites"][aria-current=page]');
  assert.equal(await page.locator('.volume').count(), 50);
  assert.equal(await page.locator('.volume-status').count(), 50);
  assert.equal(await page.locator('.volume-favorite[aria-pressed=true]').count(), 50);
  assert.deepEqual(errors, []);
}

const browser = await chromium.launch({ executablePath, args: ['--disable-dev-shm-usage', '--disable-webgl', '--disable-gpu-compositing'] });
let server;
try {
  server = await preview({ root: web, configFile: false, preview: { host: '127.0.0.1', port: 4195 } });
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport, locale: 'zh-CN', reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    try {
      await checkKeyboard(page, server.resolvedUrls.local[0], viewport);
    } finally {
      await context.close();
    }
  }
  assert.equal(trips.length, 100);
  assert.equal(trips.reduce((n, trip) => n + trip.pages, 0), 720);
  const result = { verifiedAt: new Date().toISOString(), browser: 'Chromium ' + browser.version(), trips };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'keyboard-checks.json'), JSON.stringify(result, null, 2) + '\n');
  console.log('PASS · 50 books × 2 viewports · 720 pages with keyboard · modal focus, activities, quiz and shelf');
} finally {
  await browser.close();
  if (server) await server.close();
}
