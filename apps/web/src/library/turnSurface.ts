import type { ThreeTurn } from './threeTurn.ts';
import { BOOK_PAGE_WIDTH, evaluateCurvedPagePoint } from '../engine/pageCurve.ts';

/** A strip runs from the top to the bottom of a sheet. The front is text,
 * the reverse is the next illustration. Both are viewed right-side up. */
export function projectStrip(u: number, progress: number, left: number, right: number) {
  const point = evaluateCurvedPagePoint(u, 0, progress);
  const cos = point.x / BOOK_PAGE_WIDTH;
  const scale = 1 / (1 - point.y / (BOOK_PAGE_WIDTH * 6.5));
  // The outer tip can approach the viewer but stays inside the boards.
  const perspective = 1 + (scale - 1) * (1 - cos * cos);
  const x = left + cos * perspective * (cos < 0 ? left : right);
  return { x, scale, light: point.ny };
}

type Sheet = HTMLCanvasElement;
export interface Leaves {
  ratio: number;
  picture: Sheet;
  words: Sheet;
  left: number;
  right: number;
  height: number;
}

type Context = CanvasRenderingContext2D;
const paper = '#fffdf5';

/** Texture at the actual glyph positions, including wrapped English.
 * Never serialises markup, sends page content out, or touches live controls. */
function typeset(ctx: Context, page: HTMLElement, origin: DOMRect) {
  const range = document.createRange();
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (!node.textContent?.trim() || !parent || parent.closest('dialog, svg, [aria-hidden]')) continue;
    const style = getComputedStyle(parent);
    ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    ctx.fillStyle = style.color;
    ctx.textBaseline = 'middle';
    // Keep words together to preserve kerning.
    for (const match of node.textContent.matchAll(/[A-Za-zÀ-ž’'.,!?-]+|[^\s]/gu)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const box = range.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      ctx.fillText(match[0], box.left - origin.left, box.top + box.height / 2 - origin.top, box.width + 1);
    }
  }
}

function leaf(page: HTMLElement, ratio: number) {
  const box = page.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.width * ratio);
  canvas.height = Math.round(box.height * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(canvas.width / box.width, canvas.height / box.height);
  roundedSide(ctx, box.width, box.height, page.classList.contains('picture-page'));
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, box.width, box.height);
  const image = page.querySelector<HTMLImageElement>('.page-art img');
  if (image) {
    canvas.dataset.pending = '1';
    const draw = () => {
      if (!image.complete || !image.naturalWidth) return;
      const dest = image.getBoundingClientRect();
      if (!dest.width) return;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(dest.left - box.left, dest.top - box.top, dest.width, dest.height, 12);
      ctx.clip();
      ctx.drawImage(image, dest.left - box.left, dest.top - box.top, dest.width, dest.height);
      const sign = page.querySelector<HTMLElement>('.page-art .flower-sign');
      if (sign) {
        const rect = sign.getBoundingClientRect();
        const w = sign.offsetWidth, h = sign.offsetHeight;
        ctx.translate(rect.x + rect.width / 2 - box.x, rect.y + rect.height / 2 - box.y);
        ctx.rotate(-Math.PI / 36);
        ctx.fillStyle = '#605035';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        for (const x of [-w / 3, 0, w / 3]) {
          ctx.beginPath();
          ctx.arc(x, 0, .23 * h, 0, Math.PI * 2);
          ctx.fillStyle = '#ffda74';
          ctx.fill();
        }
      }
      ctx.restore();
      for (const control of page.querySelectorAll<HTMLElement>('.pull-tab, .find-prompt button')) {
        const { x, y, width, height } = control.getBoundingClientRect();
        const left = x - box.x, top = y - box.y;
        const tab = control.classList.contains('pull-tab');
        ctx.save();
        if (tab) {
          const ink = ctx.createLinearGradient(left, 0, left + width, 0);
          ink.addColorStop(0, '#ba4e33');
          ink.addColorStop(.16, '#d86543');
          ink.addColorStop(1, '#b64631');
          ctx.fillStyle = ink;
          ctx.shadowOffsetY = 2;
          ctx.shadowColor = '#a5432f';
        } else ctx.fillStyle = getComputedStyle(control).backgroundColor;
        ctx.beginPath();
        ctx.roundRect(left, top, width, height, tab ? [0, 0, 17, 17] : 16);
        ctx.fill();
        if (tab) {
          ctx.shadowColor = 'transparent';
          ctx.beginPath();
          ctx.roundRect(left + 4, top - 1, width - 8, height - 2, [0, 0, 14, 14]);
          ctx.strokeStyle = '#ffddaca3';
          ctx.setLineDash([3, 2]);
          ctx.stroke();
        }
        ctx.restore();
      }
      typeset(ctx, page, box);
      icons(ctx, page, box);
      delete canvas.dataset.pending;
    };
    if (image.complete) draw();
    else image.addEventListener('load', draw, { once: true });
  } else {
    for (const card of page.querySelectorAll('.word-card, .keyword, .task-start, .line-audio, .reading-invite i')) {
      const rect = card.getBoundingClientRect();
      const keyword = card.matches('.keyword');
      ctx.fillStyle = keyword ? '#ccebd7' : getComputedStyle(card).backgroundColor;
      ctx.beginPath();
      ctx.roundRect(rect.x - box.x, rect.y - box.y + (keyword ? rect.height - 8 : 0),
        rect.width, keyword ? 8 : rect.height, card.matches('.line-audio') ? 22 : 11);
      ctx.fill();
      const face = card.querySelector('.word-face');
      if (face) {
        const divider = face.getBoundingClientRect();
        ctx.save();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = getComputedStyle(face).borderRightColor;
        ctx.beginPath();
        ctx.moveTo(divider.right - box.x, divider.top - box.y);
        ctx.lineTo(divider.right - box.x, divider.bottom - box.y);
        ctx.stroke();
        ctx.restore();
      }
      if (card.matches('.task-start')) {
        ctx.strokeStyle = '#a3cabe';
        ctx.stroke();
      }
    }
    typeset(ctx, page, box);
    icons(ctx, page, box);
  }
  return canvas;
}

// Copy the simple 24-unit Lucide outlines used in the page controls.
function icons(ctx: Context, page: HTMLElement, origin: DOMRect) {
  for (const svg of page.querySelectorAll<SVGSVGElement>('svg')) {
    if (svg.closest('dialog')) continue;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) continue;
    ctx.save();
    ctx.translate(rect.x - origin.x, rect.y - origin.y);
    ctx.scale(rect.width / 24, rect.height / 24);
    ctx.strokeStyle = getComputedStyle(svg).color;
    ctx.lineWidth = 2;
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const path of svg.querySelectorAll('path')) {
      const stroke = new Path2D(path.getAttribute('d') || '');
      const fill = svg.getAttribute('fill');
      if (fill && fill !== 'none') {
        ctx.fillStyle = fill;
        ctx.fill(stroke);
      }
      ctx.stroke(stroke);
    }
    for (const line of svg.querySelectorAll('line')) {
      ctx.beginPath();
      ctx.moveTo(line.x1.baseVal.value, line.y1.baseVal.value);
      ctx.lineTo(line.x2.baseVal.value, line.y2.baseVal.value);
      ctx.stroke();
    }
    for (const circle of svg.querySelectorAll('circle')) {
      ctx.beginPath();
      ctx.arc(circle.cx.baseVal.value, circle.cy.baseVal.value, circle.r.baseVal.value, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function captureLeaves(spread: HTMLElement, accelerated: boolean): Leaves | undefined {
  const leftPage = spread.querySelector<HTMLElement>('.picture-page');
  const rightPage = spread.querySelector<HTMLElement>('.text-page');
  if (!leftPage || !rightPage || getComputedStyle(spread).display !== 'grid') return;
  if (typeof CanvasRenderingContext2D === 'undefined' || !CanvasRenderingContext2D.prototype.roundRect ||
      typeof Path2D === 'undefined' || !leftPage.querySelector('.page-art img')) return;
  const left = leftPage.getBoundingClientRect().width;
  const { width: right, height } = rightPage.getBoundingClientRect();
  if (!left || !right || !height || height > 1200) return;
  // Leave room for the curl above and below the book. Keep the software
  // texture and framebuffer within a single half-megapixel budget.
  const ratio = accelerated ? Math.min(1.5, devicePixelRatio)
    : Math.min(1, devicePixelRatio, Math.sqrt(500000 / ((left + right) * height * 1.24)));
  const picture = leaf(leftPage, ratio);
  const words = leaf(rightPage, ratio);
  return picture && words ? { picture, words, left, right, height, ratio } : undefined;
}

function roundedSide(ctx: Context, width: number, height: number, left: boolean) {
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, left ? [19, 0, 0, 19] : [0, 22, 22, 0]);
  ctx.clip();
}

/** Draw only the stationary old leaf and the moving sheet. Underneath,
 * the new spread is already real HTML and remains interactive at all times. */
export function turnPainter(canvas: HTMLCanvasElement, from: Leaves, to: Leaves, backwards: boolean, renderer?: ThreeTurn) {
  const { left, right, height, ratio } = to;
  const width = left + right;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const full = height * 1.24;
  canvas.width = Math.floor(width * ratio);
  canvas.height = Math.floor(full * ratio);
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / full, 0, canvas.height * .12 / 1.24);
  const front = backwards ? to.words : from.words;
  const back = backwards ? from.picture : to.picture;
  const source = backwards ? from.words : from.picture;
  const fixedWidth = backwards ? right : left;
  const segments = Math.ceil(width / 6);
  const pixel = width / canvas.width;
  let render: ReturnType<ThreeTurn['begin']>;
  try {
    render = renderer?.begin(canvas, front, back, left, right, height);
  } catch {
    // Texture upload can be denied for a cross-origin illustration.
    renderer?.release();
  }
  return (progress: number) => {
    const p = backwards ? 1 - progress : progress;
    ctx.clearRect(0, -.12 * height, width, full);
    ctx.save();
    if (backwards) ctx.translate(left, 0);
    roundedSide(ctx, fixedWidth, height, !backwards);
    ctx.drawImage(source, 0, 0, fixedWidth, height);
    ctx.restore();
    const envelope = Math.sin(Math.PI * p);
    let sheet;
    try {
      sheet = render?.(p);
    } catch {
      render = undefined;
    }
    const mode = sheet ? 'three' : 'canvas';
    if (canvas.dataset.renderer !== mode) canvas.dataset.renderer = mode;
    const edge = sheet ? (sheet.top + sheet.bottom) / 2 : projectStrip(1, p, left, right).x - 30 * envelope;
    const slope = sheet ? (sheet.bottom - sheet.top) / height : 0;
    const blur = 27 + envelope * 85;
    const shadow = ctx.createLinearGradient(edge - blur, height / 2 + slope * blur, edge + blur, height / 2 - slope * blur);
    shadow.addColorStop(0, 'rgba(81,50,12,0)');
    shadow.addColorStop(.55, 'rgba(81,50,12,' + (.33 * envelope) + ')');
    shadow.addColorStop(1, 'rgba(81,50,12,0)');
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, width, height);
    if (sheet) {
      ctx.drawImage(sheet.surface, 0, -.12 * height, width, full);
      return;
    }
    // Far to near along the curled sheet, so the outer edge can occlude the spine.
    let a = projectStrip(0, p, left, right);
    for (let i = 1; i <= segments; i++) {
      const b = projectStrip(i / segments, p, left, right);
      const reverse = b.x < a.x;
      const texture = reverse ? back : front;
      // Quantise both edges in physical pixels. Neighbouring bands then share
      // exactly one boundary, with no doubled shading or translucent seams.
      const first = Math.min(a.x, b.x);
      const last = Math.max(a.x, b.x);
      const x = Math.round(first / pixel) * pixel;
      const w = Math.round(last / pixel) * pixel - x;
      if (w < .5 * pixel) { a = b; continue }
      const step = texture.width / segments;
      const texel = step / Math.max(pixel, last - first);
      const sx = Math.max(0, (reverse ? segments - i : i - 1) * step + (x - first) * texel);
      const h = (b.scale + a.scale) * .5 * height;
      const y = (height - h) / 2;
      ctx.drawImage(texture, sx, 0, w * texel, texture.height, x, y, w, h);
      ctx.fillStyle = '#523710';
      ctx.globalAlpha = envelope * (.02 + .36 * (1 - Math.abs(a.light)));
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      a = b;
    }
  };
}
