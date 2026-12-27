import * as THREE from 'three/src/Three.Core.js';
import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import atlasJson from '../../../../public/paper/books/seed-stretches/atlas.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, pigment, release, type PaperContext } from '../art.ts';
import {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type BookLighting,
  type BookStageModule,
} from '../bookTypes.ts';
import { pivot } from '../craft.ts';
import type { Diorama } from '../diorama.ts';
import { arc } from '../motion.ts';
import {
  coloredPencilHatch,
  grain,
  impastoStrokes,
  rainStreaks,
  randomSource,
  skyBackdrop,
  soilCrossSection,
  watercolorWash,
} from '../paint.ts';
import { pageY } from '../volume.ts';

/** 本书图集与精灵表（12 个已过审自然主义非拟人厚涂油画风精灵） */
const SEED_SHEETS = sheetsFromAtlasJson(atlasJson);
const SEED_ATLAS = atlasFromJson(atlasJson);

/** 暖金柔光渐变（用于温窝、胚芽裂口、丁达尔日光） */
const WARM_GOLD_GLOW: [number, string][] = [
  [0, '#fff7d4ee'],
  [0.24, '#f5d979a4'],
  [0.58, '#dbbd6040'],
  [1, '#dbbd6000'],
];

/** 清新嫩绿生机柔光（用于破土嫩芽） */
const SPROUT_GLOW: [number, string][] = [
  [0, '#f7ffd4df'],
  [0.32, '#c8de7685'],
  [0.68, '#84a15328'],
  [1, '#84a15300'],
];

/** 润泽水光微晕（用于春雨浸润与主根生长） */
const MOIST_GLOW: [number, string][] = [
  [0, '#edf9ffd6'],
  [0.32, '#a1d3f27c'],
  [0.7, '#6ba7cc22'],
  [1, '#6ba7cc00'],
];

/** 按页推进的 3D 光照色温：地下暗暖赤土 → 破土晨光 → 地表强金色逆光 */
const SPREAD_LIGHTING: Record<number, BookLighting> = {
  [-1]: {
    ambient: '#FFF4DF',
    key: '#FFE7B5',
    ambientIntensity: 2.38,
    keyIntensity: 1.56,
  },
  0: {
    ambient: '#EEDCC4',
    key: '#F5D4A0',
    duskAmbient: '#F7E7CD',
    duskKey: '#FFE4A8',
    ambientIntensity: 2.18,
    keyIntensity: 1.46,
  },
  1: {
    ambient: '#DCE7EE',
    key: '#E9F2F8',
    duskAmbient: '#C6D8E4',
    duskKey: '#D8EAF5',
    ambientIntensity: 2.24,
    keyIntensity: 1.42,
  },
  2: {
    ambient: '#E5CEB2',
    key: '#F7CF8A',
    duskAmbient: '#F8DFAC',
    duskKey: '#FFE291',
    ambientIntensity: 2.15,
    keyIntensity: 1.55,
  },
  3: {
    ambient: '#E0CBB3',
    key: '#F0D5AC',
    duskAmbient: '#EBD9C1',
    duskKey: '#FCE2B6',
    ambientIntensity: 2.16,
    keyIntensity: 1.48,
  },
  4: {
    ambient: '#F3EAD4',
    key: '#FFE7B3',
    duskAmbient: '#FFF4D8',
    duskKey: '#FFEBAA',
    ambientIntensity: 2.34,
    keyIntensity: 1.58,
  },
  5: {
    ambient: '#F7F1DE',
    key: '#FFEBAC',
    duskAmbient: '#FFF9DF',
    duskKey: '#FFE38A',
    ambientIntensity: 2.45,
    keyIntensity: 1.72,
  },
};

/** 书页牛皮纤维纸底边缘配色 */
const PAPER_BORDER = {
  paper: '#F6EBD4',
  line: '#B6885496',
};

/**
 * 通用无漂移边沿音效触发器：
 * 翻页预热（open < 0.95）期间同步当前状态防止回翻重放；
 * 落定后（open >= 0.95）机关跨过 0.35 阈值即播放本书专属 sfx.mp3 切片（兼容 reduced-motion）。
 */
function createEdgeSfxTrigger(set: Diorama, sfxId: string, threshold = 0.35) {
  let played = false;
  return (open: number, progress: number) => {
    if (open < 0.95) {
      played = progress >= threshold;
      return;
    }
    if (progress >= threshold && !played) {
      played = true;
      set.emitEffect(sfxId);
    } else if (progress < 0.15) {
      played = false;
    }
  };
}

/** 绘制地表青草与野花微笔触（自然主义非拟人） */
function drawGrassBand(c: PaperContext, w: number, surfaceY: number, height: number, seed: number) {
  const rand = randomSource(seed);
  c.save();
  const turf = c.createLinearGradient(0, surfaceY - height, 0, surfaceY + 18);
  turf.addColorStop(0, '#9DB254');
  turf.addColorStop(0.55, '#73913D');
  turf.addColorStop(1, '#586E2D');
  c.fillStyle = turf;
  c.beginPath();
  c.moveTo(0, surfaceY + 14);
  c.lineTo(0, surfaceY - height * 0.45);
  for (let x = 0; x <= w; x += 48) {
    c.lineTo(x, surfaceY - height * 0.45 + Math.sin(x * 0.016 + seed) * 10);
  }
  c.lineTo(w, surfaceY + 14);
  c.closePath();
  c.fill();

  // 厚涂草叶短笔触
  c.lineCap = 'round';
  for (let i = 0; i < 160; i++) {
    const gx = rand() * w;
    const gy = surfaceY + 4 - rand() * height * 0.45;
    const h = 14 + rand() * 34;
    const lean = (rand() - 0.5) * 18;
    c.strokeStyle = ['#658234', '#8FA948', '#B3C667', '#4D6B29'][i % 4]!;
    c.lineWidth = 2.4 + rand() * 3.2;
    c.globalAlpha = 0.72;
    c.beginPath();
    c.moveTo(gx, gy);
    c.quadraticCurveTo(gx + lean * 0.4, gy - h * 0.55, gx + lean, gy - h);
    c.stroke();
  }
  c.restore();
}

/** 按页定制书页底图：P1–P5 呈现赤褐剖面土层与卵石，P6 升至春日晴空花田 */
function paintSeedGround(ctx: PaperContext, index: number) {
  const w = 1536;
  const h = 1024;
  if (index === -1) {
    // 封面：上方晴空草地 + 下方饱满赤褐剖面土层
    watercolorWash(ctx, 0, 0, w, 360, ['#A1D3F2', '#CBE7F8', '#EAF4DB'], 701);
    drawGrassBand(ctx, w, 320, 96, 702);
    soilCrossSection(ctx, w, h, 315, 0.28, 703);
    impastoStrokes(ctx, 0, 320, w, h - 320, ['#6E3B1E', '#482614', '#8E5A35', '#32180D'], 280, 704);
    return;
  }
  if (index === 0) {
    // P1 泥土安眠：书页平面以温暖松软赤褐土层为主，最远边缘轻扫浅草线避免背墙底边穿帮
    watercolorWash(ctx, 0, 0, w, 130, ['#A9D7F2', '#DCEFF9', '#EFF3D8'], 711);
    drawGrassBand(ctx, w, 118, 48, 712);
    soilCrossSection(ctx, w, h, 114, 0.18, 713);
    impastoStrokes(ctx, 0, 120, w, h - 120, ['#7C4523', '#532D17', '#94613B'], 260, 714);
    return;
  }
  if (index === 1) {
    // P2 春雨渗土：偏干浅暖褐土底（让下拉浸润湿土幕形成剧烈视觉对比）
    watercolorWash(ctx, 0, 0, w, 270, ['#8AB8D6', '#BBD6E6', '#DFE8DF'], 721);
    drawGrassBand(ctx, w, 260, 78, 722);
    soilCrossSection(ctx, w, h, 252, 0.12, 723);
    coloredPencilHatch(ctx, 0, 260, w, h - 260, ['#A16F49', '#8A5835', '#683D22'], 380, 724, -0.22);
    return;
  }
  if (index === 2) {
    // P3 种衣裂开：超微距深暖湿润泥土横剖面
    watercolorWash(ctx, 0, 0, w, 175, ['#9BCBE8', '#D7ECF6', '#EAE8CE'], 731);
    drawGrassBand(ctx, w, 170, 62, 732);
    soilCrossSection(ctx, w, h, 165, 0.62, 733);
    impastoStrokes(ctx, 0, 170, w, h - 170, ['#5C321A', '#3A1D0E', '#834D2A', '#2B1309'], 340, 734);
    return;
  }
  if (index === 3) {
    // P4 小根下钻：深厚砾石湿土，突出纵向扎根通道
    watercolorWash(ctx, 0, 0, w, 195, ['#9ECEEC', '#D3EAF8', '#E9EED6'], 741);
    drawGrassBand(ctx, w, 190, 66, 742);
    soilCrossSection(ctx, w, h, 185, 0.68, 743);
    impastoStrokes(ctx, 0, 190, w, h - 190, ['#4A2714', '#6E3E21', '#31170B', '#85644E'], 320, 744, 0.25);
    return;
  }
  if (index === 4) {
    // P5 嫩芽上顶：视野上移，上方 38% 春日草坪与晨光，下方 62% 湿润沃土
    watercolorWash(ctx, 0, 0, w, 405, ['#A1D3F2', '#D4EDFB', '#FAF1CF'], 751);
    drawGrassBand(ctx, w, 395, 118, 752);
    soilCrossSection(ctx, w, h, 385, 0.48, 753);
    impastoStrokes(ctx, 0, 390, w, h - 390, ['#66381D', '#432312', '#895532'], 260, 754);
    return;
  }
  // P6 舒叶迎阳：76% 明媚暖阳春日绿草花田 + 底部前缘 24% 暖棕土沿
  watercolorWash(ctx, 0, 0, w, 780, ['#B5C968', '#90AB4B', '#708E3B'], 761);
  impastoStrokes(ctx, 0, 0, w, 780, ['#C9DB7D', '#7C9B42', '#EFE08D', '#5F7F32'], 380, 762, -0.18);
  drawGrassBand(ctx, w, 765, 110, 763);
  soilCrossSection(ctx, w, h, 760, 0.24, 764);
}

/** 绘制圆拱剖面背景壁：上层晴空 + 下层赤褐土壤断面与可选温暖窝洞（严格非拟人） */
function cutawayBackdrop(opts: {
  sky: readonly string[];
  soilRatio: number;
  moisture: number;
  seed: number;
  nestHole?: boolean;
  rainy?: boolean;
  sunRays?: boolean;
}) {
  return paint(1100, 490, (c) => {
    const w = 1100;
    const h = 490;
    c.beginPath();
    c.moveTo(0, h);
    c.lineTo(0, 278);
    c.bezierCurveTo(0, 118, 156, 62, 290, 96);
    c.bezierCurveTo(400, -24, 700, -24, 810, 86);
    c.bezierCurveTo(954, 34, w, 126, w, 296);
    c.lineTo(w, h);
    c.closePath();
    c.save();
    c.clip();

    watercolorWash(c, 0, 0, w, h, opts.sky, opts.seed);
    if (opts.rainy) {
      rainStreaks(c, w, h * (1 - opts.soilRatio) + 40, '#eef7ff', 95, opts.seed + 5, -0.18);
    }
    if (opts.sunRays) {
      // 柔和金色逆光扇面（无五官）
      c.save();
      c.translate(880, 72);
      for (let i = 0; i < 9; i++) {
        c.rotate(0.14);
        const g = c.createLinearGradient(0, 0, -520, 420);
        g.addColorStop(0, '#fff3b875');
        g.addColorStop(0.55, '#dbbd6026');
        g.addColorStop(1, '#dbbd6000');
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(-420, 320);
        c.lineTo(-340, 380);
        c.closePath();
        c.fill();
      }
      c.restore();
    }

    const surfaceY = Math.round(h * (1 - opts.soilRatio));
    if (opts.soilRatio > 0.05) {
      drawGrassBand(c, w, surfaceY + 8, 44, opts.seed + 11);
      soilCrossSection(c, w, h, surfaceY, opts.moisture, opts.seed + 19);
      if (opts.nestHole) {
        // 地下温软凹陷种子小窝（自然泥土阴影）
        const nest = c.createRadialGradient(550, surfaceY + (h - surfaceY) * 0.54, 18, 550, surfaceY + (h - surfaceY) * 0.54, 175);
        nest.addColorStop(0, '#231007c8');
        nest.addColorStop(0.62, '#3d1f1088');
        nest.addColorStop(1, '#4e2b1700');
        c.fillStyle = nest;
        c.beginPath();
        c.ellipse(550, surfaceY + (h - surfaceY) * 0.54, 190, 118, 0, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#9a684255';
        c.lineWidth = 6;
        c.beginPath();
        c.ellipse(550, surfaceY + (h - surfaceY) * 0.54, 162, 92, 0, 0, Math.PI * 2);
        c.stroke();
      }
    }
    c.restore();
    grain(c, 0.06);
  });
}

/** 绘制封面立体书 Cutaway 土壤隧道框（左右赤土壁与下方土床相连，单连通中空窗） */
function soilTunnelArch() {
  return paint(860, 440, (c) => {
    c.save();
    c.beginPath();
    c.moveTo(16, 434);
    c.lineTo(16, 138);
    c.quadraticCurveTo(92, 62, 232, 74);
    c.lineTo(290, 96);
    // 顶部弧形观察开口，露出地下种子
    c.bezierCurveTo(360, 260, 500, 260, 570, 96);
    c.lineTo(628, 74);
    c.quadraticCurveTo(768, 62, 844, 138);
    c.lineTo(844, 434);
    c.closePath();
    c.clip();

    soilCrossSection(c, 860, 440, 74, 0.34, 811);
    impastoStrokes(c, 0, 70, 860, 370, ['#7A4322', '#4D2A16', '#33190E', '#976640'], 220, 812);
    // 表层草皮边缘
    drawGrassBand(c, 286, 98, 42, 813);
    drawGrassBand(c, 860, 98, 42, 814);
    c.restore();

    // 柔和内剖面压线
    c.strokeStyle = '#3b1e0f99';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(286, 96);
    c.bezierCurveTo(358, 264, 502, 264, 574, 96);
    c.stroke();
    grain(c, 0.05);
  });
}

/** 绘制前景青草土埂剪纸条（用于分隔地表与地下层次） */
function grassStrip(seed: number, warm = false) {
  return paint(680, 140, (c) => {
    const rand = randomSource(seed);
    c.beginPath();
    c.moveTo(8, 134);
    c.lineTo(8, 66);
    for (let x = 8; x <= 672; x += 42) {
      c.lineTo(x, 54 + Math.sin(x * 0.025 + seed) * 12);
    }
    c.lineTo(672, 134);
    c.closePath();
    const g = c.createLinearGradient(0, 40, 0, 134);
    g.addColorStop(0, warm ? '#B6C963' : '#96AE4C');
    g.addColorStop(0.5, warm ? '#86A342' : '#6B8A3B');
    g.addColorStop(1, '#5A361D');
    c.fillStyle = g;
    c.fill();

    c.lineCap = 'round';
    for (let i = 0; i < 65; i++) {
      const gx = 16 + rand() * 648;
      const gy = 68 + rand() * 34;
      const len = 18 + rand() * 36;
      const dx = (rand() - 0.5) * 16;
      c.strokeStyle = i % 2 ? '#B8CC68' : '#587A2E';
      c.lineWidth = 3 + rand() * 3.5;
      c.beginPath();
      c.moveTo(gx, gy);
      c.quadraticCurveTo(gx + dx * 0.5, gy - len * 0.5, gx + dx, gy - len);
      c.stroke();
    }
    grain(c, 0.06);
  });
}

/** P1 前景赤褐土层观察翻窗（带表土草边与自然木质小拉耳，严格无文字无拟人） */
function soilWindowFlap() {
  return paint(540, 380, (c) => {
    c.save();
    c.beginPath();
    c.roundRect(10, 26, 488, 344, 24);
    // 右侧圆弧小拉耳，提示 2-3 岁幼儿轻点/翻开
    c.arc(496, 198, 34, -Math.PI / 2, Math.PI / 2);
    c.closePath();
    c.clip();

    soilCrossSection(c, 540, 380, 42, 0.24, 901);
    impastoStrokes(c, 0, 40, 540, 340, ['#7F4826', '#563019', '#94623C', '#3A1E0F'], 260, 902);
    drawGrassBand(c, 500, 62, 46, 903);

    // 纸艺虚线翻窗折痕与缝线质感
    c.strokeStyle = '#efd8ae88';
    c.lineWidth = 4;
    c.setLineDash([12, 9]);
    c.strokeRect(24, 52, 460, 304);
    c.setLineDash([]);

    // 右侧小拉耳内柔和导向三角箭头（无文字）
    c.fillStyle = '#f3ddb0';
    c.beginPath();
    c.moveTo(494, 182);
    c.lineTo(516, 198);
    c.lineTo(494, 214);
    c.closePath();
    c.fill();
    c.restore();

    // 左侧折页压痕阴影
    c.fillStyle = '#2d150a55';
    c.fillRect(10, 32, 16, 330);
    grain(c, 0.06);
  });
}

/** P2 竖向向下春雨滑轨槽 + 水蓝雨滴拉耳（配合 direction: 'down'） */
function rainSliderRail() {
  return paint(148, 520, (c) => {
    c.beginPath();
    c.roundRect(6, 6, 136, 508, 66);
    c.clip();
    const g = c.createLinearGradient(0, 0, 148, 0);
    g.addColorStop(0, '#8A5631');
    g.addColorStop(0.5, '#A97246');
    g.addColorStop(1, '#7A4A28');
    c.fillStyle = g;
    c.fillRect(0, 0, 148, 520);
    c.lineWidth = 10;
    c.strokeStyle = '#f7e6c4';
    c.stroke();

    // 中央深棕滑槽
    c.beginPath();
    c.roundRect(46, 48, 56, 424, 28);
    c.fillStyle = '#4A2814';
    c.fill();
    c.beginPath();
    c.roundRect(54, 56, 40, 408, 20);
    c.fillStyle = '#31190C';
    c.fill();

    // 向下引导虚线
    c.strokeStyle = '#a1d3f2aa';
    c.lineWidth = 5;
    c.setLineDash([12, 12]);
    c.beginPath();
    c.moveTo(74, 88);
    c.lineTo(74, 432);
    c.stroke();
    grain(c, 0.06);
  });
}

function rainDropKnob() {
  return paint(210, 226, (c) => {
    const g = c.createLinearGradient(0, 10, 0, 216);
    g.addColorStop(0, '#BCE5FA');
    g.addColorStop(0.52, '#6BAED6');
    g.addColorStop(1, '#3E7EA8');
    c.fillStyle = g;
    c.strokeStyle = '#2B5675';
    c.lineWidth = 10;
    c.beginPath();
    c.moveTo(105, 14);
    c.bezierCurveTo(156, 82, 196, 114, 196, 152);
    c.arc(105, 152, 91, 0, Math.PI, false);
    c.bezierCurveTo(14, 114, 54, 82, 105, 14);
    c.closePath();
    c.fill();
    c.stroke();

    // 白色高光与向下方向箭头（严格无五官）
    c.fillStyle = '#ffffff88';
    c.beginPath();
    c.ellipse(72, 124, 16, 30, -0.35, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = '#fffdf4';
    c.lineWidth = 16;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(105, 108);
    c.lineTo(105, 176);
    c.moveTo(74, 148);
    c.lineTo(105, 178);
    c.lineTo(136, 148);
    c.stroke();
    grain(c, 0.05);
  });
}

/** P2 干→湿土壤渗水浸润渐变折片 */
function wetSoilOverlay() {
  return paint(780, 320, (c) => {
    c.beginPath();
    c.moveTo(10, 310);
    c.lineTo(10, 26);
    for (let x = 10; x <= 770; x += 60) {
      c.lineTo(x, 22 + Math.sin(x * 0.022) * 10);
    }
    c.lineTo(770, 310);
    c.closePath();
    const g = c.createLinearGradient(0, 12, 0, 310);
    g.addColorStop(0, '#2B140A');
    g.addColorStop(0.55, '#3E1E10');
    g.addColorStop(1, '#241007');
    c.fillStyle = g;
    c.fill();
    c.save();
    c.clip();

    // 向下渗透的润泽深水纹脉络
    const rand = randomSource(921);
    for (let i = 0; i < 42; i++) {
      const rx = 24 + rand() * 732;
      const rh = 90 + rand() * 190;
      c.strokeStyle = i % 3 === 0 ? '#8ec5e855' : '#18090366';
      c.lineWidth = 4 + rand() * 7;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(rx, 16);
      c.bezierCurveTo(rx - 14, rh * 0.4, rx + 16, rh * 0.75, rx + (rand() - 0.5) * 20, rh);
      c.stroke();
    }
    impastoStrokes(c, 0, 20, 780, 290, ['#4B2614', '#220E06', '#673A1E'], 180, 922);
    c.restore();
    grain(c, 0.05);
  });
}

/** 晶亮银蓝雨滴单卡片（单连通，自然主义水滴） */
function silverRaindrop(seed: number) {
  return paint(72, 136, (c) => {
    const g = c.createLinearGradient(12, 6, 60, 126);
    g.addColorStop(0, '#EBF7FF');
    g.addColorStop(0.45, '#9BD0EE');
    g.addColorStop(1, '#4E92BE');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(36, 8);
    c.bezierCurveTo(56, 52, 64, 74, 64, 92);
    c.arc(36, 92, 28, 0, Math.PI, false);
    c.bezierCurveTo(8, 74, 16, 52, 36, 8);
    c.closePath();
    c.fill();
    c.fillStyle = '#ffffffcc';
    c.beginPath();
    c.ellipse(27, 86, 6, 14, -0.25 + (seed % 3) * 0.06, 0, Math.PI * 2);
    c.fill();
  });
}

/** P3 超微距写实条纹葵花籽单瓣种壳（左瓣/右瓣对开，严格自然主义非拟人） */
function seedShellHalf(side: 'left' | 'right') {
  return paint(320, 360, (c) => {
    c.save();
    if (side === 'right') {
      c.translate(320, 0);
      c.scale(-1, 1);
    }
    // 写实葵花籽左半壳廓形：右缘（中缝）微锯齿自然裂口，左缘饱满圆弧
    c.beginPath();
    c.moveTo(304, 24);
    c.bezierCurveTo(160, 20, 26, 114, 24, 206);
    c.bezierCurveTo(22, 294, 152, 344, 304, 336);
    // 锯齿状自然迸裂中缝
    c.lineTo(292, 272);
    c.lineTo(310, 212);
    c.lineTo(288, 148);
    c.lineTo(308, 86);
    c.closePath();

    const base = c.createLinearGradient(24, 24, 310, 330);
    base.addColorStop(0, '#40251A');
    base.addColorStop(0.45, '#2E1710');
    base.addColorStop(1, '#4C2E20');
    c.fillStyle = base;
    c.fill();
    c.clip();

    // 写实黑白/米棕弧形自然条纹
    for (let i = 0; i < 6; i++) {
      const offset = 38 + i * 44;
      c.strokeStyle = i % 2 === 0 ? '#D7B9A2' : '#A98B78';
      c.lineWidth = 14 + (i % 2) * 8;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(314, 18 + i * 8);
      c.bezierCurveTo(offset, 92, offset - 20, 250, 308, 342 - i * 6);
      c.stroke();
    }

    // 壳缘湿润厚涂油画光泽与内壳暖米边缘
    c.strokeStyle = '#efe0cbcc';
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(304, 24);
    c.lineTo(308, 86);
    c.lineTo(288, 148);
    c.lineTo(310, 212);
    c.lineTo(292, 272);
    c.lineTo(304, 336);
    c.stroke();
    c.restore();
    grain(c, 0.07);
  });
}

/** 写实泥土碎块 / 崩弹土粒 / 破土红棕碎土瓣 */
function earthClod(seed: number, size: 'crumb' | 'clod' | 'pebble') {
  const dim = size === 'crumb' ? 96 : size === 'pebble' ? 220 : 260;
  return paint(dim, Math.round(dim * 0.78), (c) => {
    const h = Math.round(dim * 0.78);
    const rand = randomSource(seed);
    c.beginPath();
    const cx = dim * 0.5;
    const cy = h * 0.54;
    const rx = dim * 0.42;
    const ry = h * 0.38;
    const pts = size === 'pebble' ? 14 : 10;
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const jitter = size === 'pebble' ? 0.9 + rand() * 0.14 : 0.78 + rand() * 0.3;
      const px = cx + Math.cos(a) * rx * jitter;
      const py = cy + Math.sin(a) * ry * jitter;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();

    const g = c.createRadialGradient(cx - rx * 0.25, cy - ry * 0.3, 6, cx, cy, rx * 1.15);
    if (size === 'pebble') {
      g.addColorStop(0, '#C6B09C');
      g.addColorStop(0.55, '#8E7360');
      g.addColorStop(1, '#584438');
    } else {
      g.addColorStop(0, '#965A33');
      g.addColorStop(0.52, '#6A3A1E');
      g.addColorStop(1, '#3A1C0E');
    }
    c.fillStyle = g;
    c.fill();
    c.save();
    c.clip();
    if (size === 'clod') {
      // 表层细草点缀
      c.strokeStyle = '#8AA647';
      c.lineWidth = 4;
      c.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const gx = dim * (0.24 + i * 0.1);
        c.beginPath();
        c.moveTo(gx, h * 0.28);
        c.lineTo(gx + (rand() - 0.5) * 18, h * 0.08);
        c.stroke();
      }
    }
    impastoStrokes(
      c,
      0,
      0,
      dim,
      h,
      size === 'pebble' ? ['#D3C1AF', '#786050', '#A48C78'] : ['#4E2914', '#8B532C', '#2E1409'],
      45,
      seed + 7,
    );
    c.restore();
    grain(c, 0.06);
  });
}

/** P4 竖向手风琴折叠乳白主根与侧须根单节（写实博物风，严格无五官） */
function ivoryRootLink(index: number) {
  return paint(180, 260, (c) => {
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const thickness = Math.max(12, 34 - index * 5.5);
    const sway = index % 2 === 0 ? 22 : -22;

    // 暗暖描边立体阴影
    c.strokeStyle = '#9B8974';
    c.lineWidth = thickness + 8;
    c.beginPath();
    c.moveTo(90, 14);
    c.quadraticCurveTo(90 + sway, 130, 90, 246);
    c.stroke();

    // 乳白象牙主根体
    const rootGrad = c.createLinearGradient(58, 0, 122, 0);
    rootGrad.addColorStop(0, '#DDD6C8');
    rootGrad.addColorStop(0.45, '#FAF8F2');
    rootGrad.addColorStop(1, '#CFC6B6');
    c.strokeStyle = rootGrad;
    c.lineWidth = thickness;
    c.beginPath();
    c.moveTo(90, 14);
    c.quadraticCurveTo(90 + sway, 130, 90, 246);
    c.stroke();

    // 纤细侧须根
    c.strokeStyle = '#ECEAE2';
    c.lineWidth = Math.max(4, 9 - index * 1.4);
    for (const dir of [-1, 1] as const) {
      const startY = 74 + (dir === 1 ? 46 : 0);
      c.beginPath();
      c.moveTo(90 + sway * 0.4, startY);
      c.quadraticCurveTo(90 + dir * 48, startY + 18, 90 + dir * 72, startY + 58);
      c.stroke();
    }
    c.restore();
    grain(c, 0.05);
  });
}

/** P6 4 格金色太阳光束转盘（自然主义厚涂光芒，严格绝无眼睛或笑脸！） */
function goldenSunWheelDisc() {
  return paint(520, 520, (c) => {
    c.save();
    c.translate(260, 260);
    // 外圈暖金光盘底色
    const outer = c.createRadialGradient(0, 0, 48, 0, 0, 250);
    outer.addColorStop(0, '#FFF5C4');
    outer.addColorStop(0.42, '#F4D268');
    outer.addColorStop(0.82, '#DBBD60');
    outer.addColorStop(1, '#C4993B');
    c.fillStyle = outer;
    c.beginPath();
    c.arc(0, 0, 248, 0, Math.PI * 2);
    c.fill();

    // 4 格交替暖金/晴光扇区与放射状油画光束（完全非拟人）
    const sectorColors = ['#F7DD7E', '#E8C054', '#FCE695', '#DFB54B'] as const;
    for (let k = 0; k < 4; k++) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 236, k * (Math.PI / 2), (k + 1) * (Math.PI / 2));
      c.closePath();
      c.fillStyle = sectorColors[k]!;
      c.fill();
    }

    // 16 道放射光针（厚涂笔触感）
    for (let i = 0; i < 16; i++) {
      c.save();
      c.rotate((i * Math.PI) / 8);
      c.fillStyle = i % 2 === 0 ? '#FFF7D2cc' : '#F2B70599';
      c.beginPath();
      c.moveTo(-12, -104);
      c.lineTo(0, -228);
      c.lineTo(12, -104);
      c.closePath();
      c.fill();
      c.restore();
    }

    // 纸艺外缘细缝压痕
    c.strokeStyle = '#9C7126';
    c.lineWidth = 8;
    c.beginPath();
    c.arc(0, 0, 244, 0, Math.PI * 2);
    c.stroke();

    c.strokeStyle = '#FFF9DFcc';
    c.lineWidth = 4;
    c.setLineDash([12, 10]);
    c.beginPath();
    c.arc(0, 0, 224, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);

    // 中心暖金铜铆钉（纯几何装饰，非眼睛）
    c.fillStyle = '#B8842A';
    c.beginPath();
    c.arc(0, 0, 34, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#FFF1B3';
    c.beginPath();
    c.arc(0, 0, 22, 0, Math.PI * 2);
    c.fill();
    c.restore();
    grain(c, 0.06);
  });
}

/**
 * P6 柔和通透的丁达尔金色光束网格：
 * 不经 dieCut 铺奶油不透明底，而是采用四边羽化透明渐变 + AdditiveBlending + depthWrite:false，
 * 置于太阳轮盘后方由圆心向外放射倾洒，所有 GPU 资源均通过 set.keep 托管，零泄漏。
 */
function createTyndallBeamMesh(
  set: Diorama,
  parent: THREE.Object3D,
  length: number,
  width: number,
  angleZ: number,
  zOffset: number,
) {
  const beamPrint = paint(192, 384, (c) => {
    // 先沿垂直方向绘制由太阳圆心向远处柔和淡出的金色光柱
    const vGrad = c.createLinearGradient(0, 0, 0, 384);
    vGrad.addColorStop(0, 'rgba(255, 247, 204, 0.0)');
    vGrad.addColorStop(0.14, 'rgba(255, 244, 190, 0.92)');
    vGrad.addColorStop(0.55, 'rgba(245, 214, 114, 0.48)');
    vGrad.addColorStop(1, 'rgba(219, 189, 96, 0.0)');
    c.fillStyle = vGrad;
    c.beginPath();
    c.moveTo(76, 8);
    c.lineTo(116, 8);
    c.lineTo(186, 380);
    c.lineTo(6, 380);
    c.closePath();
    c.fill();

    // 再叠加水平方向边缘羽化遮罩（destination-in），彻底消除左右硬边
    c.globalCompositeOperation = 'destination-in';
    const hGrad = c.createLinearGradient(0, 0, 192, 0);
    hGrad.addColorStop(0, 'rgba(255,255,255,0)');
    hGrad.addColorStop(0.26, 'rgba(255,255,255,0.68)');
    hGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
    hGrad.addColorStop(0.74, 'rgba(255,255,255,0.68)');
    hGrad.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = hGrad;
    c.fillRect(0, 0, 192, 384);
  });

  const tex = set.keep(set.ground.image ? pigment(beamPrint.image) : new THREE.Texture());
  if (set.ground.image) set.keep({ dispose: () => release(beamPrint.image) });
  const geom = set.keep(new THREE.PlaneGeometry(1, 1));
  // 平移顶点使旋转枢轴位于光束起点（太阳中心），沿 -Y 方向向外辐射
  geom.translate(0, -0.5, 0);
  const mat = set.keep(
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
    }),
  );
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(0, 0, zOffset);
  mesh.rotation.z = angleZ;
  mesh.scale.set(width, length, 1);
  mesh.raycast = () => {};
  parent.add(mesh);
  return mesh;
}

// ============================================================================
// Cover — 封面 3D 剖面立体书舞台（零中文、自然主义写实非拟人）
// ============================================================================
function buildCover(set: Diorama) {
  set.card(
    cutawayBackdrop({
      sky: ['#9BD0F2', '#CCE8F8', '#FAF2D2'],
      soilRatio: 0.44,
      moisture: 0.25,
      seed: 101,
      nestHole: true,
      sunRays: true,
    }),
    { x: 0, z: -1.78, w: 5.82, h: 2.42, rim: 1, shadow: false },
  );

  // 右上角自然主义暖金太阳 + 柔光晕
  const sun = set.card('golden-sun', {
    x: 1.92,
    z: -1.42,
    y: 1.38,
    w: 0.88,
    h: 0.87,
    rim: 1,
    shadow: false,
  });
  const sunAura = set.tintedGlow(sun, 0, 0.5, 0.8, 2.35, WARM_GOLD_GLOW);

  // 地表左侧高大向日葵与右侧紫野花
  const sunflower = set.card('sunflower-tall', {
    x: -1.68,
    z: -0.95,
    w: 1.24,
    h: 1.94,
    contact: 1.1,
  });
  const wildflower = set.card('purple-wildflower', {
    x: 1.56,
    z: -0.82,
    w: 1.06,
    h: 1.16,
    contact: 0.95,
  });

  // Cutaway 前景土壤剖面拱框，中间窗洞露出地下安眠葵花籽
  set.card(soilTunnelArch(), {
    x: 0,
    z: 0.42,
    w: 4.58,
    h: 1.26,
    rim: 2,
    contact: 4.2,
  });

  // 剖面窗中央：饱满黑白条纹葵花籽（严格非拟人）
  const seed = set.card('seed-whole', {
    x: 0,
    z: 0.02,
    y: 0.46,
    w: 1.32,
    h: 0.86,
    contact: 0,
  });
  const seedGlow = set.tintedGlow(seed, 0, 0.45, -0.4, 2.1, WARM_GOLD_GLOW);
  set.bind(seed, 'cover-seed', 'Striped sunflower seed', [0, 0.48, 0.06]);

  // 地表左石七星瓢虫与右草暖棕蜗牛
  const ladybug = set.card('ladybug', {
    x: -1.72,
    z: 0.56,
    y: 0.62,
    w: 0.88,
    h: 0.74,
    yaw: 0.08,
  });
  set.bind(ladybug, 'cover-ladybug', 'Garden ladybug', [0, 0.45, 0]);

  const snail = set.card('snail-brown', {
    x: 1.72,
    z: 0.58,
    y: 0.62,
    w: 1.08,
    h: 0.62,
    yaw: -0.06,
  });
  set.bind(snail, 'cover-snail', 'Garden snail', [0, 0.45, 0]);

  set.update(({ time, wave }) => {
    const seedWave = wave('cover-seed');
    const bugWave = wave('cover-ladybug');
    const snailWave = wave('cover-snail');

    sun.rotation.z = Math.sin(time * 0.75) * 0.08;
    sunAura.material.opacity = 0.46 + 0.14 * Math.sin(time * 1.4);

    sunflower.rotation.z = 0.032 * Math.sin(time * 1.15);
    wildflower.rotation.z = -0.036 * Math.sin(time * 1.42 + 0.8);

    seed.position.y = 0.03 * Math.sin(time * 1.5) + seedWave * 0.24;
    seed.rotation.z = 0.035 * Math.sin(time * 1.2) + seedWave * 0.22;
    seedGlow.material.opacity = 0.34 + 0.12 * Math.sin(time * 1.6) + seedWave * 0.45;

    ladybug.position.y = bugWave * 0.32;
    ladybug.rotation.z = 0.04 * Math.sin(time * 1.8) + bugWave * 0.26;

    snail.position.x = -snailWave * 0.16;
    snail.position.y = snailWave * 0.12;
    snail.rotation.z = 0.025 * Math.sin(time * 1.3) - snailWave * 0.12;
  });
}

// ============================================================================
// Spread 1 (`cozy-soil`) — P1 泥土安眠（flap 剖面土层观察翻窗）
// ============================================================================
function buildSpread1CozySoil(set: Diorama) {
  const flap = set.mech('flap');
  const ladybugChar = set.spread!.characters[0]!;
  const seedSpot = set.spread!.hotspots[1]!;
  const fireSfx = createEdgeSfxTrigger(set, 'p1-soil');

  // 远景地表晴空 + 地下温暖土窝剖面背板（草线位于约 56% 高度）
  set.card(
    cutawayBackdrop({
      sky: ['#A1D3F2', '#D4ECFA', '#F4F1D8'],
      soilRatio: 0.56,
      moisture: 0.22,
      seed: 201,
      nestHole: true,
    }),
    { x: 0, z: -1.72, w: 5.8, h: 2.46, rim: 1, shadow: false },
  );

  // 地表草线之上的远景紫野花与向日葵，清晰呈现地上花草 / 地下土壤剖面层次
  const wildflower = set.card('purple-wildflower', {
    x: -1.85,
    z: -1.16,
    y: 1.12,
    w: 0.94,
    h: 1.03,
  });
  const farSunflower = set.card('sunflower-tall', {
    x: 1.88,
    z: -1.24,
    y: 1.08,
    w: 0.86,
    h: 1.34,
  });

  // 左右前景草皮土埂（顺应地表草线自然框定剖面观察窗）
  set.card(grassStrip(204), { x: -1.68, z: -0.18, y: 0.96, w: 1.65, h: 0.36, rim: 1 });
  set.card(grassStrip(205), { x: 1.68, z: -0.18, y: 0.96, w: 1.65, h: 0.36, rim: 1 });

  // 地下松软温窝内的主角：饱满条纹葵花籽（翻开土窗后惊艳显露）
  const seed = set.card('seed-whole', {
    x: 0.14,
    z: -0.26,
    y: 0.44,
    w: 1.42,
    h: 0.93,
  });
  const nestGlow = set.tintedGlow(seed, 0, 0.48, -0.35, 2.3, WARM_GOLD_GLOW);
  const seedHandle = set.bind(seed, seedSpot.id, seedSpot.label, [0, 0.48, 0.08]);
  seedHandle.revealedBy = flap.id;

  // 温窝四周 2 颗立体卵石
  set.card(earthClod(208, 'pebble'), { x: -0.82, z: -0.18, y: 0.12, w: 0.56, h: 0.42, contact: 0.5 });
  set.card(earthClod(209, 'pebble'), { x: 0.96, z: -0.16, y: 0.14, w: 0.52, h: 0.39, contact: 0.48 });

  // 核心机关：左侧铰接的前景赤褐土层观察翻窗（双面纸艺）
  const windowFrame = set.hinge(0, 0.36, 0.14, pageY(0) + 0.02);
  const flapHinge = pivot(windowFrame, -1.26, 0, 0);
  const flapPanel = set.card(soilWindowFlap(), {
    parent: flapHinge,
    x: 1.26,
    y: 0,
    z: 0,
    w: 2.66,
    h: 1.72,
    lean: 0,
    duplex: true,
    thickness: 0.04,
  });
  flapPanel.userData.handle = flap.id;
  const flapHandle = set.bind(windowFrame, flap.id, flap.label, [0.12, 0.78, 0.1]);

  // 翻窗时轻弹散落的 4 粒细腻碎土屑
  const crumbs = Array.from({ length: 4 }, (_, i) =>
    set.card(earthClod(215 + i, 'crumb'), {
      x: -0.6 + i * 0.44,
      z: 0.52,
      y: 0.32 + (i % 2) * 0.22,
      w: 0.15,
      h: 0.12,
      shadow: false,
      rim: 1,
    }),
  );

  // 地表右侧石块上的七星瓢虫角色
  const ladybug = set.card('ladybug', {
    x: 1.82,
    z: 0.28,
    y: 0.98,
    w: 0.86,
    h: 0.72,
    yaw: -0.12,
  });
  set.bind(ladybug, ladybugChar.id, ladybugChar.name, [0, 0.46, 0]);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(flap.id));
    fireSfx(open, p);
    set.dusk = p;

    // 翻窗沿左铰链大幅向外翻开 138°
    flapHinge.rotation.y = -p * 2.4;
    // 翻开后锚点同步移至左翼开启的土门位置，把中央完全让给 seed 热区，零重叠！
    flapHandle.anchor.position.set(0.12 - p * 1.48, 0.78, 0.1 + Math.sin(p * Math.PI) * 0.42);

    const seedTap = wave(seedSpot.id);
    const reveal = smoothstep(0.18, 0.95, p);
    seed.position.y = 0.025 * Math.sin(time * 1.6) + reveal * 0.08 + seedTap * 0.22;
    seed.rotation.z = 0.028 * Math.sin(time * 1.1) + seedTap * 0.2;
    nestGlow.material.opacity = clamp01(0.14 + reveal * 0.62 + seedTap * 0.3);

    crumbs.forEach((crumb, i) => {
      const burst = arc(smoothstep(0.08 + i * 0.05, 0.92, p));
      crumb.visible = burst > 0.02;
      crumb.position.set((i - 1.5) * 0.28 * p, burst * (0.36 + (i % 2) * 0.14), 0.18 * p);
      crumb.rotation.z = p * (i % 2 ? 2.4 : -2.4);
    });

    const bugWave = wave(ladybugChar.id);
    ladybug.position.x = -0.18 * reveal;
    ladybug.position.y = bugWave * 0.26 + 0.05 * arc(p);
    ladybug.rotation.z = 0.045 * Math.sin(time * 2.0) + bugWave * 0.24;

    wildflower.rotation.z = 0.04 * Math.sin(time * 1.3);
    farSunflower.rotation.z = -0.028 * Math.sin(time * 1.05 + 0.6);
  });
}

// ============================================================================
// Spread 2 (`spring-rain`) — P2 春雨渗土（pull-tab 下拉渗雨 + 干→湿土壤渐变）
// ============================================================================
function buildSpread2SpringRain(set: Diorama) {
  const pullTab = set.mech('pull-tab');
  const snailChar = set.spread!.characters[0]!;
  const cloudSpot = set.spread!.hotspots[1]!;
  const fireSfx = createEdgeSfxTrigger(set, 'p2-rain');

  // 远景春雨蓝灰天幕 + 偏干浅棕土壤壁
  set.card(
    cutawayBackdrop({
      sky: ['#7FAEC9', '#B9D6E6', '#E4ECE5'],
      soilRatio: 0.54,
      moisture: 0.12,
      seed: 301,
      rainy: true,
    }),
    { x: 0, z: -1.72, w: 5.8, h: 2.46, rim: 1, shadow: false },
  );

  // 干→湿动态浸润土层幕：初态缩藏于地表线下，下拉后向下浸润染深整片土层
  const wetPivot = set.hinge(-0.18, -0.52, 0.08, 1.32);
  const wetCurtain = set.card(wetSoilOverlay(), {
    parent: wetPivot,
    x: 0,
    y: -1.3,
    z: 0,
    w: 4.18,
    h: 1.32,
    lean: 0,
    rim: 1,
    shadow: false,
  });

  // 地下静卧的饱满条纹种子，被雨水滋润后微微苏醒泛水光
  const seed = set.card('seed-whole', {
    x: -0.14,
    z: 0.02,
    y: 0.24,
    w: 1.28,
    h: 0.84,
    contact: 1.1,
  });
  const moistAura = set.tintedGlow(seed, 0, 0.46, -0.32, 2.15, MOIST_GLOW);

  // 左后方紫野花在春雨中摇曳（扎根于地表草线）
  const wildflower = set.card('purple-wildflower', {
    x: -2.08,
    z: -0.82,
    y: 1.06,
    w: 0.94,
    h: 1.03,
  });

  // 上空写实蓝灰春雨云（稳居天空区，点击云朵也可联动下拉渗雨）
  const cloud = set.card('rain-cloud', {
    x: -0.14,
    z: -0.35,
    y: 1.54,
    w: 1.02,
    h: 1.0,
    shadow: false,
    rim: 1,
  });
  set.bind(cloud, cloudSpot.id, cloudSpot.label, [0, 0.38, 0.06], pullTab.id);

  // 6 枚晶亮银蓝雨滴纸片，随下拉条从云端斜落渗入土中
  const raindrops = Array.from({ length: 6 }, (_, i) =>
    set.card(silverRaindrop(310 + i), {
      x: -1.08 + i * 0.4,
      z: -0.18 + (i % 2) * 0.28,
      y: 1.42,
      w: 0.16,
      h: 0.3,
      shadow: false,
      rim: 1,
    }),
  );

  // 左侧地表草线上的暖棕蜗牛：水平镜像使其头触角朝右，自然向右前方爬行，绝不压盖地下种子
  const snail = set.card('snail-brown', {
    x: -1.78,
    z: 0.26,
    y: 1.08,
    w: -1.04,
    h: 0.6,
    yaw: 0.06,
  });
  set.bind(snail, snailChar.id, snailChar.name, [0, 0.44, 0]);

  // 右侧定制竖向向下春雨滑轨（完美匹配 pull-tab direction='down'）
  const sliderFrame = set.hinge(1.82, 0.48, 0.15, pageY(1.82) + 0.04);
  set.card(rainSliderRail(), {
    parent: sliderFrame,
    x: 0,
    y: 0.12,
    z: 0,
    w: 0.44,
    h: 1.54,
    lean: -0.06,
    rim: 2,
  });
  const knobPivot = pivot(sliderFrame, 0, 1.32, 0.08);
  const knob = set.card(rainDropKnob(), {
    parent: knobPivot,
    x: 0,
    y: -0.26,
    z: 0,
    w: 0.56,
    h: 0.6,
    lean: -0.06,
    rim: 2,
    thickness: 0.045,
  });
  knob.userData.handle = pullTab.id;
  sliderFrame.userData.handle = pullTab.id;
  set.bind(knobPivot, pullTab.id, pullTab.label, [0, 0, 0.04]);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(pullTab.id));
    fireSfx(open, p);
    set.dusk = p * 0.85;

    // 竖向拉耳向下滑行（0 -> 上端 1.34，1 -> 下端 0.46）
    knobPivot.position.y = 1.34 - p * 0.88;
    knobPivot.position.z = 0.08 + 0.04 * wave(pullTab.id);

    // 干→湿土层大面积向下浸润展开
    const soak = smoothstep(0.06, 0.96, p);
    wetCurtain.visible = soak > 0.01;
    wetCurtain.scale.set(4.18, Math.max(0.02, 1.32 * soak), 0.02);
    wetCurtain.position.y = -1.32 * soak;

    // 云朵轻沉在天空区并随雨点轻晃
    const cloudTap = wave(cloudSpot.id);
    cloud.position.y = -0.08 * p + 0.04 * Math.sin(time * 1.7) + cloudTap * 0.14;
    cloud.rotation.z = 0.03 * Math.sin(time * 1.4) + cloudTap * 0.14;

    // 6 枚银蓝雨滴从云端不断落向土壤
    raindrops.forEach((drop, i) => {
      const visibleStrength = smoothstep(0.05, 0.28, p);
      drop.visible = visibleStrength > 0.01;
      const cycle = (time * 1.35 + i * 0.17 + p * 0.65) % 1;
      drop.position.set(-0.14 * cycle, -1.16 * cycle * visibleStrength, 0);
      drop.rotation.z = -0.16;
      const s = visibleStrength * (0.72 + 0.28 * Math.sin(cycle * Math.PI));
      drop.scale.set(0.16 * s, 0.3 * s, 0.015);
    });

    // 种子吸收春雨饱满微胀 + 湿润水光
    const swell = 1 + 0.1 * soak;
    seed.scale.set(1.28 * swell, 0.84 * swell, 0.028);
    seed.position.y = 0.05 * soak + 0.02 * Math.sin(time * 2.1);
    seed.rotation.z = 0.04 * Math.sin(time * 1.8) * soak;
    moistAura.material.opacity = clamp01(0.08 + soak * 0.68);

    // 地表暖棕蜗牛头朝右自然向前缓步爬行，全程保持在左地表草线之上，远离中央种子
    const snailTap = wave(snailChar.id);
    snail.position.x = 0.36 * soak;
    snail.position.y = 0.025 * Math.sin(time * 2.6) * soak + snailTap * 0.16;
    snail.rotation.z = 0.035 * Math.sin(time * 2.0) - snailTap * 0.12;

    wildflower.rotation.z = -0.05 * Math.sin(time * 1.8) - 0.08 * p;
  });
}

// ============================================================================
// Spread 3 (`seed-split`) — P3 啪裂种衣（v-fold 超微距双瓣对开条纹种壳）
// ============================================================================
function buildSpread3SeedSplit(set: Diorama) {
  const vfold = set.mech('v-fold');
  const ladybugChar = set.spread!.characters[0]!;
  const snailChar = set.spread!.characters[1]!;
  const fireSfx = createEdgeSfxTrigger(set, 'p3-pop');

  // 超微距深暖湿润地下剖面背板（占 84% 画面）
  set.card(
    cutawayBackdrop({
      sky: ['#9BCBE8', '#D3EAF7', '#F4EED4'],
      soilRatio: 0.82,
      moisture: 0.65,
      seed: 401,
      nestHole: true,
    }),
    { x: 0, z: -1.72, w: 5.82, h: 2.48, rim: 1, shadow: false },
  );

  // 微距左右大颗湿润卵石
  set.card(earthClod(404, 'pebble'), { x: -1.78, z: -0.38, y: 0.08, w: 0.92, h: 0.68, contact: 0.85 });
  set.card(earthClod(405, 'pebble'), { x: 1.82, z: -0.32, y: 0.08, w: 0.86, h: 0.64, contact: 0.8 });

  // 核心机关：超微距 V-Fold 双瓣对开条纹种壳
  const macroBase = set.hinge(0, 0.14, 0.11, pageY(0) + 0.06);

  // 底层：已过审裂壳露嫩黄胚芽尖精灵（随种壳弹裂绽放显形）
  const innerSplit = set.card('seed-split', {
    parent: macroBase,
    x: 0,
    y: 0.18,
    z: -0.14,
    w: 2.26,
    h: 1.42,
    lean: -0.05,
  });
  const crackGlow = set.tintedGlow(innerSplit, 0, 0.48, 0.35, 2.55, WARM_GOLD_GLOW);

  // 左右两片立体对开条纹种壳瓣（V-Fold 铰链，双面纸艺，绝对无拟人五官）
  const leftPivot = pivot(macroBase, -0.06, 0.14, 0.1);
  const leftShell = set.card(seedShellHalf('left'), {
    parent: leftPivot,
    x: -0.62,
    y: 0,
    z: 0,
    w: 1.24,
    h: 1.48,
    lean: -0.05,
    duplex: true,
    thickness: 0.042,
  });
  const rightPivot = pivot(macroBase, 0.06, 0.14, 0.1);
  const rightShell = set.card(seedShellHalf('right'), {
    parent: rightPivot,
    x: 0.62,
    y: 0,
    z: 0,
    w: 1.24,
    h: 1.48,
    lean: -0.05,
    duplex: true,
    thickness: 0.042,
  });
  leftShell.userData.handle = vfold.id;
  rightShell.userData.handle = vfold.id;
  innerSplit.userData.handle = vfold.id;
  set.bind(macroBase, vfold.id, vfold.label, [0, 0.82, 0.18]);

  // 5 粒崩弹飞起的赤褐碎土小粒
  const dirtPops = Array.from({ length: 5 }, (_, i) => {
    const dir = i - 2;
    const clod = set.card(earthClod(420 + i, 'crumb'), {
      x: dir * 0.24,
      z: 0.38,
      y: 0.68,
      w: 0.18,
      h: 0.14,
      shadow: false,
      rim: 1,
    });
    return { clod, dir };
  });

  // 左上、右上地表围观的小瓢虫与小蜗牛（倒三角宽距锚点，零重叠）
  const ladybug = set.card('ladybug', {
    x: -1.84,
    z: -0.08,
    y: 1.18,
    w: 0.84,
    h: 0.71,
    yaw: 0.14,
  });
  set.bind(ladybug, ladybugChar.id, ladybugChar.name, [0, 0.44, 0]);

  const snail = set.card('snail-brown', {
    x: 1.84,
    z: -0.06,
    y: 1.14,
    w: 0.98,
    h: 0.57,
    yaw: -0.14,
  });
  set.bind(snail, snailChar.id, snailChar.name, [0, 0.44, 0]);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(vfold.id));
    fireSfx(open, p);
    set.dusk = p;

    const pop = smoothstep(0.05, 0.96, p);
    // 蓄力微震 + 弹性崩裂双瓣外翻分开
    const pulse = (1 - pop) * 0.024 * Math.sin(time * 3.8);
    leftPivot.position.x = -0.06 - pop * 0.62;
    leftPivot.position.y = 0.14 + arc(pop) * 0.18;
    leftPivot.rotation.z = pop * 0.78 + pulse;
    leftPivot.rotation.y = -pop * 0.58;

    rightPivot.position.x = 0.06 + pop * 0.62;
    rightPivot.position.y = 0.14 + arc(pop) * 0.18;
    rightPivot.rotation.z = -pop * 0.78 - pulse;
    rightPivot.rotation.y = pop * 0.58;

    // 中央裂壳露嫩黄胚芽尖弹性放大升起并绽放金光
    const innerScale = 0.82 + 0.26 * pop + 0.06 * arc(pop);
    innerSplit.scale.set(2.26 * innerScale, 1.42 * innerScale, 0.032);
    innerSplit.position.y = 0.18 + pop * 0.14;
    crackGlow.material.opacity = clamp01(0.08 + pop * 0.76 + 0.12 * Math.sin(time * 2.6) * pop);

    // 5 粒碎土沿放射弧线崩弹跳开
    dirtPops.forEach(({ clod, dir }, i) => {
      const u = smoothstep(0.04, 0.96, p);
      clod.visible = u > 0.02;
      clod.position.set(dir * (0.46 + (i % 2) * 0.14) * u, (0.42 + (i % 3) * 0.14) * arc(u) - 0.18 * u, 0.25 * u);
      clod.rotation.z = dir * u * 3.2;
    });

    const bugWave = wave(ladybugChar.id);
    ladybug.position.y = bugWave * 0.26 + 0.08 * arc(p);
    ladybug.rotation.z = 0.04 * Math.sin(time * 1.9) + bugWave * 0.24;

    const snailWave = wave(snailChar.id);
    snail.position.y = snailWave * 0.18 + 0.05 * arc(p);
    snail.rotation.z = -0.035 * Math.sin(time * 1.6) - snailWave * 0.16;
  });
}

// ============================================================================
// Spread 4 (`root-down`) — P4 小根下钻（accordion-bridge 竖向向下延展主根与须根）
// ============================================================================
function buildSpread4RootDown(set: Diorama) {
  const accordion = set.mech('accordion-bridge');
  const snailChar = set.spread!.characters[0]!;
  const pebbleSpot = set.spread!.hotspots[1]!;
  const fireSfx = createEdgeSfxTrigger(set, 'p4-root');

  // 深厚湿润土壤剖面壁（上方 24% 春日晴空，下方 76% 地下砾石土）
  set.card(
    cutawayBackdrop({
      sky: ['#9ECEEC', '#D4ECF9', '#F0F1D8'],
      soilRatio: 0.76,
      moisture: 0.7,
      seed: 501,
    }),
    { x: 0, z: -1.72, w: 5.82, h: 2.48, rim: 1, shadow: false },
  );

  // 地下左右两块绕行鹅卵石（主根蜿蜒穿过卵石缝隙扎进深土）
  const leftPebble = set.card(earthClod(504, 'pebble'), {
    x: -0.78,
    z: 0.08,
    y: 0.36,
    w: 0.68,
    h: 0.5,
  });
  const rightPebble = set.card(earthClod(505, 'pebble'), {
    x: 0.84,
    z: 0.08,
    y: 0.18,
    w: 0.72,
    h: 0.52,
  });

  // 左侧独立热区：深层大卵石堆
  const bigPebble = set.card(earthClod(506, 'pebble'), {
    x: -1.82,
    z: 0.38,
    y: 0.22,
    w: 0.94,
    h: 0.7,
    contact: 0.88,
  });
  set.bind(bigPebble, pebbleSpot.id, pebbleSpot.label, [0, 0.46, 0]);

  // 顶部发芽种子本体（已过审 seed-rooted）
  const seedTop = set.card('seed-rooted', {
    x: 0,
    z: -0.06,
    y: 1.06,
    w: 1.04,
    h: 1.28,
  });
  seedTop.userData.handle = accordion.id;

  // 核心机关：竖向向下折叠延展的 4 节手风琴乳白主根连杆 + 两侧已过审 root-segment 须根
  const rootAnchor = set.hinge(0, 0.16, 0.1, 1.38);
  const segLen = 0.31;
  const segments = Array.from({ length: 4 }, (_, i) => {
    const linkPivot = pivot(rootAnchor, 0, 0, 0);
    const card = set.card(ivoryRootLink(i), {
      parent: linkPivot,
      x: 0,
      y: -segLen,
      z: i * 0.014,
      w: 0.38 - i * 0.04,
      h: segLen + 0.06,
      lean: 0,
      duplex: true,
      rim: 1,
    });
    card.userData.handle = accordion.id;
    return linkPivot;
  });

  // 两侧分叉出的纯净象牙白须根精灵：独立铰接于主根中段分岔点，顶端永远贴合主根零断层
  const leftFiberPivot = pivot(rootAnchor, 0, -0.34, -0.04);
  const leftFibers = set.card('root-segment', {
    parent: leftFiberPivot,
    x: 0,
    y: -0.96,
    z: 0,
    w: 0.48,
    h: 0.96,
    lean: 0,
    rim: 1,
  });
  const rightFiberPivot = pivot(rootAnchor, 0, -0.46, -0.04);
  const rightFibers = set.card('root-segment', {
    parent: rightFiberPivot,
    x: 0,
    y: -0.96,
    z: 0,
    w: -0.48,
    h: 0.96,
    lean: 0,
    rim: 1,
  });
  leftFibers.userData.handle = accordion.id;
  rightFibers.userData.handle = accordion.id;

  const rootGlow = set.tintedGlow(rootAnchor, 0, -0.52, -0.18, 2.1, MOIST_GLOW);
  const rootHandle = set.bind(rootAnchor, accordion.id, accordion.label, [0, -0.45, 0.1]);

  // 地表右上方暖棕蜗牛角色（点读说出关于小根往下钻的英文台词）
  const snail = set.card('snail-brown', {
    x: 1.82,
    z: -0.04,
    y: 1.24,
    w: 1.06,
    h: 0.62,
    yaw: -0.12,
  });
  set.bind(snail, snailChar.id, snailChar.name, [0, 0.44, 0]);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(accordion.id));
    fireSfx(open, p);
    set.dusk = p * 0.75;

    // 4 节手风琴主根逐节竖向蜿蜒向下伸展（完全几何折叠不拉伸单节长度！）
    let curX = 0;
    let curY = 0;
    let joint1X = 0;
    let joint1Y = 0;
    let joint2X = 0;
    let joint2Y = 0;
    segments.forEach((seg, i) => {
      const foldedZ = (1 - p) * (i % 2 === 0 ? 1.12 : -1.12);
      const naturalCurve = p * (i % 2 === 0 ? 0.24 : -0.22);
      const angle = foldedZ + naturalCurve;
      seg.position.set(curX, curY, 0);
      seg.rotation.z = angle;
      curX += Math.sin(angle) * segLen;
      curY -= Math.cos(angle) * segLen;
      if (i === 0) {
        joint1X = curX;
        joint1Y = curY;
      } else if (i === 1) {
        joint2X = curX;
        joint2Y = curY;
      }
    });

    // 锚点保持在主根中部安全高度，方便点击与拖拽
    rootHandle.anchor.position.set(curX * 0.35, -0.32 - p * 0.36, 0.1);

    // 两侧象牙白须根顶端紧扣主根第 1、第 2 节铰接分岔点，自然向外下方舒展抓土
    const branch = smoothstep(0.18, 0.98, p);
    const fiberScale = 0.28 + 0.72 * branch;
    leftFiberPivot.visible = branch > 0.02;
    rightFiberPivot.visible = branch > 0.02;
    leftFiberPivot.position.set(joint1X - 0.02, joint1Y + 0.05, -0.04);
    leftFiberPivot.rotation.z = -(0.24 + branch * 0.44);
    leftFiberPivot.scale.set(fiberScale, fiberScale, 1);

    rightFiberPivot.position.set(joint2X + 0.02, joint2Y + 0.06, -0.04);
    rightFiberPivot.rotation.z = 0.24 + branch * 0.44;
    rightFiberPivot.scale.set(fiberScale, fiberScale, 1);

    rootGlow.material.opacity = clamp01(0.08 + p * 0.56);

    // 主根扎下时，左右鹅卵石被柔和顶动偏开
    leftPebble.position.x = -0.18 * p;
    leftPebble.rotation.z = 0.14 * p;
    rightPebble.position.x = 0.18 * p;
    rightPebble.rotation.z = -0.14 * p;

    const pebWave = wave(pebbleSpot.id);
    bigPebble.position.y = pebWave * 0.18;
    bigPebble.rotation.z = pebWave * 0.2;

    seedTop.rotation.z = 0.03 * Math.sin(time * 1.4) + 0.05 * arc(p);

    const snailWave = wave(snailChar.id);
    snail.position.x = -0.18 * p;
    snail.position.y = snailWave * 0.18;
    snail.rotation.z = -0.03 * Math.sin(time * 1.6) - snailWave * 0.14;
  });
}

// ============================================================================
// Spread 5 (`shoot-up`) — P5 嫩芽上顶（parallel-box 破土顶升 + 3 块翻滚碎土瓣）
// ============================================================================
function buildSpread5ShootUp(set: Diorama) {
  const box = set.mech('parallel-box');
  const ladybugChar = set.spread!.characters[0]!;
  const snailChar = set.spread!.characters[1]!;
  const fireSfx = createEdgeSfxTrigger(set, 'p5-shoot');

  // 视野上移：上半部明朗春日晴空，下半部肥沃赤褐土壤
  set.card(
    cutawayBackdrop({
      sky: ['#9CD0F2', '#D4EDFB', '#FAF1CE'],
      soilRatio: 0.46,
      moisture: 0.45,
      seed: 601,
    }),
    { x: 0, z: -1.72, w: 5.82, h: 2.48, rim: 1, shadow: false },
  );

  // 背景紫野花与草坡带
  const wildflowerL = set.card('purple-wildflower', {
    x: -2.02,
    z: -0.96,
    y: 0.56,
    w: 0.94,
    h: 1.04,
  });
  const wildflowerR = set.card('purple-wildflower', {
    x: 2.04,
    z: -1.04,
    y: 0.54,
    w: -0.88,
    h: 0.97,
  });

  // 地下稳固的带根葵花籽与象牙白须根（展示根稳下方、芽顶上方）
  set.card('seed-rooted', { x: 0, z: -0.26, y: 0.04, w: 0.88, h: 1.08 });
  set.card('root-segment', { x: -0.18, z: -0.24, y: 0.01, w: 0.36, h: 0.72, tilt: 0.32 });
  set.card('root-segment', { x: 0.18, z: -0.24, y: 0.01, w: -0.36, h: 0.72, tilt: -0.32 });

  // 核心机关：Parallel-Box 破土顶升连杆
  const liftBase = set.hinge(0, 0.18, 0.12, pageY(0) + 0.02);

  // 淡绿拱形嫩芽弯钩（已过审 shoot-hook）
  const shoot = set.card('shoot-hook', {
    parent: liftBase,
    x: 0,
    y: 0.18,
    z: -0.02,
    w: 0.76,
    h: 1.76,
    lean: -0.04,
  });
  const sproutAura = set.tintedGlow(shoot, 0, 0.72, -0.3, 2.25, SPROUT_GLOW);

  // 前景土坡基座
  set.card(grassStrip(608, true), {
    parent: liftBase,
    x: 0,
    y: 0.24,
    z: 0.06,
    w: 2.52,
    h: 0.52,
    lean: 0,
    rim: 1,
  });

  // 3 块红棕立体翻滚碎土瓣（左、中顶盖、右）——破土时生动掀开翻滚！
  const clodLeftPivot = pivot(liftBase, -0.58, 0.56, 0.14);
  const clodLeft = set.card(earthClod(611, 'clod'), {
    parent: clodLeftPivot,
    x: 0.22,
    y: 0,
    z: 0,
    w: 0.92,
    h: 0.72,
    lean: 0,
    duplex: true,
  });

  const clodMidPivot = pivot(liftBase, 0, 0.64, 0.18);
  const clodMid = set.card(earthClod(612, 'clod'), {
    parent: clodMidPivot,
    x: 0,
    y: 0,
    z: 0,
    w: 1.06,
    h: 0.78,
    lean: 0,
    duplex: true,
  });

  const clodRightPivot = pivot(liftBase, 0.58, 0.56, 0.14);
  const clodRight = set.card(earthClod(613, 'clod'), {
    parent: clodRightPivot,
    x: -0.22,
    y: 0,
    z: 0,
    w: 0.92,
    h: 0.72,
    lean: 0,
    duplex: true,
  });

  shoot.userData.handle = box.id;
  clodLeft.userData.handle = box.id;
  clodMid.userData.handle = box.id;
  clodRight.userData.handle = box.id;
  const shootHandle = set.bind(liftBase, box.id, box.label, [0, 0.86, 0.2]);

  // 破土飞溅的 4 粒细碎泥土屑
  const crumbs = Array.from({ length: 4 }, (_, i) =>
    set.card(earthClod(620 + i, 'crumb'), {
      x: (i - 1.5) * 0.34,
      z: 0.42,
      y: 0.68,
      w: 0.16,
      h: 0.13,
      shadow: false,
      rim: 1,
    }),
  );

  // 左右围观的七星瓢虫与暖棕蜗牛（与翻开的碎土瓣留出充裕呼吸间距）
  const ladybug = set.card('ladybug', {
    x: -1.9,
    z: 0.36,
    y: 0.56,
    w: 0.88,
    h: 0.74,
    yaw: 0.1,
  });
  set.bind(ladybug, ladybugChar.id, ladybugChar.name, [0, 0.44, 0]);

  const snail = set.card('snail-brown', {
    x: 1.94,
    z: 0.36,
    y: 0.54,
    w: 1.04,
    h: 0.6,
    yaw: -0.1,
  });
  set.bind(snail, snailChar.id, snailChar.name, [0, 0.44, 0]);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(box.id));
    fireSfx(open, p);
    set.dusk = p;

    const push = smoothstep(0.06, 0.96, p);
    // 平行四边形破土顶升：初态底端完全隐于草条与碎土瓣后，触发后挺身破土而出
    const shootScaleY = 0.28 + 0.78 * push;
    shoot.scale.set(0.76 * (0.86 + 0.18 * push), 1.76 * shootScaleY, 0.03);
    shoot.position.y = 0.32 + push * 0.28;
    shoot.rotation.z = -0.14 * (1 - push) + 0.045 * Math.sin(time * 2.1) * push;
    shootHandle.anchor.position.set(0, 0.84 + push * 0.32, 0.2);

    sproutAura.material.opacity = clamp01(0.05 + push * 0.65);

    // 3 块红棕碎土瓣对称向左右和正前方生动翻滚让路，不轻擦蜗牛触角
    clodLeftPivot.position.set(-0.54 - push * 0.28, 0.56 - push * 0.14 + arc(push) * 0.22, 0.14 + push * 0.18);
    clodLeftPivot.rotation.z = push * 1.12;
    clodLeftPivot.rotation.y = -push * 0.42;

    clodRightPivot.position.set(0.54 + push * 0.28, 0.56 - push * 0.14 + arc(push) * 0.22, 0.14 + push * 0.18);
    clodRightPivot.rotation.z = -push * 1.12;
    clodRightPivot.rotation.y = push * 0.42;

    clodMidPivot.position.set(0.02 * push, 0.64 - push * 0.36 + arc(push) * 0.36, 0.18 + push * 0.4);
    clodMidPivot.rotation.x = push * 1.24;
    clodMidPivot.rotation.z = -push * 0.24;

    crumbs.forEach((crumb, i) => {
      const dir = i - 1.5;
      crumb.visible = push > 0.04;
      crumb.position.set(dir * 0.44 * push, (0.52 + (i % 2) * 0.16) * arc(push) - 0.16 * push, 0.28 * push);
      crumb.rotation.z = dir * push * 3.0;
    });

    const bugWave = wave(ladybugChar.id);
    ladybug.position.y = bugWave * 0.28 + 0.12 * arc(p);
    ladybug.rotation.z = 0.06 * push + 0.04 * Math.sin(time * 2.1) + bugWave * 0.24;

    const snailWave = wave(snailChar.id);
    snail.position.x = -0.1 * push;
    snail.position.y = snailWave * 0.16 + 0.06 * arc(p);
    snail.rotation.z = -0.05 * push - snailWave * 0.14;

    wildflowerL.rotation.z = 0.036 * Math.sin(time * 1.5);
    wildflowerR.rotation.z = -0.036 * Math.sin(time * 1.4 + 0.7);
  });
}

// ============================================================================
// Spread 6 (`hello-sun`) — P6 舒叶迎阳（wheel 4 格太阳光束转盘 + 丁达尔金光 + 双子叶舒展）
// ============================================================================
function buildSpread6HelloSun(set: Diorama) {
  const wheel = set.mech('wheel');
  const ladybugChar = set.spread!.characters[0]!;
  const snailChar = set.spread!.characters[1]!;
  const seedlingSpot = set.spread!.hotspots[1]!;
  const fireSfx = createEdgeSfxTrigger(set, 'p6-sun');

  // 明媚春日晴空天幕（视野彻底升至地表，金色逆光）
  set.card(
    skyBackdrop(['#8AC7EE', '#C7E7FA', '#FFF2C2'], (c, w, h) => {
      impastoStrokes(c, 0, 0, w, h, ['#FFFFFF', '#E2F3FC', '#FFF0BA'], 110, 709, -0.2);
    }),
    { x: 0, z: -1.82, w: 5.84, h: 2.38, rim: 1, shadow: false },
  );

  // 远景左后方高大盛开的向日葵与紫野花（呼应小苗的成长未来）
  const tallSunflower = set.card('sunflower-tall', {
    x: -1.82,
    z: -1.16,
    w: 1.38,
    h: 2.16,
    contact: 1.2,
  });
  const wildflower = set.card('purple-wildflower', {
    x: -0.96,
    z: -0.98,
    w: 0.94,
    h: 1.04,
    contact: 0.85,
  });
  set.card(grassStrip(712, true), { x: 0, z: -0.58, w: 5.65, h: 0.62, rim: 1 });

  // 核心机关：右上角 4 格金色太阳光束转盘（wheel，圆心为 wheelFrame，严格无五官）
  const wheelFrame = set.hinge(1.56, -0.84, 0.05, 1.36);
  const wheelHub = pivot(wheelFrame, 0, 0, 0);
  set.card(goldenSunWheelDisc(), {
    parent: wheelHub,
    x: 0,
    y: -0.82,
    z: 0,
    w: 1.64,
    h: 1.64,
    lean: 0,
    rim: 1,
    shadow: false,
  });
  const sunFace = set.card('golden-sun', {
    parent: wheelHub,
    x: 0,
    y: -0.52,
    z: 0.04,
    w: 1.04,
    h: 1.03,
    lean: 0,
    rim: 1,
    shadow: false,
  });
  const sunGlow = set.tintedGlow(wheelFrame, 0, 0, -0.02, 3.25, WARM_GOLD_GLOW);
  wheelHub.userData.handle = wheel.id;
  sunFace.userData.handle = wheel.id;
  set.bind(wheelFrame, wheel.id, wheel.label, [0, 0.14, 0.1]);

  // 3 道置于太阳轮盘正后方（z = -0.06）的真透明边缘羽化丁达尔金色阳光光束（AdditiveBlending，绝不挡太阳！）
  const beams = [
    { len: 2.95, w: 0.72, angle: -0.46, peakOpacity: 0.36 },
    { len: 3.35, w: 0.96, angle: -0.78, peakOpacity: 0.42 },
    { len: 2.85, w: 0.76, angle: -1.12, peakOpacity: 0.34 },
  ].map((b, i) => ({
    mesh: createTyndallBeamMesh(set, wheelFrame, b.len, b.w, b.angle, -0.06 - i * 0.01),
    spec: b,
  }));

  // 4 颗悬浮于金色光束中的通透柔光微尘（复用 tintedGlow 零硬边、零多余纹理）
  const moteSpecs = [
    { x: -0.42, y: 1.02, z: 0.26, size: 0.34, stops: WARM_GOLD_GLOW },
    { x: 0.18, y: 1.38, z: 0.18, size: 0.4, stops: WARM_GOLD_GLOW },
    { x: 0.68, y: 1.12, z: 0.12, size: 0.32, stops: SPROUT_GLOW },
    { x: -0.08, y: 0.72, z: 0.32, size: 0.3, stops: SPROUT_GLOW },
  ];
  const moteHost = set.hinge(0, 0, 0.1, 0);
  const motes = moteSpecs.map((m) => ({
    light: set.tintedGlow(moteHost, m.x, m.y, m.z, m.size, m.stops),
    spec: m,
  }));

  // 地表主角：向日葵小苗——初态微蜷的 shoot-hook 丝滑舒展为挺拔椭圆双子叶 seedling-leaves
  const sproutBase = set.hinge(-0.16, 0.22, 0.14, pageY(-0.16) + 0.02);
  const curledShoot = set.card('shoot-hook', {
    parent: sproutBase,
    x: 0,
    y: 0,
    z: 0,
    w: 0.56,
    h: 1.18,
    lean: -0.05,
  });
  const seedling = set.card('seedling-leaves', {
    parent: sproutBase,
    x: 0,
    y: 0,
    z: 0.03,
    w: 1.78,
    h: 1.52,
    lean: -0.05,
  });
  const leafGlow = set.tintedGlow(sproutBase, 0, 0.88, -0.18, 2.35, SPROUT_GLOW);
  curledShoot.userData.handle = seedlingSpot.id;
  seedling.userData.handle = seedlingSpot.id;
  set.bind(sproutBase, seedlingSpot.id, seedlingSpot.label, [0, 0.78, 0.1], wheel.id);

  // 前景左石七星瓢虫与右下草地暖棕蜗牛（4 个宽距锚点，纵横间距充足，绝不重叠）
  const ladybug = set.card('ladybug', {
    x: -1.84,
    z: 0.46,
    y: 0.22,
    w: 0.9,
    h: 0.76,
    yaw: 0.14,
    contact: 0.82,
  });
  set.bind(ladybug, ladybugChar.id, ladybugChar.name, [0, 0.48, 0]);

  const snail = set.card('snail-brown', {
    x: 1.62,
    z: 0.72,
    y: 0.16,
    w: 1.06,
    h: 0.62,
    yaw: -0.16,
    contact: 0.96,
  });
  set.bind(snail, snailChar.id, snailChar.name, [0, 0.44, 0]);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(wheel.id));
    fireSfx(open, p);
    set.dusk = p;

    // 4 格金色太阳转盘旋转半圈（180°），日光光晕绚丽绽放
    wheelHub.rotation.z = -Math.PI * p + 0.03 * Math.sin(time * 1.1);
    sunGlow.material.opacity = clamp01(0.18 + 0.56 * p + 0.08 * Math.sin(time * 2.2));

    // 通透柔和的丁达尔金色阳光从太阳轮盘外缘辐射洒向小苗与花田
    const shine = smoothstep(0.08, 0.92, p);
    beams.forEach(({ mesh, spec }, i) => {
      const pulse = 0.9 + 0.1 * Math.sin(time * 1.8 + i * 1.1);
      mesh.visible = shine > 0.02;
      mesh.material.opacity = shine * spec.peakOpacity * pulse;
      mesh.scale.set(spec.w * (0.45 + 0.55 * shine), spec.len * (0.35 + 0.65 * shine), 1);
      mesh.rotation.z = spec.angle + 0.035 * Math.sin(time * 1.2 + i);
    });

    // 通透微尘光斑在日光中轻盈浮动
    motes.forEach(({ light, spec }, i) => {
      const s = shine * (0.72 + 0.28 * Math.sin(time * 3.1 + i * 1.5));
      light.material.opacity = clamp01(s * 0.72);
      light.position.set(
        spec.x + 0.1 * Math.sin(time * 1.4 + i),
        spec.y + 0.12 * Math.cos(time * 1.6 + i) + shine * 0.14,
        spec.z,
      );
    });

    // 小苗“伸个懒腰”：由低垂弯钩丝滑转为昂首舒展的椭圆嫩绿双子叶
    const stretch = smoothstep(0.14, 0.96, p);
    const tapBoost = wave(seedlingSpot.id);
    curledShoot.visible = stretch < 0.45;
    curledShoot.scale.set(0.56, 1.18 * (1 - stretch * 0.65), 0.024);
    curledShoot.rotation.z = -0.18 * (1 - stretch);

    seedling.visible = stretch >= 0.22;
    const grow = 0.38 + 0.68 * stretch + 0.08 * tapBoost;
    seedling.scale.set(1.78 * grow, 1.52 * (0.32 + 0.74 * stretch + 0.08 * tapBoost), 0.032);
    seedling.rotation.z = 0.055 * Math.sin(time * 1.8) * stretch + tapBoost * 0.18;
    leafGlow.material.opacity = clamp01(stretch * 0.56 + tapBoost * 0.3);

    // 瓢虫振翅欢跳、蜗牛昂首仰望阳光
    const bugWave = wave(ladybugChar.id);
    ladybug.position.y = 0.18 * arc(p) + 0.04 * Math.sin(time * 3.2) * stretch + bugWave * 0.34;
    ladybug.rotation.z = 0.08 * Math.sin(time * 3.6) * stretch + bugWave * 0.26;

    const snailWave = wave(snailChar.id);
    snail.position.x = -0.22 * stretch;
    snail.position.y = snailWave * 0.16;
    snail.rotation.z = 0.06 * stretch - snailWave * 0.14;

    tallSunflower.rotation.z = 0.035 * Math.sin(time * 1.25) + 0.05 * stretch;
    wildflower.rotation.z = -0.04 * Math.sin(time * 1.55 + 0.5);
  });
}

/** 《A Seed Stretches》（`seed-stretches`）完整 3D 剖面立体机关书模块 */
export const seedStretches: BookStageModule = {
  slug: 'seed-stretches',
  sheets: SEED_SHEETS,
  atlas: SEED_ATLAS,
  bindingTheme: {
    boardDark: '#3E2412',
    boardMid: '#6E4627',
    boardLight: '#946740',
    ribbon: '#A2B355',
  },
  audio: defaultBookAudio('seed-stretches'),
  planSpread(manifest: BookManifest, index: number) {
    const spread = manifest.spreads[index];
    const builders = [
      buildSpread1CozySoil,
      buildSpread2SpringRain,
      buildSpread3SeedSplit,
      buildSpread4RootDown,
      buildSpread5ShootUp,
      buildSpread6HelloSun,
    ];
    const build = index < 0 ? buildCover : (builders[index] ?? buildSpread1CozySoil);
    return {
      floor: 'lawn',
      sheets: ['sheet-1'],
      customEnvironment: true,
      lighting: SPREAD_LIGHTING[index] ?? SPREAD_LIGHTING[0],
      groundBorder: PAPER_BORDER,
      paintGround: paintSeedGround,
      spread,
      build,
    };
  },
  getCharacterDialogue(characterId: string, spreadIndex: number, _spread: SpreadSpec) {
    // 严格对应 apps/web/public/stage-books/seed-stretches/voice.json 的 dialogues[] 纯英文短句
    if (characterId.toLowerCase().includes('snail')) {
      return {
        line: 'First the tiny root grows down into the soft soil.',
        sfx: 'char-sfx',
      };
    }
    if (spreadIndex >= 3) {
      return {
        line: 'Hooray! Stretch your green leaves to the warm sun!',
        sfx: 'char-sfx',
      };
    }
    return {
      line: 'Shh! A little striped seed is waking up!',
      sfx: 'char-sfx',
    };
  },
};
