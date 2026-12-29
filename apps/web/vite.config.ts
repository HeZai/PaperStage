import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseBookManifest } from '@paperstage/schema';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, normalizePath, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { libraryAssets } from './src/data/libraryAssets.ts';
import { releaseJSON, unpackBook } from './src/data/packedBook.ts';
import { pwaRelease } from './pwa/build.ts';

function libraryRelease(): Plugin {
  let assets: Map<string, Buffer>;
  return {
    name: 'paperstage-library-release',
    apply: 'build',
    configResolved({ publicDir, define, mode }) {
      assets = libraryAssets(
        (path) => readFileSync(join(publicDir, path)), readdirSync(join(publicDir, 'library')),
      );
      const integrity: Record<string, string> = {};
      for (const [path, data] of assets) {
        if (!path.endsWith('.json')) continue;
        const source = JSON.parse(data.toString('utf8'));
        const book = path.endsWith('/book.json');
        if (book) {
          // Validate the full source before encoding any rows. No runtime
          // schema defaults or transformations should be needed in production.
          assert.deepEqual(parseBookManifest(source), source, 'Non-canonical book ' + path);
        }
        const json = releaseJSON(source, book);
        const bytes = Buffer.from(json, 'utf8');
        if (book) assert.deepEqual(unpackBook(JSON.parse(json)), source, 'Packed book changed ' + path);
        assets.set(path, bytes);
        integrity[path] = 'sha256-' + createHash('sha256').update(bytes).digest('base64');
      }
      if (mode !== 'offline') define!.__BOOK_INTEGRITY__ = JSON.stringify(integrity);
    },
    generateBundle(_, bundle) {
      for (const part of Object.values(bundle)) {
        if (part.type !== 'chunk') continue;
        const developmentOnly = Object.keys(part.modules).find((id) =>
          /\/(?:node_modules\/(?:zod\/|@react-three\/)|src\/(?:StageReader\.tsx|data\/(?:bookLoader|pipsHoneyPicnic)\.ts))/.test(normalizePath(id)));
        if (developmentOnly) this.error('Development module in library build: ' + developmentOnly);
      }
      for (const [path, source] of assets) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source });
      }
    },
  };
}

export default defineConfig({
  define: {},
  esbuild: { legalComments: 'eof' },
  plugins: [react(), tailwindcss(), libraryRelease(), pwaRelease()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    copyPublicDir: false,
    // The optional WebGL renderer has its own 140 KB gzip gate in test:size.
    chunkSizeWarningLimit: 520,
    target: 'es2022',
    sourcemap: false,
  },
});
