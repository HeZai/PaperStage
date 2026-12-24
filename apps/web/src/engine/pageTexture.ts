import * as THREE from 'three';
import type { SpreadSpec } from '@paperstage/schema';

/**
 * Generates a warm cream storybook cardstock texture for either the left or right
 * page of a spread, including gentle watercolor hill washes, page number, and subtle frame.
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

    // Warm paper vignette toward the spine for realistic book crease shadow
    const spineGrad =
      side === 'left'
        ? ctx.createLinearGradient(width - 90, 0, width, 0)
        : ctx.createLinearGradient(0, 0, 90, 0);
    spineGrad.addColorStop(0, 'rgba(130, 96, 62, 0)');
    spineGrad.addColorStop(1, 'rgba(130, 96, 62, 0.14)');
    ctx.fillStyle = spineGrad;
    ctx.fillRect(0, 0, width, height);

    // Soft pastel meadow hill wash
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

    // Subtle cream cardstock inner border
    ctx.strokeStyle = 'rgba(182, 150, 114, 0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, width - 48, height - 48);

    // Top small chapter label
    ctx.fillStyle = 'rgba(110, 84, 62, 0.62)';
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
    ctx.arc(side === 'left' ? 84 : width - 84, 130, 26, 0, Math.PI * 2);
    ctx.fill();

    // Bottom page number
    const pageNum = spread.index * 2 + (side === 'left' ? 1 : 2);
    ctx.fillStyle = 'rgba(110, 84, 62, 0.55)';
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
