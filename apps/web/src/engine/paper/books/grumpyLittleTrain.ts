import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import atlasJson from '../../../../public/paper/books/grumpy-little-train/atlas.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, type AtlasMap, type PaperContext } from '../art.ts';
import {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type BookLighting,
  type BookStageModule,
} from '../bookTypes.ts';
import { pivot, sparkle, wood } from '../craft.ts';
import type { Diorama } from '../diorama.ts';
import { arc } from '../motion.ts';
import { grain, impastoStrokes, randomSource, skyBackdrop, watercolorWash } from '../paint.ts';
import { pageY } from '../volume.ts';

const SLUG = 'grumpy-little-train';

/** 复古欧式厚涂油画风主色板（严格对齐原画风格档案） */
const PALETTE = {
  skyTop: '#6EB0E4',
  skyMid: '#88C1EA',
  skyHorizon: '#E4F1FA',
  angrySkyTop: '#7FB2D8',
  angrySkyMid: '#C5D5E2',
  angrySkyHorizon: '#F3DFC8',
  calmSkyTop: '#76BBE8',
  calmSkyMid: '#A5D3F0',
  calmSkyHorizon: '#EDF6FB',
  hillDark: '#55743E',
  hillOlive: '#67874A',
  hillSage: '#8A9C64',
  hillSun: '#A9B878',
  gravel: '#C8A368',
  gravelDark: '#A8824B',
  gravelLight: '#E1C798',
  sleeper: '#6F4B2E',
  sleeperDark: '#4D311B',
  railSteel: '#6A787A',
  railShine: '#DCE6E7',
  tealDark: '#137272',
  tealMid: '#3D6F65',
  brass: '#D69E30',
  amber: '#F29D07',
  signalRed: '#EF6951',
  brickRed: '#CC4A3F',
  steamCream: '#F6E7DA',
  daisyPink: '#E372B0',
  ironDark: '#213738',
  paperCream: '#F7EFE1',
} as const;

/** 信号灯亮红呼吸光晕色标 */
const RED_SIGNAL_GLOW: readonly [number, string][] = [
  [0, '#ff7d63fa'],
  [0.24, '#ef6951bd'],
  [0.54, '#cc4a3f4a'],
  [1, '#cc4a3f00'],
];

/** 明快晴日暖阳光晕色标 */
const SUN_GLOW: readonly [number, string][] = [
  [0, '#fffbe0f0'],
  [0.28, '#ffe08a88'],
  [0.62, '#f29d0728'],
  [1, '#f29d0700'],
];

/** 舒缓呼吸青蓝微风光晕色标 */
const BREATH_GLOW: readonly [number, string][] = [
  [0, '#eefcfff2'],
  [0.28, '#88c1eab0'],
  [0.6, '#13727238'],
  [1, '#13727200'],
];

/** P3 生气车头暖红脉冲光晕色标 */
const ANGRY_GLOW: readonly [number, string][] = [
  [0, '#ff8d6de6'],
  [0.34, '#ef695175'],
  [0.72, '#cc4a3f22'],
  [1, '#cc4a3f00'],
];

/** P6 粉雏菊暖粉光晕色标 */
const DAISY_GLOW: readonly [number, string][] = [
  [0, '#fff2faeb'],
  [0.3, '#f29bc888'],
  [0.64, '#e372b029'],
  [1, '#e372b000'],
];

const SHEETS = sheetsFromAtlasJson(atlasJson);
/** 直接采用已过审的 12 个纯净单连通原画精灵，避免硬切分产生矩形底框 */
const ATLAS: AtlasMap = atlasFromJson(atlasJson);

/** 严格对齐 voice.json dialogues[] 的纯英文角色台词 */
const TRAIN_DIALOGUES = [
  'Hmph! Red light again! I want to chug down the hill!',
  'Slow breath in... long breath out. Whooo!',
  'Look at that pretty butterfly! I can wait right here.',
] as const;

/** 构造机关跨阈边沿 SFX 触发器（仅触发音效，绝不污染 3D 变换确定性） */
function createSfxTrigger(set: Diorama, sfxId: string, threshold = 0.45) {
  let prev: number | null = null;
  return (open: number, progress: number) => {
    if (open < 0.99) {
      prev = null;
      return;
    }
    if (prev === null) {
      prev = progress;
      return;
    }
    if (prev < threshold && progress >= threshold) {
      set.emitEffect(sfxId);
    }
    prev = progress;
  };
}

/** 绘制欧式复古厚涂油画风格铁路地面（封面与 6 页各有专属轨道线型与情绪色调） */
function paintRailwayGround(c: PaperContext, pageIndex: number) {
  const rand = randomSource(901 + pageIndex * 37);

  // 1. 起伏橄榄绿草坡底色与厚涂笔触
  const grassPalette =
    pageIndex === 2
      ? ['#7A9052', '#95A66B', '#B8B87D']
      : pageIndex === 3
        ? ['#658A52', '#82A46D', '#A7C087']
        : ['#67874A', '#8A9C64', '#A8B779'];
  watercolorWash(c, 0, 0, 1536, 1024, grassPalette, 211 + pageIndex * 19);
  impastoStrokes(
    c,
    0,
    0,
    1536,
    1024,
    ['#54723C', '#779556', '#9CB070', '#C4CE8B', '#4A6940'],
    340,
    317 + pageIndex * 23,
    -0.08,
  );

  // 2. 远处浅色草坡波浪分区，增强纵深感
  c.save();
  c.fillStyle = '#5B7C4452';
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(1536, 0);
  c.lineTo(1536, 290);
  c.bezierCurveTo(1160, 210, 820, 355, 430, 275);
  c.bezierCurveTo(210, 225, 95, 295, 0, 260);
  c.closePath();
  c.fill();
  c.restore();

  // 3. 土黄碎石道砟路基与双轨（按页定制弯直走向）
  const trackY = (t: number) => {
    if (pageIndex === 1) {
      // P2：从左侧平直延伸至右侧向远山优美拐弯
      return 640 - smoothstep(0.32, 1, t) * 290 + Math.sin(t * Math.PI * 1.4) * 32;
    }
    if (pageIndex === 2) {
      // P3：大特写微仰视角宽阔轨道
      return 675 + Math.sin(t * Math.PI) * 24;
    }
    if (pageIndex === 4) {
      // P5：舒缓微弧山谷铁路
      return 655 - t * 115 + Math.sin(t * Math.PI) * 36;
    }
    if (pageIndex === 5) {
      // P6：平缓轨旁花径
      return 620 - Math.sin(t * Math.PI * 0.9) * 38;
    }
    // 封面 / P1 / P4：经典微拱平直铁路
    return 615 - t * 55 + Math.sin(t * Math.PI) * 26;
  };

  // 土黄碎石道砟厚涂宽带
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const ballastWidth = pageIndex === 2 ? 255 : 206;
  c.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const x = -40 + t * 1616;
    const y = trackY(t);
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.strokeStyle = PALETTE.gravelDark;
  c.lineWidth = ballastWidth + 24;
  c.stroke();
  c.strokeStyle = PALETTE.gravel;
  c.lineWidth = ballastWidth;
  c.stroke();
  c.strokeStyle = PALETTE.gravelLight;
  c.lineWidth = ballastWidth - 68;
  c.globalAlpha = 0.55;
  c.stroke();
  c.restore();

  // 碎石颗粒笔触点缀
  c.save();
  for (let i = 0; i < 360; i++) {
    const t = rand();
    const x = t * 1536;
    const y = trackY(t) + (rand() - 0.5) * ballastWidth * 0.9;
    c.fillStyle = ['#9B7745', '#DFC69B', '#B69058', '#7D5C34'][i % 4]!;
    c.globalAlpha = 0.48 + rand() * 0.32;
    c.beginPath();
    c.ellipse(x, y, 4 + rand() * 10, 2.5 + rand() * 5.5, rand() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  // 暖棕木枕（沿轨道法线排列）
  const sleeperCount = pageIndex === 2 ? 22 : 28;
  c.save();
  for (let i = 0; i <= sleeperCount; i++) {
    const t = i / sleeperCount;
    const tNext = Math.min(1, t + 0.015);
    const x = t * 1536;
    const y = trackY(t);
    const angle = Math.atan2(trackY(tNext) - y, (tNext - t) * 1536);
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    const sw = pageIndex === 2 ? 28 : 22;
    const sh = pageIndex === 2 ? 156 : 126;
    c.fillStyle = PALETTE.sleeperDark;
    c.fillRect(-sw * 0.5 + 3, -sh * 0.5 + 4, sw, sh);
    c.fillStyle = i % 2 === 0 ? PALETTE.sleeper : '#7D5535';
    c.fillRect(-sw * 0.5, -sh * 0.5, sw, sh);
    c.fillStyle = '#9D734C66';
    c.fillRect(-sw * 0.5 + 2, -sh * 0.5 + 2, sw * 0.35, sh - 4);
    c.restore();
  }
  c.restore();

  // 双道银灰钢轨与高光
  const railHalf = pageIndex === 2 ? 48 : 38;
  for (const offset of [-railHalf, railHalf]) {
    c.save();
    c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const tNext = Math.min(1, t + 0.015);
      const x = -30 + t * 1596;
      const y = trackY(t);
      const a = Math.atan2(trackY(tNext) - y, Math.max(1, (tNext - t) * 1596));
      const rx = x - Math.sin(a) * offset;
      const ry = y + Math.cos(a) * offset;
      if (i === 0) c.moveTo(rx, ry);
      else c.lineTo(rx, ry);
    }
    c.strokeStyle = PALETTE.ironDark;
    c.lineWidth = 13;
    c.stroke();
    c.strokeStyle = PALETTE.railSteel;
    c.lineWidth = 8;
    c.stroke();
    c.strokeStyle = PALETTE.railShine;
    c.lineWidth = 2.6;
    c.stroke();
    c.restore();
  }

  // 红灯停车线（封面、P1、P2、P6 清晰标定小火车绝不越线的红白停止边界）
  if (pageIndex === -1 || pageIndex === 0 || pageIndex === 1 || pageIndex === 5) {
    const stopT = pageIndex === 1 ? 0.45 : pageIndex === 5 ? 0.56 : 0.66;
    const sx = stopT * 1536;
    const sy = trackY(stopT);
    c.save();
    c.translate(sx, sy);
    c.fillStyle = PALETTE.steamCream;
    c.fillRect(-10, -railHalf - 28, 20, (railHalf + 28) * 2);
    c.fillStyle = PALETTE.signalRed;
    for (let k = -railHalf - 24; k < railHalf + 24; k += 28) {
      c.fillRect(-9, k, 18, 15);
    }
    c.restore();
  }

  // 路边油画点彩小雏菊与野草簇
  c.save();
  const flowerCount = pageIndex === 5 ? 85 : 46;
  for (let i = 0; i < flowerCount; i++) {
    const x = 60 + rand() * 1416;
    const y = rand() > 0.45 ? 745 + rand() * 225 : 85 + rand() * 320;
    const pink = pageIndex === 5 ? i % 2 === 0 : i % 3 === 0;
    c.fillStyle = pink ? PALETTE.daisyPink : i % 4 === 0 ? '#F4C95D' : '#FFF6E3';
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      c.beginPath();
      c.ellipse(x + Math.cos(a) * 7, y + Math.sin(a) * 7, 5.5, 4, a, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = PALETTE.amber;
    c.beginPath();
    c.arc(x, y, 4.2, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** 欧式厚涂油画晴空圆拱天幕 */
function impastoSky(variant: 'sunny' | 'grumpy' | 'calm' | 'breeze') {
  const colors =
    variant === 'grumpy'
      ? [PALETTE.angrySkyTop, PALETTE.angrySkyMid, PALETTE.angrySkyHorizon]
      : variant === 'calm'
        ? [PALETTE.calmSkyTop, PALETTE.calmSkyMid, PALETTE.calmSkyHorizon]
        : variant === 'breeze'
          ? ['#61A8E2', '#8BC6EE', '#EBF5FC']
          : [PALETTE.skyTop, PALETTE.skyMid, PALETTE.skyHorizon];
  return skyBackdrop(colors, (c, w, h) => {
    impastoStrokes(
      c,
      0,
      0,
      w,
      h,
      variant === 'grumpy'
        ? ['#F8E9D6', '#A0C6E4', '#ECC49C']
        : ['#F6EFE3', '#A6D2F0', '#FFFFFF'],
      130,
      variant === 'grumpy' ? 409 : variant === 'calm' ? 503 : 307,
      0.06,
    );
    // 远处暖日微晕
    const sunX = variant === 'calm' ? 830 : 260;
    const g = c.createRadialGradient(sunX, 128, 12, sunX, 128, 220);
    g.addColorStop(0, '#FFF7D4A8');
    g.addColorStop(0.5, '#FFE8A438');
    g.addColorStop(1, '#FFE8A400');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
}

/** 厚涂油画远山丘陵剪影卡纸 */
function impastoHills(seed: number, warm = false) {
  return paint(1180, 310, (c) => {
    // 后层远丘
    const far = c.createLinearGradient(0, 40, 0, 310);
    far.addColorStop(0, warm ? '#7B9970' : '#769882');
    far.addColorStop(1, '#587849');
    c.fillStyle = far;
    c.beginPath();
    c.moveTo(0, 310);
    c.lineTo(0, 175);
    c.bezierCurveTo(185, 55, 390, 95, 575, 138);
    c.bezierCurveTo(780, 185, 960, 45, 1180, 145);
    c.lineTo(1180, 310);
    c.closePath();
    c.fill();

    // 前层橄榄绿草坡
    c.save();
    const near = c.createLinearGradient(0, 115, 0, 310);
    near.addColorStop(0, PALETTE.hillSage);
    near.addColorStop(0.65, PALETTE.hillOlive);
    near.addColorStop(1, PALETTE.hillDark);
    c.fillStyle = near;
    c.beginPath();
    c.moveTo(0, 310);
    c.lineTo(0, 215);
    c.bezierCurveTo(220, 120, 480, 225, 760, 155);
    c.bezierCurveTo(960, 105, 1090, 175, 1180, 195);
    c.lineTo(1180, 310);
    c.closePath();
    c.fill();
    c.clip();
    impastoStrokes(c, 0, 100, 1180, 210, ['#9DB070', '#5E7C44', '#BAC884', '#4B6735'], 190, seed, 0.12);
    c.restore();
    grain(c, 0.05);
  });
}

/** 厚涂油画奶油白云 */
function impastoCloud(seed: number) {
  return paint(340, 150, (c) => {
    const g = c.createLinearGradient(0, 12, 0, 145);
    g.addColorStop(0, '#FFFDF7');
    g.addColorStop(0.75, PALETTE.steamCream);
    g.addColorStop(1, '#E5D3BF');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(52, 136);
    c.bezierCurveTo(-12, 136, 4, 78, 62, 84);
    c.bezierCurveTo(54, 42, 102, 24, 138, 44);
    c.bezierCurveTo(164, 2, 250, 8, 252, 74);
    c.bezierCurveTo(304, 54, 336, 86, 316, 122);
    c.bezierCurveTo(308, 136, 286, 136, 266, 136);
    c.closePath();
    c.fill();
    c.save();
    c.clip();
    impastoStrokes(c, 10, 10, 320, 130, ['#FFFFFF', '#F6E7DA', '#EBD8C3'], 42, seed, 0.05);
    c.restore();
    grain(c, 0.04);
  });
}

/** P1 信号灯复古铁艺遮光翻板（向上翻开露出炽亮红灯） */
function signalShutterCard() {
  return paint(196, 196, (c) => {
    c.beginPath();
    c.roundRect(8, 8, 180, 180, 36);
    c.clip();
    c.fillStyle = PALETTE.ironDark;
    c.fillRect(0, 0, 196, 196);
    // 红白斜警示条纹（复古欧洲信号闸板）
    c.save();
    c.translate(98, 98);
    c.rotate(-0.55);
    for (let x = -180; x <= 180; x += 48) {
      c.fillStyle = x % 96 === 0 ? PALETTE.brickRed : PALETTE.steamCream;
      c.fillRect(x, -160, 24, 320);
    }
    c.restore();
    // 复古金属边框与黄铜铆钉
    c.strokeStyle = PALETTE.ironDark;
    c.lineWidth = 18;
    c.strokeRect(8, 8, 180, 180);
    c.strokeStyle = PALETTE.brass;
    c.lineWidth = 5;
    c.strokeRect(18, 18, 160, 160);
    for (const [rx, ry] of [
      [34, 34],
      [162, 34],
      [34, 162],
      [162, 162],
    ] as const) {
      c.fillStyle = PALETTE.brass;
      c.beginPath();
      c.arc(rx, ry, 8, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.06);
  });
}

/** P1 红灯亮起时弹出的复古无字同心红标牌 */
function signalDiscBadge() {
  return paint(210, 210, (c) => {
    c.fillStyle = PALETTE.ironDark;
    c.beginPath();
    c.arc(105, 105, 98, 0, Math.PI * 2);
    c.fill();
    const redGrad = c.createRadialGradient(92, 88, 12, 105, 105, 86);
    redGrad.addColorStop(0, '#FF9B82');
    redGrad.addColorStop(0.55, PALETTE.signalRed);
    redGrad.addColorStop(1, PALETTE.brickRed);
    c.fillStyle = redGrad;
    c.beginPath();
    c.arc(105, 105, 86, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = PALETTE.steamCream;
    c.lineWidth = 10;
    c.beginPath();
    c.arc(105, 105, 68, 0, Math.PI * 2);
    c.stroke();
    // 顶部白色镜面高光
    c.fillStyle = '#FFF9EE99';
    c.beginPath();
    c.ellipse(78, 72, 22, 12, -0.55, 0, Math.PI * 2);
    c.fill();
    grain(c, 0.05);
  });
}

/** P2 手风琴弯轨单节木枕双钢轨卡板 */
function trackPlankCard(even: boolean) {
  return paint(150, 290, (c) => {
    c.fillStyle = even ? PALETTE.gravel : '#BD985C';
    c.fillRect(0, 0, 150, 290);
    impastoStrokes(c, 0, 0, 150, 290, ['#A57F47', '#DBC191', '#8C6939'], 36, even ? 12 : 47);
    // 两根横木枕（严格平移裁切在枕木矩形内）
    for (const x of [24, 92]) {
      c.fillStyle = PALETTE.sleeperDark;
      c.fillRect(x, 20, 36, 250);
      c.save();
      c.translate(x + 3, 24);
      wood(c, even ? '#7A5233' : '#6A462B', 30, 242, x + (even ? 1 : 9));
      c.restore();
    }
    // 双道横向钢轨与道钉
    for (const y of [58, 212]) {
      c.fillStyle = PALETTE.ironDark;
      c.fillRect(0, y, 150, 22);
      c.fillStyle = PALETTE.railSteel;
      c.fillRect(0, y + 3, 150, 14);
      c.fillStyle = PALETTE.railShine;
      c.fillRect(0, y + 5, 150, 4);
      for (const bx of [40, 108]) {
        c.fillStyle = PALETTE.brass;
        c.beginPath();
        c.arc(bx, y + 11, 5, 0, Math.PI * 2);
        c.fill();
      }
    }
    grain(c, 0.06);
  });
}

/** P2 铁轨侧面木梁（增强手风琴立体厚度） */
function trackSideBeam(even: boolean) {
  return paint(130, 46, (c) => {
    wood(c, even ? '#8B623D' : '#6F4B2E', 130, 46, even ? 21 : 63);
    c.fillStyle = '#4B2F1A';
    c.fillRect(0, 34, 130, 12);
    c.fillStyle = '#E0B97875';
    c.fillRect(0, 2, 130, 6);
  });
}

/** P3 铜铃震响时的金色声波弧 */
function soundWaveCard(flip: boolean) {
  return paint(120, 190, (c) => {
    if (flip) {
      c.translate(120, 0);
      c.scale(-1, 1);
    }
    c.lineCap = 'round';
    for (const [r, w, col] of [
      [34, 10, PALETTE.amber],
      [64, 11, PALETTE.brass],
      [92, 9, '#FFF2B8'],
    ] as const) {
      c.strokeStyle = col;
      c.lineWidth = w;
      c.beginPath();
      c.arc(16, 95, r, -0.78, 0.78);
      c.stroke();
    }
    grain(c, 0.04);
  });
}

/** P4 舒缓呼吸光环轮（4 象限油画质感：躁动暖色转向青绿晴空舒缓微风，零文字） */
function breathWheelCard() {
  return paint(520, 520, (c) => {
    c.translate(260, 260);
    // 外框复古深青绿边
    c.fillStyle = PALETTE.tealDark;
    c.beginPath();
    c.arc(0, 0, 252, 0, Math.PI * 2);
    c.fill();

    // 4 瓣舒缓渐变色块
    const sectorColors = ['#E59A7E', '#A8D4C9', PALETTE.skyMid, '#D8F0FA'];
    for (let k = 0; k < 4; k++) {
      const a0 = -Math.PI * 0.75 + k * (Math.PI / 2);
      const a1 = a0 + Math.PI / 2;
      c.fillStyle = sectorColors[k]!;
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 236, a0, a1);
      c.closePath();
      c.fill();

      // 每瓣内绘柔美涡卷微风与小云泡
      c.save();
      c.rotate(a0 + Math.PI / 4);
      c.strokeStyle = k === 0 ? '#FFF3E4B0' : '#FFFFFFC8';
      c.lineWidth = 9;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(146, 0, 36, 0.25, Math.PI * 1.45);
      c.stroke();
      c.fillStyle = k === 0 ? '#FFE8C8' : '#F6FBFF';
      c.beginPath();
      c.arc(136, -14, 14, 0, Math.PI * 2);
      c.arc(158, 10, 10, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // 同心舒缓呼吸光环与手工虚线缝边
    c.strokeStyle = '#FFF9E8CC';
    c.lineWidth = 6;
    c.setLineDash([16, 12]);
    c.beginPath();
    c.arc(0, 0, 218, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);

    c.strokeStyle = '#FFFFFF88';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(0, 0, 118, 0, Math.PI * 2);
    c.stroke();

    // 黄铜中心铆钉
    for (const [r, col] of [
      [52, PALETTE.ironDark],
      [42, PALETTE.brass],
      [29, PALETTE.amber],
      [13, '#FFF6CA'],
    ] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
    }
    c.resetTransform();
    grain(c, 0.06);
  });
}

/** P4 呼吸轮顶部黄铜风标指针 */
function brassPointerCard() {
  return paint(130, 165, (c) => {
    const g = c.createLinearGradient(0, 0, 130, 0);
    g.addColorStop(0, '#B97D1E');
    g.addColorStop(0.5, '#F6C85A');
    g.addColorStop(1, PALETTE.brass);
    c.fillStyle = g;
    c.strokeStyle = PALETTE.ironDark;
    c.lineWidth = 9;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(65, 154);
    c.lineTo(14, 74);
    c.arc(65, 62, 52, Math.PI - 0.22, 0.22);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#FFF7D0';
    c.beginPath();
    c.arc(65, 58, 20, 0, Math.PI * 2);
    c.fill();
    grain(c, 0.05);
  });
}

/** P5 复古青绿竖向铁道拉轨 */
function railwayPullRail() {
  return paint(500, 136, (c) => {
    c.beginPath();
    c.roundRect(4, 4, 492, 128, 62);
    c.clip();
    c.fillStyle = PALETTE.tealDark;
    c.fillRect(0, 0, 500, 136);
    impastoStrokes(c, 0, 0, 500, 136, ['#1C8888', '#0D5656', '#3D6F65'], 75, 515);
    c.strokeStyle = PALETTE.brass;
    c.lineWidth = 12;
    c.stroke();
    c.beginPath();
    c.roundRect(44, 36, 412, 64, 32);
    c.fillStyle = PALETTE.ironDark;
    c.fill();
    c.strokeStyle = '#F6E7DA88';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(76, 68);
    c.lineTo(424, 68);
    c.stroke();
    grain(c, 0.05);
  });
}

/** P5 复古黄铜拉柄（带方向箭头） */
function railwayPullKnob() {
  return paint(230, 210, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 210);
    g.addColorStop(0, '#FFE078');
    g.addColorStop(0.55, PALETTE.amber);
    g.addColorStop(1, '#B87214');
    c.beginPath();
    c.roundRect(10, 10, 210, 190, 74);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = PALETTE.ironDark;
    c.lineWidth = 11;
    c.stroke();
    c.strokeStyle = '#FFF5C4';
    c.lineWidth = 4;
    c.setLineDash([9, 9]);
    c.beginPath();
    c.roundRect(26, 26, 178, 158, 58);
    c.stroke();
    c.setLineDash([]);
    // 居中指向拉动方向的箭头（配合旋转 90° 后朝上）
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.lineWidth = 20;
    c.strokeStyle = '#8F5312';
    c.beginPath();
    c.moveTo(72, 109);
    c.lineTo(156, 109);
    c.moveTo(122, 72);
    c.lineTo(158, 109);
    c.lineTo(122, 146);
    c.stroke();
    c.strokeStyle = '#FFFDF0';
    c.beginPath();
    c.moveTo(72, 104);
    c.lineTo(156, 104);
    c.moveTo(122, 67);
    c.lineTo(158, 104);
    c.lineTo(122, 141);
    c.stroke();
    grain(c, 0.05);
  });
}

/** P6 粉雏菊四连杆轨旁石砖花台底座 */
function daisyTerraceCard() {
  return paint(440, 140, (c) => {
    c.beginPath();
    c.roundRect(4, 4, 432, 132, 26);
    c.clip();
    watercolorWash(c, 0, 0, 440, 140, ['#7A9A56', '#5F7F42', '#4E6B36'], 606);
    impastoStrokes(c, 0, 0, 440, 140, ['#9BB06E', '#57733C', '#C5C886'], 70, 616);
    c.fillStyle = '#C8A368';
    c.fillRect(0, 102, 440, 38);
    c.strokeStyle = '#4A3923';
    c.lineWidth = 8;
    c.strokeRect(6, 6, 428, 128);
    grain(c, 0.06);
  });
}

/** 构造纯净模切原画帝王蝶（直接采用透明去底单连通 butterfly-monarch，彻底杜绝矩形卡片框） */
function createMonarchButterfly(
  set: Diorama,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  delay = 0.14,
) {
  const holder = set.hinge(x, z, delay, y);
  const flight = pivot(holder, 0, 0, 0);
  const body = set.card('butterfly-monarch', {
    parent: flight,
    x: 0,
    y: 0,
    z: 0,
    w,
    h,
    lean: 0,
    rim: 2,
    duplex: true,
    thickness: 0.016,
  });
  return { holder, flight, body, w, h };
}

/** 构造共用晴朗山谷天空、远山、浮云与远景石拱高架桥层 */
function buildValleyBackdrop(
  set: Diorama,
  options: {
    sky: 'sunny' | 'grumpy' | 'calm' | 'breeze';
    hillSeed: number;
    viaduct?: { x: number; z: number; w: number; h: number; y?: number };
    warmHills?: boolean;
  },
) {
  set.card(impastoSky(options.sky), {
    x: 0,
    z: -1.84,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });
  const cloudL = set.card(impastoCloud(options.hillSeed + 3), {
    x: -1.48,
    z: -1.68,
    y: 1.48,
    w: 1.05,
    h: 0.45,
    rim: 1,
    shadow: false,
  });
  const cloudR = set.card(impastoCloud(options.hillSeed + 11), {
    x: 1.38,
    z: -1.62,
    y: 1.36,
    w: 0.92,
    h: 0.4,
    rim: 1,
    shadow: false,
  });
  set.card(impastoHills(options.hillSeed, options.warmHills), {
    x: 0,
    z: -1.36,
    w: 5.86,
    h: 1.32,
    rim: 1,
    shadow: false,
  });
  const viaduct = options.viaduct
    ? set.card('stone-viaduct', {
        x: options.viaduct.x,
        z: options.viaduct.z,
        y: options.viaduct.y ?? pageY(options.viaduct.x) + 0.14,
        w: options.viaduct.w,
        h: options.viaduct.h,
        rim: 2,
        shadow: false,
      })
    : undefined;

  set.update(({ time }) => {
    cloudL.position.x = 0.16 * Math.sin(time * 0.34);
    cloudR.position.x = 0.14 * Math.cos(time * 0.28 + 1.1);
  });

  return { viaduct };
}

/** 构造恒亮红灯信号柱与精准对齐灯头的呼吸红晕（强化全书“红灯停车”视觉锚点） */
function buildSignalPost(
  set: Diorama,
  x: number,
  z: number,
  w = 0.64,
  h = 2.08,
  glowSize = 1.22,
) {
  const postGroup = set.hinge(x, z, 0.08);
  const postCard = set.card('signal-red', {
    parent: postGroup,
    x: 0,
    y: 0,
    z: 0,
    w,
    h,
    lean: -0.05,
    rim: 2,
    contact: 0.72,
  });
  // 根据 atlas 像素实测：红灯灯头位于卡纸 x = -0.12*w, y = 0.84*h 处；z=0.10 严格在灯罩前方防穿切
  const lampX = -0.12 * w;
  const lampY = 0.84 * h;
  const redHalo = set.tintedGlow(postGroup, lampX, lampY, 0.1, glowSize, RED_SIGNAL_GLOW);
  return { postGroup, postCard, redHalo, lampX, lampY };
}

// ============================================================================
// 封面（index = -1）：绿坡石拱桥铁轨前，青绿小火车停在红信号灯前飘着白汽
// ============================================================================
function buildCover(set: Diorama) {
  buildValleyBackdrop(set, {
    sky: 'sunny',
    hillSeed: 101,
    viaduct: { x: 0.25, z: -1.02, w: 2.35, h: 1.64, y: 0.2 },
  });

  // 左侧停稳的青绿小火车
  const trainGroup = set.hinge(-0.82, 0.34, 0.11);
  const train = set.card('train-stop', {
    parent: trainGroup,
    x: 0,
    y: 0,
    z: 0,
    w: 1.88,
    h: 1.8,
    lean: -0.07,
    rim: 2,
    contact: 1.9,
  });
  const bell = set.card('brass-bell', {
    parent: trainGroup,
    x: -0.05,
    y: 1.46,
    z: 0.05,
    w: 0.42,
    h: 0.45,
    lean: 0,
    rim: 2,
  });
  const puffA = set.card('steam-puff', {
    parent: trainGroup,
    x: 0.18,
    y: 1.62,
    z: -0.14,
    w: 0.78,
    h: 0.61,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  const puffB = set.card('steam-puff', {
    parent: trainGroup,
    x: 0.62,
    y: 1.92,
    z: -0.2,
    w: 0.56,
    h: 0.44,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  set.bind(trainGroup, 'cover-train', 'Little Train', [0, 0.82, 0.05]);

  // 右侧亮红信号灯柱与红晕
  const signal = buildSignalPost(set, 1.32, -0.12, 0.64, 2.08, 1.24);
  set.bind(signal.postGroup, 'cover-signal', 'Red railway signal', [0, 1.36, 0.08]);

  // 右前粉雏菊与纯净模切帝王蝶
  const daisy = set.card('pink-daisy', {
    x: 1.42,
    z: 0.86,
    w: 0.9,
    h: 0.92,
    contact: 0.82,
    rim: 2,
  });
  set.bind(daisy, 'cover-daisy', 'Pink daisies', [0, 0.45, 0.04]);

  const butterfly = createMonarchButterfly(set, 0.46, 1.54, 0.32, 0.66, 0.52, 0.15);

  // 左右前景野花草丛（严格收回打开书页安全区内）
  const grassL = set.card('wildflowers', {
    x: -1.86,
    z: 0.84,
    w: 0.86,
    h: 0.76,
    contact: 0.78,
    rim: 2,
  });
  const grassR = set.card('wildflowers', {
    x: 1.94,
    z: 0.54,
    w: -0.88,
    h: 0.78,
    contact: 0.8,
    rim: 2,
  });

  set.update(({ time, wave }) => {
    const hopTrain = wave('cover-train');
    const pulseSig = wave('cover-signal');
    const hopDaisy = wave('cover-daisy');

    train.position.set(0, hopTrain * 0.24, 0);
    train.rotation.set(-0.07 - hopTrain * 0.09, 0, Math.sin(time * 2.1) * 0.018 + hopTrain * 0.11, 'YXZ');

    bell.position.set(-0.05, 1.46 + hopTrain * 0.28, 0.05);
    bell.rotation.z = Math.sin(time * 3.1) * 0.08 + Math.sin(time * 22) * hopTrain * 0.35;

    puffA.position.set(0.18 + Math.sin(time * 1.4) * 0.05, 1.62 + Math.sin(time * 1.9) * 0.06 + hopTrain * 0.24, -0.14);
    puffA.rotation.z = Math.sin(time * 1.3) * 0.06;
    puffB.position.set(0.62 + Math.cos(time * 1.2) * 0.07, 1.92 + Math.cos(time * 1.7) * 0.07 + hopTrain * 0.32, -0.2);
    puffB.rotation.z = -Math.sin(time * 1.1) * 0.08;

    signal.redHalo.material.opacity = clamp01(0.58 + 0.18 * Math.sin(time * 3.1) + 0.3 * pulseSig);
    signal.postCard.rotation.z = Math.sin(time * 16) * pulseSig * 0.06;

    daisy.rotation.z = Math.sin(time * 1.6) * 0.04 + hopDaisy * 0.16;
    daisy.position.y = hopDaisy * 0.14;

    const wingOpen = 0.66 + 0.34 * (0.5 + 0.5 * Math.cos(time * 9.2));
    butterfly.flight.position.set(
      0.22 * Math.sin(time * 1.2) + hopDaisy * 0.38,
      0.12 * Math.sin(time * 2.4) + hopDaisy * 0.22,
      0.08 * Math.cos(time * 1.4),
    );
    butterfly.flight.rotation.set(
      0.12 * Math.sin(time * 4.6),
      0.26 * Math.sin(time * 2.4),
      -0.12 * Math.cos(time * 1.2),
      'YXZ',
    );
    butterfly.body.scale.set(butterfly.w * wingOpen, butterfly.h, 0.016);

    grassL.rotation.z = Math.sin(time * 1.5) * 0.025;
    grassR.rotation.z = Math.sin(time * 1.7 + 1.2) * 0.025;
  });
}

// ============================================================================
// P1 — red-signal ("Red light. Little Train stops.")
// 机关：flap (hingeEdge=top) 铁路信号遮板翻开露出亮红灯 + 急刹前俯回稳 + 白蒸汽喷出
// 故事不变量：火车停在左侧红白停止线前，绝不越线！
// ============================================================================
function buildSpread1RedSignal(set: Diorama) {
  const flap = set.mech('flap');
  const trainChar = set.spread!.characters[0]!;
  const viaductSpot = set.spread!.hotspots[1]!;

  const { viaduct } = buildValleyBackdrop(set, {
    sky: 'sunny',
    hillSeed: 201,
    viaduct: { x: -1.68, z: -0.95, w: 2.18, h: 1.52, y: 0.26 },
  });
  if (viaduct) {
    set.bind(viaduct, viaductSpot.id, viaductSpot.label, [0, 0.85, 0.08]);
  }

  // 右侧信号灯柱 + 顶部铰接 Flap 遮光翻板 + 弹显复古大红标牌
  const signal = buildSignalPost(set, 1.38, -0.12, 0.68, 2.14, 1.56);
  const shutterPivot = pivot(signal.postGroup, signal.lampX, signal.lampY + 0.34, 0.085);
  set.card(signalShutterCard(), {
    parent: shutterPivot,
    x: 0,
    y: -0.68,
    z: 0,
    w: 0.72,
    h: 0.72,
    lean: 0,
    rim: 2,
    duplex: true,
    thickness: 0.032,
  });
  const redDisc = set.card(signalDiscBadge(), {
    parent: signal.postGroup,
    x: signal.lampX,
    y: signal.lampY - 0.34,
    z: 0.04,
    w: 0.72,
    h: 0.72,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  set.bind(signal.postGroup, flap.id, 'Red railway signal', [0, 1.38, 0.12]);

  // 左侧小火车：红灯亮起时急刹前俯后稳稳停住（x 始终 <= -0.88，严守停止线！）
  const trainGroup = set.hinge(-0.88, 0.38, 0.12);
  const train = set.card('train-stop', {
    parent: trainGroup,
    x: 0,
    y: 0,
    z: 0,
    w: 1.86,
    h: 1.78,
    lean: -0.07,
    rim: 2,
    contact: 1.88,
  });
  const brakeSteamA = set.card('steam-puff', {
    parent: trainGroup,
    x: 0.56,
    y: 0.24,
    z: 0.12,
    w: 0.94,
    h: 0.72,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  const brakeSteamB = set.card('steam-puff', {
    parent: trainGroup,
    x: 0.12,
    y: 1.54,
    z: -0.16,
    w: 0.98,
    h: 0.76,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  set.bind(trainGroup, trainChar.id, trainChar.name, [0, 0.62, 0.05]);

  // 前景两侧野花与雏菊（严格保持在书页安全边界内）
  const daisyL = set.card('pink-daisy', { x: -1.86, z: 0.84, w: 0.8, h: 0.82, contact: 0.74, rim: 2 });
  const grassR = set.card('wildflowers', { x: 1.9, z: 0.76, w: -0.88, h: 0.78, contact: 0.8, rim: 2 });

  const fireSfx = createSfxTrigger(set, 'p1-brake');

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(flap.id));
    fireSfx(open, p);
    const trainHop = wave(trainChar.id);
    const viaHop = wave(viaductSpot.id);

    // 信号灯遮光板向上翻开 145°，炽亮红灯与红晕显现
    shutterPivot.rotation.x = -p * 2.52;
    const redPower = smoothstep(0.18, 0.95, p);
    signal.redHalo.material.opacity = clamp01(0.12 + redPower * (0.76 + 0.16 * Math.sin(time * 4.2)));
    const discScale = 0.65 + 0.42 * redPower;
    redDisc.scale.set(0.72 * discScale, 0.72 * discScale, 0.025);
    redDisc.position.set(signal.lampX, signal.lampY - 0.36 + 0.08 * redPower, 0.045);
    redDisc.visible = p > 0.12;

    // 火车急刹前俯并微退回稳（绝不越过停止线！保持在左侧安全区）
    const jolt = arc(p);
    const recoilX = -0.18 * p + 0.12 * jolt;
    const pitchTilt = -0.22 * jolt - 0.06 * p;
    train.position.set(recoilX, trainHop * 0.24 + jolt * 0.1, 0);
    train.rotation.set(
      -0.07 - 0.1 * jolt,
      0,
      pitchTilt + Math.sin(time * 2.0) * 0.015 + trainHop * 0.12,
      'YXZ',
    );

    // 气闸白汽与烟囱刹车白蒸汽大幅涌出
    const puffScaleA = 0.18 + 0.94 * redPower;
    brakeSteamA.visible = p > 0.06;
    brakeSteamA.position.set(0.56 + 0.42 * redPower, 0.24 + 0.28 * redPower + Math.sin(time * 3.1) * 0.03, 0.12);
    brakeSteamA.scale.set(0.94 * puffScaleA, 0.72 * puffScaleA, 0.022);
    brakeSteamA.rotation.z = -0.18 * redPower;

    const puffScaleB = 0.28 + 0.88 * redPower;
    brakeSteamB.position.set(0.12 + 0.22 * redPower, 1.54 + 0.36 * redPower + Math.cos(time * 2.4) * 0.04, -0.16);
    brakeSteamB.scale.set(0.98 * puffScaleB, 0.76 * puffScaleB, 0.022);
    brakeSteamB.rotation.z = 0.15 * Math.sin(time * 1.9 + p * 2.1);

    if (viaduct) {
      viaduct.position.y = viaHop * 0.12;
      viaduct.rotation.z = viaHop * 0.04;
    }
    daisyL.rotation.z = Math.sin(time * 1.6) * 0.03;
    grassR.rotation.z = Math.sin(time * 1.8 + 0.7) * 0.03 - p * 0.08;
  });
}

// ============================================================================
// P2 — curvy-track ("But I want to go!")
// 机关：accordion-bridge 6 折弯弯木枕双轨向右延展至远方石拱桥
// 故事不变量：红灯恒亮！小火车原地急切倾晃喷汽但乖乖停在红灯线前（零多余重影车轮）！
// ============================================================================
function buildSpread2CurvyTrack(set: Diorama) {
  const bridge = set.mech('accordion-bridge');
  const trainChar = set.spread!.characters[0]!;
  const signalSpot = set.spread!.hotspots[1]!;

  const { viaduct } = buildValleyBackdrop(set, {
    sky: 'sunny',
    hillSeed: 223,
    viaduct: { x: 1.52, z: -0.96, w: 2.34, h: 1.64, y: 0.18 },
  });

  // 6 节手风琴木枕双钢轨
  const trackBase = set.hinge(-0.08, 0.24, 0.1, pageY(0) + 0.36);
  const folds = 6;
  const segLen = 0.38;
  const plankEven = trackPlankCard(true);
  const plankOdd = trackPlankCard(false);
  const beamEven = trackSideBeam(true);
  const beamOdd = trackSideBeam(false);

  const segments = Array.from({ length: folds }, (_, i) => {
    const seg = pivot(trackBase, 0, 0, 0);
    set.card(i % 2 === 0 ? plankEven : plankOdd, {
      parent: seg,
      x: segLen * 0.5,
      y: 0,
      z: 0,
      w: segLen,
      h: 0.72,
      lean: -Math.PI / 2,
      rim: 0,
      duplex: true,
      thickness: 0.06,
    });
    set.card(i % 2 === 0 ? beamEven : beamOdd, {
      parent: seg,
      x: segLen * 0.5,
      y: -0.095,
      z: 0.04,
      w: segLen,
      h: 0.11,
      lean: 0,
      rim: 0,
    });
    return seg;
  });
  const trackHandle = set.bind(trackBase, bridge.id, 'Curvy wooden track', [1.16, 0.2, 0.02]);

  // 中央偏左的恒亮红信号灯（严格守住停止线！）
  const signal = buildSignalPost(set, -0.15, -0.45, 0.62, 2.02, 1.32);
  set.bind(signal.postGroup, signalSpot.id, signalSpot.label, [0, 1.5, 0.08]);

  // 左侧停在红灯线前的小火车（保留原画自身 3 个亮黄联动轮，消除双层重影，增加轨旁喷汽表现蓄势待发）
  const trainGroup = set.hinge(-1.38, 0.42, 0.11);
  const train = set.card('train-stop', {
    parent: trainGroup,
    x: 0,
    y: 0,
    z: 0,
    w: 1.78,
    h: 1.7,
    lean: -0.07,
    rim: 2,
    contact: 1.82,
  });
  const wheelSteam = set.card('steam-puff', {
    parent: trainGroup,
    x: -0.45,
    y: 0.14,
    z: 0.09,
    w: 0.68,
    h: 0.52,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  const eagerSteamA = set.card('steam-puff', {
    parent: trainGroup,
    x: 0.08,
    y: 1.5,
    z: -0.16,
    w: 0.86,
    h: 0.66,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  const eagerSteamB = set.card('steam-puff', {
    parent: trainGroup,
    x: 0.42,
    y: 1.82,
    z: -0.22,
    w: 0.68,
    h: 0.53,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  set.bind(trainGroup, trainChar.id, trainChar.name, [0, 0.72, 0.06]);

  // 前景草丛点缀（安全位于书页边界内）
  const grassL = set.card('wildflowers', { x: -1.88, z: 0.88, w: 0.8, h: 0.72, contact: 0.72, rim: 2 });
  const grassR = set.card('wildflowers', { x: 1.88, z: 0.86, w: -0.84, h: 0.74, contact: 0.76, rim: 2 });

  const fireSfx = createSfxTrigger(set, 'p2-track');

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(bridge.id));
    fireSfx(open, p);
    const hopTrain = wave(trainChar.id);
    const sigTap = wave(signalSpot.id);

    // 6 折手风琴木轨向右优美蜿蜒展开（每节相连零裂缝）
    let x = 0;
    let y = 0;
    let z = 0;
    segments.forEach((seg, i) => {
      const foldWave = (1 - p) * (i % 2 === 0 ? 1 : -1) * 0.82;
      const archSlope = 0.28 * (1 - (2 * i) / (folds - 1)) * (0.35 + 0.65 * p);
      const angle = foldWave + archSlope;
      seg.position.set(x, y, z);
      seg.rotation.z = angle;
      seg.rotation.y = p * 0.14 * (i / (folds - 1));
      x += segLen * Math.cos(angle);
      y += segLen * Math.sin(angle);
      z -= p * 0.08;
      if (i === 2) {
        trackHandle.anchor.position.set(x + 0.24, y + 0.15, z);
      }
    });

    // 远景石拱桥随弯轨延展同步微微升起显现壮丽远方
    if (viaduct) {
      viaduct.position.set(0.16 * p, 0.2 * p, 0);
      const s = 0.92 + 0.14 * p;
      viaduct.scale.set(2.34 * s, 1.64 * s, 0.025);
    }

    // 恒亮红灯（绝不变绿！）
    signal.redHalo.material.opacity = clamp01(0.68 + 0.2 * Math.sin(time * 3.8) + 0.25 * sigTap);
    signal.postCard.rotation.z = Math.sin(time * 18) * sigTap * 0.06;

    // 火车原地急切前探倾晃又乖乖停在红灯线前（最大偏移仅 0.14，绝不越线！）
    const eagerRock = Math.sin(time * 9.5) * 0.036 * p;
    const leanForward = -0.095 * p;
    train.position.set(0.14 * p + Math.sin(time * 11) * 0.024 * p, hopTrain * 0.22 + Math.abs(eagerRock) * 0.65, 0);
    train.rotation.set(-0.07 - 0.05 * p, 0, leanForward + eagerRock + hopTrain * 0.1, 'YXZ');

    // 车轮旁侧与烟囱同步喷出急躁白汽
    wheelSteam.visible = p > 0.1;
    const ws = 0.25 + 0.72 * p;
    wheelSteam.position.set(-0.45 - 0.16 * p, 0.14 + 0.12 * p + Math.sin(time * 7.5) * 0.02, 0.09);
    wheelSteam.scale.set(0.68 * ws, 0.52 * ws, 0.02);
    wheelSteam.rotation.z = 0.18 * p;

    const puffScale = 0.34 + 0.78 * p;
    eagerSteamA.position.set(0.08 + 0.16 * p, 1.5 + 0.24 * p + Math.sin(time * 4.2) * 0.04, -0.16);
    eagerSteamA.scale.set(0.86 * puffScale, 0.66 * puffScale, 0.022);
    eagerSteamB.visible = p > 0.12;
    eagerSteamB.position.set(0.42 + 0.32 * p, 1.82 + 0.34 * p + Math.cos(time * 3.6) * 0.05, -0.22);
    eagerSteamB.scale.set(0.68 * p, 0.53 * p, 0.022);

    grassL.rotation.z = Math.sin(time * 1.5) * 0.025;
    grassR.rotation.z = Math.sin(time * 1.7 + 1) * 0.025;
  });
}

// ============================================================================
// P3 — angry-puffs ("I'm so angry!")
// 机关：v-fold 车头大特写三处爆裂厚涂白蒸汽 + 铜铃高频摇响 + 生气微抖
// 故事不变量：右侧红灯 100% 清晰露出不遮挡，蒸汽不碰顶，光晕严格后置零穿切！
// ============================================================================
function buildSpread3AngryPuffs(set: Diorama) {
  const vfold = set.mech('v-fold');
  const trainChar = set.spread!.characters[0]!;
  const bellSpot = set.spread!.hotspots[1]!;

  buildValleyBackdrop(set, {
    sky: 'grumpy',
    hillSeed: 307,
    warmHills: true,
  });

  // 右侧开阔处清晰完整的恒亮红信号灯（不被蒸汽遮挡！）
  const signal = buildSignalPost(set, 2.02, -0.24, 0.58, 1.94, 1.24);

  // 车头大特写主体（居中偏左，留足右侧晴空给红灯）
  const trainGroup = set.hinge(-0.34, 0.44, 0.1);
  const train = set.card('train-angry', {
    parent: trainGroup,
    x: 0,
    y: 0,
    z: 0,
    w: 1.96,
    h: 1.96,
    lean: -0.06,
    rim: 2,
    contact: 1.98,
  });
  // 光晕严格后置于 z = -0.42（远超车身后仰最大深度），彻底杜绝横切伪影！
  const angryAura = set.tintedGlow(trainGroup, 0.08, 1.0, -0.42, 2.1, ANGRY_GLOW);
  set.bind(trainGroup, trainChar.id, trainChar.name, [0, 0.65, 0.06], vfold.id);

  // V-Fold 三处爆裂厚涂白蒸汽扇面（5 朵紧凑饱满：绝不遮挡右侧 x=2.02 红灯，顶端留足呼吸空间不裁边！）
  const steamStage = set.hinge(-0.18, 0.14, 0.11);
  const puffs = [
    { bx: -0.82, by: 0.66, tx: -1.26, ty: 0.96, w: 0.86, h: 0.66, rot: 0.3 },
    { bx: 0.72, by: 0.68, tx: 1.12, ty: 0.98, w: 0.84, h: 0.65, rot: -0.28 },
    { bx: -0.28, by: 1.38, tx: -0.78, ty: 1.72, w: 0.92, h: 0.72, rot: 0.2 },
    { bx: 0.24, by: 1.4, tx: 0.78, ty: 1.74, w: 0.92, h: 0.72, rot: -0.22 },
    { bx: 0.0, by: 1.48, tx: 0.02, ty: 1.92, w: 0.96, h: 0.75, rot: 0.05 },
  ].map((spec) => ({
    ...spec,
    card: set.card('steam-puff', {
      parent: steamStage,
      x: spec.bx,
      y: spec.by,
      z: -0.18,
      w: spec.w,
      h: spec.h,
      lean: 0,
      rim: 2,
      shadow: false,
    }),
  }));
  set.bind(steamStage, vfold.id, 'Angry steam clouds', [0.88, 1.48, 0.08]);

  // 左侧醒目黄铜大铃（单独可点热区，随生气蒸汽一起高频摇响并弹出金色声波）
  const bellGroup = set.hinge(-1.68, 0.14, 0.12, 1.18);
  const bellPivot = pivot(bellGroup, 0, 0.38, 0);
  set.card('brass-bell', {
    parent: bellPivot,
    x: 0,
    y: -0.42,
    z: 0,
    w: 0.8,
    h: 0.86,
    lean: 0,
    rim: 2,
  });
  const waveL = set.card(soundWaveCard(true), {
    parent: bellGroup,
    x: -0.52,
    y: -0.02,
    z: 0.04,
    w: 0.34,
    h: 0.52,
    lean: 0,
    rim: 1,
    shadow: false,
  });
  const waveR = set.card(soundWaveCard(false), {
    parent: bellGroup,
    x: 0.52,
    y: -0.02,
    z: 0.04,
    w: 0.34,
    h: 0.52,
    lean: 0,
    rim: 1,
    shadow: false,
  });
  set.bind(bellGroup, bellSpot.id, bellSpot.label, [0, 0.08, 0.06]);

  // 两侧野花草丛随蒸汽冲击微微外伏（安全位于书页内）
  const grassL = set.card('wildflowers', { x: -1.86, z: 0.86, w: 0.82, h: 0.74, contact: 0.76, rim: 2 });
  const grassR = set.card('wildflowers', { x: 1.88, z: 0.86, w: -0.82, h: 0.74, contact: 0.76, rim: 2 });

  const fireSfx = createSfxTrigger(set, 'p3-puff');

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(vfold.id));
    fireSfx(open, p);
    const hopTrain = wave(trainChar.id);
    const bellTap = wave(bellSpot.id);
    const burst = smoothstep(0.05, 0.96, p);

    // 恒亮红信号灯
    signal.redHalo.material.opacity = clamp01(0.68 + 0.18 * Math.sin(time * 3.6));

    // 车头生气前耸与高频微抖（无状态纯函数，保持在安全深度前侧）
    const shakeX = Math.sin(time * 24) * 0.042 * burst;
    const shakeRot = Math.cos(time * 21) * 0.052 * burst;
    train.position.set(shakeX, 0.12 * burst + hopTrain * 0.22, 0.1 * burst);
    train.rotation.set(-0.06 - 0.1 * burst, 0, shakeRot + hopTrain * 0.1, 'YXZ');
    const puffUp = 1 + 0.068 * burst;
    train.scale.set(1.96 * puffUp, 1.96 * puffUp, 0.028);

    angryAura.material.opacity = clamp01(0.08 + 0.58 * burst * (0.88 + 0.12 * Math.sin(time * 8.4)));

    // 5 朵厚涂白蒸汽按 V-Fold 放射弹出（饱满且绝不遮挡红灯/绝不碰顶）
    puffs.forEach((item, idx) => {
      const s = 0.24 + 0.88 * burst;
      const sway = Math.sin(time * 4.5 + idx * 1.4) * 0.05 * burst;
      item.card.position.set(
        item.bx + (item.tx - item.bx) * burst + sway,
        item.by + (item.ty - item.by) * burst + Math.abs(sway) * 0.6,
        -0.18 + idx * 0.016 * burst,
      );
      item.card.scale.set(item.w * s, item.h * s, 0.022);
      item.card.rotation.z = item.rot * burst + Math.sin(time * 3.2 + idx) * 0.08 * burst;
      item.card.rotation.x = -0.1 * burst;
    });

    // 铜铃高频左右摇响 + 金色声波显现
    const ringPower = Math.max(burst, bellTap);
    bellPivot.rotation.z = Math.sin(time * 19) * 0.36 * ringPower + 0.28 * bellTap;
    const waveVis = ringPower > 0.12;
    waveL.visible = waveR.visible = waveVis;
    const ws = 0.55 + 0.62 * ringPower;
    waveL.scale.set(0.34 * ws, 0.52 * ws, 0.015);
    waveR.scale.set(0.34 * ws, 0.52 * ws, 0.015);
    waveL.position.x = -0.52 - 0.14 * ringPower;
    waveR.position.x = 0.52 + 0.14 * ringPower;

    grassL.rotation.z = 0.02 * Math.sin(time * 1.8) + 0.14 * burst;
    grassR.rotation.z = -0.02 * Math.sin(time * 1.8) - 0.14 * burst;
  });
}

// ============================================================================
// P4 — slow-breath ("A slow breath in.")
// 机关：wheel (spin-wheel, halfTurn=true) 舒缓呼吸光环转盘 + 生气脸丝滑翻转为闭眼圆嘴深吸气 + 躁动白汽收敛
// 故事不变量：右缘红灯 100% 完整外露不遮挡，光晕严格后置彻底消除面部水平横切伪影！
// ============================================================================
function buildSpread4SlowBreath(set: Diorama) {
  const wheel = set.mech('wheel');
  const trainChar = set.spread!.characters[0]!;
  const daisySpot = set.spread!.hotspots[1]!;

  buildValleyBackdrop(set, {
    sky: 'calm',
    hillSeed: 409,
  });

  // 最右开阔处 100% 完整可见的恒亮红信号灯（与呼吸轮水平分离零遮挡！）
  const signal = buildSignalPost(set, 2.04, -0.22, 0.56, 1.94, 1.24);

  // 中右舒缓呼吸光环轮（精致缩放并左移至 x = 0.74，给右侧红灯留足呼吸间隙）
  const dialFrame = set.hinge(0.74, -0.45, 0.09, 1.08);
  const dialHub = pivot(dialFrame, 0, 0, 0);
  set.card(breathWheelCard(), {
    parent: dialHub,
    x: 0,
    y: -0.74,
    z: 0,
    w: 1.48,
    h: 1.48,
    lean: 0,
    rim: 2,
  });
  const pointer = set.card(brassPointerCard(), {
    parent: dialFrame,
    x: 0,
    y: 0.62,
    z: 0.075,
    w: 0.21,
    h: 0.26,
    lean: 0,
    rim: 1,
  });
  // 光晕置于转盘后方 z = -0.18，柔光从轮缘透出且绝不切穿任何卡片
  const calmHalo = set.tintedGlow(dialFrame, 0, 0, -0.18, 1.96, BREATH_GLOW);
  set.bind(dialFrame, wheel.id, 'Slow breath wheel', [0, 0.08, 0.08]);

  // 左侧主角双面翻卡：由烦躁 train-angry 丝滑翻转为闭眼圆嘴深吸气 train-inhale
  const trainGroup = set.hinge(-0.98, 0.42, 0.11);
  const trainFlip = pivot(trainGroup, 0, 0, 0);
  const grumpyFace = set.card('train-angry', {
    parent: trainFlip,
    x: 0,
    y: 0,
    z: 0,
    w: 1.82,
    h: 1.82,
    lean: -0.06,
    rim: 2,
    contact: 1.84,
  });
  const inhaleFace = set.card('train-inhale', {
    parent: trainFlip,
    x: 0,
    y: 0,
    z: 0,
    w: 1.84,
    h: 1.82,
    lean: -0.06,
    rim: 2,
  });
  // 光晕严格后置于 z = -0.42（远超倾斜车头最大后仰 Z），彻底根除面部水平色差分割线！
  const inhaleAura = set.tintedGlow(trainGroup, 0.06, 0.94, -0.42, 1.95, BREATH_GLOW);
  set.bind(trainGroup, trainChar.id, trainChar.name, [0, 0.82, 0.06]);

  // 初态环绕的 4 朵躁动碎蒸汽（随呼吸轮转动被温柔“吸入”收敛消散）
  const wildPuffs = [
    { x: -0.92, y: 1.42, w: 0.78, h: 0.6 },
    { x: 0.82, y: 1.48, w: 0.74, h: 0.58 },
    { x: -0.52, y: 1.86, w: 0.72, h: 0.56 },
    { x: 0.38, y: 1.88, w: 0.7, h: 0.54 },
  ].map((p) => ({
    ...p,
    card: set.card('steam-puff', {
      parent: trainGroup,
      x: p.x,
      y: p.y,
      z: -0.22,
      w: p.w,
      h: p.h,
      lean: 0,
      rim: 2,
      shadow: false,
    }),
  }));

  // 右前路边粉雏菊（独立可点热区，与左火车、中上呼吸轮构成大三角零重叠且稳居书页内）
  const daisy = set.card('pink-daisy', {
    x: 1.62,
    z: 0.86,
    w: 0.84,
    h: 0.86,
    contact: 0.76,
    rim: 2,
  });
  set.bind(daisy, daisySpot.id, daisySpot.label, [0, 0.38, 0.04]);
  const grassL = set.card('wildflowers', { x: -1.86, z: 0.88, w: 0.8, h: 0.72, contact: 0.72, rim: 2 });

  const fireSfx = createSfxTrigger(set, 'p4-inhale');

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(wheel.id));
    fireSfx(open, p);
    const hopTrain = wave(trainChar.id);
    const daisyTap = wave(daisySpot.id);

    // 呼吸轮平滑半圈旋转，顶部黄铜指针随棘齿轻摆
    const turnAngle = p * Math.PI;
    dialHub.rotation.z = -turnAngle;
    const pawl = 0.2 * Math.sin(turnAngle * 4);
    pointer.rotation.z = pawl;
    pointer.position.x = 0.1 * Math.sin(pawl);

    calmHalo.material.opacity = clamp01(0.14 + 0.62 * p * (0.9 + 0.1 * Math.sin(time * 2.2)));
    signal.redHalo.material.opacity = clamp01(0.64 + 0.16 * Math.sin(time * 3.1));

    // 小火车丝滑双面翻转为闭眼圆嘴深吸气，且随吸气柔和膨胀上浮
    const flip = smoothstep(0.16, 0.86, p);
    const showInhale = flip >= 0.5;
    grumpyFace.visible = !showInhale;
    inhaleFace.visible = showInhale;
    const breatheWave = showInhale ? 0.042 * Math.sin(time * 2.1) : 0;
    const expand = 1 + 0.075 * smoothstep(0.45, 1, p) + breatheWave;
    trainFlip.rotation.y = Math.PI * flip;
    inhaleFace.rotation.y = -Math.PI;
    trainFlip.position.set(0, 0.12 * smoothstep(0.4, 1, p) + hopTrain * 0.22 + breatheWave * 0.75, 0);
    trainFlip.scale.set(expand, expand, 1);
    inhaleAura.material.opacity = clamp01(0.56 * smoothstep(0.45, 1, p) * (0.88 + 0.12 * Math.sin(time * 2.1)));

    // 4 朵躁动白蒸汽随着深吸气向烟囱口柔和回缩收敛
    const remain = 1 - smoothstep(0.05, 0.85, p);
    wildPuffs.forEach((item, idx) => {
      item.card.visible = remain > 0.04;
      const jitter = Math.sin(time * 5.2 + idx * 1.7) * 0.07 * remain;
      item.card.position.set(
        item.x * remain + jitter,
        1.12 + (item.y - 1.12) * remain + Math.cos(time * 4.1 + idx) * 0.05 * remain,
        -0.22,
      );
      item.card.scale.set(item.w * remain, item.h * remain, 0.02);
      item.card.rotation.z = Math.sin(time * 3.0 + idx) * 0.16 * remain;
    });

    daisy.rotation.z = Math.sin(time * 1.5) * 0.03 + daisyTap * 0.18;
    daisy.position.y = daisyTap * 0.15;
    grassL.rotation.z = Math.sin(time * 1.4 + 0.8) * 0.025;
  });
}

// ============================================================================
// P5 — long-whooo ("A long breath out. Whooo!")
// 机关：pull-tab (direction=up) 复古铁道竖向拉条 + 黑烟囱吐出奶油白长蒸汽丝带优雅飘满晴空
// 故事不变量：右中红灯仍亮红，完整旋涡云尾优雅收束于画幅上界之内绝不裁断！
// ============================================================================
function buildSpread5LongWhooo(set: Diorama) {
  const tab = set.mech('pull-tab');
  const trainChar = set.spread!.characters[0]!;
  const viaductSpot = set.spread!.hotspots[1]!;

  const { viaduct } = buildValleyBackdrop(set, {
    sky: 'breeze',
    hillSeed: 521,
    viaduct: { x: -0.08, z: -0.94, w: 2.2, h: 1.54, y: 0.2 },
  });
  if (viaduct) {
    set.bind(viaduct, viaductSpot.id, viaductSpot.label, [0, 0.84, 0.08]);
  }

  // 右中后方恒亮红信号灯 + 晴阳暖光
  const signal = buildSignalPost(set, 1.05, -0.45, 0.56, 1.86, 1.16);
  const sunGlow = set.tintedGlow(set.hinge(0.55, -1.52, 0.06, 1.58), 0, 0, 0.06, 2.05, SUN_GLOW);

  // 左侧主角双面翻卡：从 train-inhale 鼓颊待呼转为眉头舒展的 train-calm
  const trainGroup = set.hinge(-1.26, 0.46, 0.11);
  const trainFlip = pivot(trainGroup, 0, 0, 0);
  const inhaleCard = set.card('train-inhale', {
    parent: trainFlip,
    x: 0,
    y: 0,
    z: 0,
    w: 1.76,
    h: 1.74,
    lean: -0.07,
    rim: 2,
    contact: 1.8,
  });
  const calmCard = set.card('train-calm', {
    parent: trainFlip,
    x: 0,
    y: 0,
    z: 0,
    w: 1.72,
    h: 1.8,
    lean: -0.07,
    rim: 2,
  });
  set.bind(trainGroup, trainChar.id, trainChar.name, [0, 0.72, 0.06]);

  // 黑烟囱口起步的奶油白长蒸汽丝带 + 向右舒展云尾 + 3 朵飘散小云（完整留在画幅上界内，绝不平直裁断！）
  const chimneyBase = set.hinge(-1.12, 0.24, 0.12, 0.96);
  const ribbonMain = set.card('steam-ribbon', {
    parent: chimneyBase,
    x: 0.64,
    y: 0.06,
    z: -0.14,
    w: 1.62,
    h: 1.54,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  const ribbonHigh = set.card('steam-ribbon', {
    parent: chimneyBase,
    x: 1.56,
    y: 0.42,
    z: -0.2,
    w: 1.14,
    h: 1.08,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  const driftPuffs = [
    { x: 0.72, y: 0.68, w: 0.58, h: 0.45 },
    { x: 1.56, y: 0.92, w: 0.68, h: 0.53 },
    { x: 2.26, y: 0.98, w: 0.56, h: 0.44 },
  ].map((p) => ({
    ...p,
    card: set.card('steam-puff', {
      parent: chimneyBase,
      x: p.x,
      y: p.y,
      z: -0.18,
      w: p.w,
      h: p.h,
      lean: 0,
      rim: 2,
      shadow: false,
    }),
  }));

  // 右侧复古铁道竖向拉条（严格方向 up，travelDistance 匹配 manifest）
  const travel = tab.travelDistance;
  const pullFrame = set.hinge(1.94, 0.52, 0.16, 0.44);
  pullFrame.rotation.order = 'XYZ';
  const pullOrient = pivot(pullFrame, 0, 0, 0);
  pullOrient.rotation.x = -0.06;
  pullOrient.rotation.z = Math.PI / 2;
  set.card(railwayPullRail(), {
    parent: pullOrient,
    x: travel * 0.5,
    y: -0.2,
    z: 0,
    w: travel + 0.6,
    h: 0.4,
    lean: 0,
    rim: 2,
  });
  const pullKnob = pivot(pullOrient, 0, 0, 0.068);
  set.card(railwayPullKnob(), {
    parent: pullKnob,
    x: 0,
    y: -0.23,
    z: 0,
    w: 0.54,
    h: 0.48,
    lean: 0,
    rim: 2,
    thickness: 0.042,
  });
  set.bind(pullKnob, tab.id, 'Long steam ribbon pull-tab', [0, 0, 0]);
  pullOrient.userData.handle = tab.id;

  // 前景草丛随长长呼气微风向右柔摆（安全位于书页内）
  const grassL = set.card('wildflowers', { x: -1.86, z: 0.88, w: 0.8, h: 0.72, contact: 0.74, rim: 2 });
  const grassMid = set.card('wildflowers', { x: 0.42, z: 0.96, w: 0.86, h: 0.76, contact: 0.78, rim: 2 });

  const fireSfx = createSfxTrigger(set, 'p5-whooo');

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(tab.id));
    fireSfx(open, p);
    const hopTrain = wave(trainChar.id);
    const viaHop = wave(viaductSpot.id);

    // 竖向拉柄随进度向上滑动
    pullKnob.position.set(p * travel, 0, 0.068 + 0.04 * wave(tab.id));

    // 主蒸汽丝带从烟囱口舒展斜向升空并完整保留在画幅上界内
    const unfurl = smoothstep(0.02, 0.94, p);
    const sway = Math.sin(time * 1.9) * 0.04;
    const sMain = 0.22 + 0.82 * unfurl;
    ribbonMain.position.set(0.14 + 0.54 * unfurl, 0.06 + 0.16 * unfurl + sway, -0.14);
    ribbonMain.scale.set(1.62 * sMain, 1.54 * sMain, 0.024);
    ribbonMain.rotation.z = -0.18 * (1 - unfurl) - 0.08 * unfurl + sway * 0.5;

    const highTail = smoothstep(0.26, 1, p);
    ribbonHigh.visible = highTail > 0.03;
    ribbonHigh.position.set(0.92 + 0.68 * highTail, 0.28 + 0.2 * highTail - sway, -0.2);
    ribbonHigh.scale.set(1.14 * highTail, 1.08 * highTail, 0.02);
    ribbonHigh.rotation.z = -0.2 + sway * 0.7;

    driftPuffs.forEach((item, idx) => {
      const u = smoothstep(0.22 + idx * 0.12, 0.98, p);
      item.card.visible = u > 0.03;
      item.card.position.set(
        item.x * u + Math.sin(time * 1.6 + idx) * 0.06 * u,
        item.y * u + Math.cos(time * 1.8 + idx) * 0.045 * u,
        -0.18,
      );
      item.card.scale.set(item.w * u, item.h * u, 0.018);
      item.card.rotation.z = Math.sin(time * 1.3 + idx) * 0.1;
    });

    // 小火车眉头尽舒：从 train-inhale 丝滑翻转为轻松微笑 train-calm
    const relax = smoothstep(0.24, 0.86, p);
    const calmNow = relax >= 0.5;
    inhaleCard.visible = !calmNow;
    calmCard.visible = calmNow;
    trainFlip.rotation.y = Math.PI * relax;
    calmCard.rotation.y = -Math.PI;
    trainFlip.position.set(0, hopTrain * 0.22 + Math.sin(time * 1.8) * 0.025 * relax, 0);
    trainFlip.rotation.z = -0.03 * (1 - relax) + Math.sin(time * 1.5) * 0.02;

    signal.redHalo.material.opacity = clamp01(0.62 + 0.16 * Math.sin(time * 3.2));
    sunGlow.material.opacity = clamp01(0.2 + 0.46 * unfurl * (0.9 + 0.1 * Math.sin(time * 2.1)));

    if (viaduct) {
      viaduct.position.y = viaHop * 0.12;
      viaduct.rotation.z = viaHop * 0.04;
    }
    grassL.rotation.z = Math.sin(time * 1.6) * 0.025 - 0.14 * unfurl;
    grassMid.rotation.z = Math.sin(time * 1.8 + 0.6) * 0.025 - 0.16 * unfurl;
  });
}

// ============================================================================
// P6 — butterfly-wait ("Still red. I can wait now.")
// 机关：parallel-box 轨旁粉雏菊花圃四连杆抬升 + 纯净模切帝王蝶划 8 字轻落粉雏菊
// 故事不变量：红灯稳稳保持红亮，蝴蝶零方框、左草丛完全落于书页内、小火车平静微笑耐心等待！
// ============================================================================
function buildSpread6ButterflyWait(set: Diorama) {
  const box = set.mech('parallel-box');
  const trainChar = set.spread!.characters[0]!;
  const signalSpot = set.spread!.hotspots[1]!;

  buildValleyBackdrop(set, {
    sky: 'sunny',
    hillSeed: 617,
    viaduct: { x: -1.62, z: -1.02, w: 2.12, h: 1.48, y: 0.22 },
  });

  // 温暖晴阳柔光
  const sunGlow = set.tintedGlow(set.hinge(1.42, -1.55, 0.06, 1.62), 0, 0, 0.06, 2.0, SUN_GLOW);

  // 中右清晰恒亮的红信号灯（"Still red."）
  const signal = buildSignalPost(set, 0.34, -0.38, 0.62, 2.04, 1.32);
  set.bind(signal.postGroup, signalSpot.id, signalSpot.label, [0, 1.54, 0.08]);

  // 左侧平静微笑的青绿小火车（停在红灯线前）
  const trainGroup = set.hinge(-1.18, 0.36, 0.11);
  const train = set.card('train-calm', {
    parent: trainGroup,
    x: 0,
    y: 0,
    z: 0,
    w: 1.8,
    h: 1.88,
    lean: -0.07,
    rim: 2,
    contact: 1.84,
  });
  const calmPuff = set.card('steam-puff', {
    parent: trainGroup,
    x: 0.12,
    y: 1.62,
    z: -0.16,
    w: 0.62,
    h: 0.48,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  set.bind(trainGroup, trainChar.id, trainChar.name, [0, 0.74, 0.06]);

  // 右侧 parallel-box 四连杆粉雏菊花圃舞台
  const flowerBox = set.hinge(1.38, 0.56, 0.13);
  const terrace = set.card(daisyTerraceCard(), {
    parent: flowerBox,
    x: 0,
    y: 0,
    z: 0,
    w: 1.48,
    h: 0.42,
    lean: 0,
    rim: 1,
  });
  const daisyMain = set.card('pink-daisy', {
    parent: flowerBox,
    x: 0,
    y: 0.22,
    z: 0.06,
    w: 1.2,
    h: 1.24,
    lean: -0.05,
    rim: 2,
    contact: 1.1,
  });
  const daisySide = set.card('pink-daisy', {
    parent: flowerBox,
    x: 0.56,
    y: 0.14,
    z: -0.14,
    w: -0.78,
    h: 0.8,
    lean: -0.05,
    rim: 2,
  });
  const boxGrass = set.card('wildflowers', {
    parent: flowerBox,
    x: -0.54,
    y: 0.08,
    z: 0.16,
    w: 0.88,
    h: 0.78,
    lean: -0.05,
    rim: 2,
  });
  const daisyGlow = set.tintedGlow(flowerBox, 0.02, 1.06, -0.22, 1.75, DAISY_GLOW);
  set.bind(flowerBox, box.id, 'Pink meadow daisies', [0, 0.6, 0.12]);

  // 纯净透明模切原画帝王蝶：从左上方晴空划 8 字振翅优雅轻落粉雏菊花心！（零矩形底框）
  const butterfly = createMonarchButterfly(set, -0.52, 1.66, 0.26, 0.88, 0.7, 0.14);

  // 4 枚暖金色庆祝星尘
  const starPrint = sparkle('#FFD56B');
  const sparkles = Array.from({ length: 4 }, (_, i) =>
    set.card(starPrint, {
      parent: flowerBox,
      x: (i - 1.5) * 0.4,
      y: 1.28,
      z: 0.14,
      w: 0.14,
      h: 0.14,
      lean: 0,
      rim: 0,
      shadow: false,
    }),
  );

  // 左前野花（已右移收回书页绿坡边界内，绝不悬空探出左页边！）
  const grassL = set.card('wildflowers', { x: -1.82, z: 0.82, w: 0.78, h: 0.7, contact: 0.7, rim: 2 });

  const fireSfx = createSfxTrigger(set, 'p6-butterfly');

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(box.id));
    fireSfx(open, p);
    const hopTrain = wave(trainChar.id);
    const sigTap = wave(signalSpot.id);

    // Parallel-box 四连杆花圃抬升舒展（底座保持平稳推进，花朵绽放上扬）
    const angle = -0.52 * (1 - p);
    const lift = 0.34 * Math.cos(angle) - 0.28;
    const slide = 0.28 * Math.sin(angle);
    terrace.rotation.x = angle;
    const bloomScale = 0.76 + 0.32 * p;
    daisyMain.position.set(0, 0.18 + lift * 1.12, 0.06 + slide);
    daisyMain.scale.set(1.2 * bloomScale, 1.24 * bloomScale, 0.025);
    daisyMain.rotation.z = Math.sin(time * 1.6) * 0.032;

    daisySide.position.set(0.56, 0.12 + lift, -0.14 + slide * 0.8);
    daisySide.scale.set(-0.78 * bloomScale, 0.8 * bloomScale, 0.022);
    daisySide.rotation.z = -Math.sin(time * 1.8 + 0.8) * 0.035;

    boxGrass.position.set(-0.54, 0.06 + lift * 0.7, 0.16 + slide * 0.6);
    daisyGlow.material.opacity = clamp01(0.1 + 0.62 * p * (0.9 + 0.1 * Math.sin(time * 2.5)));

    // 帝王蝶划出优美 8 字弧线从左上方飞向粉雏菊花心，带柔美振翅呼吸与立体倾角
    const glide = smoothstep(0.02, 0.96, p);
    const fig8X = Math.sin(glide * Math.PI * 2) * 0.4 * (1 - glide * 0.45);
    const fig8Y = Math.sin(glide * Math.PI) * 0.48 + Math.sin(glide * Math.PI * 4) * 0.1 * (1 - glide);
    const idleHover = (1 - glide) * 0.11;
    butterfly.flight.position.set(
      1.9 * glide + fig8X + Math.sin(time * 1.9) * (idleHover + 0.024),
      -0.32 * glide + fig8Y + Math.cos(time * 2.3) * (idleHover * 0.7 + 0.018),
      0.42 * glide + 0.16 * arc(glide),
    );
    const beatSpeed = 10.6 - 6.0 * glide;
    const wingAmp = 0.36 - 0.16 * glide;
    const wingOpen = 1 - wingAmp * (0.5 - 0.5 * Math.cos(time * beatSpeed));
    butterfly.flight.rotation.set(
      0.16 * Math.sin(time * beatSpeed * 0.5) * (1 - 0.5 * glide),
      0.26 * Math.sin(glide * Math.PI) - 0.12 * glide + 0.14 * Math.sin(time * 2.1),
      -0.16 * Math.cos(glide * Math.PI * 2) * (1 - glide * 0.8) + Math.sin(time * 1.8) * 0.04,
      'YXZ',
    );
    butterfly.body.scale.set(butterfly.w * wingOpen, butterfly.h, 0.016);

    // 暖金星尘绕花朵缓缓闪耀
    const sparkPower = smoothstep(0.42, 0.98, p);
    sparkles.forEach((star, i) => {
      const sz = 0.15 * sparkPower * (0.72 + 0.28 * Math.sin(time * 3.4 + i * 1.5));
      star.visible = sz > 0.015;
      const phi = (i - 1.5) * 1.1 + time * 0.5;
      star.position.set(
        Math.sin(phi) * 0.54 * sparkPower,
        1.24 + Math.cos(phi * 1.3) * 0.22 * sparkPower + 0.1 * sparkPower,
        0.16,
      );
      star.scale.set(sz, sz, 0.012);
      star.rotation.z = Math.sin(time * 2.2 + i) * 0.32;
    });

    // 红灯稳稳保持亮红 + 小火车平静微笑轻缓呼吸点头
    signal.redHalo.material.opacity = clamp01(0.68 + 0.18 * Math.sin(time * 3.2) + 0.24 * sigTap);
    signal.postCard.rotation.z = Math.sin(time * 16) * sigTap * 0.05;
    sunGlow.material.opacity = clamp01(0.24 + 0.32 * p * (0.9 + 0.1 * Math.sin(time * 1.8)));

    train.position.set(0, hopTrain * 0.2 + 0.02 * Math.sin(time * 1.6), 0);
    train.rotation.set(
      -0.07 - 0.04 * p,
      0,
      Math.sin(time * 1.5) * 0.022 + 0.05 * p + hopTrain * 0.08,
      'YXZ',
    );
    calmPuff.position.set(0.12 + 0.08 * Math.sin(time * 1.2), 1.62 + 0.08 * Math.cos(time * 1.4), -0.16);
    calmPuff.rotation.z = Math.sin(time * 1.1) * 0.05;

    grassL.rotation.z = Math.sin(time * 1.5) * 0.025;
  });
}

/** 按页定制晴日光照色温 */
function lightingForPage(index: number): BookLighting {
  if (index === 2) {
    // P3 生气特写略带暖焦高对比阳光
    return {
      ambient: '#FFF4E6',
      key: '#FFEBD0',
      ambientIntensity: 2.34,
      keyIntensity: 1.62,
    };
  }
  if (index === 3) {
    // P4 舒缓吸气偏清透柔和晨光
    return {
      ambient: '#F4FAFF',
      key: '#FFF8EA',
      ambientIntensity: 2.4,
      keyIntensity: 1.48,
    };
  }
  // 封面、P1、P2、P5、P6：明快欧洲乡村晴日斜射光
  return {
    ambient: '#FFF9F0',
    key: '#FFF5E0',
    ambientIntensity: 2.38,
    keyIntensity: 1.56,
  };
}

const SPREAD_BUILDERS = [
  buildSpread1RedSignal,
  buildSpread2CurvyTrack,
  buildSpread3AngryPuffs,
  buildSpread4SlowBreath,
  buildSpread5LongWhooo,
  buildSpread6ButterflyWait,
] as const;

/** 《The Grumpy Little Train》专属 3D 立体机关书模块（封面 + 6 页独立机关场景） */
export const grumpyLittleTrain: BookStageModule = {
  slug: SLUG,
  sheets: SHEETS,
  atlas: ATLAS,
  bindingTheme: {
    boardDark: '#124D4C',
    boardMid: '#1F7A77',
    boardLight: '#3C9B97',
    ribbon: '#CC4A3F',
  },
  audio: defaultBookAudio(SLUG),
  planSpread(manifest: BookManifest, index: number) {
    const spread: SpreadSpec | undefined = manifest.spreads[index];
    const builder = index < 0 ? buildCover : (SPREAD_BUILDERS[index] ?? buildCover);
    return {
      floor: 'path',
      sheets: ['sheet-1'],
      customEnvironment: true,
      lighting: lightingForPage(index),
      groundBorder: {
        paper: PALETTE.paperCream,
        line: '#C8A36888',
      },
      paintGround: paintRailwayGround,
      spread,
      build: builder,
    };
  },
  getCharacterDialogue(_characterId: string, spreadIndex: number) {
    const line =
      spreadIndex <= 2
        ? TRAIN_DIALOGUES[0]
        : spreadIndex <= 4
          ? TRAIN_DIALOGUES[1]
          : TRAIN_DIALOGUES[2];
    return { line, sfx: 'char-sfx' };
  },
};
