import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBookManifest, READING_LEVELS, TOPICS, wordKey, type BookManifest } from '@paperstage/schema';
import { describe, it, expect } from 'vitest';
import {
  assembleEdition, booksPath, catalogEntry, editions, readVoiceIndex,
  validateSharedWords, validateVoiceIndex, type VoiceIndex,
} from '../library.ts';

const volumes = editions();
const index = JSON.parse(readFileSync(join(booksPath, 'index.json'), 'utf8')) as {
  books: ReturnType<typeof catalogEntry>[];
};
const published = (id: string): BookManifest =>
  JSON.parse(readFileSync(join(booksPath, id, 'book.json'), 'utf8'));
const narrated = volumes.find(({ story }) => {
  const first = published(story.slug).spreads[0]!;
  return first.sentences[0]!.audioTrackId && first.hotspots[0]!.audioTrackId;
})!;

// Giving two words independent files at offset zero exercises the same case even
// while the fixture library still uses single-file audio.
function withWordBanks() {
  const voice = readVoiceIndex(narrated);
  let cursor = 0;
  const ids = Object.keys(voice.clips).filter((id) => id.startsWith('word-'));
  const first = ids[0]!;
  const second = ids[1]!;
  const fileHash = (path: string) => createHash('sha256').update(path).digest('hex');
  voice.banks = {};
  for (const [id, [, duration]] of Object.entries(voice.clips)) {
    const bank = id === first ? '01' : id === second ? '02' : undefined;
    if (bank) {
      voice.clips[id] = [0, duration, bank];
      voice.banks[bank] = { durationMs: duration, audioHash: fileHash('words/' + bank + '.mp3') };
    } else {
      voice.clips[id] = [cursor, duration];
      cursor += duration;
    }
  }
  voice.audioHash = fileHash(narrated.story.slug + '/voice.mp3');
  voice.durationMs = cursor;
  return { voice, first, second };
}

describe('Little Fox Library', () => {
  it('contains all 50 titles, 360 spreads, five levels and every advertised topic', () => {
    const catalog = index.books.filter((entry) => entry.summary);
    expect(catalog).toHaveLength(50);
    const slugs = new Set(index.books.map((b) => b.slug));
    expect(slugs.size).toBe(index.books.length);
    expect(new Set(catalog.map((b) => b.summary.topic))).toEqual(new Set(TOPICS));
    expect(catalog.reduce((sum, b) => sum + b.spreadCount, 0)).toBe(360);
    for (const [i, level] of READING_LEVELS.entries()) {
      const books = catalog.filter((b) => b.summary.level === i + 1);
      expect(books).toHaveLength(10);
      expect(books.every((b) => b.targetAge.min === level.min && b.targetAge.max === level.max)).toBe(true);
    }
  });

  it('has 410 distinct full-color WebP assets', () => {
    const seen = new Map<string, string>();
    for (const { story } of volumes) {
      for (const name of ['cover', ...story.pages.map((_, i) => 'page-' + (i + 1))]) {
        const file = join(story.slug, name + '.webp');
        const bytes = readFileSync(join(booksPath, file));
        expect(bytes.toString('ascii', 0, 4), file).toBe('RIFF');
        expect(bytes.toString('ascii', 8, 12), file).toBe('WEBP');
        expect(bytes.readUInt32LE(4), file).toBe(bytes.length - 8);
        const hash = createHash('sha256').update(bytes).digest('hex');
        expect(seen.get(hash), file).toBeUndefined();
        seen.set(hash, file);
      }
    }
    expect(seen.size).toBe(410);
  });

  it('only invalidates narration when the English text changes', () => {
    const volume = structuredClone(volumes[0]!);
    const first = volume.story.pages[0]!;
    first[2] += '.';
    const lines = volume.story.pages.map((page) => page[0]);
    expect(readVoiceIndex(volume).textHash).toBe(createHash('sha256').update(JSON.stringify(lines)).digest('hex'));
    first[0] += ' A new sentence.';
    expect(() => readVoiceIndex(volume)).toThrow(/recordings are out of date/);
  });

  it('preserves the complete library and checks shared pronunciations across books', () => {
    const voices = volumes.map(readVoiceIndex);
    validateSharedWords(voices);
    expect(voices.reduce((n, v) => n + Object.keys(v.clips).length, 0)).toBe(4432);
    expect(voices.reduce((n, v) => n + Object.keys(v.wordStarts).length, 0)).toBe(354);
    const words = voices.flatMap((voice) => Object.entries(voice.clips).filter(([id]) => id.startsWith('word-')));
    expect(words).toHaveLength(4078);
    expect(new Set(words.map(([id]) => id)).size).toBe(1640);
    const shared = words.filter(([, clip]) => clip[2]);
    if (shared.length) expect(new Set(shared.map(([id]) => id)).size).toBe(635);
    const pages = volumes.flatMap(({ story }) => published(story.slug).spreads);
    const tokens = pages.flatMap((page) => page.sentences[0]!.words);
    expect(tokens.filter((t) => t.audioTrackId)).toHaveLength(6562);
    expect(tokens.filter((t) => t.textOnly)).toHaveLength(275);
    expect(pages.filter((s) => !s.hotspots[0]!.audioTrackId)).toHaveLength(13);
  });

  it.each(volumes)('$story.title · $story.slug', (volume) => {
    const { story } = volume;
    const row = index.books.find((item) => item.slug === story.slug);
    expect(row).toEqual(catalogEntry(volume));
    const voice = readVoiceIndex(volume);
    const manifest = published(story.slug);
    const book = parseBookManifest(manifest);
    // Rebuild from the manuscript, scene directions and timed narration, including the two pipeline QA gates.
    expect(manifest).toEqual(assembleEdition(volume, voice));
    expect(book.id).toBe(story.slug);
    expect(book.cover.coverArt!.src).toBe(row!.coverSrc);
    expect(book.spreads).toHaveLength(story.pages.length);
    expect(book.guide!.quiz).toEqual(story.quiz);
    expect(JSON.stringify(manifest)).not.toMatch(/[\p{Script=Han}\p{Script=Bopomofo}āǎēěīǐōǒūǔǖǘǚǜ]|pinyin|translation/iu);
    expect(book.locale).toBe('en-US');
    expect(book.cover.coverArt!.src).toBe('/books/' + story.slug + '/page-' + story.cover + '.webp');
    expect(book.guide!.discoveries).toEqual(volume.discoveries);
    expect(book.guide!.discoveries).toHaveLength(story.pages.length);
    expect(new Set(book.spreads.map((s) => s.mechanisms[0]!.type)).size).toBe(6);
    const all = new Set<string>();
    const pageIds = story.pages.map((_, i) => 'en' + (i + 1));
    expect(new Set(Object.keys(voice.wordStarts))).toEqual(new Set(pageIds.filter((id) => !voice.readAlongMs?.[id])));
    for (const [i, page] of book.spreads.entries()) {
      const [en, term, gloss, description] = story.pages[i]!;
      expect(page.sceneLayers[0]!.asset).toMatchObject({
        src: '/books/' + story.slug + '/page-' + (i + 1) + '.webp', alt: description,
      });
      const line = page.sentences[0]!;
      expect(line).not.toHaveProperty('translationAudioTrackId');
      const pageId = pageIds[i]!;
      const readAlong = voice.readAlongMs?.[pageId];
      const { cues, totalDurationMs } = page.autoPlayTimeline;
      if (readAlong === undefined) {
        const narration = page.audioTracks[0]!;
        expect(narration).toMatchObject({ id: pageId, role: 'narration' });
        expect(line.audioTrackId).toBe(pageId);
        const rest = totalDurationMs - narration.durationMs;
        expect(rest).toBeGreaterThanOrEqual(1100);
        expect(rest).toBeLessThanOrEqual(1500);
        expect(cues).toMatchObject([
          { action: 'play-audio', atMs: 0, audioTrackId: narration.id },
          { action: 'highlight-sentence', atMs: 0, sentenceId: line.id },
          { action: 'pause', atMs: narration.durationMs, durationMs: rest },
        ]);
        expect(line.words.map((w) => w.startMs)).toEqual(voice.wordStarts[pageId]);
      } else {
        expect(line.audioTrackId).toBeUndefined();
        expect(totalDurationMs).toBe(readAlong);
        expect(cues).toMatchObject([{ action: 'pause', atMs: 0, durationMs: readAlong }]);
        expect(line.words.map((w) => w.startMs)).toEqual(line.words.map((_, j) =>
          Math.floor(j * readAlong / line.words.length)));
      }
      expect(page.audioTracks.slice(readAlong === undefined ? 1 : 0).every((track) =>
        track.role === 'word-pronunciation' && /^word-.+/.test(track.id))).toBe(true);
      expect(line.words.map((w) => w.word).join(' ')).toBe(en);
      expect(page.hotspots[0]).toMatchObject({ spokenWord: term, label: gloss });
      expect(page.interactiveTask!.targetIds).toEqual([page.hotspots[0]!.id]);
      for (const w of line.words) {
        const key = wordKey(w.word);
        const id = voice.pronunciations?.[pageId]?.[key] ?? 'word-' + key;
        const silent = voice.silentWords?.includes(id);
        expect(w.audioTrackId).toBe(silent ? undefined : id);
        expect(w.textOnly).toBe(silent ? true : undefined);
        if (w.isTargetVocabulary) expect(page.hotspots[0]!.audioTrackId).toBe(w.audioTrackId);
        expect(w.isTargetVocabulary).toBe(wordKey(w.word) === wordKey(term));
      }
      for (const t of page.audioTracks) {
        const [from, duration, bank] = voice.clips[t.id]!;
        expect(t.src).toBe(bank ? '/books/words/' + bank + '.mp3' : '/books/' + book.id + '/voice.mp3');
        expect([t.startMs, t.durationMs]).toEqual([from, duration]);
        expect(from + duration).toBeLessThanOrEqual(bank ? voice.banks![bank]!.durationMs : voice.durationMs);
        if (bank) expect(t.role).toBe('word-pronunciation');
        all.add(t.id);
      }
    }
    expect(all).toEqual(new Set(Object.keys(voice.clips)));
    expect(new Set(Object.values(voice.clips).flatMap(([, , bank]) => bank ?? [])))
      .toEqual(new Set(Object.keys(voice.banks ?? {})));
  });

  it('verifies every source hash and gives each MP3 its own timeline', () => {
    const { voice, first, second } = withWordBanks();
    const slug = narrated.story.slug;
    const local = slug + '/voice.mp3';
    const paths = [local, 'words/01.mp3', 'words/02.mp3'];
    const loaded: string[] = [];
    validateVoiceIndex(slug, voice, (path) => {
      loaded.push(path);
      return Buffer.from(path);
    });
    expect(loaded).toEqual(paths);
    for (const changed of paths) {
      expect(() => validateVoiceIndex(slug, voice, (path) =>
        Buffer.from(path === changed ? 'different' : path))).toThrow(/audio file and clip index differ/);
    }
    const book = assembleEdition(narrated, voice);
    const tracks = book.spreads.flatMap((page) => page.audioTracks);
    for (const [i, path] of paths.entries()) {
      const id = [Object.keys(voice.clips).find((key) => !voice.clips[key]![2]), first, second][i]!;
      expect(tracks.find((t) => t.id === id)).toMatchObject({ src: '/books/' + path, startMs: 0 });
    }
    for (const track of tracks) {
      if (track.id === second) track.src = '/books/words/01.mp3';
    }
    expect(() => parseBookManifest(book)).toThrow(/Audio clips overlap/);
  });

  it.each<[string, (voice: VoiceIndex, a: string, b: string) => void, RegExp]>([
    ['narration in a bank', (v) => { v.clips.en1![2] = '01' }, /invalid word bank reference/],
    ['unsafe bank names', (v) => { v.banks!['../other'] = v.banks!['01']! }, /invalid word bank/],
    ['unlisted banks', (v, a) => { v.clips[a]![2] = '03' }, /invalid word bank reference/],
    ['non-string bank IDs', (v, a) => { Object.assign(v.clips[a]!, { 2: 1 }) }, /invalid word bank reference/],
    ['unused banks', (v) => { v.banks!['03'] = v.banks!['01']! }, /unused word bank/],
    ['invalid tuples', (v, a) => { v.clips[a]!.push(0) }, /invalid audio clip/],
    ['invalid bank hashes', (v) => { v.banks!['01']!.audioHash = 'xyz' }, /invalid audio metadata/],
    ['fractional bank durations', (v) => { v.banks!['01']!.durationMs += 0.1 }, /invalid audio metadata/],
    ['bank overruns', (v, a) => { v.clips[a]![0]++ }, /out-of-bounds/],
    ['negative offsets', (v, a) => { v.clips[a]![0] = -1 }, /out-of-bounds/],
    ['empty clips', (v, a) => { v.clips[a]![1] = 0 }, /out-of-bounds/],
    ['overlap in one bank', (v, _, b) => {
      v.clips[b] = [0, 1, '01'];
      delete v.banks!['02'];
    }, /overlapping audio/],
  ])('rejects %s in the voice index', (_, mutate, error) => {
    const { voice, first, second } = withWordBanks();
    mutate(voice, first, second);
    expect(() => assembleEdition(narrated, voice)).toThrow(error);
  });

  it('checks a shared bank even if no single book sees all of its clips', () => {
    const sample = (id: string, start: number, bank = '01'): VoiceIndex => ({
      textHash: '0'.repeat(64), audioHash: '1'.repeat(64), durationMs: 1000, wordStarts: {},
      banks: { [bank]: { durationMs: 1000, audioHash: 'a'.repeat(64) } },
      clips: { [id]: [start, 200, bank] },
    });
    const a = sample('word-a', 0);
    const b = sample('word-b', 200);
    expect(() => validateSharedWords([a, structuredClone(a), b, structuredClone(b)])).not.toThrow();
    const overlap = sample('word-b', 199);
    expect(() => validateSharedWords([a, a, overlap, overlap])).toThrow(/overlapping audio/);
    expect(() => validateSharedWords([a, b, b])).toThrow(/Unshared pronunciation/);
    const changed = sample('word-a', 0);
    changed.banks!['01']!.durationMs++;
    expect(() => validateSharedWords([a, changed])).toThrow(/Inconsistent word bank metadata/);
    const local: VoiceIndex = { ...a, banks: undefined, clips: { 'word-a': [0, 200] } };
    expect(() => validateSharedWords([local, local])).not.toThrow();
    const shorter = sample('word-a', 0);
    shorter.clips['word-a']![1]--;
    for (const other of [local, shorter, sample('word-a', 1), sample('word-a', 0, '02')]) {
      expect(() => validateSharedWords([a, other])).toThrow(/Inconsistent shared pronunciation/);
    }
  });

  it.each(['src', 'startMs', 'durationMs'] as const)('rejects mismatched %s on a repeated word', (field) => {
    const book = assembleEdition(narrated, withWordBanks().voice);
    const tracks = book.spreads.flatMap((page) => page.audioTracks);
    const copy = tracks.find((t, i) => tracks.findIndex((other) => t.id === other.id) < i)!;
    if (field === 'src') copy.src = '/books/words/99.mp3';
    else copy[field] = copy[field]! + 1;
    expect(() => parseBookManifest(book)).toThrow(/repeated clip/);
  });

  it('distinguishes a cello bow from taking a bow at the end of the concert', () => {
    const volume = volumes.find((v) => v.story.slug === 'missing-note')!;
    const voice = readVoiceIndex(volume);
    const book = published(volume.story.slug);
    const bow = (idx: number) => {
      const id = voice.pronunciations?.['en' + (idx + 1)]?.bow ?? 'word-bow';
      const word = book.spreads[idx]!.sentences[0]!.words.find((w) => wordKey(w.word) === 'bow')!;
      expect(word.audioTrackId).toBe(voice.silentWords?.includes(id) ? undefined : id);
      return id;
    };
    expect(bow(3)).toBe(bow(6));
    expect(bow(7)).not.toBe(bow(3));
  });

  it('only replaces narration with a reading timer when the page is explicitly declared', () => {
    const voice = readVoiceIndex(narrated);
    const assemble = () => assembleEdition(narrated, voice);
    const durationMs = 30_001;
    delete voice.clips.en1;
    expect(assemble).toThrow(/missing voice clip en1/);
    voice.readAlongMs = { ...voice.readAlongMs, en1: durationMs };
    expect(assemble).toThrow(/conflicting read-along/);
    delete voice.wordStarts.en1;
    const book = assemble();
    const page = book.spreads[0]!;
    const line = page.sentences[0]!;
    expect(line).not.toHaveProperty('audioTrackId');
    expect(page.audioTracks.every((t) => t.role === 'word-pronunciation')).toBe(true);
    expect(page.hotspots[0]!.audioTrackId).toMatch(/^word-/);
    expect(line.words.at(-1)!.endMs).toBe(durationMs);
    expect(page.autoPlayTimeline).toMatchObject({
      totalDurationMs: durationMs,
      cues: [{ action: 'pause', atMs: 0, durationMs }],
    });
    page.autoPlayTimeline.cues.push({ id: 'read', action: 'highlight-sentence', sentenceId: line.id, atMs: 0 });
    expect(() => parseBookManifest(book)).toThrow();
    voice.readAlongMs.en1 = 0;
    expect(assemble).toThrow(/invalid or conflicting read-along/);
  });

  it('keeps text-only words and their cards without masking missing recordings', () => {
    const voice = readVoiceIndex(narrated);
    const id = published(narrated.story.slug).spreads[0]!.hotspots[0]!.audioTrackId!;
    const assemble = () => assembleEdition(narrated, voice);
    const silent = voice.silentWords ?? [];
    voice.silentWords = [...silent, id];
    expect(assemble).toThrow(/conflicting silent word/);
    const bank = voice.clips[id]![2];
    delete voice.clips[id];
    if (bank && !Object.values(voice.clips).some((clip) => clip[2] === bank)) delete voice.banks![bank];
    const book = assemble();
    const page = book.spreads[0]!;
    const target = page.sentences[0]!.words.find((w) => w.isTargetVocabulary)!;
    expect(target.textOnly).toBe(true);
    expect(target).not.toHaveProperty('audioTrackId');
    expect(page.hotspots[0]).not.toHaveProperty('audioTrackId');
    expect(page.interactiveTask!.targetIds).toContain(page.hotspots[0]!.id);
    expect(page.interactiveTask!.hintText).not.toMatch(/listen/i);
    delete target.textOnly;
    expect(() => parseBookManifest(book)).toThrow();
    voice.silentWords = silent;
    expect(assemble).toThrow(/missing voice clip word-/);
  });

  it.each<[string, (book: BookManifest) => void]>([
    ['an absent illustration', (b) => { b.spreads[0]!.sceneLayers = [] }],
    ['an external illustration', (b) => { b.spreads[0]!.sceneLayers[0]!.asset!.src = 'https://example.org/a.webp' }],
    ['a cover from another title', (b) => { b.cover.coverArt!.src = '/books/other/cover.webp' }],
    ['a word from another title', (b) => { b.spreads[0]!.audioTracks[1]!.src = '/books/other/voice.mp3' }],
    ['a remote word', (b) => { b.spreads[0]!.audioTracks[1]!.src = 'https://example.org/audio.mp3' }],
    ['an invalid bank name', (b) => { b.spreads[0]!.audioTracks[1]!.src = '/books/words/001.mp3' }],
    ['narration in a word bank', (b) => { b.spreads[0]!.audioTracks[0]!.src = '/books/words/01.mp3' }],
    ['a missing picture activity', (b) => { b.guide!.discoveries.pop() }],
    ['a picture target off the page', (b) => { b.guide!.discoveries[0]!.cut[2] = 1001 }],
    ['a tangled contour', (b) => { b.guide!.discoveries[0]!.cut = [0,0,800,900,800,200,0,880,0,500,0,150,0,13] }],
    ['an unnamed second piece', (b) => { b.guide!.discoveries[0]!.partnerLabel = '  ' }],
    ['a missing second piece', (b) => { b.guide!.discoveries[0]!.layer = [] }],
    ['a broken coordinate pair', (b) => { b.guide!.discoveries[0]!.cut.pop() }],
    ['an inappropriate language', (b) => { b.guide!.quiz.question = '读后想一想' }],
    ['a missing word recording', (b) => { b.spreads[0]!.audioTracks.pop() }],
    ['a word running past its narration', (b) => { b.spreads[0]!.sentences[0]!.words.at(-1)!.endMs = 999999 }],
    ['overlapping tracks', (b) => {
      const tracks = b.spreads[0]!.audioTracks;
      tracks[1]!.src = tracks[0]!.src;
      tracks[1]!.startMs = tracks[0]!.startMs;
    }],
    ['an extra narration track', (b) => {
      const page = b.spreads[0]!;
      page.audioTracks.push({ ...page.audioTracks[0]!, id: 'zh1', startMs: 1_000_000 });
    }],
    ['an extra playback cue', (b) => {
      const { cues } = b.spreads[0]!.autoPlayTimeline;
      cues.push({ id: 'replay', action: 'play-audio', audioTrackId: 'en1', atMs: 0 });
    }],
    ['a delayed narration', (b) => { b.spreads[0]!.autoPlayTimeline.cues[0]!.atMs = 400 }],
    ['a delayed highlight', (b) => { b.spreads[0]!.autoPlayTimeline.cues[1]!.atMs = 400 }],
    ['a mismatched highlight', (b) => {
      b.spreads[0]!.autoPlayTimeline.cues[1] = {
        id: 'read', action: 'highlight-sentence', sentenceId: 'elsewhere', atMs: 0,
      };
    }],
    ['a pause before the end of the narration', (b) => { b.spreads[0]!.autoPlayTimeline.cues[2]!.atMs-- }],
    ['a timeline extending past the pause', (b) => { b.spreads[0]!.autoPlayTimeline.totalDurationMs++ }],
    ['a missing game', (b) => { b.spreads[0]!.interactiveTask = undefined }],
    ['a dangling game answer', (b) => { b.spreads[0]!.interactiveTask!.targetIds = ['missing'] }],
    ['a quiz without a valid answer', (b) => { b.guide!.quiz.answer = 3 }],
    ['unbounded automatic reading', (b) => { b.spreads.at(-1)!.autoPlayTimeline.autoAdvanceOnComplete = true }],
  ])('rejects %s', (_, mutate) => {
    const book = published(narrated.story.slug);
    mutate(book);
    expect(() => parseBookManifest(book)).toThrow();
  });

  it.each([1099, 1100, 1500, 1501])('checks the page-turn pause at %i ms', (pause) => {
    const book = published(narrated.story.slug);
    const timeline = book.spreads[0]!.autoPlayTimeline;
    const rest = timeline.cues.find((cue) => cue.action === 'pause')!;
    rest.durationMs = pause;
    timeline.totalDurationMs = rest.atMs + pause;
    const parse = () => parseBookManifest(book);
    if (pause < 1100 || pause > 1500) expect(parse).toThrow();
    else expect(parse).not.toThrow();
  });

  it('rejects sound offsets outside the book and unused clips', () => {
    const volume = narrated;
    const voice = readVoiceIndex(volume);
    voice.clips.en1![0] = voice.durationMs + 1;
    expect(() => assembleEdition(volume, voice)).toThrow(/out-of-bounds/);
    const copy = readVoiceIndex(volume);
    copy.clips.stray = [copy.durationMs, 45];
    copy.durationMs += 45;
    expect(() => assembleEdition(volume, copy)).toThrow(/unused/);
  });
});
