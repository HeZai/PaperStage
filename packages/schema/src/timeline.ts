import { z } from 'zod';
import { CharacterStateNameSchema } from './character.ts';
import { ReadingModeSchema } from './common.ts';

export const WordTimestampSchema = z
  .object({
    word: z.string().min(1),
    startMs: z.number().int().nonnegative(),
    endMs: z.number().int().positive(),
    phonetic: z.string().optional(),
    audioTrackId: z.string().min(1).optional(),
    /** The spelling and definition are available without a recorded pronunciation. */
    textOnly: z.literal(true).optional(),
    isTargetVocabulary: z.boolean().default(false),
  })
  .superRefine((val, ctx) => {
    if (val.endMs <= val.startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endMs'],
        message: 'Word endMs must be greater than startMs',
      });
    }
  });
export type WordTimestamp = z.infer<typeof WordTimestampSchema>;

export const SentenceSpecSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  translation: z.string().optional(),
  pinyin: z.array(z.string().min(1)).optional(),
  audioTrackId: z.string().min(1).optional(),
  words: z.array(WordTimestampSchema).min(1),
});
export type SentenceSpec = z.infer<typeof SentenceSpecSchema>;

export const AudioTrackSpecSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['narration', 'sfx', 'ambience', 'word-pronunciation']),
  src: z.string().min(1),
  /** Offset in a shared narration file. Omitted for standalone clips. */
  startMs: z.number().int().nonnegative().optional(),
  durationMs: z.number().int().positive(),
  volume: z.number().min(0).max(1).default(1),
  loop: z.boolean().default(false),
});
export type AudioTrackSpec = z.infer<typeof AudioTrackSpecSchema>;

export const TimelineCueSchema = z.discriminatedUnion('action', [
  z.object({
    id: z.string().min(1),
    atMs: z.number().int().nonnegative(),
    action: z.literal('play-audio'),
    audioTrackId: z.string().min(1),
  }),
  z.object({
    id: z.string().min(1),
    atMs: z.number().int().nonnegative(),
    action: z.literal('set-character-state'),
    characterId: z.string().min(1),
    state: CharacterStateNameSchema,
  }),
  z.object({
    id: z.string().min(1),
    atMs: z.number().int().nonnegative(),
    action: z.literal('trigger-mechanism'),
    mechanismId: z.string().min(1),
    targetProgress: z.number().min(0).max(1),
    durationMs: z.number().int().positive(),
  }),
  z.object({
    id: z.string().min(1),
    atMs: z.number().int().nonnegative(),
    action: z.literal('highlight-sentence'),
    sentenceId: z.string().min(1),
  }),
  z.object({
    id: z.string().min(1),
    atMs: z.number().int().nonnegative(),
    action: z.literal('pause'),
    durationMs: z.number().int().positive(),
  }),
]);
export type TimelineCue = z.infer<typeof TimelineCueSchema>;

export const TimelineSpecSchema = z.object({
  totalDurationMs: z.number().int().positive(),
  autoAdvanceOnComplete: z.boolean().default(false),
  cues: z.array(TimelineCueSchema),
});
export type TimelineSpec = z.infer<typeof TimelineSpecSchema>;

export const InteractiveTaskSpecSchema = z.object({
  id: z.string().min(1),
  mode: ReadingModeSchema.default('interactive-task'),
  kind: z.enum(['tap-hotspot', 'pull-mechanism', 'find-word', 'spin-wheel']),
  promptText: z.string().min(1),
  promptAudioTrackId: z.string().min(1).optional(),
  targetIds: z.array(z.string().min(1)).min(1),
  successMessage: z.string().min(1),
  hintText: z.string().optional(),
  maxAttempts: z.number().int().positive().default(3),
});
export type InteractiveTaskSpec = z.infer<typeof InteractiveTaskSpecSchema>;
