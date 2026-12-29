import { registerLevel1BookTests } from '../level1-helpers.ts';

// 《A Seed Stretches》8 维完整 3D 机关书 E2E 回归验收
registerLevel1BookTests({
  slug: 'seed-stretches',
  expectedTitle: 'A Seed Stretches',
  spreads: {
    0: { expectedSfxIds: ['p1-soil'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-rain'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-pop'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-root'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-shoot'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-sun'], minPixelDiffRatio: 0.03 },
  },
});
