import { registerLevel1BookTests } from '../level1-helpers.ts';

// 注册《Little Whale Takes a Breath》完整 8 维逐本 3D 机关书 E2E 回归测试
registerLevel1BookTests({
  slug: 'whale-takes-a-breath',
  expectedTitle: 'Little Whale Takes a Breath',
  spreads: {
    0: { expectedSfxIds: ['p1-dive'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-fish'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-gills'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-swim-up'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-spout'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-tail'], minPixelDiffRatio: 0.03 },
  },
});
