import * as THREE from 'three';
import type { PbrMaterialPreset } from '@paperstage/schema';

export type { PbrMaterialPreset };

export interface PbrTextureSet {
  preset: PbrMaterialPreset;
  size: number;
  albedo: THREE.DataTexture;
  normal: THREE.DataTexture;
  roughness: THREE.DataTexture;
  /** Estimated GPU memory footprint in bytes (including mipmaps) */
  estimatedBytes: number;
  /** Disposes all three GPU textures */
  dispose: () => void;
  /** Returns true once dispose() has been called */
  isDisposed: () => boolean;
}

export interface PbrCacheStats {
  activeEntries: number;
  totalRefCount: number;
  estimatedGpuBytes: number;
  presets: PbrMaterialPreset[];
}

const PRESET_SEEDS: Record<PbrMaterialPreset, number> = {
  cardstock: 1013,
  wood: 2027,
  grass: 3037,
  bark: 4049,
  petal: 5059,
  water: 6067,
  plush: 7079,
};

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function smoothstep01(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Tileable 2D value noise on [0, 1]^2 with integer grid frequency `freq`.
 */
function tileableNoise2D(u: number, v: number, freq: number, seed: number): number {
  const fx = u * freq;
  const fy = v * freq;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = smoothstep01(fx - ix);
  const ty = smoothstep01(fy - iy);

  const n00 = hash2D(ix, iy, freq, seed);
  const n10 = hash2D(ix + 1, iy, freq, seed);
  const n01 = hash2D(ix, iy + 1, freq, seed);
  const n11 = hash2D(ix + 1, iy + 1, freq, seed);

  const nx0 = n00 + (n10 - n00) * tx;
  const nx1 = n01 + (n11 - n01) * tx;
  return nx0 + (nx1 - nx0) * ty;
}

/**
 * Tileable fractional Brownian motion (fBM) returning [0, 1].
 */
function tileableFbm(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o += 1) {
    sum += amp * tileableNoise2D(u, v, freq, seed + o * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? sum / norm : 0.5;
}

function clampByte(val: number): number {
  return Math.max(0, Math.min(255, Math.round(val)));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Builds a tangent-space normal map RGBA buffer from a tileable heightfield.
 */
function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = height[y * size + xm]!;
      const hR = height[y * size + xp]!;
      const hD = height[ym * size + x]!;
      const hU = height[yp * size + x]!;

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      out[idx] = clampByte((dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = clampByte((dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function configureDataTexture(
  data: Uint8Array,
  size: number,
  colorSpace: THREE.ColorSpace,
  repeat = 2,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a deterministic procedural Albedo + Normal + Roughness PBR texture set
 * for one of the 7 storybook material presets. Works identically in browser WebGL
 * and headless Node/Vitest environments.
 */
export function generateProceduralPbrTextures(
  preset: PbrMaterialPreset,
  size = 128,
): PbrTextureSet {
  const clampedSize = Math.max(16, Math.min(512, size));
  const count = clampedSize * clampedSize;
  const seed = PRESET_SEEDS[preset];

  const albedoData = new Uint8Array(count * 4);
  const roughnessData = new Uint8Array(count * 4);
  const height = new Float32Array(count);

  let normalStrength = 1.6;
  let repeat = 2;

  for (let y = 0; y < clampedSize; y += 1) {
    const v = y / clampedSize;
    for (let x = 0; x < clampedSize; x += 1) {
      const u = x / clampedSize;
      const pIdx = y * clampedSize + x;
      const rgbaIdx = pIdx * 4;

      let r = 240;
      let g = 232;
      let b = 216;
      let rough = 0.84;
      let h = 0.5;

      if (preset === 'cardstock') {
        normalStrength = 1.35;
        repeat = 2;
        const paperBase = tileableFbm(u, v, 8, 3, seed);
        const fiberH = tileableNoise2D(u * 2, v * 0.5, 16, seed + 17);
        const fiberV = tileableNoise2D(u * 0.5, v * 2, 16, seed + 41);
        const dimple = tileableNoise2D(u, v, 24, seed + 73);
        h = paperBase * 0.45 + (fiberH + fiberV) * 0.2 + dimple * 0.15;

        const tint = (h - 0.5) * 18;
        r = 250 + tint;
        g = 243 + tint * 0.92;
        b = 229 + tint * 0.82;
        rough = lerp(0.78, 0.93, 1 - h * 0.5 + dimple * 0.3);
      } else if (preset === 'wood') {
        normalStrength = 2.1;
        repeat = 2;
        const warp = tileableFbm(u, v, 4, 3, seed) * 0.14;
        const rings = Math.sin((v * 14 + warp * 18) * Math.PI * 2) * 0.5 + 0.5;
        const fineGrain = tileableNoise2D(u, v, 32, seed + 29);
        const plankSeam = Math.abs(((v * 4) % 1) - 0.5) > 0.482 ? 0.12 : 1.0;
        h = (rings * 0.55 + fineGrain * 0.35 + 0.1) * plankSeam;

        r = lerp(184, 228, rings * 0.75 + fineGrain * 0.25) * (0.76 + 0.24 * plankSeam);
        g = lerp(136, 184, rings * 0.75 + fineGrain * 0.25) * (0.76 + 0.24 * plankSeam);
        b = lerp(90, 134, rings * 0.75 + fineGrain * 0.25) * (0.76 + 0.24 * plankSeam);
        rough = lerp(0.54, 0.76, 1 - rings * 0.45 + (1 - plankSeam) * 0.3);
      } else if (preset === 'grass') {
        normalStrength = 2.2;
        repeat = 3;
        const blades = tileableFbm(u * 1.5, v * 0.6, 12, 3, seed);
        const clump = tileableFbm(u, v, 4, 2, seed + 53);
        const speck = tileableNoise2D(u, v, 32, seed + 89);
        h = blades * 0.55 + clump * 0.3 + speck * 0.15;

        r = lerp(128, 178, h);
        g = lerp(166, 206, clump * 0.6 + blades * 0.4);
        b = lerp(104, 146, h * 0.8);
        rough = lerp(0.72, 0.9, 1 - clump * 0.35);
      } else if (preset === 'bark') {
        normalStrength = 2.8;
        repeat = 2;
        const ridge = Math.sin((u * 10 + tileableFbm(u, v, 4, 2, seed) * 1.4) * Math.PI * 2) * 0.5 + 0.5;
        const fissure = tileableFbm(u * 2, v * 0.5, 8, 3, seed + 61);
        h = ridge * 0.62 + fissure * 0.38;

        r = lerp(118, 174, h);
        g = lerp(84, 128, h);
        b = lerp(56, 90, h);
        rough = lerp(0.82, 0.96, 1 - ridge * 0.3);
      } else if (preset === 'petal') {
        normalStrength = 1.1;
        repeat = 1;
        const cx = u - 0.5;
        const cy = v - 0.5;
        const angle = Math.atan2(cy, cx);
        const vein = Math.sin(angle * 12) * 0.5 + 0.5;
        const velvet = tileableFbm(u, v, 8, 3, seed);
        h = vein * 0.35 + velvet * 0.65;

        r = lerp(236, 254, h);
        g = lerp(218, 244, h);
        b = lerp(196, 232, velvet);
        rough = lerp(0.46, 0.66, 1 - velvet * 0.4);
      } else if (preset === 'water') {
        normalStrength = 2.0;
        repeat = 2;
        const wave1 = Math.sin((u * 4 + v * 2 + tileableFbm(u, v, 4, 2, seed) * 0.8) * Math.PI * 2);
        const wave2 = Math.cos((u * 3 - v * 5) * Math.PI * 2);
        const ripple = (wave1 * 0.5 + wave2 * 0.5) * 0.5 + 0.5;
        const caustic = Math.pow(ripple, 2.2);
        h = ripple;

        r = lerp(132, 224, caustic * 0.7 + ripple * 0.3);
        g = lerp(192, 244, caustic * 0.6 + ripple * 0.4);
        b = lerp(212, 252, ripple * 0.5 + 0.5);
        rough = lerp(0.12, 0.28, 1 - caustic * 0.7);
      } else {
        // plush / soft clay character grain
        normalStrength = 1.0;
        repeat = 3;
        const weave = tileableFbm(u, v, 16, 3, seed);
        const micro = tileableNoise2D(u, v, 32, seed + 19);
        h = weave * 0.65 + micro * 0.35;

        const shade = lerp(242, 255, h);
        r = shade;
        g = shade * 0.99;
        b = shade * 0.97;
        rough = lerp(0.58, 0.74, 1 - h * 0.35);
      }

      height[pIdx] = h;
      albedoData[rgbaIdx] = clampByte(r);
      albedoData[rgbaIdx + 1] = clampByte(g);
      albedoData[rgbaIdx + 2] = clampByte(b);
      albedoData[rgbaIdx + 3] = 255;

      const roughByte = clampByte(rough * 255);
      roughnessData[rgbaIdx] = roughByte;
      roughnessData[rgbaIdx + 1] = roughByte;
      roughnessData[rgbaIdx + 2] = roughByte;
      roughnessData[rgbaIdx + 3] = 255;
    }
  }

  const normalData = buildNormalFromHeight(height, clampedSize, normalStrength);

  const albedo = configureDataTexture(albedoData, clampedSize, THREE.SRGBColorSpace, repeat);
  const normal = configureDataTexture(normalData, clampedSize, THREE.NoColorSpace, repeat);
  const roughness = configureDataTexture(roughnessData, clampedSize, THREE.NoColorSpace, repeat);

  // 3 RGBA textures * ~1.33x mipmap chain
  const estimatedBytes = Math.round(clampedSize * clampedSize * 4 * 3 * 1.333);
  let disposed = false;

  return {
    preset,
    size: clampedSize,
    albedo,
    normal,
    roughness,
    estimatedBytes,
    dispose() {
      if (disposed) return;
      disposed = true;
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
    isDisposed() {
      return disposed;
    },
  };
}

interface CacheEntry {
  set: PbrTextureSet;
  refCount: number;
}

const sharedPbrCache = new Map<string, CacheEntry>();

function cacheKey(preset: PbrMaterialPreset, size: number): string {
  return `${preset}:${size}`;
}

/**
 * Acquires a shared, reference-counted PBR texture set.
 * Pair with `releasePbrTextureSet(preset, size)` (e.g., via SlidingWindowManager dispose callback)
 * so GPU memory is shared across spreads and cleanly freed when no longer referenced.
 */
export function acquirePbrTextureSet(
  preset: PbrMaterialPreset,
  size = 128,
): PbrTextureSet {
  const key = cacheKey(preset, size);
  let entry = sharedPbrCache.get(key);
  if (!entry || entry.set.isDisposed()) {
    entry = {
      set: generateProceduralPbrTextures(preset, size),
      refCount: 0,
    };
    sharedPbrCache.set(key, entry);
  }
  entry.refCount += 1;
  return entry.set;
}

/**
 * Decrements the reference count for a shared PBR texture set and disposes its GPU textures
 * when the ref-count reaches zero.
 */
export function releasePbrTextureSet(
  preset: PbrMaterialPreset,
  size = 128,
): boolean {
  const key = cacheKey(preset, size);
  const entry = sharedPbrCache.get(key);
  if (!entry) return false;
  entry.refCount -= 1;
  if (entry.refCount <= 0) {
    entry.set.dispose();
    sharedPbrCache.delete(key);
    return true;
  }
  return false;
}

/**
 * Disposes every cached PBR texture set immediately (useful on unmount or test teardown).
 */
export function disposeAllPbrTextures(): number {
  let count = 0;
  for (const entry of sharedPbrCache.values()) {
    entry.set.dispose();
    count += 1;
  }
  sharedPbrCache.clear();
  return count;
}

/**
 * Returns live cache statistics and total estimated GPU bytes across all cached PBR presets.
 */
export function getPbrCacheStats(): PbrCacheStats {
  let totalRefCount = 0;
  let estimatedGpuBytes = 0;
  const presets: PbrMaterialPreset[] = [];
  for (const entry of sharedPbrCache.values()) {
    totalRefCount += entry.refCount;
    estimatedGpuBytes += entry.set.estimatedBytes;
    presets.push(entry.set.preset);
  }
  return {
    activeEntries: sharedPbrCache.size,
    totalRefCount,
    estimatedGpuBytes,
    presets,
  };
}

/**
 * Infers the most fitting PBR material preset from a mechanism label or spread context
 * when `materialPreset` is not explicitly set in the manifest.
 */
export function inferMechanismMaterialPreset(
  label: string,
  mechanismType: string,
): PbrMaterialPreset {
  const lower = label.toLowerCase();
  if (
    lower.includes('wood') ||
    lower.includes('bed') ||
    lower.includes('kitchen') ||
    lower.includes('cabinet') ||
    lower.includes('pantry') ||
    lower.includes('shelf') ||
    lower.includes('table') ||
    lower.includes('bridge') ||
    mechanismType === 'accordion-bridge'
  ) {
    return 'wood';
  }
  if (lower.includes('tree') || lower.includes('trunk') || lower.includes('hive') || lower.includes('bark')) {
    return 'bark';
  }
  if (lower.includes('flower') || lower.includes('petal') || lower.includes('bloom') || lower.includes('floral')) {
    return 'petal';
  }
  if (lower.includes('stream') || lower.includes('brook') || lower.includes('river') || lower.includes('water') || lower.includes('pond')) {
    return 'water';
  }
  if (lower.includes('meadow') || lower.includes('grass') || lower.includes('garden') || lower.includes('hill')) {
    return 'grass';
  }
  return 'cardstock';
}
