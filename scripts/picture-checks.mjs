import assert from 'node:assert/strict';

// Compute points from the authored picture, independently of the position of the button.
// Re-measure after each message because changing line counts can recenter the dialog.
async function picturePoint(panel, bounds, miss = false) {
  return panel.evaluate((el, { bounds: [l, t, r, b], miss }) => {
    const image = el.querySelector('.find-field img');
    const rect = image.getBoundingClientRect();
    const target = el.querySelector('.find-target');
    const area = target.getBoundingClientRect();
    const fx = (l + r) / 2000;
    const fy = (t + b) / 2000;
    const x = rect.left + rect.width * (miss ? (fx < .5 ? .92 : .08) : fx);
    const y = rect.top + rect.height * (miss ? (fy < .5 ? .92 : .08) : fy);
    const hit = document.elementFromPoint(x, y);
    if (hit !== (miss ? image.parentElement : target)) throw Error('Unexpected hit at picture coordinates ' + x + ',' + y);
    if (rect.width < 200 || rect.height < 150 || rect.left < -.5 || rect.right > innerWidth + .5 ||
        rect.top < -.5 || rect.bottom > innerHeight + .5 ||
        Math.abs(rect.height / rect.width - image.naturalHeight / image.naturalWidth) > .001) {
      throw Error('Search picture is distorted or does not fit');
    }
    if (area.left < rect.left - .5 || area.right > rect.right + .5 ||
        area.top < rect.top - .5 || area.bottom > rect.bottom + .5 ||
        area.left > rect.left + l / 1000 * rect.width + .5 || area.right < rect.left + r / 1000 * rect.width - .5 ||
        area.top > rect.top + t / 1000 * rect.height + .5 || area.bottom < rect.top + b / 1000 * rect.height - .5) {
      throw Error('Active region outside the illustration or detached from the detail');
    }
    const ring = el.querySelector('.find-ring')?.getBoundingClientRect();
    if (ring && (Math.abs(ring.left - rect.left - l / 1000 * rect.width) > .5 ||
        Math.abs(ring.right - rect.left - r / 1000 * rect.width) > .5 ||
        Math.abs(ring.top - rect.top - t / 1000 * rect.height) > .5 ||
        Math.abs(ring.bottom - rect.top - b / 1000 * rect.height) > .5)) {
      throw Error('Hint circle misses the authored region');
    }
    const sizes = [...el.querySelectorAll('button')].map((control) => {
      const box = control.getBoundingClientRect();
      if (box.left < -.5 || box.right > innerWidth + .5 || box.top < -.5 || box.bottom > innerHeight + .5) {
        throw Error('Search control off screen: ' + control.className);
      }
      return Math.min(box.width, box.height);
    });
    return { x, y, minSize: Math.min(...sizes), targetSize: Math.min(area.width, area.height) };
  }, { bounds, miss });
}

export async function exercisePicture(page, clue, idx, total) {
  const trigger = page.locator('.find-trigger');
  const panel = page.locator('.find-panel[open]');
  const count = panel.locator('.find-count');
  const field = panel.locator('.find-field');
  const message = panel.locator('.find-message');
  assert.equal(await trigger.getAttribute('data-found'), 'false');
  await trigger.tap();
  await panel.locator('.find-field img').evaluate((el) => el.decode());
  assert.equal(await panel.locator('.find-intro h2').textContent(), clue.question);
  assert.equal(await panel.locator('.find-ring').count(), 0);
  assert.equal(await count.textContent(), idx + ' / ' + total);
  assert.equal(await field.getAttribute('data-state'), 'new');
  assert.ok(await page.evaluate(() => {
    const game = document.querySelector('.find-panel[open]');
    return game.contains(document.activeElement) &&
      document.querySelector('.page-art img').src === game.querySelector('img').src &&
      window.measure.playing.size === 0;
  }), 'A modal game must own focus, show the current illustration and stop narration');
  const miss = await picturePoint(panel, clue.bounds, true);
  await page.touchscreen.tap(miss.x, miss.y);
  assert.equal(await field.getAttribute('data-state'), 'hint');
  assert.equal(await message.textContent(), clue.hint);
  assert.equal(await count.textContent(), idx + ' / ' + total);
  assert.equal(await panel.locator('.find-ring').count(), 0);
  await panel.locator('.find-help').tap();
  assert.equal(await field.getAttribute('data-state'), 'guide');
  await panel.locator('.find-ring').waitFor();
  const hit = await picturePoint(panel, clue.bounds);
  await page.touchscreen.tap(hit.x, hit.y);
  assert.equal(await message.textContent(), clue.feedback);
  assert.equal(await field.getAttribute('data-state'), 'success');
  assert.equal(await count.textContent(), (idx + 1) + ' / ' + total);
  assert.equal(await panel.locator('.find-target').getAttribute('aria-pressed'), 'true');
  const solved = await picturePoint(panel, clue.bounds);
  const minSize = Math.min(hit.minSize, miss.minSize, solved.minSize);
  assert.ok(minSize >= 43.99, 'Picture game control smaller than 44px: ' + minSize);
  if (idx === 0) {
    await panel.locator('.find-again').tap();
    assert.equal(await field.getAttribute('data-state'), 'new');
    assert.equal(await panel.locator('.find-ring').count(), 0);
    await panel.locator('.find-help').tap();
    assert.equal(await message.textContent(), clue.hint);
    await panel.locator('.find-target').press('Enter');
    assert.equal(await message.textContent(), clue.feedback);
    assert.equal(await count.textContent(), '1 / ' + total, 'Retry must not increment the score twice');
  }
  await panel.locator('.primary-action').tap();
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await trigger.getAttribute('data-found'), 'true');
  return { minSize, targetSize: hit.targetSize };
}
