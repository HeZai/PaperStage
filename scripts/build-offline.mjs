/**
 * A file:// friendly, single-file edition. Avoid CORS on modules, web fonts
 * and audio. Nothing is downloaded at runtime. The reader decodes only the
 * requested narration, music and effects.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = join(root, 'apps/web');
const out = join(root, 'dist/offline');
const file = join(out, 'index.html');
const temp = file + '.tmp';
const result = await build({
  root: web, mode: 'offline', envFile: false, logLevel: 'warn',
  build: {
    copyPublicDir: false, write: false, minify: 'esbuild', cssCodeSplit: false,
    lib: { entry: join(web, 'src/main.tsx'), name: 'PaperStage', formats: ['iife'] },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
});
const output = [result].flat().flatMap((r) => r.output);
// Reuse the production asset selection, including its filtered catalog. Reading the
// public tree again here would include material only served during development.
const resources = new Map();
for (const item of output) {
  if (item.type === 'asset' && /^(?:books|library|fonts)\//.test(item.fileName)) {
    resources.set('/' + item.fileName, Buffer.isBuffer(item.source) ? item.source : Buffer.from(item.source));
  }
}
function publicFile(path) {
  const data = resources.get('/' + path);
  assert.ok(data?.length, 'Missing release asset: ' + path);
  return data;
}
const volumes = JSON.parse(publicFile('books/index.json')).books;
assert.equal(volumes.length, 50, 'Expected a complete library');
const uri = (path, kind = 'image/webp') => 'data:' + kind + ';base64,' + publicFile(path).toString('base64');
const scripts = output.filter((r) => r.type === 'chunk');
assert.equal(scripts.length, 1, 'The offline app must be a single classic script');
const styles = output.find((r) => r.fileName.endsWith('.css'));
assert.ok(styles);
const css = styles.source.toString()
  .replaceAll('/fonts/story-title.woff', uri('fonts/story-title.woff', 'font/woff'))
  .replaceAll('/library/topics.webp', uri('library/topics.webp'));
const header = readFileSync(join(web, 'index.html'), 'utf8').split('<script type="module"')[0]
  .replace(/<link rel="preload".*?>/, '')
  .replace('/library/fox.webp', uri('library/fox.webp'))
  .replace('</head>', '<style>' + css + '</style></head>');
mkdirSync(out, { recursive: true });
writeFileSync(temp, header + '\n');
for (const [path, data] of resources) {
  if (path.startsWith('/fonts/')) continue; // Already included in CSS and the license comment.
  const body = path.endsWith('.json') ? data.toString('utf8').replaceAll('<', '\\u003c') : data.toString('base64');
  appendFileSync(temp, '<script type="application/octet-stream" id="resource:' + path + '">' + body + '</script>\n');
}
const notices = readFileSync(join(root, 'THIRD_PARTY_NOTICES.txt'), 'utf8');
assert.ok(notices.includes(publicFile('fonts/ZCOOLKuaiLe-OFL.txt').toString('utf8').trim()));
appendFileSync(temp, '<!--\n' + notices.replaceAll('--', '—') + '\n-->\n');
appendFileSync(temp, '<script>\n' + scripts[0].code.replace(/<\/script/gi, '<\\/script') + '\n</script></body></html>\n');
renameSync(temp, file);
console.log('Built', file, 'with', volumes.length, 'picture books and', resources.size, 'embedded resources');
