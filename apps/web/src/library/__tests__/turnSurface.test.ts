import { describe, expect, it } from 'vitest';
import { projectStrip } from '../turnSurface.ts';

describe('curved paper during reading', () => {
  it('fits both asymmetric boards at rest', () => {
    for (const [l, r] of [[488, 525], [579, 556]] as const) {
      expect(projectStrip(0, 0, l, r).x).toBe(l);
      expect(projectStrip(1, 0, l, r).x).toBeCloseTo(l + r);
      expect(projectStrip(1, 1, l, r).x).toBeCloseTo(0);
      expect(projectStrip(.25, 0, l, r).x).toBeCloseTo(l + r / 4);
      expect(projectStrip(.75, 1, l, r).x).toBeCloseTo(l / 4);
    }
  });
  it('lifts the tip, keeps the spine fixed and stays on the canvas throughout', () => {
    const positions = Array.from({ length: 101 }, (_, i) => i / 100);
    const all = positions.flatMap((t) => positions.map((u) => projectStrip(u, t, 573, 529)));
    expect(all.every(({ x, scale, light }) => x >= 0 && x <= 1102 && scale >= 1 &&
      scale <= 1.24 && Math.abs(light) <= 1)).toBe(true);
    expect(positions.every((p) => projectStrip(0, p, 573, 529).x === 573)).toBe(true);
    expect(projectStrip(1, .5, 573, 529).scale).toBeGreaterThan(1.1);
    expect(projectStrip(1, .5, 573, 529).x).toBeGreaterThan(573);
  });
});
