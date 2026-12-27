import { resource } from '../../data/stageResource.ts';
import {
  getActiveVoiceBankAudioUrl,
  parseClipUrl,
  stripClipFragment,
  voiceClip,
} from './voice.ts';
import { getSharedAudioContext, unlockWebAudio } from '../audioUnlock.ts';

// 公共干声纸艺与道具拟音雪碧图偏移、时长、音量倍率与回放速率。
// 单个短缓冲常驻内存，保证触屏拨动转盘与翻页边角零延迟响应。
const foleyUrl = '/voice/paper.mp3';
const foley = {
  edge: [0, 0.471, 0.18, 1.22],
  'page-turn': [0.471, 0.572, 0.29, 1.04],
  land: [1.043, 0.397, 0.48, 1.06],
  unfold: [1.44, 0.569, 0.33, 1.11],
  slide: [2.009, 0.526, 0.34, 0.96],
  tick: [2.535, 0.3, 0.31, 0.94],
  splash: [2.835, 1.37, 0.35, 1.16],
  clink: [4.205, 0.62, 0.35, 1.06],
} as const;

export type AudioBusName = 'bgm' | 'speech' | 'sfx';

export type SfxPreset =
  | keyof typeof foley
  | 'tap-pop'
  | 'munch'
  | 'hop'
  | 'giggle'
  | 'sparkle'
  | 'hint'
  | (string & {});

/** 挂载在每个 AudioBufferSourceNode 上的只读探针元数据，供 E2E 区分三轨并校验非静音。 */
export interface PaperStageAudioMeta {
  readonly bus: AudioBusName;
  readonly id: string;
  readonly url: string;
}

export interface PlaySpeechOptions {
  /** 静态音频 URL（MP3/WAV/OGG），支持附带 `#clip=startMs,durationMs` 切片参数 */
  url?: string;
  /** 朗读英文文本，用于语音索引匹配、Web Speech API 回退与时长估算 */
  text: string;
  /** 语速倍率（如单词点读 0.78、整句朗读 0.96） */
  rate?: number;
  /** 离线或 CI 兜底的确定性时长（毫秒） */
  durationMs?: number;
  /** 暂停恢复时的续播偏移（毫秒） */
  offsetMs?: number;
  /** 共享雪碧图中的切片起始偏移（秒） */
  clipStartSec?: number;
  /** 共享雪碧图中的切片时长（秒） */
  clipDurationSec?: number;
  /** 音轨标识，供 E2E 探针记录 */
  trackId?: string;
  /** 音量倍率 [0..1] */
  volume?: number;
  /** 语音开始播放时触发 */
  onStart?: () => void;
  /** 语音自然播完时触发（取消时不触发） */
  onEnd?: () => void;
}

export interface AudioMixerOptions {
  /** 可选注入的 AudioContext（便于单元测试或复用外部上下文） */
  audioContext?: AudioContext | null;
  /** 语音播报期间的 BGM 压低分贝数（默认 11 dB，限制在 10–12 dB） */
  duckDb?: number;
  /** 各总线默认基础增益 */
  baseBgmGain?: number;
  baseSpeechGain?: number;
  baseSfxGain?: number;
  /** 解码缓冲 LRU 缓存上限（默认 16） */
  maxCacheEntries?: number;
  /** 可选自定义 fetch 实现（用于单测） */
  fetcher?: typeof fetch;
}

interface SfxBankClip {
  start: number;
  duration: number;
  level: number;
  rate: number;
}

interface SfxBankState {
  slug: string;
  audioUrl: string;
  clips: Map<string, SfxBankClip>;
}

interface BgmVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  url: string;
}

interface SfxBankManifest {
  clips?: Record<string, number[]>;
  [key: string]: unknown;
}

const bgmLoopStarts = new WeakMap<AudioBuffer, number>();

/**
 * 在解码后的 BGM 缓冲区上执行一次 2.2s 等功率余弦交叉淡入淡出：
 * 首次播放保留自然前奏，循环回绕时直接跳至 `loopStart` 实现零爆音无缝衔接。
 */
function joinBgmEnds(buffer: AudioBuffer): number {
  const cached = bgmLoopStarts.get(buffer);
  if (cached !== undefined) return cached;
  if (
    !buffer ||
    typeof buffer.getChannelData !== 'function' ||
    !Number.isFinite(buffer.sampleRate) ||
    !Number.isFinite(buffer.length) ||
    !Number.isFinite(buffer.numberOfChannels)
  ) {
    return 0;
  }
  const count = Math.min(Math.round(buffer.sampleRate * 2.2), Math.floor(buffer.length / 4));
  if (count < 2) {
    bgmLoopStarts.set(buffer, 0);
    return 0;
  }
  const tail = buffer.length - count;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    if (!data || data.length < buffer.length) continue;
    for (let i = 0; i < count; i++) {
      const phase = (i / (count - 1)) * (Math.PI / 2);
      data[tail + i] = data[tail + i]! * Math.cos(phase) + data[i]! * Math.sin(phase);
    }
  }
  const loopStart = count / buffer.sampleRate;
  bgmLoopStarts.set(buffer, loopStart);
  return loopStart;
}

/**
 * 为 AudioBufferSourceNode 挂载只读的 `paperStageAudio` 元数据，供 E2E 验证三轨音频。
 */
function attachAudioMeta(source: AudioBufferSourceNode, meta: PaperStageAudioMeta): void {
  try {
    Object.defineProperty(source, 'paperStageAudio', {
      value: Object.freeze(meta),
      enumerable: true,
      configurable: true,
    });
  } catch {
    // 忽略只读宿主对象异常
  }
}

/**
 * 将分贝值转换为线性增益倍率。例如 -11 dB ≈ 0.2818。
 */
export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * 估算面向儿童的英文朗读自然时长（毫秒）。
 */
export function estimateSpeechDurationMs(text: string, rate = 0.96): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const safeRate = Math.max(0.5, Math.min(1.6, rate));
  if (words <= 1) {
    return Math.round(720 / safeRate);
  }
  // 幼儿英文朗读平均约 340ms/词 + 280ms 句尾留白
  return Math.max(900, Math.round((words * 340 + 280) / safeRate));
}

interface ActiveSpeechHandle {
  id: number;
  cancel: () => void;
}

/**
 * PaperStage 三轨 Web Audio 混音器：
 * - 3 条独立 GainNode 总线：`bgm`、`speech`、`sfx` -> `masterGain` -> `destination`
 * - 语音播放期间自动平滑压低 BGM 10–12 dB（默认 11 dB），播完自动恢复
 * - 支持每本 3D 机关书独立的无缝循环 BGM、专属 SFX 雪碧图与语音雪碧图切片播放
 * - 缺失文件或离线环境下自动优雅回退至程序化合成音 + Web Speech API / 确定性时钟，绝不抛错阻塞
 */
export class AudioMixer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buses: Record<AudioBusName, GainNode | null> = {
    bgm: null,
    speech: null,
    sfx: null,
  };

  private readonly duckDb: number;
  private readonly baseGains: Record<AudioBusName, number>;
  private readonly maxCacheEntries: number;
  private readonly fetcher?: typeof fetch;

  private muted = false;
  private hidden = false;
  private ducked = false;
  private currentBgmGain: number;
  private activeSpeechCount = 0;
  private speechCounter = 0;
  private activeSpeech: ActiveSpeechHandle | null = null;

  private bgmRunning = false;
  private bgmUrl: string | null = null;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStepIndex = 0;
  private bgmGeneration = 0;
  private bgmVoice: BgmVoice | null = null;
  private bgmFading: BgmVoice | null = null;

  private sfxBank: SfxBankState | null = null;
  private sfxBankGeneration = 0;

  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly inFlight = new Map<string, Promise<AudioBuffer | null>>();
  private readonly retryAfter = new Map<string, number>();
  private cacheGeneration = 0;

  constructor(options: AudioMixerOptions = {}) {
    const rawDuck = options.duckDb ?? 11;
    this.duckDb = Math.max(10, Math.min(12, Math.abs(rawDuck)));
    this.baseGains = {
      bgm: options.baseBgmGain ?? 0.32,
      speech: options.baseSpeechGain ?? 1.0,
      sfx: options.baseSfxGain ?? 0.68,
    };
    this.maxCacheEntries = Math.max(4, options.maxCacheEntries ?? 16);
    this.currentBgmGain = this.baseGains.bgm;
    this.fetcher = options.fetcher;

    if (options.audioContext) {
      this.attachAudioContext(options.audioContext);
    }
  }

  /** 将指定 AudioContext 挂载到三轨混音图。 */
  attachAudioContext(ctx: AudioContext | null): boolean {
    if (!ctx) return false;
    if (this.ctx === ctx && this.masterGain) {
      return true;
    }

    try {
      const master = ctx.createGain();
      const bgm = ctx.createGain();
      const speech = ctx.createGain();
      const sfx = ctx.createGain();

      master.gain.value = this.muted || this.hidden ? 0 : 1;
      bgm.gain.value = this.ducked ? this.getDuckedBgmGain() : this.baseGains.bgm;
      speech.gain.value = this.baseGains.speech;
      sfx.gain.value = this.baseGains.sfx;

      bgm.connect(master);
      speech.connect(master);
      sfx.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.buses = { bgm, speech, sfx };
      this.currentBgmGain = bgm.gain.value;
      return true;
    } catch {
      return false;
    }
  }

  /** 在用户手势回调中解锁 Safari/iPad Web Audio 并预热公共纸艺音效。 */
  async unlock(): Promise<boolean> {
    const unlocked = await unlockWebAudio();
    const shared = getSharedAudioContext();
    if (shared) {
      this.attachAudioContext(shared);
    }
    if (unlocked && !this.muted) {
      void this.loadAudioBuffer(foleyUrl);
      if (this.sfxBank) void this.loadAudioBuffer(this.sfxBank.audioUrl);
    }
    return unlocked;
  }

  /** 确保复用全局已解锁的共享 AudioContext。 */
  syncSharedContext(): void {
    if (!this.ctx) {
      const shared = getSharedAudioContext();
      if (shared) {
        this.attachAudioContext(shared);
      }
    }
  }

  getBusNode(bus: AudioBusName): GainNode | null {
    return this.buses[bus];
  }

  getMasterGainNode(): GainNode | null {
    return this.masterGain;
  }

  getDuckDb(): number {
    return this.duckDb;
  }

  getDuckedBgmGain(): number {
    return this.baseGains.bgm * dbToGain(-this.duckDb);
  }

  getCurrentBgmGain(): number {
    return this.currentBgmGain;
  }

  isDucked(): boolean {
    return this.ducked;
  }

  get speechVersion() {
    return this.speechCounter;
  }

  isMuted(): boolean {
    return this.muted;
  }

  isBgmRunning(): boolean {
    return this.bgmRunning;
  }

  /** 通过主增益节点静音或取消静音全部三轨。 */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.cancelSpeech();
    if (this.muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // 忽略浏览器 speechSynthesis 异常
      }
    }

    this.updateMasterGain();
  }

  /** 标签页进入后台时暂停播放且保留用户的静音偏好。 */
  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    if (hidden) {
      this.stopBgm();
      this.cancelSpeech();
    }
    this.updateMasterGain();
  }

  private updateMasterGain(): void {
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime ?? 0;
      const target = this.muted || this.hidden ? 0 : 1;
      try {
        this.masterGain.gain.cancelScheduledValues?.(now);
        this.masterGain.gain.setValueAtTime?.(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime?.(target, now + 0.06);
      } catch {
        this.masterGain.gain.value = target;
      }
    }
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** 语音起播时平滑压低 BGM（默认 -11 dB）。 */
  duckBgm(rampSeconds = 0.16): void {
    this.ducked = true;
    const target = this.getDuckedBgmGain();
    this.currentBgmGain = target;
    this.rampBusGain('bgm', target, rampSeconds);
  }

  /** 语音结束时平滑恢复 BGM 至基础音量。 */
  unduckBgm(rampSeconds = 0.34): void {
    this.ducked = false;
    const target = this.baseGains.bgm;
    this.currentBgmGain = target;
    this.rampBusGain('bgm', target, rampSeconds);
  }

  private rampBusGain(bus: AudioBusName, targetGain: number, rampSeconds: number): void {
    const node = this.buses[bus];
    if (!node || !this.ctx) return;

    const now = this.ctx.currentTime ?? 0;
    try {
      node.gain.cancelScheduledValues?.(now);
      node.gain.setValueAtTime?.(node.gain.value, now);
      node.gain.linearRampToValueAtTime?.(targetGain, now + Math.max(0.01, rampSeconds));
    } catch {
      node.gain.value = targetGain;
    }
  }

  /** 立即释放一个正在播放或淡出的 BGM 音频源。 */
  private silenceBgmVoice(voice: BgmVoice): void {
    try {
      voice.source.onended = null;
      voice.source.stop();
      voice.source.disconnect();
      voice.gain.disconnect();
    } catch {
      // 忽略已停止节点异常
    }
  }

  /** 将当前 BGM 音频源平滑淡出（默认 0.6s 交叉切书）或立即停止。 */
  private retireBgmVoice(fadeSeconds: number): void {
    const voice = this.bgmVoice;
    if (this.bgmFading && (voice || !fadeSeconds)) {
      this.silenceBgmVoice(this.bgmFading);
      this.bgmFading = null;
    }
    if (!voice) return;
    this.bgmVoice = null;
    if (!fadeSeconds || !this.ctx || this.ctx.state === 'suspended') {
      this.silenceBgmVoice(voice);
      return;
    }
    this.bgmFading = voice;
    const now = this.ctx.currentTime ?? 0;
    try {
      voice.gain.gain.cancelScheduledValues?.(now);
      voice.gain.gain.setValueAtTime?.(voice.gain.gain.value, now);
      voice.gain.gain.linearRampToValueAtTime?.(0, now + fadeSeconds);
      voice.source.onended = () => {
        if (this.bgmFading === voice) this.bgmFading = null;
        try {
          voice.source.disconnect();
          voice.gain.disconnect();
        } catch {
          // 忽略断开异常
        }
      };
      voice.source.stop(now + fadeSeconds + 0.02);
    } catch {
      this.silenceBgmVoice(voice);
      if (this.bgmFading === voice) this.bgmFading = null;
    }
  }

  private stopSynthBgmTimer(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  /** 启动原版 C 大调五声音阶柔和八音盒振荡器（用于 Pip 或外部 BGM 加载失败兜底）。 */
  private startSynthBgmLoop(): void {
    this.stopSynthBgmTimer();
    const melodyHz = [523.25, 659.25, 783.99, 659.25, 587.33, 440.0, 523.25, 392.0];
    const playNote = () => {
      if (!this.bgmRunning || this.muted || this.hidden) return;
      this.syncSharedContext();
      if (!this.ctx || !this.buses.bgm || this.ctx.state === 'suspended') return;

      const freq = melodyHz[this.bgmStepIndex % melodyHz.length]!;
      this.bgmStepIndex += 1;

      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.14, now + 0.04);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

        osc.connect(env);
        env.connect(this.buses.bgm);
        osc.start(now);
        osc.stop(now + 1.4);
      } catch {
        // 受限环境下忽略振荡器调度错误
      }
    };

    playNote();
    this.bgmTimer = setInterval(playNote, 1500);
  }

  /**
   * 在 `bgm` 总线上启动背景音乐：
   * - 传入 `url` 时加载本书专属 MP3 BGM，解码后执行 2.2s 余弦等功率无缝循环并以 0.6s 交叉淡入淡出切歌；
   * - 显式传入 `undefined` 或未设置过 URL 时播放柔和八音盒合成循环（兼容 Pip 原行为）；
   * - 外部 BGM 加载/解码失败时自动静默回退至八音盒合成循环。
   */
  startBgm(url?: string): void {
    this.syncSharedContext();
    const hasExplicitArg = arguments.length > 0;
    const nextUrl = hasExplicitArg ? (url ? stripClipFragment(url) : null) : this.bgmUrl;
    const urlChanged = nextUrl !== this.bgmUrl;
    this.bgmUrl = nextUrl;

    if (this.hidden || this.muted) {
      if (urlChanged) {
        this.bgmGeneration += 1;
        this.retireBgmVoice(0);
      }
      return;
    }

    // 同一首外部 BGM 已在播放中，避免重复重启
    if (this.bgmRunning && !urlChanged && (this.bgmUrl ? this.bgmVoice?.url === this.bgmUrl : this.bgmTimer !== null)) {
      return;
    }

    this.bgmRunning = true;
    const gen = ++this.bgmGeneration;

    if (!this.bgmUrl) {
      this.retireBgmVoice(0.6);
      this.startSynthBgmLoop();
      return;
    }

    const targetUrl = this.bgmUrl;
    this.stopSynthBgmTimer();
    void this.loadAudioBuffer(targetUrl).then((buffer) => {
      if (gen !== this.bgmGeneration || !this.bgmRunning || this.hidden || this.muted) return;
      this.syncSharedContext();
      if (!buffer || !this.ctx || !this.buses.bgm) {
        // 加载失败或上下文不可用时平滑回退到八音盒合成音
        this.retireBgmVoice(0.2);
        this.startSynthBgmLoop();
        return;
      }

      try {
        const loopStart = joinBgmEnds(buffer);
        const source = this.ctx.createBufferSource();
        const env = this.ctx.createGain();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = loopStart;
        attachAudioMeta(source, { bus: 'bgm', id: targetUrl, url: targetUrl });

        const now = this.ctx.currentTime ?? 0;
        env.gain.setValueAtTime?.(0, now);
        env.gain.linearRampToValueAtTime?.(1, now + 0.6);
        if (typeof env.gain.linearRampToValueAtTime !== 'function') {
          env.gain.value = 1;
        }

        source.connect(env);
        env.connect(this.buses.bgm);

        const voice: BgmVoice = { source, gain: env, url: targetUrl };
        source.onended = () => {
          if (this.bgmVoice === voice) this.bgmVoice = null;
          if (this.bgmFading === voice) this.bgmFading = null;
          try {
            source.disconnect();
            env.disconnect();
          } catch {
            // 忽略断开异常
          }
        };

        this.retireBgmVoice(0.6);
        this.bgmVoice = voice;
        source.start(now, 0);
      } catch {
        this.retireBgmVoice(0.2);
        this.startSynthBgmLoop();
      }
    });
  }

  /** 停止当前 BGM（保留 `bgmUrl` 以便标签页切回前台时无缝续播）。 */
  stopBgm(): void {
    this.bgmRunning = false;
    this.bgmGeneration += 1;
    this.stopSynthBgmTimer();
    this.retireBgmVoice(0);
  }

  /**
   * 加载当前 3D 机关书的专属 SFX 雪碧图索引（sfx.json）并后台预解码 sfx.mp3。
   */
  async loadSfxBank(slug: string, manifestUrl: string, audioUrl: string): Promise<void> {
    const gen = ++this.sfxBankGeneration;
    const fetchFn = this.fetcher ?? (typeof fetch !== 'undefined' ? fetch : undefined);
    if (!fetchFn) return;

    try {
      const response = await fetchFn(resource(manifestUrl));
      if (!response.ok) return;
      const raw = (await response.json()) as SfxBankManifest;
      if (gen !== this.sfxBankGeneration) return;

      const sourceMap =
        raw && typeof raw.clips === 'object' && raw.clips !== null
          ? raw.clips
          : (raw as Record<string, number[]>);
      const clips = new Map<string, SfxBankClip>();

      for (const [id, tuple] of Object.entries(sourceMap)) {
        if (!Array.isArray(tuple) || tuple.length < 2) continue;
        const startMs = Number(tuple[0]);
        const durMs = Number(tuple[1]);
        if (!Number.isFinite(startMs) || !Number.isFinite(durMs) || durMs <= 0) continue;
        const level = Number.isFinite(Number(tuple[2])) ? Number(tuple[2]) : 0.92;
        const rate = Number.isFinite(Number(tuple[3])) ? Number(tuple[3]) : 1;
        clips.set(id, {
          start: Math.max(0, startMs) / 1000,
          duration: durMs / 1000,
          level,
          rate,
        });
      }

      const cleanAudioUrl = stripClipFragment(audioUrl);
      this.sfxBank = { slug, audioUrl: cleanAudioUrl, clips };
      if (!this.muted && !this.hidden) {
        await this.loadAudioBuffer(cleanAudioUrl);
      }
    } catch {
      // 索引加载失败时保持原有公共纸艺音效与合成兜底，绝不阻断阅读
    }
  }

  /** 清空本书专属 SFX 雪碧图并重置外部 BGM 绑定（如切回 Pip's Honey Picnic 时）。 */
  clearSfxBank(): void {
    this.sfxBankGeneration += 1;
    this.sfxBank = null;
    if (this.bgmUrl) {
      this.bgmUrl = null;
      this.stopBgm();
    }
  }

  /** 返回受保护不应被 LRU 缓存逐出的活跃音频 URL 集合。 */
  private getPinnedCacheUrls(): Set<string> {
    const pinned = new Set<string>([foleyUrl]);
    if (this.bgmUrl) pinned.add(this.bgmUrl);
    if (this.sfxBank?.audioUrl) pinned.add(this.sfxBank.audioUrl);
    const activeVoice = getActiveVoiceBankAudioUrl();
    if (activeVoice) pinned.add(activeVoice);
    return pinned;
  }

  /**
   * 加载并解码静态音频（MP3/WAV/OGG）并写入内存 LRU 缓存（上限 16，锁定当前书活跃音频与 paper.mp3）。
   * 网络错误、非音频响应或解码失败时静默返回 null。
   */
  async loadAudioBuffer(rawUrl: string): Promise<AudioBuffer | null> {
    const url = stripClipFragment(rawUrl);
    if (!url || (this.retryAfter.get(url) ?? 0) > Date.now()) return null;
    this.retryAfter.delete(url);
    const cached = this.bufferCache.get(url);
    if (cached) {
      this.bufferCache.delete(url);
      this.bufferCache.set(url, cached);
      return cached;
    }
    const pending = this.inFlight.get(url);
    if (pending) return pending;
    const generation = this.cacheGeneration;
    const request = this.decode(url, generation).finally(() => {
      if (this.inFlight.get(url) === request) this.inFlight.delete(url);
    });
    this.inFlight.set(url, request);
    return request;
  }

  private async decode(url: string, generation: number): Promise<AudioBuffer | null> {
    this.syncSharedContext();
    if (!this.ctx || typeof this.ctx.decodeAudioData !== 'function') {
      return null;
    }

    const fetchFn = this.fetcher ?? (typeof fetch !== 'undefined' ? fetch : undefined);
    if (!fetchFn) return null;

    const unavailable = () => {
      if (this.cacheGeneration === generation) {
        // 离线或临时超时后短暂退避，稍后再次打开页面可自动重试恢复
        if (this.retryAfter.size >= 32) this.retryAfter.delete(this.retryAfter.keys().next().value!);
        this.retryAfter.set(url, Date.now() + 2500);
      }
      return null;
    };
    // 防止网络挂起阻塞阅读流程，4 秒超时后平滑走兜底逻辑
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetchFn(resource(url), { signal: controller.signal });
      if (!response.ok || response.headers?.get?.('content-type')?.includes('text/html'))
        return unavailable();
      const data = await response.arrayBuffer();
      if (!data?.byteLength) return unavailable();
      const decoded = await this.ctx.decodeAudioData(data);
      if (generation !== this.cacheGeneration) return null;
      // 保持最多 maxCacheEntries（默认 16）份解码缓冲，优先保护当前书活跃音轨与公共纸艺音
      if (this.bufferCache.size >= this.maxCacheEntries) {
        const pinned = this.getPinnedCacheUrls();
        let evicted = false;
        for (const key of this.bufferCache.keys()) {
          if (!pinned.has(key)) {
            this.bufferCache.delete(key);
            evicted = true;
            break;
          }
        }
        if (!evicted) {
          const oldest = this.bufferCache.keys().next().value;
          if (oldest !== undefined) this.bufferCache.delete(oldest);
        }
      }
      this.bufferCache.set(url, decoded);
      return decoded;
    } catch {
      return unavailable();
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * 播放英文朗读（整句旁白、角色短句、单词点读或互动任务提示）。
   * 支持 `clipStartSec`/`clipDurationSec` 与 `#clip=` 雪碧图切片播放；
   * 播放期间自动压低 BGM 10–12 dB，结束后平滑恢复；缺音轨时自动回退至 Web Speech API + 确定性时钟。
   */
  async playSpeech(options: PlaySpeechOptions): Promise<{ usedFallback: boolean; durationMs: number }> {
    this.syncSharedContext();
    this.cancelSpeech();

    if (this.hidden) return { usedFallback: false, durationMs: 0 };
    const speechId = ++this.speechCounter;
    const rate = options.rate ?? 0.96;
    const estimatedDurationMs = options.durationMs ?? estimateSpeechDurationMs(options.text, rate);

    let cancelled = false;
    let finished = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let activeSource: AudioBufferSourceNode | null = null;
    let activeGain: GainNode | null = null;

    const finalize = (wasCancelled: boolean) => {
      if (finished) return;
      finished = true;
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (activeSource) {
        try {
          activeSource.onended = null;
          if (wasCancelled && activeGain && this.ctx?.state === 'running') {
            const t = this.ctx.currentTime;
            const source = activeSource,
              gain = activeGain;
            gain.gain.cancelScheduledValues(t);
            gain.gain.setValueAtTime(gain.gain.value, t);
            gain.gain.linearRampToValueAtTime(0, t + 0.016);
            source.onended = () => {
              source.disconnect();
              gain.disconnect();
            };
            source.stop(t + 0.02);
          } else {
            activeSource.disconnect();
            activeGain?.disconnect();
          }
        } catch {
          // 音源已停止
        }
        activeSource = null;
      }
      if (this.activeSpeech?.id === speechId) {
        this.activeSpeech = null;
      }
      this.activeSpeechCount = Math.max(0, this.activeSpeechCount - 1);
      if (this.activeSpeechCount === 0) {
        this.unduckBgm();
      }
      if (!wasCancelled) {
        options.onEnd?.();
      }
    };

    const handle: ActiveSpeechHandle = {
      id: speechId,
      cancel: () => {
        cancelled = true;
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            window.speechSynthesis.cancel();
          } catch {
            // 忽略异常
          }
        }
        finalize(true);
      },
    };

    this.activeSpeech = handle;
    this.activeSpeechCount += 1;
    this.duckBgm();
    options.onStart?.();

    // 1) 解析真实音频 URL 与雪碧图切片偏移（优先使用显式 clipStartSec / clipDurationSec）
    const clip =
      options.url && (options.clipStartSec !== undefined || options.clipDurationSec !== undefined)
        ? {
            url: parseClipUrl(options.url).url,
            offset: Math.max(0, options.clipStartSec ?? 0),
            duration: options.clipDurationSec,
            id: options.trackId ?? options.text,
          }
        : voiceClip(options.text, options.url);

    if (!this.muted && clip && this.ctx && this.buses.speech) {
      const buffer = await this.loadAudioBuffer(clip.url);
      if (cancelled) {
        return { usedFallback: false, durationMs: 0 };
      }
      if (buffer && this.ctx && this.buses.speech) {
        try {
          const source = this.ctx.createBufferSource();
          source.buffer = buffer;
          attachAudioMeta(source, {
            bus: 'speech',
            id: clip.id ?? options.trackId ?? options.text,
            url: clip.url,
          });
          const seek = Math.max(0, (options.offsetMs ?? 0) / 1000);
          const remainingInBuffer = Number.isFinite(buffer.duration)
            ? buffer.duration - clip.offset
            : clip.duration ?? estimatedDurationMs / 1000;
          const length = Math.max(0, Math.min(remainingInBuffer, clip.duration ?? Infinity) - seek);
          // 已录制的真人/AI 语音已具备合适语速与音高，保持原速播放
          source.playbackRate.value = 1;
          const gainNode = this.ctx.createGain();
          activeGain = gainNode;
          gainNode.gain.value = options.volume ?? 1;
          if (seek > 0) {
            const now = this.ctx.currentTime;
            gainNode.gain.setValueAtTime(0, now);
            gainNode.gain.linearRampToValueAtTime(options.volume ?? 1, now + 0.014);
          }
          source.connect(gainNode);
          gainNode.connect(this.buses.speech);
          activeSource = source;

          const durationMs = Math.round(length * 1000);
          source.onended = () => finalize(false);
          source.start(0, clip.offset + seek, length);
          return { usedFallback: false, durationMs };
        } catch {
          // 解码或调度异常时平滑落入合成兜底
        }
      }
    }

    if (cancelled) {
      return { usedFallback: true, durationMs: 0 };
    }

    // 2) 离线兜底：轻柔提示音 + 浏览器 Web Speech API（若可用）+ 确定性完成时钟
    if (!this.muted) this.playSoftSpeechCueTone();

    if (
      !this.muted &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    ) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(options.text);
        utterance.lang = 'en-US';
        utterance.rate = rate;
        utterance.pitch = 1.08;
        utterance.volume = options.volume ?? 0.92;
        utterance.onend = () => {
          if (!cancelled) finalize(false);
        };
        utterance.onerror = () => {
          // 交由确定性定时器平稳收尾
        };
        window.speechSynthesis.speak(utterance);
      } catch {
        // 无头或受限环境由确定性定时器驱动收尾
      }
    }

    fallbackTimer = setTimeout(() => {
      if (!cancelled) {
        finalize(false);
      }
    }, estimatedDurationMs);

    return { usedFallback: true, durationMs: estimatedDurationMs };
  }

  /** 立即取消正在播放的语音并平滑恢复 BGM 音量。 */
  cancelSpeech(): void {
    if (this.activeSpeech) {
      this.activeSpeech.cancel();
      this.activeSpeech = null;
    } else if (this.ducked) {
      this.activeSpeechCount = 0;
      this.unduckBgm();
    }
  }

  /**
   * 在音效总线即时播放一条道具/机关音效（优先命中当前书专属 SFX 雪碧图，其次公共 paper.mp3，最后合成兜底）。
   * 手势触发后绝不阻塞等待网络，避免音效延迟。
   */
  playSfx(preset: SfxPreset, levelScale = 1): void {
    this.syncSharedContext();
    if (this.hidden || this.muted || !this.ctx || !this.buses.sfx) return;
    if (this.ctx.state === 'suspended') return;

    try {
      const now = this.ctx.currentTime;

      // 1) 优先命中当前书专属 GPT sound + Foley 雪碧图
      if (this.sfxBank) {
        const bookClip = this.sfxBank.clips.get(preset);
        if (bookClip) {
          const buffer = this.bufferCache.get(this.sfxBank.audioUrl);
          if (buffer) {
            const sample = this.ctx.createBufferSource();
            const volume = this.ctx.createGain();
            sample.buffer = buffer;
            sample.playbackRate.value = bookClip.rate;
            volume.gain.value = bookClip.level * levelScale;
            attachAudioMeta(sample, { bus: 'sfx', id: preset, url: this.sfxBank.audioUrl });
            sample.connect(volume);
            volume.connect(this.buses.sfx);
            sample.onended = () => {
              sample.disconnect();
              volume.disconnect();
            };
            sample.start(now, bookClip.start, bookClip.duration);
            return;
          }
          void this.loadAudioBuffer(this.sfxBank.audioUrl);
        }
      }

      // 2) 回退公共干声纸艺雪碧图（/voice/paper.mp3）
      if (Object.hasOwn(foley, preset)) {
        const buffer = this.bufferCache.get(foleyUrl);
        if (buffer) {
          const [at, length, level, rate] = foley[preset as keyof typeof foley];
          const sample = this.ctx.createBufferSource(),
            volume = this.ctx.createGain();
          sample.buffer = buffer;
          sample.playbackRate.value = rate;
          volume.gain.value = level * levelScale;
          attachAudioMeta(sample, { bus: 'sfx', id: preset, url: foleyUrl });
          sample.connect(volume);
          volume.connect(this.buses.sfx);
          sample.onended = () => {
            sample.disconnect();
            volume.disconnect();
          };
          sample.start(now, at, length);
          return;
        }
        void this.loadAudioBuffer(foleyUrl);
      }

      // 3) 最终回退轻量 Web Audio 程序化合成音
      switch (preset) {
        case 'land':
        case 'edge':
        case 'slide':
          this.synthNoiseBurst(now, 0.135, 640, 2160, 0.09);
          break;
        case 'clink':
        case 'tick':
          this.synthSweep(now, 980, 540, 0.06, 'sine', 0.1);
          break;
        case 'splash':
          this.synthNoiseBurst(now, 0.24, 600, 2600, 0.11);
          break;
        case 'page-turn':
          this.synthNoiseBurst(now, 0.24, 900, 2200, 0.22);
          break;
        case 'unfold':
          this.synthSweep(now, 240, 520, 0.22, 'triangle', 0.16);
          break;
        case 'tap-pop':
          this.synthSweep(now, 420, 680, 0.11, 'sine', 0.26);
          break;
        case 'munch':
          this.synthSweep(now, 260, 190, 0.09, 'triangle', 0.22);
          this.synthSweep(now + 0.11, 290, 210, 0.09, 'triangle', 0.22);
          break;
        case 'hop':
          this.synthSweep(now, 320, 640, 0.14, 'sine', 0.24);
          break;
        case 'giggle':
          this.synthChimeNotes(now, [659.25, 783.99, 987.77, 880], 0.07, 0.16, 'sine');
          break;
        case 'sparkle':
          this.synthChimeNotes(now, [523.25, 659.25, 783.99, 1046.5, 1318.5], 0.08, 0.24, 'triangle');
          break;
        case 'hint':
          this.synthChimeNotes(now, [440, 523.25], 0.12, 0.18, 'sine');
          break;
        default:
          this.synthSweep(now, 420, 660, 0.11, 'sine', 0.2);
          break;
      }
    } catch {
      // 合成兜底永不抛错
    }
  }

  private playSoftSpeechCueTone(): void {
    if (this.muted || !this.ctx || !this.buses.speech || this.ctx.state === 'suspended') return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(493.88, now);
      osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.08);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.05, now + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(env);
      env.connect(this.buses.speech);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch {
      // 忽略异常
    }
  }

  private synthSweep(
    startTime: number,
    fromHz: number,
    toHz: number,
    durationSec: number,
    type: OscillatorType,
    peakGain: number,
  ): void {
    if (!this.ctx || !this.buses.sfx) return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, toHz), startTime + durationSec);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(env);
    env.connect(this.buses.sfx);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }

  private synthChimeNotes(
    startTime: number,
    notesHz: number[],
    stepSec: number,
    peakGain: number,
    type: OscillatorType,
  ): void {
    if (!this.ctx || !this.buses.sfx) return;
    notesHz.forEach((hz, i) => {
      if (!this.ctx || !this.buses.sfx) return;
      const t = startTime + i * stepSec;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(hz, t);

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peakGain, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);

      osc.connect(env);
      env.connect(this.buses.sfx);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }

  private synthNoiseBurst(
    startTime: number,
    durationSec: number,
    lowHz: number,
    highHz: number,
    peakGain: number,
  ): void {
    if (!this.ctx || !this.buses.sfx) return;
    const sampleRate = this.ctx.sampleRate || 22050;
    const frameCount = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = this.ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(lowHz, startTime);
    filter.frequency.exponentialRampToValueAtTime(highHz, startTime + durationSec);
    filter.Q.value = 1.2;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.buses.sfx);
    src.start(startTime);
    src.stop(startTime + durationSec + 0.02);
  }

  dispose(): void {
    this.stopBgm();
    this.bgmUrl = null;
    this.sfxBank = null;
    this.sfxBankGeneration += 1;
    this.cancelSpeech();
    this.bufferCache.clear();
    this.retryAfter.clear();
    this.inFlight.clear();
    this.cacheGeneration++;
  }
}

let sharedMixer: AudioMixer | null = null;

export function getAudioMixer(): AudioMixer {
  if (!sharedMixer) {
    sharedMixer = new AudioMixer();
  }
  sharedMixer.syncSharedContext();
  return sharedMixer;
}
