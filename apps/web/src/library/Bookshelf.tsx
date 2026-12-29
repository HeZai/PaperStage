import { picture } from '../data/resources.ts';
import { STAGE_LEVEL1_BOOKS } from '../data/stageCatalog.ts';
import { SoundSettings } from './SoundSettings.tsx';
import { OfflineShelf } from './OfflineShelf.tsx';
import { site, prioritize, savedOnly, snapshot, subscribe } from './offline.ts';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight, ArrowUp, ArrowUpDown, BookOpen, ChevronDown, ChevronLeft, ChevronRight, Clock3,
  Heart, LayoutGrid, LibraryBig, List, RotateCcw, Search, Smile, Star, X,
} from 'lucide-react';
import { READING_LEVELS, TOPICS } from '@paperstage/schema/levels';
import {
  ageRange, defaultFilters, filtersFromHash, findBooks, shelfHash, sortLabels,
  type Filters, type PageMark, type Profile, type Sort, type Tab, type Volume,
} from './library.ts';

const links = [
  { tab: 'library', icon: LibraryBig, text: 'Library' },
  { tab: 'favorites', icon: Heart, text: 'Favorites' },
  { tab: 'history', icon: Clock3, text: 'History' },
] as const;

const features = ['fox-above-the-clouds', 'bear-borrows-the-moon', 'leaf-boat-ahoy'];

function Highlights({ catalog, open, profile }: {
  catalog: Volume[]; open: (id: string) => void; profile: Profile;
}) {
  const slides = features.flatMap((slug) => catalog.filter((b) => b.slug === slug));
  const [slide, setSlide] = useState<number>(() => history.state?.feature ?? 0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const current = slide < slides.length ? slide : 0;
  const book = slides[current];
  if (!book) return null;
  const progress = profile.history[book.slug];
  function go(index: number) {
    const next = (index + slides.length) % slides.length;
    history.replaceState({ ...history.state, feature: next }, '', location.href);
    setSlide(next);
  }
  return (
    <section className={'feature feature-' + book.slug} aria-label="Featured story"
      onTouchStart={(e) => {
        const touch = e.touches[0];
        start.current = touch && e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchCancel={() => { start.current = null }}
      onTouchEnd={(e) => {
        const touch = e.changedTouches[0];
        if (!touch || !start.current) return;
        const dx = touch.clientX - start.current.x;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(touch.clientY - start.current.y)) {
          go(current + (dx < 0 ? 1 : -1));
        }
        start.current = null;
      }}>
      <img key={book.slug} className="feature-art" fetchPriority="high" src={picture('/library/' + book.slug + '.webp')} alt="" />
      <div className="feature-copy">
        <div className="feature-label"><Star size={16} strokeWidth={2.5} fill="#ffc454" /> Featured pop-up</div>
        <div aria-live="polite" aria-atomic="true">
          <h1>{book.title}</h1>
          <p>{book.summary.blurb}</p>
        </div>
        <button type="button" className="primary-action" id="feature-open" onClick={() => open(book.slug)}>
          <BookOpen size={20} />{progress && progress.page > 0 && !progress.finished ? 'Continue' : 'Read now'}<ArrowRight size={18} />
        </button>
      </div>
      {slides.length > 1 && <>
        <div className="feature-dots">
          {slides.map((b, index) => <button key={b.id} aria-label={'Featured story, ' + b.title}
            aria-pressed={index === current} onClick={() => go(index)}><span /></button>)}
        </div>
        <div className="feature-arrows">
          <button onClick={() => go(current - 1)} aria-label="Previous story"><ChevronLeft /></button>
          <button onClick={() => go(current + 1)} aria-label="Next story"><ChevronRight /></button>
        </div>
      </>}
    </section>
  );
}

function VolumeCard({ book, mark, favorite, onOpen, onFavorite, eager }: {
  book: Volume; mark?: PageMark; favorite: boolean; onOpen: () => void; onFavorite: () => void; eager: boolean;
}) {
  return <article className="volume" data-slug={book.slug}>
    <button type="button" id={'book-' + book.slug} className="volume-open"
      onClick={onOpen} aria-label={'Read ' + book.title}
      aria-describedby={'about-' + book.slug + (mark ? ' status-' + book.slug : '')}>
      <span className="jacket" style={{ backgroundColor: book.coverColor }}>
        <img width="579" height="431" loading={eager ? 'eager' : 'lazy'} decoding="async" src={picture(book.coverSrc)} alt="" />
        {mark && <span className="volume-status" id={'status-' + book.slug}>{mark.finished ? 'Finished' : 'Page ' + (mark.page + 1)}</span>}
        <strong className="jacket-title">{book.title}</strong>
      </span>
      <span className="volume-caption" id={'about-' + book.slug}>
        <strong aria-hidden="true">{book.title}</strong>
        <span className="volume-meta">
          <span>{ageRange(book.summary.level)}</span> <i /> {book.summary.topic}
          <span className="volume-pages"><i /> {book.spreadCount} pages</span>
        </span>
        <span className="volume-blurb">{book.summary.blurb}</span>
      </span>
    </button>
    <button type="button" className="volume-favorite" aria-pressed={favorite} title={favorite ? 'Remove from favorites' : 'Add to favorites'}
      aria-label={favorite ? `Remove ${book.title} from favorites` : `Add ${book.title} to favorites`} onClick={onFavorite}>
      <Heart size={19} fill={favorite ? 'currentColor' : 'none'} />
    </button>
  </article>;
}

interface BookshelfProps {
  tab: Tab;
  catalog: Volume[];
  profile: Profile;
  save: (change: Partial<Profile>) => void;
  onOpen: (slug: string, origin?: string) => void;
  onFavorite: (slug: string) => void;
}

export function Bookshelf({ tab, catalog, profile, save, onOpen, onFavorite }: BookshelfProps) {
  const [filters, set] = useState(() => filtersFromHash(location.hash));
  const [showTop, setShowTop] = useState(false);
  function read(slug: string, origin?: string) {
    if (site) prioritize(slug);
    onOpen(slug, origin);
  }
  const search = useRef<HTMLInputElement>(null);
  const local = useSyncExternalStore(subscribe, savedOnly);
  const online = useSyncExternalStore(subscribe, () => snapshot().online);
  const selection = local ? catalog.filter((book) => local.includes(book.slug)) : catalog;
  const books = findBooks(selection, tab, filters, profile);
  const { level, query, topic, sort } = filters;
  const searchActive = !!query.trim();
  const isFiltering = !!(level || searchActive || topic);
  const showStage = import.meta.env.MODE !== 'offline' && tab === 'library' && online && !isFiltering;
  const empty = !findBooks(selection, tab, defaultFilters, profile).length;
  const name = tab === 'library' ? 'All stories' : tab === 'favorites' ? 'Favorites' : 'History';
  const title = searchActive ? 'Search results' : topic ?? (level ? READING_LEVELS[level - 1]!.label : name);
  const sortText = (key: string) => key === 'default' && tab !== 'library' ? 'Recent' : sortLabels[key as Sort];

  function update(next: Partial<Filters>) {
    const state = { ...filters, ...next };
    set(state);
    history.replaceState({ ...history.state, paperstageScroll: 0, focusSlug: null }, '', shelfHash(tab, state));
    if ('query' in next || 'topic' in next || 'level' in next) window.scrollTo(0, 0);
  }

  useEffect(() => {
    const restore = () => set(filtersFromHash(location.hash));
    const handleKeys = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]')) return;
      if (e.key === '/' && document.activeElement !== search.current && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    const handleScroll = () => setShowTop(window.scrollY > 850);
    window.addEventListener('hashchange', restore);
    window.addEventListener('keydown', handleKeys);
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => {
      window.removeEventListener('hashchange', restore);
      window.removeEventListener('keydown', handleKeys);
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  function reset() { update({ ...defaultFilters, topic: undefined }) }

  return <div className="library">
    <header className="shelf-header">
      <div className="library-width header-inner">
        <a href="#library" className="brand" aria-label="Little Fox Library" onClick={() => { if (tab === 'library') reset(); window.scrollTo(0, 0) }}>
          <img src={picture('/library/fox.webp')} width="52" height="52" alt="" />
          <span>Little Fox <span>Library</span></span>
        </a>
        <nav aria-label="Main navigation">
          {links.map(({ tab: key, icon: Icon, text }) => (
            <a href={'#' + key} key={key} aria-current={tab === key ? 'page' : undefined}
              onClick={() => { if (tab === key) reset(); window.scrollTo(0, 0) }}>
              <Icon size={20} />{text}
              {tab === key && <svg aria-hidden="true" className="ink-line" viewBox="0 0 80 7" preserveAspectRatio="none">
                <path d="M2 5 Q31 -1 78 4 Q43 3 10 7 Z" fill="currentColor" />
              </svg>}
            </a>
          ))}
          <SoundSettings profile={profile} save={save} />
          {site && <OfflineShelf catalog={catalog} openBook={read} />}
          {showTop && <button type="button" className="jump-top" aria-label="Back to top" onClick={() => window.scrollTo(0, 0)}><ArrowUp size={20} /></button>}
        </nav>
        <form className="shelf-search" role="search" onSubmit={(e) => { e.preventDefault(); search.current?.blur(); window.scrollTo(0, 0) }}>
          <Search size={20} />
          <input type="search" ref={search} autoComplete="off" aria-label="Search books"
            placeholder="Search books" value={query}
            title="Search by title, word, topic, age or grade. Press / to search."
            onKeyDown={(e) => { if (e.key === 'Escape') { update({ query: '' }); search.current?.blur() } }}
            onChange={(e) => update({ query: e.target.value })} />
          {query && <button type="button" aria-label="Clear search" onClick={() => { update({ query: '' }); search.current?.focus() }}><X size={17} /></button>}
        </form>
      </div>
    </header>

    <main className="library-width">
      {local && <p className="saved-only" role="status">
        You’re offline. {local.length} {local.length === 1 ? 'book is' : 'books are'} ready. Reconnect to see the full library.
      </p>}
      {tab === 'library' && !isFiltering &&
        <Highlights catalog={selection} profile={profile} open={(slug) => read(slug, 'feature-open')} />}
      {!empty && <div className="topic-strip" aria-label="Filter by topic" role="group">
        {[undefined, ...TOPICS].map((t, i) => (
          <button type="button" key={i} aria-pressed={topic === t} onClick={() => update({ topic: t })}>
            <span aria-hidden="true" className="topic-art" style={{ backgroundPosition: (i % 4) * 100 / 3 + '% ' + (i < 4 ? '0%' : '100%') }} />
            {t ?? 'All'}
          </button>
        ))}
      </div>}

      <div className="shelf-tools">
        <div className="shelf-heading">
          <h2>{local && tab === 'library' && !isFiltering ? 'Saved books' : title}</h2>
          <span aria-live="polite" role="status" className="result-count">{books.length} {books.length === 1 ? 'book' : 'books'}</span>
          {isFiltering && !empty && <button type="button" onClick={reset} className="reset-filters" aria-label="Reset filters">
            <RotateCcw size={15} /><span>Reset</span>
          </button>}
          {showStage &&
            <a className="stage-link" href="/stage/">
              <Star size={16} fill="#ffc454" aria-hidden="true" />
              <span>Bonus book</span>
              <strong>Pip’s Honey Picnic</strong>
              <ArrowRight size={16} aria-hidden="true" />
            </a>}
        </div>
        {!empty && <div className="shelf-selectors">
          <label className={'select-shell' + (level ? ' chosen' : '')}>
            <Smile size={18} />{level ? ageRange(level) : 'All ages'}<ChevronDown size={15} />
            <select aria-label="Filter by age" value={level} onChange={(e) => update({ level: Number(e.target.value) })}>
              <option value={0}>All ages</option>
              {READING_LEVELS.map((l, i) => <option key={l.label} value={i + 1}>{l.label} · {ageRange(i + 1)}</option>)}
            </select>
          </label>
          <label className="select-shell sort-selector">
            <ArrowUpDown size={17} />
            {sortText(sort).replace(/ first$/, '')}
            <ChevronDown size={15} />
            <select aria-label="Sort books" value={sort} onChange={(e) => update({ sort: e.target.value as Sort })}>
              {Object.keys(sortLabels).map((key) => <option key={key} value={key}>{sortText(key)}</option>)}
            </select>
          </label>
          <div className="layout-switch" role="group" aria-label="Shelf layout">
            <button type="button" aria-label="Grid view" aria-pressed={profile.layout === 'grid'} onClick={() => save({ layout: 'grid' })}>
              <LayoutGrid size={18} />
            </button>
            <button type="button" aria-label="List view" aria-pressed={profile.layout === 'list'} onClick={() => save({ layout: 'list' })}>
              <List size={20} />
            </button>
          </div>
        </div>}
      </div>
      {books.length > 0 ? (
        <section className={'books books-' + profile.layout} aria-label={title}>
          {books.map((book, index) => <VolumeCard key={book.slug} book={book}
            eager={index < 6} mark={profile.history[book.slug]} favorite={profile.favorites.includes(book.slug)}
            onOpen={() => read(book.slug)} onFavorite={() => onFavorite(book.slug)} />)}
        </section>
      ) : (
        <section className="shelf-empty">
          <img src={picture('/library/fox.webp')} width="86" height="86" alt="" />
          <h3>{local && empty ? 'No saved books yet'
            : empty ? (tab === 'history' ? 'No history yet' : 'No favorites yet') : 'No books found'}</h3>
          <p>{local && empty ? 'When you reconnect, open Offline to resume saving.'
            : empty ? (tab === 'history' ? 'Open a book and come back here to pick up where you left off.' : 'Tap the heart on a book to save it here.') : 'Try another word, age or topic.'}</p>
          {empty && tab === 'library' ? null : empty ? <a className="primary-action" href="#library">Browse the library</a>
            : <button type="button" className="primary-action" onClick={reset}>Clear filters</button>}
        </section>
      )}
      {showStage && <section className="stage-showcase" aria-labelledby="stage-title">
        <h2 id="stage-title">More stage editions</h2>
        <p>See these stories come to life in a little paper theatre.</p>
        <div className="stage-strip">
          {STAGE_LEVEL1_BOOKS.map((item) => (
            <a key={item.slug} className="stage-pill" href={'/stage/?book=' + item.slug}>
              <BookOpen size={19} color={item.coverColor} aria-hidden="true" />
              {item.title}
            </a>
          ))}
        </div>
      </section>}
    </main>
    <footer className="shelf-footer"><img width="30" height="30" alt="" src={picture('/library/fox.webp')} /> Little Fox Library <span>PaperStage</span></footer>
  </div>;
}
