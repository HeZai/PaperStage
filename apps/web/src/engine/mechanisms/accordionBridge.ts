import type { AccordionBridgeMechanism } from '@paperstage/schema';
import {
  computeBasePose,
  type BaseMechanismPose,
  type MechanismController,
} from './types.ts';

export interface AccordionFoldSegment {
  index: number;
  x: number;
  y: number;
  z: number;
  slopeZ: number;
  segmentWidth: number;
  isPeak: boolean;
}

export interface AccordionBridgePose extends BaseMechanismPose {
  /** Computed pleated zigzag bridge segments spanning from leftAnchor to rightAnchor */
  segments: AccordionFoldSegment[];
  /** Current peak arch height above the spine */
  currentArchHeight: number;
  /** Current horizontal span */
  currentSpanWidth: number;
}

/**
 * Multi-fold zigzag accordion bridge controller spanning across the center spine
 * between left and right pages.
 */
export class AccordionBridgeController
  implements MechanismController<AccordionBridgeMechanism, AccordionBridgePose>
{
  readonly spec: AccordionBridgeMechanism;
  readonly type = 'accordion-bridge' as const;

  constructor(spec: AccordionBridgeMechanism) {
    this.spec = spec;
  }

  update(openProgress: number, interactProgress = 0): AccordionBridgePose {
    const base = computeBasePose(this.spec, openProgress, interactProgress);
    const { unfold, interact } = base;

    const foldCount = Math.max(2, this.spec.folds);
    const leftX = this.spec.leftAnchor[0];
    const leftZ = this.spec.leftAnchor[1];
    const rightX = this.spec.rightAnchor[0];
    const rightZ = this.spec.rightAnchor[1];

    const spanFromAnchors = Math.hypot(rightX - leftX, rightZ - leftZ);
    const effectiveSpan = spanFromAnchors > 0.05 ? spanFromAnchors : this.spec.spanWidth;
    const currentSpanWidth = effectiveSpan * (0.2 + 0.8 * unfold);

    // Gentle celebratory bounce when interacted with
    const bounce = 1 + Math.sin(interact * Math.PI) * 0.14;
    const currentArchHeight = this.spec.archHeight * unfold * bounce;

    const segmentWidth = currentSpanWidth / foldCount;
    const segments: AccordionFoldSegment[] = [];

    for (let i = 0; i < foldCount; i += 1) {
      const t = (i + 0.5) / foldCount;
      const x = leftX + (rightX - leftX) * t;
      const z = leftZ + (rightZ - leftZ) * t;

      // Smooth bridge arch envelope + crisp accordion zigzag pleat elevation
      const archEnv = Math.sin(t * Math.PI);
      const isPeak = i % 2 === 0;
      const pleatHeight = (isPeak ? 0.06 : -0.02) * unfold * (0.4 + 0.6 * archEnv);
      const y = 0.03 + archEnv * currentArchHeight + Math.max(0, pleatHeight);

      // Alternating accordion pleat tilt combined with bridge arch derivative
      const archSlope = Math.cos(t * Math.PI) * 0.42 * unfold;
      const zigzagTilt = (isPeak ? 0.18 : -0.18) * unfold;
      const slopeZ = archSlope + zigzagTilt;

      segments.push({
        index: i,
        x: x - this.spec.position[0],
        y,
        z: z - this.spec.position[2],
        slopeZ,
        segmentWidth,
        isPeak,
      });
    }

    return {
      ...base,
      segments,
      currentArchHeight,
      currentSpanWidth,
    };
  }
}
