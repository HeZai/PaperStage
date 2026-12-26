import { fetchResource } from '../data/resources.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BookManifest } from '@paperstage/schema';
import { getSharedAudioContext, unlockWebAudio } from '../engine/audioUnlock.ts';
import { resolveActiveWordIndex } from '../engine/timeline/index.ts';
import { playbackFor, remainingClips, type Playback } from './narration.ts';
import type { DisplayLanguage } from './library.ts';
import { soundscape } from './soundscape.ts';

interface Status {
  state: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  auto: boolean;
  track?: string;
  word?: number | null;
  timedStep?: number;
}

interface Session {
  plan: Playback;
  offset: number;
  started?: number;
  now?: () => number;
}

const idle: Status = { state: 'idle', auto: false };

/** Keep narration and up to three recent vocabulary banks decoded for quick successive taps. */
export function useNarration(book: BookManifest, language: DisplayLanguage, onAdvance: (page: number) => void) {
  const [status, setStatus] = useState<Status>(idle);
  const session = useRef<Session | null>(null);
  const sources = useRef<AudioBufferSourceNode[]>([]);
  const frame = useRef(0);
  const buffers = useRef(new Map<string, Promise<AudioBuffer>>());
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const speaking = (status.state === 'loading' || status.state === 'playing') && !!status.track;
    soundscape.duck(speaking);
  }, [status.state, status.track]);
  useEffect(() => () => soundscape.duck(false), []);

  const cancel = useCallback(() => {
    cancelAnimationFrame(frame.current);
    for (const source of sources.current) {
      source.stop();
      source.disconnect();
    }
    sources.current = [];
    session.current = null;
  }, []);

  const stop = useCallback(() => { cancel(); setStatus(idle) }, [cancel]);
  const pause = useCallback(() => {
    const current = session.current;
    if (!current || current.started === undefined) return;
    const elapsed = ((current.now?.() ?? current.started) - current.started) * 1000;
    cancel();
    session.current = { plan: current.plan, offset: current.offset + Math.max(0, elapsed) };
    setStatus((prev) => ({ ...prev, state: 'paused' }));
  }, [cancel]);

  useEffect(() => {
    const pauseHidden = () => { if (document.hidden) pause() };
    document.addEventListener('visibilitychange', pauseHidden);
    return () => {
      document.removeEventListener('visibilitychange', pauseHidden);
      cancel();
      controller.current?.abort();
      buffers.current.clear();
      controller.current = null;
    };
  }, [cancel, pause]);

  async function play(plan: Playback, offset = 0, tappedWord?: number) {
    cancel();
    const current: Session = { plan, offset };
    session.current = current;
    const { clips, auto, page } = plan;
    const spread = book.spreads[page]!;
    const sentence = spread.sentences[0]!;
    setStatus({ state: 'loading', track: clips[0]?.track.id, word: tappedWord, auto });
    const finish = () => {
      if (auto && spread.autoPlayTimeline.autoAdvanceOnComplete) {
        const next = page + 1;
        onAdvance(next);
        void play(playbackFor(book.spreads[next]!, language));
      } else {
        stop();
        if (auto) onAdvance(book.spreads.length);
      }
    };
    if (clips.length === 0) {
      // Reading Chinese or a shared-reading page is timed without a speech source.
      const now = () => performance.now() / 1000;
      const start = now();
      current.now = now;
      current.started = start;
      let step = -1;
      const advance = () => {
        if (session.current !== current) return;
        const elapsed = (now() - start) * 1000 + offset;
        if (elapsed >= plan.lengthMs) { finish(); return }
        // A few checkpoints let very short windows follow a tall silent passage
        // without re-rendering the whole reader on every frame.
        const nextStep = Math.floor(10 * elapsed / plan.lengthMs);
        if (step !== nextStep) {
          step = nextStep;
          setStatus({ state: 'playing', auto, timedStep: step });
        }
        frame.current = requestAnimationFrame(advance);
      };
      if (document.hidden) pause();
      else advance();
      return;
    }
    try {
      const unlocked = await unlockWebAudio();
      if (session.current !== current) return;
      const ctx = getSharedAudioContext();
      if (!ctx || !unlocked) throw Error('Audio unavailable');
      const src = clips[0]!.track.src;
      const bank = buffers.current;
      let entry = bank.get(src);
      if (!entry) {
        controller.current ??= new AbortController();
        entry = fetchResource(src, { signal: controller.current.signal })
          .then((res) => {
            if (!res.ok) throw Error('Audio unavailable');
            return res.arrayBuffer();
          })
          .then((data) => ctx.decodeAudioData(data))
          .catch((error) => {
            if (bank.get(src) === entry) bank.delete(src);
            throw error;
          });
      }
      bank.delete(src);
      bank.set(src, entry);
      const words = [...bank.keys()].filter((key) => key.startsWith('/books/words/'));
      if (words.length > 3) bank.delete(words[0]!);
      const audio = await entry;
      if (session.current !== current) return;
      const startTime = ctx.currentTime;
      current.started = startTime;
      current.now = () => ctx.currentTime;
      for (const clip of remainingClips(plan, offset)) {
        const source = ctx.createBufferSource();
        source.buffer = audio;
        source.connect(ctx.destination);
        source.start(startTime + clip.when, clip.start, clip.duration);
        sources.current.push(source);
      }
      if (document.hidden) return pause();
      let lastStatus: Status | undefined;
      const tick = () => {
        if (session.current !== current) return;
        const elapsed = offset + (ctx.currentTime - startTime) * 1000;
        if (elapsed >= plan.lengthMs) {
          finish();
          return;
        }
        const clip = clips.find(({ atMs, track }) => atMs <= elapsed && elapsed < atMs + track.durationMs);
        const track = clip?.track.id;
        const word = clip && track === sentence.audioTrackId
          ? resolveActiveWordIndex(sentence, elapsed - clip.atMs) : tappedWord ?? null;
        if (!lastStatus || lastStatus.track !== track || lastStatus.word !== word) {
          lastStatus = { state: 'playing', track, word, auto };
          setStatus(lastStatus);
        }
        frame.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      if (session.current !== current) return;
      cancel();
      buffers.current.delete(clips[0]!.track.src);
      setStatus({ state: 'error', auto: false });
    }
  }

  function toggle(page: number, trackId?: string, tappedWord?: number) {
    const current = session.current;
    // Tapping a short vocabulary clip again should repeat the pronunciation.
    if (trackId && book.spreads[page]?.audioTracks.some((clip) =>
      clip.id === trackId && clip.role === 'word-pronunciation')) {
      void play(playbackFor(book.spreads[page]!, language, trackId), 0, tappedWord);
      return;
    }
    const same = current && current.plan.page === page &&
      (trackId ? !current.plan.auto && current.plan.clips[0]!.track.id === trackId : current.plan.auto);
    if (same && status.state === 'loading') return stop();
    if (same && status.state === 'playing') return pause();
    if (same && status.state === 'paused') return void play(current.plan, current.offset);
    void play(playbackFor(book.spreads[page]!, language, trackId));
  }

  return { status, stop, toggle };
}
