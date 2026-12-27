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
      for (const filters of [{ topic }, { level }, { topic, level, query: b.title }, { query: b.subtitle }]) {
        expect(ids(search(filters))).toContain(b.slug);
      }
    }
    expect(READING_LEVELS.map((_, index) => search({ level: index + 1 }).length)).toEqual([10, 10, 10, 10, 10]);
    expect(TOPICS.map((topic) => search({ topic }).length).reduce((sum, n) => sum + n, 0)).toEqual(50);
    expect(ageRange(1)).toBe('2–3 岁');
    expect(ageRange(5)).toBe('10–12 岁');
  });

  it('normalizes punctuation, whitespace, full-width English and combined vocabulary terms', () => {
    expect(ids(search({ query: '　 ＢＯＷＬ  小熊 ' }))).toContain(book.id);
    expect(ids(search({ query: '叶子小船出发' }))).toContain('leaf-boat-ahoy');
    expect(ids(search({ query: 'MOON dark' }))).toContain(book.id);
    expect(search({ query: '这本书还没写出来' })).toHaveLength(0);
    expect(search({ query: '  ' })).toHaveLength(50);
    expect(search({ query: '一二年级' })).toHaveLength(10);
  });

  it('does not mutate the source order while sorting and filtering', () => {
    const before = ids(catalog);
    expect(search({ sort: 'youngest' })[0]!.summary.level).toBe(1);
    expect(search({ sort: 'oldest' })[0]!.summary.level).toBe(5);
    expect(search({ sort: 'shortest' })[29]!.spreadCount).toBe(6);
    expect(search({ sort: 'shortest' })[30]!.spreadCount).toBe(9);
    const titles = search({ sort: 'title' });
    const spellings = titles.map((b) => b.summary.titlePinyin);
    expect(spellings).toEqual([...spellings].sort());
    expect(ids(titles).indexOf('the-longest-picture')).toBeLessThan(ids(titles).indexOf('the-last-ferry'));
    expect(ids(catalog)).toEqual(before);
  });

  it('matches individual ages, grades and both accented and joined title pinyin', () => {
    for (const [index, { min, max }] of READING_LEVELS.entries()) {
      const books = ids(search({ level: index + 1 }));
      for (let age = min; age <= max; age++) {
        expect(ids(search({ query: age + '岁' }))).toEqual(books);
      }
    }
    for (const [i, grade] of [...'一二三四五六'].entries()) {
      const books = ids(search({ level: Math.floor(i / 2) + 3 }));
      expect(ids(search({ query: grade + '年级' }))).toEqual(books);
      expect(ids(search({ query: '小学' + (i + 1) + '年级' }))).toEqual(books);
    }
    expect(ids(search({ query: '三岁 xiǎo xióng' }))).toContain(book.id);
    expect(ids(search({ query: 'xiaoxiongjieyueliang' }))).toEqual([book.id]);
    expect(search({ query: 'chángwéijīn' })[0]?.title).toBe('外婆的长围巾');
    expect(search({ query: 'fānqiédelǚxíng' })[0]?.title).toBe('番茄的旅行');
  });

  it('accepts copied age labels, everyday age expressions and grade groups', () => {
    for (const [i, { min, max, label }] of READING_LEVELS.entries()) {
      const books = ids(search({ level: i + 1 }));
      const queries = [ageRange(i + 1), min + ' - ' + max + ' 岁', min + '岁到' + max + '岁',
        String(min), max + ' 岁', min + ' 岁 ' + max + '岁'];
      if (i >= 2) queries.push('小学' + label, '小学' + '低中高'[i - 2] + '年级');
      for (const query of queries) expect(ids(search({ query })), query).toEqual(books);
    }
    for (const query of ['两岁', '２　岁', '2岁', '两 岁', '2–3 岁', '2 岁 3岁']) {
      expect(ids(search({ query })), query).toEqual(ids(search({ level: 1 })));
    }
    expect(ids(search({ query: '学龄前' }))).toEqual(ids(search({ level: 2 })));
    expect(ids(search({ query: '小学一、二年级' }))).toEqual(ids(search({ level: 3 })));
    expect(ids(search({ query: '1 年级' }))).toEqual(ids(search({ query: '一年级' })));
    expect(search({ query: '小学生' })).toHaveLength(30);
    expect(search({ query: '23岁' })).toHaveLength(0);
    expect(search({ query: '2 岁 4岁' })).toHaveLength(0);
  });

  it('finds every reading level intersecting an age or grade range', () => {
    const cases: [string, number[]][] = [
      ['10-11岁', [5]], ['11–12 岁', [5]], ['两岁到三岁', [1]],
      ['3 岁 - 4 岁', [1, 2]], ['５～８岁', [2, 3, 4]], ['九至十一岁', [4, 5]],
      ['1-2年级', [3]], ['3-4年级', [4]], ['5-6年级', [5]], ['小学一至二年级', [3]],
      ['小学 2 至 3 年级', [3, 4]], ['小学二年级到小学五年级', [3, 4, 5]],
      ['三年级 — 五年级', [4, 5]], ['6-4岁', []], ['3岁至5年级', []], ['13-18岁', []],
    ];
    for (const [query, levels] of cases) {
      const expected = search({}).filter((b) => levels.includes(b.summary.level));
      expect(ids(search({ query })), query).toEqual(ids(expected));
    }
  });

  it('keeps separate filters conjunctive even when one term is a range', () => {
    expect(ids(search({ query: '3 - 7 岁 XXJ 友情 bowl' }))).toEqual([book.id]);
    expect(ids(search({ query: '小学1-4年级 8岁' }))).toEqual(ids(search({ level: 4 })));
    expect(ids(search({ query: '6至10岁', topic: '自然科学', level: 3 })))
      .toEqual(ids(search({ topic: '自然科学', level: 3 })));
    expect(search({ query: '1-2年级 3-4年级' })).toHaveLength(0);
    expect(search({ query: '2 岁 4 岁' })).toHaveLength(0);
  });

  it('finds titles by pinyin initials, including fragments and mixed search terms', () => {
    for (const b of catalog) {
      const initials = b.summary.titlePinyin.split(' ').map((s) => s[0]).join('');
      expect(ids(search({ query: initials })), b.title).toContain(b.slug);
    }
    expect(ids(search({ query: 'XXJYL' }))).toEqual([book.id]);
    expect(ids(search({ query: '２–３ 岁 XXJ 友情 bowl' }))).toEqual([book.id]);
    expect(ids(search({ query: 'cwj' }))).toEqual(['grandmas-long-scarf']);
    expect(ids(search({ query: '2 岁 XXJ', topic: '自然科学' }))).toEqual([]);
    expect(ids(search({ query: 'BBTM' }))).toEqual([]); // English title initials are not Chinese pinyin.
    expect(ids(search({ query: 'bowl' }))).toEqual([book.id, 'clay-duck']);
  });

  it('treats ü, u: and v as equivalent in pinyin', () => {
    for (const query of ['lüxing', 'lǚxíng', 'LU:XING', 'lvxing', 'fanqiedelu:xing']) {
      expect(ids(search({ query })), query).toEqual(['last-tomato']);
    }
    for (const query of ['nǚhái', 'nühai', 'nu:hai', 'NVHAI']) {
      expect(ids(search({ query })), query).toEqual(['star-mender']);
    }
  });

  it('round-trips filter links and falls back on invalid parameters', () => {
    const selected: Filters = { topic: '人文艺术', level: 4, query: '灯 + 书#?', sort: 'oldest' };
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
    const filters: Filters = { query: '2 岁 XXJ', level: 1, topic: '友情与爱', sort: 'title' };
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
  const plan = playbackFor(page, 'both');
  const [en] = plan.clips;
  it('resumes in the middle of a clip without replaying a word or losing the next cue', () => {
    const parts = remainingClips(plan, 200);
    expect(parts).toHaveLength(1);
    expect(parts[0]!.start).toBe((en!.track.startMs! + 200) / 1000);
    expect(parts[0]!.duration).toBe((en!.track.durationMs - 200) / 1000);
    expect(parts[0]!.when).toBe(0);
    expect(remainingClips(plan, plan.lengthMs - 500)).toEqual([]);
  });

  it('plays English in bilingual and English modes and quietly times Chinese pages', () => {
    for (const lang of ['en', 'both'] as const) {
      const speech = playbackFor(page, lang);
      expect(speech.clips).toHaveLength(1);
      expect(speech.clips[0]!.atMs).toBe(0);
      expect(speech.clips[0]!.track.id).toBe('en1');
      expect(speech.auto).toBe(true);
    }
    const silent = playbackFor(page, 'zh');
    expect(silent.clips).toHaveLength(0);
    expect(silent.auto).toBe(true);
    expect(silent.lengthMs).toBeGreaterThanOrEqual(5500);
    const word = playbackFor(page, 'en', 'word-bunny');
    expect(word.auto).toBe(false);
    expect(word.lengthMs).toBe(word.clips[0]!.track.durationMs);
    expect(() => playbackFor(page, 'both', 'word-missing')).toThrow();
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
