import { Star, Volume2 } from 'lucide-react';
import { useReaderStore } from '../store/useReaderStore.ts';

export function InteractiveTaskBanner() {
  const spread = useReaderStore((s) => s.manifest.spreads[s.currentSpreadIndex]!);
  const mode = useReaderStore((s) => s.readingMode);
  const progress = useReaderStore((s) => s.taskStateBySpread[spread.id]);
  const badge = useReaderStore((s) => s.activeFloatingBadge);
  const replay = useReaderStore((s) => s.requestPromptReplay);
  const waiting = useReaderStore((s) => s.timelineStatus === 'waiting-repeat');
  const task = mode === 'interactive-task' ? spread.interactiveTask : undefined;
  return (
    <>
      <div className="chapter" key={spread.id}>
        <h1>{spread.title.replace(/^\d+\.\s*/, '')}</h1>
        {task && (
          <div aria-live="polite" data-testid="interactive-task-banner" className="prompt">
            {progress?.completed ? (
              <span className="earned" data-testid="task-complete-badge">
                <Star fill="currentColor" />
                {progress.feedbackMessage}
              </span>
            ) : (
              <button
                type="button"
                onClick={replay}
                data-testid="replay-prompt-button"
                aria-label="Replay Prompt"
              >
                <Volume2 />
                {progress?.feedbackMessage ?? task.promptText}
              </button>
            )}
          </div>
        )}
        {mode === 'auto-read' && (
          <div className="prompt repeat" aria-live="polite">
            {waiting && <span data-testid="repeat-after-me-pill">Your turn!</span>}
          </div>
        )}
      </div>
      {badge && (
        <div key={badge.token} className="badge" role="status" data-testid="floating-vocab-pill">
          {badge.subtitle && <strong>{badge.subtitle}</strong>}
          <span>{badge.title}</span>
        </div>
      )}
    </>
  );
}
