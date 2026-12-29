import {
  loadLocalEnv,
  redactSecrets,
  resolveOpenAIConfig,
  type OpenAIEnvConfig,
} from '../env.ts';
import { synthesizeOfflineWav } from './offlineWav.ts';

export type AudioGenerationKind =
  | 'narration'
  | 'dialogue'
  | 'word'
  | 'sfx'
  | 'bgm';

export interface OpenAIAudioAdapterOptions {
  apiKey?: string;
  baseUrl?: string;
  ttsModel?: string;
  ttsVoice?: string;
  sfxModel?: string;
  musicModel?: string;
  audioModel?: string;
  offline?: boolean;
  dryRun?: boolean;
  env?: Record<string, string | undefined>;
  envFilePath?: string;
  fetchImpl?: typeof fetch;
}

export interface SpeechGenerationRequest {
  kind: 'narration' | 'dialogue' | 'word';
  text: string;
  voice?: string;
  instructions?: string;
  speed?: number;
  responseFormat?: 'wav' | 'mp3';
  estimatedDurationMs: number;
}

export interface SoundGenerationRequest {
  kind: 'sfx' | 'bgm';
  prompt: string;
  model?: string;
  voice?: string;
  responseFormat?: 'wav' | 'mp3';
  estimatedDurationMs: number;
}

export interface AudioGenerationResult {
  provider: 'openai' | 'offline-fallback';
  model: string;
  mimeType: string;
  extension: 'wav' | 'mp3';
  buffer: Uint8Array;
  durationMs: number;
  offlineFallback: boolean;
}

const KIND_FREQUENCY_MAP: Record<AudioGenerationKind, number> = {
  narration: 330,
  dialogue: 392,
  word: 440,
  sfx: 523.25,
  bgm: 261.63,
};

export class OpenAIAudioAdapter {
  private readonly config: OpenAIEnvConfig;
  private readonly forceOffline: boolean;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAIAudioAdapterOptions = {}) {
    const mergedEnv = options.env
      ? options.env
      : loadLocalEnv({ envFilePath: options.envFilePath });
    const envConfig = resolveOpenAIConfig(mergedEnv);

    const audioModel = options.audioModel ?? envConfig.audioModel;
    this.config = {
      apiKey: options.apiKey?.trim() || envConfig.apiKey,
      baseUrl: (options.baseUrl ?? envConfig.baseUrl).replace(/\/+$/, ''),
      storyModel: envConfig.storyModel,
      ttsModel: options.ttsModel ?? envConfig.ttsModel,
      ttsVoice: options.ttsVoice ?? envConfig.ttsVoice,
      sfxModel: options.sfxModel ?? options.audioModel ?? envConfig.sfxModel,
      musicModel:
        options.musicModel ?? options.audioModel ?? envConfig.musicModel,
      audioModel,
    };

    this.forceOffline = Boolean(options.offline || options.dryRun);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  /**
   * 当未强制离线且存在可用 API Key 时启用在线 OpenAI 生成。
   */
  public isOnlineEnabled(): boolean {
    return !this.forceOffline && Boolean(this.config.apiKey);
  }

  /**
   * 返回不含任何密钥的公开配置，确保诊断日志零敏感信息泄漏。
   */
  public getPublicConfig(): Omit<OpenAIEnvConfig, 'apiKey'> & {
    hasApiKey: boolean;
    mode: 'openai' | 'offline-fallback';
  } {
    return {
      baseUrl: this.config.baseUrl,
      storyModel: this.config.storyModel,
      ttsModel: this.config.ttsModel,
      ttsVoice: this.config.ttsVoice,
      sfxModel: this.config.sfxModel,
      musicModel: this.config.musicModel,
      audioModel: this.config.audioModel,
      hasApiKey: Boolean(this.config.apiKey),
      mode: this.isOnlineEnabled() ? 'openai' : 'offline-fallback',
    };
  }

  /**
   * 生成英文旁白、角色短句或单词点读语音（支持 wav / mp3 输出）。
   */
  public async generateSpeech(
    req: SpeechGenerationRequest,
  ): Promise<AudioGenerationResult> {
    if (!this.isOnlineEnabled()) {
      return this.buildOfflineFallback(req.kind, req.estimatedDurationMs);
    }

    const url = `${this.config.baseUrl}/audio/speech`;
    const voice = req.voice ?? this.config.ttsVoice;
    const format = req.responseFormat ?? 'wav';
    const payload = {
      model: this.config.ttsModel,
      voice,
      input: req.text,
      response_format: format,
      speed: req.speed ?? (req.kind === 'word' ? 0.9 : 0.94),
      instructions:
        req.instructions ??
        'Speak warmly, clearly, and gently for a 5 to 7 year-old English learner.',
    };

    try {
      const response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new Error(
          redactSecrets(
            `OpenAI speech request failed (${response.status}): ${bodyText}`,
            [this.config.apiKey],
          ),
        );
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = new Uint8Array(arrayBuffer);
      if (buffer.byteLength === 0) {
        throw new Error('OpenAI speech response returned an empty audio payload');
      }

      return {
        provider: 'openai',
        model: this.config.ttsModel,
        mimeType: format === 'mp3' ? 'audio/mpeg' : 'audio/wav',
        extension: format,
        buffer,
        durationMs: req.estimatedDurationMs,
        offlineFallback: false,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      throw new Error(redactSecrets(message, [this.config.apiKey]));
    }
  }

  /**
   * 使用 OpenAI 音频模型（如 gpt-audio / gpt-audio-1.5）生成拟声 SFX 或声音片段（支持 wav / mp3 输出）。
   */
  public async generateSound(
    req: SoundGenerationRequest,
  ): Promise<AudioGenerationResult> {
    if (!this.isOnlineEnabled()) {
      return this.buildOfflineFallback(req.kind, req.estimatedDurationMs);
    }

    const model =
      req.model ??
      (req.kind === 'bgm' ? this.config.musicModel : this.config.sfxModel);
    const format = req.responseFormat ?? 'wav';
    const url = `${this.config.baseUrl}/chat/completions`;
    const payload = {
      model,
      modalities: ['text', 'audio'],
      audio: {
        voice: req.voice ?? this.config.ttsVoice,
        format,
      },
      messages: [
        {
          role: 'system',
          content:
            req.kind === 'bgm'
              ? 'You are a children picture-book composer. Produce a gentle, warm acoustic background music cue suitable for ages 5-7.'
              : 'You are a children picture-book Foley designer. Produce a short, crisp, playful sound effect.',
        },
        {
          role: 'user',
          content: req.prompt,
        },
      ],
    };

    try {
      const response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new Error(
          redactSecrets(
            `OpenAI ${req.kind} request failed (${response.status}): ${bodyText}`,
            [this.config.apiKey],
          ),
        );
      }

      const json = (await response.json()) as {
        choices?: Array<{
          message?: {
            audio?: {
              data?: string;
            };
          };
        }>;
      };

      const base64Audio = json.choices?.[0]?.message?.audio?.data;
      if (!base64Audio) {
        throw new Error(
          `OpenAI ${req.kind} response did not contain audio.data`,
        );
      }

      const buffer = new Uint8Array(Buffer.from(base64Audio, 'base64'));
      return {
        provider: 'openai',
        model,
        mimeType: format === 'mp3' ? 'audio/mpeg' : 'audio/wav',
        extension: format,
        buffer,
        durationMs: req.estimatedDurationMs,
        offlineFallback: false,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      throw new Error(redactSecrets(message, [this.config.apiKey]));
    }
  }

  private buildOfflineFallback(
    kind: AudioGenerationKind,
    durationMs: number,
  ): AudioGenerationResult {
    const buffer = synthesizeOfflineWav({
      durationMs,
      frequencyHz: KIND_FREQUENCY_MAP[kind],
      amplitude: kind === 'bgm' ? 0.08 : 0.14,
    });

    return {
      provider: 'offline-fallback',
      model: 'offline-web-audio-synth',
      mimeType: 'audio/wav',
      extension: 'wav',
      buffer,
      durationMs,
      offlineFallback: true,
    };
  }
}
