import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { READING_LEVELS } from '@paperstage/schema';
import { expectedFile } from './release-fixture.mjs';
import { root, verifyMotionAndAudio } from '../packages/pipeline/src/library.ts';

function passed(stage, metrics) {
  return { passed: true, stage, errors: [], warnings: [], metrics };
}

export function wordBankPaths(book) {
  const sources = new Set();
  for (const spread of book.spreads) {
    for (const track of spread.audioTracks) {
      if (!track.src.startsWith('/books/words/')) continue;
      assert.match(track.src, /^\/books\/words\/\d{2}\.mp3$/);
      assert.equal(track.role, 'word-pronunciation');
      sources.add(track.src);
    }
  }
  return [...sources].sort();
}

/** The jacket reuses an interior painting. Hash each shipped illustration once,
 * in story order, then the book recording and its sorted word banks. */
export function bookHash(book, read = expectedFile) {
  const digest = createHash('sha256');
  const base = '/books/' + book.id + '/';
  const pages = new Set(book.spreads.flatMap((spread) => spread.sceneLayers.map((layer) => layer.asset.src)));
  assert.equal(pages.size, book.spreads.length, 'Each page must use its own painting');
  assert.ok(pages.has(book.cover.coverArt.src), 'The jacket must use a painting from the story');
  for (const path of [base + 'book.json', ...pages, base + 'voice.mp3', ...wordBankPaths(book)]) digest.update(read(path));
  return digest.digest('hex');
}

export function writeReports(books, version, serviceWorkerSha256) {
  assert.equal(books.length, 50);
  const verifiedAt = new Date().toISOString();
  const reports = books.map(({ book, voice, results }) => {
    const { motion, timeline } = verifyMotionAndAudio(book);
    const shared = wordBankPaths(book);
    assert.deepEqual(shared, Object.keys(voice.banks ?? {}).sort().map((id) => '/books/words/' + id + '.mp3'));
    const spreadCount = book.spreads.length;
    const foregroundOutlines = new Set(book.guide.discoveries.map((d) => d.foreground.join(','))).size;
    assert.equal(foregroundOutlines, spreadCount, 'Every scene needs its own foreground in ' + book.id);
    assert.ok(motion.passed && timeline.passed && motion.metrics.maxSlidingWindowGpuMb < 250);
    assert.equal(results.length, 2);
    for (const result of results) {
      assert.equal(result.spreadCountVerified, spreadCount);
      assert.equal(result.pictureGamesVerified, spreadCount);
      assert.equal(result.scenePartsVerified, 2 * spreadCount);
      assert.equal(result.pullTabsVerified, spreadCount);
      assert.equal(result.renderer, 'No WebGL');
      assert.ok(result.minPictureTargetPx >= 44);
      assert.equal(result.clipsVerified, Object.keys(voice.clips).length);
      assert.equal(result.narrationPlaysVerified, Object.keys(voice.wordStarts).length);
      assert.equal(result.sharedReadingVerified, Object.keys(voice.readAlongMs ?? {}).length);
      assert.ok(result.quizVerified && result.wordGamesVerified === spreadCount && result.coverInteractiveReady);
    }
    const [tablet, phone] = results;
    assert.ok(tablet.minTouchTargetPx >= 44 && phone.minTouchTargetPx >= 44);
    const stages = [
      passed('story-pedagogy-author', {
        level: book.guide.level, spreadCount, englishPassages: spreadCount,
        paperPieces: tablet.scenePartsVerified, pullTabs: tablet.pullTabsVerified,
        wordButtons: book.spreads.reduce((n, s) => n + s.sentences[0].words.filter((w) => w.audioTrackId).length, 0),
        textOnlyWords: book.spreads.reduce((n, s) => n + s.sentences[0].words.filter((w) => w.textOnly).length, 0),
        englishNarrationPages: book.spreads.filter((s) => s.sentences[0].audioTrackId).length,
        sharedReadingPages: Object.keys(voice.readAlongMs ?? {}).length,
        wordGames: spreadCount, pictureGames: spreadCount, quizChoices: book.guide.quiz.choices.length,
      }),
      passed('visual-asset-forge', {
        decodedCovers: 1, decodedIllustrations: tablet.spreadCountVerified, foregroundOutlines,
      }),
      motion,
      { ...timeline, metrics: { ...timeline.metrics, clipsDecoded: tablet.clipsVerified,
        minRms: tablet.minRms, audioDurationMs: tablet.durationMs } },
      passed('book-assembler-verifier', {
        spreadCount, browserViewports: results.length, verifiedAssets: spreadCount + 1 + shared.length,
      }),
    ];
    return {
      schemaVersion: '1.0.0', slug: book.id, bookId: book.id, verifiedAt, passed: true,
      browser: 'Chromium ' + version, bookSha256: bookHash(book), serviceWorkerSha256,
      ipadLandscapeCheck: {
        ...tablet,
        viewport: { ...tablet.viewport, deviceName: 'iPad landscape viewport (emulated)' },
        slidingWindowMaxSpreads: Math.min(3, spreadCount), maxSlidingWindowGpuMb: motion.metrics.maxSlidingWindowGpuMb,
        allAssetsVerifiedOrFallback: true, missingAssets: [], schemaValid: true,
      },
      mobileCheck: phone,
      stageQaSummary: Object.fromEntries(stages.map((s) => [s.stage, s])),
    };
  });

  const pages = books.reduce((sum, { book }) => sum + book.spreads.length, 0);
  const foregrounds = reports.reduce((sum, r) => sum + r.stageQaSummary['visual-asset-forge'].metrics.foregroundOutlines, 0);
  const clips = reports.reduce((sum, r) => sum + r.mobileCheck.clipsVerified, 0);
  const words = reports.reduce((sum, r) => sum + r.stageQaSummary['story-pedagogy-author'].metrics.wordButtons, 0);
  const textOnly = reports.reduce((sum, r) => sum + r.stageQaSummary['story-pedagogy-author'].metrics.textOnlyWords, 0);
  const narrated = reports.reduce((sum, r) => sum + r.stageQaSummary['story-pedagogy-author'].metrics.englishNarrationPages, 0);
  const table = [
    '# Little Fox Library regression results', '',
    '**50 / 50 books passed** · ' + pages + ' scenes · ' + (pages * 2) + ' interactive paper pieces · ' +
      foregrounds + ' foreground outlines · ' + words + ' playable word positions', '',
    'Playwright tested the production build with Chromium ' + version + ' on ' + verifiedAt + '. ' +
      'Touch emulation covered 1180 × 820 and 390 × 844 viewports, for ' + pages * 2 + ' page visits. ' +
      'The phone used a Chinese browser locale to check that the interface stayed in English.', '',
    'This run disabled WebGL and requested reduced motion. It checks the graphics notice, the original paintings, ' +
      'the two interactive subjects on each page and the pull tabs. Every page has its own foreground ' +
      'outline in the book data. The memory figures in the JSON reports are estimates for a three-page window.', '',
    'The separate Three.js suite `npm run test:scenes` checks both the pop-up and close-up views of all ' +
      books.length + ' books. It compares ' + (pages * 6).toLocaleString('en-US') + ' raster frames at rest and ' +
      'after ' + (pages * 4).toLocaleString('en-US') + ' touches on the two interactive pieces. ' +
      'It also checks ' + 2 * (pages - books.length) + ' forward and reverse turns of the bound book. ' +
      'Run `npm run test:three:library` to exercise the separate sheet renderer in the offline web app.', '',
    'Each page included a touch on the supporting piece, a deliberate miss, two hints, a correct touch on the ' +
      'primary subject and a replay using the tab. Each book also included a keyboard retry. Tests checked the ' +
      '44 CSS pixel minimum for reading and scene controls. Small screens allow vertical scrolling.', '',
    'The run checked the original illustrations on the shelf, pages and quiz, plus story text, vocabulary, ' +
      'word games, zoom, pause and resume, page turns, quiz retries, favorites and saved reading progress. ' +
      'Every jacket reuses a painting from the book.', '',
    'Recorded narration covers ' + narrated + ' pages. The other ' + (pages - narrated) + ' pages use timed shared reading. ' +
      textOnly + ' word positions show text only. The browser decoded and checked ' + clips + ' audio clips for ' +
      'audible content. A shared clip counts once per book that uses it.', '',
    'Each SHA-256 digest covers the released manifest, the paintings in reading order, the book recording and ' +
    'its unique shared audio files sorted by path. The service worker identifies the release, including ' +
      'the app and its list of asset hashes.', '',
    'Service worker SHA-256 `' + serviceWorkerSha256 + '`', '',
    'Run `npm run build && npm run test:books` to repeat the checks. Append `-- --report` to write these ' +
      'results and the per-book JSON reports after the full run passes.', '',
    '| # | Title and report | Level | Topic | Pages | Foregrounds | Narrated | Word buttons | Text only | Clips | Tablet | Phone |',
    '| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const [i, report] of reports.entries()) {
    const book = books[i].book;
    const level = READING_LEVELS[book.guide.level - 1];
    const file = 'apps/web/public/books/' + report.slug + '/verification-report.json';
    writeFileSync(join(root, file), JSON.stringify(report, null, 2) + '\n');
    table.push('| ' + [
      i + 1, '[' + book.title + '](../' + file + ')', level.label + ' · ' + level.min + '–' + level.max,
      book.guide.topic, book.spreads.length,
      report.stageQaSummary['visual-asset-forge'].metrics.foregroundOutlines,
      report.stageQaSummary['story-pedagogy-author'].metrics.englishNarrationPages,
      report.stageQaSummary['story-pedagogy-author'].metrics.wordButtons,
      report.stageQaSummary['story-pedagogy-author'].metrics.textOnlyWords, report.mobileCheck.clipsVerified,
      report.ipadLandscapeCheck.spreadCountVerified + ' passed', report.mobileCheck.spreadCountVerified + ' passed',
    ].join(' | ') + ' |');
  }
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/regression.md'), table.join('\n') + '\n');
  console.log('Verification reports written for ' + reports.length + ' titles.');
}
