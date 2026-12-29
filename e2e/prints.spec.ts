import { test, expect, type Page } from '@playwright/test';
import { disallowedPrint, emulateGraphics } from './library.ts';

const story = '/#read/bear-borrows-the-moon';
const field = '.find-field';
const subject = '.find-target';
const scene = '.scene-host';
const canvas = scene + ' canvas';
const reader = (page: Page) => page.locator('.reader');

test.use({ serviceWorkers: 'block', viewport: { width: 1180, height: 820 } });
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

for (const failure of ['unavailable', 'chunk', 'shader']) {
  test('the picture stays interactive after ' + failure + ' failure @regression', async ({ page }) => {
    if (failure === 'unavailable') await emulateGraphics(page, 'static');
    if (failure === 'chunk') await page.route('**/assets/theatre-*.js', (route) => route.abort());
    if (failure === 'shader') {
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
});
