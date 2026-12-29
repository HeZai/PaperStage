import { useEffect, useState } from 'react';
import order from '../../../content/order.json' with { type: 'json' };
import { findStageBookMeta } from './data/stageCatalog.ts';
import { Bookshelf } from './components/Bookshelf.tsx';
import type { Graphics } from './engine/paper/display.ts';
import { GraphicsNotice } from './components/GraphicsNotice.tsx';
import { StaticSpread } from './components/StaticSpread.tsx';
import { BookStage } from './components/BookStage.tsx';
import { BottomBar } from './components/BottomBar.tsx';
import { CoverOverlay } from './components/CoverOverlay.tsx';
import { InteractiveTaskBanner } from './components/InteractiveTaskBanner.tsx';
import { ReadingOrchestrator } from './components/ReadingOrchestrator.tsx';
import { TopBar } from './components/TopBar.tsx';
import { isTurning, useReaderStore } from './store/useReaderStore.ts';

export function StageReader() {
  const [graphics, report] = useState<Graphics>('accelerated');
  const title = useReaderStore((s) => s.manifest.title);
  useEffect(() => {
    document.title = 'PaperStage — ' + title;
  }, [title]);
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const turning = useReaderStore(isTurning);
  const opening = useReaderStore((s) => s.coverOpenProgress < 1);
  const loadBookshelf = useReaderStore((s) => s.loadBookshelf);
  const selectBook = useReaderStore((s) => s.selectBook);
  const [shelf, setShelf] = useState(false);
  useEffect(() => {
    void loadBookshelf();
    const requested = new URLSearchParams(window.location.search).get('book')?.trim();
    if (
      requested &&
      /^[a-z0-9-]+$/.test(requested) &&
      requested !== 'pips-honey-picnic' &&
      requested !== useReaderStore.getState().activeBookSlug
    ) {
      // Every library title is a valid link, including those without a
      // separate narrated stage edition. Keep embedded editions self-contained.
      if (!('__paperStageAssets' in window) && order.includes(requested) && !findStageBookMeta(requested)) {
        window.location.replace('../#read/' + requested);
        return;
      }
      void selectBook(requested);
    }
  }, [loadBookshelf, selectBook]);
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (shelf || e.altKey || e.metaKey || e.ctrlKey) return;
      const s = useReaderStore.getState();
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (!s.isBookOpen) void s.openBook();
        else s.startNextTurn();
      } else if (e.key === 'ArrowLeft' && s.isBookOpen) {
        e.preventDefault();
        s.startPrevTurn();
      } else if (e.key === ' ' && !s.isBookOpen && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        void s.openBook();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shelf]);

  return (
    <>
      <GraphicsNotice key={graphics} mode={graphics} />
      <main
        data-graphics={graphics}
        data-opening={opening || undefined}
        data-turning={turning || undefined}
        className={isBookOpen ? 'reader opened' : 'reader'}
      >
        <ReadingOrchestrator />
        <div className="frame-slot" aria-hidden="true" />
        <div className="frame-slot opened" aria-hidden="true" />
        {graphics === 'static' ? <StaticSpread /> : <BookStage onGraphics={report} />}
        <TopBar shelf={() => setShelf(true)} />
        <CoverOverlay />
        {shelf && <Bookshelf onClose={() => setShelf(false)} />}
        {isBookOpen && (
          <>
            <InteractiveTaskBanner />
            <BottomBar />
          </>
        )}
      </main>
    </>
  );
}
