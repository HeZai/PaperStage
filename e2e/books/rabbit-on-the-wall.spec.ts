import { registerLevel1BookTests } from '../level1-helpers.ts';

/** 《Rabbit on the Wall》全 8 维逐本 E2E 与回归验收测试 */
registerLevel1BookTests({
  slug: 'rabbit-on-the-wall',
  expectedTitle: 'Rabbit on the Wall',
  spreads: {
    0: { expectedSfxIds: ['p1-lamp-on'], minPixelDiffRatio: 0.03 },
    1: { expectedSfxIds: ['p2-shadow-hop'], minPixelDiffRatio: 0.03 },
    2: { expectedSfxIds: ['p3-big'], minPixelDiffRatio: 0.03 },
    3: { expectedSfxIds: ['p4-tiny'], minPixelDiffRatio: 0.03 },
    4: { expectedSfxIds: ['p5-lamp-off'], minPixelDiffRatio: 0.03 },
    5: { expectedSfxIds: ['p6-quilt'], minPixelDiffRatio: 0.03 },
  },
});
