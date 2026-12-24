import { describe, expect, it } from 'vitest';
import type {
  AccordionBridgeMechanism,
  FlapMechanism,
  ParallelBoxMechanism,
  PullTabMechanism,
  VFoldMechanism,
  WheelMechanism,
} from '@paperstage/schema';
import {
  AccordionBridgeController,
  createMechanismController,
  FlapController,
  ParallelBoxController,
  PullTabController,
  VFoldController,
  WheelController,
} from '../index.ts';

const vFoldSpec: VFoldMechanism = {
  id: 'test-vfold',
  type: 'v-fold',
  label: 'Test Bed',
  side: 'center',
  position: [0, 0, -0.3],
  rotationYDeg: 0,
  color: '#E7B076',
  unfoldStart: 0,
  unfoldEnd: 1,
  foldAngleDeg: 90,
  creaseOffset: 0,
  width: 1.6,
  height: 1.3,
  depth: 0.9,
  anchor: [0, -0.3],
};

const parallelBoxSpec: ParallelBoxMechanism = {
  id: 'test-box',
  type: 'parallel-box',
  label: 'Test Kitchen',
  side: 'center',
  position: [0, 0, -0.2],
  rotationYDeg: 0,
  color: '#E8B67D',
  unfoldStart: 0,
  unfoldEnd: 1,
  width: 1.8,
  height: 1.1,
  depth: 0.9,
  strutLength: 0.85,
  offsetX: 0,
  offsetZ: 0,
};

const flapSpec: FlapMechanism = {
  id: 'test-flap',
  type: 'flap',
  label: 'Test Window',
  side: 'right',
  position: [1.5, 0, 0.3],
  rotationYDeg: 0,
  color: '#A5C7D4',
  unfoldStart: 0,
  unfoldEnd: 1,
  hingeEdge: 'left',
  width: 0.9,
  height: 0.8,
  maxOpenAngleDeg: 140,
};

const pullTabSpec: PullTabMechanism = {
  id: 'test-pull',
  type: 'pull-tab',
  label: 'Test Path',
  side: 'right',
  position: [1.4, 0, 0.7],
  rotationYDeg: 0,
  color: '#F2C55C',
  unfoldStart: 0,
  unfoldEnd: 1,
  direction: 'right',
  travelDistance: 0.7,
  tabWidth: 0.75,
  tabHeight: 0.45,
};

const wheelSpec: WheelMechanism = {
  id: 'test-wheel',
  type: 'wheel',
  label: 'Test Dial',
  side: 'center',
  position: [0, 0, -0.3],
  rotationYDeg: 0,
  color: '#F3C876',
  unfoldStart: 0,
  unfoldEnd: 1,
  radius: 0.95,
  segments: 6,
  initialAngleDeg: 0,
  stepAngleDeg: 60,
  pivot: [0, -0.3],
};

const accordionSpec: AccordionBridgeMechanism = {
  id: 'test-bridge',
  type: 'accordion-bridge',
  label: 'Test Bridge',
  side: 'center',
  position: [0, 0, 0.2],
  rotationYDeg: 0,
  color: '#C79263',
  unfoldStart: 0,
  unfoldEnd: 1,
  folds: 8,
  spanWidth: 2.8,
  bridgeDepth: 0.75,
  archHeight: 0.7,
  leftAnchor: [-1.4, 0.2],
  rightAnchor: [1.4, 0.2],
};

describe('Parametric Pop-Up Mechanism Library', () => {
  it('VFoldController folds flat at openProgress=0 and rises symmetrically at openProgress=1', () => {
    const ctrl = createMechanismController(vFoldSpec);
    expect(ctrl).toBeInstanceOf(VFoldController);

    const flat = (ctrl as VFoldController).update(0, 0);
    expect(flat.visible).toBe(false);
    expect(flat.liftRotationX).toBeCloseTo(-Math.PI / 2, 5);
    expect(flat.peakHeight).toBeCloseTo(0, 5);

    const open = (ctrl as VFoldController).update(1, 0);
    expect(open.visible).toBe(true);
    expect(open.liftRotationX).toBeCloseTo(0, 5);
    expect(open.peakHeight).toBeCloseTo(vFoldSpec.height, 4);
    expect(open.leftWingYaw).toBeCloseTo(-open.rightWingYaw, 5);
    expect(open.leftWingYaw).toBeGreaterThan(0);
  });

  it('ParallelBoxController creates 3 distinct foreground/midground/background layers', () => {
    const ctrl = createMechanismController(parallelBoxSpec) as ParallelBoxController;
    const flat = ctrl.update(0, 0);
    expect(flat.visible).toBe(false);
    expect(flat.shearX).toBeGreaterThan(0.5);

    const open = ctrl.update(1, 0.5);
    expect(open.visible).toBe(true);
    expect(open.currentHeight).toBeCloseTo(parallelBoxSpec.height, 4);
    expect(open.layers).toHaveLength(3);
    expect(open.layers[0].zOffset).toBeLessThan(open.layers[1].zOffset);
    expect(open.layers[1].zOffset).toBeLessThan(open.layers[2].zOffset);
    expect(open.lidTiltX).toBeLessThan(0);
  });

  it('FlapController swings smoothly with spring physics across all hinge edges', () => {
    const ctrl = createMechanismController(flapSpec) as FlapController;
    const closed = ctrl.update(1, 0);
    const opened = ctrl.update(1, 1);

    expect(opened.openAngleRad).toBeGreaterThan(closed.openAngleRad);
    expect(opened.openAngleRad).toBeCloseTo((140 * Math.PI) / 180, 3);
    expect(opened.revealOpacity).toBeCloseTo(1, 3);

    // Step spring toward 1 and verify convergence
    let val = 0;
    for (let i = 0; i < 60; i += 1) {
      val = ctrl.stepPhysics(1, 1 / 60);
    }
    expect(val).toBeGreaterThan(0.95);

    // Verify all 4 hinge edges produce distinct pivot positions
    const rightFlap = new FlapController({ ...flapSpec, hingeEdge: 'right' }).update(1, 1);
    const topFlap = new FlapController({ ...flapSpec, hingeEdge: 'top' }).update(1, 1);
    const bottomFlap = new FlapController({ ...flapSpec, hingeEdge: 'bottom' }).update(1, 1);
    expect(rightFlap.hingePivot[0]).toBeGreaterThan(0);
    expect(topFlap.hingePivot[2]).toBeLessThan(0);
    expect(bottomFlap.hingePivot[2]).toBeGreaterThan(0);
  });

  it('PullTabController travels along its configured axis and projects drag deltas cleanly', () => {
    const ctrl = createMechanismController(pullTabSpec) as PullTabController;
    const startPose = ctrl.update(1, 0);
    const endPose = ctrl.update(1, 1);

    expect(startPose.travelOffset).toBeCloseTo(0, 5);
    expect(endPose.travelOffset).toBeCloseTo(pullTabSpec.travelDistance, 4);
    expect(endPose.tabOffset[0]).toBeCloseTo(pullTabSpec.travelDistance, 4);
    expect(endPose.linkedDelta[0]).toBeGreaterThan(endPose.tabOffset[0]);

    // Drag projection clamps cleanly to [0, 1]
    expect(ctrl.projectDragToProgress(0, 0.35, 0)).toBeCloseTo(0.5, 4);
    expect(ctrl.projectDragToProgress(0.5, 10, 0)).toBe(1);
    expect(ctrl.projectDragToProgress(0.5, -10, 0)).toBe(0);
  });

  it('WheelController rotates smoothly and snaps cleanly to detents', () => {
    const ctrl = createMechanismController(wheelSpec) as WheelController;
    const p0 = ctrl.update(1, 0);
    const pHalf = ctrl.update(1, 0.5);

    expect(p0.standRotationX).toBeCloseTo(0, 5);
    expect(pHalf.spinAngleRad).toBeCloseTo(Math.PI, 4);
    expect(pHalf.activeSegmentIndex).toBe(3);

    // Detent snapping for 6 segments (step = 1/6)
    expect(ctrl.snapProgressToDetent(0.14)).toBeCloseTo(1 / 6, 4);
    expect(ctrl.snapProgressToDetent(0.98)).toBeCloseTo(0, 4);
    expect(ctrl.nextDetentProgress(0)).toBeCloseTo(1 / 6, 4);
  });

  it('AccordionBridgeController spans between anchors with arched alternating pleats', () => {
    const ctrl = createMechanismController(accordionSpec) as AccordionBridgeController;
    const pose = ctrl.update(1, 0);

    expect(pose.segments).toHaveLength(8);
    expect(pose.currentArchHeight).toBeCloseTo(accordionSpec.archHeight, 4);

    // Center segments are higher than outer edge segments
    const outerY = pose.segments[0]!.y;
    const centerY = pose.segments[3]!.y;
    expect(centerY).toBeGreaterThan(outerY);

    // Alternating peak / valley pleat pattern
    expect(pose.segments[0]!.isPeak).toBe(true);
    expect(pose.segments[1]!.isPeak).toBe(false);
  });
});
