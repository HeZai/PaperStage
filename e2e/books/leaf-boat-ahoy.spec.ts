import { registerLevel1BookTests } from '../level1-helpers.ts';

/** 《All Aboard the Leaf Boat!》（leaf-boat-ahoy）8 维全量 E2E 回归验收 */
registerLevel1BookTests({
  slug: 'leaf-boat-ahoy',
  expectedTitle: 'All Aboard the Leaf Boat!',
  spreads: {
    0: { expectedSfxIds: ['p1-hop'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-sail'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-mirror'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-twig'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-paddle'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-lotus'], minPixelDiffRatio: 0.03 },
  },
  renderBudget: {
    minDraws: 8,
    maxDraws: 85,
    minTriangles: 5000,
    maxTriangles: 60_000,
    maxTextures: 135,
  },
});
