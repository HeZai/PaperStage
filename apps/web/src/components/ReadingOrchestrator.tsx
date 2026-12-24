import { useEffect, useRef } from 'react';
import { getAudioMixer } from '../engine/audio/index.ts';
import { SpreadTimelineRunner } from '../engine/timeline/index.ts';
import { useReaderStore } from '../store/useReaderStore.ts';

/**
 * Headless React orchestrator bridging `SpreadTimelineRunner`, `AudioMixer`,
 * and `useReaderStore` across all 3 reading modes (`auto-read`, `point-and-read`, `interactive-task`).
 */
export function ReadingOrchestrator() {
  const manifest = useReaderStore((s) => s.manifest);
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const coverOpenProgress = useReaderStore((s) => s.coverOpenProgress);
  const currentSpreadIndex = useReaderStore((s) => s.currentSpreadIndex);
  const turnActive = useReaderStore((s) => s.turnState.active);
  const readingMode = useReaderStore((s) => s.readingMode);
  const autoReadPaused = useReaderStore((s) => s.autoReadPaused);
  const replayToken = useReaderStore((s) => s.replayToken);
  const sentencePlaybackRequest = useReaderStore((s) => s.sentencePlaybackRequest);
  const wordPlaybackRequest = useReaderStore((s) => s.wordPlaybackRequest);
  const promptReplayToken = useReaderStore((s) => s.promptReplayToken);
  const activeFloatingBadge = useReaderStore((s) => s.activeFloatingBadge);

  const setKaraokeState = useReaderStore((s) => s.setKaraokeState);
  const setTimelineStatus = useReaderStore((s) => s.setTimelineStatus);
  const focusCameraOn = useReaderStore((s) => s.focusCameraOn);
  const triggerCharacterState = useReaderStore((s) => s.triggerCharacterState);
  const triggerStorySequence = useReaderStore((s) => s.triggerStorySequence);
  const setMechanismProgress = useReaderStore((s) => s.setMechanismProgress);
  const startNextTurn = useReaderStore((s) => s.startNextTurn);
  const clearFloatingBadge = useReaderStore((s) => s.clearFloatingBadge);

  const runnerRef = useRef<SpreadTimelineRunner | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  if (!runnerRef.current) {
    runnerRef.current = new SpreadTimelineRunner();
  }

  // Keep runner callbacks wired to latest store actions
  useEffect(() => {
    const runner = runnerRef.current!;
    runner.setCallbacks({
      onWordChange: (sentenceId, wordIndex) => {
        setKaraokeState(sentenceId, wordIndex);
      },
      onStatusChange: (status) => {
        setTimelineStatus(status);
      },
      onCue: (cue) => {
        const state = useReaderStore.getState();
        const spread = state.manifest.spreads[state.currentSpreadIndex];
        if (!spread) return;

        if (cue.action === 'set-character-state') {
          if (cue.state === 'story-sequence') {
            triggerStorySequence(spread.index);
          } else {
            triggerCharacterState(spread.index, cue.characterId, cue.state);
          }
        } else if (cue.action === 'trigger-mechanism') {
          setMechanismProgress(cue.mechanismId, cue.targetProgress);
        }
      },
      onAutoAdvance: () => {
        const state = useReaderStore.getState();
        if (
          state.isBookOpen &&
          state.readingMode === 'auto-read' &&
          !state.autoReadPaused &&
          !state.turnState.active &&
          state.currentSpreadIndex < state.manifest.spreads.length - 1
        ) {
          startNextTurn();
        }
      },
    });
  }, [
    setKaraokeState,
    setMechanismProgress,
    setTimelineStatus,
    startNextTurn,
    triggerCharacterState,
    triggerStorySequence,
  ]);

  // Drive SpreadTimelineRunner with requestAnimationFrame
  useEffect(() => {
    const runner = runnerRef.current!;
    lastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.min(now - lastTimeRef.current, 100);
      lastTimeRef.current = now;
      runner.step(dtMs);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  // Auto-Read mode lifecycle: wait for spread unfold -> camera push-in -> narration + karaoke -> 1.5s pause -> auto-turn
  useEffect(() => {
    const runner = runnerRef.current!;
    const mixer = getAudioMixer();

    if (!isBookOpen || turnActive || coverOpenProgress < 0.92) {
      runner.stop();
      return;
    }

    const spread = manifest.spreads[currentSpreadIndex];
    if (!spread) return;

    if (readingMode === 'auto-read') {
      const hasNextSpread = currentSpreadIndex < manifest.spreads.length - 1;
      runner.load(spread, {
        repeatAfterMePauseMs: 1500,
        autoAdvance: hasNextSpread,
      });

      const startTimer = setTimeout(() => {
        const latest = useReaderStore.getState();
        if (
          !latest.isBookOpen ||
          latest.readingMode !== 'auto-read' ||
          latest.turnState.active ||
          latest.currentSpreadIndex !== currentSpreadIndex
        ) {
          return;
        }

        // Gentle camera push-in toward primary character or center stage
        const leadChar = spread.characters[0];
        if (leadChar) {
          focusCameraOn({
            target: [leadChar.position[0] * 0.45, 0.45, leadChar.position[2] * 0.45],
            zoomFactor: 0.84,
            holdSeconds: Math.max(2.8, spread.autoPlayTimeline.totalDurationMs / 1000),
          });
        }

        const primarySentence = spread.sentences[0];
        const narrationTrack = spread.audioTracks.find((t) => t.role === 'narration');

        if (!latest.autoReadPaused) {
          runner.play();
          if (primarySentence) {
            void mixer.playSpeech({
              url: narrationTrack?.src,
              text: primarySentence.text,
              durationMs: spread.autoPlayTimeline.totalDurationMs,
              rate: 0.94,
            });
          }
        }
      }, 320);

      return () => {
        clearTimeout(startTimer);
        runner.stop();
        mixer.cancelSpeech();
      };
    }

    // Interactive Task mode: announce the English task prompt when arriving on a spread
    if (readingMode === 'interactive-task') {
      runner.stop();
      const task = spread.interactiveTask;
      if (!task) return;

      const promptTimer = setTimeout(() => {
        const latest = useReaderStore.getState();
        if (
          !latest.isBookOpen ||
          latest.readingMode !== 'interactive-task' ||
          latest.turnState.active ||
          latest.currentSpreadIndex !== currentSpreadIndex
        ) {
          return;
        }
        const promptTrack = task.promptAudioTrackId
          ? spread.audioTracks.find((t) => t.id === task.promptAudioTrackId)
          : undefined;
        void mixer.playSpeech({
          url: promptTrack?.src,
          text: task.promptText,
          rate: 0.92,
        });
      }, 280);

      return () => {
        clearTimeout(promptTimer);
        mixer.cancelSpeech();
      };
    }

    // Point-and-Read mode: wait for child taps
    runner.stop();
    return () => {
      runner.stop();
    };
  }, [
    coverOpenProgress >= 0.92,
    currentSpreadIndex,
    focusCameraOn,
    isBookOpen,
    manifest.spreads,
    readingMode,
    replayToken,
    turnActive,
  ]);

  // Sync Play/Pause toggle in Auto-Read mode
  useEffect(() => {
    if (readingMode !== 'auto-read' || !isBookOpen) return;
    const runner = runnerRef.current!;
    const mixer = getAudioMixer();

    if (autoReadPaused) {
      runner.pause();
      mixer.cancelSpeech();
    } else {
      const snap = runner.getSnapshot();
      if (snap.status === 'paused') {
        runner.resume();
      }
    }
  }, [autoReadPaused, isBookOpen, readingMode]);

  // Handle full-sentence playback requests from BottomBar
  useEffect(() => {
    if (!sentencePlaybackRequest || !isBookOpen) return;
    const spread = manifest.spreads[currentSpreadIndex];
    const sentence = spread?.sentences.find((s) => s.id === sentencePlaybackRequest.sentenceId);
    if (!sentence) return;

    const runner = runnerRef.current!;
    const mixer = getAudioMixer();
    const narrationTrack = spread?.audioTracks.find((t) => t.role === 'narration');

    runner.playSentence(sentence);
    void mixer.playSpeech({
      url: narrationTrack?.src,
      text: sentence.text,
      durationMs: (sentence.words.at(-1)?.endMs ?? 2400) + 120,
      rate: 0.92,
    });
  }, [currentSpreadIndex, isBookOpen, manifest.spreads, sentencePlaybackRequest]);

  // Handle slow single-word repeat-aloud requests from BottomBar
  useEffect(() => {
    if (!wordPlaybackRequest || !isBookOpen) return;
    const mixer = getAudioMixer();
    const cleanWord = wordPlaybackRequest.word.replace(/[.,!?;:"']/g, '');
    mixer.playSfx('tap-pop');
    void mixer.playSpeech({
      text: cleanWord,
      rate: 0.76,
    });
  }, [isBookOpen, wordPlaybackRequest]);

  // Handle Interactive Task "Replay Prompt" requests
  useEffect(() => {
    if (promptReplayToken === 0 || !isBookOpen) return;
    const spread = manifest.spreads[currentSpreadIndex];
    const task = spread?.interactiveTask;
    if (!task) return;

    const mixer = getAudioMixer();
    const promptTrack = task.promptAudioTrackId
      ? spread.audioTracks.find((t) => t.id === task.promptAudioTrackId)
      : undefined;
    void mixer.playSpeech({
      url: promptTrack?.src,
      text: task.promptText,
      rate: 0.9,
    });
  }, [currentSpreadIndex, isBookOpen, manifest.spreads, promptReplayToken]);

  // Auto-dismiss floating vocabulary / dialogue pill after 3.2 seconds
  useEffect(() => {
    if (!activeFloatingBadge) return;
    const timer = setTimeout(() => {
      clearFloatingBadge();
    }, 3200);
    return () => clearTimeout(timer);
  }, [activeFloatingBadge, clearFloatingBadge]);

  return null;
}
