import { picture } from './data/resources.ts';
import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import type { BookManifest } from '@paperstage/schema';
import { fetchLibraryCatalog, loadLibraryBook } from './data/libraryLoader.ts';
import { chooseScore, soundscape } from './library/soundscape.ts';
import { Bookshelf } from './library/Bookshelf.tsx';
import {
  loadProfile, profileKey, type Profile, type Tab, type Volume,
} from './library/library.ts';
import './library/library.css';

const StageReader = import.meta.env.DEV ? lazy(() => import('./StageReader.tsx')) : null;
const PictureReader = lazy(() => import('./library/PictureReader.tsx'));

function Loading({ back }: { back?: () => void }) {
  return <div className="library-state" role="status">
    <img src={picture('/library/fox.webp')} alt="" width="68" height="68" />正在翻开绘本…
    {back && <button type="button" className="primary-action" onClick={back}>返回书架</button>}
  </div>;
}

function Problem({ message, retry }: { message: string; retry: () => void }) {
  return <main className="library-state" role="alert">
    <img src={picture('/library/fox.webp')} alt="" width="68" height="68" />
    <p>{message}</p>
    <button className="primary-action" onClick={retry}>重新加载</button>
    <a href="#library">返回书架</a>
  </main>;
}

const getRoute = () => {
  const route = location.hash.split('?')[0]!.slice(1);
  return !route || (route === 'stage' && !StageReader) ? 'library' : route;
};

// A failed lazy import stays rejected until the document is reloaded.
class ReaderBoundary extends Component<{ children: ReactNode; stage?: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true } }
  override render() {
    if (!this.state.failed) return this.props.children;
    return this.props.stage
      ? <Problem message="立体剧场需要支持 WebGL 的浏览器。你可以回到书架继续阅读。"
          retry={() => this.setState({ failed: false })} />
      : <Problem message="阅读器暂时没加载好，请检查网络或返回书架。" retry={() => location.reload()} />;
  }
}

export function App() {
  const [route, setRoute] = useState(getRoute);
  const [profile, setProfile] = useState(loadProfile);
  const [catalog, setCatalog] = useState<Volume[]>();
  const [book, setBook] = useState<BookManifest>();
  const [failed, setFailed] = useState('');
  const [retry, setRetry] = useState(0);
  const slug = route.startsWith('read/') ? route.slice(5) : '';
  const tab: Tab = route === 'history' || route === 'favorites' ? route : 'library';
  const isShelf = !slug && route !== 'stage';

  useEffect(() => {
    const resume = () => { void soundscape.unlock() };
    window.addEventListener('click', resume, true);
    window.addEventListener('keydown', resume, true);
    return () => {
      window.removeEventListener('click', resume, true);
      window.removeEventListener('keydown', resume, true);
      soundscape.destroy();
    };
  }, []);

  useEffect(() => {
    soundscape.configure({
      music: route !== 'stage' && profile.music, effects: route !== 'stage' && profile.effects,
      score: chooseScore(slug),
    });
  }, [profile.music, profile.effects, route, slug]);

  useEffect(() => {
    const sync = () => setRoute(getRoute());
    const syncProfile = (e: StorageEvent) => {
      if (e.key === profileKey) setProfile(loadProfile());
    };
    const prev = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    window.addEventListener('hashchange', sync);
    window.addEventListener('storage', syncProfile);
    return () => {
      history.scrollRestoration = prev;
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('storage', syncProfile);
    };
  }, []);

  useEffect(() => {
    try { localStorage.setItem(profileKey, JSON.stringify(profile)) }
    catch { /* Private browsing can disable persistent storage. */ }
  }, [profile]);

  useEffect(() => {
    let active = true;
    void fetchLibraryCatalog().then((books) => {
      if (active) setCatalog(books);
    });
    return () => { active = false };
  }, [retry]);

  useEffect(() => {
    if (!slug || book?.id === slug) return;
    let active = true;
    setFailed('');
    if (!/^[a-z0-9-]+$/.test(slug)) {
      setFailed(slug);
      return;
    }
    void loadLibraryBook(slug).then((manifest) => {
      if (!active) return;
      if (manifest.id === slug && manifest.guide) setBook(manifest);
      else setFailed(slug);
    }).catch(() => { if (active) setFailed(slug) });
    return () => { active = false };
  }, [slug, retry, book?.id]);

  useEffect(() => {
    const name = slug && book?.id === slug ? book.title
      : StageReader && route === 'stage' ? '立体剧场' : tab === 'history' ? '阅读记录'
      : tab === 'favorites' ? '我的收藏' : '绘本馆';
    document.title = name + ' · 小狐绘本';
  }, [book, route, slug, tab]);

  useLayoutEffect(() => {
    if (isShelf && !catalog) return;
    const saved = isShelf && history.state?.paperstageScroll;
    window.scrollTo(0, typeof saved === 'number' ? saved : 0);
    if (isShelf && history.state?.focusSlug) {
      const origin = document.getElementById(history.state.focusSlug);
      if (!origin) return;
      origin.focus({ preventScroll: true });
      // Rotation can rearrange the shelf. Keep the saved offset unless it hides the original book.
      const { top, bottom } = origin.getBoundingClientRect();
      const header = document.querySelector('.shelf-header')?.getBoundingClientRect();
      if (bottom <= Math.max(0, header?.bottom ?? 0) || top >= window.innerHeight) {
        origin.scrollIntoView({ block: 'center' });
      }
    }
  }, [route, isShelf, catalog]);

  const navigate = useCallback((hash: string, focusSlug?: string) => {
    soundscape.play('open');
    history.replaceState({ ...history.state, paperstageScroll: window.scrollY, focusSlug }, '', location.href);
    history.pushState({ fromShelf: true }, '', hash);
    setRoute(getRoute());
  }, []);

  const back = useCallback(() => {
    if (history.state?.fromShelf) history.back();
    else location.hash = 'library';
  }, []);

  const save = useCallback((change: Partial<Profile>) => {
    setProfile((old) => ({ ...old, ...change }));
  }, []);
  const toggleFavorite = useCallback((id: string) => {
    if (!profile.favorites.includes(id)) soundscape.play('heart');
    setProfile((old) => ({ ...old, favorites: old.favorites.includes(id)
      ? old.favorites.filter((s) => s !== id) : [id, ...old.favorites] }));
  }, [profile.favorites]);
  const mark = useCallback((id: string, page: number, finished: boolean) => {
    setProfile((old) => ({
      ...old, history: {
        ...old.history,
        [id]: { page, at: Date.now(), finished },
      },
    }));
  }, []);

  if (StageReader && route === 'stage') {
    return <ReaderBoundary stage><Suspense fallback={<Loading />}><StageReader onExit={back} /></Suspense></ReaderBoundary>;
  }
  if (slug) {
    if (failed === slug) return <Problem message={navigator.onLine ? '这本绘本暂时没有打开，请再试一次。'
      : '这本绘本还没存好，请联网后重试，或返回书架读已保存的绘本。'} retry={() => setRetry(retry + 1)} />;
    if (book?.id !== slug) return <Loading back={back} />;
    return (
      <ReaderBoundary key={slug}>
        <Suspense fallback={<Loading back={back} />}>
          <PictureReader book={book} profile={profile} save={save} mark={mark}
            onFavorite={() => toggleFavorite(slug)} onExit={back} />
        </Suspense>
      </ReaderBoundary>
    );
  }
  if (!catalog) return <Loading />;
  if (!catalog.length) return <Problem message="暂时没有读到书架，请检查网络。" retry={() => setRetry(retry + 1)} />;
  return (
    <Bookshelf key={tab} tab={tab} catalog={catalog} profile={profile}
      onOpen={(id, origin) => navigate('#read/' + id, origin ?? 'book-' + id)}
      onFavorite={toggleFavorite} save={save} />
  );
}
