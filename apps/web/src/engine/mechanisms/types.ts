import type { MechanismSpec } from '@paperstage/schema';
import { clamp01, computeMechanismUnfold } from '../pageCurve.ts';

export interface SpringState {
  value: number;
  velocity: number;
}

export interface SpringConfig {
  stiffness?: number;
  damping?: number;
  min?: number;
  max?: number;
}

/**
 * Semi-implicit Euler damped spring step for tactile cardstock feel.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  deltaSeconds: number,
  config: SpringConfig = {},
): SpringState {
  const dt = Math.min(Math.max(deltaSeconds, 0), 0.05);
  const stiffness = config.stiffness ?? 170;
  const damping = config.damping ?? 18;
  const min = config.min ?? 0;
  const max = config.max ?? 1;

  const displacement = state.value - target;
  const force = -stiffness * displacement - damping * state.velocity;
  let velocity = state.velocity + force * dt;
  let value = state.value + velocity * dt;

  if (value < min) {
    value = min;
    if (velocity < 0) velocity = 0;
  } else if (value > max) {
    value = max;
    if (velocity > 0) velocity = 0;
  }

  // Snap cleanly when settled
  if (Math.abs(value - target) < 0.0005 && Math.abs(velocity) < 0.002) {
    value = target;
    velocity = 0;
  }

  return { value, velocity };
}

export interface BaseMechanismPose {
  visible: boolean;
  unfold: number;
  interact: number;
  rotationYRad: number;
}

/**
 * Unified math-driven controller contract implemented by all 6 mechanism types.
 */
export interface MechanismController<
  TSpec extends MechanismSpec = MechanismSpec,
  TPose extends BaseMechanismPose = BaseMechanismPose,
> {
  readonly spec: TSpec;
  readonly type: TSpec['type'];
  update(openProgress: number, interactProgress?: number): TPose;
}

export function computeBasePose(
  spec: MechanismSpec,
  openProgress: number,
  interactProgress = 0,
): BaseMechanismPose {
  const unfold = computeMechanismUnfold(
    openProgress,
    spec.unfoldStart,
    spec.unfoldEnd,
  );
  return {
    visible: unfold > 0.012,
    unfold,
    interact: clamp01(interactProgress),
    rotationYRad: (spec.rotationYDeg * Math.PI) / 180,
  };
}
