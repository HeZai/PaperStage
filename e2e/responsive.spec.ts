import { expect, type Page } from '@playwright/test';
import { bundled, current, doTask, enter, load, next, stage, test } from './library.ts';

test.use({ reducedMotion: 'reduce', hasTouch: true });

async function checkTargets(page: Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  const covered = await page.evaluate(() => {
    const errors: string[] = [];
    const name = (el: Element | null | undefined) =>
      el?.getAttribute('data-piece') ?? el?.getAttribute('aria-label') ?? el?.textContent;
    for (const el of document.querySelectorAll<HTMLButtonElement>('button:enabled')) {
      const r = el.getBoundingClientRect();
      if (el.hidden || !r.width || !r.height) continue;
      if (
        ((innerWidth >= 960 && innerHeight >= 680) || el.hasAttribute('data-piece')) &&
        (r.width < 43.98 || r.height < 43.98)
      )
        errors.push(name(el) + ' has a small tap area');
      if (r.x < -0.5 || r.y < -0.5 || r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5)
        errors.push(name(el) + ' outside viewport');
      const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button');
      if (el !== target) errors.push(name(el) + ' overlapped by ' + name(target));
    }
    for (const text of document.querySelectorAll<HTMLElement>('h1,.line,.prompt')) {
      const r = text.getBoundingClientRect();
      if (
        text.scrollWidth > text.clientWidth + 1 ||
        r.left < 0 ||
        r.right > innerWidth ||
        r.bottom > innerHeight ||
        r.top < 0
      )
        errors.push(name(text) + ' clipped');
    }
    return errors;
  });
  expect.soft(covered).toEqual([]);
}

for (const [width, height] of [
  [320, 568],
  [640, 480],
  [844, 390],
  [1024, 768],
  [1180, 820],
] as const) {
  test(`@regression accessible tap centres before and after every task at ${width}×${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await load(page);
    await checkTargets(page);
    await enter(page);
    for (const spread of bundled.manifest.spreads) {
      await test.step(spread.title, async () => {
        await current(page, spread.id);
        await checkTargets(page);
        await doTask(page, spread);
        await checkTargets(page);
        await next(page).click();
      });
    }
    await current(page, 'cover');
  });
}

test('@regression rotation reframes the same book and keeps all active targets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  await enter(page);
  await doTask(page, bundled.manifest.spreads[0]!);
  const count = await stage(page).locator('button:visible').count();
  for (const [width, height] of [
    [844, 390],
    [768, 1024],
    [1366, 768],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await current(page, bundled.manifest.spreads[0]!.id);
    await checkTargets(page);
    expect(await stage(page).locator('button:visible').count()).toBe(count);
    await expect(page.locator('.stars')).toHaveText('1');
  }
});
