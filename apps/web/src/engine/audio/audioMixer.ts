import { getSharedAudioContext, unlockWebAudio } from '../audioUnlock.ts';

export type AudioBusName = 'bgm' | 'speech' | 'sfx';

export type SfxPreset =
  | 'page-turn'
  | 'unfold'
  | 'tap-pop'
  | 'munch'
  | 'hop'
  | 'giggle'
  | 'sparkle'
  | 'hint';

export interface PlaySpeechOptions {
  /** Optional static audio URL (MP3/WAV/OGG from OpenAI audio pipeline) */
  url?: string;
  /** Spoken English text used for Web Speech API fallback & duration estimation */
  text: string;
  /** Speech rate (e.g. 0.78 for slow single-word pronunciation, 0.96 for narration) */
  rate?: number;
  /** Expected duration in ms for deterministic offline/CI fallback timing */
  durationMs?: number;
  /** Volume multiplier [0..1] */
  volume?: number;
  /** Called when speech playback begins */
  onStart?: () => void;
  /** Called when speech playback finishes naturally (not on cancel) */
  onEnd?: () => void;
}

export interface AudioMixerOptions {
  /** Optional injected AudioContext (useful for testing or custom contexts) */
  audioContext?: AudioContext | null;
  /** BGM attenuation in dB during speech (default 11 dB, within 10–12 dB spec) */
  duckDb?: number;
  /** Default base gain for each bus */
  baseBgmGain?: number;
  baseSpeechGain?: number;
  baseSfxGain?: number;
  /** Optional custom fetch implementation for testing */
  fetcher?: typeof fetch;
}

/**
 * Converts decibels to linear gain multiplier.
 * For -11 dB: 10^(-11/20) ≈ 0.2818.
 */
export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * Estimates natural child-friendly English speech duration in milliseconds.
 */
export function estimateSpeechDurationMs(text: string, rate = 0.96): number {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const safeRate = Math.max(0.5, Math.min(1.6, rate));
  if (words <= 1) {
    return Math.round(720 / safeRate);
  }
  // ~340ms per word for warm, clear 5-7yo English narration
  return Math.max(900, Math.round((words * 340 + 280) / safeRate));
}

interface ActiveSpeechHandle {
  id: number;
  cancel: () => void;
}

/**
 * Web Audio 3-Track Mixer for PaperStage:
 * - 3 independent GainNode buses: `bgm`, `speech`, `sfx` -> `masterGain` -> `destination`
 * - Smooth automatic BGM ducking (10–12 dB attenuation) whenever `speech` plays
 * - Real audio URL loading & playback (MP3/WAV/OGG) with graceful automatic fallback
 *   to procedural Web Audio synthesis + Web Speech API / deterministic timer clock
 * - Never throws or blocks when audio assets or Web Audio APIs are absent (offline / CI)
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
  private readonly fetcher?: typeof fetch;

  private muted = false;
  private ducked = false;
  private currentBgmGain: number;
  private activeSpeechCount = 0;
  private speechCounter = 0;
  private activeSpeech: ActiveSpeechHandle | null = null;

  private bgmRunning = false;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStepIndex = 0;

  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly failedUrlCache = new Set<string>();

  constructor(options: AudioMixerOptions = {}) {
    const rawDuck = options.duckDb ?? 11;
    this.duckDb = Math.max(10, Math.min(12, Math.abs(rawDuck)));
    this.baseGains = {
      bgm: options.baseBgmGain ?? 0.32,
      speech: options.baseSpeechGain ?? 1.0,
      sfx: options.baseSfxGain ?? 0.68,
    };
    this.currentBgmGain = this.baseGains.bgm;
    this.fetcher = options.fetcher;

    if (options.audioContext) {
      this.attachAudioContext(options.audioContext);
    }
  }

  /** Attaches or initializes the Web Audio graph on the provided AudioContext. */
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

      master.gain.value = this.muted ? 0 : 1;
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

  /** Unlocks iPad Safari Web Audio inside a user gesture and attaches the shared context. */
  async unlock(): Promise<boolean> {
    const unlocked = await unlockWebAudio();
    const shared = getSharedAudioContext();
    if (shared) {
      this.attachAudioContext(shared);
    }
    return unlocked;
  }

  /** Ensures the shared AudioContext is attached if already unlocked elsewhere. */
  syncSharedContext(): void {
    if (!this.ctx) {
      const shared = getSharedAudioContext();
      if (shared) {
        this.attachAudioContext(shared);
      }
    }
  }

  getAudioContext(): AudioContext | null {
    return this.ctx;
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

  getBaseBgmGain(): number {
    return this.baseGains.bgm;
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

  isMuted(): boolean {
    return this.muted;
  }

  isBgmRunning(): boolean {
    return this.bgmRunning;
  }

  /** Mutes or unmutes all 3 buses via the master GainNode. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speechSynthesis errors
      }
    }

    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime ?? 0;
      const target = this.muted ? 0 : 1;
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

  /** Smoothly ducks BGM by 10–12 dB (default 11 dB) when speech starts. */
  duckBgm(rampSeconds = 0.16): void {
    this.ducked = true;
    const target = this.getDuckedBgmGain();
    this.currentBgmGain = target;
    this.rampBusGain('bgm', target, rampSeconds);
  }

  /** Smoothly restores BGM to base gain when speech finishes. */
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

  /** Starts gentle warm music-box pentatonic BGM loop on the `bgm` bus. */
  startBgm(): void {
    this.syncSharedContext();
    if (this.bgmRunning) return;
    this.bgmRunning = true;

    // Gentle C-major pentatonic music-box notes (Hz)
    const melodyHz = [523.25, 659.25, 783.99, 659.25, 587.33, 440.0, 523.25, 392.0];
    const playNote = () => {
      if (!this.bgmRunning || this.muted) return;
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
        // Ignore oscillator scheduling issues in restricted environments
      }
    };

    playNote();
    this.bgmTimer = setInterval(playNote, 1500);
  }

  stopBgm(): void {
    this.bgmRunning = false;
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  /**
   * Loads and decodes a real audio URL (MP3/WAV/OGG) with in-memory caching.
   * Returns null gracefully on network errors, non-audio responses, or decode failures.
   */
  async loadAudioBuffer(url: string): Promise<AudioBuffer | null> {
    if (!url || this.failedUrlCache.has(url)) return null;
    const cached = this.bufferCache.get(url);
    if (cached) return cached;

    this.syncSharedContext();
    if (!this.ctx || typeof this.ctx.decodeAudioData !== 'function') {
      return null;
    }

    const fetchFn = this.fetcher ?? (typeof fetch !== 'undefined' ? fetch : undefined);
    if (!fetchFn) return null;

    try {
      const response = await fetchFn(url);
      if (!response.ok) {
        this.failedUrlCache.add(url);
        return null;
      }
      const contentType = response.headers?.get?.('content-type') ?? '';
      if (contentType && contentType.includes('text/html')) {
        this.failedUrlCache.add(url);
        return null;
      }
      const arrayBuffer = await response.arrayBuffer();
      if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        this.failedUrlCache.add(url);
        return null;
      }
      const decoded = await this.ctx.decodeAudioData(arrayBuffer.slice(0));
      this.bufferCache.set(url, decoded);
      return decoded;
    } catch {
      this.failedUrlCache.add(url);
      return null;
    }
  }

  /**
   * Plays spoken English audio (narration, character dialogue, single-word pronunciation, or prompt).
   * Automatically ducks BGM by 10–12 dB during speech and restores BGM smoothly when done.
   * Falls back cleanly to Web Speech API + deterministic timer clock when static audio URLs are absent.
   */
  async playSpeech(options: PlaySpeechOptions): Promise<{ usedFallback: boolean; durationMs: number }> {
    this.syncSharedContext();
    this.cancelSpeech();

    const speechId = ++this.speechCounter;
    const rate = options.rate ?? 0.96;
    const estimatedDurationMs =
      options.durationMs ?? estimateSpeechDurationMs(options.text, rate);

    let cancelled = false;
    let finished = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let activeSource: AudioBufferSourceNode | null = null;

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
          activeSource.stop();
          activeSource.disconnect();
        } catch {
          // Already stopped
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
            // Ignore
          }
        }
        finalize(true);
      },
    };

    this.activeSpeech = handle;
    this.activeSpeechCount += 1;
    this.duckBgm();
    options.onStart?.();

    // 1) Try real audio URL if provided and Web Audio is available
    if (options.url && this.ctx && this.buses.speech) {
      const buffer = await this.loadAudioBuffer(options.url);
      if (cancelled) {
        return { usedFallback: false, durationMs: 0 };
      }
      if (buffer && this.ctx && this.buses.speech) {
        try {
          const source = this.ctx.createBufferSource();
          source.buffer = buffer;
          source.playbackRate.value = rate;
          const gainNode = this.ctx.createGain();
          gainNode.gain.value = options.volume ?? 1;
          source.connect(gainNode);
          gainNode.connect(this.buses.speech);
          activeSource = source;

          const durationMs = Math.round((buffer.duration * 1000) / Math.max(0.5, rate));
          source.onended = () => finalize(false);
          source.start(0);
          return { usedFallback: false, durationMs };
        } catch {
          // Fall through to synthesis fallback
        }
      }
    }

    if (cancelled) {
      return { usedFallback: true, durationMs: 0 };
    }

    // 2) Graceful offline fallback: subtle warm voice-cue tone + Web Speech API (if available) + deterministic timer
    this.playSoftSpeechCueTone();

    if (!this.muted && typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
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
          // Let deterministic timer finish cleanly
        };
        window.speechSynthesis.speak(utterance);
      } catch {
        // Headless or restricted browser: deterministic timer handles completion
      }
    }

    // Always schedule a deterministic completion timer so headless/CI environments never hang
    fallbackTimer = setTimeout(() => {
      if (!cancelled) {
        finalize(false);
      }
    }, estimatedDurationMs);

    return { usedFallback: true, durationMs: estimatedDurationMs };
  }

  /** Cancels any in-flight speech immediately and smoothly restores BGM gain. */
  cancelSpeech(): void {
    if (this.activeSpeech) {
      this.activeSpeech.cancel();
      this.activeSpeech = null;
    } else if (this.ducked) {
      this.activeSpeechCount = 0;
      this.unduckBgm();
    }
  }

  /** Plays a tactile procedural Web Audio SFX preset on the `sfx` bus. */
  playSfx(preset: SfxPreset): void {
    this.syncSharedContext();
    if (this.muted || !this.ctx || !this.buses.sfx) return;
    if (this.ctx.state === 'suspended') return;

    try {
      const now = this.ctx.currentTime;
      switch (preset) {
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
      }
    } catch {
      // Never throw on Web Audio synth errors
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
      // Ignore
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
    this.cancelSpeech();
    this.bufferCache.clear();
    this.failedUrlCache.clear();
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
