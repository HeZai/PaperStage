import type { BookSummary } from '@paperstage/schema';
import { READING_LEVELS, TOPICS, type Topic } from '@paperstage/schema/levels';
import type { BookshelfBookItem } from '../data/bookLoader.ts';

export type Volume = BookshelfBookItem & { summary: BookSummary; coverSrc: string };
export type Tab = 'library' | 'favorites' | 'history';
export type Sort = 'default' | 'youngest' | 'oldest' | 'shortest' | 'title';
export type Layout = 'grid' | 'list';
export type DisplayLanguage = 'both' | 'zh' | 'en';

export interface PageMark {
  page: number;
  finished: boolean;
  at: number;
}

export interface Profile {
  favorites: string[];
  discoveries: Record<string, number[]>;
  history: Record<string, PageMark>;
  layout: Layout;
  language: DisplayLanguage;
  pinyin: boolean;
  music: boolean;
  effects: boolean;
}

export const emptyProfile: Profile = {
  favorites: [], discoveries: {}, history: {}, layout: 'grid', language: 'both', pinyin: false, music: false, effects: true,
};
export const profileKey = 'paperstage.library.v1';

export function loadProfile(): Profile {
  try {
    const saved = JSON.parse(localStorage.getItem(profileKey) ?? '{}');
    const discoveries: Profile['discoveries'] = {};
    for (const [slug, pages] of Object.entries(saved.discoveries ?? {})) {
      if (!/^[a-z][a-z0-9-]*$/.test(slug) || !Array.isArray(pages)) continue;
      const unique = new Set(pages.filter((n) => Number.isInteger(n) && n >= 0 && n < 9));
      if (unique.size) discoveries[slug] = [...unique];
    }
    const history: Profile['history'] = {};
    for (const [slug, entry] of Object.entries(saved.history ?? {})) {
      const mark = entry as PageMark;
      if (mark && Number.isInteger(mark.page) && mark.page >= 0 && Number.isFinite(mark.at)) {
        history[slug] = { page: mark.page, at: mark.at, finished: mark.finished === true };
      }
    }
    return {
      favorites: Array.isArray(saved.favorites) ? saved.favorites.filter((s: unknown) => typeof s === 'string') : [],
      history, discoveries, layout: saved.layout === 'list' ? 'list' : 'grid',
      language: ['en', 'zh'].includes(saved.language) ? saved.language : 'both',
      pinyin: saved.pinyin === true,
      music: saved.music === true, effects: saved.effects !== false,
    };
  } catch {
    return emptyProfile;
  }
}

export function isVolume(book: BookshelfBookItem): book is Volume {
  return !!book.summary && !!book.coverSrc;
}

export interface Filters {
  level: number;
  query: string;
  topic?: Topic;
  sort: Sort;
}
export const defaultFilters: Filters = { level: 0, query: '', sort: 'default' };
export const sortLabels: Record<Sort, string> = {
  default: '推荐排序', youngest: '年龄从小到大', oldest: '年龄从大到小', shortest: '页数从少到多', title: '书名拼音顺序',
};

export function filtersFromHash(hash: string): Filters {
  const params = new URLSearchParams(hash.split('?')[1]);
  const level = Number(params.get('level'));
  const topic = params.get('topic') as Topic;
  const sort = params.get('sort') as Sort;
  return {
    level: READING_LEVELS[level - 1] ? level : 0,
    topic: TOPICS.includes(topic) ? topic : undefined, query: params.get('q') ?? '',
    sort: Object.prototype.hasOwnProperty.call(sortLabels, sort) ? sort : 'default',
  };
}

export function shelfHash(tab: Tab, filters: Filters): string {
  const params = new URLSearchParams();
  if (filters.topic) params.set('topic', filters.topic);
  if (filters.level) params.set('level', String(filters.level));
  if (filters.query) params.set('q', filters.query);
  if (filters.sort !== 'default') params.set('sort', filters.sort);
  const queryString = params.toString();
  return '#' + tab + (queryString ? '?' + queryString : '');
}

const normalize = (text: string) => text.normalize('NFKD').toLowerCase()
  .replace(/u[\u0308:]/g, 'v').replace(/[\p{P}\p{M}\s]/gu, '');

const ageNames = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const ageNumber = (s: string) => /^\d+$/.test(s) ? Number(s) : s === '两' ? 2 : ageNames.indexOf(s);

// A range is one filter with several alternatives. Expand only the years in
// our catalog, so even an open-ended query like "10-99岁" stays bounded.
function expandRange(term: string): string | string[] {
  const range = /^(小学)?([\d零一二两三四五六七八九十]+)(岁|年级)?至(小学)?([\d零一二两三四五六七八九十]+)(岁|年级)?$/u.exec(term);
  if (!range) return term;
  const [, school, from, left, otherSchool, to, right] = range;
  const grades = school || otherSchool || left === '年级' || right === '年级';
  const min = ageNumber(from!);
  const max = ageNumber(to!);
  if (min < 0 || max < min || (grades && (left === '岁' || right === '岁'))) return [];
  const unit = grades ? '年级' : '岁';
  return ageNames.flatMap((_, n) => n >= min && n <= max ? [n + unit] : []);
}

// Keep a copied age label ("2–3 岁") together while leaving spaces between filters intact.
function searchTerms(query: string) {
  return query.normalize('NFKC')
    .replace(/([\d零一二两三四五六七八九十])\s+(岁|年级)/gu, '$1$2')
    .replace(/([\d零一二两三四五六七八九十](?:岁|年级)?)\s*[-–—~到至]\s*(?=(?:小学)?[\d零一二两三四五六七八九十])/gu, '$1至')
    .trim().split(/\s+/).map(normalize).filter(Boolean).map(expandRange);
}

const readingTerms = READING_LEVELS.map(({ label, min, max }, index) => {
  const terms = new Set<string>([label]);
  for (let age = min; age <= max; age++) {
    terms.add(String(age)).add(age + '岁').add(ageNames[age] + '岁');
    if (age === 2) terms.add('两岁');
  }
  if (index >= 2) {
    const band = ['低年级', '中年级', '高年级'][index - 2]!;
    terms.add('小学').add('小学生').add('小学' + label).add(band).add('小学' + band);
    for (const grade of [index * 2 - 3, index * 2 - 2]) {
      for (const number of [String(grade), ageNames[grade]!]) {
        terms.add(number + '年级').add('小学' + number + '年级').add('小' + number);
      }
    }
  } else {
    terms.add('幼儿园');
    if (index === 1) terms.add('学龄前');
  }
  return terms;
});

export function findBooks(catalog: Volume[], tab: Tab, filters: Filters, profile: Profile): Volume[] {
  const { level, topic, query, sort } = filters;
  const terms = searchTerms(query);
  const results = catalog.filter((book) => {
    if (tab === 'favorites' && !profile.favorites.includes(book.slug)) return false;
    if (tab === 'history' && !profile.history[book.slug]) return false;
    if (level && book.summary.level !== level) return false;
    if (topic && book.summary.topic !== topic) return false;
    if (!terms.length) return true;
    const { titlePinyin } = book.summary;
    const initials = titlePinyin.split(' ').map((syllable) => syllable[0]).join('');
    const fields = [
      book.title, titlePinyin, initials, book.subtitle ?? '', book.summary.topic,
      book.summary.blurb, ...book.summary.keywords,
      READING_LEVELS[book.summary.level - 1]!.label,
    ].map(normalize);
    const aliases = readingTerms[book.summary.level - 1]!;
    return terms.every((term) => Array.isArray(term) ? term.some((year) => aliases.has(year))
      : aliases.has(term) || fields.some((value) => value.includes(term)));
  });
  return results.sort((a, b) => {
    const diff = a.summary.level - b.summary.level;
    switch (sort) {
      case 'youngest': return diff;
      case 'oldest': return -diff;
      case 'shortest': return a.spreadCount - b.spreadCount;
      case 'title': return a.summary.titlePinyin.localeCompare(b.summary.titlePinyin, 'en');
      case 'default':
        if (tab === 'history') return profile.history[b.slug]!.at - profile.history[a.slug]!.at;
        if (tab === 'favorites') return profile.favorites.indexOf(a.slug) - profile.favorites.indexOf(b.slug);
        return (a.rank ?? 0) - (b.rank ?? 0);
    }
  });
}

export function ageRange(level: number): string {
  const age = READING_LEVELS[level - 1]!;
  return age.min + '–' + age.max + ' 岁';
}
