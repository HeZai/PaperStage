import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import type * as THREE from 'three/src/Three.Core.js';
import atlasJson from '../../../../public/paper/books/cloud-bakery/atlas.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, type PaperContext, type Print } from '../art.ts';
import {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type BookLighting,
  type BookStageModule,
} from '../bookTypes.ts';
import { door, heart, pivot, pull, sparkle, wood } from '../craft.ts';
import type { Diorama } from '../diorama.ts';
import { arc } from '../motion.ts';
import {
  coloredPencilHatch,
  grain,
  impastoStrokes,
  randomSource,
  skyBackdrop,
  watercolorWash,
} from '../paint.ts';

/** 《The Cloud Bakery》原画色板常量（托斯卡纳晴空、暖阳奶油石墙、珊瑚粉兔与烤金云朵面包） */
const PALETTE = {
  skyTop: '#54A8F4',
  skyMid: '#8EC7FA',
  skyHorizon: '#FBF1D9',
  stoneLight: '#F3DFC0',
  stoneMid: '#D3A777',
  woodCounter: '#D2956B',
  woodDeep: '#9B643E',
  hillOlive: '#798179',
  hillWarm: '#96A786',
  shutterBlue: '#6992A3',
  shutterDark: '#4B6F7F',
  shutterLight: '#97BAC9',
  bunnyPink: '#F18A7B',
  chefCream: '#F8E9D3',
  apronYellow: '#FBC74E',
  bunGold: '#F4B15C',
  birdBlue: '#429EF1',
  walnutShadow: '#4F372A',
  brickWarm: '#C46F4E',
  brickDeep: '#8D4932',
} as const;

/** 书籍纸底外框色（暖麦芽奶油粗纹特种纸） */
const GROUND_BORDER = {
  paper: '#FAF0D8',
  line: '#C9986488',
} as const;

/** 晴朗暖阳烘焙房默认 3D 光照 */
const MORNING_LIGHT: BookLighting = {
  ambient: '#FFF8EA',
  key: '#FFE7BD',
  ambientIntensity: 2.4,
  keyIntensity: 1.56,
};

/** 砖炉烘焙室暖橙漫射 3D 光照 */
const HEARTH_LIGHT: BookLighting = {
  ambient: '#FFF0D8',
  key: '#FFD499',
  ambientIntensity: 2.34,
  keyIntensity: 1.62,
};

/** 托斯卡纳晴空清透高光 3D 光照 */
const SKY_LIGHT: BookLighting = {
  ambient: '#F4F9FF',
  key: '#FFF0CB',
  ambientIntensity: 2.46,
  keyIntensity: 1.54,
};

/** 与 voice.json dialogues[] 逐字一致的纯英文角色短句表 */
const CHARACTER_DIALOGUES = {
  greeting: 'Good morning! Come smell the cloud bread!',
  kneading: 'Ooh, fluffy cloud dough! Ready to bake!',
  bluebird: 'Chirp, chirp! Thank you for breakfast!',
} as const;

/** 在机关进度跨过阈值时触发本书专属 SFX（不参与几何状态，保证零漂移确定性） */
function bindMechanismSfx(set: Diorama, mechId: string, sfxId: string, threshold = 0.22) {
  let prev = -1;
  set.update(({ open, value }) => {
    const p = clamp01(value(mechId));
    if (prev < 0) {
      prev = p;
      return;
    }
    if (open > 0.9 && prev < threshold && p >= threshold) {
      set.emitEffect(sfxId);
    }
    prev = p;
  });
}

/** 绑定角色轻快呼吸与点击弹跳的无状态基础运动 */
function registerIdleMotion(
  set: Diorama,
  card: THREE.Object3D,
  id: string,
  base: { x?: number; y?: number; z?: number; yaw?: number; lean?: number; tilt?: number; hopScale?: number },
  extra?: (
    frame: { time: number; value: (k: string) => number; wave: (k: string, d?: number) => number; since: (k: string) => number },
    out: { x: number; y: number; z: number; rx: number; ry: number; rz: number },
  ) => void,
) {
  const bx = base.x ?? 0;
  const by = base.y ?? 0;
  const bz = base.z ?? 0;
  const byaw = base.yaw ?? 0;
  const blean = base.lean ?? -0.09;
  const btilt = base.tilt ?? 0;
  const hopScale = base.hopScale ?? 0.34;
  set.update((frame) => {
    const { time, wave, since } = frame;
    const bounce = wave(id);
    const t = Math.min(1, since(id) / 1.05);
    const wiggle = Math.sin(t * 4 * Math.PI) * (1 - t);
    const out = {
      x: bx,
      y: by + bounce * hopScale,
      z: bz,
      rx: blean + Math.sin(time * 2.0 + bx) * 0.014 - bounce * 0.12,
      ry: byaw + Math.cos(time * 1.45 + bx) * 0.036 + wiggle * 0.32,
      rz: btilt + Math.sin(time * 1.85 + bz) * 0.02 + wiggle * 0.16,
    };
    extra?.(frame, out);
    card.position.set(out.x, out.y, out.z);
    card.rotation.set(out.rx, out.ry, out.rz, 'YXZ');
  });
}

/** 托斯卡纳晴空天幕（复古厚涂云彩 + 远方暖光草坡轮廓） */
function tuscanSkyBackdrop(seed: number, sunX = 830, sunY = 148, withHills = true): Print {
  return skyBackdrop([PALETTE.skyTop, PALETTE.skyMid, PALETTE.skyHorizon], (c, w, h) => {
    // 柔和斜向彩铅笔触，贴合原画晴空颗粒感
    coloredPencilHatch(c, 0, 0, w, h * 0.72, ['#ffffff', '#c8e8ff', '#4b9be6'], 260, seed, -0.22);
    // 暖金晨光晕
    const sun = c.createRadialGradient(sunX, sunY, 16, sunX, sunY, 210);
    sun.addColorStop(0, '#fffce0dd');
    sun.addColorStop(0.35, '#ffe79e88');
    sun.addColorStop(1, '#ffe79e00');
    c.fillStyle = sun;
    c.fillRect(0, 0, w, h);
    // 软绵绵厚涂远景云团
    const rand = randomSource(seed + 19);
    for (let i = 0; i < 6; i++) {
      const cx = 130 + i * 175 + (rand() - 0.5) * 45;
      const cy = 155 + (i % 2) * 58 + (rand() - 0.5) * 26;
      c.fillStyle = i % 2 === 0 ? '#fffdf5cc' : '#fef2d8bb';
      for (let b = -1; b <= 1; b++) {
        c.beginPath();
        c.ellipse(cx + b * 44, cy + Math.abs(b) * 10, 56 - Math.abs(b) * 10, 32 - Math.abs(b) * 6, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (withHills) {
      // 远山与托斯卡纳山顶橄榄草坡
      c.fillStyle = '#9db394';
      c.beginPath();
      c.moveTo(0, h);
      c.lineTo(0, 355);
      c.quadraticCurveTo(270, 290, 560, 345);
      c.quadraticCurveTo(840, 392, w, 320);
      c.lineTo(w, h);
      c.closePath();
      c.fill();

      c.fillStyle = PALETTE.hillOlive;
      c.beginPath();
      c.moveTo(0, h);
      c.lineTo(0, 390);
      c.quadraticCurveTo(320, 338, 640, 388);
      c.quadraticCurveTo(890, 425, w, 365);
      c.lineTo(w, h);
      c.closePath();
      c.fill();
      impastoStrokes(c, 0, 320, w, 150, ['#7f8f79', '#9eb18c', '#c9d49d', '#677463'], 130, seed + 53, 0.08);
    }
  });
}

/** 烘焙屋温暖奶油石墙室内天幕（保留复古水粉厚涂与暖木腰线） */
function bakeryInteriorBackdrop(seed: number, hearthWarm = false): Print {
  return skyBackdrop(
    hearthWarm ? ['#E6BC8A', '#F1D4A7', '#FBE8C5'] : ['#EAD0A8', '#F5E4C5', '#FDF3DF'],
    (c, w, h) => {
      impastoStrokes(
        c,
        0,
        0,
        w,
        h,
        hearthWarm
          ? ['#dfa970', '#f6dcb2', '#cc8654', '#fff2d2']
          : ['#e4c496', '#f9ecd1', '#d5af7d', '#fff8e5'],
        240,
        seed,
        0.04,
      );
      // 淡雅石砖接缝与暖木墙裙
      c.strokeStyle = hearthWarm ? '#b3754a33' : '#b78f6430';
      c.lineWidth = 3;
      for (let y = 78; y < 310; y += 56) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();
      }
      c.fillStyle = hearthWarm ? '#c5875a' : '#d2a173';
      c.fillRect(0, 336, w, 134);
      c.fillStyle = '#99643d';
      c.fillRect(0, 330, w, 10);
      c.fillStyle = '#fff0cc';
      c.fillRect(0, 325, w, 5);
    },
  );
}

/** 蓬松软白云朵纸艺片 */
function fluffyCloudCard(tint = '#FFFDF6'): Print {
  return paint(340, 172, (c) => {
    const g = c.createLinearGradient(0, 14, 0, 162);
    g.addColorStop(0, tint);
    g.addColorStop(0.75, '#FFF5E2');
    g.addColorStop(1, '#F2DFC2');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(58, 152);
    c.bezierCurveTo(6, 152, 8, 88, 66, 92);
    c.bezierCurveTo(60, 44, 114, 24, 146, 52);
    c.bezierCurveTo(170, 6, 250, 14, 252, 74);
    c.bezierCurveTo(312, 68, 334, 116, 294, 152);
    c.closePath();
    c.fill();
    c.strokeStyle = '#DFC4A2';
    c.lineWidth = 4;
    c.stroke();
    grain(c, 0.04);
  });
}

/** 封面山顶烘焙屋立体石墙小屋（零文字，红陶屋顶 + 奶油石墙 + 心形蓝拱窗） */
function hilltopBakeryFacade(): Print {
  return paint(680, 520, (c) => {
    // 红陶斜瓦屋顶与小烟囱
    c.fillStyle = '#B86448';
    c.beginPath();
    c.roundRect(496, 36, 62, 115, 8);
    c.fill();
    c.fillStyle = '#E8C5A0';
    c.fillRect(488, 30, 78, 18);

    const roof = c.createLinearGradient(0, 48, 0, 224);
    roof.addColorStop(0, '#DA8460');
    roof.addColorStop(1, '#B35D3E');
    c.fillStyle = roof;
    c.beginPath();
    c.moveTo(30, 222);
    c.lineTo(340, 44);
    c.lineTo(650, 222);
    c.closePath();
    c.fill();
    c.strokeStyle = '#7D402C';
    c.lineWidth = 7;
    c.stroke();

    // 奶油石墙主体
    const wall = c.createLinearGradient(0, 200, 0, 512);
    wall.addColorStop(0, '#F6E5C6');
    wall.addColorStop(1, '#DFBE93');
    c.fillStyle = wall;
    c.beginPath();
    c.roundRect(84, 208, 512, 304, 16);
    c.fill();
    c.strokeStyle = '#B88D60';
    c.lineWidth = 6;
    c.stroke();
    impastoStrokes(c, 92, 218, 496, 284, ['#f9ecd2', '#d7b081', '#e8ca9f'], 110, 811, 0.05);

    // 屋檐下小云朵无字徽记
    c.fillStyle = '#FFFDF5';
    c.beginPath();
    c.arc(312, 166, 24, 0, Math.PI * 2);
    c.arc(340, 152, 30, 0, Math.PI * 2);
    c.arc(368, 166, 24, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#FBC74E';
    c.lineWidth = 5;
    c.stroke();

    // 中央大拱窗（透出暖黄烘焙屋灯光）
    const winGrad = c.createRadialGradient(340, 345, 24, 340, 345, 130);
    winGrad.addColorStop(0, '#FFF6CA');
    winGrad.addColorStop(0.65, '#F8D489');
    winGrad.addColorStop(1, '#DC9F56');
    c.fillStyle = winGrad;
    c.beginPath();
    c.moveTo(232, 470);
    c.lineTo(232, 346);
    c.arc(340, 346, 108, Math.PI, 0);
    c.lineTo(448, 470);
    c.closePath();
    c.fill();
    c.strokeStyle = PALETTE.walnutShadow;
    c.lineWidth = 8;
    c.stroke();

    // 两侧敞开的灰蓝心形百叶窗饰片
    for (const sx of [146, 456]) {
      c.fillStyle = PALETTE.shutterBlue;
      c.beginPath();
      c.roundRect(sx, 280, 78, 178, 10);
      c.fill();
      c.strokeStyle = PALETTE.shutterDark;
      c.lineWidth = 5;
      c.stroke();
      heart(c, sx + 39, 348, 1.9, '#F7E7C8');
    }
    // 木窗台
    wood(c, PALETTE.woodCounter, 290, 26, 823);
    c.fillStyle = PALETTE.woodCounter;
    c.beginPath();
    c.roundRect(204, 464, 272, 28, 10);
    c.fill();
    c.strokeStyle = PALETTE.walnutShadow;
    c.lineWidth = 5;
    c.stroke();
    grain(c, 0.045);
  });
}

/** P1 拱形烘焙窗壁板（带奶油石墙与蓝天晨光大拱窗） */
function bakeryArchedWindowWall(): Print {
  return paint(680, 520, (c) => {
    // 外框奶油石墙
    const wall = c.createLinearGradient(0, 0, 0, 520);
    wall.addColorStop(0, '#F5E4C5');
    wall.addColorStop(1, '#DCBA8E');
    c.fillStyle = wall;
    c.beginPath();
    c.roundRect(10, 10, 660, 500, 32);
    c.fill();
    impastoStrokes(c, 16, 16, 648, 488, ['#f8ecd3', '#d5ae7f', '#ebd0a8'], 150, 901, 0.04);
    c.strokeStyle = '#BA9064';
    c.lineWidth = 8;
    c.stroke();

    // 拱形窗洞（托斯卡纳晴空蓝渐变）
    c.save();
    c.beginPath();
    c.moveTo(148, 434);
    c.lineTo(148, 224);
    c.arc(340, 224, 192, Math.PI, 0);
    c.lineTo(532, 434);
    c.closePath();
    const sky = c.createLinearGradient(0, 36, 0, 434);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.62, '#86C4F9');
    sky.addColorStop(1, '#FFF3D4');
    c.fillStyle = sky;
    c.fill();
    c.clip();

    // 窗外暖阳射线与远山
    const glow = c.createRadialGradient(340, 180, 12, 340, 180, 185);
    glow.addColorStop(0, '#FFFBE0EE');
    glow.addColorStop(0.45, '#FFE49677');
    glow.addColorStop(1, '#FFE49600');
    c.fillStyle = glow;
    c.fillRect(140, 24, 400, 410);
    c.fillStyle = '#8EA382';
    c.beginPath();
    c.moveTo(140, 436);
    c.quadraticCurveTo(260, 366, 385, 406);
    c.quadraticCurveTo(475, 430, 540, 382);
    c.lineTo(540, 436);
    c.closePath();
    c.fill();
    c.restore();

    // 拱窗暖褐厚实木窗框与木窗台
    c.strokeStyle = '#9C6942';
    c.lineWidth = 16;
    c.beginPath();
    c.moveTo(148, 434);
    c.lineTo(148, 224);
    c.arc(340, 224, 192, Math.PI, 0);
    c.lineTo(532, 434);
    c.closePath();
    c.stroke();

    c.fillStyle = PALETTE.woodCounter;
    c.beginPath();
    c.roundRect(114, 424, 452, 40, 12);
    c.fill();
    c.strokeStyle = PALETTE.walnutShadow;
    c.lineWidth = 6;
    c.stroke();
    grain(c, 0.04);
  });
}

/** P1 原画色板灰蓝心形镂空百叶窗单扇 */
function heartBakeryShutter(flip: boolean): Print {
  return paint(236, 406, (c) => {
    if (flip) {
      c.translate(236, 0);
      c.scale(-1, 1);
    }
    c.beginPath();
    c.roundRect(8, 8, 220, 390, 16);
    c.clip();
    wood(c, PALETTE.shutterBlue, 236, 406, flip ? 319 : 307);
    c.fillStyle = PALETTE.shutterDark;
    c.fillRect(22, 26, 190, 352);
    c.fillStyle = PALETTE.shutterBlue;
    c.fillRect(28, 32, 178, 340);
    // 百叶木片纹理
    for (let y = 38; y < 354; y += 30) {
      c.fillStyle = '#7AA4B6';
      c.fillRect(30, y, 174, 22);
      c.fillStyle = '#B2D1DE';
      c.fillRect(30, y, 174, 5);
    }
    // 中横木与招牌暖白心形镂空装饰
    c.fillStyle = PALETTE.shutterBlue;
    c.fillRect(8, 152, 220, 88);
    c.fillStyle = '#A8C8D6';
    c.fillRect(8, 152, 220, 8);
    heart(c, 108, 198, 3.1, '#FFF3D4');
    heart(c, 108, 198, 2.35, PALETTE.skyTop);
    // 鹅黄黄铜圆拉手
    c.fillStyle = PALETTE.walnutShadow;
    c.beginPath();
    c.arc(202, 198, 18, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = PALETTE.apronYellow;
    c.beginPath();
    c.arc(202, 194, 15, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#FFF5C4';
    c.beginPath();
    c.arc(206, 188, 5, 0, Math.PI * 2);
    c.fill();
    grain(c, 0.04);
  });
}

/** 温暖橡木烘焙案板前立面（P2、P3、P5 共用） */
function bakeryCounterFront(width = 760, height = 260, seed = 411): Print {
  return paint(width, height, (c) => {
    c.beginPath();
    c.roundRect(4, 4, width - 8, height - 8, 16);
    c.clip();
    wood(c, PALETTE.woodCounter, width, height, seed);
    // 顶部木台厚边高光与投影
    c.fillStyle = '#F3CFA2';
    c.fillRect(0, 0, width, 24);
    c.fillStyle = '#8F5B39';
    c.fillRect(0, 26, width, 12);
    // 两个复古奶油木抽屉
    const margin = 42;
    const gap = 36;
    const drawerW = (width - margin * 2 - gap) / 2;
    for (let i = 0; i < 2; i++) {
      const dx = margin + i * (drawerW + gap);
      c.fillStyle = '#E8C59B';
      c.beginPath();
      c.roundRect(dx, 56, drawerW, height - 88, 14);
      c.fill();
      c.strokeStyle = '#9D6841';
      c.lineWidth = 6;
      c.stroke();
      c.fillStyle = PALETTE.walnutShadow;
      c.beginPath();
      c.arc(dx + drawerW / 2, 56 + (height - 88) / 2 + 4, 14, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = PALETTE.apronYellow;
      c.beginPath();
      c.arc(dx + drawerW / 2, 56 + (height - 88) / 2, 11, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.045);
  });
}

/** 撒满细白面粉的温暖橡木案板桌面 */
function flouredTableTop(seed = 429): Print {
  return paint(720, 240, (c) => {
    wood(c, '#DDA77A', 720, 240, seed);
    const rand = randomSource(seed + 7);
    // 中央一抹细腻柔和白面粉晕
    const dust = c.createRadialGradient(360, 120, 18, 360, 120, 210);
    dust.addColorStop(0, '#FFFDF7D8');
    dust.addColorStop(0.6, '#FFF7E488');
    dust.addColorStop(1, '#FFF7E400');
    c.fillStyle = dust;
    c.fillRect(0, 0, 720, 240);
    for (let i = 0; i < 65; i++) {
      c.fillStyle = '#FFFDF5AA';
      c.beginPath();
      c.arc(160 + rand() * 400, 34 + rand() * 172, 2 + rand() * 5.5, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.04);
  });
}

/** P4 复古铸铁玻璃拱形烤箱向下翻门 */
function brickOvenDoor(): Print {
  return paint(320, 260, (c) => {
    c.beginPath();
    c.moveTo(18, 248);
    c.lineTo(18, 126);
    c.arc(160, 126, 142, Math.PI, 0);
    c.lineTo(302, 248);
    c.closePath();
    const metal = c.createLinearGradient(0, 0, 0, 250);
    metal.addColorStop(0, '#6B4D3C');
    metal.addColorStop(1, '#442D22');
    c.fillStyle = metal;
    c.fill();
    c.strokeStyle = '#332018';
    c.lineWidth = 10;
    c.stroke();

    // 透出暖橙烘焙火光的拱形观察窗
    c.beginPath();
    c.moveTo(64, 210);
    c.lineTo(64, 134);
    c.arc(160, 134, 96, Math.PI, 0);
    c.lineTo(256, 210);
    c.closePath();
    const glass = c.createRadialGradient(160, 152, 16, 160, 152, 108);
    glass.addColorStop(0, '#FFF2B8');
    glass.addColorStop(0.55, '#F5A644');
    glass.addColorStop(1, '#B34D24');
    c.fillStyle = glass;
    c.fill();
    c.strokeStyle = '#B8844A';
    c.lineWidth = 7;
    c.stroke();

    // 玻璃反光条与上方黄铜粗拉手
    c.strokeStyle = '#FFF9DFAA';
    c.lineWidth = 8;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(96, 108);
    c.quadraticCurveTo(132, 74, 174, 78);
    c.stroke();

    c.fillStyle = PALETTE.apronYellow;
    c.beginPath();
    c.roundRect(102, 42, 116, 20, 10);
    c.fill();
    c.strokeStyle = '#8C5820';
    c.lineWidth = 4;
    c.stroke();
    grain(c, 0.045);
  });
}

/** P4 烤炉内炽热暖橙火光内膛背板 */
function ovenHearthGlowCard(): Print {
  return paint(300, 250, (c) => {
    c.beginPath();
    c.moveTo(16, 240);
    c.lineTo(16, 126);
    c.arc(150, 126, 134, Math.PI, 0);
    c.lineTo(284, 240);
    c.closePath();
    const g = c.createRadialGradient(150, 155, 22, 150, 155, 148);
    g.addColorStop(0, '#FFF8CC');
    g.addColorStop(0.52, '#F7AF4A');
    g.addColorStop(1, '#A44222');
    c.fillStyle = g;
    c.fill();
    grain(c, 0.04);
  });
}

/** P4 / P5 奶油白卷曲热气香气丝 / 飘飞白气尾带 */
function aromaWispCard(warmTint = '#FFF8E8'): Print {
  return paint(110, 260, (c) => {
    c.lineCap = 'round';
    const g = c.createLinearGradient(55, 248, 55, 14);
    g.addColorStop(0, warmTint);
    g.addColorStop(0.65, '#FFFDF7DD');
    g.addColorStop(1, '#FFFDF755');
    c.strokeStyle = g;
    c.lineWidth = 22;
    c.beginPath();
    c.moveTo(56, 242);
    c.bezierCurveTo(16, 186, 94, 138, 48, 86);
    c.bezierCurveTo(22, 54, 72, 28, 60, 16);
    c.stroke();
    c.strokeStyle = '#FFFFFFCC';
    c.lineWidth = 8;
    c.stroke();
  });
}

/** P5 右上侧敞开托斯卡纳大拱窗（透出辽阔晴空供云朵面包飞出） */
function openArchedSkyWindow(): Print {
  return paint(540, 480, (c) => {
    // 外缘奶油石拱墙框
    const frame = c.createLinearGradient(0, 0, 0, 480);
    frame.addColorStop(0, '#F5E5C8');
    frame.addColorStop(1, '#D7B286');
    c.fillStyle = frame;
    c.beginPath();
    c.moveTo(22, 466);
    c.lineTo(22, 232);
    c.arc(270, 232, 248, Math.PI, 0);
    c.lineTo(518, 466);
    c.closePath();
    c.fill();
    c.strokeStyle = '#B5895C';
    c.lineWidth = 8;
    c.stroke();

    // 敞开的托斯卡纳蓝天窗景
    c.save();
    c.beginPath();
    c.moveTo(64, 434);
    c.lineTo(64, 232);
    c.arc(270, 232, 206, Math.PI, 0);
    c.lineTo(476, 434);
    c.closePath();
    const sky = c.createLinearGradient(0, 26, 0, 434);
    sky.addColorStop(0, '#449CEE');
    sky.addColorStop(0.68, '#8CCBF9');
    sky.addColorStop(1, '#FFF4D8');
    c.fillStyle = sky;
    c.fill();
    c.clip();
    coloredPencilHatch(c, 50, 20, 440, 380, ['#ffffff', '#c9e9ff'], 120, 515, -0.25);
    c.fillStyle = '#FFFDF5CC';
    c.beginPath();
    c.ellipse(170, 152, 74, 34, 0, 0, Math.PI * 2);
    c.ellipse(362, 212, 82, 36, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // 内层复古蓝木窗边与宽窗台
    c.strokeStyle = PALETTE.shutterBlue;
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(64, 434);
    c.lineTo(64, 232);
    c.arc(270, 232, 206, Math.PI, 0);
    c.lineTo(476, 434);
    c.closePath();
    c.stroke();

    c.fillStyle = PALETTE.woodCounter;
    c.beginPath();
    c.roundRect(14, 424, 512, 42, 12);
    c.fill();
    c.strokeStyle = PALETTE.walnutShadow;
    c.lineWidth = 6;
    c.stroke();
    grain(c, 0.04);
  });
}

/** P6 窗外晴空 6 分格云朵回旋纸艺大轮盘 */
function skyBreakfastWheelCard(): Print {
  return paint(480, 480, (c) => {
    c.translate(240, 240);
    // 外缘云朵花瓣切口轮廓
    c.fillStyle = '#FFF7E2';
    c.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.arc(Math.cos(a) * 184, Math.sin(a) * 184, 52, 0, Math.PI * 2);
    }
    c.fill();
    // 6 分格托斯卡纳蓝金交替扇面
    const segColors = ['#7BC2F7', '#FCE5A4', '#9BD3FA', '#F9CF82', '#6EB9F4', '#FDE9B6'];
    for (let k = 0; k < 6; k++) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 204, (k * Math.PI) / 3, ((k + 1) * Math.PI) / 3);
      c.closePath();
      c.fillStyle = segColors[k]!;
      c.fill();
      c.strokeStyle = '#FFF8E4';
      c.lineWidth = 5;
      c.stroke();
    }
    // 虚线缝线与暖阳花心黄铜铆钉
    c.strokeStyle = '#FFFDF0';
    c.lineWidth = 4;
    c.setLineDash([12, 10]);
    c.beginPath();
    c.arc(0, 0, 186, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    for (const [r, col] of [
      [56, '#D98E45'],
      [44, '#FFF2C2'],
      [30, PALETTE.apronYellow],
      [12, '#FFFBE0'],
    ] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
    }
    c.resetTransform();
    grain(c, 0.04);
  });
}

/** 7 页差异化原画肌理书页底图绘制 */
function paintBakeryGround(c: PaperContext, index: number) {
  if (index === -1) {
    // 封面：山顶阳光草坡 + 奶油石阶小径
    watercolorWash(c, 0, 0, 1536, 1024, ['#899B7F', '#A8B78E', '#E3D5A8'], 111);
    impastoStrokes(c, 0, 0, 1536, 1024, ['#798179', '#99AA84', '#d8cf9c', '#6e7b6a'], 380, 113, 0.12);
    c.fillStyle = '#E4C59B';
    c.beginPath();
    c.moveTo(420, 1024);
    c.quadraticCurveTo(640, 620, 768, 360);
    c.quadraticCurveTo(896, 620, 1116, 1024);
    c.closePath();
    c.fill();
    coloredPencilHatch(c, 420, 360, 700, 664, ['#c4986a', '#fff1d4'], 180, 117, -0.2);
    return;
  }
  if (index === 0) {
    // P1：暖阳烘焙房奶油木地板与斜射晨光带
    watercolorWash(c, 0, 0, 1536, 1024, ['#CF9C6C', '#E3BA8D', '#F2D6B0'], 201);
    for (let y = 0; y < 1024; y += 112) {
      c.strokeStyle = '#9D694138';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(1536, y);
      c.stroke();
    }
    const sunBeam = c.createLinearGradient(560, 120, 1120, 960);
    sunBeam.addColorStop(0, '#FFF8D478');
    sunBeam.addColorStop(1, '#FFF8D400');
    c.fillStyle = sunBeam;
    c.beginPath();
    c.moveTo(580, 140);
    c.lineTo(1140, 140);
    c.lineTo(1380, 980);
    c.lineTo(360, 980);
    c.closePath();
    c.fill();
    coloredPencilHatch(c, 0, 0, 1536, 1024, ['#b98150', '#fff4d8'], 280, 203, 0.04);
    return;
  }
  if (index === 1) {
    // P2：温暖橡木烘焙工作台面 + 轻撒面粉柔白粉尘
    wood(c, '#D59C70', 1536, 1024, 223);
    const flour = c.createRadialGradient(780, 560, 60, 780, 560, 440);
    flour.addColorStop(0, '#FFFDF7BB');
    flour.addColorStop(0.55, '#FFF5E055');
    flour.addColorStop(1, '#FFF5E000');
    c.fillStyle = flour;
    c.fillRect(0, 0, 1536, 1024);
    return;
  }
  if (index === 2) {
    // P3：奶油地砖 + 灰蓝花纹圆垫布（呼应蓝瓷大碗）
    watercolorWash(c, 0, 0, 1536, 1024, ['#D9B184', '#E8CAA1', '#F4E0BE'], 301);
    impastoStrokes(c, 0, 0, 1536, 1024, ['#cfa272', '#f7e6c4', '#c1905f'], 260, 303, 0.06);
    c.save();
    c.fillStyle = '#6992A355';
    c.beginPath();
    c.ellipse(840, 610, 380, 210, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#FFF8E8AA';
    c.lineWidth = 8;
    c.setLineDash([16, 12]);
    c.stroke();
    c.restore();
    return;
  }
  if (index === 3) {
    // P4：复古红陶烤炉前地砖 + 温暖烤箱橙光漫反射
    watercolorWash(c, 0, 0, 1536, 1024, ['#BF7A57', '#D69971', '#EBC198'], 401);
    impastoStrokes(c, 0, 0, 1536, 1024, ['#ab6444', '#e8b382', '#f7d5a8', '#98553a'], 320, 403, 0.03);
    const hearth = c.createRadialGradient(880, 480, 40, 880, 540, 560);
    hearth.addColorStop(0, '#FFE49988');
    hearth.addColorStop(0.6, '#F4A65336');
    hearth.addColorStop(1, '#F4A65300');
    c.fillStyle = hearth;
    c.fillRect(0, 0, 1536, 1024);
    return;
  }
  if (index === 4) {
    // P5：阳光烘焙房奶油木地板 + 大拱窗明亮天光倒影
    watercolorWash(c, 0, 0, 1536, 1024, ['#D7AD7F', '#EAD0A8', '#F6E6C9'], 501);
    coloredPencilHatch(c, 0, 0, 1536, 1024, ['#be8d5e', '#fff6dc'], 300, 505, -0.08);
    const skyCast = c.createRadialGradient(1080, 380, 30, 1020, 460, 520);
    skyCast.addColorStop(0, '#A5D8FF75');
    skyCast.addColorStop(0.55, '#FFF4CF44');
    skyCast.addColorStop(1, '#FFF4CF00');
    c.fillStyle = skyCast;
    c.fillRect(0, 0, 1536, 1024);
    return;
  }
  // P6：托斯卡纳山顶云海晴空草坡与石窗台
  watercolorWash(c, 0, 0, 1536, 1024, ['#7FB7EA', '#B4DDF8', '#D8E8C8'], 601);
  impastoStrokes(c, 0, 480, 1536, 544, ['#879e7f', '#a6b891', '#dbe5b8', '#fff5d8'], 320, 607, 0.09);
  c.fillStyle = '#E6C69C';
  c.fillRect(0, 560, 540, 464);
  coloredPencilHatch(c, 0, 560, 540, 464, ['#b9895b', '#fff1d3'], 150, 611, 0.02);
}

/** 封面（index = -1）：托斯卡纳山顶烘焙屋晨景舞台（零文字） */
function buildCover(set: Diorama) {
  set.card(tuscanSkyBackdrop(101, 860, 130, true), {
    x: 0,
    z: -1.82,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });

  const cloudLeft = set.card(fluffyCloudCard(), {
    x: -1.68,
    z: -1.55,
    y: 1.48,
    w: 1.12,
    h: 0.56,
    shadow: false,
  });
  const cloudRight = set.card(fluffyCloudCard('#FFF9EC'), {
    x: 1.72,
    z: -1.5,
    y: 1.56,
    w: 0.98,
    h: 0.49,
    shadow: false,
  });

  // 山顶烘焙屋立体石墙立面（暖光挂于无缩放铰链节点并收束于窗内）
  const houseHub = set.hinge(0.04, -0.92, 0.05);
  set.card(hilltopBakeryFacade(), {
    parent: houseHub,
    x: 0,
    z: 0,
    w: 3.16,
    h: 2.42,
    lean: -0.09,
  });
  const warmAura = set.tintedGlow(houseHub, 0, 1.02, 0.14, 1.72, [
    [0, '#FFF8CCE0'],
    [0.45, '#FBC74E66'],
    [1, '#FBC74E00'],
  ]);

  // 左右窗台鲜花簇
  const flowersLeft = set.card('bakery-flowers', {
    x: -1.88,
    z: 0.78,
    w: 1.16,
    h: 0.73,
    yaw: 0.14,
    contact: 1.05,
  });
  const flowersRight = set.card('bakery-flowers', {
    x: 1.88,
    z: 0.82,
    w: -1.16,
    h: 0.73,
    yaw: -0.14,
    contact: 1.05,
  });

  // 中央招手粉兔烘焙师 + 金黄云朵面包烤盘 + 空中盘旋小蓝鸟
  const bunny = set.card('bunny-wave', {
    x: -0.78,
    z: 0.36,
    w: 1.24,
    h: 1.75,
    contact: 1.15,
  });
  const tray = set.card('bun-tray', {
    x: 0.78,
    z: 0.54,
    w: 1.42,
    h: 0.74,
    contact: 1.26,
    yaw: -0.08,
  });
  const floatingBun = set.card('cloud-bun', {
    x: 0.82,
    z: 0.46,
    y: 0.98,
    w: 0.78,
    h: 0.49,
    shadow: false,
  });
  const bird = set.card('bluebird', {
    x: 1.56,
    z: -0.12,
    y: 1.46,
    w: 0.84,
    h: 0.69,
    shadow: false,
  });

  set.bind(bunny, 'cover-bunny', 'Bunny Baker', [0, 0.56, 0]);
  set.bind(tray, 'cover-buns', 'Cloud bread tray', [0, 0.48, 0]);
  set.bind(bird, 'cover-bird', 'Little bluebird', [0, 0.42, 0]);

  registerIdleMotion(set, bunny, 'cover-bunny', { hopScale: 0.34 });
  set.update(({ time, wave }) => {
    const bunHop = wave('cover-buns');
    const birdHop = wave('cover-bird');
    cloudLeft.position.x = 0.18 * Math.sin(time * 0.42);
    cloudRight.position.x = 0.16 * Math.cos(time * 0.36);
    warmAura.material.opacity = 0.48 + 0.14 * Math.sin(time * 1.9) + bunHop * 0.3;
    tray.position.y = bunHop * 0.22;
    tray.rotation.z = -0.02 + Math.sin(time * 1.7) * 0.02 + bunHop * 0.14;
    floatingBun.position.set(0.06 * Math.sin(time * 1.8), 0.11 * Math.sin(time * 2.3) + bunHop * 0.32, 0);
    floatingBun.rotation.z = 0.07 * Math.cos(time * 1.7) - bunHop * 0.2;
    bird.position.set(
      0.16 * Math.cos(time * 1.5) - birdHop * 0.25,
      0.12 * Math.sin(time * 2.5) + birdHop * 0.34,
      0.06 * Math.sin(time * 1.4),
    );
    bird.rotation.z = 0.09 * Math.sin(time * 3.1) + birdHop * 0.35;
    flowersLeft.rotation.z = Math.sin(time * 1.6) * 0.024;
    flowersRight.rotation.z = Math.cos(time * 1.5) * 0.024;
  });
}

/** P1（bakery-shutters）：双扇对开灰蓝心形镂空百叶窗外展迎阳光白云 + 踮脚欢呼粉兔 */
function buildP1Shutters(set: Diorama) {
  const flap = set.mech('flap');
  const bunnySpec = set.spread!.characters[0]!;
  const flowerHs = set.spread!.hotspots[1]!;

  set.card(bakeryInteriorBackdrop(121, false), {
    x: 0,
    z: -1.82,
    w: 5.8,
    h: 2.32,
    rim: 1,
    shadow: false,
  });

  // 烘焙屋拱形晴窗整组（微收尺寸避开背板右上波浪凹口）
  const windowFrame = set.hinge(0.3, -0.78, 0.05, 0.08);
  windowFrame.rotation.order = 'YXZ';
  windowFrame.rotation.y = -0.05;

  const wall = set.card(bakeryArchedWindowWall(), {
    parent: windowFrame,
    x: 0,
    z: 0,
    w: 2.74,
    h: 2.08,
    lean: 0,
  });

  // 窗内 3 朵随窗打开飘出的柔白云朵
  const windowClouds = [
    { x: -0.3, y: 1.0, z: 0.05, w: 0.68, h: 0.34, dx: -0.24, dy: 0.28 },
    { x: 0.28, y: 1.14, z: 0.06, w: 0.6, h: 0.3, dx: 0.24, dy: 0.32 },
    { x: 0.02, y: 0.72, z: 0.07, w: 0.78, h: 0.39, dx: 0.05, dy: 0.36 },
  ].map((cfg) => ({
    cfg,
    mesh: set.card(fluffyCloudCard(), {
      parent: windowFrame,
      x: cfg.x,
      y: cfg.y,
      z: cfg.z,
      w: cfg.w,
      h: cfg.h,
      lean: 0,
      shadow: false,
    }),
  }));

  const sunGlow = set.tintedGlow(windowFrame, 0, 1.12, 0.16, 2.12, [
    [0, '#FFFCE0F5'],
    [0.32, '#FFE084A6'],
    [0.68, '#54A8F442'],
    [1, '#54A8F400'],
  ]);

  // 双扇对开灰蓝心形镂空百叶窗
  const leftShutter = door(set, windowFrame, heartBakeryShutter(false), {
    x: -0.41,
    y: 0.33,
    z: 0.12,
    w: 0.82,
    h: 1.32,
    side: -1,
  });
  const rightShutter = door(set, windowFrame, heartBakeryShutter(true), {
    x: 0.41,
    y: 0.33,
    z: 0.12,
    w: 0.82,
    h: 1.32,
    side: 1,
  });

  set.bind(windowFrame, flap.id, 'Open the bakery shutters', [0, 0.98, 0.18]);

  // 晨光星尘（5 枚）
  const sunMotes = Array.from({ length: 5 }, (_, i) =>
    set.card(sparkle(i % 2 === 0 ? PALETTE.apronYellow : '#FFF8CE'), {
      x: -0.35 + i * 0.34,
      z: -0.25 + i * 0.18,
      y: 1.18 - i * 0.09,
      w: 0.12,
      h: 0.12,
      rim: 0,
      shadow: false,
    }),
  );

  // 左侧欢呼粉兔烘焙师 + 右下窗台彩花簇
  const bunny = set.card('bunny-wave', {
    x: -1.42,
    z: 0.42,
    w: 1.26,
    h: 1.78,
    yaw: 0.12,
    contact: 1.18,
  });
  set.bind(bunny, bunnySpec.id, bunnySpec.name, [0, 0.58, 0]);

  const flowers = set.card('bakery-flowers', {
    x: 1.76,
    z: 0.82,
    w: 1.18,
    h: 0.75,
    yaw: -0.14,
    contact: 1.06,
  });
  set.bind(flowers, flowerHs.id, flowerHs.label, [0, 0.46, 0]);

  bindMechanismSfx(set, flap.id, 'p1-shutters');
  registerIdleMotion(set, bunny, bunnySpec.id, { yaw: 0.12, hopScale: 0.32 }, ({ time, value }, out) => {
    const p = clamp01(value(flap.id));
    const cheer = smoothstep(0.2, 1, p);
    // 百叶窗推开时小兔欢喜踮脚摇晃高白厨师帽
    out.y += cheer * 0.16 + Math.abs(Math.sin(time * 4.2)) * cheer * 0.08 + arc(p) * 0.24;
    out.rz += Math.sin(time * 3.8) * cheer * 0.08;
    out.ry += cheer * 0.14;
  });

  set.update(({ time, value, wave }) => {
    const p = clamp01(value(flap.id));
    const openSun = smoothstep(0.16, 1, p);
    leftShutter.hinge.rotation.y = -p * 2.26;
    rightShutter.hinge.rotation.y = p * 2.26;

    // 窗墙随晨光涌入提亮
    wall.material.color.setRGB(0.84 + openSun * 0.16, 0.85 + openSun * 0.15, 0.88 + openSun * 0.12);
    sunGlow.material.opacity = clamp01(openSun * (0.72 + 0.16 * Math.sin(time * 2.4)));

    // 白云随开窗涌出窗框轻盈漂浮
    windowClouds.forEach(({ cfg, mesh }, i) => {
      mesh.visible = p > 0.14;
      const drift = smoothstep(0.14, 1, p);
      mesh.position.set(
        cfg.x + cfg.dx * drift + Math.sin(time * 1.4 + i * 1.7) * 0.08 * drift,
        cfg.y + cfg.dy * drift + Math.cos(time * 1.8 + i) * 0.05 * drift,
        cfg.z + drift * 0.26,
      );
      const s = 0.65 + 0.42 * drift;
      mesh.scale.set(cfg.w * s, cfg.h * s, 0.024);
    });

    sunMotes.forEach((mote, i) => {
      const s = openSun * (0.78 + 0.35 * Math.sin(time * 3.2 + i * 1.4)) * 0.13;
      mote.visible = s > 0.015;
      mote.position.set(0.1 * Math.cos(time * 1.7 + i), 0.12 * Math.sin(time * 2.1 + i) + openSun * 0.22, 0);
      mote.rotation.z = 0.38 * Math.sin(time * 2.0 + i);
      mote.scale.set(s, s * 1.15, 0.01);
    });

    const flBounce = wave(flowerHs.id);
    flowers.position.y = flBounce * 0.22;
    flowers.rotation.z = Math.sin(time * 1.9) * 0.03 + flBounce * 0.18 + openSun * 0.04;
  });
}

/** P2（knead-cloud）：横向揉面滑轨 + 软弹压扁回弹云团与扬起面粉星尘 */
function buildP2Knead(set: Diorama) {
  const tab = set.mech('pull-tab');
  const bunnySpec = set.spread!.characters[0]!;
  const bowlHs = set.spread!.hotspots[1]!;

  set.card(bakeryInteriorBackdrop(221, false), {
    x: 0,
    z: -1.82,
    w: 5.8,
    h: 2.32,
    rim: 1,
    shadow: false,
  });
  // 背景小窗透出晴空白云
  set.card(fluffyCloudCard(), { x: -1.35, z: -1.42, y: 1.48, w: 0.92, h: 0.46, shadow: false });
  set.card(fluffyCloudCard('#FFF8E8'), { x: 1.52, z: -1.38, y: 1.52, w: 0.86, h: 0.43, shadow: false });

  // 中央偏右低矮温暖橡木案板立体台（压低 33% 避让左侧粉兔双爪与上半身）
  const counter = set.hinge(0.32, 0.02, 0.06);
  set.card(bakeryCounterFront(760, 260, 411), {
    parent: counter,
    x: 0,
    y: 0,
    z: 0.24,
    w: 3.16,
    h: 0.56,
    lean: 0,
    rim: 1,
  });
  set.card(flouredTableTop(429), {
    parent: counter,
    x: 0,
    y: 0.55,
    z: 0.24,
    w: 3.18,
    h: 0.86,
    lean: -Math.PI / 2,
    rim: 1,
  });
  const doughGlow = set.tintedGlow(counter, -0.08, 0.94, 0.16, 1.56, [
    [0, '#FFFDF5DD'],
    [0.5, '#FBC74E55'],
    [1, '#FBC74E00'],
  ]);

  // 案板中央软绵绵白云团（稳坐于低案板桌面之上）
  const dough = set.card('cloud-dough', {
    x: 0.24,
    z: 0.1,
    y: 0.52,
    w: 1.38,
    h: 1.15,
    contact: 0,
  });

  // 揉面扬起的 6 枚细白面粉星尘
  const flourPuffs = Array.from({ length: 6 }, (_, i) =>
    set.card(sparkle(i % 2 === 0 ? '#FFFDF5' : '#FFE8A6'), {
      x: 0.24 + (i - 2.5) * 0.28,
      z: 0.18 + (i % 2) * 0.14,
      y: 0.92,
      w: 0.11,
      h: 0.11,
      rim: 0,
      shadow: false,
    }),
  );

  // 左侧前站位的双爪揉面粉兔（完整展露鹅黄围裙与前伸揉面双爪）
  const bunny = set.card('bunny-knead', {
    x: -1.32,
    z: 0.42,
    w: 1.44,
    h: 1.86,
    yaw: 0.14,
    contact: 1.26,
  });
  set.bind(bunny, bunnySpec.id, bunnySpec.name, [0, 0.56, 0]);

  // 右侧蓝瓷大碗（坐于低案板右端，独立点读热区）
  const bowl = set.card('blue-bowl', {
    x: 1.64,
    z: 0.12,
    y: 0.52,
    w: 1.06,
    h: 0.67,
    yaw: -0.1,
  });
  set.bind(bowl, bowlHs.id, bowlHs.label, [0, 0.45, 0]);

  // 前景横向揉面木质滑轨（pull-tab）
  pull(set, tab.id, -0.62, 1.24, false, 'Slide to knead the soft cloud');

  bindMechanismSfx(set, tab.id, 'p2-knead');
  registerIdleMotion(set, bunny, bunnySpec.id, { yaw: 0.14, hopScale: 0.28 }, ({ value }, out) => {
    const p = clamp01(value(tab.id));
    // 拉动滑条时小兔欢快向云团靠拢并两拍节奏按揉，双爪清晰可见
    const kneadBeat = Math.sin(p * Math.PI * 3);
    out.x += p * 0.42;
    out.y += Math.abs(kneadBeat) * 0.12;
    out.rz += -0.14 * p + kneadBeat * 0.13;
    out.rx += -0.07 * Math.abs(kneadBeat);
  });

  set.update(({ time, value, wave }) => {
    const p = clamp01(value(tab.id));
    const squish = Math.sin(p * Math.PI * 3);
    const puff = smoothstep(0.15, 1, p);

    // 软弹压扁回弹：横向撑宽与纵向回弹交错，终态更蓬松饱满
    const sx = 1.38 * (1 + 0.22 * puff + 0.16 * squish);
    const sy = 1.15 * (1 + 0.26 * puff - 0.18 * squish);
    dough.scale.set(sx, sy, 0.032);
    dough.position.set(0.12 * p + 0.08 * squish, 0.06 * puff + 0.05 * Math.abs(squish), 0.05 * p);
    dough.rotation.z = -0.09 * squish + 0.03 * Math.sin(time * 2.2) * puff;
    doughGlow.material.opacity = clamp01(puff * (0.62 + 0.18 * Math.sin(time * 2.8)));

    // 6 枚细白面粉星尘呈抛物线轻扬
    flourPuffs.forEach((mote, i) => {
      const spread = smoothstep(0.08, 0.95, p);
      const waveY = arc(clamp01(p * 1.15 - i * 0.06));
      const size = (0.04 + 0.13 * spread) * (0.78 + 0.25 * Math.sin(time * 3.6 + i * 1.3));
      mote.visible = spread > 0.02;
      mote.position.set(
        (i - 2.5) * 0.18 * spread + 0.06 * Math.sin(time * 2.3 + i),
        0.34 * spread + 0.42 * waveY + 0.08 * Math.sin(time * 2.8 + i),
        0.14 * spread,
      );
      mote.rotation.z = time * 0.9 * (i % 2 === 0 ? 1 : -1) + i;
      mote.scale.set(size, size, 0.01);
    });

    const bowlJump = wave(bowlHs.id);
    bowl.position.y = bowlJump * 0.24;
    bowl.rotation.z = bowlJump * 0.16 + Math.sin(time * 1.7) * 0.018;
  });
}

/** P3（growing-dough）：v-fold 3 层套叠云团发酵柱从纯净空 blue-bowl 越发越高超过兔耳与厨师帽 */
function buildP3GrowingDough(set: Diorama) {
  const grow = set.mech('v-fold');
  const bunnySpec = set.spread!.characters[0]!;
  const doughHs = set.spread!.hotspots[1]!;

  set.card(bakeryInteriorBackdrop(321, false), {
    x: 0,
    z: -1.82,
    w: 5.8,
    h: 2.32,
    rim: 1,
    shadow: false,
  });

  // 背景木架与烤好的点心气氛
  set.card(bakeryCounterFront(720, 210, 337), {
    x: 0.42,
    z: -0.05,
    w: 3.1,
    h: 0.62,
    contact: 2.6,
  });

  // 3 层套叠 V-fold 云团发酵柱（底座深度嵌入蓝瓷碗口内，杜绝悬空断层）
  const towerHub = set.hinge(0.42, 0.28, 0.08, 0.36);
  const tier1 = set.card('cloud-dough', {
    parent: towerHub,
    x: -0.24,
    y: 0.14,
    z: -0.06,
    w: 1.15,
    h: 0.96,
    lean: 0,
  });
  const tier2 = set.card('cloud-dough', {
    parent: towerHub,
    x: 0.26,
    y: 0.16,
    z: -0.04,
    w: 1.12,
    h: 0.94,
    lean: 0,
  });
  const tierTop = set.card('dough-tower', {
    parent: towerHub,
    x: 0,
    y: 0.22,
    z: 0.02,
    w: 1.62,
    h: 1.84,
    lean: 0,
  });
  const riseGlow = set.tintedGlow(towerHub, 0, 1.22, -0.12, 1.95, [
    [0, '#FFFCE6EE'],
    [0.45, '#FBC74E66'],
    [1, '#FBC74E00'],
  ]);

  // 纯净空蓝瓷白叶花纹大碗前置遮罩，绑定主机关
  const bowl = set.card('blue-bowl', {
    x: 0.42,
    z: 0.44,
    y: 0.34,
    w: 1.72,
    h: 1.08,
    contact: 1.48,
  });
  set.bind(bowl, grow.id, 'Tap the bowl! Watch it grow!', [0, 0.42, 0.06]);

  // 6 枚蓬松发酵泡泡星芒
  const poofStars = Array.from({ length: 6 }, (_, i) =>
    set.card(sparkle(i % 2 === 0 ? '#FFFDF2' : PALETTE.apronYellow), {
      x: 0.42 + Math.cos((i / 6) * Math.PI * 2) * 0.95,
      z: 0.36,
      y: 1.45 + Math.sin((i / 6) * Math.PI * 2) * 0.52,
      w: 0.12,
      h: 0.12,
      rim: 0,
      shadow: false,
    }),
  );

  // 左侧惊叹仰望的珊瑚粉兔
  const bunny = set.card('bunny-amazed', {
    x: -1.36,
    z: 0.36,
    w: 1.16,
    h: 1.78,
    yaw: 0.14,
    contact: 1.12,
  });
  set.bind(bunny, bunnySpec.id, bunnySpec.name, [0, 0.56, 0]);

  // 右前景小云团点读道具
  const sideDough = set.card('cloud-dough', {
    x: 1.82,
    z: 0.72,
    w: 0.86,
    h: 0.72,
    contact: 0.76,
    yaw: -0.12,
  });
  set.bind(sideDough, doughHs.id, doughHs.label, [0, 0.46, 0]);

  bindMechanismSfx(set, grow.id, 'p3-grow');
  registerIdleMotion(set, bunny, bunnySpec.id, { yaw: 0.14, hopScale: 0.3 }, ({ time, value }, out) => {
    const p = clamp01(value(grow.id));
    const wow = smoothstep(0.25, 1, p);
    // 面团高过兔耳与厨师帽时，小兔惊喜后仰轻晃长耳
    out.x += -wow * 0.18;
    out.rx += -0.14 * wow;
    out.rz += 0.13 * wow + Math.sin(time * 3.4) * 0.04 * wow;
  });

  set.update(({ time, value, wave }) => {
    const p = clamp01(value(grow.id));
    const s1 = smoothstep(0, 0.56, p);
    const s2 = smoothstep(0.18, 0.84, p);
    const s3 = smoothstep(0.32, 1, p);
    const breath = 1 + 0.03 * Math.sin(time * 2.8) * s3;

    // 底层与中层云团紧抱蓝瓷碗口向两侧蓬开
    tier1.scale.set(1.15 * (0.48 + 0.62 * s1), 0.96 * (0.28 + 0.82 * s1) * breath, 0.028);
    tier1.position.set(-0.24 - 0.22 * s1, 0.14 + 0.18 * s1, -0.06);
    tier1.rotation.z = 0.08 * s1 + 0.03 * Math.sin(time * 2.2) * s1;

    tier2.scale.set(1.12 * (0.46 + 0.64 * s2), 0.94 * (0.26 + 0.92 * s2) * breath, 0.028);
    tier2.position.set(0.26 + 0.2 * s2, 0.16 + 0.28 * s2, -0.04);
    tier2.rotation.z = -0.08 * s2 - 0.03 * Math.cos(time * 2.1) * s2;

    // 顶层高耸 dough-tower 底座牢牢嵌于碗口内，顶部巍峨冲过兔耳与厨师帽
    tierTop.scale.set(1.56 * (0.46 + 0.64 * s3), 1.84 * (0.28 + 0.86 * s3) * breath, 0.032);
    tierTop.position.set(0.03 * Math.sin(time * 2.0) * s3, 0.22 + 0.2 * s3, 0.02);
    tierTop.rotation.z = 0.04 * Math.sin(time * 2.4) * s3;

    // 蓝瓷碗随发面弹性轻颤
    bowl.rotation.z = Math.sin(p * Math.PI * 2) * 0.06;
    bowl.position.y = arc(p) * 0.08;
    riseGlow.material.opacity = clamp01(s3 * (0.64 + 0.16 * Math.sin(time * 2.5)));

    poofStars.forEach((star, i) => {
      const a = (i / 6) * Math.PI * 2 + time * 0.55;
      const size = s3 * (0.78 + 0.28 * Math.sin(time * 3.5 + i)) * 0.14;
      star.visible = size > 0.015;
      star.position.set(Math.cos(a) * 0.18 * s3, Math.sin(a) * 0.14 * s3 + 0.2 * s3, 0.08 * s3);
      star.rotation.z = Math.sin(time * 2.2 + i) * 0.4;
      star.scale.set(size, size, 0.01);
    });

    const sideHop = wave(doughHs.id);
    sideDough.position.y = sideHop * 0.26;
    sideDough.scale.set(0.86 * (1 + sideHop * 0.14), 0.72 * (1 + sideHop * 0.2), 0.025);
  });
}

/** P4（oven-ding）：复古砖炉向下翻门联动滑出暖光金黄云包烤盘与卷曲香气 */
function buildP4OvenDing(set: Diorama) {
  const oven = set.mech('flap');
  const bunnySpec = set.spread!.characters[0]!;
  const bunHs = set.spread!.hotspots[1]!;

  set.card(bakeryInteriorBackdrop(421, true), {
    x: 0,
    z: -1.82,
    w: 5.8,
    h: 2.32,
    rim: 1,
    shadow: false,
  });

  // 复古砖砌烘焙烤炉主体
  const brickOven = set.card('oven-brick', {
    x: 0.48,
    z: -0.62,
    w: 2.22,
    h: 2.46,
    contact: 2.05,
  });

  // 烤炉前门 + 暖光炉膛 + 联动滑出烤盘组装在同一铰链组
  const hearth = set.hinge(0.48, -0.34, 0.06, 0.54);
  const innerGlowCard = set.card(ovenHearthGlowCard(), {
    parent: hearth,
    x: 0,
    y: 0.02,
    z: -0.08,
    w: 1.24,
    h: 1.02,
    lean: 0,
    shadow: false,
  });
  const fireGlow = set.tintedGlow(hearth, 0, 0.58, 0.12, 2.55, [
    [0, '#FFF9CFF2'],
    [0.4, '#F4A6469A'],
    [1, '#D8632700'],
  ]);

  // 联动滑出的暖光金黄云包烤盘
  const slidingTray = set.card('bun-tray', {
    parent: hearth,
    x: 0,
    y: 0.1,
    z: 0.02,
    w: 1.48,
    h: 0.76,
    lean: -0.14,
  });

  // 3 缕卷曲烘焙香气丝
  const wisps = [-0.36, 0, 0.36].map((wx) =>
    set.card(aromaWispCard('#FFF7E0'), {
      parent: hearth,
      x: wx,
      y: 0.68,
      z: 0.25,
      w: 0.24,
      h: 0.62,
      lean: 0,
      rim: 0,
      shadow: false,
    }),
  );

  // 向下翻开的复古铸铁玻璃炉门（底边铰链绕 X 轴向前放平）
  const doorHinge = pivot(hearth, 0, 0, 0.14);
  set.card(brickOvenDoor(), {
    parent: doorHinge,
    x: 0,
    y: 0,
    z: 0,
    w: 1.32,
    h: 1.08,
    lean: 0,
    duplex: true,
    thickness: 0.036,
  });

  set.bind(hearth, oven.id, 'Open the oven! Ding!', [0, 0.52, 0.22]);

  // 5 枚烘焙暖金星芒
  const dingStars = Array.from({ length: 5 }, (_, i) =>
    set.card(sparkle(i % 2 === 0 ? PALETTE.apronYellow : '#FFF8CE'), {
      x: 0.48 + (i - 2) * 0.38,
      z: 0.32,
      y: 1.42 + (i % 2) * 0.24,
      w: 0.13,
      h: 0.13,
      rim: 0,
      shadow: false,
    }),
  );

  // 左侧戴厚蓝隔热手套的空手粉兔
  const bunny = set.card('bunny-mitts', {
    x: -1.38,
    z: 0.42,
    w: 1.36,
    h: 1.76,
    yaw: 0.15,
    contact: 1.24,
  });
  set.bind(bunny, bunnySpec.id, bunnySpec.name, [0, 0.56, 0]);

  // 右前景刚放凉的一只烤金黄云朵面包（独立点读热区）
  const goldenBun = set.card('cloud-bun', {
    x: 1.85,
    z: 0.68,
    w: 0.92,
    h: 0.58,
    contact: 0.82,
    yaw: -0.14,
  });
  set.bind(goldenBun, bunHs.id, bunHs.label, [0, 0.45, 0]);

  bindMechanismSfx(set, oven.id, 'p4-oven');
  registerIdleMotion(set, bunny, bunnySpec.id, { yaw: 0.15, hopScale: 0.3 }, ({ time, value }, out) => {
    const p = clamp01(value(oven.id));
    const ready = smoothstep(0.28, 1, p);
    // 炉门打开烤盘滑出时，戴蓝手套的小兔欢快俯身迎向烤盘摇摆
    out.x += ready * 0.32;
    out.y += arc(p) * 0.18 + Math.abs(Math.sin(time * 4.0)) * ready * 0.06;
    out.rz += -0.09 * ready + Math.sin(time * 3.2) * ready * 0.06;
  });

  set.update(({ time, value, wave }) => {
    const p = clamp01(value(oven.id));
    const slide = smoothstep(0.22, 1, p);

    // 炉门绕底边向前放平，烤盘顺势滑出炉口
    doorHinge.rotation.x = p * 1.46;
    slidingTray.position.set(0, 0.12 + slide * 0.14 + Math.sin(time * 2.6) * 0.025 * slide, -0.06 + slide * 0.84);
    slidingTray.scale.set(1.48 * (0.76 + 0.3 * slide), 0.76 * (0.76 + 0.3 * slide), 0.028);
    slidingTray.rotation.z = Math.sin(time * 2.4) * 0.035 * slide;

    // 炉膛暖橙火光由缝光增强为炽烈金光
    innerGlowCard.material.color.setRGB(0.95 + 0.05 * slide, 0.8 + 0.2 * slide, 0.65 + 0.35 * slide);
    fireGlow.material.opacity = clamp01(0.28 + slide * (0.62 + 0.15 * Math.sin(time * 3.1)));
    brickOven.rotation.z = Math.sin(p * Math.PI * 2) * 0.015;

    // 3 缕卷曲暖香从烤盘袅袅升起
    wisps.forEach((wisp, i) => {
      wisp.visible = slide > 0.06;
      const sway = Math.sin(time * 2.5 + i * 1.7);
      wisp.position.set(
        (i - 1) * 0.38 + sway * 0.08 * slide,
        0.52 + slide * 0.48 + Math.cos(time * 2.1 + i) * 0.08 * slide,
        0.58 * slide + 0.12,
      );
      wisp.rotation.z = sway * 0.16;
      wisp.scale.set(0.24 * slide, 0.62 * (0.4 + 0.75 * slide), 0.012);
    });

    dingStars.forEach((star, i) => {
      const s = slide * (0.76 + 0.3 * Math.sin(time * 3.9 + i * 1.2)) * 0.14;
      star.visible = s > 0.015;
      star.position.set(0.08 * Math.sin(time * 2.2 + i), 0.14 * Math.cos(time * 2.6 + i) + slide * 0.2, 0);
      star.rotation.z = Math.sin(time * 2.4 + i) * 0.45;
      star.scale.set(s, s, 0.01);
    });

    const bunHop = wave(bunHs.id);
    goldenBun.position.y = bunHop * 0.32;
    goldenBun.rotation.z = -bunHop * 0.22 + Math.sin(time * 1.8) * 0.025;
  });
}

/** P5（floating-buns）：parallel-box 斜向升空四连杆令 4 只拖尾白气云朵面包飘向晴空大拱窗外 */
function buildP5FloatingBuns(set: Diorama) {
  const lift = set.mech('parallel-box');
  const bunnySpec = set.spread!.characters[0]!;
  const bunHs = set.spread!.hotspots[1]!;

  set.card(bakeryInteriorBackdrop(521, false), {
    x: 0,
    z: -1.82,
    w: 5.8,
    h: 2.32,
    rim: 1,
    shadow: false,
  });

  // 右上侧敞开托斯卡纳大拱窗（光晕挂于无缩放铰链节点并严密收束在拱窗与背板轮廓内）
  const skyWinHub = set.hinge(1.08, -0.92, 0.05, 0.1);
  skyWinHub.rotation.order = 'YXZ';
  skyWinHub.rotation.y = -0.14;
  set.card(openArchedSkyWindow(), {
    parent: skyWinHub,
    x: 0,
    y: 0,
    z: 0,
    w: 2.26,
    h: 1.98,
    lean: 0,
  });
  const skyAura = set.tintedGlow(skyWinHub, 0, 0.96, 0.06, 1.38, [
    [0, '#FFFCE4D8'],
    [0.45, '#86CAFA66'],
    [1, '#54A8F400'],
  ]);

  // 中央偏左温暖烤盘与四连杆起飞台
  const trayBase = set.hinge(-0.28, 0.44, 0.08);
  set.card(bakeryCounterFront(540, 175, 533), {
    parent: trayBase,
    x: 0,
    y: 0,
    z: -0.05,
    w: 2.18,
    h: 0.56,
    lean: 0,
    rim: 1,
  });
  const tray = set.card('bun-tray', {
    parent: trayBase,
    x: 0,
    y: 0.52,
    z: 0.08,
    w: 1.56,
    h: 0.81,
    lean: -0.12,
  });
  set.bind(trayBase, lift.id, 'Lift the tray! Watch them float!', [0, 0.66, 0.12]);

  // 4 只斜向升空四连杆云朵面包（每只带拖尾白气丝，全部稳收于拱窗晴空范围内）
  const bunConfigs = [
    { sx: -0.34, sy: 0.72, sz: 0.06, dx: 0.72, dy: 0.56, dz: -0.56, w: 0.78, h: 0.49, delay: 0.0 },
    { sx: 0.14, sy: 0.78, sz: 0.02, dx: 1.06, dy: 0.84, dz: -0.78, w: 0.84, h: 0.53, delay: 0.08 },
    { sx: -0.08, sy: 0.84, sz: -0.02, dx: 1.36, dy: 1.04, dz: -0.96, w: 0.8, h: 0.5, delay: 0.16 },
    { sx: 0.36, sy: 0.74, sz: 0.04, dx: 1.58, dy: 1.18, dz: -1.1, w: 0.86, h: 0.54, delay: 0.22 },
  ];
  const flyingBuns = bunConfigs.map((cfg) => {
    const bunPivot = pivot(trayBase, cfg.sx, cfg.sy, cfg.sz);
    const tail = set.card(aromaWispCard('#FFFDF6'), {
      parent: bunPivot,
      x: -0.24,
      y: -0.28,
      z: -0.03,
      w: 0.22,
      h: 0.56,
      lean: 0,
      tilt: -0.62,
      rim: 0,
      shadow: false,
    });
    const bun = set.card('cloud-bun', {
      parent: bunPivot,
      x: 0,
      y: 0,
      z: 0,
      w: cfg.w,
      h: cfg.h,
      lean: 0,
    });
    return { cfg, bunPivot, tail, bun };
  });

  // 右前景窗台边一只飘飞点读云朵面包（始终稳在安全可视区内）
  const windowBun = set.card('cloud-bun', {
    x: 1.56,
    z: 0.24,
    y: 0.56,
    w: 0.94,
    h: 0.59,
    yaw: -0.1,
  });
  set.bind(windowBun, bunHs.id, bunHs.label, [0, 0.44, 0]);

  // 左侧仰望惊呼的珊瑚粉兔
  const bunny = set.card('bunny-amazed', {
    x: -1.66,
    z: 0.52,
    w: 1.16,
    h: 1.78,
    yaw: 0.16,
    contact: 1.12,
  });
  set.bind(bunny, bunnySpec.id, bunnySpec.name, [0, 0.56, 0]);

  bindMechanismSfx(set, lift.id, 'p5-float');
  registerIdleMotion(set, bunny, bunnySpec.id, { yaw: 0.16, hopScale: 0.3 }, ({ time, value }, out) => {
    const p = clamp01(value(lift.id));
    const gaze = smoothstep(0.15, 1, p);
    // 仰头挥爪目送云朵面包飞向右上角大拱窗
    out.y += arc(p) * 0.22;
    out.rx += -0.15 * gaze;
    out.rz += -0.1 * gaze + Math.sin(time * 3.1) * 0.05 * gaze;
  });

  set.update(({ time, value, wave }) => {
    const p = clamp01(value(lift.id));
    const floatAll = smoothstep(0.06, 1, p);

    tray.position.y = 0.52 + arc(p) * 0.18 + floatAll * 0.08;
    tray.rotation.z = -0.07 * floatAll;
    skyAura.material.opacity = clamp01(0.28 + floatAll * (0.56 + 0.14 * Math.sin(time * 2.2)));

    // 4 只云朵面包沿平行四连杆斜线错落飘向右上晴空大拱窗外
    flyingBuns.forEach(({ cfg, bunPivot, tail, bun }, i) => {
      const u = smoothstep(cfg.delay, 1, p);
      const bob = Math.sin(time * 2.4 + i * 1.55) * 0.08 * u;
      bunPivot.position.set(
        cfg.sx + cfg.dx * u + Math.cos(time * 1.7 + i) * 0.05 * u,
        cfg.sy + cfg.dy * u + arc(u) * 0.24 + bob,
        cfg.sz + cfg.dz * u,
      );
      bun.rotation.z = -0.16 * u + Math.sin(time * 2.2 + i) * 0.08 * u;
      const sc = 1 + 0.14 * u;
      bun.scale.set(cfg.w * sc, cfg.h * sc, 0.025);
      tail.visible = u > 0.08;
      tail.scale.set(0.22 * u, 0.64 * (0.35 + 0.85 * u), 0.01);
      tail.rotation.z = -0.62 + Math.sin(time * 3.4 + i) * 0.12;
    });

    const sideHop = wave(bunHs.id);
    windowBun.position.set(
      0.08 * Math.cos(time * 1.8) * floatAll,
      0.34 * floatAll + 0.09 * Math.sin(time * 2.6) * floatAll + sideHop * 0.34,
      -0.12 * floatAll,
    );
    windowBun.rotation.z = -0.1 * floatAll + sideHop * 0.24;
  });
}

/** P6（sky-breakfast）：窗外云端小蓝鸟回旋盘轻落云朵面包欢唱啄食 + 小兔倚窗挥手金星绽放 */
function buildP6SkyBreakfast(set: Diorama) {
  const wheel = set.mech('wheel');
  const bunnySpec = set.spread!.characters[0]!;
  const birdSpec = set.spread!.characters[1]!;

  set.card(tuscanSkyBackdrop(621, 780, 120, true), {
    x: 0,
    z: -1.82,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });

  // 左侧窗台花丛与前景倚窗挥手粉兔
  const windowFlowers = set.card('bakery-flowers', {
    x: -1.96,
    z: 0.92,
    w: 1.12,
    h: 0.71,
    yaw: 0.15,
    contact: 0.98,
  });
  const bunny = set.card('bunny-wave', {
    x: -1.52,
    z: 0.38,
    w: 1.24,
    h: 1.75,
    yaw: 0.14,
    contact: 1.16,
  });
  set.bind(bunny, bunnySpec.id, bunnySpec.name, [0, 0.56, 0]);

  // 中右方晴空 6 分格云端回旋大轮盘（挂 3 只云朵面包 + 3 只欢唱小蓝鸟）
  const wheelHub = set.hinge(0.54, -0.32, 0.06, 1.16);
  const wheelGlow = set.tintedGlow(wheelHub, 0, 0, -0.06, 2.18, [
    [0, '#FFFBE0EE'],
    [0.42, '#FBC74E72'],
    [1, '#54A8F400'],
  ]);
  const rotor = pivot(wheelHub, 0, 0, 0);
  set.card(skyBreakfastWheelCard(), {
    parent: rotor,
    x: 0,
    y: -0.96,
    z: 0,
    w: 1.92,
    h: 1.92,
    lean: 0,
    shadow: false,
  });

  // 轮缘 3 组「云朵面包 + 轻落小蓝鸟」始终保持直立旋转
  const orbitalPairs = [0, 1, 2].map((i) => {
    const angle = (i * Math.PI * 2) / 3 + 0.35;
    const carrier = pivot(rotor, Math.cos(angle) * 0.78, Math.sin(angle) * 0.78, 0.09);
    const bun = set.card('cloud-bun', {
      parent: carrier,
      x: 0,
      y: -0.22,
      z: 0,
      w: 0.74,
      h: 0.47,
      lean: 0,
    });
    const bird = set.card('bluebird', {
      parent: carrier,
      x: 0.02,
      y: 0.14,
      z: 0.04,
      w: 0.54,
      h: 0.45,
      lean: 0,
      shadow: false,
    });
    return { angle, carrier, bun, bird };
  });

  set.bind(wheelHub, wheel.id, 'Spin the clouds for little birds', [0, 0, 0.16]);

  // 右下前景大云朵面包 + 领唱主角小蓝鸟（独立可点角色 char-bird-p6）
  const feastBun = set.card('cloud-bun', {
    x: 1.62,
    z: 0.72,
    y: 0.18,
    w: 1.18,
    h: 0.74,
    contact: 1.02,
    yaw: -0.1,
  });
  const leadBird = set.card('bluebird', {
    x: 1.62,
    z: 0.76,
    y: 0.88,
    w: 0.84,
    h: 0.69,
    yaw: -0.14,
  });
  set.bind(leadBird, birdSpec.id, birdSpec.name, [0, 0.45, 0]);

  // 6 枚终章晴空金星绽放
  const stars = Array.from({ length: 6 }, (_, i) =>
    set.card(sparkle(i % 2 === 0 ? PALETTE.apronYellow : '#FFF8CE'), {
      x: 0.54 + Math.cos((i / 6) * Math.PI * 2) * 1.38,
      z: 0.12,
      y: 1.24 + Math.sin((i / 6) * Math.PI * 2) * 0.72,
      w: 0.13,
      h: 0.13,
      rim: 0,
      shadow: false,
    }),
  );

  bindMechanismSfx(set, wheel.id, 'p6-birds', 0.15);
  registerIdleMotion(set, bunny, bunnySpec.id, { yaw: 0.14, hopScale: 0.3 }, ({ time, value }, out) => {
    const p = clamp01(value(wheel.id));
    const cheer = smoothstep(0.15, 1, p);
    // 倚窗热情挥手告别
    out.y += cheer * 0.12 + Math.abs(Math.sin(time * 3.8)) * cheer * 0.08;
    out.rz += Math.sin(time * 4.2) * (0.04 + 0.08 * cheer);
  });

  set.update(({ time, value, wave }) => {
    const p = clamp01(value(wheel.id));
    // 旋转 0.95π（171°）精准错开 120° 三重对称约 51°，使起止帧对比清晰醒目
    const spin = p * Math.PI * 0.95;
    const bloom = smoothstep(0.12, 1, p);

    rotor.rotation.z = -spin;
    wheelGlow.material.opacity = clamp01(0.26 + bloom * (0.56 + 0.16 * Math.sin(time * 2.6)));

    // 轮盘上的 3 组面包与蓝鸟保持直立、外扩舒展并欢快点头啄食
    orbitalPairs.forEach(({ angle, carrier, bun, bird }, i) => {
      const orbitR = 0.74 + 0.14 * bloom;
      carrier.position.set(Math.cos(angle) * orbitR, Math.sin(angle) * orbitR, 0.09);
      carrier.rotation.z = spin;
      const sc = 0.92 + 0.14 * bloom;
      bun.scale.set(0.74 * sc, 0.47 * sc, 0.024);
      bird.scale.set(0.54 * sc, 0.45 * sc, 0.022);
      const peck = Math.sin(time * 5.2 + i * 2.1) * bloom;
      bird.position.set(0.02 + 0.05 * Math.cos(time * 3.0 + i), 0.16 + 0.1 * (1 - bloom) + Math.abs(peck) * 0.07, 0.04);
      bird.rotation.z = peck * 0.24;
      bun.rotation.z = Math.sin(time * 2.1 + i) * 0.04;
    });

    // 领唱小蓝鸟轻落大云朵面包欢唱啄食，点击时凌空欢飞打转
    const birdBounce = wave(birdSpec.id);
    const peckBeat = Math.sin(time * 5.6) * bloom;
    leadBird.position.set(
      0.14 * (1 - bloom) - birdBounce * 0.18,
      0.34 * (1 - bloom) - 0.14 * bloom + Math.abs(peckBeat) * 0.08 + birdBounce * 0.38,
      0,
    );
    leadBird.rotation.set(
      -0.08,
      -0.14 + Math.sin(time * 2.1) * 0.12,
      -0.12 * (1 - bloom) + peckBeat * 0.22 + birdBounce * 0.42,
      'YXZ',
    );
    feastBun.position.y = Math.sin(time * 2.0) * 0.04 + birdBounce * 0.08;
    feastBun.rotation.z = Math.sin(time * 1.8) * 0.03;
    windowFlowers.rotation.z = Math.sin(time * 1.7) * 0.028;

    stars.forEach((star, i) => {
      const size = bloom * (0.76 + 0.3 * Math.sin(time * 3.7 + i * 1.3)) * 0.15;
      star.visible = size > 0.015;
      star.position.set(0.1 * Math.cos(time * 1.9 + i), 0.12 * Math.sin(time * 2.4 + i) + bloom * 0.14, 0);
      star.rotation.z = Math.sin(time * 2.1 + i) * 0.45;
      star.scale.set(size, size, 0.01);
    });
  });
}

const SPREAD_BUILDERS = [
  buildP1Shutters,
  buildP2Knead,
  buildP3GrowingDough,
  buildP4OvenDing,
  buildP5FloatingBuns,
  buildP6SkyBreakfast,
] as const;

const SPREAD_LIGHTING: readonly BookLighting[] = [
  MORNING_LIGHT,
  MORNING_LIGHT,
  MORNING_LIGHT,
  HEARTH_LIGHT,
  SKY_LIGHT,
  SKY_LIGHT,
];

/** 《The Cloud Bakery》完整 3D 机关书插件模块（封面 + 6 页独立托斯卡纳山顶烘焙屋立体场景） */
export const cloudBakery: BookStageModule = {
  slug: 'cloud-bakery',
  sheets: sheetsFromAtlasJson(atlasJson),
  atlas: atlasFromJson(atlasJson),
  bindingTheme: {
    boardDark: '#4479AD',
    boardMid: '#68A9E3',
    boardLight: '#8CC0EE',
    ribbon: '#F18A7B',
  },
  audio: defaultBookAudio('cloud-bakery'),
  planSpread(manifest: BookManifest, index: number) {
    const spread = manifest.spreads[index];
    const isCover = !spread || index < 0;
    const lighting = isCover ? MORNING_LIGHT : (SPREAD_LIGHTING[index] ?? MORNING_LIGHT);
    return {
      floor: isCover || index === 5 ? 'lawn' : 'home',
      sheets: ['sheet-1'],
      customEnvironment: true,
      lighting,
      groundBorder: GROUND_BORDER,
      paintGround: paintBakeryGround,
      spread,
      build(set) {
        if (isCover) {
          buildCover(set);
          return;
        }
        const builder = SPREAD_BUILDERS[index] ?? buildP1Shutters;
        builder(set);
      },
    };
  },
  getCharacterDialogue(characterId: string, spreadIndex: number, _spread: SpreadSpec) {
    if (characterId.includes('bird')) {
      return {
        line: CHARACTER_DIALOGUES.bluebird,
        sfx: 'p6-birds',
      };
    }
    const line =
      spreadIndex === 1 || spreadIndex === 2 || spreadIndex === 4
        ? CHARACTER_DIALOGUES.kneading
        : CHARACTER_DIALOGUES.greeting;
    return {
      line,
      sfx: 'char-sfx',
    };
  },
};
