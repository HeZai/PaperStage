import { expect, type Locator, type Page } from '@playwright/test';
import {
  bundled,
  current,
  doTask,
  enter,
  load,
  mode,
  next,
  part,
  position,
  prev,
  stage,
  test,
  touch,
} from './library.ts';

const spreads = bundled.manifest.spreads;
async function jump(page: Page, index: number) {
  await page.getByRole('navigation', { name: 'Book spreads' }).getByRole('button').nth(index).click();
  await current(page, spreads[index]!.id);
}

function value(item: Locator) {
  return item.getAttribute('data-value').then(Number);
}
function settled(page: Page) {
  return page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

test.describe('Direct manipulation', () => {
  test.use({ reducedMotion: 'reduce' });
  test('@regression every physical mechanism cycles, including the full detent dial', async ({ page }) => {
    await load(page);
    await enter(page);
    await mode(page, 'point-and-read');
    for (const [i, spread] of spreads.entries()) {
      await current(page, spread.id);
      for (const m of spread.mechanisms) {
        await test.step(m.label, async () => {
          const item = part(page, m.id);
          const detents =
            m.type === 'wheel' && spread.interactiveTask?.kind !== 'spin-wheel' ? m.segments : 2;
          await expect(item).toHaveAttribute('data-value', '0');
          for (let step = 1; step <= detents; step++) {
            await touch(page, item);
            const target = step === detents ? 0 : detents === 2 ? 1 : step / detents;
            await expect.poll(() => value(item), { message: m.id }).toBeCloseTo(target, 4);
            await settled(page);
            if (m.id === 's1-flap-window') expect(await part(page, 'hs-s1-sun').isVisible()).toBe(step === 1);
            if (m.id === 's6-flap-yellow-flower')
              expect(await part(page, 'char-buzzy-s6').isVisible()).toBe(step === 1);
            if (m.id === 's6-flap-pink-flower')
              expect(await part(page, 'ladybug').isVisible()).toBe(step === 1);
          }
        });
      }
      if (i < spreads.length - 1) await next(page).click();
    }
    await jump(page, 0);
    await expect(part(page, 'hs-s1-sun')).toBeHidden();
  });

  test('@regression dial follows the pointer through zero and snaps to the nearest stop', async ({
    page,
  }) => {
    await load(page);
    await enter(page);
    await jump(page, 2);
    const wheel = part(page, 's3-wheel-expression');
    const center = await position(wheel);
    const arc = async (delta: number) => {
      const at = (t: number) => page.mouse.move(center.x + 45 * Math.cos(t), center.y + 45 * Math.sin(t));
      await at(-Math.PI / 2);
      await page.mouse.down();
      for (let i = 1; i <= 9; i++) await at(-Math.PI / 2 + (delta * i) / 9);
      await page.mouse.up();
    };
    await arc(-Math.PI / 3);
    await expect.poll(() => value(wheel)).toBeCloseTo(5 / 6, 4);
    await arc(Math.PI / 3);
    await expect.poll(() => value(wheel)).toBe(0);
    await arc(Math.PI * 0.65);
    await expect.poll(() => value(wheel)).toBeCloseTo(1 / 3, 4);
  });

  test('@regression keyboard, hidden contents, hints, focus, progress and reopening', async ({ page }) => {
    await load(page);
    await page.keyboard.press('ArrowRight');
    await current(page, spreads[0]!.id);
    await expect(prev(page)).toBeDisabled();
    await expect(part(page, 'hs-s1-sun')).toBeHidden();
    const bed = part(page, 's1-vfold-bed');
    await bed.focus();
    await page.keyboard.press('Enter');
    await expect(bed).toHaveAttribute('data-value', '1');
    await expect(page.getByTestId('interactive-task-banner')).toHaveText(
      spreads[0]!.interactiveTask!.hintText!,
    );
    const flap = part(page, 's1-flap-window');
    await expect(flap).toHaveClass(/hinted/);
    await flap.focus();
    await page.keyboard.press('Space');
    await expect(part(page, 'hs-s1-sun')).toBeVisible();
    await expect(page.locator('.stars')).toHaveText('1');
    await page.keyboard.press('ArrowRight');
    await current(page, spreads[1]!.id);
    await page.getByRole('button', { name: 'Book Cover' }).click();
    await current(page, 'cover');
    await page.getByTestId('open-book-button').click();
    await current(page, spreads[1]!.id);
    await page.keyboard.press('ArrowLeft');
    await current(page, spreads[0]!.id);
    await expect(flap).toHaveAttribute('data-value', '1');
    await expect(page.locator('.stars')).toHaveText('1');
    await page.getByRole('button', { name: 'Reading modes' }).click();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('mode-auto-read')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('mode-interactive-task')).toBeFocused();
    await current(page, spreads[0]!.id);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Reading modes' })).toBeFocused();
    await mode(page, 'point-and-read');
    await touch(page, part(page, 'char-pip-s1'));
    await expect(page.getByTestId('floating-vocab-pill')).toContainText('Pip');
  });
});

test('@regression a second tap reverses the moving shutters without skipping pages', async ({ page }) => {
  await load(page);
  await enter(page);
  const flap = part(page, 's1-flap-window');
  const start = await position(flap);
  await touch(page, flap);
  await expect.poll(async () => (await position(flap)).x).toBeGreaterThan(start.x + 17);
  await touch(page, flap);
  await expect(flap).toHaveAttribute('data-value', '0');
  await expect(part(page, 'hs-s1-sun')).toBeHidden();
  await next(page).click();
  await expect(stage(page)).toHaveAttribute('data-scene', 'turning');
  await expect(next(page)).toBeDisabled();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await current(page, spreads[1]!.id);
  await expect(stage(page).locator('.marked')).toHaveCount(1);
});

interface Point {
  x: number;
  y: number;
}
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchCancel' | 'touchEnd', p?: Point) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: p ? [{ ...p, id: 3, radiusX: 3, radiusY: 3, force: 0.6 }] : [],
    });
  return {
    down: (p: Point) => send('touchStart', p),
    move: (p: Point) => send('touchMove', p),
    up: () => send('touchEnd'),
    cancel: () => send('touchCancel'),
  };
}

test.describe('Touchscreens', () => {
  test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });
  test('@regression drawer, cancel, forward/back swipe, pull tabs, half-turn sunset', async ({ page }) => {
    await load(page);
    await enter(page);
    const hand = await finger(page);
    const flap = part(page, 's1-flap-window');
    const window = await position(flap);
    await hand.down(window);
    await hand.move({ ...window, x: window.x + 29 });
    await expect.poll(() => value(flap)).toBeGreaterThan(0.3);
    await hand.cancel();
    await expect(flap).toHaveAttribute('data-value', '0');
    await expect(page.locator('.stars')).toHaveCount(0);
    await hand.down(window);
    await hand.move({ ...window, x: window.x + 53 });
    await hand.up();
    await expect(page.locator('.stars')).toHaveText('1');
    await hand.down({ x: 347, y: 567 });
    await hand.move({ x: 237, y: 568 });
    await expect(stage(page)).toHaveAttribute('data-scene', 'turning');
    await hand.cancel();
    await current(page, spreads[0]!.id);
    await hand.down({ x: 347, y: 567 });
    await hand.move({ x: 207, y: 567 });
    await hand.up();
    await current(page, spreads[1]!.id);
    await hand.down({ x: 50, y: 567 });
    await hand.move({ x: 196, y: 567 });
    await hand.up();
    await current(page, spreads[0]!.id);
    await jump(page, 3);
    const horizontal = part(page, 's4-pull-garden');
    const rail = await position(horizontal);
    await hand.down(rail);
    await hand.move({ ...rail, x: rail.x + 21 });
    await expect.poll(() => value(horizontal)).toBeGreaterThan(0.2);
    expect(await value(horizontal)).toBeLessThan(0.61);
    await hand.move({ ...rail, x: rail.x + 53 });
    await hand.up();
    await expect(horizontal).toHaveAttribute('data-value', '1');
    await expect(page.locator('.stars')).toHaveText('2');
    await jump(page, 6);
    const vertical = part(page, 's7-pull-climb');
    const perch = await position(vertical);
    await hand.down(perch);
    await hand.move({ ...perch, y: perch.y - 55 });
    await hand.up();
    await expect(vertical).toHaveAttribute('data-value', '1');
    await doTask(page, spreads[6]!);
    await expect(vertical).toHaveAttribute('data-value', '1');
    await jump(page, 8);
    const wheel = part(page, 's9-wheel-sunset');
    const sun = await position(wheel);
    await hand.down(sun);
    for (let i = 1; i <= 12; i++) {
      const a = (i * Math.PI) / 12;
      await hand.move({ x: sun.x + 28 * Math.sin(a), y: sun.y + 28 * (1 - Math.cos(a)) });
    }
    await hand.up();
    await expect(wheel).toHaveAttribute('data-value', '1');
    await expect(page.locator('.stars')).toHaveText('4');
  });
});

test('@regression reading modes restore played scenes and leave new tasks ready to try', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await load(page);
  await enter(page);
  await doTask(page, spreads[0]!);
  await mode(page, 'point-and-read');
  const bed = part(page, 's1-vfold-bed');
  await touch(page, bed);
  await expect(bed).toHaveAttribute('data-value', '1');
  await mode(page, 'auto-read');
  await expect(bed).toHaveAttribute('data-value', '0');
  await mode(page, 'point-and-read');
  await expect(bed).toHaveAttribute('data-value', '1');
  await jump(page, 3);
  const pull = part(page, 's4-pull-garden');
  await touch(page, pull);
  await expect(pull).toHaveAttribute('data-value', '1');
  await mode(page, 'interactive-task');
  await expect(pull).toHaveAttribute('data-value', '0');
  await doTask(page, spreads[3]!);
  await expect(page.locator('.stars')).toHaveText('2');
  await jump(page, 0);
  await expect(bed).toHaveAttribute('data-value', '1');
  await expect(part(page, 's1-flap-window')).toHaveAttribute('data-value', '1');
  await expect(page.getByTestId('task-complete-badge')).toBeVisible();
});
