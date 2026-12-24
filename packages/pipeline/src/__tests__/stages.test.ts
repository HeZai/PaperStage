import { describe, expect, it } from 'vitest';
import {
  buildWordTimestamps,
  runAudioTimelineStudio,
  validateAudioTimeline,
} from '../stages/audioTimelineStudio.ts';
import {
  runPopupMotionDirector,
  validatePopupMotion,
} from '../stages/popupMotionDirector.ts';
import {
  runStoryPedagogyAuthor,
  validateStoryBible,
} from '../stages/storyPedagogyAuthor.ts';
import {
  MAX_GLB_TRIANGLES,
  runVisualAssetForge,
  runVisualConsistencyGate,
} from '../stages/visualAssetForge.ts';

describe('5-Stage Pipeline QA Gates (Pass + Failure Detection)', () => {
  it('Stage 1: passes valid 9-spread StoryBible and catches pedagogy violations', async () => {
    const { storyBible, qa } = await runStoryPedagogyAuthor({
      theme: "Pip's Honey Picnic",
      englishLevel: 'ort-stage-1-plus',
      targetAge: '5-7',
      spreadCount: 9,
      offline: true,
    });

    expect(qa.passed).toBe(true);
    expect(storyBible.spreads).toHaveLength(9);
    expect(Number(qa.metrics['patternRepetitions'])).toBeGreaterThanOrEqual(4);

    // Mutate to violate word count (> 7 words) and pattern repetition
    const broken = structuredClone(storyBible);
    broken.spreads[0]!.sentences[0]!.text =
      'One two three four five six seven eight nine ten words.';
    broken.corePattern = 'nonexistent-pattern-xyz';
    broken.spreads.forEach((s) => {
      s.arcPhase = 'opening';
    });

    const failedQa = validateStoryBible(broken);
    expect(failedQa.passed).toBe(false);
    expect(failedQa.errors.some((e) => e.includes('expected 3–7 words'))).toBe(true);
    expect(failedQa.errors.some((e) => e.includes('Core pattern'))).toBe(true);
    expect(failedQa.errors.some((e) => e.includes('Story arc is incomplete'))).toBe(true);
  });

  it('Stage 2: enforces VLM retry budget (up to 3) and rejects oversized GLB props', async () => {
    const { storyBible } = await runStoryPedagogyAuthor({
      theme: "Pip's Honey Picnic",
      englishLevel: 'ort-stage-1-plus',
      spreadCount: 4,
      offline: true,
    });

    // Succeeds on retry attempt 2
    const retriedPkg = await runVisualAssetForge(storyBible, {
      maxRetries: 3,
      vlmEvaluator: (_spread, _bible, attempt) => ({
        passed: attempt >= 2,
        score: attempt >= 2 ? 0.92 : 0.6,
        issues: attempt >= 2 ? [] : ['Minor palette drift'],
      }),
    });
    expect(retriedPkg.qa.passed).toBe(true);
    expect(retriedPkg.spreads[0]!.attemptsUsed).toBe(2);

    // Rejects when GLB triangle budget >= 15,000
    const brokenPkg = structuredClone(retriedPkg);
    brokenPkg.spreads[0]!.propGlbs[0]!.triangleCount = MAX_GLB_TRIANGLES + 500;
    const failedQa = await runVisualConsistencyGate(brokenPkg, storyBible, {
      maxRetries: 3,
    });
    expect(failedQa.passed).toBe(false);
    expect(failedQa.errors[0]).toContain('exceeds triangle budget');
  });

  it('Stage 3: enforces all 6 mechanism types, coordinate bounds, and <250 MB GPU sliding window', async () => {
    const { storyBible } = await runStoryPedagogyAuthor({
      theme: "Pip's Honey Picnic",
      englishLevel: 'ort-stage-1-plus',
      spreadCount: 9,
      offline: true,
    });
    const visualAssets = await runVisualAssetForge(storyBible, { offline: true });
    const motionPkg = runPopupMotionDirector(storyBible, visualAssets);

    expect(motionPkg.qa.passed).toBe(true);
    expect(motionPkg.distinctMechanismTypes).toHaveLength(6);
    expect(motionPkg.maxSlidingWindowGpuMb).toBeLessThan(250);

    // Mutate to exceed GPU budget and coordinate bounds
    const broken = structuredClone(motionPkg);
    broken.spreads[0]!.mechanisms[0]!.position = [9.5, 0, 0];
    broken.spreads[0]!.estimatedGpuMemoryMb = 120;
    broken.spreads[1]!.estimatedGpuMemoryMb = 120;
    broken.spreads[2]!.estimatedGpuMemoryMb = 120;

    const failedQa = validatePopupMotion(broken);
    expect(failedQa.passed).toBe(false);
    expect(failedQa.errors.some((e) => e.includes('out of safe 3D stage bounds'))).toBe(true);
    expect(failedQa.errors.some((e) => e.includes('3-spread sliding window'))).toBe(true);
  });

  it('Stage 4: enforces strict monotonic word timestamps, pacing, and non-dangling refs', async () => {
    const { words } = buildWordTimestamps('Pip sees the warm sun.', ['warm', 'sun']);
    expect(words).toHaveLength(5);
    for (let i = 1; i < words.length; i++) {
      expect(words[i]!.startMs).toBeGreaterThanOrEqual(words[i - 1]!.endMs);
      expect(words[i]!.endMs).toBeGreaterThan(words[i]!.startMs);
    }

    const { storyBible } = await runStoryPedagogyAuthor({
      theme: "Pip's Honey Picnic",
      englishLevel: 'ort-stage-1-plus',
      spreadCount: 4,
      offline: true,
    });
    const visualAssets = await runVisualAssetForge(storyBible, { offline: true });
    const motionPkg = runPopupMotionDirector(storyBible, visualAssets);
    const audioPkg = await runAudioTimelineStudio(storyBible, motionPkg, {
      offline: true,
    });

    expect(audioPkg.qa.passed).toBe(true);

    // Mutate to break monotonicity and add a dangling audioTrackId
    const broken = structuredClone(audioPkg);
    broken.spreads[0]!.sentences[0]!.words[1]!.startMs = 0;
    broken.spreads[0]!.hotspots[0]!.audioTrackId = 'missing-track-id';

    const failedQa = validateAudioTimeline(broken, motionPkg);
    expect(failedQa.passed).toBe(false);
    expect(failedQa.errors.some((e) => e.includes('violates monotonicity'))).toBe(true);
    expect(failedQa.errors.some((e) => e.includes('dangling audioTrackId'))).toBe(true);
  });
});
