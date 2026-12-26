import { afterEach, describe, expect, it, vi } from 'vitest';
import index from '../../../public/books/index.json';
import sample from '../../../public/books/bear-borrows-the-moon/book.json';
import order from '../../../../../content/order.json';
import { fetchLibraryCatalog, loadLibraryBook } from '../libraryLoader.ts';

const entry = index.books.find((b) => b.slug === sample.id)!;
const response = (body: unknown): typeof fetch => async () => Response.json(body);

afterEach(() => vi.unstubAllGlobals());

describe('library routes', () => {
  it('returns only the 50 authored books and never promotes historical or duplicate entries', async () => {
    const old = {
      ...entry, slug: 'historical', id: 'historical',
      coverSrc: '/books/historical/cover.webp', manifestPath: '/books/historical/book.json',
    };
    const catalog = await fetchLibraryCatalog(response({ books: [old, ...index.books, entry] }));
    expect(catalog).toHaveLength(50);
    expect(catalog.map((book) => book.slug)).toEqual(order);
    expect(catalog.every((book) => book.source === 'generated')).toBe(true);
  });

  it('ignores malformed items and rejects paths into another volume', async () => {
    const books = [
      null, {}, { ...entry, id: 'wrong' }, { ...entry, title: '' }, { ...entry, summary: { level: 99 } },
      { ...entry, coverSrc: '/books/other/cover.webp' }, { ...entry, manifestPath: '/books/other/book.json' },
    ];
    expect(await fetchLibraryCatalog(response({ books }))).toEqual([]);
    expect(await fetchLibraryCatalog(response({ books: [...books, entry] }))).toEqual([{ ...entry, source: 'generated' }]);
  });

  it('shows no fallback demo on a missing catalog, invalid response or failed request', async () => {
    for (const fetcher of [
      response(null), response({ books: [] }), response({ books: {} }),
      async () => new Response(null, { status: 404 }), async () => new Response('not JSON'),
      async () => { throw Error('offline') },
    ]) expect(await fetchLibraryCatalog(fetcher)).toEqual([]);
  });

  it('rejects unlisted routes before loading any resource', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const slug of ['pips-honey-picnic', 'bundled-pips-honey-picnic', '../other', '', 'constructor']) {
      await expect(loadLibraryBook(slug)).rejects.toThrow('Unknown library book');
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('accepts read-along pages without narration and requires a validated guide and matching ID', async () => {
    const book = {
      ...sample,
      spreads: sample.spreads.map((page) => {
        const line = page.sentences[0]!;
        const totalDurationMs = line.words.at(-1)!.endMs;
        return {
          ...page,
          sentences: [{ ...line, audioTrackId: undefined }],
          audioTracks: page.audioTracks.filter((track) => track.role === 'word-pronunciation'),
          autoPlayTimeline: {
            ...page.autoPlayTimeline, totalDurationMs,
            cues: [{ id: 'read-along', action: 'pause', atMs: 0, durationMs: totalDurationMs }],
          },
        };
      }),
    };
    const fetch = vi.fn(response(book));
    vi.stubGlobal('fetch', fetch);
    const loaded = await loadLibraryBook(book.id);
    expect(fetch.mock.calls[0]?.[0]).toBe(entry.manifestPath);
    expect(loaded.guide?.quiz).toEqual(book.guide.quiz);
    expect(loaded.spreads[0]!.sentences[0]!.audioTrackId).toBeUndefined();
    for (const invalid of [{ ...book, guide: undefined }, { ...book, guide: {} }, { ...book, id: 'other' }]) {
      vi.stubGlobal('fetch', response(invalid));
      await expect(loadLibraryBook(book.id)).rejects.toThrow();
    }
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    await expect(loadLibraryBook(book.id)).rejects.toThrow('Book unavailable');
  });
});
