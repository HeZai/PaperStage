import { expect, type Page } from '@playwright/test';
import { bundled, current, enter, load, mode, part, position, stage, test } from './library.ts';
import { picture } from './picture.ts';

// Freeze incidental motion. Every pose below is driven by a real, held pointer.
test.use({ reducedMotion: 'reduce' });

async function frame(page: Page, name: string) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await picture(page, 'motion', name);
}

async function go(page: Page, index: number) {
  await page.getByRole('navigation', { name: 'Book spreads' }).getByRole('button').nth(index).click();
  await current(page, bundled.manifest.spreads[index]!.id);
}

test('@regression held folds, both faces of the arched sheet and a reverse turn', async ({ page }) => {
  await load(page, bundled, 'software');
  await enter(page);
  await go(page, 4);
  await expect(stage(page)).toHaveAttribute('data-resident', '3');
  for (const forward of [true, false]) {
    const x = forward ? 1050 : 30,
      y = 542;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (const [label, distance] of [
      ['fold', 0.106],
      ['tuck', 0.161],
      ['recto', 0.416],
      ['edge', 0.51],
      ['verso', 0.585],
      ['unfold', 0.842],
      ['rise', 0.89],
    ] as const) {
      await page.mouse.move(x + (forward ? -1 : 1) * 1080 * 0.47 * distance, y, { steps: 2 });
      await expect(stage(page)).toHaveAttribute('data-scene', 'turning');
      await expect(stage(page).getByRole('button')).toHaveCount(0);
      await frame(page, (forward ? 'forward-' : 'reverse-') + label);
    }
    await page.mouse.up();
    await current(page, bundled.manifest.spreads[forward ? 5 : 4]!.id);
  }
});

test('@regression mid-travel poses hold together during direct manipulation', async ({ page }) => {
  await load(page, bundled, 'software');
  await enter(page);
  await mode(page, 'point-and-read');
  const motions = [
    [0, 's1-flap-window', 35, 0, 'shutters'],
    [1, 's2-flap-fridge', 51, 0, 'fridge'],
    [2, 's3-vfold-pantry', 0, -43, 'pantry'],
    [3, 's4-pull-garden', 46, 0, 'garden'],
    [4, 's5-accordion-bridge', 0, -44, 'bridge'],
    [5, 's6-flap-pink-flower', 58, 0, 'flower'],
    [6, 's7-pull-climb', 0, -53, 'climb'],
    [7, 's8-box-table', 0, -45, 'table'],
  ] as const;
  for (const [i, id, dx, dy, label] of motions) {
    if (i > 0) await go(page, i);
    const piece = part(page, id);
    const p = await position(piece);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 4 });
    await expect.poll(async () => Number(await piece.getAttribute('data-value'))).toBeGreaterThan(0.24);
    expect(Number(await piece.getAttribute('data-value'))).toBeLessThan(0.85);
    await frame(page, label);
    await page.mouse.up();
  }
  await go(page, 8);
  const knob = part(page, 's9-wheel-sunset');
  const p = await position(knob);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 61, p.y + 47, { steps: 6 });
  await expect.poll(async () => Number(await knob.getAttribute('data-value'))).toBeGreaterThan(0.25);
  await frame(page, 'dusk');
  await page.mouse.up();
});

// Exercise shadow maps, the two illuminated page faces and the narrow rim on
// the full-quality WebGL path.
test('@regression WebGL held paper faces, shadows, and reversal at the spine', async ({ page }) => {
  const width = 900;
  await page.setViewportSize({ width, height: 620 });
  await load(page, bundled, 'accelerated');
  await enter(page);
  await go(page, 4);
  await expect(stage(page)).toHaveAttribute('data-resident', '3');
  const x = width - 35,
    y = 461;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const [name, fraction] of [
    ['fold', 0.1],
    ['front', 0.416],
    ['spine', 0.524],
    ['back', 0.6],
    ['rise', 0.875],
    ['reversed', 0.416],
  ] as const) {
    await page.mouse.move(x - fraction * width * 0.47, y, { steps: 2 });
    await expect(stage(page)).toHaveAttribute('data-scene', 'turning');
    await expect(stage(page)).toHaveAttribute('data-renderer', 'webgl');
    // Returning through the first angle should produce the very same picture.
    await frame(page, 'webgl-' + (name === 'reversed' ? 'front' : name));
  }
  await page.mouse.move(x - 5, y);
  await page.mouse.up();
  await current(page, bundled.manifest.spreads[4]!.id);
  await expect(part(page, 'hs-s5-stone')).toBeVisible();
});
