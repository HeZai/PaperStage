export interface DisposableResource {
  dispose: () => void;
}

export interface SpreadResourceBucket {
  geometries: Set<DisposableResource>;
  materials: Set<DisposableResource>;
  textures: Set<DisposableResource>;
  callbacks: Set<() => void>;
}

export interface EvictionEvent {
  spreadIndex: number;
  disposedGeometries: number;
  disposedMaterials: number;
  disposedTextures: number;
  invokedCallbacks: number;
}

/**
 * Computes the deterministic 3-spread sliding window: [current - 1, current, current + 1]
 * clamped to [0, totalSpreads - 1].
 *
 * When currentIndex is -1 (closed cover state), preloads spread 0 so opening
 * the book is instantaneous while keeping GPU memory minimal.
 */
export function getActiveSpreadWindow(
  currentIndex: number,
  totalSpreads: number,
): number[] {
  if (totalSpreads <= 0) {
    return [];
  }

  if (currentIndex < 0) {
    return [0];
  }

  const clampedCurrent = Math.min(currentIndex, totalSpreads - 1);
  const start = Math.max(0, clampedCurrent - 1);
  const end = Math.min(totalSpreads - 1, clampedCurrent + 1);

  const windowIndices: number[] = [];
  for (let i = start; i <= end; i += 1) {
    windowIndices.push(i);
  }
  return windowIndices;
}

/**
 * Deterministic 3-spread sliding window GPU memory manager.
 *
 * Only spreads inside [current - 1, current, current + 1] keep their Three.js
 * geometries, materials, and textures alive. When a spread leaves the window,
 * dispose() is explicitly invoked on all registered resources.
 */
export class SlidingWindowManager {
  private totalSpreads: number;
  private currentSpreadIndex: number;
  private activeWindow: Set<number>;
  private buckets = new Map<number, SpreadResourceBucket>();
  private evictionListeners = new Set<(event: EvictionEvent) => void>();

  constructor(totalSpreads: number, initialSpreadIndex = -1) {
    this.totalSpreads = Math.max(0, totalSpreads);
    this.currentSpreadIndex = initialSpreadIndex;
    this.activeWindow = new Set(getActiveSpreadWindow(initialSpreadIndex, this.totalSpreads));
  }

  getTotalSpreads(): number {
    return this.totalSpreads;
  }

  getCurrentSpreadIndex(): number {
    return this.currentSpreadIndex;
  }

  getActiveWindow(): number[] {
    return Array.from(this.activeWindow).sort((a, b) => a - b);
  }

  isSpreadInWindow(spreadIndex: number): boolean {
    return this.activeWindow.has(spreadIndex);
  }

  onEvict(listener: (event: EvictionEvent) => void): () => void {
    this.evictionListeners.add(listener);
    return () => {
      this.evictionListeners.delete(listener);
    };
  }

  private getOrCreateBucket(spreadIndex: number): SpreadResourceBucket {
    let bucket = this.buckets.get(spreadIndex);
    if (!bucket) {
      bucket = {
        geometries: new Set(),
        materials: new Set(),
        textures: new Set(),
        callbacks: new Set(),
      };
      this.buckets.set(spreadIndex, bucket);
    }
    return bucket;
  }

  registerGeometry(spreadIndex: number, geometry: DisposableResource): void {
    this.getOrCreateBucket(spreadIndex).geometries.add(geometry);
  }

  registerMaterial(spreadIndex: number, material: DisposableResource): void {
    this.getOrCreateBucket(spreadIndex).materials.add(material);
  }

  registerTexture(spreadIndex: number, texture: DisposableResource): void {
    this.getOrCreateBucket(spreadIndex).textures.add(texture);
  }

  registerDisposeCallback(spreadIndex: number, callback: () => void): void {
    this.getOrCreateBucket(spreadIndex).callbacks.add(callback);
  }

  getTrackedResourceCount(spreadIndex: number): number {
    const bucket = this.buckets.get(spreadIndex);
    if (!bucket) return 0;
    return (
      bucket.geometries.size +
      bucket.materials.size +
      bucket.textures.size +
      bucket.callbacks.size
    );
  }

  /**
   * Moves the sliding window to nextSpreadIndex and explicitly disposes
   * GPU resources for every spread that exits the active window.
   */
  setCurrentSpread(nextSpreadIndex: number): EvictionEvent[] {
    this.currentSpreadIndex = nextSpreadIndex;
    const nextWindow = new Set(getActiveSpreadWindow(nextSpreadIndex, this.totalSpreads));
    const evictions: EvictionEvent[] = [];

    for (const prevIndex of this.activeWindow) {
      if (!nextWindow.has(prevIndex)) {
        evictions.push(this.disposeSpread(prevIndex));
      }
    }

    // Also clean up any tracked buckets that are outside the new window
    for (const trackedIndex of Array.from(this.buckets.keys())) {
      if (!nextWindow.has(trackedIndex)) {
        evictions.push(this.disposeSpread(trackedIndex));
      }
    }

    this.activeWindow = nextWindow;
    return evictions;
  }

  disposeSpread(spreadIndex: number): EvictionEvent {
    const bucket = this.buckets.get(spreadIndex);
    const event: EvictionEvent = {
      spreadIndex,
      disposedGeometries: 0,
      disposedMaterials: 0,
      disposedTextures: 0,
      invokedCallbacks: 0,
    };

    if (bucket) {
      for (const geo of bucket.geometries) {
        geo.dispose();
        event.disposedGeometries += 1;
      }
      for (const mat of bucket.materials) {
        mat.dispose();
        event.disposedMaterials += 1;
      }
      for (const tex of bucket.textures) {
        tex.dispose();
        event.disposedTextures += 1;
      }
      for (const cb of bucket.callbacks) {
        cb();
        event.invokedCallbacks += 1;
      }
      this.buckets.delete(spreadIndex);
    }

    for (const listener of this.evictionListeners) {
      listener(event);
    }

    return event;
  }

  disposeAll(): EvictionEvent[] {
    const events: EvictionEvent[] = [];
    for (const spreadIndex of Array.from(this.buckets.keys())) {
      events.push(this.disposeSpread(spreadIndex));
    }
    this.activeWindow.clear();
    return events;
  }
}
