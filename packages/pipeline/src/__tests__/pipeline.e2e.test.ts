import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBookManifest } from '@paperstage/schema';
import { afterEach, describe, expect, it } from 'vitest';
import { isValidWavBuffer } from '../audio/offlineWav.ts';
import { runCli } from '../cli.ts';
import { runBookPipeline } from '../pipeline.ts';
import type { BookshelfIndex, VerificationReport } from '../types.ts';

const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  '..',
);

describe('End-to-End 5-Stage Offline Book Pipeline & Agent Skills', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('generates a complete 9-spread BookManifest that passes parseBookManifest with zero errors', async () => {
    const outRoot = mkdtempSync(join(tmpdir(), 'paperstage-e2e-'));
    tempDirs.push(outRoot);

    const result = await runBookPipeline({
      theme: "Pip's Honey Picnic",
      englishLevel: 'ort-stage-1-plus',
      targetAge: '5-7',
      spreadCount: 9,
      slug: 'pips-honey-picnic-test',
      offline: true,
      outputRootDir: outRoot,
    });

    expect(result.manifest.spreads).toHaveLength(9);
    expect(result.verificationReport.passed).toBe(true);
    expect(result.verificationReport.ipadLandscapeCheck.viewport).toEqual({
      width: 1180,
      height: 820,
      deviceName: 'iPad Air / Pro 11" Landscape (16:10)',
    });

    // Verify files written on disk
    expect(existsSync(result.manifestPath)).toBe(true);
    expect(existsSync(result.bookshelfIndexPath)).toBe(true);
    expect(existsSync(result.verificationReportPath)).toBe(true);

    const rawBookJson = JSON.parse(readFileSync(result.manifestPath, 'utf8'));
    const validated = parseBookManifest(rawBookJson);
    expect(validated.id).toBe('pips-honey-picnic-test');
    expect(validated.spreads).toHaveLength(9);

    const index = JSON.parse(
      readFileSync(result.bookshelfIndexPath, 'utf8'),
    ) as BookshelfIndex;
    expect(index.books).toHaveLength(1);
    expect(index.books[0]!.slug).toBe('pips-honey-picnic-test');

    const report = JSON.parse(
      readFileSync(result.verificationReportPath, 'utf8'),
    ) as VerificationReport;
    expect(report.passed).toBe(true);
    expect(report.ipadLandscapeCheck.allAssetsVerifiedOrFallback).toBe(true);

    // Verify generated WAV files are valid RIFF/WAVE PCM buffers
    const firstTrack = validated.spreads[0]!.audioTracks[0]!;
    const relTrackPath = firstTrack.src.replace(`/books/${validated.id}/`, '');
    const wavBytes = readFileSync(join(result.outputDir, relTrackPath));
    expect(isValidWavBuffer(wavBytes)).toBe(true);
  });

  it('runs via local CLI for a custom theme and upserts index.json without clobbering prior books', async () => {
    const outRoot = mkdtempSync(join(tmpdir(), 'paperstage-cli-'));
    tempDirs.push(outRoot);

    const exit1 = await runCli([
      '--theme',
      "Pip's Honey Picnic",
      '--level',
      'ort-stage-1-plus',
      '--spreads',
      '6',
      '--slug',
      'book-one',
      '--output-dir',
      outRoot,
      '--offline',
    ]);
    const exit2 = await runCli([
      '--theme',
      "Lumi's Lantern Walk",
      '--level',
      'ort-stage-2',
      '--spreads',
      '6',
      '--slug',
      'book-two',
      '--output-dir',
      outRoot,
      '--offline',
    ]);

    expect(exit1).toBe(0);
    expect(exit2).toBe(0);

    const index = JSON.parse(
      readFileSync(join(outRoot, 'index.json'), 'utf8'),
    ) as BookshelfIndex;
    expect(index.books.map((b) => b.slug)).toEqual(['book-one', 'book-two']);
  });

  it('includes all 5 standardized Agent Skills and NO GitHub Actions book-generation workflow', () => {
    const expectedSkills = [
      'story-pedagogy-author',
      'visual-asset-forge',
      'popup-motion-director',
      'audio-timeline-studio',
      'book-assembler-verifier',
    ];

    for (const skill of expectedSkills) {
      const skillPath = join(REPO_ROOT, 'skills', skill, 'SKILL.md');
      expect(existsSync(skillPath)).toBe(true);
      const content = readFileSync(skillPath, 'utf8');
      expect(content).toMatch(new RegExp(`^---[\\s\\S]*name:\\s*${skill}[\\s\\S]*description:\\s*.+[\\s\\S]*---`, 'm'));
    }

    // Explicitly verify NO GitHub Actions book-generation workflow exists
    expect(
      existsSync(join(REPO_ROOT, '.github', 'workflows', 'generate-book.yml')),
    ).toBe(false);
  });
});
