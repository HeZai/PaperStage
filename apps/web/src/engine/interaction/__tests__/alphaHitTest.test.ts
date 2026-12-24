import { describe, expect, it } from 'vitest';
import { isWithinHitSlop2D, testAlphaHit } from '../alphaHitTest.ts';

function createSquareAlphaBuffer(
  width: number,
  height: number,
  opaqueBox: { x0: number; y0: number; x1: number; y1: number },
  stackedBottomHalf = false,
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  const effectiveH = stackedBottomHalf ? Math.floor(height / 2) : height;
  const yOffset = stackedBottomHalf ? effectiveH : 0;

  for (let y = opaqueBox.y0; y <= opaqueBox.y1; y++) {
    for (let x = opaqueBox.x0; x <= opaqueBox.x1; x++) {
      if (x < 0 || x >= width || y < 0 || y >= effectiveH) continue;
      const idx = ((y + yOffset) * width + x) * 4;
      if (stackedBottomHalf) {
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = 255;
      } else {
        data[idx + 3] = 255;
      }
    }
  }
  return data;
}

describe('Alpha Hit-Testing with Child-Friendly hitSlop', () => {
  it('registers exact opaque hits and rejects far transparent margins', () => {
    // 100x100 texture with opaque character in center [30..70, 30..70]
    const rgbaData = createSquareAlphaBuffer(100, 100, { x0: 30, y0: 30, x1: 70, y1: 70 });

    const centerHit = testAlphaHit({
      rgbaData,
      width: 100,
      height: 100,
      u: 0.5,
      v: 0.5,
      hitSlopPx: 12,
    });
    expect(centerHit.hit).toBe(true);
    expect(centerHit.exactHit).toBe(true);
    expect(centerHit.distancePx).toBe(0);

    // Corner at (5, 5) is ~35px away from [30..70] -> rejected
    const cornerMiss = testAlphaHit({
      rgbaData,
      width: 100,
      height: 100,
      u: 0.05,
      v: 0.95,
      hitSlopPx: 12,
    });
    expect(cornerMiss.hit).toBe(false);
    expect(cornerMiss.exactHit).toBe(false);
  });

  it('forgives near-miss child taps within hitSlopPx radius around character silhouette', () => {
    const rgbaData = createSquareAlphaBuffer(100, 100, { x0: 35, y0: 35, x1: 65, y1: 65 });

    // Tap at x=25, y=50 (10px outside left edge of opaque box)
    const strictMiss = testAlphaHit({
      rgbaData,
      width: 100,
      height: 100,
      u: 25 / 99,
      v: 1 - 50 / 99,
      hitSlopPx: 4,
    });
    expect(strictMiss.hit).toBe(false);

    const forgivingHit = testAlphaHit({
      rgbaData,
      width: 100,
      height: 100,
      u: 25 / 99,
      v: 1 - 50 / 99,
      hitSlopPx: 18,
    });
    expect(forgivingHit.hit).toBe(true);
    expect(forgivingHit.exactHit).toBe(false);
    expect(forgivingHit.distancePx).toBeLessThanOrEqual(18);
  });

  it('samples the bottom alpha mask half for top-bottom stacked RGB+Alpha character textures', () => {
    // 100x200 stacked texture: top 100 rows RGB, bottom 100 rows grayscale alpha mask
    const rgbaData = createSquareAlphaBuffer(
      100,
      200,
      { x0: 40, y0: 40, x1: 60, y1: 60 },
      true,
    );

    const hit = testAlphaHit({
      rgbaData,
      width: 100,
      height: 200,
      u: 0.5,
      v: 0.5,
      hitSlopPx: 10,
      stackedBottomHalf: true,
    });
    expect(hit.hit).toBe(true);
    expect(hit.exactHit).toBe(true);

    const miss = testAlphaHit({
      rgbaData,
      width: 100,
      height: 200,
      u: 0.05,
      v: 0.05,
      hitSlopPx: 10,
      stackedBottomHalf: true,
    });
    expect(miss.hit).toBe(false);

    expect(isWithinHitSlop2D(115, 100, 100, 100, 10, 18)).toBe(true);
    expect(isWithinHitSlop2D(140, 100, 100, 100, 10, 18)).toBe(false);
  });
});
