import { describe, expect, it } from 'vitest';
import { safeParseBookManifest, StageManifestSchema } from '@paperstage/schema';
import { runBookPipeline } from '../pipeline.ts';

async function edition(spreadCount: number, theme = "Pip's Honey Picnic") {
  const { manifest } = await runBookPipeline({
    theme,
    spreadCount,
    englishLevel: 'ort-stage-1-plus',
    offline: true,
    dryRun: true,
    env: {},
  });
  return manifest;
}

describe('Every generated scene has a working target', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])(
    'renumbers the links in a %i-spread edition',
    async (n) => {
      const book = await edition(n);
      expect(book.spreads).toHaveLength(n);
      expect(book.spreads[0]!.title).toMatch(/Wake Up/);
      if (n > 1) expect(book.spreads[Math.min(n, 9) - 1]!.id).toMatch(/sweet-good-night/);
      for (const [i, s] of book.spreads.entries()) {
        expect(s.index).toBe(i);
        expect(s.mechanisms.length).toBeGreaterThan(0);
        expect(s.interactiveTask).toBeDefined();
        const pieces = [...s.mechanisms, ...s.characters, ...s.hotspots, ...s.sentences];
        const ids = new Set(pieces.map((x) => x.id));
        expect(ids.size).toBe(pieces.length);
        for (const id of ids) expect(id.split('-')).toContain('s' + (i + 1));
        for (const h of s.hotspots) {
          if (h.linkedCharacterId) expect(ids.has(h.linkedCharacterId)).toBe(true);
          if (h.linkedMechanismId) expect(ids.has(h.linkedMechanismId)).toBe(true);
        }
        if (s.id.endsWith('hide-and-seek')) {
          const flaps = s.mechanisms.filter((m) => m.type === 'flap');
          expect(flaps).toHaveLength(2);
          expect(flaps[1]!.hingeEdge).not.toBe(flaps[0]!.hingeEdge);
          expect(s.hotspots.map((h) => h.linkedMechanismId)).toEqual(flaps.map((m) => m.id));
        }
        if (s.id.endsWith('too-high'))
          expect(s.mechanisms.find((m) => m.type === 'pull-tab')?.direction).toBe('up');
      }
    },
  );

  it('rejects cross-page targets and missing vocabulary even if the IDs are well formed', async () => {
    const book = await edition(9, "Lumi's Little Treasures");
    const bad = structuredClone(book);
    bad.spreads[0]!.interactiveTask!.targetIds = [book.spreads[1]!.mechanisms[0]!.id];
    const words = bad.spreads.find((s) => s.interactiveTask?.kind === 'find-word')!;
    words.interactiveTask!.targetIds = ['absent'];
    const result = safeParseBookManifest(bad);
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.filter((x) => x.path.includes('targetIds'))).toHaveLength(2);
  });

  it('discards pronunciation and translation annotations on import', async () => {
    const book = await edition(1);
    const line = book.spreads[0]!.sentences[0]!;
    Object.assign(line, { translation: 'unused', pinyin: 'unused' });
    Object.assign(line.words[0]!, { phonetic: 'unused', pinyin: 'unused' });
    const parsed = StageManifestSchema.safeParse(book);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(JSON.stringify(parsed.data)).not.toContain('unused');
  });
});
