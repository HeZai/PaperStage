import { afterEach, describe, expect, it } from 'vitest';
import { CharacterFSM } from '../characterFsm.ts';
import {
  applyEasing,
  evaluateTrack,
  KeyframeRigAnimator,
  RIG_KEYFRAME_CLIPS,
  type KeyframeTrack,
} from '../keyframeAnimator.ts';
import { buildProceduralCharacterRig } from '../proceduralCharacterRig.ts';
import { disposeAllPbrTextures } from '../../renderer/proceduralPbrTextures.ts';

afterEach(() => {
  disposeAllPbrTextures();
});

describe('KeyframeRigAnimator & Float32Array track interpolation', () => {
  it('interpolates typed Float32Array keyframe tracks with smooth easing', () => {
    const track: KeyframeTrack = {
      bone: 'hips',
      channel: 'posY',
      times: new Float32Array([0, 0.5, 1]),
      values: new Float32Array([0, 1, 0]),
      easing: 'linear',
    };

    expect(evaluateTrack(track, 0)).toBeCloseTo(0, 5);
    expect(evaluateTrack(track, 0.25)).toBeCloseTo(0.5, 5);
    expect(evaluateTrack(track, 0.5)).toBeCloseTo(1, 5);
    expect(evaluateTrack(track, 0.75)).toBeCloseTo(0.5, 5);
    expect(evaluateTrack(track, 1)).toBeCloseTo(0, 5);

    // Smoothstep & easeInOutSine boundaries
    expect(applyEasing(0, 'smoothstep')).toBe(0);
    expect(applyEasing(0.5, 'smoothstep')).toBeCloseTo(0.5, 5);
    expect(applyEasing(1, 'smoothstep')).toBe(1);
    expect(applyEasing(0.5, 'easeInOutSine')).toBeCloseTo(0.5, 5);
  });

  it('drives 3D eyelid blinking, breathing, and smooth cross-fade between idle -> action -> idle', () => {
    const rig = buildProceduralCharacterRig({
      idOrName: 'Pip the Bear',
      pbrTextureSize: 16,
    });
    const fsm = new CharacterFSM({ initialState: 'idle', defaultActionDurationMs: 900 });
    const animator = new KeyframeRigAnimator('pip', 'hop');

    // Step through idle until a blink occurs
    let maxEyelidRot = -10;
    let sawChestBreath = false;
    for (let i = 0; i < 240; i += 1) {
      const pose = fsm.step(1 / 60);
      animator.update(1 / 60, rig, pose);
      maxEyelidRot = Math.max(maxEyelidRot, rig.bones.leftEyelid.rotation.x);
      if (rig.bones.chest.scale.y > 1.01) sawChestBreath = true;
    }
    expect(animator.getActiveClipName()).toBe('idle');
    expect(maxEyelidRot).toBeGreaterThan(-0.2); // Eyelid rotated closed
    expect(sawChestBreath).toBe(true);

    // Trigger action and verify cross-fade starts smoothly
    fsm.triggerAction(900);
    const actionPose1 = fsm.step(0.05);
    animator.update(0.05, rig, actionPose1);
    expect(animator.getActiveClipName()).toBe('hop');
    expect(animator.getFadeWeight()).toBeGreaterThan(0);
    expect(animator.getFadeWeight()).toBeLessThan(1);

    // Advance into middle of hop -> hips lift above rest pose
    let peakHipY = 0;
    for (let i = 0; i < 30; i += 1) {
      const pose = fsm.step(1 / 30);
      animator.update(1 / 30, rig, pose);
      peakHipY = Math.max(peakHipY, rig.bones.hips.position.y);
    }
    expect(peakHipY).toBeGreaterThan(0.35);

    // After action ends, smoothly cross-fades back to idle
    const backPose = fsm.step(0.05);
    animator.update(0.05, rig, backPose);
    expect(animator.getActiveClipName()).toBe('idle');

    rig.dispose();
  });

  it('supports synchronized story-sequence beats and rapid bee wing flutter', () => {
    const pip = buildProceduralCharacterRig({ idOrName: 'Pip', pbrTextureSize: 16 });
    const buzzy = buildProceduralCharacterRig({ idOrName: 'Buzzy Bee', pbrTextureSize: 16 });

    const pipFsm = new CharacterFSM();
    const pipAnim = new KeyframeRigAnimator('pip');
    const storyBeats = ['freeze', 'giggle', 'stack-base', 'stack-top', 'share-honey', 'cheer'] as const;

    for (const beat of storyBeats) {
      expect(RIG_KEYFRAME_CLIPS[beat]).toBeDefined();
      pipFsm.startStorySequence(beat, 1500, false);
      const pose = pipFsm.step(0.25);
      pipAnim.update(0.25, pip, pose);
      expect(pipAnim.getActiveClipName()).toBe(beat);
    }

    // Verify Buzzy's 3D wings actively flutter
    const buzzyFsm = new CharacterFSM();
    const buzzyAnim = new KeyframeRigAnimator('buzzy');
    let minWing = Infinity;
    let maxWing = -Infinity;
    for (let i = 0; i < 20; i += 1) {
      const pose = buzzyFsm.step(1 / 60);
      buzzyAnim.update(1 / 60, buzzy, pose);
      const wz = buzzy.bones.leftWing!.rotation.z;
      minWing = Math.min(minWing, wz);
      maxWing = Math.max(maxWing, wz);
    }
    expect(maxWing - minWing).toBeGreaterThan(0.6);

    pip.dispose();
    buzzy.dispose();
  });
});
