import { useEffect, useMemo, useRef } from 'react';
import { getAudioMixer } from '../engine/audio/index.ts';
import { voiceClip, wordTrack } from '../engine/audio/voice.ts';
import { Narration } from '../engine/timeline/narration.ts';
import { programFor } from '../engine/timeline/program.ts';
import { useReaderStore } from '../store/useReaderStore.ts';

export function ReadingOrchestrator() {
  const spread = useReaderStore((s) => s.manifest.spreads[s.currentSpreadIndex]!);
  const offline = useReaderStore(
    (s) => s.availableBooks.find((b) => b.slug === s.activeBookSlug)?.offlineFallback ?? false,
  );
  const mode = useReaderStore((s) => s.readingMode);
  const holding = useReaderStore((s) => s.turnState.active || !!s.activeMechanismDragId);
  // Keep an auto-reading clock while holding the leaf. A committed turn gets
  // a new clock through the new spread, a cancelled one resumes the old take.
  const ready = useReaderStore(
    (s) =>
      s.isBookOpen && s.coverOpenProgress === 1 && (s.readingMode === 'auto-read' || !s.turnState.active),
  );
  const paused = useReaderStore((s) => s.autoReadPaused);
  const muted = useReaderStore((s) => s.isMuted);
  const replay = useReaderStore((s) => s.replayToken);
  const request = useReaderStore((s) => s.sentencePlaybackRequest);
  const promptReplay = useReaderStore((s) => s.promptReplayToken);
  const word = useReaderStore((s) => s.wordPlaybackRequest);
  const badge = useReaderStore((s) => s.activeFloatingBadge);
  const feedback = useReaderStore((s) => s.taskStateBySpread[spread.id]);
  const auto = mode === 'auto-read';
  const program = useMemo(() => programFor(spread, offline), [spread, offline]);
  const clock = useMemo(() => new Narration(program, auto), [program, auto]);
  const waiting = useRef(false);
  const task = mode === 'interactive-task' ? spread.interactiveTask : undefined;

  useEffect(() => {
    const mixer = getAudioMixer();
    const visibility = () => {
      const state = useReaderStore.getState();
      mixer.setHidden(document.hidden);
      if (!document.hidden && state.isBookOpen && !state.isMuted && state.audioUnlocked) mixer.startBgm();
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const mixer = getAudioMixer();
    const version = mixer.speechVersion;
    // Decode while the reader takes in the newly unfolded scene.
    const take = auto
      ? program.lines[0]?.url
      : task
        ? voiceClip(task.promptText, program.prompt)?.url
        : undefined;
    if (take && !mixer.isMuted()) void mixer.loadAudioBuffer(take);
    if (auto) useReaderStore.getState().rewindMechanisms();
    const timer = window.setTimeout(
      () => {
        const s = useReaderStore.getState();
        if (auto) {
          if (s.autoReadPaused || s.turnState.active || s.activeMechanismDragId || document.hidden)
            waiting.current = true;
          else clock.play();
        } else if (
          task &&
          !document.hidden &&
          !s.taskStateBySpread[spread.id]?.completed &&
          !s.promptReplayToken &&
          !s.sentencePlaybackRequest &&
          !s.wordPlaybackRequest &&
          mixer.speechVersion === version &&
          !s.activeMechanismDragId
        ) {
          void mixer.playSpeech({ url: program.prompt, text: task.promptText, rate: 0.92 });
        }
      },
      auto ? 320 : 280,
    );
    const visibility = () => {
      const state = useReaderStore.getState();
      if (document.hidden) clock.pause();
      else if (!state.autoReadPaused && !state.turnState.active && (!auto || !state.activeMechanismDragId)) {
        if (waiting.current) {
          waiting.current = false;
          clock.play();
        } else clock.resume();
      }
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      waiting.current = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
      clock.stop();
    };
  }, [auto, clock, program, ready, replay, spread, task]);

  useEffect(() => {
    if (!auto || !ready) return;
    if (paused || holding || document.hidden) clock.pause();
    else if (waiting.current) {
      waiting.current = false;
      clock.play();
    } else clock.resume();
  }, [auto, clock, paused, ready, holding]);

  useEffect(() => {
    if (ready && !muted) clock.unmute();
  }, [clock, ready, muted]);

  useEffect(() => {
    if (!auto && ready && request) clock.play();
  }, [auto, clock, ready, request]);

  useEffect(() => {
    if (!ready || !word) return;
    if (!auto) clock.stop();
    const mixer = getAudioMixer();
    mixer.playSfx('tap-pop');
    const text = word.word.replace(/^[^a-z]+|[^a-z]+$/gi, '');
    void mixer.playSpeech({ text, url: wordTrack(spread, text, offline), rate: 0.76 });
  }, [auto, clock, ready, word, spread, offline]);

  useEffect(() => {
    if (!ready || !task || !promptReplay) return;
    clock.stop();
    void getAudioMixer().playSpeech({ url: program.prompt, text: task.promptText, rate: 0.92 });
  }, [clock, program, ready, promptReplay, task]);

  useEffect(() => {
    // Only a new piece or reward interrupts the story. Hiding an old label
    // while starting a sentence must leave the new playback alone.
    if (!auto && badge) clock.stop(false);
  }, [auto, clock, badge]);

  useEffect(() => {
    if (!auto && feedback) clock.stop(false);
  }, [auto, clock, feedback]);

  useEffect(() => {
    if (!badge) return;
    const duration = voiceClip(badge.title)?.duration ?? 2.85;
    const timer = setTimeout(
      useReaderStore.getState().clearFloatingBadge,
      Math.max(3000, (duration + 0.33) * 1000),
    );
    return () => clearTimeout(timer);
  }, [badge]);
  return null;
}
