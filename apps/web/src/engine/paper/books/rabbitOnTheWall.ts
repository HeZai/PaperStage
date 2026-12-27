import * as THREE from 'three/src/Three.Core.js';
import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import atlasJson from '../../../../public/paper/books/rabbit-on-the-wall/atlas.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, type PaperContext } from '../art.ts';
import {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type BookCharacterDialogue,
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
  randomSource,
  starryGlow,
  watercolorWash,
} from '../paint.ts';

type RabbitSprite = keyof typeof atlasJson.sprites;
type RabbitDiorama = Diorama<string>;

const SHEETS = sheetsFromAtlasJson(atlasJson);
const ATLAS = atlasFromJson(atlasJson);
const SHEET_KEYS = Object.keys(SHEETS);

/** 按图集真实像素宽高比计算 3D 纸片宽度，保证角色与道具绝不拉伸变形 */
function spriteWidth(key: RabbitSprite, height: number): number {
  return Number((height * atlasJson.sprites[key].aspect).toFixed(3));
}

/** 暖橙聚光与月光蓝光影剧场双温光照配置 */
const WARM_THEATRE_LIGHTING: BookLighting = {
  ambient: '#ffe8c2',
  key: '#ffd68a',
  duskAmbient: '#7390bc',
  duskKey: '#bfd4f7',
  ambientIntensity: 2.38,
  keyIntensity: 1.56,
};

const MOON_THEATRE_LIGHTING: BookLighting = {
  ambient: '#ffe5ba',
  key: '#ffd485',
  duskAmbient: '#6f8eb8',
  duskKey: '#c2d8fa',
  ambientIntensity: 2.32,
  keyIntensity: 1.52,
};

/** 暖橙聚光柔光晕色标（忠实 #12 色板 #FAC776 / #F8B962 / #DB934D） */
const AMBER_GLOW_STOPS: readonly [number, string][] = [
  [0, '#fff7ccfa'],
  [0.24, '#fac776cc'],
  [0.54, '#db934d68'],
  [1, '#db934d00'],
];

/** 皎洁银月蓝光晕色标（忠实 #12 月光蓝墙 #3F618F / #6683A8） */
const MOON_GLOW_STOPS: readonly [number, string][] = [
  [0, '#f4f9ffea'],
  [0.28, '#bed8f8a8'],
  [0.62, '#6683a845'],
  [1, '#3f618f00'],
];

/** 将墙面兔影纸片调整为柔和半透明暗棕手影（绝不呈现立体实体质感） */
function styleShadowCard(card: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>, tint = '#f2cfa3') {
  card.material.transparent = true;
  card.material.depthWrite = false;
  card.material.color.set(tint);
  card.renderOrder = 3;
}

/** 仅用于音效触发的无副作用上升沿检测器（不参与任何 3D 变换计算，保持零漂移） */
function createEdgeSfx(set: RabbitDiorama, sfxId: string, threshold = 0.5) {
  let triggered = false;
  return (open: number, progress: number) => {
    if (open === 1 && progress >= threshold && !triggered) {
      triggered = true;
      set.emitEffect(sfxId);
    } else if (progress < threshold * 0.5) {
      triggered = false;
    }
  };
}

// ============================================================================
// 油画棒 / 色粉质感程序化画布工具（卧室地板、暖橙光墙、月光夜墙、纸艺机关件）
// ============================================================================

/** 绘制具有油画棒/色粉温润肌理的卧室木地板与星星编织圆毯 */
function paintBedroomFloor(ctx: PaperContext, pageIndex: number, mode: 'warm' | 'dusk' | 'moon') {
  const rand = randomSource(701 + pageIndex * 31);
  const palettes = {
    warm: ['#b56c36', '#c77c3e', '#db934d', '#e8b36d'],
    dusk: ['#3c5478', '#4f688d', '#6d7f9c', '#8b8382'],
    moon: ['#263e60', '#335076', '#3f618f', '#4f6b94'],
  }[mode];

  watercolorWash(ctx, 0, 0, 1536, 1024, palettes, 120 + pageIndex * 19);

  // 柔和卧室木地板宽条纹与油画棒木纹笔触
  ctx.save();
  for (let row = 0; row < 9; row++) {
    const y = row * 116;
    ctx.fillStyle = mode === 'warm' ? '#7a421e28' : '#182b4440';
    ctx.fillRect(0, y, 1536, 4);
    for (let k = 0; k < 22; k++) {
      const px = rand() * 1536;
      const py = y + 12 + rand() * 94;
      ctx.strokeStyle =
        mode === 'warm'
          ? k % 2 === 0
            ? '#f8d28e33'
            : '#7a452328'
          : k % 2 === 0
            ? '#9bb8db24'
            : '#18304c33';
      ctx.lineWidth = 2 + rand() * 5;
      ctx.beginPath();
      ctx.moveTo(px - 80, py);
      ctx.quadraticCurveTo(px, py + (rand() - 0.5) * 14, px + 80, py);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 油画棒短笔触柔化地板
  impastoStrokes(
    ctx,
    0,
    0,
    1536,
    1024,
    mode === 'warm'
      ? ['#fac776', '#db934d', '#b86c36', '#f2d09a']
      : ['#6683a8', '#3f618f', '#2c6067', '#8aa6c9'],
    220,
    401 + pageIndex * 23,
    0.04,
  );

  // 中央床边编织椭圆地毯（青蓝星星被配色呼应暖橙边线）
  ctx.save();
  const cx = 768;
  const cy = 620;
  const rings: readonly [number, number, string][] =
    mode === 'warm'
      ? [
          [510, 255, '#6b442a52'],
          [490, 240, '#2c6067'],
          [448, 212, '#3d767d'],
          [416, 192, '#f2c266'],
          [392, 176, '#2c6067'],
        ]
      : [
          [510, 255, '#13253a66'],
          [490, 240, '#1e4a56'],
          [448, 212, '#2c6067'],
          [416, 192, '#7b9ec4'],
          [392, 176, '#224f5a'],
        ];
  for (const [rx, ry, col] of rings) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.strokeStyle = mode === 'warm' ? '#fae0a875' : '#b7d0ee55';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.ellipse(cx, cy, 432, 202, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 毯面小星星纹饰
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.25;
    const sx = cx + Math.cos(a) * 320;
    const sy = cy + Math.sin(a) * 130;
    ctx.fillStyle = mode === 'warm' ? '#fac77695' : '#d5e6fa75';
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 暖橙地光池（开灯页面呈现温暖台灯洒地光感）
  if (mode === 'warm') {
    const pool = ctx.createRadialGradient(768, 420, 40, 768, 420, 560);
    pool.addColorStop(0, '#fff2c266');
    pool.addColorStop(0.5, '#fac77638');
    pool.addColorStop(1, '#db934d00');
    ctx.fillStyle = pool;
    ctx.fillRect(0, 0, 1536, 1024);
  }
  ctx.restore();
}

/** 绘制圆拱纸艺墙面通用剪裁轮廓 */
function clipArchBackdrop(c: PaperContext) {
  c.beginPath();
  c.moveTo(0, 470);
  c.lineTo(0, 250);
  c.bezierCurveTo(0, 95, 165, 48, 300, 78);
  c.bezierCurveTo(415, -24, 685, -24, 800, 72);
  c.bezierCurveTo(945, 34, 1100, 110, 1100, 265);
  c.lineTo(1100, 470);
  c.closePath();
  c.clip();
}

/** 绘制卧室油画棒暖橙聚光壁面（#FAC776 / #F8B962 / #DB934D） */
function paintWarmWallBackdrop(spotX = 0.62, spotY = 0.48, spotR = 420, seed = 211) {
  return paint(1100, 470, (c) => {
    c.save();
    clipArchBackdrop(c);
    watercolorWash(c, 0, 0, 1100, 470, ['#b9743f', '#d58c49', '#e8af66', '#c68246'], seed);

    // 柔和油画棒暖橙圆光晕
    const gx = spotX * 1100;
    const gy = spotY * 470;
    const g = c.createRadialGradient(gx, gy, 24, gx, gy, spotR);
    g.addColorStop(0, '#fff4c8');
    g.addColorStop(0.32, '#fac776f0');
    g.addColorStop(0.68, '#f8b962b8');
    g.addColorStop(1, '#db934d00');
    c.fillStyle = g;
    c.fillRect(0, 0, 1100, 470);

    // 油画棒颗粒笔触与细腻色粉斜排线
    impastoStrokes(c, 0, 0, 1100, 355, ['#fac776', '#f8b962', '#db934d', '#f5dca4'], 260, seed + 7, 0.14);
    coloredPencilHatch(c, 0, 0, 1100, 355, ['#fff2c8', '#b76c35', '#e49f54'], 340, seed + 19, -0.32);

    // 卧室青蓝护墙板与暖木腰线
    c.fillStyle = '#2c6067';
    c.fillRect(0, 362, 1100, 110);
    c.fillStyle = '#214d54';
    for (let x = 32; x < 1100; x += 112) {
      c.fillRect(x, 384, 78, 86);
    }
    c.fillStyle = '#a46431';
    c.fillRect(0, 352, 1100, 14);
    c.fillStyle = '#f4d399';
    c.fillRect(0, 347, 1100, 6);
    c.restore();
    grain(c, 0.055);
  });
}

/** 绘制卧室关灯月光蓝夜墙（#3F618F / #4F6B94 / #6683A8 / 夜窗深青 #184A58） */
function paintMoonWallBackdrop(seed = 317) {
  return paint(1100, 470, (c) => {
    c.save();
    clipArchBackdrop(c);
    watercolorWash(c, 0, 0, 1100, 470, ['#29456d', '#3f618f', '#4f6b94', '#6683a8'], seed);

    // 左上角窗外投下的清冷月银斜光带
    const beam = c.createLinearGradient(120, 40, 740, 420);
    beam.addColorStop(0, '#c7def85c');
    beam.addColorStop(0.55, '#8cb1dc2c');
    beam.addColorStop(1, '#3f618f00');
    c.fillStyle = beam;
    c.beginPath();
    c.moveTo(85, 30);
    c.lineTo(395, 30);
    c.lineTo(840, 470);
    c.lineTo(290, 470);
    c.closePath();
    c.fill();

    impastoStrokes(c, 0, 0, 1100, 355, ['#3f618f', '#4f6b94', '#6683a8', '#8aa9ce'], 240, seed + 13, -0.18);
    coloredPencilHatch(c, 0, 0, 1100, 355, ['#b5cde8', '#2c486f', '#6683a8'], 320, seed + 29, -0.38);
    starryGlow(c, 1100, 320, 32, seed + 41, [240, 130, 260, '#cbe2ff55']);

    // 暗青蓝夜色护墙板
    c.fillStyle = '#184a58';
    c.fillRect(0, 362, 1100, 110);
    c.fillStyle = '#113742';
    for (let x = 32; x < 1100; x += 112) {
      c.fillRect(x, 384, 78, 86);
    }
    c.fillStyle = '#2d4d6d';
    c.fillRect(0, 352, 1100, 14);
    c.fillStyle = '#809fc4';
    c.fillRect(0, 347, 1100, 5);
    c.restore();
    grain(c, 0.055);
  });
}

/** 绘制与月光夜墙完全同波浪拱形轮廓的暖橙聚光叠层（严格裁剪在背板内，零溢出、零尖角） */
function paintWarmWallArchOverlay(spotX = 0.62, spotY = 0.56, spotR = 390, seed = 509) {
  return paint(1100, 470, (c) => {
    c.save();
    clipArchBackdrop(c);
    // 暖橙房间基调，完整覆盖墙体并在护墙板之上柔和过渡
    watercolorWash(c, 0, 0, 1100, 470, ['#a96535', '#cc8443', '#e6aa62', '#bd783e'], seed);
    const gx = spotX * 1100;
    const gy = spotY * 470;
    const g = c.createRadialGradient(gx, gy, 24, gx, gy, spotR);
    g.addColorStop(0, '#fff3c4');
    g.addColorStop(0.32, '#fac776f2');
    g.addColorStop(0.68, '#f8b962c0');
    g.addColorStop(1, '#db934d00');
    c.fillStyle = g;
    c.fillRect(0, 0, 1100, 470);
    impastoStrokes(c, 40, 40, 1020, 315, ['#fff0bc', '#fac776', '#f8b962', '#e49f54'], 180, seed + 7, 0.16);
    coloredPencilHatch(c, 40, 40, 1020, 315, ['#fff2c8', '#b76c35', '#e49f54'], 220, seed + 17, -0.3);
    // 同位青蓝护墙板（开灯后呈现暖光映照的温润青绿调）
    c.fillStyle = '#2f656b';
    c.fillRect(0, 362, 1100, 110);
    c.fillStyle = '#245258';
    for (let x = 32; x < 1100; x += 112) {
      c.fillRect(x, 384, 78, 86);
    }
    c.fillStyle = '#a46431';
    c.fillRect(0, 352, 1100, 14);
    c.fillStyle = '#f4d399';
    c.fillRect(0, 347, 1100, 6);
    c.restore();
    grain(c, 0.05);
  });
}

/** P1 下拉花灯拉链槽（竖向向下拉轨） */
function paintChainSlot() {
  return paint(120, 360, (c) => {
    c.beginPath();
    c.roundRect(10, 8, 100, 344, 48);
    c.clip();
    wood(c, '#c77634', 120, 360, 71);
    c.strokeStyle = '#fae0a8';
    c.lineWidth = 10;
    c.stroke();
    c.fillStyle = '#5c341d';
    c.beginPath();
    c.roundRect(42, 42, 36, 276, 18);
    c.fill();
    // 装饰金珠拉链线
    c.fillStyle = '#f2c266';
    for (let y = 56; y <= 298; y += 22) {
      c.beginPath();
      c.arc(60, y, 6, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.05);
  });
}

/** P1 下拉花灯小花金珠拉坠（带向下提示箭头） */
function paintLampPullBead() {
  return paint(196, 214, (c) => {
    const cx = 98;
    const cy = 106;
    // 六瓣暖橙小花底托
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      c.fillStyle = i % 2 === 0 ? '#f8b962' : '#f2c266';
      c.beginPath();
      c.arc(cx + Math.cos(a) * 46, cy + Math.sin(a) * 46, 36, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#db934d';
    c.beginPath();
    c.arc(cx, cy, 56, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#7e4420';
    c.lineWidth = 8;
    c.stroke();
    c.fillStyle = '#fff1be';
    c.beginPath();
    c.arc(cx, cy, 42, 0, Math.PI * 2);
    c.fill();
    // 向下拉动箭头
    c.strokeStyle = '#9c4c1f';
    c.lineWidth = 13;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(cx, cy - 22);
    c.lineTo(cx, cy + 20);
    c.moveTo(cx - 18, cy + 4);
    c.lineTo(cx, cy + 22);
    c.lineTo(cx + 18, cy + 4);
    c.stroke();
    grain(c, 0.05);
  });
}

/** P2 墙面光影剧场双翼折纸框翼片 */
function paintStageWing(rightSide: boolean) {
  return paint(210, 410, (c) => {
    if (rightSide) {
      c.translate(210, 0);
      c.scale(-1, 1);
    }
    c.beginPath();
    c.roundRect(8, 8, 194, 394, 24);
    c.clip();
    watercolorWash(c, 0, 0, 210, 410, ['#2c6067', '#387279', '#24525a'], 419);
    c.strokeStyle = '#f2c266';
    c.lineWidth = 10;
    c.strokeRect(20, 22, 168, 366);
    c.setLineDash([10, 8]);
    c.strokeStyle = '#fff0be';
    c.lineWidth = 4;
    c.strokeRect(34, 36, 140, 338);
    c.setLineDash([]);
    // 装饰金星纹
    for (const [sx, sy] of [
      [104, 108],
      [74, 205],
      [130, 294],
    ] as const) {
      c.fillStyle = '#fac776';
      c.beginPath();
      c.arc(sx, sy, 12, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.055);
  });
}

/** P3 向左移近台灯的光学距离滑轨（带向左指针与距离刻度） */
function paintDistanceRail() {
  return paint(560, 148, (c) => {
    c.beginPath();
    c.roundRect(4, 4, 552, 140, 66);
    c.clip();
    wood(c, '#c77634', 560, 148, 83);
    c.strokeStyle = '#fae1ab';
    c.lineWidth = 11;
    c.stroke();
    c.fillStyle = '#5c331c';
    c.beginPath();
    c.roundRect(54, 46, 452, 56, 28);
    c.fill();
    // 刻度光点（越靠近左端越大）
    for (let i = 0; i < 6; i++) {
      const x = 92 + i * 74;
      const r = 13 - i * 1.4;
      c.fillStyle = '#f8b962';
      c.beginPath();
      c.arc(x, 74, r, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.05);
  });
}

/** P3 向左滑动推块（绘出向左指向台灯的醒目暖金箭头） */
function paintLeftSliderKnob() {
  return paint(230, 198, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 198);
    g.addColorStop(0, '#ffe38d');
    g.addColorStop(0.58, '#f2b84b');
    g.addColorStop(1, '#db8832');
    c.beginPath();
    c.roundRect(10, 10, 210, 178, 72);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#7e431c';
    c.lineWidth = 10;
    c.stroke();
    c.strokeStyle = '#fff5cf';
    c.lineWidth = 4;
    c.setLineDash([8, 8]);
    c.beginPath();
    c.roundRect(24, 24, 182, 150, 58);
    c.stroke();
    c.setLineDash([]);
    // 向左大箭头
    c.strokeStyle = '#fffdf0';
    c.lineWidth = 20;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(156, 99);
    c.lineTo(74, 99);
    c.moveTo(108, 63);
    c.lineTo(72, 99);
    c.lineTo(108, 135);
    c.stroke();
    grain(c, 0.05);
  });
}

/** P3 柔和圆角光学投影光束扇（圆润右缘渐隐，绝无锐利尖角探出背板） */
function paintLightCone() {
  return paint(460, 300, (c) => {
    const g = c.createLinearGradient(12, 150, 440, 150);
    g.addColorStop(0, '#fff2bc8c');
    g.addColorStop(0.52, '#fac77648');
    g.addColorStop(0.86, '#f8b96218');
    g.addColorStop(1, '#db934d00');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(12, 128);
    c.quadraticCurveTo(220, 72, 418, 48);
    c.quadraticCurveTo(446, 150, 418, 252);
    c.quadraticCurveTo(220, 228, 12, 172);
    c.closePath();
    c.fill();
  });
}

/** P4 光学变焦 4 格油画棒转盘（大兔影 → 小兔影聚焦刻度） */
function paintOpticalZoomWheel() {
  return paint(460, 460, (c) => {
    c.translate(230, 230);
    c.beginPath();
    c.arc(0, 0, 224, 0, Math.PI * 2);
    c.fillStyle = '#8d5329';
    c.fill();

    const segColors = ['#fac776', '#2c6067', '#f8b962', '#3f618f'];
    for (let k = 0; k < 4; k++) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 212, -Math.PI * 0.75, -Math.PI * 0.25);
      c.closePath();
      c.fillStyle = segColors[k]!;
      c.fill();

      // 扇面徽章圆与渐缩兔耳剪影图标
      c.save();
      c.translate(0, -138);
      c.fillStyle = '#fff2d0';
      c.beginPath();
      c.arc(0, 0, 52, 0, Math.PI * 2);
      c.fill();
      const s = [1.05, 0.82, 0.6, 0.44][k]!;
      c.scale(s, s);
      c.fillStyle = '#5a4234';
      // 兔耳剪影图标（纯剪影无五官）
      c.beginPath();
      c.ellipse(-11, -18, 7, 22, -0.18, 0, Math.PI * 2);
      c.ellipse(11, -18, 7, 22, 0.18, 0, Math.PI * 2);
      c.arc(0, 10, 18, 0, Math.PI * 2);
      c.fill();
      c.restore();

      c.rotate(Math.PI / 2);
    }

    c.strokeStyle = '#fff5cc';
    c.lineWidth = 5;
    c.setLineDash([12, 10]);
    c.beginPath();
    c.arc(0, 0, 200, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);

    // 中心黄铜铆钉
    for (const [r, col] of [
      [44, '#7d4720'],
      [35, '#fce19e'],
      [25, '#db934d'],
      [11, '#fff6ce'],
    ] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
    }
    c.resetTransform();
    grain(c, 0.055);
  });
}

/** P4 转盘黄铜指示拨针 */
function paintWheelPointer() {
  return paint(120, 150, (c) => {
    c.fillStyle = '#f2c266';
    c.strokeStyle = '#7b431c';
    c.lineWidth = 9;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(60, 140);
    c.lineTo(18, 66);
    c.arc(60, 54, 44, Math.PI - 0.25, 0.25);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = '#fff4c4';
    c.beginPath();
    c.arc(60, 52, 18, 0, Math.PI * 2);
    c.fill();
    grain(c, 0.05);
  });
}

/** P5 顶部铰接夜窗帘翻折页（合上暖橙室内帘，翻开透出蓝月夜窗） */
function paintCurtainFlap() {
  return paint(340, 320, (c) => {
    c.beginPath();
    c.roundRect(6, 6, 328, 308, 18);
    c.clip();
    watercolorWash(c, 0, 0, 340, 320, ['#d99e4b', '#c77e39', '#a6622c'], 613);
    // 窗帘垂直褶皱纹理
    for (let x = 24; x < 330; x += 48) {
      c.fillStyle = '#fff0be2c';
      c.fillRect(x, 0, 18, 320);
      c.fillStyle = '#6f3d1d2e';
      c.fillRect(x + 22, 0, 12, 320);
    }
    // 顶部青蓝星星帘头与流苏边
    c.fillStyle = '#2c6067';
    c.fillRect(0, 0, 340, 52);
    c.fillStyle = '#f2c266';
    for (let x = 28; x < 330; x += 46) {
      c.beginPath();
      c.arc(x, 26, 7, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#f2c266';
    c.fillRect(0, 290, 340, 16);
    grain(c, 0.055);
  });
}

/** P6 四连杆平行盒立体木床架前挡板 */
function paintBedFrameFront() {
  return paint(740, 220, (c) => {
    c.beginPath();
    c.roundRect(6, 8, 728, 206, 22);
    c.clip();
    wood(c, '#b76e37', 740, 220, 911);
    c.fillStyle = '#7e4821';
    c.fillRect(0, 0, 740, 28);
    c.fillStyle = '#f2c266';
    c.fillRect(22, 10, 696, 8);
    // 青蓝星星装饰嵌板
    c.fillStyle = '#2c6067';
    c.beginPath();
    c.roundRect(38, 46, 664, 134, 16);
    c.fill();
    c.strokeStyle = '#f2c266';
    c.lineWidth = 6;
    c.stroke();
    for (let i = 0; i < 7; i++) {
      c.fillStyle = '#fac776';
      c.beginPath();
      c.arc(110 + i * 86, 113, 12, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.05);
  });
}

/** P6 四连杆床褥暖米床单顶板 */
function paintBedSheetDeck() {
  return paint(720, 260, (c) => {
    c.beginPath();
    c.roundRect(6, 6, 708, 248, 22);
    c.clip();
    watercolorWash(c, 0, 0, 720, 260, ['#f4e2bc', '#e8cf9f', '#dbc08c'], 977);
    c.strokeStyle = '#2c606766';
    c.lineWidth = 6;
    c.setLineDash([14, 10]);
    c.strokeRect(20, 20, 680, 220);
    c.setLineDash([]);
    grain(c, 0.05);
  });
}

/** P6 温馨圆拱暖木床头板（托衬枕头与熟睡女孩） */
function paintBedHeadboard() {
  return paint(540, 320, (c) => {
    c.beginPath();
    c.moveTo(14, 314);
    c.lineTo(14, 106);
    c.quadraticCurveTo(270, 6, 526, 106);
    c.lineTo(526, 314);
    c.closePath();
    c.clip();
    wood(c, '#9a582b', 540, 320, 941);
    c.strokeStyle = '#e8be78';
    c.lineWidth = 10;
    c.stroke();
    c.fillStyle = '#2c6067';
    c.beginPath();
    c.roundRect(42, 118, 456, 160, 20);
    c.fill();
    c.strokeStyle = '#f2c266';
    c.lineWidth = 5;
    c.stroke();
    grain(c, 0.05);
  });
}

// ============================================================================
// 封面 + 6 页独立 3D“光影剧场”场景构建函数
// ============================================================================

/** 封面（index = -1）：深青夜墙前亮起一轮暖橙花灯晕，黄兔睡衣女孩举手投出长耳暗棕大兔影 */
function buildCover(set: RabbitDiorama) {
  set.dusk = 0.24;

  // 卧室月蓝夜墙 + 严格同波浪拱形裁剪的暖橙聚光叠层（零溢出、零尖角）
  set.card(paintMoonWallBackdrop(107), {
    x: 0,
    z: -1.78,
    w: 5.82,
    h: 2.38,
    rim: 1,
    shadow: false,
  });

  const spotHolder = set.hinge(0, -1.75, 0.02, 0.01);
  const spotOverlay = set.card(paintWarmWallArchOverlay(0.68, 0.56, 365, 503), {
    parent: spotHolder,
    x: 0,
    y: 0,
    z: 0,
    w: 5.76,
    h: 2.34,
    lean: 0,
    rim: 0,
    shadow: false,
    thickness: 0.006,
  });
  spotOverlay.material.transparent = true;
  spotOverlay.material.depthWrite = false;
  spotOverlay.material.opacity = 0.72;

  // 左上角圆月夜窗 + 星星云挂件
  const moonWin = set.card('moon-window', {
    x: -1.72,
    z: -1.52,
    y: 0.88,
    w: spriteWidth('moon-window', 1.06),
    h: 1.06,
    lean: -0.02,
    shadow: false,
  });
  const moonGlow = set.tintedGlow(moonWin, 0, 0.52, 0.78, 1.32, MOON_GLOW_STOPS);
  set.card('plush-stars', {
    x: -0.25,
    z: -1.42,
    y: 1.44,
    w: spriteWidth('plush-stars', 0.64),
    h: 0.64,
    lean: -0.03,
    shadow: false,
  });

  // 墙面暗棕长耳大兔影（柔和剪影、绝非真兔）
  const shadowBase = set.hinge(1.32, -1.36, 0.06, 0.2);
  const shadowGlow = set.tintedGlow(shadowBase, 0, 0.78, -0.04, 1.85, AMBER_GLOW_STOPS);
  const shadowRabbit = set.card('shadow-rabbit', {
    parent: shadowBase,
    x: 0,
    y: 0,
    z: 0.04,
    w: spriteWidth('shadow-rabbit', 1.68),
    h: 1.68,
    lean: 0,
    rim: 0,
    shadow: false,
    thickness: 0.006,
  });
  styleShadowCard(shadowRabbit);
  set.bind(shadowBase, 'cover-rabbit', 'Shadow rabbit on the wall', [0, 0.86, 0.06]);

  // 左侧床头柜与亮着的暖橙小花台灯
  const lampGroup = set.hinge(-1.62, 0.16, 0.1);
  set.card('nightstand', {
    parent: lampGroup,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('nightstand', 0.88),
    h: 0.88,
    lean: -0.06,
    contact: 0.95,
  });
  const lampOn = set.card('lamp-on', {
    parent: lampGroup,
    x: 0.02,
    y: 0.72,
    z: 0.06,
    w: spriteWidth('lamp-on', 0.96),
    h: 0.96,
    lean: -0.05,
  });
  const lampGlow = set.tintedGlow(lampOn, 0, 0.56, 0.78, 1.55, AMBER_GLOW_STOPS);
  set.bind(lampGroup, 'cover-lamp', 'Glowing flower lamp', [0, 0.96, 0.1]);

  // 中景女孩背影与竖起兔耳的小手
  const girlGroup = set.hinge(-0.14, 0.62, 0.13);
  const girl = set.card('girl-back', {
    parent: girlGroup,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('girl-back', 1.56),
    h: 1.56,
    contact: 1.35,
  });
  const hand = set.card('hand-rabbit', {
    parent: girlGroup,
    x: 0.54,
    y: 0.72,
    z: -0.14,
    w: spriteWidth('hand-rabbit', 0.66),
    h: 0.66,
    lean: -0.04,
  });
  set.bind(girlGroup, 'cover-girl', 'Girl making hand shadows', [0, 0.8, 0.06]);

  // 前景床边枕头与青蓝星星被角
  set.card('pillow-plush', {
    x: -1.96,
    z: 1.12,
    w: spriteWidth('pillow-plush', 0.62),
    h: 0.62,
    yaw: 0.14,
    contact: 0.85,
  });
  set.card('star-quilt', {
    x: 1.48,
    z: 1.06,
    w: spriteWidth('star-quilt', 0.78),
    h: 0.78,
    yaw: -0.12,
    contact: 1.15,
  });

  // 4 枚微光星芒
  const motes = Array.from({ length: 4 }, (_, i) =>
    set.card(sparkle('#fac776'), {
      x: -0.55 + i * 0.72,
      z: -0.65 + (i % 2) * 0.35,
      y: 1.38 + (i % 2) * 0.22,
      w: 0.11,
      h: 0.11,
      rim: 0,
      shadow: false,
    }),
  );

  set.update(({ time, wave }) => {
    const hopRabbit = wave('cover-rabbit');
    const pulseLamp = wave('cover-lamp');
    const cheerGirl = wave('cover-girl');

    lampGlow.material.opacity = clamp01(0.66 + 0.1 * Math.sin(time * 2.4) + 0.22 * pulseLamp);
    shadowGlow.material.opacity = clamp01(0.64 + 0.08 * Math.sin(time * 2.1) + 0.2 * pulseLamp);
    moonGlow.material.opacity = 0.5 + 0.08 * Math.cos(time * 1.6);

    lampOn.rotation.z = Math.sin(time * 1.4) * 0.015 + pulseLamp * 0.14;
    girl.position.y = cheerGirl * 0.2;
    girl.rotation.z = Math.sin(time * 1.5) * 0.022 + cheerGirl * 0.1;

    hand.position.y = 0.72 + Math.sin(time * 2.3) * 0.045 + cheerGirl * 0.18 + hopRabbit * 0.14;
    hand.rotation.z = -0.1 + Math.sin(time * 2.6) * 0.08 + hopRabbit * 0.22;

    shadowRabbit.position.y = Math.abs(Math.sin(time * 2.2)) * 0.09 + hopRabbit * 0.34;
    shadowRabbit.rotation.z = Math.sin(time * 2.1) * 0.045 + hopRabbit * 0.16;
    shadowRabbit.material.opacity = 0.86;

    motes.forEach((mote, i) => {
      const s = 0.095 + 0.03 * Math.sin(time * 2.8 + i * 1.4);
      mote.scale.set(s, s, 0.008);
      mote.position.y = Math.sin(time * 1.7 + i) * 0.06;
      mote.rotation.z = Math.sin(time * 1.5 + i) * 0.3;
    });
  });
}

/** P1 `lamp-click`：下拉小花台灯拉链，卧室从冷蓝暮色瞬间绽放暖橙聚光墙晕 */
function buildSpread1LampClick(set: RabbitDiorama) {
  const pullMech = set.mech('pull-tab');
  const girlSpec = set.spread!.characters[0]!;
  const quiltSpot = set.spread!.hotspots[1]!;

  // 蓝调卧室夜墙 + 严格同波浪拱形轮廓裁剪的暖橙聚光墙叠层（绝不冲出背板轮廓）
  set.card(paintMoonWallBackdrop(211), {
    x: 0,
    z: -1.78,
    w: 5.82,
    h: 2.38,
    rim: 1,
    shadow: false,
  });

  const warmWallHolder = set.hinge(0, -1.75, 0.02, 0.01);
  const warmSpot = set.card(paintWarmWallArchOverlay(0.66, 0.56, 420, 521), {
    parent: warmWallHolder,
    x: 0,
    y: 0,
    z: 0,
    w: 5.76,
    h: 2.34,
    lean: 0,
    rim: 0,
    shadow: false,
    thickness: 0.006,
  });
  warmSpot.material.transparent = true;
  warmSpot.material.depthWrite = false;
  // 墙面聚光柔晕严格收束在波浪背板高拱轮廓内部（中心 y=1.02, size=1.95 -> 顶部 1.99 < 2.38）
  const wallBigGlow = set.tintedGlow(warmWallHolder, 0.62, 1.02, 0.04, 1.95, AMBER_GLOW_STOPS);

  // 左上角夜窗与暖星星挂件
  const moonWin = set.card('moon-window', {
    x: -1.76,
    z: -1.52,
    y: 0.88,
    w: spriteWidth('moon-window', 1.02),
    h: 1.02,
    lean: -0.02,
    shadow: false,
  });
  const moonHalo = set.tintedGlow(moonWin, 0, 0.5, 0.78, 1.26, MOON_GLOW_STOPS);
  const starsMob = set.card('plush-stars', {
    x: -0.18,
    z: -1.36,
    y: 1.44,
    w: spriteWidth('plush-stars', 0.66),
    h: 0.66,
    lean: -0.03,
    shadow: false,
  });

  // 左侧女孩（正面惊喜仰望花灯）
  const girl = set.card('girl-front', {
    x: -1.45,
    z: 0.56,
    w: spriteWidth('girl-front', 1.48),
    h: 1.48,
    yaw: 0.1,
    contact: 1.28,
  });
  set.bind(girl, girlSpec.id, girlSpec.name, [0, 0.78, 0.04]);

  // 中下床边枕头与青蓝星星棉被（独立可点热区 hs-s1-quilt）
  set.card('pillow-plush', {
    x: -0.78,
    z: 0.14,
    w: spriteWidth('pillow-plush', 0.58),
    h: 0.58,
    contact: 0.76,
  });
  const quilt = set.card('star-quilt', {
    x: -0.05,
    z: 0.96,
    w: spriteWidth('star-quilt', 0.86),
    h: 0.86,
    yaw: -0.04,
    contact: 1.24,
  });
  set.bind(quilt, quiltSpot.id, quiltSpot.label, [0, 0.42, 0.04]);

  // 右侧床头柜 + 可切换 lamp-off / lamp-on + 竖向向下拉链机关 (pull-tab down)
  const lampStand = set.hinge(1.55, 0.14, 0.1);
  set.card('nightstand', {
    parent: lampStand,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('nightstand', 0.92),
    h: 0.92,
    lean: -0.05,
    contact: 1.0,
  });
  const lampOff = set.card('lamp-off', {
    parent: lampStand,
    x: -0.04,
    y: 0.74,
    z: 0.06,
    w: spriteWidth('lamp-off', 1.02),
    h: 1.02,
    lean: -0.04,
  });
  const lampOn = set.card('lamp-on', {
    parent: lampStand,
    x: -0.04,
    y: 0.74,
    z: 0.07,
    w: spriteWidth('lamp-on', 1.02),
    h: 1.02,
    lean: -0.04,
  });
  const lampGlow = set.tintedGlow(lampOn, 0, 0.56, 0.8, 1.62, AMBER_GLOW_STOPS);

  // 竖向拉链轨道槽与小花金珠拉坠
  const chainSlot = set.card(paintChainSlot(), {
    parent: lampStand,
    x: 0.44,
    y: 0.34,
    z: 0.22,
    w: 0.3,
    h: 0.92,
    lean: -0.05,
    rim: 1,
    thickness: 0.02,
  });
  const chainKnob = pivot(lampStand, 0.44, 1.02, 0.28);
  set.card(paintLampPullBead(), {
    parent: chainKnob,
    x: 0,
    y: -0.22,
    z: 0,
    w: 0.44,
    h: 0.46,
    lean: -0.05,
    rim: 2,
    thickness: 0.036,
  });
  lampStand.userData.handle = pullMech.id;
  chainSlot.userData.handle = pullMech.id;
  set.bind(chainKnob, pullMech.id, pullMech.label, [0, 0, 0.04]);

  // 开灯后浮现的 5 枚暖金粉尘星芒
  const dust = Array.from({ length: 5 }, (_, i) =>
    set.card(sparkle('#fac776'), {
      x: -0.55 + i * 0.56,
      z: -0.95 + (i % 2) * 0.36,
      y: 0.95 + (i % 3) * 0.24,
      w: 0.13,
      h: 0.13,
      rim: 0,
      shadow: false,
    }),
  );

  const emitLampOn = createEdgeSfx(set, 'p1-lamp-on', 0.48);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(pullMech.id));
    const lit = smoothstep(0.28, 0.92, p);
    emitLampOn(open, p);

    // 卧室冷暖光影实时插值（关灯冷蓝 dusk=0.88 -> 开灯暖橙 dusk=0.06）
    set.dusk = 0.88 - 0.82 * lit;

    // 向下拉动小花灯链
    chainKnob.position.y = 1.02 - p * pullMech.travelDistance;
    chainKnob.rotation.z = Math.sin(time * 2.2) * 0.04 + wave(pullMech.id) * 0.18;

    const isOn = p >= 0.42;
    lampOff.visible = !isOn;
    lampOn.visible = isOn;
    lampOn.rotation.z = arc(lit) * 0.09 + Math.sin(time * 1.9) * 0.014;
    lampGlow.material.opacity = isOn ? clamp01(0.72 * lit + 0.1 * Math.sin(time * 3.1) + 0.16) : 0;

    // 与背板严丝合缝的暖橙墙面聚光层丝滑点亮（不缩放超界、零边缘溢出）
    warmSpot.visible = lit > 0.02;
    warmSpot.material.opacity = 0.96 * lit;
    wallBigGlow.material.opacity = 0.72 * lit * (0.93 + 0.07 * Math.sin(time * 2.6));
    moonHalo.material.opacity = (1 - lit * 0.72) * (0.58 + 0.08 * Math.cos(time * 1.8));

    starsMob.rotation.z = Math.sin(time * 1.4) * 0.045;
    girl.position.y = wave(girlSpec.id) * 0.24 + arc(lit) * 0.18;
    girl.rotation.z = Math.sin(time * 1.7) * 0.02 + lit * 0.055 + wave(girlSpec.id) * 0.12;
    quilt.position.y = wave(quiltSpot.id) * 0.18;
    quilt.rotation.z = -wave(quiltSpot.id) * 0.08;

    dust.forEach((star, i) => {
      const size = lit * (0.095 + 0.045 * Math.sin(time * 3.1 + i * 1.3));
      star.visible = size > 0.015;
      star.scale.set(size, size, 0.01);
      star.position.y = Math.sin(time * 1.9 + i) * 0.09 + lit * 0.12;
      star.rotation.z = Math.cos(time * 1.6 + i) * 0.35;
    });
  });
}

/** P2 `shadow-hop`：v-fold 墙面弹出跳动长耳兔影 + 女孩越肩竖兔耳手势 */
function buildSpread2ShadowHop(set: RabbitDiorama) {
  const vfold = set.mech('v-fold');
  const girlSpec = set.spread!.characters[0]!;
  const lampSpot = set.spread!.hotspots[1]!;

  set.dusk = 0.08;

  // 暖橙聚光墙面
  set.card(paintWarmWallBackdrop(0.66, 0.46, 440, 223), {
    x: 0,
    z: -1.78,
    w: 5.82,
    h: 2.38,
    rim: 1,
    shadow: false,
  });

  // 左侧床头柜与暖橙台灯（可点热区 hs-s2-lamp）
  const lampGroup = set.hinge(-1.75, 0.2, 0.09);
  set.card('nightstand', {
    parent: lampGroup,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('nightstand', 0.88),
    h: 0.88,
    contact: 0.92,
  });
  const lampOn = set.card('lamp-on', {
    parent: lampGroup,
    x: 0.02,
    y: 0.72,
    z: 0.06,
    w: spriteWidth('lamp-on', 0.98),
    h: 0.98,
    lean: -0.04,
  });
  const lampGlow = set.tintedGlow(lampOn, 0, 0.62, 0.8, 2.35, AMBER_GLOW_STOPS);
  set.bind(lampGroup, lampSpot.id, lampSpot.label, [0, 0.95, 0.08]);

  // 右侧墙面 v-fold 纸艺光影幕框与暗棕长耳兔影
  const stageBase = set.hinge(1.25, -0.82, 0.06, 0.06);
  const leftWingPivot = pivot(stageBase, -0.84, 0.14, 0.05);
  set.card(paintStageWing(false), {
    parent: leftWingPivot,
    x: 0.34,
    y: 0,
    z: 0,
    w: 0.68,
    h: 1.48,
    lean: 0,
    duplex: true,
    rim: 1,
  });
  const rightWingPivot = pivot(stageBase, 0.84, 0.14, 0.05);
  set.card(paintStageWing(true), {
    parent: rightWingPivot,
    x: -0.34,
    y: 0,
    z: 0,
    w: 0.68,
    h: 1.48,
    lean: 0,
    duplex: true,
    rim: 1,
  });

  // 弹出舞台内的暖橙光池与暗棕兔影（绝非真兔，光晕严格收束在波浪背板内）
  const wallSpotlight = set.tintedGlow(stageBase, 0, 0.92, -0.08, 1.95, AMBER_GLOW_STOPS);
  const rabbitPivot = pivot(stageBase, 0, 0.22, -0.02);
  const shadowRabbit = set.card('shadow-rabbit', {
    parent: rabbitPivot,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('shadow-rabbit', 1.66),
    h: 1.66,
    lean: 0,
    rim: 0,
    shadow: false,
    thickness: 0.006,
  });
  styleShadowCard(shadowRabbit);
  set.bind(stageBase, vfold.id, vfold.label, [0, 1.06, 0.1]);

  // 前中左女孩越肩背影 + 随机关抬起并摇耳的 hand-rabbit
  const girlGroup = set.hinge(-0.25, 0.82, 0.13);
  const girl = set.card('girl-back', {
    parent: girlGroup,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('girl-back', 1.46),
    h: 1.46,
    contact: 1.25,
  });
  const hand = set.card('hand-rabbit', {
    parent: girlGroup,
    x: 0.56,
    y: 0.42,
    z: -0.18,
    w: spriteWidth('hand-rabbit', 0.68),
    h: 0.68,
    lean: -0.04,
  });
  set.bind(girlGroup, girlSpec.id, girlSpec.name, [0, 0.72, 0.06]);

  // 前景床角枕头
  set.card('pillow-plush', {
    x: -1.72,
    z: 1.2,
    w: spriteWidth('pillow-plush', 0.58),
    h: 0.58,
    yaw: 0.16,
    contact: 0.78,
  });

  // 4 枚暖橙跳跃星芒
  const sparks = Array.from({ length: 4 }, (_, i) =>
    set.card(sparkle('#fac776'), {
      x: 0.72 + i * 0.36,
      z: -0.74,
      y: 1.44 + (i % 2) * 0.24,
      w: 0.12,
      h: 0.12,
      rim: 0,
      shadow: false,
    }),
  );

  const emitHop = createEdgeSfx(set, 'p2-shadow-hop', 0.5);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(vfold.id));
    const pop = smoothstep(0.12, 0.95, p);
    emitHop(open, p);

    // 双翼纸艺门扉敞开，墙面暖橙聚光在背板范围内舒展
    leftWingPivot.rotation.y = -p * 2.05;
    rightWingPivot.rotation.y = p * 2.05;
    wallSpotlight.material.opacity = 0.28 + 0.64 * pop;
    wallSpotlight.scale.set(1.55 + 0.6 * pop, 1.55 + 0.6 * pop, 1);

    // 暗棕兔影顺势弹跃而出，落地后持续轻快小跳摇耳
    const idleHop = pop * Math.abs(Math.sin(time * 3.1)) * 0.18;
    const scalePop = 0.15 + 0.85 * pop;
    rabbitPivot.visible = pop > 0.04;
    rabbitPivot.position.y = 0.16 + arc(pop) * 0.32 + idleHop;
    rabbitPivot.rotation.x = -(1 - pop) * 1.15;
    rabbitPivot.rotation.z = Math.sin(time * 3.1) * 0.08 * pop;
    rabbitPivot.scale.set(scalePop, scalePop, 1);
    shadowRabbit.material.opacity = 0.88 * pop;

    // 女孩举起竖兔耳小手
    const girlBounce = wave(girlSpec.id);
    girl.position.y = girlBounce * 0.2;
    girl.rotation.z = Math.sin(time * 1.6) * 0.02 + pop * 0.05 + girlBounce * 0.1;
    hand.position.y = 0.34 + 0.56 * pop + idleHop * 0.35 + girlBounce * 0.14;
    hand.position.x = 0.44 + 0.2 * pop;
    hand.rotation.z = -0.35 + 0.28 * pop + Math.sin(time * 3.1) * 0.09 * pop;

    const lampTap = wave(lampSpot.id);
    lampOn.rotation.z = lampTap * 0.14;
    lampGlow.material.opacity = clamp01(0.7 + 0.08 * Math.sin(time * 2.5) + 0.22 * lampTap);

    sparks.forEach((s, i) => {
      const sz = pop * (0.09 + 0.045 * Math.sin(time * 3.8 + i * 1.5));
      s.visible = sz > 0.015;
      s.scale.set(sz, sz, 0.008);
      s.position.y = Math.sin(time * 2.4 + i) * 0.12 * pop;
      s.rotation.z = Math.sin(time * 2 + i) * 0.4;
    });
  });
}

/** P3 `big-rabbit`：向左滑动小手移近台灯，墙面暗棕兔影按光学几何放大至 2.2x */
function buildSpread3BigRabbit(set: RabbitDiorama) {
  const pullMech = set.mech('pull-tab');
  const girlSpec = set.spread!.characters[0]!;
  const lampSpot = set.spread!.hotspots[1]!;

  set.dusk = 0.06;

  // 暖橙油画棒聚光背景墙
  set.card(paintWarmWallBackdrop(0.56, 0.52, 470, 239), {
    x: 0,
    z: -1.78,
    w: 5.82,
    h: 2.38,
    rim: 1,
    shadow: false,
  });

  // 上方星星挂饰（略收低确保完整在波浪背板右上拱内）
  set.card('plush-stars', {
    x: 1.88,
    z: -1.48,
    y: 1.28,
    w: spriteWidth('plush-stars', 0.6),
    h: 0.6,
    lean: -0.03,
    shadow: false,
  });

  // 左侧床头柜与发光小花台灯（热区 hs-s3-lamp）
  const lampGroup = set.hinge(-1.85, 0.18, 0.09);
  set.card('nightstand', {
    parent: lampGroup,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('nightstand', 0.88),
    h: 0.88,
    contact: 0.92,
  });
  const lampOn = set.card('lamp-on', {
    parent: lampGroup,
    x: 0.04,
    y: 0.72,
    z: 0.06,
    w: spriteWidth('lamp-on', 1.0),
    h: 1.0,
    lean: -0.04,
  });
  const lampGlow = set.tintedGlow(lampOn, 0.06, 0.56, 0.78, 1.58, AMBER_GLOW_STOPS);
  set.bind(lampGroup, lampSpot.id, lampSpot.label, [0, 1.02, 0.08]);

  // 柔和光学投影光束扇（完整收束在背板中央高拱内，右侧与顶部绝不探出波浪凹口）
  const beamHolder = set.hinge(-1.44, -0.78, 0.06, 0.24);
  const lightCone = set.card(paintLightCone(), {
    parent: beamHolder,
    x: 0.98,
    y: 0.12,
    z: 0,
    w: 1.98,
    h: 0.92,
    lean: 0,
    rim: 0,
    shadow: false,
    thickness: 0.005,
  });
  lightCone.material.transparent = true;
  lightCone.material.depthWrite = false;
  lightCone.material.opacity = 0.52;

  // 墙面巨型放大暗棕兔影（居中偏右处于最高拱下，基高 0.94 -> 放大 2.18x 至 2.05！）
  const shadowBase = set.hinge(0.54, -1.34, 0.05, 0.08);
  const shadowGlow = set.tintedGlow(shadowBase, 0, 0.96, -0.05, 1.75, AMBER_GLOW_STOPS);
  const shadowPivot = pivot(shadowBase, 0, 0, 0.04);
  const shadowRabbit = set.card('shadow-rabbit', {
    parent: shadowPivot,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('shadow-rabbit', 0.94),
    h: 0.94,
    lean: 0,
    rim: 0,
    shadow: false,
    thickness: 0.006,
  });
  styleShadowCard(shadowRabbit);
  // 点击墙上巨兔也可直接拉动滑轨
  shadowBase.userData.handle = pullMech.id;

  // 底部向左滑动的光学距离滑轨 + 承托 hand-rabbit 的滑块 (pull-tab left)
  const railFrame = set.hinge(0.22, 0.76, 0.14, 0.22);
  const railBoard = set.card(paintDistanceRail(), {
    parent: railFrame,
    x: -pullMech.travelDistance * 0.5,
    y: -0.08,
    z: 0,
    w: pullMech.travelDistance + 0.78,
    h: 0.36,
    lean: -0.78,
    rim: 2,
  });
  railBoard.userData.handle = pullMech.id;

  const slider = pivot(railFrame, 0, 0.04, 0.06);
  set.card(paintLeftSliderKnob(), {
    parent: slider,
    x: 0,
    y: -0.04,
    z: 0,
    w: 0.56,
    h: 0.44,
    lean: -0.72,
    rim: 2,
    thickness: 0.042,
  });
  const handOnRail = set.card('hand-rabbit', {
    parent: slider,
    x: 0,
    y: 0.24,
    z: -0.1,
    w: spriteWidth('hand-rabbit', 0.84),
    h: 0.84,
    lean: -0.04,
    contact: 0,
  });
  set.bind(slider, pullMech.id, pullMech.label, [0, 0.2, 0.06]);

  // 右侧仰望巨型兔影的女孩
  const girl = set.card('girl-back', {
    x: 1.62,
    z: 0.62,
    w: -spriteWidth('girl-back', 1.46),
    h: 1.46,
    yaw: -0.08,
    contact: 1.26,
  });
  set.bind(girl, girlSpec.id, girlSpec.name, [0, 0.82, 0.04]);

  const emitBig = createEdgeSfx(set, 'p3-big', 0.55);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(pullMech.id));
    const grow = smoothstep(0.04, 0.96, p);
    emitBig(open, p);

    // 小手滑块向左移近台灯（x: 0 -> -0.90）
    slider.position.x = -p * pullMech.travelDistance;
    slider.position.y = 0.04 + 0.04 * wave(pullMech.id);
    handOnRail.rotation.z = 0.05 + grow * 0.14 + Math.sin(time * 2.4) * 0.045;
    handOnRail.position.y = 0.24 + 0.06 * arc(grow);

    // 光学核心：小手越靠近灯，墙面暗棕兔影丝滑几何放大至 2.18x，耳尖稳居高拱轮廓内！
    const scaleFactor = 1.0 + 1.18 * grow;
    shadowPivot.scale.set(scaleFactor, scaleFactor, 1);
    shadowPivot.position.y = 0.02 + Math.sin(time * 2.3) * 0.025 * scaleFactor;
    shadowPivot.rotation.z = Math.sin(time * 2.0) * (0.032 + 0.04 * grow);
    shadowRabbit.material.opacity = 0.88 - 0.06 * grow;

    // 暖光扇与背景聚光圈在背板轮廓内同步展开（最高点 <= 1.80，绝不溢出波浪凹口）
    lightCone.scale.set(1.96 + 0.18 * grow, 0.92 + 0.5 * grow, 0.005);
    lightCone.position.y = 0.12 - 0.06 * grow;
    lightCone.material.opacity = 0.4 + 0.34 * grow;
    shadowGlow.scale.set(1.65 + 0.65 * grow, 1.65 + 0.65 * grow, 1);
    shadowGlow.material.opacity = 0.5 + 0.36 * grow;

    const lampTap = wave(lampSpot.id);
    lampOn.rotation.z = lampTap * 0.14;
    lampGlow.material.opacity = clamp01(0.72 + 0.16 * grow + 0.12 * lampTap + 0.06 * Math.sin(time * 3));

    const girlTap = wave(girlSpec.id);
    girl.position.y = girlTap * 0.22 + arc(grow) * 0.1;
    girl.rotation.z = -0.06 * grow + Math.sin(time * 1.8) * 0.02 + girlTap * 0.12;
  });
}

/** P4 `tiny-rabbit`：转动右侧光学变焦转盘，小手贴近墙面，兔影缩成指尖迷你小兔 */
function buildSpread4TinyRabbit(set: RabbitDiorama) {
  const dialMech = set.mech('wheel');
  const girlSpec = set.spread!.characters[0]!;
  const wallSpot = set.spread!.hotspots[1]!;

  set.dusk = 0.07;

  // 细腻暖橙奶油壁面
  set.card(paintWarmWallBackdrop(0.52, 0.5, 400, 257), {
    x: 0,
    z: -1.78,
    w: 5.82,
    h: 2.38,
    rim: 1,
    shadow: false,
  });

  // 最左侧独立清晰露出的床头柜与暖橙小花台灯（与女孩拉开充足间距，绝不被遮挡）
  const leftLampStand = set.hinge(-2.22, -0.22, 0.07);
  set.card('nightstand', {
    parent: leftLampStand,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('nightstand', 0.78),
    h: 0.78,
    contact: 0.8,
  });
  const farLamp = set.card('lamp-on', {
    parent: leftLampStand,
    x: 0.02,
    y: 0.62,
    z: 0.05,
    w: spriteWidth('lamp-on', 0.92),
    h: 0.92,
    lean: -0.04,
  });
  const farLampGlow = set.tintedGlow(farLamp, 0.06, 0.56, 0.75, 1.48, AMBER_GLOW_STOPS);

  // 右前景小枕头平衡画面
  set.card('pillow-plush', {
    x: 1.84,
    z: 1.14,
    w: spriteWidth('pillow-plush', 0.54),
    h: 0.54,
    yaw: -0.18,
    contact: 0.72,
  });

  // 中左侧俯身好奇微笑女孩（角色 char-girl-s4，与最左台灯完全错开，清晰望向中央暖墙）
  const girl = set.card('girl-front', {
    x: -1.16,
    z: 0.72,
    w: spriteWidth('girl-front', 1.32),
    h: 1.32,
    yaw: 0.14,
    contact: 1.14,
  });
  set.bind(girl, girlSpec.id, girlSpec.name, [0, 0.74, 0.04]);

  // 中央偏右墙面焦点区（独立可点热区 hs-s4-wall）与缩小的迷你兔影
  const wallStage = set.hinge(0.18, -1.16, 0.06, 0.16);
  const focusGlow = set.tintedGlow(wallStage, 0, 0.86, -0.04, 2.05, AMBER_GLOW_STOPS);
  const shadowPivot = pivot(wallStage, 0.14, 0.1, 0.04);
  const shadowRabbit = set.card('shadow-rabbit', {
    parent: shadowPivot,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('shadow-rabbit', 1.84),
    h: 1.84,
    lean: 0,
    rim: 0,
    shadow: false,
    thickness: 0.006,
  });
  styleShadowCard(shadowRabbit);
  set.bind(wallStage, wallSpot.id, wallSpot.label, [0, 0.94, 0.08]);

  // 前景 -> 贴墙移动的竖兔耳小手（从前景 z=+0.56 贴近暖墙 z=-0.90，鼻尖几乎相触！）
  const handHolder = set.hinge(0.06, 0.0, 0.11, 0.16);
  const hand = set.card('hand-rabbit', {
    parent: handHolder,
    x: -0.16,
    y: 0.18,
    z: 0.56,
    w: spriteWidth('hand-rabbit', 0.88),
    h: 0.88,
    lean: -0.05,
  });

  // 右侧精绘 4 格光学变焦转盘（wheel, halfTurn=true，独立圆心枢轴便于精准旋转）
  const wheelFrame = set.hinge(1.72, -0.16, 0.09, 0.88);
  const wheelHub = pivot(wheelFrame, 0, 0, 0);
  set.card(paintOpticalZoomWheel(), {
    parent: wheelHub,
    x: 0,
    y: -0.7,
    z: 0,
    w: 1.4,
    h: 1.4,
    lean: 0,
    rim: 2,
  });
  const pointer = set.card(paintWheelPointer(), {
    parent: wheelFrame,
    x: 0,
    y: 0.52,
    z: 0.075,
    w: 0.2,
    h: 0.25,
    lean: 0,
    rim: 1,
  });
  set.bind(wheelFrame, dialMech.id, dialMech.label, [0, 0, 0.08]);

  // 迷你兔影身旁闪现的 4 枚精致暖星
  const tinyStars = Array.from({ length: 4 }, (_, i) =>
    set.card(sparkle('#fff0a8'), {
      x: 0.02 + i * 0.22,
      z: -0.96,
      y: 0.72 + (i % 2) * 0.24,
      w: 0.09,
      h: 0.09,
      rim: 0,
      shadow: false,
    }),
  );

  const emitTiny = createEdgeSfx(set, 'p4-tiny', 0.5);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(dialMech.id));
    const shrink = smoothstep(0.05, 0.95, p);
    emitTiny(open, p);

    // 变焦转盘半圈（180°）旋转与拨针微振
    wheelHub.rotation.z = -Math.PI * p;
    pointer.rotation.z = 0.22 * Math.sin(p * Math.PI * 4);

    // 小手从前景离墙位置滑向并轻贴墙面，鼻尖与迷你兔影几乎相碰
    hand.position.x = -0.18 + 0.08 * shrink;
    hand.position.y = 0.16 + 0.26 * shrink + 0.04 * arc(shrink);
    hand.position.z = 0.56 - 1.42 * shrink;
    const handScale = 1.0 - 0.24 * shrink;
    hand.scale.set(spriteWidth('hand-rabbit', 0.88) * handScale, 0.88 * handScale, 0.025);
    hand.rotation.z = -0.06 + 0.12 * shrink + Math.sin(time * 2.8) * 0.035;

    // 墙面兔影由大（1.0x）缩成娇小精致迷你掌心小兔（0.28x），害羞轻抖短耳！
    const rabbitScale = 1.0 - 0.72 * shrink;
    const wallTap = wave(wallSpot.id);
    shadowPivot.scale.set(rabbitScale, rabbitScale, 1);
    shadowPivot.position.x = 0.14 - 0.05 * shrink;
    shadowPivot.position.y = 0.08 + 0.36 * shrink + wallTap * 0.16;
    shadowPivot.rotation.z = Math.sin(time * (2.0 + 3.2 * shrink)) * (0.03 + 0.07 * shrink) + wallTap * 0.14;
    shadowRabbit.material.opacity = 0.84 + 0.1 * shrink;

    // 墙面暖橙圆光随靠近墙壁收拢聚焦变清晰（严格收束在背板轮廓内）
    const glowScale = 2.05 - 0.85 * shrink;
    focusGlow.scale.set(glowScale, glowScale, 1);
    focusGlow.position.y = 0.86 - 0.16 * shrink;
    focusGlow.material.opacity = 0.62 + 0.26 * shrink;
    farLampGlow.material.opacity = 0.66 + 0.08 * Math.sin(time * 2.3);

    const girlTap = wave(girlSpec.id);
    girl.position.y = girlTap * 0.2;
    girl.rotation.z = 0.06 * shrink + Math.sin(time * 1.7) * 0.02 + girlTap * 0.1;

    tinyStars.forEach((star, i) => {
      const sz = shrink * (0.075 + 0.03 * Math.sin(time * 4.2 + i * 1.5));
      star.visible = sz > 0.012;
      star.scale.set(sz, sz, 0.008);
      star.rotation.z = Math.sin(time * 2.5 + i) * 0.35;
    });
  });
}

/** P5 `moonlit-wall`：关灯翻页褪去暖橙光晕与兔影，整室浸入蓝调月光与左上角圆月窗 */
function buildSpread5MoonlitWall(set: RabbitDiorama) {
  const flapMech = set.mech('flap');
  const girlSpec = set.spread!.characters[0]!;
  const wallSpot = set.spread!.hotspots[1]!;

  // 蓝调月光夜墙 + 严格同波浪拱形轮廓裁剪的初态暖橙墙叠层（关灯后彻底消退、零外溢）
  set.card(paintMoonWallBackdrop(331), {
    x: 0,
    z: -1.78,
    w: 5.82,
    h: 2.38,
    rim: 1,
    shadow: false,
  });

  const warmWallHolder = set.hinge(0, -1.75, 0.02, 0.01);
  const warmSpot = set.card(paintWarmWallArchOverlay(0.54, 0.56, 410, 547), {
    parent: warmWallHolder,
    x: 0,
    y: 0,
    z: 0,
    w: 5.76,
    h: 2.34,
    lean: 0,
    rim: 0,
    shadow: false,
    thickness: 0.006,
  });
  warmSpot.material.transparent = true;
  warmSpot.material.depthWrite = false;
  const warmAura = set.tintedGlow(warmWallHolder, 0.2, 1.0, 0.04, 1.9, AMBER_GLOW_STOPS);

  // 墙面中央：关灯前可见的暗棕兔影（熄灯后神秘消失于蓝月墙，可点热区 hs-s5-wall）
  const wallCenter = set.hinge(0.05, -1.32, 0.05, 0.14);
  const shadowRabbit = set.card('shadow-rabbit', {
    parent: wallCenter,
    x: 0,
    y: 0,
    z: 0.04,
    w: spriteWidth('shadow-rabbit', 1.45),
    h: 1.45,
    lean: 0,
    rim: 0,
    shadow: false,
    thickness: 0.006,
  });
  styleShadowCard(shadowRabbit);
  set.bind(wallCenter, wallSpot.id, wallSpot.label, [0, 0.96, 0.08]);

  // 左上角圆月夜窗 + 顶部铰接遮光夜窗帘翻页 (flap hinge=top)
  const windowFrame = set.hinge(-1.62, -1.38, 0.06, 0.8);
  const moonWin = set.card('moon-window', {
    parent: windowFrame,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('moon-window', 1.18),
    h: 1.18,
    lean: 0,
    shadow: false,
  });
  const moonGlow = set.tintedGlow(moonWin, 0, 0.56, 0.8, 1.55, MOON_GLOW_STOPS);
  // 顶部铰链挂在窗顶 y = 1.18，向上掀开露出圆月
  const curtainTopHinge = pivot(windowFrame, 0, 1.18, 0.08);
  set.card(paintCurtainFlap(), {
    parent: curtainTopHinge,
    x: 0,
    y: -1.18,
    z: 0,
    w: 1.36,
    h: 1.2,
    lean: 0,
    duplex: true,
    rim: 1,
  });
  windowFrame.userData.handle = flapMech.id;

  // 右侧床头柜与开关切换台灯（绑定主机关 s5-flap-lamp-off / 热区 hs-s5-lamp-off）
  const lampGroup = set.hinge(1.62, 0.18, 0.1);
  set.card('nightstand', {
    parent: lampGroup,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('nightstand', 0.9),
    h: 0.9,
    contact: 0.96,
  });
  const lampOn = set.card('lamp-on', {
    parent: lampGroup,
    x: -0.02,
    y: 0.72,
    z: 0.06,
    w: spriteWidth('lamp-on', 1.02),
    h: 1.02,
    lean: -0.04,
  });
  const lampOff = set.card('lamp-off', {
    parent: lampGroup,
    x: -0.02,
    y: 0.72,
    z: 0.07,
    w: spriteWidth('lamp-off', 1.02),
    h: 1.02,
    lean: -0.04,
  });
  const lampGlow = set.tintedGlow(lampOn, 0, 0.56, 0.78, 1.55, AMBER_GLOW_STOPS);
  set.bind(lampGroup, flapMech.id, flapMech.label, [0, 0.96, 0.08]);

  // 前左侧歪头找兔子的女孩（角色 char-girl-s5）
  const girl = set.card('girl-front', {
    x: -1.48,
    z: 0.62,
    w: spriteWidth('girl-front', 1.46),
    h: 1.46,
    yaw: 0.1,
    contact: 1.26,
  });
  set.bind(girl, girlSpec.id, girlSpec.name, [0, 0.78, 0.04]);

  // 床边装饰与星星挂件
  set.card('star-quilt', {
    x: 0.25,
    z: 1.14,
    w: spriteWidth('star-quilt', 0.76),
    h: 0.76,
    contact: 1.1,
  });
  const starsMob = set.card('plush-stars', {
    x: 1.78,
    z: -1.36,
    y: 1.26,
    w: spriteWidth('plush-stars', 0.58),
    h: 0.58,
    lean: -0.03,
    shadow: false,
  });

  // 关灯后闪亮的 5 枚银白月光星点
  const moonStars = Array.from({ length: 5 }, (_, i) =>
    set.card(sparkle('#d4e8ff'), {
      x: -1.05 + i * 0.56,
      z: -1.16,
      y: 1.36 + (i % 2) * 0.22,
      w: 0.12,
      h: 0.12,
      rim: 0,
      shadow: false,
    }),
  );

  const emitLampOff = createEdgeSfx(set, 'p5-lamp-off', 0.48);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(flapMech.id));
    const dark = smoothstep(0.18, 0.92, p);
    const warm = 1 - dark;
    emitLampOff(open, p);

    // 卧室冷暖光影剧烈切换：暖橙 dusk=0.10 -> 静谧月蓝 dusk=0.94
    set.dusk = 0.1 + 0.84 * dark;

    // 顶部夜窗帘翻起露出满月窗
    curtainTopHinge.rotation.x = -p * 2.25;

    const isOff = p >= 0.45;
    lampOn.visible = !isOff;
    lampOff.visible = isOff;
    lampOff.rotation.z = -arc(dark) * 0.08;
    lampGlow.material.opacity = isOff ? 0 : 0.74 * warm;

    // 同轮廓暖橙墙叠层与墙上兔影随熄灯神秘消失（零溢出、零尖角）
    warmSpot.visible = warm > 0.02;
    warmSpot.material.opacity = 0.94 * warm;
    warmAura.material.opacity = 0.72 * warm;

    const wallTap = wave(wallSpot.id);
    shadowRabbit.visible = warm > 0.03;
    shadowRabbit.material.opacity = 0.86 * warm;
    shadowRabbit.position.y = (1 - warm) * 0.18 + wallTap * 0.16;
    shadowRabbit.rotation.z = Math.sin(time * 2.2) * 0.04;

    // 月光与银星随夜色亮起
    moonGlow.material.opacity = clamp01(0.12 + 0.82 * dark * (0.92 + 0.08 * Math.sin(time * 2.1)));
    starsMob.rotation.z = Math.sin(time * 1.3) * 0.04;

    // 女孩关灯后歪头左右张望寻找小兔
    const girlTap = wave(girlSpec.id);
    girl.position.y = girlTap * 0.2;
    girl.rotation.z = Math.sin(time * 1.9) * (0.02 + 0.065 * dark) - 0.05 * dark + girlTap * 0.12;

    moonStars.forEach((star, i) => {
      const sz = dark * (0.095 + 0.035 * Math.sin(time * 2.9 + i * 1.4));
      star.visible = sz > 0.015;
      star.scale.set(sz, sz, 0.008);
      star.rotation.z = Math.cos(time * 1.5 + i) * 0.3;
    });
  });
}

/** P6 `quilt-snuggle`：无穿模立体小床，parallel-box 盖妥青蓝星星棉被，女孩倚枕甜笑且脸旁被角探出兔耳小手晚安 */
function buildSpread6QuiltSnuggle(set: RabbitDiorama) {
  const boxMech = set.mech('parallel-box');
  const girlSpec = set.spread!.characters[0]!;
  const rabbitSpot = set.spread!.hotspots[1]!;

  set.dusk = 0.86;

  // 静谧月光蓝夜墙 + 左上皎洁满月夜窗（月晕严格收束在背板轮廓内）
  set.card(paintMoonWallBackdrop(389), {
    x: 0,
    z: -1.78,
    w: 5.82,
    h: 2.38,
    rim: 1,
    shadow: false,
  });

  const moonWin = set.card('moon-window', {
    x: -1.72,
    z: -1.48,
    y: 0.86,
    w: spriteWidth('moon-window', 1.12),
    h: 1.12,
    lean: -0.02,
    shadow: false,
  });
  const moonGlow = set.tintedGlow(moonWin, 0, 0.54, 0.78, 1.52, MOON_GLOW_STOPS);

  // 中上云星挂饰 + 右后方床头柜与熄灯小花台灯
  set.card('plush-stars', {
    x: 0.15,
    z: -1.42,
    y: 1.42,
    w: spriteWidth('plush-stars', 0.68),
    h: 0.68,
    lean: -0.03,
    shadow: false,
  });
  const sideTable = set.hinge(2.02, -0.46, 0.08);
  set.card('nightstand', {
    parent: sideTable,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('nightstand', 0.78),
    h: 0.78,
    contact: 0.82,
  });
  set.card('lamp-off', {
    parent: sideTable,
    x: 0,
    y: 0.64,
    z: 0.04,
    w: spriteWidth('lamp-off', 0.84),
    h: 0.84,
    lean: -0.04,
  });

  // 严格分层零穿模一体小床舞台（自后向前：床头板 z=-0.34 -> 枕头 z=-0.16 -> 熟睡女孩 z=0.06 -> 矮木床基座/床褥顶板 z=0.14 -> 星星棉被 z=0.38 -> 被角兔耳小手 z=0.44）
  const bedBase = set.hinge(-0.1, 0.42, 0.11, 0.02);

  // 1) 后排暖木圆拱床头板 + 蓬松大枕头（抬高托稳女孩头部，完整露出甜美睡颜）
  set.card(paintBedHeadboard(), {
    parent: bedBase,
    x: -0.58,
    y: 0.32,
    z: -0.44,
    w: 1.88,
    h: 1.22,
    lean: -0.03,
    rim: 1,
  });
  set.card('pillow-plush', {
    parent: bedBase,
    x: -0.58,
    y: 0.48,
    z: -0.22,
    w: spriteWidth('pillow-plush', 0.84),
    h: 0.84,
    lean: -0.05,
    contact: 0,
  });

  // 2) 熟睡女孩倚在枕头上（基准 y=0.56，笑脸高居 y=1.24..1.54，绝不被前景星星被遮脸）
  const girl = set.card('girl-sleepy', {
    parent: bedBase,
    x: -0.66,
    y: 0.56,
    z: 0.04,
    w: spriteWidth('girl-sleepy', 1.28),
    h: 1.28,
    lean: -0.04,
    contact: 0,
  });
  // 锚点落在女孩头肩左侧，与前方棉被及右侧被角小手清晰错开不重叠
  set.bind(girl, girlSpec.id, girlSpec.name, [-0.24, 0.78, 0.06]);

  // 3) parallel-box 矮木床架前挡与床褥顶板（床顶高度 y=0.34、最前缘 z=0.16，严格位于星星被后下方，100% 零穿模）
  const bedFront = set.card(paintBedFrameFront(), {
    parent: bedBase,
    x: 0,
    y: 0,
    z: 0.16,
    w: 2.58,
    h: 0.35,
    lean: 0,
    rim: 1,
  });
  const bedDeck = set.card(paintBedSheetDeck(), {
    parent: bedBase,
    x: 0,
    y: 0.34,
    z: 0.16,
    w: 2.54,
    h: 0.62,
    lean: -Math.PI / 2,
    rim: 1,
  });

  // 4) 前置青蓝星星棉被（固定前置 z=0.38 零穿模；终态顶缘精准停在女孩肩颈线 y≈1.02，温柔盖身且完整露出睡颜）
  const quiltPivot = pivot(bedBase, 0.04, 0.14, 0.38);
  const starQuilt = set.card('star-quilt', {
    parent: quiltPivot,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('star-quilt', 1.18),
    h: 1.0,
    lean: -0.08,
    rim: 2,
    contact: 0,
  });
  const quiltGlow = set.tintedGlow(quiltPivot, 0, 0.46, 0.14, 1.56, MOON_GLOW_STOPS);
  set.bind(bedBase, boxMech.id, boxMech.label, [0.06, 0.28, 0.42]);

  // 5) 紧贴女孩脸旁右侧被角探出的兔耳小手（自然比例 h=0.64，贴合星星被上沿摇摆道晚安，绝不悬空断离）
  const handPivot = pivot(bedBase, 0.66, 0.34, 0.44);
  const hand = set.card('hand-rabbit', {
    parent: handPivot,
    x: 0,
    y: 0,
    z: 0,
    w: spriteWidth('hand-rabbit', 0.64),
    h: 0.64,
    lean: -0.04,
    contact: 0,
  });
  set.bind(handPivot, rabbitSpot.id, rabbitSpot.label, [0.28, 0.42, 0.05]);

  // 盖被后浮现的 5 枚晚安星星
  const lullabyStars = Array.from({ length: 5 }, (_, i) =>
    set.card(sparkle(i % 2 === 0 ? '#fac776' : '#d8ebff'), {
      x: -1.12 + i * 0.6,
      z: -0.96 + (i % 2) * 0.25,
      y: 1.32 + (i % 2) * 0.22,
      w: 0.12,
      h: 0.12,
      rim: 0,
      shadow: false,
    }),
  );

  const emitQuilt = createEdgeSfx(set, 'p6-quilt', 0.5);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(boxMech.id));
    const tuck = smoothstep(0.06, 0.94, p);
    emitQuilt(open, p);

    // 盖好棉被后室温多一分柔和暖意
    set.dusk = 0.88 - 0.14 * tuck;

    // parallel-box 四连杆机构抬升展平木床底座与床褥
    const strutAngle = -0.42 * (1 - p);
    const lift = 0.34 * Math.cos(strutAngle);
    const slide = 0.34 * Math.sin(strutAngle);
    bedFront.rotation.x = strutAngle;
    bedDeck.position.set(0, lift, 0.16 + slide);

    // 青蓝星星棉被固定处于床顶前缘 z=0.38 之外，从半掀低折（高 0.36）升起温柔盖到女孩肩颈（顶缘 y≈1.02，不挡笑脸）
    quiltPivot.position.set(0.04 - 0.12 * tuck, 0.02 + 0.12 * tuck + 0.014 * Math.sin(time * 1.4), 0.38);
    quiltPivot.rotation.x = -0.22 * (1 - tuck);
    starQuilt.scale.set(
      spriteWidth('star-quilt', 1.18) * (0.86 + 0.24 * tuck),
      1.0 * (0.36 + 0.52 * tuck),
      0.025,
    );
    quiltGlow.material.opacity = 0.36 * tuck * (0.9 + 0.1 * Math.sin(time * 2.2));

    // 熟睡女孩在枕头上轻缓安睡微笑，整张闭眼笑脸清晰露在青蓝星星被之上
    const girlTap = wave(girlSpec.id);
    girl.position.y = 0.56 - 0.02 * tuck + girlTap * 0.14;
    girl.rotation.z = -0.04 * tuck + Math.sin(time * 1.35) * 0.022 + girlTap * 0.09;

    // 被角右侧紧邻女孩脸旁探出的小手从星星被沿优雅升起，俏皮摇摆兔耳道晚安！
    const handTap = wave(rabbitSpot.id);
    handPivot.position.set(0.66 - 0.18 * tuck, 0.28 + 0.32 * tuck + handTap * 0.2, 0.44);
    hand.rotation.z = -0.14 + Math.sin(time * 2.6) * (0.05 + 0.11 * tuck) + handTap * 0.22;

    moonGlow.material.opacity = 0.62 + 0.08 * Math.sin(time * 1.8) + 0.12 * tuck;

    lullabyStars.forEach((star, i) => {
      const sz = (0.055 + 0.07 * tuck) * (0.85 + 0.15 * Math.sin(time * 2.7 + i * 1.3));
      star.visible = sz > 0.015;
      star.scale.set(sz, sz, 0.008);
      star.position.y = Math.sin(time * 1.4 + i) * 0.08 + 0.08 * tuck;
      star.rotation.z = Math.sin(time * 1.6 + i) * 0.32;
    });
  });
}

/** 严格对齐 voice.json dialogues[] 的纯英文角色对话（100% 命中 voice.mp3 切片） */
const CHARACTER_DIALOGUES: readonly BookCharacterDialogue[] = [
  { line: 'Look at my hand! Watch Rabbit hop on the wall!', sfx: 'char-sfx' },
  { line: 'Look at my hand! Watch Rabbit hop on the wall!', sfx: 'char-sfx' },
  { line: 'Closer to the lamp, so big! Closer to the wall, so tiny!', sfx: 'char-sfx' },
  { line: 'Closer to the lamp, so big! Closer to the wall, so tiny!', sfx: 'char-sfx' },
  { line: 'Good night, little shadow rabbit. Come under my quilt!', sfx: 'char-sfx' },
  { line: 'Good night, little shadow rabbit. Come under my quilt!', sfx: 'char-sfx' },
];

const SPREAD_BUILDERS: readonly ((set: RabbitDiorama) => void)[] = [
  buildSpread1LampClick,
  buildSpread2ShadowHop,
  buildSpread3BigRabbit,
  buildSpread4TinyRabbit,
  buildSpread5MoonlitWall,
  buildSpread6QuiltSnuggle,
];

/** 《Rabbit on the Wall》专属 3D 机关书插件模块 */
export const rabbitOnTheWall: BookStageModule = {
  slug: 'rabbit-on-the-wall',
  sheets: SHEETS,
  atlas: ATLAS,
  bindingTheme: {
    boardDark: '#7C4B20',
    boardMid: '#C98643',
    boardLight: '#E0A765',
    ribbon: '#2C6067',
  },
  audio: defaultBookAudio('rabbit-on-the-wall'),
  planSpread(manifest: BookManifest, index: number) {
    const spread = manifest.spreads[index];
    const isCover = !spread;
    const floorMode: 'warm' | 'dusk' | 'moon' = isCover
      ? 'dusk'
      : index === 0
        ? 'dusk'
        : index >= 4
          ? 'moon'
          : 'warm';
    const builder = isCover ? buildCover : (SPREAD_BUILDERS[index] ?? buildSpread1LampClick);

    return {
      floor: isCover || index === 0 || index >= 4 ? 'evening' : 'home',
      sheets: SHEET_KEYS,
      customEnvironment: true,
      lighting: index >= 4 || isCover ? MOON_THEATRE_LIGHTING : WARM_THEATRE_LIGHTING,
      groundBorder: {
        paper: '#f7ebd4',
        line: '#c78f5494',
      },
      paintGround(ctx, pageIndex) {
        paintBedroomFloor(ctx, pageIndex, floorMode);
      },
      spread,
      build(set) {
        builder(set as RabbitDiorama);
      },
    };
  },
  getCharacterDialogue(_characterId: string, spreadIndex: number, _spread: SpreadSpec) {
    return CHARACTER_DIALOGUES[spreadIndex] ?? CHARACTER_DIALOGUES[0];
  },
};
