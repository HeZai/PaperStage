import workerUrl from './press.worker.ts?worker&url';
import { resource } from '../../data/stageResource.ts';
import type { BookManifest } from '@paperstage/schema';
import { PrintRun, type PrintedScene, recycle } from './printRun.ts';

/**
 * One job at a time bounds transient memory and lets a new destination take
 * priority over speculative neighbours. Browsers without offscreen rendering
 * can run the same printing instructions locally.
 */
export class Press {
  private worker?: Worker;
  private local = new PrintRun();
  private printing?: number;
  private cancelled = false;
  private queue: number[] = [];
  private disposed = false;
  private active: number[] = [];

  constructor(
    private book: BookManifest,
    private receive: (result: PrintedScene) => void,
    private fail: (index: number, error: string) => void,
  ) {
    if (
      typeof Worker !== 'undefined' &&
      typeof OffscreenCanvas !== 'undefined' &&
      typeof createImageBitmap === 'function'
    ) {
      try {
        const url = resource(workerUrl);
        // The portable edition bundles the worker as an IIFE. A classic
        // blob worker also runs in a file document with an opaque origin.
        this.worker = new Worker(url, { type: url.startsWith('blob:') ? 'classic' : 'module' });
        if (url.startsWith('blob:')) {
          const { __paperStageSheets } = globalThis as typeof globalThis & {
            __paperStageSheets?: Record<string, Blob>;
          };
          if (__paperStageSheets) this.worker.postMessage({ sheets: __paperStageSheets });
        }
        this.worker.onmessage = (e: MessageEvent<PrintedScene | { index: number; error: string }>) =>
          this.complete(e.data);
        this.worker.onerror = (e) => {
          e.preventDefault();
          this.fallback();
        };
      } catch {
        this.worker = undefined;
      }
    }
  }

  get mode() {
    return this.worker ? 'worker' : 'local';
  }

  schedule(active: Set<number>, ready: Map<number, unknown>) {
    this.active = [...active];
    this.queue = this.active.filter((i) => !ready.has(i));
    if (this.printing !== undefined && !active.has(this.printing) && !this.cancelled) {
      // A jump across the book takes precedence over a slow speculative load.
      this.cancelled = true;
      if (this.worker) this.worker.postMessage('cancel');
      else this.local.cancel();
    }
    this.next();
  }

  private next() {
    if (this.disposed || this.printing !== undefined || !this.queue.length) return;
    const index = this.queue[0]!;
    const job = { book: this.book, index, active: this.active };
    this.printing = index;
    if (this.worker) this.worker.postMessage(job);
    else
      void this.local
        .run(job)
        .then((run) => this.complete(run))
        .catch((error) => this.complete({ index, error: String(error) }));
  }

  private complete(run: PrintedScene | { index: number; error: string }) {
    this.printing = undefined;
    if (this.disposed || this.cancelled) {
      if (!('error' in run)) recycle(run);
      this.cancelled = false;
      this.next();
      return;
    }
    if ('error' in run && this.worker) {
      this.fallback();
      return;
    }
    this.queue = this.queue.filter((i) => i !== run.index);
    if ('error' in run) this.fail(run.index, run.error);
    else if (!this.active.includes(run.index)) recycle(run);
    else {
      try {
        this.receive(run);
      } catch (error) {
        recycle(run);
        this.fail(run.index, String(error));
      }
    }
    this.next();
  }

  private fallback() {
    this.worker?.terminate();
    this.worker = undefined;
    this.printing = undefined;
    this.cancelled = false;
    this.next();
  }

  dispose() {
    this.disposed = true;
    this.worker?.terminate();
    this.local.dispose();
  }
}
