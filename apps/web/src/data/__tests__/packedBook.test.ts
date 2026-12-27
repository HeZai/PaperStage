import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBookManifest, type BookManifest } from '@paperstage/schema';
import { describe, expect, it } from 'vitest';
import order from '../../../../../content/order.json';
import { packBook, releaseJSON, unpackBook } from '../packedBook.ts';

type Packed = ReturnType<typeof packBook>;
const read = (slug: string) => readFileSync(join(import.meta.dirname, '../../../public/books', slug, 'book.json'), 'utf8');
const sample = (): Packed => packBook(JSON.parse(read('bear-borrows-the-moon')));

// Mirror the paths read from each file in pwa/build.ts and the previous
// edition's worker. Neither should need to know how to expand a word row.
function dependencies(book: BookManifest | Packed) {
  const paths = new Set(['/books/' + book.id + '/book.json', book.cover.coverArt!.src]);
  for (const page of book.spreads) {
    for (const layer of page.sceneLayers) if (layer.asset) paths.add(layer.asset.src);
    for (const track of page.audioTracks) paths.add(track.src);
  }
  return [...paths];
}

describe('packed release manifests', () => {
  it('preserves canonical bytes and offline dependencies across the 50 published titles', () => {
    expect(new Set(order).size).toBe(50);
    let before = 0, after = 0;
    for (const slug of order) {
      const text = read(slug);
      const source: BookManifest = JSON.parse(text);
      assert.deepEqual(parseBookManifest(source), source, slug);
      assert.equal(unpackBook(source), source);
      const wire = releaseJSON(source, true);
      const received: Packed = JSON.parse(wire);
      assert.deepEqual(dependencies(received), dependencies(source), slug);
      const decoded = unpackBook(received);
      assert.deepEqual(decoded, source, slug);
      assert.equal(JSON.stringify(decoded) + '\n', text, slug);
      assert.equal(JSON.stringify(source) + '\n', text, 'Mutated source ' + slug);
      assert.equal(JSON.stringify(received) + '\n', wire, 'Mutated release ' + slug);
      before += Buffer.byteLength(text);
      after += Buffer.byteLength(wire);
    }
    expect(after).toBeLessThan(before);
  }, 30000);

  it('uses compact, standalone-safe release bytes with one terminal LF', () => {
    const catalog = { books: [{ title: '</script>小狐' }] };
    const wire = releaseJSON(catalog, false);
    expect(wire).toBe('{"books":[{"title":"\\u003c/script>小狐"}]}\n');
    expect(JSON.parse(wire)).toEqual(catalog);
    const book: BookManifest = JSON.parse(read('bear-borrows-the-moon'));
    book.spreads[0]!.sentences[0]!.text = '</script> <';
    const text = releaseJSON(book, true);
    expect(text).not.toContain('<');
    expect(unpackBook(JSON.parse(text))).toEqual(book);
  });

  it('refuses non-standard columns in the source before encoding them', () => {
    const source: BookManifest = JSON.parse(read('bear-borrows-the-moon'));
    Object.assign(source.spreads[0]!.sentences[0]!.words[0]!, { unknown: 'unexpected' });
    expect(() => packBook(source)).toThrow('Invalid packed book');
  });

  it('keeps a separate template table per book and refuses double encoding', () => {
    const first = sample();
    const next = sample();
    expect(first.$lfRows1).not.toBe(next.$lfRows1);
    first.$lfRows1.length = 0;
    expect(() => unpackBook(first)).toThrow();
    expect(unpackBook(next).id).toBe('bear-borrows-the-moon');
    expect(() => packBook(next as unknown as BookManifest)).toThrow();
  });

  const damage: [string, (doc: Packed) => void][] = [
    ['truncated word', (doc) => doc.spreads[0]!.sentences[0]!.words[0]!.pop()],
    ['extra audio value', (doc) => doc.spreads[0]!.audioTracks[0]!.v.push(123)],
    ['invalid source', (doc) => { doc.spreads[0]!.audioTracks[0]!.src = '' }],
    ['unknown template', (doc) => { doc.spreads[0]!.audioTracks[0]!.v[0] = doc.$lfRows1.length }],
    ['fractional template', (doc) => { doc.spreads[0]!.audioTracks[0]!.v[0] = 0.5 }],
    ['non-string word', (doc) => { doc.spreads[0]!.sentences[0]!.words[0]![1] = 123 }],
    ['negative offset', (doc) => { doc.spreads[0]!.sentences[0]!.words[0]![2] = -1 }],
    ['unsupported flag', (doc) => { doc.$lfRows1[0]!.textOnly = false }],
    ['fixed word reference', (doc) => { doc.$lfRows1[0]!.audioTrackId = 'unexpected' }],
    ['unknown audio role', (doc) => {
      const [id] = doc.spreads[0]!.audioTracks[0]!.v;
      doc.$lfRows1[id]!.role = 'unexpected';
    }],
    ['audio row used as a word', (doc) => {
      const page = doc.spreads[0]!;
      page.sentences[0]!.words[0] = page.audioTracks[0]!.v;
    }],
    ['foreign field', (doc) => { doc.$lfRows1[0]!.other = 'unexpected' }],
    ['prototype field', (doc) => { doc.$lfRows1[0] = { ...doc.$lfRows1[0]!, ['__proto__']: null } }],
  ];
  it.each(damage)('rejects an invalid encoding with %s', (_, edit) => {
    const book = sample();
    edit(book);
    expect(() => unpackBook(book)).toThrow('Invalid packed book');
  });

  it('does not treat a missing or unsupported format tag as an ordinary book', () => {
    const { $lfRows1: table, ...body } = sample();
    for (const input of [null, [], {}, body, { ...body, $lfRows1: {} }, { ...body, $lfRows2: table }]) {
      expect(() => unpackBook(input)).toThrow('Invalid packed book');
    }
  });
});
