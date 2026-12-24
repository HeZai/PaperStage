import { describe, expect, it } from 'vitest';
import { pipsHoneyPicnicManifest } from '../../../data/pipsHoneyPicnic.ts';
import {
  evaluateInteractiveTaskInteraction,
  getCharacterDialogue,
} from '../readingModeController.ts';

describe('ReadingModeController (Point-and-Read & Interactive Tasks)', () => {
  const spread1 = pipsHoneyPicnicManifest.spreads[0]!;
  const spread3 = pipsHoneyPicnicManifest.spreads[2]!;
  const spread4 = pipsHoneyPicnicManifest.spreads[3]!;
  const spread5 = pipsHoneyPicnicManifest.spreads[4]!;

  it('returns age-appropriate English dialogue and character SFX in point-and-read mode', () => {
    const pip = spread1.characters[0]!;
    const momo = pipsHoneyPicnicManifest.spreads[1]!.characters[1]!;

    const pipCue = getCharacterDialogue(pip, spread1);
    expect(pipCue.line.length).toBeGreaterThan(5);
    expect(['hop', 'munch', 'giggle', 'tap-pop']).toContain(pipCue.sfx);

    const momoCue = getCharacterDialogue(momo, pipsHoneyPicnicManifest.spreads[1]!);
    expect(momoCue.sfx).toBe('giggle');
  });

  it('completes interactive tasks from target hotspot tap OR mechanism manipulation past threshold', () => {
    // Spread 1: flap window task completed by opening flap past threshold
    const flapSuccess = evaluateInteractiveTaskInteraction(
      spread1.interactiveTask,
      {
        kind: 'mechanism-progress',
        mechanismId: 's1-flap-window',
        mechanismType: 'flap',
        progress: 0.9,
      },
      spread1,
    );
    expect(flapSuccess.outcome).toBe('success');
    expect(flapSuccess.message).toBe(spread1.interactiveTask!.successMessage);

    // Spread 3: spin wheel task completed by spinning wheel
    const wheelSuccess = evaluateInteractiveTaskInteraction(
      spread3.interactiveTask,
      {
        kind: 'mechanism-progress',
        mechanismId: 's3-wheel-expression',
        mechanismType: 'wheel',
        progress: 0.2,
      },
      spread3,
    );
    expect(wheelSuccess.outcome).toBe('success');

    // Spread 4: pull-tab task ignores partial drag below threshold, succeeds once pulled past threshold
    const partialPull = evaluateInteractiveTaskInteraction(
      spread4.interactiveTask,
      {
        kind: 'mechanism-progress',
        mechanismId: 's4-pull-garden',
        mechanismType: 'pull-tab',
        progress: 0.3,
      },
      spread4,
    );
    expect(partialPull.outcome).toBe('ignored');

    const fullPull = evaluateInteractiveTaskInteraction(
      spread4.interactiveTask,
      {
        kind: 'mechanism-progress',
        mechanismId: 's4-pull-garden',
        mechanismType: 'pull-tab',
        progress: 0.85,
      },
      spread4,
    );
    expect(fullPull.outcome).toBe('success');

    // Spread 5: tapping Pip celebrates the honey picnic
    const charSuccess = evaluateInteractiveTaskInteraction(
      spread5.interactiveTask,
      {
        kind: 'tap-character',
        characterId: 'char-pip-s5',
      },
      spread5,
    );
    expect(charSuccess.outcome).toBe('success');
  });

  it('returns zero-frustration golden hint targets on wrong tap without punishing the child', () => {
    const wrongTap = evaluateInteractiveTaskInteraction(
      spread1.interactiveTask,
      {
        kind: 'tap-hotspot',
        hotspotId: 'hs-s1-sun',
      },
      spread1,
    );

    expect(wrongTap.outcome).toBe('hint');
    expect(wrongTap.hintTargetIds).toContain('hs-s1-window');
    expect(wrongTap.hintTargetIds).toContain('s1-flap-window');
    expect(wrongTap.message.length).toBeGreaterThan(0);
  });
});
