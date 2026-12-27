import type { AudioTrackSpec, SpreadSpec } from '@paperstage/schema';
import type { DisplayLanguage } from './library.ts';

export interface Clip {
  atMs: number;
  track: AudioTrackSpec;
}

export interface Playback {
  page: number;
  clips: Clip[];
  lengthMs: number;
  auto: boolean;
}

/** A single page is scheduled on the audio clock. Manual playback never turns a page. */
export function playbackFor(spread: SpreadSpec, language: DisplayLanguage, trackId?: string): Playback {
  const { cues, totalDurationMs } = spread.autoPlayTimeline;
  function byId(id: string) {
    const track = spread.audioTracks.find((t) => t.id === id);
    if (!track) throw Error('Unknown audio track ' + id);
    return track;
  }
  if (trackId) {
    const track = byId(trackId);
    return { page: spread.index, clips: [{ atMs: 0, track }], lengthMs: track.durationMs, auto: false };
  }
  const clips = language === 'zh' ? [] : cues.flatMap((cue) => cue.action === 'play-audio'
    ? [{ atMs: cue.atMs, track: byId(cue.audioTrackId) }] : []);
  const han = spread.sentences[0]!.pinyin?.length ?? 0;
  const lengthMs = language === 'zh' ? Math.max(5500, 2000 + han * 310) : totalDurationMs;
  return { page: spread.index, clips, lengthMs, auto: true };
}

export function remainingClips({ clips }: Playback, elapsedMs: number) {
  return clips.flatMap(({ atMs, track }) => {
    const offset = Math.max(0, elapsedMs - atMs);
    if (offset >= track.durationMs) return [];
    return [{
      when: Math.max(0, atMs - elapsedMs) / 1000,
      start: ((track.startMs ?? 0) + offset) / 1000,
      duration: (track.durationMs - offset) / 1000,
    }];
  });
}
