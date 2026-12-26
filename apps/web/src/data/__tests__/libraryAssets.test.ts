import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import index from '../../../public/books/index.json';
import { libraryAssets } from '../libraryAssets.ts';

const source = (path: string) => readFileSync(join(import.meta.dirname, '../../../public', path));
const indexPath = '/books/index.json';
const official = index.books.filter((book) => book.summary);
const first = official[0]!;
const manifest = first.manifestPath;
const json = (value: unknown) => Buffer.from(JSON.stringify(value));
const image = first.slug + '.webp';
const read = (path: string) => path.endsWith('.json') ? source(path) : Buffer.from(path);

describe('release assets', () => {
  it('emits a filtered catalog and only referenced media, including the 11 sound clips', () => {
    const history = { ...first, id: 'old', slug: 'old', manifestPath: '/books/old/book.json', coverSrc: '/books/old/cover.webp' };
    const original = json({ ...index, books: [{ slug: 'pips-honey-picnic' }, history, ...official] });
    const files = libraryAssets((path) => path === indexPath ? original : read(path), [image, 'old.webp']);
    expect(JSON.parse(files.get(indexPath)!.toString()).books).toEqual(official);
    expect(JSON.parse(original.toString()).books).toHaveLength(52);
    expect([...files.keys()].filter((p) => p.endsWith('/book.json'))).toHaveLength(50);
    expect([...files.keys()].filter((p) => p.includes('pips-honey') || p.includes('/old'))).toEqual([]);
    expect(files.has('/library/' + image)).toBe(true);
    const sounds = [...files.keys()].filter((path) => path.startsWith('/books/sounds/'));
    const names = ['back', 'finish', 'garden', 'harbor', 'heart', 'moonlight', 'open', 'page', 'sky', 'success', 'workshop'];
    expect(sounds.sort()).toEqual(names.map((name) => '/books/sounds/' + name + '.mp3'));
  });

  it('preserves a clean index byte for byte and includes no unreferenced voice sprite', () => {
    const clean = json({ ...index, books: official });
    const book = JSON.parse(read(manifest).toString());
    for (const page of book.spreads) page.audioTracks = [];
    const files = libraryAssets((path) =>
      path === indexPath ? clean : path === manifest ? json(book) : read(path), []);
    expect(files.get(indexPath)).toBe(clean);
    expect(files.has('/books/' + first.slug + '/voice.mp3')).toBe(false);
    expect(files.has(book.spreads[0].sceneLayers[0].asset.src)).toBe(true);
  });

  it('includes each referenced word bank once even when shared by multiple titles', () => {
    const shared = '/books/words/99.mp3';
    const books = new Set([manifest, official[1]!.manifestPath]);
    let reads = 0;
    const load = (path: string) => {
      if (path === shared) reads++;
      if (!books.has(path)) return read(path);
      const book = JSON.parse(read(path).toString());
      book.spreads[0].audioTracks[1].src = shared;
      return json(book);
    };
    const files = libraryAssets(load, []);
    expect(files.get(shared)).toEqual(Buffer.from(shared));
    expect(reads).toBe(1);
    expect(files.has('/books/' + first.slug + '/voice.mp3')).toBe(true);
    expect(() => libraryAssets((path) => path === shared ? Buffer.alloc(0) : load(path), []))
      .toThrow('Empty library asset');
  });

  it.each([
    [0, '/books/words/01.mp3'],
    [1, '/books/words/1.mp3'],
    [1, '/books/words/01.mp3?other'],
    [1, '/books/words/../other/voice.mp3'],
    [1, '/books/other/voice.mp3'],
    [1, 'https://example.org/books/words/01.mp3'],
  ] as const)('rejects track %i with source %s', (i, src) => {
    const book = JSON.parse(read(manifest).toString());
    book.spreads[0].audioTracks[i].src = src;
    expect(() => libraryAssets((path) => path === manifest ? json(book) : read(path), []))
      .toThrow('Invalid book audio');
  });

  it('fails before shipping missing sounds, incomplete catalogs, unverified guides or foreign book assets', () => {
    const build = (file: string, data: Buffer) => libraryAssets((path) => path === file ? data : read(path), []);
    expect(() => build('/books/sounds/open.mp3', Buffer.alloc(0))).toThrow('Empty library asset');
    expect(() => build(indexPath, json({ books: official.slice(1) }))).toThrow('Incomplete library catalog');
    const book = JSON.parse(read(manifest).toString());
    expect(() => build(manifest, json({ ...book, guide: undefined }))).toThrow('Invalid reading guide');
    expect(() => build(manifest, json({ ...book, guide: {} }))).toThrow('Invalid reading guide');
    book.spreads[0].sceneLayers[0].asset.src = '/books/' + first.slug + '/../other/page-1.webp';
    expect(() => build(manifest, json(book))).toThrow('Invalid book asset');
    book.spreads[0].sceneLayers[0].asset.src = '/books/words/01.mp3';
    expect(() => build(manifest, json(book))).toThrow('Invalid book asset');
  });
});
