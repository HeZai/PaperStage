import type { SpreadSpec, TimelineCue } from '@paperstage/schema';
import { pipsHoneyPicnicManifest } from '../../data/pipsHoneyPicnic.ts';

export interface Line {
  atMs: number;
  durationMs: number;
  text: string;
  url?: string;
  volume?: number;
}

export interface Program {
  spread: SpreadSpec;
  lines: Line[];
  prompt?: string;
}

type Highlight = Extract<TimelineCue, { action: 'highlight-sentence' }>;

/** Some offline exports split a recorded page at punctuation. Keep each
 * sentence ID and its own local clock while playing the uninterrupted take. */
function withRecording(spread: SpreadSpec, recorded: SpreadSpec): Program {
  const take = recorded.audioTracks[0]!;
  const beats = recorded.sentences[0]!.words;
  const cues: TimelineCue[] = [];
  let cursor = 0;
  const sentences = spread.sentences.map((sentence, i) => {
    const start = i === 0 ? 0 : beats[cursor]!.startMs;
    cues.push({ id: 'line-' + i, action: 'highlight-sentence', atMs: start, sentenceId: sentence.id });
    return {
      ...sentence,
      words: sentence.words.map((word) => {
        const beat = beats[cursor++]!;
        return { ...word, startMs: beat.startMs - start, endMs: beat.endMs - start };
      }),
    };
  });
  for (const cue of recorded.autoPlayTimeline.cues) {
    if (cue.action === 'set-character-state') {
      const role = cue.characterId.replace(/-s\d+$/, '');
      const actor = spread.characters.find((c) => c.id.replace(/-s\d+$/, '') === role);
      if (actor) cues.push({ ...cue, characterId: actor.id });
    }
    if (cue.action === 'trigger-mechanism') {
      const ref = recorded.mechanisms.find((m) => m.id === cue.mechanismId)!;
      const index = recorded.mechanisms.filter((m) => m.type === ref.type).indexOf(ref);
      const actual = spread.mechanisms.filter((m) => m.type === ref.type)[index];
      if (actual) cues.push({ ...cue, mechanismId: actual.id });
    }
  }
  return {
    spread: {
      ...spread,
      sentences,
      autoPlayTimeline: { ...recorded.autoPlayTimeline, cues: cues.sort((a, b) => a.atMs - b.atMs) },
    },
    lines: [{ atMs: 0, durationMs: take.durationMs, url: take.src, text: recorded.sentences[0]!.text }],
  };
}

export function programFor(spread: SpreadSpec, offline = false): Program {
  if (offline) {
    const recorded = pipsHoneyPicnicManifest.spreads.find(
      (s) => s.sentences[0]!.text === spread.sentences.map((s) => s.text).join(' '),
    );
    if (
      recorded &&
      recorded.sentences[0]!.words.map((w) => w.word).join(' ') ===
        spread.sentences.flatMap((s) => s.words.map((w) => w.word)).join(' ')
    )
      return withRecording(spread, recorded);
  }
  const task = spread.interactiveTask;
  const prompt = offline ? undefined : spread.audioTracks.find((t) => t.id === task?.promptAudioTrackId)?.src;
  const cues = [...spread.autoPlayTimeline.cues];
  const lines: Line[] = [];
  let next = 0;
  spread.sentences.forEach((sentence, i) => {
    const track = spread.audioTracks.find((t) => t.id === sentence.audioTrackId);
    const play = cues.find((c) => c.action === 'play-audio' && c.audioTrackId === sentence.audioTrackId);
    const hl = cues.find(
      (c): c is Highlight => c.action === 'highlight-sentence' && c.sentenceId === sentence.id,
    );
    const atMs = play?.atMs ?? hl?.atMs ?? next;
    const durationMs = track?.durationMs ?? (sentence.words.at(-1)?.endMs ?? 1200) + 120;
    if (!hl) cues.push({ id: 'line-' + i, action: 'highlight-sentence', atMs, sentenceId: sentence.id });
    lines.push({
      text: sentence.text,
      url: offline ? undefined : track?.src,
      atMs,
      durationMs,
      volume: track?.volume,
    });
    next = atMs + durationMs + 120;
  });
  const autoPlayTimeline = {
    ...spread.autoPlayTimeline,
    totalDurationMs: Math.max(spread.autoPlayTimeline.totalDurationMs, next),
    cues: cues.sort((a, b) => a.atMs - b.atMs),
  };
  return { spread: { ...spread, autoPlayTimeline }, lines, prompt };
}
