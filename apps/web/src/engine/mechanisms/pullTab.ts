import type { PullTabMechanism } from '@paperstage/schema';
import {
  computeBasePose,
  type BaseMechanismPose,
  type MechanismController,
} from './types.ts';

export interface PullTabPose extends BaseMechanismPose {
  /** Current world-local offset of the pull-tab strip [x, y, z] */
  tabOffset: [number, number, number];
  /** Normalized directional unit vector [dx, dz] in the page plane */
  axisVector: [number, number];
  /** Scalar displacement along the pull axis */
  travelOffset: number;
  /** Linked offset that can drive a target character or mechanism */
  linkedDelta: [number, number, number];
  /** Subtle pulsing affordance amplitude when idle */
  handleHintOffset: number;
}

/**
 * Interactive cardstock pull-tab strip controller along X or Z (page Y) axis.
 */
export class PullTabController
  implements MechanismController<PullTabMechanism, PullTabPose>
{
  readonly spec: PullTabMechanism;
  readonly type = 'pull-tab' as const;

  constructor(spec: PullTabMechanism) {
    this.spec = spec;
  }

  getAxisVector(): [number, number] {
    switch (this.spec.direction) {
      case 'right':
        return [1, 0];
      case 'left':
        return [-1, 0];
      case 'up':
        return [0, -1];
      case 'down':
        return [0, 1];
    }
  }

  /**
   * Projects a pointer drag delta in world/page space onto the pull-tab's travel axis,
   * returning the resulting interactProgress clamped to [0, 1].
   */
  projectDragToProgress(startProgress: number, deltaX: number, deltaZ: number): number {
    const [ax, az] = this.getAxisVector();
    const projected = deltaX * ax + deltaZ * az;
    const next = startProgress + projected / Math.max(0.05, this.spec.travelDistance);
    return Math.max(0, Math.min(1, next));
  }

  update(openProgress: number, interactProgress = 0): PullTabPose {
    const base = computeBasePose(this.spec, openProgress, interactProgress);
    const { unfold, interact } = base;

    const axisVector = this.getAxisVector();
    const travelOffset = interact * this.spec.travelDistance * unfold;
    const tabOffset: [number, number, number] = [
      axisVector[0] * travelOffset,
      0.04 * unfold,
      axisVector[1] * travelOffset,
    ];

    // Linked scene element / character glides smoothly along the path (1.6x travel for expressive reveal)
    const linkedScale = 1.6;
    const linkedDelta: [number, number, number] = [
      axisVector[0] * travelOffset * linkedScale,
      Math.sin(interact * Math.PI) * 0.08 * unfold,
      axisVector[1] * travelOffset * linkedScale,
    ];

    const handleHintOffset = (1 - interact) * 0.04 * unfold;

    return {
      ...base,
      tabOffset,
      axisVector,
      travelOffset,
      linkedDelta,
      handleHintOffset,
    };
  }
}
