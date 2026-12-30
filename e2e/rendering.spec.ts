import { expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { comparePicture } from './picture.ts';
import {
  breakPaperShader,
  bundled,
  current,
  doTask,
  emulateGraphics,
  enter,
  library,
  load,
  next,
  part,
  stage,
  test,
} from './library.ts';

// Keep the trace, but leave the software compositor free to draw the book
// while the continuous reading test measures actual animation frames.
test.use({ trace: { mode: 'retain-on-failure', screenshots: false } });

async function measure(page: Page) {
  const detail = await stage(page).evaluate((stage) => ({ ...stage.dataset }));
  expect(detail.renderer).toBe('webgl');
  expect(Number(detail.resident)).toBeLessThanOrEqual(3);
  expect(Number(detail.artBytes)).toBeGreaterThan(8 * 1024 * 1024);
  expect(Number(detail.artBytes)).toBeLessThan(250_000_000);
  expect(Number(detail.draws)).toBeGreaterThan(8);
  expect(Number(detail.draws)).toBeLessThan(85);
  expect(Number(detail.triangles)).toBeGreaterThan(5000);
  expect(Number(detail.triangles)).toBeLessThan(60000);
  expect(Number(detail.geometries)).toBeLessThan(170);
  expect(Number(detail.textures)).toBeGreaterThan(6);
  expect(Number(detail.textures)).toBeLessThan(135);
  return { textures: Number(detail.textures), geometries: Number(detail.geometries) };
}

async function hasArtwork(page: Page, baseline?: [string, string]) {
  // A WebGL context or texture failure can leave all the DOM controls intact.
  // Sample the central stage, away from UI text and corner decorations.
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(4, 4);
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  const screen = PNG.sync.read(await page.screenshot({ animations: 'disabled' }));
  if (baseline) comparePicture(screen, ...baseline);
  const image = new PNG({ width: Math.floor(width * 0.48), height: Math.floor(height * 0.4) });
  PNG.bitblt(
    screen,
    image,
    Math.floor(width * 0.26),
    Math.floor(height * 0.28),
    image.width,
    image.height,
    0,
    0,
  );
  let dark = 0,
    colored = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    const r = image.data[i]!,
      g = image.data[i + 1]!,
      b = image.data[i + 2]!;
    if (g < 158) dark++;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 60) colored++;
  }
  expect(dark / (image.width * image.height)).toBeGreaterThan(0.025);
  expect(colored / (image.width * image.height)).toBeGreaterThan(0.08);
}

test.describe('Projection and residency', () => {
  test.use({ reducedMotion: 'reduce', viewport: { width: 780, height: 540 } });
  for (const book of library) {
    test(`@regression WebGL geometry, real pixels and bounded resources — ${book.slug}`, async ({ page }) => {
      test.setTimeout(240000);
      await load(page, book, 'accelerated');
      await expect(stage(page)).toHaveAttribute('data-press', 'worker');
      const first = await measure(page);
      const album = 'webgl-' + book.slug;
      await hasArtwork(page, [album, 'cover']);
      await enter(page, book);
      for (const spread of book.manifest.spreads) {
        await current(page, spread.id);
        await doTask(page, spread);
        await measure(page);
        await hasArtwork(page, [album, 'page-' + (spread.index + 1) + '-solved']);
        await next(page).click();
      }
      await current(page, 'cover');
      const last = await measure(page);
      // The last spread and every intermediate GPU resource must be gone.
      expect(last.textures).toBeLessThanOrEqual(first.textures + 2);
      expect(last.geometries).toBeLessThanOrEqual(first.geometries + 2);
    });
  }
  test('@regression a software WebGL context warns once and keeps the book playable', async ({ page }) => {
    await emulateGraphics(page, 'software');
    await page.goto('/stage/');
    await current(page, 'cover');
    await expect(stage(page)).toHaveAttribute('data-renderer', 'webgl');
    await expect(page.locator('main')).toHaveAttribute('data-graphics', 'software');
    const buffer = await stage(page)
      .locator('canvas')
      .evaluate((canvas: HTMLCanvasElement) => {
        const gl = canvas.getContext('webgl2')!;
        return {
          pixels: gl.drawingBufferWidth * gl.drawingBufferHeight,
          aa: gl.getContextAttributes()?.antialias,
        };
      });
    expect(buffer.pixels).toBeLessThanOrEqual(360_000);
    expect(buffer.aa).toBe(false);
    const notice = page.getByRole('complementary', { name: 'Graphics settings' });
    await expect(notice).toContainText('Hardware acceleration is off or unavailable');
    await expect(notice).toContainText('Software rendering');
    await page.setViewportSize({ width: 568, height: 320 });
    await notice.getByRole('button', { name: 'How to enable' }).click();
    await expect(notice).toContainText('restart the browser');
    await expect(page.getByTestId('open-book-button')).toBeInViewport({ ratio: 1 });
    await notice.getByRole('button', { name: 'Hide instructions' }).click();
    await enter(page);
    await expect(
      page.getByRole('navigation', { name: 'Book spreads' }).getByRole('button').first(),
    ).toBeInViewport({ ratio: 1 });
    await notice.getByRole('button', { name: 'Dismiss graphics notice' }).click();
    await doTask(page, bundled.manifest.spreads[0]!);
    await expect(notice).toHaveCount(0);
    await hasArtwork(page);
  });
  test('@regression no WebGL still leaves every picture, task and page control usable', async ({ page }) => {
    await emulateGraphics(page, 'static');
    await page.goto('/stage/');
    const surface = stage(page);
    await expect(surface).toHaveAttribute('data-renderer', 'static');
    const notice = page.getByRole('complementary', { name: 'Graphics settings' });
    await expect(notice).toContainText('Hardware acceleration is off or unavailable');
    await expect(notice).toContainText('picture mode');
    await expect(surface.locator('canvas')).toHaveCount(0);
    await page.setViewportSize({ width: 568, height: 320 });
    const image = surface.locator('img');
    const visiblePicture = async (suffix: string) => {
      await expect(image).toHaveAttribute('src', '/stage/stills/' + suffix + '.webp');
      await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(300);
      await expect(image).toBeVisible();
    };
    await visiblePicture('cover');
    await page.getByTestId('mute-toggle-button').click();
    await page.getByTestId('open-book-button').click();
    for (const [i, spread] of bundled.manifest.spreads.entries()) {
      await expect(surface).toHaveAttribute('data-scene', spread.id);
      const chapter = spread.id.replace(/^spread-\d+-/, '');
      await visiblePicture(chapter + '-start');
      await expect(
        page.getByRole('navigation', { name: 'Book spreads' }).getByRole('button').nth(i),
      ).toBeInViewport({ ratio: 1 });
      await surface.getByRole('button', { name: spread.interactiveTask!.promptText }).click();
      await visiblePicture(chapter);
      await expect(page.getByTestId('task-complete-badge')).toHaveText(
        spread.interactiveTask!.successMessage,
      );
      await expect(page.locator('.stars')).toHaveText(String(i + 1));
      await next(page).click();
    }
    await visiblePicture('cover');
    await hasArtwork(page);
  });
  test('@regression a shader failure leaves the cover, task and next page usable', async ({ page }) => {
    await breakPaperShader(page);
    await page.goto('/stage/');
    const surface = stage(page);
    await expect(surface).toHaveAttribute('data-renderer', 'static', { timeout: 30_000 });
    await expect(surface.locator('canvas')).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: 'Graphics settings' })).toContainText('picture mode');
    await expect(surface.locator('img')).toHaveAttribute('src', '/stage/stills/cover.webp');
    await page.getByTestId('open-book-button').click();
    const first = bundled.manifest.spreads[0]!;
    await surface.getByRole('button', { name: first.interactiveTask!.promptText }).click();
    await expect(page.locator('.stars')).toHaveText('1');
    await next(page).click();
    await expect(surface).toHaveAttribute('data-scene', bundled.manifest.spreads[1]!.id);
    await surface.locator('img').evaluate((el: HTMLImageElement) => el.decode());
    await hasArtwork(page);
  });
  test('@regression context loss preserves the current page, sound settings and progress', async ({
    page,
  }) => {
    await load(page, bundled, 'accelerated');
    await enter(page);
    await doTask(page, bundled.manifest.spreads[0]!);
    await stage(page)
      .locator('canvas')
      .evaluate((el) => {
        const gl = (el as HTMLCanvasElement).getContext('webgl2')!;
        gl.getExtension('WEBGL_lose_context')!.loseContext();
      });
    await expect(stage(page)).toHaveAttribute('data-renderer', 'static');
    await expect(stage(page)).toHaveAttribute('data-scene', bundled.manifest.spreads[0]!.id);
    await expect(stage(page).locator('img')).toHaveAttribute('src', '/stage/stills/wake-up.webp');
    await expect(page.getByRole('complementary', { name: 'Graphics settings' })).toContainText(
      'picture mode',
    );
    await expect(page.locator('.stars')).toHaveText('1');
    await expect(page.getByTestId('mute-toggle-button')).toHaveAttribute('aria-pressed', 'true');
    await hasArtwork(page);
    await next(page).click();
    const second = bundled.manifest.spreads[1]!;
    await expect(stage(page)).toHaveAttribute('data-scene', second.id);
    await stage(page).getByRole('button', { name: second.interactiveTask!.promptText }).click();
    await expect(page.locator('.stars')).toHaveText('2');
  });
  test('@regression browser without workers can still open, play and turn', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'Worker', { value: undefined }));
    await load(page);
    await expect(stage(page)).toHaveAttribute('data-press', 'local');
    await enter(page);
    await doTask(page, bundled.manifest.spreads[0]!);
    await hasArtwork(page);
    await next(page).click();
    await current(page, bundled.manifest.spreads[1]!.id);
    await hasArtwork(page);
  });
});

test('@regression smooth continuous reading and bounded scene residency', async ({ page }, info) => {
  test.setTimeout(160000);
  await page.setViewportSize({ width: 960, height: 660 });
  await load(page);
  await expect(stage(page)).toHaveAttribute('data-resident', '2');
  const software = (await page.locator('main').getAttribute('data-graphics')) === 'software';
  await page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>('[data-scene]')!;
    const metrics = { frames: [] as number[], turns: [] as number[], residents: 0, artBytes: 0 };
    Object.assign(window, { metrics });
    let last = 0;
    function sample(t: number) {
      if (last) (stage.dataset.scene === 'turning' ? metrics.turns : metrics.frames).push(t - last);
      last = t;
      metrics.artBytes = Math.max(metrics.artBytes, Number(stage.dataset.artBytes));
      metrics.residents = Math.max(metrics.residents, Number(stage.dataset.resident));
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await enter(page);
  for (const spread of bundled.manifest.spreads) {
    await current(page, spread.id);
    await doTask(page, spread);
    await page.waitForTimeout(700);
    await next(page).click();
  }
  await current(page, 'cover');
  const result = await page.evaluate(() => {
    const m = (
      window as unknown as {
        metrics: { frames: number[]; turns: number[]; residents: number; artBytes: number };
      }
    ).metrics;
    function stat(samples: number[]) {
      const sorted = samples.slice().sort((a, b) => a - b);
      return {
        count: sorted.length,
        p95: sorted[Math.floor(sorted.length * 0.95)]!,
        fps: (1000 * samples.length) / samples.reduce((a, b) => a + b, 0),
        long: samples.filter((t) => t > 100).length,
      };
    }
    return {
      pages: stat(m.frames),
      transitions: stat(m.turns),
      peakResident: m.residents,
      peakArtBytes: m.artBytes,
    };
  });
  await info.attach('frame statistics', { body: JSON.stringify(result), contentType: 'application/json' });
  console.log('Frame statistics', result);
  // SwiftShader shares CPU cores with the test runner and the printing worker.
  // Keep the accelerated budgets separate from this fallback smoke test.
  for (const series of [result.pages, result.transitions]) {
    expect(series.count).toBeGreaterThan(120);
    expect(series.p95).toBeLessThan(software ? 350 : 80);
    expect(series.fps).toBeGreaterThan(software ? 6 : 20);
    if (!software) expect(series.long / series.count).toBeLessThan(0.035);
  }
  expect(result.peakResident).toBe(3);
  expect(result.peakArtBytes).toBeLessThan(250_000_000);
});

test('@regression illustration decode failure waits for the affected page and retry keeps progress', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let broken = true,
    attempts = 0;
  await page.route('**/paper/kitchen.webp', (route) => {
    attempts++;
    if (broken) return route.fulfill({ status: 200, contentType: 'image/webp', body: 'broken image' });
    return route.continue();
  });
  await load(page);
  await enter(page);
  await doTask(page, bundled.manifest.spreads[0]!);
  // First the offscreen press, then the compatible main thread decoder.
  await expect.poll(() => attempts).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await next(page).click();
  await expect(page.getByRole('alert')).toContainText('could not load');
  await expect(stage(page)).toHaveAttribute('data-error', 'art');
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await current(page, bundled.manifest.spreads[1]!.id);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await doTask(page, bundled.manifest.spreads[1]!);
  await expect(page.locator('.stars')).toHaveText('2');
  await page.keyboard.press('ArrowLeft');
  await current(page, bundled.manifest.spreads[0]!.id);
  await expect(part(page, 's1-flap-window')).toHaveAttribute('data-value', '1');
});

test('@regression an unreadable or slow page cannot trap the reader or block an unrelated jump', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let attempts = 0;
  let release!: () => void;
  const stall = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/paper/kitchen.webp', async (route) => {
    attempts++;
    await stall;
    await route.continue().catch(() => {});
  });
  try {
    await load(page);
    await enter(page);
    const [first, second] = bundled.manifest.spreads;
    await doTask(page, first!);
    const shutters = part(page, 's1-flap-window');
    await expect.poll(() => attempts).toBeGreaterThan(0);
    // With a held request even a touch cancellation must restore the chapter.
    await page.mouse.move(1040, 548);
    await page.mouse.down();
    await page.mouse.move(980, 548);
    await expect(stage(page)).toHaveAttribute('data-scene', 'turning');
    await page.mouse.move(1039, 548);
    await page.mouse.up();
    await current(page, first!.id);
    await expect(shutters).toHaveAttribute('data-value', '1');
    await next(page).click();
    await page.getByRole('button', { name: 'Go back' }).click();
    await current(page, first!.id);
    await expect(shutters).toHaveAttribute('data-value', '1');
    await expect(page.locator('.stars')).toHaveText('1');
    // The garden does not need the kitchen atlas. Let its own artwork load
    // before releasing the deliberately stalled response.
    const fourth = bundled.manifest.spreads[3]!;
    const dots = page.getByRole('navigation', { name: 'Book spreads' }).getByRole('button');
    await dots.nth(3).click();
    await expect(stage(page)).toHaveAttribute('data-scene', fourth.id, { timeout: 7500 });
    await current(page, fourth.id);
    await doTask(page, fourth);
    release();
    await dots.nth(1).click();
    await current(page, second!.id);
    await doTask(page, second!);
    await expect(page.locator('.stars')).toHaveText('3');
    await expect(stage(page)).toHaveAttribute('data-press', 'worker');
  } finally {
    release();
  }
});

for (const held of [true, false]) {
  test(`@regression a late illustration still folds gradually after a ${held ? 'held' : 'released'} swipe`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
    let release!: () => void;
    const delay = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/paper/kitchen.webp', async (route) => {
      await delay;
      await route.continue().catch(() => {});
    });
    try {
      await load(page);
      await enter(page);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.mouse.move(1040, 548);
      await page.mouse.down();
      await page.mouse.move(732, 548);
      const surface = stage(page);
      await expect(surface).toHaveAttribute('data-scene', 'turning');
      await expect(surface).toHaveAttribute('aria-busy', 'true');
      await page.clock.pauseAt(new Date('2025-01-02T00:00:00Z'));
      if (!held) await page.mouse.up();
      const before = Number(await surface.getAttribute('data-art-bytes'));
      release();
      // The worker is real, only the animation clock is frozen.
      await expect
        .poll(async () => Number(await surface.getAttribute('data-art-bytes')))
        .toBeGreaterThan(before);
      await page.clock.runFor(32);
      await expect(surface).toHaveAttribute('aria-busy', 'false');
      const early = Number(await surface.getAttribute('data-draws'));
      expect(early).toBeGreaterThan(9);
      // A folded sheet at mid-travel draws just the volume and two papers.
      await page.clock.runFor(held ? 224 : 448);
      expect(Number(await surface.getAttribute('data-draws'))).toBeLessThan(early);
      await expect(surface).toHaveAttribute('data-scene', 'turning');
      if (held) await page.mouse.up();
      await page.clock.runFor(880);
      await current(page, bundled.manifest.spreads[1]!.id);
    } finally {
      release();
    }
  });
}
