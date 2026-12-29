import { existsSync, readFileSync } from 'node:fs';
import { test as base, expect, type Page, type Locator } from '@playwright/test';
import { parseBookManifest, StageManifestSchema, type BookManifest, type SpreadSpec } from '@paperstage/schema';
import { BUNDLED_BOOK_SLUG } from '../apps/web/src/data/bookLoader.ts';
import { pipsHoneyPicnicManifest } from '../apps/web/src/data/pipsHoneyPicnic.ts';

const root = 'apps/web/public/books';
const stageRoot = 'apps/web/public/stage-books';
const catalog = JSON.parse(readFileSync(`${root}/index.json`, 'utf8')) as {
  books: { summary?: unknown; slug: string; id: string; title: string; coverColor: string; manifestPath: string }[];
};

catalog.books = catalog.books.filter((book) => !book.summary);
// Earlier exports are no longer listed in the live catalog. Keep exercising the saved file.
if (!catalog.books.some((b) => b.slug === pipsHoneyPicnicManifest.id)) {
  const { id: slug, title, cover } = pipsHoneyPicnicManifest;
  catalog.books.push({ slug, id: slug, title, coverColor: cover.coverColor, manifestPath: '/books/' + slug + '/book.json' });
}

export interface StageBookCatalogEntry {
  slug: string;
  id: string;
  title: string;
  subtitle?: string;
  coverColor: string;
  manifestPath: string;
  spreadCount?: number;
}

// 读取独立的纯英文 3D 机关书目录（apps/web/public/stage-books/index.json）
export function readStageBooksCatalog(): StageBookCatalogEntry[] {
  const indexPath = `${stageRoot}/index.json`;
  if (!existsSync(indexPath)) return [];
  const raw = JSON.parse(readFileSync(indexPath, 'utf8')) as { books?: StageBookCatalogEntry[] };
  return Array.isArray(raw.books) ? raw.books : [];
}

export const stageBooks: StageBookCatalogEntry[] = readStageBooksCatalog();

// 按 slug 读取并校验单本纯英文 3D 机关书 manifest
export function loadStageBookManifest(slug: string): BookManifest {
  const raw = JSON.parse(readFileSync(`${stageRoot}/${slug}/book.json`, 'utf8'));
  return StageManifestSchema.parse(raw);
}

export interface Book {
  slug: string;
  manifest: BookManifest;
  alias?: boolean;
}
export const bundled: Book = { slug: BUNDLED_BOOK_SLUG, manifest: pipsHoneyPicnicManifest };
export const library: Book[] = [
  bundled,
  ...catalog.books.map((entry) => {
    // The shelf deduplicates offline exports of the bundled story. Exercise their
    // separate files too, exposing them through the same reader under a test alias.
    const alias = [entry.slug, entry.id].includes(pipsHoneyPicnicManifest.id);
    return {
      slug: alias ? 'export-' + entry.slug : entry.slug,
      alias,
      manifest: parseBookManifest(JSON.parse(readFileSync(`${root}/${entry.slug}/book.json`, 'utf8'))),
    };
  }),
];

export const test = base.extend({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') problems.push(msg.text());
    });
    page.on('response', (response) => {
      if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
    });
    await use(page);
    expect(problems).toEqual([]);
  },
});

export function stage(page: Page) {
  return page.getByTestId('book-stage');
}
export async function current(page: Page, id: string) {
  await expect(stage(page)).toHaveAttribute('data-scene', id, { timeout: 20_000 });
  await expect(stage(page)).not.toHaveAttribute('data-error', /.+/);
  await expect(stage(page).locator('[data-piece]').first()).toBeAttached();
}
export async function installBook(page: Page, book: Book) {
  const { slug, manifest } = book;
  const path = `/books/${slug}/book.json`;
  await page.route('**/books/index.json', (route) =>
    route.fulfill({
      json: {
        ...catalog,
        books: [
          ...catalog.books,
          {
            slug,
            id: slug,
            title: manifest.title,
            manifestPath: path,
            offlineFallback: true,
            coverColor: manifest.cover.coverColor,
          },
        ],
      },
    }),
  );
  await page.route('**' + path, (route) => route.fulfill({ json: manifest }));
}
// Change the browser capability signal for deterministic pictures on both
// GPU and CPU hosts. Three.js still draws every pixel through real WebGL.
export async function emulateGraphics(page: Page, mode: 'accelerated' | 'software' | 'static') {
  await page.addInitScript((quality) => {
    const get = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (this: HTMLCanvasElement, kind: string, opts?: WebGLContextAttributes) {
        if (kind !== 'webgl2') return Reflect.apply(get, this, [kind, opts]);
        if (quality === 'static' || (quality === 'software' && opts?.failIfMajorPerformanceCaveat))
          return null;
        const gl = Reflect.apply(get, this, [
          kind,
          { ...opts, failIfMajorPerformanceCaveat: false },
        ]) as WebGL2RenderingContext | null;
        if (quality === 'accelerated' && gl) {
          const name = gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER;
          const read = gl.getParameter.bind(gl);
          gl.getParameter = (key) => (key === name ? 'Test GPU' : read(key));
        }
        return gl;
      },
    });
  }, mode);
}
// Three normally reports a bad shader to the console without throwing.
// Exercise a real compiler failure, without faking the renderer or the result.
export async function breakPaperShader(page: Page) {
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const submit = proto.shaderSource;
    proto.shaderSource = function (shader, source) {
      const paper = (this.canvas as HTMLCanvasElement).closest('.scene-host, [data-testid="book-stage"]');
      submit.call(this, shader, paper ? '#error Test shader failure' : source);
    };
  });
}

export async function load(page: Page, book: Book = bundled, quality?: 'accelerated' | 'software') {
  if (quality) await emulateGraphics(page, quality);
  if (book.alias) await installBook(page, book);
  await page.goto('/stage/');
  await current(page, 'cover');
  await expect(stage(page)).toHaveAttribute('data-renderer', 'webgl');
  if (quality) await expect(page.locator('main')).toHaveAttribute('data-graphics', quality);
  const close = page.getByRole('button', { name: 'Dismiss graphics notice' });
  if (quality === 'accelerated') await expect(close).toHaveCount(0);
  else if (await close.isVisible()) await close.click();
  await page.getByTestId('mute-toggle-button').click();
  await page.getByRole('button', { name: 'Bookshelf' }).click();
  const shelf = page.getByTestId('bookshelf-selector');
  await expect(shelf).toBeVisible();
  await shelf.locator(`[data-book="${book.slug}"]`).click();
  await expect(shelf).not.toBeVisible();
  await expect(page).toHaveTitle('PaperStage — ' + book.manifest.title);
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(book.manifest.title);
  await current(page, 'cover');
  await page.evaluate(() => document.fonts.ready);
}
export async function enter(page: Page, book: Book = bundled) {
  await page.getByTestId('open-book-button').click();
  await current(page, book.manifest.spreads[0]!.id);
}
export async function position(item: Locator) {
  await expect(item).toBeVisible();
  const box = (await item.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
export async function touch(page: Page, item: Locator) {
  // Moving hinges are intentionally never stationary. Dispatch a real pointer
  // at the projected point rather than bypassing hit testing with force clicks.
  const { x, y } = await position(item);
  await page.mouse.click(x, y);
}
export function part(page: Page, id: string) {
  return stage(page).locator(`[data-piece="${id}"]`);
}
export function next(page: Page) {
  return page.getByTestId('next-spread-button');
}
export function prev(page: Page) {
  return page.getByTestId('prev-spread-button');
}
export async function doTask(page: Page, s: SpreadSpec) {
  const task = s.interactiveTask;
  if (!task) {
    await touch(page, stage(page).locator('[data-piece]:visible').first());
    return;
  }
  if (task.kind === 'find-word') {
    const word = task.targetIds[0]!;
    await page
      .getByTestId('sentence-words')
      .getByRole('button', { name: new RegExp('^' + word + '[,.!?]?$', 'i') })
      .first()
      .click();
  } else {
    const selector = task.targetIds
      .flatMap((id) => [`[data-piece="${id}"]:visible`, `[data-hotspot="${id}"]:visible`])
      .join(',');
    const target = stage(page).locator(selector).first();
    await expect(target).toHaveClass(/marked/);
    await touch(page, target);
  }
  await expect(page.getByTestId('task-complete-badge')).toHaveText(task.successMessage);
}
export async function mode(page: Page, id: string) {
  await page.getByRole('button', { name: 'Reading modes' }).click();
  await page.getByTestId('mode-' + id).click();
}
// 禁止出现任何汉字、注音符号、中文全角标点、带声调拼音字母以及 pinyin 词条
export const disallowedPrint =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;
