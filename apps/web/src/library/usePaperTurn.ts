import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { createThreeTurn, type ThreeTurn } from './threeTurn.ts';
import { captureLeaves, turnPainter, type Leaves } from './turnSurface.ts';

function enabled(book: HTMLElement) {
  // Raised books turn their own leaves on the same 3D volume.
  return !book.querySelector('.picture-page[data-raised=true]') && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce), (max-height: 580px)').matches;
}

/** A short-lived visual layer. A second turn, interruption or media query
 * change discards it immediately, with no timers left to advance the book. */
export function usePaperTurn(index: number, total: number, setIndex: (value: number) => void, accelerated: boolean) {
  const book = useRef<HTMLElement>(null);
  const layer = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ThreeTurn | null | undefined>(undefined);
  useEffect(() => {
    // Warm up shaders in spare time on two-page layouts. An immediate turn
    // still initialises synchronously, including browsers without idle callbacks.
    const idle = window.requestIdleCallback?.(() => {
      if (renderer.current === undefined && book.current && enabled(book.current) && getComputedStyle(book.current).display === 'grid') {
        renderer.current = createThreeTurn(accelerated) ?? null;
      }
    });
    return () => {
      window.cancelIdleCallback?.(idle);
      renderer.current?.dispose();
      renderer.current = undefined;
    };
  }, [accelerated]);
  const pending = useRef<{ from: Leaves; backwards: boolean } | null>(null);

  const turn = useCallback((next: number) => {
    pending.current = null;
    if (next !== index && next < total && book.current && enabled(book.current)) {
      const from = captureLeaves(book.current, accelerated);
      if (from) pending.current = { from, backwards: next < index };
    }
    setIndex(next);
  }, [index, total, setIndex, accelerated]);

  useLayoutEffect(() => {
    const canvas = layer.current;
    const old = pending.current;
    pending.current = null;
    if (!canvas || !old || !book.current || !enabled(book.current)) return;
    const to = captureLeaves(book.current, accelerated);
    if (!to || Math.abs(to.height - old.from.height) > to.height * .25) return;
    if (renderer.current === undefined) renderer.current = createThreeTurn(accelerated) ?? null;
    const gpu = renderer.current;
    const paint = turnPainter(canvas, old.from, to, old.backwards, gpu ?? undefined);
    if (!paint) return;
    let frame = 0;
    let cancelled = false;
    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      gpu?.release();
      cancelAnimationFrame(frame);
      canvas.hidden = true;
      canvas.width = canvas.height = 0;
      window.removeEventListener('resize', cancel);
      window.removeEventListener('pointerdown', cancel);
      document.removeEventListener('visibilitychange', cancel);
    };
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let start: number;
    const tick = (time: number) => {
      const t = Math.max(0, (time - start) / (gpu ? 650 : 510));
      if (t >= 1 || motion.matches || document.querySelector('dialog[open]')) { cancel(); return }
      const eased = t * t * (3 - 2 * t);
      paint(gpu ? .28 * t + .72 * eased : eased);
      frame = requestAnimationFrame(tick);
    };
    window.addEventListener('resize', cancel);
    window.addEventListener('pointerdown', cancel);
    document.addEventListener('visibilitychange', cancel);
    canvas.dataset.turn = old.backwards ? 'back' : 'next';
    canvas.hidden = false;
    paint(0);
    start = performance.now();
    frame = requestAnimationFrame(tick);
    return cancel;
  }, [index, accelerated]);

  return { book, layer, turn };
}
