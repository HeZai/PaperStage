import { registerLevel1BookTests } from '../level1-helpers.ts';

registerLevel1BookTests({
  slug: 'cloud-bakery',
  expectedTitle: 'The Cloud Bakery',
  spreads: {
    0: { expectedSfxIds: ['p1-shutters'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-knead'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-grow'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-oven'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-float'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-birds'], minPixelDiffRatio: 0.03 },
  },
  renderBudget: {
    minDraws: 8,
    maxDraws: 85,
    minTriangles: 5000,
    maxTriangles: 60_000,
    maxTextures: 135,
  },
});
