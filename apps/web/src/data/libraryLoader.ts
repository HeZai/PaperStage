import type { BookManifest } from '@paperstage/schema';
import order from '../../../../content/order.json' with { type: 'json' };
import type { Volume } from '../library/library.ts';
import { fetchResource } from './resources.ts';
import { unpackBook } from './packedBook.ts';

// Generated from the exact, schema-checked files shipped by Vite. Fetch checks
// these bytes even on first launch, before the service worker controls the tab.
declare const __BOOK_INTEGRITY__: Record<string, string>;
const released = import.meta.env.PROD && import.meta.env.MODE !== 'offline';
const slugs = new Set(order);

function request(path: string, fetchImpl: typeof fetch) {
  if (!released) return fetchImpl(path);
  const integrity = __BOOK_INTEGRITY__[path];
  if (!integrity) throw Error('Missing book integrity: ' + path);
  return fetchImpl(path, { integrity });
}

export async function fetchLibraryCatalog(fetchImpl: typeof fetch = fetchResource): Promise<Volume[]> {
  try {
    const response = await request('/books/index.json', fetchImpl);
    if (!response.ok) return [];
    const index = await response.json();
    // Only the development server may include drafts or other demo entries.
    const books: Omit<Volume, 'source'>[] = import.meta.env.DEV
      ? (await import('./libraryCatalog.ts')).libraryEntries(index) : index.books;
    return books.map((book) => ({ ...book, source: 'generated' }));
  } catch {
    return [];
  }
}

export async function loadLibraryBook(slug: string): Promise<BookManifest> {
  if (!slugs.has(slug)) throw Error('Unknown library book');
  const response = await request('/books/' + slug + '/book.json', fetchResource);
  if (!response.ok) throw Error('Book unavailable: ' + slug);
  const data = unpackBook(await response.json());
  const book: BookManifest = import.meta.env.DEV
    ? (await import('@paperstage/schema')).parseBookManifest(data) : data;
  if (book.id !== slug || !book.guide) throw Error('Invalid library book: ' + slug);
  return book;
}
