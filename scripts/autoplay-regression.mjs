/**
 * Read each book cover-to-quiz at normal speed. Observe the production reader's
 * DOM and Web Audio clock without skipping pages or changing playback speed.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { editions, root, assembleEdition, readVoiceIndex } from '../packages/pipeline/src/library.ts';
import { observePlayer } from './book-checks.mjs';
import { bookHash } from './verification-reports.mjs';
import { checkedBook } from './release-fixture.mjs';

const { values } = parseArgs({ options: { sample: { type: 'string' } } });
const selected = values.sample?.split(',');
const web = join(root, 'apps/web');
const books = editions().filter(({ story }) => !selected || selected.includes(story.slug)).map((volume) => {
  const book = assembleEdition(volume, readVoiceIndex(volume));
  const folder = join('books', book.id);
  const images = book.spreads.map((s) => s.sceneLayers[0].asset.src);
  assert.ok(images.includes(book.cover.coverArt.src));
  for (const path of [join(folder, 'voice.mp3'), ...images]) {
    assert.ok(readFileSync(join(web, 'public', path)).equals(readFileSync(join(web, 'dist', path))), 'Stale build: ' + path);
  }
  assert.deepEqual(checkedBook(readFileSync(join(web, 'dist', folder, 'book.json')), book.id), book);
  const lengthMs = book.spreads.reduce((sum, s) => sum + s.autoPlayTimeline.totalDurationMs, 0);
  return { book, lengthMs };
});
assert.equal(books.length, selected ? selected.length : 50, 'Unknown or repeated book requested');
assert.ok(books.length > 0);
const viewports = [
  { width: 360, height: 740 }, { width: 1024, height: 768 }, { width: 844, height: 390 },
];
const results = [];
let server;
const executablePath = process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath, args: ['--disable-dev-shm-usage', '--disable-webgl', '--disable-gpu-compositing'] });

function observeReading() {
  const measure = window.measure;
  measure.calls.length = 0;
  const pages = [];
  const observer = new MutationObserver(update);
  function update() {
    const spread = document.querySelector('.spread');
    if (!spread) return;
    const n = Number(spread.dataset.page);
    let row = pages.at(-1);
    if (!row || row.page !== n) {
      row = { page: n, text: spread.querySelector('.english p').textContent,
        prompt: spread.querySelector('.find-message').textContent, image: false, highlighted: false, error: false, at: Math.round(performance.now()) };
      pages.push(row);
      const image = spread.querySelector('.page-art img');
      image.decode().then(() => { row.image = image.naturalWidth > 0 && image.isConnected }, () => { row.error = true });
    }
    if (spread.querySelector('.read-word[aria-pressed=true], .plain-word[data-active=true]')) {
      row.highlighted = true;
      if (document.querySelector('.turn-surface:not([hidden])')) row.obscured = true;
    }
  }
  update();
  observer.observe(document.querySelector('.reading-desk'), {
    subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed', 'data-active'],
  });
  window.finishReading = () => {
    observer.disconnect();
    const calls = measure.calls.map((call) =>
      [Math.round(call.offset * 1000), Math.round(call.duration * 1000), call.state]);
    const now = Math.round(performance.now());
    return {
      pages: pages.map((p, i) => ({
        page: p.page, text: p.text, prompt: p.prompt, ms: (pages[i + 1]?.at ?? now) - p.at, image: p.image && !p.error, highlighted: p.highlighted,
        obscured: !!p.obscured,
      })),
      calls, remaining: measure.playing.size, finished: now - pages[0].at,
      completion: JSON.parse(localStorage.getItem('paperstage.library.v1'))?.history?.[document.querySelector('.reader').dataset.book],
    };
  };
}

async function readAll(viewport, queue, url) {
  const page = await browser.newPage({ viewport, locale: 'zh-CN', hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const errors = [];
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.url()) });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 180)) });
  try {
    await page.addInitScript(observePlayer);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('.books-grid').waitFor();
    for (const { book, lengthMs } of queue) {
      try {
        await page.locator('.shelf-search input').fill(book.title);
        await page.locator('#book-' + book.id).tap();
        await page.locator('.spread[data-page="1"]').waitFor();
        assert.equal(await page.locator('ruby, rt, .chinese, [lang|=zh]').count(), 0);
        assert.equal(await page.evaluate(() => document.visibilityState), 'visible');
        await page.evaluate(observeReading);
        await page.locator('.play-book').tap();
        const quiz = page.locator('.book-quiz');
        await quiz.or(page.locator('.audio-error')).waitFor({ timeout: lengthMs * 1.8 + 30_000 });
        assert.equal(await quiz.count(), 1);
        assert.equal(await quiz.locator('h2').textContent(), book.guide.quiz.question);
        await page.waitForFunction((id) => JSON.parse(localStorage.getItem('paperstage.library.v1')).history[id]?.finished, book.id);
        const data = await page.evaluate(() => window.finishReading());
        const audio = [];
        for (const spread of book.spreads) {
          const narration = spread.audioTracks.find((t) => t.id === spread.sentences[0].audioTrackId);
          if (narration) audio.push([narration.startMs, narration.durationMs, 'running']);
          const row = data.pages[spread.index];
          assert.ok(row.image && row.page === spread.index + 1, JSON.stringify(row));
          assert.equal(row.text, spread.sentences[0].text);
          assert.equal(row.prompt, book.guide.discoveries[spread.index].question);
          assert.equal(row.highlighted, !!narration, 'Highlight mismatch on page ' + row.page);
          assert.equal(row.obscured, false, 'Highlight obscured on page ' + row.page);
          assert.ok(row.ms >= spread.autoPlayTimeline.totalDurationMs - 300, 'Page advanced too early ' + row.page);
        }
        assert.equal(data.pages.length, book.spreads.length);
        assert.deepEqual(data.calls, audio);
        assert.equal(data.remaining, 0);
        assert.equal(data.completion.page, book.spreads.length - 1);
        assert.equal(data.completion.finished, true);
        assert.deepEqual(errors, []);
        results.push({
          slug: book.id, bookSha256: bookHash(book), viewport, pages: data.pages, narrated: audio.length,
          expectedMs: lengthMs, elapsedMs: data.finished, reachedQuiz: true, finished: true,
        });
        console.log(results.length + '/' + books.length, book.title, data.pages.length, 'pages', audio.length, 'recordings', data.finished + 'ms ✓');
        await quiz.locator('.quiz-actions .primary-action').tap();
        await page.locator('.books-grid').waitFor();
      } catch (e) {
        throw Error(book.title + ' / ' + viewport.width + '×' + viewport.height + ' · ' + e.message + ' / ' + errors.join(', '), { cause: e });
      }
    }
  } finally { await page.close() }
}

try {
  server = await preview({ root: web, configFile: false, preview: { host: '127.0.0.1', port: 4192 } });
  // Balance wall-clock time across the three independent readers.
  const queues = viewports.map((viewport) => ({ viewport, ms: 0, queue: [] }));
  for (const entry of books.toSorted((a, b) => b.lengthMs - a.lengthMs)) {
    const runner = queues.reduce((a, b) => a.ms <= b.ms ? a : b);
    runner.queue.push(entry);
    runner.ms += entry.lengthMs;
  }
  await Promise.all(queues.filter((r) => r.ms).map((r) => readAll(r.viewport, r.queue.reverse(), server.resolvedUrls.local[0])));
  assert.equal(results.length, books.length);
  results.sort((a, b) => books.findIndex((r) => r.book.id === a.slug) - books.findIndex((r) => r.book.id === b.slug));
  const pages = results.reduce((sum, r) => sum + r.pages.length, 0);
  const narration = results.reduce((sum, r) => sum + r.narrated, 0);
  if (!selected) {
    mkdirSync(join(root, 'dist'), { recursive: true });
    writeFileSync(join(root, 'dist', 'autoplay-checks.json'), JSON.stringify({
      browser: 'Chromium ' + browser.version(), verifiedAt: new Date().toISOString(), pages, narration, results,
    }, null, 2) + '\n');
  }
  console.log('PASS ·', books.length, 'uninterrupted readings ·', pages, 'pages ·', narration, 'narrated pages');
} finally {
  await browser.close();
  await server?.close();
}
