import { describe, expect, it } from 'vitest';
import { safeParseBookManifest } from '@paperstage/schema';
import { pipsHoneyPicnicManifest } from '../pipsHoneyPicnic.ts';

describe("Pip's Honey Picnic sample manifest fixture", () => {
  it('passes strict BookManifest schema validation with 5 spreads', () => {
    const result = safeParseBookManifest(pipsHoneyPicnicManifest);
    expect(result.success).toBe(true);
    expect(pipsHoneyPicnicManifest.spreads).toHaveLength(5);
  });

  it('exercises all 6 parametric pop-up mechanism types across the 5 spreads', () => {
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
});
