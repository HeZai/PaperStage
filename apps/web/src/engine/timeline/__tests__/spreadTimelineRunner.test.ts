import { describe, expect, it, vi } from 'vitest';
import { pipsHoneyPicnicManifest } from '../../../data/pipsHoneyPicnic.ts';
import { resolveActiveWordIndex, SpreadTimelineRunner } from '../spreadTimelineRunner.ts';

describe('SpreadTimelineRunner & Word-Level Karaoke Sync', () => {
  const spread1 = pipsHoneyPicnicManifest.spreads[0]!;
  const sentence1 = spread1.sentences[0]!;

  it('highlights each word in real time based on startMs/endMs timestamps', () => {
    const lastWord = sentence1.words[sentence1.words.length - 1]!;
    expect(resolveActiveWordIndex(sentence1, 50)).toBeNull(); // room tone
    expect(resolveActiveWordIndex(sentence1, 280)).toBe(0); // "Good"
    expect(resolveActiveWordIndex(sentence1, 500)).toBe(1); // "morning,"
    expect(resolveActiveWordIndex(sentence1, Math.round((lastWord.startMs + lastWord.endMs) / 2))).toBe(
      sentence1.words.length - 1,
    ); // "sun."
    expect(resolveActiveWordIndex(sentence1, lastWord.endMs + 500)).toBeNull();
  });

  it('fires timeline cues, advances karaoke words, pauses/resumes, and triggers auto-advance after ~1.5s repeat pause', () => {
    const firedCues: string[] = [];
    const wordHistory: Array<number | null> = [];
    const onAutoAdvance = vi.fn();

    const runner = new SpreadTimelineRunner({
      onCue: (cue) => firedCues.push(cue.id),
      onWordChange: (_, wordIdx) => wordHistory.push(wordIdx),
      onAutoAdvance,
    });

    runner.load(spread1, { repeatAfterMePauseMs: 1500, autoAdvance: true });
    runner.play();

    // Step to 500ms -> should have fired highlight-sentence (0ms), play-audio (0ms), set-character-state (450ms)
    const snap1 = runner.step(500);
    expect(snap1.status).toBe('playing');
    expect(snap1.activeSentenceId).toBe('s1-sent-1');
    expect(snap1.activeWordIndex).toBe(1); // "morning,"
    expect(firedCues).toEqual(['s1-cue-1', 's1-cue-2', 's1-cue-3']);

    // Pause freezes elapsed clock and active word
    runner.pause();
    const pausedSnap = runner.step(1000);
    expect(pausedSnap.status).toBe('paused');
    expect(pausedSnap.elapsedMs).toBe(500);
    expect(pausedSnap.activeWordIndex).toBe(1);

    // Resume and advance past narration end (4000ms) -> enters ~1.5s waiting-repeat pause
    runner.resume();
    const repeatSnap = runner.step(3600);
    expect(repeatSnap.status).toBe('waiting-repeat');
    expect(repeatSnap.activeWordIndex).toBeNull();
    expect(repeatSnap.repeatRemainingMs).toBe(1500);
    expect(onAutoAdvance).not.toHaveBeenCalled();

    // Advance 1000ms into repeat pause -> still waiting
    const midRepeat = runner.step(1000);
    expect(midRepeat.status).toBe('waiting-repeat');
    expect(midRepeat.repeatRemainingMs).toBe(500);
    expect(onAutoAdvance).not.toHaveBeenCalled();

    // Advance final 500ms -> completes and fires onAutoAdvance once
    const doneSnap = runner.step(500);
    expect(doneSnap.status).toBe('completed');
    expect(onAutoAdvance).toHaveBeenCalledTimes(1);
    expect(wordHistory.length).toBeGreaterThan(2);
  });

  it('replays the same non-advancing sentence as the read button', () => {
    const runner = new SpreadTimelineRunner();
    runner.load(spread1, { autoAdvance: false, repeatAfterMePauseMs: 0 });
    runner.play();

    expect(runner.getSnapshot().status).toBe('playing');
    expect(runner.getSnapshot().activeWordIndex).toBeNull();
    expect(runner.step(265).activeWordIndex).toBe(0);

    expect(runner.step(1250).activeWordIndex).toBeNull(); // pause between phrases
    runner.step(600);
    expect(runner.getSnapshot().activeWordIndex).toBe(3); // "Look"

    runner.stop();
    runner.play();
    expect(runner.getSnapshot().elapsedMs).toBe(0);
    expect(runner.getSnapshot().activeWordIndex).toBeNull();
    expect(runner.step(265).activeWordIndex).toBe(0);
  });
});
