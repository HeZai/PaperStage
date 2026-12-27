/**
 * 3D 机关书书目清单（纯静态轻量元数据）。
 * 注意：禁止引入 zod、three 或 bookLoader，以确保主书架（library）构建包体积受控且不混入开发期模块。
 */
export interface StageBookMeta {
  slug: string;
  id: string;
  title: string;
  subtitle: string;
  author: string;
  ortStage: number;
  cefr: 'Pre-A1' | 'A1' | 'A2';
  targetAge: { min: number; max: number };
  spreadCount: number;
  coverColor: string;
  accentColor: string;
  manifestPath: string;
}

export const STAGE_LEVEL1_BOOKS: readonly StageBookMeta[] = [
  {
    slug: 'bear-borrows-the-moon',
    id: 'bear-borrows-the-moon',
    title: 'Bear Borrows the Moon',
    subtitle: 'A Moonlight Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#27497D',
    accentColor: '#FBDE6E',
    manifestPath: '/stage-books/bear-borrows-the-moon/book.json',
  },
  {
    slug: 'whale-takes-a-breath',
    id: 'whale-takes-a-breath',
    title: 'Little Whale Takes a Breath',
    subtitle: 'An Ocean Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#1C7B94',
    accentColor: '#E3713B',
    manifestPath: '/stage-books/whale-takes-a-breath/book.json',
  },
  {
    slug: 'cloud-bakery',
    id: 'cloud-bakery',
    title: 'The Cloud Bakery',
    subtitle: 'A Sky-High Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#68A9E3',
    accentColor: '#FBC74E',
    manifestPath: '/stage-books/cloud-bakery/book.json',
  },
  {
    slug: 'hedgehog-peeks-out',
    id: 'hedgehog-peeks-out',
    title: 'Hedgehog Peeks Out',
    subtitle: 'A Rainy Day Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#4E7D63',
    accentColor: '#F5B21A',
    manifestPath: '/stage-books/hedgehog-peeks-out/book.json',
  },
  {
    slug: 'spoon-in-the-bath',
    id: 'spoon-in-the-bath',
    title: 'A Bath for Little Spoon',
    subtitle: 'A Bubbly Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#7FA28B',
    accentColor: '#F2741C',
    manifestPath: '/stage-books/spoon-in-the-bath/book.json',
  },
  {
    slug: 'leaf-boat-ahoy',
    id: 'leaf-boat-ahoy',
    title: 'All Aboard the Leaf Boat!',
    subtitle: 'A Lotus Pond Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#4A7E66',
    accentColor: '#EE8494',
    manifestPath: '/stage-books/leaf-boat-ahoy/book.json',
  },
  {
    slug: 'rabbit-on-the-wall',
    id: 'rabbit-on-the-wall',
    title: 'Rabbit on the Wall',
    subtitle: 'A Shadow Play Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#C98643',
    accentColor: '#F2C266',
    manifestPath: '/stage-books/rabbit-on-the-wall/book.json',
  },
  {
    slug: 'elephant-boots',
    id: 'elephant-boots',
    title: "Elephant's Rain Boots",
    subtitle: 'A Puddle Jump Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#6C95BA',
    accentColor: '#FBCD0B',
    manifestPath: '/stage-books/elephant-boots/book.json',
  },
  {
    slug: 'grumpy-little-train',
    id: 'grumpy-little-train',
    title: 'The Grumpy Little Train',
    subtitle: 'A Railway Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#1F7A77',
    accentColor: '#EF6951',
    manifestPath: '/stage-books/grumpy-little-train/book.json',
  },
  {
    slug: 'seed-stretches',
    id: 'seed-stretches',
    title: 'A Seed Stretches',
    subtitle: 'A Garden Sprout Pop-Up Story',
    author: 'PaperStage Studio',
    ortStage: 1,
    cefr: 'Pre-A1',
    targetAge: { min: 2, max: 3 },
    spreadCount: 6,
    coverColor: '#7D5A36',
    accentColor: '#A2B355',
    manifestPath: '/stage-books/seed-stretches/book.json',
  },
] as const;

export const STAGE_LEVEL1_SLUGS: ReadonlySet<string> = new Set(
  STAGE_LEVEL1_BOOKS.map((book) => book.slug),
);

export function findStageBookMeta(slug: string): StageBookMeta | undefined {
  return STAGE_LEVEL1_BOOKS.find((book) => book.slug === slug);
}
