import { resource } from './stageResource.ts';
import { repairEdition } from './chapter.ts';
import { findStageBookMeta } from './stageCatalog.ts';
import {
  BookSummarySchema,
  StageManifestSchema,
  type BookManifest,
  type BookSummary,
  type TargetAge,
} from '@paperstage/schema';
import { pipsHoneyPicnicManifest } from './pipsHoneyPicnic.ts';

export interface BookshelfBookItem {
  slug: string;
  id: string;
  title: string;
  subtitle?: string;
  author: string;
  ortStage: number;
  cefr: 'Pre-A1' | 'A1' | 'A2';
  spreadCount: number;
  coverColor: string;
  coverSrc?: string;
  rank?: number;
  targetAge?: TargetAge;
  summary?: BookSummary;
  manifestPath?: string;
  offlineFallback?: boolean;
  source: 'bundled' | 'generated';
}

export const BUNDLED_BOOK_SLUG = 'bundled-pips-honey-picnic';

export const BUNDLED_BOOK_ITEM: BookshelfBookItem = {
  slug: BUNDLED_BOOK_SLUG,
  id: pipsHoneyPicnicManifest.id,
  title: pipsHoneyPicnicManifest.title,
  subtitle: pipsHoneyPicnicManifest.subtitle,
  author: pipsHoneyPicnicManifest.author,
  ortStage: pipsHoneyPicnicManifest.englishLevel.ortStage,
  cefr: pipsHoneyPicnicManifest.englishLevel.cefr,
  spreadCount: pipsHoneyPicnicManifest.spreads.length,
  coverColor: pipsHoneyPicnicManifest.cover.coverColor,
  source: 'bundled',
};

type RawCatalogEntry = Omit<BookshelfBookItem, 'source'>;

function embeddedAssets(): Record<string, string> | undefined {
  return (globalThis as typeof globalThis & { __paperStageAssets?: Record<string, string> })
    .__paperStageAssets;
}

async function readCatalogFile(
  path: string,
  fetchImpl: typeof fetch,
): Promise<BookshelfBookItem[]> {
  // 单文件离线版仅读取实际内嵌的目录，避免在离线模式产生多余请求
  const embedded = embeddedAssets();
  if (embedded && !embedded[path]) return [];
  try {
    const response = await fetchImpl(resource(path));
    if (!response.ok) return [];
    const json = (await response.json()) as { books?: RawCatalogEntry[] };
    if (!Array.isArray(json.books)) return [];
    return json.books
      .filter(
        (b) =>
          Boolean(b?.slug && b?.title && b?.manifestPath) &&
          (!b.summary || (b.coverSrc && BookSummarySchema.safeParse(b.summary).success)) &&
          b.id !== BUNDLED_BOOK_ITEM.id &&
          b.slug !== BUNDLED_BOOK_ITEM.id,
      )
      .map((b) => ({
        ...b,
        source: 'generated' as const,
      }));
  } catch {
    return [];
  }
}

/**
 * 合并内置旗舰书、`/stage-books/index.json`（10 本幼儿启蒙 3D 机关书）与 `/books/index.json`（兼容旧版与测试注入书）。
 */
export async function fetchBookshelfCatalog(
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<BookshelfBookItem[]> {
  const [stageBooks, legacyBooks] = await Promise.all([
    readCatalogFile('/stage-books/index.json', fetchImpl),
    readCatalogFile('/books/index.json', fetchImpl),
  ]);
  const seen = new Set<string>([BUNDLED_BOOK_SLUG, BUNDLED_BOOK_ITEM.id]);
  const merged: BookshelfBookItem[] = [BUNDLED_BOOK_ITEM];
  for (const item of [...stageBooks, ...legacyBooks]) {
    if (seen.has(item.slug)) continue;
    seen.add(item.slug);
    merged.push(item);
  }
  return merged;
}

/**
 * 按 slug 加载并严格校验 3D 机关书 BookManifest（优先使用 manifestPath 或 stageCatalog 路径，兼容 `/books/<slug>/book.json`）。
 */
export async function loadBookManifestBySlug(
  slug: string,
  fetchImpl: typeof fetch = globalThis.fetch,
  manifestPath?: string,
): Promise<BookManifest> {
  if (slug === BUNDLED_BOOK_SLUG) {
    return pipsHoneyPicnicManifest;
  }

  const targetPath =
    manifestPath ??
    findStageBookMeta(slug)?.manifestPath ??
    `/books/${encodeURIComponent(slug)}/book.json`;
  const response = await fetchImpl(resource(targetPath));
  if (!response.ok) {
    throw new Error(`Failed to load book manifest for "${slug}" (${response.status})`);
  }
  const raw = await response.json();
  // 读取期兼容：同步修补旧版机关书的计时与机构定义
  const book = StageManifestSchema.parse(raw);
  return { ...book, spreads: book.spreads.map((spread) => repairEdition(spread)) };
}
