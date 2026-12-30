import { test, expect, type Page } from '@playwright/test';
import { breakPaperShader, disallowedPrint, emulateGraphics } from './library.ts';

const story = '/#read/bear-borrows-the-moon';
const field = '.find-field';
const subject = '.find-target';
const scene = '.scene-host';
const canvas = scene + ' canvas';
const reader = (page: Page) => page.locator('.reader');

// Continuous trace screenshots compete with SwiftShader during live timing.
// Playwright still captures the failed frame and the explicit sample data.
test.use({ serviceWorkers: 'block', viewport: { width: 1180, height: 820 }, trace: 'off' });
test.describe.configure({ timeout: 120_000 });

async function expectPrint(page: Page, phase: string, n = 1) {
  const host = page.locator(scene);
  await expect(host).toHaveAttribute('data-scene', 'page-' + n, { timeout: 40_000 });
  await expect(host).toHaveAttribute('data-phase', phase, { timeout: 30_000 });
  await expect(host.locator('canvas')).toBeVisible();
  await expect(page.locator('.reader')).not.toContainText(disallowedPrint);
}

async function expectPictureMode(page: Page) {
  await expect(reader(page)).toHaveAttribute('data-graphics', 'static', { timeout: 30_000 });
  await expect(page.locator(canvas)).toHaveCount(0);
  await expect(page.locator('.switch-view')).toHaveCount(0);
  const note = page.locator('.graphics-note');
  await expect(note).toContainText('Hardware acceleration is off or unavailable.');
  await expect(note).toContainText('Reading in picture mode.');
  const image = page.locator(field + ' img');
  await expect(image).toBeVisible();
  await image.evaluate((el: HTMLImageElement) => el.decode());
  await page.locator(subject).click();
  await expect(page.locator(field)).toHaveAttribute('data-state', 'success');
  await page.locator('.next-page').click();
  await expect(page.locator('.spread')).toHaveAttribute('data-page', '2');
  await expect(image).toHaveAttribute('src', /page-2\.webp$/);
  await page.getByRole('button', { name: 'Pull to play' }).click();
  await expect(page.locator(field)).toHaveAttribute('data-state', 'success');
  await expect(page.locator('.find-count')).toHaveText('2 / 6');
}

test('a real pull, hold, release and interrupted pull leave one live print @regression', async ({ page }) => {
  await emulateGraphics(page, 'accelerated');
  await page.goto(story);
  await expectPrint(page, 'ready');
  await expect(reader(page)).toHaveAttribute('data-graphics', 'accelerated');
  await expect(page.locator('.graphics-note')).toHaveCount(0);
  const initial = await page.locator(canvas).elementHandle();
  const tab = page.locator('.pull-tab');
  const home = (await tab.boundingBox())!;
  const x = home.x + home.width / 2, y = home.y + home.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 44, { steps: 5 });
  await expectPrint(page, 'pulling');
  await expect(page.locator(scene)).toHaveAttribute('data-effect', 'active');
  await expect(page.locator(subject)).toHaveAttribute('aria-pressed', 'false');
  expect((await tab.boundingBox())!.y - home.y).toBeGreaterThan(12);
  await page.mouse.up();
  await expect(page.locator(field)).toHaveAttribute('data-state', 'success');
  await expectPrint(page, 'ready');
  await expect(page.locator('.find-count')).toHaveText('1 / 6');
  await expect.poll(async () => Math.abs((await tab.boundingBox())!.y - home.y)).toBeLessThan(1);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 1, y + 34, { steps: 4 });
  await expectPrint(page, 'pulling');
  await page.keyboard.press('ArrowRight');
  await page.mouse.up();
  await expectPrint(page, 'ready', 2);
  expect(await initial!.evaluate((old) => old === document.querySelector('.scene-host canvas'))).toBe(true);
  await expect(page.locator(subject)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.find-count')).toHaveText('1 / 6');
  await page.keyboard.press('ArrowLeft');
  await expectPrint(page, 'ready');
  await expect(page.locator(subject)).toHaveAttribute('aria-pressed', 'true');
});

test('software budget, notice, reduced motion and context loss during reading @regression', async ({ page }) => {
  await emulateGraphics(page, 'software');
  await page.goto(story);
  await expectPrint(page, 'ready');
  await expect(reader(page)).toHaveAttribute('data-graphics', 'software');
  const detail = await page.locator(canvas).evaluate((el: HTMLCanvasElement) => ({
    pixels: el.width * el.height, aa: el.getContext('webgl2')!.getContextAttributes()?.antialias,
  }));
  expect(detail.pixels).toBeLessThanOrEqual(225000);
  expect(detail.aa).toBe(false);
  await expect(page.locator('.graphics-note')).toContainText('Software rendering');
  await page.locator('.graphics-help').click();
  await expect(page.locator('.graphics-note')).toContainText('restart the browser');
  await page.locator('.graphics-close').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expectPrint(page, 'still');
  await page.locator('.scene-partner').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(field)).toHaveAttribute('data-action', 'partner');
  await expect(page.locator('.scene-partner')).not.toHaveCSS('box-shadow', 'none');
  await expectPrint(page, 'still');
  await expect(page.locator(scene)).toHaveAttribute('data-effect', 'idle');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectPrint(page, 'ready');
  await page.locator(canvas).evaluate((el: HTMLCanvasElement) => {
    document.querySelector<HTMLButtonElement>('.scene-partner')!.click();
    el.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expectPictureMode(page);
});

for (const failure of ['unavailable', 'chunk', 'shader', 'draw']) {
  test('the picture stays interactive after ' + failure + ' failure @regression', async ({ page }) => {
    if (failure === 'unavailable') await emulateGraphics(page, 'static');
    if (failure === 'chunk') await page.route('**/assets/theatre-*.js', (route) => route.abort());
    if (failure === 'shader') await breakPaperShader(page);
    if (failure === 'draw') {
      await page.addInitScript(() => {
        const proto = WebGL2RenderingContext.prototype;
        const draw = proto.drawElements;
        proto.drawElements = function (...args) {
          if ((this.canvas as HTMLCanvasElement).closest('.scene-host')) throw Error('Draw failed');
          draw.apply(this, args);
        };
      });
    }
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(story);
    await expectPictureMode(page);
    expect(errors).toEqual([]);
  });
}

test('short landscape keeps the picture, tab and hint clear of the footer @regression', async ({ page }) => {
  await emulateGraphics(page, 'static');
  await page.goto(story);
  await page.locator('.graphics-close').click();
  for (const [width, height] of [[844, 390], [667, 375], [812, 375]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('.page-art img').evaluate((img: HTMLImageElement) => img.decode());
    await page.evaluate(() => document.fonts.ready);
    const positions = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const footer = box('.reading-footer');
      return ['.page-art', '.pull-tab', '.zoom-trigger', '.find-message', '.find-help'].map((s) => {
        const r = box(s);
        return { name: s, top: r.top, bottom: r.bottom, footer: footer.top };
      });
    });
    for (const r of positions) {
      expect(r.top, r.name).toBeGreaterThanOrEqual(0);
      expect(r.bottom, width + ' ' + r.name).toBeLessThanOrEqual(r.footer + 1);
    }
  }
});

test('cancelled pulls, rapid replays and the visible opening after a turn @regression', async ({ page }) => {
  await emulateGraphics(page, 'software');
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value(this: HTMLCanvasElement, kind: string, options?: WebGLContextAttributes) {
        if (kind === 'webgl2') options = { ...options, preserveDrawingBuffer: true };
        return Reflect.apply(original, this, [kind, options]);
      },
    });
  });
  const epoch = new Date('2026-12-10T12:00:00Z');
  await page.clock.install({ time: epoch });
  await page.goto(story);
  await expectPrint(page, 'ready');
  await page.locator('.graphics-close').click();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 500)));
  const tab = page.locator('.pull-tab');
  const box = (await tab.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 50);
  await page.clock.fastForward(100);
  await expectPrint(page, 'pulling');
  await tab.dispatchEvent('pointercancel', { pointerId: 1, isPrimary: true });
  await page.mouse.up();
  await page.clock.fastForward(250);
  await expectPrint(page, 'ready');
  await expect(page.locator(field)).toHaveAttribute('data-state', 'new');
  await expect(page.locator('.find-count')).toHaveText('0 / 6');
  const sample = () => page.locator(canvas).evaluate((el: HTMLCanvasElement) => {
    const copy = document.createElement('canvas');
    copy.width = 112;
    copy.height = 84;
    const c = copy.getContext('2d')!;
    c.drawImage(el, 0, 0, 112, 84);
    const data = c.getImageData(0, 0, 112, 84).data;
    return Array.from(data.filter((_, i) => i % 4 === 1));
  });
  const click = (selector: string) => page.locator(selector).evaluate((el: HTMLElement) => el.click());
  const rest = await sample();
  await click(subject);
  await page.clock.fastForward(504);
  const moving = await sample();
  await click('.scene-partner');
  await page.clock.fastForward(16);
  const next = await sample();
  const change = (pixels: number[]) => pixels.reduce((sum, g, i) => sum + Math.abs(g - moving[i]!), 0);
  expect(change(rest)).toBeGreaterThan(3000);
  expect(change(next)).toBeLessThan(change(rest) * .45);
  await page.clock.fastForward(1700);
  await expectPrint(page, 'ready');
  const host = page.locator(scene);
  const original = await page.locator(canvas).elementHandle();
  const pixels = () => page.locator(canvas).evaluate((el: HTMLCanvasElement) => el.width * el.height);
  const restingPixels = await pixels();
  expect(restingPixels).toBeGreaterThan(120000);
  await expect(host).toHaveAttribute('data-view', 'pop-up');
  const forward = async () => {
    await click('.next-page');
    await page.locator(field + ' img').evaluate((img: HTMLImageElement) => img.decode());
  };
  await forward();
  // A bound page folds down. At mid-turn only the turning leaf is above
  // the binding. Then the incoming scene folds up in the same GL context.
  await page.clock.fastForward(75);
  await expectPrint(page, 'opening', 2);
  expect(await pixels()).toBeLessThanOrEqual(120000);
  const folded = await sample();
  // The DOM already contains the new story, but its paper is still folded.
  await click(subject);
  await page.locator('.pull-tab').press('Enter');
  await expect(page.locator(field)).toHaveAttribute('data-state', 'new');
  await page.clock.fastForward(210);
  const curl = await sample();
  await page.locator('.scene-partner').click();
  await expect(page.locator(field)).not.toHaveAttribute('data-action', /.+/);
  await expect(page.locator('.turn-surface')).toBeHidden();
  // Space activates a button on release, which may be after the fold.
  await tab.focus();
  await page.keyboard.down('Space');
  await page.clock.fastForward(365);
  const rising = await sample();
  await page.clock.fastForward(450);
  await expectPrint(page, 'ready', 2);
  await page.keyboard.up('Space');
  expect(await page.locator(field).getAttribute('data-state')).toBe('new');
  expect(await pixels()).toBeGreaterThan(120000);
  const opened = await sample();
  const difference = (a: number[], b: number[]) => a.reduce((sum, g, i) => sum + Math.abs(g - b[i]!), 0);
  expect(difference(folded, curl)).toBeGreaterThan(9000);
  expect(difference(curl, rising)).toBeGreaterThan(9000);
  expect(difference(rising, opened)).toBeGreaterThan(9000);
  await click('.previous-page');
  await page.locator(field + ' img').evaluate((img: HTMLImageElement) => img.decode());
  await page.clock.fastForward(285);
  await expectPrint(page, 'opening');
  expect(difference(await sample(), curl)).toBeGreaterThan(9000);
  await page.clock.fastForward(920);
  await expectPrint(page, 'ready');
  await expect(page.locator(subject)).toHaveAttribute('aria-pressed', 'true');
  expect(await pixels()).toBe(restingPixels);
  // A slow driver misses every scheduled frame in the middle of the turn.
  await forward();
  await page.clock.fastForward(145);
  await page.clock.fastForward(535);
  await expectPrint(page, 'opening', 2);
  expect(difference(await sample(), curl)).toBeLessThan(difference(curl, rising) * .5);
  await click(subject);
  await expect(page.locator(field)).toHaveAttribute('data-state', 'new');
  await page.clock.fastForward(420);
  await expectPrint(page, 'ready', 2);
  await click('.previous-page');
  await page.locator(field + ' img').evaluate((img: HTMLImageElement) => img.decode());
  await page.clock.fastForward(1100);
  await expectPrint(page, 'ready');
  await click('.switch-view');
  await page.clock.fastForward(1050);
  await expect(host).toHaveAttribute('data-view', 'close-up');
  const close = await sample();
  expect(difference(rest, close)).toBeGreaterThan(9000);
  // With the clock paused, a layout change must leave the old buffer intact.
  const width = await page.locator(canvas).evaluate((el: HTMLCanvasElement) => el.width);
  // The virtual clock cannot flush the browser's native resize event. A
  // resize still in the queue would cancel the next close-up turn.
  const resize = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await host.evaluate((el) => new Promise<void>((done) => {
      const observer = new ResizeObserver(() => { observer.disconnect(); done() });
      observer.observe(el);
    }));
  };
  await resize(932, 730);
  expect(difference(close, await sample())).toBe(0);
  await page.clock.fastForward(34);
  expect(await page.locator(canvas).evaluate((el: HTMLCanvasElement) => el.width)).toBeLessThan(width);
  await resize(1180, 820);
  await page.clock.fastForward(34);
  expect(await page.locator(canvas).evaluate((el: HTMLCanvasElement) => el.width)).toBe(width);
  expect(await original!.evaluate((old) => old === document.querySelector('.scene-host canvas'))).toBe(true);
  await click('.next-page');
  await page.locator(field + ' img').evaluate((img: HTMLImageElement) => img.decode());
  await page.clock.fastForward(240);
  const sheet = page.locator('.turn-surface');
  expect(await sheet.evaluate((el: HTMLCanvasElement) => el.width * el.height)).toBeLessThanOrEqual(500000);
  await expect(sheet).toBeVisible();
  await expect(page.locator(scene)).not.toHaveAttribute('data-scene', /.+/);
  await page.clock.fastForward(480);
  await page.clock.fastForward(90);
  await expect(sheet).toBeHidden();
  await expectPrint(page, 'opening', 2);
  await page.clock.fastForward(950);
  await expectPrint(page, 'ready', 2);

  // A real resize during the turn must retire the old sheet and leave
  // the incoming picture visible at the new size.
  await click('.previous-page');
  await page.locator(field + ' img').evaluate((img: HTMLImageElement) => img.decode());
  await expect(sheet).toBeVisible();
  await resize(932, 730);
  await expect(sheet).toBeHidden();
  await expect(sheet).toHaveAttribute('width', '0');
  await page.clock.fastForward(1100);
  await expectPrint(page, 'ready');
  await expect(host).toHaveAttribute('data-view', 'close-up');
  expect(await pixels()).toBeGreaterThan(0);
});

test('an undecoded page holds the last pop-up without accepting taps on the old print @regression', async ({ page }) => {
  await emulateGraphics(page, 'software');
  let release!: () => void;
  const pause = new Promise<void>((resolve) => { release = resolve });
  await page.route('**/books/bear-borrows-the-moon/page-2.webp', async (route) => {
    await pause;
    await route.continue();
  });
  await page.goto(story);
  await expectPrint(page, 'ready');
  const host = page.locator(scene);
  const initial = await page.locator(canvas).elementHandle();
  await page.locator('.next-page').click();
  await expect(page.locator('.spread')).toHaveAttribute('data-page', '2');
  await expect(host).not.toHaveAttribute('data-scene', /.+/);
  await expect(host).toHaveAttribute('data-view', 'pop-up');
  await expect(page.locator(canvas)).toBeVisible();
  await expect(page.locator(field + ' img')).toHaveCSS('opacity', '0');
  await page.locator(subject).click();
  await page.locator(subject).press('Enter');
  await page.locator('.pull-tab').click();
  await page.locator('.pull-tab').press('Space');
  await page.locator('.scene-partner').press('Enter');
  await expect(page.locator(field)).not.toHaveAttribute('data-action', /.+/);
  await expect(page.locator(field)).toHaveAttribute('data-state', 'new');
  const button = (await page.locator(subject).boundingBox())!;
  await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2);
  await page.mouse.down();
  release();
  await expectPrint(page, 'ready', 2);
  await page.mouse.up();
  expect(await page.locator(field).getAttribute('data-state')).toBe('new');
  await expect(page.locator(field)).not.toHaveAttribute('data-action', /.+/);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expectPrint(page, 'ready', 3);
  expect(await initial!.evaluate((old) => old === document.querySelector('.scene-host canvas'))).toBe(true);
  await expect(page.locator('.find-count')).toHaveText('0 / 6');
  await page.locator(subject).press('Space');
  await expect(page.locator(field)).toHaveAttribute('data-state', 'success');
});

test('a library stage link opens a working volume on small screens @regression', async ({ page }) => {
  await emulateGraphics(page, 'software');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/stage/?book=the-last-ferry');
  await expect(page).toHaveURL(/\/#read\/the-last-ferry$/);
  await expectPrint(page, 'ready');
  await page.locator('.graphics-close').click();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320, 640], [667, 375], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const metrics = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const bounds = box('.scene-host canvas');
      const elements = ['.pull-tab', '.switch-view', '.zoom-trigger', '.find-target', '.scene-partner'];
      return {
        width: document.documentElement.scrollWidth, scene: bounds.width, right: bounds.right,
        footer: box('.reading-footer').top,
        controls: elements.map((s) => box(s).toJSON()),
      };
    });
    expect(metrics.width).toBeLessThanOrEqual(width);
    expect(metrics.right).toBeLessThanOrEqual(width + 1);
    expect(metrics.scene).toBeGreaterThan(155);
    for (const r of metrics.controls) {
      expect(r.left).toBeGreaterThanOrEqual(-1);
      expect(r.right).toBeLessThanOrEqual(width + 1);
      expect(r.bottom).toBeLessThanOrEqual(metrics.footer + 1);
      expect(Math.min(r.height, r.width)).toBeGreaterThanOrEqual(44);
    }
  }
  await page.locator('.scene-partner').click();
  await expect(page.locator(field)).toHaveAttribute('data-action', 'partner');
  await expectPrint(page, 'ready');
  await page.locator(subject).click();
  await expect(page.locator(field)).toHaveAttribute('data-state', 'success');
});

test('both paper responses and a bound turn keep moving @regression', async ({ page }, info) => {
  for (const [slug, width, height] of [
    ['bear-borrows-the-moon', 390, 844],
    ['the-last-ferry', 1180, 820],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/#read/' + slug);
    await expect(reader(page)).toHaveAttribute('data-book', slug);
    await expectPrint(page, 'ready');
    const driver = await reader(page).getAttribute('data-graphics');
    expect(['accelerated', 'software']).toContain(driver);
    if (driver === 'software') await page.locator('.graphics-close').click();
    await page.evaluate(() => document.fonts.ready);
    const series = await page.evaluate(async () => {
      const host = document.querySelector<HTMLElement>('.scene-host')!;
      const surface = host.querySelector('canvas')!;
      async function run(button: string, phase: 'playing' | 'opening', id: string) {
        const times: number[] = [];
        const start = performance.now();
        document.querySelector<HTMLButtonElement>(button)!.click();
        while (performance.now() - start < 15000) {
          const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
          if (!surface.isConnected) throw Error('Canvas replaced during motion');
          if (host.dataset.scene !== id) continue;
          if (host.dataset.phase === phase) times.push(now);
          if (times.length && host.dataset.phase === 'ready') {
            times.push(now);
            const intervals = times.slice(1).map((t, i) => t - times[i]!).sort((a, b) => a - b);
            const ms = now - times[0]!;
            return {
              button, frames: intervals.length, ms, fps: 1000 * intervals.length / ms,
              p95: intervals[Math.floor(.95 * intervals.length)]!,
            };
          }
        }
        throw Error('Missing motion or stuck at ' + button + ' ' + JSON.stringify(host.dataset));
      }
      return [
        await run('.scene-partner', 'playing', 'page-1'),
        await run('.next-page', 'opening', 'page-2'),
        await run('.find-target', 'playing', 'page-2'),
      ];
    });
    const report = { slug, width, height, driver, series };
    console.log('Pop-up frames', JSON.stringify(report));
    await info.attach(slug + '-frames', { body: JSON.stringify(report), contentType: 'application/json' });
    const software = driver === 'software';
    for (const sample of series) {
      expect(sample.frames, sample.button).toBeGreaterThan(software ? 4 : 16);
      expect(sample.fps, sample.button).toBeGreaterThan(software ? 6 : 20);
      expect(sample.p95, sample.button).toBeLessThan(software ? 350 : 80);
    }
    await page.locator('.reader-back').click();
    await expect(page.locator('.books-grid')).toBeVisible();
  }
});
