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
export const BOOK_PAGE_THICKNESS = 0.032;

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
  const p = clamp01(progress);
  const clampedU = clamp01(u);

  // Subtle natural arch envelope peaking at mid-turn (p = 0.5)
  const turnEnvelope = Math.sin(p * Math.PI);

  // Base hinge angle from right (0) to left (π)
  const baseAngle = p * Math.PI;

  // Flexible cardstock lag: outer edge trails behind the spine rotation slightly
  // during the turn, creating a natural S/C-curve bend, and relaxes completely at p=0 and p=1.
  const curlLag = turnEnvelope * 0.42 * Math.pow(clampedU, 1.45);
  // Gentle corner peel variation along Z (bottom corner leads slightly like a hand turning a page)
  const cornerLead = turnEnvelope * 0.12 * v * clampedU;

  const localAngle = clamp01((baseAngle - curlLag + cornerLead) / Math.PI) * Math.PI;

  const radius = clampedU * pageWidth;
  // Additional gentle upward bow in the middle of the sheet so cardstock feels springy
  const archLift = turnEnvelope * Math.sin(clampedU * Math.PI) * 0.24;

  const x = Math.cos(localAngle) * radius;
  const y = Math.sin(localAngle) * radius + archLift;
  const z = v * pageHeight;

  // Approximate tangent along u via finite difference to get accurate surface normal
  const eps = 0.004;
  const uNext = Math.min(1, clampedU + eps);
  const uPrev = Math.max(0, clampedU - eps);
  const du = Math.max(1e-5, uNext - uPrev);

  const angleNext =
    clamp01(
      (baseAngle - turnEnvelope * 0.42 * Math.pow(uNext, 1.45) + turnEnvelope * 0.12 * v * uNext) /
        Math.PI,
    ) * Math.PI;
  const anglePrev =
    clamp01(
      (baseAngle - turnEnvelope * 0.42 * Math.pow(uPrev, 1.45) + turnEnvelope * 0.12 * v * uPrev) /
        Math.PI,
    ) * Math.PI;

  const xNext = Math.cos(angleNext) * (uNext * pageWidth);
  const yNext = Math.sin(angleNext) * (uNext * pageWidth) + turnEnvelope * Math.sin(uNext * Math.PI) * 0.24;
  const xPrev = Math.cos(anglePrev) * (uPrev * pageWidth);
  const yPrev = Math.sin(anglePrev) * (uPrev * pageWidth) + turnEnvelope * Math.sin(uPrev * Math.PI) * 0.24;

  const tx = (xNext - xPrev) / du;
  const ty = (yNext - yPrev) / du;
  const len = Math.hypot(tx, ty) || 1;

  // Rotate tangent (tx, ty) by +90 deg in XY plane to get +Y outward normal at p=0
  const nx = -ty / len;
  const ny = tx / len;

  return { x, y, z, nx, ny, nz: 0 };
}

/**
 * Computes synchronized pop-up `openProgress` ∈ [0, 1] for outgoing and incoming spreads
 * during a page turn so pop-ups fold flat before the turning sheet sweeps over them
 * and unfold smoothly as the new spread opens.
 */
export function computeSpreadOpenProgress(
  role: 'outgoing' | 'incoming',
  turnProgress: number,
  direction: 'forward' | 'backward',
): number {
  const p = clamp01(turnProgress);
  // Normalized transition t ∈ [0, 1] from start of turn to completion of turn
  const t = direction === 'forward' ? p : 1 - p;

  if (role === 'outgoing') {
    // Fold flat quickly in first half of turn (t: 0 -> 0.45)
    return 1 - smoothstep(0.0, 0.45, t);
  }

  // Unfold smoothly in second half of turn (t: 0.42 -> 1.0)
  return smoothstep(0.42, 1.0, t);
}

/**
 * Computes a mechanism's local unfold progress given the spread's openProgress
 * and the mechanism's [unfoldStart, unfoldEnd] window.
 */
export function computeMechanismUnfold(
  spreadOpenProgress: number,
  unfoldStart = 0,
  unfoldEnd = 1,
): number {
  if (unfoldEnd <= unfoldStart) return clamp01(spreadOpenProgress);
  return smoothstep(unfoldStart, unfoldEnd, clamp01(spreadOpenProgress));
}
