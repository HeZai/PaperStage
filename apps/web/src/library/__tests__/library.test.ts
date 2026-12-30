import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseBookManifest, READING_LEVELS, TOPICS } from '@paperstage/schema';
import index from '../../../public/books/index.json';
import sample from '../../../public/books/bear-borrows-the-moon/book.json';
import { fetchBookshelfCatalog } from '../../data/bookLoader.ts';
import {
  ageRange, defaultFilters, emptyProfile, filtersFromHash, findBooks, isVolume, loadProfile,
  shelfHash, type Filters, type Profile, type Volume,
} from '../library.ts';
import { playbackFor, remainingClips } from '../narration.ts';
import { wordChoices } from '../ReadingActivities.tsx';
import { evaluateInteractiveTaskInteraction } from '../../engine/readingModes/index.ts';

const book = parseBookManifest(sample);
const catalog = (await fetchBookshelfCatalog(async () => Response.json(index))).filter(isVolume);
const search = (filters: Partial<Filters>) => findBooks(catalog, 'library', { ...defaultFilters, ...filters }, emptyProfile);
const ids = (rows: Volume[]) => rows.map((s) => s.slug);

describe('library discovery', () => {
  it('keeps exactly the 50 picture books separate from the original stage', () => {
    expect(catalog).toHaveLength(50);
    expect(ids(search({}))).not.toContain('pips-honey-picnic');
    expect(ids(search({}))[0]).toBe('bear-borrows-the-moon');
  });

  it('finds each book in its level and topic independently and combined', () => {
    for (const b of catalog) {
      const { topic, level } = b.summary;
      for (const filters of [{ topic }, { level }, { topic, level, query: b.title }, { query: b.title.toUpperCase() }]) {
        expect(ids(search(filters))).toContain(b.slug);
      }
    }
    expect(READING_LEVELS.map((_, index) => search({ level: index + 1 }).length)).toEqual([10, 10, 10, 10, 10]);
    expect(TOPICS.map((topic) => search({ topic }).length).reduce((sum, n) => sum + n, 0)).toEqual(50);
    expect(ageRange(1)).toBe('Ages 2–3');
    expect(ageRange(5)).toBe('Ages 10–12');
  });

  it('normalizes punctuation, whitespace, full-width English and combined vocabulary terms', () => {
    expect(ids(search({ query: '　 ＢＯＷＬ  Bear ' }))).toContain(book.id);
    expect(ids(search({ query: 'leafboat' }))).toContain('leaf-boat-ahoy');
    expect(ids(search({ query: 'MOON dark' }))).toContain(book.id);
    expect(search({ query: 'never-ever-was-written' })).toHaveLength(0);
    expect(search({ query: '  ' })).toHaveLength(50);
    expect(search({ query: 'Beginning readers' })).toHaveLength(10);
  });

  it('does not mutate the source order while sorting and filtering', () => {
    const before = ids(catalog);
    expect(search({ sort: 'youngest' })[0]!.summary.level).toBe(1);
    expect(search({ sort: 'oldest' })[0]!.summary.level).toBe(5);
    expect(search({ sort: 'shortest' })[29]!.spreadCount).toBe(6);
    expect(search({ sort: 'shortest' })[30]!.spreadCount).toBe(9);
    const titles = search({ sort: 'title' });
    const spellings = titles.map((b) => b.title);
    expect(spellings).toEqual([...spellings].sort((a,b) => a.localeCompare(b, 'en')));
    expect(ids(titles).indexOf('the-longest-picture')).toBeGreaterThan(ids(titles).indexOf('the-last-ferry'));
    expect(ids(catalog)).toEqual(before);
  });

  it('finds ages, grades, reading groups and age labels', () => {
    for (const [i, { min, max, label }] of READING_LEVELS.entries()) {
      const books = ids(search({ level: i + 1 }));
      for (const query of [ageRange(i + 1), min + ' - ' + max, String(min), 'Age ' + max, label])
        expect(ids(search({ query })), query).toEqual(books);
      if (i >= 2) for (const grade of [i * 2 - 3, i * 2 - 2])
        expect(ids(search({ query: 'Grade ' + grade }))).toEqual(books);
    }
  });

  it('finds every level intersecting a range without expanding large numbers', () => {
    const cases: [string, number[]][] = [
      ['10-11', [5]], ['Ages 11–12', [5]], ['2 to 3', [1]], ['3 - 4', [1, 2]], ['５～８', [2, 3, 4]],
      ['Grades 1-2', [3]], ['Grades 2–4', [3, 4]], ['grade 5', [5]], ['6-4', []], ['13-18', []], ['12–999999', [5]],
    ];
    for (const [query, levels] of cases) {
      const expected = search({}).filter((b) => levels.includes(b.summary.level));
      expect(ids(search({ query })), query).toEqual(ids(expected));
    }
  });

  it('combines English titles, words, topics and grades', () => {
    for (const query of ['ages 2-3 friendship MOON dark', 'B E A R bowl wobbles', 'BearBorrowstheMoon'])
      expect(ids(search({ query }))).toEqual([book.id]);
    expect(ids(search({ query: '2 bear', topic: 'Nature' }))).toEqual([]);
    expect(ids(search({ query: 'grade 3 dark moon' }))).not.toContain(book.id);
    expect(ids(search({ query: 'bowl' }))).toContain(book.id);
  });

  it('round-trips filter links and falls back on invalid parameters', () => {
    const selected: Filters = { topic: 'Arts', level: 4, query: 'sun + sky#?', sort: 'oldest' };
    expect(filtersFromHash(shelfHash('favorites', selected))).toEqual(selected);
    expect(filtersFromHash('#history?topic=x&level=9&sort=toString')).toEqual(defaultFilters);
    expect(shelfHash('library', defaultFilters)).toBe('#library');
  });

  it('shows only saved books, with most recent first', () => {
    const [a, b, c] = catalog.map((v) => v.slug) as [string, string, string];
    const profile: Profile = { ...emptyProfile, favorites: [c, b], history: {
      [a]: { at: 1500, page: 2, finished: false },
      [b]: { at: 2750, page: 5, finished: true },
    } };
    expect(ids(findBooks(catalog, 'history', defaultFilters, profile))).toEqual([b, a]);
    expect(ids(findBooks(catalog, 'favorites', defaultFilters, profile))).toEqual([c, b]);
  });

  afterEach(() => vi.unstubAllGlobals());
  it('keeps filters on browsers without URLSearchParams.size', () => {
    class LegacySearchParams extends URLSearchParams {}
    Object.defineProperty(LegacySearchParams.prototype, 'size', { value: undefined });
    vi.stubGlobal('URLSearchParams', LegacySearchParams);
    const filters: Filters = { query: '2 Bear', level: 1, topic: 'Friendship', sort: 'title' };
    expect(filtersFromHash(shelfHash('history', filters))).toEqual(filters);
    expect(shelfHash('library', defaultFilters)).toBe('#library');
  });

  it('keeps only distinct, valid picture discoveries and reads previous profiles', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({
      discoveries: { [book.id]: [2, 0, 2, 2.5, -1, true, '4', 9], bad: 2, other: [] },
    }) });
    expect(loadProfile().discoveries).toEqual({ [book.id]: [2, 0] });
    vi.stubGlobal('localStorage', { getItem: () => '{}' });
    expect(loadProfile().discoveries).toEqual({});
  });
  it('keeps working without local storage and ignores corrupted progress', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw Error('storage denied') } });
    expect(loadProfile()).toEqual(emptyProfile);
    vi.stubGlobal('localStorage', { getItem: () => '{bad json' });
    expect(loadProfile()).toEqual(emptyProfile);
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({
      layout: 'anything', language: 'fr', favorites: [false, book.id], pinyin: 'false',
      history: { [book.id]: { page: -1, at: 1 } },
    }) });
    expect(loadProfile()).toEqual({ ...emptyProfile, favorites: [book.id] });
  });
});

describe('reading controls', () => {
  const page = book.spreads[0]!;
  const plan = playbackFor(page);
  const [en] = plan.clips;
  it('resumes in the middle of a clip without replaying a word or losing the next cue', () => {
    const parts = remainingClips(plan, 200);
    expect(parts).toHaveLength(1);
    expect(parts[0]!.start).toBe((en!.track.startMs! + 200) / 1000);
    expect(parts[0]!.duration).toBe((en!.track.durationMs - 200) / 1000);
    expect(parts[0]!.when).toBe(0);
    expect(remainingClips(plan, plan.lengthMs - 500)).toEqual([]);
  });

  it('schedules the English recording and individual words on separate clocks', () => {
    const speech = playbackFor(page);
    expect(speech.clips).toHaveLength(1);
    expect(speech.clips[0]!.atMs).toBe(0);
    expect(speech.clips[0]!.track.id).toBe('en1');
    expect(speech.auto).toBe(true);
    const silent = playbackFor({ ...page, autoPlayTimeline: { ...page.autoPlayTimeline, cues: [] } });
    expect(silent.clips).toHaveLength(0);
    expect(silent.auto).toBe(true);
    expect(silent.lengthMs).toBe(page.autoPlayTimeline.totalDurationMs);
    const word = playbackFor(page, 'word-bunny');
    expect(word.auto).toBe(false);
    expect(word.lengthMs).toBe(word.clips[0]!.track.durationMs);
    expect(() => playbackFor(page, 'word-missing')).toThrow();
  });

  it('keeps each text-only hint unique among three words from the same book', () => {
    let checked = 0;
    for (const entry of catalog) {
      const path = join(import.meta.dirname, '../../../public', entry.manifestPath!);
      const story = parseBookManifest(JSON.parse(readFileSync(path, 'utf8')));
      for (const spread of story.spreads) {
        const target = spread.hotspots[0]!;
        if (target.audioTrackId) continue;
        const choices = wordChoices(story, spread.index);
        expect(choices).toHaveLength(3);
        expect(new Set(choices.map(({ word }) => word.spokenWord)).size).toBe(3);
        for (const { page, word } of choices) expect(word).toBe(story.spreads[page]!.hotspots[0]);
        const initial = target.spokenWord[0]!.toLowerCase();
        const matching = choices.filter(({ word }) => word.spokenWord.toLowerCase().startsWith(initial));
        expect(matching, story.title + ' ' + target.spokenWord).toEqual([{ page: spread.index, word: target }]);
        checked++;
      }
    }
    expect(checked).toBe(13);
  });

  it('has exactly one correct option per page and provides hints for other selections', () => {
    for (const page of book.spreads) {
      const choices = wordChoices(book, page.index);
      expect(new Set(choices.map((entry) => entry.word.spokenWord)).size).toBe(3);
      const outcomes = choices.map(({ word }) => evaluateInteractiveTaskInteraction(
        page.interactiveTask, { kind: 'tap-hotspot', hotspotId: word.id }, page,
      ).outcome);
      expect(outcomes.sort()).toEqual(['hint', 'hint', 'success']);
    }
  });
});
