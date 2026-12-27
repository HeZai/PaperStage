export interface PageCurvePoint {
  x: number;
  y: number;
  z: number;
  /** Surface normal for offsetting cardstock thickness */
  nx: number;
  ny: number;
  nz: number;
}

export const BOOK_PAGE_WIDTH = 3.1;
export const BOOK_PAGE_HEIGHT = 4.1;

export function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates a point and surface normal along a curved 3D turning page.
 *
 * - `u` ∈ [0, 1] is normalized distance from the book spine (`u = 0`) to outer edge (`u = 1`).
 * - `v` ∈ [-0.5, 0.5] is normalized top-to-bottom coordinate along the spine axis (`z`).
 * - `progress` p ∈ [0, 1]:
 *   - p = 0: page rests flat on the right side (+X), normal pointing +Y.
 *   - p = 0.5: page arcs smoothly over the spine with flexible cardstock curl.
 *   - p = 1: page rests flat on the left side (-X), normal pointing -Y (so underside faces camera +Y).
 */
export function evaluateCurvedPagePoint(
  u: number,
  v: number,
  progress: number,
  pageWidth = BOOK_PAGE_WIDTH,
  pageHeight = BOOK_PAGE_HEIGHT,
): PageCurvePoint {
  // Integrate a unit tangent along the neutral surface of the sheet. A
  // printed interval keeps its length even when the curl is at its tightest.
  const angle = clamp01(progress) * Math.PI;
  const lift = Math.sin(angle);
  const t = clamp01(u);
  const hinge = angle + lift * 0.14 * (1 + Math.cos(angle));
  // A slightly tighter curl at the top lets the lower corner lead the turn.
  const bend = lift * (1.11 - 0.24 * v) * t;
  const half = bend / 2;
  const sinc = Math.abs(half) < 1e-5 ? 1 - (half * half) / 6 : Math.sin(half) / half;
  const chord = t * pageWidth * sinc;
  const direction = hinge - half;
  const tangent = hinge - bend;

  // Include the slope along the spine, so the printed faces remain a constant
  // distance apart even at a twisted outer corner. This is the derivative of
  // the integrated arc with respect to v, projected onto its in-plane normal.
  const slope = (0.12 * lift * pageWidth * (t * sinc) ** 2) / pageHeight;
  const scale = 1 / Math.sqrt(1 + slope * slope);
  return {
    x: chord * Math.cos(direction),
    y: chord * Math.sin(direction),
    z: v * pageHeight,
    nx: -Math.sin(tangent) * scale,
    ny: Math.cos(tangent) * scale,
    nz: -slope * scale,
  };
}
