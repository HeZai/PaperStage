/** Run against apps/web/dist or set BOOKS_BASE to an existing server. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { observePlayer } from './book-checks.mjs';
import { checkManualScroll } from './reading-scroll.mjs';

const web = fileURLToPath(new URL('../apps/web/', import.meta.url));
const out = fileURLToPath(new URL('../dist/', import.meta.url));
const read = (path) => JSON.parse(readFileSync(join(web, 'public/books', path), 'utf8'));
const books = read('index.json').books.filter((b) => b.summary).map(({ slug }) => read(slug + '/book.json'));
assert.equal(new Set(books.map((b) => b.id)).size, 50);
assert.equal(books.reduce((sum, b) => sum + b.spreads.length, 0), 360);
const samples = ['bear-borrows-the-moon', 'reef-clock', 'grumpy-little-train']
  .map((id) => books.find((b) => b.id === id));

// Measure in place. Locator.click()/tap() can scroll a hidden control into view
// and mask the very regression this test should catch.
async function measure({ width, height, text, label, shared }) {
  const get = (s) => document.querySelector(s);
  const fail = (reason) => { throw Error(reason + ' at scrollY=' + scrollY); };
  const image = get('.page-art img');
  await image.decode();
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const doc = document.documentElement;
  if (innerWidth !== width || innerHeight !== height || doc.scrollWidth > width || scrollX) {
    fail('Viewport or overflow ' + [innerWidth, innerHeight, doc.scrollWidth, scrollX].join('/'));
  }
  const header = get('.reader-header').getBoundingClientRect();
  const footer = get('.reading-footer').getBoundingClientRect();
  const top = Math.max(0, header.bottom);
  if (footer.bottom > height + .5 || footer.top <= top) fail('Footer outside screen');
  function center(element) {
    const rect = element.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    if (rect.left < -.5 || rect.right > width + .5 || !element.contains(document.elementFromPoint(x, y))) {
      fail('Obscured ' + element.tagName + '.' + element.className + ' at ' + [x, y]);
    }
    return [x, y];
  }
  function control(selector) {
    const el = get(selector);
    const box = el.getBoundingClientRect();
    if (el.disabled || box.width < 43.99 || box.height < 43.99 || box.top < footer.top || box.bottom > height + .5) {
      fail('Unreachable ' + selector + ' ' + JSON.stringify(box));
    }
    return center(el);
  }
  const play = get('.play-book');
  if (play.textContent !== label || play.ariaPressed !== String(label === 'Pause')) {
    fail('Expected ' + label + ', got ' + play.textContent);
  }
  if (get('.audio-error')) fail('Audio playback failed');
  if (!!get('.reading-invite') !== shared) fail('Shared reading invitation mismatch');
  if (!!get('.line-audio') === shared) fail('Narration control mismatch');
  const passage = get('.english p');
  if (passage.textContent !== text) fail('Page text mismatch');
  const first = passage.querySelector('.read-word');
  const start = first.getBoundingClientRect();
  if (start.top < top - .5 || start.bottom > footer.top + .5) {
    fail('Opening text ' + [start.top, start.bottom] + ' outside reading area ' + [top, footer.top]);
  }
  center(first);
  if (width > height) center(get('.page-art'));
  const end = get('.story-text').getBoundingClientRect().bottom;
  if (end - (doc.scrollHeight - height - scrollY) > footer.top + 1) fail('Footer covers end of story');
  const last = passage.querySelector('.read-word:last-child').getBoundingClientRect();
  return {
    play: control('.play-book'), next: control('.next-page'),
    back: get('.previous-page').disabled ? null : control('.previous-page'),
    continues: last.bottom > footer.top + 1, scrollY,
  };
}

async function exercise(browser, base, width, height, full = false) {
  const page = await browser.newPage({
    viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'zh-CN', reducedMotion: 'reduce',
    // The installation is verified separately. Keep repeated phone rotations
    // from re-downloading the full offline library in each isolated context.
    serviceWorkers: 'block',
  });
  const errors = [];
  const size = width + '×' + height;
  let context = size;
  let checked = 0;
  let followed = 0;
  let turns = 0;
  let spoken = 0;
  let shared = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) });
  await page.addInitScript(observePlayer);
  await page.addInitScript(() => {
    localStorage.setItem('paperstage.library.v1', JSON.stringify({ effects: false }));
  });
  const tap = (point) => page.touchscreen.tap(...point);
  const timer = page.locator('.play-book');
  async function inspect(book, n, active = false) {
    const line = book.spreads[n - 1].sentences[0];
    const label = active ? 'Pause' : line.audioTrackId ? 'Read aloud' : 'Auto turn';
    context = size + ' ' + book.id + ' p' + n + ' ' + label;
    await page.locator('.reader[data-book="' + book.id + '"] .spread[data-page="' + n + '"]').waitFor({ timeout: 15000 });
    if (active) {
      if (line.audioTrackId) {
        await page.locator('.read-word[aria-pressed=true], .plain-word[data-active=true]').first().waitFor();
        spoken++;
      } else shared++;
    }
    return page.evaluate(measure, { width, height, text: line.text, label, shared: !line.audioTrackId });
  }
  async function pause(point) {
    await tap(point);
    await page.locator('.play-book[aria-pressed=false]').waitFor({ timeout: 2000 });
    assert.equal(await timer.textContent(), 'Resume');
    assert.equal(await page.evaluate(() => window.measure.playing.size), 0);
  }
  try {
    const selection = full ? books : samples;
    await page.goto(base + '#read/' + selection[0].id, { waitUntil: 'domcontentloaded' });
    for (const [i, book] of selection.entries()) {
      await page.evaluate((id) => { location.hash = 'read/' + id }, book.id);
      await page.locator('.reader[data-book="' + book.id + '"] .spread').waitFor();
      await page.locator('.graphics-close').tap();
      const count = full ? book.spreads.length : 2;
      for (let n = 1; n <= count; n++) {
        const initial = await inspect(book, n);
        await tap(initial.play);
        let active = await inspect(book, n, true);
        // Let the real audio clock advance twice with no gesture or locator scrolling.
        if (full && book === samples[0] && n === 1) {
          for (const next of [2, 3]) {
            active = await inspect(book, next, true);
            turns++;
          }
          await pause(active.play);
          await tap(active.back);
          await tap((await inspect(book, 2)).back);
          await tap((await inspect(book, 1)).play);
          active = await inspect(book, 1, true);
        }
        // On a long page check the closing line *before* the next turn,
        // without a manual scroll. Short stories are fully visible already.
        if (active.continues && !followed) {
          await page.waitForFunction(({ number, start }) => {
            const last = document.querySelector('.english .read-word:last-child');
            if (!last || document.querySelector('.spread')?.dataset.page !== String(number)) throw Error('Turned before the last line');
            const r = last.getBoundingClientRect();
            const footer = document.querySelector('.reading-footer').getBoundingClientRect();
            return scrollY > start && r.bottom <= footer.top &&
              last.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          }, { number: n, start: active.scrollY }, { timeout: 25000 });
          followed++;
        }
        await pause(active.play);
        checked++;
        if (n < count) await tap(active.next);
      }
      if (full && (i + 1) % 10 === 0) {
        console.log(size + ' · ' + (i + 1) + '/' + selection.length + ' books · ' + checked + ' pages');
      }
    }
    assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => window.measure.calls.length), spoken);
    assert.equal(shared, full ? 6 : 2);
    if (full) {
      assert.equal(checked, 360);
      assert.equal(turns, 2);
    }
    console.log('PASS · ' + size + ' · ' + selection.length + ' books · ' + checked +
      ' timed pages · ' + turns + ' automatic turns · ' + followed + ' long passages followed');
    return { viewport: { width, height }, books: selection.length, pages: checked, turns, followed, spoken, shared };
  } catch (e) {
    throw new Error(context + ' · ' + e.message, { cause: e });
  } finally {
    await page.close();
  }
}

const { BOOKS_BASE, CHROMIUM_PATH } = process.env;
if (!BOOKS_BASE && !existsSync(join(web, 'dist/index.html'))) throw Error('Build apps/web or set BOOKS_BASE');
const executablePath = CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath, args: ['--disable-dev-shm-usage', '--disable-webgl', '--disable-gpu-compositing'] });
let server;
try {
  if (!BOOKS_BASE) server = await preview({ root: web, configFile: false,
    preview: { host: '127.0.0.1', port: 4175, strictPort: true } });
  const base = BOOKS_BASE || server.resolvedUrls.local[0];
  const scroll = await checkManualScroll(browser, base);
  // Exercise the tightest layouts first, before the full-library pass.
  // Mobile browser toolbars can leave much less space than the screen height.
  const short = await exercise(browser, base, 568, 240);
  assert.ok(short.followed, 'The short viewport must exercise a passage spanning more than one screen');
  const results = [];
  for (const [w, h] of [[568, 320], [844, 390], [390, 844], [320, 640]]) {
    results.push(await exercise(browser, base, w, h));
  }
  results.push(short);
  results.unshift(await exercise(browser, base, 667, 375, true));
  if (!BOOKS_BASE) {
    mkdirSync(out, { recursive: true });
    const report = { browser: 'Chromium ' + browser.version(), verifiedAt: new Date().toISOString(), results, scroll };
    writeFileSync(join(out, 'landscape-checks.json'), JSON.stringify(report, null, 2) + '\n');
  }
} finally {
  await browser.close();
  await server?.close();
}
