import { ReadingGuideSchema } from './library.ts';
import { wordKey } from './word.ts';
import { z } from 'zod';
import { AssetRefSchema, ColorHexSchema, ReadingModeSchema } from './common.ts';
import { SpreadSpecSchema, type SpreadSpec } from './spread.ts';
import { SentenceSpecSchema, type AudioTrackSpec } from './timeline.ts';

/** A bank is shared by spelling, never by page narration. Keep the release allowlist identical. */
export function isLibraryAudioTrack(slug: string, track: Pick<AudioTrackSpec, 'id' | 'role' | 'src'>): boolean {
  const local = track.src === '/books/' + slug + '/voice.mp3';
  if (track.role === 'narration') return local && /^en[1-9]$/.test(track.id);
  return track.role === 'word-pronunciation' && /^word-.+/.test(track.id) &&
    typeof track.src === 'string' && (local || /^\/books\/words\/\d{2}\.mp3$/.test(track.src));
}

export function isLibraryIllustration(slug: string, src: string): boolean {
  const dir = '/books/' + slug + '/';
  return typeof src === 'string' && src.startsWith(dir) &&
    /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.webp$/i.test(src.slice(dir.length));
}

function validLibraryTimeline(page: SpreadSpec, narration: AudioTrackSpec | undefined): boolean {
  const { cues, totalDurationMs } = page.autoPlayTimeline;
  const line = page.sentences[0]!;
  if (!narration) {
    const reading = cues[0];
    return cues.length === 1 && reading?.action === 'pause' && reading.atMs === 0 &&
      reading.durationMs === totalDurationMs && line.words.at(-1)?.endMs === totalDurationMs;
  }
  const plays = cues.filter((cue) => cue.action === 'play-audio');
  const highlights = cues.filter((cue) => cue.action === 'highlight-sentence');
  const rests = cues.filter((cue) => cue.action === 'pause');
  const rest = rests[0];
  return plays.length === 1 && plays[0]?.atMs === 0 && plays[0].audioTrackId === narration.id &&
    highlights.length === 1 && highlights[0]?.atMs === 0 && highlights[0].sentenceId === line.id &&
    rests.length === 1 && rest?.atMs === narration.durationMs &&
    rest.durationMs >= 1100 && rest.durationMs <= 1500 && rest.atMs + rest.durationMs === totalDurationMs;
}

export const TargetAgeSchema = z
  .object({
    min: z.number().int().min(2).max(12),
    max: z.number().int().min(2).max(14),
  })
  .superRefine((val, ctx) => {
    if (val.max < val.min) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['max'],
        message: 'targetAge.max must be greater than or equal to targetAge.min',
      });
    }
  });
export type TargetAge = z.infer<typeof TargetAgeSchema>;

export const EnglishLevelSchema = z.object({
  ortStage: z.number().int().min(1).max(9),
  cefr: z.enum(['Pre-A1', 'A1', 'A2']),
  lexileRange: z.string().optional(),
});
export type EnglishLevel = z.infer<typeof EnglishLevelSchema>;

export const BookThemeSchema = z.object({
  aesthetic: z.string().min(1).default('warm-healing-cream'),
  backgroundHex: ColorHexSchema.default('#FAF5EB'),
  paperHex: ColorHexSchema.default('#FBF6EC'),
  primaryAccentHex: ColorHexSchema.default('#E5954E'),
  secondaryAccentHex: ColorHexSchema.default('#6F9272'),
  inkHex: ColorHexSchema.default('#4A382B'),
});
export type BookTheme = z.infer<typeof BookThemeSchema>;

export const CoverSpecSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  coverColor: ColorHexSchema.default('#E9B374'),
  spineColor: ColorHexSchema.default('#C9864A'),
  foilColor: ColorHexSchema.default('#FFF8EB'),
  coverArt: AssetRefSchema.optional(),
  ctaLabel: z.string().min(1).default('Open Book'),
});
export type CoverSpec = z.infer<typeof CoverSpecSchema>;

export const BookManifestSchema = z
  .object({
    schemaVersion: z.literal('1.0.0'),
    id: z.string().min(1),
    title: z.string().min(1),
    subtitle: z.string().optional(),
    author: z.string().min(1),
    illustrator: z.string().min(1).optional(),
    locale: z.string().min(2).default('en-US'),
    englishLevel: EnglishLevelSchema,
    targetAge: TargetAgeSchema,
    theme: BookThemeSchema,
    supportedModes: z
      .array(ReadingModeSchema)
      .min(1)
      .default(['auto-read', 'point-and-read', 'interactive-task']),
    cover: CoverSpecSchema,
    guide: ReadingGuideSchema.optional(),
    spreads: z.array(SpreadSpecSchema).min(1),
  })
  .superRefine((book, ctx) => {
    const seenIds = new Set<string>();
    book.spreads.forEach((spread, i) => {
      if (spread.index !== i) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['spreads', i, 'index'],
          message: `Spread at array position ${i} must have index ${i}, got ${spread.index}`,
        });
      }
      if (seenIds.has(spread.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['spreads', i, 'id'],
          message: `Duplicate spread id "${spread.id}"`,
        });
      }
      seenIds.add(spread.id);

      if (book.guide) return; // Library games use hotspot IDs, checked against each guide below.
      const parts = new Set(
        [...spread.mechanisms, ...spread.characters, ...spread.hotspots].map((part) => part.id),
      );
      const task = spread.interactiveTask;
      if (task) {
        const words =
          task.kind === 'find-word'
            ? new Set(spread.sentences.flatMap((s) => s.words.map((w) => wordKey(w.word))).filter(Boolean))
            : undefined;
        task.targetIds.forEach((id, j) => {
          const reachable = words ? words.has(wordKey(id)) : parts.has(id);
          if (!reachable)
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['spreads', i, 'interactiveTask', 'targetIds', j],
              message: 'No interactive target "' + id + '" on ' + spread.id,
            });
        });
      }
    });
    // The original 3D editions have different, more flexible page structures.
    if (!book.guide) return;
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(book.id)) issue(['id'], 'Invalid library slug');
    if (book.cover.coverArt?.src !== '/books/' + book.id + '/cover.webp') {
      issue(['cover'], 'A library book requires its own cover illustration');
    }
    if (book.guide.discoveries.length !== book.spreads.length) {
      issue(['guide', 'discoveries'], 'Each illustration requires a picture activity');
    }
    if (book.spreads.length < 3) issue(['spreads'], 'The word game needs at least three pages');
    if (book.spreads.length > 9) issue(['spreads'], 'Library narration supports pages en1 through en9');
    const targets = new Set<string>();
    const clips = new Map<string, { src: string; start: number; end: number }>();
    for (const page of book.spreads) {
      const pageIssue = (message: string) => issue(['spreads', page.index], message);
      const task = page.interactiveTask;
      const hotspot = page.hotspots[0];
      const line = page.sentences[0];
      const tracks = new Map(page.audioTracks.map((t) => [t.id, t]));
      if (!page.sceneLayers[0]?.asset?.src || !hotspot || !task || !page.mechanisms[0] ||
        !line || page.sentences.length !== 1) {
        pageIssue('Each page needs an illustration, one passage, a word card and a task');
        continue;
      }
      if (page.sceneLayers.some((layer) => layer.asset && !isLibraryIllustration(book.id, layer.asset.src))) {
        pageIssue('Invalid library illustration source');
      }
      const term = wordKey(hotspot.spokenWord);
      if (targets.has(term) || !term || !line.words.some((w) =>
        w.isTargetVocabulary && wordKey(w.word) === term && w.audioTrackId === hotspot.audioTrackId)) {
        pageIssue('The vocabulary term must be unique in the book and highlighted on its page');
      }
      targets.add(term);
      if (task.kind !== 'find-word' || !task.targetIds.includes(hotspot.id) ||
        hotspot.linkedMechanismId !== page.mechanisms[0].id ||
        (hotspot.audioTrackId && tracks.get(hotspot.audioTrackId)?.role !== 'word-pronunciation')) {
        pageIssue('The vocabulary, task, card and pronunciation must match');
      }
      if (!line.translation || !line.pinyin?.length ||
        line.pinyin.length !== line.translation.match(/\p{Script=Han}/gu)?.length) {
        pageIssue('Pinyin and Chinese text must have the same number of syllables and characters');
      }
      const english = tracks.get('en' + (page.index + 1));
      const durationMs = english?.durationMs ?? page.autoPlayTimeline.totalDurationMs;
      const wordIds = new Set(line.words.flatMap((w) => w.audioTrackId ?? []));
      if (line.audioTrackId !== english?.id || (english && english.role !== 'narration') ||
        tracks.size !== page.audioTracks.length || tracks.size !== wordIds.size + (english ? 1 : 0) ||
        line.words.map((w) => w.word).join(' ') !== line.text || line.words[0]?.startMs !== 0 ||
        line.words.some((w, i) => {
          const pronunciation = w.textOnly ? w.audioTrackId === undefined :
            w.audioTrackId && /^word-.+/.test(w.audioTrackId) && tracks.get(w.audioTrackId)?.role === 'word-pronunciation';
          return !pronunciation || w.startMs < (line.words[i - 1]?.endMs ?? 0) || w.endMs > durationMs;
        })) {
        pageIssue('Invalid narration, pronunciation or word timings');
      }
      if (!validLibraryTimeline(page, english) ||
        page.autoPlayTimeline.autoAdvanceOnComplete !== (page.index < book.spreads.length - 1)) {
        pageIssue('The automatic reading sequence is inconsistent');
      }
      for (const t of page.audioTracks) {
        const known = clips.get(t.id);
        if (!isLibraryAudioTrack(book.id, t) || t.startMs == null || !Number.isSafeInteger(t.startMs + t.durationMs) ||
          (known && (known.src !== t.src || known.start !== t.startMs || known.end !== t.startMs + t.durationMs))) {
          pageIssue('Audio sprite or repeated clip references differ');
          continue;
        }
        clips.set(t.id, { src: t.src, start: t.startMs, end: t.startMs + t.durationMs });
      }
    }
    const ordered = [...clips.values()].sort((a, b) => a.src.localeCompare(b.src) || a.start - b.start);
    if (ordered.some((clip, i) => clip.src === ordered[i - 1]?.src && clip.start < ordered[i - 1]!.end)) {
      issue(['spreads'], 'Audio clips overlap');
    }
  });

export type BookManifest = z.infer<typeof BookManifestSchema>;

// Stage imports drop annotations from older exports. The general parser must
// keep bilingual captions, timestamps and audio IDs for the guided library.
const stageSpread = SpreadSpecSchema.extend({
  sentences: z.array(SentenceSpecSchema.omit({ translation: true, pinyin: true })).min(1),
});
export const StageManifestSchema = z.object({
  spreads: z.array(stageSpread),
}).passthrough().pipe(BookManifestSchema);

/**
 * Validates and returns a strongly-typed BookManifest.
 * Throws a ZodError if validation fails.
 */
export function parseBookManifest(input: unknown): BookManifest {
  return BookManifestSchema.parse(input);
}

/**
 * Safely validates a BookManifest without throwing.
 */
export function safeParseBookManifest(input: unknown) {
  return BookManifestSchema.safeParse(input);
}
