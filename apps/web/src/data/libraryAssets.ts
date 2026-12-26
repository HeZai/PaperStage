import assert from 'node:assert/strict';
import { isLibraryAudioTrack, isLibraryIllustration, ReadingGuideSchema, type BookManifest } from '@paperstage/schema';
import type { Effect, Score } from '../library/soundscape.ts';
import { libraryEntries, librarySlugs } from './libraryCatalog.ts';

const sounds = [
  'moonlight', 'garden', 'harbor', 'workshop', 'sky',
  'open', 'page', 'back', 'heart', 'success', 'finish',
] satisfies (Score | Effect)[];

/** Build only. Both the website and the offline edition consume these Rollup assets. */
export function libraryAssets(read: (path: string) => Buffer, shelfImages: string[]) {
  const files = new Map<string, Buffer>();
  function include(path: string) {
    let data = files.get(path);
    if (!data) {
      data = read(path);
      assert.ok(data.length, 'Empty library asset: ' + path);
      files.set(path, data);
    }
    return data;
  }

  const indexPath = '/books/index.json';
  const index = JSON.parse(include(indexPath).toString('utf8'));
  const books = libraryEntries(index);
  assert.equal(librarySlugs.size, 50, 'Expected 50 distinct library books');
  assert.equal(books.length, librarySlugs.size, 'Incomplete library catalog');
  if (books.length !== index.books.length) {
    files.set(indexPath, Buffer.from(JSON.stringify({ ...index, books }, null, 2) + '\n'));
  }

  for (const entry of books) {
    const dir = '/books/' + entry.slug + '/';
    const book: BookManifest = JSON.parse(include(dir + 'book.json').toString('utf8'));
    assert.equal(book.id, entry.slug);
    assert.ok(ReadingGuideSchema.safeParse(book.guide).success, 'Invalid reading guide: ' + entry.slug);
    assert.equal(book.spreads.length, entry.spreadCount);
    assert.equal(book.cover.coverArt?.src, entry.coverSrc);
    include(entry.coverSrc);
    for (const page of book.spreads) {
      for (const layer of page.sceneLayers) {
        if (!layer.asset) continue;
        assert.ok(isLibraryIllustration(entry.slug, layer.asset.src), 'Invalid book asset: ' + layer.asset.src);
        include(layer.asset.src);
      }
      // Some pages have word clips only, or a silent read-along.
      for (const track of page.audioTracks) {
        assert.ok(isLibraryAudioTrack(entry.slug, track), 'Invalid book audio: ' + track.src);
        include(track.src);
      }
    }
  }

  for (const id of sounds) include('/books/sounds/' + id + '.mp3');
  for (const file of shelfImages) {
    if (file.endsWith('.webp') && librarySlugs.has(file.slice(0, -5))) include('/library/' + file);
  }
  include('/library/fox.webp');
  include('/library/topics.webp');
  include('/fonts/story-title.woff');
  include('/fonts/ZCOOLKuaiLe-OFL.txt');
  return files;
}
