import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import atlasJson from '../../../../public/paper/books/spoon-in-the-bath/atlas.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, type PaperContext, type Print } from '../art.ts';
import {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type AtlasJsonDocument,
  type BookLighting,
  type BookStageModule,
} from '../bookTypes.ts';
import { door, pivot, pull, sparkle } from '../craft.ts';
import type { Diorama } from '../diorama.ts';
import { arc } from '../motion.ts';
import {
  coloredPencilHatch,
  grain,
  randomSource,
  skyBackdrop,
  waterRipples,
  watercolorWash,
} from '../paint.ts';

/** 《A Bath for Little Spoon》原画色板（对齐 #12 原画风格档案） */
const PALETTE = {
  mintWall: '#88A17B',
  sageWall: '#94A584',
  softMint: '#B8CCB0',
  creamWall: '#F9E8CB',
  creamPaper: '#FBF2E1',
  woodLight: '#DECDB7',
  woodBase: '#D3C1AA',
  woodDark: '#B89E82',
  cottageBlue: '#536F96',
  cottageBlueLight: '#7D97B8',
  linenWhite: '#F7F4EC',
  spoonOrange: '#F2741C',
  bibYellow: '#F6B930',
  pumpkinGold: '#EA9407',
  strawberryRed: '#DF5053',
  strawberryPink: '#F6B4B8',
  soapWhite: '#F4EAE5',
  sinkAqua: '#C9E2E6',
  waterBlue: '#84C5DF',
  inkBrown: '#46372C',
} as const;

const BOOK_SHEETS = sheetsFromAtlasJson(atlasJson as AtlasJsonDocument);
const BOOK_ATLAS = atlasFromJson(atlasJson as AtlasJsonDocument);

/** 书页内各场景定制光照：温馨自然厨房窗光 / 清透水浴光 / 晨光明亮镜面光 */
const LIGHTING_KITCHEN: BookLighting = {
  ambient: '#FFF8EE',
  key: '#FFF1DA',
  ambientIntensity: 2.38,
  keyIntensity: 1.54,
};

const LIGHTING_BATH: BookLighting = {
  ambient: '#F3FBFC',
  key: '#FFF8EC',
  ambientIntensity: 2.42,
  keyIntensity: 1.5,
};

const LIGHTING_MIRROR: BookLighting = {
  ambient: '#FFF9F0',
  key: '#FFF0D0',
  ambientIntensity: 2.45,
  keyIntensity: 1.58,
};

const GROUND_BORDER = {
  paper: '#FBF3E4',
  line: '#C4AB8C88',
};

/** 边沿触发专属音效，兼顾正常动画与 reduced-motion 模式，同时不参与任何 3D 变换计算（保证零漂移确定性） */
function createEffectTrigger(set: Diorama, sfxId: string, threshold = 0.42) {
  let prev = 0;
  return (open: number, progress: number) => {
    if (open < 0.99) {
      prev = progress;
      return;
    }
    if (progress >= threshold && prev < threshold) {
      set.emitEffect(sfxId);
    }
    prev = progress;
  };
}

/** 绘制温馨浅木餐桌肌理（日系彩铅斜排线 + 轻水粉木纹） */
function drawLightWoodTable(c: PaperContext, seed: number) {
  watercolorWash(c, 0, 0, 1536, 1024, ['#E4D5C1', PALETTE.woodBase, '#C4AE94'], seed);
  const rand = randomSource(seed + 19);
  c.save();
  for (let y = 0; y < 1024; y += 168) {
    c.fillStyle = '#8C6E521C';
    c.fillRect(0, y, 1536, 4);
    for (let k = 0; k < 28; k++) {
      const y0 = y + rand() * 164;
      c.strokeStyle = k % 3 === 0 ? '#FFF7E840' : '#9B7C5E22';
      c.lineWidth = 1.6 + rand() * 3.2;
      c.beginPath();
      c.moveTo(0, y0);
      c.bezierCurveTo(420, y0 + (rand() - 0.5) * 14, 1060, y0 + (rand() - 0.5) * 14, 1536, y0);
      c.stroke();
    }
  }
  c.restore();
  coloredPencilHatch(c, 0, 0, 1536, 1024, ['#A68B6D', '#FBF2E1', '#88A17B'], 340, seed + 41, -0.28);
}

/** 绘制原画标志性的蓝白格餐布 / 餐垫（#536F96 + 奶油白棉布 + 手工虚线缝边） */
function drawBlueCheckCloth(
  c: PaperContext,
  x: number,
  y: number,
  w: number,
  h: number,
  cell: number,
  angle = 0,
) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.shadowColor = '#6B554055';
  c.shadowBlur = 14;
  c.shadowOffsetX = -5;
  c.shadowOffsetY = 9;
  c.fillStyle = PALETTE.linenWhite;
  c.beginPath();
  c.roundRect(-w / 2, -h / 2, w, h, 18);
  c.fill();
  c.clip();
  c.shadowColor = 'transparent';

  c.fillStyle = '#536F9682';
  for (let gx = -w / 2; gx < w / 2; gx += cell * 2) {
    c.fillRect(gx, -h / 2, cell, h);
  }
  c.fillStyle = '#536F9666';
  for (let gy = -h / 2; gy < h / 2; gy += cell * 2) {
    c.fillRect(-w / 2, gy, w, cell);
  }

  // 柔和织物经纬彩铅细纹
  c.strokeStyle = '#FFFFFF68';
  c.lineWidth = 1.4;
  c.beginPath();
  for (let gx = -w / 2; gx < w / 2; gx += 10) {
    c.moveTo(gx, -h / 2);
    c.lineTo(gx, h / 2);
  }
  c.stroke();

  // 奶油米手工锁边虚线
  c.strokeStyle = '#FFF7E4';
  c.lineWidth = 4;
  c.setLineDash([10, 7]);
  c.strokeRect(-w / 2 + 12, -h / 2 + 12, w - 24, h - 24);
  c.restore();
}

/** 绘制厨房薄荷瓷砖水槽台面（P4 / P5 专属底图） */
function drawSinkCounterGround(c: PaperContext, seed: number, rinseMode: boolean) {
  const basePalette = rinseMode
    ? ['#DCEEF1', '#C8E3E7', '#B5D7DC']
    : ['#DCE7DC', '#C9DBCD', '#B7CCBC'];
  watercolorWash(c, 0, 0, 1536, 1024, basePalette, seed);

  // 浅瓷砖方格接缝
  c.save();
  c.strokeStyle = '#FFFFFF8A';
  c.lineWidth = 3;
  for (let x = 64; x < 1536; x += 128) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, 1024);
    c.stroke();
  }
  for (let y = 64; y < 1024; y += 128) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(1536, y);
    c.stroke();
  }

  // 中央深水槽嵌入式水面池
  const basinGrad = c.createRadialGradient(780, 560, 60, 780, 560, 480);
  basinGrad.addColorStop(0, rinseMode ? '#A6DBE9' : '#B7D9DF');
  basinGrad.addColorStop(0.65, rinseMode ? '#7CBBD0' : '#8DB3BC');
  basinGrad.addColorStop(1, '#688D98');
  c.fillStyle = basinGrad;
  c.beginPath();
  c.roundRect(250, 260, 1040, 560, 96);
  c.fill();
  c.lineWidth = 14;
  c.strokeStyle = '#F7F3EA';
  c.stroke();
  c.lineWidth = 4;
  c.strokeStyle = '#7E9C9A80';
  c.stroke();

  c.save();
  c.clip();
  waterRipples(c, 260, 270, 1020, 540, '#FFFFFF', '#4F7A8A', rinseMode ? 120 : 80, seed + 7);
  // 池面柔白皂泡晕点
  const rand = randomSource(seed + 53);
  for (let i = 0; i < (rinseMode ? 28 : 44); i++) {
    const bx = 310 + rand() * 920;
    const by = 300 + rand() * 470;
    const br = 12 + rand() * 34;
    c.fillStyle = i % 3 === 0 ? '#FFF9F4AA' : '#F4EAE588';
    c.beginPath();
    c.arc(bx, by, br, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
  c.restore();
  coloredPencilHatch(c, 0, 0, 1536, 1024, ['#FFFFFF', '#7E9F8B', '#6FA9BE'], 260, seed + 89, -0.32);
}

/** 绘制第 6 页干净厨台与薄荷条纹干毛巾底图 */
function drawMirrorTowelGround(c: PaperContext) {
  drawLightWoodTable(c, 606);
  // 铺上一块干净的奶油白薄荷细纹餐巾
  c.save();
  c.translate(768, 595);
  c.rotate(-0.03);
  c.shadowColor = '#735B4445';
  c.shadowBlur = 16;
  c.shadowOffsetY = 10;
  c.fillStyle = '#FCF7EC';
  c.beginPath();
  c.roundRect(-470, -245, 940, 490, 24);
  c.fill();
  c.clip();
  c.shadowColor = 'transparent';
  for (const offset of [-195, -172, 172, 195]) {
    c.fillStyle = Math.abs(offset) === 195 ? '#88A17BAA' : '#F6B93099';
    c.fillRect(-470, offset, 940, 11);
  }
  // 柔和晨光斜影光斑
  const sunPatch = c.createRadialGradient(80, -30, 30, 80, -30, 360);
  sunPatch.addColorStop(0, '#FFF6C888');
  sunPatch.addColorStop(1, '#FFF6C800');
  c.fillStyle = sunPatch;
  c.fillRect(-470, -245, 940, 490);
  c.restore();
}

type BackdropVariant = 'cover' | 'window' | 'shelf' | 'snack' | 'sink' | 'rinse' | 'sunlit';

/** 定制薄荷鼠尾草绿厨房圆拱背板（7 页各有独立厨房建筑细节，严格遵循 #12 原画风格） */
function kitchenBackdrop(variant: BackdropVariant): Print {
  const paletteByVariant: Record<BackdropVariant, readonly [string, string, string]> = {
    cover: ['#849E78', '#9BB28E', '#F9E8CB'],
    window: ['#88A17B', '#A3B896', '#F9E8CB'],
    shelf: ['#8EA27D', '#B6BFA2', '#F7E3BE'],
    snack: ['#94AA86', '#C2CFAF', '#FAF0DC'],
    sink: ['#86A495', '#A9C5B8', '#E9F2EE'],
    rinse: ['#7FA5A8', '#AACAD0', '#EAF6F7'],
    sunlit: ['#95AE84', '#C4D4B0', '#FCF0D3'],
  };

  return skyBackdrop(paletteByVariant[variant], (c, w, h) => {
    // 奶油米下半护墙板与浅木腰线
    c.fillStyle = variant === 'sink' || variant === 'rinse' ? '#EDF4F2' : PALETTE.creamWall;
    c.fillRect(0, 305, w, h - 305);
    c.fillStyle = '#C9B193';
    c.fillRect(0, 297, w, 10);
    c.fillStyle = '#FFF6E4';
    c.fillRect(0, 293, w, 5);

    // 墙面彩铅温柔排线
    coloredPencilHatch(c, 0, 0, w, 300, ['#6D8563', '#DCE6CE', '#FFF7E0'], 240, variant.length * 43 + 7, -0.34);

    if (variant === 'sink' || variant === 'rinse') {
      // 水槽区清透厨房白绿方格小瓷砖
      c.strokeStyle = '#FFFFFF80';
      c.lineWidth = 3;
      for (let x = 0; x <= w; x += 78) {
        c.beginPath();
        c.moveTo(x, 125);
        c.lineTo(x, 300);
        c.stroke();
      }
      for (let y = 140; y <= 300; y += 56) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();
      }
      // 柔和挂巾杆与小绿格毛巾
      c.fillStyle = '#A6896A';
      c.fillRect(150, 208, 170, 9);
      c.fillStyle = '#F7F3E7';
      c.beginPath();
      c.roundRect(176, 215, 118, 92, 10);
      c.fill();
      c.fillStyle = '#88A17B99';
      c.fillRect(176, 282, 118, 14);
    } else if (variant === 'shelf') {
      // P2 南瓜汤厨房木壁架与圆盘罐子剪影
      c.fillStyle = '#BA956C';
      c.fillRect(190, 215, 720, 16);
      c.fillStyle = '#E5C9A2';
      c.fillRect(190, 211, 720, 6);
      for (const px of [285, 410, 745, 845]) {
        c.fillStyle = px === 410 ? '#F6B930AA' : '#F8EFE0D8';
        c.beginPath();
        c.arc(px, 178, 34, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#536F9680';
        c.lineWidth = 3;
        c.stroke();
      }
    } else if (variant === 'snack') {
      // P3 酸奶点心角粉白格子窗帘与柔和菱格壁纸
      c.fillStyle = '#F8E3DC99';
      for (let x = 160; x < 940; x += 68) {
        c.beginPath();
        c.arc(x, 112, 34, 0, Math.PI);
        c.fill();
      }
      c.strokeStyle = '#E2585855';
      c.lineWidth = 3;
      for (let x = 160; x < 940; x += 68) {
        c.beginPath();
        c.arc(x, 112, 34, 0, Math.PI);
        c.stroke();
      }
    } else {
      // Cover / P1 / P6 温暖厨房晴空木窗
      const wx = variant === 'sunlit' ? 430 : 395;
      const wy = 92;
      const ww = 310;
      const wh = 178;
      const skyGrad = c.createLinearGradient(wx, wy, wx, wy + wh);
      skyGrad.addColorStop(0, variant === 'sunlit' ? '#CBE7F8' : '#BCE0F2');
      skyGrad.addColorStop(1, '#FFF6DA');
      c.fillStyle = skyGrad;
      c.beginPath();
      c.roundRect(wx, wy, ww, wh, 18);
      c.fill();

      // 窗外柔白云
      c.fillStyle = '#FFFDF5CC';
      c.beginPath();
      c.arc(wx + 95, wy + 72, 26, 0, Math.PI * 2);
      c.arc(wx + 128, wy + 64, 32, 0, Math.PI * 2);
      c.arc(wx + 162, wy + 74, 24, 0, Math.PI * 2);
      c.fill();

      // 木窗格与暖光晕
      c.strokeStyle = '#FBF2DF';
      c.lineWidth = 10;
      c.strokeRect(wx + 5, wy + 5, ww - 10, wh - 10);
      c.beginPath();
      c.moveTo(wx + ww / 2, wy + 5);
      c.lineTo(wx + ww / 2, wy + wh - 5);
      c.moveTo(wx + 5, wy + wh / 2);
      c.lineTo(wx + ww - 5, wy + wh / 2);
      c.stroke();

      if (variant === 'sunlit') {
        const rays = c.createRadialGradient(wx + ww / 2, wy + wh / 2, 16, wx + ww / 2, wy + wh / 2, 320);
        rays.addColorStop(0, '#FFF6B87A');
        rays.addColorStop(1, '#FFF6B800');
        c.fillStyle = rays;
        c.fillRect(0, 0, w, h);
      }
    }
  });
}

/** 绘制日系温暖浅木圆润小勺托（P1 V-fold 底座，衬托地板蓝白格餐布零重影） */
function makeSpoonRestCard(): Print {
  return paint(320, 120, (c) => {
    const g = c.createLinearGradient(0, 14, 0, 108);
    g.addColorStop(0, '#F5E4C8');
    g.addColorStop(0.55, '#DFC49E');
    g.addColorStop(1, '#BC9B73');
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(14, 18, 292, 84, 42);
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = '#9F7F5B';
    c.stroke();
    // 凹槽浅木纹高光
    c.fillStyle = '#FFF6E2AA';
    c.beginPath();
    c.roundRect(42, 34, 236, 20, 10);
    c.fill();
    grain(c);
  });
}

/** 绘制温馨蓝白花纹陶瓷餐盘（P1 副热区道具，无卡通脸） */
function makeCeramicPlateCard(): Print {
  return paint(260, 260, (c) => {
    c.fillStyle = '#F7F4EC';
    c.beginPath();
    c.arc(130, 130, 118, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 12;
    c.strokeStyle = PALETTE.cottageBlue;
    c.stroke();
    c.lineWidth = 4;
    c.strokeStyle = '#9BB2CE';
    c.beginPath();
    c.arc(130, 130, 88, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#FDFBF5';
    c.beginPath();
    c.arc(130, 130, 74, 0, Math.PI * 2);
    c.fill();
    // 盘缘四朵极简小蓝花瓣
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      c.fillStyle = i % 2 === 0 ? PALETTE.cottageBlue : '#F6B930';
      c.beginPath();
      c.arc(130 + Math.cos(a) * 102, 130 + Math.sin(a) * 102, 6, 0, Math.PI * 2);
      c.fill();
    }
    grain(c);
  });
}

/** 绘制日系彩铅温暖挥手小徽章（五指饱满清晰，强化 P1 宝宝打招呼互动反馈） */
function makeGreetingBurstCard(): Print {
  return paint(210, 210, (c) => {
    const g = c.createRadialGradient(105, 105, 16, 105, 105, 96);
    g.addColorStop(0, '#FFF8D6');
    g.addColorStop(0.75, '#FFE28A');
    g.addColorStop(1, '#F6B930');
    c.fillStyle = g;
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const r = i % 2 === 0 ? 94 : 74;
      const px = 105 + Math.cos(a) * r;
      const py = 105 + Math.sin(a) * r;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fill();
    c.strokeStyle = '#F2741C';
    c.lineWidth = 6;
    c.stroke();

    // 温暖圆润五指小手剪影
    c.fillStyle = '#FAD4B8';
    c.strokeStyle = '#A66F52';
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(105, 126, 32, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    const fingers: readonly [number, number, number, number][] = [
      [74, 124, 58, 104],
      [84, 98, 76, 62],
      [100, 92, 99, 50],
      [116, 94, 121, 56],
      [130, 104, 141, 74],
    ];
    for (const [x1, y1, x2, y2] of fingers) {
      c.lineWidth = 17;
      c.strokeStyle = '#A66F52';
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
      c.lineWidth = 11;
      c.strokeStyle = '#FAD4B8';
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    }
    c.fillStyle = '#FAD4B8';
    c.beginPath();
    c.arc(105, 123, 28, 0, Math.PI * 2);
    c.fill();
    grain(c);
  });
}

/** 绘制温暖奶油白南瓜汤热气丝（P2） */
function makeSteamCurlCard(): Print {
  return paint(120, 240, (c) => {
    c.lineCap = 'round';
    c.lineWidth = 34;
    c.strokeStyle = '#FFF9EC';
    c.beginPath();
    c.moveTo(64, 214);
    c.bezierCurveTo(24, 160, 98, 112, 54, 62);
    c.quadraticCurveTo(38, 40, 62, 24);
    c.stroke();
    c.lineWidth = 14;
    c.strokeStyle = '#FFE3A8';
    c.beginPath();
    c.moveTo(66, 206);
    c.bezierCurveTo(34, 158, 92, 112, 56, 64);
    c.stroke();
    grain(c);
  });
}

/** 绘制金橙浓稠南瓜汤滴（P2） */
function makeSoupDropCard(): Print {
  return paint(110, 150, (c) => {
    const g = c.createRadialGradient(48, 84, 8, 55, 92, 46);
    g.addColorStop(0, '#FFD45E');
    g.addColorStop(0.55, PALETTE.pumpkinGold);
    g.addColorStop(1, '#C46F04');
    c.fillStyle = g;
    c.fill(new Path2D('M55 12 Q84 62 94 88 A40 40 0 1 1 16 88 Q26 62 55 12 Z'));
    c.fillStyle = '#FFF7D0';
    c.beginPath();
    c.ellipse(42, 82, 8, 16, 0.35, 0, Math.PI * 2);
    c.fill();
    grain(c);
  });
}

/** 绘制红草莓印花圆角酸奶杯盖（P3 Flap 翻盖折页） */
function makeStrawberryLidCard(): Print {
  return paint(340, 260, (c) => {
    // 奶油褶边盖身
    const g = c.createLinearGradient(0, 16, 0, 244);
    g.addColorStop(0, '#FFF8EE');
    g.addColorStop(0.65, '#FCE7E2');
    g.addColorStop(1, '#F6B4B8');
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(14, 18, 312, 224, 52);
    c.fill();
    c.lineWidth = 10;
    c.strokeStyle = '#DF5053';
    c.stroke();

    // 粉色斜格轻纹
    c.save();
    c.clip();
    c.strokeStyle = '#F28B9248';
    c.lineWidth = 6;
    for (let x = -120; x < 420; x += 42) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + 140, 260);
      c.stroke();
    }
    c.restore();

    // 盖面三颗精致小草莓印花（纯植物装饰，无卡通脸）
    for (const [sx, sy, sc] of [
      [105, 134, 0.9],
      [172, 118, 1.15],
      [238, 138, 0.9],
    ] as const) {
      c.save();
      c.translate(sx, sy);
      c.scale(sc, sc);
      c.fillStyle = '#DF5053';
      c.beginPath();
      c.moveTo(0, 32);
      c.bezierCurveTo(-30, 10, -28, -24, 0, -22);
      c.bezierCurveTo(28, -24, 30, 10, 0, 32);
      c.fill();
      c.fillStyle = '#6A9A4E';
      c.beginPath();
      c.ellipse(-10, -22, 10, 5, -0.4, 0, Math.PI * 2);
      c.ellipse(10, -22, 10, 5, 0.4, 0, Math.PI * 2);
      c.ellipse(0, -26, 6, 9, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#FFE38A';
      for (const [dx, dy] of [
        [-9, -4],
        [0, 4],
        [9, -4],
        [-4, 14],
        [6, 14],
      ] as const) {
        c.beginPath();
        c.arc(dx, dy, 2.5, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // 顶部提手小拉耳
    c.fillStyle = '#FFF7EA';
    c.strokeStyle = '#DF5053';
    c.lineWidth = 7;
    c.beginPath();
    c.roundRect(126, 198, 88, 30, 15);
    c.fill();
    c.stroke();
    grain(c);
  });
}

/** 绘制一满勺柔和日系水彩奶油白酸奶与新鲜草莓果丁（P3 盛于顶部银勺斗内） */
function makeYogurtDollopCard(): Print {
  return paint(220, 190, (c) => {
    // 蓬松柔润的奶油白酸奶团（叠层淡奶黄与浅玫瑰水彩晕染）
    const base = c.createRadialGradient(94, 78, 14, 110, 100, 94);
    base.addColorStop(0, '#FFFFFF');
    base.addColorStop(0.58, '#FFF9F0');
    base.addColorStop(0.86, '#F2E5D6');
    base.addColorStop(1, '#E4D1BD');
    c.fillStyle = base;
    c.beginPath();
    c.moveTo(28, 126);
    c.bezierCurveTo(16, 86, 48, 38, 102, 26);
    c.bezierCurveTo(132, 18, 152, 34, 174, 54);
    c.bezierCurveTo(202, 78, 200, 126, 174, 150);
    c.bezierCurveTo(142, 172, 46, 166, 28, 126);
    c.closePath();
    c.fill();

    // 柔边水彩微阴影与顶部奶油小尖峰高光
    c.save();
    c.clip();
    const blush = c.createRadialGradient(132, 96, 8, 132, 96, 62);
    blush.addColorStop(0, '#F6B4B858');
    blush.addColorStop(1, '#F6B4B800');
    c.fillStyle = blush;
    c.fillRect(0, 0, 220, 190);

    c.fillStyle = '#FFFFFFCC';
    c.beginPath();
    c.ellipse(84, 66, 36, 20, -0.28, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // 不规则错落的水彩红草莓果丁与一片极小嫩绿叶点缀（完全非对称，杜绝人脸错觉）
    const bits: readonly [number, number, number, number, number][] = [
      [128, 66, 13, 10, 0.35],
      [152, 94, 11, 9, -0.4],
      [96, 112, 12, 9, 0.2],
      [68, 92, 9, 8, -0.25],
    ];
    for (const [bx, by, rx, ry, rot] of bits) {
      c.save();
      c.translate(bx, by);
      c.rotate(rot);
      c.fillStyle = '#E0575B';
      c.beginPath();
      c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#F9B8BCAA';
      c.beginPath();
      c.ellipse(-rx * 0.25, -ry * 0.22, rx * 0.4, ry * 0.32, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    // 右上极小点缀嫩绿草莓叶尖
    c.fillStyle = '#739D57';
    c.beginPath();
    c.ellipse(112, 48, 12, 5, -0.45, 0, Math.PI * 2);
    c.fill();
    grain(c);
  });
}

/** 绘制奶油白搪瓷深水槽立体前壁遮罩（P4 打造真实深水槽纵深） */
function makeSinkFrontWallCard(): Print {
  return paint(720, 240, (c) => {
    const body = c.createLinearGradient(0, 12, 0, 230);
    body.addColorStop(0, '#FBF7F0');
    body.addColorStop(0.28, '#EFECE6');
    body.addColorStop(1, '#CBD8D7');
    c.fillStyle = body;
    c.beginPath();
    c.roundRect(8, 12, 704, 218, 34);
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = '#8AA7A3';
    c.stroke();

    // 立体槽沿高光条与水滴点缀
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.roundRect(24, 22, 672, 26, 12);
    c.fill();
    c.fillStyle = '#88A17B55';
    c.fillRect(28, 64, 664, 12);
    c.strokeStyle = '#A6C0BD';
    c.lineWidth = 5;
    c.strokeRect(42, 92, 636, 112);

    // 几颗清新蓝白肥皂水珠
    for (const [dx, dy, r] of [
      [126, 134, 12],
      [288, 152, 9],
      [540, 128, 13],
      [602, 164, 8],
    ] as const) {
      c.fillStyle = '#B8E5F2';
      c.beginPath();
      c.arc(dx, dy, r, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.arc(dx - r * 0.3, dy - r * 0.3, r * 0.35, 0, Math.PI * 2);
      c.fill();
    }
    grain(c);
  });
}

/** 绘制七彩珠光肥皂泡（Cover / P4 / P5） */
function makeRainbowBubbleCard(tint: string): Print {
  return paint(140, 140, (c) => {
    const g = c.createRadialGradient(54, 48, 8, 70, 70, 62);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.45, '#F4EAE5');
    g.addColorStop(0.78, tint);
    g.addColorStop(1, '#9CCDE0');
    c.fillStyle = g;
    c.beginPath();
    c.arc(70, 70, 60, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 5;
    c.strokeStyle = '#FFFFFF';
    c.stroke();
    // 弧形珠光高光月牙
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.ellipse(48, 46, 15, 9, -0.65, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(92, 92, 7, 0, Math.PI * 2);
    c.fill();
  });
}

/** 绘制 P5 海绵擦洗 6 段蓝白泡泡转盘底座 */
function makeSpongeWheelDiscCard(): Print {
  return paint(460, 460, (c) => {
    c.translate(230, 230);
    c.fillStyle = '#536F96';
    c.beginPath();
    c.arc(0, 0, 220, 0, Math.PI * 2);
    c.fill();

    const sliceColors = ['#DFF3F7', '#FFF5D6', '#E4F0E5', '#D6EEF4', '#FCEAD6', '#E8F4F0'];
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 206, (i * Math.PI) / 3, ((i + 1) * Math.PI) / 3);
      c.closePath();
      c.fillStyle = sliceColors[i]!;
      c.fill();

      const mid = ((i + 0.5) * Math.PI) / 3;
      c.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F6B93099';
      c.beginPath();
      c.arc(Math.cos(mid) * 145, Math.sin(mid) * 145, 22, 0, Math.PI * 2);
      c.fill();
    }

    // 虚线旋洗轨道
    c.strokeStyle = '#536F9699';
    c.lineWidth = 6;
    c.setLineDash([14, 12]);
    c.beginPath();
    c.arc(0, 0, 145, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);

    // 中心黄铜铆钉
    for (const [r, col] of [
      [42, '#536F96'],
      [34, '#FFF7DE'],
      [22, '#F2741C'],
      [10, '#FFF6C8'],
    ] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
    }
    c.resetTransform();
    grain(c);
  });
}

/** 绘制晶莹跳跃清水珠（P5） */
function makeWaterDropCard(): Print {
  return paint(100, 130, (c) => {
    const g = c.createRadialGradient(42, 74, 6, 50, 78, 40);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.45, '#BEEAF7');
    g.addColorStop(1, '#5FAED0');
    c.fillStyle = g;
    c.fill(new Path2D('M50 10 Q76 54 84 78 A34 34 0 1 1 16 78 Q24 54 50 10 Z'));
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.ellipse(38, 72, 7, 13, 0.35, 0, Math.PI * 2);
    c.fill();
  });
}

/** 绘制 P6 覆盖在银勺背魔镜前的珠光水汽薄雾翻页折片（拂散后清晰揭示宝宝笑脸） */
function makeSteamMistFlapCard(): Print {
  return paint(320, 340, (c) => {
    const g = c.createRadialGradient(160, 155, 24, 160, 170, 152);
    g.addColorStop(0, '#FFFDF9');
    g.addColorStop(0.65, '#F2ECE7');
    g.addColorStop(1, '#D3E5E9');
    c.fillStyle = g;
    // 蓬松云朵水汽外形
    c.beginPath();
    c.arc(160, 112, 88, 0, Math.PI * 2);
    c.arc(98, 168, 74, 0, Math.PI * 2);
    c.arc(222, 168, 74, 0, Math.PI * 2);
    c.arc(160, 214, 82, 0, Math.PI * 2);
    c.fill();

    // 柔和雾气螺旋线与亮晶晶小水珠提示“轻点拂散”
    c.strokeStyle = '#9EC4D0';
    c.lineWidth = 7;
    c.lineCap = 'round';
    for (const [y0, amp] of [
      [118, 16],
      [168, -18],
      [216, 14],
    ] as const) {
      c.beginPath();
      c.moveTo(82, y0);
      c.bezierCurveTo(120, y0 - amp, 200, y0 + amp, 238, y0);
      c.stroke();
    }
    for (const [bx, by, br] of [
      [112, 92, 10],
      [214, 104, 12],
      [162, 142, 9],
      [126, 242, 10],
      [206, 238, 8],
    ] as const) {
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.arc(bx, by, br, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#89BCCB';
      c.lineWidth = 3;
      c.stroke();
    }
    grain(c);
  });
}

// =============================================================================
// COVER (-1): 温馨薄荷绿厨房立体舞台
// =============================================================================
function buildCover(set: Diorama) {
  set.card(kitchenBackdrop('cover'), { x: 0, z: -1.82, w: 5.78, h: 2.3, rim: 1, shadow: false });

  // 后景蓬松泡泡云与草莓酸奶杯
  const backBubbles = set.card('bubble-mound', {
    x: 0.42,
    z: -0.62,
    w: 1.38,
    h: 1.08,
    contact: 1.25,
    yaw: 0.04,
  });
  const yogurt = set.card('yogurt-cup', {
    x: 1.96,
    z: -0.34,
    w: 0.96,
    h: 0.96,
    contact: 0.88,
    yaw: -0.14,
  });

  // 左侧挥手宝宝（黑发齐刘海 + 暖黄熊围兜）
  const toddler = set.card('toddler-wave', {
    x: -1.52,
    z: 0.08,
    w: 1.62,
    h: 1.78,
    contact: 1.45,
    yaw: 0.08,
  });
  set.bind(toddler, 'cover-toddler', 'Friendly Toddler', [0, 0.96, 0.1]);

  // 中央主角：笑脸在鲜橙柄上的亮银小勺
  const spoon = set.card('spoon-happy', {
    x: -0.1,
    z: 0.36,
    w: 0.62,
    h: 2.08,
    contact: 0.72,
    tilt: -0.05,
  });
  set.bind(spoon, 'cover-spoon', 'Little Spoon', [0, 1.02, 0.12]);

  // 右前蓝印花南瓜汤碗
  const bowl = set.card('pumpkin-bowl', {
    x: 1.32,
    z: 0.48,
    w: 1.48,
    h: 1.14,
    contact: 1.38,
    yaw: -0.1,
  });
  set.bind(bowl, 'cover-bowl', 'Pumpkin Soup Bowl', [0, 0.56, 0.1]);

  // 左前饱满红草莓
  const berry = set.card('strawberry', {
    x: -1.96,
    z: 0.88,
    w: 0.58,
    h: 0.75,
    contact: 0.52,
    yaw: 0.12,
  });

  // 4 枚飘浮珠光彩虹泡 + 2 枚金星芒
  const bubbleTints = ['#BCE6F2', '#F8D4E2', '#FCE7B0', '#C9ECD7'];
  const bubbles = [
    [-0.78, 1.88, -0.18, 0.28],
    [0.62, 1.98, -0.22, 0.34],
    [1.16, 1.66, 0.14, 0.24],
    [-2.06, 1.62, -0.32, 0.25],
  ].map(([bx, by, bz, s], i) =>
    set.card(makeRainbowBubbleCard(bubbleTints[i]!), {
      x: bx!,
      y: by!,
      z: bz!,
      w: s!,
      h: s!,
      rim: 0,
      shadow: false,
    }),
  );

  const stars = [
    [-0.56, 1.76, 0.32],
    [0.34, 1.86, 0.34],
  ].map(([sx, sy, sz]) =>
    set.card(sparkle('#FFD54F'), { x: sx!, y: sy!, z: sz!, w: 0.19, h: 0.19, rim: 0, shadow: false }),
  );

  const warmGlow = set.tintedGlow(spoon, 0, 1.1, 0.22, 1.9, [
    [0, '#FFF8D4CC'],
    [0.5, '#F6B93055'],
    [1, '#F6B93000'],
  ]);

  set.update(({ time, wave }) => {
    const spoonHop = wave('cover-spoon');
    const toddlerHop = wave('cover-toddler');
    const bowlHop = wave('cover-bowl');

    spoon.position.y = 0.04 * Math.sin(time * 2.1) + spoonHop * 0.42;
    spoon.rotation.z = -0.05 + 0.055 * Math.sin(time * 2.4) + spoonHop * 0.26;
    spoon.rotation.y = 0.08 * Math.sin(time * 1.4);

    toddler.position.y = toddlerHop * 0.28;
    toddler.rotation.z = 0.025 * Math.sin(time * 1.8) + toddlerHop * 0.14;

    bowl.position.y = bowlHop * 0.22;
    bowl.rotation.z = -bowlHop * 0.12;
    yogurt.rotation.z = 0.02 * Math.sin(time * 1.5 + 1);
    berry.rotation.z = 0.03 * Math.sin(time * 2.2) + toddlerHop * 0.18;
    backBubbles.position.y = 0.035 * Math.sin(time * 1.6);

    bubbles.forEach((b, i) => {
      b.position.y = 0.11 * Math.sin(time * (1.4 + i * 0.25) + i * 1.3) + spoonHop * 0.22;
      b.position.x = 0.07 * Math.cos(time * 1.1 + i);
      b.rotation.z = 0.14 * Math.sin(time * 1.5 + i);
    });

    stars.forEach((st, i) => {
      const pulse = 0.18 + 0.04 * Math.sin(time * 3.4 + i * 2) + spoonHop * 0.08;
      st.scale.set(pulse, pulse, 0.012);
      st.rotation.z = 0.28 * Math.sin(time * 2.2 + i);
    });

    warmGlow.material.opacity = 0.34 + 0.1 * Math.sin(time * 2.4) + spoonHop * 0.38;
  });
}

// =============================================================================
// PAGE 1 — hello-spoon: V-Fold 餐垫弹立打招呼 + 宝宝五指挥手 + 金星芒
// =============================================================================
function buildHelloSpoon(set: Diorama) {
  const mech = set.mech('v-fold');
  const toddlerSpec = set.spread!.characters[0]!;
  const plateSpot = set.spread!.hotspots[1]!;

  set.card(kitchenBackdrop('window'), { x: 0, z: -1.82, w: 5.78, h: 2.3, rim: 1, shadow: false });

  // 左侧挥手宝宝（点击或触发小勺时欢快摇摆）
  const toddler = set.card('toddler-wave', {
    x: -1.25,
    z: 0.2,
    w: 1.72,
    h: 1.88,
    contact: 1.55,
    yaw: 0.08,
  });
  set.bind(toddler, toddlerSpec.id, toddlerSpec.name, [0, 0.98, 0.12]);

  // 宝宝肩侧联动五指挥手暖黄星徽（p -> 1 弹现并热情左右招手）
  const waveBadge = set.card(makeGreetingBurstCard(), {
    x: -0.45,
    y: 1.36,
    z: 0.38,
    w: 0.66,
    h: 0.66,
    rim: 1,
    shadow: false,
  });

  // 中右浅木勺托 V-Fold 弹立机关组（衬于地板蓝白格餐布之上，避免双格纹重叠）
  const placematGroup = set.hinge(0.58, 0.45, 0.09);
  const restCard = set.card(makeSpoonRestCard(), {
    parent: placematGroup,
    x: 0,
    y: 0.02,
    z: 0.02,
    w: 1.24,
    h: 0.44,
    lean: -1.26,
    rim: 2,
    duplex: true,
  });

  // 橙柄笑脸银勺铰接于餐垫木托中央：初态斜卧休息 -> 触发后 V-fold 弹性立直鞠躬打招呼
  const spoonPivot = pivot(placematGroup, 0, 0.06, 0.08);
  const spoon = set.card('spoon-happy', {
    parent: spoonPivot,
    x: 0,
    y: 0,
    z: 0,
    w: 0.66,
    h: 2.12,
    lean: 0,
    duplex: true,
    contact: 0,
  });
  const spoonGlow = set.tintedGlow(spoonPivot, 0, 1.18, -0.08, 2.2, [
    [0, '#FFF8CCE0'],
    [0.45, '#F6B93066'],
    [1, '#F6B93000'],
  ]);

  const handle = set.bind(placematGroup, mech.id, 'Little Spoon', [0, 0.88, 0.16]);

  // 4 枚环绕亮黄星芒
  const starOffsets: readonly [number, number, number][] = [
    [-0.58, 1.88, 0.18],
    [0.56, 1.94, 0.18],
    [-0.64, 1.12, 0.24],
    [0.64, 1.18, 0.24],
  ];
  const stars = starOffsets.map(([sx, sy, sz]) =>
    set.card(sparkle('#FFD23F'), {
      parent: placematGroup,
      x: sx,
      y: sy,
      z: sz,
      w: 0.26,
      h: 0.26,
      rim: 0,
      shadow: false,
    }),
  );

  // 右侧蓝白瓷餐盘副热区（微后右移与小勺初态保持清晰留白，绝不切穿）
  const plate = set.card(makeCeramicPlateCard(), {
    x: 2.02,
    z: -0.26,
    w: 0.98,
    h: 0.98,
    contact: 0.92,
    yaw: -0.16,
  });
  set.bind(plate, plateSpot.id, plateSpot.label, [0, 0.56, 0.08]);

  const fireClink = createEffectTrigger(set, 'p1-clink', 0.42);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(mech.id));
    const stand = smoothstep(0.05, 0.96, p);
    const bounce = wave(mech.id);
    const tWave = wave(toddlerSpec.id);
    const pWave = wave(plateSpot.id);

    fireClink(open, p);

    // V-fold 木勺托轻抬承托，小勺从优雅斜卧(-0.76 rad, 侧倾 -0.40)弹性弹起直立并微鞠躬打招呼
    restCard.rotation.x = -1.26 + stand * 0.18;
    spoonPivot.rotation.x = -0.76 * (1 - stand) - 0.04 * stand + 0.08 * arc(stand);
    spoonPivot.position.y = 0.06 + stand * 0.28 + arc(stand) * 0.2 + bounce * 0.28;
    spoonPivot.rotation.z =
      -0.4 * (1 - stand) + 0.05 * Math.sin(time * 2.6) * stand + 0.16 * Math.sin(stand * Math.PI) + bounce * 0.2;
    spoon.rotation.y = 0.14 * Math.sin(time * 1.9) * stand;
    handle.anchor.position.y = 0.62 + stand * 0.52;

    // 宝宝欢喜前倾 + 挥手五指星徽展开摆动
    toddler.position.x = stand * 0.14;
    toddler.position.y = stand * 0.09 + tWave * 0.34;
    toddler.rotation.z = 0.03 * Math.sin(time * 2.1) - 0.09 * stand + tWave * 0.16;

    const badgePop = smoothstep(0.2, 0.92, p);
    waveBadge.visible = badgePop > 0.02;
    const bs = 0.68 * (0.2 + 0.8 * badgePop);
    waveBadge.scale.set(bs, bs, 0.02);
    waveBadge.position.x = badgePop * 0.12 + 0.05 * Math.sin(time * 4.2) * badgePop;
    waveBadge.position.y = badgePop * 0.24 + arc(badgePop) * 0.16 + tWave * 0.2;
    waveBadge.rotation.z = -0.22 + 0.34 * Math.sin(time * 5.2 + badgePop * 2.2) + tWave * 0.35;

    // 星芒环绕绽放与暖光晕
    stars.forEach((st, i) => {
      const [bx, by, bz] = starOffsets[i]!;
      const bloom = smoothstep(0.28 + i * 0.06, 0.95, p);
      st.visible = bloom > 0.02;
      const sz = (0.24 + 0.05 * Math.sin(time * 3.8 + i)) * bloom;
      st.scale.set(sz, sz, 0.012);
      st.position.set(bx * (0.55 + 0.45 * bloom), by + 0.14 * bloom, bz);
      st.rotation.z = 0.35 * Math.sin(time * 2.6 + i) + bloom * 0.4;
    });
    spoonGlow.material.opacity = clamp01(0.1 + 0.58 * stand + 0.15 * bounce);

    // 蓝白瓷餐盘点击微晃
    plate.position.y = pWave * 0.24;
    plate.rotation.z = pWave * 0.2;
  });
}

// =============================================================================
// PAGE 2 — pumpkin-soup: Pull-Tab(up) 蓝碗竖直舀起亮金南瓜汤 + 热气汤滴
// =============================================================================
function buildPumpkinSoup(set: Diorama) {
  const tab = set.mech('pull-tab');
  const toddlerSpec = set.spread!.characters[0]!;
  const bowlSpot = set.spread!.hotspots[1]!;

  set.card(kitchenBackdrop('shelf'), { x: 0, z: -1.82, w: 5.78, h: 2.3, rim: 1, shadow: false });

  // 左侧开心“啊呜”品尝的宝宝
  const toddler = set.card('toddler-yum', {
    x: -1.72,
    z: 0.14,
    w: 1.62,
    h: 1.82,
    contact: 1.45,
    yaw: 0.12,
  });
  set.bind(toddler, toddlerSpec.id, toddlerSpec.name, [0, 0.96, 0.12]);

  // 中央升降舀汤小勺：初态半浸蓝碗后方，上拉后移至碗口右前上方斜举，同时完整展现顶部盛满金汤的银勺斗与下方鲜橙笑脸手柄！
  const scoopRig = set.hinge(-0.08, 0.34, 0.08);
  const spoonCarrier = pivot(scoopRig, 0.06, -0.5, -0.04);
  set.card('spoon-happy', {
    parent: spoonCarrier,
    x: 0.08,
    y: 0.02,
    z: -0.02,
    w: 0.52,
    h: 1.66,
    lean: 0,
    tilt: 0.2,
    duplex: true,
  });
  // spoon-happy (h=1.66, tilt=+0.20) 顶部银勺斗中心位于 (-0.18, 1.32)
  const soupDollop = set.card('soup-scoop', {
    parent: spoonCarrier,
    x: -0.18,
    y: 1.06,
    z: 0.05,
    w: 0.78,
    h: 0.6,
    lean: 0,
    rim: 2,
  });
  // 光晕半径收束在背板内，避免漫出左上白底
  const soupGlow = set.tintedGlow(spoonCarrier, -0.16, 1.3, -0.06, 1.38, [
    [0, '#FFF5BCD6'],
    [0.5, '#EA940766'],
    [1, '#EA940700'],
  ]);

  // 3 缕奶油白浓汤热气丝（环绕碗口与高举的银勺斗）
  const steamPrint = makeSteamCurlCard();
  const steamXs = [-0.52, 0.02, 0.56];
  const steams = steamXs.map((sx) =>
    set.card(steamPrint, {
      parent: scoopRig,
      x: sx,
      y: 1.25,
      z: -0.08,
      w: 0.3,
      h: 0.58,
      rim: 1,
      shadow: false,
    }),
  );

  // 3 颗亮金南瓜汤滴（从碗口右上方银勺斗下缘自然滴回蓝碗）
  const dropPrint = makeSoupDropCard();
  const dropCoords: readonly [number, number][] = [
    [-0.1, 1.44],
    [0.08, 1.26],
    [0.24, 1.4],
  ];
  const drops = dropCoords.map(([dx, dy]) =>
    set.card(dropPrint, {
      parent: scoopRig,
      x: dx,
      y: dy,
      z: 0.36,
      w: 0.17,
      h: 0.22,
      rim: 1,
      shadow: false,
    }),
  );

  // 中央蓝印花南瓜汤大碗（点击也能联动拉起南瓜汤）
  const bowl = set.card('pumpkin-bowl', {
    x: -0.14,
    z: 0.52,
    w: 1.9,
    h: 1.45,
    contact: 1.72,
  });
  set.bind(bowl, bowlSpot.id, bowlSpot.label, [0, 0.56, 0.14], tab.id);

  // 右侧竖直上拉金属铆钉拉条（craft.ts 原生 pull 组件，支持点击+上拉双通道）
  pull(set, tab.id, 1.72, 0.56, true, 'Scoop pumpkin soup');

  const fireSoup = createEffectTrigger(set, 'p2-soup', 0.42);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(tab.id));
    const lift = smoothstep(0.04, 0.96, p);
    const tWave = wave(toddlerSpec.id);
    const bWave = wave(bowlSpot.id);

    fireSoup(open, p);

    // 初态小勺藏于蓝碗后方，上拉后优雅跃出至碗口右前上方(z=0.34+0.34=0.68 > 碗 z=0.52)，完整露出鲜橙笑脸手柄与顶部盛满金汤的银勺斗！
    spoonCarrier.position.set(
      0.04 + 0.34 * lift,
      -0.5 + lift * 1.12 + 0.12 * arc(lift),
      -0.04 + 0.36 * lift,
    );
    spoonCarrier.rotation.z = -0.06 + 0.14 * lift + 0.03 * Math.sin(time * 2.4) * lift;

    const dollopScale = 0.25 + 0.75 * smoothstep(0.12, 0.78, p);
    soupDollop.visible = p > 0.06;
    soupDollop.scale.set(0.78 * dollopScale, 0.6 * dollopScale, 0.025);
    soupGlow.material.opacity = clamp01(0.1 + 0.56 * lift);

    // 浓汤热气袅袅升腾
    steams.forEach((st, i) => {
      const rise = smoothstep(0.18 + i * 0.06, 0.95, p);
      st.visible = rise > 0.02;
      const sx = steamXs[i]!;
      st.position.set(
        sx + 0.07 * Math.sin(time * 1.9 + i * 1.4),
        1.14 + rise * 0.58 + 0.05 * Math.sin(time * 2.2 + i),
        -0.08,
      );
      st.scale.set(0.3 * rise, 0.58 * (0.45 + 0.55 * rise), 0.014);
      st.rotation.z = 0.09 * Math.sin(time * 1.7 + i);
    });

    // 金橙浓汤滴从高举银勺斗下缘自然滴回蓝碗
    drops.forEach((dr, i) => {
      const show = smoothstep(0.38, 0.96, p);
      dr.visible = show > 0.03;
      const [bx, by] = dropCoords[i]!;
      const bob = 0.07 * Math.sin(time * 3.1 + i * 1.8);
      dr.position.set(bx, by - 0.1 * show + bob, 0.36);
      const ds = 0.17 * show;
      dr.scale.set(ds, ds * 1.32, 0.015);
    });

    // 蓝碗随舀汤微微晃动，宝宝开心向前凑近
    bowl.rotation.z = 0.04 * Math.sin(lift * Math.PI * 2) + bWave * 0.09;
    bowl.position.y = bWave * 0.12;
    toddler.position.x = lift * 0.18;
    toddler.position.y = lift * 0.1 + tWave * 0.3;
    toddler.rotation.z = -0.08 * lift + 0.03 * Math.sin(time * 2.2) + tWave * 0.14;
  });
}

// =============================================================================
// PAGE 3 — strawberry-yogurt: Flap(left) 草莓杯盖翻页 + 探勺白酸奶 + 欢跳大草莓
// =============================================================================
function buildStrawberryYogurt(set: Diorama) {
  const flap = set.mech('flap');
  const toddlerSpec = set.spread!.characters[0]!;
  const berrySpot = set.spread!.hotspots[1]!;

  set.card(kitchenBackdrop('snack'), { x: 0, z: -1.82, w: 5.78, h: 2.3, rim: 1, shadow: false });

  // 左前景餐布上的饱满大红草莓（比杯盖更靠前且更靠左，翻盖后彻底零遮挡并高高跳起！）
  const berry = set.card('strawberry', {
    x: -1.68,
    z: 0.88,
    w: 0.86,
    h: 1.12,
    contact: 0.82,
    yaw: 0.14,
  });
  set.bind(berry, berrySpot.id, berrySpot.label, [0, 0.56, 0.1]);

  // 中央草莓花纹酸奶杯 + 左铰链掀盖机关组
  const cupRig = set.hinge(0.16, 0.34, 0.08);

  // 杯后探出舀起酸奶的笑脸橙柄小勺 + 精准盛在顶部银勺斗里的水彩奶油白酸奶团
  const spoonCarrier = pivot(cupRig, 0.16, -0.36, -0.06);
  set.card('spoon-happy', {
    parent: spoonCarrier,
    x: 0.12,
    y: 0.02,
    z: -0.02,
    w: 0.54,
    h: 1.66,
    lean: 0,
    tilt: -0.22,
    duplex: true,
  });
  // spoon-happy 顺时针微倾 -0.22 rad 后顶部银勺斗位于 (0.41, 1.30)
  const yogurtDollop = set.card(makeYogurtDollopCard(), {
    parent: spoonCarrier,
    x: 0.41,
    y: 1.02,
    z: 0.05,
    w: 0.64,
    h: 0.54,
    lean: 0,
    rim: 2,
  });

  // 酸奶杯本体
  set.card('yogurt-cup', {
    parent: cupRig,
    x: 0,
    y: 0,
    z: 0.06,
    w: 1.56,
    h: 1.56,
    lean: -0.05,
    contact: 0,
  });

  // 左铰链红草莓印花圆角杯盖（尺寸精致贴合杯口，向左后上方翻掀露出满杯酸奶且不遮左前大草莓）
  const lid = door(set, cupRig, makeStrawberryLidCard(), {
    x: 0,
    y: 0.84,
    z: 0.17,
    w: 1.24,
    h: 0.86,
    side: -1,
  });

  // 3 枚甜美粉金星芒 + 杯后柔光
  const starPositions: readonly [number, number][] = [
    [-0.56, 1.88],
    [0.14, 2.12],
    [0.72, 1.86],
  ];
  const stars = starPositions.map(([sx, sy], i) =>
    set.card(sparkle(i === 1 ? '#FFD54F' : '#F68D94'), {
      parent: cupRig,
      x: sx,
      y: sy,
      z: 0.18,
      w: 0.24,
      h: 0.24,
      rim: 0,
      shadow: false,
    }),
  );
  const cupGlow = set.tintedGlow(cupRig, 0.08, 1.4, -0.08, 2.05, [
    [0, '#FFFDF7D8'],
    [0.48, '#F6B4B866'],
    [1, '#F6B4B800'],
  ]);

  const handle = set.bind(cupRig, flap.id, 'Strawberry Yogurt Cup', [0, 0.96, 0.22]);

  // 右侧开心品尝宝宝
  const toddler = set.card('toddler-yum', {
    x: 1.72,
    z: 0.14,
    w: -1.58,
    h: 1.78,
    contact: 1.42,
    yaw: -0.1,
  });
  set.bind(toddler, toddlerSpec.id, toddlerSpec.name, [0, 0.96, 0.12]);

  const fireYogurt = createEffectTrigger(set, 'p3-yogurt', 0.42);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(flap.id));
    const openLid = smoothstep(0.05, 0.95, p);
    const bWave = wave(berrySpot.id);
    const tWave = wave(toddlerSpec.id);

    fireYogurt(open, p);

    // 草莓花纹杯盖向左后上方轻盈掀开，既充分暴露杯口又与前景大草莓错开纵深零遮挡
    lid.hinge.rotation.y = -openLid * 2.18;
    lid.hinge.rotation.z = openLid * 0.56;
    handle.anchor.position.x = -0.26 * openLid;

    // 掀盖后小勺稳稳探出杯口，顶部银勺斗盛满水彩奶油白酸奶，橙柄笑脸清晰可见
    const scoop = smoothstep(0.18, 0.96, p);
    spoonCarrier.position.set(
      0.16 - 0.1 * scoop,
      -0.36 + scoop * 0.86 + arc(scoop) * 0.14,
      -0.06 + scoop * 0.18,
    );
    spoonCarrier.rotation.z = 0.14 - scoop * 0.24 + 0.035 * Math.sin(time * 2.5) * scoop;
    const ds = 0.28 + 0.72 * scoop;
    yogurtDollop.visible = p > 0.14;
    yogurtDollop.scale.set(0.64 * ds, 0.54 * ds, 0.025);

    // 左前景大红草莓随掀盖欢快向左上方高跳旋转
    berry.position.x = -0.14 * openLid;
    berry.position.y = 0.48 * openLid + 0.24 * arc(openLid) + bWave * 0.48;
    berry.rotation.y = 0.14 + openLid * Math.PI * 2 + bWave * Math.PI;
    berry.rotation.z = 0.08 * Math.sin(time * 2.4) + 0.12 * Math.sin(openLid * Math.PI);

    // 右侧宝宝开心晃动
    toddler.position.y = openLid * 0.1 + tWave * 0.3;
    toddler.rotation.z = 0.08 * openLid + 0.03 * Math.sin(time * 2) - tWave * 0.15;

    stars.forEach((st, i) => {
      const pop = smoothstep(0.32 + i * 0.07, 0.96, p);
      st.visible = pop > 0.02;
      const s = (0.23 + 0.04 * Math.sin(time * 3.6 + i)) * pop;
      st.scale.set(s, s, 0.012);
      st.position.y = starPositions[i]![1] + 0.16 * pop;
      st.rotation.z = 0.32 * Math.sin(time * 2.4 + i);
    });
    cupGlow.material.opacity = clamp01(0.08 + 0.56 * openLid);
  });
}

// =============================================================================
// PAGE 4 — bubble-bath: Parallel-Box 深水槽涌起三层珠光泡泡山 + 泡泡帽 + 6 枚彩虹浮泡
// =============================================================================
function buildBubbleBath(set: Diorama) {
  const box = set.mech('parallel-box');
  const spoonSpec = set.spread!.characters[0]!;
  const faucetSpot = set.spread!.hotspots[1]!;

  set.card(kitchenBackdrop('sink'), { x: 0, z: -1.82, w: 5.78, h: 2.3, rim: 1, shadow: false });

  // 深水槽中央三层平行四连杆泡泡山（后层 / 中层 / 前右层）
  const bathRig = set.hinge(0.36, 0.44, 0.08);
  const backFoam = set.card('bubble-mound', {
    parent: bathRig,
    x: -0.62,
    y: 0.02,
    z: -0.26,
    w: 1.82,
    h: 1.44,
    lean: -0.05,
  });
  const midFoam = set.card('bubble-mound', {
    parent: bathRig,
    x: 0.36,
    y: 0.02,
    z: -0.04,
    w: 1.98,
    h: 1.56,
    lean: -0.04,
  });
  const frontFoam = set.card('bubble-mound', {
    parent: bathRig,
    x: 0.92,
    y: 0.02,
    z: 0.18,
    w: 1.52,
    h: 1.18,
    lean: -0.03,
  });

  // 深水槽立体搪瓷前挡壁（固定在前侧遮住低伏泡泡，涌起后露出满满蓬松泡泡山）
  set.card(makeSinkFrontWallCard(), {
    parent: bathRig,
    x: -0.2,
    y: 0,
    z: 0.42,
    w: 3.45,
    h: 0.96,
    lean: -0.04,
    rim: 2,
  });

  // 绑定水槽泡泡机关（锚点放在中右 x=0.58，与左侧花脸小勺和右侧水龙头彻底拉开）
  set.bind(bathRig, box.id, 'Soapy Bubble Bath', [0.22, 0.86, 0.24]);

  // 左侧花脸小勺（角色）：初态立于水槽左外上沿 -> 触发后大幅跃入深水槽泡泡中并稳稳戴上泡泡帽！
  const spoonRig = set.hinge(-1.24, 0.44, 0.09);
  const messySpoon = set.card('spoon-messy', {
    parent: spoonRig,
    x: -0.24,
    y: 0.56,
    z: 0,
    w: 1.48,
    h: 1.5,
    lean: -0.05,
    contact: 0,
  });
  const bubbleHat = set.card('bubble-mound', {
    parent: spoonRig,
    x: 0.62,
    y: 1.24,
    z: 0.14,
    w: 0.84,
    h: 0.64,
    lean: 0,
    rim: 2,
  });
  set.bind(spoonRig, spoonSpec.id, spoonSpec.name, [-0.08, 1.08, 0.14], box.id);

  // 6 枚七彩珠光浮泡从水槽涌升飘扬
  const bubbleSpecs: readonly [number, number, number, string][] = [
    [-1.45, 1.48, 0.34, '#C4EBF5'],
    [-0.78, 1.88, 0.42, '#FAD8E6'],
    [-0.08, 2.02, 0.38, '#FDE9B2'],
    [0.54, 1.82, 0.44, '#CBEEDB'],
    [1.14, 1.94, 0.34, '#D6DDF9'],
    [1.48, 1.48, 0.3, '#FADBD2'],
  ];
  const floatBubbles = bubbleSpecs.map(([bx, by, bs, tint]) =>
    set.card(makeRainbowBubbleCard(tint), {
      x: bx,
      y: by,
      z: 0.12,
      w: bs,
      h: bs,
      rim: 0,
      shadow: false,
    }),
  );

  // 右侧厨房水龙头（w 取负值水平镜像，弯口与清澈水流自然朝左落入白色深水槽中！）
  const faucet = set.card('kitchen-faucet', {
    x: 1.82,
    z: 0.16,
    w: -1.36,
    h: 1.86,
    contact: 1.1,
    yaw: -0.08,
  });
  set.bind(faucet, faucetSpot.id, faucetSpot.label, [0, 1.08, 0.12]);

  const bathGlow = set.tintedGlow(bathRig, 0.1, 1.25, -0.08, 2.7, [
    [0, '#FFFFFFD8'],
    [0.5, '#C8EEF568'],
    [1, '#C8EEF500'],
  ]);

  const fireBubbles = createEffectTrigger(set, 'p4-bubbles', 0.42);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(box.id));
    const swell = smoothstep(0.05, 0.96, p);
    const sWave = wave(spoonSpec.id);
    const fWave = wave(faucetSpot.id);

    fireBubbles(open, p);

    // 平行四连杆撑起三层蓬松珠光泡泡山（初态低伏藏槽壁后，终态高高涌满整个水槽！）
    const angle = -0.78 * (1 - swell);
    backFoam.rotation.x = angle * 0.85;
    backFoam.position.set(-0.62 - 0.08 * swell, -0.32 + 0.88 * swell + 0.03 * Math.sin(time * 2.1), -0.26);
    backFoam.scale.set(1.82 * (0.68 + 0.32 * swell), 1.44 * (0.48 + 0.52 * swell), 0.025);

    midFoam.rotation.x = angle * 0.72;
    midFoam.position.set(0.36, -0.34 + 0.96 * swell + 0.04 * Math.sin(time * 2.5 + 1), -0.04 + 0.08 * swell);
    midFoam.scale.set(1.98 * (0.66 + 0.34 * swell), 1.56 * (0.46 + 0.54 * swell), 0.025);

    frontFoam.rotation.x = angle * 0.65;
    frontFoam.position.set(0.92 + 0.06 * swell, -0.28 + 0.78 * swell + 0.03 * Math.cos(time * 2.3), 0.18);
    frontFoam.scale.set(1.52 * (0.68 + 0.32 * swell), 1.18 * (0.5 + 0.5 * swell), 0.025);

    // 花脸小勺从水槽左外高台大幅跃入深水槽泡泡池中（微靠前于中层泡泡山，完整露出鲜橙笑脸）
    const diveX = -0.24 + 0.82 * swell;
    const diveY = 0.56 - 0.44 * swell + 0.54 * arc(swell) + sWave * 0.32;
    messySpoon.position.set(diveX, diveY, 0.22 * swell);
    messySpoon.rotation.z =
      -0.22 * (1 - swell) + 0.24 * Math.sin(swell * Math.PI) + 0.045 * Math.sin(time * 2.6) + sWave * 0.22;

    // 蓬松泡泡白帽稳稳扣在花脸小勺右上橙柄圆顶正上方，绝不遮盖小勺双眼
    const hatPop = smoothstep(0.35, 0.96, p);
    bubbleHat.visible = hatPop > 0.02;
    bubbleHat.position.set(diveX + 0.28, diveY + 1.28 + 0.14 * (1 - hatPop), 0.25);
    const hs = 0.35 + 0.65 * hatPop;
    bubbleHat.scale.set(0.76 * hs, 0.56 * hs, 0.025);
    bubbleHat.rotation.z = 0.05 * Math.sin(time * 2.8) + sWave * 0.14;

    // 6 枚七彩珠光浮泡齐飞
    floatBubbles.forEach((b, i) => {
      const [, , bs] = bubbleSpecs[i]!;
      const rise = smoothstep(0.14 + i * 0.05, 0.94, p);
      b.visible = rise > 0.02;
      b.position.x = 0.09 * Math.sin(time * (1.4 + i * 0.2) + i);
      b.position.y = -0.82 * (1 - rise) + 0.12 * Math.sin(time * 1.9 + i * 1.2);
      const sc = bs * (0.25 + 0.75 * rise);
      b.scale.set(sc, sc, 0.015);
    });

    faucet.rotation.z = -0.06 * fWave;
    bathGlow.material.opacity = clamp01(0.08 + 0.54 * swell);
  });
}

// =============================================================================
// PAGE 5 — sponge-rinse: Wheel 多孔明黄海绵打圈擦洗盘 + 镜像水龙头清流冲净污渍换亮银勺
// =============================================================================
function buildSpongeRinse(set: Diorama) {
  const wheel = set.mech('wheel');
  const spoonSpec = set.spread!.characters[0]!;
  const faucetSpot = set.spread!.hotspots[1]!;

  set.card(kitchenBackdrop('rinse'), { x: 0, z: -1.82, w: 5.78, h: 2.3, rim: 1, shadow: false });

  // 左侧双态小勺：初态花脸(spoon-messy) -> 海绵搓洗冲水后 180° 翻转成洁净亮银(spoon-happy)
  const spoonGroup = set.hinge(-1.34, 0.28, 0.08);
  const messyCard = set.card('spoon-messy', {
    parent: spoonGroup,
    x: 0,
    y: 0.12,
    z: 0,
    w: 1.54,
    h: 1.56,
    lean: -0.04,
    duplex: true,
  });
  const cleanCard = set.card('spoon-happy', {
    parent: spoonGroup,
    x: 0,
    y: 0.06,
    z: 0.02,
    w: 0.68,
    h: 2.16,
    lean: -0.04,
    duplex: true,
  });
  // 洁净星芒（3 枚围绕洗净小勺闪亮）
  const cleanStars = [
    [-0.48, 1.88],
    [0.44, 1.96],
    [0.52, 1.12],
  ].map(([sx, sy]) =>
    set.card(sparkle('#FFF176'), {
      parent: spoonGroup,
      x: sx!,
      y: sy!,
      z: 0.14,
      w: 0.24,
      h: 0.24,
      rim: 0,
      shadow: false,
    }),
  );
  // 柔光放于小勺后方层(z=-0.08)，突出亮银轮廓而不令勺面泛白
  const cleanGlow = set.tintedGlow(spoonGroup, 0, 1.24, -0.08, 2.2, [
    [0, '#FFFCE8CC'],
    [0.45, '#9CE4F566'],
    [1, '#9CE4F500'],
  ]);
  set.bind(spoonGroup, spoonSpec.id, spoonSpec.name, [0, 1.04, 0.16]);

  // 中央偏右：多孔明黄海绵打圈擦洗转盘（wheel，spin-wheel 任务）
  const wheelFrame = set.hinge(0.24, 0.56, 0.08, 0.96);
  const wheelHub = pivot(wheelFrame, 0, 0, 0);
  set.card(makeSpongeWheelDiscCard(), {
    parent: wheelHub,
    x: 0,
    y: -0.92,
    z: 0,
    w: 1.84,
    h: 1.84,
    lean: 0,
    rim: 2,
  });
  // 偏心铆接在擦洗盘上的多孔明黄软海绵
  const spongePivot = pivot(wheelHub, 0.42, 0.36, 0.08);
  const spongeCard = set.card('yellow-sponge', {
    parent: spongePivot,
    x: 0,
    y: -0.44,
    z: 0,
    w: 1.02,
    h: 0.88,
    lean: 0,
    rim: 2,
  });
  // 转盘外缘 2 朵迷你泡泡装饰（随洗净逐渐退散）
  const sudsPrint = makeRainbowBubbleCard('#D8F2F8');
  const scrubSuds = [
    [-0.58, -0.42],
    [-0.44, 0.52],
  ].map(([bx, by]) =>
    set.card(sudsPrint, {
      parent: wheelHub,
      x: bx!,
      y: by!,
      z: 0.05,
      w: 0.34,
      h: 0.34,
      rim: 0,
      shadow: false,
    }),
  );
  set.bind(wheelFrame, wheel.id, 'Yellow Bath Sponge', [0, -0.06, 0.16]);

  // 右侧复古弯颈厨房水龙头（水平镜像 w<0，弯口与自带原画清流自然朝左倾泻入水槽，杜绝双水流错位！）
  const faucetGroup = set.hinge(1.72, -0.18, 0.07);
  set.card('kitchen-faucet', {
    parent: faucetGroup,
    x: 0,
    y: 0.12,
    z: 0,
    w: -1.56,
    h: 2.14,
    lean: -0.04,
  });
  // 精准对齐镜像后左侧出水口下方的清澈飞溅水珠与柔亮水雾光晕
  const rinseGlow = set.tintedGlow(faucetGroup, -0.52, 0.88, -0.06, 1.95, [
    [0, '#E8FAFFCC'],
    [0.5, '#84C5DF66'],
    [1, '#84C5DF00'],
  ]);
  const dropPrint = makeWaterDropCard();
  const rinseDropCoords: readonly [number, number][] = [
    [-0.78, 0.36],
    [-0.54, 0.68],
    [-0.32, 0.42],
    [-0.86, 0.94],
    [-0.48, 1.18],
  ];
  const rinseDrops = rinseDropCoords.map(([dx, dy]) =>
    set.card(dropPrint, {
      parent: faucetGroup,
      x: dx,
      y: dy,
      z: 0.16,
      w: 0.22,
      h: 0.28,
      rim: 0,
      shadow: false,
    }),
  );
  set.bind(faucetGroup, faucetSpot.id, faucetSpot.label, [0, 1.32, 0.12], wheel.id);

  const fireScrub = createEffectTrigger(set, 'p5-scrub', 0.25);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(wheel.id));
    const sWave = wave(spoonSpec.id);
    const fWave = wave(faucetSpot.id);

    fireScrub(open, p);

    // 转盘旋转带动明黄海绵大圈擦洗（半转任务推进至 1 时旋转 1.25 圈，呈现饱满打圈擦洗视觉）
    const spinAngle = -p * Math.PI * 2.5;
    wheelHub.rotation.z = spinAngle;
    // 抵消部分自转使多孔海绵始终保持俏皮立体姿态
    spongePivot.rotation.z = -spinAngle * 0.72 + 0.18 * Math.sin(p * Math.PI * 6 + time * 3.2);
    spongeCard.position.y = -0.44 + 0.05 * Math.sin(p * Math.PI * 8);

    // 随冲洗进程泡沫渍渐散，水龙头出水口水花与清雾欢快闪烁
    const rinse = smoothstep(0.15, 0.92, p);
    scrubSuds.forEach((sb, i) => {
      const fade = clamp01(1 - smoothstep(0.55, 0.98, p));
      sb.visible = fade > 0.04;
      const sc = 0.34 * (0.4 + 0.6 * fade);
      sb.scale.set(sc, sc, 0.015);
      sb.rotation.z = 0.3 * Math.sin(time * 2 + i);
    });

    rinseGlow.material.opacity = clamp01(0.1 + 0.66 * rinse);

    rinseDrops.forEach((dr, i) => {
      const pop = smoothstep(0.18 + i * 0.06, 0.94, p);
      dr.visible = pop > 0.02;
      const [bx, by] = rinseDropCoords[i]!;
      dr.position.set(
        bx - 0.16 * pop,
        by + 0.2 * arc(pop) + 0.08 * Math.sin(time * 4.5 + i),
        0.16,
      );
      const ds = 0.22 * pop;
      dr.scale.set(ds, ds * 1.3, 0.014);
    });

    // 小勺双面 180° 翻转蜕变：花脸 -> 洁净亮银！
    const flip = smoothstep(0.28, 0.88, p);
    const isClean = flip >= 0.5;
    messyCard.visible = !isClean;
    cleanCard.visible = isClean;
    messyCard.rotation.y = Math.PI * flip;
    messyCard.rotation.z = 0.12 * Math.sin(p * Math.PI * 6) + sWave * 0.16;
    cleanCard.rotation.y = Math.PI * (flip - 1) + 0.08 * Math.sin(time * 2.1);
    cleanCard.rotation.z = 0.06 * Math.sin(time * 2.4) + sWave * 0.22;
    cleanCard.position.y = 0.08 + 0.18 * arc(flip) + sWave * 0.32;

    const shine = smoothstep(0.58, 0.98, p);
    cleanStars.forEach((st, i) => {
      st.visible = shine > 0.02;
      const sz = (0.24 + 0.05 * Math.sin(time * 4 + i * 1.8)) * shine;
      st.scale.set(sz, sz, 0.012);
      st.rotation.z = 0.3 * Math.sin(time * 2.5 + i);
    });
    cleanGlow.material.opacity = clamp01(0.06 + 0.52 * shine);
    faucetGroup.rotation.z = -0.05 * fWave;
  });
}

// =============================================================================
// PAGE 6 — shiny-mirror: Flap(top) 拂散巨型银勺背水汽翻页清晰映出宝宝大笑脸 + 星芒环绕
// =============================================================================
function buildShinyMirror(set: Diorama) {
  const flap = set.mech('flap');
  const toddlerSpec = set.spread!.characters[0]!;
  const spongeSpot = set.spread!.hotspots[1]!;

  set.card(kitchenBackdrop('sunlit'), { x: 0, z: -1.82, w: 5.78, h: 2.3, rim: 1, shadow: false });

  // 左侧大笑挥手的宝宝（仿佛玩躲猫猫看到亮勺里的自己）
  const toddler = set.card('toddler-wave', {
    x: -1.62,
    z: 0.34,
    w: 1.64,
    h: 1.78,
    contact: 1.48,
    yaw: 0.12,
  });
  set.bind(toddler, toddlerSpec.id, toddlerSpec.name, [0, 0.98, 0.12]);

  // 中央舞台视觉绝对焦点：巨型竖立魔镜银勺（勺斗清晰映出黑发齐刘海黄围兜宝宝大笑脸）
  const mirrorGroup = set.hinge(0.08, 0.22, 0.07);
  const mirrorSpoon = set.card('spoon-mirror', {
    parent: mirrorGroup,
    x: 0,
    y: 0.04,
    z: 0,
    w: 1.12,
    h: 2.52,
    lean: -0.04,
    duplex: true,
    contact: 0,
  });

  // 顶部铰链珠光水汽云雾折页：精准覆住上方银勺镜面、完整露出下方鲜橙笑脸手柄，触动后向上翩然翻散！
  const mistPivot = pivot(mirrorGroup, 0, 2.52, 0.18);
  const mistFlap = set.card(makeSteamMistFlapCard(), {
    parent: mistPivot,
    x: 0,
    y: -1.24,
    z: 0,
    w: 1.46,
    h: 1.28,
    lean: 0,
    rim: 1,
    duplex: true,
  });

  // 6 枚环绕巨型银勺斗的金黄/珠白璀璨星芒
  const starCoords: readonly [number, number, string][] = [
    [-0.86, 2.28, '#FFD54F'],
    [0.86, 2.28, '#FFD54F'],
    [-0.98, 1.54, '#FFF6B8'],
    [0.98, 1.54, '#FFF6B8'],
    [-0.72, 0.88, '#F6B930'],
    [0.72, 0.88, '#F6B930'],
  ];
  const stars = starCoords.map(([sx, sy, col]) =>
    set.card(sparkle(col), {
      parent: mirrorGroup,
      x: sx,
      y: sy,
      z: 0.14,
      w: 0.28,
      h: 0.28,
      rim: 0,
      shadow: false,
    }),
  );

  const mirrorGlow = set.tintedGlow(mirrorGroup, 0, 1.58, -0.06, 3.05, [
    [0, '#FFFDF0EA'],
    [0.42, '#FFD54F7A'],
    [1, '#FFD54F00'],
  ]);

  set.bind(mirrorGroup, flap.id, 'Shiny Mirror Spoon', [0, 1.42, 0.24]);

  // 右侧洗完澡休憩的干净海绵（副热区）与柔和泡泡余韵
  const restBubbles = set.card('bubble-mound', {
    x: 1.92,
    z: -0.24,
    w: 1.08,
    h: 0.85,
    contact: 0.95,
    yaw: -0.12,
  });
  const cleanSponge = set.card('yellow-sponge', {
    x: 1.66,
    z: 0.66,
    w: 0.82,
    h: 0.71,
    contact: 0.78,
    yaw: -0.14,
  });
  set.bind(cleanSponge, spongeSpot.id, spongeSpot.label, [0, 0.44, 0.1], flap.id);

  const fireMirror = createEffectTrigger(set, 'p6-mirror', 0.42);

  set.update(({ time, value, wave, open }) => {
    const p = clamp01(value(flap.id));
    const reveal = smoothstep(0.05, 0.94, p);
    const tWave = wave(toddlerSpec.id);
    const spWave = wave(spongeSpot.id);

    fireMirror(open, p);

    // 珠光水汽云雾折页向上翻开并轻盈收拢退散，彻底亮出宝宝清晰大笑脸
    mistPivot.rotation.x = -reveal * 2.45;
    mistPivot.position.y = 2.52 + reveal * 0.34;
    const mistScale = clamp01(1 - smoothstep(0.68, 0.98, p));
    mistFlap.visible = mistScale > 0.03;
    mistFlap.scale.set(1.46 * (0.25 + 0.75 * mistScale), 1.28 * (0.25 + 0.75 * mistScale), 0.02);

    // 巨型银勺骄傲闪耀轻扬
    mirrorSpoon.position.y = 0.04 + reveal * 0.14 + 0.03 * Math.sin(time * 2.1);
    mirrorSpoon.rotation.y = 0.09 * Math.sin(time * 1.7) * reveal;
    mirrorSpoon.rotation.z = 0.04 * Math.sin(time * 2.3) * reveal;

    // 宝宝惊喜弹跳挥手
    toddler.position.x = reveal * 0.18;
    toddler.position.y = reveal * 0.16 + 0.18 * arc(reveal) + tWave * 0.34;
    toddler.rotation.z = -0.1 * reveal + 0.03 * Math.sin(time * 2.2) + tWave * 0.16;

    // 6 枚璀璨星芒放射绽放 + 明媚暖金光晕
    stars.forEach((st, i) => {
      const [bx, by] = starCoords[i]!;
      const bloom = smoothstep(0.2 + i * 0.05, 0.95, p);
      st.visible = bloom > 0.02;
      const sz = (0.27 + 0.06 * Math.sin(time * 4.2 + i * 1.1)) * bloom;
      st.scale.set(sz, sz, 0.012);
      st.position.set(bx * (0.55 + 0.45 * bloom), by + 0.1 * bloom, 0.14);
      st.rotation.z = 0.38 * Math.sin(time * 2.4 + i) + bloom * 0.5;
    });
    mirrorGlow.material.opacity = clamp01(0.08 + 0.72 * reveal);

    // 干净海绵与泡泡轻快呼吸
    cleanSponge.position.y = spWave * 0.3;
    cleanSponge.rotation.z = 0.04 * Math.sin(time * 2) + spWave * 0.22;
    restBubbles.position.y = 0.03 * Math.sin(time * 1.8);
  });
}

/** 构造各页专属手绘纸艺书页底图（与原画色板及各场景厨具环境一一对应） */
function paintSpreadGround(ctx: PaperContext, index: number) {
  if (index === -1) {
    drawLightWoodTable(ctx, 101);
    drawBlueCheckCloth(ctx, 768, 635, 920, 460, 44, -0.045);
    return;
  }
  switch (index) {
    case 0:
      drawLightWoodTable(ctx, 111);
      drawBlueCheckCloth(ctx, 885, 620, 760, 430, 42, 0.03);
      break;
    case 1:
      drawLightWoodTable(ctx, 222);
      // 暖橙圆形桌垫托起蓝印花南瓜汤碗
      ctx.save();
      ctx.fillStyle = '#F6D39A';
      ctx.beginPath();
      ctx.ellipse(750, 625, 360, 175, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#EA940788';
      ctx.lineWidth = 8;
      ctx.setLineDash([16, 10]);
      ctx.stroke();
      ctx.restore();
      break;
    case 2:
      drawLightWoodTable(ctx, 333);
      drawBlueCheckCloth(ctx, 645, 630, 960, 470, 44, -0.025);
      break;
    case 3:
      drawSinkCounterGround(ctx, 444, false);
      break;
    case 4:
      drawSinkCounterGround(ctx, 555, true);
      break;
    default:
      drawMirrorTowelGround(ctx);
      break;
  }
}

/** 根据页码分发 7 个独立精雕 3D 温馨厨房场景 */
function buildSceneByIndex(set: Diorama, index: number, spread?: SpreadSpec) {
  if (index === -1 || !spread) {
    buildCover(set);
    return;
  }
  const byId: Record<string, (d: Diorama) => void> = {
    'hello-spoon': buildHelloSpoon,
    'pumpkin-soup': buildPumpkinSoup,
    'strawberry-yogurt': buildStrawberryYogurt,
    'bubble-bath': buildBubbleBath,
    'sponge-rinse': buildSpongeRinse,
    'shiny-mirror': buildShinyMirror,
  };
  const fn =
    byId[spread.id] ??
    [
      buildHelloSpoon,
      buildPumpkinSoup,
      buildStrawberryYogurt,
      buildBubbleBath,
      buildSpongeRinse,
      buildShinyMirror,
    ][index % 6]!;
  fn(set);
}

/** 《A Bath for Little Spoon》（spoon-in-the-bath）完整 3D 机关书插件模块 */
export const spoonInTheBath: BookStageModule = {
  slug: 'spoon-in-the-bath',
  sheets: BOOK_SHEETS,
  atlas: BOOK_ATLAS,
  bindingTheme: {
    boardDark: '#4D6753',
    boardMid: '#7B9B7E',
    boardLight: '#9AB89B',
    ribbon: '#F2741C',
  },
  audio: defaultBookAudio('spoon-in-the-bath'),
  planSpread(manifest: BookManifest, index: number) {
    const spread = index >= 0 ? manifest.spreads[index] : undefined;
    const lighting =
      index === 3 || index === 4
        ? LIGHTING_BATH
        : index === 5
          ? LIGHTING_MIRROR
          : LIGHTING_KITCHEN;
    return {
      floor: 'home',
      sheets: Object.keys(BOOK_SHEETS),
      customEnvironment: true,
      lighting,
      groundBorder: GROUND_BORDER,
      paintGround: paintSpreadGround,
      spread,
      build(set) {
        buildSceneByIndex(set, index, spread);
      },
    };
  },
  getCharacterDialogue(characterId: string, spreadIndex: number) {
    // 精确对齐 apps/web/public/stage-books/spoon-in-the-bath/voice.json dialogues[]，零偏移命中语音雪碧图
    if (characterId.includes('toddler')) {
      return {
        line: 'Peek-a-boo! Look how shiny you are!',
        sfx: 'char-sfx',
      };
    }
    if (spreadIndex <= 2) {
      return {
        line: 'Hello, friend! Ready for yummy pumpkin soup?',
        sfx: 'char-sfx',
      };
    }
    return {
      line: 'Bubble bath time! Scrub my shiny silver face!',
      sfx: 'char-sfx',
    };
  },
};
