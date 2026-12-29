import type { Discovery } from '@paperstage/schema';
import { smoothstep } from '../../engine/pageCurve.ts';

export type Motion = Discovery['motion'];
export type Part = 'main' | 'partner';

export const cameraDistance = 1600;
export const responseMs = 1400;
export const pullPeak = .36;

/** A deliberate wind-up, release, then a smaller secondary motion.
 * A pulled tab controls the rising portion of this very same path. */
export function response(progress: number) {
  const t = Math.min(1, Math.max(0, progress));
  const up = smoothstep(.045, pullPeak, t);
  const down = 1 - smoothstep(pullPeak, .94, t);
  const impulse = up * down;
  const windup = -Math.sin(Math.PI * smoothstep(0, .14, t)) * .09;
  const rebound = Math.sin(Math.PI * smoothstep(.70, 1, t)) * .085;
  const amount = windup + impulse - rebound;
  const wave = Math.sin((t - .06) * Math.PI * 2.85) * (1 - t) * smoothstep(0, .2, t) * 1.34;
  return { amount, wave, impulse, t };
}

/** Rigid transformations only. Distances are in the 1000-unit print space.
 * Tall panels hinge through smaller angles so their tips stay inside the case. */
export function pose(kind: Motion, width: number, height: number, progress: number, strength = 1) {
  const { amount, t, impulse, wave } = response(progress);
  const a = amount * strength;
  const s = wave * strength;
  const size = Math.max(width, height);
  const lever = Math.min(1, 260 / size);
  const travel = Math.min(58, 18 + size * .13);
  const jump = Math.sin(Math.PI * Math.pow(Math.min(1, t / .79), 1.13)) * strength;
  let x = 0, y = 0, z = 43 * a;
  let pitch = 0, yaw = 0, turn = 0;
  switch (kind) {
    case 'rise': y = travel * a; turn = s * .07; break;
    case 'sink': y = -travel * a; pitch = .19 * lever * a; break;
    case 'left': x = -travel * a; yaw = -.20 * lever * a; break;
    case 'right': x = travel * a; yaw = .20 * lever * a; break;
    case 'nod': pitch = .46 * lever * a; y = -travel * .33 * a; turn = .06 * s; break;
    case 'sway': turn = s * .23 * lever; yaw = s * .14 * lever; break;
    case 'hop':
      y = travel * (jump - .12 * strength * Math.sin(Math.PI * smoothstep(0, .12, t)));
      turn = s * .15 * lever; z += 22 * jump; break;
    case 'flutter':
      yaw = (.27 * a + .35 * Math.sin(t * Math.PI * 6) * impulse * strength) * lever;
      y = travel * .37 * a; turn = s * .10; break;
    case 'rock': turn = s * .25 * lever; y = travel * .28 * a; pitch = .19 * a * lever; break;
    case 'twirl': turn = (.60 * a - .17 * s) * lever; yaw = .42 * lever * a; break;
    case 'breathe': z += 72 * a; y = travel * .23 * a; pitch = .13 * a * lever; break;
    case 'swing': turn = s * .38 * lever; pitch = -.14 * a * lever; break;
    case 'unfold': pitch = .5 * lever * a; z += 32 * a; y = travel * .22 * a; break;
    case 'bounce':
      y = travel * (t < .59 ? Math.sin(Math.PI * t / .59) ** 2 :
        .30 * Math.sin(Math.PI * (t - .59) / .41) ** 2) * strength;
      turn = s * .13; break;
    case 'roll': turn = -.68 * a * lever; x = travel * .82 * a; break;
    case 'glide': x = travel * .7 * a; y = travel * .75 * a; turn = .18 * lever * a; break;
    case 'pulse': z += 85 * a; yaw = s * .16 * lever; break;
  }
  return { x, y, z, pitch, yaw, turn, energy: impulse * strength };
}
