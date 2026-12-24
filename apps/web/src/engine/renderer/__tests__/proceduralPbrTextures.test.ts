import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  acquirePbrTextureSet,
  disposeAllPbrTextures,
  generateProceduralPbrTextures,
  getPbrCacheStats,
  inferMechanismMaterialPreset,
  releasePbrTextureSet,
  type PbrMaterialPreset,
} from '../proceduralPbrTextures.ts';

afterEach(() => {
  disposeAllPbrTextures();
});

const ALL_PRESETS: PbrMaterialPreset[] = [
  'cardstock',
  'wood',
  'grass',
  'bark',
  'petal',
  'water',
  'plush',
];

describe('Procedural PBR Texture Generator & Ref-Counted Cache', () => {
  it('deterministically generates Albedo, Normal, and Roughness maps for all 7 presets', () => {
    for (const preset of ALL_PRESETS) {
      const setA = generateProceduralPbrTextures(preset, 32);
      const setB = generateProceduralPbrTextures(preset, 32);

      expect(setA.albedo.colorSpace).toBe(THREE.SRGBColorSpace);
      expect(setA.normal.colorSpace).toBe(THREE.NoColorSpace);
      expect(setA.roughness.colorSpace).toBe(THREE.NoColorSpace);

      // Deterministic pixel output
      const aBytes = setA.albedo.image.data as Uint8Array;
      const bBytes = setB.albedo.image.data as Uint8Array;
      expect(aBytes.length).toBe(32 * 32 * 4);
      expect(aBytes[0]).toBe(bBytes[0]);
      expect(aBytes[100]).toBe(bBytes[100]);

      // Tangent-space normal map always points predominantly +Z (blue channel > 128)
      const nBytes = setA.normal.image.data as Uint8Array;
      expect(nBytes[2]).toBeGreaterThan(128);

      setA.dispose();
      setB.dispose();
      expect(setA.isDisposed()).toBe(true);
    }
  });

  it('produces physically plausible roughness differences (water glossier than bark)', () => {
    const water = generateProceduralPbrTextures('water', 32);
    const bark = generateProceduralPbrTextures('bark', 32);

    const avgRough = (tex: THREE.DataTexture) => {
      const data = tex.image.data as Uint8Array;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        sum += data[i]! / 255;
      }
      return sum / (data.length / 4);
    };

    expect(avgRough(water.roughness)).toBeLessThan(0.35);
    expect(avgRough(bark.roughness)).toBeGreaterThan(0.75);

    water.dispose();
    bark.dispose();
  });

  it('shares textures via ref-counted cache and disposes cleanly under 250 MB GPU budget', () => {
    const first = acquirePbrTextureSet('wood', 128);
    const second = acquirePbrTextureSet('wood', 128);
    expect(first).toBe(second);
    expect(getPbrCacheStats().activeEntries).toBe(1);
    expect(getPbrCacheStats().totalRefCount).toBe(2);

    // First release keeps texture alive because refCount === 1
    expect(releasePbrTextureSet('wood', 128)).toBe(false);
    expect(first.isDisposed()).toBe(false);

    // Second release disposes texture and clears cache entry
    expect(releasePbrTextureSet('wood', 128)).toBe(true);
    expect(first.isDisposed()).toBe(true);
    expect(getPbrCacheStats().activeEntries).toBe(0);

    // Acquire all 7 presets simultaneously at 128x128 -> well under 10 MB (< 250 MB budget)
    for (const preset of ALL_PRESETS) {
      acquirePbrTextureSet(preset, 128);
    }
    const stats = getPbrCacheStats();
    expect(stats.activeEntries).toBe(7);
    expect(stats.estimatedGpuBytes / (1024 * 1024)).toBeLessThan(10);

    expect(disposeAllPbrTextures()).toBe(7);
    expect(getPbrCacheStats().activeEntries).toBe(0);
  });

  it('infers appropriate PBR material presets from mechanism labels and types', () => {
    expect(inferMechanismMaterialPreset("Pip's Cozy Wooden Bed", 'v-fold')).toBe('wood');
    expect(inferMechanismMaterialPreset('Towering Honey Tree', 'v-fold')).toBe('bark');
    expect(inferMechanismMaterialPreset('Yellow Flower Petal', 'flap')).toBe('petal');
    expect(inferMechanismMaterialPreset('Babbling Stream Banks', 'parallel-box')).toBe('water');
    expect(inferMechanismMaterialPreset('Meadow Hills', 'parallel-box')).toBe('grass');
    expect(inferMechanismMaterialPreset('Expression Dial Wheel', 'wheel')).toBe('cardstock');
  });
});
