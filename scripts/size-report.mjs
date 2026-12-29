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
// Check reader copy and metadata in both catalogs, including escaped text.
const disallowedPrint =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');

function verifyPrint(path, bytes) {
  const suffix = extname(path);
  if (!['.json', '.webmanifest', '.html', '.css', '.svg', '.js', '.txt'].includes(suffix)) return;
  const text = bytes.toString('utf8');
  if (suffix === '.js') {
    // Leave double-escaped regex ranges intact and allow accented names in credits.
    const decoded = text.replace(/(?<!\\)\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    assert.ok(!/[\p{Script=Han}\p{Script=Bopomofo}]|\bpinyin\b/iu.test(decoded), path);
  } else {
    const copy = suffix === '.json' || suffix === '.webmanifest' ? JSON.stringify(JSON.parse(text)) : text;
    assert.ok(!disallowedPrint.test(copy), path);
  }
}

function inspect(dir, prefix) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const file = join(dir, entry.name);
    const path = prefix + '/' + entry.name;
    if (entry.isDirectory()) {
      inspect(file, path);
      continue;
    }
    assert.ok(entry.isFile() && !path.endsWith('.map'), path);
    const bytes = readFileSync(file);
    assert.ok(bytes.length > 0, path);
    verifyPrint(path, bytes);
    if (path.startsWith('/stage/')) {
      stage.push({ path, bytes: bytes.length, gzip: gzipSync(bytes, { level: 9 }).byteLength });
      continue;
    }
    assert.doesNotMatch(path, /\/pips-honey-picnic\/|verification-report/);
    const suffix = extname(path);
    const sha256 = sha(bytes);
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
      assert.doesNotMatch(bytes.toString('utf8'), /"(?:zh|translation|phonetic)"/i, path);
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
// 3D 机关书分级预算校验：总体积 <= 48 MB，首屏壳体 JS/CSS gzip <= 350 KB
const stageBudgets = {
  totalBytes: 48_000_000,
  shellGzip: 350_000,
  perBookBytes: 4_500_000,
  perBookWebpBytes: 600_000,
  perBookMp3Bytes: 650_000,
};
assert.ok(popUp.bytes <= stageBudgets.totalBytes, `Pop-up reader exceeds 48 MB: ${popUp.bytes}`);
assert.ok(!stage.some((entry) => entry.path.includes('/books/') && entry.path.endsWith('/voice.mp3')));
assert.ok(!index.includes('/stage/assets/'), 'The shelf must not preload the pop-up bundle');

// 统计 /stage/ 首屏壳体（index.html 及其直接引用的 JS/CSS）gzip 体积
const stageIndexHtml = readFileSync(join(dist, 'stage/index.html'), 'utf8');
const stageInitial = new Set([
  '/stage/index.html',
  ...[...stageIndexHtml.matchAll(/\b(?:href|src)="(\/stage\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]),
]);
const stageShell = sum(stage.filter((entry) => stageInitial.has(entry.path)));
assert.equal(stageShell.files, stageInitial.size, 'Missing stage entry file');
assert.ok(
  stageShell.gzip <= stageBudgets.shellGzip,
  `Stage shell gzip exceeds 350 KB: ${stageShell.gzip} > ${stageBudgets.shellGzip}`,
);

// 按书汇总 /stage-books/<slug>/、/paper/books/<slug>/ 与 /stills/<slug>/ 体积并校验单书与单文件上限
const stageBookMap = new Map();
for (const entry of stage) {
  const match = entry.path.match(/^\/stage\/(?:stage-books|paper\/books|stills)\/([a-z0-9-]+)\/(.+)$/);
  if (!match) continue;
  const slug = match[1];
  const list = stageBookMap.get(slug) ?? [];
  list.push(entry);
  stageBookMap.set(slug, list);
  const suffix = extname(entry.path);
  if (suffix === '.webp') {
    assert.ok(
      entry.bytes <= stageBudgets.perBookWebpBytes,
      `Stage WebP exceeds 600 KB: ${entry.path} (${entry.bytes})`,
    );
  } else if (suffix === '.mp3') {
    assert.ok(
      entry.bytes <= stageBudgets.perBookMp3Bytes,
      `Stage MP3 exceeds 650 KB: ${entry.path} (${entry.bytes})`,
    );
  }
}
const stageBooks = {};
for (const [slug, entries] of [...stageBookMap.entries()].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
  const summary = sum(entries);
  assert.ok(
    summary.bytes <= stageBudgets.perBookBytes,
    `Stage book "${slug}" exceeds 4.5 MB: ${summary.bytes} > ${stageBudgets.perBookBytes}`,
  );
  stageBooks[slug] = summary;
}

assert.equal(Object.keys(stageBooks).length, 10, 'Missing a voiced stage edition');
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
// The extra 80 KB of JSON covers the third, hand-traced scenic fold on
// every plate. It shares the painting with the interactive pieces.
const budgets = {
  initialGzip: 100_000, readerGzip: 35_000, theatreGzip: 140_000, workerGzip: 33_000,
  bookData: 1_780_000, totalBytes: 80_000_000, totalGzip: 76_000_000,
};
for (const [key, size] of Object.entries({
  bookData: groups.bookData.bytes, initialGzip: groups.initial.gzip, readerGzip: groups.reader.gzip,
  theatreGzip: groups.theatre.gzip, workerGzip: groups.worker.gzip,
  totalBytes: total.bytes, totalGzip: total.gzip,
})) assert.ok(size <= budgets[key], key + ' exceeds its budget: ' + size + ' > ' + budgets[key]);
const report = {
  verifiedAt: new Date().toISOString(), total, popUp, stageShell, stageBooks, stageBudgets,
  cache: sum(details.filter((e) => e.path !== '/sw.js')),
  groups, budgets, initial: [...initial], mediaIdentical: hashes.size, details,
};
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/size-checks.json'), JSON.stringify(report, null, 2) + '\n');
console.table({ ...groups, total, popUp, stageShell });
console.log(
  'PASS ·',
  hashes.size,
  'distinct, byte-identical media files including both Latin fonts, all 51 integrity checks, size budgets and',
  Object.keys(stageBooks).length,
  'stage books',
);
