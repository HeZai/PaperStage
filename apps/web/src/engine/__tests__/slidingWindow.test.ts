import { describe, expect, it, vi } from 'vitest';
import { getActiveSpreadWindow, SlidingWindowManager } from '../slidingWindow.ts';

describe('getActiveSpreadWindow', () => {
  it('returns empty array when totalSpreads is 0', () => {
    expect(getActiveSpreadWindow(0, 0)).toEqual([]);
    expect(getActiveSpreadWindow(-1, 0)).toEqual([]);
  });

  it('preloads spread 0 on cover (-1)', () => {
    expect(getActiveSpreadWindow(-1, 5)).toEqual([0]);
    expect(getActiveSpreadWindow(-1, 1)).toEqual([0]);
  });

  it('clamps correctly at first, middle, and last spreads', () => {
    expect(getActiveSpreadWindow(0, 5)).toEqual([0, 1]);
    expect(getActiveSpreadWindow(1, 5)).toEqual([0, 1, 2]);
    expect(getActiveSpreadWindow(2, 5)).toEqual([1, 2, 3]);
    expect(getActiveSpreadWindow(3, 5)).toEqual([2, 3, 4]);
    expect(getActiveSpreadWindow(4, 5)).toEqual([3, 4]);
  });

  it('handles single-spread and two-spread books', () => {
    expect(getActiveSpreadWindow(0, 1)).toEqual([0]);
    expect(getActiveSpreadWindow(0, 2)).toEqual([0, 1]);
    expect(getActiveSpreadWindow(1, 2)).toEqual([0, 1]);
  });
});

describe('SlidingWindowManager', () => {
  it('keeps at most 3 spreads active and explicitly disposes GPU resources on eviction', () => {
    const manager = new SlidingWindowManager(5, 0);
    expect(manager.getActiveWindow()).toEqual([0, 1]);

    const geo0 = { dispose: vi.fn() };
    const mat0 = { dispose: vi.fn() };
    const tex0 = { dispose: vi.fn() };
    const cb0 = vi.fn();

    manager.registerGeometry(0, geo0);
    manager.registerMaterial(0, mat0);
    manager.registerTexture(0, tex0);
    manager.registerDisposeCallback(0, cb0);

    const geo1 = { dispose: vi.fn() };
    manager.registerGeometry(1, geo1);

    // Move to spread 1 -> window becomes [0, 1, 2], nothing evicted
    const evictionsAt1 = manager.setCurrentSpread(1);
    expect(evictionsAt1).toHaveLength(0);
    expect(manager.getActiveWindow()).toEqual([0, 1, 2]);
    expect(geo0.dispose).not.toHaveBeenCalled();

    // Move to spread 2 -> window becomes [1, 2, 3], spread 0 is evicted!
    const onEvictSpy = vi.fn();
    manager.onEvict(onEvictSpy);

    const evictionsAt2 = manager.setCurrentSpread(2);
    expect(manager.getActiveWindow()).toEqual([1, 2, 3]);
    expect(evictionsAt2).toHaveLength(1);
    expect(evictionsAt2[0]).toEqual({
      spreadIndex: 0,
      disposedGeometries: 1,
      disposedMaterials: 1,
      disposedTextures: 1,
      invokedCallbacks: 1,
    });

    expect(geo0.dispose).toHaveBeenCalledTimes(1);
    expect(mat0.dispose).toHaveBeenCalledTimes(1);
    expect(tex0.dispose).toHaveBeenCalledTimes(1);
    expect(cb0).toHaveBeenCalledTimes(1);
    expect(onEvictSpy).toHaveBeenCalledTimes(1);
    expect(manager.getTrackedResourceCount(0)).toBe(0);

    // Spread 1 is still inside [1, 2, 3]
    expect(geo1.dispose).not.toHaveBeenCalled();

    // Jump to last spread (4) -> window becomes [3, 4], spread 1 is evicted
    const evictionsAt4 = manager.setCurrentSpread(4);
    expect(manager.getActiveWindow()).toEqual([3, 4]);
    expect(evictionsAt4.some((e) => e.spreadIndex === 1)).toBe(true);
    expect(geo1.dispose).toHaveBeenCalledTimes(1);
  });

  it('evicts far spreads when navigating back to cover (-1)', () => {
    const manager = new SlidingWindowManager(5, 2);
    const geo2 = { dispose: vi.fn() };
    const geo3 = { dispose: vi.fn() };
    manager.registerGeometry(2, geo2);
    manager.registerGeometry(3, geo3);

    const evictions = manager.setCurrentSpread(-1);
    expect(manager.getActiveWindow()).toEqual([0]);
    expect(evictions.map((e) => e.spreadIndex).sort()).toEqual([1, 2, 3]);
    expect(geo2.dispose).toHaveBeenCalledTimes(1);
    expect(geo3.dispose).toHaveBeenCalledTimes(1);
  });

  it('disposes all tracked resources on disposeAll()', () => {
    const manager = new SlidingWindowManager(5, 2);
    const geo1 = { dispose: vi.fn() };
    const mat2 = { dispose: vi.fn() };
    manager.registerGeometry(1, geo1);
    manager.registerMaterial(2, mat2);

    manager.disposeAll();
    expect(geo1.dispose).toHaveBeenCalledTimes(1);
    expect(mat2.dispose).toHaveBeenCalledTimes(1);
    expect(manager.getActiveWindow()).toEqual([]);
  });
});
