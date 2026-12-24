import type {
  SentenceSpec,
  SpreadSpec,
  TimelineCue,
} from '@paperstage/schema';

export type TimelineRunnerStatus =
  | 'idle'
  | 'playing'
  | 'paused'
  | 'waiting-repeat'
  | 'completed';

export interface TimelineRunnerSnapshot {
  status: TimelineRunnerStatus;
  elapsedMs: number;
  totalDurationMs: number;
  activeSentenceId: string | null;
  activeWordIndex: number | null;
  repeatRemainingMs: number;
}

export interface TimelineRunnerCallbacks {
  onCue?: (cue: TimelineCue) => void;
  onWordChange?: (sentenceId: string | null, wordIndex: number | null) => void;
  onStatusChange?: (status: TimelineRunnerStatus) => void;
  onAutoAdvance?: () => void;
}

export interface LoadSpreadOptions {
  /** Pause duration after narration for child repeat-after-me (default 1500ms) */
  repeatAfterMePauseMs?: number;
  /** Whether to fire onAutoAdvance after the repeat-after-me pause */
  autoAdvance?: boolean;
}

/**
 * Resolves the active word index in a SentenceSpec for a given local elapsed time (ms).
 * Returns null if before the first word or after the last word.
 */
export function resolveActiveWordIndex(
  sentence: SentenceSpec | undefined,
  localElapsedMs: number,
): number | null {
  if (!sentence || sentence.words.length === 0 || localElapsedMs < 0) {
    return null;
  }

  for (let i = 0; i < sentence.words.length; i++) {
    const w = sentence.words[i]!;
    if (localElapsedMs >= w.startMs && localElapsedMs < w.endMs) {
      return i;
    }
    // Keep previous word highlighted across tiny inter-word gaps (<= 60ms) for smooth karaoke feel
    const next = sentence.words[i + 1];
    if (next && localElapsedMs >= w.endMs && localElapsedMs < next.startMs && next.startMs - w.endMs <= 60) {
      return i;
    }
  }
  return null;
}

/**
 * Deterministic `SpreadTimelineRunner`:
 * - Driven by each spread's `autoPlayTimeline` cues and `sentences` word timestamps
 * - Computes active sentence & word index in real time for warm honey-gold karaoke highlighting
 * - Supports play, pause, resume, replay, standalone sentence playback,
 *   ~1.5s repeat-after-me pause, and automatic spread advance
 */
export class SpreadTimelineRunner {
  private spread: SpreadSpec | null = null;
  private standaloneSentence: SentenceSpec | null = null;
  private status: TimelineRunnerStatus = 'idle';
  private elapsedMs = 0;
  private totalDurationMs = 0;
  private sentenceStartMs = 0;
  private activeSentenceId: string | null = null;
  private activeWordIndex: number | null = null;
  private firedCueIds = new Set<string>();

  private repeatAfterMePauseMs = 1500;
  private repeatRemainingMs = 0;
  private autoAdvance = false;
  private callbacks: TimelineRunnerCallbacks;

  constructor(callbacks: TimelineRunnerCallbacks = {}) {
    this.callbacks = callbacks;
  }

  setCallbacks(callbacks: TimelineRunnerCallbacks): void {
    this.callbacks = callbacks;
  }

  load(spread: SpreadSpec, options: LoadSpreadOptions = {}): void {
    this.spread = spread;
    this.standaloneSentence = null;
    this.repeatAfterMePauseMs = Math.max(0, options.repeatAfterMePauseMs ?? 1500);
    this.autoAdvance = options.autoAdvance ?? spread.autoPlayTimeline.autoAdvanceOnComplete;
    this.totalDurationMs = this.computeSpreadTotalDuration(spread);
    this.resetInternalState('idle');
  }

  /** Loads and starts karaoke playback for a single sentence (e.g. in point-and-read mode). */
  playSentence(sentence: SentenceSpec): void {
    this.spread = null;
    this.standaloneSentence = sentence;
    this.autoAdvance = false;
    this.repeatAfterMePauseMs = 0;
    const lastWordEnd = sentence.words.at(-1)?.endMs ?? 1200;
    this.totalDurationMs = lastWordEnd + 120;
    this.resetInternalState('playing');
    this.activeSentenceId = sentence.id;
    this.sentenceStartMs = 0;
    this.updateActiveWord();
  }

  play(): void {
    if (!this.spread && !this.standaloneSentence) return;
    if (this.status === 'completed' || this.status === 'idle') {
      this.resetInternalState('playing');
      this.step(0);
      return;
    }
    if (this.status === 'paused') {
      this.setStatus('playing');
    }
  }

  pause(): void {
    if (this.status === 'playing' || this.status === 'waiting-repeat') {
      this.setStatus('paused');
    }
  }

  resume(): void {
    if (this.status === 'paused') {
      if (this.repeatRemainingMs > 0) {
        this.setStatus('waiting-repeat');
      } else {
        this.setStatus('playing');
      }
    }
  }

  replay(): void {
    if (!this.spread && !this.standaloneSentence) return;
    this.resetInternalState('playing');
    if (this.standaloneSentence) {
      this.activeSentenceId = this.standaloneSentence.id;
    }
    this.step(0);
  }

  stop(): void {
    this.resetInternalState('idle');
  }

  /** Advances the timeline deterministically by `deltaMs` milliseconds. */
  step(deltaMs: number): TimelineRunnerSnapshot {
    const dt = Math.max(0, deltaMs);

    if (this.status === 'playing') {
      this.elapsedMs += dt;

      if (this.spread) {
        this.fireDueCues();
      }

      this.updateActiveWord();

      if (this.elapsedMs >= this.totalDurationMs) {
        this.elapsedMs = this.totalDurationMs;
        this.setWordState(this.activeSentenceId, null);

        if (this.spread && this.repeatAfterMePauseMs > 0) {
          this.repeatRemainingMs = this.repeatAfterMePauseMs;
          this.setStatus('waiting-repeat');
        } else {
          this.setStatus('completed');
          if (this.autoAdvance) {
            this.callbacks.onAutoAdvance?.();
          }
        }
      }
    } else if (this.status === 'waiting-repeat') {
      this.repeatRemainingMs = Math.max(0, this.repeatRemainingMs - dt);
      if (this.repeatRemainingMs <= 0) {
        this.setStatus('completed');
        if (this.autoAdvance) {
          this.callbacks.onAutoAdvance?.();
        }
      }
    }

    return this.getSnapshot();
  }

  getSnapshot(): TimelineRunnerSnapshot {
    return {
      status: this.status,
      elapsedMs: this.elapsedMs,
      totalDurationMs: this.totalDurationMs,
      activeSentenceId: this.activeSentenceId,
      activeWordIndex: this.activeWordIndex,
      repeatRemainingMs: this.repeatRemainingMs,
    };
  }

  private computeSpreadTotalDuration(spread: SpreadSpec): number {
    const timelineTotal = spread.autoPlayTimeline.totalDurationMs;
    const maxSentenceEnd = spread.sentences.reduce((max, s) => {
      const end = s.words.at(-1)?.endMs ?? 0;
      return Math.max(max, end);
    }, 0);
    return Math.max(timelineTotal, maxSentenceEnd + 150);
  }

  private resetInternalState(nextStatus: TimelineRunnerStatus): void {
    this.elapsedMs = 0;
    this.sentenceStartMs = 0;
    this.repeatRemainingMs = 0;
    this.firedCueIds.clear();
    const prevSentence = this.activeSentenceId;
    const prevWord = this.activeWordIndex;
    this.activeSentenceId = null;
    this.activeWordIndex = null;
    if (prevSentence !== null || prevWord !== null) {
      this.callbacks.onWordChange?.(null, null);
    }
    this.setStatus(nextStatus);
  }

  private setStatus(next: TimelineRunnerStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.callbacks.onStatusChange?.(next);
  }

  private setWordState(sentenceId: string | null, wordIndex: number | null): void {
    if (this.activeSentenceId === sentenceId && this.activeWordIndex === wordIndex) {
      return;
    }
    this.activeSentenceId = sentenceId;
    this.activeWordIndex = wordIndex;
    this.callbacks.onWordChange?.(sentenceId, wordIndex);
  }

  private fireDueCues(): void {
    if (!this.spread) return;
    for (const cue of this.spread.autoPlayTimeline.cues) {
      if (this.firedCueIds.has(cue.id)) continue;
      if (this.elapsedMs >= cue.atMs) {
        this.firedCueIds.add(cue.id);
        if (cue.action === 'highlight-sentence') {
          this.activeSentenceId = cue.sentenceId;
          this.sentenceStartMs = cue.atMs;
        }
        this.callbacks.onCue?.(cue);
      }
    }
  }

  private updateActiveWord(): void {
    let sentence: SentenceSpec | undefined;
    if (this.standaloneSentence) {
      sentence = this.standaloneSentence;
    } else if (this.spread) {
      const targetId = this.activeSentenceId ?? this.spread.sentences[0]?.id ?? null;
      sentence = this.spread.sentences.find((s) => s.id === targetId);
      if (sentence && !this.activeSentenceId) {
        this.activeSentenceId = sentence.id;
      }
    }

    const localMs = this.elapsedMs - this.sentenceStartMs;
    const wordIdx = resolveActiveWordIndex(sentence, localMs);
    this.setWordState(sentence?.id ?? null, wordIdx);
  }
}
