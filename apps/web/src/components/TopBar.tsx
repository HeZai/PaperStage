import { BookOpen, Hand, Sparkles, Volume2, Layers } from 'lucide-react';
import type { ReadingMode } from '@paperstage/schema';
import { useReaderStore } from '../store/useReaderStore.ts';

const MODE_OPTIONS: Array<{
  id: ReadingMode;
  label: string;
  icon: typeof BookOpen;
}> = [
  { id: 'auto-read', label: 'Auto-Read', icon: BookOpen },
  { id: 'point-and-read', label: 'Point & Read', icon: Hand },
  { id: 'interactive-task', label: 'Play & Explore', icon: Sparkles },
];

export function TopBar() {
  const manifest = useReaderStore((s) => s.manifest);
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const readingMode = useReaderStore((s) => s.readingMode);
  const setReadingMode = useReaderStore((s) => s.setReadingMode);
  const closeBook = useReaderStore((s) => s.closeBook);
  const activeWindow = useReaderStore((s) => s.activeWindow);
  const audioUnlocked = useReaderStore((s) => s.audioUnlocked);

  return (
    <header className="flex items-center justify-between gap-2 rounded-2xl bg-[#FFFAF0]/90 px-3.5 py-2 shadow-sm border border-[#E7D7BC] backdrop-blur-sm">
      {/* Left: Book Title & ORT Stage badge */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={closeBook}
          disabled={!isBookOpen}
          title={isBookOpen ? 'Back to Book Cover' : manifest.title}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F5E6CD] text-[#B86A28] shadow-xs transition hover:bg-[#EFD9B5] active:scale-95 disabled:opacity-60 cursor-pointer"
          aria-label="Book Cover"
        >
          <BookOpen className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="whitespace-nowrap text-base font-extrabold tracking-tight text-[#4A382B] xl:text-lg">
              {manifest.title}
            </h1>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-[#E8F0E5] px-2 py-0.5 text-xs font-bold text-[#4D6E4F]">
              ORT Stage {manifest.englishLevel.ortStage}
            </span>
          </div>
          <p className="whitespace-nowrap text-xs font-medium text-[#7C6655]">
            Ages {manifest.targetAge.min}–{manifest.targetAge.max} · {manifest.englishLevel.cefr}
          </p>
        </div>
      </div>

      {/* Center: Reading Mode Switcher */}
      <nav
        aria-label="Reading modes"
        className="flex shrink-0 items-center gap-1 rounded-xl bg-[#F4E9D6] p-1 border border-[#E5D5B8]"
      >
        {MODE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = readingMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setReadingMode(opt.id)}
              aria-pressed={active}
              className={`flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold transition xl:px-3 xl:text-sm cursor-pointer ${
                active
                  ? 'bg-[#FFFAF0] text-[#4A382B] shadow-xs ring-1 ring-[#E5954E]/40'
                  : 'text-[#7C6655] hover:text-[#4A382B]'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#E5954E]' : ''}`} />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: 3-Spread Memory Window & Audio Status */}
      <div className="hidden shrink-0 items-center gap-2 lg:flex">
        <div
          className="flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F5EDE0] px-2.5 py-1.5 text-xs font-semibold text-[#7C6655] border border-[#E7D7BC]"
          title="Active 3-spread GPU sliding window"
        >
          <Layers className="h-3.5 w-3.5 shrink-0 text-[#6F9272]" />
          <span>
            Window [{activeWindow.map((i) => i + 1).join(', ')}]
          </span>
        </div>

        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
            audioUnlocked
              ? 'bg-[#E8F0E5] border-[#C7DCC2] text-[#4D6E4F]'
              : 'bg-[#F5EDE0] border-[#E7D7BC] text-[#9A8573]'
          }`}
          title={audioUnlocked ? 'Web Audio Unlocked' : 'Tap Open Book to unlock audio'}
        >
          <Volume2 className="h-4 w-4" />
        </div>
      </div>
    </header>
  );
}
