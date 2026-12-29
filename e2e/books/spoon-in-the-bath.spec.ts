import { registerLevel1BookTests } from '../level1-helpers.ts';

/** 《A Bath for Little Spoon》（spoon-in-the-bath）8 维完整 3D 机关书 E2E 验收 */
registerLevel1BookTests({
  slug: 'spoon-in-the-bath',
  expectedTitle: 'A Bath for Little Spoon',
  spreads: {
    0: { expectedSfxIds: ['p1-clink'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-soup'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-yogurt'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-bubbles'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-scrub'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-mirror'], minPixelDiffRatio: 0.03 },
  },
  renderBudget: {
    minDraws: 8,
    maxDraws: 85,
    minTriangles: 5000,
    maxTriangles: 60_000,
    maxTextures: 135,
  },
});
