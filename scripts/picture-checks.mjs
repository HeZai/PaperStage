import assert from 'node:assert/strict';

// Test finger coordinates against the published outlines. The bounding box
// centre of a crescent or a scarf can fall outside the painted subject.
async function picturePoint(panel, { cut, layer, step }) {
  const field = panel.querySelector('.find-field');
  const image = field.querySelector('img');
  if (step === 'partner') await image.decode();
  image.scrollIntoView({ behavior: 'instant', block: 'center' });
  const rect = image.getBoundingClientRect();
  if (rect.width < 200 || rect.height < 150 || rect.left < -.5 || rect.right > innerWidth + .5 ||
      rect.top < -.5 || rect.bottom > innerHeight + .5 ||
      Math.abs(rect.height - rect.width * image.naturalHeight / image.naturalWidth) > 1) {
    throw Error('Illustration does not fit or is distorted: ' + JSON.stringify(rect));
  }

  const inside = (path, x, y) => {
    const u = (x - rect.left) / rect.width * 1000;
    const v = (y - rect.top) / rect.height * 1000;
    let count = 0;
    for (let i = 0; i < path.length; i += 2) {
      const j = (i + 2) % path.length;
      const dy = path[j + 1] - path[i + 1];
      if ((path[i + 1] > v) !== (path[j + 1] > v) &&
        path[i] + (v - path[i + 1]) * (path[j] - path[i]) / dy > u) count++;
    }
    return count % 2;
  };
  const sizes = [...panel.querySelectorAll('button')].filter((button) => button.getClientRects().length).map((button) => {
    const box = button.getBoundingClientRect();
    if (box.left < -.5 || box.right > innerWidth + .5) throw Error('Offscreen control ' + button.className);
    return Math.min(box.width, box.height);
  });
  function spot(selector, shape) {
    const button = field.querySelector(selector);
    const area = button.getBoundingClientRect();
    if (area.left < rect.left - 1 || area.right > rect.right + 1 ||
        area.top < rect.top - 1 || area.bottom > rect.bottom + 1) {
      throw Error(selector + ' outside the illustration');
    }
    // Find a touch point on the illustration that also falls inside the
    // accessible control, even if it was nudged away from a page edge.
    let point;
    let nearest = Infinity;
    const cx = (area.left + area.right) / 2;
    const cy = (area.top + area.bottom) / 2;
    for (let y = Math.ceil(area.top + 1); y < area.bottom - 1; y++) {
      for (let x = Math.ceil(area.left + 1); x < area.right - 1; x++) {
        let d = (cx - x) ** 2 + (cy - y) ** 2;
        if (d >= nearest || !inside(shape, x, y)) continue;
        // Prefer a point a few pixels inside the paint over a nearer edge.
        for (const pad of [2, 1.5, 1]) {
          if (!inside(shape, x + pad, y) || !inside(shape, x - pad, y) ||
              !inside(shape, x, y + pad) || !inside(shape, x, y - pad)) d += 1000;
        }
        if (d < nearest) {
          nearest = d;
          point = { x, y };
        }
      }
    }
    if (!point || !field.contains(document.elementFromPoint(point.x, point.y))) {
      throw Error(selector + ' covered or detached from its painted subject');
    }
    return { ...point, size: Math.min(area.width, area.height) };
  }
  const main = spot('.find-target', cut);
  const partner = spot('.scene-partner', layer);
  let point = step === 'partner' ? partner : main;
  if (step === 'miss') {
    point = undefined;
    for (let j = 1; j <= 8 && !point; j++) {
      for (let i = 1; i <= 8 && !point; i++) {
        const x = Math.round(rect.left + rect.width * i / 9);
        const y = Math.round(rect.top + rect.height * j / 9);
        const el = document.elementFromPoint(x, y);
        if (!field.contains(el) || el.closest('button')) continue;
        if ([main, partner].some((p) => Math.hypot(p.x - x, p.y - y) < 50)) continue;
        if ([cut, layer].some((shape) => inside(shape, x, y) || inside(shape, x + 6, y) ||
          inside(shape, x - 6, y) || inside(shape, x, y + 6) || inside(shape, x, y - 6))) continue;
        point = { x, y };
      }
    }
    if (!point) throw Error('No clear space between the paper pieces');
  }
  const ring = field.querySelector('.find-ring')?.getBoundingClientRect();
  if (ring && (main.x < ring.left - 1 || main.x > ring.right + 1 || main.y < ring.top - 1 || main.y > ring.bottom + 1)) {
    throw Error('Guide misses its subject');
  }
  const target = field.querySelector('.find-target');
  return {
    ...point, minSize: Math.min(...sizes), targetSize: Math.min(main.size, partner.size),
    state: field.dataset.state, action: field.dataset.action,
    message: panel.querySelector('.find-message').textContent,
    count: panel.querySelector('.find-count').textContent,
    secondary: panel.querySelector('.scene-partner').getAttribute('aria-label'),
    labelled: target.getAttribute('aria-label'), pressed: target.getAttribute('aria-pressed'),
    guide: !!ring && ring.width > 0 && ring.height > 0, playing: window.measure.playing.size,
  };
}

export async function exercisePicture(page, clue, idx, total) {
  const panel = page.locator('.picture-page');
  const field = panel.locator('.find-field');
  const message = panel.locator('.find-message');
  const score = (n) => n + ' / ' + total;
  let minSize = Infinity, targetSize = Infinity;
  // Check the current state and calculate the next tap in one snapshot.
  // A hint can change the height of a page and move both paper pieces.
  async function touch(step, state, action, text) {
    const p = await panel.evaluate(picturePoint, { cut: clue.cut, layer: clue.layer, step });
    assert.equal(p.state, state);
    assert.equal(p.message, text);
    assert.equal(p.count, score(state === 'success' ? idx + 1 : idx));
    assert.equal(p.labelled, clue.question);
    assert.equal(p.secondary, clue.partnerLabel);
    assert.equal(p.pressed, String(state === 'success'));
    assert.equal(p.guide, state === 'guide');
    if (action) assert.equal(p.action, action);
    if (step === 'miss') assert.equal(p.playing, 0, 'Playing a scene should pause speech');
    minSize = Math.min(minSize, p.minSize);
    targetSize = Math.min(targetSize, p.targetSize);
    if (step !== 'solved') await page.touchscreen.tap(p.x, p.y);
  }
  await touch('partner', 'new', undefined, clue.question);
  await touch('miss', 'new', 'partner', clue.question);
  const hint = await panel.evaluate((el) => [
    el.querySelector('.find-field').dataset.state, el.querySelector('.find-message').textContent,
    el.querySelector('.find-count').textContent, !!el.querySelector('.find-ring'),
  ]);
  assert.deepEqual(hint, ['hint', clue.hint, score(idx), false]);
  await panel.locator('.find-help').tap();
  await touch('main', 'guide', undefined, clue.hint);
  await touch('solved', 'success', 'main', clue.feedback);
  assert.ok(minSize >= 43.99, 'Picture control smaller than 44px: ' + minSize);
  if (idx === 0) {
    await panel.locator('.find-again').tap();
    assert.equal(await field.getAttribute('data-state'), 'new');
    assert.equal(await panel.locator('.find-ring').count(), 0);
    await panel.locator('.find-help').tap();
    assert.equal(await message.textContent(), clue.hint);
    await panel.locator('.find-target').press('Enter');
    assert.equal(await message.textContent(), clue.feedback);
  }
  await panel.locator('.find-again').tap();
  await panel.locator('.pull-tab').tap();
  const retry = await panel.evaluate((el) => [
    el.querySelector('.find-field').dataset.state, el.querySelector('.find-field').dataset.action,
    el.querySelector('.find-count').textContent,
  ]);
  assert.deepEqual(retry, ['success', 'main', score(idx + 1)], 'Retries must not increment the score twice');
  return { minSize, targetSize };
}
