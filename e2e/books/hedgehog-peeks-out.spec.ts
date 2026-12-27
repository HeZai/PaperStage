import { registerLevel1BookTests } from '../level1-helpers.ts';

registerLevel1BookTests({
  slug: 'hedgehog-peeks-out',
  expectedTitle: 'Hedgehog Peeks Out',
  spreads: {
    0: { expectedSfxIds: ['p1-thunder'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-curl'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-shell'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-raindrop'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-peek'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-plop'], minPixelDiffRatio: 0.03 },
  },
  renderBudget: {
    minDraws: 8,
    maxDraws: 85,
    minTriangles: 5000,
    maxTriangles: 60_000,
    maxTextures: 135,
  },
});
