import * as THREE from 'three/src/Three.Core.js';
import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import atlasJson from '../../../../public/paper/books/hedgehog-peeks-out/atlas.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, pigment, release, type PaperContext } from '../art.ts';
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
import {
  coloredPencilHatch,
  grain,
  impastoStrokes,
  rainStreaks,
  randomSource,
  skyBackdrop,
  watercolorWash,
  waterRipples,
} from '../paint.ts';
import { pageY } from '../volume.ts';

/** 《Hedgehog Peeks Out》原画色板（实测 PIL HEX 与童话雨廊绘本风格严格一致） */
const PALETTE = {
  forestDeep: '#22574B',
  stormSlate: '#32405A',
  stormDark: '#233046',
  gardenSage: '#5C7C65',
  gardenMist: '#9EB8A6',
  wetWood: '#714126',
  woodDark: '#4E2A16',
  woodWarm: '#935B37',
  cinnamon: '#804C2B',
  cream: '#ECBA8B',
  sunnyShell: '#F5B21A',
  hostaLeaf: '#638542',
  leafLight: '#8CB05D',
  hydrangeaPink: '#DB899A',
  deepShadow: '#2D3624',
  rainSilver: '#DDF1FA',
  puddleBlue: '#5D8AA4',
  sunbreakGold: '#FCE398',
  paperCream: '#F4F1E5',
} as const;

const SLUG = 'hedgehog-peeks-out';
const SHEETS = sheetsFromAtlasJson(atlasJson);
const ATLAS = atlasFromJson(atlasJson);
const SHEET_LIST = Object.keys(SHEETS);

type SkyMood = 'storm' | 'overcast' | 'listening' | 'sunbreak';

/** 每页从阴雨雷暴逐步转晴的 3D 光照色温配置 */
const PAGE_LIGHTING: Record<number, BookLighting> = {
  [-1]: {
    ambient: '#dbe8e0',
    key: '#f5f0dc',
    ambientIntensity: 2.28,
    keyIntensity: 1.48,
  },
  0: {
    ambient: '#e2ede6',
    key: '#f7f1dc',
    duskAmbient: '#768ca8',
    duskKey: '#a6bad8',
    ambientIntensity: 2.24,
    keyIntensity: 1.44,
  },
  1: {
    ambient: '#dfe9e2',
    key: '#f5eed8',
    duskAmbient: '#94a7b5',
    duskKey: '#bdd0de',
    ambientIntensity: 2.26,
    keyIntensity: 1.46,
  },
  2: {
    ambient: '#e5eee3',
    key: '#f9f1d8',
    duskAmbient: '#95aab0',
    duskKey: '#c5d7dc',
    ambientIntensity: 2.3,
    keyIntensity: 1.5,
  },
  3: {
    ambient: '#e3f0ea',
    key: '#f6f6e6',
    duskAmbient: '#9db6c4',
    duskKey: '#cde0ec',
    ambientIntensity: 2.32,
    keyIntensity: 1.5,
  },
  4: {
    ambient: '#f7f2df',
    key: '#fff4d2',
    duskAmbient: '#8498ad',
    duskKey: '#b1c5db',
    ambientIntensity: 2.34,
    keyIntensity: 1.54,
  },
  5: {
    ambient: '#fbf6e5',
    key: '#fff8de',
    duskAmbient: '#c3d5d1',
    duskKey: '#e5efe9',
    ambientIntensity: 2.4,
    keyIntensity: 1.58,
  },
};

/** 绑定上升沿专属音效触发（不改变任何 3D 变换矩阵，确保零漂移且兼容 reduced-motion） */
function createEdgeSound(set: Diorama, sfxId: string, threshold = 0.42, resetBelow = 0.16) {
  let armed = true;
  return (progress: number, open: number) => {
    if (open < 0.99) {
      armed = progress < threshold;
      return;
    }
    if (armed && progress >= threshold) {
      armed = false;
      set.emitEffect(sfxId);
    } else if (!armed && progress < resetBelow) {
      armed = true;
    }
  };
}

/** 绘制全书统一的“雨廊湿木台 + 雨后花园苔藓地”水粉彩铅页面底图，并随故事气候微妙过渡 */
function paintRainyPorchGround(c: PaperContext, index: number) {
  const isStorm = index === 0;
  const isPuddle = index === 3;
  const isSunbreak = index === 4 || index === 5;
  const rand = randomSource(401 + (index + 2) * 37);

  // 上半区：雨廊外花园苔藓草坪
  const gardenPalette = isStorm
    ? ['#22574B', '#3C594D', '#4B6958']
    : isSunbreak
      ? ['#4C7A5C', '#6A9468', '#98B47D']
      : ['#2E5F50', '#5C7C65', '#769578'];
  watercolorWash(c, 0, 0, 1536, 520, gardenPalette, 419 + index * 13);
  coloredPencilHatch(
    c,
    0,
    0,
    1536,
    520,
    isSunbreak ? ['#a7c482', '#3a664c', '#e6e0a8'] : ['#2d4d42', '#7da083', '#d0e4dc'],
    420,
    503 + index * 19,
    -0.38,
  );

  // 雨廊木台阴影分界线
  const edgeShade = c.createLinearGradient(0, 440, 0, 520);
  edgeShade.addColorStop(0, '#20322400');
  edgeShade.addColorStop(0.6, '#23160c88');
  edgeShade.addColorStop(1, '#4b2714');
  c.fillStyle = edgeShade;
  c.fillRect(0, 440, 1536, 80);

  // 下半区：湿润暖木雨廊地板（#714126 为核心色，逐板手绘木纹与湿光）
  c.save();
  c.beginPath();
  c.rect(0, 492, 1536, 532);
  c.clip();
  c.fillStyle = PALETTE.woodDark;
  c.fillRect(0, 492, 1536, 532);
  const plankColors = isStorm
    ? ['#5c331d', '#683b22', '#714126', '#613720']
    : isSunbreak
      ? ['#885231', '#965d38', '#7d492a', '#9e663f']
      : ['#6b3d23', '#774528', '#844e2e', '#714126'];
  for (let row = 0; row < 5; row++) {
    const py = 496 + row * 106;
    const offset = (row % 2) * 260;
    for (let px = -offset; px < 1536; px += 520) {
      c.fillStyle = plankColors[(row + Math.abs(Math.round(px / 520))) % plankColors.length]!;
      c.fillRect(px + 2, py + 2, 514, 100);
      for (let g = 0; g < 18; g++) {
        const gy = py + 8 + rand() * 88;
        c.strokeStyle = g % 3 === 0 ? '#f0c99a28' : '#33190b30';
        c.lineWidth = 1.6 + rand() * 2.8;
        c.beginPath();
        c.moveTo(px + 4, gy);
        c.bezierCurveTo(px + 160, gy + (rand() - 0.5) * 10, px + 340, gy + (rand() - 0.5) * 10, px + 512, gy);
        c.stroke();
      }
    }
    c.fillStyle = isSunbreak ? '#fff0c728' : '#cde4ef20';
    c.fillRect(0, py + 4, 1536, 7);
  }
  c.restore();

  // 第 4 页专属：右前侧清亮银蓝水洼（精确对齐世界坐标 x=0.85, z=0.90）
  if (isPuddle) {
    c.save();
    const puddle = c.createRadialGradient(986, 742, 22, 986, 742, 255);
    puddle.addColorStop(0, '#c2e4f5dd');
    puddle.addColorStop(0.56, '#6596b0c8');
    puddle.addColorStop(0.88, '#3d637898');
    puddle.addColorStop(1, '#3d637800');
    c.fillStyle = puddle;
    c.beginPath();
    c.ellipse(986, 742, 260, 118, -0.04, 0, Math.PI * 2);
    c.fill();
    waterRipples(c, 760, 660, 452, 164, '#eefaff', '#2e5166', 44, 719);
    c.restore();
  }

  // 第 5/6 页：雨后斜洒的暖金阳光光晕
  if (isSunbreak) {
    c.save();
    const sun = c.createRadialGradient(
      index === 5 ? 770 : 1080,
      index === 5 ? 640 : 540,
      30,
      index === 5 ? 770 : 1080,
      index === 5 ? 640 : 540,
      index === 5 ? 540 : 420,
    );
    sun.addColorStop(0, '#fff4c466');
    sun.addColorStop(0.55, '#fce18f2a');
    sun.addColorStop(1, '#fce18f00');
    c.fillStyle = sun;
    c.fillRect(0, 0, 1536, 1024);
    c.restore();
  }

  // 散落细小银雨珠光泽斑点
  c.save();
  for (let i = 0; i < (isStorm ? 65 : 36); i++) {
    const rx = 90 + rand() * 1356;
    const ry = 510 + rand() * 440;
    c.fillStyle = i % 2 === 0 ? '#dff2fa44' : '#3b211328';
    c.beginPath();
    c.ellipse(rx, ry, 5 + rand() * 14, 2.5 + rand() * 5, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** 构造原画风圆拱纸艺天幕（内置清脆斜雨丝与彩铅肌理，无需前景雨帘卡纸） */
function rainySky(mood: SkyMood) {
  const palette: Record<SkyMood, readonly string[]> = {
    storm: ['#223047', '#32405A', '#566E68'],
    overcast: ['#476170', '#6A8B7A', '#B5CBB9'],
    listening: ['#4C717E', '#7AA193', '#C5DDD0'],
    sunbreak: ['#5C8FA6', '#9BC5B0', '#F5EBC7'],
  };
  return skyBackdrop(palette[mood], (c, w, h) => {
    if (mood === 'storm') {
      impastoStrokes(c, 0, 0, w, h * 0.72, ['#1e2a3f', '#3a4c6a', '#526782'], 160, 811, 0.12);
      rainStreaks(c, w, h, '#d7ebf7', 195, 823, -0.24);
    } else if (mood === 'overcast') {
      coloredPencilHatch(c, 0, 0, w, h, ['#d2e5db', '#557564', '#97b2a4'], 220, 829, -0.32);
      rainStreaks(c, w, h, '#e4f3fa', 110, 839, -0.18);
    } else if (mood === 'listening') {
      coloredPencilHatch(c, 0, 0, w, h, ['#e0f1ea', '#5f8474', '#b6d2c5'], 190, 853, -0.28);
      rainStreaks(c, w, h, '#edf8fd', 90, 857, -0.15);
    } else {
      const glow = c.createRadialGradient(w * 0.62, h * 0.34, 24, w * 0.62, h * 0.34, 420);
      glow.addColorStop(0, '#fff7ccbb');
      glow.addColorStop(0.5, '#fce59d44');
      glow.addColorStop(1, '#fce59d00');
      c.fillStyle = glow;
      c.fillRect(0, 0, w, h);
      coloredPencilHatch(c, 0, 0, w, h, ['#fff4cb', '#82af98', '#cce3d6'], 180, 863, -0.22);
    }
  });
}

/** 远景花园深翠绿灌木剪影层（营造雨林花园纵深） */
function gardenHedge(bright = false) {
  return paint(1120, 260, (c) => {
    c.beginPath();
    c.moveTo(0, 260);
    c.lineTo(0, 155);
    c.bezierCurveTo(75, 52, 210, 48, 290, 128);
    c.bezierCurveTo(370, 28, 525, 22, 610, 112);
    c.bezierCurveTo(695, 18, 865, 30, 945, 122);
    c.bezierCurveTo(1015, 65, 1085, 86, 1120, 165);
    c.lineTo(1120, 260);
    c.closePath();
    const g = c.createLinearGradient(0, 24, 0, 260);
    g.addColorStop(0, bright ? '#628b51' : '#3a6a52');
    g.addColorStop(0.58, bright ? '#3f6d4c' : '#265345');
    g.addColorStop(1, '#1d3b2f');
    c.fillStyle = g;
    c.fill();
    c.save();
    c.clip();
    impastoStrokes(
      c,
      0,
      20,
      1120,
      240,
      bright ? ['#88af63', '#4d7c54', '#2d5743', '#db899a'] : ['#4e7d63', '#22574b', '#638542', '#2d3624'],
      180,
      907,
      -0.3,
    );
    for (const [fx, fy] of [
      [190, 145],
      [485, 118],
      [815, 126],
      [995, 164],
    ] as const) {
      c.fillStyle = '#db899a95';
      for (let k = 0; k < 5; k++) {
        c.beginPath();
        c.arc(fx + Math.cos(k * 1.25) * 14, fy + Math.sin(k * 1.25) * 12, 11, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
    grain(c, 0.06);
  });
}

/** 雨廊左右暖木廊柱（构建统一“雨廊舞台”空间框） */
function porchPost() {
  return paint(110, 480, (c) => {
    c.beginPath();
    c.roundRect(6, 4, 98, 472, 12);
    c.clip();
    wood(c, PALETTE.wetWood, 110, 480, 311);
    c.fillStyle = '#3a1f1045';
    c.fillRect(72, 0, 38, 480);
    c.fillStyle = '#e5bd9132';
    c.fillRect(14, 0, 14, 480);
    c.strokeStyle = '#3e2111';
    c.lineWidth = 6;
    c.strokeRect(8, 6, 94, 468);
  });
}

/** P2 暖苔藓庇护垫 + 双面翻折页拉耳 */
function cozyMossPad() {
  return paint(380, 170, (c) => {
    const g = c.createRadialGradient(190, 88, 18, 190, 88, 176);
    g.addColorStop(0, '#a6bf6d');
    g.addColorStop(0.62, '#638542');
    g.addColorStop(1, '#2f5a44');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(190, 88, 176, 72, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#f5e8c2';
    c.lineWidth = 5;
    c.setLineDash([12, 9]);
    c.beginPath();
    c.ellipse(190, 88, 158, 58, 0, 0, Math.PI * 2);
    c.stroke();
    grain(c, 0.07);
  });
}

function flipTabBadge() {
  return paint(220, 220, (c) => {
    const g = c.createRadialGradient(110, 96, 16, 110, 110, 96);
    g.addColorStop(0, '#ffe49e');
    g.addColorStop(0.65, '#f5b21a');
    g.addColorStop(1, '#c57a1c');
    c.fillStyle = g;
    c.beginPath();
    c.arc(110, 110, 94, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#6e3d19';
    c.lineWidth = 9;
    c.stroke();
    c.strokeStyle = '#fff5d1';
    c.lineWidth = 4;
    c.setLineDash([10, 8]);
    c.beginPath();
    c.arc(110, 110, 76, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    c.strokeStyle = '#5c3116';
    c.lineWidth = 14;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(110, 112, 42, -Math.PI * 0.78, Math.PI * 0.72);
    c.stroke();
    c.beginPath();
    c.moveTo(64, 128);
    c.lineTo(80, 150);
    c.lineTo(100, 134);
    c.stroke();
    grain(c, 0.06);
  });
}

/** P3 定制明黄蜗牛壳滑轨与左推圆耳 */
function snailTrackRail() {
  return paint(520, 132, (c) => {
    c.beginPath();
    c.roundRect(4, 4, 512, 124, 62);
    c.clip();
    wood(c, '#8d5330', 520, 132, 347);
    c.lineWidth = 10;
    c.strokeStyle = '#f8e6bd';
    c.stroke();
    c.beginPath();
    c.roundRect(46, 36, 428, 60, 30);
    c.fillStyle = '#472512';
    c.fill();
    c.strokeStyle = '#f5b21a';
    c.lineWidth = 5;
    c.stroke();
  });
}

function snailPullStud() {
  return paint(230, 210, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 204);
    g.addColorStop(0, '#ffe378');
    g.addColorStop(0.55, '#f5b21a');
    g.addColorStop(1, '#d48213');
    c.beginPath();
    c.roundRect(10, 10, 210, 190, 76);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#6c3e18';
    c.lineWidth = 11;
    c.stroke();
    c.strokeStyle = '#fff5cf';
    c.lineWidth = 4;
    c.setLineDash([8, 8]);
    c.beginPath();
    c.roundRect(26, 26, 178, 158, 60);
    c.stroke();
    c.setLineDash([]);
    c.strokeStyle = '#fffce8';
    c.lineWidth = 20;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(156, 105);
    c.lineTo(74, 105);
    c.moveTo(110, 68);
    c.lineTo(72, 105);
    c.lineTo(110, 142);
    c.stroke();
    grain(c, 0.05);
  });
}

/** P3 温柔安慰奶油气泡（内绘暖粉小心心） */
function whisperBubble(withHeart: boolean) {
  return paint(190, 190, (c) => {
    const g = c.createRadialGradient(78, 72, 10, 95, 95, 84);
    g.addColorStop(0, '#fffef5');
    g.addColorStop(0.68, '#f7eccd');
    g.addColorStop(1, '#d8c59e');
    c.fillStyle = g;
    c.beginPath();
    c.arc(95, 95, 82, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#97744c';
    c.lineWidth = 6;
    c.stroke();
    c.fillStyle = '#ffffffcc';
    c.beginPath();
    c.ellipse(68, 60, 20, 12, -0.5, 0, Math.PI * 2);
    c.fill();
    if (withHeart) {
      c.save();
      c.translate(95, 102);
      c.scale(4.6, 4.6);
      c.fillStyle = PALETTE.hydrangeaPink;
      c.fill(new Path2D('M0 8C-17 -3 -5 -14 0 -6C6 -15 16 -3 0 8Z'));
      c.restore();
    }
    grain(c, 0.05);
  });
}

/** P4 翠绿叶脉下拉滑槽与贴水洼同心银涟漪盘 */
function leafVeinTrack() {
  return paint(140, 470, (c) => {
    c.beginPath();
    c.roundRect(10, 8, 120, 454, 58);
    c.clip();
    watercolorWash(c, 0, 0, 140, 470, ['#7aa352', '#527c3d', '#335938'], 613);
    c.lineWidth = 10;
    c.strokeStyle = '#e7f2c9';
    c.stroke();
    c.beginPath();
    c.roundRect(44, 42, 52, 386, 26);
    c.fillStyle = '#25432e';
    c.fill();
    c.strokeStyle = '#bce4f5';
    c.lineWidth = 5;
    c.stroke();
    c.strokeStyle = '#d7f2fdcc';
    c.lineWidth = 8;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(70, 96);
    c.lineTo(70, 354);
    c.moveTo(52, 326);
    c.lineTo(70, 358);
    c.lineTo(88, 326);
    c.stroke();
    grain(c, 0.06);
  });
}

/** P4 水蓝镜面同心涟漪圆片（与底图水洼色系自然融合，清晰呈现银白水纹扩散） */
function puddleRippleRing(ringStroke: string, coreTint: string) {
  return paint(320, 168, (c) => {
    const g = c.createRadialGradient(160, 84, 16, 160, 84, 148);
    g.addColorStop(0, coreTint);
    g.addColorStop(0.68, '#5585a0');
    g.addColorStop(1, '#3b6278');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(160, 84, 148, 68, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = ringStroke;
    c.lineWidth = 11;
    c.beginPath();
    c.ellipse(160, 84, 132, 56, 0, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#ffffffdd';
    c.lineWidth = 5;
    c.beginPath();
    c.ellipse(160, 84, 96, 39, 0, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#d4f1fc99';
    c.lineWidth = 4;
    c.beginPath();
    c.ellipse(160, 84, 56, 22, 0, 0, Math.PI * 2);
    c.stroke();
    grain(c, 0.04);
  });
}

/** P5 4 格云晴雨纸艺轮盘（上半深灰蓝雨云，下半淡金暖阳与嫩叶） */
function sunbreakWheelFace() {
  return paint(520, 520, (c) => {
    c.translate(260, 260);
    c.beginPath();
    c.arc(0, 0, 250, 0, Math.PI * 2);
    c.fillStyle = '#536e55';
    c.fill();

    const slices: readonly [number, number, string][] = [
      [-Math.PI * 0.75, -Math.PI * 0.25, '#3b4e6b'],
      [-Math.PI * 0.25, Math.PI * 0.25, '#628479'],
      [Math.PI * 0.25, Math.PI * 0.75, '#f6d274'],
      [Math.PI * 0.75, Math.PI * 1.25, '#7da158'],
    ];
    for (const [a0, a1, col] of slices) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 236, a0, a1);
      c.closePath();
      c.fillStyle = col;
      c.fill();
    }

    // 上象限画小雨云与银滴
    c.fillStyle = '#c8d8e8';
    c.beginPath();
    c.arc(-28, -148, 30, 0, Math.PI * 2);
    c.arc(8, -158, 36, 0, Math.PI * 2);
    c.arc(42, -146, 26, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#e7f5fc';
    c.lineWidth = 7;
    c.lineCap = 'round';
    for (const rx of [-24, 6, 36]) {
      c.beginPath();
      c.moveTo(rx, -106);
      c.lineTo(rx - 8, -82);
      c.stroke();
    }

    // 下象限画云隙暖金太阳（转半圈即升至正顶）
    c.fillStyle = '#fff5b8';
    c.beginPath();
    c.arc(0, 148, 46, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#fffbe0';
    c.lineWidth = 9;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      c.beginPath();
      c.moveTo(Math.cos(a) * 56, 148 + Math.sin(a) * 56);
      c.lineTo(Math.cos(a) * 76, 148 + Math.sin(a) * 76);
      c.stroke();
    }

    // 左右象限画嫩绿小叶与银水珠
    c.fillStyle = '#e7f7d4';
    c.beginPath();
    c.ellipse(-152, 0, 44, 24, -0.35, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#dff2fb';
    c.beginPath();
    c.arc(152, 10, 24, 0, Math.PI * 2);
    c.moveTo(152, -32);
    c.lineTo(132, 4);
    c.lineTo(172, 4);
    c.closePath();
    c.fill();

    c.strokeStyle = '#fff6d8';
    c.lineWidth = 6;
    c.setLineDash([14, 11]);
    c.beginPath();
    c.arc(0, 0, 224, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    for (const [r, col] of [
      [44, '#6b3e1b'],
      [34, '#ffdf8c'],
      [22, '#e2982a'],
      [10, '#fff7cf'],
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

/** P5 柔画风翡翠绿叶瓣帷幕（与全书阔叶原画风高度统一，缓缓绽开露出探头小刺猬） */
function shelterLeafPetal(side: -1 | 1) {
  return paint(220, 260, (c) => {
    if (side === 1) {
      c.translate(220, 0);
      c.scale(-1, 1);
    }
    const g = c.createLinearGradient(20, 20, 195, 240);
    g.addColorStop(0, '#85ab59');
    g.addColorStop(0.55, PALETTE.hostaLeaf);
    g.addColorStop(1, '#2b5842');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(188, 244);
    c.quadraticCurveTo(36, 228, 24, 122);
    c.quadraticCurveTo(30, 34, 158, 18);
    c.quadraticCurveTo(192, 124, 188, 244);
    c.closePath();
    c.fill();
    c.save();
    c.clip();
    coloredPencilHatch(c, 16, 12, 185, 240, ['#b6d280', '#234a39', '#6c914d'], 110, 661, -0.45);
    // 柔白叶脉纹理
    c.strokeStyle = '#cde29b88';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(175, 232);
    c.quadraticCurveTo(116, 132, 148, 30);
    c.stroke();
    c.restore();
    c.strokeStyle = '#dce8b8';
    c.lineWidth = 5;
    c.stroke();
    grain(c, 0.06);
  });
}

/** 创建四边平滑渐隐的透明丁达尔斜阳光束网格（经 set.keep 纳管，绝不产生硬边实心纸板条） */
function createSoftSunRay(set: Diorama<string>, x: number, y: number, z: number, w: number, h: number, tilt: number) {
  const rayPaint = paint(160, 320, (c) => {
    const vGrad = c.createLinearGradient(0, 0, 0, 320);
    vGrad.addColorStop(0, 'rgba(255, 248, 206, 0)');
    vGrad.addColorStop(0.18, 'rgba(255, 246, 198, 0.72)');
    vGrad.addColorStop(0.68, 'rgba(252, 229, 157, 0.36)');
    vGrad.addColorStop(1, 'rgba(252, 229, 157, 0)');
    c.fillStyle = vGrad;
    c.fillRect(0, 0, 160, 320);
    // 用水平渐隐遮罩羽化左右两侧，呈现通透无锐边光束
    c.globalCompositeOperation = 'destination-in';
    const hGrad = c.createLinearGradient(0, 0, 160, 0);
    hGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(0.28, 'rgba(0,0,0,1)');
    hGrad.addColorStop(0.72, 'rgba(0,0,0,1)');
    hGrad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = hGrad;
    c.fillRect(0, 0, 160, 320);
  });
  const tex = set.keep(set.ground.image ? pigment(rayPaint.image) : new THREE.Texture());
  if (set.ground.image) {
    set.keep({ dispose: () => release(rayPaint.image) });
  }
  const mat = set.keep(
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
    }),
  );
  const mesh = new THREE.Mesh(set.keep(new THREE.PlaneGeometry(1, 1)), mat);
  mesh.scale.set(w, h, 1);
  mesh.rotation.z = tilt;
  mesh.raycast = () => {};
  const holder = set.hinge(x, z, 0.08, y);
  holder.add(mesh);
  return { mesh, mat };
}

/** P6 衔接大绿叶底部的纤细叶脉导水丝（初态连接叶底与水珠，滴落后顺势收隐于叶后） */
function leafDropThread() {
  return paint(44, 160, (c) => {
    const g = c.createLinearGradient(22, 0, 22, 160);
    g.addColorStop(0, '#5a8345');
    g.addColorStop(0.6, '#9cd0c4');
    g.addColorStop(1, '#d8f1fa');
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(14, 6, 16, 148, 8);
    c.fill();
  });
}

/** P6 终章雨后柔彩水粉七彩虹拱桥 */
function softRainbowArch() {
  return paint(960, 440, (c) => {
    const bands = [
      { r: 430, w: 38, col: '#e78fa0d4' },
      { r: 392, w: 36, col: '#f4b57fd4' },
      { r: 356, w: 36, col: '#f7dc81d4' },
      { r: 320, w: 36, col: '#95c58ed4' },
      { r: 284, w: 36, col: '#84bddbd4' },
    ];
    for (const band of bands) {
      c.strokeStyle = band.col;
      c.lineWidth = band.w;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(480, 434, band.r, Math.PI * 1.04, Math.PI * 1.96);
      c.stroke();
    }
    for (const cx of [104, 856]) {
      c.fillStyle = '#fff9ebee';
      c.beginPath();
      c.arc(cx - 28, 396, 38, 0, Math.PI * 2);
      c.arc(cx + 12, 384, 46, 0, Math.PI * 2);
      c.arc(cx + 50, 398, 34, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.05);
  });
}

/** 晶莹水珠微粒卡纸（单一实心轮廓，用于叶面水花、水洼飞溅与鼻尖欢笑水珠） */
function silverDroplet() {
  return paint(96, 128, (c) => {
    const g = c.createRadialGradient(42, 74, 6, 48, 76, 42);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, '#cfeefa');
    g.addColorStop(1, '#669eb8');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(48, 10);
    c.quadraticCurveTo(84, 58, 84, 82);
    c.arc(48, 82, 36, 0, Math.PI);
    c.quadraticCurveTo(12, 58, 48, 10);
    c.closePath();
    c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.ellipse(37, 74, 7, 15, -0.35, 0, Math.PI * 2);
    c.fill();
  });
}

/** 在每个场景搭建共用的“雨廊巨叶舞台”远景天幕、深翠花园灌木与左右暖木廊柱 */
function buildPorchStageBackdrop(set: Diorama<string>, mood: SkyMood) {
  set.card(rainySky(mood), {
    x: 0,
    z: -1.84,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });
  set.card(gardenHedge(mood === 'sunbreak'), {
    x: 0,
    z: -1.46,
    w: 5.76,
    h: 1.24,
    rim: 1,
    shadow: false,
  });
  const postArt = porchPost();
  set.card(postArt, { x: -2.42, z: -0.92, w: 0.34, h: 2.26, rim: 1, contact: 0.48 });
  set.card(postArt, { x: 2.42, z: -0.92, w: 0.34, h: 2.26, rim: 1, contact: 0.48 });
}

// ============================================================================
// Cover 封面（index = -1）：雨廊巨叶庇护舞台（零中文，完整呈现双主角与花园道具）
// ============================================================================
function buildCover(set: Diorama<string>) {
  buildPorchStageBackdrop(set, 'overcast');

  const pot = set.card('hydrangea-pot', {
    x: -1.78,
    z: -0.38,
    w: 1.18,
    h: 1.24,
    yaw: 0.08,
    contact: 1.12,
  });
  set.bind(pot, 'cover-hydrangea', 'Pink hydrangea pot', [0, 0.72, 0]);

  const can = set.card('watering-can', {
    x: 1.84,
    z: -0.42,
    w: 1.12,
    h: 1.08,
    yaw: -0.1,
    contact: 1.05,
  });
  set.card('coneflowers', {
    x: 2.18,
    z: 0.56,
    w: 0.88,
    h: 0.98,
    yaw: -0.14,
    contact: 0.8,
  });

  // 顶拱庇护大绿叶与叶尖微晃晶莹水珠
  const canopy = set.hinge(0.05, -0.22, 0.06, 1.32);
  const leaf = set.card('big-leaf', {
    parent: canopy,
    x: 0,
    y: 0.04,
    z: 0,
    w: 2.72,
    h: 1.88,
    lean: -0.14,
    contact: 0,
  });
  const drop = set.card('raindrop-big', {
    parent: canopy,
    x: 0.58,
    y: 0.06,
    z: 0.36,
    w: 0.34,
    h: 0.5,
    shadow: false,
  });
  set.bind(canopy, 'cover-leaf', 'Big green leaf', [0, 0.42, 0.12]);

  const hedgehog = set.card('hedgehog-peek', {
    x: -0.68,
    z: 0.48,
    w: 1.34,
    h: 1.5,
    yaw: 0.04,
    contact: 1.32,
  });
  set.bind(hedgehog, 'cover-hedgehog', 'Little Hedgehog', [0, 0.54, 0]);

  const snail = set.card('snail-happy', {
    x: 0.85,
    z: 0.56,
    w: 0.92,
    h: 1.18,
    yaw: -0.06,
    contact: 0.96,
  });
  set.bind(snail, 'cover-snail', 'Little Snail', [0, 0.46, 0]);

  const aura = set.tintedGlow(canopy, 0, -0.2, 0.16, 2.35, [
    [0, '#fff7d488'],
    [0.52, '#d5ecd840'],
    [1, '#d5ecd800'],
  ]);
  // 将外缘滴落小雨珠分布在大叶左右外侧，完全避开刺猬与蜗牛脸部
  const dropCols = [-1.48, -1.16, 1.18, 1.48] as const;
  const drops = dropCols.map((dx, i) =>
    set.card(silverDroplet(), {
      x: dx,
      z: -0.18 + (i % 2) * 0.12,
      y: 1.56 - (i % 2) * 0.14,
      w: 0.1,
      h: 0.14,
      rim: 1,
      shadow: false,
    }),
  );

  set.update(({ time, wave }) => {
    const lw = wave('cover-leaf');
    const hw = wave('cover-hedgehog');
    const sw = wave('cover-snail');
    const pw = wave('cover-hydrangea');

    leaf.rotation.z = Math.sin(time * 1.45) * 0.025 + lw * 0.14;
    leaf.rotation.x = -0.14 - lw * 0.12;
    drop.position.set(0.58, 0.06 - lw * 0.28 + Math.sin(time * 2.4) * 0.035, 0.36);
    drop.rotation.z = Math.sin(time * 2.2) * 0.06;

    hedgehog.position.set(0, hw * 0.28, 0);
    hedgehog.rotation.set(
      -0.09 - hw * 0.12,
      0.04 + Math.sin(time * 1.3) * 0.03,
      Math.sin(time * 1.9) * 0.02 + hw * 0.14,
      'YXZ',
    );

    snail.position.set(0, sw * 0.22, 0);
    snail.rotation.set(
      -0.09,
      -0.06 + Math.cos(time * 1.4) * 0.035,
      Math.sin(time * 1.7 + 1) * 0.024 - sw * 0.14,
      'YXZ',
    );

    pot.rotation.z = Math.sin(time * 1.5) * 0.02 + pw * 0.16;
    can.rotation.z = -Math.sin(time * 1.2 + 0.8) * 0.015;
    aura.material.opacity = 0.45 + 0.12 * Math.sin(time * 2.1) + lw * 0.32;

    drops.forEach((d, i) => {
      const cycle = (time * 0.72 + i * 0.27) % 1;
      d.position.set(-0.18 * cycle, -0.82 * cycle, 0);
      d.scale.set(0.1 * (1 - cycle * 0.35), 0.14 * (1 - cycle * 0.25), 0.012);
      d.visible = cycle > 0.06 && cycle < 0.92;
    });
  });
}

// ============================================================================
// Page 1 (thunder-leaf): V-Fold 顶拱巨叶遮蔽雨棚 + 乌云闪电退散
// ============================================================================
function buildSpread1ThunderLeaf(set: Diorama<string>) {
  buildPorchStageBackdrop(set, 'storm');
  const vfold = set.mech('v-fold');
  const cloudSpot = set.spread!.hotspots[1]!;

  // 远景压顶雷雨乌云与淡金闪电柔光（紧包闪电与云区，绝不冲出左/上波浪天幕外白底）
  const cloud = set.card('thundercloud', {
    x: -1.06,
    z: -0.95,
    y: 1.24,
    w: 1.92,
    h: 1.58,
    shadow: false,
  });
  set.bind(cloud, cloudSpot.id, cloudSpot.label, [-0.12, 0.4, 0.04]);
  const flashGlow = set.tintedGlow(cloud, 0.08, -0.08, 0.24, 1.32, [
    [0, '#fff9ceee'],
    [0.45, '#f9d87788'],
    [1, '#f9d87700'],
  ]);

  const pot = set.card('hydrangea-pot', {
    x: -1.96,
    z: -0.22,
    w: 1.06,
    h: 1.12,
    yaw: 0.09,
    contact: 0.98,
  });
  const can = set.card('watering-can', {
    x: 1.96,
    z: -0.25,
    w: 1.04,
    h: 1.0,
    yaw: -0.1,
    contact: 0.96,
  });

  // V-Fold 核心机关：巨型庇护大绿叶雨棚（直接依托原画自身叶柄，绝不叠画第二根茎干）
  const canopyBase = set.hinge(0.15, -0.15, 0.06, 0.08);
  const leafPivot = pivot(canopyBase, 0, 1.52, 0.04);
  const bigLeaf = set.card('big-leaf', {
    parent: leafPivot,
    x: 0,
    y: -0.24,
    z: 0.06,
    w: 3.16,
    h: 2.18,
    lean: 0,
    duplex: true,
    contact: 0,
  });
  const leafHandle = set.bind(canopyBase, vfold.id, vfold.label, [0, 1.54, 0.14]);
  bigLeaf.userData.handle = vfold.id;

  // 叶下安心暖绿庇护光晕（严控底缘高于木台、顶缘收于叶下，杜绝地缝穿地亮边）
  const shelterGlow = set.tintedGlow(canopyBase, 0, 0.92, 0.22, 1.66, [
    [0, '#fff4c4cc'],
    [0.52, '#99c48455'],
    [1, '#99c48400'],
  ]);

  // 飘落的外缘晶莹雨滴（5 枚独立实心滴卡，彻底杜绝半透明雨帘灰块）
  const rainDrops = Array.from({ length: 5 }, (_, i) =>
    set.card(silverDroplet(), {
      x: -1.42 + i * 0.72,
      z: -0.12 + (i % 2) * 0.28,
      y: 1.72 - (i % 2) * 0.16,
      w: 0.12,
      h: 0.17,
      rim: 1,
      shadow: false,
    }),
  );

  // 两位害怕缩肩的小伙伴
  const hedgehog = set.card('hedgehog-scared', {
    x: -0.92,
    z: 0.52,
    w: 1.24,
    h: 1.4,
    contact: 1.18,
  });
  set.bind(hedgehog, 'char-hedgehog-p1', 'Little Hedgehog', [0, 0.55, 0]);

  const snail = set.card('snail-shy', {
    x: 1.05,
    z: 0.58,
    w: 1.08,
    h: 0.95,
    contact: 1.04,
  });
  set.bind(snail, 'char-snail-p1', 'Little Snail', [0, 0.48, 0]);

  const onThunderSfx = createEdgeSound(set, 'p1-thunder', 0.4);

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(vfold.id));
    onThunderSfx(p, open);

    // 气候插值：雷暴阴暗（0.88）→ 绿叶安心庇护（0.18）
    set.dusk = 0.88 - 0.7 * p;

    // 乌云与闪电：初态在天幕内闪光 → 拉下大绿叶后贴着深蓝天幕向内上方缩小淡隐（绝不飘出书外白底）
    const cw = wave(cloudSpot.id);
    const fade = smoothstep(0.08, 0.86, p);
    const lightningPulse =
      (1 - fade) * (0.42 + 0.58 * Math.pow(Math.max(0, Math.sin(time * 3.1) * Math.sin(time * 7.3)), 4)) +
      cw * 0.85 * (1 - fade * 0.75);
    const cloudScale = Math.max(0.22, 1 - 0.72 * fade);
    cloud.visible = fade < 0.94;
    cloud.position.set(0.22 * fade + Math.sin(time * 1.1) * 0.06 * (1 - fade), 0.18 * fade + cw * 0.12, -0.45 * fade);
    cloud.rotation.set(-0.06, 0, -0.06 * fade + Math.sin(time * 1.7) * 0.03 + cw * 0.12, 'YXZ');
    cloud.scale.set(1.92 * cloudScale, 1.58 * cloudScale, 0.025);
    flashGlow.material.opacity = clamp01(lightningPulse);

    // V-Fold 巨叶：初态高翘后仰露雷云 → 终态向前大幅弯拱罩成坚实翡翠大伞
    leafPivot.position.set(0, 1.58 - 0.46 * p + 0.04 * arc(p), -0.16 + 0.36 * p);
    leafPivot.rotation.set(-0.66 + 0.96 * p, 0, 0.14 * (1 - p) + Math.sin(time * 1.5) * 0.02, 'YXZ');
    bigLeaf.scale.set(3.16 * (0.84 + 0.24 * p), 2.18 * (0.84 + 0.2 * p), 0.032);
    leafHandle.anchor.position.set(0, 1.54 - 0.22 * p, 0.14 + 0.12 * p);

    shelterGlow.material.opacity = clamp01(0.78 * smoothstep(0.25, 1, p));

    // 外缘雨滴随庇护散向叶缘外侧
    rainDrops.forEach((drop, i) => {
      const side = i < 2 ? -1 : 1;
      const cycle = (time * 0.85 + i * 0.21) % 1;
      drop.position.set(side * (0.52 * p) - 0.22 * cycle, -0.9 * cycle + 0.2 * p, 0.12 * p);
      drop.rotation.z = side * (0.28 * p) + 0.18;
      const sz = 0.12 * (1 - 0.3 * cycle);
      drop.scale.set(sz, sz * 1.4, 0.012);
      drop.visible = cycle > 0.05 && cycle < 0.93;
    });

    // 小刺猬与小蜗牛：初态雷声惊颤 → 庇护后靠拢微笑平稳呼吸
    const shiver = (1 - p) * 0.045 * Math.sin(time * 18);
    const hw = wave('char-hedgehog-p1');
    hedgehog.position.set(0.24 * p + shiver, hw * 0.26 + 0.02 * Math.sin(time * 2.2) * p, -0.04 * p);
    hedgehog.rotation.set(-0.09 - hw * 0.12, 0.06 * p, shiver * 1.5 + hw * 0.16, 'YXZ');

    const sw = wave('char-snail-p1');
    snail.position.set(-0.23 * p - shiver * 0.8, sw * 0.22, -0.04 * p);
    snail.rotation.set(-0.09, -0.06 * p, -shiver * 1.2 - sw * 0.14, 'YXZ');

    pot.rotation.z = Math.sin(time * 1.6) * 0.02;
    can.rotation.z = -Math.sin(time * 1.4) * 0.018;
  });
}

// ============================================================================
// Page 2 (prickly-ball): Flap 底部双面翻转折卡（站立紧张↔圆刺球）+ 蜗牛陪伴
// ============================================================================
function buildSpread2PricklyBall(set: Diorama<string>) {
  buildPorchStageBackdrop(set, 'overcast');
  const flap = set.mech('flap');
  const potSpot = set.spread!.hotspots[1]!;

  set.card('thundercloud', {
    x: 1.58,
    z: -1.16,
    y: 1.46,
    w: 1.38,
    h: 1.16,
    shadow: false,
  });
  const topLeaf = set.card('big-leaf', {
    x: -0.1,
    z: -0.58,
    y: 1.45,
    w: 3.15,
    h: 1.72,
    lean: -0.22,
  });

  const pot = set.card('hydrangea-pot', {
    x: -1.82,
    z: -0.35,
    w: 1.18,
    h: 1.24,
    yaw: 0.1,
    contact: 1.1,
  });
  set.bind(pot, potSpot.id, potSpot.label, [0, 0.72, 0]);

  const can = set.card('watering-can', {
    x: 1.98,
    z: -0.45,
    w: 1.06,
    h: 1.02,
    yaw: -0.1,
    contact: 0.98,
  });

  // 贴合书页曲面的暖苔藓庇护垫（y 基于 pageY(-0.65) 绝不穿地）
  const mossPad = set.card(cozyMossPad(), {
    x: -0.65,
    z: 0.44,
    y: pageY(-0.65) + 0.022,
    w: 1.85,
    h: 0.82,
    lean: -Math.PI / 2,
    rim: 1,
    shadow: false,
  });

  // 核心 Flap 双面翻转折卡容器（始终 visible，正面 hedgehog-scared ↔ 背面 hedgehog-ball）
  const flipBase = set.hinge(-0.65, 0.48, 0.08, pageY(-0.65) + 0.028);
  const flipCard = pivot(flipBase, 0, 0, 0);
  const scaredFace = set.card('hedgehog-scared', {
    parent: flipCard,
    x: 0,
    y: 0,
    z: 0.02,
    w: 1.48,
    h: 1.66,
    lean: 0,
    duplex: true,
    contact: 0,
  });
  const ballFace = set.card('hedgehog-ball', {
    parent: flipCard,
    x: 0,
    y: 0.04,
    z: 0.02,
    w: 1.56,
    h: 1.52,
    lean: 0,
    duplex: true,
    contact: 0,
  });
  set.bind(flipBase, 'char-hedgehog-p2', 'Little Hedgehog', [0, 0.5, 0.08], flap.id);

  // 折纸翻页圆扣拉耳（略上移右移与下方刺球留足清爽呼吸感）
  const tabBase = set.hinge(0.32, 0.25, 0.09, 1.38);
  const tabBadge = set.card(flipTabBadge(), {
    parent: tabBase,
    x: 0,
    y: 0,
    z: 0,
    w: 0.58,
    h: 0.58,
    lean: 0,
    duplex: true,
    rim: 2,
  });
  set.bind(tabBase, flap.id, flap.label, [0, 0.28, 0.06]);

  const cozyGlow = set.tintedGlow(flipBase, 0, 0.68, 0.2, 2.4, [
    [0, '#ffe8a8d8'],
    [0.5, '#f2b86d55'],
    [1, '#f2b86d00'],
  ]);
  const comfortStars = Array.from({ length: 4 }, (_, i) =>
    set.card(sparkle('#ffdb78'), {
      x: -0.65 + (i - 1.5) * 0.42,
      z: 0.52,
      y: 1.32 + (i % 2) * 0.2,
      w: 0.14,
      h: 0.14,
      rim: 1,
      shadow: false,
    }),
  );

  const snail = set.card('snail-shy', {
    x: 1.38,
    z: 0.52,
    w: 1.15,
    h: 1.0,
    contact: 1.08,
  });
  set.bind(snail, 'char-snail-p2', 'Little Snail', [0, 0.5, 0]);

  const onCurlSfx = createEdgeSound(set, 'p2-curl', 0.45);

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(flap.id));
    onCurlSfx(p, open);

    set.dusk = 0.45 - 0.3 * p;

    const flip = smoothstep(0.05, 0.95, p);
    const curled = flip >= 0.5;
    scaredFace.visible = !curled;
    ballFace.visible = curled;
    const hw = wave('char-hedgehog-p2');
    const rock = curled ? Math.sin(time * 2.4) * 0.075 : Math.sin(time * 12) * 0.025 * (1 - p);

    flipCard.position.set(0, arc(flip) * 0.32 + hw * 0.22, 0);
    flipCard.rotation.set(
      -0.08 - 0.35 * arc(flip),
      curled ? (flip - 1) * Math.PI : flip * Math.PI,
      rock + hw * 0.14,
      'YXZ',
    );

    tabBadge.rotation.set(0, p * Math.PI * 0.85, -p * 0.55 + Math.sin(time * 2.2) * 0.05, 'YXZ');
    tabBadge.position.set(0, 0.08 * arc(p), 0);

    const padScale = 0.65 + 0.55 * p;
    mossPad.scale.set(1.85 * padScale, 0.82 * padScale, 0.02);
    cozyGlow.material.opacity = clamp01(0.76 * smoothstep(0.45, 1, p));

    const sw = wave('char-snail-p2');
    snail.position.set(-0.5 * p, sw * 0.22 + 0.06 * arc(p), -0.02 * p);
    snail.rotation.set(-0.09, -0.1 * p, -0.06 * p + Math.sin(time * 1.9) * 0.025 - sw * 0.12, 'YXZ');

    topLeaf.position.set(0, -0.22 * p, 0.12 * p);
    topLeaf.rotation.set(-0.22 + 0.18 * p, 0, Math.sin(time * 1.4) * 0.02, 'YXZ');

    comfortStars.forEach((st, i) => {
      const show = smoothstep(0.52, 1, p);
      const sz = 0.15 * show * (0.78 + 0.22 * Math.sin(time * 3.2 + i * 1.3));
      st.visible = sz > 0.015;
      st.position.set(Math.sin(time * 1.4 + i) * 0.08, 0.25 * show + Math.cos(time * 2 + i) * 0.06, 0);
      st.scale.set(sz, sz, 0.012);
      st.rotation.z = Math.sin(time * 1.8 + i) * 0.3;
    });

    const pw = wave(potSpot.id);
    pot.rotation.z = Math.sin(time * 1.5) * 0.02 + pw * 0.16;
    can.rotation.z = -Math.sin(time * 1.3) * 0.016;
  });
}

// ============================================================================
// Page 3 (snail-whisper): Pull-Tab 明黄蜗牛壳左拉滑轨 + 害羞露眼变笑脸 + 安慰气泡
// ============================================================================
function buildSpread3SnailWhisper(set: Diorama<string>) {
  buildPorchStageBackdrop(set, 'overcast');
  const pullTab = set.mech('pull-tab');
  const flowerSpot = set.spread!.hotspots[1]!;

  const topLeaf = set.card('big-leaf', {
    x: -0.22,
    z: -0.52,
    y: 1.44,
    w: 3.05,
    h: 1.66,
    lean: -0.16,
  });
  const flowers = set.card('coneflowers', {
    x: -1.82,
    z: -0.58,
    w: 1.08,
    h: 1.2,
    yaw: 0.1,
    contact: 0.96,
  });
  set.bind(flowers, flowerSpot.id, flowerSpot.label, [0, 0.68, 0]);

  set.card('hydrangea-pot', {
    x: 1.92,
    z: -0.55,
    w: 1.08,
    h: 1.14,
    yaw: -0.1,
    contact: 0.98,
  });

  const hedgehog = set.card('hedgehog-ball', {
    x: -1.28,
    z: 0.4,
    w: 1.38,
    h: 1.34,
    contact: 1.32,
  });
  set.bind(hedgehog, 'char-hedgehog-p3', 'Little Hedgehog', [0, 0.55, 0]);

  const bondGlow = set.tintedGlow(hedgehog, 0.35, 0.52, 0.22, 2.5, [
    [0, '#ffe89ed8'],
    [0.5, '#f5b21a50'],
    [1, '#f5b21a00'],
  ]);

  const railFrame = set.hinge(1.05, 0.96, 0.12, 0.24);
  const railOrient = pivot(railFrame, 0, 0, 0);
  railOrient.rotation.x = -0.96;
  set.card(snailTrackRail(), {
    parent: railOrient,
    x: 0,
    y: -0.18,
    z: 0,
    w: 1.95,
    h: 0.42,
    lean: 0,
    rim: 2,
  });
  const tabStud = pivot(railOrient, 0.57, 0, 0.06);
  set.card(snailPullStud(), {
    parent: tabStud,
    x: 0,
    y: -0.22,
    z: 0,
    w: 0.56,
    h: 0.48,
    lean: 0,
    rim: 2,
    thickness: 0.045,
  });
  set.bind(tabStud, pullTab.id, pullTab.label, [0, 0.04, 0.05]);
  railOrient.userData.handle = pullTab.id;

  const snailCarriage = set.hinge(1.35, 0.42, 0.09, pageY(1.35) + 0.015);
  const snailHolder = pivot(snailCarriage, 0, 0, 0);
  const shyCard = set.card('snail-shy', {
    parent: snailHolder,
    x: 0,
    y: 0,
    z: 0,
    w: 1.24,
    h: 1.08,
    lean: 0,
    contact: 0,
  });
  const happyCard = set.card('snail-happy', {
    parent: snailHolder,
    x: 0,
    y: 0,
    z: 0.02,
    w: 1.08,
    h: 1.38,
    lean: 0,
    contact: 0,
  });
  set.bind(snailHolder, 'char-snail-p3', 'Little Snail', [0, 1.06, 0.06], pullTab.id);

  const bubbleSmall = set.card(whisperBubble(false), {
    x: -0.15,
    z: 0.35,
    y: 0.92,
    w: 0.28,
    h: 0.28,
    rim: 1,
    shadow: false,
  });
  const bubbleMid = set.card(whisperBubble(false), {
    x: -0.45,
    z: 0.32,
    y: 1.24,
    w: 0.42,
    h: 0.42,
    rim: 1,
    shadow: false,
  });
  const bubbleBig = set.card(whisperBubble(true), {
    x: -0.78,
    z: 0.3,
    y: 1.56,
    w: 0.66,
    h: 0.66,
    rim: 1,
    shadow: false,
  });

  const onShellSfx = createEdgeSound(set, 'p3-shell', 0.45);

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(pullTab.id));
    onShellSfx(p, open);

    set.dusk = 0.4 - 0.32 * p;

    tabStud.position.set(0.57 - p * 1.14, 0, 0.06 + 0.04 * wave(pullTab.id));

    const sw = wave('char-snail-p3');
    const peeked = p >= 0.48;
    shyCard.visible = !peeked;
    happyCard.visible = peeked;
    snailHolder.position.set(-1.12 * p, 0.08 * arc(p) + sw * 0.2, 0.04 * p);
    snailHolder.rotation.set(
      -0.08,
      -0.12 * (1 - p),
      0.04 * Math.sin(time * 2.1) * p - sw * 0.12,
      'YXZ',
    );

    const hw = wave('char-hedgehog-p3');
    hedgehog.position.set(0.14 * p, hw * 0.22 + 0.03 * Math.sin(time * 2.5) * p, 0);
    hedgehog.rotation.set(-0.09, 0.05 * p, Math.sin(time * 2.3) * (0.02 + 0.06 * p) + hw * 0.14, 'YXZ');
    bondGlow.material.opacity = clamp01(0.72 * smoothstep(0.35, 1, p));

    const b1 = smoothstep(0.18, 0.62, p);
    const b2 = smoothstep(0.35, 0.8, p);
    const b3 = smoothstep(0.5, 0.98, p);
    const animateBubble = (mesh: typeof bubbleSmall, u: number, baseW: number, phase: number) => {
      mesh.visible = u > 0.02;
      const sc = baseW * (0.3 + 0.7 * u);
      mesh.scale.set(sc, sc, 0.016);
      mesh.position.set(Math.sin(time * 1.8 + phase) * 0.05, 0.26 * u + Math.cos(time * 2.1 + phase) * 0.04, 0);
      mesh.rotation.z = Math.sin(time * 1.5 + phase) * 0.08;
    };
    animateBubble(bubbleSmall, b1, 0.28, 0);
    animateBubble(bubbleMid, b2, 0.42, 1.4);
    animateBubble(bubbleBig, b3, 0.66, 2.7);

    topLeaf.rotation.z = Math.sin(time * 1.4) * 0.02 - 0.05 * p;
    const fw = wave(flowerSpot.id);
    flowers.rotation.z = Math.sin(time * 1.7) * 0.025 + fw * 0.16;
  });
}

// ============================================================================
// Page 4 (drip-drop): Pull-Tab 斜倾巨叶叶脉大水珠下滑坠落 + 精准贴地三圈银涟漪
// ============================================================================
function buildSpread4DripDrop(set: Diorama<string>) {
  buildPorchStageBackdrop(set, 'listening');
  const pullTab = set.mech('pull-tab');
  const canSpot = set.spread!.hotspots[1]!;

  // 右后方复古铁水壶略右移，与绿色叶脉滑槽留出清爽空隙
  const can = set.card('watering-can', {
    x: 2.04,
    z: -0.46,
    w: 1.08,
    h: 1.04,
    yaw: -0.12,
    contact: 0.98,
  });
  set.bind(can, canSpot.id, canSpot.label, [-0.08, 0.6, 0]);

  set.card('coneflowers', {
    x: -2.02,
    z: -0.45,
    w: 0.96,
    h: 1.08,
    yaw: 0.12,
    contact: 0.88,
  });

  // 左侧两小只安静侧耳细听雨歌（距水洼留足空隙，零触碰）
  const hedgehog = set.card('hedgehog-ball', {
    x: -1.58,
    z: 0.24,
    w: 1.24,
    h: 1.2,
    contact: 1.18,
  });
  set.bind(hedgehog, 'char-hedgehog-p4', 'Little Hedgehog', [0, 0.56, 0]);

  const snail = set.card('snail-happy', {
    x: -0.78,
    z: 0.85,
    w: 0.84,
    h: 1.08,
    yaw: 0.16,
    contact: 0.84,
  });
  set.bind(snail, 'char-snail-p4', 'Little Snail', [0, 0.44, 0]);

  // 微距斜倾巨叶 + 翠绿叶脉滑槽
  const leafRig = set.hinge(0.76, -0.05, 0.07, 1.06);
  const slopeLeaf = set.card('big-leaf', {
    parent: leafRig,
    x: 0.1,
    y: 0.08,
    z: -0.1,
    w: 2.58,
    h: 1.88,
    lean: -0.08,
    tilt: 0.34,
  });
  set.card(leafVeinTrack(), {
    parent: leafRig,
    x: 0.04,
    y: -0.22,
    z: 0.06,
    w: 0.32,
    h: 1.12,
    lean: 0,
    tilt: -0.26,
    rim: 1,
    shadow: false,
  });

  // 晶莹硕大大雨珠：从斜叶顶端 (1.02, 1.26, 0.28) 滑落直入正中水洼 (0.85, 0.22, 0.90)
  const dropCarrier = set.hinge(1.02, 0.28, 0.08, 1.26);
  const dropCard = set.card('raindrop-big', {
    parent: dropCarrier,
    x: 0,
    y: 0,
    z: 0,
    w: 0.54,
    h: 0.8,
    lean: 0,
    contact: 0,
  });
  const dropGlow = set.tintedGlow(dropCard, 0, 0.42, 0.25, 1.85, [
    [0, '#ffffffea'],
    [0.45, '#b6e6fa88'],
    [1, '#b6e6fa00'],
  ]);
  const dropHandle = set.bind(dropCarrier, pullTab.id, pullTab.label, [0, 0.4, 0.08]);
  slopeLeaf.userData.handle = pullTab.id;

  // 精准贴合书页曲面水洼圆心 (x=0.85, z=0.90) 的三圈银蓝水纹涟漪（中心支点锁死圆心、绝不偏后截断）
  const puddleX = 0.85;
  const puddleZ = 0.9;
  const puddleY = pageY(puddleX);
  const puddleBase = set.hinge(puddleX, puddleZ, 0.08, puddleY + 0.024);
  const puddleFlat = pivot(puddleBase, 0, 0, 0);
  puddleFlat.rotation.x = -Math.PI / 2;
  const rippleSpecs = [
    { ring: '#f2fcff', core: '#9cd3ec', baseW: 0.96, baseH: 0.54, delay: 0.52 },
    { ring: '#cdebf9', core: '#7ab5d1', baseW: 1.42, baseH: 0.76, delay: 0.63 },
    { ring: '#9fd2e9', core: '#5d95b2', baseW: 1.84, baseH: 0.96, delay: 0.74 },
  ] as const;
  const ripples = rippleSpecs.map((spec, idx) =>
    set.card(puddleRippleRing(spec.ring, spec.core), {
      parent: puddleFlat,
      x: 0,
      y: -spec.baseH * 0.5,
      z: idx * 0.008,
      w: spec.baseW,
      h: spec.baseH,
      lean: 0,
      rim: 0,
      shadow: false,
    }),
  );

  // 水洼正中激起的 6 枚晶莹抛物线水花粒子
  const droplets = Array.from({ length: 6 }, () =>
    set.card(silverDroplet(), {
      x: puddleX,
      z: puddleZ,
      y: puddleY + 0.08,
      w: 0.14,
      h: 0.18,
      rim: 1,
      shadow: false,
    }),
  );

  const onRaindropSfx = createEdgeSound(set, 'p4-raindrop', 0.52);

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(pullTab.id));
    onRaindropSfx(p, open);

    set.dusk = 0.3 - 0.25 * p;

    // 阶段 1 (0..0.60) 沿叶脉滑向叶尖 → 阶段 2 (0.60..1.0) 笔直坠入水洼正圆心 (0.85, 0.90)
    const slide = smoothstep(0, 0.6, p);
    const fall = smoothstep(0.56, 1, p);
    const dx = -0.14 * slide - 0.03 * fall;
    const dy = -0.34 * slide - 0.76 * fall * fall;
    const dz = 0.3 * slide + 0.32 * fall;
    dropCard.position.set(dx, dy, dz);
    const stretch = 1 + 0.24 * arc(fall);
    const squash = 1 - 0.24 * smoothstep(0.86, 1, p);
    dropCard.scale.set(0.54 / Math.sqrt(stretch), 0.8 * stretch * squash, 0.028);
    dropCard.rotation.set(0, 0, -0.18 * (1 - fall) + Math.sin(time * 2.5) * 0.03, 'YXZ');
    dropHandle.anchor.position.set(dx, 0.4 + dy, 0.08 + dz);
    dropGlow.material.opacity = 0.38 + 0.48 * p + 0.12 * Math.sin(time * 3.4);

    slopeLeaf.rotation.z = 0.34 - 0.16 * arc(slide) + 0.1 * fall + Math.sin(time * 1.5) * 0.02;

    ripples.forEach((ring, i) => {
      const cfg = rippleSpecs[i]!;
      const u = smoothstep(cfg.delay, 1, p);
      ring.visible = u > 0.02;
      const pulse = 1 + 0.05 * Math.sin(time * 3.2 - i * 1.1);
      const grow = (0.3 + 0.7 * u) * pulse;
      const h = cfg.baseH * grow;
      ring.scale.set(cfg.baseW * grow, h, 0.012);
      ring.position.set(0, -h * 0.5, i * 0.008);
    });

    droplets.forEach((sp, i) => {
      const u = smoothstep(0.62, 1, p);
      const side = i % 2 === 0 ? 1 : -1;
      const spread = 0.22 + Math.floor(i / 2) * 0.22;
      const lift = 0.46 + (i % 3) * 0.18;
      sp.visible = u > 0.03;
      const bob = Math.sin(time * 3.8 + i * 1.1) * 0.05 * u;
      sp.position.set(side * spread * u, lift * arc(u * 0.82) + 0.14 * u + bob, 0.06 * (i % 2));
      sp.rotation.z = -side * (0.35 + 0.4 * u);
      const sc = 0.14 * (0.4 + 0.6 * u);
      sp.scale.set(sc, sc * 1.32, 0.012);
    });

    const hw = wave('char-hedgehog-p4');
    const listenPulse = smoothstep(0.6, 1, p);
    hedgehog.position.set(0.1 * listenPulse, hw * 0.24 + 0.04 * Math.sin(time * 2.8) * listenPulse, 0);
    hedgehog.rotation.set(
      -0.09,
      0.08 * listenPulse,
      Math.sin(time * 2.4) * (0.02 + 0.05 * listenPulse) + hw * 0.14,
      'YXZ',
    );

    const sw = wave('char-snail-p4');
    snail.position.set(0.08 * listenPulse, sw * 0.2 + 0.05 * arc(listenPulse), 0);
    snail.rotation.set(
      -0.09,
      0.16,
      Math.sin(time * 2.6 + 1) * (0.02 + 0.05 * listenPulse) - sw * 0.12,
      'YXZ',
    );

    const cw = wave(canSpot.id);
    can.rotation.z = -0.02 * Math.sin(time * 1.5) - cw * 0.16;
    can.position.y = cw * 0.14;
  });
}

// ============================================================================
// Page 5 (slow-peek): Wheel 4 格慢展叶瓣刺球轮盘 + 云隙淡金微光 + 勇敢探出黑鼻
// ============================================================================
function buildSpread5SlowPeek(set: Diorama<string>) {
  buildPorchStageBackdrop(set, 'sunbreak');
  const wheel = set.mech('wheel');
  const potSpot = set.spread!.hotspots[1]!;

  // 左上方阴云（初态醒目可见，转轮放晴后向上缩小彻底消散）
  const partingCloud = set.card('thundercloud', {
    x: -1.12,
    z: -1.16,
    y: 1.48,
    w: 1.52,
    h: 1.28,
    shadow: false,
  });
  const pot = set.card('hydrangea-pot', {
    x: -1.82,
    z: -0.62,
    w: 1.12,
    h: 1.18,
    yaw: 0.1,
    contact: 1.02,
  });
  set.bind(pot, potSpot.id, potSpot.label, [0, 0.72, 0]);

  // 右后方核心 4 格云晴雨纸艺轮盘（略左移并精调半径 1.66，与右木廊柱留出清朗间距）
  const wheelAnchor = set.hinge(1.18, -0.48, 0.07, 1.32);
  const wheelHub = pivot(wheelAnchor, 0, 0, 0);
  set.card(sunbreakWheelFace(), {
    parent: wheelHub,
    x: 0,
    y: -0.83,
    z: 0,
    w: 1.66,
    h: 1.66,
    lean: 0,
    rim: 2,
  });
  set.bind(wheelAnchor, wheel.id, wheel.label, [0, 0.12, 0.08]);
  wheelHub.userData.handle = wheel.id;

  // 云隙透出的暖阳柔晕（下移并收束半径在波浪天幕内，绝不溢出书外白底）与 3 道透明羽化丁达尔光束
  const sunGlow = set.tintedGlow(wheelAnchor, -0.45, -0.34, 0.16, 1.85, [
    [0, '#fff7ccdf'],
    [0.5, '#f8d97c60'],
    [1, '#f8d97c00'],
  ]);
  const rays = [-0.52, 0.02, 0.56].map((rx, i) =>
    createSoftSunRay(set, rx, 1.06, -0.82 + i * 0.03, 0.62, 1.48, 0.24 - i * 0.05),
  );

  // 上方大绿叶与叶尖右侧悬垂的晶莹水珠（抬高右移与下方刺猬错开，形成仰望视线！）
  const leaf = set.card('big-leaf', {
    x: -0.25,
    z: -0.4,
    y: 1.52,
    w: 2.38,
    h: 1.42,
    lean: -0.15,
  });
  const tipDrop = set.card('raindrop-big', {
    x: 0.48,
    z: 0.12,
    y: 1.66,
    w: 0.3,
    h: 0.44,
    shadow: false,
  });

  // 中央翡翠绿叶瓣帷幕慢展机关：叶瓣舒展淡收至后方，小刺猬由刺球勇敢探出奶油脸和尖黑鼻！
  const hedgeRoot = set.hinge(-0.18, 0.52, 0.09, pageY(-0.18) + 0.02);
  const ballCard = set.card('hedgehog-ball', {
    parent: hedgeRoot,
    x: 0,
    y: 0,
    z: 0,
    w: 1.4,
    h: 1.34,
    lean: -0.06,
    contact: 0,
  });
  const peekCard = set.card('hedgehog-peek', {
    parent: hedgeRoot,
    x: 0,
    y: 0,
    z: 0.02,
    w: 1.44,
    h: 1.6,
    lean: -0.06,
    contact: 0,
  });
  const leftPetal = pivot(hedgeRoot, -0.34, 0.26, 0.08);
  const leftLeafCard = set.card(shelterLeafPetal(-1), {
    parent: leftPetal,
    x: -0.04,
    y: -0.16,
    z: 0,
    w: 0.72,
    h: 0.94,
    lean: 0,
    duplex: true,
    rim: 1,
  });
  const rightPetal = pivot(hedgeRoot, 0.34, 0.26, 0.08);
  const rightLeafCard = set.card(shelterLeafPetal(1), {
    parent: rightPetal,
    x: 0.04,
    y: -0.16,
    z: 0,
    w: 0.72,
    h: 0.94,
    lean: 0,
    duplex: true,
    rim: 1,
  });
  set.bind(hedgeRoot, 'char-hedgehog-p5', 'Little Hedgehog', [0, 0.54, 0.1], wheel.id);

  // 左侧开心鼓励的小蜗牛
  const snail = set.card('snail-happy', {
    x: -1.48,
    z: 0.68,
    w: 0.94,
    h: 1.2,
    yaw: 0.14,
    contact: 0.94,
  });
  set.bind(snail, 'char-snail-p5', 'Little Snail', [0, 0.46, 0]);

  const onPeekSfx = createEdgeSound(set, 'p5-peek', 0.12, 0.04);

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(wheel.id));
    onPeekSfx(p, open);

    set.dusk = 0.65 * (1 - p);
    wheelHub.rotation.z = -Math.PI * p;
    sunGlow.material.opacity = clamp01(0.76 * smoothstep(0.15, 0.95, p));

    // 转晴后乌云向上缩小并退隐（绝不在晴天露头）
    const cloudFade = smoothstep(0.08, 0.76, p);
    const cloudScale = Math.max(0.2, 1 - 0.8 * cloudFade);
    partingCloud.visible = cloudFade < 0.96;
    partingCloud.position.set(-0.45 * cloudFade, 0.65 * cloudFade, -0.32 * cloudFade);
    partingCloud.scale.set(1.52 * cloudScale, 1.28 * cloudScale, 0.025);

    rays.forEach(({ mesh, mat }, i) => {
      const u = smoothstep(0.18 + i * 0.08, 0.95, p);
      mesh.visible = u > 0.02;
      mat.opacity = 0.42 * u * (0.88 + 0.12 * Math.sin(time * 2.2 + i));
      mesh.position.set(0.05 * Math.sin(time * 1.4 + i), 0.06 * u, 0);
    });

    // 翡翠叶瓣帷幕向两侧柔顺展开后向刺猬后方收拢，绝不穿到蜗牛壳后或立在地板上
    const openPetal = smoothstep(0.06, 0.88, p);
    const tuck = smoothstep(0.55, 1, p);
    const petalScale = Math.max(0.18, 1 - 0.72 * tuck);
    leftPetal.visible = tuck < 0.92;
    rightPetal.visible = tuck < 0.92;
    leftPetal.rotation.set(0, -0.52 * openPetal, 0.95 * openPetal, 'YXZ');
    leftPetal.position.set(-0.34 - 0.22 * openPetal * (1 - 0.5 * tuck), 0.26 - 0.04 * openPetal, 0.08 - 0.22 * openPetal);
    leftLeafCard.scale.set(0.72 * petalScale, 0.94 * petalScale, 0.02);

    rightPetal.rotation.set(0, 0.52 * openPetal, -0.95 * openPetal, 'YXZ');
    rightPetal.position.set(0.34 + 0.22 * openPetal * (1 - 0.5 * tuck), 0.26 - 0.04 * openPetal, 0.08 - 0.22 * openPetal);
    rightLeafCard.scale.set(0.72 * petalScale, 0.94 * petalScale, 0.02);

    const peeked = openPetal >= 0.42;
    ballCard.visible = !peeked;
    peekCard.visible = peeked;
    const hw = wave('char-hedgehog-p5');
    const lift = smoothstep(0.42, 1, p);
    peekCard.position.set(0, 0.12 * lift + hw * 0.24, 0.04 * lift);
    peekCard.rotation.set(
      -0.06 - 0.06 * lift,
      Math.sin(time * 1.5) * 0.03,
      Math.sin(time * 2.1) * 0.025 + hw * 0.14,
      'YXZ',
    );
    ballCard.position.set(0, hw * 0.16, 0);

    tipDrop.position.set(0, Math.sin(time * 2.8) * 0.04, 0);
    leaf.rotation.z = Math.sin(time * 1.3) * 0.02 + 0.04 * p;

    const sw = wave('char-snail-p5');
    snail.position.set(0.18 * p, sw * 0.22 + 0.08 * arc(p), 0);
    snail.rotation.set(-0.09, 0.14, Math.sin(time * 2.4) * (0.02 + 0.05 * p) - sw * 0.12, 'YXZ');

    const pw = wave(potSpot.id);
    pot.rotation.z = Math.sin(time * 1.5) * 0.02 + pw * 0.16;
  });
}

// ============================================================================
// Page 6 (nose-plop): Parallel-Box 叶尖雨滴精准落鼻尖 + 咯咯大笑 + 雨后柔虹升起
// ============================================================================
function buildSpread6NosePlop(set: Diorama<string>) {
  buildPorchStageBackdrop(set, 'sunbreak');
  const pbox = set.mech('parallel-box');
  const flowerSpot = set.spread!.hotspots[1]!;

  // 终章雨后柔彩水粉七彩虹桥（伴随连杆从树篱后缓缓升起展开）
  const rainbow = set.card(softRainbowArch(), {
    x: 0,
    z: -1.24,
    y: 0.26,
    w: 4.86,
    h: 2.18,
    rim: 0,
    shadow: false,
  });

  const pot = set.card('hydrangea-pot', {
    x: -1.94,
    z: -0.44,
    w: 1.12,
    h: 1.18,
    yaw: 0.1,
    contact: 1.02,
  });
  const flowers = set.card('coneflowers', {
    x: 1.82,
    z: -0.48,
    w: 1.12,
    h: 1.24,
    yaw: -0.1,
    contact: 1.0,
  });
  set.bind(flowers, flowerSpot.id, flowerSpot.label, [0, 0.72, 0]);

  // 顶部拱形大绿叶
  const topLeaf = set.card('big-leaf', {
    x: 0.04,
    z: -0.28,
    y: 1.56,
    w: 2.86,
    h: 1.66,
    lean: -0.16,
  });

  // Parallel-Box 核心机关：叶尖导水丝衔接大绿叶与水滴，触发后叶尖雨滴精准“嗒！”落至小刺猬右上黑鼻尖！
  const rigBase = set.hinge(0.14, 0.36, 0.08, 1.62);
  const dropThread = set.card(leafDropThread(), {
    parent: rigBase,
    x: 0,
    y: 0.42,
    z: -0.06,
    w: 0.08,
    h: 0.36,
    lean: 0,
    rim: 0,
    shadow: false,
  });
  const dropStage = pivot(rigBase, 0, 0, 0.04);
  const noseDrop = set.card('raindrop-big', {
    parent: dropStage,
    x: 0,
    y: 0,
    z: 0,
    w: 0.38,
    h: 0.54,
    lean: 0,
    contact: 0,
  });
  const plopGlow = set.tintedGlow(dropStage, 0, 0.16, 0.18, 1.35, [
    [0, '#fffce0ee'],
    [0.45, '#fde28d77'],
    [1, '#fde28d00'],
  ]);
  const dropHandle = set.bind(rigBase, pbox.id, pbox.label, [0, 0.24, 0.12]);
  noseDrop.userData.handle = pbox.id;
  dropThread.userData.handle = pbox.id;

  // 双主角：左中好奇探头 → 咯咯大笑的小刺猬（右上翘起的小黑鼻尖位于世界 x≈0.06, y≈1.34, z≈0.60）
  const hedgeRoot = set.hinge(-0.78, 0.58, 0.09, pageY(-0.78) + 0.02);
  const peekCard = set.card('hedgehog-peek', {
    parent: hedgeRoot,
    x: 0,
    y: 0,
    z: 0,
    w: 1.44,
    h: 1.62,
    lean: -0.06,
    contact: 0,
  });
  const giggleCard = set.card('hedgehog-giggle', {
    parent: hedgeRoot,
    x: 0,
    y: 0,
    z: 0.02,
    w: 1.48,
    h: 1.66,
    lean: -0.06,
    contact: 0,
  });
  set.bind(hedgeRoot, 'char-hedgehog-p6', 'Little Hedgehog', [0, 0.46, 0.08], pbox.id);

  const snail = set.card('snail-happy', {
    x: 1.22,
    z: 0.58,
    w: 0.98,
    h: 1.26,
    yaw: -0.08,
    contact: 0.98,
  });
  set.bind(snail, 'char-snail-p6', 'Little Snail', [0, 0.48, 0]);

  // 鼻尖欢笑绽放的 5 枚星光水花粒子（环绕右上黑鼻尖，绝不遮挡笑脸）
  const joySparks = Array.from({ length: 5 }, (_, i) =>
    set.card(i % 2 === 0 ? sparkle('#ffd966') : silverDroplet(), {
      x: 0.06 + (i - 2) * 0.22,
      z: 0.64,
      y: 1.54,
      w: 0.12,
      h: 0.14,
      rim: 1,
      shadow: false,
    }),
  );

  const onPlopSfx = createEdgeSound(set, 'p6-plop', 0.48);

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(pbox.id));
    onPlopSfx(p, open);

    set.dusk = 0.2 * (1 - p);

    // 平行连杆驱动：大绿叶微俯弹出雨滴，导水丝滴落后干净收隐，水滴精准点在小刺猬右上黑鼻尖 (x≈0.06, y≈1.34, z≈0.60)！
    dropThread.visible = p < 0.42;
    dropThread.scale.set(0.08, 0.36 * (1 + 0.35 * p), 0.012);
    const dropX = -0.08 * p;
    const dropY = -0.28 * p + 0.1 * arc(smoothstep(0.68, 1, p));
    const dropZ = 0.04 + 0.2 * p;
    dropStage.position.set(dropX, dropY, dropZ);
    // 落地收缩为小巧晶亮的一颗鼻尖水珠，稳稳停在右上黑鼻尖上且完全不挡笑脸！
    const shrink = 1 - 0.42 * smoothstep(0.42, 1, p);
    const wobble = smoothstep(0.7, 1, p) * Math.sin(time * 5.2) * 0.05;
    noseDrop.rotation.z = wobble;
    noseDrop.scale.set(0.38 * shrink, 0.54 * shrink * (1 - 0.08 * smoothstep(0.75, 1, p)), 0.025);
    dropHandle.anchor.position.set(dropX * 0.5, 0.24 - 0.2 * p, 0.12 + 0.12 * p);
    plopGlow.material.opacity = clamp01(0.24 + 0.56 * smoothstep(0.45, 1, p));

    // 小刺猬过半瞬间从仰望探头切换为捧腹咯咯大笑
    const giggling = p >= 0.52;
    peekCard.visible = !giggling;
    giggleCard.visible = giggling;
    const hw = wave('char-hedgehog-p6');
    const laughBounce = giggling ? Math.abs(Math.sin(time * 5.4)) * 0.08 : 0;
    const activeHedge = giggling ? giggleCard : peekCard;
    activeHedge.position.set(0.22 * p, laughBounce + hw * 0.24, 0.04 * p);
    activeHedge.rotation.set(
      -0.06 - laughBounce * 0.28,
      Math.sin(time * 2.2) * 0.035,
      (giggling ? Math.sin(time * 5.4) * 0.07 : Math.sin(time * 1.8) * 0.02) + hw * 0.16,
      'YXZ',
    );

    const sw = wave('char-snail-p6');
    const snailBounce = giggling ? Math.abs(Math.sin(time * 4.8 + 0.8)) * 0.08 : 0;
    snail.position.set(-0.2 * p, snailBounce + sw * 0.22, 0);
    snail.rotation.set(-0.08, -0.08, (giggling ? -Math.sin(time * 4.8) * 0.08 : 0) - sw * 0.14, 'YXZ');

    // 大幅雨后柔彩虹桥徐徐升起绽放全屏背景
    const rb = smoothstep(0.2, 1, p);
    rainbow.visible = rb > 0.015;
    rainbow.position.set(0, -0.82 * (1 - rb) + 0.18 * rb, 0);
    rainbow.scale.set(4.86 * (0.58 + 0.42 * rb), 2.18 * (0.28 + 0.72 * rb), 0.018);

    joySparks.forEach((sp, i) => {
      const u = smoothstep(0.54, 1, p);
      sp.visible = u > 0.02;
      const phi = (i - 2) * 0.62;
      const r = (0.34 + 0.1 * Math.sin(time * 4 + i)) * u;
      sp.position.set(Math.sin(phi) * r, 0.2 * u + Math.cos(phi) * r * 0.6, 0.06 * u);
      sp.rotation.z = Math.sin(time * 3.1 + i) * 0.4;
      const sc = 0.13 * u * (0.75 + 0.25 * Math.sin(time * 4.5 + i));
      sp.scale.set(sc, sc * 1.15, 0.012);
    });

    topLeaf.rotation.z = Math.sin(time * 1.4) * 0.025 + 0.05 * p;
    pot.rotation.z = Math.sin(time * 1.8) * (0.02 + 0.04 * p);
    const fw = wave(flowerSpot.id);
    flowers.rotation.z = -Math.sin(time * 2.1) * (0.02 + 0.05 * p) - fw * 0.16;
  });
}

const SPREAD_BUILDERS: readonly ((set: Diorama<string>) => void)[] = [
  buildSpread1ThunderLeaf,
  buildSpread2PricklyBall,
  buildSpread3SnailWhisper,
  buildSpread4DripDrop,
  buildSpread5SlowPeek,
  buildSpread6NosePlop,
];

/** 《Hedgehog Peeks Out》完整 3D 机关书插件模块（封面 + 6 页独立雨廊纸艺立体舞台） */
export const hedgehogPeeksOut: BookStageModule = {
  slug: SLUG,
  sheets: SHEETS,
  atlas: ATLAS,
  bindingTheme: {
    boardDark: '#2E5440',
    boardMid: '#4E7D63',
    boardLight: '#6B9980',
    ribbon: PALETTE.sunnyShell,
  },
  audio: defaultBookAudio(SLUG),
  planSpread(manifest: BookManifest, index: number) {
    const spread: SpreadSpec | undefined = manifest.spreads[index];
    const builder = index < 0 ? buildCover : (SPREAD_BUILDERS[index] ?? buildCover);
    return {
      floor: 'lawn',
      sheets: SHEET_LIST,
      customEnvironment: true,
      lighting: PAGE_LIGHTING[index] ?? PAGE_LIGHTING[-1],
      groundBorder: {
        paper: PALETTE.paperCream,
        line: '#6f8e748c',
      },
      paintGround: paintRainyPorchGround,
      spread,
      build(set) {
        builder(set as Diorama<string>);
      },
    };
  },
  getCharacterDialogue(characterId: string, spreadIndex: number) {
    // 严格复用 voice.json 的 dialogues[] 纯英文短句与本书专属 char-sfx 音效
    if (characterId.toLowerCase().includes('snail')) {
      return {
        line: 'Listen closely. The raindrops sound like music.',
        sfx: 'char-sfx',
      };
    }
    if (spreadIndex >= 3) {
      return {
        line: 'Hehe! A tickly drop landed on my nose!',
        sfx: 'char-sfx',
      };
    }
    return {
      line: 'Oh, that thunder is loud. Hold my paw!',
      sfx: 'char-sfx',
    };
  },
};
