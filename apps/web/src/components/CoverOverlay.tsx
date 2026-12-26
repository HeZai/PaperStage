import { BookOpen, Sparkles } from 'lucide-react';
import { useReaderStore } from '../store/useReaderStore.ts';

export function CoverOverlay() {
  const manifest = useReaderStore((s) => s.manifest);
  const availableBooks = useReaderStore((s) => s.availableBooks).filter((book) => !book.summary);
  const activeBookSlug = useReaderStore((s) => s.activeBookSlug);
  const isLoadingBook = useReaderStore((s) => s.isLoadingBook);
  const selectBook = useReaderStore((s) => s.selectBook);
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const openBook = useReaderStore((s) => s.openBook);

  if (isBookOpen) {
    return null;
  }

  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center p-2 sm:p-6 pointer-events-none"
      data-testid="cover-overlay"
    >
      <div className="pointer-events-auto flex max-h-full overflow-auto max-w-md flex-col items-center rounded-3xl bg-[#FFFAF0]/92 px-4 py-4 sm:px-8 sm:py-7 text-center shadow-xl border-2 border-[#E7D3B3] backdrop-blur-md">
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#F5E4C8] px-3.5 py-1 text-xs font-bold text-[#9C5C24]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>3D Pop-Up Picture Book · ORT Stage {manifest.englishLevel.ortStage}</span>
        </div>

        <h2 className="text-3xl font-black tracking-tight text-[#4A382B] md:text-4xl">
          {manifest.cover.title}
        </h2>

        {manifest.cover.subtitle && (
          <p className="mt-2 text-sm font-medium text-[#7C6655] md:text-base">
            {manifest.cover.subtitle}
          </p>
        )}

        <p className="mt-1 text-xs font-semibold text-[#9A816B]">
          By {manifest.author} · {manifest.spreads.length} Pop-Up Spreads
        </p>

        {availableBooks.length > 1 && (
          <div
            className="mt-4 flex flex-wrap items-center justify-center gap-1.5"
            data-testid="bookshelf-selector"
          >
            {availableBooks.map((book) => {
              const selected = book.slug === activeBookSlug;
              return (
                <button
                  key={book.slug}
                  type="button"
                  disabled={isLoadingBook}
                  onClick={() => void selectBook(book.slug)}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    selected
                      ? 'bg-[#6F9272] text-[#FFFDF9] shadow-xs'
                      : 'bg-[#F3E7D3] text-[#6E5643] hover:bg-[#EAD8BA]'
                  }`}
                >
                  {book.source === 'generated' ? `AI: ${book.title}` : `Demo: ${book.title}`}
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => void openBook()}
          disabled={isLoadingBook}
          className="mt-6 flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl bg-[#E5954E] px-8 py-3.5 text-lg font-extrabold text-[#FFFDF9] shadow-md transition hover:bg-[#D4823B] active:scale-95 focus:outline-none focus:ring-4 focus:ring-[#E5954E]/40 cursor-pointer disabled:opacity-60"
          data-testid="open-book-button"
        >
          <BookOpen className="h-5 w-5" />
          <span>{isLoadingBook ? 'Loading Book...' : manifest.cover.ctaLabel}</span>
        </button>
      </div>
    </div>
  );
}
