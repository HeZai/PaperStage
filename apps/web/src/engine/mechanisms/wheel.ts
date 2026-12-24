import type { WheelMechanism } from '@paperstage/schema';
import {
  computeBasePose,
  type BaseMechanismPose,
  type MechanismController,
} from './types.ts';

export interface WheelPose extends BaseMechanismPose {
  /** Pitch angle raising the wheel from flat (-π/2) to upright (0) */
  standRotationX: number;
  /** Current dial spin angle around local Z axis (radians) */
  spinAngleRad: number;
  /** Nearest discrete detent index ∈ [0, segments - 1] */
  activeSegmentIndex: number;
  /** Exact snapped angle for the active detent (radians) */
  snappedAngleRad: number;
}

/**
 * Interactive rotatable circular cardstock dial with smooth angular drag and detent snapping.
 */
export class WheelController implements MechanismController<WheelMechanism, WheelPose> {
  readonly spec: WheelMechanism;
  readonly type = 'wheel' as const;

  constructor(spec: WheelMechanism) {
    this.spec = spec;
  }

  /** Snaps an arbitrary normalized interactProgress ∈ [0, 1] to the nearest detent progress */
  snapProgressToDetent(interactProgress: number): number {
    const segments = Math.max(2, this.spec.segments);
    const wrapped = ((interactProgress % 1) + 1) % 1;
    const idx = Math.round(wrapped * segments) % segments;
    return idx / segments;
  }

  /** Computes the nearest detent index for a given interactProgress ∈ [0, 1] */
  getSegmentIndex(interactProgress: number): number {
    const segments = Math.max(2, this.spec.segments);
    const wrapped = ((interactProgress % 1) + 1) % 1;
    return Math.round(wrapped * segments) % segments;
  }

  /** Advances to the next detent step (ideal for single-tap on iPad) */
  nextDetentProgress(currentProgress: number): number {
    const segments = Math.max(2, this.spec.segments);
    const currentIdx = this.getSegmentIndex(currentProgress);
    return ((currentIdx + 1) % segments) / segments;
  }

  update(openProgress: number, interactProgress = 0): WheelPose {
    const base = computeBasePose(this.spec, openProgress, interactProgress);
    const { unfold, interact } = base;

    const standRotationX = -(Math.PI / 2) * (1 - unfold);
    const initialRad = (this.spec.initialAngleDeg * Math.PI) / 180;
    const fullTurnRad = (this.spec.stepAngleDeg * this.spec.segments * Math.PI) / 180;
    const spinAngleRad = initialRad + interact * fullTurnRad * unfold;

    const activeSegmentIndex = this.getSegmentIndex(interact);
    const stepRad = (this.spec.stepAngleDeg * Math.PI) / 180;
    const snappedAngleRad = initialRad + activeSegmentIndex * stepRad;

    return {
      ...base,
      standRotationX,
      spinAngleRad,
      activeSegmentIndex,
      snappedAngleRad,
    };
  }
}
