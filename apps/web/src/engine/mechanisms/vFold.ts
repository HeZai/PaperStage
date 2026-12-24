import type { VFoldMechanism } from '@paperstage/schema';
import {
  computeBasePose,
  type BaseMechanismPose,
  type MechanismController,
} from './types.ts';

export interface VFoldPose extends BaseMechanismPose {
  /** Pitch rotation bringing the V-fold from flat (-π/2) to upright (0) */
  liftRotationX: number;
  /** Left wing yaw angle around the vertical center crease (radians) */
  leftWingYaw: number;
  /** Right wing yaw angle around the vertical center crease (radians) */
  rightWingYaw: number;
  /** Peak elevation of the center crease above the page surface */
  peakHeight: number;
  /** Subtle interactive bounce/breathe offset (e.g. when tapped or linked to pull-tab) */
  accentLiftY: number;
  /** Crease offset along Z */
  creaseOffsetZ: number;
}

/**
 * Hinged V-fold pop-up controller (beds, cottages, trees, bunting arches).
 * Smoothly rises along the center spine crease as `openProgress` goes 0 -> 1.
 */
export class VFoldController implements MechanismController<VFoldMechanism, VFoldPose> {
  readonly spec: VFoldMechanism;
  readonly type = 'v-fold' as const;

  constructor(spec: VFoldMechanism) {
    this.spec = spec;
  }

  update(openProgress: number, interactProgress = 0): VFoldPose {
    const base = computeBasePose(this.spec, openProgress, interactProgress);
    const { unfold, interact } = base;

    const foldRad = (this.spec.foldAngleDeg * Math.PI) / 180;
    // At unfold=0, wings lie completely flat against the page (-π/2).
    // At unfold=1, wings stand upright (0) with crisp V-angle symmetry.
    const liftRotationX = -(Math.PI / 2) * (1 - unfold);

    // Half-spread angle forms the architectural V-tent; interacts with gentle bloom
    const halfSpread = (Math.PI - foldRad) * 0.42 * unfold * (1 - interact * 0.14);
    const leftWingYaw = halfSpread;
    const rightWingYaw = -halfSpread;

    const peakHeight = this.spec.height * Math.sin((Math.PI / 2) * unfold);
    const accentLiftY = Math.sin(interact * Math.PI) * 0.08 * unfold;

    return {
      ...base,
      liftRotationX,
      leftWingYaw,
      rightWingYaw,
      peakHeight,
      accentLiftY,
      creaseOffsetZ: this.spec.creaseOffset,
    };
  }
}
