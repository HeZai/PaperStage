import { z } from 'zod';
import { AssetRefSchema, ColorHexSchema, ReadingModeSchema } from './common.ts';
import { SpreadSpecSchema } from './spread.ts';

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
    supportedModes: z.array(ReadingModeSchema).min(1).default([
      'auto-read',
      'point-and-read',
      'interactive-task',
    ]),
    cover: CoverSpecSchema,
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
    });
  });

export type BookManifest = z.infer<typeof BookManifestSchema>;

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
