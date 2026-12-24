import { describe, expect, it } from 'vitest';
import { CameraRigController } from '../cameraRig.ts';

describe('CameraRigController', () => {
  it('clamps extreme pointer and gyroscope offsets inside the safe viewing cone', () => {
    const rig = new CameraRigController({
      defaultPosition: { x: 0, y: 5.15, z: 5.3 },
      maxParallaxX: 0.65,
      maxParallaxY: 0.32,
    });

    rig.setPointerOffset(50, -50);
    rig.setGyroscopeTilt(180, 180);

    for (let i = 0; i < 120; i += 1) {
      rig.step(1 / 60);
    }

    const pose = rig.getPose();
    expect(Math.abs(pose.position.x - rig.defaultPosition.x)).toBeLessThanOrEqual(
      rig.maxParallaxX + 0.001,
    );
    expect(Math.abs(pose.position.y - rig.defaultPosition.y)).toBeLessThanOrEqual(
      rig.maxParallaxY + 0.001,
    );
  });

  it('glides smoothly toward a focal point on push-in and eases back after holdSeconds', () => {
    const rig = new CameraRigController({
      defaultPosition: { x: 0, y: 5.15, z: 5.3 },
      defaultTarget: { x: 0, y: 0.12, z: 0.05 },
    });

    rig.focusOn({
      target: [1.4, 0.5, 0.3],
      zoomFactor: 0.62,
      holdSeconds: 1.5,
    });
    expect(rig.isFocused()).toBe(true);

    // Step 1 second -> camera should move closer (lower Y and Z) and shift toward +X
    for (let i = 0; i < 60; i += 1) {
      rig.step(1 / 60);
    }
    const focusedPose = rig.getPose();
    expect(focusedPose.position.x).toBeGreaterThan(0.5);
    expect(focusedPose.position.y).toBeLessThan(rig.defaultPosition.y - 0.8);
    expect(focusedPose.target.x).toBeGreaterThan(0.8);

    // Step another 2.5 seconds -> hold expires and camera eases back to default framing
    for (let i = 0; i < 150; i += 1) {
      rig.step(1 / 60);
    }
    expect(rig.isFocused()).toBe(false);
    const resetPose = rig.getPose();
    expect(resetPose.position.x).toBeCloseTo(rig.defaultPosition.x, 1);
    expect(resetPose.position.y).toBeCloseTo(rig.defaultPosition.y, 1);
    expect(resetPose.position.z).toBeCloseTo(rig.defaultPosition.z, 1);
  });
});
