import { registerLevel1BookTests } from '../level1-helpers.ts';

registerLevel1BookTests({
  slug: 'grumpy-little-train',
  expectedTitle: 'The Grumpy Little Train',
  renderBudget: {
    minDraws: 8,
    maxDraws: 85,
    minTriangles: 5000,
    maxTriangles: 60_000,
    maxTextures: 135,
  },
  spreads: {
    0: { expectedSfxIds: ['p1-brake'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-track'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-puff'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-inhale'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-whooo'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-butterfly'], minPixelDiffRatio: 0.03 },
  },
});
