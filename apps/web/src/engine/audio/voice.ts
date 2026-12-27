import type { SpreadSpec } from '@paperstage/schema';
import clips from '../../data/voiceClips.json';

interface VoiceClip {
  url: string;
  offset: number;
  duration?: number;
}

function token(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/[?!.,";:]/g, '')
    .replace(/\s+/g, ' ');
}

const voices = new Map<string, VoiceClip>();
const tracks = {
  words: 'words',
  objects: 'objects',
  exploration: 'explore',
  pip: 'pip-talk',
  momo: 'momo-talk',
  buzzy: 'buzzy-talk',
} as const;
for (const part of Object.keys(tracks) as (keyof typeof tracks)[]) {
  for (const [phrase, [offset, duration]] of Object.entries(clips[part])) {
    voices.set(phrase, { url: '/voice/' + tracks[part] + '.mp3', offset: offset!, duration });
  }
}

/** Timings in seconds, including a little breath on either side of each phrase. */
export function voiceClip(text: string, url?: string): VoiceClip | undefined {
  if (url) return { url, offset: 0 };
  return voices.get(token(text));
}

/** Prefer an edition's own pronunciation. Offline pipeline placeholders are
 * synthetic cue tones and should fall through to the local English voices. */
export function wordTrack(spread: SpreadSpec, text: string, offline: boolean, id?: string) {
  if (offline) return;
  const track =
    id ?? spread.hotspots.find((h) => h.audioTrackId && token(h.spokenWord) === token(text))?.audioTrackId;
  if (!track) return;
  return spread.audioTracks.find((t) => t.id === track && t.role === 'word-pronunciation')?.src;
}
