import assert from 'node:assert/strict';

const waitForPage = (page, n) => page.locator('.spread[data-page="' + n + '"]').waitFor();

async function swipe(page, dx, dy) {
  await page.locator('.spread').evaluate((el, { dx, dy }) => {
    const bounds = el.getBoundingClientRect();
    const start = new Touch({
      identifier: 1, target: el, clientX: bounds.left + bounds.width * 0.5, clientY: bounds.top + 100,
    });
    const end = new Touch({
      identifier: 1, target: el, clientX: start.clientX + dx, clientY: start.clientY + dy,
    });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [start], changedTouches: [start] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [end] }));
  }, { dx, dy });
}

/** Also exercise uninterrupted reading with the real audio clock and no manual page turns. */
export async function checkJourney(page, book, tablet) {
  await page.locator('nav a[href="#library"]').click();
  // Favorites has the same grid. Wait for the hash change to mount the
  // library before scrolling, or the last card can disappear mid-scroll.
  await page.locator('nav a[aria-current="page"][href="#library"]').waitFor();
  await page.locator('.books-grid').waitFor();
  const last = page.locator('.volume-open').last();
  await last.scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => window.scrollY);
  assert.ok(scroll > 200);
  const id = await last.getAttribute('id');
  await last.click();
  await waitForPage(page, 1);
  await page.locator('.reader-back').click();
  await page.locator('.books-grid').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), id);
  assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - scroll) < 4, 'Restore shelf scroll after reading');

  if (scroll > 850) await page.locator('.jump-top').click();
  else await page.evaluate(() => window.scrollTo(0, 0));
  const title = page.locator('.feature h1');
  const first = await title.textContent();
  await page.locator('#feature-open').click();
  await page.locator('.reader h1').waitFor();
  assert.equal(await page.locator('.reader h1').textContent(), first);
  await page.locator('.reader-back').click();
  await page.locator('#feature-open').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'feature-open');

  if (!tablet) await checkRotatedShelf(page);
  await page.locator('.shelf-search input').fill(book.title);
  await page.locator('#book-' + book.id).click();
  await waitForPage(page, 1);
  await swipe(page, -110, 12);
  await waitForPage(page, 2);
  assert.equal(await page.locator('.turn-surface').isVisible(), false, 'Respect reduced motion');
  await swipe(page, 120, 180);
  await waitForPage(page, 2);
  await swipe(page, 110, 0);
  await waitForPage(page, 1);
  assert.equal(await page.locator('.english p').textContent(), book.spreads[0].sentences[0].text);
  assert.equal(await page.locator('ruby, rt, [lang|=zh]').count(), 0);
  await page.evaluate(() => { window.measure.calls.length = 0 });
  await page.locator('.play-book').click();
  const expected = [];
  for (const [idx, spread] of book.spreads.entries()) {
    await waitForPage(page, idx + 1);
    const active = spread.audioTracks.find((track) => track.role === 'narration');
    if (!active) continue; // Timed shared reading still has to visit every page.
    await page.waitForFunction((n) => window.measure.calls.length >= n, expected.length + 1, { timeout: 60_000 });
    assert.equal(await page.locator('.spread').getAttribute('data-page'), String(idx + 1));
    expected.push([active.startMs, active.durationMs]);
  }
  await page.locator('.book-quiz').waitFor({ timeout: 60_000 });
  const calls = await page.evaluate(() => window.measure.calls.map((clip) =>
    [Math.round(clip.offset * 1000), Math.round(clip.duration * 1000)]));
  assert.deepEqual(calls, expected);
  await page.locator('.quiz-restart').click();
  await waitForPage(page, 1);
  assert.equal(await page.evaluate(() => window.measure.playing.size), 0);
  if (tablet) await checkTurns(page);
  await page.locator('.reader-back').click();
  await page.locator('.shelf-search').waitFor();
  console.log('PASS · ' + book.title + ' · continuous playback, swipes, restart and shelf position');
}

async function checkRotatedShelf(page) {
  const portrait = page.viewportSize();
  const landscape = { width: portrait.height, height: portrait.width };
  // A middle row exposes stale pixel offsets even when a shorter shelf clamps the scroll position.
  const card = page.locator('.volume-open').nth(19);
  const id = await card.getAttribute('id');
  for (const viewport of [landscape, portrait]) {
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await page.locator('.reader-back').waitFor();
    await page.setViewportSize(viewport);
    await page.locator('.reader-back').click();
    await page.locator('.books-grid').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.id), id);
    const visible = await card.locator('.jacket').evaluate((cover) => {
      const box = cover.getBoundingClientRect();
      return cover.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    });
    assert.ok(visible, 'Restore the focused book after rotation to ' + viewport.width + '×' + viewport.height);
  }
}

async function checkTurns(page) {
  // Record presence synchronously so even a heavily loaded CI machine sees a short transition.
  const turn = async (direction, expected) => {
    const directionShown = await page.evaluate(async (direction) => {
      const oldPage = document.querySelector('.spread').dataset.page;
      const result = new Promise((resolve) => {
        const watcher = new MutationObserver(() => {
          const spread = document.querySelector('.spread');
          if (!spread || oldPage === spread.dataset.page) return;
          const fresh = spread.querySelector('.turn-surface');
          watcher.disconnect();
          resolve(!fresh.hidden && fresh.width > 500 && fresh.height > 250 && fresh.dataset.turn);
        });
        watcher.observe(document.querySelector('.reading-desk'), {
          childList: true, subtree: true, attributes: true, attributeFilter: ['data-page'],
        });
      });
      document.querySelector('.' + direction + '-page').click();
      return result;
    }, direction);
    assert.equal(directionShown, expected);
  };
  const cleared = async () => {
    await page.locator('.turn-surface[hidden][width="0"][height="0"]').waitFor({ state: 'attached' });
  };
  const viewport = page.viewportSize();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await turn('next', 'next');
  await cleared();
  await turn('previous', 'back');
  await turn('next', 'next');
  await turn('next', 'next');
  await waitForPage(page, 3);
  await page.setViewportSize({ width: 390, height: 844 });
  await cleared();
  await turn('previous', false);
  await waitForPage(page, 2);
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await turn('previous', false);
  await waitForPage(page, 1);
  console.log('PASS · curved page, reverse, rapid turns, rotation, mobile and reduced motion');
}

/** Network faults have their own page so that no failure is ignored in the main reading test. */
export async function checkRecovery(browser, base, book) {
  // This test injects origin failures. Cache hits would bypass those routes.
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 360, height: 740 }, locale: 'zh-CN', hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const once = async (path) => page.route('**' + path, (route) => route.abort('internetdisconnected'), { times: 1 });
  try {
    await once('/books/index.json');
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    const retry = page.locator('.library-state[role="alert"] button');
    await retry.click();
    await page.locator('.books-grid').waitFor();
    await once('/books/' + book.id + '/book.json');
    await page.locator('#book-' + book.id).click();
    await retry.click();
    await waitForPage(page, 1);
    await once(book.spreads[1].sceneLayers[0].asset.src);
    await page.locator('.next-page').click();
    await page.locator('.picture-retry button').click();
    await page.locator('.page-art img').evaluate((img) => img.decode());
    await page.locator('.pull-tab').tap();
    await page.locator('.find-field[data-state=success][data-action=main]').waitFor();
    assert.equal(await page.locator('.find-message').textContent(), book.guide.discoveries[1].feedback);
    // Shared-reading pages have a silent timer. Interrupt a real word
    // recording on those pages, then retry it with the same control.
    const spread = book.spreads[1];
    const line = spread.sentences[0];
    const trackId = line.audioTrackId ?? line.words.find((word) => word.audioTrackId)?.audioTrackId;
    const track = spread.audioTracks.find((item) => item.id === trackId);
    assert.ok(track, 'Expected a playable clip for the recovery check');
    const play = line.audioTrackId ? page.locator('.play-book') : page.locator('.english .read-word').first();
    await once(track.src);
    await play.click();
    await page.locator('.audio-error').waitFor();
    await play.click();
    await page.locator('.english .read-word[aria-pressed=true], .english .plain-word[data-active=true]').first().waitFor();
    assert.equal(await page.locator('.audio-error').count(), 0);
    await waitForPage(page, 2);
    await page.locator('.reader-back').click();
    await page.locator('.volume-status').waitFor();
    assert.equal(await page.locator('.volume-status').textContent(), 'Page 2');
    assert.deepEqual(errors, []);
    console.log('PASS · catalog, book, interactive picture and voice recover from interrupted requests');
  } finally {
    await page.close();
  }
}
