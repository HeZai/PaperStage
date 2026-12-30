import { z } from 'zod';

import { READING_LEVELS, TOPICS } from './levels.ts';
export { READING_LEVELS, TOPICS, type Topic } from './levels.ts';

export const BookSummarySchema = z.object({
  level: z.number().int().min(1).max(READING_LEVELS.length),
  topic: z.enum(TOPICS),
  blurb: z.string().trim().min(1),
  keywords: z.array(z.string().trim().min(1)).min(1),
});
export type BookSummary = z.infer<typeof BookSummarySchema>;

const axis = z.number().int().min(0).max(1000);
const action = z.enum([
  'rise', 'sink', 'left', 'right', 'nod', 'sway', 'hop', 'flutter', 'rock', 'twirl',
  'breathe', 'swing', 'unfold', 'bounce', 'roll', 'glide', 'pulse',
]);

/** A die follows the printed subject. Units are thousandths of the original
 * page, with y measured from the top. The closing edge is implicit. */
function simpleContour(p: number[]): boolean {
  const n = p.length;
  if (n % 2) return false;
  const x = (i: number) => p[i % n]!;
  const y = (i: number) => x(i + 1);
  const side = (a: number, b: number) =>
    (x(a + 2) - x(a)) * (y(b) - y(a)) - (y(a + 2) - y(a)) * (x(b) - x(a));
  let twiceArea = 0;
  for (let a = 0; a < n; a += 2) {
    if (x(a) === x(a + 2) && y(a) === y(a + 2)) return false;
    twiceArea += x(a) * y(a + 2) - x(a + 2) * y(a);
    for (let b = a + 4; b < n; b += 2) {
      if (!a && b === n - 2) continue;
      if (side(a, b) * side(a, b + 2) < 0 && side(b, a) * side(b, a + 2) < 0) return false;
    }
  }
  return Math.abs(twiceArea) > 100;
}
const contour = z.array(axis).min(14).max(384).refine(simpleContour, 'Invalid paper contour');

export const DiscoverySchema = z.object({
  question: z.string().trim().min(3).max(70),
  hint: z.string().trim().min(3).max(95),
  feedback: z.string().trim().min(3).max(120),
  motion: action,
  cut: contour,
  partner: action,
  partnerLabel: z.string().trim().min(3).max(60),
  layer: contour,
  foreground: contour,
  effect: z.enum([
    'star', 'firefly', 'splash', 'ripple', 'bubble', 'snow', 'petal', 'leaf', 'seed', 'heart',
    'note', 'steam', 'wind', 'light', 'rain', 'confetti', 'dust', 'feather', 'spark',
  ]),
  at: z.tuple([axis, axis]),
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
