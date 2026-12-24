import * as THREE from 'three';
import type { SpreadSpec } from '@paperstage/schema';

/**
 * Generates a warm cream storybook cardstock texture for either the left or right
 * page of a spread, with spread-specific watercolor illustrations (bedroom rug,
 * kitchen tiles, sunny meadow, garden flower path, sparkling stream).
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

    // Subtle warm paper grain dots
    ctx.fillStyle = 'rgba(170, 140, 105, 0.06)';
    for (let i = 0; i < 160; i += 1) {
      const gx = ((i * 73) % width);
      const gy = ((i * 137) % height);
      ctx.fillRect(gx, gy, 3, 2);
    }

    // Spread-specific storybook watercolor background art
    if (spread.index === 0) {
      // Spread 1: Cozy sunlit bedroom braided rug & warm floorboard wash
      ctx.fillStyle = 'rgba(232, 198, 148, 0.24)';
      ctx.fillRect(0, height * 0.52, width, height * 0.48);
      ctx.fillStyle = 'rgba(138, 180, 155, 0.22)';
      ctx.beginPath();
      ctx.ellipse(side === 'left' ? width * 0.72 : width * 0.28, height * 0.74, 150, 74, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (spread.index === 1) {
      // Spread 2: Soft pastel cream checkered kitchen floor
      const tile = 44;
      for (let y = Math.floor(height * 0.48); y < height; y += tile) {
        for (let x = 0; x < width; x += tile) {
          if (((Math.floor(x / tile) + Math.floor(y / tile)) % 2) === 0) {
            ctx.fillStyle = 'rgba(218, 184, 140, 0.18)';
            ctx.fillRect(x, y, tile, tile);
          }
        }
      }
    } else if (spread.index === 3) {
      // Spread 4: Winding sunny garden stepping-stone path
      ctx.fillStyle = 'rgba(176, 204, 158, 0.28)';
      ctx.fillRect(0, height * 0.44, width, height * 0.56);
      ctx.strokeStyle = 'rgba(229, 192, 134, 0.65)';
      ctx.lineWidth = 54;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, height * 0.72);
      ctx.quadraticCurveTo(width * 0.5, height * 0.62, width, height * 0.72);
      ctx.stroke();
    } else if (spread.index === 4) {
      // Spread 5: Sparkling blue stream flowing down the center spine
      ctx.fillStyle = 'rgba(176, 204, 158, 0.28)';
      ctx.fillRect(0, height * 0.36, width, height * 0.64);
      const streamX = side === 'left' ? width - 95 : 0;
      const streamGrad = ctx.createLinearGradient(streamX, 0, streamX + 95, 0);
      streamGrad.addColorStop(0, side === 'left' ? 'rgba(150, 198, 212, 0.08)' : 'rgba(130, 188, 208, 0.52)');
      streamGrad.addColorStop(1, side === 'left' ? 'rgba(130, 188, 208, 0.52)' : 'rgba(150, 198, 212, 0.08)');
      ctx.fillStyle = streamGrad;
      ctx.fillRect(streamX, 0, 95, height);
    } else {
      // Spread 3: Soft pastel meadow hill wash
      ctx.save();
      ctx.fillStyle = side === 'left' ? 'rgba(181, 204, 166, 0.28)' : 'rgba(232, 189, 126, 0.22)';
      ctx.beginPath();
      if (side === 'left') {
        ctx.moveTo(0, height * 0.72);
        ctx.quadraticCurveTo(width * 0.55, height * 0.55, width, height * 0.68);
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
      } else {
        ctx.moveTo(0, height * 0.68);
        ctx.quadraticCurveTo(width * 0.45, height * 0.58, width, height * 0.74);
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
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
    ctx.strokeStyle = 'rgba(182, 150, 114, 0.3)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, width - 48, height - 48);

    // Top small chapter label
    ctx.fillStyle = 'rgba(110, 84, 62, 0.65)';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = side === 'left' ? 'left' : 'right';
    const headerX = side === 'left' ? 44 : width - 44;
    ctx.fillText(
      side === 'left' ? spread.title : `Spread ${spread.index + 1}`,
      headerX,
      60,
    );

    // Decorative sun or leaf motif in corner
    ctx.fillStyle = side === 'left' ? 'rgba(229, 149, 78, 0.28)' : 'rgba(111, 146, 114, 0.28)';
    ctx.beginPath();
    ctx.arc(side === 'left' ? 84 : width - 84, 126, 24, 0, Math.PI * 2);
    ctx.fill();

    // Bottom page number
    const pageNum = spread.index * 2 + (side === 'left' ? 1 : 2);
    ctx.fillStyle = 'rgba(110, 84, 62, 0.58)';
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
