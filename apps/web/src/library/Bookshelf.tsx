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
  { tab: 'library', icon: LibraryBig, text: '绘本馆' },
  { tab: 'favorites', icon: Heart, text: '我的收藏' },
  { tab: 'history', icon: Clock3, text: '阅读记录' },
] as const;

const features = ['fox-above-the-clouds', 'bear-borrows-the-moon', 'leaf-boat-ahoy'];

function Highlights({ catalog, open, profile }: {
  catalog: Volume[]; open: (id: string) => void; profile: Profile;
}) {
  const slides = features.flatMap((slug) => catalog.filter((b) => b.slug === slug));
  const [slide, setSlide] = useState<number>(() => history.state?.feature ?? 0);
  const start = useRef<number | null>(null);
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
    <section className={'feature feature-' + book.slug} aria-label="精选推荐"
      onTouchStart={(e) => { start.current = e.touches[0]?.clientX ?? null }}
      onTouchEnd={(e) => {
        const end = e.changedTouches[0]?.clientX;
        if (start.current === null || end == null) return;
        if (Math.abs(start.current - end) > 45) go(current + (end < start.current ? 1 : -1));
        start.current = null;
      }}>
      <img key={book.slug} className="feature-art" fetchPriority="high" src={picture('/library/' + book.slug + '.webp')} alt="" />
      <div className="feature-copy">
        <div className="feature-label"><Star size={16} strokeWidth={2.5} fill="#ffc454" /> 精选推荐</div>
        <div aria-live="polite" aria-atomic="true">
          <h1>{book.title}</h1>
          <p>{book.summary.blurb}</p>
        </div>
        <button type="button" className="primary-action" id="feature-open" onClick={() => open(book.slug)}>
          <BookOpen size={20} />{progress && progress.page > 0 && !progress.finished ? '继续阅读' : '开始阅读'}<ArrowRight size={18} />
        </button>
      </div>
      {slides.length > 1 && <>
        <div className="feature-dots">
          {slides.map((b, index) => <button key={b.id} aria-label={'推荐《' + b.title + '》'}
            aria-pressed={index === current} onClick={() => go(index)}><span /></button>)}
        </div>
        <div className="feature-arrows">
          <button onClick={() => go(current - 1)} aria-label="上一本推荐"><ChevronLeft /></button>
          <button onClick={() => go(current + 1)} aria-label="下一本推荐"><ChevronRight /></button>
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
      onClick={onOpen} aria-label={'阅读《' + book.title + '》'}>
      <span className="jacket" style={{ backgroundColor: book.coverColor }}>
        <img width="400" height="500" loading={eager ? 'eager' : 'lazy'} decoding="async" src={picture(book.coverSrc)} alt={book.title} />
        {mark && <span className="volume-status">{mark.finished ? '已读完' : '读到第 ' + (mark.page + 1) + ' 页'}</span>}
      </span>
      <span className="volume-caption">
        <strong>{book.title}</strong>
        <span className="volume-en" lang="en">{book.subtitle}</span>
        <span className="volume-meta">
          <span>{ageRange(book.summary.level)}</span><i />{book.summary.topic}
          <span className="volume-pages"><i />{book.spreadCount} 页</span>
        </span>
        <span className="volume-blurb">{book.summary.blurb}</span>
      </span>
    </button>
    <button type="button" className="volume-favorite" aria-pressed={favorite} title={favorite ? '取消收藏' : '收藏'}
      aria-label={(favorite ? '取消收藏' : '收藏') + '《' + book.title + '》'} onClick={onFavorite}>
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
  const empty = !findBooks(selection, tab, defaultFilters, profile).length;
  const name = tab === 'library' ? '全部绘本' : tab === 'favorites' ? '我的收藏' : '阅读记录';
  const title = searchActive ? '搜索结果' : topic ?? (level ? READING_LEVELS[level - 1]!.label : name);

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
        <a href="#library" className="brand" onClick={() => { if (tab === 'library') reset(); window.scrollTo(0, 0) }}>
          <img src={picture('/library/fox.webp')} width="52" height="52" alt="" />
          小狐绘本
        </a>
        <nav aria-label="主导航">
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
        </nav>
        <form className="shelf-search" role="search" onSubmit={(e) => { e.preventDefault(); search.current?.blur(); window.scrollTo(0, 0) }}>
          <Search size={20} />
          <input type="search" ref={search} autoComplete="off" aria-label="搜索绘本"
            placeholder="搜书名、拼音或年龄" value={query}
            title="可搜中英文书名、拼音、首字母、单词、年龄或年级，多个条件用空格隔开"
            onKeyDown={(e) => { if (e.key === 'Escape') { update({ query: '' }); search.current?.blur() } }}
            onChange={(e) => update({ query: e.target.value })} />
          {query && <button type="button" aria-label="清空搜索" onClick={() => { update({ query: '' }); search.current?.focus() }}><X size={17} /></button>}
        </form>
      </div>
    </header>

    <main className="library-width">
      {local && <p className="saved-only" role="status">
        当前离线，已保存 {local.length} 本。联网后可查看全部绘本。
      </p>}
      {tab === 'library' && !isFiltering &&
        <Highlights catalog={selection} profile={profile} open={(slug) => read(slug, 'feature-open')} />}
      {import.meta.env.MODE !== 'offline' && tab === 'library' && online && !isFiltering && (
        <section className="stage-showcase" aria-label="3D English Pop-Up Books">
          <a className="stage-link" href="/stage/">
            <BookOpen size={24} aria-hidden="true" />
            <strong lang="en">Pip’s Honey Picnic</strong>
            <span>3D 英语机关书 · 共 {1 + STAGE_LEVEL1_BOOKS.length} 本</span>
          </a>
          <div className="stage-strip" role="list" aria-label="Early English 3D Pop-Up Books">
            {STAGE_LEVEL1_BOOKS.map((item) => (
              <a
                key={item.slug}
                role="listitem"
                className="stage-pill"
                href={'/stage/?book=' + item.slug}
                lang="en"
                style={{ backgroundColor: item.coverColor }}
              >
                <span className="stage-pill-dot" style={{ backgroundColor: item.accentColor }} aria-hidden="true" />
                <strong>{item.title}</strong>
              </a>
            ))}
          </div>
        </section>
      )}
      {!empty && <div className="topic-strip" aria-label="按主题筛选" role="group">
        {[undefined, ...TOPICS].map((t, i) => (
          <button type="button" key={i} aria-pressed={topic === t} onClick={() => update({ topic: t })}>
            <span aria-hidden="true" className="topic-art" style={{ backgroundPosition: (i % 4) * 100 / 3 + '% ' + (i < 4 ? '0%' : '100%') }} />
            {t ?? '全部'}
          </button>
        ))}
      </div>}

      <div className="shelf-tools">
        <div className="shelf-heading">
          <h2>{local && tab === 'library' && !isFiltering ? '离线绘本' : title}</h2>
          <span aria-live="polite" role="status" className="result-count">{books.length} 本</span>
          {isFiltering && !empty && <button type="button" onClick={reset} className="reset-filters" aria-label="重置筛选">
            <RotateCcw size={15} /><span>重置</span>
          </button>}
        </div>
        {!empty && <div className="shelf-selectors">
          <label className={'select-shell' + (level ? ' chosen' : '')}>
            <Smile size={18} />{level ? READING_LEVELS[level - 1]!.label : '全部年龄'}<ChevronDown size={15} />
            <select aria-label="按年龄筛选" value={level} onChange={(e) => update({ level: Number(e.target.value) })}>
              <option value={0}>全部年龄</option>
              {READING_LEVELS.map((l, i) => <option key={l.label} value={i + 1}>{l.label} · {ageRange(i + 1)}</option>)}
            </select>
          </label>
          <label className="select-shell sort-selector">
            <ArrowUpDown size={17} />
            {sort === 'default' ? tab === 'history' ? '最近阅读' : tab === 'favorites' ? '最近收藏' : sortLabels[sort] : sortLabels[sort]}
            <ChevronDown size={15} />
            <select aria-label="绘本排序" value={sort} onChange={(e) => update({ sort: e.target.value as Sort })}>
              {Object.entries(sortLabels).map(([key, text]) =>
                <option key={key} value={key}>{key === 'default' && tab !== 'library' ? (tab === 'history' ? '最近阅读' : '最近收藏') : text}</option>)}
            </select>
          </label>
          <div className="layout-switch" role="group" aria-label="书架视图">
            <button type="button" aria-label="书架视图" aria-pressed={profile.layout === 'grid'} onClick={() => save({ layout: 'grid' })}>
              <LayoutGrid size={18} />
            </button>
            <button type="button" aria-label="列表视图" aria-pressed={profile.layout === 'list'} onClick={() => save({ layout: 'list' })}>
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
          <h3>{local && empty ? '这里还没有可离线阅读的绘本'
            : empty ? (tab === 'history' ? '还没有阅读记录' : '还没有收藏绘本') : '没有找到符合条件的绘本'}</h3>
          <p>{local && empty ? '联网后，在“离线”里继续保存绘本。'
            : empty ? (tab === 'history' ? '打开一本书，下次就可以从这里接着读。' : '点一下书名旁的爱心，把喜欢的绘本放在这里。') : '换个关键词，或放宽年龄和主题限制试试。'}</p>
          {empty && tab === 'library' ? null : empty ? <a className="primary-action" href="#library">逛逛绘本馆</a>
            : <button type="button" className="primary-action" onClick={reset}>清除筛选</button>}
        </section>
      )}
    </main>
    {showTop && <button type="button" className="jump-top" aria-label="回到顶部" onClick={() => window.scrollTo(0, 0)}><ArrowUp /></button>}
    <footer className="shelf-footer"><img width="30" height="30" alt="" src={picture('/library/fox.webp')} /> 小狐绘本 <span>PaperStage</span></footer>
  </div>;
}
