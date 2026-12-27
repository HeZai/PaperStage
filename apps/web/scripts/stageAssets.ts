import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface StageAssetOptions {
  /** 是否包含 10 本 3D 机关书（Web 构建默认 true；离线单文件可传 false 或指定 slug 数组） */
  includeStageBooks?: boolean | readonly string[];
}

// 仅收集 3D 机关书资源。主书架的 50 本双语书及其共享词库由 libraryAssets 独立发布，互不重复打包。
export function stageAssets(dir: string, options: StageAssetOptions = {}) {
  const includeStageBooks = options.includeStageBooks ?? true;
  const selectedSlugs = Array.isArray(includeStageBooks) ? new Set(includeStageBooks) : null;
  const includeAllStage = includeStageBooks === true;

  const index = JSON.parse(readFileSync(join(dir, 'books/index.json'), 'utf8'));
  index.books = index.books.filter((book: { summary?: unknown }) => !book.summary);
  const folders = ['paper', 'voice', 'stills'];
  for (const { slug } of index.books) {
    if (!/^[a-z0-9-]+$/.test(slug)) throw Error('Invalid pop-up slug');
    folders.push('books/' + slug);
  }

  let stageCatalog: string | null = null;
  const stageIndexPath = join(dir, 'stage-books/index.json');
  if ((includeAllStage || (selectedSlugs && selectedSlugs.size > 0)) && existsSync(stageIndexPath)) {
    const rawStage = JSON.parse(readFileSync(stageIndexPath, 'utf8')) as {
      schemaVersion?: string;
      books?: Array<{ slug: string }>;
    };
    const allStageBooks = Array.isArray(rawStage.books) ? rawStage.books : [];
    const filtered = includeAllStage
      ? allStageBooks
      : allStageBooks.filter((b) => selectedSlugs!.has(b.slug));
    for (const { slug } of filtered) {
      if (!/^[a-z0-9-]+$/.test(slug)) throw Error('Invalid stage book slug: ' + slug);
    }
    stageCatalog = JSON.stringify({ ...rawStage, books: filtered });
    if (includeAllStage) {
      folders.push('stage-books');
    } else {
      for (const { slug } of filtered) {
        const bookDir = 'stage-books/' + slug;
        if (existsSync(join(dir, bookDir))) folders.push(bookDir);
      }
    }
  }

  /** 供单文件离线构建筛选文件：默认仅 Pip 时排除 paper/books/*、stills/<slug>/* 与 stage-books/* */
  function shouldIncludeFile(relPath: string): boolean {
    const paperMatch = /^paper\/books\/([^/]+)\//.exec(relPath);
    if (paperMatch) {
      return includeAllStage || Boolean(selectedSlugs?.has(paperMatch[1]!));
    }
    const stillSubdirMatch = /^stills\/([^/]+)\//.exec(relPath);
    if (stillSubdirMatch) {
      return includeAllStage || Boolean(selectedSlugs?.has(stillSubdirMatch[1]!));
    }
    if (relPath === 'stage-books/index.json') return false;
    const stageBookMatch = /^stage-books\/([^/]+)\//.exec(relPath);
    if (stageBookMatch) {
      return includeAllStage || Boolean(selectedSlugs?.has(stageBookMatch[1]!));
    }
    return true;
  }

  return { folders, catalog: JSON.stringify(index), stageCatalog, shouldIncludeFile };
}
