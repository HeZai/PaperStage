import * as THREE from 'three/src/Three.Core.js';
import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import atlasJson from '../../../../public/paper/books/elephant-boots/atlas.json';
import voiceJson from '../../../../public/stage-books/elephant-boots/voice.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, pigment, type PaperContext } from '../art.ts';
import {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type BookStageModule,
} from '../bookTypes.ts';
import { pivot } from '../craft.ts';
import type { Diorama } from '../diorama.ts';
import { arc } from '../motion.ts';
import {
  coloredPencilHatch,
  grain,
  rainStreaks,
  randomSource,
  skyBackdrop,
  watercolorWash,
  waterRipples,
} from '../paint.ts';
import { pageY } from '../volume.ts';

/** 本书已过审图集中的全部 12 个原画风精灵键名 */
type ElephantSprite = keyof typeof atlasJson.sprites;
type ElephantDiorama = Diorama<ElephantSprite>;

const ELEPHANT_SHEETS = sheetsFromAtlasJson(atlasJson);
const ELEPHANT_ATLAS = atlasFromJson(atlasJson);

/** 原画风《Elephant's Rain Boots》核心色板（对齐 #12 原画风格档案） */
const PALETTE = {
  skyTop: '#85A1AC',
  skyMid: '#AED2E5',
  skyMist: '#DEECEB',
  stoneDark: '#647677',
  stoneMid: '#7D8E90',
  stoneLight: '#A8B7B9',
  elephantBlue: '#85A1C8',
  elephantSoft: '#A5B5CA',
  cheekPink: '#E68DAD',
  bootYellow: '#FBCD0B',
  bootDeep: '#EDBA18',
  redDoor: '#8D483A',
  warmLamp: '#E8AF45',
  frogDeep: '#768A56',
  frogBright: '#92B233',
  hydrangea: '#EFA2C5',
  pencilInk: '#463D34',
} as const;

/** 门内暖灯琥珀柔光晕色标（冷雨漫射光 vs 门内暖光对比） */
const WARM_DOOR_GLOW: readonly [number, string][] = [
  [0, '#fff2b8eb'],
  [0.28, '#e8af4599'],
  [0.64, '#d98f2936'],
  [1, '#e8af4500'],
];

/** 雨天水洼银蓝微光色标 */
const RAIN_MIST_GLOW: readonly [number, string][] = [
  [0, '#ffffffcc'],
  [0.36, '#cde8f778'],
  [0.72, '#85a1ac22'],
  [1, '#85a1ac00'],
];

/** P3 靴内神秘暖绿萤光（保留悬念不剧透整蛙） */
const MYSTERY_GREEN_GLOW: readonly [number, string][] = [
  [0, '#d9f28ae0'],
  [0.38, '#92b23388'],
  [0.75, '#768a5628'],
  [1, '#768a5600'],
];

/** 雨后柔虹淡光色标（用于 P6 终章共跳水坑） */
const AFTER_RAIN_GLOW: readonly [number, string][] = [
  [0, '#fff8cc9c'],
  [0.45, '#bfe6f552'],
  [0.78, '#efa2c528'],
  [1, '#deeceb00'],
];

/** 各页光照配置：冷调柔和春雨漫射 + 门廊微暖补光 */
const PAGE_LIGHTING = {
  cover: { ambient: '#e2edf3', key: '#fff6e4', ambientIntensity: 2.38, keyIntensity: 1.54 },
  rainy: { ambient: '#dce8ef', key: '#fff5e2', ambientIntensity: 2.34, keyIntensity: 1.5 },
  warmPorch: { ambient: '#e3ecf0', key: '#ffefd0', ambientIntensity: 2.36, keyIntensity: 1.56 },
  afterRain: { ambient: '#e8f3f8', key: '#fff7e0', ambientIntensity: 2.42, keyIntensity: 1.6 },
} as const;

// ---------------------------------------------------------------------------
// 通用原画笔触与程序化舞台构件
// ---------------------------------------------------------------------------

/** 绘制雨廊门阶冷压水彩地板（湿灰石阶 + 雨水青石院地 + 镜面水洼 + 彩铅排线） */
function paintRainyDoorstepGround(c: PaperContext, pageIndex: number) {
  const seed = 810 + (pageIndex + 2) * 37;
  // 1) 上半区域：屋檐遮蔽下的干湿过渡石阶底色
  watercolorWash(c, 0, 0, 1536, 460, ['#8F999A', '#7A8A8C', '#647677'], seed);
  // 2) 下半区域：雨湿青石院地与泛天光水膜
  watercolorWash(c, 0, 440, 1536, 584, ['#6F858D', '#89A6B4', '#A7C3D1'], seed + 13);

  // 3) 两级手绘门阶石块与彩铅勾缝
  const stepY1 = pageIndex === 5 ? 300 : 345;
  const stepY2 = pageIndex === 5 ? 410 : 480;
  c.save();
  const stepGrad1 = c.createLinearGradient(0, stepY1 - 95, 0, stepY1 + 26);
  stepGrad1.addColorStop(0, '#9DA8A9');
  stepGrad1.addColorStop(1, '#79888A');
  c.fillStyle = stepGrad1;
  c.fillRect(140, stepY1 - 95, 1256, 118);
  c.fillStyle = '#4F5E6096';
  c.fillRect(140, stepY1 + 18, 1256, 22);

  const stepGrad2 = c.createLinearGradient(0, stepY1 + 40, 0, stepY2);
  stepGrad2.addColorStop(0, '#8A989A');
  stepGrad2.addColorStop(1, '#68797C');
  c.fillStyle = stepGrad2;
  c.fillRect(90, stepY1 + 40, 1356, stepY2 - stepY1 - 40);
  c.fillStyle = '#465457a8';
  c.fillRect(90, stepY2 - 14, 1356, 24);

  c.strokeStyle = '#463D3448';
  c.lineWidth = 3.5;
  c.lineCap = 'round';
  for (const sx of [290, 520, 768, 1018, 1245]) {
    c.beginPath();
    c.moveTo(sx, stepY1 - 92);
    c.lineTo(sx - 6, stepY1 + 18);
    c.stroke();
  }
  for (const sx of [220, 460, 720, 960, 1190, 1340]) {
    c.beginPath();
    c.moveTo(sx, stepY1 + 42);
    c.lineTo(sx + 8, stepY2 - 12);
    c.stroke();
  }
  c.restore();

  // 4) 门内泄出的柔和暖灯倒影
  const warmX = pageIndex === 3 ? 1060 : pageIndex === -1 ? 610 : 540;
  c.save();
  const warmPool = c.createRadialGradient(warmX, 260, 18, warmX, 340, 390);
  warmPool.addColorStop(0, '#E8AF455a');
  warmPool.addColorStop(0.55, '#E8AF4522');
  warmPool.addColorStop(1, '#E8AF4500');
  c.fillStyle = warmPool;
  c.fillRect(0, 0, 1536, 760);
  c.restore();

  // 5) 前景镜面大水洼（每页按剧情微调大小与焦点）
  const puddleSpec: Record<number, { cx: number; cy: number; rx: number; ry: number }> = {
    [-1]: { cx: 830, cy: 760, rx: 430, ry: 155 },
    0: { cx: 815, cy: 760, rx: 465, ry: 168 },
    1: { cx: 790, cy: 795, rx: 380, ry: 130 },
    2: { cx: 740, cy: 790, rx: 410, ry: 138 },
    3: { cx: 760, cy: 785, rx: 390, ry: 132 },
    4: { cx: 768, cy: 775, rx: 455, ry: 158 },
    5: { cx: 768, cy: 740, rx: 585, ry: 205 },
  };
  const pud = puddleSpec[pageIndex] ?? puddleSpec[0]!;
  c.save();
  const puddleGrad = c.createRadialGradient(
    pud.cx - pud.rx * 0.14,
    pud.cy - pud.ry * 0.2,
    24,
    pud.cx,
    pud.cy,
    pud.rx,
  );
  puddleGrad.addColorStop(0, '#DEECEBf2');
  puddleGrad.addColorStop(0.52, '#AED2E5e0');
  puddleGrad.addColorStop(0.86, '#7FA2B4cc');
  puddleGrad.addColorStop(1, '#5F778400');
  c.fillStyle = puddleGrad;
  c.beginPath();
  c.ellipse(pud.cx, pud.cy, pud.rx, pud.ry, -0.03, 0, Math.PI * 2);
  c.fill();

  c.strokeStyle = '#536D7A66';
  c.lineWidth = 4;
  c.beginPath();
  c.ellipse(pud.cx, pud.cy, pud.rx * 0.94, pud.ry * 0.91, -0.03, 0, Math.PI * 2);
  c.stroke();

  const rand = randomSource(seed + 41);
  for (let i = 0; i < 6; i++) {
    const rx = pud.cx + (rand() - 0.5) * pud.rx * 1.15;
    const ry = pud.cy + (rand() - 0.5) * pud.ry * 0.95;
    const rr = 22 + rand() * 54;
    c.strokeStyle = i % 2 === 0 ? '#ffffffa6' : '#d5ecf785';
    c.lineWidth = 2.6;
    c.beginPath();
    c.ellipse(rx, ry, rr, rr * 0.34, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.restore();

  // 6) 水面波光与全页彩铅短排线质感
  waterRipples(
    c,
    pud.cx - pud.rx * 0.85,
    pud.cy - pud.ry * 0.8,
    pud.rx * 1.7,
    pud.ry * 1.55,
    '#ffffff',
    '#4A6978',
    95,
    seed + 71,
  );
  coloredPencilHatch(
    c,
    40,
    40,
    1456,
    920,
    ['#463D34', '#647677', '#AED2E5', '#ffffff'],
    420,
    seed + 97,
    -0.32,
  );
}

/** 构造阴雨蓝灰拱形纸艺天幕（支持按页微调雨雾明度与云隙） */
function rainySkyBackdrop(variant: 'rainy' | 'bright' | 'rainbow', seed: number) {
  const colors =
    variant === 'rainbow'
      ? (['#8DB0BF', '#B8DBEC', '#E7F4F6'] as const)
      : variant === 'bright'
        ? (['#88A7B4', '#B2D5E6', '#E1EFF2'] as const)
        : ([PALETTE.skyTop, PALETTE.skyMid, PALETTE.skyMist] as const);

  return skyBackdrop(colors, (c, w, h) => {
    const rand = randomSource(seed);
    for (let i = 0; i < 12; i++) {
      const cx = (i / 11) * w + (rand() - 0.5) * 90;
      const cy = 65 + rand() * 145;
      const rx = 95 + rand() * 110;
      const ry = 36 + rand() * 44;
      const cloudGrad = c.createRadialGradient(cx, cy, 8, cx, cy, rx);
      cloudGrad.addColorStop(0, i % 2 === 0 ? '#eef7fa88' : '#73909c66');
      cloudGrad.addColorStop(1, 'transparent');
      c.fillStyle = cloudGrad;
      c.beginPath();
      c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    }
    if (variant === 'rainbow') {
      c.save();
      const bands: readonly [string, number][] = [
        ['#efa2c54a', 395],
        ['#fbcd0b44', 378],
        ['#92b2333e', 361],
        ['#85a1c842', 344],
      ];
      for (const [col, radius] of bands) {
        c.strokeStyle = col;
        c.lineWidth = 17;
        c.beginPath();
        c.arc(560, 495, radius, Math.PI * 1.12, Math.PI * 1.88);
        c.stroke();
      }
      c.restore();
    }
    rainStreaks(c, w, h, '#f2faff', variant === 'rainbow' ? 85 : 155, seed + 17, -0.24);
    coloredPencilHatch(c, 0, 0, w, h, ['#5E7B88', '#DCEEF5', '#463D34'], 240, seed + 29, -0.26);
  });
}

/** 构造门廊木质屋檐横梁卡纸（红棕彩铅木纹，收窄贴合拱形天幕内缘） */
function porchEavePrint() {
  return paint(920, 112, (c) => {
    c.beginPath();
    c.roundRect(6, 6, 908, 96, 16);
    c.clip();
    const g = c.createLinearGradient(0, 0, 0, 108);
    g.addColorStop(0, '#7B3C30');
    g.addColorStop(0.55, PALETTE.redDoor);
    g.addColorStop(1, '#5D2C23');
    c.fillStyle = g;
    c.fillRect(0, 0, 920, 112);
    c.fillStyle = '#A65E4D';
    c.fillRect(0, 14, 920, 12);
    coloredPencilHatch(c, 0, 0, 920, 108, ['#463D34', '#C6826C'], 190, 412, 0.04);
    c.strokeStyle = '#463D3488';
    c.lineWidth = 5;
    c.strokeRect(8, 8, 904, 92);
    grain(c, 0.055);
  });
}

/** 创建严格收束在圆拱天幕内的半透明斜雨丝共享平面（绝不探出背板外缘） */
function addRainCurtain(
  set: ElephantDiorama,
  z: number,
  y: number,
  width: number,
  height: number,
  seed: number,
  opacityBase = 0.5,
) {
  const rainPrint = paint(512, 256, (c) => {
    const rand = randomSource(seed);
    c.save();
    // 严格裁切在半椭圆拱形安全区内，彻底避免左右肩探出天幕
    c.beginPath();
    c.ellipse(256, 252, 224, 218, 0, Math.PI, 0);
    c.lineTo(480, 256);
    c.lineTo(32, 256);
    c.closePath();
    c.clip();

    c.lineCap = 'round';
    for (let i = 0; i < 58; i++) {
      const px = 48 + rand() * 416;
      const py = 24 + rand() * 196;
      const len = 22 + rand() * 38;
      c.strokeStyle = i % 3 === 0 ? '#ffffffc8' : '#d8effca4';
      c.lineWidth = 1.5 + rand() * 1.6;
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(px - len * 0.22, py + len);
      c.stroke();
    }
    c.restore();
  });
  const tex = set.keep(set.ground.image ? pigment(rainPrint.image) : new THREE.Texture());
  const mat = set.keep(
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: opacityBase,
    }),
  );
  const geo = set.keep(new THREE.PlaneGeometry(width, height));
  const holder = set.hinge(0, z, 0.04, y);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'rain-curtain';
  mesh.raycast = () => {};
  holder.add(mesh);
  return { mesh, tex, mat };
}

/** 创建共享材质的水滴/星芒/波纹粒子池（多个粒子复用 1 纹理 + 1 几何体，严格控制在预算内） */
function createParticlePool(
  set: ElephantDiorama,
  parent: THREE.Object3D,
  count: number,
  drawSprite: (c: PaperContext) => void,
  namePrefix: string,
) {
  const spritePrint = paint(96, 96, drawSprite);
  const tex = set.keep(set.ground.image ? pigment(spritePrint.image) : new THREE.Texture());
  const geo = set.keep(new THREE.PlaneGeometry(1, 1));
  const mat = set.keep(
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  return Array.from({ length: count }, (_, i) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${namePrefix}-${i}`;
    mesh.raycast = () => {};
    mesh.visible = false;
    parent.add(mesh);
    return mesh;
  });
}

/** 创建透明水彩贴片（用于贴地水洼涟漪、柔和声波弧等无硬纸板边界的空气感视觉元素） */
function createWatercolorPlane(
  set: ElephantDiorama,
  parent: THREE.Object3D,
  width: number,
  height: number,
  canvasW: number,
  canvasH: number,
  draw: (c: PaperContext) => void,
  name: string,
) {
  const spritePrint = paint(canvasW, canvasH, draw);
  const tex = set.keep(set.ground.image ? pigment(spritePrint.image) : new THREE.Texture());
  const geo = set.keep(new THREE.PlaneGeometry(width, height));
  const mat = set.keep(
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.raycast = () => {};
  parent.add(mesh);
  return { mesh, mat };
}

/** 绘制银白水彩雨珠精灵 */
function drawWaterDroplet(c: PaperContext) {
  c.save();
  const g = c.createRadialGradient(42, 54, 4, 48, 56, 36);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.55, '#CBE8F8');
  g.addColorStop(1, '#7BA8C0');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(48, 8);
  c.quadraticCurveTo(78, 46, 76, 64);
  c.arc(48, 64, 28, 0, Math.PI);
  c.quadraticCurveTo(18, 46, 48, 8);
  c.closePath();
  c.fill();
  c.strokeStyle = '#ffffff';
  c.lineWidth = 4;
  c.stroke();
  c.fillStyle = '#ffffffeb';
  c.beginPath();
  c.ellipse(38, 56, 6, 11, -0.35, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** 绘制亮黄星芒粒子（穿稳雨靴炫耀用） */
function drawWarmStar(c: PaperContext) {
  c.save();
  c.translate(48, 48);
  c.fillStyle = PALETTE.bootYellow;
  c.strokeStyle = '#FFFCE2';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(0, -40);
  for (let i = 0; i < 4; i++) {
    c.quadraticCurveTo(8, -8, 40, 0);
    c.rotate(Math.PI / 2);
  }
  c.fill();
  c.stroke();
  c.restore();
}

/** 绘制轻盈水彩彩铅挠痒波纹（无硬黑描边，适配 P3 柔和水彩画风） */
function drawSoftTickleSwirl(c: PaperContext) {
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = '#FBCD0Bd8';
  c.lineWidth = 8;
  c.beginPath();
  c.moveTo(16, 68);
  c.bezierCurveTo(30, 26, 60, 74, 80, 28);
  c.stroke();
  c.strokeStyle = '#FFFDF0d0';
  c.lineWidth = 3.5;
  c.stroke();
  // 两颗柔和彩铅小星点
  c.fillStyle = '#EFA2C5cc';
  c.beginPath();
  c.arc(28, 28, 5, 0, Math.PI * 2);
  c.arc(70, 68, 4.5, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** 构建共用的雨廊背景架构（蓝灰天幕 + 门廊木檐 + 红棕木门 + 暖灯柔光 + 收束透明雨幕） */
function buildPorchBackdrop(
  set: ElephantDiorama,
  options: {
    doorX: number;
    doorZ?: number;
    skyVariant?: 'rainy' | 'bright' | 'rainbow';
    seed: number;
    rainOpacity?: number;
  },
) {
  const { doorX, doorZ = -1.24, skyVariant = 'rainy', seed, rainOpacity = 0.48 } = options;
  set.card(rainySkyBackdrop(skyVariant, seed), {
    x: 0,
    z: -1.82,
    w: 5.84,
    h: 2.38,
    rim: 1,
    shadow: false,
  });
  set.card(porchEavePrint(), {
    x: 0,
    z: -1.5,
    y: 1.94,
    w: 4.46,
    h: 0.3,
    rim: 1,
    lean: 0,
    shadow: false,
  });
  const door = set.card('red-door', {
    x: doorX,
    z: doorZ,
    w: 1.24,
    h: 2.22,
    contact: 1.2,
    rim: 2,
  });
  const warmGlow = set.tintedGlow(door, 0, 0.56, 0.22, 2.35, WARM_DOOR_GLOW);
  const rain = addRainCurtain(set, -0.92, 1.12, 4.45, 1.9, seed + 55, rainOpacity);
  return { door, warmGlow, rain };
}

/** 边缘触发器：支持普通动画与 reducedMotion 瞬时步进，页面切换或初态不误触，且零视觉漂移 */
function createEdgeSfx(set: ElephantDiorama, sfxId: string, threshold = 0.45) {
  let prev = -1;
  return (open: number, progress: number) => {
    if (open >= 0.999) {
      if (prev >= 0 && prev < threshold && progress >= threshold) {
        set.emitEffect(sfxId);
      }
      prev = progress;
    } else {
      prev = -1;
    }
  };
}

// ---------------------------------------------------------------------------
// 7 个独立精雕 3D 场景构建函数（Cover + Spread 1..6）
// 全书每一帧严格守恒只有一双（2 只）亮黄雨靴，杜绝同屏四靴穿帮
// ---------------------------------------------------------------------------

/** Cover（index = -1）：红木门阶细雨大舞台，穿双靴蓝小象与绿青蛙雨中欢跃 */
function buildCover(set: ElephantDiorama) {
  const { warmGlow, rain } = buildPorchBackdrop(set, {
    doorX: -1.12,
    doorZ: -1.2,
    skyVariant: 'rainy',
    seed: 101,
    rainOpacity: 0.46,
  });

  // 门阶左右自然原画花丛与盆栽（封面不再多放第 3 只雨靴）
  const bushLeft = set.card('hydrangea-bush', {
    x: -2.06,
    z: -0.42,
    w: 1.26,
    h: 1.4,
    contact: 1.15,
    yaw: 0.08,
  });
  const potRight = set.card('purple-pot', {
    x: 2.08,
    z: -0.5,
    w: 1.06,
    h: 1.38,
    contact: 1.0,
    yaw: -0.08,
  });

  // 封面主角：穿双靴蓝小象 + 跃空绿青蛙 + 门前水花
  const elephant = set.card('elephant-jump', {
    x: -0.44,
    z: 0.24,
    w: 1.66,
    h: 1.91,
    contact: 1.5,
    yaw: 0.04,
  });
  set.bind(elephant, 'cover-elephant', 'Little Elephant', [0, 0.56, 0]);

  const frog = set.card('frog-leap', {
    x: 1.12,
    z: 0.34,
    y: 0.3,
    w: 1.04,
    h: 1.0,
    contact: 0.72,
    yaw: -0.08,
  });
  set.bind(frog, 'cover-frog', 'Little Frog', [0, 0.48, 0]);

  const splash = set.card('puddle-splash', {
    x: 0.56,
    z: 0.96,
    w: 1.72,
    h: 1.14,
    lean: -0.14,
  });
  set.bind(splash, 'cover-puddle', 'Rain Puddle', [0, 0.38, 0]);
  const mist = set.tintedGlow(splash, 0, 0.35, 0.14, 1.5, RAIN_MIST_GLOW);

  set.update(({ time, wave }) => {
    const eWave = wave('cover-elephant');
    const fWave = wave('cover-frog');
    const pWave = wave('cover-puddle');

    warmGlow.material.opacity = 0.56 + 0.08 * Math.sin(time * 2.1);
    mist.material.opacity = 0.32 + 0.28 * pWave + 0.06 * Math.sin(time * 2.6);
    rain.mesh.position.set(0.05 * Math.sin(time * 1.4), -0.06 * ((time * 1.2) % 1), 0);

    bushLeft.rotation.z = 0.03 * Math.sin(time * 1.6);
    potRight.rotation.z = -0.024 * Math.sin(time * 1.45 + 0.9);

    elephant.position.set(0, 0.05 * Math.sin(time * 2.4) + 0.34 * eWave, 0);
    elephant.rotation.set(
      -0.09 - 0.12 * eWave,
      0.04 + 0.05 * Math.sin(time * 1.3),
      0.035 * Math.sin(time * 2.1) + 0.16 * eWave,
      'YXZ',
    );

    frog.position.set(0.06 * Math.sin(time * 2.6) - 0.18 * fWave, 0.12 * Math.sin(time * 2.8) + 0.42 * fWave, 0);
    frog.rotation.set(-0.09, -0.08, 0.08 * Math.cos(time * 2.8) - 0.24 * fWave, 'YXZ');

    const sPop = 1 + 0.16 * pWave + 0.03 * Math.sin(time * 3.1);
    splash.scale.set(1.72 * sPop, 1.14 * sPop, 0.025);
    splash.position.set(0, 0.1 * pWave, 0);
  });
}

/** P1（index = 0, rainy-doorstep）：v-fold 门阶水坑立体白水花弹出台 + 透明斜雨丝（无直边底片、无多余第 3/4 靴） */
function buildSpread1RainyDoorstep(set: ElephantDiorama, spread: SpreadSpec) {
  const vfold = set.mech('v-fold');
  const elephantChar = spread.characters[0]!;

  const { warmGlow, rain } = buildPorchBackdrop(set, {
    doorX: -0.92,
    doorZ: -1.24,
    skyVariant: 'rainy',
    seed: 201,
    rainOpacity: 0.52,
  });

  // 门廊两侧自然原画花丛与盆栽（干净敞开，不再插多余矩形石阶板与多余雨靴）
  const hydrangea = set.card('hydrangea-bush', {
    x: -2.14,
    z: -0.52,
    w: 1.24,
    h: 1.38,
    contact: 1.12,
  });
  const pot = set.card('purple-pot', {
    x: 2.02,
    z: -0.34,
    w: 1.08,
    h: 1.4,
    contact: 0.98,
    yaw: -0.06,
  });

  // 坐门阶穿好一双亮黄雨靴赏雨的小象（锚点在左 x = -1.16，同时关联 hs-p1-boots）
  const elephant = set.card('elephant-sit', {
    x: -1.16,
    z: 0.18,
    w: 1.62,
    h: 1.75,
    contact: 1.5,
    yaw: 0.08,
  });
  set.bind(elephant, elephantChar.id, elephantChar.name, [0, 0.58, 0]);

  // 核心机关 v-fold：前景水坑对折立体白水花弹出台（初态只见贴地柔和水洼涟漪，彻底消除直边蓝灰立片）
  const puddleBase = set.hinge(0.32, 0.88, 0.14);
  const { mesh: rippleRing, mat: rippleMat } = createWatercolorPlane(
    set,
    puddleBase,
    2.1,
    0.86,
    420,
    180,
    (c) => {
      const g = c.createRadialGradient(210, 90, 14, 210, 90, 196);
      g.addColorStop(0, '#f4fbffe0');
      g.addColorStop(0.58, '#aed2e5aa');
      g.addColorStop(0.88, '#7fa3b544');
      g.addColorStop(1, '#7fa3b500');
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(210, 90, 196, 76, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#ffffffcc';
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(210, 90, 134, 44, 0, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = '#d9f0fa99';
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(210, 90, 74, 24, 0, 0, Math.PI * 2);
      c.stroke();
    },
    'p1-ripple-ring',
  );
  rippleRing.rotation.x = -Math.PI / 2;
  rippleRing.position.set(0, 0.03, 0);

  // v-fold 双翼弹出水花（初态完全收隐，展开后立体弹立盛放）
  const leftCrest = set.card('puddle-splash', {
    parent: puddleBase,
    x: -0.34,
    y: 0.02,
    z: -0.02,
    w: 1.66,
    h: 1.1,
    duplex: true,
    lean: 0,
  });
  const rightCrest = set.card('puddle-splash', {
    parent: puddleBase,
    x: 0.36,
    y: 0.02,
    z: 0.06,
    w: -1.52,
    h: 1.02,
    duplex: true,
    lean: 0,
  });
  const splashGlow = set.tintedGlow(puddleBase, 0, 0.56, 0.12, 2.25, RAIN_MIST_GLOW);
  const droplets = createParticlePool(set, puddleBase, 5, drawWaterDroplet, 'p1-drop');
  set.bind(puddleBase, vfold.id, vfold.label, [0, 0.42, 0.08]);

  const fireSfx = createEdgeSfx(set, 'p1-puddle');

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(vfold.id));
    fireSfx(open, p);
    const eWave = wave(elephantChar.id);

    rain.mesh.position.set(0.05 * Math.sin(time * 1.5), -0.07 * ((time * (1.1 + 0.5 * p)) % 1), 0);
    rain.mat.opacity = 0.45 + 0.2 * p;
    warmGlow.material.opacity = 0.48 + 0.24 * p + 0.06 * Math.sin(time * 2.2);

    hydrangea.rotation.z = 0.03 * Math.sin(time * 1.5) + 0.04 * p;
    pot.rotation.z = -0.025 * Math.sin(time * 1.7) - 0.03 * p;

    const unfold = smoothstep(0.02, 0.95, p);
    const bob = Math.sin(time * 3.4) * 0.035 * unfold;

    // 贴地水波纹随点击轻轻外扩脉动
    const ringScale = 0.94 + 0.22 * unfold + 0.04 * Math.sin(time * 2.6);
    rippleRing.scale.set(ringScale, ringScale, 1);
    rippleMat.opacity = 0.86 - 0.16 * unfold;

    // v-fold 立体水花：初态完全收隐（零矩形穿帮），展开后轰然弹立
    leftCrest.visible = unfold > 0.03;
    rightCrest.visible = unfold > 0.03;
    leftCrest.rotation.set(-1.18 * (1 - unfold) - 0.05, 0.24 * unfold, 0.14 * unfold + bob, 'YXZ');
    leftCrest.position.set(-0.24 - 0.2 * unfold, 0.02 + 0.18 * unfold, -0.02);
    leftCrest.scale.set(0.55 + 1.24 * unfold, 0.18 + 1.14 * unfold, 0.025);

    rightCrest.rotation.set(-1.14 * (1 - unfold) - 0.04, -0.28 * unfold, -0.16 * unfold - bob, 'YXZ');
    rightCrest.position.set(0.24 + 0.24 * unfold, 0.02 + 0.16 * unfold, 0.08);
    rightCrest.scale.set(-(0.5 + 1.14 * unfold), 0.16 + 1.06 * unfold, 0.025);

    splashGlow.material.opacity = 0.14 + 0.68 * unfold;

    // 5 枚跳水珠在展开态优雅抛物线飞溅
    droplets.forEach((drop, i) => {
      const spreadX = (i - 2) * 0.34;
      const arch = 1 - Math.abs(i - 2) * 0.24;
      const jitter = 0.07 * Math.sin(time * 4.2 + i * 1.3);
      const s = (0.2 + 0.05 * arch) * unfold;
      drop.visible = unfold > 0.08;
      drop.position.set(
        spreadX * (0.45 + 0.72 * unfold),
        0.24 + (0.72 + 0.44 * arch) * unfold + jitter * unfold,
        0.16 + (i % 2) * 0.08,
      );
      drop.scale.set(s, s * 1.22, 1);
      drop.rotation.z = -spreadX * 0.55;
    });

    // 穿双靴小象开心摇晃响应
    elephant.position.set(0.14 * unfold, 0.26 * eWave + 0.14 * arc(unfold), 0);
    elephant.rotation.set(
      -0.09 - 0.08 * unfold,
      0.08 + 0.06 * unfold,
      0.03 * Math.sin(time * 2.0) - 0.09 * unfold + 0.14 * eWave,
      'YXZ',
    );
  });
}

/** P2（index = 1, right-boot）：pull-tab(up) 光脚→穿稳单只右靴（全帧严格 2 只靴，彻底消除同屏四靴！） */
function buildSpread2RightBoot(set: ElephantDiorama, spread: SpreadSpec) {
  const pullTab = set.mech('pull-tab');
  const elephantChar = spread.characters[0]!;
  const soleSpot = spread.hotspots[1]!;

  const { warmGlow, rain } = buildPorchBackdrop(set, {
    doorX: -1.68,
    doorZ: -1.24,
    skyVariant: 'rainy',
    seed: 302,
    rainOpacity: 0.44,
  });

  set.card('purple-pot', { x: -2.28, z: -0.45, w: 0.96, h: 1.24, contact: 0.88 });
  const bushRight = set.card('hydrangea-bush', { x: 2.26, z: -0.82, w: 1.18, h: 1.32, contact: 1.02 });

  // 双卡切换主角：初态为光脚待穿靴的 elephant-listen（0 只靴），上拉套稳后丝滑翻卡为单穿右靴的 elephant-puzzled（右脚 1 只靴，左脚仍光脚自然衔接 P3！）
  const elephantBase = set.hinge(-0.98, 0.22, 0.1);
  const barefootElephant = set.card('elephant-listen', {
    parent: elephantBase,
    x: 0,
    y: 0,
    z: 0,
    w: 1.6,
    h: 1.87,
    yaw: 0.1,
    rim: 2,
  });
  const oneBootElephant = set.card('elephant-puzzled', {
    parent: elephantBase,
    x: 0,
    y: 0,
    z: 0,
    w: 1.66,
    h: 1.83,
    yaw: 0.1,
    rim: 2,
  });
  const elephantHandle = set.bind(barefootElephant, elephantChar.id, elephantChar.name, [0, 0.58, 0]);
  oneBootElephant.userData.handle = elephantChar.id;

  // 副热区：门阶旁等待穿上的左脚黄靴（全场第 2 只靴，上拉后翘起闪光炫耀鞋底！）
  const leftWaitingBoot = set.card('boot-tilted', {
    x: 0.36,
    z: 0.72,
    w: 1.08,
    h: 1.08,
    contact: 0.96,
    tilt: -0.16,
  });
  set.bind(leftWaitingBoot, soleSpot.id, soleSpot.label, [0, 0.46, 0]);

  // 正在被提拉套上右脚的亮黄右靴（初态在右侧被向上提拉，穿稳后自然融进小象右脚并绽放 4 枚金星芒，全场恒守恒 2 只靴！）
  const fitGroup = set.hinge(0.96, 0.14, 0.1);
  const pullingRightBoot = set.card('boot-yellow', {
    parent: fitGroup,
    x: 0,
    y: 0,
    z: 0,
    w: 0.96,
    h: 1.26,
    tilt: -0.24,
    rim: 2,
  });
  const stars = createParticlePool(set, fitGroup, 4, drawWarmStar, 'p2-star');

  // 核心机关 pull-tab(up)：雨廊石框 + 亮柠檬黄上拉手柄（锚点在右 x = 1.82, z = 0.52）
  const travel = pullTab.travelDistance;
  const railPrint = paint(180, 480, (c) => {
    c.beginPath();
    c.roundRect(8, 8, 164, 464, 72);
    c.clip();
    watercolorWash(c, 0, 0, 180, 480, ['#9BB3C2', '#708E9F', '#567283'], 319);
    c.strokeStyle = '#EDF5F8';
    c.lineWidth = 10;
    c.stroke();
    c.fillStyle = '#3B5260';
    c.beginPath();
    c.roundRect(62, 52, 56, 376, 28);
    c.fill();
    c.strokeStyle = '#FBCD0Baa';
    c.lineWidth = 5;
    c.setLineDash([12, 12]);
    c.beginPath();
    c.moveTo(90, 82);
    c.lineTo(90, 398);
    c.stroke();
    grain(c, 0.05);
  });
  const knobPrint = paint(220, 220, (c) => {
    const g = c.createLinearGradient(0, 10, 0, 210);
    g.addColorStop(0, '#FFE45E');
    g.addColorStop(0.55, PALETTE.bootYellow);
    g.addColorStop(1, '#D99F0B');
    c.fillStyle = g;
    c.strokeStyle = '#7B5410';
    c.lineWidth = 12;
    c.beginPath();
    c.roundRect(12, 12, 196, 196, 68);
    c.fill();
    c.stroke();
    c.strokeStyle = '#FFFDF0';
    c.lineWidth = 20;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(110, 158);
    c.lineTo(110, 62);
    c.moveTo(64, 106);
    c.lineTo(110, 58);
    c.lineTo(156, 106);
    c.stroke();
    grain(c, 0.04);
  });

  const tabFrame = set.hinge(1.82, 0.52, 0.14, pageY(1.82) + 0.06);
  set.card(railPrint, {
    parent: tabFrame,
    x: 0,
    y: 0,
    z: 0,
    w: 0.56,
    h: travel + 0.64,
    lean: -0.08,
    rim: 2,
  });
  const tabSlider = pivot(tabFrame, 0, 0.28, 0.08);
  set.card(knobPrint, {
    parent: tabSlider,
    x: 0,
    y: -0.24,
    z: 0,
    w: 0.56,
    h: 0.56,
    lean: -0.06,
    rim: 2,
    thickness: 0.045,
  });
  set.bind(tabSlider, pullTab.id, pullTab.label, [0, 0.04, 0.04]);
  tabFrame.userData.handle = pullTab.id;

  const fireSfx = createEdgeSfx(set, 'p2-boot-on');

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(pullTab.id));
    fireSfx(open, p);
    const eWave = wave(elephantChar.id);
    const sWave = wave(soleSpot.id);

    rain.mesh.position.set(0.05 * Math.sin(time * 1.4), -0.06 * ((time * 1.1) % 1), 0);
    warmGlow.material.opacity = 0.54 + 0.22 * p + 0.05 * Math.sin(time * 2.0);
    bushRight.rotation.z = 0.03 * Math.sin(time * 1.5);

    tabSlider.position.set(0, 0.28 + p * travel, 0.08 + 0.04 * wave(pullTab.id));

    // 上拉套靴过程：0..0.55 右靴向左上方滑向小象右脚；0.55 之后套稳穿在脚上，小象切换为单穿右靴姿态！
    const snug = smoothstep(0.05, 0.94, p);
    const worn = p >= 0.52;

    pullingRightBoot.visible = !worn;
    const pullPhase = clamp01(p / 0.52);
    pullingRightBoot.position.set(-1.35 * pullPhase, 0.36 * arc(pullPhase), 0.08 * pullPhase);
    pullingRightBoot.rotation.set(-0.09, 0, -0.24 * (1 - pullPhase) + 0.1 * pullPhase, 'YXZ');
    pullingRightBoot.scale.set(0.96 * (1 - 0.15 * pullPhase), 1.26 * (1 - 0.15 * pullPhase), 0.025);

    // 双面切卡：光脚小象 -> 右脚已穿稳亮黄右靴的小象
    const flip = smoothstep(0.32, 0.72, p);
    barefootElephant.visible = !worn;
    oneBootElephant.visible = worn;
    const ex = 0.14 * snug;
    const ey = 0.14 * snug + 0.24 * eWave + 0.16 * arc(flip);
    barefootElephant.position.set(ex, ey, 0);
    barefootElephant.rotation.set(-0.09, 0.1 + Math.PI * flip, 0.03 * Math.sin(time * 1.9) + 0.14 * eWave, 'YXZ');
    oneBootElephant.position.set(ex, ey, 0);
    oneBootElephant.rotation.set(
      -0.09,
      0.1 + Math.PI * (flip - 1),
      0.03 * Math.sin(time * 2.1) - 0.09 * snug + 0.14 * eWave,
      'YXZ',
    );
    const activeElephant = worn ? oneBootElephant : barefootElephant;
    if (elephantHandle.anchor.parent !== activeElephant) activeElephant.add(elephantHandle.anchor);

    // 中央待穿左靴欢快翘起展示亮黄鞋底
    leftWaitingBoot.position.set(0.08 * snug, 0.38 * snug + 0.24 * sWave, 0.12 * snug);
    leftWaitingBoot.rotation.set(
      -0.09 - 0.16 * snug,
      0.24 * snug,
      -0.16 + 0.64 * snug + 0.24 * sWave + 0.06 * Math.sin(time * 2.5) * snug,
      'YXZ',
    );

    // 4 枚金星芒围绕穿稳的亮黄右靴与炫耀鞋底绽放
    stars.forEach((star, i) => {
      const angle = (i * Math.PI) / 2 + 0.5 + time * 0.4;
      const show = smoothstep(0.45, 0.95, p);
      const sz = 0.24 * show * (0.85 + 0.15 * Math.sin(time * 4.0 + i * 1.4));
      star.visible = show > 0.02;
      star.position.set(
        -0.95 + Math.cos(angle) * (0.85 * show),
        0.92 + Math.sin(angle) * (0.64 * show),
        0.26,
      );
      star.scale.set(sz, sz, 1);
      star.rotation.z = Math.sin(time * 2.4 + i) * 0.35;
    });
  });
}

/** P3（index = 2, tickly-left）：flap(right) 颤动左靴翻折盖 + 柔和原画水彩痒痒涟漪（移除断脚板、不剧透整蛙） */
function buildSpread3TicklyLeft(set: ElephantDiorama, spread: SpreadSpec) {
  const flap = set.mech('flap');
  const elephantChar = spread.characters[0]!;
  const footSpot = spread.hotspots[1]!;

  const { warmGlow, rain } = buildPorchBackdrop(set, {
    doorX: -1.78,
    doorZ: -1.24,
    skyVariant: 'rainy',
    seed: 403,
    rainOpacity: 0.46,
  });

  set.card('purple-pot', { x: -2.28, z: 0.16, w: 0.9, h: 1.18, contact: 0.8 });
  const bush = set.card('hydrangea-bush', { x: 2.24, z: -0.82, w: 1.18, h: 1.32, contact: 1.0 });

  // 疑惑抬起粉色光左脚的小象（原画本身已带精细粉色脚底与右脚黄靴，绝不再额外画矢量断脚板！）
  const elephant = set.card('elephant-puzzled', {
    x: -1.16,
    z: 0.16,
    w: 1.72,
    h: 1.9,
    contact: 1.58,
    yaw: 0.1,
  });
  set.bind(elephant, elephantChar.id, elephantChar.name, [0, 0.62, 0]);

  // 副热区（hs-p3-pink-foot）：小象悬空光脚下方的轻盈水彩小水花（原画精灵 puddle-splash 柔和微缩，100% 统一水彩画风）
  const footSplash = set.card('puddle-splash', {
    x: 0.06,
    z: 0.86,
    w: 0.86,
    h: 0.56,
    lean: -0.18,
  });
  set.bind(footSplash, footSpot.id, footSpot.label, [0, 0.36, 0]);

  // 核心机关 flap(right)：右铰链颤动左靴翻折盖（翻开后只微露暖绿神秘光晕与彩铅痒痒涟漪，把青蛙本体留给 P4/P5 悬念！）
  const flapBase = set.hinge(1.36, 0.4, 0.12);
  // 翻盖后方藏着一抹微动神秘暖绿光晕 + 轻盈彩铅痒痒波纹，制造“里面有活物在挠痒”的好奇悬念
  const mysteryGlow = set.tintedGlow(flapBase, -0.08, 0.54, -0.02, 1.55, MYSTERY_GREEN_GLOW);
  const { mesh: mysteryWave, mat: mysteryWaveMat } = createWatercolorPlane(
    set,
    flapBase,
    1.05,
    0.95,
    256,
    240,
    (c) => {
      c.save();
      c.lineCap = 'round';
      // 三道柔和同心水彩震颤波纹 + 俏皮小圆点（纯水彩无黑框）
      const rings: readonly [number, string, number][] = [
        [36, '#92B233b8', 10],
        [64, '#FBCD0Ba8', 9],
        [92, '#AED2E599', 8],
      ];
      for (const [r, col, lw] of rings) {
        c.strokeStyle = col;
        c.lineWidth = lw;
        c.setLineDash([22, 14]);
        c.beginPath();
        c.arc(128, 128, r, Math.PI * 0.85, Math.PI * 2.15);
        c.stroke();
      }
      c.setLineDash([]);
      // 柔和的神秘剪影小水泡
      c.fillStyle = '#92B23399';
      c.beginPath();
      c.arc(110, 128, 12, 0, Math.PI * 2);
      c.arc(146, 128, 12, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#FFFDF5e6';
      c.beginPath();
      c.arc(107, 124, 4.5, 0, Math.PI * 2);
      c.arc(143, 124, 4.5, 0, Math.PI * 2);
      c.fill();
      c.restore();
    },
    'p3-mystery-shimmer',
  );
  mysteryWave.position.set(-0.08, 0.62, 0.02);

  const tickles = createParticlePool(set, flapBase, 4, drawSoftTickleSwirl, 'p3-tickle');

  // 右侧铰链（位于左靴右边缘 x = +0.58）
  const flapHinge = pivot(flapBase, 0.58, 0, 0.08);
  const leftBootFlap = set.card('boot-yellow', {
    parent: flapHinge,
    x: -0.58,
    y: 0,
    z: 0,
    w: 1.18,
    h: 1.54,
    lean: 0,
    duplex: true,
    rim: 2,
  });
  set.bind(flapBase, flap.id, flap.label, [-0.04, 0.62, 0.12]);
  flapHinge.userData.handle = flap.id;
  leftBootFlap.userData.handle = flap.id;

  const fireSfx = createEdgeSfx(set, 'p3-tickle');

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(flap.id));
    fireSfx(open, p);
    const eWave = wave(elephantChar.id);
    const fWave = wave(footSpot.id);

    rain.mesh.position.set(0.05 * Math.sin(time * 1.4), -0.06 * ((time * 1.1) % 1), 0);
    warmGlow.material.opacity = 0.5 + 0.18 * p + 0.05 * Math.sin(time * 2.1);
    bush.rotation.z = 0.03 * Math.sin(time * 1.6);

    // 左靴翻盖绕右铰链大角度掀开 + 高频俏皮颤动
    const openAngle = smoothstep(0.02, 0.96, p) * 2.08;
    const wiggle = Math.sin(time * 16) * 0.045 * (0.25 + 0.75 * p);
    flapHinge.rotation.set(0, openAngle + wiggle, 0.04 * Math.sin(time * 11) * p);

    // 靴后神秘暖绿光晕与挠痒微动（保留悬念，不剧透整蛙）
    const reveal = smoothstep(0.2, 0.94, p);
    mysteryGlow.material.opacity = 0.78 * reveal * (0.88 + 0.12 * Math.sin(time * 5.2));
    mysteryWave.visible = reveal > 0.03;
    const mScale = 0.55 + 0.55 * reveal + 0.05 * Math.sin(time * 6.5) * reveal;
    mysteryWave.scale.set(mScale, mScale, 1);
    mysteryWave.position.set(-0.1, 0.58 + 0.14 * reveal, 0.06);
    mysteryWaveMat.opacity = 0.92 * reveal;

    // 4 条柔和水彩挠痒丝线在小象光左脚与颤动黄靴间欢快飘舞
    tickles.forEach((swirl, i) => {
      const sz = 0.28 * reveal;
      swirl.visible = reveal > 0.06;
      swirl.position.set(
        -0.54 - i * 0.28 + 0.06 * Math.sin(time * 7 + i),
        0.52 + (i % 2) * 0.36 + 0.05 * Math.cos(time * 8 + i),
        0.24,
      );
      swirl.scale.set(sz, sz, 1);
      swirl.rotation.z = 0.32 * Math.sin(time * 9 + i);
    });

    // 小象惊讶后仰轻晃（突出原画自带的粉色小光脚）
    elephant.position.set(-0.14 * p, 0.24 * eWave + 0.12 * p, 0);
    elephant.rotation.set(-0.09, 0.1, 0.15 * p + 0.035 * Math.sin(time * 2.2) + 0.14 * eWave, 'YXZ');

    // 脚边水花点跳呼应
    const sPop = 1 + 0.22 * fWave + 0.14 * reveal;
    footSplash.scale.set(0.86 * sPop, 0.56 * sPop, 0.025);
    footSplash.position.set(0, 0.12 * fWave, 0);
  });
}

/** P4（index = 3, croaking-boot）：parallel-box 严丝合缝四连杆举靴贴耳 + 原画 frog-peek 探眼 + 向右外扩柔和水彩声波（零遮脸！） */
function buildSpread4CroakingBoot(set: ElephantDiorama, spread: SpreadSpec) {
  const box = set.mech('parallel-box');
  const elephantChar = spread.characters[0]!;
  const potSpot = spread.hotspots[1]!;

  const { warmGlow, rain } = buildPorchBackdrop(set, {
    doorX: 1.56,
    doorZ: -1.24,
    skyVariant: 'rainy',
    seed: 504,
    rainOpacity: 0.42,
  });

  set.card('hydrangea-bush', { x: -2.28, z: -0.76, w: 1.16, h: 1.3, contact: 1.0 });

  // 副热区：门廊右侧紫花盆（自然呼应环境，无多余雨靴）
  const porchPot = set.card('purple-pot', {
    x: 1.92,
    z: 0.42,
    w: 0.96,
    h: 1.25,
    contact: 0.88,
    yaw: -0.08,
  });
  set.bind(porchPot, potSpot.id, potSpot.label, [0, 0.54, 0]);

  // 侧耳倾听的蓝小象：放置在左侧 x = -1.36，整张惊奇侧耳脸 100% 完整露出零遮挡！
  const elephant = set.card('elephant-listen', {
    x: -1.36,
    z: 0.16,
    w: 1.58,
    h: 1.85,
    contact: 1.48,
    yaw: 0.1,
  });
  set.bind(elephant, elephantChar.id, elephantChar.name, [0, 0.62, 0]);

  // 核心机关 parallel-box：精确闭环平行四连杆举靴台（置于中央偏右 x = 0.42, z = 0.46，绝不压小象脸）
  const liftBase = set.hinge(0.42, 0.46, 0.12);
  const strutLen = 0.72;
  const strutPrint = paint(84, 300, (c) => {
    // 柔和水彩蓝灰连杆（彩铅细描边，彻底去除生硬粗黑框）
    watercolorWash(c, 12, 8, 60, 284, ['#B8CBD6', '#8FA8B8', '#758E9F'], 521);
    c.strokeStyle = '#463D3466';
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(12, 8, 60, 284, 28);
    c.stroke();
    for (const ry of [40, 260]) {
      c.fillStyle = PALETTE.bootYellow;
      c.beginPath();
      c.arc(42, ry, 14, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#8C621488';
      c.lineWidth = 3.5;
      c.stroke();
    }
    grain(c, 0.05);
  });

  // 左右两条等长平行连杆（底端固定在 ±0.26, y = 0）
  const leftStrut = set.card(strutPrint, {
    parent: liftBase,
    x: -0.26,
    y: 0,
    z: -0.05,
    w: 0.2,
    h: strutLen + 0.08,
    lean: 0,
    rim: 1,
  });
  const rightStrut = set.card(strutPrint, {
    parent: liftBase,
    x: 0.26,
    y: 0,
    z: -0.05,
    w: 0.2,
    h: strutLen + 0.08,
    lean: 0,
    rim: 1,
  });

  // 顶部水平托盘组：每帧严格锁定在 (-strutLen * sin(theta), strutLen * cos(theta))，与连杆上铆钉 0.000 脱节！
  const tray = pivot(liftBase, 0, strutLen, 0.02);
  // 水平木色承托横梁，稳稳咬合两根连杆顶端与靴底
  const shelfPrint = paint(340, 64, (c) => {
    watercolorWash(c, 6, 8, 328, 48, ['#A8BCC7', '#7F98A8'], 542);
    c.strokeStyle = '#463D3466';
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(6, 8, 328, 48, 22);
    c.stroke();
    grain(c, 0.05);
  });
  set.card(shelfPrint, {
    parent: tray,
    x: 0,
    y: -0.06,
    z: -0.02,
    w: 0.88,
    h: 0.14,
    lean: 0,
    rim: 1,
  });

  // 托盘上稳坐的亮黄倾斜雨靴（靴底贴紧托梁 y = 0）
  const croakBoot = set.card('boot-tilted', {
    parent: tray,
    x: 0,
    y: 0,
    z: 0.02,
    w: 1.14,
    h: 1.14,
    lean: -0.04,
    rim: 2,
  });

  // 靴口探头窥视的原画风 frog-peek 精灵局部（100% 统一水彩彩铅原画风，绝非简笔画！）
  const peekingFrog = set.card('frog-peek', {
    parent: tray,
    x: 0.06,
    y: 0.46,
    z: -0.02,
    w: 0.64,
    h: 0.64,
    lean: -0.03,
    rim: 1,
  });

  // 3 圈轻柔半透明水彩声波弧：从靴口向右外侧扩散，完全远离左侧小象面部！
  const waveColors = [PALETTE.bootYellow, PALETTE.frogBright, '#8EC5E0'] as const;
  const soundWaves = waveColors.map((col, idx) =>
    createWatercolorPlane(
      set,
      tray,
      0.34 + idx * 0.12,
      0.56 + idx * 0.18,
      128,
      200,
      (c) => {
        c.lineCap = 'round';
        c.strokeStyle = col;
        c.globalAlpha = 0.86;
        c.lineWidth = 18;
        c.beginPath();
        // 弧线朝右外扩散（-0.36π 到 +0.36π）
        c.arc(24, 100, 74, -Math.PI * 0.36, Math.PI * 0.36);
        c.stroke();
        c.strokeStyle = '#FFFDF4cc';
        c.lineWidth = 6;
        c.stroke();
      },
      `p4-wave-${idx}`,
    ),
  );

  const handle = set.bind(liftBase, box.id, box.label, [0, 0.72, 0.12]);
  tray.userData.handle = box.id;
  croakBoot.userData.handle = box.id;

  const fireSfx = createEdgeSfx(set, 'p4-croak');

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(box.id));
    fireSfx(open, p);
    const eWave = wave(elephantChar.id);
    const pWave = wave(potSpot.id);

    rain.mesh.position.set(0.05 * Math.sin(time * 1.4), -0.06 * ((time * 1.05) % 1), 0);
    warmGlow.material.opacity = 0.56 + 0.26 * p + 0.05 * Math.sin(time * 2.3);

    // 精确平行四连杆运动学：从低伏向右倾(-0.78 rad)平滑升举至挺立微左倾(+0.18 rad)
    // 连杆上端严格位于 (-strutLen * sin(theta), strutLen * cos(theta))，与托盘 0 脱节！
    const lift = smoothstep(0.02, 0.96, p);
    const theta = -0.78 * (1 - lift) + 0.18 * lift;
    const tipX = -strutLen * Math.sin(theta);
    const tipY = strutLen * Math.cos(theta);
    leftStrut.rotation.set(0, 0, theta);
    rightStrut.rotation.set(0, 0, theta);

    // 托盘紧扣连杆上铆钉，靴子随蛙鸣轻微震颤（绝不遮挡左侧小象的脸！）
    const buzz = Math.sin(time * 22) * 0.025 * lift;
    tray.position.set(tipX, tipY, 0.02 + 0.08 * lift);
    croakBoot.rotation.set(-0.04, 0, 0.12 * lift + buzz, 'YXZ');
    handle.anchor.position.set(tipX, tipY + 0.52, 0.14);

    // 原画风小青蛙在靴口悄悄探出大半个小脑袋眨眼
    const peek = smoothstep(0.32, 0.94, p);
    peekingFrog.visible = peek > 0.03;
    peekingFrog.position.set(0.08 + 0.06 * peek, 0.36 + 0.34 * peek + 0.02 * Math.sin(time * 4.2) * peek, -0.01);
    peekingFrog.scale.set(0.54 + 0.18 * peek, 0.54 + 0.18 * peek, 0.022);
    peekingFrog.rotation.set(-0.03, 0, -0.08 * peek + 0.06 * Math.sin(time * 5.0) * peek, 'YXZ');

    // 3 圈柔和水彩声波弧向右上方扩散（完整让出小象面部！）
    soundWaves.forEach(({ mesh, mat }, idx) => {
      const stage = smoothstep(0.28 + idx * 0.14, 0.88 + idx * 0.04, p);
      const pulse = 0.92 + 0.12 * Math.sin(time * 6.5 - idx * 1.1);
      mesh.visible = stage > 0.03;
      mesh.position.set(
        0.48 + idx * 0.21 + 0.12 * stage,
        0.74 + idx * 0.08 + 0.1 * stage,
        0.1 + idx * 0.02,
      );
      mesh.scale.set(stage * pulse, stage * pulse, 1);
      mat.opacity = 0.92 * stage;
    });

    // 小象专注侧耳倾听，脸部清晰舒展
    elephant.position.set(0.04 * lift, 0.22 * eWave + 0.06 * lift, 0);
    elephant.rotation.set(
      -0.09,
      0.1 - 0.04 * lift,
      -0.07 * lift + 0.025 * Math.sin(time * 2.1) + 0.12 * eWave,
      'YXZ',
    );

    // 右侧门廊花盆响应轻晃
    porchPot.position.set(0, 0.18 * pWave, 0);
    porchPot.rotation.set(-0.09, -0.08, 0.14 * pWave + 0.025 * Math.sin(time * 1.8), 'YXZ');
  });
}

/** P5（index = 4, frog-pop）：wheel 4 格弹簧弹射轮盘令绿青蛙跃过象鼻（优化转盘尺寸与花盆布局零遮挡） */
function buildSpread5FrogPop(set: ElephantDiorama, spread: SpreadSpec) {
  const wheel = set.mech('wheel');
  const elephantChar = spread.characters[0]!;
  const frogChar = spread.characters[1]!;
  const bootSpot = spread.hotspots[1]!;

  const { warmGlow, rain } = buildPorchBackdrop(set, {
    doorX: -1.86,
    doorZ: -1.24,
    skyVariant: 'bright',
    seed: 605,
    rainOpacity: 0.4,
  });

  // 将粉绣球挪到左侧红门旁，右侧远景留给低矮清爽的门廊花盆错开转盘，彻底消除遮挡！
  const bushLeft = set.card('hydrangea-bush', {
    x: -2.38,
    z: -0.42,
    w: 1.06,
    h: 1.18,
    contact: 0.92,
    yaw: 0.1,
  });
  const potFarRight = set.card('purple-pot', {
    x: 2.38,
    z: 0.26,
    w: 0.86,
    h: 1.12,
    contact: 0.78,
    yaw: -0.1,
  });

  // 惊喜仰头的蓝小象（右脚 1 只黄靴 + 中央敞口左靴 1 只 = 全帧严格 2 只靴！）
  const elephant = set.card('elephant-puzzled', {
    x: -1.42,
    z: 0.34,
    w: 1.56,
    h: 1.72,
    contact: 1.44,
    yaw: 0.12,
  });
  set.bind(elephant, elephantChar.id, elephantChar.name, [0, 0.58, 0]);

  // 副热区：倾倒敞口亮黄左靴（锚点在中下 x = -0.18, z = 0.92）
  const openBoot = set.card('boot-tilted', {
    x: -0.18,
    z: 0.92,
    w: 1.1,
    h: 1.1,
    contact: 1.0,
    tilt: -0.14,
  });
  set.bind(openBoot, bootSpot.id, bootSpot.label, [0, 0.38, 0]);

  // 4 格弹簧弹射圆盘卡纸（精致尺寸，避免压挡背景植物）
  const springWheelPrint = paint(480, 480, (c) => {
    c.translate(240, 240);
    c.fillStyle = '#536E7E';
    c.beginPath();
    c.arc(0, 0, 234, 0, Math.PI * 2);
    c.fill();

    const segColors = [PALETTE.bootYellow, PALETTE.frogBright, PALETTE.elephantBlue, PALETTE.hydrangea] as const;
    for (let k = 0; k < 4; k++) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 222, (k * Math.PI) / 2, ((k + 1) * Math.PI) / 2);
      c.closePath();
      c.fillStyle = segColors[k]!;
      c.fill();

      c.save();
      c.rotate((k * Math.PI) / 2 + Math.PI / 4);
      c.strokeStyle = '#FFFDF4cc';
      c.lineWidth = 8;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(0, -135, 34, Math.PI * 1.1, Math.PI * 1.9);
      c.stroke();
      c.fillStyle = '#FFFDF4';
      c.beginPath();
      c.arc(0, -168, 12, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    c.strokeStyle = '#FFFBE6';
    c.lineWidth = 6;
    c.setLineDash([14, 11]);
    c.beginPath();
    c.arc(0, 0, 206, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);

    for (const [r, col] of [
      [54, '#6A4712'],
      [44, '#FFF2B5'],
      [32, PALETTE.bootYellow],
      [14, '#FFFDF0'],
    ] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
    }
    c.resetTransform();
    grain(c, 0.06);
  });

  const pawlPrint = paint(120, 148, (c) => {
    c.fillStyle = PALETTE.redDoor;
    c.strokeStyle = '#463D34';
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(60, 140);
    c.lineTo(14, 58);
    c.arc(60, 50, 48, Math.PI, 0);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#FFE47A';
    c.beginPath();
    c.arc(60, 50, 18, 0, Math.PI * 2);
    c.fill();
    grain(c, 0.04);
  });

  // 核心机关 wheel：略微左移精缩至直径 1.38，四周透气零遮挡
  const wheelRadius = 0.69;
  const wheelFrame = set.hinge(1.42, -0.32, 0.08, 1.06);
  const wheelDisc = set.card(springWheelPrint, {
    parent: wheelFrame,
    x: 0,
    y: -wheelRadius,
    z: 0,
    w: wheelRadius * 2,
    h: wheelRadius * 2,
    lean: 0,
    rim: 2,
  });
  const pawl = set.card(pawlPrint, {
    parent: wheelFrame,
    x: 0,
    y: wheelRadius - 0.14,
    z: 0.08,
    w: 0.22,
    h: 0.27,
    lean: 0,
    rim: 1,
  });
  set.bind(wheelFrame, wheel.id, wheel.label, [0, 0, 0.06]);

  // 主角 2：从黄靴弹射跃过象鼻的鲜绿小青蛙（初态 frog-peek -> 跃起 frog-leap）
  const frogTrack = set.hinge(0.32, 0.36, 0.1, pageY(0.32) + 0.06);
  const frogPeek = set.card('frog-peek', {
    parent: frogTrack,
    x: 0,
    y: 0.22,
    z: 0,
    w: 0.94,
    h: 0.94,
    rim: 2,
  });
  const frogLeap = set.card('frog-leap', {
    parent: frogTrack,
    x: 0,
    y: 0.22,
    z: 0,
    w: 1.22,
    h: 1.17,
    rim: 2,
  });
  const frogHandle = set.bind(frogPeek, frogChar.id, frogChar.name, [0, 0.56, 0], wheel.id);
  frogLeap.userData.handle = frogChar.id;

  const splashPool = createParticlePool(set, frogTrack, 5, drawWaterDroplet, 'p5-drop');

  const fireSfx = createEdgeSfx(set, 'p5-frog-hop', 0.35);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(wheel.id));
    fireSfx(open, p);
    const eWave = wave(elephantChar.id);
    const fWave = wave(frogChar.id);
    const bWave = wave(bootSpot.id);

    rain.mesh.position.set(0.05 * Math.sin(time * 1.4), -0.06 * ((time * 1.05) % 1), 0);
    warmGlow.material.opacity = 0.52 + 0.16 * p + 0.05 * Math.sin(time * 2.1);
    bushLeft.rotation.z = 0.025 * Math.sin(time * 1.6);
    potFarRight.rotation.z = -0.02 * Math.sin(time * 1.5);

    const turn = p * Math.PI;
    wheelDisc.rotation.z = -turn;
    wheelDisc.position.set(-wheelRadius * Math.sin(turn), -wheelRadius * Math.cos(turn), 0);
    const click = 0.26 * Math.sin(turn * 4);
    pawl.rotation.z = click;
    pawl.position.x = 0.12 * Math.sin(click);

    const hopProgress = smoothstep(0.04, 0.96, p);
    const fx = -0.62 * hopProgress;
    const fy =
      0.22 + 1.06 * hopProgress + 0.62 * arc(hopProgress) + 0.22 * fWave + 0.04 * Math.sin(time * 3.8) * hopProgress;
    const fz = 0.22 * arc(hopProgress) + 0.1 * hopProgress;
    const leaping = hopProgress >= 0.28;

    frogPeek.visible = !leaping;
    frogLeap.visible = leaping;
    frogPeek.position.set(fx, fy, fz);
    frogPeek.rotation.set(-0.08, 0, 0.12 * hopProgress + 0.05 * Math.sin(time * 3.0), 'YXZ');

    frogLeap.position.set(fx, fy, fz);
    frogLeap.rotation.set(
      -0.06,
      0.14 * hopProgress,
      0.34 * (1 - hopProgress) - 0.14 * hopProgress + 0.06 * Math.sin(time * 3.6),
      'YXZ',
    );
    const activeFrog = leaping ? frogLeap : frogPeek;
    if (frogHandle.anchor.parent !== activeFrog) activeFrog.add(frogHandle.anchor);

    openBoot.position.set(0.08 * hopProgress, 0.08 * arc(hopProgress) + 0.22 * bWave, 0);
    openBoot.rotation.set(-0.09, 0, -0.14 - 0.24 * hopProgress + 0.24 * bWave, 'YXZ');

    splashPool.forEach((drop, i) => {
      const sz = 0.18 * hopProgress;
      const spreadX = (i - 2) * 0.26;
      drop.visible = hopProgress > 0.15;
      drop.position.set(
        -0.46 + spreadX * (0.6 + 0.65 * hopProgress),
        0.52 + (0.52 + (2 - Math.abs(i - 2)) * 0.2) * hopProgress + 0.05 * Math.sin(time * 5 + i),
        0.38,
      );
      drop.scale.set(sz, sz * 1.24, 1);
      drop.rotation.z = -spreadX * 0.7;
    });

    elephant.position.set(-0.14 * hopProgress, 0.12 * arc(hopProgress) + 0.24 * eWave, 0);
    elephant.rotation.set(-0.09, 0.12, 0.16 * hopProgress + 0.03 * Math.sin(time * 2.0) + 0.14 * eWave, 'YXZ');
  });
}

/** P6（index = 5, puddle-jump）：accordion-bridge 双连跳板水坑桥 + 小象与青蛙共跳漫天银白水花 */
function buildSpread6PuddleJump(set: ElephantDiorama, spread: SpreadSpec) {
  const bridge = set.mech('accordion-bridge');
  const elephantChar = spread.characters[0]!;
  const frogChar = spread.characters[1]!;
  const splashSpot = spread.hotspots[1]!;

  const { warmGlow, rain } = buildPorchBackdrop(set, {
    doorX: -1.86,
    doorZ: -1.24,
    skyVariant: 'rainbow',
    seed: 706,
    rainOpacity: 0.3,
  });

  const potLeft = set.card('purple-pot', { x: -2.4, z: -0.44, w: 0.94, h: 1.22, contact: 0.84 });
  const bushRight = set.card('hydrangea-bush', { x: 2.34, z: -0.46, w: 1.18, h: 1.32, contact: 1.02 });
  const rainbowGlow = set.tintedGlow(set.hinge(0, -1.1, 0.06, 1.3), 0, 0, 0, 3.6, AFTER_RAIN_GLOW);

  // 核心机关 accordion-bridge：6 节双连跳板水坑桥
  const bridgeBase = set.hinge(-1.12, 0.86, 0.12, 0.42);
  const foldCount = 6;
  const plankLen = 0.39;
  const lightPlank = paint(144, 260, (c) => {
    watercolorWash(c, 0, 0, 144, 260, ['#B6D8E8', '#8EB6CA', '#6F96AC'], 721);
    c.strokeStyle = PALETTE.bootYellow;
    c.lineWidth = 14;
    c.strokeRect(7, 7, 130, 246);
    c.strokeStyle = '#FFFDF5bb';
    c.lineWidth = 4;
    c.strokeRect(20, 20, 104, 220);
    grain(c, 0.05);
  });
  const deepPlank = paint(144, 260, (c) => {
    watercolorWash(c, 0, 0, 144, 260, ['#8CAEC1', '#698BA0', '#547386'], 733);
    c.strokeStyle = '#E5F4FA';
    c.lineWidth = 12;
    c.strokeRect(7, 7, 130, 246);
    c.fillStyle = PALETTE.bootYellow;
    for (const py of [42, 218]) {
      c.beginPath();
      c.arc(72, py, 14, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.05);
  });
  const planks = Array.from({ length: foldCount }, (_, i) => {
    const joint = pivot(bridgeBase, 0, 0, 0);
    set.card(i % 2 === 0 ? lightPlank : deepPlank, {
      parent: joint,
      x: plankLen / 2,
      z: 0,
      w: plankLen,
      h: 0.58,
      lean: -Math.PI / 2,
      rim: 0,
      duplex: true,
      thickness: 0.055,
    });
    return joint;
  });
  const bridgeHandle = set.bind(bridgeBase, bridge.id, bridge.label, [0.95, 0.08, 0.06]);

  const elephant = set.card('elephant-jump', {
    x: -1.28,
    z: 0.14,
    w: 1.66,
    h: 1.91,
    contact: 1.52,
    yaw: 0.08,
  });
  set.bind(elephant, elephantChar.id, elephantChar.name, [0, 0.58, 0], bridge.id);

  const frog = set.card('frog-leap', {
    x: 1.24,
    z: 0.18,
    w: 1.14,
    h: 1.1,
    contact: 0.92,
    yaw: -0.1,
  });
  set.bind(frog, frogChar.id, frogChar.name, [0, 0.52, 0], bridge.id);

  const splashStage = set.hinge(0, 0.24, 0.1);
  const burstLeft = set.card('puddle-splash', {
    parent: splashStage,
    x: -0.45,
    y: 0,
    z: 0,
    w: 1.62,
    h: 1.08,
    duplex: true,
    lean: 0,
  });
  const burstRight = set.card('puddle-splash', {
    parent: splashStage,
    x: 0.45,
    y: 0,
    z: 0.04,
    w: -1.62,
    h: 1.08,
    duplex: true,
    lean: 0,
  });
  const splashDrops = createParticlePool(set, splashStage, 8, drawWaterDroplet, 'p6-drop');

  const sideSplash = set.card('puddle-splash', {
    x: 1.84,
    z: 0.96,
    w: 1.06,
    h: 0.72,
    lean: -0.15,
  });
  set.bind(sideSplash, splashSpot.id, splashSpot.label, [0, 0.34, 0]);

  const fireSfx = createEdgeSfx(set, 'p6-splash');

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(bridge.id));
    fireSfx(open, p);
    const eWave = wave(elephantChar.id);
    const fWave = wave(frogChar.id);
    const sWave = wave(splashSpot.id);

    rain.mesh.position.set(0.04 * Math.sin(time * 1.2), -0.05 * ((time * 0.9) % 1), 0);
    warmGlow.material.opacity = 0.56 + 0.18 * p;
    rainbowGlow.material.opacity = 0.24 + 0.64 * p;

    let bx = 0;
    let by = 0;
    planks.forEach((joint, i) => {
      const foldAngle = (1 - p) * (i % 2 === 0 ? 1 : -1) * 0.76 + 0.28 * (1 - (2 * i) / (foldCount - 1));
      joint.position.set(bx, by, 0);
      joint.rotation.z = foldAngle;
      bx += plankLen * Math.cos(foldAngle);
      by += plankLen * Math.sin(foldAngle);
      if (i === 2) bridgeHandle.anchor.position.set(bx, by + 0.08, 0.06);
    });

    const leap = smoothstep(0.04, 0.96, p);
    const bounce = 0.06 * Math.sin(time * 4.2) * leap;
    elephant.position.set(
      0.32 * leap,
      0.56 * leap + 0.28 * arc(leap) + 0.28 * eWave + bounce,
      0.16 * leap,
    );
    elephant.rotation.set(
      -0.09 - 0.12 * leap,
      0.08,
      -0.14 * leap + 0.06 * Math.sin(time * 3.4) * leap + 0.16 * eWave,
      'YXZ',
    );

    frog.position.set(
      -0.34 * leap,
      0.64 * leap + 0.34 * arc(leap) + 0.34 * fWave - bounce,
      0.14 * leap,
    );
    frog.rotation.set(
      -0.09 - 0.1 * leap,
      -0.1,
      0.18 * leap - 0.08 * Math.sin(time * 3.8) * leap - 0.22 * fWave,
      'YXZ',
    );

    burstLeft.visible = leap > 0.04;
    burstRight.visible = leap > 0.04;
    burstLeft.position.set(-0.32 - 0.28 * leap, 0.18 * leap, 0);
    burstLeft.scale.set(0.45 + 1.38 * leap, 0.25 + 1.05 * leap, 0.025);
    burstLeft.rotation.set(-0.85 * (1 - leap), 0.22 * leap, 0.18 * leap, 'YXZ');

    burstRight.position.set(0.32 + 0.28 * leap, 0.18 * leap, 0.05);
    burstRight.scale.set(-(0.45 + 1.38 * leap), 0.25 + 1.05 * leap, 0.025);
    burstRight.rotation.set(-0.85 * (1 - leap), -0.22 * leap, -0.18 * leap, 'YXZ');

    splashDrops.forEach((drop, i) => {
      const theta = ((i + 0.5) / 8) * Math.PI;
      const radius = (0.72 + (i % 2) * 0.34) * leap;
      const sz = (0.18 + (i % 3) * 0.04) * leap;
      drop.visible = leap > 0.08;
      drop.position.set(
        Math.cos(theta) * radius * 1.35,
        0.25 + Math.sin(theta) * radius * 1.18 + 0.06 * Math.sin(time * 4.6 + i) * leap,
        0.22 + (i % 2) * 0.08,
      );
      drop.scale.set(sz, sz * 1.24, 1);
      drop.rotation.z = theta - Math.PI / 2;
    });

    potLeft.rotation.z = 0.03 * Math.sin(time * 2.2) + 0.08 * leap;
    bushRight.rotation.z = -0.03 * Math.sin(time * 2.0) - 0.08 * leap;
    const sidePop = 1 + 0.22 * sWave + 0.16 * leap;
    sideSplash.scale.set(1.06 * sidePop, 0.72 * sidePop, 0.025);
    sideSplash.position.set(0, 0.14 * sWave + 0.06 * leap, 0);
  });
}

// ---------------------------------------------------------------------------
// 模块导出：注册至 bookRegistry 的《Elephant's Rain Boots》完整 3D 机关书
// ---------------------------------------------------------------------------

export const elephantBoots: BookStageModule = {
  slug: 'elephant-boots',
  sheets: ELEPHANT_SHEETS,
  atlas: ELEPHANT_ATLAS,
  bindingTheme: {
    boardDark: '#476887',
    boardMid: '#6C95BA',
    boardLight: '#8CB3D4',
    ribbon: PALETTE.bootYellow,
  },
  audio: defaultBookAudio('elephant-boots'),

  planSpread(manifest: BookManifest, index: number) {
    const spread = manifest.spreads[index];
    const lighting =
      index === -1
        ? PAGE_LIGHTING.cover
        : index === 3
          ? PAGE_LIGHTING.warmPorch
          : index === 5
            ? PAGE_LIGHTING.afterRain
            : PAGE_LIGHTING.rainy;

    return {
      floor: 'lawn',
      sheets: ['sheet-1'],
      customEnvironment: true,
      lighting,
      groundBorder: { paper: '#EDF3F6', line: '#7A97A690' },
      paintGround: paintRainyDoorstepGround,
      spread,
      build(rawSet) {
        const set = rawSet as ElephantDiorama;
        if (!spread) {
          buildCover(set);
          return;
        }
        switch (index) {
          case 0:
            buildSpread1RainyDoorstep(set, spread);
            break;
          case 1:
            buildSpread2RightBoot(set, spread);
            break;
          case 2:
            buildSpread3TicklyLeft(set, spread);
            break;
          case 3:
            buildSpread4CroakingBoot(set, spread);
            break;
          case 4:
            buildSpread5FrogPop(set, spread);
            break;
          default:
            buildSpread6PuddleJump(set, spread);
            break;
        }
      },
    };
  },

  getCharacterDialogue(characterId: string, spreadIndex: number) {
    const [joyLine, curiousLine, frogLine] = voiceJson.dialogues;
    if (characterId.toLowerCase().includes('frog')) {
      return {
        line: frogLine?.text ?? "Ribbit, ribbit! Let's splash in the puddles together!",
        sfx: 'p4-croak',
      };
    }
    if (spreadIndex === 2 || spreadIndex === 3) {
      return {
        line: curiousLine?.text ?? 'Wait a minute! Why does my left boot go ribbit?',
        sfx: 'char-sfx',
      };
    }
    return {
      line: joyLine?.text ?? 'Yay, rain! I love my bright yellow boots!',
      sfx: 'char-sfx',
    };
  },
};
