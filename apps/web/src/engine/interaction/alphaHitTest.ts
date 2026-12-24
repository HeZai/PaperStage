export interface AlphaHitTestParams {
  /** RGBA pixel buffer (length = width * height * 4) */
  rgbaData: Uint8ClampedArray;
  width: number;
  height: number;
  /** Normalized UV coordinates in [0, 1], where v=0 is bottom (Three.js UV convention) */
  u: number;
  v: number;
  /** Child-friendly forgiving hit-slop radius in pixels (default 18px for 5-7yo fingers) */
  hitSlopPx?: number;
  /** Minimum alpha/luminance value [0..255] considered opaque (default 24) */
  alphaThreshold?: number;
  /**
   * When true, treats the buffer as a top-bottom stacked RGB+Alpha texture
   * (top half RGB, bottom half grayscale alpha mask in R channel).
   */
  stackedBottomHalf?: boolean;
}

export interface AlphaHitTestResult {
  hit: boolean;
  /** True when exact tapped pixel was opaque; false when saved by hitSlop */
  exactHit: boolean;
  /** Sampled pixel alpha/luminance value [0..255] */
  sampledAlpha: number;
  /** Distance in pixels to the nearest opaque pixel found (0 for exact hit) */
  distancePx: number;
}

/**
 * Pure alpha-pixel hit-test utility with configurable child-friendly `hitSlop` radius.
 * Prevents accidental taps on empty transparent margins while staying forgiving for 5–7yo fingers.
 */
export function testAlphaHit(params: AlphaHitTestParams): AlphaHitTestResult {
  const {
    rgbaData,
    width,
    height,
    u,
    v,
    hitSlopPx = 18,
    alphaThreshold = 24,
    stackedBottomHalf = false,
  } = params;

  if (width <= 0 || height <= 0 || rgbaData.length < width * height * 4) {
    return { hit: false, exactHit: false, sampledAlpha: 0, distancePx: Infinity };
  }

  if (u < 0 || u > 1 || v < 0 || v > 1) {
    return { hit: false, exactHit: false, sampledAlpha: 0, distancePx: Infinity };
  }

  const effectiveHeight = stackedBottomHalf ? Math.floor(height / 2) : height;
  const yOffset = stackedBottomHalf ? effectiveHeight : 0;

  // Three.js UV v=0 is bottom, v=1 is top -> canvas row y=0 is top
  const centerX = Math.max(0, Math.min(width - 1, Math.round(u * (width - 1))));
  const centerY = Math.max(
    0,
    Math.min(effectiveHeight - 1, Math.round((1 - v) * (effectiveHeight - 1))),
  );

  const readAlphaAt = (x: number, y: number): number => {
    const row = y + yOffset;
    const idx = (row * width + x) * 4;
    // Stacked alpha mask is stored as grayscale in R/G/B; standard textures store alpha in A (idx + 3)
    return stackedBottomHalf ? (rgbaData[idx] ?? 0) : (rgbaData[idx + 3] ?? 0);
  };

  const centerAlpha = readAlphaAt(centerX, centerY);
  if (centerAlpha >= alphaThreshold) {
    return {
      hit: true,
      exactHit: true,
      sampledAlpha: centerAlpha,
      distancePx: 0,
    };
  }

  const radius = Math.max(0, Math.round(hitSlopPx));
  if (radius === 0) {
    return {
      hit: false,
      exactHit: false,
      sampledAlpha: centerAlpha,
      distancePx: Infinity,
    };
  }

  const radiusSq = radius * radius;
  const minX = Math.max(0, centerX - radius);
  const maxX = Math.min(width - 1, centerX + radius);
  const minY = Math.max(0, centerY - radius);
  const maxY = Math.min(effectiveHeight - 1, centerY + radius);

  // Sample in a lightweight step grid (step 2 for large radii) for crisp 60fps iPad performance
  const step = radius >= 14 ? 2 : 1;
  let bestDistSq = Infinity;
  let bestAlpha = centerAlpha;

  for (let y = minY; y <= maxY; y += step) {
    const dy = y - centerY;
    const dySq = dy * dy;
    for (let x = minX; x <= maxX; x += step) {
      const dx = x - centerX;
      const distSq = dx * dx + dySq;
      if (distSq > radiusSq || distSq >= bestDistSq) continue;

      const alpha = readAlphaAt(x, y);
      if (alpha >= alphaThreshold) {
        bestDistSq = distSq;
        bestAlpha = alpha;
      }
    }
  }

  if (bestDistSq <= radiusSq) {
    return {
      hit: true,
      exactHit: false,
      sampledAlpha: bestAlpha,
      distancePx: Math.sqrt(bestDistSq),
    };
  }

  return {
    hit: false,
    exactHit: false,
    sampledAlpha: centerAlpha,
    distancePx: Infinity,
  };
}

export interface CanvasAlphaHitOptions {
  hitSlopPx?: number;
  alphaThreshold?: number;
  stackedBottomHalf?: boolean;
}

/**
 * Fast canvas alpha hit-tester that reads only the tiny `(2 * hitSlopPx + 1)^2` patch
 * around the tapped UV coordinate instead of transferring the entire canvas buffer.
 */
export function testCanvasAlphaHit(
  canvas: HTMLCanvasElement | null | undefined,
  u: number,
  v: number,
  options: CanvasAlphaHitOptions = {},
): AlphaHitTestResult {
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
    return { hit: true, exactHit: true, sampledAlpha: 255, distancePx: 0 };
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { hit: true, exactHit: true, sampledAlpha: 255, distancePx: 0 };
  }

  const hitSlopPx = Math.max(0, Math.round(options.hitSlopPx ?? 18));
  const alphaThreshold = options.alphaThreshold ?? 24;
  const stackedBottomHalf = options.stackedBottomHalf ?? true;

  const width = canvas.width;
  const height = canvas.height;
  const effectiveHeight = stackedBottomHalf ? Math.floor(height / 2) : height;
  const yOffset = stackedBottomHalf ? effectiveHeight : 0;

  const cx = Math.max(0, Math.min(width - 1, Math.round(u * (width - 1))));
  const cy = Math.max(0, Math.min(effectiveHeight - 1, Math.round((1 - v) * (effectiveHeight - 1))));

  const sx = Math.max(0, cx - hitSlopPx);
  const sy = Math.max(0, cy - hitSlopPx);
  const ex = Math.min(width - 1, cx + hitSlopPx);
  const ey = Math.min(effectiveHeight - 1, cy + hitSlopPx);
  const patchW = ex - sx + 1;
  const patchH = ey - sy + 1;

  try {
    const patch = ctx.getImageData(sx, sy + yOffset, patchW, patchH);
    const localU = patchW > 1 ? (cx - sx) / (patchW - 1) : 0.5;
    const localV = patchH > 1 ? 1 - (cy - sy) / (patchH - 1) : 0.5;

    return testAlphaHit({
      rgbaData: patch.data,
      width: patchW,
      height: patchH,
      u: localU,
      v: localV,
      hitSlopPx,
      alphaThreshold,
      stackedBottomHalf: false, // We already sliced directly from the bottom alpha half
    });
  } catch {
    // Graceful fallback if canvas is tainted or getImageData is unavailable
    return { hit: true, exactHit: true, sampledAlpha: 255, distancePx: 0 };
  }
}

/**
 * Helper for 2D / screen-space circular hotspot hit testing with child-friendly hitSlop.
 */
export function isWithinHitSlop2D(
  tapX: number,
  tapY: number,
  targetX: number,
  targetY: number,
  baseRadius: number,
  hitSlop = 18,
): boolean {
  const dx = tapX - targetX;
  const dy = tapY - targetY;
  const totalR = Math.max(0, baseRadius) + Math.max(0, hitSlop);
  return dx * dx + dy * dy <= totalR * totalR;
}
