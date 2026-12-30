/** Exhaustively check the actual audio offset used by each English word button. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { assertEnglishPage, observePlayer } from './book-checks.mjs';
import { exercisePicture } from './picture-checks.mjs';
import { bookHash, wordBankPaths } from './verification-reports.mjs';
import { assembleEdition, editions, root, readVoiceIndex } from '../packages/pipeline/src/library.ts';
import { checkedBook } from './release-fixture.mjs';

const web = join(root, 'apps/web');
const dist = join(web, 'dist');
const out = join(root, 'dist');
const port = 4174;
const executablePath = process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
const source = editions();
const browser = await chromium.launch({ executablePath, args: ['--disable-dev-shm-usage', '--disable-webgl', '--disable-gpu-compositing'] });
let server;

async function checkWords(expected) {
  const buttons = [...document.querySelectorAll('.read-word')];
  if (buttons.length !== expected.length) throw Error('Count of English words mismatch');
  const measure = window.measure;
  let count = 0;
  for (const [i, button] of buttons.entries()) {
    const { text, from, ms, src, audioHash, textOnly } = expected[i];
    if (button.disabled || button.textContent !== text) throw Error('Word button mismatch ' + text);
    const rect = button.getBoundingClientRect();
    if (textOnly) {
      if (!button.matches('span.plain-word') || button.tabIndex >= 0 || rect.left < -.5 || rect.right > innerWidth + .5) {
        throw Error('Text-only word offered playback or overflowed ' + text);
      }
      continue;
    }
    count++;
    if (!button.matches('button')) throw Error('Missing play button for ' + text);
    if (rect.left < -.5 || rect.right > window.innerWidth + .5 || rect.width < 43.99 || rect.height < 43.99) {
      throw Error('Small or overflowing word ' + text);
    }
    const n = measure.calls.length;
    button.click();
    // Each click computes a new cue in the actual UI, and cancels the previous cue.
    for (let k = 0; k < 20 && measure.calls.length <= n; k++) await Promise.resolve();
    // Allow an uncached audio bank to decode on a busy CI worker.
    const deadline = performance.now() + 15000;
    while (measure.calls.length <= n && performance.now() < deadline) {
      const error = document.querySelector('.audio-error');
      if (error) throw Error('Playback failed for ' + text + ' in ' + src + ' · ' + error.textContent);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    if (measure.calls.length !== n + 1) throw Error('Unexpected number of cues for ' + text + ' ' + (measure.calls.length - n));
    await measure.assertSource(measure.calls[n], src, audioHash);
    const { state, offset, duration } = measure.calls[n];
    if (state !== 'running' || from !== Math.round(offset * 1000) || ms !== Math.round(duration * 1000)) {
      throw Error('Incorrect audio scheduled for ' + text);
    }
    if (measure.playing.size !== 1) throw Error('Overlapping audio when pressing ' + text);
    // In "down, down, down" the words share a recording. A second tap
    // should replay that clip and light up just the newly pressed word.
    const prev = expected[i - 1];
    if (prev && prev.src === src && prev.from === from && prev.ms === ms) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const active = document.querySelectorAll('.read-word[aria-pressed=true]');
      if (active.length !== 1 || active[0] !== button) throw Error('Ambiguous highlight for repeated word ' + text);
    }
  }
  return count;
}

try {
  server = await preview({ root: web, configFile: false, preview: { host: '127.0.0.1', port, strictPort: true } });
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, locale: 'zh-CN', reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  await page.addInitScript(observePlayer);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (!r.ok() && r.status() !== 304) errors.push(r.status() + ' ' + r.url()) });
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' });
  await page.locator('.books-grid').waitFor();
  const results = [];
  const verifiedFiles = new Set();
  for (const [i, volume] of source.entries()) {
    const voice = readVoiceIndex(volume);
    const book = assembleEdition(volume, voice);
    const folder = join(dist, 'books', book.id);
    assert.deepEqual(checkedBook(readFileSync(join(folder, 'book.json')), book.id), book);
    for (const src of ['/books/' + book.id + '/voice.mp3', ...wordBankPaths(book)]) {
      if (verifiedFiles.has(src)) continue;
      assert.ok(readFileSync(join(dist, src)).equals(readFileSync(join(web, 'public', src))), 'Stale audio ' + src);
      verifiedFiles.add(src);
    }
    await page.locator('#book-' + book.id).click();
    await page.locator('.reader[data-book="' + book.id + '"] .spread').waitFor();
    // First tap is a trusted browser gesture so the real Web Audio context can be unlocked.
    await page.evaluate(() => { window.measure.calls.length = 0 });
    await assertEnglishPage(page);
    await page.locator('button.read-word').first().click();
    await page.waitForFunction(() => window.measure.calls.length === 1);
    let checked = 0, textOnly = 0, pictureGames = 0;
    for (const [idx, spread] of book.spreads.entries()) {
      const display = book.title + ' / ' + (idx + 1);
      await page.locator('.spread[data-page="' + (idx + 1) + '"]').waitFor();
      const words = spread.sentences[0].words.map((word) => {
        if (word.textOnly) {
          assert.equal(word.audioTrackId, undefined);
          textOnly++;
          return { text: word.word, textOnly: true };
        }
        const [from, ms, bank] = voice.clips[word.audioTrackId];
        const src = bank ? '/books/words/' + bank + '.mp3' : '/books/' + book.id + '/voice.mp3';
        const audioHash = bank ? voice.banks[bank].audioHash : voice.audioHash;
        assert.equal(spread.audioTracks.find((t) => t.id === word.audioTrackId)?.src, src);
        return { text: word.word, from, ms, src, audioHash };
      });
      try {
        checked += await page.evaluate(checkWords, words);
        await page.locator('.word-card').evaluate((el) => el.click());
        await page.locator('.word-card[aria-expanded="true"]').waitFor();
        assert.equal(await page.locator('.word-inside').textContent(), spread.hotspots[0].label);
        await assertEnglishPage(page);
        const overflow = await page.evaluate(() => {
          const problems = [];
          if (document.documentElement.scrollWidth > innerWidth) problems.push('page');
          for (const el of document.querySelectorAll('.reader-bar, .word-card, .task-start, .page-controls')) {
            const b = el.getBoundingClientRect();
            if (b.left < -.5 || b.right > innerWidth + .5 || el.scrollWidth > el.clientWidth + 1) {
              problems.push(el.className);
            }
          }
          return problems;
        });
        assert.deepEqual(overflow, [], 'Expanded card or controls are wider than the screen');
        await exercisePicture(page, book.guide.discoveries[idx], idx, book.spreads.length);
        pictureGames++;
        await page.locator('.next-page').evaluate((el) => el.click());
      } catch (e) {
        throw Error(display + ' · ' + e.message, { cause: e });
      }
    }
    await page.locator('.quiz-actions .primary-action').click();
    await page.locator('.books-grid').waitFor();
    assert.deepEqual(errors, []);
    assert.equal(checked + textOnly, book.spreads.reduce((n, s) => n + s.sentences[0].words.length, 0));
    results.push({ slug: book.id, bookSha256: bookHash(book), buttons: checked, textOnly, pictureGames, pages: book.spreads.length });
    console.log((i + 1) + '/' + source.length, book.title, checked, '✓');
  }
  const count = results.reduce((n, row) => n + row.buttons, 0);
  mkdirSync(out, { recursive: true });
  const proof = { browser: 'Chromium ' + browser.version(), verifiedAt: new Date().toISOString(), viewport: page.viewportSize(), results };
  writeFileSync(join(out, 'word-checks.json'), JSON.stringify(proof, null, 2) + '\n');
  console.log('PASS · ' + results.length + ' books · ' + count + ' word buttons · ' + page.viewportSize().width + 'px');
} finally {
  await browser.close();
  if (server) await server.close();
}
