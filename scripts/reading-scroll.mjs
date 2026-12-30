import assert from 'node:assert/strict';
import { assertEnglishPage, observePlayer } from './book-checks.mjs';

/**
 * Browsing back to the picture must work while the words are being highlighted.
 * Verify the gesture using raw viewport coordinates: an automated locator action
 * would scroll the button into view and hide a jump back to the text.
 */
export async function checkManualScroll(browser, base) {
  const results = [];
  for (const [width, height] of [[375, 667], [375, 460], [320, 480]]) {
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'zh-CN', reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(observePlayer);
    // An old saved preference must never replace the English read-along.
    await page.addInitScript(() => {
      localStorage.setItem('paperstage.library.v1', JSON.stringify({ language: 'zh', pinyin: true, effects: false }));
    });
    const play = page.locator('.play-book');
    const playing = page.locator('.play-book[aria-pressed=true]');
    const active = '.english .read-word[aria-pressed=true], .english .plain-word[data-active=true]';
    const first = page.locator('.spread[data-page="1"]');
    async function follow() {
      await playing.waitFor();
      await page.locator(active).first().waitFor();
      await page.waitForFunction(() => scrollY >= 22, null, { timeout: 10000 });
    }
    async function returnToPicture() {
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, -1200);
      await page.waitForFunction(() => scrollY === 0, null, { timeout: 3000 });
      // Verify that the next real narration highlight respects manual scrolling.
      const before = await page.locator(active).first().textContent();
      await page.waitForFunction(({ active, before }) => {
        const current = document.querySelector(active);
        return current && current.textContent !== before;
      }, { active, before }, { timeout: 5000 });
      const y = await page.evaluate(() => new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done(scrollY)));
      }));
      assert.equal(y, 0, width + 'px reading jumped back to the text after a manual scroll');
      assert.ok(await first.isVisible() && await playing.isVisible(), 'Manual scroll must not stop playback');
    }
    try {
      await page.goto(base + '#read/city-of-swifts', { waitUntil: 'domcontentloaded' });
      await first.waitFor();
      await first.locator('.page-art img').evaluate((img) => img.decode());
      await assertEnglishPage(page);
      await page.locator('.graphics-close').tap();
      await play.tap();
      await follow();
      const initialY = await page.evaluate(() => scrollY);
      await returnToPicture();
      await play.tap();
      assert.equal(await play.textContent(), 'Resume');
      await play.tap();
      await follow();
      await returnToPicture();
      const point = await page.locator('.find-target').evaluate((el) => {
        const r = el.getBoundingClientRect();
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        if (!el.contains(document.elementFromPoint(x, y))) throw Error('Reader cannot reach the picture game');
        return [x, y];
      });
      await page.touchscreen.tap(...point);
      await page.locator('.find-field[data-state=success]').waitFor();
      assert.equal(await page.evaluate(() => window.measure.playing.size), 0);
      await page.locator('.next-page').tap();
      await page.locator('.spread[data-page="2"]').waitFor();
      await assertEnglishPage(page);
      await play.tap();
      await follow();
      const calls = await page.evaluate(() => window.measure.calls.length);
      assert.equal(calls, 3);
      assert.deepEqual(errors, []);
      results.push({ language: 'en', viewport: { width, height }, initialY, calls, resumed: true, pictureFound: true, nextPageFollowed: true });
      console.log('PASS · ' + width + '×' + height + ' · manual scroll, resume, picture interaction and next page');
    } finally {
      await page.close();
    }
  }
  return results;
}
