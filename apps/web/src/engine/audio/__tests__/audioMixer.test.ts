import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioMixer, dbToGain, estimateSpeechDurationMs } from '../audioMixer.ts';

interface MockGainParam {
  value: number;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
}

function createMockGainNode() {
  const gain: MockGainParam = {
    value: 1,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn((val: number) => {
      gain.value = val;
    }),
    linearRampToValueAtTime: vi.fn((val: number) => {
      gain.value = val;
    }),
    exponentialRampToValueAtTime: vi.fn((val: number) => {
      gain.value = val;
    }),
  };
  return {
    gain,
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
}

function createMockAudioContext() {
  const createdGains: Array<ReturnType<typeof createMockGainNode>> = [];
  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 1.0,
    sampleRate: 22050,
    destination: { id: 'mock-destination' },
    createGain: vi.fn(() => {
      const node = createMockGainNode();
      createdGains.push(node);
      return node;
    }),
    createOscillator: vi.fn(() => ({
      type: 'sine',
      frequency: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
    createBuffer: vi.fn((channels: number, length: number) => ({
      numberOfChannels: channels,
      length,
      getChannelData: () => new Float32Array(length),
    })),
    createBufferSource: vi.fn(() => ({
      buffer: null,
      playbackRate: { value: 1 },
      onended: null as (() => void) | null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      type: 'bandpass',
      frequency: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      Q: { value: 1 },
      connect: vi.fn(),
    })),
    decodeAudioData: vi.fn(),
  };

  return { ctx: ctx as unknown as AudioContext, createdGains };
}

describe('AudioMixer (Web Audio 3-Track Mixer)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates 3 independent GainNode buses (bgm, speech, sfx) wired into masterGain -> destination', () => {
    const { ctx } = createMockAudioContext();
    const mixer = new AudioMixer({ audioContext: ctx, baseBgmGain: 0.32, duckDb: 11 });

    const bgm = mixer.getBusNode('bgm');
    const speech = mixer.getBusNode('speech');
    const sfx = mixer.getBusNode('sfx');
    const master = mixer.getMasterGainNode();

    expect(bgm).toBeTruthy();
    expect(speech).toBeTruthy();
    expect(sfx).toBeTruthy();
    expect(master).toBeTruthy();
    expect(bgm).not.toBe(speech);
    expect(speech).not.toBe(sfx);
    expect(bgm?.connect).toHaveBeenCalledWith(master);
    expect(speech?.connect).toHaveBeenCalledWith(master);
    expect(sfx?.connect).toHaveBeenCalledWith(master);
    expect(master?.connect).toHaveBeenCalledWith(ctx.destination);
  });

  it('smoothly ducks BGM by 10–12 dB while speech plays and ramps back up when speech ends', async () => {
    vi.useFakeTimers();
    const { ctx } = createMockAudioContext();
    const mixer = new AudioMixer({ audioContext: ctx, baseBgmGain: 0.32, duckDb: 11 });
    const bgm = mixer.getBusNode('bgm')!;

    expect(mixer.getDuckDb()).toBeGreaterThanOrEqual(10);
    expect(mixer.getDuckDb()).toBeLessThanOrEqual(12);
    expect(mixer.isDucked()).toBe(false);

    const onStart = vi.fn();
    const onEnd = vi.fn();

    const playPromise = mixer.playSpeech({
      text: 'Pip wakes up in his warm bed.',
      durationMs: 600,
      onStart,
      onEnd,
    });

    await playPromise;
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(mixer.isDucked()).toBe(true);

    const expectedDuckedGain = 0.32 * dbToGain(-11);
    expect(mixer.getCurrentBgmGain()).toBeCloseTo(expectedDuckedGain, 4);
    expect(bgm.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(expectedDuckedGain, 4),
      expect.any(Number),
    );

    // Advance past speech completion -> BGM unducks smoothly back to base gain
    vi.advanceTimersByTime(650);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(mixer.isDucked()).toBe(false);
    expect(mixer.getCurrentBgmGain()).toBeCloseTo(0.32, 4);
  });

  it('mutes and unmutes master gain cleanly without throwing', () => {
    const { ctx } = createMockAudioContext();
    const mixer = new AudioMixer({ audioContext: ctx });
    const master = mixer.getMasterGainNode()!;

    expect(mixer.isMuted()).toBe(false);
    expect(mixer.toggleMuted()).toBe(true);
    expect(mixer.isMuted()).toBe(true);
    expect(master.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, expect.any(Number));

    expect(mixer.toggleMuted()).toBe(false);
    expect(mixer.isMuted()).toBe(false);
    expect(master.gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, expect.any(Number));
  });

  it('gracefully falls back without throwing when audio URL is missing (404 / offline) or AudioContext is absent', async () => {
    vi.useFakeTimers();
    const failingFetch = vi.fn(async () => new Response('Not Found', { status: 404 })) as unknown as typeof fetch;
    const mixer = new AudioMixer({ audioContext: null, fetcher: failingFetch });

    const onEnd = vi.fn();
    const result = await mixer.playSpeech({
      url: '/audio/missing-file.mp3',
      text: 'Hello Pip!',
      durationMs: 400,
      onEnd,
    });

    expect(result.usedFallback).toBe(true);
    expect(result.durationMs).toBe(400);
    expect(mixer.isDucked()).toBe(true);

    // Cancelling speech immediately restores BGM and prevents onEnd from firing
    mixer.cancelSpeech();
    expect(mixer.isDucked()).toBe(false);
    vi.advanceTimersByTime(500);
    expect(onEnd).not.toHaveBeenCalled();

    // Procedural SFX never throws even without AudioContext
    expect(() => mixer.playSfx('page-turn')).not.toThrow();
    expect(() => mixer.playSfx('sparkle')).not.toThrow();
    expect(estimateSpeechDurationMs('sun', 0.75)).toBeGreaterThan(700);
  });
});
