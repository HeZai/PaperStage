import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { useReaderStore } from '../store/useReaderStore.ts';

export function BottomBar() {
  const manifest = useReaderStore((s) => s.manifest);
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const currentSpreadIndex = useReaderStore((s) => s.currentSpreadIndex);
  const turnState = useReaderStore((s) => s.turnState);
  const readingMode = useReaderStore((s) => s.readingMode);
  const selectedWordIndex = useReaderStore((s) => s.selectedWordIndex);
  const activeSentenceId = useReaderStore((s) => s.activeSentenceId);
  const activeWordIndex = useReaderStore((s) => s.activeWordIndex);
  const timelineStatus = useReaderStore((s) => s.timelineStatus);
  const autoReadPaused = useReaderStore((s) => s.autoReadPaused);
  const toggleAutoReadPause = useReaderStore((s) => s.toggleAutoReadPause);
  const replayCurrentSpread = useReaderStore((s) => s.replayCurrentSpread);
  const requestSentencePlayback = useReaderStore((s) => s.requestSentencePlayback);
  const requestWordPlayback = useReaderStore((s) => s.requestWordPlayback);
  const startPrevTurn = useReaderStore((s) => s.startPrevTurn);
  const startNextTurn = useReaderStore((s) => s.startNextTurn);
  const jumpToSpread = useReaderStore((s) => s.jumpToSpread);

  const spread = manifest.spreads[currentSpreadIndex];
  const sentence =
    spread?.sentences.find((s) => s.id === activeSentenceId) ?? spread?.sentences[0];
  const totalSpreads = manifest.spreads.length;
  const canGoPrev = isBookOpen && !turnState.active && currentSpreadIndex > 0;
  const canGoNext = isBookOpen && !turnState.active && currentSpreadIndex < totalSpreads - 1;

  return (
    <footer className="flex items-center justify-between gap-1 sm:gap-3 rounded-2xl bg-[#FFFAF0]/92 px-1 sm:px-4 py-2.5 shadow-sm border border-[#E7D7BC] backdrop-blur-sm">
      {/* Previous Page Button (child-friendly >= 52px touch target) */}
      <button
        type="button"
        onClick={startPrevTurn}
        disabled={!canGoPrev}
        aria-label="Previous spread"
        data-testid="prev-spread-button"
        className="flex h-[52px] min-w-[52px] shrink-0 items-center justify-center gap-1 rounded-xl bg-[#F4E8D3] px-3 text-sm font-bold text-[#4A382B] transition hover:bg-[#EBD9BA] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
      >
        <ChevronLeft className="h-6 w-6" />
        <span className="hidden sm:inline">Prev</span>
      </button>

      {/* Center: Playback controls + Karaoke Word Pills + Spread Dots */}
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1.5">
        {isBookOpen && sentence ? (
          <>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {/* Auto-Read Play/Pause & Replay controls */}
              {readingMode === 'auto-read' && (
                <div className="mr-1 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={toggleAutoReadPause}
                    aria-label={autoReadPaused ? 'Resume Auto-Read' : 'Pause Auto-Read'}
                    data-testid="autoread-play-pause"
                    className="flex h-8 items-center gap-1 rounded-xl bg-[#E5954E] px-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#D4823B] active:scale-95 cursor-pointer"
                  >
                    {autoReadPaused ? (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>Play</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        <span>Pause</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={replayCurrentSpread}
                    aria-label="Replay spread"
                    data-testid="autoread-replay"
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F4E8D3] text-[#4A382B] transition hover:bg-[#EBD9BA] active:scale-95 cursor-pointer"
                    title="Replay spread narration"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Point-and-Read & Interactive Task full-sentence speaker button */}
              {readingMode !== 'auto-read' && (
                <button
                  type="button"
                  onClick={() => requestSentencePlayback(sentence.id)}
                  aria-label="Read full sentence"
                  data-testid="read-sentence-button"
                  className="mr-1 flex h-8 items-center gap-1 rounded-xl bg-[#E8F0E5] px-2.5 text-xs font-extrabold text-[#4D6E4F] border border-[#C7DCC2] transition hover:bg-[#DCE9D7] active:scale-95 cursor-pointer"
                  title="Read full sentence aloud"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Read</span>
                </button>
              )}

              {/* Real-time warm honey-gold karaoke word pills */}
              <div
                className="flex flex-wrap items-center justify-center gap-1"
                data-testid="sentence-words"
              >
                {sentence.words.map((w, idx) => {
                  const isKaraokeActive = activeWordIndex === idx;
                  const isSelected = !isKaraokeActive && selectedWordIndex === idx;
                  return (
                    <button
                      key={`${sentence.id}-${idx}`}
                      type="button"
                      onClick={() => requestWordPlayback(w.word, idx)}
                      data-karaoke-active={isKaraokeActive ? 'true' : 'false'}
                      className={`rounded-xl px-2 py-0.5 text-sm font-bold transition md:text-base cursor-pointer ${
                        isKaraokeActive
                          ? 'bg-[#F2B84B] text-[#3F2912] ring-2 ring-[#E5954E] shadow-xs scale-105'
                          : isSelected
                            ? 'bg-[#E5954E] text-white shadow-xs scale-105'
                            : w.isTargetVocabulary
                              ? 'bg-[#F8E9CF] text-[#4A382B] hover:bg-[#F2DCBA]'
                              : 'text-[#4A382B] hover:bg-[#F4E9D6]'
                      }`}
                    >
                      {w.word}
                    </button>
                  );
                })}
              </div>
            </div>

            {readingMode === 'auto-read' && timelineStatus === 'waiting-repeat' && (
              <span
                className="rounded-full bg-[#FFF3D1] px-3 py-0.5 text-xs font-extrabold text-[#9A5D16] border border-[#F0D28B]"
                data-testid="repeat-after-me-pill"
              >
                Your turn! Repeat aloud...
              </span>
            )}
          </>
        ) : (
          <p className="text-sm font-semibold text-[#7C6655] md:text-base">
            Tap <strong className="text-[#B86A28]">Open Book</strong> to start reading with Pip!
          </p>
        )}

        {/* Spread Progress Dots */}
        <div className="flex flex-wrap justify-center items-center gap-1 sm:gap-2 pt-0.5" role="tablist" aria-label="Book spreads">
          {manifest.spreads.map((sp, i) => {
            const active = isBookOpen && i === currentSpreadIndex;
            return (
              <button
                key={sp.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Spread ${i + 1}: ${sp.title}`}
                onClick={() => jumpToSpread(i)}
                className={`h-2.5 rounded-full transition-all cursor-pointer ${
                  active
                    ? 'w-7 bg-[#E5954E]'
                    : 'w-2.5 bg-[#DECBA9] hover:bg-[#CFAF7E]'
                }`}
              />
            );
          })}
          <span className="ml-1.5 text-xs font-bold text-[#8A7360]">
            {isBookOpen ? `${currentSpreadIndex + 1} / ${totalSpreads}` : 'Cover'}
          </span>
        </div>
      </div>

      {/* Next Page Button */}
      <button
        type="button"
        onClick={startNextTurn}
        disabled={!canGoNext}
        aria-label="Next spread"
        data-testid="next-spread-button"
        className="flex h-[52px] min-w-[52px] shrink-0 items-center justify-center gap-1 rounded-xl bg-[#E5954E] px-3 text-sm font-bold text-[#FFFDF9] shadow-xs transition hover:bg-[#D4823B] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
      >
        <span className="hidden sm:inline">Next</span>
        <ChevronRight className="h-6 w-6" />
      </button>
    </footer>
  );
}
