import type { CharacterStateName } from '@paperstage/schema';

export type StoryBeatKind =
  | 'surprised'
  | 'giggle'
  | 'cheer'
  | 'freeze'
  | 'stack-base'
  | 'stack-top'
  | 'share-honey';

export interface CharacterMotionPose {
  state: CharacterStateName;
  stateElapsedMs: number;
  /** Normalized progress [0, 1] inside current action or story-sequence */
  actionProgress: number;
  /** Gentle breathing scale X */
  breathScaleX: number;
  /** Gentle breathing scale Y */
  breathScaleY: number;
  /** Vertical bob/hop offset in world units */
  bobY: number;
  /** Subtle expressive head/body tilt in radians */
  tiltZ: number;
  /** Micro-sway angle for scarf/tail/wings */
  microSway: number;
  /** Eye blink closure factor [0 = open, 1 = closed] */
  blinkFactor: number;
  /** Active story beat when in story-sequence */
  storyBeat?: StoryBeatKind;
}

export interface CharacterFSMOptions {
  initialState?: CharacterStateName;
  defaultActionDurationMs?: number;
  defaultStoryDurationMs?: number;
  storyLoops?: boolean;
  phaseOffsetSeconds?: number;
}

/**
 * Character Animation Finite State Machine:
 * - `idle`: continuous subtle life (gentle breathing scale/bob, blinking eyes, subtle head tilt, scarf/tail/wing micro-sway).
 * - `action`: tap-triggered expressive animation with automatic smooth return to `idle`.
 * - `story-sequence`: coordinated multi-character timed sequence (e.g. Pip surprised while Momo giggles).
 */
export class CharacterFSM {
  private state: CharacterStateName;
  private stateElapsedMs = 0;
  private totalTimeSeconds: number;
  private activeDurationMs = 0;
  private storyLoops: boolean;
  private storyBeat?: StoryBeatKind;
  private defaultActionDurationMs: number;
  private defaultStoryDurationMs: number;

  constructor(options: CharacterFSMOptions = {}) {
    this.state = options.initialState ?? 'idle';
    this.defaultActionDurationMs = options.defaultActionDurationMs ?? 1600;
    this.defaultStoryDurationMs = options.defaultStoryDurationMs ?? 2800;
    this.storyLoops = options.storyLoops ?? false;
    this.totalTimeSeconds = options.phaseOffsetSeconds ?? 0;

    if (this.state === 'story-sequence') {
      this.activeDurationMs = this.defaultStoryDurationMs;
      this.storyBeat = 'cheer';
    }
  }

  getState(): CharacterStateName {
    return this.state;
  }

  getStateElapsedMs(): number {
    return this.stateElapsedMs;
  }

  getStoryBeat(): StoryBeatKind | undefined {
    return this.storyBeat;
  }

  /** Triggers `idle` -> `action` and automatically returns to `idle` after durationMs */
  triggerAction(durationMs = this.defaultActionDurationMs): void {
    this.state = 'action';
    this.stateElapsedMs = 0;
    this.activeDurationMs = Math.max(200, durationMs);
    this.storyBeat = undefined;
  }

  /** Enters coordinated multi-character `story-sequence` state */
  startStorySequence(
    beat: StoryBeatKind = 'cheer',
    durationMs = this.defaultStoryDurationMs,
    loop = false,
  ): void {
    this.state = 'story-sequence';
    this.stateElapsedMs = 0;
    this.activeDurationMs = Math.max(300, durationMs);
    this.storyBeat = beat;
    this.storyLoops = loop;
  }

  /** Immediately returns to `idle` state */
  resetToIdle(): void {
    this.state = 'idle';
    this.stateElapsedMs = 0;
    this.activeDurationMs = 0;
    this.storyBeat = undefined;
  }

  /** Advances timers and computes smooth procedural motion pose */
  step(deltaSeconds: number): CharacterMotionPose {
    const dt = Math.min(Math.max(deltaSeconds, 0), 0.1);
    this.totalTimeSeconds += dt;
    this.stateElapsedMs += dt * 1000;

    if (this.state === 'action' && this.stateElapsedMs >= this.activeDurationMs) {
      this.resetToIdle();
    } else if (
      this.state === 'story-sequence' &&
      !this.storyLoops &&
      this.activeDurationMs > 0 &&
      this.stateElapsedMs >= this.activeDurationMs
    ) {
      this.resetToIdle();
    }

    const t = this.totalTimeSeconds;
    const actionProgress =
      this.activeDurationMs > 0
        ? Math.min(1, (this.stateElapsedMs % this.activeDurationMs) / this.activeDurationMs)
        : 0;

    // Periodic natural blinking (~every 3.6 seconds, crisp 160ms blink)
    const blinkCycle = t % 3.6;
    const blinkFactor =
      blinkCycle > 3.44 ? Math.sin(((blinkCycle - 3.44) / 0.16) * Math.PI) : 0;

    // Base idle life: gentle breathing, head tilt, micro-sway
    let breathScaleY = 1 + Math.sin(t * 2.2) * 0.028;
    let breathScaleX = 1 - Math.sin(t * 2.2) * 0.018;
    let bobY = Math.sin(t * 2.2) * 0.015;
    let tiltZ = Math.sin(t * 1.35) * 0.045;
    let microSway = Math.sin(t * 3.1) * 0.08;

    if (this.state === 'action') {
      // Expressive hop + squash-and-stretch
      const hopEnv = Math.sin(actionProgress * Math.PI);
      bobY += hopEnv * 0.16;
      breathScaleY += hopEnv * 0.08 - (1 - hopEnv) * 0.02;
      breathScaleX -= hopEnv * 0.05;
      tiltZ += Math.sin(actionProgress * Math.PI * 2) * 0.12;
      microSway += Math.sin(actionProgress * Math.PI * 4) * 0.14;
    } else if (this.state === 'story-sequence') {
      if (this.storyBeat === 'surprised') {
        const pop = Math.sin(Math.min(1, actionProgress * 3) * Math.PI);
        bobY += pop * 0.12;
        breathScaleY += pop * 0.1;
        tiltZ += Math.sin(actionProgress * Math.PI * 2) * 0.08;
      } else if (this.storyBeat === 'giggle') {
        const giggleBounce = Math.abs(Math.sin(t * 9.0));
        bobY += giggleBounce * 0.07;
        tiltZ += Math.sin(t * 9.0) * 0.09;
      } else {
        // cheer
        bobY += Math.abs(Math.sin(t * 4.2)) * 0.08;
        tiltZ += Math.sin(t * 4.2) * 0.07;
      }
    }

    return {
      state: this.state,
      stateElapsedMs: this.stateElapsedMs,
      actionProgress,
      breathScaleX,
      breathScaleY,
      bobY,
      tiltZ,
      microSway,
      blinkFactor,
      storyBeat: this.storyBeat,
    };
  }
}

export interface CoordinatedStoryCue {
  characterId: string;
  beat: StoryBeatKind;
  delayMs: number;
  durationMs: number;
}

/**
 * Coordinates multi-character timed story sequences on a spread
 * (e.g., Pip looking surprised while Momo giggles 250ms later).
 */
export class StorySequenceCoordinator {
  private fsms = new Map<string, CharacterFSM>();
  private pendingCues: Array<CoordinatedStoryCue & { remainingMs: number }> = [];

  register(characterId: string, fsm: CharacterFSM): void {
    this.fsms.set(characterId, fsm);
  }

  unregister(characterId: string): void {
    this.fsms.delete(characterId);
  }

  scheduleSequence(cues: CoordinatedStoryCue[]): void {
    this.pendingCues = cues.map((cue) => ({
      ...cue,
      remainingMs: Math.max(0, cue.delayMs),
    }));
    // Immediately fire 0ms cues
    this.step(0);
  }

  step(deltaSeconds: number): void {
    const dtMs = Math.max(0, deltaSeconds) * 1000;
    const stillPending: Array<CoordinatedStoryCue & { remainingMs: number }> = [];

    for (const cue of this.pendingCues) {
      cue.remainingMs -= dtMs;
      if (cue.remainingMs <= 0) {
        const fsm = this.fsms.get(cue.characterId);
        if (fsm) {
          fsm.startStorySequence(cue.beat, cue.durationMs, false);
        }
      } else {
        stillPending.push(cue);
      }
    }

    this.pendingCues = stillPending;
  }

  getPendingCount(): number {
    return this.pendingCues.length;
  }
}
