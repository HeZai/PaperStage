import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Both stage builds use only the pop-up catalog. The 50 guided books and their
// shared recordings are released by libraryAssets, never bundled a second time.
export function stageAssets(dir: string) {
  const index = JSON.parse(readFileSync(join(dir, 'books/index.json'), 'utf8'));
  index.books = index.books.filter((book: { summary?: unknown }) => !book.summary);
  const folders = ['paper', 'voice', 'stills'];
  for (const { slug } of index.books) {
    if (!/^[a-z0-9-]+$/.test(slug)) throw Error('Invalid pop-up slug');
    folders.push('books/' + slug);
  }
  return { folders, catalog: JSON.stringify(index) };
}
