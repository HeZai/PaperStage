import { registerLevel1BookTests } from '../level1-helpers.ts';

/** 《Bear Borrows the Moon》逐本 8 维全链路 3D 机关书 E2E 验收 */
registerLevel1BookTests({
  slug: 'bear-borrows-the-moon',
  expectedTitle: 'Bear Borrows the Moon',
  renderBudget: {
    minDraws: 8,
    maxDraws: 85,
    minTriangles: 5000,
    maxTriangles: 60_000,
    maxTextures: 135,
  },
  spreads: {
    0: { expectedSfxIds: ['p1-quilt'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-moon'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-splish'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-bowl'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-tiptoe'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-lullaby'], minPixelDiffRatio: 0.03 },
  },
});
