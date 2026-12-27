import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { stageAssets } from './scripts/stageAssets.ts';

export default defineConfig({
  root: 'stage',
  base: '/stage/',
  publicDir: '../public',
  plugins: [react(), {
    name: 'pop-up-assets',
    writeBundle({ dir }) {
      if (!dir) throw Error('Expected stage output directory');
      const { folders, catalog } = stageAssets('public');
      for (const folder of folders) {
        cpSync(join('public', folder), join(dir, folder), { recursive: true });
      }
      mkdirSync(join(dir, 'books'), { recursive: true });
      writeFileSync(join(dir, 'books/index.json'), catalog);
    },
  }],
  build: {
    outDir: '../dist/stage',
    emptyOutDir: true,
    copyPublicDir: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
        },
      },
    },
  },
});
