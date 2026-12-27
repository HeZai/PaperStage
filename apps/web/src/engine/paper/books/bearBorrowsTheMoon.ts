import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import atlasJson from '../../../../public/paper/books/bear-borrows-the-moon/atlas.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, type PaperContext } from '../art.ts';
import {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type BookStageModule,
} from '../bookTypes.ts';
import { pivot, sparkle } from '../craft.ts';
import type { Diorama } from '../diorama.ts';
import { arc } from '../motion.ts';
import {
  coloredPencilHatch,
  grain,
  impastoStrokes,
  randomSource,
  skyBackdrop,
  starryGlow,
  watercolorWash,
  waterRipples,
} from '../paint.ts';

type MoonSprite = keyof typeof atlasJson.sprites;
type MoonDiorama = Diorama<MoonSprite>;

const BOOK_SLUG = 'bear-borrows-the-moon';
const SHEET_KEYS = Object.keys(atlasJson.sheets);

/** 本书实测原画主色板（午夜靛蓝、苔藓橄榄、肉桂暖棕、砖红围巾与自发光金月） */
const PALETTE = {
  nightDeep: '#091A42',
  nightSky: '#0C2A67',
  nightMid: '#183C78',
  nightSoft: '#29538F',
  hollowDark: '#102138',
  mossDeep: '#3C481E',
  mossMid: '#616021',
  mossWarm: '#8A7E3C',
  bearBrown: '#95542F',
  bearShadow: '#5E2F1F',
  scarfRed: '#BA362A',
  ivoryBowl: '#F4EAD2',
  moonGold: '#FBDE6E',
  moonBright: '#FFF5B8',
  inkWarm: '#1A180E',
} as const;

/** 三组共享色标径向光晕（同场景内自动共享纹理，减少显存占用） */
const MOON_GLOW_STOPS: readonly [number, string][] = [
  [0, '#fffce0f2'],
  [0.24, '#fbde6ec8'],
  [0.56, '#e5b2424d'],
  [1, '#e5b24200'],
];

const WATER_GLOW_STOPS: readonly [number, string][] = [
  [0, '#fff7cde6'],
  [0.3, '#f7d8759c'],
  [0.64, '#5a94d638'],
  [1, '#0c2a6700'],
];

const FIREFLY_GLOW_STOPS: readonly [number, string][] = [
  [0, '#fffbe8ff'],
  [0.32, '#fbde6ed6'],
  [0.7, '#d99a3242'],
  [1, '#d99a3200'],
];

/**
 * 监听机关进度的边沿音效触发器：
 * - 仅在页面完全打开（open === 1）后响应真实跨越阈值，避免翻页途中误播；
 * - 兼容 prefers-reduced-motion（instant === true）下的一次性跳转，不污染任何 3D 变换矩阵。
 */
function createEffectLatch(set: MoonDiorama, sfxId: string, threshold = 0.35) {
  let armed = true;
  return (progress: number, open: number) => {
    if (open < 0.99) {
      armed = progress < threshold;
      return;
    }
    if (armed && progress >= threshold) {
      armed = false;
      set.emitEffect(sfxId);
    } else if (!armed && progress < threshold * 0.45) {
      armed = true;
    }
  };
}

/** 绘制本书标志性的厚涂旋涡油画夜空圆拱天幕 */
function nightSkyBackdrop(seed: number, glowPos?: [number, number, number]) {
  return skyBackdrop([PALETTE.nightDeep, PALETTE.nightSky, PALETTE.nightMid, '#254C84'], (c, w, h) => {
    impastoStrokes(
      c,
      0,
      0,
      w,
      h,
      ['#102D6C', '#1D4787', '#2B5B9C', '#15346A', '#3D6EA8'],
      280,
      seed,
      0,
      true,
    );
    starryGlow(
      c,
      w,
      h,
      86,
      seed + 37,
      glowPos ? [glowPos[0], glowPos[1], glowPos[2], '#fbde6e99'] : undefined,
    );
    // 叠加轻微彩铅斜纹增强纸艺绘本肌理
    coloredPencilHatch(c, 0, 0, w, h, ['#9ec0ee', '#fbe9a2'], 110, seed + 89, -0.28);
  });
}

/** 远景林间剪纸松树与丘陵轮廓（深蓝与墨苔剪影，凸显近景暖色角色） */
function woodlandHorizon(seed: number, tint = '#10274D') {
  return paint(1080, 290, (c) => {
    const rand = randomSource(seed);
    c.beginPath();
    c.moveTo(0, 290);
    c.lineTo(0, 185);
    c.bezierCurveTo(180, 128, 340, 152, 540, 138);
    c.bezierCurveTo(740, 122, 910, 148, 1080, 178);
    c.lineTo(1080, 290);
    c.closePath();
    c.fillStyle = tint;
    c.fill();

    // 剪纸松林树冠（左右密、中央低，为月亮与主角留出呼吸空间）
    for (let i = 0; i < 19; i++) {
      const u = i / 18;
      const edgeWeight = Math.abs(u - 0.5) * 2;
      if (edgeWeight < 0.24 && i % 2 === 0) continue;
      const tx = 28 + u * 1024 + (rand() - 0.5) * 26;
      const treeH = 72 + edgeWeight * 125 + rand() * 34;
      const treeW = 46 + rand() * 28;
      const baseY = 230 + rand() * 35;
      c.fillStyle = i % 3 === 0 ? '#183558' : i % 3 === 1 ? '#122A4C' : '#243C38';
      c.beginPath();
      c.moveTo(tx, baseY - treeH);
      c.quadraticCurveTo(tx - treeW * 0.45, baseY - treeH * 0.42, tx - treeW * 0.58, baseY);
      c.lineTo(tx + treeW * 0.58, baseY);
      c.quadraticCurveTo(tx + treeW * 0.45, baseY - treeH * 0.42, tx, baseY - treeH);
      c.closePath();
      c.fill();
    }
    impastoStrokes(c, 0, 110, 1080, 180, ['#20406A', '#314C3D', '#0D2144'], 95, seed + 19, 0.1);
    grain(c, 0.05);
  });
}

/** 厚涂油画风墨蓝夜云（用于 P2 遮挡与让出金色满月） */
function nightCloud(seed: number) {
  return paint(380, 170, (c) => {
    const g = c.createLinearGradient(0, 15, 0, 165);
    g.addColorStop(0, '#2B4E8A');
    g.addColorStop(0.55, '#19356A');
    g.addColorStop(1, '#10244E');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(46, 148);
    c.bezierCurveTo(-4, 148, 8, 86, 66, 90);
    c.bezierCurveTo(64, 48, 112, 34, 142, 54);
    c.bezierCurveTo(168, 4, 266, 12, 266, 82);
    c.bezierCurveTo(306, 56, 346, 78, 336, 108);
    c.bezierCurveTo(378, 108, 376, 148, 326, 148);
    c.closePath();
    c.fill();
    c.save();
    c.clip();
    impastoStrokes(c, 10, 15, 360, 140, ['#385E9C', '#142C5C', '#fbde6e45'], 64, seed, -0.15);
    c.restore();
    grain(c, 0.06);
  });
}

/** 池畔苔藓芦苇丛（彩铅+水粉笔触，增强前景层次） */
function pondReeds(seed: number, flip = false) {
  return paint(260, 340, (c) => {
    const rand = randomSource(seed);
    c.save();
    if (flip) {
      c.translate(260, 0);
      c.scale(-1, 1);
    }
    // 底座苔藓堆
    c.fillStyle = PALETTE.mossDeep;
    c.beginPath();
    c.ellipse(125, 312, 108, 30, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = PALETTE.mossMid;
    c.beginPath();
    c.ellipse(115, 304, 82, 22, -0.05, 0, Math.PI * 2);
    c.fill();

    // 柔和弯曲的芦苇与水草叶
    c.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const bx = 48 + i * 20 + (rand() - 0.5) * 10;
      const topX = bx + (i - 4) * 14 + (rand() - 0.5) * 18;
      const topY = 38 + rand() * 115;
      c.strokeStyle = i % 3 === 0 ? '#797B35' : i % 3 === 1 ? '#4E5B29' : '#2E432C';
      c.lineWidth = 8 + rand() * 6;
      c.beginPath();
      c.moveTo(bx, 316);
      c.quadraticCurveTo((bx + topX) * 0.5 - 12, (316 + topY) * 0.5, topX, topY);
      c.stroke();

      // 偶发香蒲绒棒
      if (i === 2 || i === 6) {
        c.strokeStyle = '#6B3D24';
        c.lineWidth = 14;
        c.beginPath();
        c.moveTo(topX, topY + 28);
        c.lineTo(topX - (i === 2 ? 4 : -4), topY + 6);
        c.stroke();
      }
    }
    grain(c, 0.06);
    c.restore();
  });
}

/** 立体层叠水波卡纸（用于 P3 三层错位池波） */
function pondWaveStrip(seed: number, baseHex: string, rimHex: string) {
  return paint(920, 170, (c) => {
    c.beginPath();
    c.moveTo(0, 170);
    c.lineTo(0, 74);
    for (let x = 0; x <= 920; x += 115) {
      const mid = x + 57.5;
      c.quadraticCurveTo(mid, 24 + ((x / 115) % 2) * 16, x + 115, 68);
    }
    c.lineTo(920, 170);
    c.closePath();
    const g = c.createLinearGradient(0, 26, 0, 170);
    g.addColorStop(0, baseHex);
    g.addColorStop(1, '#091E4D');
    c.fillStyle = g;
    c.fill();
    c.save();
    c.clip();
    impastoStrokes(c, 0, 30, 920, 140, [baseHex, '#1A4684', '#fbde6e52'], 95, seed, 0.05);
    c.restore();
    // 顶部月光波缘高光
    c.strokeStyle = rimHex;
    c.lineWidth = 6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(6, 74);
    for (let x = 0; x <= 920; x += 115) {
      const mid = x + 57.5;
      c.quadraticCurveTo(mid, 24 + ((x / 115) % 2) * 16, x + 115, 68);
    }
    c.stroke();
    grain(c, 0.05);
  });
}

/** 晶莹白色水珠纸片（用于 P3 舀水飞溅） */
function waterDropCard() {
  return paint(96, 136, (c) => {
    const g = c.createRadialGradient(42, 74, 8, 48, 84, 46);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.62, '#d8eeff');
    g.addColorStop(1, '#84b7e8');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(48, 10);
    c.quadraticCurveTo(84, 58, 84, 88);
    c.arc(48, 88, 36, 0, Math.PI);
    c.quadraticCurveTo(12, 58, 48, 10);
    c.closePath();
    c.fill();
    c.fillStyle = '#fff9d6';
    c.beginPath();
    c.ellipse(36, 78, 8, 15, -0.35, 0, Math.PI * 2);
    c.fill();
    grain(c, 0.04);
  });
}

/** 午夜金星竖直拉条（P2 专属定制，贴合本书深蓝+金月风格） */
function moonPullTab(set: MoonDiorama, id: string, x: number, z: number, label: string) {
  const tab = set.spread!.mechanisms.find((m) => m.id === id);
  const travel = tab && tab.type === 'pull-tab' ? tab.travelDistance : 1.0;

  const rail = paint(510, 148, (c) => {
    c.beginPath();
    c.roundRect(4, 4, 502, 140, 68);
    c.clip();
    watercolorWash(c, 0, 0, 510, 148, ['#16356C', '#244A86', '#122958'], 419);
    c.lineWidth = 11;
    c.strokeStyle = PALETTE.moonGold;
    c.stroke();
    c.beginPath();
    c.roundRect(46, 42, 418, 64, 34);
    c.fillStyle = '#09183B';
    c.fill();
    c.strokeStyle = '#fbde6e88';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(78, 74);
    c.lineTo(432, 74);
    c.stroke();
    grain(c, 0.05);
  });

  const knob = paint(248, 224, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 220);
    g.addColorStop(0, '#fff4b3');
    g.addColorStop(0.55, PALETTE.moonGold);
    g.addColorStop(1, '#d89b32');
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.beginPath();
    c.roundRect(10, 10, 228, 204, 82);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#6c4217';
    c.lineWidth = 11;
    c.stroke();
    c.strokeStyle = '#fffce0';
    c.lineWidth = 4;
    c.setLineDash([9, 9]);
    c.beginPath();
    c.roundRect(26, 26, 196, 172, 66);
    c.stroke();
    c.setLineDash([]);
    // 指示前进/上拉方向的粗箭头
    c.lineWidth = 22;
    for (const shadow of [1, 0]) {
      c.beginPath();
      c.moveTo(74, 112 + shadow * 6);
      c.lineTo(172, 112 + shadow * 6);
      c.moveTo(132, 70 + shadow * 6);
      c.lineTo(176, 112 + shadow * 6);
      c.lineTo(132, 154 + shadow * 6);
      c.strokeStyle = shadow ? '#a6621a' : '#fffdf0';
      c.stroke();
    }
    grain(c, 0.05);
  });

  const frame = set.hinge(x, z, 0.16, 0.42);
  frame.rotation.order = 'XYZ';
  const orient = pivot(frame, 0, 0, 0);
  orient.rotation.x = -0.06;
  orient.rotation.z = Math.PI / 2;

  set.card(rail, {
    parent: orient,
    x: travel * 0.5,
    y: -0.2,
    z: 0,
    w: travel + 0.62,
    h: 0.4,
    lean: 0,
    rim: 2,
  });

  const handle = pivot(orient, 0, 0, 0.068);
  set.card(knob, {
    parent: handle,
    x: 0,
    y: -0.23,
    z: 0,
    w: 0.56,
    h: 0.48,
    lean: 0,
    rim: 2,
    thickness: 0.044,
  });

  set.bind(handle, id, label, [0, 0, 0]);
  orient.userData.handle = id;

  set.update(({ value, wave }) => {
    handle.position.x = clamp01(value(id)) * travel;
    handle.position.z = 0.068 + 0.04 * wave(id);
  });
  return handle;
}

/** P4 碗中旋转水波转盘（6 瓣漩涡波纹与暖金倒影纹理） */
function bowlWaterWheel() {
  return paint(540, 540, (c) => {
    c.translate(270, 270);
    // 象牙白瓷碗外圈沿
    c.beginPath();
    c.arc(0, 0, 264, 0, Math.PI * 2);
    c.fillStyle = PALETTE.ivoryBowl;
    c.fill();
    c.lineWidth = 10;
    c.strokeStyle = '#cbb792';
    c.stroke();

    // 碗内深蓝月光水面
    const water = c.createRadialGradient(0, 0, 26, 0, 0, 232);
    water.addColorStop(0, '#3668AB');
    water.addColorStop(0.52, '#163D7D');
    water.addColorStop(1, '#0A2050');
    c.beginPath();
    c.arc(0, 0, 232, 0, Math.PI * 2);
    c.fillStyle = water;
    c.fill();

    c.save();
    c.clip();
    // 6 瓣旋转金色月光水波
    for (let k = 0; k < 6; k++) {
      c.save();
      c.rotate((k * Math.PI) / 3);
      c.strokeStyle = k % 2 === 0 ? '#fbde6eb8' : '#a8d1ffa0';
      c.lineWidth = k % 2 === 0 ? 11 : 7;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(0, 0, 88 + (k % 2) * 38, -0.45, 0.55);
      c.stroke();

      c.beginPath();
      c.arc(0, 0, 176, -0.35, 0.35);
      c.stroke();

      // 细碎波光星点
      c.fillStyle = '#fff5bd';
      c.beginPath();
      c.arc(146, 0, 8, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    // 水面内圈细纹
    c.strokeStyle = '#fff7d277';
    c.lineWidth = 5;
    c.setLineDash([18, 16]);
    c.beginPath();
    c.arc(0, 0, 208, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    c.resetTransform();
    grain(c, 0.06);
  });
}

/** P5 林间手风琴月光苔藓石板小径（6 节串联折桥） */
function buildMoonlitPathBridge(set: MoonDiorama, id: string, label: string) {
  const base = set.hinge(-1.44, 0.42, 0.1, 0.24);
  const count = 6;
  const segLen = 0.51;
  const planks = Array.from({ length: count }, (_, i) => {
    const joint = pivot(base, 0, 0, 0);
    const tile = paint(180, 240, (c) => {
      c.beginPath();
      c.roundRect(6, 6, 168, 228, 26);
      c.clip();
      watercolorWash(
        c,
        0,
        0,
        180,
        240,
        i % 2 === 0 ? ['#5A6633', '#777F48', '#445328'] : ['#49582D', '#677442', '#3A4A24'],
        610 + i * 17,
      );
      // 月光映照石板斑点
      c.fillStyle = '#e7d99e85';
      c.beginPath();
      c.ellipse(90, 118, 56, 74, (i - 2.5) * 0.12, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = PALETTE.moonGold;
      c.lineWidth = 8;
      c.strokeRect(8, 8, 164, 224);
      // 折痕铆钉点缀
      for (const y of [34, 206]) {
        c.fillStyle = '#333b1d';
        c.beginPath();
        c.arc(90, y, 10, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#fff2b0';
        c.beginPath();
        c.arc(90, y - 2, 5, 0, Math.PI * 2);
        c.fill();
      }
      grain(c, 0.06);
    });
    set.card(tile, {
      parent: joint,
      x: segLen * 0.5,
      z: 0,
      w: segLen,
      h: 0.72,
      lean: -Math.PI / 2,
      rim: 0,
      duplex: true,
      thickness: 0.055,
    });
    return joint;
  });

  // 左右林口苔藓路标桩
  for (const sx of [-1.52, 1.52]) {
    const stone = set.card(
      paint(120, 150, (c) => {
        c.fillStyle = '#4B572A';
        c.beginPath();
        c.roundRect(10, 24, 100, 118, 36);
        c.fill();
        c.fillStyle = '#888B49';
        c.beginPath();
        c.ellipse(54, 62, 34, 24, -0.2, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#fbde6ea6';
        c.beginPath();
        c.arc(60, 44, 14, 0, Math.PI * 2);
        c.fill();
        grain(c, 0.06);
      }),
      { x: sx, z: 0.44, w: 0.34, h: 0.44, contact: 0.42 },
    );
    stone.userData.handle = id;
  }

  // 锚点置于桥面中央偏前低位，与上方满月及左右移动的小熊保持大间距零重叠
  set.bind(base, id, label, [1.44, 0.16, 0.34]);

  set.update(({ value }) => {
    const p = clamp01(value(id));
    let cx = 0;
    let cy = 0;
    planks.forEach((joint, i) => {
      const zig = (1 - p) * (i % 2 === 0 ? 1 : -1) * 0.78;
      const arch = 0.24 * (1 - (2 * i) / (count - 1)) * (0.4 + 0.6 * p);
      const angle = zig + arch;
      joint.position.set(cx, cy, 0);
      joint.rotation.z = angle;
      cx += segLen * Math.cos(angle);
      cy += segLen * Math.sin(angle);
    });
  });
}

/** P6 床畔圆木台前支撑与台面（平行四连杆立盒部件） */
function mossyStandFront() {
  return paint(460, 220, (c) => {
    c.beginPath();
    c.roundRect(10, 10, 440, 74, 18);
    c.roundRect(42, 62, 86, 152, 22);
    c.roundRect(332, 62, 86, 152, 22);
    c.clip();
    watercolorWash(c, 0, 0, 460, 220, ['#8E5734', '#6A3A20', '#4A2614'], 809);
    // 苔藓边饰
    c.fillStyle = PALETTE.mossMid;
    c.fillRect(0, 10, 460, 24);
    c.fillStyle = '#fbde6e68';
    c.fillRect(18, 14, 424, 9);
    grain(c, 0.07);
  });
}

function mossyStandTop() {
  return paint(480, 260, (c) => {
    c.beginPath();
    c.ellipse(240, 130, 228, 118, 0, 0, Math.PI * 2);
    c.clip();
    watercolorWash(c, 0, 0, 480, 260, ['#7A7E3C', '#566026', '#3D481F'], 823);
    c.strokeStyle = PALETTE.moonGold;
    c.lineWidth = 10;
    c.beginPath();
    c.ellipse(240, 130, 206, 98, 0, 0, Math.PI * 2);
    c.stroke();
    grain(c, 0.06);
  });
}

/** P1/P6 贴地苔藓暖床垫（无生硬白边，平贴书页衔接花被铰链） */
function mossBedPillow() {
  return paint(540, 260, (c) => {
    c.beginPath();
    c.ellipse(270, 134, 256, 112, 0, 0, Math.PI * 2);
    c.fillStyle = '#2A3718';
    c.fill();
    c.beginPath();
    c.ellipse(266, 126, 236, 98, -0.02, 0, Math.PI * 2);
    c.fillStyle = '#535C24';
    c.fill();
    c.save();
    c.clip();
    impastoStrokes(c, 22, 26, 496, 206, ['#6F7431', '#3E4B1E', '#88803E', '#2A381C'], 120, 511, 0.1);
    c.restore();
    grain(c, 0.06);
  });
}

/** 苔藓拱洞内孔深墨蓝羽化阴影色标（经 tintedGlow 渲染，纯透明柔边零模切硬边/亮边） */
const HOLLOW_SHADOW_STOPS: readonly [number, string][] = [
  [0, '#09183cf2'],
  [0.52, '#0c204cd6'],
  [0.82, '#1028584d'],
  [1, '#10285800'],
];

/**
 * 放置原画苔藓拱门并在精确测量的透明内洞正中（相对底心 x=-0.06w, y=0.44h）
 * 叠加小幅深墨蓝羽化阴影，压暗 dieCut 内孔发白同时 100% 保留完整绿苔藓拱壁与底部紫花。
 */
function placeMossArch(
  set: MoonDiorama,
  opts: { x: number; z: number; w: number; h: number; yaw?: number; lean?: number },
) {
  const { x, z, w, h, yaw = 0, lean = -0.06 } = opts;
  const group = set.hinge(x, z, 0.08);
  group.rotation.y = yaw;
  set.card('moss-arch', {
    parent: group,
    x: 0,
    y: 0,
    z: 0,
    w,
    h,
    rim: 1,
    lean,
  });
  const holeY = h * 0.44;
  const hollow = set.tintedGlow(
    group,
    -0.06 * w,
    holeY * Math.cos(lean),
    holeY * Math.sin(lean) + 0.028,
    1,
    HOLLOW_SHADOW_STOPS,
  );
  hollow.rotation.x = lean;
  hollow.scale.set(Math.abs(w) * 0.36, h * 0.27, 1);
  hollow.material.opacity = 0.92;
}

/** 绘制 7 个场景各自的专属原画风书页底图 */
function paintMoonGround(c: PaperContext, index: number) {
  if (index === -1) {
    // 封面：午夜苔藓池畔与微泛金光的靛蓝水洼
    watercolorWash(c, 0, 0, 1536, 1024, ['#11254E', '#1E3C5C', '#3B4C2A'], 91);
    impastoStrokes(c, 0, 0, 1536, 1024, ['#18376D', '#4A5826', '#284569'], 260, 101, 0.08, true);
    c.save();
    c.beginPath();
    c.ellipse(768, 590, 560, 270, 0, 0, Math.PI * 2);
    c.fillStyle = '#0D2B66';
    c.fill();
    c.clip();
    waterRipples(c, 210, 320, 1120, 540, '#fbde6e', '#091B45', 85, 131);
    c.restore();
    starryGlow(c, 1536, 1024, 26, 149, [768, 560, 420, '#fbde6e52']);
    return;
  }

  if (index === 0) {
    // P1 怕黑树洞：深蓝暗夜过渡到温暖苔藓树洞铺地
    watercolorWash(c, 0, 0, 1536, 1024, ['#0E1E3A', '#1B2E43', '#394624'], 211);
    impastoStrokes(c, 0, 0, 1536, 1024, ['#152B4F', '#4A5424', '#263936'], 280, 223, 0.2);
    coloredPencilHatch(c, 120, 380, 1290, 560, ['#656B2D', '#233554'], 220, 239, -0.32);
    return;
  }

  if (index === 1) {
    // P2 问月借光：上池下岸，倒映细碎金色月波
    watercolorWash(c, 0, 0, 1536, 1024, ['#0B255B', '#143A78', '#3F4E29'], 311);
    c.save();
    c.beginPath();
    c.ellipse(790, 390, 680, 310, 0, 0, Math.PI * 2);
    c.fillStyle = '#0C2A67';
    c.fill();
    c.clip();
    waterRipples(c, 120, 120, 1320, 560, '#fbde6e', '#081A44', 110, 331);
    c.restore();
    impastoStrokes(c, 0, 620, 1536, 404, ['#4B5627', '#616021', '#2B3E2B'], 190, 347, 0.08);
    return;
  }

  if (index === 2) {
    // P3 池畔舀水：宽阔近景墨蓝池面 + 底部湿润苔藓卵石岸
    watercolorWash(c, 0, 0, 1536, 1024, ['#0A2358', '#153E7E', '#1F4B88'], 411);
    impastoStrokes(c, 0, 0, 1536, 780, ['#113674', '#245294', '#091E4A'], 260, 421, 0, true);
    waterRipples(c, 140, 140, 1260, 640, '#fff2b5', '#081B45', 135, 433);
    c.fillStyle = '#3B4823';
    c.beginPath();
    c.moveTo(0, 770);
    c.quadraticCurveTo(460, 690, 790, 790);
    c.quadraticCurveTo(1160, 860, 1536, 740);
    c.lineTo(1536, 1024);
    c.lineTo(0, 1024);
    c.closePath();
    c.fill();
    impastoStrokes(c, 0, 720, 1536, 304, ['#575E28', '#6B6E30', '#2E3B1D'], 140, 449, 0.12);
    return;
  }

  if (index === 3) {
    // P4 碗中跃月：第一人称深蓝旋涡夜水衬托中央暖金光晕
    watercolorWash(c, 0, 0, 1536, 1024, ['#091C4A', '#0E2E6D', '#184284'], 511);
    impastoStrokes(c, 0, 0, 1536, 1024, ['#113474', '#245294', '#0A1E4D', '#fbde6e30'], 320, 521, 0, true);
    waterRipples(c, 160, 160, 1216, 720, '#fbde6e', '#07173E', 110, 541);
    starryGlow(c, 1536, 1024, 34, 557, [768, 520, 430, '#fbde6e6e']);
    return;
  }

  if (index === 4) {
    // P5 垫脚摇月：深靛森林草地 + 蜿蜒月光镀金小径
    watercolorWash(c, 0, 0, 1536, 1024, ['#11244B', '#1F3A4C', '#3A4A28'], 611);
    impastoStrokes(c, 0, 0, 1536, 1024, ['#1A355B', '#485527', '#2E4332'], 250, 619, 0.15);
    c.save();
    c.lineCap = 'round';
    c.strokeStyle = '#6A7140';
    c.lineWidth = 230;
    c.beginPath();
    c.moveTo(-40, 670);
    c.bezierCurveTo(460, 740, 980, 470, 1570, 620);
    c.stroke();
    c.strokeStyle = '#c8be8266';
    c.lineWidth = 140;
    c.stroke();
    c.restore();
    starryGlow(c, 1536, 1024, 30, 641, [780, 600, 480, '#fbde6e44']);
    return;
  }

  // P6 晚安月光：露天苔藓床畔洒满温柔金辉
  watercolorWash(c, 0, 0, 1536, 1024, ['#12274E', '#2A4248', '#4F5A29'], 711);
  impastoStrokes(c, 0, 0, 1536, 1024, ['#233D5E', '#616021', '#7F783A'], 260, 727, 0.06);
  starryGlow(c, 1536, 1024, 28, 743, [780, 610, 520, '#fbde6e78']);
}

/** 封面 3D 舞台：星夜苔藓树洞前，小熊举爪与发光月碗、好奇小白兔共赏满月 */
function buildCover(set: MoonDiorama) {
  set.dusk = 0.25;
  set.card(nightSkyBackdrop(101, [760, 145, 290]), {
    x: 0,
    z: -1.82,
    w: 5.78,
    h: 2.38,
    rim: 1,
    shadow: false,
  });
  set.card(woodlandHorizon(107), { x: 0, z: -1.42, w: 5.76, h: 1.24, rim: 1, shadow: false });

  // 苔藓树洞前景景深拱框（Tunnel Book 层次，内孔叠深邃树洞夜影）
  placeMossArch(set, { x: -2.02, z: -0.78, w: 1.92, h: 1.92, yaw: 0.14 });
  placeMossArch(set, { x: 2.04, z: -0.76, w: -1.92, h: 1.92, yaw: -0.14 });

  // 中上方高悬金色满月与双层柔光晕（与左右小熊/小白兔形成黄金三角零重叠构图）
  const moon = set.card('moon-full', {
    x: 0.22,
    z: -0.92,
    y: 1.18,
    w: 1.18,
    h: 1.17,
    rim: 2,
    shadow: false,
  });
  const moonGlow = set.tintedGlow(moon, 0, 0.52, -0.06, 2.55, MOON_GLOW_STOPS);
  set.bind(moon, 'cover-moon', 'Golden full moon', [0, 0.5, 0.05]);

  // 中央偏左举爪小熊 + 前方发光月碗
  const bear = set.card('bear-reach', {
    x: -0.92,
    z: 0.34,
    w: 1.38,
    h: 1.73,
    contact: 1.42,
    yaw: 0.08,
  });
  set.bind(bear, 'cover-bear', 'Little Bear', [0, 0.65, 0.05]);

  const bowl = set.card('bowl-moon', {
    x: 0.04,
    z: 1.02,
    w: 1.04,
    h: 0.89,
    contact: 1.18,
    lean: -0.14,
  });
  const bowlGlow = set.tintedGlow(bowl, 0, 0.56, 0.08, 1.95, MOON_GLOW_STOPS);

  // 右侧好奇小白兔
  const bunny = set.card('bunny-awake', {
    x: 1.32,
    z: 0.64,
    w: 0.96,
    h: 1.27,
    contact: 1.0,
    yaw: -0.1,
  });
  set.bind(bunny, 'cover-bunny', 'Little Bunny', [0, 0.65, 0.05]);

  // 4 枚轻飘金色萤火虫
  const fireflyArt = sparkle(PALETTE.moonGold);
  const fireflies = [
    [-1.45, 1.38, 0.12],
    [-0.18, 1.78, -0.25],
    [0.72, 1.44, 0.25],
    [1.75, 1.24, 0.42],
  ].map(([fx, fy, fz]) =>
    set.card(fireflyArt, { x: fx!, y: fy, z: fz!, w: 0.14, h: 0.14, rim: 0, shadow: false }),
  );

  set.update(({ time, wave }) => {
    const bearHop = wave('cover-bear');
    const bunnyHop = wave('cover-bunny');
    const moonPulse = wave('cover-moon', 1.1);

    bear.position.y = bearHop * 0.34;
    bear.rotation.z = Math.sin(time * 1.65) * 0.032 + bearHop * 0.15;

    bunny.position.y = bunnyHop * 0.32;
    bunny.rotation.z = -Math.sin(time * 2.05) * 0.035 - bunnyHop * 0.16;

    moon.position.y = Math.sin(time * 1.15) * 0.045 + moonPulse * 0.14;
    moon.rotation.z = Math.sin(time * 0.85) * 0.04 + moonPulse * 0.2;
    moonGlow.material.opacity = clamp01(0.58 + 0.14 * Math.sin(time * 2.1) + 0.35 * moonPulse);

    bowl.rotation.z = Math.sin(time * 1.5) * 0.025 + (bearHop + moonPulse) * 0.09;
    bowlGlow.material.opacity = clamp01(0.52 + 0.12 * Math.sin(time * 2.6) + 0.3 * moonPulse);

    fireflies.forEach((f, i) => {
      const s = 0.12 + 0.04 * Math.sin(time * 3.1 + i * 1.7) + 0.05 * moonPulse;
      f.position.x = 0.16 * Math.sin(time * 1.35 + i * 1.9);
      f.position.y = 0.12 * Math.cos(time * 1.65 + i * 1.3);
      f.scale.set(s, s, 0.012);
      f.rotation.z = Math.sin(time * 2.2 + i) * 0.35;
    });
  });
}

/** P1 怕黑树洞（dark）：flap 翻掀碎花被 + 苔藓树洞拱框 + 探头打招呼小熊 */
function buildSpread1DarkHollow(set: MoonDiorama) {
  const flap = set.mech('flap');
  const bunnySpec = set.spread!.characters.find((c) => c.id.includes('bunny'))!;
  const bearSpec = set.spread!.characters.find((c) => c.id.includes('bear'))!;
  const latch = createEffectLatch(set, 'p1-quilt', 0.38);

  set.card(nightSkyBackdrop(211), {
    x: 0,
    z: -1.82,
    w: 5.78,
    h: 2.38,
    rim: 1,
    shadow: false,
  });
  set.card(woodlandHorizon(217, '#0D2042'), { x: 0, z: -1.42, w: 5.74, h: 1.18, rim: 1, shadow: false });

  // 隧道立体书苔藓树洞拱框（内孔深邃午夜洞影）
  placeMossArch(set, { x: 0.04, z: -0.68, w: 4.55, h: 2.58, lean: -0.04 });

  // 平铺贴地的树洞苔藓床垫（紧贴书页曲面，前沿无缝衔接拼布被翻折铰链，杜绝悬空断层）
  set.card(mossBedPillow(), {
    x: -0.96,
    z: 0.84,
    y: 0.15,
    w: 2.28,
    h: 1.02,
    lean: -Math.PI / 2 + 0.05,
    rim: 0,
    shadow: false,
  });

  // 小白兔：初态缩在花被后露粉耳微抖，掀被后稳坐苔藓床垫弹起眨大眼
  const bunny = set.card('bunny-awake', {
    x: -1.22,
    z: 0.36,
    y: 0.16,
    w: 1.06,
    h: 1.4,
    contact: 0.96,
    yaw: 0.08,
  });
  const bunnyGlow = set.tintedGlow(bunny, 0, 0.65, -0.08, 1.85, MOON_GLOW_STOPS);
  set.bind(bunny, bunnySpec.id, bunnySpec.name, [0, 0.8, 0.05]);

  // 底部铰链拼布花被翻折机关（flap，hingeEdge = bottom）
  const quiltBase = set.hinge(-0.78, 0.8, 0.15, 0.15);
  const quiltPivot = pivot(quiltBase, 0, 0, 0);
  const quilt = set.card('quilt-patchwork', {
    parent: quiltPivot,
    x: 0,
    y: 0,
    z: 0,
    w: 1.86,
    h: 1.26,
    lean: -0.05,
    duplex: true,
    rim: 2,
  });
  // 将被子锚点放在右下角（世界 x ≈ +0.08），与左兔 (-1.22) 和右熊 (+1.48) 保持宽裕间距
  set.bind(quiltBase, flap.id, flap.label, [0.86, 0.46, 0.12]);
  quilt.userData.handle = flap.id;

  // 树洞右侧探头打招呼的红围巾小熊
  const bear = set.card('bear-peek', {
    x: 1.56,
    z: 0.18,
    w: 1.38,
    h: 1.54,
    contact: 1.35,
    yaw: -0.14,
  });
  const bearGlow = set.tintedGlow(bear, -0.1, 0.72, -0.06, 1.8, FIREFLY_GLOW_STOPS);
  set.bind(bear, bearSpec.id, bearSpec.name, [-0.08, 0.76, 0.05]);

  // 3 枚温暖萤火虫（掀被后亮起抚慰小兔）
  const fireflyArt = sparkle(PALETTE.moonBright);
  const fireflies = [
    [-0.25, 1.48, 0.25],
    [0.48, 1.66, 0.1],
    [0.95, 1.32, 0.45],
  ].map(([fx, fy, fz]) => {
    const f = set.card(fireflyArt, { x: fx!, y: fy, z: fz!, w: 0.16, h: 0.16, rim: 0, shadow: false });
    const fg = set.tintedGlow(f, 0, 0.5, -0.04, 3.2, FIREFLY_GLOW_STOPS);
    return { f, fg };
  });

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(flap.id));
    latch(p, open);
    const lift = smoothstep(0.12, 0.96, p);
    const bunnyHop = wave(bunnySpec.id);
    const bearHop = wave(bearSpec.id);

    // 掀开被子后洞穴由暗冷转温暖明亮
    set.dusk = 0.88 - 0.74 * lift;

    // 花被沿底部铰链向前优雅翻掀铺平在床前
    quiltPivot.rotation.x = 1.24 * p;
    quiltPivot.position.y = 0.05 * arc(p);
    quiltPivot.position.z = 0.14 * p;

    // 初态小兔压低身子微微发抖，掀被后稳稳在苔藓床垫上坐起（不悬空脱节）
    const shiver = (1 - lift) * Math.sin(time * 10.5) * 0.032;
    bunny.position.y = -0.04 * (1 - lift) + 0.18 * lift + 0.16 * arc(lift) + bunnyHop * 0.26;
    bunny.rotation.z = shiver + Math.sin(time * 2.1) * 0.025 * lift + bunnyHop * 0.14;

    // 小熊从树洞右侧探身挥爪致意
    bear.position.x = 0.42 * (1 - lift) - 0.18 * lift;
    bear.position.y = 0.14 * arc(lift) + bearHop * 0.26;
    bear.rotation.z = 0.18 * (1 - lift) - 0.09 * lift + Math.sin(time * 2.3) * 0.035 + bearHop * 0.14;
    bear.rotation.y = -0.14 - 0.12 * lift;

    bunnyGlow.material.opacity = clamp01(0.46 * lift + 0.24 * bunnyHop);
    bearGlow.material.opacity = clamp01(0.42 * lift + 0.25 * bearHop);

    fireflies.forEach(({ f, fg }, i) => {
      const size = (0.04 + 0.15 * lift) * (0.82 + 0.18 * Math.sin(time * 3.4 + i * 1.9));
      f.visible = lift > 0.08;
      f.position.x = 0.18 * Math.sin(time * 1.5 + i * 2.1);
      f.position.y = 0.14 * Math.cos(time * 1.85 + i * 1.4) + 0.22 * lift;
      f.scale.set(size, size, 0.012);
      fg.material.opacity = clamp01(0.72 * lift);
    });
  });
}

/** P2 问月借光（moon）：pull-tab 满月升降星辰拉条 + 举爪小熊 + 池畔夜云芦苇 */
function buildSpread2BorrowMoon(set: MoonDiorama) {
  const pullTab = set.mech('pull-tab');
  const bearSpec = set.spread!.characters[0]!;
  const moonHotspot = set.spread!.hotspots.find((h) => h.id === 'hs-p2-moon')!;
  const latch = createEffectLatch(set, 'p2-moon', 0.35);

  set.card(nightSkyBackdrop(313, [560, 125, 310]), {
    x: 0,
    z: -1.82,
    w: 5.78,
    h: 2.38,
    rim: 1,
    shadow: false,
  });
  set.card(woodlandHorizon(319), { x: 0, z: -1.4, w: 5.72, h: 1.15, rim: 1, shadow: false });

  // 满月升降悬臂：初态半藏云后，拉动拉条后高升天心绽放暖金光晕
  const moonArm = set.hinge(0.12, -0.78, 0.08, 0.42);
  const moon = set.card('moon-full', {
    parent: moonArm,
    x: 0,
    y: 0,
    z: 0,
    w: 1.16,
    h: 1.15,
    lean: 0,
    rim: 2,
    shadow: false,
  });
  const moonAuraOuter = set.tintedGlow(moon, 0, 0.5, -0.08, 2.85, MOON_GLOW_STOPS);
  const moonAuraInner = set.tintedGlow(moon, 0, 0.5, 0.06, 1.55, MOON_GLOW_STOPS);
  // 点击满月热区也联动升起满月，给幼儿最直觉的交互反馈
  set.bind(moon, moonHotspot.id, moonHotspot.label, [0, 0.45, 0.08], pullTab.id);

  // 左右墨蓝夜云（随满月升起轻轻向两侧分让）
  const cloudLeft = set.card(nightCloud(331), {
    x: -0.78,
    z: -0.52,
    y: 0.72,
    w: 1.65,
    h: 0.74,
    rim: 1,
    shadow: false,
  });
  const cloudRight = set.card(nightCloud(337), {
    x: 0.92,
    z: -0.48,
    y: 0.68,
    w: 1.58,
    h: 0.71,
    rim: 1,
    shadow: false,
  });

  // 池面柔和羽化金色月光倒影（使用透明径向 tintedGlow 并略高于中缝弧顶，彻底消除模切硬边与中缝截断）
  const pondGlowBase = set.hinge(0.14, 0.04, 0.12, 0.2);
  const pondGlowWide = set.tintedGlow(pondGlowBase, 0, 0, 0, 1, WATER_GLOW_STOPS);
  pondGlowWide.rotation.x = -Math.PI / 2 + 0.1;
  pondGlowWide.scale.set(2.35, 0.78, 1);

  const pondGlowMid = set.tintedGlow(pondGlowBase, 0, 0.015, 0.08, 1, MOON_GLOW_STOPS);
  pondGlowMid.rotation.x = -Math.PI / 2 + 0.1;
  pondGlowMid.scale.set(1.58, 0.48, 1);

  const pondGlowCore = set.tintedGlow(pondGlowBase, 0, 0.03, 0.16, 1, MOON_GLOW_STOPS);
  pondGlowCore.rotation.x = -Math.PI / 2 + 0.1;
  pondGlowCore.scale.set(0.96, 0.28, 1);

  // 池畔举爪招手的肉桂小熊
  const bear = set.card('bear-reach', {
    x: -1.38,
    z: 0.52,
    w: 1.38,
    h: 1.74,
    contact: 1.45,
    yaw: 0.14,
  });
  set.bind(bear, bearSpec.id, bearSpec.name, [0, 0.68, 0.05]);

  // 前景池畔芦苇
  const reedLeft = set.card(pondReeds(367, false), {
    x: -2.2,
    z: 0.96,
    w: 0.82,
    h: 1.08,
    contact: 0.72,
  });
  const reedRight = set.card(pondReeds(373, true), {
    x: 2.26,
    z: 0.22,
    w: 0.76,
    h: 1.02,
    contact: 0.68,
  });

  // 5 颗闪烁星辰
  const starArt = sparkle(PALETTE.moonBright);
  const stars = [
    [-1.62, 1.72, -1.05],
    [-0.78, 1.94, -1.02],
    [0.98, 1.96, -1.02],
    [1.68, 1.66, -1.04],
    [0.12, 2.08, -1.08],
  ].map(([sx, sy, sz]) =>
    set.card(starArt, { x: sx!, y: sy, z: sz!, w: 0.18, h: 0.18, rim: 0, shadow: false }),
  );

  // 右侧定制午夜金星竖直拉条
  moonPullTab(set, pullTab.id, 1.85, 0.72, pullTab.label);

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(pullTab.id));
    latch(p, open);
    const rise = smoothstep(0.06, 0.96, p);
    const bearHop = wave(bearSpec.id);
    const moonTap = wave(moonHotspot.id);

    set.dusk = 0.82 - 0.77 * rise;

    // 满月沿优雅弧线高升并放大（严格停留在安全视口高空带）
    const moonScale = 0.86 + 0.3 * rise + 0.08 * moonTap;
    moon.position.set(0.16 * arc(rise), 0.62 * rise + 0.12 * moonTap, 0.16 * rise);
    moon.scale.set(1.16 * moonScale, 1.15 * moonScale, 0.025);
    moon.rotation.z = Math.sin(time * 1.1) * 0.05 + moonTap * 0.22;

    moonAuraOuter.material.opacity = clamp01(0.08 + 0.78 * rise + 0.22 * moonTap);
    moonAuraInner.material.opacity = clamp01(0.06 + 0.56 * rise + 0.24 * moonTap);

    // 夜云向左右优雅分让，托出璀璨满月
    cloudLeft.position.x = -0.96 * rise;
    cloudLeft.position.y = -0.14 * rise + Math.sin(time * 0.9) * 0.03;
    cloudRight.position.x = 0.88 * rise;
    cloudRight.position.y = -0.12 * rise + Math.cos(time * 0.85) * 0.03;

    // 池面柔和羽化金波随满月升起渐明并轻缓微漾
    const shimmer = 0.9 + 0.1 * Math.sin(time * 2.2);
    const refScale = 0.55 + 0.55 * rise;
    pondGlowWide.material.opacity = clamp01(0.68 * rise * shimmer);
    pondGlowWide.scale.set(2.35 * refScale, 0.78 * refScale, 1);
    pondGlowWide.position.x = Math.sin(time * 1.4) * 0.05;

    pondGlowMid.material.opacity = clamp01(0.62 * rise * (0.9 + 0.1 * Math.cos(time * 2.7)));
    pondGlowMid.scale.set(1.58 * refScale, 0.48 * refScale, 1);
    pondGlowMid.position.x = -Math.sin(time * 1.7) * 0.04;

    pondGlowCore.material.opacity = clamp01(0.54 * rise * shimmer);
    pondGlowCore.scale.set(0.96 * refScale, 0.28 * refScale, 1);
    pondGlowCore.position.x = Math.sin(time * 2.1) * 0.03;

    // 小熊欢喜踮脚、抬头高举右爪招手
    bear.position.y = 0.12 * rise + 0.18 * arc(rise) + bearHop * 0.3;
    bear.rotation.z = -0.05 + 0.14 * rise + Math.sin(time * 2.2) * 0.028 + bearHop * 0.14;

    reedLeft.rotation.z = Math.sin(time * 1.6) * 0.035;
    reedRight.rotation.z = Math.cos(time * 1.45) * 0.035;

    stars.forEach((st, i) => {
      const sz = (0.04 + 0.16 * rise) * (0.76 + 0.24 * Math.sin(time * 3.1 + i * 1.4));
      st.visible = rise > 0.1;
      st.scale.set(sz, sz, 0.012);
      st.rotation.z = Math.sin(time * 1.7 + i) * 0.32;
    });
  });
}

/** P3 池畔舀水（water）：v-fold 俯身舀水悬臂 + 三层错位池波 + 6 枚抛物线水珠 */
function buildSpread3PondScoop(set: MoonDiorama) {
  const vfold = set.mech('v-fold');
  const bearSpec = set.spread!.characters[0]!;
  const moonHotspot = set.spread!.hotspots.find((h) => h.id === 'hs-p3-moon')!;
  const latch = createEffectLatch(set, 'p3-splish', 0.35);

  set.card(nightSkyBackdrop(419, [840, 120, 260]), {
    x: 0,
    z: -1.82,
    w: 5.78,
    h: 2.38,
    rim: 1,
    shadow: false,
  });
  set.card(woodlandHorizon(421), { x: 0, z: -1.44, w: 5.72, h: 1.12, rim: 1, shadow: false });

  // 右上天空满月（可点读 focus 词 moon）
  const skyMoon = set.card('moon-full', {
    x: 1.65,
    z: -0.96,
    y: 1.16,
    w: 0.94,
    h: 0.93,
    rim: 2,
    shadow: false,
  });
  const skyMoonGlow = set.tintedGlow(skyMoon, 0, 0.5, -0.06, 2.35, MOON_GLOW_STOPS);
  set.bind(skyMoon, moonHotspot.id, moonHotspot.label, [0, 0.48, 0.05]);

  // 三层错位立体池水波浪（居中收窄，确保静态与动画峰值均完整留在书页边界内）
  const waveBack = set.card(pondWaveStrip(431, '#123A78', '#90bceb85'), {
    x: 0,
    z: -0.32,
    w: 4.3,
    h: 0.8,
    rim: 1,
    shadow: false,
  });
  const waveMid = set.card(pondWaveStrip(439, '#19498A', '#fbde6eb8'), {
    x: 0,
    z: 0.34,
    w: 4.36,
    h: 0.78,
    rim: 1,
    shadow: false,
  });
  const waveFront = set.card(pondWaveStrip(443, '#0F336E', '#fff5b8c8'), {
    x: 0,
    z: 1.04,
    w: 4.4,
    h: 0.66,
    rim: 1,
    shadow: false,
  });

  // 左侧池岸跪地舀水的小熊
  const bear = set.card('bear-scoop', {
    x: -1.36,
    z: 0.45,
    w: 1.42,
    h: 1.63,
    contact: 1.42,
    yaw: 0.12,
  });
  set.bind(bear, bearSpec.id, bearSpec.name, [0, 0.7, 0.05]);

  // V-fold 中央偏右舀水大白碗悬臂机构（与左侧小熊脸部留足飞溅安全区）
  const scoopArm = set.hinge(0.46, 0.62, 0.14, 0.18);
  const scoopPivot = pivot(scoopArm, 0, 0, 0);
  const bowl = set.card('bowl-moon', {
    parent: scoopPivot,
    x: 0,
    y: 0,
    z: 0,
    w: 1.24,
    h: 1.06,
    lean: -0.1,
    rim: 2,
    duplex: true,
  });
  const bowlWaterGlow = set.tintedGlow(bowl, 0, 0.56, 0.08, 2.2, WATER_GLOW_STOPS);
  set.bind(scoopArm, vfold.id, vfold.label, [0, 0.46, 0.14]);
  bowl.userData.handle = vfold.id;

  // 6 枚飞溅白水珠：从白碗向正上方与右上方扇形绽放，100% 避开左侧小熊头部与双眼
  const dropArt = waterDropCard();
  const dropSpecs = [
    { dx: -0.14, dy: 0.78, tilt: 0.24, dz: 0.16 },
    { dx: 0.08, dy: 0.94, tilt: -0.06, dz: 0.18 },
    { dx: 0.3, dy: 0.88, tilt: -0.26, dz: 0.2 },
    { dx: 0.52, dy: 0.72, tilt: -0.44, dz: 0.18 },
    { dx: 0.72, dy: 0.52, tilt: -0.58, dz: 0.16 },
    { dx: 0.42, dy: 1.06, tilt: -0.32, dz: 0.22 },
  ] as const;
  const drops = dropSpecs.map((spec) => ({
    spec,
    mesh: set.card(dropArt, {
      parent: scoopArm,
      x: spec.dx,
      y: 0.42,
      z: spec.dz,
      w: 0.13,
      h: 0.18,
      rim: 1,
      shadow: false,
    }),
  }));

  // 左右前景芦苇修饰（收在书页内框范围内）
  set.card(pondReeds(461, false), { x: -2.14, z: 0.96, w: 0.76, h: 1.02, contact: 0.65 });
  set.card(pondReeds(463, true), { x: 2.14, z: 0.92, w: 0.76, h: 1.02, contact: 0.65 });

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(vfold.id));
    latch(p, open);
    const scoop = smoothstep(0.08, 0.95, p);
    const bearHop = wave(bearSpec.id);
    const moonTap = wave(moonHotspot.id);

    set.dusk = 0.56 - 0.44 * scoop;

    // 天空满月柔光
    skyMoon.rotation.z = Math.sin(time * 0.95) * 0.04 + moonTap * 0.24;
    skyMoon.position.y = moonTap * 0.16 + Math.sin(time * 1.2) * 0.03;
    skyMoonGlow.material.opacity = clamp01(0.55 + 0.24 * scoop + 0.25 * moonTap);

    // 小熊前俯入水再惊喜回正
    bear.position.x = 0.12 * scoop;
    bear.position.y = -0.08 * arc(p) + bearHop * 0.26;
    bear.rotation.z = -0.14 * scoop - 0.1 * arc(p) + Math.sin(time * 1.9) * 0.025 + bearHop * 0.12;

    // V-fold 白碗先压入池面再高高舀起，激起水花与满碗月光
    const dip = -0.26 * Math.sin(Math.min(1, p * 1.6) * Math.PI);
    scoopPivot.position.y = dip + 0.42 * scoop;
    scoopPivot.position.z = 0.14 * scoop;
    scoopPivot.rotation.x = -0.18 + 0.26 * arc(p) - 0.12 * scoop;
    scoopPivot.rotation.z = -0.14 * (1 - scoop) + 0.08 * Math.sin(time * 2.4) * scoop;
    bowlWaterGlow.material.opacity = clamp01(0.08 + 0.82 * scoop);

    // 三层池波错位起伏（最大位移严格留在打开书页内部，不探出纸边）
    waveBack.position.x = -0.14 * scoop + Math.sin(time * 1.6) * 0.05;
    waveBack.position.y = 0.16 * scoop + Math.sin(time * 2.1) * 0.025;
    waveMid.position.x = 0.16 * scoop - Math.sin(time * 1.9 + 1.1) * 0.05;
    waveMid.position.y = 0.22 * scoop + Math.cos(time * 2.3) * 0.03;
    waveFront.position.x = -0.14 * scoop + Math.sin(time * 2.2 + 2.2) * 0.05;
    waveFront.position.y = 0.18 * scoop + Math.sin(time * 2.5) * 0.025;

    // 6 枚晶亮白水珠在白碗上方及右侧呈扇形水花绽放，彻底避开小熊脸部
    drops.forEach(({ mesh, spec }, i) => {
      const spreadOut = smoothstep(0.18, 0.95, p);
      mesh.visible = spreadOut > 0.04;
      const bounce = 0.05 * Math.sin(time * 4.2 + i * 1.3) * spreadOut;
      mesh.position.set(
        spec.dx * (0.35 + 0.65 * spreadOut),
        0.48 + spec.dy * spreadOut + 0.18 * arc(p) + bounce,
        spec.dz,
      );
      mesh.rotation.z = spec.tilt * spreadOut;
      const sc = 0.4 + 0.68 * spreadOut;
      mesh.scale.set(0.13 * sc, 0.18 * sc, 0.014);
    });
  });
}

/** P4 碗中跃月（bowl）：wheel 第一人称大白碗水波转盘 + 满月“噗通”跃入碗心 + 红袖双爪特写 */
function buildSpread4MoonBowl(set: MoonDiorama) {
  const wheel = set.mech('wheel');
  const bearSpec = set.spread!.characters[0]!;
  const skyMoonHotspot = set.spread!.hotspots.find((h) => h.id === 'hs-p4-moon')!;
  // spin-wheel 模式下 halfTurn = true，单次点击从 0 -> 1，设较低阈值同时兼容手转与轻点
  const latch = createEffectLatch(set, 'p4-bowl', 0.14);

  set.card(nightSkyBackdrop(523, [550, 210, 320]), {
    x: 0,
    z: -1.82,
    w: 5.78,
    h: 2.38,
    rim: 1,
    shadow: false,
  });

  // 远空月影热区（呼应天上满月跃入碗中）
  const skyMoon = set.card('moon-full', {
    x: 1.68,
    z: -1.04,
    y: 1.24,
    w: 0.76,
    h: 0.75,
    rim: 2,
    shadow: false,
  });
  const skyGlow = set.tintedGlow(skyMoon, 0, 0.5, -0.05, 2.2, MOON_GLOW_STOPS);
  set.bind(skyMoon, skyMoonHotspot.id, skyMoonHotspot.label, [0, 0.42, 0.05]);

  // 第一人称红袖双熊爪捧碗底座（左右红袖双爪环抱白碗，碗口水心位于 y ≈ 1.32）
  const pawsBowl = set.card('paws-bowl-closeup', {
    x: 0,
    z: 0.42,
    y: 0.02,
    w: 2.68,
    h: 2.13,
    contact: 2.35,
    lean: -0.05,
  });
  // 角色锚点放在左红袖熊爪处（世界 x ≈ -1.50），与中心转盘 (0, 1.36) 和右上月亮 (+1.68, 1.56) 构成大三角零重叠
  set.bind(pawsBowl, bearSpec.id, bearSpec.name, [-0.56, 0.34, 0.08]);

  // 与白碗碗口水面同心锁定的旋转水波圆盘（紧贴 z=0.54 并补偿俯角视差，完整覆盖底碗水面消除双月重影）
  const wheelBase = set.hinge(0, 0.54, 0.12, 1.38);
  const wheelHub = pivot(wheelBase, 0, 0, 0);
  set.card(bowlWaterWheel(), {
    parent: wheelHub,
    x: 0,
    y: -0.92,
    z: 0,
    w: 1.84,
    h: 1.84,
    lean: 0,
    rim: 1,
  });
  set.bind(wheelBase, wheel.id, wheel.label, [0, 0, 0.18]);

  // 以几何真圆心为枢轴的唯一金色满月（绕自身中心旋转与缩放，互动后严格居中碗心、绝不偏左下）
  const moonHub = pivot(wheelBase, 0, 0, 0.12);
  const bowlMoon = set.card('moon-full', {
    parent: moonHub,
    x: 0,
    y: -0.5,
    z: 0,
    w: 1.0,
    h: 0.99,
    lean: 0,
    rim: 1,
    shadow: false,
  });
  const bowlMoonGlow = set.tintedGlow(moonHub, 0, 0, 0.06, 2.35, MOON_GLOW_STOPS);

  // 6 枚环绕碗心旋转闪烁的金色水光星点
  const sparkArt = sparkle(PALETTE.moonBright);
  const sparks = Array.from({ length: 6 }, () =>
    set.card(sparkArt, {
      parent: wheelBase,
      x: 0,
      y: 0,
      z: 0.2,
      w: 0.16,
      h: 0.16,
      rim: 0,
      shadow: false,
    }),
  );

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(wheel.id));
    latch(p, open);
    const splashIn = smoothstep(0.14, 0.94, p);
    const bearHop = wave(bearSpec.id);
    const moonTap = wave(skyMoonHotspot.id);

    set.dusk = 0.74 - 0.72 * splashIn;

    // 碗水波光转盘绕心旋转整圈，带动金色涟漪荡漾
    wheelHub.rotation.z = -p * Math.PI * 2;

    // 唯一一轮满月从碗心水波中“噗通”居中浮现绽放（p=0 时彻底隐藏，p=1 时严格居中碗心）
    const moonScale = 0.24 + 0.84 * splashIn + 0.05 * Math.sin(time * 2.8) * splashIn;
    moonHub.visible = splashIn > 0.04;
    moonHub.position.set(0, 0.26 * arc(p), 0.12);
    moonHub.scale.set(moonScale, moonScale, 1);
    moonHub.rotation.z = Math.sin(time * 1.8) * 0.06 + (1 - splashIn) * 0.35;
    bowlMoon.rotation.z = 0;
    bowlMoonGlow.material.opacity = clamp01(0.04 + 0.88 * splashIn);

    // 6 枚金光星花对称围绕满月欢舞
    sparks.forEach((sp, i) => {
      const ang = (i * Math.PI) / 3 + time * 0.85 + p * Math.PI;
      const rad = 0.58 + 0.16 * splashIn + 0.04 * Math.sin(time * 3.1 + i);
      const sz = 0.16 * splashIn * (0.74 + 0.26 * Math.sin(time * 3.7 + i * 1.4));
      sp.visible = splashIn > 0.14;
      sp.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad, 0.2);
      sp.scale.set(sz, sz, 0.012);
      sp.rotation.z = -ang;
    });

    // 红袖双熊爪仅在互动弧程中轻快托跃，稳态与水波转盘严丝合缝同心锁死
    pawsBowl.position.y = 0.12 * arc(p) + bearHop * 0.18;
    pawsBowl.rotation.z = Math.sin(time * 1.7) * 0.02 + 0.04 * Math.sin(p * Math.PI * 3) + bearHop * 0.08;

    skyMoon.position.y = moonTap * 0.16 + Math.sin(time * 1.15) * 0.03;
    skyMoon.rotation.z = Math.sin(time * 0.85) * 0.04 + moonTap * 0.22;
    skyGlow.material.opacity = clamp01(0.45 + 0.22 * splashIn + 0.28 * moonTap);
  });
}

/** P5 垫脚摇月（wobbles）：accordion-bridge 林间月光小径 + 垫脚摇晃月碗小熊 + 流苏萤火 */
function buildSpread5TiptoePath(set: MoonDiorama) {
  const bridge = set.mech('accordion-bridge');
  const bearSpec = set.spread!.characters[0]!;
  const moonHotspot = set.spread!.hotspots.find((h) => h.id === 'hs-p5-moon')!;
  const latch = createEffectLatch(set, 'p5-tiptoe', 0.35);

  set.card(nightSkyBackdrop(617, [550, 115, 290]), {
    x: 0,
    z: -1.82,
    w: 5.78,
    h: 2.38,
    rim: 1,
    shadow: false,
  });
  set.card(woodlandHorizon(629), { x: 0, z: -1.42, w: 5.72, h: 1.18, rim: 1, shadow: false });

  // 林间左右苔藓拱框景深（内孔叠深邃树洞夜影）
  placeMossArch(set, { x: -2.24, z: -0.78, w: 1.76, h: 1.76, yaw: 0.16 });
  placeMossArch(set, { x: 2.24, z: -0.78, w: -1.76, h: 1.76, yaw: -0.16 });

  // 正上方高空金月热区（x=0.05, y≈1.88，与桥面和行走小熊形成完美防重叠三角）
  const moon = set.card('moon-full', {
    x: 0.05,
    z: -1.02,
    y: 1.28,
    w: 0.92,
    h: 0.91,
    rim: 2,
    shadow: false,
  });
  const moonGlow = set.tintedGlow(moon, 0, 0.5, -0.05, 2.35, MOON_GLOW_STOPS);
  set.bind(moon, moonHotspot.id, moonHotspot.label, [0, 0.48, 0.05]);

  // 6 节林间手风琴折叠月光小径
  buildMoonlitPathBridge(set, bridge.id, bridge.label);

  // 垫脚捧月碗前行的小熊（左右走 2.8 单位，碗中月光随步频摇晃闪烁）
  const bear = set.card('bear-tiptoe', {
    x: -1.45,
    z: 0.44,
    y: 0.24,
    w: 1.44,
    h: 1.54,
    contact: 1.35,
  });
  const bowlWobbleGlow = set.tintedGlow(bear, 0.22, 0.56, 0.09, 1.55, MOON_GLOW_STOPS);
  set.bind(bear, bearSpec.id, bearSpec.name, [0, 0.62, 0.08], bridge.id);

  // 5 枚沿月光小径依次点亮的萤火虫
  const fireflyArt = sparkle(PALETTE.moonGold);
  const fireflies = [
    [-1.45, 1.34, 0.08],
    [-0.74, 1.48, -0.08],
    [0.02, 1.28, 0.18],
    [0.78, 1.52, -0.06],
    [1.52, 1.36, 0.14],
  ].map(([fx, fy, fz]) => {
    const f = set.card(fireflyArt, { x: fx!, y: fy, z: fz!, w: 0.15, h: 0.15, rim: 0, shadow: false });
    const fg = set.tintedGlow(f, 0, 0.5, -0.04, 3.0, FIREFLY_GLOW_STOPS);
    return { f, fg };
  });

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(bridge.id));
    latch(p, open);
    const walk = smoothstep(0.04, 0.96, p);
    const bearHop = wave(bearSpec.id);
    const moonTap = wave(moonHotspot.id);

    set.dusk = 0.62 - 0.48 * walk;

    // 垫脚五连小步 + 碗中月亮摇晃（wobbles）
    const stepWave = Math.sin(walk * Math.PI * 5);
    const tiptoeLift = Math.abs(stepWave) * 0.22 * (1 - 0.35 * walk) + 0.18 * arc(walk);
    bear.position.x = 2.8 * walk;
    bear.position.y = tiptoeLift + bearHop * 0.28;
    bear.position.z = 0.14 * arc(walk);
    bear.rotation.z = stepWave * 0.14 + Math.sin(time * 2.5) * 0.03 + bearHop * 0.12;
    bear.rotation.y = Math.sin(walk * Math.PI * 3) * 0.12;

    // 碗心月晕随步频高频摇晃，生动呼应 "Moon wobbles."
    bowlWobbleGlow.position.x = 0.22 + Math.sin(time * 5.2 + walk * 14) * 0.08;
    bowlWobbleGlow.position.y = 0.56 + Math.cos(time * 4.4 + walk * 12) * 0.05;
    bowlWobbleGlow.material.opacity = clamp01(0.45 + 0.42 * walk + 0.14 * Math.abs(stepWave));

    moon.position.y = moonTap * 0.16 + Math.sin(time * 1.1) * 0.03;
    moon.rotation.z = Math.sin(time * 0.9) * 0.04 + moonTap * 0.22;
    moonGlow.material.opacity = clamp01(0.54 + 0.24 * walk + 0.24 * moonTap);

    fireflies.forEach(({ f, fg }, i) => {
      const lit = smoothstep(i * 0.14, i * 0.14 + 0.34, walk);
      const sz = (0.08 + 0.11 * lit) * (0.8 + 0.2 * Math.sin(time * 3.4 + i * 1.5));
      f.position.x = 0.14 * Math.sin(time * 1.5 + i * 1.9);
      f.position.y = 0.12 * Math.cos(time * 1.8 + i * 1.3) + 0.2 * lit;
      f.scale.set(sz, sz, 0.012);
      fg.material.opacity = clamp01(0.18 + 0.72 * lit);
    });
  });
}

/** P6 晚安月光（night）：parallel-box 床畔发光月碗台 + 双面可逆小兔安眠 + 微笑小熊 */
function buildSpread6GoodNight(set: MoonDiorama) {
  const stand = set.mech('parallel-box');
  const bunnySpec = set.spread!.characters.find((c) => c.id.includes('bunny'))!;
  const bearSpec = set.spread!.characters.find((c) => c.id.includes('bear'))!;
  const latch = createEffectLatch(set, 'p6-lullaby', 0.35);

  set.card(nightSkyBackdrop(719, [550, 170, 320]), {
    x: 0,
    z: -1.82,
    w: 5.78,
    h: 2.38,
    rim: 1,
    shadow: false,
  });
  set.card(woodlandHorizon(727), { x: 0, z: -1.42, w: 5.74, h: 1.16, rim: 1, shadow: false });

  // 露天苔藓小床背后拱门框架（内孔深邃午夜洞影）
  placeMossArch(set, { x: -1.18, z: -0.72, w: 3.1, h: 2.48, lean: -0.05 });

  // 左侧平铺贴地的苔藓小床与暖拼布碎花被
  set.card(mossBedPillow(), {
    x: -1.42,
    z: 0.76,
    y: 0.14,
    w: 2.16,
    h: 0.96,
    lean: -Math.PI / 2 + 0.06,
    rim: 0,
    shadow: false,
  });
  set.card('quilt-patchwork', {
    x: -1.42,
    z: 0.76,
    y: 0.06,
    w: 1.66,
    h: 0.96,
    lean: -0.26,
    rim: 2,
  });

  // 双面可逆翻卡小白兔（睁眼 bunny-awake ↔ 闭眼甜睡 bunny-sleep）
  const bunnyAwake = set.card('bunny-awake', {
    x: -1.42,
    z: 0.42,
    y: 0.24,
    w: 0.98,
    h: 1.3,
    contact: 0.92,
    yaw: 0.08,
  });
  const bunnySleep = set.card('bunny-sleep', {
    x: -1.42,
    z: 0.42,
    y: 0.24,
    w: 1.34,
    h: 1.24,
    contact: 1.15,
    yaw: 0.08,
  });
  const bunnyHandle = set.bind(bunnyAwake, bunnySpec.id, bunnySpec.name, [0, 0.68, 0.06]);
  bunnySleep.userData.handle = bunnyHandle.id;
  const bunnyDreamGlow = set.tintedGlow(bunnySleep, 0, 0.56, -0.06, 2.05, MOON_GLOW_STOPS);

  // 中央平行四连杆床畔木台 + 发光月碗（parallel-box 机关）
  const boxBase = set.hinge(0.05, 0.86, 0.14, 0.08);
  const standFront = set.card(mossyStandFront(), {
    parent: boxBase,
    x: 0,
    y: 0,
    z: 0,
    w: 1.46,
    h: 0.52,
    lean: 0,
    rim: 1,
  });
  const standTop = set.card(mossyStandTop(), {
    parent: boxBase,
    x: 0,
    y: 0.51,
    z: 0,
    w: 1.54,
    h: 0.82,
    lean: -Math.PI / 2,
    rim: 1,
  });
  const moonBowl = set.card('bowl-moon', {
    parent: boxBase,
    x: 0,
    y: 0.5,
    z: 0.02,
    w: 1.24,
    h: 1.06,
    lean: -0.08,
    rim: 2,
  });
  const bowlOuterGlow = set.tintedGlow(moonBowl, 0, 0.54, -0.08, 3.05, MOON_GLOW_STOPS);
  const bowlCoreGlow = set.tintedGlow(moonBowl, 0, 0.56, 0.09, 1.85, MOON_GLOW_STOPS);
  set.bind(boxBase, stand.id, stand.label, [0, 0.52, 0.14]);
  standFront.userData.handle = stand.id;
  standTop.userData.handle = stand.id;
  moonBowl.userData.handle = stand.id;

  // 右侧温柔微笑点头的小熊
  const bear = set.card('bear-smile', {
    x: 1.48,
    z: 0.36,
    w: 1.4,
    h: 1.54,
    contact: 1.4,
    yaw: -0.14,
  });
  set.bind(bear, bearSpec.id, bearSpec.name, [0, 0.72, 0.05]);

  // 5 枚晚安星光与萤火
  const lullabyStar = sparkle(PALETTE.moonBright);
  const stars = [
    [-1.78, 1.72, -0.45],
    [-0.95, 1.94, -0.58],
    [0.05, 1.92, -0.42],
    [0.98, 1.88, -0.52],
    [1.82, 1.66, -0.46],
  ].map(([sx, sy, sz]) =>
    set.card(lullabyStar, { x: sx!, y: sy, z: sz!, w: 0.18, h: 0.18, rim: 0, shadow: false }),
  );

  set.update(({ time, open, value, wave }) => {
    const p = clamp01(value(stand.id));
    latch(p, open);
    const glowUp = smoothstep(0.08, 0.94, p);
    const flip = smoothstep(0.22, 0.94, p);
    const bunnyHop = wave(bunnySpec.id);
    const bearHop = wave(bearSpec.id);

    // 安放发光月碗后全场由幽蓝夜色浸入暖金晚安辉光
    set.dusk = 0.68 - 0.62 * glowUp;

    // 平行四连杆木台平稳展开升托，台面始终保持水平
    const legAngle = -0.68 * (1 - p);
    const lift = 0.51 * Math.cos(legAngle);
    const slide = 0.51 * Math.sin(legAngle);
    standFront.rotation.x = legAngle;
    standTop.position.set(0, lift, slide);

    const bowlScale = 0.86 + 0.24 * glowUp;
    moonBowl.position.set(0, lift - 0.02 + 0.14 * arc(p), slide + 0.04);
    moonBowl.scale.set(1.24 * bowlScale, 1.06 * bowlScale, 0.025);
    moonBowl.rotation.z = Math.sin(time * 1.45) * 0.022 * glowUp;
    bowlOuterGlow.material.opacity = clamp01(0.08 + 0.82 * glowUp * (0.92 + 0.08 * Math.sin(time * 2.4)));
    bowlCoreGlow.material.opacity = clamp01(0.06 + 0.64 * glowUp);

    // 双面可逆小兔翻卡：睁眼 -> 丝滑翻转为闭眼甜睡
    const sleeping = flip >= 0.5;
    bunnyAwake.visible = !sleeping;
    bunnySleep.visible = sleeping;
    const bunnyY = 0.14 * arc(flip) + bunnyHop * 0.22;
    bunnyAwake.position.y = bunnyY;
    bunnyAwake.rotation.y = 0.08 + Math.PI * flip;
    bunnyAwake.rotation.z = Math.sin(time * 1.8) * 0.025 + bunnyHop * 0.1;

    bunnySleep.position.y = bunnyY + Math.sin(time * 1.35) * 0.018;
    bunnySleep.rotation.y = 0.08 + Math.PI * (flip - 1);
    bunnySleep.rotation.z = Math.sin(time * 1.35) * 0.022 + bunnyHop * 0.08;
    bunnyDreamGlow.material.opacity = clamp01(0.56 * glowUp);

    // 锚点动态绑定至当前可见面，保证射线点击与按钮定位完全精准
    const activeBunny = sleeping ? bunnySleep : bunnyAwake;
    if (bunnyHandle.anchor.parent !== activeBunny) activeBunny.add(bunnyHandle.anchor);

    // 微笑小熊温柔前倾点头道晚安
    bear.position.y = 0.06 * glowUp + bearHop * 0.26;
    bear.rotation.z = 0.09 * glowUp + Math.sin(time * 1.5) * 0.026 + bearHop * 0.12;
    bear.rotation.x = -0.09 - 0.06 * glowUp;

    stars.forEach((st, i) => {
      const sz = (0.04 + 0.16 * glowUp) * (0.76 + 0.24 * Math.sin(time * 2.8 + i * 1.6));
      st.visible = glowUp > 0.1;
      st.position.y = 0.08 * Math.sin(time * 1.5 + i);
      st.scale.set(sz, sz, 0.012);
      st.rotation.z = Math.sin(time * 1.6 + i) * 0.28;
    });
  });
}

/** 6 页专属 3D 光照色温表（配合 dusk 实时插值呈现冷暗夜色 -> 暖金月辉） */
const SPREAD_LIGHTING = [
  // P1 怕黑树洞：冷蓝暗夜 -> 掀被后的树洞暖意
  {
    ambient: '#cbd8f7',
    key: '#ffe8ae',
    duskAmbient: '#7d93cc',
    duskKey: '#a6bce8',
    ambientIntensity: 2.25,
    keyIntensity: 1.5,
  },
  // P2 问月借光：暗夜云幕 -> 满月高升辉耀池塘
  {
    ambient: '#cddcf8',
    key: '#ffebb0',
    duskAmbient: '#849ad0',
    duskKey: '#b3c6ec',
    ambientIntensity: 2.28,
    keyIntensity: 1.56,
  },
  // P3 池畔舀水：月色清澈水光
  {
    ambient: '#c5d7f7',
    key: '#fff0be',
    duskAmbient: '#8ea4d6',
    duskKey: '#c3d4f2',
    ambientIntensity: 2.24,
    keyIntensity: 1.54,
  },
  // P4 碗中跃月：微暗水面 -> 满月跃入碗心满室生辉
  {
    ambient: '#d2dff8',
    key: '#ffea9f',
    duskAmbient: '#7e96ce',
    duskKey: '#adc2ea',
    ambientIntensity: 2.3,
    keyIntensity: 1.6,
  },
  // P5 垫脚摇月：宁静月光林径
  {
    ambient: '#c6d6f4',
    key: '#ffe9a8',
    duskAmbient: '#8b9fd2',
    duskKey: '#bed0ef',
    ambientIntensity: 2.22,
    keyIntensity: 1.52,
  },
  // P6 晚安月光：床畔发光月碗温暖晚安辉光
  {
    ambient: '#d4dff8',
    key: '#ffeba2',
    duskAmbient: '#889cc9',
    duskKey: '#bdd0f2',
    ambientIntensity: 2.28,
    keyIntensity: 1.55,
  },
] as const;

const COVER_LIGHTING = {
  ambient: '#c6d6f6',
  key: '#ffe9a8',
  duskAmbient: '#8d9fd0',
  duskKey: '#bfd0f0',
  ambientIntensity: 2.26,
  keyIntensity: 1.54,
} as const;

const SPREAD_BUILDERS = [
  buildSpread1DarkHollow,
  buildSpread2BorrowMoon,
  buildSpread3PondScoop,
  buildSpread4MoonBowl,
  buildSpread5TiptoePath,
  buildSpread6GoodNight,
] as const;

/** 《Bear Borrows the Moon》完整 3D 机关书模块（封面 + 6 页独立立体机关与原画风格） */
export const bearBorrowsTheMoon: BookStageModule = {
  slug: BOOK_SLUG,
  sheets: sheetsFromAtlasJson(atlasJson),
  atlas: atlasFromJson(atlasJson),
  bindingTheme: {
    boardDark: '#0C214A',
    boardMid: '#1C3F78',
    boardLight: '#2F5B9B',
    ribbon: PALETTE.scarfRed,
  },
  audio: defaultBookAudio(BOOK_SLUG),
  planSpread(manifest: BookManifest, index: number) {
    const spread = manifest.spreads[index];
    const builder = index >= 0 ? SPREAD_BUILDERS[index] : undefined;
    const lighting = index >= 0 ? (SPREAD_LIGHTING[index] ?? COVER_LIGHTING) : COVER_LIGHTING;

    return {
      floor: 'evening',
      sheets: SHEET_KEYS,
      customEnvironment: true,
      lighting,
      groundBorder: {
        paper: '#EBD9B7',
        line: '#9D7F4F9A',
      },
      paintGround: paintMoonGround,
      spread,
      build(set) {
        const moonSet = set as unknown as MoonDiorama;
        if (!spread || !builder) {
          buildCover(moonSet);
        } else {
          builder(moonSet);
        }
      },
    };
  },
  getCharacterDialogue(characterId: string, spreadIndex: number, _spread: SpreadSpec) {
    const lower = characterId.toLowerCase();
    // 严格对应 voice.json 中 dialogues[] 的纯英文台词，精准命中 voice.mp3 与 sfx.mp3 切片
    if (lower.includes('bunny')) {
      return {
        line: 'Ooh! The moonlight is so warm and bright!',
        sfx: 'char-sfx',
      };
    }
    if (spreadIndex >= 4) {
      return {
        line: 'Shh! Tip-toe, tip-toe. Good night, Moon!',
        sfx: 'char-sfx',
      };
    }
    return {
      line: "Don't worry, Bunny! I will bring the moon.",
      sfx: 'char-sfx',
    };
  },
};
