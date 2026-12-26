/** The display labels are shared by the local publisher and the bookshelf. */
export const READING_LEVELS = [
  { label: '幼儿启蒙', min: 2, max: 3, ortStage: 1, cefr: 'Pre-A1' },
  { label: '学前阅读', min: 4, max: 5, ortStage: 2, cefr: 'Pre-A1' },
  { label: '一二年级', min: 6, max: 7, ortStage: 4, cefr: 'A1' },
  { label: '三四年级', min: 8, max: 9, ortStage: 6, cefr: 'A2' },
  { label: '五六年级', min: 10, max: 12, ortStage: 8, cefr: 'A2' },
] as const;

export const TOPICS = [
  '自然科学', '奇幻想象', '情绪成长', '生活认知', '探索冒险', '友情与爱', '人文艺术',
] as const;
export type Topic = (typeof TOPICS)[number];
