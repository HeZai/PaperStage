import 'tailwindcss/index.css';
import { useEffect } from 'react';
import { BookStage } from './components/BookStage.tsx';
import { BottomBar } from './components/BottomBar.tsx';
import { CoverOverlay } from './components/CoverOverlay.tsx';
import { InteractiveTaskBanner } from './components/InteractiveTaskBanner.tsx';
import { ReadingOrchestrator } from './components/ReadingOrchestrator.tsx';
import { TopBar } from './components/TopBar.tsx';
import { useReaderStore } from './store/useReaderStore.ts';

export default function StageReader({ onExit }: { onExit: () => void }) {
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const openBook = useReaderStore((s) => s.openBook);
  const loadBookshelf = useReaderStore((s) => s.loadBookshelf);
  const startNextTurn = useReaderStore((s) => s.startNextTurn);
  const startPrevTurn = useReaderStore((s) => s.startPrevTurn);

  useEffect(() => {
    void loadBookshelf();
    return () => useReaderStore.getState().closeBook();
  }, [loadBookshelf]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit();
      else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (!isBookOpen) {
          void openBook();
        } else {
          startNextTurn();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (isBookOpen) {
          startPrevTurn();
        }
      } else if (e.key === ' ' && !isBookOpen && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        void openBook();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isBookOpen, onExit, openBook, startNextTurn, startPrevTurn]);

  return (
    <div className="safe-area-frame flex h-[100dvh] w-full flex-col gap-2.5 overflow-hidden bg-[#FAF5EB]">
      <ReadingOrchestrator />
      <TopBar onExit={onExit} />

      <main className="relative min-h-0 flex-1 overflow-hidden rounded-3xl border border-[#E7D7BC] bg-[#FAF5EB] shadow-inner">
        <BookStage />
        <InteractiveTaskBanner />
        <CoverOverlay />
      </main>

      <BottomBar />
    </div>
  );
}
