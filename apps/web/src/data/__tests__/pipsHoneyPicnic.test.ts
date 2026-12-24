import { describe, expect, it } from 'vitest';
import { parseBookManifest, safeParseBookManifest } from '@paperstage/schema';
import {
  BUNDLED_BOOK_ITEM,
  fetchBookshelfCatalog,
} from '../bookLoader.ts';
import { pipsHoneyPicnicManifest } from '../pipsHoneyPicnic.ts';

function estimateSpreadGpuMb(spread: (typeof pipsHoneyPicnicManifest.spreads)[number]): number {
  return (
    spread.sceneLayers.length * 7.5 +
    spread.mechanisms.length * 4.5 +
    spread.characters.length * 11.0
  );
}

describe("Pip's Honey Picnic flagship 9-spread manifest", () => {
  it('passes strict parseBookManifest validation with all 9 spreads', () => {
    const result = safeParseBookManifest(pipsHoneyPicnicManifest);
    expect(result.success).toBe(true);
    expect(() => parseBookManifest(pipsHoneyPicnicManifest)).not.toThrow();
    expect(pipsHoneyPicnicManifest.spreads).toHaveLength(9);
  });

  it('covers all 6 parametric pop-up mechanism types across the 9 spreads', () => {
    const mechanismTypes = new Set(
      pipsHoneyPicnicManifest.spreads.flatMap((s) => s.mechanisms.map((m) => m.type)),
    );
    expect(mechanismTypes).toEqual(
      new Set([
        'v-fold',
        'parallel-box',
        'flap',
        'pull-tab',
        'wheel',
        'accordion-bridge',
      ]),
    );
  });

  it('has strictly monotonic word timestamps, valid hotspots, interactive tasks, and non-dangling cues on every spread', () => {
    for (let i = 0; i < pipsHoneyPicnicManifest.spreads.length; i += 1) {
      const spread = pipsHoneyPicnicManifest.spreads[i]!;
      expect(spread.index).toBe(i);
      expect(spread.sentences.length).toBeGreaterThanOrEqual(1);
      expect(spread.hotspots.length).toBeGreaterThanOrEqual(1);
      expect(spread.interactiveTask).toBeDefined();
      expect(spread.interactiveTask!.promptText.length).toBeGreaterThan(0);

      const trackIds = new Set(spread.audioTracks.map((t) => t.id));
      const sentenceIds = new Set(spread.sentences.map((s) => s.id));
      const charIds = new Set(spread.characters.map((c) => c.id));
      const mechIds = new Set(spread.mechanisms.map((m) => m.id));

      for (const sentence of spread.sentences) {
        expect(sentence.words.length).toBeGreaterThan(0);
        let prevEnd = -1;
        for (const w of sentence.words) {
          expect(w.startMs).toBeGreaterThanOrEqual(0);
          expect(w.endMs).toBeGreaterThan(w.startMs);
          if (prevEnd >= 0) {
            expect(w.startMs).toBeGreaterThanOrEqual(prevEnd);
          }
          prevEnd = w.endMs;
        }
      }

      for (const hs of spread.hotspots) {
        if (hs.linkedMechanismId) {
          expect(mechIds.has(hs.linkedMechanismId)).toBe(true);
        }
        if (hs.linkedCharacterId) {
          expect(charIds.has(hs.linkedCharacterId)).toBe(true);
        }
      }

      for (const cue of spread.autoPlayTimeline.cues) {
        expect(cue.atMs).toBeLessThanOrEqual(spread.autoPlayTimeline.totalDurationMs);
        if (cue.action === 'play-audio') {
          expect(trackIds.has(cue.audioTrackId)).toBe(true);
        }
        if (cue.action === 'highlight-sentence') {
          expect(sentenceIds.has(cue.sentenceId)).toBe(true);
        }
        if (cue.action === 'set-character-state') {
          expect(charIds.has(cue.characterId)).toBe(true);
        }
        if (cue.action === 'trigger-mechanism') {
          expect(mechIds.has(cue.mechanismId)).toBe(true);
        }
      }
    }
  });

  it('stays well under the 250 MB 3-spread sliding window GPU budget across all 9 spreads', () => {
    const perSpreadMb = pipsHoneyPicnicManifest.spreads.map(estimateSpreadGpuMb);
    for (let i = 0; i < perSpreadMb.length; i += 1) {
      let windowMb = 0;
      for (let j = Math.max(0, i - 1); j <= Math.min(perSpreadMb.length - 1, i + 1); j += 1) {
        windowMb += perSpreadMb[j]!;
      }
      expect(windowMb).toBeLessThan(250);
    }
  });

  it('deduplicates flagship Pip\'s Honey Picnic on the bookshelf while keeping additional CLI-generated books', async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify({
          books: [
            {
              slug: 'pips-honey-picnic',
              id: 'pips-honey-picnic',
              title: "Pip's Honey Picnic",
              author: 'PaperStage AI Studio',
              ortStage: 1,
              cefr: 'Pre-A1',
              spreadCount: 9,
              coverColor: '#E5AA68',
              manifestPath: '/books/pips-honey-picnic/book.json',
            },
            {
              slug: 'lumis-lantern-walk',
              id: 'lumis-lantern-walk',
              title: "Lumi's Lantern Walk",
              author: 'PaperStage AI Studio',
              ortStage: 2,
              cefr: 'Pre-A1',
              spreadCount: 9,
              coverColor: '#E5AA68',
              manifestPath: '/books/lumis-lantern-walk/book.json',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    const catalog = await fetchBookshelfCatalog(mockFetch);
    expect(catalog).toHaveLength(2);
    expect(catalog[0]?.id).toBe(BUNDLED_BOOK_ITEM.id);
    expect(catalog[0]?.spreadCount).toBe(9);
    expect(catalog[1]?.slug).toBe('lumis-lantern-walk');
  });
});
