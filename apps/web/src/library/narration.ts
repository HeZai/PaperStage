import type { AudioTrackSpec, SpreadSpec } from '@paperstage/schema';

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
export function playbackFor(spread: SpreadSpec, trackId?: string): Playback {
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
  const clips = cues.flatMap((cue) => cue.action === 'play-audio'
    ? [{ atMs: cue.atMs, track: byId(cue.audioTrackId) }] : []);
  return { page: spread.index, clips, lengthMs: totalDurationMs, auto: true };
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
