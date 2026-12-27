import { paint, context, surface, type PaperContext } from './art.ts';

type Ctx = PaperContext;
export type Floor = 'home' | 'cover' | 'banquet' | 'path' | 'brook' | 'lawn' | 'evening';

export function randomSource(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function grain(c: Ctx, strength = 0.045) {
  const rand = randomSource(59);
  const size = 196;
  const tile = surface(size, size);
  const t = context(tile);
  const pixels = t.createImageData(size, size);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const gray = rand() > 0.5 ? 255 : 0;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = gray;
    pixels.data[i + 3] = Math.floor((rand() + rand()) * 255 * strength);
  }
  t.putImageData(pixels, 0, 0);
  c.save();
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = c.createPattern(tile, 'repeat')!;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.restore();
}

export function gingham(c: Ctx, x: number, y: number, w: number, h: number, cell: number) {
  c.save();
  c.translate(x, y);
  c.shadowColor = '#82542f75';
  c.shadowBlur = 11;
  c.shadowOffsetX = -6;
  c.shadowOffsetY = 9;
  c.fillStyle = '#fff4d6';
  c.beginPath();
  c.roundRect(0, 0, w, h, 12);
  c.fill();
  c.clip();
  c.shadowColor = 'transparent';
  c.fillStyle = '#e3362c93';
  for (let i = 0; i < w; i += cell * 2) c.fillRect(i, 0, cell, h);
  for (let i = 0; i < h; i += cell * 2) c.fillRect(0, i, w, cell);
  c.strokeStyle = '#ffffff75';
  c.lineWidth = 1.5;
  c.beginPath();
  for (let i = 0; i < w; i += 5) {
    c.moveTo(i, 0);
    c.lineTo(i, h);
  }
  for (let i = 0; i < h; i += 7) {
    c.moveTo(0, i);
    c.lineTo(w, i);
  }
  c.stroke();
  c.strokeStyle = '#fff3d0';
  c.lineWidth = 3;
  c.setLineDash([8, 5]);
  c.strokeRect(9, 9, w - 18, h - 18);
  c.restore();
}

function meadow(c: Ctx, index: number, floor: Floor) {
  const rand = randomSource(index + 311);
  const wash = c.createLinearGradient(0, 90, 0, 925);
  const dark = floor === 'evening';
  wash.addColorStop(0, dark ? '#627683' : '#9bb462');
  wash.addColorStop(0.65, dark ? '#809075' : '#cddc87');
  wash.addColorStop(1, dark ? '#d6ac78' : '#e2e7a2');
  c.fillStyle = wash;
  c.fillRect(0, 0, 1536, 1024);
  for (let i = 0; i < 4000; i++) {
    const x = rand() * 1536,
      y = rand() * 1024;
    c.beginPath();
    c.ellipse(x, y, rand() * 22 + 2, rand() * 5 + 2, rand() * 0.6, 0, Math.PI * 2);
    c.fillStyle = ['#55834020', '#ffef8738', '#fffdd92b', '#438a6826'][i % 4]!;
    c.fill();
  }
  c.lineCap = 'round';
  for (let i = 0; i < 280; i++) {
    const x = rand() * 1536,
      y = rand() * 1024;
    c.lineWidth = rand() * 5 + 1;
    c.strokeStyle = rand() > 0.5 ? '#59814673' : '#f2f49c8c';
    c.beginPath();
    c.moveTo(x - 6, y - 8);
    c.lineTo(x, y);
    c.lineTo(x + 4, y - 14);
    c.stroke();
    if (i % 4 === 0) {
      c.fillStyle = i % 8 === 0 ? '#fffbe4' : '#ffdb35';
      for (let j = 0; j < 5; j++) {
        c.beginPath();
        c.ellipse(x + Math.sin(j * 1.2566) * 6, y + Math.cos(j * 1.2566) * 6, 5, 7, j, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#e69931';
      c.beginPath();
      c.arc(x, y, 4, 0, Math.PI * 2);
      c.fill();
    }
  }
  if (floor === 'cover' || floor === 'banquet') {
    c.save();
    c.translate(768, 650);
    c.rotate(index === -1 ? -0.06 : 0.075);
    gingham(c, -430, -209, 860, 430, 42);
    c.restore();
  }
  if (floor === 'path') {
    c.strokeStyle = '#efd087';
    c.lineWidth = 220;
    c.beginPath();
    c.moveTo(-10, 650);
    c.bezierCurveTo(850, 730, 620, 350, 1290, -50);
    c.stroke();
  }
  if (floor === 'brook') {
    c.strokeStyle = '#7dd4de';
    c.lineWidth = 460;
    c.beginPath();
    c.moveTo(835, 0);
    c.bezierCurveTo(460, 320, 990, 690, 697, 1060);
    c.stroke();
    for (let i = 0; i < 170; ++i) {
      const x = 750 + rand() * 300 - 150;
      const y = rand() * 1024;
      c.strokeStyle = i % 2 ? '#fffaf79c' : '#48879d53';
      c.lineWidth = rand() * 4 + 1;
      c.beginPath();
      c.moveTo(x - 25, y);
      c.quadraticCurveTo(x, y + 8, x + 25, y - 4);
      c.stroke();
    }
  }
}

function floorboards(c: Ctx, index: number) {
  const rand = randomSource(181);
  c.fillStyle = '#a6674a';
  c.fillRect(0, 0, 1536, 1024);
  for (let y = 0; y < 1024; y += 118) {
    for (let x = -rand() * 690; x < 1536; x += 690) {
      c.fillStyle = ['#ebb97d', '#edc594', '#f2cc98', '#e9b47f'][Math.floor(rand() * 4)]!;
      c.fillRect(x, y, 687, 115);
      for (let v = 0; v < 48; v++) {
        c.strokeStyle = v % 3 ? '#c979441e' : '#fff7db45';
        c.lineWidth = rand() * 4;
        const y0 = y + rand() * 115;
        c.beginPath();
        c.moveTo(x, y0);
        c.bezierCurveTo(x + 120, y0 + rand() * 8, x + 440, y0 - rand() * 12, x + 687, y0);
        c.stroke();
      }
    }
  }
  for (let i = 0; i < 14; i++) {
    c.beginPath();
    c.ellipse(765, 604, 505 - i * 9, 244 - i * 7, 0, 0, Math.PI * 2);
    c.fillStyle = [
      '#83503366',
      '#fdefcb',
      index === 2 ? '#d27955' : '#769f8a',
      '#a4bf95',
      '#fef1ca',
      '#95b693',
    ][Math.min(i, 5)]!;
    c.fill();
    c.strokeStyle = '#fff5cf65';
    c.lineWidth = 5;
    c.stroke();
  }
}

export function groundImage(
  index: number,
  floor: Floor,
  customDraw?: (ctx: PaperContext, index: number) => void,
  border?: { paper?: string; line?: string },
) {
  const { image } = paint(1536, 1024, (c) => {
    c.fillStyle = border?.paper ?? '#fff0cc';
    c.fillRect(0, 0, 1536, 1024);
    c.save();
    c.beginPath();
    c.roundRect(32, 39, 1472, 924, 20);
    c.clip();
    if (customDraw) customDraw(c, index);
    else if (floor === 'home') floorboards(c, index);
    else meadow(c, index, floor);
    const light = c.createLinearGradient(0, 0, 0, 950);
    light.addColorStop(0, '#784b3177');
    light.addColorStop(0.65, '#b47c3405');
    light.addColorStop(1, '#fff5d95c');
    c.fillStyle = light;
    c.fillRect(0, 0, 1536, 1024);
    c.restore();
    c.strokeStyle = border?.line ?? '#ddaa5c92';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(19, 24, 1498, 962, 20);
    c.stroke();
    const crease = c.createLinearGradient(0, 0, 1536, 0);
    for (const [p, color] of [
      [0, '#bb814841'],
      [0.02, '#ffe89800'],
      [0.27, '#fff9ec40'],
      [0.45, '#c0875100'],
      [0.49, '#71432438'],
      [0.5, '#63371499'],
      [0.52, '#76482e26'],
      [0.57, '#ffe9ac00'],
      [0.78, '#fff9ec29'],
      [1, '#bf99662b'],
    ] as const) {
      crease.addColorStop(p, color);
    }
    c.fillStyle = crease;
    c.fillRect(0, 0, 1536, 1024);
    grain(c);
  });
  return image;
}

export function sky(night = false, room = false) {
  return paint(1100, 470, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 420);
    g.addColorStop(0, night ? '#5a577e' : room ? '#fbddae' : '#87d3e7');
    g.addColorStop(0.68, night ? '#ffab71' : room ? '#fff5da' : '#daf2e9');
    g.addColorStop(1, night ? '#ffdf97' : '#fff5cd');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 470);
    c.lineTo(0, 275);
    c.bezierCurveTo(0, 120, 155, 68, 285, 102);
    c.bezierCurveTo(392, -30, 699, -30, 805, 87);
    c.bezierCurveTo(951, 35, 1100, 124, 1100, 296);
    c.lineTo(1100, 470);
    c.closePath();
    c.fill();
    c.save();
    c.clip();
    if (room) {
      for (let i = 0; i < 1100; i += 42) {
        c.fillStyle = '#ecc48e69';
        c.fillRect(i, 0, 14, 430);
        for (let j = 0; j < 470; j += 48) {
          c.fillStyle = '#c18a575e';
          c.beginPath();
          c.ellipse(i + 28, j, 3, 5, 0, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.fillStyle = '#95b3a0';
      c.fillRect(0, 315, 1100, 156);
      c.fillStyle = '#be9861';
      c.fillRect(0, 306, 1100, 10);
      c.fillStyle = '#fff0c8';
      c.fillRect(0, 302, 1100, 5);
    } else {
      const rand = randomSource(304);
      for (let i = 0; i < 160; i++) {
        c.fillStyle = i % 2 === 0 ? '#fffffc0c' : '#fffffc0a';
        c.beginPath();
        c.ellipse(rand() * 1100, rand() * 470, rand() * 100 + 5, rand() * 46, rand() * 0.3, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
    grain(c);
  });
}

export function cloud() {
  return paint(365, 156, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 150);
    g.addColorStop(0, '#fffef2');
    g.addColorStop(1, '#ffedcf');
    c.fillStyle = g;
    c.fill(
      new Path2D(
        'M 55 144 C -16 144 -4 81 61 90 C 52 51 94 35 122 52 C 141 -15 249 -7 243 79 C 281 46 318 70 313 99 C 371 98 371 144 312 144 Z',
      ),
    );
    grain(c);
  });
}

/** 多层透明水彩晕染笔触（适合柔和绘本底色、天空与柔光墙面） */
export function watercolorWash(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  colors: readonly string[],
  seed = 101,
) {
  const rand = randomSource(seed);
  c.save();
  const base = c.createLinearGradient(x, y, x, y + h);
  colors.forEach((hex, idx) => base.addColorStop(idx / Math.max(1, colors.length - 1), hex));
  c.fillStyle = base;
  c.fillRect(x, y, w, h);
  // 叠涂半透柔边晕染斑块，模拟纸面水彩渗透
  for (let i = 0; i < 38; i++) {
    const cx = x + rand() * w;
    const cy = y + rand() * h;
    const rx = (0.08 + rand() * 0.22) * w;
    const ry = (0.06 + rand() * 0.18) * h;
    const col = colors[i % colors.length]!;
    const grad = c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
    grad.addColorStop(0, col);
    grad.addColorStop(1, 'transparent');
    c.globalAlpha = 0.08 + rand() * 0.12;
    c.fillStyle = grad;
    c.beginPath();
    c.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** 厚涂油画/丙烯短刷笔触（适合小熊夜空、鲸鱼海洋、荷塘、小火车、土壤肌理） */
export function impastoStrokes(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: readonly string[],
  count = 420,
  seed = 211,
  angleBase = 0,
  swirl = false,
) {
  const rand = randomSource(seed);
  c.save();
  c.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const px = x + rand() * w;
    const py = y + rand() * h;
    const len = 16 + rand() * 44;
    const width = 5 + rand() * 14;
    const angle = swirl
      ? Math.atan2(py - (y + h * 0.45), px - (x + w * 0.5)) + Math.PI / 2 + (rand() - 0.5) * 0.35
      : angleBase + (rand() - 0.5) * 0.45;
    c.globalAlpha = 0.16 + rand() * 0.28;
    c.strokeStyle = palette[i % palette.length]!;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(px - Math.cos(angle) * len * 0.5, py - Math.sin(angle) * len * 0.5);
    c.quadraticCurveTo(
      px + (rand() - 0.5) * 14,
      py + (rand() - 0.5) * 14,
      px + Math.cos(angle) * len * 0.5,
      py + Math.sin(angle) * len * 0.5,
    );
    c.stroke();
  }
  c.restore();
}

/** 细腻彩铅斜向短排线质感（适合小象雨靴、刺猬雨廊、小勺厨房） */
export function coloredPencilHatch(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  colors: readonly string[],
  count = 520,
  seed = 313,
  angle = -0.35,
) {
  const rand = randomSource(seed);
  c.save();
  c.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const px = x + rand() * w;
    const py = y + rand() * h;
    const len = 10 + rand() * 26;
    const a = angle + (rand() - 0.5) * 0.18;
    c.globalAlpha = 0.12 + rand() * 0.2;
    c.strokeStyle = colors[i % colors.length]!;
    c.lineWidth = 1.2 + rand() * 2.2;
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
    c.stroke();
  }
  c.restore();
}

/** 清脆斜向雨丝与细小水雾点（适合雨天场景） */
export function rainStreaks(
  c: Ctx,
  w: number,
  h: number,
  color = '#eaf6ff',
  count = 160,
  seed = 409,
  slant = -0.22,
) {
  const rand = randomSource(seed);
  c.save();
  c.lineCap = 'round';
  c.strokeStyle = color;
  for (let i = 0; i < count; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const len = 24 + rand() * 58;
    c.globalAlpha = 0.18 + rand() * 0.36;
    c.lineWidth = 1.2 + rand() * 2.1;
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(px + Math.sin(slant) * len, py + Math.cos(slant) * len);
    c.stroke();
  }
  c.restore();
}

/** 水面波纹与碎金/银白波光（适合池塘、深海、荷塘与雨洼） */
export function waterRipples(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  highlight = '#ffffff',
  shadow = '#1b4761',
  count = 130,
  seed = 521,
) {
  const rand = randomSource(seed);
  c.save();
  c.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const px = x + rand() * w;
    const py = y + rand() * h;
    const span = 22 + rand() * 68;
    const light = i % 2 === 0;
    c.strokeStyle = light ? highlight : shadow;
    c.globalAlpha = light ? 0.24 + rand() * 0.28 : 0.14 + rand() * 0.2;
    c.lineWidth = 1.5 + rand() * 3.5;
    c.beginPath();
    c.moveTo(px - span * 0.5, py);
    c.quadraticCurveTo(px, py + (light ? -5 : 5), px + span * 0.5, py);
    c.stroke();
  }
  c.restore();
}

/** 星空星点与柔和月晕光斑（适合夜空绘本） */
export function starryGlow(
  c: Ctx,
  w: number,
  h: number,
  count = 95,
  seed = 617,
  glowCenter?: [number, number, number, string],
) {
  const rand = randomSource(seed);
  c.save();
  if (glowCenter) {
    const [gx, gy, gr, col] = glowCenter;
    const aura = c.createRadialGradient(gx, gy, gr * 0.08, gx, gy, gr);
    aura.addColorStop(0, col);
    aura.addColorStop(1, 'transparent');
    c.globalAlpha = 0.55;
    c.fillStyle = aura;
    c.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < count; i++) {
    const sx = rand() * w;
    const sy = rand() * h;
    const r = 1.1 + rand() * 3.2;
    c.globalAlpha = 0.35 + rand() * 0.6;
    c.fillStyle = i % 3 === 0 ? '#fff4b5' : '#fffdf4';
    c.beginPath();
    c.arc(sx, sy, r, 0, Math.PI * 2);
    c.fill();
    if (i % 7 === 0) {
      c.fillRect(sx - r * 3.2, sy - 0.8, r * 6.4, 1.6);
      c.fillRect(sx - 0.8, sy - r * 3.2, 1.6, r * 6.4);
    }
  }
  c.restore();
}

/** 地下凹凸赤褐土壤剖面、砾石颗粒与湿润渗水带（适合种子萌芽绘本） */
export function soilCrossSection(
  c: Ctx,
  w: number,
  h: number,
  surfaceY = 230,
  moisture = 0.25,
  seed = 733,
) {
  const rand = randomSource(seed);
  c.save();
  // 土壤主色渐变
  const soil = c.createLinearGradient(0, surfaceY, 0, h);
  soil.addColorStop(0, '#7c4825');
  soil.addColorStop(0.42, '#5c341a');
  soil.addColorStop(1, '#32180c');
  c.fillStyle = soil;
  c.beginPath();
  c.moveTo(0, h);
  c.lineTo(0, surfaceY);
  for (let x = 0; x <= w; x += 64) {
    c.lineTo(x, surfaceY + Math.sin(x * 0.015 + seed) * 10);
  }
  c.lineTo(w, h);
  c.closePath();
  c.fill();
  c.clip();
  // 若有雨水渗润，叠加顶部深褐潮湿带
  if (moisture > 0) {
    const damp = c.createLinearGradient(0, surfaceY, 0, surfaceY + (h - surfaceY) * moisture);
    damp.addColorStop(0, '#2a120890');
    damp.addColorStop(1, '#2a120800');
    c.fillStyle = damp;
    c.fillRect(0, surfaceY, w, h - surfaceY);
  }
  // 凹凸厚涂泥土颗粒与卵石
  for (let i = 0; i < 650; i++) {
    const px = rand() * w;
    const py = surfaceY + 8 + rand() * (h - surfaceY);
    const rx = 3 + rand() * 14;
    const ry = 2 + rand() * 9;
    c.fillStyle = ['#4e2914', '#8b532c', '#3b1e0f', '#9b6a48', '#684025'][i % 5]!;
    c.globalAlpha = 0.26 + rand() * 0.45;
    c.beginPath();
    c.ellipse(px, py, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 28; i++) {
    const px = rand() * w;
    const py = surfaceY + 40 + rand() * (h - surfaceY - 80);
    const rx = 10 + rand() * 18;
    const ry = 7 + rand() * 12;
    c.globalAlpha = 0.82;
    c.fillStyle = i % 2 ? '#8c6954' : '#735746';
    c.beginPath();
    c.ellipse(px, py, rx, ry, rand() * 0.7, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#bba18a55';
    c.beginPath();
    c.ellipse(px - rx * 0.2, py - ry * 0.25, rx * 0.45, ry * 0.35, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** 可定制任意原画风色板与纹理的圆拱纸艺天幕 */
export function skyBackdrop(
  colors: readonly string[],
  decorate?: (ctx: PaperContext, w: number, h: number) => void,
) {
  return paint(1100, 470, (c) => {
    c.beginPath();
    c.moveTo(0, 470);
    c.lineTo(0, 275);
    c.bezierCurveTo(0, 120, 155, 68, 285, 102);
    c.bezierCurveTo(392, -30, 699, -30, 805, 87);
    c.bezierCurveTo(951, 35, 1100, 124, 1100, 296);
    c.lineTo(1100, 470);
    c.closePath();
    c.save();
    c.clip();
    watercolorWash(c, 0, 0, 1100, 470, colors, 307);
    decorate?.(c, 1100, 470);
    c.restore();
    grain(c);
  });
}
