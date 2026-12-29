import type { PaperContext } from '../engine/paper/art.ts';

/** Match the little gilt inlay on the flat print, the turn and the raised panel. */
export function flowerSign(ctx: PaperContext, x: number, y: number, width: number, height: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-Math.PI / 36);
  ctx.fillStyle = '#605035';
  ctx.fillRect(-width / 2, -height / 2, width, height);
  ctx.strokeStyle = '#a97843';
  ctx.lineWidth = Math.max(1, .06 * height);
  ctx.strokeRect(-width / 2, -height / 2, width, height);
  ctx.fillStyle = '#ffda74';
  for (const u of [-width / 3, 0, width / 3]) {
    ctx.beginPath();
    ctx.arc(u, 0, .23 * height, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
