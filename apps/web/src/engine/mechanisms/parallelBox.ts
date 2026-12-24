import type { ParallelBoxMechanism } from '@paperstage/schema';
import {
  computeBasePose,
  type BaseMechanismPose,
  type MechanismController,
} from './types.ts';

export interface ParallelStageLayerPose {
  id: 'background' | 'midground' | 'foreground';
  zOffset: number;
  height: number;
  width: number;
  shearX: number;
}

export interface ParallelBoxPose extends BaseMechanismPose {
  /** Current raised height of the parallelogram box */
  currentHeight: number;
  /** Horizontal parallelogram shear as box folds flat */
  shearX: number;
  /** Support strut tilt angle in radians (0 = vertical upright, π/2 = flat) */
  strutTiltZ: number;
  /** Top plate / lid elevation including optional interactive pop */
  lidElevationY: number;
  /** Optional interactive lid tilt angle (radians) */
  lidTiltX: number;
  /** Foreground / midground / background theatrical cardstock layers */
  layers: [ParallelStageLayerPose, ParallelStageLayerPose, ParallelStageLayerPose];
}

/**
 * Parallel-box pop-up controller producing genuine foreground / midground / background
 * theatrical cardstock stage depth via 90-degree parallelogram linkage math.
 */
export class ParallelBoxController
  implements MechanismController<ParallelBoxMechanism, ParallelBoxPose>
{
  readonly spec: ParallelBoxMechanism;
  readonly type = 'parallel-box' as const;

  constructor(spec: ParallelBoxMechanism) {
    this.spec = spec;
  }

  update(openProgress: number, interactProgress = 0): ParallelBoxPose {
    const base = computeBasePose(this.spec, openProgress, interactProgress);
    const { unfold, interact } = base;

    const theta = (Math.PI / 2) * unfold; // 0 = flat, π/2 = upright
    const currentHeight = Math.max(0.015, this.spec.height * Math.sin(theta));
    const shearX = Math.cos(theta) * this.spec.strutLength * 0.72 + this.spec.offsetX;
    const strutTiltZ = -(Math.PI / 2 - theta);

    const lidPop = Math.sin(interact * Math.PI) * 0.12 * unfold;
    const lidElevationY = currentHeight + 0.025 + lidPop;
    const lidTiltX = -interact * 0.48 * unfold;

    const halfD = this.spec.depth * 0.5;
    const layers: [ParallelStageLayerPose, ParallelStageLayerPose, ParallelStageLayerPose] = [
      {
        id: 'background',
        zOffset: -halfD + this.spec.offsetZ,
        height: currentHeight * 1.18,
        width: this.spec.width * 1.06,
        shearX: shearX * 0.85,
      },
      {
        id: 'midground',
        zOffset: this.spec.offsetZ,
        height: currentHeight,
        width: this.spec.width,
        shearX,
      },
      {
        id: 'foreground',
        zOffset: halfD + this.spec.offsetZ,
        height: currentHeight * 0.74,
        width: this.spec.width * 0.92,
        shearX: shearX * 1.1,
      },
    ];

    return {
      ...base,
      currentHeight,
      shearX,
      strutTiltZ,
      lidElevationY,
      lidTiltX,
      layers,
    };
  }
}
