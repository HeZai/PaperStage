import { useEffect, useRef } from 'react';
import { Check, X, BookOpen } from 'lucide-react';
import { useReaderStore } from '../store/useReaderStore.ts';
import { BUNDLED_BOOK_SLUG } from '../data/bookLoader.ts';

/** 计算十六进制背景色感知亮度，用于自动切换深浅卡片字体以保证高对比度 */
function isDarkCover(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 152;
}

export function Bookshelf({ onClose }: { onClose: () => void }) {
  const books = useReaderStore((s) => s.availableBooks);
  const active = useReaderStore((s) => s.activeBookSlug);
  const failed = useReaderStore((s) => s.failedBook);
  const loading = useReaderStore((s) => s.isLoadingBook);
  const selectBook = useReaderStore((s) => s.selectBook);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const box = dialog.current!;
    box.showModal();
    return () => box.close();
  }, []);
  return (
    <dialog
      aria-label="Bookshelf"
      ref={dialog}
      className="bookshelf"
      data-testid="bookshelf-selector"
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
      onCancel={onClose}
    >
      <section>
        <h2>Bookshelf</h2>
        {location.protocol.startsWith('http') && (
          <a href="/#library" className="library-return">Back to Little Fox Library</a>
        )}
        {failed && <p role="alert">This book could not open. Try again or choose another.</p>}
        <button className="close" type="button" onClick={onClose} aria-label="Close bookshelf">
          <X />
        </button>
        <div className="collection">
          {books.map((b) => (
            <button
              type="button"
              key={b.slug}
              className="binding"
              data-book={b.slug}
              data-tone={isDarkCover(b.coverColor) ? 'dark' : 'light'}
              aria-pressed={active === b.slug}
              aria-label={b.title}
              disabled={loading}
              style={{ backgroundColor: b.coverColor }}
              onClick={async () => {
                await selectBook(b.slug);
                if (useReaderStore.getState().activeBookSlug === b.slug) onClose();
              }}
            >
              <span>{b.title}</span>
              {b.slug === BUNDLED_BOOK_SLUG ? <i className="mini-pip" /> : <BookOpen strokeWidth={1.5} />}
              <small className="binding-meta">{b.spreadCount} pages</small>
              {active === b.slug && (
                <i className="chosen">
                  <Check />
                </i>
              )}
            </button>
          ))}
        </div>
      </section>
    </dialog>
  );
}
