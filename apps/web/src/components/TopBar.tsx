import { useEffect, useState } from 'react';
import { ModeChooser } from './ModeChooser.tsx';
import { Star, BookOpen, LibraryBig, Maximize, Minimize, Volume2, VolumeX } from 'lucide-react';
import { isTurning, useReaderStore } from '../store/useReaderStore.ts';

export function TopBar({ shelf }: { shelf: () => void }) {
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const stars = useReaderStore((s) => Object.values(s.taskStateBySpread).filter((t) => t.completed).length);
  const busy = useReaderStore(isTurning);
  const closeBook = useReaderStore((s) => s.closeBook);
  const muted = useReaderStore((s) => s.isMuted);
  const toggleMuted = useReaderStore((s) => s.toggleMuted);
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  return (
    <header className="top">
      <div className="actions">
        <button
          type="button"
          aria-label={isBookOpen ? 'Book Cover' : 'Bookshelf'}
          className="paper-button shelf"
          disabled={busy}
          onClick={isBookOpen ? () => closeBook() : shelf}
        >
          {isBookOpen ? <BookOpen /> : <LibraryBig />}
          <span>{isBookOpen ? 'Cover' : 'Bookshelf'}</span>
        </button>
        {isBookOpen && <ModeChooser />}
      </div>
      <div className="actions">
        {isBookOpen && stars > 0 && (
          <span className="stars" aria-label={stars + (stars === 1 ? ' star earned' : ' stars earned')}>
            <Star key={stars} fill="currentColor" />
            {stars}
          </span>
        )}
        <button
          type="button"
          className="paper-button"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          aria-pressed={muted}
          data-testid="mute-toggle-button"
          onClick={toggleMuted}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        {document.fullscreenEnabled && (
          <button
            type="button"
            className="paper-button"
            aria-label={full ? 'Exit fullscreen' : 'Enter fullscreen'}
            onClick={() =>
              void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(
                () => setFull(!!document.fullscreenElement),
              )
            }
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        )}
      </div>
    </header>
  );
}
