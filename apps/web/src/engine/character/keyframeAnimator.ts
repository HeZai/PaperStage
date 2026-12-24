import type { CharacterActionClip } from '@paperstage/schema';
import type { CharacterMotionPose, StoryBeatKind } from './characterFsm.ts';
import type {
  CharacterRigBones,
  CharacterRigTemplate,
  ProceduralCharacterRig,
} from './proceduralCharacterRig.ts';

export type EasingKind = 'linear' | 'smoothstep' | 'easeInOutSine' | 'easeOutBack';

export type BoneChannel =
  | 'rotX'
  | 'rotY'
  | 'rotZ'
  | 'posX'
  | 'posY'
  | 'posZ'
  | 'scaleX'
  | 'scaleY';

export type RigClipName =
  | 'idle'
  | CharacterActionClip
  | StoryBeatKind;

export interface KeyframeTrack {
  bone: keyof CharacterRigBones;
  channel: BoneChannel;
  /** Normalized keyframe timestamps in [0, 1] */
  times: Float32Array;
  /** Delta values from rest pose (or scale offsets for scaleX/scaleY) */
  values: Float32Array;
  easing?: EasingKind;
}

export interface KeyframeClip {
  name: RigClipName;
  durationSec: number;
  loop: boolean;
  tracks: KeyframeTrack[];
}

export function applyEasing(t: number, easing: EasingKind = 'smoothstep'): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  switch (easing) {
    case 'linear':
      return x;
    case 'easeInOutSine':
      return -(Math.cos(Math.PI * x) - 1) * 0.5;
    case 'easeOutBack': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const xm1 = x - 1;
      return 1 + c3 * xm1 * xm1 * xm1 + c1 * xm1 * xm1;
    }
    case 'smoothstep':
    default:
      return x * x * (3 - 2 * x);
  }
}

/**
 * Evaluates a typed Float32Array keyframe track at normalized time `u ∈ [0, 1]`
 * with zero heap allocations.
 */
export function evaluateTrack(track: KeyframeTrack, u: number): number {
  const times = track.times;
  const values = track.values;
  const len = times.length;
  if (len === 0) return 0;
  if (len === 1 || u <= times[0]!) return values[0]!;
  if (u >= times[len - 1]!) return values[len - 1]!;

  // Small tracks (typically 3–7 keys): linear scan is fastest and branch-predictor friendly
  let i = 0;
  while (i < len - 2 && u > times[i + 1]!) {
    i += 1;
  }

  const t0 = times[i]!;
  const t1 = times[i + 1]!;
  const span = t1 - t0;
  const localT = span > 1e-6 ? (u - t0) / span : 0;
  const eased = applyEasing(localT, track.easing ?? 'smoothstep');
  return values[i]! + (values[i + 1]! - values[i]!) * eased;
}

function makeTrack(
  bone: keyof CharacterRigBones,
  channel: BoneChannel,
  times: number[],
  values: number[],
  easing: EasingKind = 'smoothstep',
): KeyframeTrack {
  return {
    bone,
    channel,
    times: new Float32Array(times),
    values: new Float32Array(values),
    easing,
  };
}

const TAU = Math.PI * 2;

/**
 * Compact library of multi-joint procedural 3D keyframe animation clips.
 */
export const RIG_KEYFRAME_CLIPS: Record<RigClipName, KeyframeClip> = {
  idle: {
    name: 'idle',
    durationSec: 3.6,
    loop: true,
    tracks: [
      makeTrack('chest', 'scaleY', [0, 0.5, 1], [0, 0.032, 0], 'easeInOutSine'),
      makeTrack('chest', 'scaleX', [0, 0.5, 1], [0, -0.018, 0], 'easeInOutSine'),
      makeTrack('hips', 'posY', [0, 0.5, 1], [0, 0.012, 0], 'easeInOutSine'),
      makeTrack('head', 'rotY', [0, 0.28, 0.55, 0.82, 1], [0, 0.14, 0.02, -0.13, 0], 'easeInOutSine'),
      makeTrack('head', 'rotZ', [0, 0.35, 0.72, 1], [0, 0.055, -0.05, 0], 'easeInOutSine'),
      makeTrack('leftEar', 'rotZ', [0, 0.45, 0.52, 0.62, 1], [0, 0, 0.14, 0, 0], 'smoothstep'),
      makeTrack('rightEar', 'rotZ', [0, 0.78, 0.84, 0.92, 1], [0, 0, -0.14, 0, 0], 'smoothstep'),
      makeTrack('leftArm', 'rotZ', [0, 0.5, 1], [0, 0.055, 0], 'easeInOutSine'),
      makeTrack('rightArm', 'rotZ', [0, 0.5, 1], [0, -0.055, 0], 'easeInOutSine'),
      makeTrack('scarfTail', 'rotZ', [0, 0.33, 0.67, 1], [0, 0.14, -0.11, 0], 'easeInOutSine'),
      makeTrack('tail', 'rotY', [0, 0.25, 0.5, 0.75, 1], [0, 0.28, 0, -0.28, 0], 'easeInOutSine'),
      makeTrack('tailMid', 'rotY', [0, 0.35, 0.85, 1], [0, 0.24, -0.24, 0], 'easeInOutSine'),
      makeTrack('tailTip', 'rotZ', [0, 0.5, 1], [0, 0.18, 0], 'easeInOutSine'),
    ],
  },

  hop: {
    name: 'hop',
    durationSec: 1.15,
    loop: false,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.18, 0.5, 0.82, 1], [0, -0.06, 0.28, -0.03, 0], 'easeOutBack'),
      makeTrack('spine', 'rotX', [0, 0.18, 0.48, 0.84, 1], [0, 0.18, -0.12, 0.08, 0], 'smoothstep'),
      makeTrack('chest', 'scaleY', [0, 0.18, 0.45, 0.82, 1], [0, -0.09, 0.11, -0.06, 0], 'smoothstep'),
      makeTrack('chest', 'scaleX', [0, 0.18, 0.45, 0.82, 1], [0, 0.07, -0.07, 0.05, 0], 'smoothstep'),
      makeTrack('leftArm', 'rotZ', [0, 0.2, 0.52, 1], [0, 0.12, -1.35, 0], 'easeOutBack'),
      makeTrack('rightArm', 'rotZ', [0, 0.2, 0.52, 1], [0, -0.12, 1.35, 0], 'easeOutBack'),
      makeTrack('leftLeg', 'rotX', [0, 0.2, 0.5, 0.85, 1], [0, 0.25, -0.45, 0.1, 0], 'smoothstep'),
      makeTrack('rightLeg', 'rotX', [0, 0.2, 0.5, 0.85, 1], [0, 0.25, -0.35, 0.1, 0], 'smoothstep'),
      makeTrack('head', 'rotX', [0, 0.2, 0.5, 1], [0, 0.1, -0.18, 0], 'smoothstep'),
      makeTrack('scarfTail', 'rotX', [0, 0.45, 0.78, 1], [0, 0.55, -0.25, 0], 'smoothstep'),
      makeTrack('tail', 'rotX', [0, 0.48, 1], [0, 0.45, 0], 'smoothstep'),
    ],
  },

  wave: {
    name: 'wave',
    durationSec: 1.45,
    loop: false,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.25, 0.5, 0.75, 1], [0, 0.05, 0, 0.04, 0], 'easeInOutSine'),
      makeTrack('spine', 'rotZ', [0, 0.25, 0.75, 1], [0, -0.08, -0.06, 0], 'smoothstep'),
      makeTrack('head', 'rotZ', [0, 0.2, 0.55, 0.85, 1], [0, 0.16, 0.12, 0.16, 0], 'smoothstep'),
      makeTrack('rightArm', 'rotZ', [0, 0.2, 0.8, 1], [0, 2.05, 2.05, 0], 'easeOutBack'),
      makeTrack('rightArm', 'rotX', [0, 0.2, 0.8, 1], [0, -0.35, -0.35, 0], 'smoothstep'),
      makeTrack('rightForearm', 'rotZ', [0, 0.22, 0.36, 0.5, 0.64, 0.78, 1], [0, 0.35, -0.42, 0.38, -0.4, 0.3, 0], 'easeInOutSine'),
      makeTrack('leftArm', 'rotZ', [0, 0.3, 0.7, 1], [0, -0.18, -0.15, 0], 'smoothstep'),
      makeTrack('tail', 'rotY', [0, 0.25, 0.5, 0.75, 1], [0, 0.45, -0.45, 0.45, 0], 'easeInOutSine'),
    ],
  },

  walk: {
    name: 'walk',
    durationSec: 1.1,
    loop: true,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.25, 0.5, 0.75, 1], [0, 0.045, 0, 0.045, 0], 'easeInOutSine'),
      makeTrack('hips', 'rotZ', [0, 0.25, 0.5, 0.75, 1], [0, 0.06, 0, -0.06, 0], 'easeInOutSine'),
      makeTrack('leftLeg', 'rotX', [0, 0.25, 0.5, 0.75, 1], [0, -0.52, 0, 0.46, 0], 'easeInOutSine'),
      makeTrack('rightLeg', 'rotX', [0, 0.25, 0.5, 0.75, 1], [0, 0.46, 0, -0.52, 0], 'easeInOutSine'),
      makeTrack('leftArm', 'rotX', [0, 0.25, 0.5, 0.75, 1], [0, 0.45, 0, -0.45, 0], 'easeInOutSine'),
      makeTrack('rightArm', 'rotX', [0, 0.25, 0.5, 0.75, 1], [0, -0.45, 0, 0.45, 0], 'easeInOutSine'),
      makeTrack('head', 'rotY', [0, 0.25, 0.75, 1], [0, 0.08, -0.08, 0], 'easeInOutSine'),
      makeTrack('tail', 'rotY', [0, 0.25, 0.75, 1], [0, -0.35, 0.35, 0], 'easeInOutSine'),
    ],
  },

  'eat-honey': {
    name: 'eat-honey',
    durationSec: 1.65,
    loop: false,
    tracks: [
      makeTrack('rightArm', 'rotX', [0, 0.25, 0.55, 0.8, 1], [0, -1.15, -1.25, -1.0, 0], 'smoothstep'),
      makeTrack('rightArm', 'rotZ', [0, 0.25, 0.75, 1], [0, 0.42, 0.42, 0], 'smoothstep'),
      makeTrack('rightForearm', 'rotX', [0, 0.28, 0.55, 0.8, 1], [0, -0.65, -0.82, -0.55, 0], 'smoothstep'),
      makeTrack('head', 'rotX', [0, 0.28, 0.45, 0.62, 0.78, 1], [0, 0.14, -0.06, 0.16, -0.04, 0], 'easeInOutSine'),
      makeTrack('mouth', 'scaleY', [0, 0.3, 0.48, 0.65, 1], [0, 0.6, 0.15, 0.55, 0], 'easeInOutSine'),
      makeTrack('leftArm', 'rotX', [0, 0.35, 0.7, 1], [0, -0.45, -0.45, 0], 'smoothstep'),
      makeTrack('hips', 'posY', [0, 0.35, 0.65, 1], [0, 0.03, 0.04, 0], 'easeInOutSine'),
    ],
  },

  spin: {
    name: 'spin',
    durationSec: 1.25,
    loop: false,
    tracks: [
      makeTrack('hips', 'rotY', [0, 0.15, 0.85, 1], [0, 0.15, TAU, TAU], 'smoothstep'),
      makeTrack('hips', 'posY', [0, 0.2, 0.5, 0.82, 1], [0, -0.04, 0.24, -0.02, 0], 'smoothstep'),
      makeTrack('leftArm', 'rotZ', [0, 0.25, 0.75, 1], [0, -1.05, -1.05, 0], 'easeOutBack'),
      makeTrack('rightArm', 'rotZ', [0, 0.25, 0.75, 1], [0, 1.05, 1.05, 0], 'easeOutBack'),
      makeTrack('scarfTail', 'rotY', [0, 0.5, 1], [0, -0.85, 0], 'smoothstep'),
      makeTrack('tail', 'rotY', [0, 0.5, 1], [0, -0.7, 0], 'smoothstep'),
    ],
  },

  'buzz-loop': {
    name: 'buzz-loop',
    durationSec: 1.4,
    loop: false,
    tracks: [
      makeTrack('hips', 'posX', [0, 0.25, 0.5, 0.75, 1], [0, 0.22, 0, -0.22, 0], 'easeInOutSine'),
      makeTrack('hips', 'posY', [0, 0.25, 0.5, 0.75, 1], [0, 0.18, 0.05, 0.18, 0], 'easeInOutSine'),
      makeTrack('hips', 'posZ', [0, 0.25, 0.5, 0.75, 1], [0, 0.14, 0, -0.12, 0], 'easeInOutSine'),
      makeTrack('hips', 'rotY', [0, 0.25, 0.5, 0.75, 1], [0, 0.55, 0, -0.55, 0], 'easeInOutSine'),
      makeTrack('hips', 'rotZ', [0, 0.25, 0.75, 1], [0, -0.28, 0.28, 0], 'easeInOutSine'),
      makeTrack('head', 'rotX', [0, 0.5, 1], [0, -0.18, 0], 'easeInOutSine'),
    ],
  },

  surprised: {
    name: 'surprised',
    durationSec: 1.8,
    loop: false,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.14, 0.3, 0.85, 1], [0, 0.16, 0.04, 0.02, 0], 'easeOutBack'),
      makeTrack('leftArm', 'rotZ', [0, 0.16, 0.82, 1], [0, -1.45, -1.35, 0], 'easeOutBack'),
      makeTrack('rightArm', 'rotZ', [0, 0.16, 0.82, 1], [0, 1.45, 1.35, 0], 'easeOutBack'),
      makeTrack('head', 'rotX', [0, 0.16, 0.82, 1], [0, -0.18, -0.12, 0], 'smoothstep'),
      makeTrack('leftEar', 'rotZ', [0, 0.15, 0.82, 1], [0, -0.24, -0.2, 0], 'easeOutBack'),
      makeTrack('rightEar', 'rotZ', [0, 0.15, 0.82, 1], [0, 0.24, 0.2, 0], 'easeOutBack'),
      makeTrack('mouth', 'scaleY', [0, 0.16, 0.82, 1], [0, 0.9, 0.8, 0], 'smoothstep'),
    ],
  },

  freeze: {
    name: 'freeze',
    durationSec: 2.2,
    loop: false,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.12, 0.24, 0.86, 1], [0, 0.18, 0.03, 0.03, 0], 'easeOutBack'),
      makeTrack('spine', 'rotX', [0, 0.15, 0.85, 1], [0, -0.12, -0.12, 0], 'smoothstep'),
      makeTrack('leftArm', 'rotZ', [0, 0.14, 0.86, 1], [0, -1.55, -1.55, 0], 'easeOutBack'),
      makeTrack('rightArm', 'rotZ', [0, 0.14, 0.86, 1], [0, 1.55, 1.55, 0], 'easeOutBack'),
      makeTrack('head', 'rotZ', [0, 0.22, 0.34, 0.46, 0.58, 0.7, 0.86, 1], [0, 0.05, -0.05, 0.05, -0.05, 0.04, 0, 0], 'linear'),
      makeTrack('mouth', 'scaleY', [0, 0.14, 0.86, 1], [0, 1.0, 1.0, 0], 'smoothstep'),
    ],
  },

  giggle: {
    name: 'giggle',
    durationSec: 2.0,
    loop: false,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1], [0, 0.07, 0, 0.08, 0, 0.07, 0, 0], 'easeInOutSine'),
      makeTrack('spine', 'rotZ', [0, 0.2, 0.4, 0.6, 0.8, 1], [0, 0.11, -0.11, 0.11, -0.11, 0], 'easeInOutSine'),
      makeTrack('head', 'rotZ', [0, 0.2, 0.4, 0.6, 0.8, 1], [0, -0.14, 0.14, -0.14, 0.14, 0], 'easeInOutSine'),
      makeTrack('rightArm', 'rotX', [0, 0.18, 0.82, 1], [0, -1.1, -1.1, 0], 'smoothstep'),
      makeTrack('rightArm', 'rotZ', [0, 0.18, 0.82, 1], [0, 0.45, 0.45, 0], 'smoothstep'),
      makeTrack('tail', 'rotY', [0, 0.2, 0.4, 0.6, 0.8, 1], [0, 0.65, -0.65, 0.65, -0.65, 0], 'easeInOutSine'),
    ],
  },

  'stack-base': {
    name: 'stack-base',
    durationSec: 2.4,
    loop: false,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.2, 0.82, 1], [0, -0.05, -0.05, 0], 'smoothstep'),
      makeTrack('leftArm', 'rotZ', [0, 0.22, 0.82, 1], [0, -1.75, -1.75, 0], 'easeOutBack'),
      makeTrack('rightArm', 'rotZ', [0, 0.22, 0.82, 1], [0, 1.75, 1.75, 0], 'easeOutBack'),
      makeTrack('head', 'rotX', [0, 0.22, 0.82, 1], [0, -0.34, -0.34, 0], 'smoothstep'),
      makeTrack('tail', 'rotY', [0, 0.3, 0.6, 0.85, 1], [0, 0.45, -0.45, 0.35, 0], 'easeInOutSine'),
    ],
  },

  'stack-top': {
    name: 'stack-top',
    durationSec: 2.4,
    loop: false,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.2, 0.45, 0.72, 0.88, 1], [0, 0.26, 0.32, 0.28, 0.12, 0], 'easeOutBack'),
      makeTrack('hips', 'rotZ', [0, 0.3, 0.55, 0.78, 1], [0, 0.08, -0.08, 0.06, 0], 'easeInOutSine'),
      makeTrack('leftArm', 'rotZ', [0, 0.22, 0.82, 1], [0, -2.1, -2.1, 0], 'easeOutBack'),
      makeTrack('rightArm', 'rotZ', [0, 0.22, 0.82, 1], [0, 2.1, 2.1, 0], 'easeOutBack'),
      makeTrack('head', 'rotX', [0, 0.22, 0.82, 1], [0, -0.42, -0.42, 0], 'smoothstep'),
    ],
  },

  'share-honey': {
    name: 'share-honey',
    durationSec: 2.4,
    loop: false,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.25, 0.5, 0.75, 1], [0, 0.06, 0, 0.06, 0], 'easeInOutSine'),
      makeTrack('spine', 'rotX', [0, 0.25, 0.75, 1], [0, 0.14, 0.14, 0], 'smoothstep'),
      makeTrack('rightArm', 'rotX', [0, 0.22, 0.52, 0.78, 1], [0, -0.95, -1.2, -0.95, 0], 'smoothstep'),
      makeTrack('leftArm', 'rotZ', [0, 0.25, 0.75, 1], [0, 0.75, 0.75, 0], 'easeOutBack'),
      makeTrack('head', 'rotX', [0, 0.2, 0.4, 0.6, 0.8, 1], [0, 0.12, -0.08, 0.12, -0.08, 0], 'easeInOutSine'),
      makeTrack('tail', 'rotY', [0, 0.25, 0.5, 0.75, 1], [0, 0.55, -0.55, 0.55, 0], 'easeInOutSine'),
    ],
  },

  cheer: {
    name: 'cheer',
    durationSec: 1.9,
    loop: false,
    tracks: [
      makeTrack('hips', 'posY', [0, 0.22, 0.44, 0.66, 0.88, 1], [0, 0.15, 0, 0.14, 0, 0], 'easeOutBack'),
      makeTrack('leftArm', 'rotZ', [0, 0.18, 0.5, 0.82, 1], [0, -2.0, -1.6, -2.0, 0], 'easeOutBack'),
      makeTrack('rightArm', 'rotZ', [0, 0.18, 0.5, 0.82, 1], [0, 2.0, 1.6, 2.0, 0], 'easeOutBack'),
      makeTrack('head', 'rotZ', [0, 0.25, 0.55, 0.82, 1], [0, 0.12, -0.12, 0.1, 0], 'easeInOutSine'),
      makeTrack('tail', 'rotY', [0, 0.25, 0.5, 0.75, 1], [0, 0.55, -0.55, 0.55, 0], 'easeInOutSine'),
    ],
  },
};

/**
 * Resolves the default action clip for a character rig template when no explicit actionClip is configured.
 */
export function resolveDefaultActionClip(
  template: CharacterRigTemplate,
  explicitClip?: CharacterActionClip,
): CharacterActionClip {
  if (explicitClip) return explicitClip;
  if (template === 'buzzy' || template === 'bee') return 'buzz-loop';
  if (template === 'momo' || template === 'cat') return 'spin';
  if (template === 'pip' || template === 'bear') return 'hop';
  if (template === 'bunny') return 'hop';
  if (template === 'fox') return 'wave';
  return 'wave';
}

const BONE_LIST: ReadonlyArray<keyof CharacterRigBones> = [
  'root',
  'hips',
  'spine',
  'chest',
  'head',
  'leftEar',
  'rightEar',
  'snout',
  'leftEye',
  'rightEye',
  'leftEyelid',
  'rightEyelid',
  'mouth',
  'leftArm',
  'leftForearm',
  'rightArm',
  'rightForearm',
  'leftLeg',
  'rightLeg',
  'scarf',
  'scarfTail',
  'tail',
  'tailMid',
  'tailTip',
  'leftWing',
  'rightWing',
  'antennae',
  'propMount',
];

const BONE_INDEX = new Map<keyof CharacterRigBones, number>(
  BONE_LIST.map((name, idx) => [name, idx]),
);

const CHANNELS_PER_BONE = 8; // rotX, rotY, rotZ, posX, posY, posZ, scaleX, scaleY
const CHANNEL_OFFSET: Record<BoneChannel, number> = {
  rotX: 0,
  rotY: 1,
  rotZ: 2,
  posX: 3,
  posY: 4,
  posZ: 5,
  scaleX: 6,
  scaleY: 7,
};

/**
 * GC-friendly Keyframe Interpolation & Cross-Fade Blending Animator.
 * Evaluates typed Float32Array keyframe tracks into pre-allocated scratch buffers
 * and applies blended transforms directly to a ProceduralCharacterRig's bone hierarchy.
 */
export class KeyframeRigAnimator {
  private currentClip: KeyframeClip = RIG_KEYFRAME_CLIPS.idle;
  private currentTimeSec = 0;

  private prevClip: KeyframeClip | null = null;
  private prevTimeSec = 0;
  private fadeElapsedSec = 0;
  private fadeDurationSec = 0;

  private totalTimeSec = 0;
  private readonly defaultActionClip: CharacterActionClip;
  private readonly isBee: boolean;

  // Pre-allocated GC-free scratch buffers for current and previous clip evaluation
  private readonly currBuf = new Float32Array(BONE_LIST.length * CHANNELS_PER_BONE);
  private readonly prevBuf = new Float32Array(BONE_LIST.length * CHANNELS_PER_BONE);

  constructor(template: CharacterRigTemplate, explicitActionClip?: CharacterActionClip) {
    this.defaultActionClip = resolveDefaultActionClip(template, explicitActionClip);
    this.isBee = template === 'buzzy' || template === 'bee';
  }

  getActiveClipName(): RigClipName {
    return this.currentClip.name;
  }

  getFadeWeight(): number {
    if (!this.prevClip || this.fadeDurationSec <= 0) return 1;
    const t = Math.min(1, this.fadeElapsedSec / this.fadeDurationSec);
    return applyEasing(t, 'smoothstep');
  }

  /**
   * Smoothly cross-fades from the active clip into `clipName` over `fadeDurationSec`.
   */
  crossFadeTo(clipName: RigClipName, fadeDurationSec = 0.22): void {
    const next = RIG_KEYFRAME_CLIPS[clipName] ?? RIG_KEYFRAME_CLIPS.idle;
    if (next.name === this.currentClip.name && !this.prevClip) {
      return;
    }
    this.prevClip = this.currentClip;
    this.prevTimeSec = this.currentTimeSec;
    this.currentClip = next;
    this.currentTimeSec = 0;
    this.fadeElapsedSec = 0;
    this.fadeDurationSec = Math.max(0.01, fadeDurationSec);
  }

  private sampleClipInto(clip: KeyframeClip, timeSec: number, out: Float32Array): void {
    out.fill(0);
    const dur = Math.max(0.001, clip.durationSec);
    const u = clip.loop ? (timeSec % dur) / dur : Math.min(1, timeSec / dur);
    for (let i = 0; i < clip.tracks.length; i += 1) {
      const track = clip.tracks[i]!;
      const bIdx = BONE_INDEX.get(track.bone);
      if (bIdx === undefined) continue;
      const cOff = CHANNEL_OFFSET[track.channel];
      out[bIdx * CHANNELS_PER_BONE + cOff] = evaluateTrack(track, u);
    }
  }

  /**
   * Synchronizes the active keyframe clip with `CharacterFSM`'s current state & story beat,
   * advances timers, blends cross-fades, and writes bone transforms onto `rig`.
   */
  update(
    deltaSec: number,
    rig: ProceduralCharacterRig,
    fsmPose: CharacterMotionPose,
  ): void {
    const dt = Math.min(Math.max(deltaSec, 0), 0.1);
    this.totalTimeSec += dt;

    // Select target clip from CharacterFSM state
    let desiredClip: RigClipName = 'idle';
    if (fsmPose.state === 'action') {
      desiredClip = this.defaultActionClip;
    } else if (fsmPose.state === 'story-sequence') {
      desiredClip = fsmPose.storyBeat ?? 'cheer';
    }

    if (desiredClip !== this.currentClip.name) {
      this.crossFadeTo(desiredClip, desiredClip === 'idle' ? 0.26 : 0.16);
    }

    this.currentTimeSec += dt;
    if (this.prevClip) {
      this.prevTimeSec += dt;
      this.fadeElapsedSec += dt;
      if (this.fadeElapsedSec >= this.fadeDurationSec) {
        this.prevClip = null;
        this.fadeElapsedSec = 0;
        this.fadeDurationSec = 0;
      }
    }

    this.sampleClipInto(this.currentClip, this.currentTimeSec, this.currBuf);
    const blend = this.getFadeWeight();
    if (this.prevClip && blend < 1) {
      this.sampleClipInto(this.prevClip, this.prevTimeSec, this.prevBuf);
    }

    // Apply blended channels onto each bone starting from captured restPose
    for (let i = 0; i < BONE_LIST.length; i += 1) {
      const boneKey = BONE_LIST[i]!;
      const bone = rig.bones[boneKey];
      if (!bone) continue;
      const rest = rig.restPose.get(boneKey);
      if (!rest) continue;

      const base = i * CHANNELS_PER_BONE;
      let rX = this.currBuf[base]!;
      let rY = this.currBuf[base + 1]!;
      let rZ = this.currBuf[base + 2]!;
      let pX = this.currBuf[base + 3]!;
      let pY = this.currBuf[base + 4]!;
      let pZ = this.currBuf[base + 5]!;
      let sX = this.currBuf[base + 6]!;
      let sY = this.currBuf[base + 7]!;

      if (this.prevClip && blend < 1) {
        const inv = 1 - blend;
        rX = this.prevBuf[base]! * inv + rX * blend;
        rY = this.prevBuf[base + 1]! * inv + rY * blend;
        rZ = this.prevBuf[base + 2]! * inv + rZ * blend;
        pX = this.prevBuf[base + 3]! * inv + pX * blend;
        pY = this.prevBuf[base + 4]! * inv + pY * blend;
        pZ = this.prevBuf[base + 5]! * inv + pZ * blend;
        sX = this.prevBuf[base + 6]! * inv + sX * blend;
        sY = this.prevBuf[base + 7]! * inv + sY * blend;
      }

      bone.rotation.set(rest.rotation[0] + rX, rest.rotation[1] + rY, rest.rotation[2] + rZ);
      bone.position.set(rest.position[0] + pX, rest.position[1] + pY, rest.position[2] + pZ);
      bone.scale.set(1 + sX, 1 + sY, 1 + sX * 0.5);
    }

    // Real 3D eyelid blinking synced to CharacterFSM blinkFactor [0 = open, 1 = closed]
    const blink = Math.max(0, Math.min(1, fsmPose.blinkFactor));
    const lidRotX = -1.48 + blink * 1.66; // -1.48 tucked cleanly open -> +0.18 fully closed
    rig.bones.leftEyelid.rotation.x = lidRotX;
    rig.bones.rightEyelid.rotation.x = lidRotX;

    // High-frequency translucent wing flutter + gentle hover bob for Buzzy / Bee
    if (this.isBee) {
      const wingFreq = fsmPose.state === 'idle' ? 32 : 48;
      const flap = Math.sin(this.totalTimeSec * wingFreq) * 0.62;
      if (rig.bones.leftWing) {
        rig.bones.leftWing.rotation.z = 0.45 + flap;
      }
      if (rig.bones.rightWing) {
        rig.bones.rightWing.rotation.z = -0.45 - flap;
      }
      const hoverY = Math.sin(this.totalTimeSec * 3.4) * 0.055;
      rig.bones.hips.position.y += hoverY;
    }
  }
}
