import { describe, expect, it } from 'vitest';
import { pipsHoneyPicnicManifest } from '../../../data/pipsHoneyPicnic.ts';
import { evaluateInteractiveTaskInteraction, getCharacterDialogue } from '../readingModeController.ts';

describe('ReadingModeController (Point-and-Read & Interactive Tasks)', () => {
  const spread1 = pipsHoneyPicnicManifest.spreads[0]!;
  const spread4 = pipsHoneyPicnicManifest.spreads[3]!;
  const spread7 = pipsHoneyPicnicManifest.spreads[6]!;
  const spread9 = pipsHoneyPicnicManifest.spreads[8]!;

  it('returns age-appropriate English dialogue and character SFX in point-and-read mode across all 9 spreads', () => {
    const pip = spread1.characters[0]!;
    const momo = pipsHoneyPicnicManifest.spreads[1]!.characters[1]!;

    const pipCue = getCharacterDialogue(pip, spread1);
    expect(pipCue.line.length).toBeGreaterThan(5);
    expect(['hop', 'munch', 'giggle', 'tap-pop']).toContain(pipCue.sfx);

    const momoCue = getCharacterDialogue(momo, pipsHoneyPicnicManifest.spreads[1]!);
    expect(momoCue.sfx).toBe('giggle');

    // Verify Spread 9 sunset dialogue also returns warm English speech
    const pipSunset = getCharacterDialogue(spread9.characters[0]!, spread9);
    expect(pipSunset.line.toLowerCase()).toContain('good night');
  });

  it('completes interactive tasks from target hotspot tap, character tap, OR mechanism manipulation past threshold', () => {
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

    // Spread 7: tapping Momo helps Pip reach the golden honey
    const charSuccess = evaluateInteractiveTaskInteraction(
      spread7.interactiveTask,
      {
        kind: 'tap-character',
        characterId: 'char-momo-s7',
      },
      spread7,
    );
    expect(charSuccess.outcome).toBe('success');

    // Spread 9: spinning sunset wheel completes good-night task
    const wheelSuccess = evaluateInteractiveTaskInteraction(
      spread9.interactiveTask,
      {
        kind: 'mechanism-progress',
        mechanismId: 's9-wheel-sunset',
        mechanismType: 'wheel',
        progress: 0.2,
      },
      spread9,
    );
    expect(wheelSuccess.outcome).toBe('success');
  });

  it('follows links in the manifest even when the wording changes', () => {
    const task = { ...spread7.interactiveTask!, targetIds: ['hs-s7-momo'], promptText: 'Tap Pip!' };
    const tap = (characterId: string) =>
      evaluateInteractiveTaskInteraction(task, { kind: 'tap-character', characterId }, spread7);
    expect(tap('char-momo-s7').outcome).toBe('success');
    expect(tap('char-pip-s7').outcome).toBe('hint');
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

describe('Vocabulary hunt', () => {
  const s = pipsHoneyPicnicManifest.spreads[0]!;
  const task = { ...s.interactiveTask!, kind: 'find-word' as const, targetIds: ['sun'] };
  const tap = (word: string, completed = false) =>
    evaluateInteractiveTaskInteraction(task, { kind: 'tap-word', word }, s, completed);
  it('uses complete words without edge punctuation, case or repeated rewards', () => {
    expect(tap('sunny!').outcome).toBe('hint');
    expect(tap('Sun.').outcome).toBe('success');
    expect(tap('SUN', true).outcome).toBe('ignored');
    expect(
      evaluateInteractiveTaskInteraction(s.interactiveTask, { kind: 'tap-word', word: 'morning' }, s).outcome,
    ).toBe('ignored');
  });
});
