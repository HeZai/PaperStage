import { BookOpen, ArrowRight } from 'lucide-react';
import { useReaderStore } from '../store/useReaderStore.ts';

function Sprig() {
  return (
    <svg aria-hidden="true" viewBox="0 0 51 22" fill="currentColor">
      <path
        d="M48 14C32 15 13 11 3 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M17 10C9 11 4 9 1 3 8 3 14 5 17 10ZM28 13Q17 13 16 1 25 3 28 13ZM40 14Q30 14 30 5 38 6 40 14ZM26 13Q18 21 11 17 16 12 26 13ZM41 14Q33 24 25 20 30 14 41 14Z" />
    </svg>
  );
}

export function CoverOverlay() {
  const manifest = useReaderStore((s) => s.manifest);
  const hidden = useReaderStore((s) => s.isBookOpen && s.coverOpenProgress > 0.18);
  const openBook = useReaderStore((s) => s.openBook);
  const closing = useReaderStore((s) => s.coverOpenProgress > 0);
  const loading = useReaderStore((s) => s.isLoadingBook);
  if (hidden) return null;
  return (
    <div className="cover" data-testid="cover-overlay">
      <div className="lettering">
        <div className="kicker">
          <Sprig /> A Pop-Up Story <Sprig />
        </div>
        <h1 aria-label={manifest.title}>
          {manifest.id === 'pips-honey-picnic' ? (
            <>
              Pip’s <span>Honey</span> Picnic
            </>
          ) : (
            manifest.title
          )}
        </h1>
      </div>
      <button
        type="button"
        className="open"
        data-testid="open-book-button"
        onClick={() => void openBook()}
        disabled={loading || closing}
      >
        <BookOpen strokeWidth={2.5} /> {loading ? 'Loading…' : manifest.cover.ctaLabel}{' '}
        <ArrowRight strokeWidth={2.7} />
      </button>
    </div>
  );
}
