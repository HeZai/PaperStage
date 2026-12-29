import { registerLevel1BookTests } from '../level1-helpers.ts';

registerLevel1BookTests({
  slug: 'elephant-boots',
  expectedTitle: "Elephant's Rain Boots",
  spreads: {
    0: { expectedSfxIds: ['p1-puddle'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-boot-on'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-tickle'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-croak'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-frog-hop'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-splash'], minPixelDiffRatio: 0.03 },
  },
  renderBudget: {
    minDraws: 8,
    maxDraws: 85,
    minTriangles: 5000,
    maxTriangles: 60_000,
    maxTextures: 135,
  },
});
