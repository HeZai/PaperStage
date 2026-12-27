import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_OPENAI_AUDIO_MODEL,
  DEFAULT_OPENAI_TTS_MODEL,
  loadLocalEnv,
  parseEnvContent,
  redactSecrets,
  resolveOpenAIConfig,
} from '../env.ts';

describe('env & secret redaction utilities', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses .env.local content with comments and quotes', () => {
    const parsed = parseEnvContent(`
      # Comment line
      OPENAI_API_KEY="sk-test-1234567890"
      OPENAI_TTS_MODEL='gpt-4o-mini-tts'
      OPENAI_AUDIO_MODEL=gpt-audio
    `);

    expect(parsed['OPENAI_API_KEY']).toBe('sk-test-1234567890');
    expect(parsed['OPENAI_TTS_MODEL']).toBe('gpt-4o-mini-tts');
    expect(parsed['OPENAI_AUDIO_MODEL']).toBe('gpt-audio');
  });

  it('loads .env.local while allowing process env to take precedence', () => {
    const dir = mkdtempSync(join(tmpdir(), 'paperstage-env-'));
    tempDirs.push(dir);
    const envPath = join(dir, '.env.local');
    writeFileSync(
      envPath,
      'OPENAI_API_KEY=sk-from-file-123456\nOPENAI_TTS_MODEL=custom-file-tts\n',
    );

    const merged = loadLocalEnv({
      envFilePath: envPath,
      baseEnv: {
        OPENAI_TTS_MODEL: 'override-env-tts',
      },
    });

    const config = resolveOpenAIConfig(merged);
    expect(config.apiKey).toBe('sk-from-file-123456');
    expect(config.ttsModel).toBe('override-env-tts');
    expect(config.sfxModel).toBe(DEFAULT_OPENAI_AUDIO_MODEL);
    expect(config.musicModel).toBe(DEFAULT_OPENAI_AUDIO_MODEL);
  });

  it('falls back to sensible latest defaults when env vars are unset', () => {
    const config = resolveOpenAIConfig({});
    expect(config.apiKey).toBeUndefined();
    expect(config.ttsModel).toBe(DEFAULT_OPENAI_TTS_MODEL);
    expect(config.sfxModel).toBe(DEFAULT_OPENAI_AUDIO_MODEL);
    expect(config.musicModel).toBe(DEFAULT_OPENAI_AUDIO_MODEL);
  });

  it('falls back to VID_IMAGE_API_KEY when OPENAI_API_KEY is unset', () => {
    const config = resolveOpenAIConfig({ VID_IMAGE_API_KEY: 'proxy-token-fallback-1234' });
    expect(config.apiKey).toBe('proxy-token-fallback-1234');
  });

  it('redacts sk- keys, Bearer tokens, and explicit secret values', () => {
    const secret = 'sk-proj-superSecretKeyValue12345';
    const raw = `Auth failed for Bearer ${secret} using key ${secret}`;
    const cleaned = redactSecrets(raw, [secret]);

    expect(cleaned).not.toContain(secret);
    expect(cleaned).not.toContain('superSecretKeyValue');
    expect(cleaned).toContain('[REDACTED]');
  });
});
