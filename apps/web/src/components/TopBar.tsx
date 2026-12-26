import { Award, BookOpen, Hand, Sparkles, Volume2, VolumeX, Layers } from 'lucide-react';
import type { ReadingMode } from '@paperstage/schema';
import { useReaderStore } from '../store/useReaderStore.ts';

const MODE_OPTIONS: Array<{
  id: ReadingMode;
  label: string;
  compact: string;
  icon: typeof BookOpen;
}> = [
  { id: 'auto-read', label: 'Auto-Read', compact: '朗读', icon: BookOpen },
  { id: 'point-and-read', label: 'Point & Read', compact: '点读', icon: Hand },
  { id: 'interactive-task', label: 'Play & Explore', compact: '探索', icon: Sparkles },
];

export function TopBar({ onExit }: { onExit: () => void }) {
  const manifest = useReaderStore((s) => s.manifest);
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const readingMode = useReaderStore((s) => s.readingMode);
  const setReadingMode = useReaderStore((s) => s.setReadingMode);
  const closeBook = useReaderStore((s) => s.closeBook);
  const activeWindow = useReaderStore((s) => s.activeWindow);
  const audioUnlocked = useReaderStore((s) => s.audioUnlocked);
  const isMuted = useReaderStore((s) => s.isMuted);
  const toggleMuted = useReaderStore((s) => s.toggleMuted);
  const taskStateBySpread = useReaderStore((s) => s.taskStateBySpread);

  const completedStars = Object.values(taskStateBySpread).filter((t) => t.completed).length;

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FFFAF0]/90 px-2 py-2 sm:px-3.5 shadow-sm border border-[#E7D7BC] backdrop-blur-sm">
      <button type="button" onClick={onExit} className="min-h-11 shrink-0 cursor-pointer rounded-xl bg-[#E5954E] px-3 font-bold text-white" aria-label="返回书架">‹ 书架</button>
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

        <div className="hidden min-w-0 lg:block">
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
        className="flex shrink-0 items-center gap-1 rounded-xl bg-[#F4E9D6] p-1 border border-[#E5D5B8] max-sm:order-last max-sm:w-full"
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
              aria-label={opt.label}
              data-testid={`mode-${opt.id}`}
              className={`flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold transition max-sm:flex-1 xl:px-3 xl:text-sm cursor-pointer ${
                active
                  ? 'bg-[#FFFAF0] text-[#4A382B] shadow-xs ring-1 ring-[#E5954E]/40'
                  : 'text-[#7C6655] hover:text-[#4A382B]'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#E5954E]' : ''}`} />
              <span className="max-sm:hidden">{opt.label}</span>
              <span className="sm:hidden">{opt.compact}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Stars, 3-Spread Memory Window & Mute/Unmute Toggle */}
      <div className="flex shrink-0 items-center gap-2">
        {completedStars > 0 && (
          <div
            className="hidden sm:flex items-center gap-1 whitespace-nowrap rounded-xl bg-[#FFF3D1] px-2.5 py-1.5 text-xs font-extrabold text-[#9A5D16] border border-[#F0D28B]"
            title="Completed Interactive Task Stars"
          >
            <Award className="h-3.5 w-3.5 text-[#D98824]" />
            <span>
              {completedStars}/{manifest.spreads.length}
            </span>
          </div>
        )}

        <div
          className="hidden 2xl:flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F5EDE0] px-2.5 py-1.5 text-xs font-semibold text-[#7C6655] border border-[#E7D7BC]"
          title="Active 3-spread GPU sliding window"
        >
          <Layers className="h-3.5 w-3.5 shrink-0 text-[#6F9272]" />
          <span>
            Window [{activeWindow.map((i) => i + 1).join(', ')}]
          </span>
        </div>

        <button
          type="button"
          onClick={toggleMuted}
          aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
          aria-pressed={isMuted}
          data-testid="mute-toggle-button"
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition active:scale-95 cursor-pointer ${
            isMuted
              ? 'bg-[#F8E2DC] border-[#E7B6A8] text-[#A84A32]'
              : audioUnlocked
                ? 'bg-[#E8F0E5] border-[#C7DCC2] text-[#4D6E4F] hover:bg-[#DCE9D7]'
                : 'bg-[#F5EDE0] border-[#E7D7BC] text-[#7C6655] hover:bg-[#ECE0CC]'
          }`}
          title={
            isMuted
              ? 'Audio Muted (Tap to Unmute)'
              : audioUnlocked
                ? 'Web Audio Active (Tap to Mute)'
                : 'Tap to Mute / Unmute'
          }
        >
          {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}
