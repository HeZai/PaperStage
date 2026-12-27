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

/** Hash the wire-format manifest, cover, spreads, local audio and sorted shared files. */
export function bookHash(book, read = expectedFile) {
  const digest = createHash('sha256');
  const files = ['book.json', 'cover.webp', ...book.spreads.map((p) => p.id + '.webp'), 'voice.mp3'];
  for (const file of files) digest.update(read('/books/' + book.id + '/' + file));
  for (const path of wordBankPaths(book)) digest.update(read(path));
  return digest.digest('hex');
}

export function writeReports(books, version) {
  assert.equal(books.length, 50);
  const verifiedAt = new Date().toISOString();
  const reports = books.map(({ book, voice, results }) => {
    const { motion, timeline } = verifyMotionAndAudio(book);
    const shared = wordBankPaths(book);
    assert.deepEqual(shared, Object.keys(voice.banks ?? {}).sort().map((id) => '/books/words/' + id + '.mp3'));
    const spreadCount = book.spreads.length;
    assert.ok(motion.passed && timeline.passed && motion.metrics.maxSlidingWindowGpuMb < 250);
    assert.equal(results.length, 2);
    for (const result of results) {
      assert.equal(result.spreadCountVerified, spreadCount);
      assert.equal(result.pictureGamesVerified, spreadCount);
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
        level: book.guide.level, spreadCount, bilingualPassages: spreadCount,
        pinyinSyllables: book.spreads.reduce((n, s) => n + s.sentences[0].pinyin.length, 0),
        wordButtons: book.spreads.reduce((n, s) => n + s.sentences[0].words.filter((w) => w.audioTrackId).length, 0),
        textOnlyWords: book.spreads.reduce((n, s) => n + s.sentences[0].words.filter((w) => w.textOnly).length, 0),
        englishNarrationPages: book.spreads.filter((s) => s.sentences[0].audioTrackId).length,
        sharedReadingPages: Object.keys(voice.readAlongMs ?? {}).length,
        wordGames: spreadCount, pictureGames: spreadCount, quizChoices: book.guide.quiz.choices.length,
      }),
      passed('visual-asset-forge', { decodedCovers: 1, decodedIllustrations: tablet.spreadCountVerified }),
      motion,
      { ...timeline, metrics: { ...timeline.metrics, clipsDecoded: tablet.clipsVerified,
        minRms: tablet.minRms, audioDurationMs: tablet.durationMs } },
      passed('book-assembler-verifier', {
        spreadCount, browserViewports: results.length, verifiedAssets: spreadCount + 2 + shared.length,
      }),
    ];
    return {
      schemaVersion: '1.0.0', slug: book.id, bookId: book.id, verifiedAt, passed: true,
      browser: 'Chromium ' + version, bookSha256: bookHash(book),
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
  const clips = reports.reduce((sum, r) => sum + r.mobileCheck.clipsVerified, 0);
  const words = reports.reduce((sum, r) => sum + r.stageQaSummary['story-pedagogy-author'].metrics.wordButtons, 0);
  const textOnly = reports.reduce((sum, r) => sum + r.stageQaSummary['story-pedagogy-author'].metrics.textOnlyWords, 0);
  const narrated = reports.reduce((sum, r) => sum + r.stageQaSummary['story-pedagogy-author'].metrics.englishNarrationPages, 0);
  const table = [
    '# 小狐绘本馆逐册回归记录', '',
    '**50 / 50 通过**　' + pages + ' 页　' + (pages + books.length) + ' 张封面与插图　' + words + ' 个英文点读位置', '',
    '英文旁白覆盖 ' + narrated + ' 页，另有 ' + (pages - narrated) + ' 页采用亲子共读。' + textOnly + ' 个英文词位只显示文本。中文可显示汉字和拼音，自动翻页时无中文旁白。', '',
    '测试时间为 ' + verifiedAt + '。使用 Playwright 和 Chromium ' + version + ' 在生产构建上模拟触屏，分别以横屏 1180 × 820 和竖屏 390 × 844 跑完全部绘本。共核对 ' + pages * 2 + ' 个页面，每页实测看图和找词两种游戏。', '',
    '看图题均先点错，再核对两级提示，按原图坐标点中目标，确认答对回应和星星数量。每本书都检查重新答题、键盘操作和刷新后的进度。', '',
    '每册从搜索进入，核对封面、每页插图、双语文本和逐字拼音。实际操作放大、词卡、自动朗读或定时翻页、暂停续播、点读、翻页、答错重试、读后题、收藏与断点续读。浏览器实际解码并检查了 ' + clips + ' 个非静音片段，音频列按册内去重后的片段数统计。同一单词跨书分别计数。', '',
    '每本书的核验还包括压缩后还原的书稿与源稿一致、媒体引用、时间轴及交互结构。横屏和竖屏均检查正文阅读按钮最小边长 44 CSS 像素。窄屏允许纵向滚动。报告中的显存为三页滑动窗口的模型估算。测试覆盖浏览器模拟环境，无实机或人工评审认证。', '',
    '每册 SHA-256 按发布版书稿、封面、内页顺序、该书录音、按路径排序并去重的共享录音依次计算。网页和单文件使用同一份发布版书稿。', '',
    '执行 \x60npm run build && npm run test:books\x60 可复查。加上 \x60-- --report\x60 可以在所有检查成功后更新本表及每册的 JSON 报告。', '',
    '| 序号 | 书名与详细报告 | 分级 | 主题 | 页数 | 有旁白页 | 点读位置 | 纯文字词位 | 音频 | 平板横屏 | 手机竖屏 |',
    '| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const [i, report] of reports.entries()) {
    const book = books[i].book;
    const level = READING_LEVELS[book.guide.level - 1];
    const file = 'apps/web/public/books/' + report.slug + '/verification-report.json';
    writeFileSync(join(root, file), JSON.stringify(report, null, 2) + '\n');
    table.push('| ' + [
      i + 1, '[' + book.title + '](../' + file + ')', level.label + ' ' + level.min + '–' + level.max + ' 岁',
      book.guide.topic, book.spreads.length,
      report.stageQaSummary['story-pedagogy-author'].metrics.englishNarrationPages,
      report.stageQaSummary['story-pedagogy-author'].metrics.wordButtons,
      report.stageQaSummary['story-pedagogy-author'].metrics.textOnlyWords, report.mobileCheck.clipsVerified,
      report.ipadLandscapeCheck.spreadCountVerified + ' 页通过', report.mobileCheck.spreadCountVerified + ' 页通过',
    ].join(' | ') + ' |');
  }
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/regression.md'), table.join('\n') + '\n');
  console.log('Verification reports written for ' + reports.length + ' titles.');
}
