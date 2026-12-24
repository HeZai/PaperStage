import * as THREE from 'three';
import type { SpreadSpec } from '@paperstage/schema';

function drawFlower(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  petalRadius: number,
  petalColor: string,
  centerColor: string,
  petalCount = 6,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = petalColor;
  for (let i = 0; i < petalCount; i += 1) {
    const a = (i / petalCount) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(
      Math.cos(a) * petalRadius * 0.9,
      Math.sin(a) * petalRadius * 0.9,
      petalRadius * 0.62,
      petalRadius * 0.42,
      a,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.fillStyle = centerColor;
  ctx.beginPath();
  ctx.arc(0, 0, petalRadius * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSoftCloud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  color = 'rgba(255, 252, 244, 0.72)',
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx - 26 * scale, cy + 4 * scale, 20 * scale, 0, Math.PI * 2);
  ctx.arc(cx, cy - 6 * scale, 26 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 28 * scale, cy + 4 * scale, 19 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Generates a warm Pixar-storybook cardstock watercolor texture for either the left
 * or right page of a spread, with bespoke palettes, rooms, sky gradients, props,
 * and details for all 9 spreads of Pip's Honey Picnic.
 */
export function createPageCanvasTexture(
  spread: SpreadSpec,
  side: 'left' | 'right',
): THREE.CanvasTexture {
  const width = 512;
  const height = 680;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const baseColor = side === 'left' ? spread.leftPageColor : spread.rightPageColor;
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, width, height);

    // Subtle warm cotton paper grain dots
    ctx.fillStyle = 'rgba(170, 140, 105, 0.06)';
    for (let i = 0; i < 180; i += 1) {
      const gx = (i * 73) % width;
      const gy = (i * 137) % height;
      ctx.fillRect(gx, gy, 3, 2);
    }

    const idx = spread.index;

    if (idx === 0) {
      // SPREAD 01 — Wake Up (Warm Bear Bedroom)
      const wallGrad = ctx.createLinearGradient(0, 0, 0, height * 0.55);
      wallGrad.addColorStop(0, '#FDF6E4');
      wallGrad.addColorStop(1, '#F6E5C5');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, width, height * 0.54);

      // Soft warm wood floorboards
      ctx.fillStyle = 'rgba(222, 184, 134, 0.30)';
      ctx.fillRect(0, height * 0.54, width, height * 0.46);
      ctx.strokeStyle = 'rgba(176, 132, 86, 0.16)';
      ctx.lineWidth = 2;
      for (let y = height * 0.58; y < height; y += 36) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Braided sage-and-cream bedroom rug spanning near the center spine
      ctx.fillStyle = 'rgba(138, 180, 155, 0.28)';
      ctx.beginPath();
      ctx.ellipse(
        side === 'left' ? width * 0.78 : width * 0.22,
        height * 0.75,
        165,
        78,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 178, 104, 0.35)';
      ctx.lineWidth = 6;
      ctx.stroke();

      // Golden morning sunbeams streaming from right window
      if (side === 'right') {
        const sunGrad = ctx.createRadialGradient(width * 0.78, height * 0.2, 16, width * 0.78, height * 0.2, 160);
        sunGrad.addColorStop(0, 'rgba(255, 224, 128, 0.65)');
        sunGrad.addColorStop(1, 'rgba(255, 224, 128, 0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(0, 0, width, height * 0.6);

        ctx.fillStyle = 'rgba(255, 232, 162, 0.24)';
        ctx.beginPath();
        ctx.moveTo(width * 0.62, height * 0.16);
        ctx.lineTo(width * 0.94, height * 0.16);
        ctx.lineTo(width * 0.52, height * 0.72);
        ctx.lineTo(width * 0.16, height * 0.66);
        ctx.closePath();
        ctx.fill();
      }
    } else if (idx === 1) {
      // SPREAD 02 — Pack the Basket (Cream Wood Kitchen)
      const wallGrad = ctx.createLinearGradient(0, 0, 0, height * 0.48);
      wallGrad.addColorStop(0, '#FBF4E2');
      wallGrad.addColorStop(1, '#F1E2C4');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, width, height * 0.48);

      // Pastel cream checkered kitchen floor
      const tile = 44;
      for (let y = Math.floor(height * 0.48); y < height; y += tile) {
        for (let x = 0; x < width; x += tile) {
          if ((Math.floor(x / tile) + Math.floor(y / tile)) % 2 === 0) {
            ctx.fillStyle = 'rgba(218, 184, 140, 0.22)';
            ctx.fillRect(x, y, tile, tile);
          }
        }
      }

      // Cozy gingham kitchen runner & steaming teapot / apple accents
      ctx.fillStyle = 'rgba(229, 149, 78, 0.18)';
      ctx.fillRect(side === 'left' ? 48 : 32, height * 0.66, width - 80, 96);
      if (side === 'left') {
        // Painted warm loaf of bread silhouette
        ctx.fillStyle = 'rgba(214, 152, 84, 0.45)';
        ctx.beginPath();
        ctx.ellipse(width * 0.36, height * 0.74, 46, 26, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Painted red apple vignette near fridge
        ctx.fillStyle = 'rgba(224, 98, 82, 0.45)';
        ctx.beginPath();
        ctx.arc(width * 0.64, height * 0.72, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(111, 146, 114, 0.55)';
        ctx.beginPath();
        ctx.ellipse(width * 0.67, height * 0.67, 12, 6, -0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (idx === 2) {
      // SPREAD 03 — Uh-Oh! Empty Jar (Snack Pantry)
      const pantryGrad = ctx.createLinearGradient(0, 0, 0, height);
      pantryGrad.addColorStop(0, '#F8ECD3');
      pantryGrad.addColorStop(1, '#EFE0BE');
      ctx.fillStyle = pantryGrad;
      ctx.fillRect(0, 0, width, height);

      // Warm oak vertical wood pantry paneling
      ctx.strokeStyle = 'rgba(168, 126, 82, 0.16)';
      ctx.lineWidth = 2;
      for (let x = 42; x < width; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height * 0.56);
        ctx.stroke();
      }

      // Horizontal pantry shelf bands
      ctx.fillStyle = 'rgba(196, 148, 96, 0.24)';
      ctx.fillRect(28, height * 0.26, width - 56, 14);
      ctx.fillRect(28, height * 0.44, width - 56, 14);

      // Woven pantry rug
      ctx.fillStyle = 'rgba(229, 170, 104, 0.25)';
      ctx.beginPath();
      ctx.ellipse(width * 0.5, height * 0.76, 160, 68, 0, 0, Math.PI * 2);
      ctx.fill();

      // Floating golden dust motes in pantry light
      ctx.fillStyle = 'rgba(245, 206, 112, 0.48)';
      for (let i = 0; i < 14; i += 1) {
        const mx = 60 + ((i * 97) % (width - 120));
        const my = 90 + ((i * 61) % (height * 0.55));
        ctx.beginPath();
        ctx.arc(mx, my, 3 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (idx === 3) {
      // SPREAD 04 — Follow the Bee (Flower Garden Gate)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height * 0.44);
      skyGrad.addColorStop(0, '#EBF4F2');
      skyGrad.addColorStop(1, '#FAF4E3');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height * 0.44);
      drawSoftCloud(ctx, side === 'left' ? 150 : 340, 118, 0.95);

      // Lush pastel meadow grass
      ctx.fillStyle = 'rgba(168, 198, 148, 0.34)';
      ctx.fillRect(0, height * 0.42, width, height * 0.58);

      // Winding golden stepping-stone garden path
      ctx.strokeStyle = 'rgba(229, 192, 134, 0.65)';
      ctx.lineWidth = 58;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, height * 0.72);
      ctx.quadraticCurveTo(width * 0.5, height * 0.60, width, height * 0.72);
      ctx.stroke();

      // Stepping stones & pastel garden roses
      ctx.fillStyle = 'rgba(248, 236, 212, 0.78)';
      for (let s = 0; s < 5; s += 1) {
        ctx.beginPath();
        ctx.ellipse(64 + s * 96, height * (0.68 + (s % 2) * 0.03), 24, 13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      drawFlower(ctx, 96, height * 0.52, 16, 'rgba(242, 168, 148, 0.6)', '#F5CE70');
      drawFlower(ctx, width - 92, height * 0.54, 15, 'rgba(246, 206, 112, 0.65)', '#E5954E');
    } else if (idx === 4) {
      // SPREAD 05 — Across the Stream (Babbling Brook)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height * 0.36);
      skyGrad.addColorStop(0, '#E6F2F4');
      skyGrad.addColorStop(1, '#FAF5E6');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height * 0.36);

      // Mossy green stream banks
      ctx.fillStyle = 'rgba(164, 198, 148, 0.36)';
      ctx.fillRect(0, height * 0.34, width, height * 0.66);

      // Shimmering pastel-blue babbling brook flowing down the center spine
      const streamWidth = 128;
      const streamX = side === 'left' ? width - streamWidth : 0;
      const streamGrad = ctx.createLinearGradient(streamX, 0, streamX + streamWidth, 0);
      streamGrad.addColorStop(0, side === 'left' ? 'rgba(150, 198, 212, 0.08)' : 'rgba(122, 186, 208, 0.62)');
      streamGrad.addColorStop(1, side === 'left' ? 'rgba(122, 186, 208, 0.62)' : 'rgba(150, 198, 212, 0.08)');
      ctx.fillStyle = streamGrad;
      ctx.fillRect(streamX, height * 0.32, streamWidth, height * 0.68);

      // Sparkling water ripples & floating lily pads
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 3;
      for (let r = 0; r < 6; r += 1) {
        const ry = height * 0.42 + r * 58;
        const rx = side === 'left' ? width - 78 : 24;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.quadraticCurveTo(rx + 26, ry - 6, rx + 52, ry);
        ctx.stroke();
      }
      // Lily pad + pink lotus
      const padX = side === 'left' ? width - 58 : 62;
      ctx.fillStyle = 'rgba(118, 166, 118, 0.58)';
      ctx.beginPath();
      ctx.arc(padX, height * 0.78, 26, 0.25, Math.PI * 2 - 0.25);
      ctx.lineTo(padX, height * 0.78);
      ctx.fill();
      drawFlower(ctx, padX, height * 0.77, 9, 'rgba(244, 178, 174, 0.75)', '#F7D56F', 5);
    } else if (idx === 5) {
      // SPREAD 06 — Hide & Seek (Giant Cream Flower Field)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height * 0.42);
      skyGrad.addColorStop(0, '#F5F4E6');
      skyGrad.addColorStop(1, '#FCF4DD');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height * 0.42);
      drawSoftCloud(ctx, side === 'left' ? 160 : 350, 108, 1.0);

      // Sunlit cream-and-sage rolling meadow
      ctx.fillStyle = 'rgba(176, 206, 152, 0.34)';
      ctx.beginPath();
      ctx.moveTo(0, height * 0.46);
      ctx.quadraticCurveTo(width * 0.5, height * 0.36, width, height * 0.46);
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fill();

      // Oversized yellow, blush-pink & sky-blue meadow blooms
      drawFlower(ctx, 115, height * 0.62, 34, 'rgba(246, 208, 104, 0.52)', '#E5954E');
      drawFlower(ctx, 278, height * 0.74, 30, 'rgba(242, 178, 164, 0.52)', '#F7D56F');
      drawFlower(ctx, 396, height * 0.58, 28, 'rgba(158, 195, 214, 0.52)', '#FFF5D6');
      drawFlower(ctx, 170, height * 0.84, 24, 'rgba(255, 244, 206, 0.72)', '#E8B858');

      // Gentle breeze swirls
      ctx.strokeStyle = 'rgba(255, 250, 236, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(44, height * 0.32);
      ctx.bezierCurveTo(160, height * 0.28, 280, height * 0.36, 440, height * 0.30);
      ctx.stroke();
    } else if (idx === 6) {
      // SPREAD 07 — Too High! (Towering Honey Tree)
      const canopyGrad = ctx.createLinearGradient(0, 0, 0, height * 0.55);
      canopyGrad.addColorStop(0, '#DCE8CE');
      canopyGrad.addColorStop(1, '#FAF2DC');
      ctx.fillStyle = canopyGrad;
      ctx.fillRect(0, 0, width, height * 0.55);

      // Warm forest floor & dappled golden honey glow
      ctx.fillStyle = 'rgba(170, 196, 138, 0.36)';
      ctx.fillRect(0, height * 0.52, width, height * 0.48);

      const glowX = side === 'left' ? width : 0;
      const honeyGlow = ctx.createRadialGradient(glowX, height * 0.24, 12, glowX, height * 0.24, 210);
      honeyGlow.addColorStop(0, 'rgba(247, 206, 98, 0.52)');
      honeyGlow.addColorStop(1, 'rgba(247, 206, 98, 0)');
      ctx.fillStyle = honeyGlow;
      ctx.fillRect(0, 0, width, height * 0.65);

      // Curling honey-tree roots radiating from center spine
      ctx.strokeStyle = 'rgba(164, 114, 68, 0.36)';
      ctx.lineWidth = 22;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(side === 'left' ? width : 0, height * 0.64);
      ctx.quadraticCurveTo(width * 0.5, height * 0.70, side === 'left' ? width * 0.22 : width * 0.78, height * 0.82);
      ctx.stroke();
    } else if (idx === 7) {
      // SPREAD 08 — Picnic Feast (Sunny Picnic Meadow)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height * 0.4);
      skyGrad.addColorStop(0, '#FDF5DF');
      skyGrad.addColorStop(1, '#F9EBC8');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height * 0.4);

      // Sunny green meadow
      ctx.fillStyle = 'rgba(168, 200, 146, 0.36)';
      ctx.fillRect(0, height * 0.38, width, height * 0.62);

      // Classic warm peach-and-cream gingham picnic blanket
      const bx = side === 'left' ? width * 0.22 : 0;
      const bw = width * 0.78;
      const by = height * 0.54;
      const bh = height * 0.34;
      ctx.fillStyle = 'rgba(255, 248, 232, 0.82)';
      ctx.fillRect(bx, by, bw, bh);
      const cell = 32;
      ctx.fillStyle = 'rgba(229, 138, 104, 0.24)';
      for (let y = by; y < by + bh; y += cell) {
        ctx.fillRect(bx, y, bw, cell * 0.5);
      }
      for (let x = bx; x < bx + bw; x += cell) {
        ctx.fillRect(x, by, cell * 0.5, bh);
      }

      // Golden celebration sparkles
      ctx.fillStyle = 'rgba(246, 198, 86, 0.65)';
      for (let i = 0; i < 12; i += 1) {
        const sx = 64 + ((i * 89) % (width - 128));
        const sy = 96 + ((i * 53) % (height * 0.38));
        ctx.beginPath();
        ctx.arc(sx, sy, 4 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // SPREAD 09 — Sweet Good Night (Golden Sunset Hillside)
      const sunsetGrad = ctx.createLinearGradient(0, 0, 0, height * 0.62);
      sunsetGrad.addColorStop(0, '#6E6C96'); // soft twilight lavender-indigo
      sunsetGrad.addColorStop(0.38, '#C98A7A'); // warm rose dusk
      sunsetGrad.addColorStop(0.74, '#F1B975'); // glowing amber sunset
      sunsetGrad.addColorStop(1, '#F8DEB0'); // warm honey horizon
      ctx.fillStyle = sunsetGrad;
      ctx.fillRect(0, 0, width, height * 0.64);

      // Tiny crescent moon & twinkling twilight stars on left sky
      if (side === 'left') {
        ctx.fillStyle = 'rgba(255, 247, 214, 0.9)';
        ctx.beginPath();
        ctx.arc(130, 128, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7E789E';
        ctx.beginPath();
        ctx.arc(142, 122, 22, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Warm setting sun glow on right horizon
        const sunOrb = ctx.createRadialGradient(width * 0.68, height * 0.44, 14, width * 0.68, height * 0.44, 130);
        sunOrb.addColorStop(0, 'rgba(255, 232, 152, 0.92)');
        sunOrb.addColorStop(0.5, 'rgba(245, 178, 92, 0.45)');
        sunOrb.addColorStop(1, 'rgba(245, 178, 92, 0)');
        ctx.fillStyle = sunOrb;
        ctx.fillRect(0, 0, width, height * 0.64);
      }

      // Layered rolling twilight hills
      ctx.fillStyle = 'rgba(138, 124, 114, 0.42)';
      ctx.beginPath();
      ctx.moveTo(0, height * 0.56);
      ctx.quadraticCurveTo(width * 0.5, height * 0.46, width, height * 0.58);
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(104, 130, 108, 0.58)';
      ctx.beginPath();
      ctx.moveTo(0, height * 0.68);
      ctx.quadraticCurveTo(width * 0.48, height * 0.58, width, height * 0.70);
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fill();

      // Glowing golden twilight fireflies across the hillside
      for (let i = 0; i < 18; i += 1) {
        const fx = 52 + ((i * 83) % (width - 104));
        const fy = height * 0.42 + ((i * 59) % (height * 0.46));
        const halo = ctx.createRadialGradient(fx, fy, 1, fx, fy, 14);
        halo.addColorStop(0, 'rgba(255, 244, 168, 0.95)');
        halo.addColorStop(0.5, 'rgba(255, 214, 102, 0.45)');
        halo.addColorStop(1, 'rgba(255, 214, 102, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(fx, fy, 14, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Warm paper vignette toward the spine for realistic book crease shadow
    const spineGrad =
      side === 'left'
        ? ctx.createLinearGradient(width - 96, 0, width, 0)
        : ctx.createLinearGradient(0, 0, 96, 0);
    spineGrad.addColorStop(0, 'rgba(130, 96, 62, 0)');
    spineGrad.addColorStop(1, 'rgba(130, 96, 62, 0.16)');
    ctx.fillStyle = spineGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle cream cardstock inner border
    ctx.strokeStyle = idx === 8 ? 'rgba(255, 232, 186, 0.35)' : 'rgba(182, 150, 114, 0.3)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, width - 48, height - 48);

    // Top small chapter label
    ctx.fillStyle = idx === 8 ? 'rgba(255, 246, 224, 0.88)' : 'rgba(110, 84, 62, 0.68)';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = side === 'left' ? 'left' : 'right';
    const headerX = side === 'left' ? 44 : width - 44;
    ctx.fillText(
      side === 'left' ? spread.title : `Spread ${spread.index + 1}`,
      headerX,
      60,
    );

    // Bottom page number
    const pageNum = spread.index * 2 + (side === 'left' ? 1 : 2);
    ctx.fillStyle = idx === 8 ? 'rgba(255, 242, 208, 0.82)' : 'rgba(110, 84, 62, 0.58)';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${pageNum}`, width / 2, height - 38);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
