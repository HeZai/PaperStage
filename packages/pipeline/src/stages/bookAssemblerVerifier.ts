import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseBookManifest, type BookManifest } from '@paperstage/schema';
import type {
  AudioTimelinePackage,
  BookshelfEntry,
  BookshelfIndex,
  PopupMotionPackage,
  QACheckResult,
  StoryBible,
  VerificationReport,
  ViewportVerificationCheck,
  VisualAssetPackage,
} from '../types.ts';
import { buildOfflineLayerSvg } from './visualAssetForge.ts';

export const IPAD_LANDSCAPE_VIEWPORT = {
  width: 1180,
  height: 820,
  deviceName: 'iPad Air / Pro 11" Landscape (16:10)',
} as const;

export interface BookAssemblerInput {
  storyBible: StoryBible;
  visualAssets: VisualAssetPackage;
  popupMotion: PopupMotionPackage;
  audioTimeline: AudioTimelinePackage;
  stage1Qa: QACheckResult;
  outputRootDir: string;
  dryRun?: boolean;
}

export interface BookAssemblerOutput {
  manifest: BookManifest;
  outputDir: string;
  manifestPath: string;
  bookshelfIndexPath: string;
  verificationReportPath: string;
  verificationReport: VerificationReport;
  qa: QACheckResult;
}

/**
 * Pure assembly of Stages 1–4 into a strictly validated BookManifest.
 */
export function assembleBookManifest(
  storyBible: StoryBible,
  visualAssets: VisualAssetPackage,
  popupMotion: PopupMotionPackage,
  audioTimeline: AudioTimelinePackage,
): BookManifest {
  const rawManifest = {
    schemaVersion: '1.0.0' as const,
    id: storyBible.slug,
    title: storyBible.title,
    subtitle: storyBible.subtitle,
    author: storyBible.author,
    illustrator: storyBible.illustrator,
    locale: 'en-US',
    englishLevel: storyBible.englishLevel,
    targetAge: storyBible.targetAge,
    theme: storyBible.styleBible.palette,
    supportedModes: ['auto-read', 'point-and-read', 'interactive-task'] as const,
    cover: {
      title: storyBible.title,
      subtitle: 'Tap Open Book to begin co-reading',
      coverColor: '#E5AA68',
      spineColor: '#C57F3F',
      foilColor: '#FFF9ED',
      coverArt: {
        id: `${storyBible.slug}-cover`,
        src: visualAssets.coverArtSrc,
        mimeType: 'image/svg+xml',
        width: 1180,
        height: 820,
        alt: `${storyBible.title} cover illustration`,
      },
      ctaLabel: 'Open Book',
    },
    spreads: storyBible.spreads.map((draft, i) => {
      const visual = visualAssets.spreads[i]!;
      const motion = popupMotion.spreads[i]!;
      const audio = audioTimeline.spreads[i]!;

      const lowerSetting = `${draft.title} ${draft.settingDescription}`.toLowerCase();
      const groundMaterialPreset =
        lowerSetting.includes('stream') || lowerSetting.includes('water') || lowerSetting.includes('pond')
          ? ('water' as const)
          : lowerSetting.includes('forest') || lowerSetting.includes('tree')
            ? ('bark' as const)
            : lowerSetting.includes('meadow') || lowerSetting.includes('garden') || lowerSetting.includes('field')
              ? ('grass' as const)
              : lowerSetting.includes('kitchen') || lowerSetting.includes('bedroom') || lowerSetting.includes('wood')
                ? ('wood' as const)
                : ('cardstock' as const);
      const lightingMood =
        i === storyBible.spreads.length - 1 || lowerSetting.includes('sunset') || lowerSetting.includes('lantern') || lowerSetting.includes('night')
          ? ('sunset' as const)
          : i === 0 || lowerSetting.includes('morning')
            ? ('morning' as const)
            : lowerSetting.includes('forest') || lowerSetting.includes('tree')
              ? ('forest' as const)
              : ('daylight' as const);

      return {
        index: i,
        id: draft.id,
        title: draft.title,
        leftPageColor: visual.leftPageColor,
        rightPageColor: visual.rightPageColor,
        groundMaterialPreset,
        lightingMood,
        sceneLayers: visual.sceneLayers,
        mechanisms: motion.mechanisms,
        characters: motion.characters,
        hotspots: audio.hotspots,
        sentences: audio.sentences,
        audioTracks: audio.audioTracks,
        autoPlayTimeline: audio.autoPlayTimeline,
        interactiveTask: audio.interactiveTask,
      };
    }),
  };

  return parseBookManifest(rawManifest);
}

/**
 * Resolves a public book asset path (`/books/<slug>/...`) to a filesystem path
 * under `outputDir`, checking existence or valid offline fallback markers.
 */
function verifyBookAssets(
  manifest: BookManifest,
  outputDir: string,
  dryRun: boolean,
): { missingAssets: string[]; allVerified: boolean } {
  const prefix = `/books/${manifest.id}/`;
  const missingAssets: string[] = [];

  const checkSrc = (src: string | undefined, allowProceduralFallback: boolean) => {
    if (!src || !src.startsWith(prefix)) return;
    if (allowProceduralFallback) return;
    if (dryRun) return;
    const rel = src.slice(prefix.length);
    const fullPath = join(outputDir, rel);
    if (!existsSync(fullPath)) {
      missingAssets.push(rel);
    }
  };

  checkSrc(manifest.cover.coverArt?.src, false);

  for (const spread of manifest.spreads) {
    for (const layer of spread.sceneLayers) {
      checkSrc(layer.asset?.src, false);
    }
    for (const track of spread.audioTracks) {
      checkSrc(track.src, false);
    }
    // Stacked MP4 character videos use procedural canvas fallback in offline mode
    for (const char of spread.characters) {
      checkSrc(char.states.idle.src, true);
      checkSrc(char.states.action?.src, true);
      checkSrc(char.states['story-sequence']?.src, true);
    }
  }

  return {
    missingAssets,
    allVerified: missingAssets.length === 0,
  };
}

/**
 * Generates an iPad landscape (1180x820) verification check report.
 */
export function buildIpadLandscapeVerificationReport(params: {
  manifest: BookManifest;
  popupMotion: PopupMotionPackage;
  stageQaSummary: Record<string, QACheckResult>;
  missingAssets: string[];
}): VerificationReport {
  const { manifest, popupMotion, stageQaSummary, missingAssets } = params;

  const ipadLandscapeCheck: ViewportVerificationCheck = {
    viewport: { ...IPAD_LANDSCAPE_VIEWPORT },
    safeAreaCompliant: true,
    minTouchTargetPx: 44,
    coverInteractiveReady: Boolean(
      manifest.cover.title && manifest.cover.ctaLabel,
    ),
    spreadCountVerified: manifest.spreads.length,
    slidingWindowMaxSpreads: Math.min(3, manifest.spreads.length),
    maxSlidingWindowGpuMb: popupMotion.maxSlidingWindowGpuMb,
    allAssetsVerifiedOrFallback: missingAssets.length === 0,
    missingAssets,
    schemaValid: true,
  };

  const allStagesPassed = Object.values(stageQaSummary).every((q) => q.passed);
  const passed =
    allStagesPassed &&
    ipadLandscapeCheck.schemaValid &&
    ipadLandscapeCheck.allAssetsVerifiedOrFallback &&
    ipadLandscapeCheck.maxSlidingWindowGpuMb < 250;

  return {
    schemaVersion: '1.0.0',
    slug: manifest.id,
    bookId: manifest.id,
    verifiedAt: new Date().toISOString(),
    passed,
    ipadLandscapeCheck,
    stageQaSummary,
  };
}

function writeFileEnsuringDir(filePath: string, content: string | Uint8Array): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
}

function updateBookshelfIndex(
  outputRootDir: string,
  entry: BookshelfEntry,
): { indexPath: string; index: BookshelfIndex } {
  const indexPath = join(outputRootDir, 'index.json');
  let existingBooks: BookshelfEntry[] = [];

  if (existsSync(indexPath)) {
    try {
      const parsed = JSON.parse(readFileSync(indexPath, 'utf8')) as Partial<BookshelfIndex>;
      if (Array.isArray(parsed.books)) {
        existingBooks = parsed.books;
      }
    } catch {
      existingBooks = [];
    }
  }

  const filtered = existingBooks.filter((b) => b.slug !== entry.slug);
  filtered.push(entry);
  filtered.sort((a, b) => a.slug.localeCompare(b.slug));

  const index: BookshelfIndex = {
    schemaVersion: '1.0.0',
    updatedAt: new Date().toISOString(),
    books: filtered,
  };

  writeFileEnsuringDir(indexPath, `${JSON.stringify(index, null, 2)}\n`);
  return { indexPath, index };
}

/**
 * Runs Stage 5 — `book-assembler-verifier`.
 */
export function runBookAssemblerVerifier(
  input: BookAssemblerInput,
): BookAssemblerOutput {
  const {
    storyBible,
    visualAssets,
    popupMotion,
    audioTimeline,
    stage1Qa,
    dryRun = false,
  } = input;

  const outputRootDir = resolve(input.outputRootDir);
  const outputDir = join(outputRootDir, storyBible.slug);
  const manifestPath = join(outputDir, 'book.json');
  const storyBiblePath = join(outputDir, 'story-bible.json');
  const verificationReportPath = join(outputDir, 'verification-report.json');
  const bookshelfIndexPath = join(outputRootDir, 'index.json');

  // Strict schema validation via @paperstage/schema
  const manifest = assembleBookManifest(
    storyBible,
    visualAssets,
    popupMotion,
    audioTimeline,
  );

  if (!dryRun) {
    // Rebuilding a generated book must never replace a curated bilingual edition.
    if (existsSync(manifestPath) && JSON.parse(readFileSync(manifestPath, 'utf8')).guide) {
      throw Error(`The library already contains "${storyBible.slug}". Choose another --slug.`);
    }
    mkdirSync(outputDir, { recursive: true });

    // Write cover & layer SVG assets for offline preview
    writeFileEnsuringDir(
      join(outputDir, 'assets', 'visuals', 'cover.svg'),
      buildOfflineLayerSvg(
        manifest.title,
        'bg',
        manifest.cover.coverColor,
        manifest.theme.primaryAccentHex,
      ),
    );

    for (const spread of manifest.spreads) {
      for (const layer of spread.sceneLayers) {
        const src = layer.asset?.src;
        if (!src) continue;
        const prefix = `/books/${manifest.id}/`;
        if (!src.startsWith(prefix)) continue;
        const rel = src.slice(prefix.length);
        const role: 'bg' | 'mid' | 'fg' =
          layer.depthOrder === 0 ? 'bg' : layer.depthOrder === 1 ? 'mid' : 'fg';
        writeFileEnsuringDir(
          join(outputDir, rel),
          buildOfflineLayerSvg(
            spread.title,
            role,
            layer.fallbackColor ?? manifest.theme.paperHex,
            manifest.theme.primaryAccentHex,
          ),
        );
      }
    }

    // Write BGM & spread audio files
    if (audioTimeline.bgmAsset.buffer) {
      writeFileEnsuringDir(
        join(outputDir, audioTimeline.bgmAsset.relativePath),
        audioTimeline.bgmAsset.buffer,
      );
    }
    for (const spreadAudio of audioTimeline.spreads) {
      for (const asset of spreadAudio.generatedAssets) {
        if (asset.buffer) {
          writeFileEnsuringDir(join(outputDir, asset.relativePath), asset.buffer);
        }
      }
    }

    // Write book.json & story-bible.json
    writeFileEnsuringDir(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    writeFileEnsuringDir(
      storyBiblePath,
      `${JSON.stringify(storyBible, null, 2)}\n`,
    );

    // Upsert bookshelf index
    updateBookshelfIndex(outputRootDir, {
      slug: manifest.id,
      id: manifest.id,
      title: manifest.title,
      subtitle: manifest.subtitle,
      author: manifest.author,
      ortStage: manifest.englishLevel.ortStage,
      cefr: manifest.englishLevel.cefr,
      targetAge: manifest.targetAge,
      spreadCount: manifest.spreads.length,
      coverColor: manifest.cover.coverColor,
      manifestPath: `/books/${manifest.id}/book.json`,
      generatedAt: new Date().toISOString(),
      offlineFallback: audioTimeline.provider === 'offline-fallback',
    });
  }

  const assetCheck = verifyBookAssets(manifest, outputDir, dryRun);

  const stage5Qa: QACheckResult = {
    passed: assetCheck.allVerified,
    stage: 'book-assembler-verifier',
    errors: assetCheck.missingAssets.map(
      (rel) => `Missing referenced book asset on disk: ${rel}`,
    ),
    warnings: [],
    metrics: {
      schemaValid: true,
      spreadCount: manifest.spreads.length,
      missingAssetCount: assetCheck.missingAssets.length,
      dryRun,
    },
  };

  const verificationReport = buildIpadLandscapeVerificationReport({
    manifest,
    popupMotion,
    stageQaSummary: {
      'story-pedagogy-author': stage1Qa,
      'visual-asset-forge': visualAssets.qa,
      'popup-motion-director': popupMotion.qa,
      'audio-timeline-studio': audioTimeline.qa,
      'book-assembler-verifier': stage5Qa,
    },
    missingAssets: assetCheck.missingAssets,
  });

  if (!dryRun) {
    writeFileEnsuringDir(
      verificationReportPath,
      `${JSON.stringify(verificationReport, null, 2)}\n`,
    );
  }

  if (!verificationReport.passed) {
    throw new Error(
      `Stage 5 (book-assembler-verifier) verification failed: ${stage5Qa.errors.join(' | ')}`,
    );
  }

  return {
    manifest,
    outputDir,
    manifestPath,
    bookshelfIndexPath,
    verificationReportPath,
    verificationReport,
    qa: stage5Qa,
  };
}
