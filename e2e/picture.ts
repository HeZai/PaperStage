import { expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

/** Downsample with a box filter. The baselines stay small and insensitive to
  subpixel variation without masking any of the book, text or controls. */
export async function picture(page: Page, slug: string, key: string) {
  const screen = PNG.sync.read(await page.screenshot({ animations: 'disabled' }));
  comparePicture(screen, slug, key);
}

export function comparePicture(screen: PNG, slug: string, key: string) {
  const out = new PNG({ width: Math.floor(screen.width / 3), height: Math.floor(screen.height / 3) });
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const pos = (y * out.width + x) * 4;
      const src = (3 * y * screen.width + 3 * x) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let j = 0; j < 3; j++)
          for (let i = 0; i < 3; i++) sum += screen.data[src + 4 * (i + j * screen.width) + c]!;
        // Quantize weak grain below the comparison tolerance.
        out.data[pos + c] = Math.min(255, Math.round(sum / 36) * 4);
      }
      out.data[pos + 3] = 255;
    }
  expect
    .soft(PNG.sync.write(out))
    .toMatchSnapshot([slug, key + '.png'], { threshold: 0.15, maxDiffPixelRatio: 0.006 });
}
