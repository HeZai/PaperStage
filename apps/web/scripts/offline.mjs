// Bundle the reader as a portable document. No local server, CDN, fetch
// interception or relaxed file access policy is needed to read this edition.
import { build } from 'vite';
import { stageAssets } from './stageAssets.ts';
import react from '@vitejs/plugin-react';
import { readFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dest = resolve(root, '../../dist/PaperStage.html');
const types = {
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.json': 'application/json',
};

const result = await build({
  root,
  configFile: false,
  plugins: [react()],
  build: {
    target: 'es2022',
    write: false,
    copyPublicDir: false,
    modulePreload: false,
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: resolve(root, 'src/stage.tsx'),
      output: { inlineDynamicImports: true, format: 'iife' },
    },
  },
});
const chunks = result.output;
const script = chunks.find((c) => c.type === 'chunk' && c.isEntry);
const sheet = chunks.find((c) => c.fileName.endsWith('.css'));
const worker = chunks.find((c) => c.fileName.endsWith('.js') && c.fileName.includes('press.worker'));
if (!script || !sheet || !worker || script.imports.length || script.dynamicImports.length)
  throw new Error('Expected one standalone client script, a printing worker and one stylesheet.');

const argsCli = process.argv.slice(2);
const includeAllStageBooks = argsCli.includes('--all');
const requestedStageBooks = argsCli
  .filter((arg) => arg.startsWith('--book='))
  .flatMap((arg) => arg.slice('--book='.length).split(','))
  .map((s) => s.trim())
  .filter(Boolean);
const includeStageBooks = includeAllStageBooks
  ? true
  : requestedStageBooks.length > 0
    ? requestedStageBooks
    : false;

const allowedJsonNames = new Set(['book.json', 'index.json', 'sfx.json', 'voice.json']);
const { folders, catalog, stageCatalog, shouldIncludeFile } = stageAssets(resolve(root, 'public'), {
  includeStageBooks,
});

const bundled = {};
function add(path, bytes) {
  const type = types[extname(path)];
  if (type) bundled[path] = [type, Buffer.from(bytes).toString('base64')];
}

async function include(folder) {
  for (const entry of await readdir(resolve(root, 'public', folder), { withFileTypes: true })) {
    const path = folder + '/' + entry.name;
    if (entry.isDirectory()) {
      await include(path);
      continue;
    }
    if (!entry.isFile() || !types[extname(path)] || !shouldIncludeFile(path)) continue;
    if (path.endsWith('.json') && !allowedJsonNames.has(entry.name)) continue;
    add('/' + path, await readFile(resolve(root, 'public', path)));
  }
}
add('/books/index.json', catalog);
if (stageCatalog) add('/stage-books/index.json', stageCatalog);
for (const folder of folders) await include(folder);
// Vite can emit the fonts in either order. Keep the portable file reproducible.
for (const asset of chunks
  .filter((c) => c.type === 'asset')
  .sort((a, b) => a.fileName.localeCompare(b.fileName))) {
  add('/' + asset.fileName, asset.source);
}

// The document owns its object URLs. A worker started from file: can have a
// different opaque origin, so send its immutable illustration blobs once.
function install(data, workerPath, workerText, css) {
  const resources = Object.create(null);
  const sheets = Object.create(null);
  for (const [path, [mime, base64]] of Object.entries(data)) {
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
    const file = new Blob([bytes], { type: mime });
    resources[path] = URL.createObjectURL(file);
    if (path.startsWith('/paper/')) sheets[path] = file;
  }
  globalThis.__paperStageSheets = sheets;
  resources[workerPath] = URL.createObjectURL(new Blob([workerText], { type: 'text/javascript' }));
  globalThis.__paperStageAssets = resources;
  const style = document.createElement('style');
  style.textContent = css.replace(/url\(["']?(\/[^)'"]+)["']?\)/g, (_, path) => {
    if (!resources[path]) throw new Error('Missing embedded file ' + path);
    return 'url("' + resources[path] + '")';
  });
  document.head.append(style);
}

const libraries = [
  '@fontsource-variable/nunito',
  '@fontsource/caprasimo',
  'three',
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'zod',
  'zustand',
];
const credits = await Promise.all(
  libraries.map(async (name) => {
    const text = await readFile(resolve(root, '../../node_modules', name, 'LICENSE'), 'utf8');
    return name + '\n' + text;
  }),
);
const html = await readFile(resolve(root, 'stage/index.html'), 'utf8');
const args = [bundled, '/' + worker.fileName, String(worker.source), String(sheet.source)];
const setup = '(' + install.toString() + ')(...' + JSON.stringify(args) + ');';
const inline = (code) => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>';
const single = html
  .replace(/\s*<link rel="preload"[^>]+>/, '')
  .replace(/<script type="module"[^>]*><\/script>/, () =>
    [
      inline(setup),
      inline(script.code),
      '<script type="text/plain" id="third-party-notices">' +
        credits.join('\n\n').replace(/<\/script/gi, '<\\/script') +
        '</script>',
    ].join('\n'),
  );
await mkdir(dirname(dest), { recursive: true });
await writeFile(dest, single);
console.log('Wrote', dest, '(' + Math.ceil(Buffer.byteLength(single) / 1024) + ' KiB)');
