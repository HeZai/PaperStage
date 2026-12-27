import { expect, it, vi } from 'vitest';
import { pipsHoneyPicnicManifest } from '../../../data/pipsHoneyPicnic.ts';
import { useReaderStore as store } from '../../../store/useReaderStore.ts';
import { Narration } from '../narration.ts';

it('catches up after a slow draw without dropping short words or stretching the recording', () => {
  const spread = pipsHoneyPicnicManifest.spreads[1]!;
  const clock = new Narration({ spread, lines: [] }, false);
  const before = store.getState();
  const words: number[] = [];
  const unsubscribe = store.subscribe(({ activeWordIndex: i }, prev) => {
    if (i !== null && i !== prev.activeWordIndex) words.push(i);
  });
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  let now = 0;
  const time = vi.spyOn(performance, 'now').mockImplementation(() => now);
  try {
    clock.play();
    // One blocked frame spans all of “have an” in “I have an apple.”
    for (now of [100, 200, 280, 730, 746, 762, 778, 794, 810]) vi.advanceTimersToNextTimer();
    expect(words).toEqual([0, 1, 2, 3]);
    for (now = 826; now <= 1050; now += 16) vi.advanceTimersToNextTimer();
    expect(store.getState().activeWordIndex).toBeNull();
    clock.pause();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    clock.stop();
    unsubscribe();
    store.setState(before, true);
    time.mockRestore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
