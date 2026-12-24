import { describe, expect, it } from 'vitest';
import { CharacterFSM, StorySequenceCoordinator } from '../characterFsm.ts';

describe('CharacterFSM & StorySequenceCoordinator', () => {
  it('produces gentle idle breathing, bobbing, and periodic blinking', () => {
    const fsm = new CharacterFSM({ initialState: 'idle' });
    let sawBlink = false;
    let maxBreathY = 0;

    for (let i = 0; i < 240; i += 1) {
      const pose = fsm.step(1 / 60);
      expect(pose.state).toBe('idle');
      maxBreathY = Math.max(maxBreathY, pose.breathScaleY);
      if (pose.blinkFactor > 0.5) sawBlink = true;
      expect(pose.breathScaleX).toBeGreaterThan(0.95);
      expect(pose.breathScaleX).toBeLessThan(1.05);
    }

    expect(maxBreathY).toBeGreaterThan(1.01);
    expect(sawBlink).toBe(true);
  });

  it('transitions idle -> action -> idle cleanly after action duration', () => {
    const fsm = new CharacterFSM({
      initialState: 'idle',
      defaultActionDurationMs: 1000,
    });

    fsm.triggerAction(1000);
    expect(fsm.getState()).toBe('action');

    let midPose = fsm.step(0.1);
    for (let i = 0; i < 4; i += 1) {
      midPose = fsm.step(0.1);
    }
    expect(midPose.state).toBe('action');
    expect(midPose.actionProgress).toBeCloseTo(0.5, 2);
    expect(midPose.bobY).toBeGreaterThan(0.1);

    // Step past 1000ms -> should automatically return to idle
    let endPose = midPose;
    for (let i = 0; i < 6; i += 1) {
      endPose = fsm.step(0.1);
    }
    expect(endPose.state).toBe('idle');
    expect(fsm.getState()).toBe('idle');
  });

  it('coordinates multi-character story-sequence with staggered delays', () => {
    const pipFsm = new CharacterFSM({ initialState: 'idle' });
    const momoFsm = new CharacterFSM({ initialState: 'idle' });
    const coordinator = new StorySequenceCoordinator();

    coordinator.register('pip', pipFsm);
    coordinator.register('momo', momoFsm);

    coordinator.scheduleSequence([
      { characterId: 'pip', beat: 'surprised', delayMs: 0, durationMs: 1200 },
      { characterId: 'momo', beat: 'giggle', delayMs: 250, durationMs: 1200 },
    ]);

    // Pip starts immediately; Momo is still waiting for 250ms delay
    expect(pipFsm.getState()).toBe('story-sequence');
    expect(pipFsm.getStoryBeat()).toBe('surprised');
    expect(momoFsm.getState()).toBe('idle');
    expect(coordinator.getPendingCount()).toBe(1);

    // Advance 300ms -> Momo enters giggle story-sequence
    coordinator.step(0.3);
    expect(momoFsm.getState()).toBe('story-sequence');
    expect(momoFsm.getStoryBeat()).toBe('giggle');
    expect(coordinator.getPendingCount()).toBe(0);

    // Advance past 1200ms -> both return smoothly to idle
    for (let i = 0; i < 15; i += 1) {
      pipFsm.step(0.1);
      momoFsm.step(0.1);
    }
    expect(pipFsm.getState()).toBe('idle');
    expect(momoFsm.getState()).toBe('idle');
  });
});
