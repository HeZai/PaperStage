/** Verify the production payload and its gzip budgets without recompressing any media in the release. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { expectedFile } from './release-fixture.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = join(root, 'apps/web');
const dist = join(web, 'dist');
const index = readFileSync(join(dist, 'index.html'), 'utf8');
const initial = new Set(['/index.html', ...[...index.matchAll(/\b(?:href|src)="(\/[^"]+\.(?:js|css))"/g)].map((m) => m[1])]);
const details = [];
const hashes = new Map();
const stage = [];
const media = new Set(['.mp3', '.webp', '.png', '.woff2']);
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');

function inspect(dir, prefix) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const file = join(dir, entry.name);
    const path = prefix + '/' + entry.name;
    if (entry.isDirectory()) {
      inspect(file, path);
      continue;
    }
    if (path.startsWith('/stage/')) {
      const bytes = readFileSync(file);
      assert.ok(entry.isFile() && bytes.length && !path.endsWith('.map'), path);
      stage.push({ path, bytes: bytes.length, gzip: gzipSync(bytes).length });
      continue;
    }
    assert.ok(entry.isFile() && !/\.map$|\/pips-honey-picnic\/|verification-report/.test(path), path);
    const bytes = readFileSync(file);
    const suffix = extname(path);
    const sha256 = sha(bytes);
    assert.ok(bytes.length > 0, path);
    if (media.has(suffix)) {
      const source = suffix === '.woff2'
        ? join(root, 'node_modules', path.includes('/nunito-')
          ? '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2'
          : '@fontsource/caprasimo/files/caprasimo-latin-400-normal.woff2')
        : join(web, suffix === '.png' ? 'pwa' : 'public', path);
      assert.equal(sha(readFileSync(source)), sha256, 'Transcoded release media ' + path);
      assert.ok(!hashes.has(sha256), 'Duplicated bytes in ' + path + ' and ' + hashes.get(sha256));
      hashes.set(sha256, path);
    } else {
      assert.doesNotMatch(bytes.toString('utf8'), /pips-honey-picnic|__BOOK_INTEGRITY__|__LIBRARY__|__EDITION__|sourceMappingURL=/, path);
    }
    if (path.startsWith('/books/') && suffix === '.json') {
      assert.doesNotMatch(bytes.toString('utf8'), /[\p{Script=Han}\u3100-\u312f]|pinyin|"(?:zh|translation)"/iu, path);
      assert.ok(bytes.equals(expectedFile(path)), 'Release data differs from source: ' + path);
    }
    const gzip = gzipSync(bytes, { level: 9 }).byteLength;
    details.push({ path, bytes: bytes.length, gzip, sha256 });
  }
}

function sum(files) {
  return files.reduce((n, f) => ({
    files: n.files + 1, bytes: n.bytes + f.bytes, gzip: n.gzip + f.gzip,
  }), { files: 0, bytes: 0, gzip: 0 });
}

inspect(dist, '');
const group = (re) => sum(details.filter((e) => re.test(e.path)));
const groups = {
  initial: sum(details.filter((e) => initial.has(e.path))),
  reader: group(/^\/assets\/PictureReader-.*\.(?:js|css)$/),
  theatre: group(/^\/assets\/theatre-.*\.js$/),
  worker: group(/^\/sw\.js$/),
  javascript: group(/\.js$/), css: group(/\.css$/),
  bookData: group(/^\/books\/.*\.json$/),
  illustrations: group(/\.webp$/), icons: group(/\.png$/),
  narration: group(/\/voice\.mp3$/), vocabulary: group(/^\/books\/words\/\d+\.mp3$/),
  sounds: group(/^\/books\/sounds\/.*\.mp3$/), font: group(/\.woff2$/),
};
const total = sum(details);
const popUp = sum(stage);
assert.ok(stage.some((entry) => entry.path === '/stage/index.html'));
assert.ok(popUp.bytes <= 13_000_000, 'Pop-up reader exceeds 13 MB');
assert.ok(!stage.some((entry) => entry.path.includes('/books/') && entry.path.endsWith('/voice.mp3')));
assert.ok(!index.includes('/stage/assets/'), 'The shelf must not preload the pop-up bundle');
assert.equal(groups.initial.files, initial.size, 'Missing entry file');
assert.ok(initial.size >= 3 && ![...initial].some((f) => /PictureReader|theatre/.test(f)), 'Reader must be lazy');
assert.equal(groups.reader.files, 2);
assert.equal(groups.theatre.files, 1);
assert.equal(groups.worker.files, 1);
assert.equal(groups.bookData.files, 51);
assert.equal(groups.illustrations.files, 365);
assert.equal(groups.icons.files, 4);
assert.equal(groups.narration.files, 50);
assert.equal(groups.vocabulary.files, 18);
assert.equal(groups.sounds.files, 11);
assert.equal(groups.font.files, 2);
assert.equal(hashes.size, 450);
const scripts = details.filter((e) => initial.has(e.path) && e.path.endsWith('.js'))
  .map((e) => readFileSync(join(dist, e.path), 'utf8')).join('\n');
for (const entry of details.filter((e) => e.path.endsWith('.json'))) {
  assert.ok(scripts.includes('sha256-' + Buffer.from(entry.sha256, 'hex').toString('base64')), 'No integrity check for ' + entry.path);
}
const budgets = {
  initialGzip: 100_000, readerGzip: 35_000, theatreGzip: 140_000, workerGzip: 33_000,
  bookData: 1_700_000, totalBytes: 80_000_000, totalGzip: 76_000_000,
};
for (const [key, size] of Object.entries({
  bookData: groups.bookData.bytes, initialGzip: groups.initial.gzip, readerGzip: groups.reader.gzip,
  theatreGzip: groups.theatre.gzip, workerGzip: groups.worker.gzip,
  totalBytes: total.bytes, totalGzip: total.gzip,
})) assert.ok(size <= budgets[key], key + ' exceeds its budget: ' + size + ' > ' + budgets[key]);
const report = {
  verifiedAt: new Date().toISOString(), total, popUp, cache: sum(details.filter((e) => e.path !== '/sw.js')),
  groups, budgets, initial: [...initial], mediaIdentical: hashes.size, details,
};
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/size-checks.json'), JSON.stringify(report, null, 2) + '\n');
console.table({ ...groups, total, popUp });
console.log('PASS ·', hashes.size, 'distinct, byte-identical media files including both Latin fonts, all 51 integrity checks and size budgets');
