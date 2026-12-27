import { getAudioMixer } from '../audio/index.ts';
import { useReaderStore } from '../../store/useReaderStore.ts';
import type { Program, Line } from './program.ts';
import { SpreadTimelineRunner } from './spreadTimelineRunner.ts';

/**
 * The same clock drives the recording, the individual words and the paper
 * hinges. A paused clock has no frame loop. Resuming seeks into the current
 * line without firing any of its earlier stage directions a second time.
 */
export class Narration {
  private timer = 0;
  private last = 0;
  private line?: Line;
  private preparing?: Promise<AudioBuffer | null>;
  private runner = new SpreadTimelineRunner({
    onStatusChange: (status) => useReaderStore.getState().setTimelineStatus(status),
    onWordChange: (id, i) => useReaderStore.getState().setKaraokeState(id, i),
    onCue: (cue) => {
      if (!this.auto) return;
      const s = useReaderStore.getState();
      if (cue.action === 'trigger-mechanism' && s.activeMechanismDragId !== cue.mechanismId) {
        const part = this.program.spread.mechanisms.find((m) => m.id === cue.mechanismId);
        if (part && (s.mechanismProgress[part.id] ?? 0) !== cue.targetProgress) {
          const sound =
            part.type === 'wheel'
              ? 'tick'
              : part.type === 'accordion-bridge' &&
                  window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'splash'
                : part.type === 'pull-tab'
                  ? 'slide'
                  : this.program.spread.id.endsWith('-empty-jar') ||
                      (this.program.spread.id.endsWith('-picnic-feast') && part.type === 'parallel-box')
                    ? 'clink'
                    : 'unfold';
          getAudioMixer().playSfx(sound, 0.52);
        }
        s.setMechanismProgress(cue.mechanismId, cue.targetProgress);
      } else if (cue.action === 'set-character-state') {
        if (cue.state === 'story-sequence') s.triggerStorySequence(s.currentSpreadIndex);
        else s.triggerCharacterState(s.currentSpreadIndex, cue.characterId);
      }
    },
    onAutoAdvance: () => {
      const s = useReaderStore.getState();
      if (this.auto && !s.autoReadPaused && s.readingMode === 'auto-read') s.startNextTurn();
    },
  });

  constructor(
    private program: Program,
    private auto: boolean,
  ) {}

  // A software WebGL draw can span a whole short word. Catch up in steps
  // shorter than a syllable, keeping any remaining time for the next tick.
  // After a long suspension seek directly to the current recording position.
  private tick = (now = performance.now()) => {
    const elapsed = now - this.last;
    const dt = elapsed > 1000 ? elapsed : Math.min(elapsed, 100);
    this.last += dt;
    const state = this.runner.step(dt);
    if (state.status === 'playing') this.speak(state.elapsedMs);
    if (state.status === 'playing' || state.status === 'waiting-repeat') {
      this.timer = window.setTimeout(this.tick, 16);
    }
  };

  private speak(ms: number) {
    let next: Line | undefined;
    for (const line of this.program.lines) {
      if (line.atMs > ms) break;
      next = line;
    }
    if (!next || next === this.line) return;
    this.line = next;
    const offsetMs = ms - next.atMs;
    if (offsetMs >= next.durationMs || getAudioMixer().isMuted()) return;
    void getAudioMixer().playSpeech({ ...next, offsetMs, durationMs: next.durationMs - offsetMs });
  }

  private start() {
    this.last = performance.now();
    this.tick(this.last);
  }

  play() {
    this.stop();
    const { spread } = this.program;
    const s = useReaderStore.getState();
    this.runner.load(spread, {
      repeatAfterMePauseMs: this.auto ? 1500 : 0,
      autoAdvance: this.auto && s.currentSpreadIndex < s.manifest.spreads.length - 1,
    });
    if (this.auto) {
      const lead = spread.characters[0];
      if (lead)
        s.focusCameraOn({
          target: [lead.position[0] * 0.45, 0.45, lead.position[2] * 0.45],
          zoomFactor: 0.84,
          holdSeconds: spread.autoPlayTimeline.totalDurationMs / 1000,
        });
    }
    this.runner.play();
    // Synchronize the first word with the decoded take, even on a slow first
    // visit. No stale continuation may start a clock on the following spread.
    const mixer = getAudioMixer();
    const take = this.program.lines[0]?.url;
    if (!take || mixer.isMuted()) {
      this.start();
      return;
    }
    const ready = mixer.loadAudioBuffer(take);
    this.preparing = ready;
    void ready.then(() => {
      if (this.preparing !== ready) return;
      this.preparing = undefined;
      if (this.runner.getSnapshot().status === 'playing') this.start();
    });
  }

  pause() {
    clearTimeout(this.timer);
    this.runner.pause();
    this.line = undefined;
    getAudioMixer().cancelSpeech();
  }

  unmute() {
    const snapshot = this.runner.getSnapshot();
    if (snapshot.status === 'playing' && !this.preparing) {
      this.line = undefined;
      this.speak(snapshot.elapsedMs);
    }
  }

  resume() {
    if (this.runner.getSnapshot().status !== 'paused') return;
    this.runner.resume();
    if (!this.preparing) this.start();
  }

  stop(cancelAudio = true) {
    clearTimeout(this.timer);
    this.preparing = undefined;
    this.line = undefined;
    this.runner.stop();
    if (cancelAudio) getAudioMixer().cancelSpeech();
  }
}
