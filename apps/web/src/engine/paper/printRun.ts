import type { BookManifest } from '@paperstage/schema';
import {
  context,
  type PaperImage,
  type Print,
  type SheetUrlMap,
  printOf,
  release,
  sheetPath,
  surface,
} from './art.ts';
import { dieCut, silhouette } from './dieCut.ts';
import { Diorama, type Cut } from './diorama.ts';
import { groundImage } from './paint.ts';
import { plan, compose } from './scenes.ts';

export interface Job {
  book: BookManifest;
  index: number;
  active: number[];
}
export interface PrintedScene {
  index: number;
  ground: PaperImage;
  pieces: Cut[];
}

function bitmap(source: PaperImage): PaperImage {
  return 'transferToImageBitmap' in source ? source.transferToImageBitmap() : source;
}

/** Trim a source rectangle down to its physical die line, keeping a fine unpainted edge.
 * Texture coordinates are now local to the face. No adjacent atlas cell can bleed through. */
function cutFace(key: string, print: Print, rim: number, limit: number, duplex: boolean): Cut {
  const path = silhouette(print, rim);
  let x = 1,
    y = 1,
    right = 0,
    top = 0;
  for (const p of path) {
    x = Math.min(x, p.x);
    y = Math.min(y, p.y);
    right = Math.max(right, p.x);
    top = Math.max(top, p.y);
  }
  const w = right - x,
    h = top - y;
  const [l, t, r, b] = print.bounds;
  const pixelsWide = (r - l) * w,
    pixelsHigh = (b - t) * h;
  const scale = Math.min(1, limit / Math.max(pixelsWide, pixelsHigh));
  const canvas = surface(Math.ceil(pixelsWide * scale), Math.ceil(pixelsHigh * scale));
  const ctx = context(canvas);
  ctx.scale(canvas.width, canvas.height);
  ctx.beginPath();
  for (let i = 0; i < path.length; i++) {
    const p = path[i]!;
    const u = (p.x - x) / w;
    const v = (p.y - y) / h;
    p.set(u, v);
    ctx.lineTo(u, 1 - v);
  }
  ctx.closePath();
  ctx.fillStyle = '#fff5dd';
  ctx.fill();
  ctx.clip();
  ctx.drawImage(print.image, l, t, r - l, b - t, -x / w, (top - 1) / h, 1 / w, 1 / h);
  return { key, image: bitmap(canvas), die: dieCut(path, duplex) };
}

/** 规范图集逻辑路径键（不含 base 前缀），防止不同书本地图集键名冲突 */
function logicalSheetKey(sheet: string, sheetUrls?: SheetUrlMap): string {
  return sheetUrls?.[sheet] ?? `/paper/${sheet}.webp`;
}

async function read(
  sheet: string,
  signal: AbortSignal,
  sheetUrls?: SheetUrlMap,
  embedded?: Record<string, Blob>,
): Promise<PaperImage> {
  const logical = logicalSheetKey(sheet, sheetUrls);
  if (embedded?.[logical]) return createImageBitmap(embedded[logical]);
  const path = sheetPath(sheet, sheetUrls);
  if (embedded?.[path]) return createImageBitmap(embedded[path]);
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error('Missing illustration ' + sheet);
  const file = await response.blob();
  if (typeof document === 'undefined') return createImageBitmap(file);
  // Older browsers can still decode the same local file without ImageBitmap.
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export class PrintRun {
  embedded?: Record<string, Blob>;
  /** 以图集规范逻辑路径为键缓存已解码位图，确保多书切换时不串图 */
  private sheets = new Map<string, Promise<PaperImage>>();
  private job?: AbortController;
  cancel() {
    this.job?.abort();
  }

  async run(job: Job): Promise<PrintedScene> {
    const pending = new AbortController();
    this.job = pending;
    const timeout = setTimeout(() => pending.abort(), 12000);
    try {
      return await this.print(job, pending.signal);
    } catch (error) {
      // A failed sheet must also release its siblings, even when the first
      // rejection arrived before the timeout.
      pending.abort();
      throw error;
    } finally {
      clearTimeout(timeout);
      if (this.job === pending) this.job = undefined;
    }
  }

  private async print({ book, index, active }: Job, signal: AbortSignal): Promise<PrintedScene> {
    const recipe = plan(book, index);
    const needed = new Set(
      [...active, index].flatMap((i) => {
        const r = plan(book, i);
        return r.sheets.map((name) => logicalSheetKey(name, r.sheetUrls));
      }),
    );
    for (const [cacheKey, data] of this.sheets) {
      if (!needed.has(cacheKey)) {
        this.sheets.delete(cacheKey);
        void data.then(release).catch(() => {});
      }
    }
    const images = new Map<string, PaperImage>();
    await Promise.all(
      recipe.sheets.map(async (name) => {
        const cacheKey = logicalSheetKey(name, recipe.sheetUrls);
        let pending = this.sheets.get(cacheKey);
        if (!pending) {
          pending = read(name, signal, recipe.sheetUrls, this.embedded);
          this.sheets.set(cacheKey, pending);
        }
        try {
          images.set(name, await pending);
        } catch (error) {
          // Retry must issue a new request, never reuse a rejected promise.
          if (this.sheets.get(cacheKey) === pending) this.sheets.delete(cacheKey);
          throw error;
        }
      }),
    );
    if (signal.aborted) throw new Error('Stopped loading illustrations');
    const pieces: Cut[] = [];
    const ground = bitmap(groundImage(index, recipe.floor, recipe.paintGround, recipe.groundBorder));
    // Walk the same scene instructions as the live book, without drawing a frame.
    // Only the trimmed textures and vertex buffers cross the worker boundary.
    const scene = new Diorama<string>(
      index,
      recipe.floor,
      recipe.spread,
      (source, p, key) => {
        const original =
          typeof source === 'string' ? printOf(source, images, recipe.atlas, recipe.joints) : source;
        const limit = Math.min(1360, Math.max(164, Math.ceil(340 * Math.max(Math.abs(p.w), p.h))));
        pieces.push(cutFace(key, original, p.rim ?? 2, limit, !!p.duplex));
        return undefined;
      },
      undefined,
      recipe.lighting,
    );
    try {
      compose(scene, recipe);
      return { index, ground, pieces };
    } catch (error) {
      recycle({ index, ground, pieces });
      throw error;
    } finally {
      scene.dispose();
    }
  }
  dispose() {
    this.cancel();
    for (const data of this.sheets.values()) void data.then(release).catch(() => {});
    this.sheets.clear();
  }
}

export function recycle(run: PrintedScene) {
  release(run.ground);
  for (const cut of run.pieces) release(cut.image);
}
