import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isTurning, useReaderStore } from '../store/useReaderStore.ts';
import { ArrowLeft, BookOpen, RotateCcw } from 'lucide-react';
import type { Theatre, PageStatus } from '../engine/paper/theatre.ts';
import { mountBook, type Graphics } from '../engine/paper/display.ts';
import type { Diorama } from '../engine/paper/diorama.ts';
import { activate, isTaskTarget } from '../engine/paper/actions.ts';
import { usePaperGestures } from './usePaperGestures.ts';

export function BookStage({ onGraphics }: { onGraphics: (mode: Graphics) => void }) {
  const manifest = useReaderStore((s) => s.manifest);
  const host = useRef<HTMLDivElement>(null);
  const runtime = useRef<Theatre>(null);
  const [status, report] = useState<PageStatus>('loading');
  const [set, show] = useState<Diorama | null>(null);
  const [waiting, wait] = useState(false);
  const pending = useReaderStore(isTurning);
  useEffect(() => {
    if (status !== 'loading' || !pending) {
      wait(false);
      return;
    }
    const timer = setTimeout(() => wait(true), 900);
    return () => clearTimeout(timer);
  }, [status, pending]);
  useLayoutEffect(() => {
    show(null);
    report('loading');
    return mountBook(
      host.current!,
      manifest,
      show,
      (engine) => {
        runtime.current = engine;
      },
      report,
      onGraphics,
    );
  }, [manifest, onGraphics]);
  useLayoutEffect(() => {
    if (set && set === runtime.current?.current) runtime.current.updateAnchors(set);
  }, [set]);
  const events = usePaperGestures(runtime);
  const task = useReaderStore((s) => s.readingMode === 'interactive-task');
  const progress = useReaderStore((s) => set?.spread && s.taskStateBySpread[set.spread.id]);
  const controls = useReaderStore((s) => s.mechanismProgress);
  const back = pending && (
    <button type="button" className="paper-button" onClick={() => runtime.current?.returnToSource()}>
      <ArrowLeft aria-hidden />
      Go back
    </button>
  );
  return (
    <>
      <div ref={host} data-testid="book-stage" className="stage" aria-busy={status === 'loading'} {...events}>
        {set &&
          [...set.handles.values()].map((handle) => {
            const mark = task && !progress?.completed && isTaskTarget(set, handle);
            const { mechanism: m } = handle;
            const toggle = m && (m.type !== 'wheel' || handle.halfTurn);
            return (
              <button
                type="button"
                aria-pressed={toggle ? (controls[m.id] ?? 0) > 0.5 : undefined}
                className={`piece${mark ? ' marked' : ''}${progress && !progress.completed ? ' hinted' : ''}`}
                data-piece={handle.id}
                data-hotspot={handle.hotspot?.id}
                data-kind={handle.mechanism?.type ?? (handle.character ? 'character' : 'prop')}
                data-value={handle.mechanism ? (controls[handle.mechanism.id] ?? 0) : undefined}
                aria-label={handle.label}
                key={handle.id}
                onClick={(e) => {
                  if (e.detail === 0) activate(set, handle);
                }}
              />
            );
          })}
      </div>
      {status === 'loading' && (
        <div className={'press-status preparing' + (waiting ? ' waiting' : '')} role="status">
          <span>
            <BookOpen aria-hidden />
            Preparing the page…
          </span>
          {waiting && back}
        </div>
      )}
      {status === 'error' && (
        <div className="press-status" role="alert">
          <span>This page could not load.</span>
          <button type="button" className="paper-button" onClick={() => runtime.current?.retry()}>
            <RotateCcw aria-hidden />
            Try again
          </button>
          {back}
        </div>
      )}
    </>
  );
}
