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

  it('shares a decode, starts only the latest take and fades it out on cancellation', async () => {
    const { ctx } = createMockAudioContext();
    const fetcher = vi.fn(async () => new Response(new Uint8Array([3, 2, 1])));
    const mixer = new AudioMixer({ audioContext: ctx, fetcher });
    vi.mocked(ctx.decodeAudioData).mockResolvedValue({ duration: 53.07 } as AudioBuffer);
    const ended = vi.fn();
    const first = mixer.playSpeech({ text: 'Window!', onEnd: ended });
    const last = mixer.playSpeech({ text: 'Bed.', onEnd: ended });
    expect((await first).durationMs).toBe(0);
    expect((await last).usedFallback).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(1);
    const source = vi.mocked(ctx.createBufferSource).mock.results[0]!.value as AudioBufferSourceNode;
    expect(source.start).toHaveBeenCalledWith(0, expect.closeTo(8.76, 2), expect.closeTo(1.18, 2));
    mixer.cancelSpeech();
    expect(source.stop).toHaveBeenCalledWith(1.02);
    expect(ended).not.toHaveBeenCalled();
    expect(mixer.isDucked()).toBe(false);
  });

  it('recovers from transient failures and keeps 16 decoded buffers while pinning paper sounds', async () => {
    vi.useFakeTimers();
    const { ctx } = createMockAudioContext();
    const fetcher = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
    fetcher.mockRejectedValueOnce(new TypeError('offline'));
    const mixer = new AudioMixer({ audioContext: ctx, fetcher });
    const decoded = { duration: 4.825 } as AudioBuffer;
    vi.mocked(ctx.decodeAudioData).mockResolvedValue(decoded);
    const bank = '/voice/paper.mp3';
    expect(await mixer.loadAudioBuffer(bank)).toBeNull();
    expect(await mixer.loadAudioBuffer(bank)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2600);
    expect(await mixer.loadAudioBuffer(bank)).toBe(decoded);
    for (let i = 0; i < 18; i++) await mixer.loadAudioBuffer(String(i));
    await mixer.loadAudioBuffer(bank);
    // 16 槽缓存中 paper.mp3 常驻，最近 15 个编号（3..17）保留，0..2 已被逐出
    await mixer.loadAudioBuffer('3');
    expect(fetcher).toHaveBeenCalledTimes(20);
    await mixer.loadAudioBuffer('2');
    expect(fetcher).toHaveBeenCalledTimes(21);
    mixer.dispose();
    await mixer.loadAudioBuffer(bank);
    expect(fetcher).toHaveBeenCalledTimes(22);
  });

  it('supports seamless looping book BGM, crossfade switching, and fallback on load failure', async () => {
    const { ctx } = createMockAudioContext();
    const pcm = new Float32Array(24000 * 6);
    pcm.fill(0.25);
    const bgmBuffer = {
      duration: 6,
      length: pcm.length,
      sampleRate: 24000,
      numberOfChannels: 1,
      getChannelData: () => pcm,
    } as unknown as AudioBuffer;
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('missing')) return new Response('Not Found', { status: 404 });
      return new Response(new Uint8Array([1, 2, 3]));
    }) as unknown as typeof fetch;
    vi.mocked(ctx.decodeAudioData).mockResolvedValue(bgmBuffer);

    const mixer = new AudioMixer({ audioContext: ctx, fetcher });
    mixer.startBgm('/stage-books/bear-borrows-the-moon/bgm.mp3');
    await vi.waitFor(() => {
      expect(ctx.createBufferSource).toHaveBeenCalledTimes(1);
    });

    expect(mixer.isBgmRunning()).toBe(true);
    const bgmSource = vi.mocked(ctx.createBufferSource).mock.results[0]!.value as AudioBufferSourceNode & {
      loop?: boolean;
      loopStart?: number;
      paperStageAudio?: { bus: string; id: string; url: string };
    };
    expect(bgmSource.loop).toBe(true);
    expect(bgmSource.loopStart).toBeGreaterThan(0);
    expect(bgmSource.paperStageAudio).toEqual({
      bus: 'bgm',
      id: '/stage-books/bear-borrows-the-moon/bgm.mp3',
      url: '/stage-books/bear-borrows-the-moon/bgm.mp3',
    });

    // 外部 BGM 加载失败时平滑回退到八音盒振荡器
    mixer.startBgm('/stage-books/missing/bgm.mp3');
    await vi.waitFor(() => {
      expect(ctx.createOscillator).toHaveBeenCalled();
    });
    mixer.dispose();
  });

  it('loads book SFX sprite bank, plays sliced clips with metadata, and supports speech clip slices', async () => {
    const { ctx } = createMockAudioContext();
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith('sfx.json')) {
        return new Response(JSON.stringify({ clips: { 'p3-splish': [1200, 750] } }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(new Uint8Array([4, 5, 6]));
    }) as unknown as typeof fetch;
    vi.mocked(ctx.decodeAudioData).mockResolvedValue({ duration: 40 } as AudioBuffer);

    const mixer = new AudioMixer({ audioContext: ctx, fetcher });
    await mixer.loadSfxBank(
      'bear-borrows-the-moon',
      '/stage-books/bear-borrows-the-moon/sfx.json',
      '/stage-books/bear-borrows-the-moon/sfx.mp3',
    );

    mixer.playSfx('p3-splish', 0.8);
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(1);
    const sfxSource = vi.mocked(ctx.createBufferSource).mock.results[0]!.value as AudioBufferSourceNode & {
      paperStageAudio?: { bus: string; id: string; url: string };
    };
    expect(sfxSource.start).toHaveBeenCalledWith(1.0, expect.closeTo(1.2, 2), expect.closeTo(0.75, 2));
    expect(sfxSource.paperStageAudio).toEqual({
      bus: 'sfx',
      id: 'p3-splish',
      url: '/stage-books/bear-borrows-the-moon/sfx.mp3',
    });

    const speechRes = await mixer.playSpeech({
      url: '/stage-books/bear-borrows-the-moon/voice.mp3',
      text: 'Splish! Bear scoops up some water.',
      clipStartSec: 8.05,
      clipDurationSec: 3.965,
      trackId: 'en3',
    });
    expect(speechRes.usedFallback).toBe(false);
    expect(speechRes.durationMs).toBe(3965);
    const speechSource = vi.mocked(ctx.createBufferSource).mock.results[1]!.value as AudioBufferSourceNode & {
      paperStageAudio?: { bus: string; id: string; url: string };
    };
    expect(speechSource.start).toHaveBeenCalledWith(0, expect.closeTo(8.05, 2), expect.closeTo(3.965, 2));
    expect(speechSource.paperStageAudio).toEqual({
      bus: 'speech',
      id: 'en3',
      url: '/stage-books/bear-borrows-the-moon/voice.mp3',
    });

    mixer.clearSfxBank();
    mixer.dispose();
  });

  it('does not revive a stale fetch after disposal', async () => {
    const { ctx } = createMockAudioContext();
    const fetcher = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
    const mixer = new AudioMixer({ audioContext: ctx, fetcher });
    vi.mocked(ctx.decodeAudioData).mockResolvedValue({ duration: 1 } as AudioBuffer);
    const take = mixer.loadAudioBuffer('/clip');
    mixer.dispose();
    expect(await take).toBeNull();
    expect(await mixer.loadAudioBuffer('/clip')).toHaveProperty('duration', 1);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('pauses the background loop and effects independently of the mute preference', async () => {
    vi.useFakeTimers();
    const { ctx } = createMockAudioContext();
    const mixer = new AudioMixer({ audioContext: ctx });
    mixer.startBgm();
    expect(mixer.isBgmRunning()).toBe(true);
    mixer.setHidden(true);
    expect(mixer.isBgmRunning()).toBe(false);
    expect(mixer.isMuted()).toBe(false);
    expect(mixer.getMasterGainNode()?.gain.value).toBe(0);
    const before = vi.mocked(ctx.createOscillator).mock.calls.length;
    mixer.startBgm();
    mixer.playSfx('tap-pop');
    await mixer.playSpeech({ text: 'Hello there!' });
    vi.advanceTimersByTime(5200);
    expect(vi.mocked(ctx.createOscillator).mock.calls.length).toBe(before);
    mixer.setMuted(true);
    mixer.setHidden(false);
    expect(mixer.getMasterGainNode()?.gain.value).toBe(0);
    mixer.setMuted(false);
    mixer.startBgm();
    expect(mixer.getMasterGainNode()?.gain.value).toBe(1);
    expect(mixer.isBgmRunning()).toBe(true);
    mixer.dispose();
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
    const failingFetch = vi.fn(
      async () => new Response('Not Found', { status: 404 }),
    ) as unknown as typeof fetch;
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

  it('resolves book voice bank clips by text, id, and #clip URL fragments', async () => {
    const { loadVoiceBank, clearVoiceBank, voiceClip, encodeClipUrl, parseClipUrl } = await import('../voice.ts');
    const fetcher = vi.fn(async () =>
      new Response(
        JSON.stringify({
          clips: {
            en1: [0, 3200],
            'word-moon': [12000, 820],
            'prompt-1': [22000, 1750],
          },
          texts: {
            'peek under the quilt': 'prompt-1',
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    await loadVoiceBank(
      'bear-borrows-the-moon',
      '/stage-books/bear-borrows-the-moon/voice.json',
      '/stage-books/bear-borrows-the-moon/voice.mp3',
      fetcher,
    );

    expect(voiceClip('Peek under the quilt!')).toEqual({
      url: '/stage-books/bear-borrows-the-moon/voice.mp3',
      offset: 22,
      duration: 1.75,
      id: 'prompt-1',
    });
    expect(voiceClip('Moon')).toEqual({
      url: '/stage-books/bear-borrows-the-moon/voice.mp3',
      offset: 12,
      duration: 0.82,
      id: 'word-moon',
    });

    const encoded = encodeClipUrl('/stage-books/bear-borrows-the-moon/voice.mp3', 12000, 820, 'word-moon');
    expect(parseClipUrl(encoded)).toEqual({
      url: '/stage-books/bear-borrows-the-moon/voice.mp3',
      offset: 12,
      duration: 0.82,
      id: 'word-moon',
    });

    clearVoiceBank();
    expect(voiceClip('Peek under the quilt!')).toBeUndefined();
  });
});
