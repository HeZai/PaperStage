import { BookCheck, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import { wordMatchesTarget } from '../engine/readingModes/index.ts';
import { isTurning, useReaderStore } from '../store/useReaderStore.ts';

export function BottomBar() {
  const manifest = useReaderStore((s) => s.manifest);
  const index = useReaderStore((s) => s.currentSpreadIndex);
  const busy = useReaderStore(isTurning);
  const mode = useReaderStore((s) => s.readingMode);
  const selected = useReaderStore((s) => s.selectedWordIndex);
  const word = useReaderStore((s) => s.activeWordIndex);
  const sentenceId = useReaderStore((s) => s.activeSentenceId);
  const status = useReaderStore((s) => s.timelineStatus);
  const paused = useReaderStore((s) => s.autoReadPaused);
  const {
    requestSentencePlayback,
    requestWordPlayback,
    startNextTurn,
    startPrevTurn,
    closeBook,
    turnTo,
    toggleAutoReadPause,
    replayCurrentSpread,
  } = useReaderStore.getState();
  const spread = manifest.spreads[index]!;
  const feedback = useReaderStore((s) => s.taskStateBySpread[spread.id]);
  const search =
    spread.interactiveTask?.kind === 'find-word' && mode === 'interactive-task' && !feedback?.completed;
  const count = manifest.spreads.length;
  const last = index === count - 1;
  const auto = mode === 'auto-read';
  const finished = auto && status === 'completed' && last;
  let globalIndex = 0;
  return (
    <>
      <button
        type="button"
        onClick={startPrevTurn}
        disabled={busy || index === 0}
        aria-label="Previous spread"
        data-testid="prev-spread-button"
        className="paper-button side prev"
      >
        <ChevronLeft />
      </button>
      <button
        type="button"
        onClick={last ? () => closeBook(true) : startNextTurn}
        disabled={busy}
        aria-label={last ? 'Finish book' : 'Next spread'}
        data-testid="next-spread-button"
        className="paper-button side next"
      >
        {last ? <BookCheck /> : <ChevronRight />}
      </button>
      <footer className="reading">
        <div className="line" key={spread.id}>
          {auto ? (
            <button
              className="sound"
              type="button"
              data-testid="autoread-play-pause"
              aria-label={
                finished ? 'Read from the beginning' : paused ? 'Resume Auto-Read' : 'Pause Auto-Read'
              }
              disabled={busy}
              onClick={
                finished ? () => (count === 1 ? replayCurrentSpread() : turnTo(0)) : toggleAutoReadPause
              }
            >
              {finished || paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
            </button>
          ) : (
            <button
              className="sound"
              type="button"
              data-testid="read-sentence-button"
              disabled={busy}
              aria-label="Read full sentence"
              onClick={requestSentencePlayback}
            >
              <Volume2 />
            </button>
          )}
          <div className="words" data-testid="sentence-words">
            {spread.sentences.map((sentence) =>
              sentence.words.map((w, i) => {
                const at = globalIndex++;
                const match = search && wordMatchesTarget(w.word, spread.interactiveTask!.targetIds);
                const active = word === i && sentenceId === sentence.id;
                return (
                  <button
                    type="button"
                    disabled={busy}
                    data-word={w.word}
                    data-match={match || undefined}
                    data-hint={(match && feedback && !feedback.completed) || undefined}
                    data-karaoke-active={active}
                    className={active ? 'lit' : selected === at ? 'selected' : undefined}
                    key={sentence.id + '-' + i}
                    onClick={() => requestWordPlayback(w.word, at)}
                  >
                    {w.word}
                  </button>
                );
              }),
            )}
          </div>
          {auto && (
            <button
              className="replay"
              type="button"
              data-testid="autoread-replay"
              disabled={busy}
              aria-label="Replay spread"
              onClick={replayCurrentSpread}
            >
              <RotateCcw />
            </button>
          )}
        </div>
        <nav aria-label="Book spreads" className="pagination">
          {manifest.spreads.map((s, i) => (
            <button
              type="button"
              aria-current={index === i ? 'page' : undefined}
              key={s.id}
              disabled={busy}
              title={s.title}
              aria-label={`Spread ${i + 1}: ${s.title.replace(/^\d+\.\s*/, '')}`}
              onClick={() => turnTo(i)}
            >
              <span />
            </button>
          ))}
          <span className="page-number">
            {index + 1} / {count}
          </span>
        </nav>
      </footer>
    </>
  );
}
