import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import atlasJson from '../../../../public/paper/books/whale-takes-a-breath/atlas.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, type PaperContext } from '../art.ts';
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
  impastoStrokes,
  randomSource,
  skyBackdrop,
  watercolorWash,
  waterRipples,
} from '../paint.ts';
import { pageY } from '../volume.ts';

/** 本书精灵真实宽高比（与 atlas.json 保持一致，避免任何 3D 纸片拉伸变形） */
const ASPECT = {
  'whale-dive': 0.8758,
  'whale-swim': 1.4593,
  'whale-up': 0.9299,
  'whale-surface': 1.4418,
  'whale-tail': 0.9841,
  'fish-school': 1.1543,
  'fish-closeup': 1.5021,
  'fish-gill': 1.0223,
  'spout-mist': 0.9586,
  'wave-crest': 1.7861,
  'coral-kelp': 0.8153,
  'sun-cloud': 1.7177,
} as const;

type WhaleSprite = keyof typeof ASPECT;

const SHEET_KEYS = Object.keys(atlasJson.sheets);

/** 按真实宽高比便捷计算纸片宽度 */
function wFor(sprite: WhaleSprite, h: number) {
  return +(h * ASPECT[sprite]).toFixed(3);
}

const SUN_GLOW_STOPS: readonly [number, string][] = [
  [0, '#fff9e0f2'],
  [0.24, '#fddebea8'],
  [0.58, '#8ad4f542'],
  [1, '#60a7e500'],
];

const SEA_GLOW_STOPS: readonly [number, string][] = [
  [0, '#daf7fff0'],
  [0.28, '#6fd0ee99'],
  [0.62, '#1c7b9444'],
  [1, '#02457200'],
];

const GILL_GLOW_STOPS: readonly [number, string][] = [
  [0, '#ffe3e8f0'],
  [0.32, '#f29aa796'],
  [0.68, '#e3713b38'],
  [1, '#e3713b00'],
];

const RAINBOW_MIST_STOPS: readonly [number, string][] = [
  [0, '#fffef7f2'],
  [0.28, '#fddebe99'],
  [0.54, '#a6e3f554'],
  [0.78, '#f5b8c636'],
  [1, '#60a7e500'],
];

/**
 * 监听机关从静止推进至激活阈值，精准触发本书专属 sfx.mp3 切片。
 * 仅产生音频回调副作用，不修改任何 3D 变换，保证场景 100% 确定性零漂移。
 */
function bindEffectTrigger(
  set: Diorama,
  mechId: string,
  sfxKey: string,
  mode: 'threshold' | 'wheel' = 'threshold',
) {
  let seenOpen = false;
  let prev = 0;
  set.update(({ open, value }) => {
    const p = value(mechId);
    if (open < 0.99) {
      seenOpen = false;
      prev = p;
      return;
    }
    if (!seenOpen) {
      seenOpen = true;
      prev = p;
      return;
    }
    if (mode === 'wheel') {
      if (Math.abs(p - prev) > 0.08 && p > 0.05) set.emitEffect(sfxKey);
    } else if (prev < 0.32 && p >= 0.32) {
      set.emitEffect(sfxKey);
    }
    prev = p;
  });
}

// =============================================================================
// 原画风程序化底图与纸艺零件绘制（严格确定性、复用随机种子）
// =============================================================================

/** 绘制每一页专属的油画棒 + 厚涂水粉海洋书页底图 */
function paintOceanGround(c: PaperContext, index: number) {
  if (index === -1) {
    // 封面底图：深浅三层海洋渐变 + 碎金波光
    watercolorWash(c, 0, 0, 1536, 1024, ['#157396', '#054F7B', '#012F5B'], 201);
    impastoStrokes(
      c,
      0,
      0,
      1536,
      1024,
      ['#1C7B94', '#389BB2', '#024572', '#60A7E5', '#EADCC3'],
      360,
      202,
      -0.06,
    );
    waterRipples(c, 40, 120, 1456, 820, '#FDDEBE', '#012652', 165, 203);
    return;
  }

  if (index === 0) {
    // P1 深潜：顶部透光碧青逐步潜入底部普鲁士深蓝 + 斜向丁达尔光带
    watercolorWash(c, 0, 0, 1536, 1024, ['#319AB8', '#085984', '#012F5B', '#012042'], 211);
    c.save();
    for (let i = 0; i < 5; i++) {
      const x0 = 260 + i * 240;
      const g = c.createLinearGradient(x0, 0, x0 - 160, 760);
      g.addColorStop(0, '#fddebe48');
      g.addColorStop(0.55, '#8ad9f224');
      g.addColorStop(1, '#02457200');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(x0 - 55, 0);
      c.lineTo(x0 + 68, 0);
      c.lineTo(x0 - 65, 780);
      c.lineTo(x0 - 210, 780);
      c.closePath();
      c.fill();
    }
    c.restore();
    impastoStrokes(c, 0, 180, 1536, 844, ['#024572', '#0E6A8E', '#012652', '#3B9CB5'], 320, 212, 0.08);
    waterRipples(c, 60, 40, 1416, 420, '#EADCC3', '#012F5B', 110, 213);
    return;
  }

  if (index === 1) {
    // P2 橙鱼旋游：幽蓝中层海 + 旋涡厚涂水流笔触
    watercolorWash(c, 0, 0, 1536, 1024, ['#0D678B', '#024572', '#012B54'], 221);
    impastoStrokes(
      c,
      240,
      80,
      1180,
      860,
      ['#1C7B94', '#399AB3', '#012F5B', '#73C2DF', '#E3713B44'],
      400,
      222,
      0,
      true,
    );
    waterRipples(c, 80, 160, 1376, 720, '#BCE8F7', '#012652', 120, 223);
    return;
  }

  if (index === 2) {
    // P3 微距鱼鳃：暖青碧水流 + 细密彩铅流线与呼吸泡晕
    watercolorWash(c, 0, 0, 1536, 1024, ['#1B829D', '#0A5E83', '#023A61'], 231);
    coloredPencilHatch(c, 0, 0, 1536, 1024, ['#7AD2EA', '#012F5B', '#EADCC3', '#3AA1B8'], 560, 232, -0.09);
    waterRipples(c, 40, 140, 1456, 760, '#D7F3FC', '#012652', 130, 233);
    return;
  }

  if (index === 3) {
    // P4 昂首上浮：底深顶亮强对比阳光水面 + 向上放射波光
    watercolorWash(c, 0, 0, 1536, 1024, ['#79CCF0', '#2491B4', '#044C77', '#012652'], 241);
    const sunPool = c.createRadialGradient(768, 120, 30, 768, 220, 680);
    sunPool.addColorStop(0, '#fff5d678');
    sunPool.addColorStop(0.42, '#8ed6f23a');
    sunPool.addColorStop(1, '#02457200');
    c.fillStyle = sunPool;
    c.fillRect(0, 0, 1536, 720);
    impastoStrokes(c, 0, 0, 1536, 1024, ['#60A7E5', '#1C7B94', '#024572', '#FDDEBE'], 320, 242, -0.14);
    waterRipples(c, 60, 40, 1416, 460, '#FFF5D6', '#024572', 150, 243);
    return;
  }

  if (index === 4) {
    // P5 破水喷雾：后半海面映蓝天，前半普鲁士深浪碎金波光
    watercolorWash(c, 0, 0, 1536, 1024, ['#2A8EB2', '#0A5E86', '#024572', '#012F5B'], 251);
    impastoStrokes(c, 0, 0, 1536, 1024, ['#60A7E5', '#1C7B94', '#024572', '#EADCC3'], 360, 252, -0.04);
    waterRipples(c, 40, 180, 1456, 760, '#FDDEBE', '#012652', 175, 253);
    return;
  }

  // P6 吸气翻尾：暖阳碎金海面波涛
  watercolorWash(c, 0, 0, 1536, 1024, ['#2C92B5', '#0B5E86', '#024572', '#012A52'], 261);
  impastoStrokes(c, 0, 0, 1536, 1024, ['#3B9CB5', '#024572', '#FDDEBE', '#60A7E5'], 380, 262, 0.05);
  waterRipples(c, 40, 110, 1456, 820, '#FDDEBE', '#012652', 195, 263);
}

/** 绘制圆拱海洋纸艺天幕（支持晴空彩铅天、透光水下丁达尔、深海普鲁士三态） */
function oceanBackdrop(mode: 'surface' | 'underwater-sun' | 'deep-sea') {
  if (mode === 'surface') {
    return skyBackdrop(['#549EE0', '#7FC0EE', '#D8ECFA', '#FDDEBE'], (c, w, h) => {
      // 油画棒斜线彩铅天空纹理（还原原画笔触）
      coloredPencilHatch(c, 0, 0, w, h * 0.85, ['#60A7E5', '#8EC7F0', '#EADCC3', '#FFFFFF'], 440, 501, -0.46);
      const glow = c.createRadialGradient(w * 0.72, h * 0.24, 10, w * 0.72, h * 0.24, 290);
      glow.addColorStop(0, '#fff7d9a6');
      glow.addColorStop(0.5, '#fddebe40');
      glow.addColorStop(1, '#fddebe00');
      c.fillStyle = glow;
      c.fillRect(0, 0, w, h);
      // 远海平线浅蓝带
      c.fillStyle = '#0f6a9158';
      c.fillRect(0, h * 0.76, w, h * 0.24);
      waterRipples(c, 40, h * 0.78, w - 80, h * 0.2, '#FDDEBE', '#024572', 55, 502);
    });
  }

  if (mode === 'underwater-sun') {
    return skyBackdrop(['#70C8EC', '#1B82A4', '#054E7B', '#012F5B'], (c, w, h) => {
      // 顶部波光水面折射带
      const top = c.createLinearGradient(0, 0, 0, 130);
      top.addColorStop(0, '#fff5d4b0');
      top.addColorStop(0.55, '#86d6f258');
      top.addColorStop(1, '#1c7b9400');
      c.fillStyle = top;
      c.fillRect(0, 0, w, 140);
      // 水下斜向丁达尔光束
      for (let i = 0; i < 5; i++) {
        const x = 180 + i * 190;
        const beam = c.createLinearGradient(x, 0, x - 90, h);
        beam.addColorStop(0, '#fff4cfa6');
        beam.addColorStop(0.48, '#7ad5f038');
        beam.addColorStop(1, '#02457200');
        c.fillStyle = beam;
        c.beginPath();
        c.moveTo(x - 36, 0);
        c.lineTo(x + 42, 0);
        c.lineTo(x - 45, h);
        c.lineTo(x - 145, h);
        c.closePath();
        c.fill();
      }
      impastoStrokes(c, 0, 90, w, h - 90, ['#1C7B94', '#024572', '#4AAFD0', '#012652'], 220, 511, -0.1);
      waterRipples(c, 60, 16, w - 120, 115, '#FFF5D6', '#1C7B94', 65, 512);
    });
  }

  // deep-sea：深海普鲁士蓝厚涂旋流天幕
  return skyBackdrop(['#126D90', '#034B77', '#012F5B', '#012147'], (c, w, h) => {
    impastoStrokes(c, 0, 0, w, h, ['#1C7B94', '#024572', '#3A9BB3', '#012652'], 260, 521, 0, true);
    const rand = randomSource(522);
    for (let i = 0; i < 42; i++) {
      const bx = 90 + rand() * (w - 180);
      const by = 40 + rand() * (h - 90);
      const r = 3 + rand() * 8;
      c.fillStyle = '#dff8ff55';
      c.beginPath();
      c.arc(bx, by, r, 0, Math.PI * 2);
      c.fill();
    }
  });
}

/** 绘制多层镂空纸艺海浪条（深普鲁士/青绿/金泡沫三款） */
function oceanWaveCard(variant: 'deep' | 'teal' | 'foam', seed = 601) {
  const paletteMap = {
    deep: ['#012F5B', '#024572', '#1C7B94', '#9BD4EA'],
    teal: ['#06547F', '#1C7B94', '#3CA1B9', '#EADCC3'],
    foam: ['#0B5E86', '#2187A4', '#60A7E5', '#FDDEBE'],
  } as const;
  const colors = paletteMap[variant];
  const [c0, c1, c2, c3] = colors;
  return paint(780, 190, (c) => {
    c.beginPath();
    c.moveTo(6, 186);
    c.lineTo(6, 98);
    // 柔美手工剪切卷浪轮廓
    c.bezierCurveTo(75, 22, 165, 18, 232, 74);
    c.bezierCurveTo(310, 12, 420, 14, 496, 72);
    c.bezierCurveTo(575, 16, 685, 24, 774, 92);
    c.lineTo(774, 186);
    c.closePath();
    const g = c.createLinearGradient(0, 18, 0, 186);
    g.addColorStop(0, c2);
    g.addColorStop(0.55, c1);
    g.addColorStop(1, c0);
    c.fillStyle = g;
    c.fill();
    c.save();
    c.clip();
    impastoStrokes(c, 0, 20, 780, 170, colors, 120, seed, -0.05);
    c.strokeStyle = c3;
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(16, 92);
    c.bezierCurveTo(82, 34, 164, 32, 232, 82);
    c.bezierCurveTo(312, 26, 418, 28, 496, 80);
    c.bezierCurveTo(576, 30, 684, 38, 764, 94);
    c.stroke();
    c.restore();
    grain(c);
  });
}

/** 晶莹纸艺气泡卡片（带月牙高光，供水下气泡流复用） */
function pearlBubbleCard(tint = '#98E4FA') {
  return paint(96, 96, (c) => {
    const g = c.createRadialGradient(34, 32, 4, 48, 48, 42);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, tint);
    g.addColorStop(0.82, '#2B93B5');
    g.addColorStop(1, '#125B7E');
    c.fillStyle = g;
    c.beginPath();
    c.arc(48, 48, 40, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#ffffffcc';
    c.lineWidth = 4;
    c.stroke();
    c.fillStyle = '#ffffffef';
    c.beginPath();
    c.ellipse(34, 33, 11, 7, -0.55, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(60, 61, 4.5, 0, Math.PI * 2);
    c.fill();
  });
}



/** 定制海洋风下拉滑轨槽与珊瑚橙拉钮（取代默认木色，深度贴合海底主题） */
function oceanPullTab(
  set: Diorama,
  id: string,
  x: number,
  z: number,
  travel: number,
  label: string,
) {
  const rail = paint(152, 470, (c) => {
    c.beginPath();
    c.roundRect(6, 6, 140, 458, 68);
    c.clip();
    watercolorWash(c, 0, 0, 152, 470, ['#1C7B94', '#06507A', '#012F5B'], 701);
    c.lineWidth = 10;
    c.strokeStyle = '#EADCC3';
    c.stroke();
    // 滑槽深海暗凹道
    c.beginPath();
    c.roundRect(44, 46, 64, 378, 32);
    c.fillStyle = '#012042';
    c.fill();
    c.strokeStyle = '#60A7E5';
    c.lineWidth = 4;
    c.stroke();
    // 槽内指引向下的柔和气泡刻度点
    for (let i = 0; i < 4; i++) {
      c.fillStyle = '#9BD4EA88';
      c.beginPath();
      c.arc(76, 105 + i * 84, 7, 0, Math.PI * 2);
      c.fill();
    }
    grain(c);
  });

  const knob = paint(220, 220, (c) => {
    const g = c.createRadialGradient(88, 76, 14, 110, 110, 100);
    g.addColorStop(0, '#FFB57F');
    g.addColorStop(0.55, '#E3713B');
    g.addColorStop(1, '#B3481E');
    c.beginPath();
    c.arc(110, 110, 96, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#FFF3DC';
    c.lineWidth = 10;
    c.stroke();
    c.strokeStyle = '#FDDEBE';
    c.lineWidth = 4;
    c.setLineDash([8, 9]);
    c.beginPath();
    c.arc(110, 110, 77, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    // 指向下方的柔和奶油大箭头（直观引导幼儿下拉深潜）
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.lineWidth = 20;
    c.strokeStyle = '#FFF8EB';
    c.beginPath();
    c.moveTo(110, 62);
    c.lineTo(110, 152);
    c.moveTo(74, 118);
    c.lineTo(110, 156);
    c.lineTo(146, 118);
    c.stroke();
    grain(c);
  });

  const base = set.hinge(x, z, 0.14, 0.22);
  const railCard = set.card(rail, {
    parent: base,
    x: 0,
    y: 0,
    z: 0,
    w: 0.48,
    h: travel + 0.56,
    lean: -0.08,
    rim: 2,
  });
  const slider = pivot(base, 0, travel + 0.14, 0.065);
  const knobCard = set.card(knob, {
    parent: slider,
    x: 0,
    y: -0.27,
    z: 0,
    w: 0.54,
    h: 0.54,
    lean: -0.08,
    rim: 2,
    thickness: 0.045,
  });
  railCard.userData.handle = id;
  knobCard.userData.handle = id;
  set.bind(slider, id, label, [0, 0, 0.04]);

  set.update(({ value, wave }) => {
    const p = clamp01(value(id));
    slider.position.y = travel + 0.14 - p * travel;
    slider.position.z = 0.065 + 0.04 * wave(id);
  });

  return slider;
}

/** P2 海洋旋流鱼群转盘底盘 */
function fishWheelDialCard() {
  return paint(520, 520, (c) => {
    c.save();
    c.translate(260, 260);
    const g = c.createRadialGradient(0, 0, 30, 0, 0, 248);
    g.addColorStop(0, '#369BB3');
    g.addColorStop(0.55, '#0B5E86');
    g.addColorStop(1, '#012F5B');
    c.beginPath();
    c.arc(0, 0, 248, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    c.clip();

    // 六道旋涡海流弧纹
    for (let k = 0; k < 6; k++) {
      c.save();
      c.rotate((k * Math.PI) / 3);
      c.strokeStyle = k % 2 === 0 ? '#7ad4ef75' : '#eadcc355';
      c.lineWidth = 14;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(62, 0, 138, -0.75, 0.85);
      c.stroke();
      // 轮缘柔和气泡装饰
      c.fillStyle = '#e7f9ff99';
      c.beginPath();
      c.arc(198, 22, 11, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    c.restore();

    // 奶油线迹外框与珊瑚橙中心铆钉
    c.strokeStyle = '#EADCC3';
    c.lineWidth = 9;
    c.beginPath();
    c.arc(260, 260, 244, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#FDDEBE';
    c.lineWidth = 4;
    c.setLineDash([12, 10]);
    c.beginPath();
    c.arc(260, 260, 222, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    for (const [r, col] of [
      [42, '#012652'],
      [33, '#E3713B'],
      [16, '#FDDEBE'],
    ] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(260, 260, r, 0, Math.PI * 2);
      c.fill();
    }
    grain(c);
  });
}

/** P2 独立鲜橙小鱼游动卡纸（丰富双层鱼群层次） */
function tinyOrangeFishCard(seed = 801) {
  return paint(180, 116, (c) => {
    const g = c.createLinearGradient(25, 22, 155, 96);
    g.addColorStop(0, '#FFA368');
    g.addColorStop(0.55, '#E3713B');
    g.addColorStop(1, '#BF4E22');
    c.fillStyle = g;
    // 尾鳍
    c.beginPath();
    c.moveTo(48, 58);
    c.quadraticCurveTo(18, 22, 10, 30);
    c.quadraticCurveTo(22, 58, 10, 86);
    c.quadraticCurveTo(18, 94, 48, 58);
    c.fill();
    // 圆胖鱼身
    c.beginPath();
    c.ellipse(102, 58, 62, 37, 0, 0, Math.PI * 2);
    c.fill();
    // 暖奶油鱼腹高光
    c.fillStyle = '#FDDEBE66';
    c.beginPath();
    c.ellipse(106, 70, 38, 16, 0.1, 0, Math.PI * 2);
    c.fill();
    // 背鳍
    c.fillStyle = '#F28B4E';
    c.beginPath();
    c.moveTo(82, 24);
    c.quadraticCurveTo(106, 4, 128, 26);
    c.closePath();
    c.fill();
    // 亮晶晶圆眼与微笑
    c.fillStyle = '#FFFDF4';
    c.beginPath();
    c.arc(136, 50, 10, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#182433';
    c.beginPath();
    c.arc(139, 50, 5.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.arc(141, 47, 2.2, 0, Math.PI * 2);
    c.fill();
    // 弧形鳃纹
    c.strokeStyle = '#9E381488';
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(124, 58, 20, Math.PI * 0.72, Math.PI * 1.28);
    c.stroke();
    impastoStrokes(c, 50, 26, 95, 62, ['#F2925A', '#E3713B'], 18, seed);
    grain(c);
  });
}

/** P3 掀开鱼鳃盖后显露的瘦长弯月形手绘羽状鳃丝（贴合鳃裂弧度、与原画油画棒水粉统一） */
function gillArchChamberCard() {
  return paint(168, 260, (c) => {
    // 瘦长弯月形鳃裂暗腔（弧口朝右贴合眼后鳃缘，绝非圆盘）
    c.save();
    c.beginPath();
    c.moveTo(116, 18);
    c.bezierCurveTo(42, 68, 36, 192, 114, 242);
    c.bezierCurveTo(132, 236, 140, 218, 126, 206);
    c.bezierCurveTo(88, 168, 90, 92, 128, 52);
    c.bezierCurveTo(140, 38, 132, 22, 116, 18);
    c.closePath();

    const cavity = c.createLinearGradient(44, 130, 136, 130);
    cavity.addColorStop(0, '#782636');
    cavity.addColorStop(0.45, '#B34357');
    cavity.addColorStop(1, '#E07585');
    c.fillStyle = cavity;
    c.fill();
    c.clip();

    // 三道贴合弯月弧度的柔和厚涂鳃弓与细腻羽状鳃丝
    const arches = [
      { ox: 12, col: '#D96678', feather: '#F7B4BE', lw: 8 },
      { ox: 26, col: '#EB8494', feather: '#FFD3DA', lw: 7 },
      { ox: 40, col: '#F6A8B4', feather: '#FFE8EC', lw: 6 },
    ] as const;

    for (const arch of arches) {
      c.strokeStyle = arch.col;
      c.lineWidth = arch.lw;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(108 + arch.ox * 0.25, 30);
      c.bezierCurveTo(42 + arch.ox, 84, 40 + arch.ox, 176, 106 + arch.ox * 0.25, 230);
      c.stroke();

      // 沿弧线向外梳状排布细密手绘羽状鳃丝
      c.strokeStyle = arch.feather;
      c.lineWidth = 2.6;
      for (let t = 0.08; t <= 0.92; t += 0.055) {
        const omt = 1 - t;
        const bx =
          omt * omt * omt * (108 + arch.ox * 0.25) +
          3 * omt * omt * t * (42 + arch.ox) +
          3 * omt * t * t * (40 + arch.ox) +
          t * t * t * (106 + arch.ox * 0.25);
        const by = omt * omt * omt * 30 + 3 * omt * omt * t * 84 + 3 * omt * t * t * 176 + t * t * t * 230;
        const tilt = (t - 0.5) * 0.45;
        c.beginPath();
        c.moveTo(bx, by);
        c.lineTo(bx - 15 * Math.cos(tilt), by + 11 * Math.sin(tilt));
        c.stroke();
      }
    }

    // 轻叠细腻油画棒与彩铅肌理融入原画质感
    impastoStrokes(c, 36, 22, 104, 216, ['#E6788A', '#B8475B', '#FAD0D7'], 34, 837, 0.2);
    c.restore();

    // 柔暖珊瑚橙内边高光，自然过渡至大橙鱼身
    c.strokeStyle = '#C95A3A99';
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(116, 20);
    c.bezierCurveTo(44, 70, 38, 190, 114, 240);
    c.stroke();
    grain(c);
  });
}

/** P4 平行四连杆海洋立柱卡纸 */
function liftStrutCard(seed = 840) {
  return paint(96, 360, (c) => {
    c.beginPath();
    c.roundRect(10, 8, 76, 344, 34);
    c.clip();
    watercolorWash(c, 0, 0, 96, 360, ['#60A7E5', '#1C7B94', '#024572'], seed);
    c.strokeStyle = '#FDDEBE';
    c.lineWidth = 8;
    c.stroke();
    // 装饰铜铆钉与水波箭头
    for (const y of [44, 316]) {
      c.fillStyle = '#012652';
      c.beginPath();
      c.arc(48, y, 14, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#FDDEBE';
      c.beginPath();
      c.arc(48, y, 8, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = '#FFF6DFcc';
    c.lineWidth = 6;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const y of [135, 195, 255]) {
      c.beginPath();
      c.moveTo(30, y);
      c.lineTo(48, y - 20);
      c.lineTo(66, y);
      c.stroke();
    }
    grain(c);
  });
}

/** P6 手风琴拱浪板单片（深普鲁士/青绿交替，带奶油浪尖） */
function accordionWavePlank(index: number) {
  const odd = index % 2 === 1;
  return paint(180, 290, (c) => {
    c.beginPath();
    c.moveTo(6, 284);
    c.lineTo(6, 48);
    c.bezierCurveTo(46, 8, 134, 8, 174, 48);
    c.lineTo(174, 284);
    c.closePath();
    const g = c.createLinearGradient(0, 12, 0, 284);
    g.addColorStop(0, odd ? '#389BB3' : '#1C7B94');
    g.addColorStop(0.58, odd ? '#0B5E86' : '#024572');
    g.addColorStop(1, '#012B54');
    c.fillStyle = g;
    c.fill();
    c.save();
    c.clip();
    impastoStrokes(
      c,
      0,
      20,
      180,
      260,
      odd ? ['#60A7E5', '#1C7B94', '#FDDEBE'] : ['#389BB3', '#024572', '#EADCC3'],
      45,
      900 + index * 13,
      -0.12,
    );
    // 浪尖奶油泡沫高光
    c.strokeStyle = '#FDDEBE';
    c.lineWidth = 11;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(12, 54);
    c.bezierCurveTo(50, 18, 130, 18, 168, 54);
    c.stroke();
    c.restore();
    // 折痕边线
    c.strokeStyle = '#9BD0F588';
    c.lineWidth = 4;
    c.strokeRect(4, 52, 172, 230);
    grain(c);
  });
}

/** P6 晶亮垂落水珠卡纸 */
function waterDropCard() {
  return paint(84, 118, (c) => {
    const g = c.createRadialGradient(34, 62, 4, 42, 68, 42);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.42, '#9BE6FA');
    g.addColorStop(0.85, '#2A95B8');
    g.addColorStop(1, '#0A547A');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(42, 8);
    c.quadraticCurveTo(72, 50, 74, 74);
    c.arc(42, 74, 32, 0, Math.PI);
    c.quadraticCurveTo(12, 50, 42, 8);
    c.closePath();
    c.fill();
    c.strokeStyle = '#FFF9E8cc';
    c.lineWidth = 4;
    c.stroke();
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.ellipse(31, 68, 7, 13, -0.35, 0, Math.PI * 2);
    c.fill();
  });
}

// =============================================================================
// 7 个独立精雕 3D 海洋立体舞台（封面 + 6 页不同纸艺机关）
// =============================================================================

/** 封面 3D 海洋舞台：三层镂空海浪、破水微笑座头鲸、环游橙鱼与暖阳白云 */
function buildCover(set: Diorama) {
  set.card(oceanBackdrop('surface'), { x: 0, z: -1.82, w: 5.82, h: 2.34, rim: 1, shadow: false });

  // 暖阳云朵（可点击互动）
  const leftCloud = set.card('sun-cloud', {
    x: -1.58,
    y: 1.46,
    z: -1.45,
    w: wFor('sun-cloud', 0.62),
    h: 0.62,
    shadow: false,
    rim: 2,
  });
  set.bind(leftCloud, 'cover-cloud', 'Warm sea cloud', [0, 0.5, 0]);
  const rightCloud = set.card('sun-cloud', {
    x: 1.56,
    y: 1.38,
    z: -1.52,
    w: -wFor('sun-cloud', 0.54),
    h: 0.54,
    shadow: false,
    rim: 2,
  });

  // 后景海浪层与暖金柔光（光晕挂在无缩放 hinge 上，完整收束在天幕轮廓内）
  set.card(oceanWaveCard('deep', 601), {
    x: 0,
    z: -1.05,
    w: 5.84,
    h: 1.12,
    rim: 1,
  });
  const glowBase = set.hinge(0.32, -1.52, 0.05, 0);
  const sunGlow = set.tintedGlow(glowBase, 0, 1.32, 0, 1.82, SUN_GLOW_STOPS);

  // 左右海底海带礁石
  const kelpLeft = set.card('coral-kelp', {
    x: -2.26,
    z: 0.55,
    w: wFor('coral-kelp', 1.38),
    h: 1.38,
    contact: 1.1,
  });
  const kelpRight = set.card('coral-kelp', {
    x: 2.28,
    z: 0.42,
    w: -wFor('coral-kelp', 1.24),
    h: 1.24,
    contact: 1.0,
  });

  // 头顶轻微水雾
  const mist = set.card('spout-mist', {
    x: -0.05,
    y: 1.38,
    z: -0.18,
    w: wFor('spout-mist', 0.92),
    h: 0.92,
    shadow: false,
    rim: 2,
  });

  // 中央破水微笑小鲸鱼主角
  const whale = set.card('whale-surface', {
    x: -0.08,
    y: 0.14,
    z: 0.16,
    w: wFor('whale-surface', 1.72),
    h: 1.72,
    contact: 2.1,
  });
  set.bind(whale, 'cover-whale', 'Little Whale', [0, 0.52, 0]);

  // 右侧环游橙鱼群
  const fish = set.card('fish-school', {
    x: 1.56,
    y: 0.28,
    z: 0.62,
    w: wFor('fish-school', 1.06),
    h: 1.06,
    contact: 1.0,
  });
  set.bind(fish, 'cover-fish', 'Orange fish school', [0, 0.52, 0]);

  // 中景与前景卷浪（层叠景深）
  const midWave = set.card('wave-crest', {
    x: -1.18,
    z: 0.72,
    w: wFor('wave-crest', 1.08),
    h: 1.08,
    rim: 2,
  });
  const frontWave = set.card(oceanWaveCard('foam', 609), {
    x: 0.48,
    z: 1.24,
    w: 4.95,
    h: 0.68,
    rim: 2,
  });

  set.update(({ time, wave }) => {
    const whaleJump = wave('cover-whale');
    const fishHop = wave('cover-fish');
    const cloudBob = wave('cover-cloud');

    leftCloud.position.x = 0.14 * Math.sin(time * 0.45);
    leftCloud.position.y = cloudBob * 0.22;
    rightCloud.position.x = 0.16 * Math.cos(time * 0.38);

    sunGlow.material.opacity = 0.48 + 0.14 * Math.sin(time * 1.4) + 0.22 * whaleJump;

    whale.position.y = 0.055 * Math.sin(time * 1.65) + whaleJump * 0.34;
    whale.rotation.z = 0.032 * Math.sin(time * 1.2) + whaleJump * 0.12;

    mist.position.y = 0.06 * Math.sin(time * 2.1) + whaleJump * 0.38;
    const mistScale = 0.88 + 0.12 * Math.sin(time * 2.1) + whaleJump * 0.32;
    mist.scale.set(wFor('spout-mist', 0.92) * mistScale, 0.92 * mistScale, 0.02);

    fish.position.x = 0.12 * Math.sin(time * 1.9) - fishHop * 0.28;
    fish.position.y = 0.07 * Math.cos(time * 2.2) + fishHop * 0.3;
    fish.rotation.z = 0.08 * Math.sin(time * 2.4) + fishHop * 0.22;

    midWave.position.x = 0.08 * Math.sin(time * 1.3);
    frontWave.position.x = -0.1 * Math.sin(time * 1.45 + 0.9);
    kelpLeft.rotation.z = 0.045 * Math.sin(time * 1.5);
    kelpRight.rotation.z = -0.045 * Math.sin(time * 1.4 + 1.1);
  });
}

/** P1 `deep-dive` — `pull-tab`(down) 深潜俯冲滑轨 + 丁达尔光束 + 6 枚上升气泡 */
function buildDeepDive(set: Diorama, spread: SpreadSpec) {
  const pullMech = set.mech('pull-tab');
  const whaleChar = spread.characters[0]!;
  const kelpSpot = spread.hotspots[1]!;

  set.card(oceanBackdrop('underwater-sun'), { x: 0, z: -1.82, w: 5.82, h: 2.34, rim: 1, shadow: false });

  // 3 条完全羽化的斜向水下丁达尔柔光束（无纸边硬线、depthWrite=false，完整收束于天幕内）
  const beamBase = set.hinge(0, -1.52, 0.05, 0);
  const beamXs = [-1.32, -0.18, 0.94] as const;
  const beams = beamXs.map((bx, i) => {
    const beam = set.tintedGlow(beamBase, bx, 1.12, i * 0.03, 1, SUN_GLOW_STOPS);
    beam.scale.set(0.64, 1.85, 1);
    beam.rotation.z = -0.24;
    beam.material.opacity = 0.34;
    return beam;
  });

  // 顶部阳光海面波浪条（随下潜上移营造深潜景深）
  const topWave = set.card('wave-crest', {
    x: -0.28,
    y: 1.48,
    z: -1.08,
    w: wFor('wave-crest', 0.82),
    h: 0.82,
    shadow: false,
    rim: 2,
  });
  const surfaceGlow = set.tintedGlow(beamBase, -0.22, 1.48, 0.14, 1.62, SUN_GLOW_STOPS);

  // 深海中景海浪条
  const deepWave = set.card(oceanWaveCard('deep', 611), {
    x: -0.18,
    z: -0.68,
    w: 5.45,
    h: 1.02,
    rim: 1,
  });

  // 左侧海底海带（绑定独立热区 hs-s1-kelp）与右侧陪衬海带
  const kelpLeft = set.card('coral-kelp', {
    x: -1.86,
    z: 0.56,
    w: wFor('coral-kelp', 1.48),
    h: 1.48,
    contact: 1.2,
  });
  set.bind(kelpLeft, kelpSpot.id, kelpSpot.label, [0, 0.52, 0]);

  const kelpRight = set.card('coral-kelp', {
    x: 0.96,
    z: -0.42,
    w: -wFor('coral-kelp', 1.15),
    h: 1.15,
    contact: 0.9,
  });

  // 中央俯冲小鲸鱼主角（初始停在阳光水面，下拉后大幅潜向深蓝海底）
  const whalePivot = set.hinge(-0.28, 0.26, 0.08, pageY(-0.28) + 0.05);
  const whale = set.card('whale-dive', {
    parent: whalePivot,
    x: 0,
    y: 0.88,
    z: 0,
    w: wFor('whale-dive', 1.78),
    h: 1.78,
    contact: 1.45,
  });
  set.bind(whale, whaleChar.id, whaleChar.name, [0, 0.5, 0], pullMech.id);

  // 6 枚晶亮上升气泡（随下潜进度从鲸身串起升向明亮海面）
  const bubbles = Array.from({ length: 6 }, (_, i) =>
    set.card(pearlBubbleCard(i % 2 === 0 ? '#B5EEFF' : '#E2F9FF'), {
      x: -0.78 + i * 0.25,
      y: 0.42 + (i % 3) * 0.14,
      z: 0.54 + (i % 2) * 0.12,
      w: 0.18 + (i % 3) * 0.04,
      h: 0.18 + (i % 3) * 0.04,
      shadow: false,
      rim: 1,
    }),
  );

  // 右侧定制海洋竖直下拉条（s1-pull-dive）
  oceanPullTab(set, pullMech.id, 1.88, 0.52, pullMech.travelDistance, pullMech.label);
  bindEffectTrigger(set, pullMech.id, 'p1-dive', 'threshold');

  set.update(({ value, time, wave }) => {
    const p = clamp01(value(pullMech.id));
    const dive = smoothstep(0.02, 0.98, p);
    const whaleHop = wave(whaleChar.id);
    const kelpTap = wave(kelpSpot.id);

    // 小鲸鱼沿优雅弧线头朝下尾朝上潜入深海
    whale.position.set(
      0.34 * dive + 0.05 * Math.sin(time * 1.4),
      0.92 - 0.88 * dive + 0.16 * arc(dive) + 0.04 * Math.sin(time * 1.9) + whaleHop * 0.2,
      0.34 * dive,
    );
    whale.rotation.z = 0.18 - 0.48 * dive - 0.12 * arc(dive) + 0.03 * Math.sin(time * 1.7) + whaleHop * 0.14;
    whale.rotation.x = -0.09 + 0.14 * dive;

    // 阳光海面与深海浪层反向视差，凸显下潜纵深
    topWave.position.y = 0.26 * dive + 0.04 * Math.sin(time * 1.6);
    deepWave.position.y = -0.2 * dive;
    deepWave.position.x = -0.18 * dive + 0.06 * Math.sin(time * 1.1);
    surfaceGlow.material.opacity = 0.65 - 0.22 * dive + 0.1 * Math.sin(time * 2.1);

    beams.forEach((beam, i) => {
      beam.position.x = beamXs[i]! + 0.18 * dive + 0.07 * Math.sin(time * 0.9 + i);
      beam.rotation.z = -0.26 - 0.08 * dive;
      beam.material.opacity = 0.4 - 0.12 * dive + 0.05 * Math.sin(time * 1.5 + i);
    });

    kelpLeft.rotation.z = 0.06 * Math.sin(time * 1.8) + 0.22 * kelpTap;
    kelpLeft.position.y = 0.14 * kelpTap;
    kelpRight.rotation.z = -0.05 * Math.sin(time * 1.6 + 0.8);

    // 6 枚气泡在深潜推进后亮起并随水流轻柔上升摇曳
    const bubbleShow = smoothstep(0.12, 0.82, p);
    bubbles.forEach((b, i) => {
      const rise = 0.96 * bubbleShow + 0.12 * Math.sin(time * 2.4 + i * 1.1) * bubbleShow;
      const s = 0.15 + 0.1 * (i % 3) * 0.5;
      const vis = bubbleShow > 0.02 || kelpTap > 0.02;
      b.visible = vis;
      const scale = Math.max(0.001, (0.35 + 0.85 * bubbleShow + 0.45 * kelpTap) * s);
      b.position.x = 0.14 * Math.sin(time * 2.2 + i * 1.3) - 0.18 * dive;
      b.position.y = rise + 0.28 * kelpTap;
      b.scale.set(scale, scale, 0.015);
    });
  });
}

/** P2 `orange-school` — `wheel` 双层回旋橙鱼群转盘绕鲸鼻欢游 */
function buildOrangeSchool(set: Diorama, spread: SpreadSpec) {
  const wheel = set.mech('wheel');
  const whaleChar = spread.characters[0]!;
  const fishChar = spread.characters[1]!;

  set.card(oceanBackdrop('deep-sea'), { x: 0, z: -1.82, w: 5.82, h: 2.34, rim: 1, shadow: false });

  // 深海海浪与双侧海草营造水下舞台
  set.card(oceanWaveCard('deep', 621), {
    x: 0,
    z: -1.16,
    w: 5.75,
    h: 1.05,
    rim: 1,
  });
  const glowBase = set.hinge(0.65, -1.28, 0.05, 0);
  const seaGlow = set.tintedGlow(glowBase, 0, 1.15, 0, 1.98, SEA_GLOW_STOPS);

  const kelpLeft = set.card('coral-kelp', {
    x: -2.35,
    z: 0.48,
    w: wFor('coral-kelp', 1.36),
    h: 1.36,
    contact: 1.0,
  });
  const kelpRight = set.card('coral-kelp', {
    x: 2.24,
    z: 0.65,
    w: -wFor('coral-kelp', 1.42),
    h: 1.42,
    contact: 1.1,
  });

  // 左侧侧身微笑的小鲸鱼（靠左下方稳固构图，完整露出温暖笑脸与眼睛）
  const whale = set.card('whale-swim', {
    x: -1.48,
    y: 0.06,
    z: 0.5,
    w: wFor('whale-swim', 1.44),
    h: 1.44,
    contact: 1.75,
  });
  set.bind(whale, whaleChar.id, whaleChar.name, [-0.04, 0.46, 0]);

  // 右侧双层回旋橙鱼群转盘（抬升离地确保完整圆环零截底）
  const wheelBase = set.hinge(1.18, -0.18, 0.08, 1.14);
  const hub = pivot(wheelBase, 0, 0, 0);
  const dialCard = set.card(fishWheelDialCard(), {
    parent: hub,
    x: 0,
    y: -0.88,
    z: 0,
    w: 1.76,
    h: 1.76,
    lean: 0,
    rim: 2,
  });
  dialCard.userData.handle = wheel.id;

  // 第一层转盘外环：两组鲜橙鱼群精灵对称分布
  const schoolA = set.card('fish-school', {
    parent: hub,
    x: 0.5,
    y: -0.2,
    z: 0.12,
    w: wFor('fish-school', 0.84),
    h: 0.84,
    lean: 0,
    rim: 2,
  });
  const schoolB = set.card('fish-school', {
    parent: hub,
    x: -0.54,
    y: -0.62,
    z: 0.14,
    w: -wFor('fish-school', 0.8),
    h: 0.8,
    lean: 0,
    rim: 2,
  });
  schoolA.userData.handle = wheel.id;
  schoolB.userData.handle = wheel.id;

  // 第二层内环：3 条独立程序化小橙鱼随转盘反向微旋增加灵动层次
  const miniFish = Array.from({ length: 3 }, (_, i) => {
    const f = set.card(tinyOrangeFishCard(810 + i * 17), {
      parent: hub,
      x: Math.cos((i * Math.PI * 2) / 3) * 0.56,
      y: Math.sin((i * Math.PI * 2) / 3) * 0.56 - 0.12,
      z: 0.22,
      w: 0.4,
      h: 0.26,
      lean: 0,
      rim: 1,
    });
    f.userData.handle = wheel.id;
    return f;
  });

  // 把转盘主交互锚点放在转盘右中下侧（与左鲸鱼和上方领航橙鱼形成宽裕大三角）
  set.bind(wheelBase, wheel.id, wheel.label, [0.52, -0.34, 0.24]);

  // 前景领航橙鱼角色（位于鲸鼻右上方蔚蓝空位，旋转欢游绝不遮挡鲸鱼面部）
  const leadFish = set.card('fish-school', {
    x: 0.68,
    y: 1.16,
    z: 0.56,
    w: -wFor('fish-school', 0.96),
    h: 0.96,
    contact: 0.9,
  });
  set.bind(leadFish, fishChar.id, fishChar.name, [0, 0.5, 0], wheel.id);

  // 4 枚环游气泡
  const bubbles = Array.from({ length: 4 }, (_, i) =>
    set.card(pearlBubbleCard('#BCEEFF'), {
      x: -0.22 + i * 0.48,
      y: 0.62 + (i % 2) * 0.42,
      z: 0.72,
      w: 0.14,
      h: 0.14,
      shadow: false,
      rim: 1,
    }),
  );

  bindEffectTrigger(set, wheel.id, 'p2-fish', 'wheel');

  set.update(({ value, time, wave }) => {
    const p = clamp01(value(wheel.id));
    const swirl = smoothstep(0.02, 0.98, p);
    const whaleHop = wave(whaleChar.id);
    const fishHop = wave(fishChar.id);

    // 转盘畅快旋转 240°
    hub.rotation.z = -Math.PI * 1.35 * p;
    // 鱼群精灵抵消部分自转保持欢快游姿
    schoolA.rotation.z = Math.PI * 0.85 * p + 0.08 * Math.sin(time * 3.1);
    schoolB.rotation.z = Math.PI * 0.85 * p - 0.08 * Math.cos(time * 2.7);
    miniFish.forEach((f, i) => {
      f.rotation.z = Math.PI * 1.35 * p + 0.12 * Math.sin(time * 3.6 + i * 2);
    });

    // 领航橙鱼群旋转后欢快划弧游至鲸鼻右上方空位（与小鲸鱼脸部清晰错位）
    leadFish.position.set(
      -0.5 * swirl + 0.07 * Math.sin(time * 2.2),
      0.16 * swirl + 0.18 * arc(swirl) + 0.05 * Math.cos(time * 2.5) + fishHop * 0.22,
      0.18 * swirl,
    );
    leadFish.rotation.z = 0.22 * arc(swirl) + 0.06 * Math.sin(time * 2.6) + fishHop * 0.18;

    // 小鲸鱼亮眼欢喜轻迎抬头（稳居左下方完整露脸）
    whale.position.set(
      0.1 * swirl,
      0.08 * swirl + 0.04 * Math.sin(time * 1.7) + whaleHop * 0.22,
      0.06 * swirl,
    );
    whale.rotation.z = 0.15 * swirl + 0.03 * Math.sin(time * 1.5) + whaleHop * 0.14;

    seaGlow.material.opacity = 0.34 + 0.42 * swirl + 0.08 * Math.sin(time * 2.0);
    kelpLeft.rotation.z = 0.05 * Math.sin(time * 1.4);
    kelpRight.rotation.z = -0.05 * Math.sin(time * 1.5 + 0.7) - 0.1 * swirl;

    bubbles.forEach((b, i) => {
      const s = 0.11 + 0.08 * swirl;
      b.visible = swirl > 0.04 || fishHop > 0.02;
      b.position.x = -0.35 * swirl + 0.1 * Math.sin(time * 2.3 + i);
      b.position.y = 0.42 * swirl + 0.08 * Math.cos(time * 2.6 + i * 1.3);
      b.scale.set(Math.max(0.001, s), Math.max(0.001, s), 0.014);
    });
  });
}

/** P3 `tiny-gills` — `flap`(hinge=left) 微距巨型立体橙鱼 + 可开合弧形鱼鳃盖吐银蓝气泡 */
function buildTinyGills(set: Diorama, spread: SpreadSpec) {
  const gillFlap = set.mech('flap');
  const fishChar = spread.characters[0]!;
  const bubbleSpot = spread.hotspots[1]!;

  set.card(oceanBackdrop('deep-sea'), { x: 0, z: -1.82, w: 5.82, h: 2.34, rim: 1, shadow: false });

  // 远景游弋的小伙伴小鱼群与底角海草，凸显前景巨型橙鱼的微距尺度
  const farSchool = set.card('fish-school', {
    x: -1.88,
    y: 1.18,
    z: -1.25,
    w: wFor('fish-school', 0.68),
    h: 0.68,
    shadow: false,
    rim: 1,
  });
  const kelpLeft = set.card('coral-kelp', {
    x: -2.32,
    z: 0.62,
    w: wFor('coral-kelp', 1.18),
    h: 1.18,
    contact: 0.95,
  });
  const kelpRight = set.card('coral-kelp', {
    x: 2.32,
    z: 0.48,
    w: -wFor('coral-kelp', 1.12),
    h: 1.12,
    contact: 0.9,
  });

  // 微距巨型立体橙鱼整体舞台组（fish-closeup 眼睛在右侧 0.86，眼后鳃部在相对鱼中心偏右 +0.44）
  const fishStage = set.hinge(-0.18, 0.22, 0.08, pageY(-0.18) + 0.14);
  const fishBodyPivot = pivot(fishStage, 0, 0, 0);

  const bigFish = set.card('fish-closeup', {
    parent: fishBodyPivot,
    x: 0,
    y: 0,
    z: 0,
    w: wFor('fish-closeup', 2.08),
    h: 2.08,
    contact: 2.55,
  });
  // 将橙鱼角色锚点置于鱼身偏左中后段，与右侧鱼鳃盖保持充裕间距
  set.bind(bigFish, fishChar.id, fishChar.name, [-0.26, 0.5, 0]);

  // 鳃腔底层：瘦长弯月形手绘羽状鳃丝（收小避开右侧鱼眼，闭盖时藏于鳃盖后）
  const gillChamber = set.card(gillArchChamberCard(), {
    parent: fishBodyPivot,
    x: 0.44,
    y: 0.68,
    z: 0.045,
    w: 0.42,
    h: 0.66,
    lean: -0.09,
    rim: 0,
  });
  const gillGlow = set.tintedGlow(fishBodyPivot, 0.44, 1.0, 0.072, 0.72, GILL_GLOW_STOPS);

  // 可开合弧形鱼鳃盖（绕左铰链轻柔掀起 42°，完整保留手绘彩绘掀盖立体感）
  const flapHinge = pivot(fishBodyPivot, 0.2, 0.6, 0.095);
  const gillCover = set.card('fish-gill', {
    parent: flapHinge,
    x: 0.3,
    y: 0,
    z: 0,
    w: wFor('fish-gill', 0.82),
    h: 0.82,
    lean: -0.09,
    duplex: true,
    rim: 2,
    thickness: 0.032,
  });
  set.bind(gillCover, gillFlap.id, gillFlap.label, [0.12, 0.52, 0.08]);

  // 鳃缝吐出的 6 枚银蓝微气泡流（随鳃盖掀开从鳃缝飘向左上）
  const gillBubbles = Array.from({ length: 6 }, (_, i) =>
    set.card(pearlBubbleCard(i % 2 === 0 ? '#D4F5FF' : '#8EE0FA'), {
      x: 0.24 - i * 0.25,
      y: 0.96 + i * 0.14,
      z: 0.44 + (i % 2) * 0.1,
      w: 0.16 + (i % 3) * 0.04,
      h: 0.16 + (i % 3) * 0.04,
      shadow: false,
      rim: 1,
    }),
  );

  // 右侧独立银蓝气泡热区（hs-s3-breathe，距离鳃盖 > 1.3 单位）
  const bubbleClusterBase = set.hinge(1.86, 0.42, 0.14, 0.55);
  const bigBubble = set.card(pearlBubbleCard('#CFF4FF'), {
    parent: bubbleClusterBase,
    x: 0,
    y: 0.25,
    z: 0,
    w: 0.52,
    h: 0.52,
    shadow: false,
    rim: 2,
  });
  set.card(pearlBubbleCard('#8FDDF8'), {
    parent: bubbleClusterBase,
    x: -0.24,
    y: 0.72,
    z: 0.05,
    w: 0.28,
    h: 0.28,
    shadow: false,
    rim: 1,
  });
  set.bind(bigBubble, bubbleSpot.id, bubbleSpot.label, [0, 0.52, 0]);

  bindEffectTrigger(set, gillFlap.id, 'p3-gills', 'threshold');

  set.update(({ value, time, wave }) => {
    const p = clamp01(value(gillFlap.id));
    const openFlap = smoothstep(0.02, 0.98, p);
    const fishTap = wave(fishChar.id);
    const bubbleTap = wave(bubbleSpot.id);

    // 鳃盖最大开角控制在约 42°（-0.74 rad），既露出瘦长弯月粉鳃丝，又完整保留彩绘盖板立体感
    const breathePulse = openFlap * 0.08 * Math.sin(time * 4.2);
    flapHinge.position.set(0.2 - 0.14 * openFlap, 0.6 + 0.03 * openFlap, 0.095 + 0.08 * openFlap);
    flapHinge.rotation.y = -0.74 * openFlap - breathePulse;
    flapHinge.rotation.z = 0.08 * openFlap;

    // 瘦长弯月形羽状鳃丝在掀盖后自然显露，微光克制柔和
    gillChamber.visible = openFlap > 0.05;
    gillChamber.scale.set(0.42 * (0.78 + 0.26 * openFlap), 0.66 * (0.85 + 0.18 * openFlap), 0.018);
    gillGlow.material.opacity = 0.42 * openFlap * (0.88 + 0.12 * Math.sin(time * 4.2));

    // 巨型橙鱼整体轻柔呼吸律动
    fishBodyPivot.position.y = 0.04 * Math.sin(time * 1.9) + 0.08 * openFlap + 0.2 * fishTap;
    fishBodyPivot.rotation.z = 0.025 * Math.sin(time * 1.7) - 0.05 * openFlap + 0.1 * fishTap;

    // 鳃缝吐出一串晶亮银蓝微气泡
    gillBubbles.forEach((b, i) => {
      const show = smoothstep(0.14, 0.75, openFlap);
      const drift = (0.35 + 0.55 * show) * Math.sin(time * 2.8 + i * 0.95);
      b.visible = show > 0.02 || bubbleTap > 0.02;
      const baseScale = 0.14 + (i % 3) * 0.045;
      const sc = Math.max(0.001, baseScale * (0.25 + 0.95 * show + 0.35 * bubbleTap));
      b.position.x = -0.32 * show + 0.06 * drift;
      b.position.y = 0.38 * show + 0.09 * Math.cos(time * 2.4 + i) + 0.2 * bubbleTap;
      b.scale.set(sc, sc, 0.015);
    });

    bigBubble.position.y = 0.25 + 0.06 * Math.sin(time * 2.2) + 0.32 * bubbleTap + 0.16 * openFlap;
    bigBubble.rotation.z = 0.12 * bubbleTap;

    farSchool.position.x = 0.22 * Math.sin(time * 0.9);
    kelpLeft.rotation.z = 0.05 * Math.sin(time * 1.5);
    kelpRight.rotation.z = -0.05 * Math.sin(time * 1.4 + 0.9);
  });
}

/** P4 `swim-up` — `parallel-box` 垂直升浮四连杆冲向波光阳光水面 */
function buildSwimUp(set: Diorama, spread: SpreadSpec) {
  const liftBox = set.mech('parallel-box');
  const whaleChar = spread.characters[0]!;
  const fishChar = spread.characters[1]!;

  set.card(oceanBackdrop('underwater-sun'), { x: 0, z: -1.82, w: 5.82, h: 2.34, rim: 1, shadow: false });

  // 顶层阳光水面波光与白云（升浮后波光绽放，完整收束在天幕内）
  const skyCloud = set.card('sun-cloud', {
    x: 1.52,
    y: 1.54,
    z: -1.55,
    w: wFor('sun-cloud', 0.46),
    h: 0.46,
    shadow: false,
    rim: 1,
  });
  const topWave = set.card('wave-crest', {
    x: 0.08,
    y: 1.48,
    z: -0.92,
    w: wFor('wave-crest', 0.88),
    h: 0.88,
    shadow: false,
    rim: 2,
  });
  const glowBase = set.hinge(0.05, -1.28, 0.05, 0);
  const sunGlow = set.tintedGlow(glowBase, 0, 1.42, 0, 1.76, SUN_GLOW_STOPS);

  // 底部深海海带与留在深水下方挥尾告别的橙鱼群（char-fish-s4）
  const kelpLeft = set.card('coral-kelp', {
    x: -2.28,
    z: 0.25,
    w: wFor('coral-kelp', 1.24),
    h: 1.24,
    contact: 1.0,
  });
  const kelpRight = set.card('coral-kelp', {
    x: 2.24,
    z: 0.36,
    w: -wFor('coral-kelp', 1.18),
    h: 1.18,
    contact: 0.95,
  });
  const deepFish = set.card('fish-school', {
    x: -1.58,
    y: 0.08,
    z: 0.68,
    w: wFor('fish-school', 1.02),
    h: 1.02,
    contact: 1.0,
  });
  set.bind(deepFish, fishChar.id, fishChar.name, [0, 0.5, 0]);

  // 平行四连杆垂直升浮机构（s4-box-rise）：左右双立柱 + 横托浪台 + 昂首小鲸鱼
  const boxBase = set.hinge(0.18, 0.14, 0.1, pageY(0.18) + 0.04);
  const leftStrut = set.card(liftStrutCard(841), {
    parent: boxBase,
    x: -0.78,
    y: 0,
    z: -0.22,
    w: 0.26,
    h: 1.02,
    lean: 0,
    rim: 1,
  });
  const rightStrut = set.card(liftStrutCard(842), {
    parent: boxBase,
    x: 0.88,
    y: 0,
    z: -0.22,
    w: 0.26,
    h: 1.02,
    lean: 0,
    rim: 1,
  });
  const liftPlatform = set.card(oceanWaveCard('teal', 641), {
    parent: boxBase,
    x: 0.05,
    y: 0.42,
    z: -0.05,
    w: 2.46,
    h: 0.54,
    lean: -0.08,
    rim: 2,
  });

  leftStrut.userData.handle = liftBox.id;
  rightStrut.userData.handle = liftBox.id;
  liftPlatform.userData.handle = liftBox.id;
  // 把四连杆机关把手锚点设在右立柱外侧清晰区
  const boxHandle = set.bind(rightStrut, liftBox.id, liftBox.label, [0.85, 0.62, 0.16]);

  // 中央昂首冲向阳光的小鲸鱼（乘四连杆垂直托举上升）
  const whale = set.card('whale-up', {
    parent: boxBase,
    x: -0.14,
    y: 0.04,
    z: 0.16,
    w: wFor('whale-up', 1.48),
    h: 1.48,
    contact: 1.5,
  });
  set.bind(whale, whaleChar.id, whaleChar.name, [0, 0.5, 0], liftBox.id);

  // 6 枚随鲸鱼尾后升起的闪耀气泡
  const trailBubbles = Array.from({ length: 6 }, (_, i) =>
    set.card(pearlBubbleCard(i % 2 === 0 ? '#FFF6DA' : '#B5EEFF'), {
      x: -0.45 + i * 0.24,
      y: 0.24 + (i % 3) * 0.18,
      z: 0.48 + (i % 2) * 0.08,
      w: 0.16,
      h: 0.16,
      shadow: false,
      rim: 1,
    }),
  );

  bindEffectTrigger(set, liftBox.id, 'p4-swim-up', 'threshold');

  set.update(({ value, time, wave }) => {
    const p = clamp01(value(liftBox.id));
    const rise = smoothstep(0.02, 0.98, p);
    const whaleHop = wave(whaleChar.id);
    const fishHop = wave(fishChar.id);

    // 真实四连杆几何：两根等长立柱由后倾 -0.96rad 挺直为 0rad，托台保持水平大幅抬升
    const angle = -0.96 * (1 - rise);
    const liftY = 0.92 * Math.cos(angle) - 0.52;
    const slideZ = 0.54 * Math.sin(angle);

    leftStrut.rotation.x = angle;
    rightStrut.rotation.x = angle;
    liftPlatform.position.set(0.05, 0.42 + liftY, -0.05 + slideZ);
    boxHandle.anchor.position.set(0.85, 0.62, 0.16);

    // 小鲸鱼借四连杆势能昂首直冲明亮水面（终态顶端稳收在画幅天幕内）
    whale.position.set(
      -0.14 + 0.06 * Math.sin(time * 2.2),
      0.04 + 0.78 * rise + 0.14 * arc(rise) + whaleHop * 0.2,
      0.16 + 0.2 * rise,
    );
    whale.rotation.z = -0.1 + 0.14 * rise + 0.04 * Math.sin(time * 2.4) + whaleHop * 0.12;
    whale.rotation.x = -0.09 - 0.12 * rise;

    // 顶部阳光波光剧烈增强，呼应冲向太阳
    sunGlow.material.opacity = 0.28 + 0.68 * rise + 0.06 * Math.sin(time * 2.5);
    topWave.position.x = 0.08 + 0.12 * Math.sin(time * 1.8);
    topWave.position.y = 0.06 * Math.cos(time * 2.1) + 0.1 * rise;
    skyCloud.position.x = 0.14 * Math.sin(time * 0.45);

    // 深海底部橙鱼欢快摇尾仰望告别
    deepFish.position.x = 0.08 * Math.sin(time * 2.1) + 0.12 * rise;
    deepFish.position.y = 0.05 * Math.cos(time * 2.4) + 0.26 * fishHop;
    deepFish.rotation.z = 0.16 * rise + 0.08 * Math.sin(time * 3.1) + 0.2 * fishHop;

    kelpLeft.rotation.z = 0.05 * Math.sin(time * 1.5);
    kelpRight.rotation.z = -0.05 * Math.sin(time * 1.6 + 0.6);

    trailBubbles.forEach((b, i) => {
      const show = smoothstep(0.08, 0.72, rise);
      b.visible = show > 0.02;
      const sc = Math.max(0.001, (0.12 + (i % 3) * 0.035) * show);
      b.position.x = 0.1 * Math.sin(time * 2.6 + i * 1.2);
      b.position.y = 0.72 * show + 0.08 * Math.sin(time * 3.0 + i);
      b.scale.set(sc, sc, 0.015);
    });
  });
}

/** P5 `misty-spout` — `v-fold` 头顶扇形白雾喷泉弹出机关 + 双层开合海浪前景 */
function buildMistySpout(set: Diorama, spread: SpreadSpec) {
  const spoutFold = set.mech('v-fold');
  const whaleChar = spread.characters[0]!;
  const cloudSpot = spread.hotspots[1]!;

  set.card(oceanBackdrop('surface'), { x: 0, z: -1.82, w: 5.82, h: 2.34, rim: 1, shadow: false });

  // 左上角可点暖阳白云（hs-s5-whoosh）与右侧陪衬白云
  const leftCloud = set.card('sun-cloud', {
    x: -1.78,
    y: 1.48,
    z: -1.32,
    w: wFor('sun-cloud', 0.64),
    h: 0.64,
    shadow: false,
    rim: 2,
  });
  set.bind(leftCloud, cloudSpot.id, cloudSpot.label, [0, 0.5, 0]);

  const rightCloud = set.card('sun-cloud', {
    x: 1.84,
    y: 1.42,
    z: -1.42,
    w: -wFor('sun-cloud', 0.54),
    h: 0.54,
    shadow: false,
    rim: 1,
  });

  // 远景深海浪带
  set.card(oceanWaveCard('deep', 651), { x: 0, z: -0.96, w: 5.8, h: 0.92, rim: 1 });

  // 头顶 V-Fold 扇形白雾喷泉弹出机关（3 片叠层 spout-mist：中柱 + 左右对称张开扇翼）
  const spoutBase = set.hinge(0.18, -0.04, 0.08, pageY(0.18) + 0.68);
  const spoutCenter = set.card('spout-mist', {
    parent: spoutBase,
    x: 0,
    y: 0,
    z: 0,
    w: wFor('spout-mist', 1.38),
    h: 1.38,
    lean: 0,
    shadow: false,
    rim: 2,
  });
  const spoutLeft = set.card('spout-mist', {
    parent: spoutBase,
    x: -0.18,
    y: 0,
    z: -0.05,
    w: -wFor('spout-mist', 1.18),
    h: 1.18,
    lean: 0,
    shadow: false,
    rim: 2,
  });
  const spoutRight = set.card('spout-mist', {
    parent: spoutBase,
    x: 0.18,
    y: 0,
    z: -0.05,
    w: wFor('spout-mist', 1.18),
    h: 1.18,
    lean: 0,
    shadow: false,
    rim: 2,
  });
  const rainbowHalo = set.tintedGlow(spoutBase, 0, 0.72, -0.1, 1.56, RAINBOW_MIST_STOPS);

  spoutLeft.userData.handle = spoutFold.id;
  spoutRight.userData.handle = spoutFold.id;
  // 把 V-Fold 喷泉锚点设在鲸鱼头顶上方中央偏右，避免与左下鲸鱼主体锚点重叠
  set.bind(spoutBase, spoutFold.id, spoutFold.label, [0.34, 0.68, 0.18]);

  // 破水微笑的小鲸鱼上半身（置于海面中央）
  const whale = set.card('whale-surface', {
    x: -0.04,
    y: 0.08,
    z: 0.28,
    w: wFor('whale-surface', 1.66),
    h: 1.66,
    contact: 2.2,
  });
  // 将鲸鱼角色锚点置于鲸身左下方，与头顶喷泉清晰分层
  set.bind(whale, whaleChar.id, whaleChar.name, [-0.26, 0.36, 0.08], spoutFold.id);

  // 前景双层开合海浪（喷水瞬间向左右分涌激起浪花）
  const waveLeft = set.card('wave-crest', {
    x: -1.24,
    z: 0.88,
    w: wFor('wave-crest', 1.12),
    h: 1.12,
    rim: 2,
  });
  const waveRight = set.card('wave-crest', {
    x: 1.24,
    z: 0.92,
    w: -wFor('wave-crest', 1.12),
    h: 1.12,
    rim: 2,
  });

  // 6 枚四散水雾晶珠（集中绽放在白雾喷泉中上方晴空区，完全远离鲸鱼嘴角）
  const sprayDrops = Array.from({ length: 6 }, (_, i) =>
    set.card(pearlBubbleCard(i % 2 === 0 ? '#FFFFFF' : '#D2F2FF'), {
      x: 0.18,
      y: 1.5,
      z: 0.18,
      w: 0.14,
      h: 0.14,
      shadow: false,
      rim: 1,
    }),
  );

  bindEffectTrigger(set, spoutFold.id, 'p5-spout', 'threshold');

  set.update(({ value, time, wave }) => {
    const p = clamp01(value(spoutFold.id));
    const whoosh = smoothstep(0.02, 0.98, p);
    const whaleHop = wave(whaleChar.id);
    const cloudTap = wave(cloudSpot.id);

    // V-Fold 白雾喷泉：初态低伏收折，触动后“呼——”地冲天扇形展开且绝不切顶！
    const hScale = 0.16 + 0.88 * whoosh + 0.04 * Math.sin(time * 3.4) * whoosh;
    const wScale = 0.28 + 0.76 * whoosh;
    spoutCenter.scale.set(wFor('spout-mist', 1.38) * wScale, 1.38 * hScale, 0.024);
    spoutCenter.position.y = 0.14 * whoosh + 0.04 * Math.sin(time * 3.2) * whoosh;
    spoutCenter.rotation.x = -0.78 * (1 - whoosh);

    const wingScale = Math.max(0.001, 0.12 + 0.88 * whoosh);
    spoutLeft.visible = whoosh > 0.03;
    spoutRight.visible = whoosh > 0.03;
    spoutLeft.scale.set(-wFor('spout-mist', 1.18) * wingScale, 1.18 * wingScale, 0.02);
    spoutRight.scale.set(wFor('spout-mist', 1.18) * wingScale, 1.18 * wingScale, 0.02);
    spoutLeft.position.set(-0.42 * whoosh, 0.14 * whoosh, -0.05);
    spoutRight.position.set(0.42 * whoosh, 0.14 * whoosh, -0.05);
    spoutLeft.rotation.z = 0.44 * whoosh + 0.05 * Math.sin(time * 3.0) * whoosh;
    spoutRight.rotation.z = -0.44 * whoosh - 0.05 * Math.sin(time * 3.0) * whoosh;
    spoutLeft.rotation.y = 0.28 * whoosh;
    spoutRight.rotation.y = -0.28 * whoosh;

    rainbowHalo.material.opacity = 0.06 + 0.78 * whoosh * (0.9 + 0.1 * Math.sin(time * 2.8));

    // 小鲸鱼开心昂头轻跃
    whale.position.y = 0.18 * whoosh + 0.04 * Math.sin(time * 1.9) + 0.22 * whaleHop;
    whale.rotation.z = 0.06 * whoosh + 0.03 * Math.sin(time * 1.6) + 0.12 * whaleHop;

    // 双层前景海浪向两侧分涌激起泡沫
    waveLeft.position.set(-0.46 * whoosh - 0.05 * Math.sin(time * 1.7), -0.06 * whoosh, 0);
    waveLeft.rotation.z = 0.12 * whoosh;
    waveRight.position.set(0.46 * whoosh + 0.05 * Math.sin(time * 1.7), -0.06 * whoosh, 0);
    waveRight.rotation.z = -0.12 * whoosh;

    leftCloud.position.x = 0.14 * Math.sin(time * 0.45);
    leftCloud.position.y = 0.24 * cloudTap;
    rightCloud.position.x = -0.12 * Math.cos(time * 0.4);

    // 6 枚水雾星珠沿扇形抛物线在喷泉上方清爽四散闪亮
    sprayDrops.forEach((d, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2);
      d.visible = whoosh > 0.15;
      const sc = Math.max(0.001, (0.12 + tier * 0.025) * whoosh);
      d.position.set(
        side * (0.42 + tier * 0.26) * whoosh,
        (0.32 + tier * 0.14) * whoosh + 0.1 * Math.sin(time * 3.2 + i) * whoosh,
        0.14 * whoosh,
      );
      d.scale.set(sc, sc, 0.014);
    });
  });
}

/** P6 `big-tail` — `accordion-bridge` 跨脊拱浪海面 + 铰链高翘大尾鳍 + 8 枚垂落水珠 */
function buildBigTail(set: Diorama, spread: SpreadSpec) {
  const waveBridge = set.mech('accordion-bridge');
  const whaleChar = spread.characters[0]!;
  const cloudSpot = spread.hotspots[1]!;

  set.card(oceanBackdrop('surface'), { x: 0, z: -1.82, w: 5.82, h: 2.34, rim: 1, shadow: false });

  // 左上方暖阳白云热区（hs-s6-cloud）与右侧晴云
  const leftCloud = set.card('sun-cloud', {
    x: -1.82,
    y: 1.5,
    z: -1.35,
    w: wFor('sun-cloud', 0.62),
    h: 0.62,
    shadow: false,
    rim: 2,
  });
  set.bind(leftCloud, cloudSpot.id, cloudSpot.label, [0, 0.5, 0]);
  const rightCloud = set.card('sun-cloud', {
    x: 1.88,
    y: 1.44,
    z: -1.44,
    w: -wFor('sun-cloud', 0.52),
    h: 0.52,
    shadow: false,
    rim: 1,
  });

  // 后景暖金海平线与光晕（挂在无缩放 hinge 上完整收束在天幕内）
  set.card(oceanWaveCard('foam', 661), {
    x: 0,
    z: -0.92,
    w: 5.75,
    h: 0.96,
    rim: 1,
  });
  const glowBase = set.hinge(0.05, -1.32, 0.05, 0);
  const sunGlow = set.tintedGlow(glowBase, 0, 1.34, 0, 1.82, SUN_GLOW_STOPS);

  // 中央双态小鲸鱼：初态水面拱背吸气（whale-surface），展开后翻潜高翘宽大带缺口双叶尾鳍（whale-tail）！
  const whaleBase = set.hinge(-0.14, -0.02, 0.08, pageY(-0.14) + 0.06);
  const breatheBody = set.card('whale-surface', {
    parent: whaleBase,
    x: -0.06,
    y: 0.18,
    z: 0.04,
    w: wFor('whale-surface', 1.48),
    h: 1.48,
    contact: 1.75,
  });
  const tailHinge = pivot(whaleBase, 0, 0.14, 0.14);
  const bigTail = set.card('whale-tail', {
    parent: tailHinge,
    x: 0,
    y: 0,
    z: 0,
    w: wFor('whale-tail', 1.72),
    h: 1.72,
    contact: 1.65,
    duplex: true,
  });
  breatheBody.userData.handle = whaleChar.id;
  const whaleHandle = set.bind(bigTail, whaleChar.id, whaleChar.name, [0, 0.52, 0], waveBridge.id);

  // 跨脊 6 节手风琴拱浪海面（s6-bridge-waves）：真实折纸折扇铰链跨过书脊连接左右
  const bridgeBase = set.hinge(-1.42, 0.58, 0.12, 0.34);
  const foldCount = 6;
  const segLen = 0.51;
  const planks = Array.from({ length: foldCount }, (_, i) => {
    const h = pivot(bridgeBase, 0, 0, 0);
    const plank = set.card(accordionWavePlank(i), {
      parent: h,
      x: segLen * 0.5,
      y: -0.18,
      z: 0,
      w: segLen,
      h: 0.72,
      lean: -0.22,
      rim: 1,
      duplex: true,
      thickness: 0.04,
    });
    plank.userData.handle = waveBridge.id;
    return h;
  });
  // 将拱浪手风琴锚点绑定于右侧浪峰（距离中央尾鳍和左上云朵均 > 1.4）
  const bridgeHandle = set.bind(bridgeBase, waveBridge.id, waveBridge.label, [2.72, 0.24, 0.12]);

  // 8 枚从尾鳍双叶垂落飞洒的晶莹水珠
  const droplets = Array.from({ length: 8 }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const tier = Math.floor(i / 2);
    return {
      side,
      tier,
      card: set.card(waterDropCard(), {
        x: -0.14 + side * (0.42 + tier * 0.24),
        y: 1.38 - tier * 0.12,
        z: 0.34 + (i % 2) * 0.08,
        w: 0.13,
        h: 0.18,
        shadow: false,
        rim: 1,
      }),
    };
  });

  bindEffectTrigger(set, waveBridge.id, 'p6-tail', 'threshold');

  set.update(({ value, time, wave }) => {
    const p = clamp01(value(waveBridge.id));
    const unfold = smoothstep(0.02, 0.98, p);
    const whaleTap = wave(whaleChar.id);
    const cloudTap = wave(cloudSpot.id);

    // 6 节手风琴拱浪按物理铰链逐节接续展开成宽阔波涛拱桥
    let curX = 0;
    let curY = 0;
    planks.forEach((hinge, i) => {
      const zig = (1 - unfold) * (i % 2 === 0 ? 1 : -1) * 0.76;
      const arch = 0.42 * (1 - (2 * i) / (foldCount - 1)) * (0.35 + 0.65 * unfold);
      const waveMotion = 0.06 * Math.sin(time * 2.2 + i * 0.9) * unfold;
      const angle = zig + arch + waveMotion;
      hinge.position.set(curX, curY, 0);
      hinge.rotation.z = angle;
      curX += segLen * Math.cos(angle);
      curY += segLen * Math.sin(angle);
    });
    // 让手风琴锚点始终落在右端稳固可见浪峰区（初态终态均与中央尾鳍保持大间距）
    bridgeHandle.anchor.position.set(Math.min(3.12, Math.max(2.68, curX - 0.08)), 0.22 + curY * 0.5, 0.14);

    // 小鲸鱼吸气拱背顺滑过渡到高翘大尾鳍再潜深海
    const showTail = unfold >= 0.28;
    breatheBody.visible = !showTail;
    breatheBody.position.y = 0.16 - 0.38 * unfold + 0.08 * Math.sin(time * 1.8) + 0.18 * whaleTap;
    breatheBody.rotation.x = -0.09 + 0.45 * unfold;

    bigTail.visible = showTail;
    const tailLift = smoothstep(0.24, 0.96, unfold);
    tailHinge.position.y = 0.06 + 0.36 * tailLift + 0.2 * whaleTap;
    tailHinge.rotation.x = -0.82 * (1 - tailLift) - 0.06 * Math.sin(time * 1.9);
    tailHinge.rotation.z = 0.07 * Math.sin(time * 1.7) + 0.16 * whaleTap;
    const tailScale = 0.58 + 0.44 * tailLift;
    bigTail.scale.set(wFor('whale-tail', 1.72) * tailScale, 1.72 * tailScale, 0.026);

    const activeActor = showTail ? bigTail : breatheBody;
    if (whaleHandle.anchor.parent !== activeActor) {
      activeActor.add(whaleHandle.anchor);
      whaleHandle.anchor.position.set(0, 0.52, 0);
    }

    // 8 枚水珠从高翘双叶尾尖优雅弧线垂落闪耀
    droplets.forEach(({ card, side, tier }, i) => {
      const show = smoothstep(0.35, 0.95, unfold);
      card.visible = show > 0.02;
      const dropOsc = 0.5 + 0.5 * Math.sin(time * 3.1 - tier * 0.85 + i * 0.3);
      const sc = Math.max(0.001, (0.85 + 0.25 * (1 - dropOsc)) * show);
      card.position.set(
        side * (0.22 + tier * 0.16) * show,
        0.24 * show - 0.48 * dropOsc * show,
        0.12 * show,
      );
      card.rotation.z = side * (0.24 + 0.18 * dropOsc);
      card.scale.set(0.13 * sc, 0.18 * sc, 0.014);
    });

    sunGlow.material.opacity = 0.42 + 0.46 * unfold + 0.08 * Math.sin(time * 1.8);
    leftCloud.position.x = 0.14 * Math.sin(time * 0.42);
    leftCloud.position.y = 0.24 * cloudTap;
    rightCloud.position.x = -0.14 * Math.cos(time * 0.36);
  });
}

// =============================================================================
// 导出 BookStageModule 插件模块
// =============================================================================

/** 《Little Whale Takes a Breath》专属 3D 海洋机关书模块 */
export const whaleTakesABreath: BookStageModule = {
  slug: 'whale-takes-a-breath',
  sheets: sheetsFromAtlasJson(atlasJson),
  atlas: atlasFromJson(atlasJson),
  bindingTheme: {
    boardDark: '#0D4359',
    boardMid: '#1C7B94',
    boardLight: '#3A9BB3',
    ribbon: '#E3713B',
  },
  audio: defaultBookAudio('whale-takes-a-breath'),

  planSpread(manifest: BookManifest, index: number) {
    const spread = manifest.spreads[index];
    // 根据每页所处海洋深度定制精准 3D 光照色温（深潜冷靛 ↔ 破水暖阳）
    const lightingByPage = [
      { ambient: '#c8ecff', key: '#fff5d8', ambientIntensity: 2.34, keyIntensity: 1.56 }, // P1 深潜透光
      { ambient: '#bde6fa', key: '#fff1d4', ambientIntensity: 2.3, keyIntensity: 1.48 }, // P2 深海鱼群
      { ambient: '#c2ecfa', key: '#ffeede', ambientIntensity: 2.38, keyIntensity: 1.54 }, // P3 微距鱼鳃
      { ambient: '#d6f2ff', key: '#fff8dd', ambientIntensity: 2.44, keyIntensity: 1.66 }, // P4 冲向阳光
      { ambient: '#e0f4ff', key: '#fff8e2', ambientIntensity: 2.48, keyIntensity: 1.68 }, // P5 破水晴空
      { ambient: '#dcefff', key: '#fff3d6', ambientIntensity: 2.44, keyIntensity: 1.64 }, // P6 碎金波浪
    ];
    const lighting =
      index >= 0
        ? lightingByPage[index % lightingByPage.length]
        : { ambient: '#d8f0ff', key: '#fff7df', ambientIntensity: 2.42, keyIntensity: 1.6 };

    return {
      floor: 'brook',
      sheets: SHEET_KEYS,
      customEnvironment: true,
      lighting,
      groundBorder: {
        paper: '#EAF4FA',
        line: '#6FA3BF8C',
      },
      paintGround: paintOceanGround,
      spread,
      build(set) {
        if (!spread) {
          buildCover(set);
          return;
        }
        switch (index) {
          case 0:
            buildDeepDive(set, spread);
            break;
          case 1:
            buildOrangeSchool(set, spread);
            break;
          case 2:
            buildTinyGills(set, spread);
            break;
          case 3:
            buildSwimUp(set, spread);
            break;
          case 4:
            buildMistySpout(set, spread);
            break;
          default:
            buildBigTail(set, spread);
            break;
        }
      },
    };
  },

  getCharacterDialogue(characterId: string, spreadIndex: number) {
    // 严格返回 voice.json 中 dialogues[] 对应的纯英文短句，精准命中 voice.mp3 与 sfx.mp3
    if (characterId.toLowerCase().includes('fish')) {
      return {
        line: 'Bloop, bloop! Follow our orange fish school!',
        sfx: 'char-sfx',
      };
    }
    if (spreadIndex <= 2) {
      return {
        line: "Let's dive down into the blue sea!",
        sfx: 'char-sfx',
      };
    }
    return {
      line: 'Whoosh! Fresh air feels so good!',
      sfx: 'char-sfx',
    };
  },
};
