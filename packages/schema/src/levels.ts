/** The display labels are shared by the local publisher and the bookshelf. */
export const READING_LEVELS = [
  { label: 'First stories', min: 2, max: 3, ortStage: 1, cefr: 'Pre-A1' },
  { label: 'Read together', min: 4, max: 5, ortStage: 2, cefr: 'Pre-A1' },
  { label: 'Beginning readers', min: 6, max: 7, ortStage: 4, cefr: 'A1' },
  { label: 'Growing readers', min: 8, max: 9, ortStage: 6, cefr: 'A2' },
  { label: 'Independent readers', min: 10, max: 12, ortStage: 8, cefr: 'A2' },
] as const;

export const TOPICS = [
  'Nature', 'Fantasy', 'Feelings', 'Everyday life', 'Adventure', 'Friendship', 'Arts',
] as const;
export type Topic = (typeof TOPICS)[number];
