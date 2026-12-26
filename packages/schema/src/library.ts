import { z } from 'zod';

import { READING_LEVELS, TOPICS } from './levels.ts';
export { READING_LEVELS, TOPICS, type Topic } from './levels.ts';

export const BookSummarySchema = z.object({
  level: z.number().int().min(1).max(READING_LEVELS.length),
  topic: z.enum(TOPICS),
  blurb: z.string().trim().min(1),
  titlePinyin: z.string().regex(/^[a-z]+(?: [a-z]+)*$/),
  keywords: z.array(z.string().trim().min(1)).min(1),
});
export type BookSummary = z.infer<typeof BookSummarySchema>;

const axis = z.number().int().min(0).max(1000);
/** A relative rectangle in the original, uncropped illustration, measured in thousandths. */
export const DiscoverySchema = z.object({
  question: z.string().trim().min(3).max(28),
  hint: z.string().trim().min(3).max(30),
  feedback: z.string().trim().min(3).max(44),
  bounds: z.tuple([axis, axis, axis, axis]).refine(([x, y, right, bottom]) =>
    right > x && bottom > y && (right - x) * (bottom - y) < 500000, 'Invalid picture target'),
});
export type Discovery = z.infer<typeof DiscoverySchema>;

export const ReadingGuideSchema = BookSummarySchema.extend({
  discoveries: z.array(DiscoverySchema).min(3).max(9),
  quiz: z.object({
    question: z.string().trim().min(1),
    choices: z.array(z.string().trim().min(1)).length(3).refine((items) => new Set(items).size === 3),
    answer: z.number().int().min(0).max(2),
    explanation: z.string().trim().min(1),
  }),
});
export type ReadingGuide = z.infer<typeof ReadingGuideSchema>;

/** Strip surrounding quotation marks, preserving contractions and hyphens. */
export function wordKey(token: string): string {
  return token.toLowerCase().replace(/’/g, "'").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
}
