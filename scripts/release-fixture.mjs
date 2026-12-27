import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { releaseJSON, unpackBook } from '../apps/web/src/data/packedBook.ts';
import { booksPath } from '../packages/pipeline/src/library.ts';

/** Reconstruct the verified release bytes directly from the source edition. */
export function expectedFile(path) {
  const source = readFileSync(join(booksPath, '..', path));
  return path.endsWith('.json')
    ? Buffer.from(releaseJSON(JSON.parse(source), path.endsWith('/book.json')))
    : source;
}

/** Check both the wire representation and every field of the decoded book. */
export function checkedBook(bytes, slug) {
  const original = JSON.parse(readFileSync(join(booksPath, slug, 'book.json')));
  assert.ok(bytes.equals(Buffer.from(releaseJSON(original, true))), 'Stale release: ' + slug);
  const book = unpackBook(JSON.parse(bytes));
  assert.deepEqual(book, original);
  return book;
}
