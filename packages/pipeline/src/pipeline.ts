import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLocalEnv } from './env.ts';
import { runAudioTimelineStudio } from './stages/audioTimelineStudio.ts';
import { runBookAssemblerVerifier } from './stages/bookAssemblerVerifier.ts';
import { runPopupMotionDirector } from './stages/popupMotionDirector.ts';
import { runStoryPedagogyAuthor } from './stages/storyPedagogyAuthor.ts';
import { runVisualAssetForge } from './stages/visualAssetForge.ts';
import type { PipelineOptions, PipelineRunResult } from './types.ts';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_BOOKS_OUTPUT_DIR = resolve(
  CURRENT_DIR,
  '..',
  '..',
  '..',
  'apps',
  'web',
  'public',
  'books',
);

/**
 * Executes the complete 5-stage AI Automated Book Production Pipeline.
 */
export async function runBookPipeline(
  options: PipelineOptions,
): Promise<PipelineRunResult> {
  const repoRoot = resolve(CURRENT_DIR, '..', '..', '..');
  const env =
    options.env ??
    loadLocalEnv({
      envFilePath: options.envFilePath,
      cwd: repoRoot,
    });

  const outputRootDir = options.outputRootDir
    ? resolve(options.outputRootDir)
    : DEFAULT_BOOKS_OUTPUT_DIR;

  // Stage 1 — Story & Pedagogy Author
  const stage1 = await runStoryPedagogyAuthor({
    theme: options.theme,
    englishLevel: options.englishLevel,
    targetAge: options.targetAge ?? '5-7',
    spreadCount: options.spreadCount ?? 9,
    slug: options.slug,
    offline: options.offline,
    dryRun: options.dryRun,
    env,
    fetchImpl: options.fetchImpl,
  });

  // Stage 2 — Visual Asset Forge
  const visualAssets = await runVisualAssetForge(stage1.storyBible, {
    offline: options.offline ?? !env['OPENAI_API_KEY'],
  });

  // Stage 3 — Popup & Motion Director
  const popupMotion = runPopupMotionDirector(stage1.storyBible, visualAssets);

  // Stage 4 — Audio & Timeline Studio
  const audioTimeline = await runAudioTimelineStudio(
    stage1.storyBible,
    popupMotion,
    {
      offline: options.offline,
      dryRun: options.dryRun,
      env,
      fetchImpl: options.fetchImpl,
    },
  );

  // Stage 5 — Book Assembler & Verifier
  const assembled = runBookAssemblerVerifier({
    storyBible: stage1.storyBible,
    visualAssets,
    popupMotion,
    audioTimeline,
    stage1Qa: stage1.qa,
    outputRootDir,
    dryRun: options.dryRun,
  });

  return {
    slug: stage1.storyBible.slug,
    outputDir: assembled.outputDir,
    manifestPath: assembled.manifestPath,
    bookshelfIndexPath: assembled.bookshelfIndexPath,
    verificationReportPath: assembled.verificationReportPath,
    storyBible: stage1.storyBible,
    visualAssets,
    popupMotion,
    audioTimeline,
    manifest: assembled.manifest,
    verificationReport: assembled.verificationReport,
  };
}
