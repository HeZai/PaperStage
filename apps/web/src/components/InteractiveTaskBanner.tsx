import { Award, CheckCircle2, Sparkles, Volume2 } from 'lucide-react';
import { useReaderStore } from '../store/useReaderStore.ts';

/**
 * Overlays cleanly inside `<main>` above the 3D stage:
 * 1. In `interactive-task` mode: friendly English listening prompt banner with "Replay Prompt"
 *    speaker button, completion star badge, celebratory sparkle/star burst on success, and
 *    gentle golden hint message on wrong tap.
 * 2. Across reading modes: floating English vocabulary pill / character speech bubble on tap.
 */
export function InteractiveTaskBanner() {
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const readingMode = useReaderStore((s) => s.readingMode);
  const currentSpreadIndex = useReaderStore((s) => s.currentSpreadIndex);
  const manifest = useReaderStore((s) => s.manifest);
  const taskStateBySpread = useReaderStore((s) => s.taskStateBySpread);
  const activeFloatingBadge = useReaderStore((s) => s.activeFloatingBadge);
  const requestPromptReplay = useReaderStore((s) => s.requestPromptReplay);

  if (!isBookOpen) return null;

  const spread = manifest.spreads[currentSpreadIndex];
  const task = spread?.interactiveTask;
  const taskProgress = spread ? taskStateBySpread[spread.id] : undefined;

  return (
    <>
      {/* Interactive Task Prompt & Feedback Banner */}
      {readingMode === 'interactive-task' && task && (
        <div
          className="pointer-events-none absolute top-3 left-1/2 z-10 flex w-[min(92%,640px)] -translate-x-1/2 flex-col items-center gap-2"
          data-testid="interactive-task-banner"
        >
          <div
            className={`pointer-events-auto flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 shadow-md backdrop-blur-md transition ${
              taskProgress?.completed
                ? 'border-[#9EC49E] bg-[#EEF7EC]/95 text-[#375639]'
                : taskProgress?.feedbackKind === 'hint'
                  ? 'border-[#E8B858] bg-[#FFF8E4]/95 text-[#6A4A18]'
                  : 'border-[#E5D3B3] bg-[#FFFAF0]/95 text-[#4A382B]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {taskProgress?.completed ? (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#6F9272] text-white shadow-xs">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F5E2BD] text-[#B86A28]">
                  <Sparkles className="h-5 w-5" />
                </div>
              )}

              <div className="min-w-0">
                <p className="text-sm font-extrabold leading-snug md:text-base">
                  {taskProgress?.completed
                    ? taskProgress.feedbackMessage
                    : task.promptText}
                </p>
                {taskProgress?.feedbackKind === 'hint' && !taskProgress.completed && (
                  <p className="text-xs font-bold text-[#B86A28]">
                    Look for the golden glow and try again!
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {taskProgress?.completed && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-[#6F9272] px-2.5 py-1 text-xs font-extrabold text-white"
                  data-testid="task-complete-badge"
                >
                  <Award className="h-3.5 w-3.5" />
                  <span>Star!</span>
                </span>
              )}

              <button
                type="button"
                onClick={requestPromptReplay}
                aria-label="Replay Prompt"
                data-testid="replay-prompt-button"
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E5954E] px-3 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#D4823B] active:scale-95 cursor-pointer"
              >
                <Volume2 className="h-4 w-4" />
                <span className="hidden sm:inline">Replay Prompt</span>
              </button>
            </div>
          </div>

          {/* Celebratory sparkle / star burst pill on task success */}
          {taskProgress?.completed && (
            <div
              key={taskProgress.celebrationToken}
              className="pointer-events-none flex items-center gap-2 rounded-full border border-[#F2C55C] bg-[#FFF8DF]/95 px-4 py-1 text-xs font-extrabold text-[#9A5D16] shadow-sm animate-bounce"
              data-testid="celebration-burst"
            >
              <span>★</span>
              <span>Wonderful job! Spread Star Unlocked!</span>
              <span>★</span>
            </div>
          )}
        </div>
      )}

      {/* Floating English Vocabulary / Character Dialogue Pill */}
      {activeFloatingBadge && (
        <div
          key={activeFloatingBadge.token}
          className="pointer-events-none absolute bottom-10 left-1/2 z-10 -translate-x-1/2"
          data-testid="floating-vocab-pill"
        >
          <div className="flex items-center gap-2 rounded-2xl border-2 border-[#E5954E]/70 bg-[#FFFAF0]/96 px-4 py-2 text-[#4A382B] shadow-lg backdrop-blur-sm">
            <Volume2 className="h-4 w-4 shrink-0 text-[#E5954E]" />
            <div className="flex flex-col">
              <span className="text-base font-black tracking-tight text-[#4A382B]">
                {activeFloatingBadge.kind === 'vocab'
                  ? activeFloatingBadge.title
                  : `"${activeFloatingBadge.title}"`}
              </span>
              {activeFloatingBadge.subtitle && (
                <span className="text-[11px] font-bold text-[#8A6D53]">
                  {activeFloatingBadge.subtitle}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
