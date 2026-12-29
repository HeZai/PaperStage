import { expect, type Page } from '@playwright/test';
import { picture } from './picture.ts';
import type { SpreadSpec } from '@paperstage/schema';
import {
  bundled,
  current,
  disallowedPrint,
  doTask,
  enter,
  library,
  load,
  next,
  part,
  prev,
  stage,
  stageBooks,
  test,
  type Book,
} from './library.ts';

test.use({ reducedMotion: 'reduce' });

async function validateScene(page: Page, s: SpreadSpec) {
  await current(page, s.id);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(s.title.replace(/^\d+\.\s*/, ''));
  expect(await page.locator('[data-word]').allTextContents()).toEqual(
    s.sentences.flatMap((x) => x.words.map((w) => w.word)),
  );
  const lang = await page
    .locator('main')
    .evaluate((m) =>
      [
        m.textContent,
        ...Array.from(m.querySelectorAll('[aria-label],[title]')).map(
          (el) => el.getAttribute('aria-label') ?? el.getAttribute('title'),
        ),
      ].join(' '),
    );
  expect(lang).not.toMatch(disallowedPrint);
  const pieces = await stage(page)
    .locator('[data-piece]')
    .evaluateAll((all) =>
      all.map((p) => ({
        id: p.getAttribute('data-piece'),
        name: p.getAttribute('aria-label'),
        hotspot: p.getAttribute('data-hotspot'),
      })),
    );
  for (const { id } of [...s.characters, ...s.mechanisms]) expect(pieces.map((p) => p.id)).toContain(id);
  for (const { id } of s.hotspots) expect(pieces.map((p) => p.hotspot)).toContain(id);
  expect(pieces.every((p) => !!p.name)).toBe(true);
  expect(await stage(page).locator('[data-piece]:visible').count()).toBeGreaterThan(0);
  expect(Number(await stage(page).getAttribute('data-resident'))).toBeLessThanOrEqual(3);
}

async function walk(page: Page, book: Book) {
  const { manifest, slug } = book;
  expect(JSON.stringify(manifest)).not.toMatch(disallowedPrint);
  await load(page, book, 'software');
  await picture(page, slug, 'cover');
  await enter(page, book);
  let stars = 0;
  for (const [i, s] of manifest.spreads.entries()) {
    await test.step(s.title, async () => {
      await validateScene(page, s);
      await expect(
        page.getByRole('navigation', { name: 'Book spreads' }).getByRole('button').nth(i),
      ).toHaveAttribute('aria-current', 'page');
      if (i === 0) await expect(prev(page)).toBeDisabled();
      await page.mouse.move(4, 4);
      await picture(page, slug, `page-${i + 1}`);
      if (s.interactiveTask?.kind === 'find-word') {
        await page.locator('[data-word]:not([data-match])').first().click();
        await expect(page.getByTestId('task-complete-badge')).toHaveCount(0);
        await expect(page.locator('[data-hint]').first()).toBeVisible();
      }
      await doTask(page, s);
      if (s.interactiveTask) {
        stars++;
        await expect(page.locator('.stars')).toHaveText(String(stars));
      }
      await page.mouse.move(4, 4);
      await picture(page, slug, `page-${i + 1}-solved`);
      if (i < manifest.spreads.length - 1) await next(page).click();
    });
  }
  if (manifest.spreads.length > 1) {
    await prev(page).click();
    const penultimate = manifest.spreads.at(-2)!;
    await current(page, penultimate.id);
    if (penultimate.interactiveTask) await expect(page.getByTestId('task-complete-badge')).toBeVisible();
    await next(page).click();
    await current(page, manifest.spreads.at(-1)!.id);
  }
  await page.getByRole('button', { name: 'Finish book' }).click();
  await current(page, 'cover');
  await enter(page, book);
  await expect(page.locator('.stars')).toHaveCount(0);
}

for (const book of library) {
  test(`@regression every spread and task — ${book.slug}`, async ({ page }) => walk(page, book));
}

test('@regression dry-run woodland book and shelf state', async ({ page }) => {
  // A pure test fixture. Never writes to the public catalog or invokes a provider.
  const { runBookPipeline } = await import('@paperstage/pipeline');
  const { manifest } = await runBookPipeline({
    offline: true,
    dryRun: true,
    env: {},
    theme: "Lumi's Little Treasures",
    slug: 'lumi',
    spreadCount: 9,
    englishLevel: 'ort-stage-1-plus',
  });
  const book = { manifest, slug: 'lumi', alias: true };
  await walk(page, book);
  await page.getByRole('button', { name: 'Book Cover' }).click();
  await current(page, 'cover');
  await page.getByRole('button', { name: 'Bookshelf' }).click();
  await page.locator(`[data-book="${library[0]!.slug}"]`).click();
  await enter(page);
  await expect(part(page, 's1-flap-window')).toHaveAttribute('data-value', '0');
  await expect(page.locator('.stars')).toHaveCount(0);
  await expect(page.locator('[data-piece*="lumi"]')).toHaveCount(0);
});

test('@regression abridged editions retain all six playable chapters, task links and the final wheel', async ({
  page,
}) => {
  const { runBookPipeline } = await import('@paperstage/pipeline');
  const { manifest } = await runBookPipeline({
    offline: true,
    dryRun: true,
    env: {},
    theme: "Pip's Honey Picnic",
    slug: 'short-pip',
    spreadCount: 6,
    englishLevel: 'ort-stage-1-plus',
  });
  const book = { manifest, slug: manifest.id, alias: true };
  await load(page, book);
  await enter(page, book);
  for (const spread of manifest.spreads) {
    await validateScene(page, spread);
    await doTask(page, spread);
    await expect(page.locator('.stars')).toHaveText(String(spread.index + 1));
    if (spread.index === manifest.spreads.length - 1)
      await expect(stage(page).locator('[data-kind="wheel"]')).toHaveAttribute('data-value', '1');
    await next(page).click();
  }
  await current(page, 'cover');
});

test('@regression launch the pop-up from the 50-book shelf and return without mixing catalogs', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.startsWith('/stage/')) requests.push(req.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.volume')).toHaveCount(50);
  const link = page.getByRole('link', { name: /Pip.s Honey Picnic/ });
  await expect(link).toBeVisible();
  expect(await link.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  // 校验主书架 3D 机关书入口区已列出全部新增纯英文 3D 机关书直达链接且未提前拉取 /stage/ 资源
  for (const entry of stageBooks) {
    const bookLink = page.locator(`a[href="/stage/?book=${entry.slug}"]`);
    await expect(bookLink).toHaveCount(1);
    await expect(bookLink).toBeVisible();
  }
  expect(requests).toEqual([]);
  await link.click();
  await current(page, 'cover');
  await page.getByRole('button', { name: 'Bookshelf' }).click();
  const shelf = page.getByTestId('bookshelf-selector');
  await expect(shelf).toBeVisible();
  // 校验 /stage/ 书架精确列出 Pip + 全部新增 3D 机关书，且书架弹窗纯英文无中文/拼音
  await expect(shelf.locator('[data-book]')).toHaveCount(1 + stageBooks.length);
  await expect(shelf.locator(`[data-book="${bundled.slug}"]`)).toBeVisible();
  for (const entry of stageBooks) {
    await expect(shelf.locator(`[data-book="${entry.slug}"]`)).toBeVisible();
  }
  expect(await shelf.textContent()).not.toMatch(disallowedPrint);
  await page.getByRole('link', { name: 'Back to Little Fox Library' }).click();
  await expect(page.locator('.volume')).toHaveCount(50);
});
