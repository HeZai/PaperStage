import { describe, expect, it } from 'vitest';
import {
  BOOK_PAGE_WIDTH,
  computeMechanismUnfold,
  computeSpreadOpenProgress,
  evaluateCurvedPagePoint,
} from '../pageCurve.ts';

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

describe('computeSpreadOpenProgress & computeMechanismUnfold', () => {
  it('folds outgoing spread flat and unfolds incoming spread smoothly during forward turn', () => {
    expect(computeSpreadOpenProgress('outgoing', 0, 'forward')).toBeCloseTo(1, 5);
    expect(computeSpreadOpenProgress('outgoing', 0.5, 'forward')).toBeCloseTo(0, 5);
    expect(computeSpreadOpenProgress('incoming', 0, 'forward')).toBeCloseTo(0, 5);
    expect(computeSpreadOpenProgress('incoming', 1, 'forward')).toBeCloseTo(1, 5);
  });

  it('reverses fold/unfold symmetrically during backward turn (p: 1 -> 0)', () => {
    expect(computeSpreadOpenProgress('outgoing', 1, 'backward')).toBeCloseTo(1, 5);
    expect(computeSpreadOpenProgress('outgoing', 0.4, 'backward')).toBeCloseTo(0, 5);
    expect(computeSpreadOpenProgress('incoming', 1, 'backward')).toBeCloseTo(0, 5);
    expect(computeSpreadOpenProgress('incoming', 0, 'backward')).toBeCloseTo(1, 5);
  });

  it('respects mechanism unfoldStart and unfoldEnd bounds', () => {
    expect(computeMechanismUnfold(0.2, 0.2, 0.8)).toBeCloseTo(0, 5);
    expect(computeMechanismUnfold(0.5, 0.2, 0.8)).toBeCloseTo(0.5, 5);
    expect(computeMechanismUnfold(0.8, 0.2, 0.8)).toBeCloseTo(1, 5);
  });
});
