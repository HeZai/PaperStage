import type { FlapMechanism } from '@paperstage/schema';
import {
  computeBasePose,
  stepSpring,
  type BaseMechanismPose,
  type MechanismController,
  type SpringState,
} from './types.ts';

export interface FlapPose extends BaseMechanismPose {
  /** Pivot offset relative to mechanism center [x, y, z] */
  hingePivot: [number, number, number];
  /** Leaf mesh offset relative to hinge pivot [x, y, z] */
  leafOffset: [number, number, number];
  /** Euler rotation [rx, ry, rz] applied at the hinge pivot */
  hingeRotation: [number, number, number];
  /** Current swing angle in radians (0 = closed, maxOpenAngleRad = fully open) */
  openAngleRad: number;
  /** Visibility factor [0, 1] for the underneath reveal illustration */
  revealOpacity: number;
}

/**
 * Interactive lift-the-flap cardstock controller (doors, windows, fridge doors, flower petals).
 * Supports all 4 hinge edges and tactile spring physics.
 */
export class FlapController implements MechanismController<FlapMechanism, FlapPose> {
  readonly spec: FlapMechanism;
  readonly type = 'flap' as const;
  private spring: SpringState = { value: 0, velocity: 0 };

  constructor(spec: FlapMechanism) {
    this.spec = spec;
  }

  /** Advances internal spring toward `targetInteract` ∈ [0, 1] and returns new interactProgress */
  stepPhysics(targetInteract: number, deltaSeconds: number): number {
    this.spring = stepSpring(this.spring, targetInteract, deltaSeconds, {
      stiffness: 185,
      damping: 16,
      min: 0,
      max: 1,
    });
    return this.spring.value;
  }

  getSpringState(): SpringState {
    return { ...this.spring };
  }

  setSpringValue(value: number): void {
    this.spring = { value: Math.max(0, Math.min(1, value)), velocity: 0 };
  }

  update(openProgress: number, interactProgress = 0): FlapPose {
    const base = computeBasePose(this.spec, openProgress, interactProgress);
    const { unfold, interact } = base;

    const maxRad = (this.spec.maxOpenAngleDeg * Math.PI) / 180;
    // Slight inviting resting peek (6 deg) once spread is unfolded, swinging smoothly to maxRad on interaction
    const restPeekRad = unfold * 0.1;
    const openAngleRad = restPeekRad + interact * Math.max(0, maxRad - restPeekRad) * unfold;

    const halfW = this.spec.width / 2;
    const halfH = this.spec.height / 2;

    let hingePivot: [number, number, number];
    let leafOffset: [number, number, number];
    let hingeRotation: [number, number, number];

    switch (this.spec.hingeEdge) {
      case 'left':
        hingePivot = [-halfW, 0.025, 0];
        leafOffset = [halfW, 0.015, 0];
        hingeRotation = [0, 0, openAngleRad];
        break;
      case 'right':
        hingePivot = [halfW, 0.025, 0];
        leafOffset = [-halfW, 0.015, 0];
        hingeRotation = [0, 0, -openAngleRad];
        break;
      case 'top':
        hingePivot = [0, 0.025, -halfH];
        leafOffset = [0, 0.015, halfH];
        hingeRotation = [-openAngleRad, 0, 0];
        break;
      case 'bottom':
        hingePivot = [0, 0.025, halfH];
        leafOffset = [0, 0.015, -halfH];
        hingeRotation = [openAngleRad, 0, 0];
        break;
    }

    return {
      ...base,
      hingePivot,
      leafOffset,
      hingeRotation,
      openAngleRad,
      revealOpacity: Math.min(1, interact * 1.4) * unfold,
    };
  }
}
