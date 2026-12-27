import { describe, expect, it, vi } from 'vitest';
import { isValidWavBuffer, synthesizeOfflineWav } from '../audio/offlineWav.ts';
import { OpenAIAudioAdapter } from '../audio/openaiAudioAdapter.ts';

describe('OpenAIAudioAdapter', () => {
  it('automatically falls back to deterministic offline WAV when OPENAI_API_KEY is unset', async () => {
    const mockFetch = vi.fn();
    const adapter = new OpenAIAudioAdapter({
      env: {},
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(adapter.isOnlineEnabled()).toBe(false);
    expect(adapter.getPublicConfig().mode).toBe('offline-fallback');
    expect(adapter.getPublicConfig().hasApiKey).toBe(false);

    const speech = await adapter.generateSpeech({
      kind: 'narration',
      text: 'Pip sees the warm sun.',
      estimatedDurationMs: 1800,
    });
    const sfx = await adapter.generateSound({
      kind: 'sfx',
      prompt: 'Gentle wooden window flap opening',
      estimatedDurationMs: 500,
    });
    const bgm = await adapter.generateSound({
      kind: 'bgm',
      prompt: 'Warm acoustic storybook melody',
      estimatedDurationMs: 8000,
    });

    expect(mockFetch).not.toHaveBeenCalled();
    for (const res of [speech, sfx, bgm]) {
      expect(res.provider).toBe('offline-fallback');
      expect(res.offlineFallback).toBe(true);
      expect(res.extension).toBe('wav');
      expect(isValidWavBuffer(res.buffer)).toBe(true);
    }
  });

  it('respects --offline / dryRun even when OPENAI_API_KEY is present', async () => {
    const mockFetch = vi.fn();
    const adapter = new OpenAIAudioAdapter({
      env: { OPENAI_API_KEY: 'sk-test-never-called-12345678' },
      offline: true,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(adapter.isOnlineEnabled()).toBe(false);
    const res = await adapter.generateSpeech({
      kind: 'word',
      text: 'honey',
      estimatedDurationMs: 550,
    });

    expect(mockFetch).not.toHaveBeenCalled();
    expect(res.provider).toBe('offline-fallback');
    expect(isValidWavBuffer(res.buffer)).toBe(true);
  });

  it('supports configurable model names and calls OpenAI endpoints with mocked HTTP', async () => {
    const fakeWav = synthesizeOfflineWav({ durationMs: 120 });
    const fakeBase64 = Buffer.from(fakeWav).toString('base64');
    const calls: Array<{ url: string; init: RequestInit }> = [];

    const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init: init ?? {} });

      if (url.endsWith('/audio/speech')) {
        return new Response(Buffer.from(fakeWav), {
          status: 200,
          headers: { 'Content-Type': 'audio/wav' },
        });
      }

      return new Response(
        JSON.stringify({
          choices: [{ message: { audio: { data: fakeBase64 } } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const adapter = new OpenAIAudioAdapter({
      env: {
        OPENAI_API_KEY: 'sk-test-live-key-9876543210',
        OPENAI_BASE_URL: 'https://api.example.test/v1',
        OPENAI_TTS_MODEL: 'gpt-4o-mini-tts-custom',
        OPENAI_TTS_VOICE: 'sage',
        OPENAI_SFX_MODEL: 'gpt-audio-sfx-custom',
        OPENAI_MUSIC_MODEL: 'gpt-audio-music-custom',
      },
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(adapter.isOnlineEnabled()).toBe(true);
    const publicCfg = adapter.getPublicConfig();
    expect(publicCfg.ttsModel).toBe('gpt-4o-mini-tts-custom');
    expect(publicCfg.sfxModel).toBe('gpt-audio-sfx-custom');
    expect(publicCfg.musicModel).toBe('gpt-audio-music-custom');
    // Public config must never expose apiKey
    expect(JSON.stringify(publicCfg)).not.toContain('sk-test-live-key');

    const speechRes = await adapter.generateSpeech({
      kind: 'narration',
      text: 'Pip sees a sweet honey jar.',
      estimatedDurationMs: 2100,
    });
    const sfxRes = await adapter.generateSound({
      kind: 'sfx',
      prompt: 'Soft paper pop-up fold',
      estimatedDurationMs: 500,
    });
    const bgmRes = await adapter.generateSound({
      kind: 'bgm',
      prompt: 'Warm cream meadow acoustic theme',
      estimatedDurationMs: 10_000,
    });

    expect(speechRes.provider).toBe('openai');
    expect(speechRes.model).toBe('gpt-4o-mini-tts-custom');
    expect(sfxRes.provider).toBe('openai');
    expect(sfxRes.model).toBe('gpt-audio-sfx-custom');
    expect(bgmRes.provider).toBe('openai');
    expect(bgmRes.model).toBe('gpt-audio-music-custom');

    expect(calls).toHaveLength(3);
    expect(calls[0]!.url).toBe('https://api.example.test/v1/audio/speech');
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({
      model: 'gpt-4o-mini-tts-custom',
      voice: 'sage',
    });
    expect(calls[1]!.url).toBe('https://api.example.test/v1/chat/completions');
    expect(JSON.parse(String(calls[1]!.init.body))).toMatchObject({
      model: 'gpt-audio-sfx-custom',
      modalities: ['text', 'audio'],
    });
    expect(calls[2]!.url).toBe('https://api.example.test/v1/chat/completions');
    expect(JSON.parse(String(calls[2]!.init.body))).toMatchObject({
      model: 'gpt-audio-music-custom',
      modalities: ['text', 'audio'],
    });
  });

  it('never leaks OPENAI_API_KEY in thrown errors when HTTP requests fail', async () => {
    const secretKey = 'sk-proj-doNotLeakThisSecret99999';
    const mockFetch = vi.fn(async () => {
      return new Response(
        `Unauthorized: invalid token Bearer ${secretKey} (${secretKey})`,
        { status: 401 },
      );
    });

    const adapter = new OpenAIAudioAdapter({
      env: { OPENAI_API_KEY: secretKey },
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await expect(
      adapter.generateSpeech({
        kind: 'narration',
        text: 'Pip wakes up.',
        estimatedDurationMs: 1200,
      }),
    ).rejects.toThrowError(/\[REDACTED\]/);

    try {
      await adapter.generateSound({
        kind: 'bgm',
        prompt: 'Warm melody',
        estimatedDurationMs: 4000,
      });
      expect.unreachable('Expected generateSound to reject');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      expect(msg).not.toContain(secretKey);
      expect(msg).not.toContain('doNotLeakThisSecret');
      expect(msg).toContain('[REDACTED]');
    }
  });

  it('supports mp3 responseFormat and per-request gpt-audio-1.5 model override', async () => {
    const fakeMp3 = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00]);
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/audio/speech')) {
        return new Response(Buffer.from(fakeMp3), {
          status: 200,
          headers: { 'Content-Type': 'audio/mpeg' },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { audio: { data: Buffer.from(fakeMp3).toString('base64') } } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const adapter = new OpenAIAudioAdapter({
      env: { VID_IMAGE_API_KEY: 'proxy-fallback-token-9999' },
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const tts = await adapter.generateSpeech({
      kind: 'word',
      text: 'moon',
      responseFormat: 'mp3',
      estimatedDurationMs: 600,
    });
    expect(tts.extension).toBe('mp3');
    expect(tts.mimeType).toBe('audio/mpeg');

    const sfx = await adapter.generateSound({
      kind: 'sfx',
      prompt: 'Splish!',
      model: 'gpt-audio-1.5',
      responseFormat: 'mp3',
      estimatedDurationMs: 700,
    });
    expect(sfx.model).toBe('gpt-audio-1.5');
    expect(sfx.extension).toBe('mp3');
    expect(sfx.mimeType).toBe('audio/mpeg');
  });
});
