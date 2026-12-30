import type { BookSummary } from '@paperstage/schema';
import { READING_LEVELS, TOPICS, type Topic } from '@paperstage/schema/levels';
import type { BookshelfBookItem } from '../data/bookLoader.ts';

export type Volume = BookshelfBookItem & { summary: BookSummary; coverSrc: string };
export type Tab = 'library' | 'favorites' | 'history';
export type Sort = 'default' | 'youngest' | 'oldest' | 'shortest' | 'title';
export type Layout = 'grid' | 'list';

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
  music: boolean;
  effects: boolean;
}

export const emptyProfile: Profile = {
  favorites: [], discoveries: {}, history: {}, layout: 'grid', music: false, effects: true,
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
  default: 'Featured', youngest: 'Youngest first', oldest: 'Oldest first', shortest: 'Shortest', title: 'A–Z',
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

const normalize = (text: string) => text.normalize('NFKD').toLowerCase().replace(/[\p{P}\p{M}\s]/gu, '');

function searchTerms(query: string) {
  return query.normalize('NFKC').toLowerCase().replace(/\b(ages?|grades?)\s*(?=\d)/g,
    (_, label: string) => label.startsWith('grade') ? 'grade' : '')
    .replace(/(\d)\s*(?:[-–—~]|to)\s*(?=\d)/g, '$1-').trim().split(/\s+/).filter(Boolean);
}

function matches(term: string, level: number, fields: string[]) {
  const age = /^(grade)?(\d+)(?:-(\d+))?$/.exec(term);
  if (!age) return fields.some((field) => field.includes(normalize(term)));
  const years = READING_LEVELS[level - 1]!;
  const min = Number(age[2]);
  const max = Number(age[3] ?? age[2]);
  if (min > max) return false;
  if (age[1]) return level >= 3 && 2 * level - 5 <= max && 2 * level - 4 >= min;
  return years.min <= max && years.max >= min;
}

export function findBooks(catalog: Volume[], tab: Tab, filters: Filters, profile: Profile): Volume[] {
  const { level, topic, query, sort } = filters;
  const terms = searchTerms(query);
  const results = catalog.filter((book) => {
    if (tab === 'favorites' && !profile.favorites.includes(book.slug)) return false;
    if (tab === 'history' && !profile.history[book.slug]) return false;
    if (level && book.summary.level !== level) return false;
    if (topic && book.summary.topic !== topic) return false;
    if (!terms.length) return true;
    const fields = [
      book.title, book.summary.topic, book.summary.blurb, ...book.summary.keywords,
      READING_LEVELS[book.summary.level - 1]!.label,
    ].map(normalize);
    return terms.every((term) => matches(term, book.summary.level, fields));
  });
  return results.sort((a, b) => {
    const diff = a.summary.level - b.summary.level;
    switch (sort) {
      case 'youngest': return diff;
      case 'oldest': return -diff;
      case 'shortest': return a.spreadCount - b.spreadCount;
      case 'title': return a.title.localeCompare(b.title, 'en');
      case 'default':
        if (tab === 'history') return profile.history[b.slug]!.at - profile.history[a.slug]!.at;
        if (tab === 'favorites') return profile.favorites.indexOf(a.slug) - profile.favorites.indexOf(b.slug);
        return (a.rank ?? 0) - (b.rank ?? 0);
    }
  });
}

export function ageRange(level: number): string {
  const age = READING_LEVELS[level - 1]!;
  return 'Ages ' + age.min + '–' + age.max;
}
