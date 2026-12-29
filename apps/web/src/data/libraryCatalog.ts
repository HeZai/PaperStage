import { BookSummarySchema } from '@paperstage/schema';
import order from '../../../../content/order.json' with { type: 'json' };
import type { Volume } from '../library/library.ts';

// The development catalog can also contain older editions. Only the authored
// reading list is accessible through a library route or included in a release.
export const librarySlugs: ReadonlySet<string> = new Set(order);

export function libraryEntries(index: unknown): Omit<Volume, 'source'>[] {
  const books = (index as { books?: Omit<Volume, 'source'>[] } | null)?.books;
  if (!Array.isArray(books)) return [];
  const seen = new Set<string>();
  return books.filter((book) => {
    const slug = book?.slug;
    if (!librarySlugs.has(slug) || seen.has(slug) || book.id !== slug ||
      typeof book.title !== 'string' || !book.title.trim() ||
      (book.subtitle !== undefined && typeof book.subtitle !== 'string') ||
      typeof book.author !== 'string' || typeof book.coverColor !== 'string' ||
      !Number.isInteger(book.ortStage) || !['Pre-A1', 'A1', 'A2'].includes(book.cefr) ||
      (book.rank !== undefined && !Number.isInteger(book.rank)) ||
      !Number.isInteger(book.spreadCount) || book.spreadCount < 1 ||
      book.manifestPath !== '/books/' + slug + '/book.json' ||
      typeof book.coverSrc !== 'string' || !book.coverSrc.startsWith('/books/' + slug + '/') ||
      !/^page-[1-9]\.webp$/.test(book.coverSrc.slice(slug.length + 8)) ||
      !BookSummarySchema.safeParse(book.summary).success) return false;
    seen.add(slug);
    return true;
  });
}
