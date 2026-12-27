import { describe, expect, it } from 'vitest';
import { BOOK_PAGE_WIDTH, evaluateCurvedPagePoint } from '../pageCurve.ts';

describe('evaluateCurvedPagePoint', () => {
  it('lies flat on the right side (+X) with +Y normal when progress = 0', () => {
    const spine = evaluateCurvedPagePoint(0, 0, 0);
    const outer = evaluateCurvedPagePoint(1, 0, 0);

    expect(spine.x).toBeCloseTo(0, 5);
    expect(spine.y).toBeCloseTo(0, 5);
    expect(outer.x).toBeCloseTo(BOOK_PAGE_WIDTH, 5);
    expect(outer.y).toBeCloseTo(0, 5);
    expect(outer.ny).toBeCloseTo(1, 4);
  });

  it('lies flat on the left side (-X) with -Y normal when progress = 1', () => {
    const outer = evaluateCurvedPagePoint(1, 0, 1);

    expect(outer.x).toBeCloseTo(-BOOK_PAGE_WIDTH, 5);
    expect(outer.y).toBeCloseTo(0, 4);
    expect(outer.ny).toBeCloseTo(-1, 4);
  });

  it('lifts into a curved 3D arc with positive Y height at mid-turn (progress = 0.5)', () => {
    const mid = evaluateCurvedPagePoint(0.5, 0, 0.5);
    const outer = evaluateCurvedPagePoint(1, 0, 0.5);

    expect(mid.y).toBeGreaterThan(1.0);
    expect(outer.y).toBeGreaterThan(2.0);
    // Outer edge trails behind the spine rotation (positive X lag)
    expect(outer.x).toBeGreaterThan(0);
  });
});

describe('Printed paper during a turn', () => {
  it('preserves lengths across the page at every sampled curl and corner', () => {
    let longest = 0,
      shortest = Infinity;
    const segments = 52;
    for (let j = 0; j <= 40; j++) {
      for (const v of [-0.5, 0, 0.5]) {
        let prior = evaluateCurvedPagePoint(0, v, j / 40);
        for (let i = 1; i <= segments; i++) {
          const pt = evaluateCurvedPagePoint(i / segments, v, j / 40);
          const ratio = (Math.hypot(pt.x - prior.x, pt.y - prior.y) * segments) / BOOK_PAGE_WIDTH;
          longest = Math.max(longest, ratio);
          shortest = Math.min(shortest, ratio);
          prior = pt;
        }
      }
    }
    // A straight segment is very slightly shorter than its arc.
    expect(shortest).toBeGreaterThan(0.99997);
    expect(longest).toBeLessThanOrEqual(1 + 1e-12);
  });
  it('uses a unit normal perpendicular to both the curl and the spine', () => {
    const eps = 1e-5;
    for (const progress of [0.01, 0.35, 0.5, 0.85, 0.99]) {
      for (const u of [0.09, 0.45, 0.91]) {
        for (const v of [-0.49, 0.02, 0.4]) {
          const pt = evaluateCurvedPagePoint(u, v, progress);
          expect(Math.hypot(pt.nx, pt.ny, pt.nz)).toBeCloseTo(1, 9);
          for (const [du, dv] of [
            [eps, 0],
            [0, eps],
          ] as const) {
            const a = evaluateCurvedPagePoint(u - du, v - dv, progress);
            const b = evaluateCurvedPagePoint(u + du, v + dv, progress);
            const dot = (b.x - a.x) * pt.nx + (b.y - a.y) * pt.ny + (b.z - a.z) * pt.nz;
            expect(dot / (2 * eps)).toBeCloseTo(0, 7);
          }
        }
      }
    }
  });
});
