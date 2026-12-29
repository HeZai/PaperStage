import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface OpenAIEnvConfig {
  apiKey?: string;
  baseUrl: string;
  storyModel: string;
  ttsModel: string;
  ttsVoice: string;
  sfxModel: string;
  musicModel: string;
  audioModel: string;
}

export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_OPENAI_STORY_MODEL = 'gpt-4o-mini';
export const DEFAULT_OPENAI_TTS_MODEL = 'gpt-4o-mini-tts';
export const DEFAULT_OPENAI_TTS_VOICE = 'coral';
export const DEFAULT_OPENAI_AUDIO_MODEL = 'gpt-audio';

/**
 * Parses a `.env` / `.env.local` file into a key-value map without mutating process.env.
 */
export function parseEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }

    if (key) {
      result[key] = value;
    }
  }

  return result;
}

/**
 * Loads `.env.local` from the given directory (or workspace root) if present.
 * Existing entries in `baseEnv` always take precedence over `.env.local`.
 */
export function loadLocalEnv(options?: {
  envFilePath?: string;
  cwd?: string;
  baseEnv?: Record<string, string | undefined>;
}): Record<string, string | undefined> {
  const baseEnv = options?.baseEnv ?? process.env;
  const candidatePaths: string[] = [];

  if (options?.envFilePath) {
    candidatePaths.push(resolve(options.envFilePath));
  } else {
    const cwd = options?.cwd ?? process.cwd();
    candidatePaths.push(resolve(cwd, '.env.local'));
    candidatePaths.push(resolve(cwd, '..', '..', '.env.local'));
  }

  let fileVars: Record<string, string> = {};
  for (const candidate of candidatePaths) {
    if (existsSync(candidate)) {
      const content = readFileSync(candidate, 'utf8');
      fileVars = parseEnvContent(content);
      break;
    }
  }

  const merged: Record<string, string | undefined> = { ...fileVars };
  for (const [key, value] of Object.entries(baseEnv)) {
    if (value !== undefined && value !== '') {
      merged[key] = value;
    }
  }
  return merged;
}

/**
 * 从环境变量解析 OpenAI 配置并提供安全默认值；
 * 若未显式配置 OPENAI_API_KEY，则自动回退至代理注入的 VID_IMAGE_API_KEY。
 */
export function resolveOpenAIConfig(
  env: Record<string, string | undefined>,
): OpenAIEnvConfig {
  const trimOrUndef = (val: string | undefined): string | undefined => {
    const trimmed = val?.trim();
    return trimmed ? trimmed : undefined;
  };

  const audioModel =
    trimOrUndef(env['OPENAI_AUDIO_MODEL']) ?? DEFAULT_OPENAI_AUDIO_MODEL;

  return {
    apiKey: trimOrUndef(env['OPENAI_API_KEY']) ?? trimOrUndef(env['VID_IMAGE_API_KEY']),
    baseUrl: (
      trimOrUndef(env['OPENAI_BASE_URL']) ?? DEFAULT_OPENAI_BASE_URL
    ).replace(/\/+$/, ''),
    storyModel:
      trimOrUndef(env['OPENAI_STORY_MODEL']) ?? DEFAULT_OPENAI_STORY_MODEL,
    ttsModel: trimOrUndef(env['OPENAI_TTS_MODEL']) ?? DEFAULT_OPENAI_TTS_MODEL,
    ttsVoice: trimOrUndef(env['OPENAI_TTS_VOICE']) ?? DEFAULT_OPENAI_TTS_VOICE,
    sfxModel: trimOrUndef(env['OPENAI_SFX_MODEL']) ?? audioModel,
    musicModel: trimOrUndef(env['OPENAI_MUSIC_MODEL']) ?? audioModel,
    audioModel,
  };
}

/**
 * Redacts any OpenAI API keys or explicit secret values from logs and error messages.
 */
export function redactSecrets(
  input: string,
  extraSecrets: Array<string | undefined> = [],
): string {
  let sanitized = input;

  for (const secret of extraSecrets) {
    const trimmed = secret?.trim();
    if (trimmed && trimmed.length >= 4) {
      sanitized = sanitized.split(trimmed).join('[REDACTED]');
    }
  }

  // Redact Bearer tokens and OpenAI sk- style keys
  sanitized = sanitized.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  sanitized = sanitized.replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]');

  return sanitized;
}
