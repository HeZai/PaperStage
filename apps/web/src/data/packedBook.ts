import type { AudioTrackSpec, BookManifest, SentenceSpec, SpreadSpec, WordTimestamp } from '@paperstage/schema';

// Each book carries its own ordered templates. A null slot consumes the next
// value in the row. The first value selects the template, starting at zero.
type Template = Record<string, string | number | boolean | null>;
type Row = [number, ...(number | string)[]];
type PackedSentence = Omit<SentenceSpec, 'words'> & { words: Row[] };
type PackedSpread = Omit<SpreadSpec, 'sentences' | 'audioTracks'> & {
  sentences: PackedSentence[];
  audioTracks: { src: string; v: Row }[];
};
type PackedBook = Omit<BookManifest, 'spreads'> & { spreads: PackedSpread[]; $lfRows1: Template[] };

function invalid(): never {
  throw new Error('Invalid packed book or row');
}

// Only the fields below can be reconstructed from rows. Refuse new fields
// until their representation has been explicitly defined for this format.
function slots(shape: Template): string[] {
  if (!shape || typeof shape !== 'object' || Array.isArray(shape)) invalid();
  const track = Object.hasOwn(shape, 'src');
  const variable = track ? ['id', 'startMs', 'durationMs'] : ['word', 'startMs', 'endMs', 'phonetic', 'audioTrackId'];
  const fixed = track ? ['src', 'role', 'volume', 'loop'] : ['textOnly', 'isTargetVocabulary'];
  const keys = Object.keys(shape);
  if (keys.some((key) => variable.includes(key) ? shape[key] !== null : !fixed.includes(key))) invalid();
  if (track) {
    if (shape.src !== '' || shape.id !== null || shape.durationMs !== null || typeof shape.role !== 'string' ||
      !['narration', 'word-pronunciation', 'ambience', 'sfx'].includes(shape.role) || typeof shape.loop !== 'boolean' ||
      typeof shape.volume !== 'number' || !(shape.volume >= 0 && shape.volume <= 1)) invalid();
  } else if (shape.word !== null || shape.startMs !== null || shape.endMs !== null ||
    typeof shape.isTargetVocabulary !== 'boolean' || ('textOnly' in shape && shape.textOnly !== true)) invalid();
  return keys.filter((key) => shape[key] === null);
}

/** Build only. Call after schema validation, before computing integrity hashes. */
export function packBook(source: BookManifest): PackedBook {
  if (Object.keys(source).some((key) => key.startsWith('$lfRows'))) invalid();
  const templates: Template[] = [];
  const ids = new Map<string, number>();
  function row(record: WordTimestamp | AudioTrackSpec): Row {
    const values: (number | string)[] = [];
    const shape = Object.fromEntries(Object.entries(record).map(([key, value]) => {
      if (key === 'src') return [key, ''];
      if (typeof value === 'boolean' || key === 'role' || key === 'volume') return [key, value];
      if (typeof value !== 'string' && !Number.isFinite(value)) invalid();
      values.push(value);
      return [key, null];
    }));
    const signature = JSON.stringify(shape);
    let id = ids.get(signature);
    if (id === undefined) {
      slots(shape);
      id = templates.length;
      ids.set(signature, id);
      templates.push(shape);
    }
    return [id, ...values];
  }
  const spreads = source.spreads.map((page) => ({
    ...page,
    sentences: page.sentences.map((line) => ({ ...line, words: line.words.map(row) })),
    // The service worker must see the same paths in both editions during an
    // upgrade, including shared word banks. Only the other fields become rows.
    audioTracks: page.audioTracks.map((track) => ({ src: track.src, v: row(track) })),
  }));
  return { ...source, spreads, $lfRows1: templates };
}

/** One wire representation for HTTP, integrity checks, and inert HTML scripts. */
export function releaseJSON(source: unknown, book: boolean): string {
  return JSON.stringify(book ? packBook(source as BookManifest) : source).replaceAll('<', '\\u003c') + '\n';
}

/** Accept canonical development files and older editions as well as packed releases.
 * The schema is checked at build time. Here we validate the transport format. */
export function unpackBook(input: unknown): BookManifest {
  const plain = input as BookManifest;
  if (!plain || plain.schemaVersion !== '1.0.0' || !Array.isArray(plain.spreads) || !plain.spreads.length) invalid();
  if (!Object.hasOwn(plain, '$lfRows1')) {
    if (Object.keys(plain).some((key) => key.startsWith('$lfRows')) ||
      Array.isArray(plain.spreads[0]?.sentences?.[0]?.words?.[0])) invalid();
    return plain;
  }
  const { $lfRows1: templates, ...book } = input as PackedBook;
  if (!Array.isArray(templates) || !templates.length) invalid();
  const columns = templates.map(slots);
  function expand(row: Row): WordTimestamp;
  function expand(row: Row, src: string): AudioTrackSpec;
  function expand(row: Row, src?: string): WordTimestamp | AudioTrackSpec {
    if (!Array.isArray(row) || !Number.isInteger(row[0])) invalid();
    const shape = templates[row[0]];
    const keys = columns[row[0]];
    if (!shape || !keys || row.length !== keys.length + 1 || Object.hasOwn(shape, 'src') !== (src !== undefined)) invalid();
    const record = { ...shape };
    for (const [i, key] of keys.entries()) {
      const value = row[i + 1];
      if (key.endsWith('Ms')) {
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < (key === 'startMs' ? 0 : 1)) invalid();
      } else if (typeof value !== 'string' || (!value && key !== 'phonetic')) invalid();
      record[key] = value;
    }
    if (src !== undefined) {
      if (typeof src !== 'string' || !src) invalid();
      record.src = src;
    }
    return record as WordTimestamp | AudioTrackSpec;
  }
  return {
    ...book,
    spreads: book.spreads.map((page) => ({
      ...page,
      sentences: page.sentences.map((line) => ({ ...line, words: line.words.map((word) => expand(word)) })),
      audioTracks: page.audioTracks.map((track) => expand(track.v, track.src || invalid())),
    })),
  };
}
