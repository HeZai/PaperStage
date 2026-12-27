import { resource } from './stageResource.ts';
import { repairEdition } from './chapter.ts';
import { BookSummarySchema, StageManifestSchema, type BookManifest, type BookSummary, type TargetAge } from '@paperstage/schema';
import { pipsHoneyPicnicManifest } from './pipsHoneyPicnic.ts';

export interface BookshelfBookItem {
  slug: string;
  id: string;
  title: string;
  subtitle?: string;
  author: string;
  ortStage: number;
  cefr: 'Pre-A1' | 'A1' | 'A2';
  spreadCount: number;
  coverColor: string;
  coverSrc?: string;
  rank?: number;
  targetAge?: TargetAge;
  summary?: BookSummary;
  manifestPath?: string;
  offlineFallback?: boolean;
  source: 'bundled' | 'generated';
}

export const BUNDLED_BOOK_SLUG = 'bundled-pips-honey-picnic';

export const BUNDLED_BOOK_ITEM: BookshelfBookItem = {
  slug: BUNDLED_BOOK_SLUG,
  id: pipsHoneyPicnicManifest.id,
  title: pipsHoneyPicnicManifest.title,
  subtitle: pipsHoneyPicnicManifest.subtitle,
  author: pipsHoneyPicnicManifest.author,
  ortStage: pipsHoneyPicnicManifest.englishLevel.ortStage,
  cefr: pipsHoneyPicnicManifest.englishLevel.cefr,
  spreadCount: pipsHoneyPicnicManifest.spreads.length,
  coverColor: pipsHoneyPicnicManifest.cover.coverColor,
  source: 'bundled',
};

/**
 * Fetches `apps/web/public/books/index.json` if present and merges generated books
 * with the bundled demo book. Fails gracefully when no generated books exist yet.
 */
export async function fetchBookshelfCatalog(
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<BookshelfBookItem[]> {
  try {
    const response = await fetchImpl(resource('/books/index.json'));
    if (!response.ok) {
      return [BUNDLED_BOOK_ITEM];
    }
    const json = (await response.json()) as {
      books?: Array<Omit<BookshelfBookItem, 'source'>>;
    };
    const generated: BookshelfBookItem[] = Array.isArray(json.books)
      ? json.books
          .filter(
            (b) =>
              Boolean(b?.slug && b?.title && b?.manifestPath) &&
              (!b.summary || (b.coverSrc && BookSummarySchema.safeParse(b.summary).success)) &&
              b.id !== BUNDLED_BOOK_ITEM.id &&
              b.slug !== BUNDLED_BOOK_ITEM.id,
          )
          .map((b) => ({
            ...b,
            source: 'generated' as const,
          }))
      : [];
    return [BUNDLED_BOOK_ITEM, ...generated];
  } catch {
    return [BUNDLED_BOOK_ITEM];
  }
}

/**
 * Loads and strictly validates a BookManifest by slug (either bundled or from /books/<slug>/book.json).
 */
export async function loadBookManifestBySlug(
  slug: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<BookManifest> {
  if (slug === BUNDLED_BOOK_SLUG) {
    return pipsHoneyPicnicManifest;
  }

  const response = await fetchImpl(resource(`/books/${encodeURIComponent(slug)}/book.json`));
  if (!response.ok) {
    throw new Error(`Failed to load book manifest for "${slug}" (${response.status})`);
  }
  const raw = await response.json();
  // Read-time compatibility also covers the narration clock and rewind controls.
  const book = StageManifestSchema.parse(raw);
  return { ...book, spreads: book.spreads.map((spread) => repairEdition(spread)) };
}
