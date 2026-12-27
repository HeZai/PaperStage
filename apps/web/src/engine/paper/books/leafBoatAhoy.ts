import * as THREE from 'three/src/Three.Core.js';
import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import atlasJson from '../../../../public/paper/books/leaf-boat-ahoy/atlas.json';
import { clamp01, smoothstep } from '../../pageCurve.ts';
import { paint, pigment, release, type PaperContext, type Print } from '../art.ts';
import {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type BookLighting,
  type BookStageModule,
} from '../bookTypes.ts';
import { pivot, sparkle } from '../craft.ts';
import type { Diorama } from '../diorama.ts';
import { arc, hop } from '../motion.ts';
import {
  grain,
  impastoStrokes,
  randomSource,
  skyBackdrop,
  watercolorWash,
  waterRipples,
} from '../paint.ts';
import { pageY } from '../volume.ts';

/** 本书已过审图集的全部 12 个原画风透明纸艺精灵键 */
type LeafSprite = keyof typeof atlasJson.sprites;

/** 根据图集真实宽高比按目标宽度换算精确 (w, h)，保证原画造型零畸变 */
function sizeByW(key: LeafSprite, w: number): { w: number; h: number } {
  const aspect = atlasJson.sprites[key].aspect;
  return { w, h: +(Math.abs(w) / aspect).toFixed(3) };
}

/** 根据图集真实宽高比按目标高度换算精确 (w, h) */
function sizeByH(key: LeafSprite, h: number): { w: number; h: number } {
  const aspect = atlasJson.sprites[key].aspect;
  return { w: +(Math.abs(h) * aspect).toFixed(3), h };
}

/**
 * 为机关进度建立一次性专属音效边沿触发器：
 * 仅在 open === 1 且跨越阈值时调用 set.emitEffect(sfxId)，绝不影响任何 3D 变换矩阵，确保严格无状态确定性。
 */
function createEffectTrigger(set: Diorama, sfxId: string, threshold = 0.45) {
  let fired = false;
  return (progress: number, open: number) => {
    if (progress >= threshold && !fired) {
      fired = true;
      if (open >= 0.99) set.emitEffect(sfxId);
    } else if (progress < threshold * 0.45) {
      fired = false;
    }
  };
}

/**
 * 创建真 Alpha 透明平面贴片（不走模切纸底混色，适合水面涟漪波纹与晴空微风丝带）：
 * 所有 Geometry / Material / Texture 均托管给 set.keep()，确保 dispose() 零显存泄漏。
 */
function transparentLayer(
  set: Diorama,
  print: Print,
  opts: {
    parent?: THREE.Object3D;
    x: number;
    y?: number;
    z: number;
    w: number;
    h: number;
    lean?: number;
    opacity?: number;
  },
) {
  const hasCanvas = Boolean(set.ground.image);
  const tex = set.keep(hasCanvas ? pigment(print.image) : new THREE.Texture());
  if (hasCanvas) set.keep({ dispose: () => release(print.image) });
  const mat = set.keep(
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: opts.opacity ?? 0.9,
      side: THREE.DoubleSide,
    }),
  );
  const geo = set.keep(new THREE.PlaneGeometry(1, 1));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(opts.w, opts.h, 1);
  mesh.rotation.x = opts.lean ?? 0;
  mesh.raycast = () => {};
  if (opts.parent) {
    mesh.position.set(opts.x, opts.y ?? 0, opts.z);
    opts.parent.add(mesh);
  } else {
    const holder = set.hinge(opts.x, opts.z, 0.14, opts.y);
    holder.add(mesh);
  }
  return mesh;
}

/** 绘制全书 7 个场景差异化的翡翠微距荷塘池面底图（忠实 #12 翡翠色板与厚涂水纹） */
function paintPondGround(c: PaperContext, pageIndex: number) {
  const palettes: Record<number, readonly string[]> = {
    [-1]: ['#537F71', '#427060', '#33614F', '#274E40'],
    0: ['#5A8674', '#467463', '#33614F', '#284D3F'],
    1: ['#5E8D7C', '#4B7B6B', '#356654', '#264E40'],
    2: ['#4E7A6D', '#3D6A5C', '#2E584A', '#203E35'],
    3: ['#568373', '#447261', '#33614F', '#264A3D'],
    4: ['#5D8F7F', '#477969', '#346453', '#274F41'],
    5: ['#638E79', '#4A7966', '#366452', '#2B5343'],
  };
  const colors = palettes[pageIndex] ?? palettes[-1]!;
  watercolorWash(c, 0, 0, 1536, 1024, colors, 200 + (pageIndex + 2) * 37);

  // 厚涂荷塘池水光斑与微距水面柔焦笔触
  impastoStrokes(
    c,
    0,
    0,
    1536,
    1024,
    ['#6EA18F', '#33614F', '#86B39A', '#202A25', '#B0BA84'],
    320,
    410 + (pageIndex + 2) * 29,
    0,
    false,
  );

  // 叠加碎银/浅翠水面波光（P3 静水页刻意克制波纹，凸显镜面质感）
  const rippleCount = pageIndex === 2 ? 48 : pageIndex === 4 ? 190 : 125;
  waterRipples(
    c,
    40,
    90,
    1456,
    860,
    pageIndex === 5 ? '#FFEAB8' : '#E7F7EE',
    '#1F3D33',
    rippleCount,
    530 + (pageIndex + 2) * 41,
  );

  c.save();
  // 每页池底的叙事性水彩光影焦点
  if (pageIndex === -1 || pageIndex === 0) {
    const bank = c.createRadialGradient(240, 620, 40, 260, 620, 380);
    bank.addColorStop(0, '#284534bb');
    bank.addColorStop(0.65, '#335B4755');
    bank.addColorStop(1, '#335B4700');
    c.fillStyle = bank;
    c.fillRect(0, 180, 720, 820);

    c.strokeStyle = '#DFF4E878';
    c.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.ellipse(pageIndex === 0 ? 1000 : 768, 635, 145 + i * 62, 48 + i * 20, 0, 0, Math.PI * 2);
      c.stroke();
    }
  } else if (pageIndex === 1) {
    c.strokeStyle = '#E6F9EE88';
    c.lineWidth = 5;
    c.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const y = 410 + i * 76;
      c.beginPath();
      c.moveTo(140 + i * 35, y);
      c.bezierCurveTo(520, y - 24, 960, y + 26, 1370 - i * 20, y - 8);
      c.stroke();
    }
  } else if (pageIndex === 2) {
    const mirror = c.createRadialGradient(710, 680, 30, 710, 680, 320);
    mirror.addColorStop(0, '#B9E3D888');
    mirror.addColorStop(0.55, '#68A39452');
    mirror.addColorStop(1, '#33614F00');
    c.fillStyle = mirror;
    c.beginPath();
    c.ellipse(710, 680, 340, 190, 0, 0, Math.PI * 2);
    c.fill();
  } else if (pageIndex === 3) {
    c.strokeStyle = '#E2F6EB7A';
    c.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.ellipse(1060, 640, 115 + i * 50, 44 + i * 20, -0.15, 0, Math.PI * 2);
      c.stroke();
    }
  } else if (pageIndex === 4) {
    c.strokeStyle = '#F2FBF798';
    c.lineWidth = 7;
    c.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      c.moveTo(640 - i * 48, 595);
      c.quadraticCurveTo(380 - i * 36, 510 - i * 34, 150, 445 - i * 38);
      c.stroke();
      c.beginPath();
      c.moveTo(640 - i * 48, 635);
      c.quadraticCurveTo(390 - i * 36, 725 + i * 34, 165, 795 + i * 36);
      c.stroke();
    }
  } else if (pageIndex === 5) {
    const aura = c.createRadialGradient(810, 500, 45, 810, 500, 520);
    aura.addColorStop(0, '#FFE48E82');
    aura.addColorStop(0.42, '#F68BAD44');
    aura.addColorStop(1, '#33614F00');
    c.fillStyle = aura;
    c.fillRect(180, 40, 1240, 920);
  }
  c.restore();
}

/** 构造贴水面低机位虚化荷塘拱形天幕（浅景深光斑、晴空与远景巨叶剪影） */
function pondBackdrop(variant: 'bright' | 'breeze' | 'still' | 'bloom') {
  const gradients: Record<typeof variant, readonly string[]> = {
    bright: ['#1F93D9', '#6BB5C7', '#A5C199', '#537F71'],
    breeze: ['#2198DC', '#7CC2D4', '#B7CA96', '#5A8777'],
    still: ['#2E7EA8', '#689EA8', '#89AC93', '#3E6B5B'],
    bloom: ['#2D97D6', '#8FC4C2', '#D8C89C', '#5D8772'],
  };
  return skyBackdrop(gradients[variant], (c, w, h) => {
    const rand = randomSource(variant === 'bloom' ? 809 : variant === 'still' ? 719 : 607);
    for (let i = 0; i < 24; i++) {
      const bx = rand() * w;
      const by = h * (0.32 + rand() * 0.62);
      const r = 24 + rand() * 72;
      const g = c.createRadialGradient(bx, by, r * 0.1, bx, by, r);
      const col =
        variant === 'bloom' && i % 3 === 0
          ? '#FFD7A4'
          : i % 2 === 0
            ? '#DFF2C8'
            : '#B0BA84';
      g.addColorStop(0, col);
      g.addColorStop(1, 'transparent');
      c.save();
      c.globalAlpha = 0.22 + rand() * 0.18;
      c.fillStyle = g;
      c.beginPath();
      c.arc(bx, by, r, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    c.save();
    for (const [lx, ly, rx, ry, col] of [
      [145, 392, 168, 56, '#48765F99'],
      [340, 425, 195, 58, '#3B6854B0'],
      [795, 412, 205, 62, '#4A7A61A8'],
      [975, 388, 165, 52, '#3D6A56B4'],
    ] as const) {
      c.strokeStyle = '#365D4AA8';
      c.lineWidth = 10;
      c.beginPath();
      c.moveTo(lx, h + 10);
      c.quadraticCurveTo(lx - 18, (ly + h) * 0.5, lx, ly);
      c.stroke();

      c.fillStyle = col;
      c.beginPath();
      c.ellipse(lx, ly, rx, ry, 0.04, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = '#B0BA8444';
      c.beginPath();
      c.ellipse(lx - rx * 0.12, ly - ry * 0.16, rx * 0.68, ry * 0.42, 0.04, 0, Math.PI * 2);
      c.fill();
    }

    if (variant === 'bloom') {
      const sun = c.createRadialGradient(w * 0.52, h * 0.22, 12, w * 0.52, h * 0.35, 380);
      sun.addColorStop(0, '#FFF5C4A0');
      sun.addColorStop(0.5, '#F8CE8840');
      sun.addColorStop(1, '#F8CE8800');
      c.fillStyle = sun;
      c.fillRect(0, 0, w, h);
    }
    c.restore();
  });
}

/** 绘制真透明水面翡翠银白涟漪圈贴图（配合 transparentLayer，绝无实心白纸块） */
function rippleRingPrint(strokeHex = '#E8FBF3', ringCount = 3) {
  return paint(320, 160, (c) => {
    c.save();
    c.translate(160, 80);
    for (let i = 0; i < ringCount; i++) {
      const ratio = 1 - i * 0.28;
      c.strokeStyle = strokeHex;
      c.globalAlpha = i === 0 ? 0.85 : i === 1 ? 0.62 : 0.42;
      c.lineWidth = i === 0 ? 6 : 4;
      c.beginPath();
      c.ellipse(0, 0, 146 * ratio, 66 * ratio, 0, 0, Math.PI * 2);
      c.stroke();
    }
    // 水波高光断弧增加微距厚涂感
    c.globalAlpha = 0.92;
    c.strokeStyle = '#FFFFFF';
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.beginPath();
    c.ellipse(0, 0, 118, 52, 0, -0.55, 0.45);
    c.stroke();
    c.beginPath();
    c.ellipse(0, 0, 118, 52, 0, Math.PI - 0.5, Math.PI + 0.45);
    c.stroke();
    c.restore();
  });
}

/** 绘制真透明微风轻丝贴图（纤细柔美水彩笔触，零粗硬矢量感） */
function softBreezePrint() {
  return paint(320, 90, (c) => {
    c.save();
    c.lineCap = 'round';
    for (const [yOff, alpha, lw] of [
      [0, 0.72, 6],
      [18, 0.46, 4],
    ] as const) {
      const grad = c.createLinearGradient(16, 0, 304, 0);
      grad.addColorStop(0, 'rgba(235, 252, 246, 0)');
      grad.addColorStop(0.25, `rgba(240, 255, 249, ${alpha})`);
      grad.addColorStop(0.75, `rgba(218, 246, 236, ${alpha})`);
      grad.addColorStop(1, 'rgba(235, 252, 246, 0)');
      c.strokeStyle = grad;
      c.lineWidth = lw;
      c.beginPath();
      c.moveTo(16, 46 + yOff);
      c.bezierCurveTo(96, 24 + yOff, 206, 66 + yOff, 304, 34 + yOff);
      c.stroke();
    }
    c.restore();
  });
}

/** 绘制水彩柔光折射露珠纸片 */
function waterDropletPrint(tint = '#BCEEF0') {
  return paint(96, 128, (c) => {
    const g = c.createRadialGradient(38, 66, 6, 48, 76, 40);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.42, tint);
    g.addColorStop(0.85, '#599BA0');
    g.addColorStop(1, '#3A7478');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(48, 12);
    c.bezierCurveTo(75, 52, 82, 82, 69, 102);
    c.arc(48, 86, 27, 0.35, Math.PI - 0.35);
    c.bezierCurveTo(14, 82, 21, 52, 48, 12);
    c.closePath();
    c.fill();
    c.fillStyle = '#FFFFFFEE';
    c.beginPath();
    c.ellipse(37, 68, 7, 13, -0.32, 0, Math.PI * 2);
    c.fill();
    grain(c, 0.04);
  });
}

/** 绘制 P1 叶船底隐藏式 V-fold 弹性折纸底座（矮宽托槽，绝不刺穿叶船后背） */
function vFoldCradlePrint() {
  return paint(300, 96, (c) => {
    const g = c.createLinearGradient(0, 12, 0, 90);
    g.addColorStop(0, '#7AA346');
    g.addColorStop(1, '#3A6B52');
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(14, 16, 272, 72, 24);
    c.fill();
    c.strokeStyle = '#244A3B';
    c.lineWidth = 6;
    c.stroke();
    c.strokeStyle = '#C7DF9B';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(46, 52);
    c.lineTo(150, 28);
    c.lineTo(254, 52);
    c.stroke();
    grain(c, 0.05);
  });
}

/** 绘制 P2 荷塘莲茎风格水平滑槽（Pull-Tab 导轨） */
function pondSliderRailPrint() {
  return paint(520, 138, (c) => {
    c.beginPath();
    c.roundRect(6, 6, 508, 126, 62);
    c.clip();
    const g = c.createLinearGradient(0, 0, 0, 138);
    g.addColorStop(0, '#6A9C7E');
    g.addColorStop(0.55, '#4A7E66');
    g.addColorStop(1, '#2E5947');
    c.fillStyle = g;
    c.fillRect(0, 0, 520, 138);
    c.lineWidth = 10;
    c.strokeStyle = '#E8F2D6';
    c.stroke();
    c.beginPath();
    c.roundRect(48, 38, 424, 62, 31);
    c.fillStyle = '#203E34';
    c.fill();
    c.strokeStyle = '#90BA38';
    c.lineWidth = 4;
    c.stroke();
    c.strokeStyle = '#D7F1DFAA';
    c.lineWidth = 4;
    c.setLineDash([14, 12]);
    c.beginPath();
    c.moveTo(86, 69);
    c.lineTo(434, 69);
    c.stroke();
    grain(c, 0.05);
  });
}

/** 绘制 P2 亮金莲子红帽箭头拉钮 */
function pondSliderKnobPrint() {
  return paint(230, 210, (c) => {
    const g = c.createLinearGradient(0, 8, 0, 202);
    g.addColorStop(0, '#FFE07A');
    g.addColorStop(0.58, '#F0B437');
    g.addColorStop(1, '#C97F1E');
    c.beginPath();
    c.roundRect(10, 10, 210, 190, 74);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#26493B';
    c.lineWidth = 10;
    c.stroke();
    c.strokeStyle = '#FFF9DF';
    c.lineWidth = 4;
    c.setLineDash([9, 8]);
    c.beginPath();
    c.roundRect(26, 26, 178, 158, 58);
    c.stroke();
    c.setLineDash([]);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.lineWidth = 20;
    c.strokeStyle = '#B82B25';
    c.beginPath();
    c.moveTo(72, 105);
    c.lineTo(156, 105);
    c.moveTo(122, 68);
    c.lineTo(160, 105);
    c.lineTo(122, 142);
    c.stroke();
    grain(c, 0.05);
  });
}

/** 绘制 P3 平贴水面的翡翠银镜底框（含斜向柔和银光） */
function waterMirrorPoolPrint() {
  return paint(460, 310, (c) => {
    c.beginPath();
    c.roundRect(10, 10, 440, 290, 44);
    const g = c.createRadialGradient(230, 145, 24, 230, 155, 235);
    g.addColorStop(0, '#C2EAE0');
    g.addColorStop(0.56, '#70AAA0');
    g.addColorStop(1, '#2D584B');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#E8F4E2';
    c.lineWidth = 12;
    c.stroke();
    c.save();
    c.clip();
    c.fillStyle = '#FFFFFF3A';
    c.beginPath();
    c.moveTo(55, 0);
    c.lineTo(145, 0);
    c.lineTo(310, 310);
    c.lineTo(220, 310);
    c.closePath();
    c.fill();
    c.fillStyle = '#FFFFFF26';
    c.beginPath();
    c.moveTo(200, 0);
    c.lineTo(240, 0);
    c.lineTo(405, 310);
    c.lineTo(365, 310);
    c.closePath();
    c.fill();
    c.restore();
    grain(c, 0.04);
  });
}

/** 绘制 P3 左铰链水面镜影翻折窗盖板（右侧带金色小翻页拉耳） */
function waterMirrorFlapPrint() {
  return paint(460, 310, (c) => {
    c.beginPath();
    c.roundRect(10, 10, 440, 290, 44);
    const g = c.createLinearGradient(0, 10, 0, 300);
    g.addColorStop(0, '#5B8F7E');
    g.addColorStop(0.5, '#437364');
    g.addColorStop(1, '#2E594C');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#D2E9D5';
    c.lineWidth = 10;
    c.stroke();
    c.strokeStyle = '#E9F7F0BB';
    c.lineWidth = 5;
    c.setLineDash([12, 10]);
    c.beginPath();
    c.roundRect(28, 28, 404, 254, 30);
    c.stroke();
    c.setLineDash([]);

    c.lineCap = 'round';
    for (const [x, y, span] of [
      [145, 100, 115],
      [295, 125, 105],
      [215, 175, 155],
      [165, 224, 120],
      [295, 222, 90],
    ] as const) {
      c.strokeStyle = '#DFF7ECAA';
      c.lineWidth = 7;
      c.beginPath();
      c.moveTo(x - span * 0.5, y);
      c.quadraticCurveTo(x, y - 10, x + span * 0.5, y);
      c.stroke();
    }
    // 右缘金色翻页拉扣圆点（提示向左翻开）
    c.fillStyle = '#F0B437';
    c.beginPath();
    c.arc(392, 155, 24, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#FFF9DF';
    c.lineWidth = 5;
    c.stroke();
    grain(c, 0.05);
  });
}

/** 绘制 P4 平行四连杆翠绿莲茎支臂（精确上下两枚铆钉圆心） */
function lotusStrutPrint() {
  return paint(84, 280, (c) => {
    c.beginPath();
    c.roundRect(14, 10, 56, 260, 28);
    const g = c.createLinearGradient(14, 0, 70, 0);
    g.addColorStop(0, '#588233');
    g.addColorStop(0.5, '#90BA38');
    g.addColorStop(1, '#4C7430');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#26493B';
    c.lineWidth = 6;
    c.stroke();
    for (const y of [38, 242]) {
      c.fillStyle = '#F0B437';
      c.beginPath();
      c.arc(42, y, 15, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#FFF6CF';
      c.lineWidth = 4;
      c.stroke();
    }
    grain(c, 0.05);
  });
}

/** 绘制 P4 平行四连杆顶部实体横梁托架（严丝合缝连接两根连杆顶铆钉并稳托树枝桨） */
function lotusCrossbarPrint() {
  return paint(320, 74, (c) => {
    c.beginPath();
    c.roundRect(10, 12, 300, 50, 24);
    const g = c.createLinearGradient(0, 12, 0, 62);
    g.addColorStop(0, '#9EC74A');
    g.addColorStop(1, '#588233');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#26493B';
    c.lineWidth = 6;
    c.stroke();
    for (const x of [42, 278]) {
      c.fillStyle = '#F0B437';
      c.beginPath();
      c.arc(x, 37, 13, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#FFF6CF';
      c.lineWidth = 3;
      c.stroke();
    }
    grain(c, 0.05);
  });
}

/** 绘制 P5 荷塘划桨曲柄旋转盘（6 扇交替翡翠/粉荷/嫩绿 + 中心金莲蓬铆钉） */
function paddleWheelDiscPrint() {
  return paint(460, 460, (c) => {
    c.translate(230, 230);
    c.beginPath();
    c.arc(0, 0, 222, 0, Math.PI * 2);
    c.fillStyle = '#26493B';
    c.fill();

    const sectorColors = ['#537F71', '#EE8494', '#90BA38', '#6BA393', '#F68BAD', '#748B11'];
    for (let k = 0; k < 6; k++) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 210, -Math.PI / 6, Math.PI / 6);
      c.closePath();
      c.fillStyle = sectorColors[k]!;
      c.fill();
      c.strokeStyle = '#F6F4E4AA';
      c.lineWidth = 4;
      c.stroke();

      c.save();
      c.translate(132, 0);
      c.fillStyle = k % 2 === 0 ? '#FFF7DF' : '#E7F8F0';
      c.beginPath();
      c.ellipse(0, 0, 36, 16, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#26493B99';
      c.lineWidth = 4;
      c.stroke();
      c.restore();

      c.rotate(Math.PI / 3);
    }

    c.strokeStyle = '#FFF8DA';
    c.lineWidth = 5;
    c.setLineDash([12, 10]);
    c.beginPath();
    c.arc(0, 0, 194, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);

    for (const [r, col] of [
      [54, '#26493B'],
      [46, '#F0B437'],
      [34, '#FFE179'],
      [14, '#B82B25'],
    ] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
    }
    c.resetTransform();
    grain(c, 0.05);
  });
}

/** 绘制 P5 立体卷曲奶油白水浪纸片 */
function whiteWakeCrestPrint(seed = 1) {
  return paint(220, 150, (c) => {
    const g = c.createLinearGradient(0, 10, 0, 145);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.55, '#E4F7F2');
    g.addColorStop(1, '#79B4A4');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(14, 138);
    c.bezierCurveTo(20, 62, 68, 18, 136, 22);
    c.bezierCurveTo(182, 26, 206, 56, 188, 86);
    c.bezierCurveTo(176, 102, 152, 92, 154, 72);
    c.bezierCurveTo(156, 56, 134, 52, 120, 68);
    c.bezierCurveTo(106, 86, 124, 122, 198, 138);
    c.closePath();
    c.fill();
    c.strokeStyle = '#4B8273';
    c.lineWidth = 6;
    c.stroke();
    c.fillStyle = '#FFFFFF';
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(54 + i * 36 + (seed % 2) * 6, 48 - i * 4, 7 - i, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.04);
  });
}

/** 绘制 P6 巨型粉荷底部的翠绿厚实莲茎与花萼手风琴基座 */
function lotusCalyxBasePrint() {
  return paint(340, 290, (c) => {
    const stemGrad = c.createLinearGradient(142, 110, 202, 110);
    stemGrad.addColorStop(0, '#3C6944');
    stemGrad.addColorStop(0.5, '#749B3E');
    stemGrad.addColorStop(1, '#31593A');
    c.fillStyle = stemGrad;
    c.beginPath();
    c.roundRect(142, 115, 56, 170, 24);
    c.fill();
    c.strokeStyle = '#23422D';
    c.lineWidth = 6;
    c.stroke();

    const sepals: readonly [number, number, number][] = [
      [-115, 110, -0.78],
      [-58, 92, -0.35],
      [0, 84, 0],
      [58, 92, 0.35],
      [115, 110, 0.78],
    ];
    for (const [dx, y, rot] of sepals) {
      c.save();
      c.translate(170 + dx, y);
      c.rotate(rot);
      const sg = c.createLinearGradient(0, -68, 0, 48);
      sg.addColorStop(0, '#90BA38');
      sg.addColorStop(1, '#3F6E4A');
      c.fillStyle = sg;
      c.beginPath();
      c.moveTo(0, -64);
      c.quadraticCurveTo(44, -8, 28, 48);
      c.lineTo(-28, 48);
      c.quadraticCurveTo(-44, -8, 0, -64);
      c.closePath();
      c.fill();
      c.strokeStyle = '#244632';
      c.lineWidth = 5;
      c.stroke();
      c.restore();
    }
    grain(c, 0.05);
  });
}

/** 封面（index = -1）：低机位翡翠池塘全景，红帽小蚂蚁乘绿叶船远眺粉荷 */
function buildCover(set: Diorama) {
  set.card(pondBackdrop('bright'), {
    x: 0,
    z: -1.82,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });

  const backPadL = set.card('lily-pad', {
    x: -2.06,
    z: -0.72,
    ...sizeByW('lily-pad', 1.62),
    contact: 1.4,
    yaw: 0.14,
  });
  const backPadR = set.card('lily-pad', {
    x: 1.72,
    z: -0.82,
    w: -1.52,
    h: sizeByW('lily-pad', 1.52).h,
    duplex: true,
    contact: 1.35,
    yaw: -0.14,
  });
  const frontPadR = set.card('lily-pad', {
    x: 2.02,
    z: 1.05,
    ...sizeByW('lily-pad', 1.32),
    contact: 1.15,
    lean: -0.26,
  });

  const pebble = set.card('moss-pebble', {
    x: -1.82,
    z: 0.52,
    ...sizeByW('moss-pebble', 1.56),
    contact: 1.5,
  });
  set.bind(pebble, 'cover-pebble', 'Mossy pebble', [0, 0.48, 0]);

  const lotusGroup = set.hinge(1.82, -0.35, 0.08);
  const bud = set.card('lotus-bud', {
    parent: lotusGroup,
    x: 0,
    z: 0,
    ...sizeByH('lotus-bud', 2.28),
  });
  const sidePetalL = set.card('lotus-petal', {
    parent: lotusGroup,
    x: -0.34,
    y: 0.92,
    z: 0.08,
    ...sizeByH('lotus-petal', 0.86),
    tilt: 0.42,
    lean: -0.04,
  });
  const sidePetalR = set.card('lotus-petal', {
    parent: lotusGroup,
    x: 0.34,
    y: 0.92,
    z: 0.08,
    w: -sizeByH('lotus-petal', 0.86).w,
    h: 0.86,
    duplex: true,
    tilt: -0.42,
    lean: -0.04,
  });
  const lotusHalo = set.tintedGlow(lotusGroup, 0, 1.52, 0.14, 1.68, [
    [0, '#FFE49ECC'],
    [0.45, '#F68BAD66'],
    [1, '#F68BAD00'],
  ]);
  set.bind(lotusGroup, 'cover-lotus', 'Pink lotus', [0, 1.24, 0.1]);

  // 真透明翡翠水涟漪贴合水面，彻底消除旧版实心亮白月牙块
  const ripple = transparentLayer(set, rippleRingPrint('#E6FAF1', 3), {
    x: 0,
    y: pageY(0) + 0.025,
    z: 0.48,
    w: 2.55,
    h: 1.05,
    lean: -Math.PI / 2,
    opacity: 0.72,
  });

  const boatStage = set.hinge(0, 0.42, 0.14);
  const boat = set.card('leaf-boat', {
    parent: boatStage,
    x: 0,
    y: 0.02,
    z: 0,
    ...sizeByW('leaf-boat', 2.42),
    lean: -0.1,
  });
  const twig = set.card('twig-paddle', {
    parent: boatStage,
    x: -0.78,
    y: 0.14,
    z: 0.08,
    ...sizeByH('twig-paddle', 1.02),
    tilt: 0.32,
    lean: -0.06,
  });
  const ant = set.card('ant-sail', {
    parent: boatStage,
    x: 0.12,
    y: 0.34,
    z: 0.05,
    ...sizeByH('ant-sail', 1.42),
    lean: -0.07,
  });
  set.bind(boatStage, 'cover-ant', 'Little Ant on the leaf boat', [0.05, 1.02, 0.06]);

  set.update(({ time, wave }) => {
    const antBounce = wave('cover-ant', 0.9);
    const lotusWave = wave('cover-lotus', 1.0);
    const pebbleWave = wave('cover-pebble', 0.8);

    backPadL.rotation.z = 0.02 * Math.sin(time * 1.15);
    backPadR.rotation.z = -0.02 * Math.sin(time * 1.25 + 1.1);
    frontPadR.rotation.z = 0.025 * Math.sin(time * 1.4 + 2.2);

    pebble.position.y = pebbleWave * 0.16;
    pebble.rotation.z = pebbleWave * 0.09;

    bud.rotation.z = 0.03 * Math.sin(time * 1.35) + lotusWave * 0.14;
    sidePetalL.rotation.z = 0.42 + 0.04 * Math.sin(time * 1.6) + lotusWave * 0.28;
    sidePetalR.rotation.z = -0.42 - 0.04 * Math.sin(time * 1.6) - lotusWave * 0.28;
    lotusHalo.material.opacity = 0.28 + 0.14 * Math.sin(time * 2.1) + 0.42 * lotusWave;

    boat.position.y = 0.02 + 0.03 * Math.sin(time * 1.9) - antBounce * 0.06;
    boat.rotation.z = 0.038 * Math.sin(time * 1.6) + antBounce * 0.08;
    ant.position.y = 0.34 + 0.03 * Math.sin(time * 1.9) + antBounce * 0.42;
    ant.rotation.z = 0.045 * Math.sin(time * 1.6 + 0.4) - antBounce * 0.16;
    twig.rotation.z = 0.32 + 0.06 * Math.sin(time * 1.7) + antBounce * 0.24;

    const rScale = 1 + 0.05 * Math.sin(time * 2.0) + 0.16 * (antBounce + pebbleWave);
    ripple.scale.set(2.55 * rScale, 1.05 * rScale, 1);
  });
}

/** P1 (`leaf-hop`): "Ant hops onto a leaf." — V-Fold 弹性抛物线起跳连杆 + 翡翠涟漪 */
function buildSpread1LeafHop(set: Diorama, spread: SpreadSpec) {
  const vfold = set.mech('v-fold');
  const antSpec = spread.characters[0]!;
  const pebbleSpot = spread.hotspots.find((h) => h.id === 'hs-s1-pebble')!;
  const fireSfx = createEffectTrigger(set, 'p1-hop', 0.45);

  set.card(pondBackdrop('bright'), {
    x: 0,
    z: -1.82,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });

  const farPad = set.card('lily-pad', {
    x: -1.96,
    z: -0.96,
    ...sizeByW('lily-pad', 1.48),
    contact: 1.2,
  });
  const farBud = set.card('lotus-bud', {
    x: 2.24,
    z: -0.92,
    ...sizeByH('lotus-bud', 1.78),
    contact: 0.72,
  });

  // 左侧岸边青苔石台
  const pebble = set.card('moss-pebble', {
    x: -1.66,
    z: 0.46,
    ...sizeByW('moss-pebble', 1.88),
    contact: 1.85,
  });
  set.bind(pebble, pebbleSpot.id, pebbleSpot.label, [-0.14, 0.36, 0.08]);

  // V-Fold 隐藏式低矮折纸水托（藏在叶船下方吃水承托，绝不刺出叶船后背）+ 嫩绿翘边叶船
  const boatRig = set.hinge(0.76, 0.48, 0.12);
  const cradle = set.card(vFoldCradlePrint(), {
    parent: boatRig,
    x: 0,
    y: 0.01,
    z: -0.09,
    w: 1.32,
    h: 0.34,
    lean: -0.35,
    rim: 1,
  });
  const boat = set.card('leaf-boat', {
    parent: boatRig,
    x: 0,
    y: 0.05,
    z: 0.02,
    ...sizeByW('leaf-boat', 2.42),
    lean: -0.1,
  });
  const splashHalo = set.tintedGlow(boatRig, 0, 0.42, 0.14, 2.05, [
    [0, '#E9FBF2D0'],
    [0.45, '#90BA3858'],
    [1, '#90BA3800'],
  ]);
  set.bind(boatRig, vfold.id, vfold.label, [0.38, 0.46, 0.12]);

  // 2 圈真透明翡翠白涟漪（严格收纳在右书页内，最大宽 2.55 绝不飞出页边、绝无实心白块）
  const ripples = Array.from({ length: 2 }, (_, i) =>
    transparentLayer(set, rippleRingPrint(i === 0 ? '#FFFFFF' : '#CCF2E2', 3), {
      x: 0.76,
      y: pageY(0.76) + 0.02 + i * 0.008,
      z: 0.54,
      w: 1.85,
      h: 0.82,
      lean: -Math.PI / 2,
      opacity: i === 0 ? 0.86 : 0.65,
    }),
  );

  // 3 颗圆润露珠聚焦落在叶船右侧及上方水面（彻底避开左侧青苔卵石）
  const droplets = [
    { baseX: 0.18, dir: -0.35, peak: 0.62 },
    { baseX: 1.18, dir: 0.36, peak: 0.78 },
    { baseX: 1.56, dir: 0.48, peak: 0.54 },
  ].map((cfg, i) => ({
    ...cfg,
    index: i,
    drop: set.card(waterDropletPrint('#C8F4F5'), {
      x: cfg.baseX,
      z: 0.58,
      y: 0.16,
      w: 0.15,
      h: 0.2,
      shadow: false,
      rim: 1,
    }),
  }));

  // 主角小蚂蚁：青苔石起跳 ant-hop -> 落稳叶船 ant-sail
  const antRig = set.hinge(-1.42, 0.52, 0.14);
  const antHop = set.card('ant-hop', {
    parent: antRig,
    x: 0,
    y: 0.86,
    z: 0,
    ...sizeByH('ant-hop', 1.18),
    lean: -0.06,
  });
  const antLanded = set.card('ant-sail', {
    parent: antRig,
    x: 0,
    y: 0.86,
    z: 0,
    ...sizeByH('ant-sail', 1.24),
    lean: -0.06,
  });
  const antHandle = set.bind(antRig, antSpec.id, antSpec.name, [0.05, 1.46, 0.08], vfold.id);

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(vfold.id));
    fireSfx(p, open);

    const antWave = wave(antSpec.id, 0.85);
    const pebbleWave = wave(pebbleSpot.id, 0.8);

    farPad.rotation.z = 0.02 * Math.sin(time * 1.2);
    farBud.rotation.z = 0.03 * Math.sin(time * 1.4 + 0.6);

    pebble.position.y = pebbleWave * 0.14;
    pebble.rotation.z = pebbleWave * 0.08;

    const jump = smoothstep(0.04, 0.9, p);
    const flight = arc(jump);
    const bounce = p > 0.72 ? hop((p - 0.72) / 0.28) * 0.22 : 0;
    const curX = 1.94 * jump; // 从 -1.42 飞跃至 +0.52（叶船左偏中舱）
    const curY = 0.86 * (1 - jump) + 0.34 * jump + 1.28 * flight + bounce + antWave * 0.28;

    const landed = p > 0.74;
    antHop.visible = !landed;
    antLanded.visible = landed;

    antHop.position.set(curX, curY, 0.12 * flight);
    antHop.rotation.z = -0.34 * Math.sin(jump * Math.PI) + 0.04 * Math.sin(time * 2.4);
    antLanded.position.set(curX, curY, 0.02);
    antLanded.rotation.z = 0.06 * Math.sin(time * 2.1) + 0.14 * bounce - 0.12 * antWave;
    antHandle.anchor.position.set(curX - 0.04, curY + 0.72, 0.08);

    const settle = smoothstep(0.55, 1, p);
    cradle.rotation.x = -0.78 + 0.55 * p;
    cradle.scale.set(1.32, 0.22 + 0.16 * p, 0.022);

    const rocking = Math.sin(settle * Math.PI * 2.5) * (1 - settle * 0.6);
    boat.position.y = 0.05 - 0.1 * settle + 0.025 * Math.sin(time * 1.9);
    boat.rotation.z = -0.04 + 0.16 * rocking + 0.03 * Math.sin(time * 1.7);
    boat.rotation.x = -0.1 - 0.12 * settle;
    splashHalo.material.opacity = 0.52 * settle * (0.85 + 0.15 * Math.sin(time * 3.4));

    ripples.forEach((ring, i) => {
      const wavePhase = clamp01(settle * 1.2 - i * 0.18);
      const rScale = 0.58 + (0.52 + i * 0.28) * wavePhase + 0.03 * Math.sin(time * 2.2 + i);
      ring.visible = p > 0.12;
      ring.scale.set(1.85 * rScale, 0.82 * rScale, 1);
      ring.material.opacity = (i === 0 ? 0.86 : 0.62) * smoothstep(0.12, 0.65, p);
    });

    droplets.forEach(({ drop, dir, peak, index }) => {
      const u = smoothstep(0.48 + index * 0.06, 0.98, p);
      drop.visible = p > 0.48;
      drop.position.set(dir * u, 0.18 + peak * arc(u) + 0.18 * u, 0.04 * u);
      drop.rotation.z = -dir * 0.85;
      const s = 0.75 + 0.25 * u;
      drop.scale.set(0.15 * s, 0.2 * s, 0.014);
    });
  });
}

/** P2 (`sail-lotus`): "Let's go see the lotus!" — Pull-Tab 横向微风航行滑轨 */
function buildSpread2SailLotus(set: Diorama, spread: SpreadSpec) {
  const tab = set.mech('pull-tab');
  const antSpec = spread.characters[0]!;
  const lotusSpot = spread.hotspots.find((h) => h.id === 'hs-s2-lotus')!;
  const fireSfx = createEffectTrigger(set, 'p2-sail', 0.45);

  set.card(pondBackdrop('breeze'), {
    x: 0,
    z: -1.82,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });

  const padFarL = set.card('lily-pad', {
    x: -1.62,
    z: -0.92,
    ...sizeByW('lily-pad', 1.46),
    contact: 1.2,
  });
  const padMidC = set.card('lily-pad', {
    x: 0.32,
    z: -0.78,
    w: -1.36,
    h: sizeByW('lily-pad', 1.36).h,
    duplex: true,
    contact: 1.15,
  });

  const lotusBase = set.hinge(1.94, -0.32, 0.08);
  set.card('lily-pad', {
    parent: lotusBase,
    x: -0.08,
    y: 0.02,
    z: 0.14,
    ...sizeByW('lily-pad', 1.42),
    lean: -0.22,
  });
  const bud = set.card('lotus-bud', {
    parent: lotusBase,
    x: 0,
    y: 0.04,
    z: 0,
    ...sizeByH('lotus-bud', 2.48),
    lean: -0.06,
  });
  const budGlow = set.tintedGlow(lotusBase, 0, 1.85, 0.16, 1.82, [
    [0, '#FFE4A8E0'],
    [0.45, '#F68BAD7A'],
    [1, '#F68BAD00'],
  ]);
  set.bind(lotusBase, lotusSpot.id, lotusSpot.label, [0, 1.34, 0.12]);

  const sailRig = set.hinge(-1.46, 0.24, 0.14);
  const boat = set.card('leaf-boat', {
    parent: sailRig,
    x: 0,
    y: 0.04,
    z: 0,
    ...sizeByW('leaf-boat', 2.38),
    lean: -0.09,
  });
  const ant = set.card('ant-sail', {
    parent: sailRig,
    x: 0.12,
    y: 0.34,
    z: 0.06,
    ...sizeByH('ant-sail', 1.38),
    lean: -0.06,
  });
  const sailHandle = set.bind(sailRig, antSpec.id, antSpec.name, [0.1, 1.18, 0.08], tab.id);

  // 真透明银翠水波纹尾迹（柔顺贴合水面，彻底告别实心死白块）
  const wakeRing = transparentLayer(set, rippleRingPrint('#ECFCF6', 2), {
    parent: sailRig,
    x: -0.68,
    y: 0.03,
    z: 0.06,
    w: 1.72,
    h: 0.68,
    lean: -Math.PI / 2,
    opacity: 0.78,
  });

  // 2 缕纤细真透明空中晴风丝带（限制在左中上方，绝不遮挡右侧粉荷苞）
  const breezes = [
    { x: -1.35, y: 1.72, z: -0.42 },
    { x: -0.25, y: 1.98, z: -0.52 },
  ].map((pos) =>
    transparentLayer(set, softBreezePrint(), {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      w: 1.36,
      h: 0.34,
      opacity: 0.72,
    }),
  );

  // 荷塘专属莲茎 Pull-Tab 滑轨
  const travel = tab.travelDistance;
  const railFrame = set.hinge(-0.76, 1.24, 0.18, 0.22);
  const railTilt = pivot(railFrame, 0, 0, 0);
  railTilt.rotation.x = -0.96;
  set.card(pondSliderRailPrint(), {
    parent: railTilt,
    x: travel * 0.5,
    y: -0.2,
    z: 0,
    w: travel + 0.62,
    h: 0.4,
    lean: 0,
    rim: 2,
  });
  const knobPivot = pivot(railTilt, 0, 0, 0.065);
  set.card(pondSliderKnobPrint(), {
    parent: knobPivot,
    x: 0,
    y: -0.23,
    z: 0,
    w: 0.54,
    h: 0.48,
    lean: 0,
    rim: 2,
    thickness: 0.042,
  });
  set.bind(knobPivot, tab.id, tab.label, [0, 0, 0.04]);
  railTilt.userData.handle = tab.id;

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(tab.id));
    fireSfx(p, open);

    const antWave = wave(antSpec.id, 0.85);
    const lotusWave = wave(lotusSpot.id, 0.95);

    knobPivot.position.x = p * travel;
    knobPivot.position.z = 0.065 + 0.035 * wave(tab.id);

    const sailX = 1.94 * p;
    const bob = Math.sin(p * Math.PI * 3 + time * 2.0) * 0.055;
    boat.position.set(sailX, 0.04 + bob, 0);
    boat.rotation.z = -0.05 * Math.sin(p * Math.PI) + 0.04 * Math.sin(time * 1.9);
    ant.position.set(sailX + 0.12, 0.34 + bob + antWave * 0.34, 0.06);
    ant.rotation.z = -0.09 * Math.sin(p * Math.PI) + 0.04 * Math.sin(time * 1.8) + antWave * 0.18;
    sailHandle.anchor.position.set(sailX + 0.1, 1.18 + bob, 0.08);

    const wakeScale = 0.6 + 0.58 * p + 0.05 * Math.sin(time * 3.2);
    wakeRing.position.set(sailX - 0.68 - 0.28 * p, 0.03, 0.06);
    wakeRing.scale.set(1.72 * wakeScale, 0.68 * (0.78 + 0.28 * p), 1);
    wakeRing.material.opacity = 0.32 + 0.52 * p;

    padFarL.position.x = -0.42 * p;
    padMidC.position.x = -0.58 * p;
    breezes.forEach((ribbon, i) => {
      ribbon.position.x = 0.45 * p + 0.1 * Math.sin(time * 1.8 + i * 1.4);
      ribbon.position.y = 0.06 * Math.sin(time * 2.2 + i) + 0.12 * arc(p);
      ribbon.material.opacity = (0.28 + 0.56 * p) * (0.85 + 0.15 * Math.sin(time * 2.8 + i));
    });

    bud.rotation.z = 0.04 * Math.sin(time * 1.5) - 0.12 * p + 0.18 * lotusWave;
    budGlow.material.opacity = 0.2 + 0.56 * p + 0.22 * lotusWave;
  });
}

/** P3 (`still-mirror`): "The wind stops. So does the boat." — Flap 左铰链水面镜影翻折窗（真身与倒影上下完整对望） */
function buildSpread3StillMirror(set: Diorama, spread: SpreadSpec) {
  const flap = set.mech('flap');
  const antSpec = spread.characters[0]!;
  const twigSpot = spread.hotspots.find((h) => h.id === 'hs-s3-twig')!;
  const fireSfx = createEffectTrigger(set, 'p3-mirror', 0.45);

  set.card(pondBackdrop('still'), {
    x: 0,
    z: -1.82,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });

  set.card('lily-pad', {
    x: -2.08,
    z: -0.78,
    ...sizeByW('lily-pad', 1.54),
    contact: 1.35,
  });
  set.card('lily-pad', {
    x: 2.02,
    z: -0.82,
    w: -1.48,
    h: sizeByW('lily-pad', 1.48).h,
    duplex: true,
    contact: 1.3,
  });

  // 上排中央真身叶船与红帽小蚂蚁（清晰立于 z = -0.26，无论镜窗开合均 100% 无遮挡！）
  const boatStage = set.hinge(-0.18, -0.26, 0.1);
  const boat = set.card('leaf-boat', {
    parent: boatStage,
    x: 0,
    y: 0.06,
    z: 0,
    ...sizeByW('leaf-boat', 2.36),
    lean: -0.08,
  });
  const ant = set.card('ant-sail', {
    parent: boatStage,
    x: 0.04,
    y: 0.36,
    z: 0.06,
    ...sizeByH('ant-sail', 1.42),
    lean: -0.06,
  });
  set.bind(boatStage, antSpec.id, antSpec.name, [0.02, 1.38, 0.08]);

  // 右侧水面平浮漂流的小树枝（斜卧贴近池面 + 真透明波纹柔化底部，绝无直切悬立感）
  const twigRig = set.hinge(1.78, 0.44, 0.14);
  transparentLayer(set, rippleRingPrint('#DDF5EB', 2), {
    parent: twigRig,
    x: 0,
    y: 0.02,
    z: 0.02,
    w: 1.15,
    h: 0.56,
    lean: -Math.PI / 2,
    opacity: 0.72,
  });
  const twig = set.card('twig-paddle', {
    parent: twigRig,
    x: 0,
    y: 0.04,
    z: 0,
    ...sizeByH('twig-paddle', 1.04),
    tilt: 0.88,
    lean: -1.04,
  });
  const twigSpark = set.card(sparkle('#FFE786'), {
    parent: twigRig,
    x: 0.24,
    y: 0.56,
    z: 0.1,
    w: 0.2,
    h: 0.2,
    shadow: false,
    rim: 1,
  });
  set.bind(twigRig, twigSpot.id, twigSpot.label, [0.05, 0.46, 0.1]);

  // 核心机关 s3-flap-mirror：以底缘 y = 0.20（稳稳高于书页最大拱高 0.138）为基准向后上方微倾铺展，
  // 物理上 100% 杜绝镜框下缘、倒立红帽触角及左翻盖板被拱起书页曲面吞没，同时远低于后排真身叶船！
  const mirrorW = 1.64;
  const mirrorH = 0.94;
  const mirrorBase = set.hinge(-0.18, 1.34, 0.16, 0.2);
  const mirrorPlane = pivot(mirrorBase, 0, 0, 0);
  mirrorPlane.rotation.x = -1.16;

  // 1) 翡翠银镜底框（底缘位于局部 y = 0，整块镜盘完全浮于书页拱面之上）
  set.card(waterMirrorPoolPrint(), {
    parent: mirrorPlane,
    x: 0,
    y: 0,
    z: 0,
    w: mirrorW,
    h: mirrorH,
    lean: 0,
    rim: 1,
    shadow: false,
  });

  // 2) 镜中清晰倒立的红帽小蚂蚁 + 倒立绿叶船（完整居于镜框中央，红帽与触角 100% 露出）
  const reflectBoat = set.card('leaf-boat', {
    parent: mirrorPlane,
    x: 0,
    y: mirrorH * 0.88,
    z: 0.025,
    ...sizeByW('leaf-boat', 1.18),
    tilt: Math.PI,
    lean: 0,
    rim: 1,
    shadow: false,
  });
  const reflectAnt = set.card('ant-sail', {
    parent: mirrorPlane,
    x: 0.02,
    y: mirrorH * 0.78,
    z: 0.04,
    ...sizeByH('ant-sail', 0.66),
    tilt: Math.PI,
    lean: 0,
    rim: 1,
    shadow: false,
  });
  const mirrorGlow = set.tintedGlow(mirrorPlane, 0, mirrorH * 0.5, 0.055, 1.44, [
    [0, '#FFF5D0CC'],
    [0.5, '#9EE0D266'],
    [1, '#9EE0D200'],
  ]);
  const mirrorStars = [-0.54, 0.54].map((sx) =>
    set.card(sparkle('#FFF5C2'), {
      parent: mirrorPlane,
      x: sx,
      y: mirrorH * 0.52,
      z: 0.065,
      w: 0.16,
      h: 0.16,
      lean: 0,
      shadow: false,
      rim: 1,
    }),
  );

  // 3) 左铰链水面波纹盖板：绕镜窗左缘 (x = -mirrorW / 2) 向左翻开 150°，全行程保持在书页拱面之上
  const flapHinge = pivot(mirrorPlane, -mirrorW * 0.5, 0, 0.07);
  set.card(waterMirrorFlapPrint(), {
    parent: flapHinge,
    x: mirrorW * 0.5,
    y: -0.02,
    z: 0,
    w: mirrorW + 0.04,
    h: mirrorH + 0.04,
    lean: 0,
    duplex: true,
    rim: 1,
  });

  set.bind(mirrorBase, flap.id, flap.label, [0.16, 0.22, -0.32]);
  flapHinge.userData.handle = flap.id;
  mirrorPlane.userData.handle = flap.id;

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(flap.id));
    fireSfx(p, open);

    const antWave = wave(antSpec.id, 0.9);
    const twigWave = wave(twigSpot.id, 0.9);

    // 绕左铰链向左大角度翻开至 148°，悬平于左水面之上零穿模、零遮挡
    flapHinge.rotation.y = -p * 2.58;

    const revealed = smoothstep(0.18, 0.85, p);
    reflectAnt.visible = revealed > 0.02;
    reflectBoat.visible = revealed > 0.02;
    reflectAnt.position.x = 0.02 + 0.02 * Math.sin(time * 2.0) * revealed;
    reflectAnt.rotation.z = Math.PI + 0.04 * Math.sin(time * 1.9) * revealed;
    mirrorGlow.material.opacity = 0.64 * revealed * (0.86 + 0.14 * Math.sin(time * 3.1));

    mirrorStars.forEach((star, i) => {
      const s = revealed * (0.16 + 0.05 * Math.sin(time * 3.6 + i * 2));
      star.visible = s > 0.015;
      star.scale.set(s, s, 0.014);
      star.rotation.z = 0.35 * Math.sin(time * 2.1 + i);
    });

    // 船上真身小蚂蚁始终 100% 可见，并惊喜微微前倾欣赏倒影
    boat.position.y = 0.06 + 0.012 * Math.sin(time * 1.1);
    ant.position.y = 0.36 + antWave * 0.32;
    ant.rotation.x = -0.06 + 0.16 * p;
    ant.rotation.z = 0.08 * p * Math.sin(time * 2.4) + antWave * 0.16;

    twig.rotation.z = 0.88 + 0.05 * Math.sin(time * 1.5) - 0.12 * p + 0.2 * twigWave;
    twig.position.y = 0.04 + 0.04 * p + 0.15 * twigWave;
    const sparkSize = (0.1 + 0.13 * p + 0.12 * twigWave) * (0.82 + 0.18 * Math.sin(time * 4.0));
    twigSpark.scale.set(sparkSize, sparkSize, 0.014);
    twigSpark.rotation.z = time * 0.6;
  });
}

/** P4 (`twig-paddle`): "A twig makes a fine paddle!" — Parallel-Box 严丝合缝四连杆打捞举桨 */
function buildSpread4TwigPaddle(set: Diorama, spread: SpreadSpec) {
  const box = set.mech('parallel-box');
  const antSpec = spread.characters[0]!;
  const padSpot = spread.hotspots.find((h) => h.id === 'hs-s4-pad')!;
  const fireSfx = createEffectTrigger(set, 'p4-twig', 0.45);

  set.card(pondBackdrop('bright'), {
    x: 0,
    z: -1.82,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });

  set.card('lotus-bud', {
    x: 2.22,
    z: -0.96,
    ...sizeByH('lotus-bud', 1.82),
    contact: 0.72,
  });
  const leftPad = set.card('lily-pad', {
    x: -1.94,
    z: 0.56,
    ...sizeByW('lily-pad', 1.72),
    contact: 1.55,
  });
  set.bind(leftPad, padSpot.id, padSpot.label, [0, 0.48, 0.06]);

  // 中左嫩绿叶船与举臂捞桨小蚂蚁 ant-lift
  const boatStage = set.hinge(-0.38, 0.16, 0.1);
  const boat = set.card('leaf-boat', {
    parent: boatStage,
    x: 0,
    y: 0.04,
    z: 0,
    ...sizeByW('leaf-boat', 2.48),
    lean: -0.09,
  });
  const ant = set.card('ant-lift', {
    parent: boatStage,
    x: 0.1,
    y: 0.34,
    z: 0.07,
    ...sizeByH('ant-lift', 1.48),
    lean: -0.06,
  });
  set.bind(boatStage, antSpec.id, antSpec.name, [0.02, 1.32, 0.08]);

  // 核心机关 s4-box-twig：精确几何约束的平行四连杆机构（双支臂 + 顶铆钉横梁托架 + 树枝桨严密咬合！）
  const liftBase = set.hinge(1.36, 0.54, 0.14);
  const strutVisualH = 0.86;
  // lotusStrutPrint 铆钉在 y = 38/280 与 242/280，两铆钉中心有效臂长 L = strutVisualH * (204 / 280)
  const pivotOffsetBottom = strutVisualH * (38 / 280);
  const armLength = strutVisualH * (204 / 280);
  const halfSpan = 0.34;
  const baseY = 0.12;

  const strutA = pivot(liftBase, -halfSpan, baseY, -0.04);
  const strutB = pivot(liftBase, halfSpan, baseY, -0.04);
  set.card(lotusStrutPrint(), {
    parent: strutA,
    x: 0,
    y: -pivotOffsetBottom,
    z: 0,
    w: 0.22,
    h: strutVisualH,
    lean: 0,
    rim: 1,
  });
  set.card(lotusStrutPrint(), {
    parent: strutB,
    x: 0,
    y: -pivotOffsetBottom,
    z: 0,
    w: 0.22,
    h: strutVisualH,
    lean: 0,
    rim: 1,
  });

  // 顶部承载托架枢轴（其位置严格等于 (-sin(angle)*armLength, baseY + cos(angle)*armLength)，误差为 0！）
  const twigCarrier = pivot(liftBase, 0, baseY + armLength, 0.02);
  // 横梁精确横跨左右两枚顶部铆钉（-halfSpan .. +halfSpan），形成真实闭合平行四边形连杆！
  set.card(lotusCrossbarPrint(), {
    parent: twigCarrier,
    x: 0,
    y: -0.1,
    z: 0,
    w: halfSpan * 2 + 0.24,
    h: 0.2,
    lean: 0,
    rim: 1,
  });
  // 棕色树枝桨稳稳架在横梁托架上，随四连杆从贴近水面托举高升向小蚂蚁双爪！
  const twig = set.card('twig-paddle', {
    parent: twigCarrier,
    x: -0.06,
    y: -0.16,
    z: 0.045,
    ...sizeByH('twig-paddle', 1.38),
    lean: -0.04,
    rim: 1,
  });
  const twigAura = set.tintedGlow(twigCarrier, 0, 0.56, 0.1, 1.55, [
    [0, '#FFF6C4D8'],
    [0.5, '#90BA3866'],
    [1, '#90BA3800'],
  ]);

  // 真透明水面涟漪与 4 颗自横梁与树枝滴落的折射水珠
  const liftRipple = transparentLayer(set, rippleRingPrint('#E6FBF3', 3), {
    parent: liftBase,
    x: 0.12,
    y: 0.025,
    z: 0.06,
    w: 1.72,
    h: 0.72,
    lean: -Math.PI / 2,
    opacity: 0.78,
  });
  const drips = Array.from({ length: 4 }, (_, i) =>
    set.card(waterDropletPrint('#C8F6F8'), {
      parent: liftBase,
      x: -0.26 + i * 0.2,
      y: 0.55,
      z: 0.12,
      w: 0.15,
      h: 0.2,
      shadow: false,
      rim: 1,
    }),
  );
  const cheerStars = [-0.46, 0.48].map((sx, i) =>
    set.card(sparkle(i === 0 ? '#FFE67B' : '#B9E986'), {
      parent: twigCarrier,
      x: sx,
      y: 0.92 + i * 0.12,
      z: 0.1,
      w: 0.22,
      h: 0.22,
      shadow: false,
      rim: 1,
    }),
  );

  set.bind(liftBase, box.id, box.label, [0.06, 0.56, 0.12]);
  twigCarrier.userData.handle = box.id;

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(box.id));
    fireSfx(p, open);

    const antWave = wave(antSpec.id, 0.85);
    const padWave = wave(padSpot.id, 0.8);

    leftPad.position.y = padWave * 0.14;
    leftPad.rotation.z = 0.025 * Math.sin(time * 1.4) + padWave * 0.12;

    // 严格闭合平行四边形四连杆：angle 由 -1.16 rad（贴水右下卧低）升至 +0.46 rad（向小蚂蚁高高托举！）
    const angle = -1.16 + 1.62 * p;
    strutA.rotation.z = angle;
    strutB.rotation.z = angle;
    const dx = -Math.sin(angle) * armLength;
    const dy = Math.cos(angle) * armLength;
    twigCarrier.position.set(dx, baseY + dy, 0.02);
    // 树枝桨随抬升由平卧斜飘转为迎手高举，底部始终扣在横梁正中零脱节！
    twig.rotation.z = 0.68 * (1 - p) + 0.18 * p + 0.03 * Math.sin(time * 2.1);

    drips.forEach((drop, i) => {
      const cycle = (((time * 1.15 + i * 0.27) % 1) + 1) % 1;
      const show = smoothstep(0.18, 0.55, p);
      drop.visible = show > 0.02;
      const topY = baseY + dy;
      drop.position.set(dx - 0.28 + i * 0.2, Math.max(0.05, topY * (1 - cycle * cycle)), 0.12);
      const s = show * (1 - 0.35 * cycle);
      drop.scale.set(0.15 * s, 0.2 * s, 0.014);
    });

    const glow = smoothstep(0.35, 0.98, p);
    twigAura.material.opacity = 0.58 * glow * (0.86 + 0.14 * Math.sin(time * 3.2));
    cheerStars.forEach((star, i) => {
      const s = glow * (0.2 + 0.06 * Math.sin(time * 3.8 + i * 1.8));
      star.visible = s > 0.015;
      star.scale.set(s, s, 0.014);
      star.rotation.z = (i ? -1 : 1) * 0.35 * Math.sin(time * 2.4 + i);
    });

    const rScale = 0.72 + 0.36 * p + 0.05 * Math.sin(time * 2.4);
    liftRipple.scale.set(1.72 * rScale, 0.72 * rScale, 1);

    boat.position.y = 0.04 + 0.03 * Math.sin(time * 1.9) + 0.04 * p;
    boat.rotation.z = 0.035 * Math.sin(time * 1.6) - 0.07 * p;
    ant.position.y = 0.34 + 0.08 * p + antWave * 0.32;
    ant.rotation.z = -0.14 * (1 - p) + 0.08 * p + antWave * 0.15;
  });
}

/** P5 (`row-ripples`): "Paddle left. Paddle right." — Wheel 划桨曲柄旋转盘 + 单桨左右划船 + 卷曲白尾浪 */
function buildSpread5RowRipples(set: Diorama, spread: SpreadSpec) {
  const wheel = set.mech('wheel');
  const antSpec = spread.characters[0]!;
  const boatSpot = spread.hotspots.find((h) => h.id === 'hs-s5-boat')!;
  const fireSfx = createEffectTrigger(set, 'p5-paddle', 0.4);

  set.card(pondBackdrop('breeze'), {
    x: 0,
    z: -1.82,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });

  const padBackL = set.card('lily-pad', {
    x: -1.92,
    z: -0.94,
    ...sizeByW('lily-pad', 1.56),
    contact: 1.3,
  });
  const padBackR = set.card('lily-pad', {
    x: 0.78,
    z: -1.04,
    w: -1.42,
    h: sizeByW('lily-pad', 1.42).h,
    duplex: true,
    contact: 1.2,
  });

  // 船身与持桨小蚂蚁（ant-paddle 自带唯一一根双手握紧的树枝桨，彻底杜绝双桨交叉穿模！）
  const boatStage = set.hinge(-0.56, 0.34, 0.12);
  const boat = set.card('leaf-boat', {
    parent: boatStage,
    x: 0,
    y: 0.04,
    z: 0,
    ...sizeByW('leaf-boat', 2.42),
    lean: -0.09,
  });
  const ant = set.card('ant-paddle', {
    parent: boatStage,
    x: 0.08,
    y: 0.32,
    z: 0.07,
    ...sizeByH('ant-paddle', 1.46),
    duplex: true,
    lean: -0.06,
  });
  const antHandle = set.bind(boatStage, antSpec.id, antSpec.name, [0.08, 1.42, 0.08]);

  // 5 片层叠立体卷曲奶油白尾浪纸片（随曲柄划水轰然翻涌！）
  const wakes = Array.from({ length: 5 }, (_, i) =>
    set.card(whiteWakeCrestPrint(i + 1), {
      parent: boatStage,
      x: -0.92 - i * 0.24,
      y: 0.02 + (i % 2) * 0.08,
      z: 0.16 + (i - 2) * 0.11,
      w: 0.72 + (i % 3) * 0.14,
      h: 0.48 + (i % 2) * 0.12,
      lean: -0.18,
      rim: 1,
      shadow: false,
    }),
  );

  // 船尾真透明翡翠水纹（独立热点锚点挂在船尾左侧水纹组上）
  const boatRippleHost = set.hinge(-1.68, 0.62, 0.14);
  const boatRipple = transparentLayer(set, rippleRingPrint('#F4FDFB', 3), {
    parent: boatRippleHost,
    x: 0,
    y: 0.025,
    z: 0,
    w: 1.56,
    h: 0.68,
    lean: -Math.PI / 2,
    opacity: 0.8,
  });
  set.bind(boatRippleHost, boatSpot.id, boatSpot.label, [0, 0.35, 0.1]);

  // 右侧核心机关 s5-wheel-paddle：划桨曲柄旋转盘
  const wheelHinge = set.hinge(1.68, 0.36, 0.14, 0.96);
  const hub = pivot(wheelHinge, 0, 0, 0);
  set.card(paddleWheelDiscPrint(), {
    parent: hub,
    x: 0,
    y: -0.86,
    z: 0,
    w: 1.72,
    h: 1.72,
    lean: 0,
    rim: 2,
  });
  set.card(lotusStrutPrint(), {
    parent: hub,
    x: 0,
    y: -0.06,
    z: 0.04,
    w: 0.2,
    h: 0.74,
    lean: 0,
    rim: 1,
  });
  set.bind(wheelHinge, wheel.id, wheel.label, [0, 0, 0.12]);
  hub.userData.handle = wheel.id;

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(wheel.id));
    fireSfx(p, open);

    const antWave = wave(antSpec.id, 0.85);
    const boatWave = wave(boatSpot.id, 0.85);

    hub.rotation.z = -p * Math.PI * 1.35;

    // 清晰生动的“左一划、右一划”划桨摇动节奏
    const strokePhase = p * Math.PI * 3.5 + (p > 0.08 ? time * 3.4 * p : 0);
    const rowSwing = Math.sin(strokePhase) * (0.1 + 0.65 * p);
    const rowLean = Math.cos(strokePhase) * (0.04 + 0.18 * p);

    const surgeX = 0.44 * p + 0.06 * Math.sin(strokePhase) * p;
    boat.position.set(surgeX, 0.04 + 0.03 * Math.sin(time * 2.2) + boatWave * 0.14, 0);
    boat.rotation.z = 0.09 * rowSwing + 0.03 * Math.sin(time * 1.9);
    boat.rotation.y = 0.12 * rowSwing;

    // 单桨小蚂蚁随划水大幅左右摆动发力，完全零穿模
    ant.position.set(surgeX + 0.08 + 0.08 * rowSwing, 0.32 + 0.05 * Math.abs(rowSwing) + antWave * 0.32, 0.07);
    ant.rotation.z = -0.26 * rowSwing + antWave * 0.15;
    ant.rotation.y = 0.28 * rowSwing;
    ant.rotation.x = -0.06 + 0.14 * rowLean;
    antHandle.anchor.position.set(surgeX + 0.08, 1.42, 0.08);

    wakes.forEach((crest, i) => {
      const surge = smoothstep(0.08 + i * 0.06, 0.86, p);
      const bob = Math.sin(time * 4.2 + i * 1.1) * 0.08 * surge;
      const baseW = 0.72 + (i % 3) * 0.14;
      const baseH = 0.48 + (i % 2) * 0.12;
      const s = 0.22 + 0.96 * surge;
      crest.visible = p > 0.04;
      crest.position.set(
        surgeX - 0.88 - i * 0.26 - 0.18 * surge,
        0.02 + 0.18 * surge + bob,
        0.16 + (i - 2) * 0.11,
      );
      crest.rotation.z = -0.15 + 0.26 * surge + 0.1 * Math.sin(time * 3.5 + i);
      crest.scale.set(baseW * s, baseH * s, 0.018);
    });

    padBackL.position.x = -0.46 * p;
    padBackR.position.x = -0.58 * p;
    const rScale = 0.85 + 0.4 * p + 0.14 * boatWave + 0.05 * Math.sin(time * 2.8);
    boatRipple.scale.set(1.56 * rScale, 0.68 * rScale, 1);
  });
}

/** P6 (`lotus-bloom`): "We're here! The flower opens!" — Accordion-Bridge 多瓣放射手风琴巨型粉荷盛放 */
function buildSpread6LotusBloom(set: Diorama, spread: SpreadSpec) {
  const bridge = set.mech('accordion-bridge');
  const antSpec = spread.characters[0]!;
  const podSpot = spread.hotspots.find((h) => h.id === 'hs-s6-pod')!;
  const fireSfx = createEffectTrigger(set, 'p6-lotus', 0.42);

  set.card(pondBackdrop('bloom'), {
    x: 0,
    z: -1.82,
    w: 5.82,
    h: 2.34,
    rim: 1,
    shadow: false,
  });

  const giantPadL = set.card('lily-pad', {
    x: -2.14,
    z: -0.48,
    ...sizeByW('lily-pad', 2.02),
    contact: 1.7,
  });
  const giantPadR = set.card('lily-pad', {
    x: 2.18,
    z: -0.44,
    w: -2.06,
    h: sizeByW('lily-pad', 2.06).h,
    duplex: true,
    contact: 1.75,
  });

  const flowerBase = set.hinge(0.22, -0.26, 0.08);
  set.card(lotusCalyxBasePrint(), {
    parent: flowerBase,
    x: 0,
    y: 0,
    z: -0.08,
    w: 1.72,
    h: 1.46,
    lean: -0.04,
    rim: 1,
  });

  // 花心金黄带窝窝莲蓬 lotus-pod（盛放时高升显露于花瓣正中央，沐浴金色光轮）
  const podPivot = pivot(flowerBase, 0, 1.04, 0.08);
  const pod = set.card('lotus-pod', {
    parent: podPivot,
    x: 0,
    y: -0.02,
    z: 0,
    ...sizeByW('lotus-pod', 1.28),
    lean: -0.05,
  });
  const bloomAura = set.tintedGlow(podPivot, 0, 0.52, 0.14, 3.15, [
    [0, '#FFF5BBE8'],
    [0.38, '#F0B43788'],
    [0.72, '#F68BAD44'],
    [1, '#F68BAD00'],
  ]);
  set.bind(podPivot, podSpot.id, podSpot.label, [0, 0.64, 0.12]);

  interface PetalSpec {
    pivotNode: THREE.Group;
    closedZ: number;
    openZ: number;
    closedX: number;
    openX: number;
    layer: 'outer' | 'inner';
    delay: number;
  }

  const petalConfigs: readonly {
    side: -1 | 1;
    closedZ: number;
    openZ: number;
    closedX: number;
    openX: number;
    h: number;
    zOff: number;
    layer: 'outer' | 'inner';
    delay: number;
  }[] = [
    { side: -1, closedZ: 0.24, openZ: 1.24, closedX: -0.04, openX: 0.18, h: 1.56, zOff: -0.04, layer: 'outer', delay: 0.0 },
    { side: 1, closedZ: -0.24, openZ: -1.24, closedX: -0.04, openX: 0.18, h: 1.56, zOff: -0.04, layer: 'outer', delay: 0.0 },
    { side: -1, closedZ: 0.14, openZ: 0.88, closedX: -0.02, openX: 0.26, h: 1.62, zOff: 0.02, layer: 'outer', delay: 0.06 },
    { side: 1, closedZ: -0.14, openZ: -0.88, closedX: -0.02, openX: 0.26, h: 1.62, zOff: 0.02, layer: 'outer', delay: 0.06 },
    { side: -1, closedZ: 0.06, openZ: 0.56, closedX: 0.02, openX: 0.36, h: 1.52, zOff: 0.07, layer: 'outer', delay: 0.12 },
    { side: 1, closedZ: -0.06, openZ: -0.56, closedX: 0.02, openX: 0.36, h: 1.52, zOff: 0.07, layer: 'outer', delay: 0.12 },
    // 内圈 4 片重瓣展开角度更舒展，盛开后毫不遮挡中央金黄莲蓬！
    { side: -1, closedZ: 0.08, openZ: 0.78, closedX: 0.05, openX: 0.68, h: 1.32, zOff: 0.14, layer: 'inner', delay: 0.16 },
    { side: 1, closedZ: -0.08, openZ: -0.78, closedX: 0.05, openX: 0.68, h: 1.32, zOff: 0.14, layer: 'inner', delay: 0.16 },
    { side: -1, closedZ: 0.03, openZ: 0.48, closedX: 0.08, openX: 0.96, h: 1.2, zOff: 0.2, layer: 'inner', delay: 0.22 },
    { side: 1, closedZ: -0.03, openZ: -0.48, closedX: 0.08, openX: 0.96, h: 1.2, zOff: 0.2, layer: 'inner', delay: 0.22 },
  ];

  const petals: PetalSpec[] = petalConfigs.map((cfg) => {
    const pNode = pivot(flowerBase, cfg.side * 0.06, 0.96, cfg.zOff);
    const dims = sizeByH('lotus-petal', cfg.h);
    set.card('lotus-petal', {
      parent: pNode,
      x: 0,
      y: 0,
      z: 0,
      w: cfg.side < 0 ? dims.w : -dims.w,
      h: dims.h,
      duplex: true,
      lean: 0,
      rim: 1,
    });
    pNode.userData.handle = bridge.id;
    return {
      pivotNode: pNode,
      closedZ: cfg.closedZ,
      openZ: cfg.openZ,
      closedX: cfg.closedX,
      openX: cfg.openX,
      layer: cfg.layer,
      delay: cfg.delay,
    };
  });

  const pollens = Array.from({ length: 6 }, (_, i) =>
    set.card(sparkle(i % 2 === 0 ? '#F0B437' : '#FFF1A6'), {
      parent: flowerBase,
      x: (i - 2.5) * 0.44,
      y: 1.72,
      z: 0.26,
      w: 0.22,
      h: 0.22,
      shadow: false,
      rim: 1,
    }),
  );

  set.bind(flowerBase, bridge.id, bridge.label, [1.32, 0.86, 0.26]);

  const antBoatStage = set.hinge(-1.56, 0.96, 0.16);
  const miniBoat = set.card('leaf-boat', {
    parent: antBoatStage,
    x: 0,
    y: 0.02,
    z: 0,
    ...sizeByW('leaf-boat', 1.84),
    lean: -0.1,
  });
  const ant = set.card('ant-cheer', {
    parent: antBoatStage,
    x: 0.06,
    y: 0.26,
    z: 0.06,
    ...sizeByH('ant-cheer', 1.14),
    lean: -0.06,
  });
  set.bind(antBoatStage, antSpec.id, antSpec.name, [0.04, 0.96, 0.08]);

  set.update(({ value, time, wave, open }) => {
    const p = clamp01(value(bridge.id));
    fireSfx(p, open);

    const antWave = wave(antSpec.id, 0.9);
    const podWave = wave(podSpot.id, 0.9);

    giantPadL.rotation.z = 0.02 * Math.sin(time * 1.2) + 0.04 * p;
    giantPadR.rotation.z = -0.02 * Math.sin(time * 1.3 + 0.8) - 0.04 * p;

    petals.forEach((petal, i) => {
      const u = smoothstep(petal.delay, 0.96, p);
      const breathe = 0.028 * Math.sin(time * 1.8 + i * 0.7) * (0.3 + 0.7 * u);
      petal.pivotNode.rotation.z = petal.closedZ + (petal.openZ - petal.closedZ) * u + breathe;
      petal.pivotNode.rotation.x = petal.closedX + (petal.openX - petal.closedX) * u;
      const spreadSign = petal.openZ >= 0 ? -1 : 1;
      petal.pivotNode.position.x = spreadSign * (0.06 + (petal.layer === 'outer' ? 0.26 : 0.18) * u);
    });

    const podShow = smoothstep(0.16, 0.9, p);
    podPivot.position.y = 0.96 + 0.48 * podShow + 0.16 * podWave;
    pod.rotation.z = 0.03 * Math.sin(time * 1.7) + 0.16 * podWave;
    const podScale = 0.72 + 0.38 * podShow;
    const podBase = sizeByW('lotus-pod', 1.28);
    pod.scale.set(podBase.w * podScale, podBase.h * podScale, 0.026);
    bloomAura.material.opacity = (0.12 + 0.78 * podShow + 0.15 * podWave) * (0.9 + 0.1 * Math.sin(time * 3.0));

    pollens.forEach((grainStar, i) => {
      const appear = smoothstep(0.32 + i * 0.05, 0.96, p);
      grainStar.visible = appear > 0.02;
      const angle = ((i - 2.5) / 2.5) * 1.15;
      const radius = 0.72 + 0.88 * appear + 0.12 * Math.sin(time * 2.4 + i);
      grainStar.position.set(
        Math.sin(angle) * radius * 1.35,
        1.32 + Math.cos(angle) * radius * 0.68 + 0.14 * Math.sin(time * 2.9 + i * 1.4),
        0.26 + 0.08 * appear,
      );
      const s = appear * (0.18 + 0.07 * Math.sin(time * 4.1 + i * 1.7));
      grainStar.scale.set(s, s, 0.015);
      grainStar.rotation.z = 0.45 * Math.sin(time * 2.2 + i);
    });

    miniBoat.position.y = 0.02 + 0.025 * Math.sin(time * 1.9);
    miniBoat.rotation.z = 0.04 * Math.sin(time * 1.6) + 0.05 * p;
    const cheerHop = 0.16 * Math.abs(Math.sin(time * 3.2)) * p;
    ant.position.y = 0.26 + cheerHop + 0.34 * antWave;
    ant.rotation.z = 0.12 * Math.sin(time * 3.2) * p + 0.18 * antWave;
  });
}

/** 每页精细定制的夏日微距荷塘侧逆光照方案 */
const PAGE_LIGHTING: Record<number, BookLighting> = {
  [-1]: { ambient: '#F3FAF6', key: '#FFF8E4', ambientIntensity: 2.38, keyIntensity: 1.56 },
  0: { ambient: '#F2FAF5', key: '#FFF8E2', ambientIntensity: 2.38, keyIntensity: 1.55 },
  1: { ambient: '#F0F9F7', key: '#FFF9E8', ambientIntensity: 2.42, keyIntensity: 1.58 },
  2: { ambient: '#E5F2F0', key: '#F3F9FA', ambientIntensity: 2.32, keyIntensity: 1.42 },
  3: { ambient: '#F2FAF4', key: '#FFF7DF', ambientIntensity: 2.38, keyIntensity: 1.55 },
  4: { ambient: '#EFFAF7', key: '#FFF9E5', ambientIntensity: 2.42, keyIntensity: 1.58 },
  5: { ambient: '#FAF5EC', key: '#FFF1C8', ambientIntensity: 2.44, keyIntensity: 1.68 },
};

/** 对应 voice.json dialogues[] 的纯英文角色点读短句 */
const ANT_DIALOGUES: readonly string[] = [
  'Ahoy! All aboard my green leaf boat!',
  'No wind? No problem! A twig makes a great paddle!',
  'Whoa! Look at the giant pink lotus flower!',
];

/** 《All Aboard the Leaf Boat!》完整 3D 机关书插件模块 */
export const leafBoatAhoy: BookStageModule = {
  slug: 'leaf-boat-ahoy',
  sheets: sheetsFromAtlasJson(atlasJson),
  atlas: atlasFromJson(atlasJson),
  bindingTheme: {
    boardDark: '#26493B',
    boardMid: '#4A7E66',
    boardLight: '#6A9C84',
    ribbon: '#B82B25',
  },
  audio: defaultBookAudio('leaf-boat-ahoy'),
  planSpread(manifest: BookManifest, index: number) {
    const spread = manifest.spreads[index];
    const builders = [
      buildSpread1LeafHop,
      buildSpread2SailLotus,
      buildSpread3StillMirror,
      buildSpread4TwigPaddle,
      buildSpread5RowRipples,
      buildSpread6LotusBloom,
    ] as const;

    return {
      floor: 'brook',
      sheets: ['sheet-1'],
      customEnvironment: true,
      lighting: PAGE_LIGHTING[index] ?? PAGE_LIGHTING[-1],
      groundBorder: {
        paper: '#F4F5E6',
        line: '#7AA08B99',
      },
      paintGround(ctx, pageIndex) {
        paintPondGround(ctx, pageIndex);
      },
      spread,
      build(set) {
        if (!spread) {
          buildCover(set);
          return;
        }
        const builder = builders[index] ?? buildSpread1LeafHop;
        builder(set, spread);
      },
    };
  },
  getCharacterDialogue(_characterId, spreadIndex) {
    const line =
      spreadIndex <= 1
        ? ANT_DIALOGUES[0]!
        : spreadIndex <= 4
          ? ANT_DIALOGUES[1]!
          : ANT_DIALOGUES[2]!;
    return {
      line,
      sfx: 'char-sfx',
    };
  },
};
