import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { transformWithEsbuild, type Plugin } from 'vite';
import type { BookManifest } from '@paperstage/schema';

function digest(value: Buffer | string) {
  return createHash('sha256').update(value).digest('hex');
}

/** Only the actual site has an install manifest. The single offline HTML must never register a worker. */
export function pwaRelease(): Plugin {
  let source: string;
  return {
    name: 'little-fox-pwa',
    apply: (_, env) => env.command === 'build' && env.mode !== 'offline',
    enforce: 'post',
    configResolved(config) { source = join(config.root, 'pwa') },
    transformIndexHtml() {
      return [
        { tag: 'link', attrs: { rel: 'stylesheet', href: '/offline.css' } },
        { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest' } },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png', sizes: '180x180' } },
        { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' } },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' } },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: 'Little Fox' } },
      ];
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_NOTICES.txt',
        source: readFileSync(join(source, '../../../THIRD_PARTY_NOTICES.txt')) });
      const manifest = JSON.parse(readFileSync(join(source, 'manifest.webmanifest'), 'utf8'));
      const styles = await transformWithEsbuild(readFileSync(join(source, 'offline.css'), 'utf8'), 'offline.css',
        { loader: 'css', minify: true, sourcemap: false, target: 'es2022' });
      this.emitFile({ type: 'asset', fileName: 'offline.css', source: styles.code });
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify(manifest) });
      for (const fileName of ['icons/apple-touch-icon.png', ...manifest.icons.map((i: { src: string }) => i.src.slice(1))]) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(join(source, fileName)) });
      }
    },
    async writeBundle({ dir }, bundle) {
      if (!dir) throw Error('PWA needs a directory build');
      const read = (path: string) => readFileSync(join(dir, path));
      const entries = Object.keys(bundle).sort().map((name) => {
        const bytes = read(name);
        return ['/' + name, createHash('sha256').update(bytes).digest('base64'), bytes.length] as const;
      });
      const ids = new Map(entries.map(([path], index) => [path, index]));
      const catalog = JSON.parse(read('books/index.json').toString('utf8'));
      const books = catalog.books.map(({ slug }: { slug: string }) => {
        const prefix = '/books/' + slug + '/';
        const book: BookManifest = JSON.parse(read(prefix + 'book.json').toString('utf8'));
        const paths = new Set([prefix + 'book.json', book.cover.coverArt!.src]);
        for (const page of book.spreads) {
          for (const { asset } of page.sceneLayers) if (asset) paths.add(asset.src);
          for (const { src } of page.audioTracks) paths.add(src);
        }
        return [slug, [...paths].map((path) => {
          const id = ids.get(path);
          if (id == null) throw Error('Missing offline asset ' + path);
          return id;
        })];
      });
      if (!ids.has('/index.html') || !ids.has('/manifest.webmanifest') || books.length !== 50) {
        this.error('Missing a required PWA file');
      }
      const worker = readFileSync(join(source, 'worker.js'), 'utf8');
      const catalogData = JSON.stringify({ entries, books });
      const release = digest(worker + catalogData).slice(0, 16);
      const { code } = await transformWithEsbuild(worker, 'sw.js', {
        loader: 'js', minify: true, sourcemap: false, target: 'es2022',
        define: { __LIBRARY__: catalogData, __EDITION__: JSON.stringify(release) },
      });
      writeFileSync(join(dir, 'sw.js'), code);
    },
  };
}
