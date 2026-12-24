import * as THREE from 'three';
import type { CharacterStateName } from '@paperstage/schema';

export type CharacterArchetype = 'pip' | 'momo' | 'buzzy';

export interface ProceduralCharacterFrameParams {
  archetype: CharacterArchetype;
  state: CharacterStateName;
  timeSeconds: number;
  blinkFactor: number; // 0 = open, 1 = closed
  actionProgress: number; // 0..1
  storyBeat?: 'surprised' | 'giggle' | 'cheer';
}

/**
 * Infers the character archetype from a CharacterSpec id or name.
 */
export function resolveCharacterArchetype(idOrName: string): CharacterArchetype {
  const lower = idOrName.toLowerCase();
  if (lower.includes('momo') || lower.includes('cat')) return 'momo';
  if (lower.includes('bee') || lower.includes('buzzy')) return 'buzzy';
  return 'pip';
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Draws Pip the Cream Bear with cozy mint-green scarf and expressive Pixar-warm shading.
 */
function drawPipCharacter(
  ctx: CanvasRenderingContext2D,
  size: number,
  params: ProceduralCharacterFrameParams,
  alphaMaskOnly: boolean,
): void {
  const cx = size * 0.5;
  const cy = size * 0.56;
  const t = params.timeSeconds;
  const isAction = params.state === 'action';
  const isStory = params.state === 'story-sequence';
  const hop = isAction ? Math.sin(params.actionProgress * Math.PI) * 26 : Math.sin(t * 2.4) * 5;
  const scarfSway = Math.sin(t * 3.1) * 10 + (isAction ? 14 : 0);
  const armWave = isAction
    ? Math.sin(params.actionProgress * Math.PI * 3) * 0.55
    : isStory
      ? 0.45
      : Math.sin(t * 2.0) * 0.08;

  ctx.save();
  ctx.translate(cx, cy - hop);

  const fill = (color: string) => {
    ctx.fillStyle = alphaMaskOnly ? '#FFFFFF' : color;
  };
  const stroke = (color: string) => {
    ctx.strokeStyle = alphaMaskOnly ? '#FFFFFF' : color;
  };

  // Soft cardstock outline halo so character pops off any page
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Feet
  fill('#C99A6B');
  ctx.beginPath();
  ctx.ellipse(-48, 128, 30, 20, -0.1, 0, Math.PI * 2);
  ctx.ellipse(48, 128, 30, 20, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Left arm (waves during action)
  ctx.save();
  ctx.translate(-74, 24);
  ctx.rotate(-0.35 - armWave);
  fill('#E9C9A1');
  ctx.beginPath();
  ctx.ellipse(-20, 26, 24, 46, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Right arm (holds honey jar or waves)
  ctx.save();
  ctx.translate(74, 24);
  ctx.rotate(0.35 + armWave * 0.85);
  fill('#E9C9A1');
  ctx.beginPath();
  ctx.ellipse(20, 26, 24, 46, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Chubby warm cream body
  if (alphaMaskOnly) {
    ctx.fillStyle = '#FFFFFF';
  } else {
    const bodyGrad = ctx.createRadialGradient(-20, 10, 15, 0, 50, 115);
    bodyGrad.addColorStop(0, '#FFF4E1');
    bodyGrad.addColorStop(0.65, '#F0D3AE');
    bodyGrad.addColorStop(1, '#D7AE7F');
    ctx.fillStyle = bodyGrad;
  }
  ctx.beginPath();
  ctx.ellipse(0, 52, 82, 92, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cream belly patch
  if (!alphaMaskOnly) {
    ctx.fillStyle = '#FFF8EB';
    ctx.beginPath();
    ctx.ellipse(0, 62, 50, 56, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Little golden honey pot tucked on hip during action/cheer
  if (isAction || params.storyBeat === 'cheer') {
    ctx.save();
    ctx.translate(64, 68);
    ctx.rotate(-0.12);
    fill('#E6A33E');
    ctx.beginPath();
    ctx.ellipse(0, 8, 28, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    fill('#F8D878');
    drawRoundedPill(ctx, -20, -22, 40, 14, 7);
    ctx.fill();
    ctx.restore();
  }

  // Cozy mint knitted scarf + swaying tail
  ctx.save();
  ctx.translate(38, 12);
  ctx.rotate(scarfSway * 0.015);
  fill('#78B39A');
  drawRoundedPill(ctx, -12, 0, 32, 66, 14);
  ctx.fill();
  if (!alphaMaskOnly) {
    ctx.fillStyle = '#A8D8C2';
    ctx.fillRect(-10, 22, 28, 8);
    ctx.fillRect(-10, 42, 28, 8);
  }
  ctx.restore();

  fill('#8AC2AA');
  drawRoundedPill(ctx, -68, -14, 136, 32, 16);
  ctx.fill();

  // Bear ears
  fill('#DFB88C');
  ctx.beginPath();
  ctx.arc(-66, -118, 30, 0, Math.PI * 2);
  ctx.arc(66, -118, 30, 0, Math.PI * 2);
  ctx.fill();
  if (!alphaMaskOnly) {
    ctx.fillStyle = '#F2C5A8';
    ctx.beginPath();
    ctx.arc(-66, -118, 16, 0, Math.PI * 2);
    ctx.arc(66, -118, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm round head
  if (alphaMaskOnly) {
    ctx.fillStyle = '#FFFFFF';
  } else {
    const headGrad = ctx.createRadialGradient(-24, -84, 16, 0, -68, 96);
    headGrad.addColorStop(0, '#FFF6E8');
    headGrad.addColorStop(0.7, '#F0D3AE');
    headGrad.addColorStop(1, '#D5AA7A');
    ctx.fillStyle = headGrad;
  }
  ctx.beginPath();
  ctx.ellipse(0, -68, 84, 74, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!alphaMaskOnly) {
    // Cream snout
    ctx.fillStyle = '#FFF9EE';
    ctx.beginPath();
    ctx.ellipse(0, -48, 34, 25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft rosy cheeks
    ctx.fillStyle = 'rgba(235, 138, 120, 0.38)';
    ctx.beginPath();
    ctx.ellipse(-50, -52, 16, 11, 0, 0, Math.PI * 2);
    ctx.ellipse(50, -52, 16, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expressive eyes
    const surprised = isStory && params.storyBeat === 'surprised';
    const eyeScaleY = Math.max(0.12, 1 - params.blinkFactor * 0.9);
    const eyeR = surprised ? 13 : 10.5;
    for (const ex of [-30, 30]) {
      ctx.save();
      ctx.translate(ex, -76);
      ctx.scale(1, eyeScaleY);
      ctx.fillStyle = '#3C2A1E';
      ctx.beginPath();
      ctx.arc(0, 0, eyeR, 0, Math.PI * 2);
      ctx.fill();
      if (eyeScaleY > 0.35) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(-3.5, -3.5, 4, 0, Math.PI * 2);
        ctx.arc(3.5, 3, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Little button nose
    ctx.fillStyle = '#523828';
    ctx.beginPath();
    ctx.ellipse(0, -56, 13, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Smile or surprised "O" mouth
    stroke('#523828');
    ctx.lineWidth = 4;
    if (surprised) {
      ctx.fillStyle = '#C96F63';
      ctx.beginPath();
      ctx.ellipse(0, -34, 11, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (isAction || params.storyBeat === 'cheer') {
      ctx.fillStyle = '#D97B6E';
      ctx.beginPath();
      ctx.arc(0, -40, 16, 0.1, Math.PI - 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(-7, -43, 8, 0.2, Math.PI - 0.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(7, -43, 8, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Draws Momo the playful orange tabby cat with DreamWorks mischievous grin and swaying tail.
 */
function drawMomoCharacter(
  ctx: CanvasRenderingContext2D,
  size: number,
  params: ProceduralCharacterFrameParams,
  alphaMaskOnly: boolean,
): void {
  const cx = size * 0.5;
  const cy = size * 0.58;
  const t = params.timeSeconds;
  const isAction = params.state === 'action';
  const isGiggle = params.state === 'story-sequence' || isAction;
  const bounce = isGiggle ? Math.abs(Math.sin(t * 7.5)) * 18 : Math.sin(t * 2.8) * 4;
  const tailWag = Math.sin(t * (isGiggle ? 8 : 3.4)) * 0.32;

  ctx.save();
  ctx.translate(cx, cy - bounce);

  const fill = (color: string) => {
    ctx.fillStyle = alphaMaskOnly ? '#FFFFFF' : color;
  };

  // Curled expressive tail
  ctx.save();
  ctx.translate(58, 72);
  ctx.rotate(tailWag);
  ctx.strokeStyle = alphaMaskOnly ? '#FFFFFF' : '#E28743';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(52, -10, 68, -68, 34, -84);
  ctx.stroke();
  ctx.restore();

  // Body
  if (alphaMaskOnly) {
    ctx.fillStyle = '#FFFFFF';
  } else {
    const grad = ctx.createRadialGradient(-16, 20, 14, 0, 56, 95);
    grad.addColorStop(0, '#F8B878');
    grad.addColorStop(0.7, '#E58D47');
    grad.addColorStop(1, '#C96F2D');
    ctx.fillStyle = grad;
  }
  ctx.beginPath();
  ctx.ellipse(0, 56, 66, 78, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cream chest & paws
  if (!alphaMaskOnly) {
    ctx.fillStyle = '#FFF5E4';
    ctx.beginPath();
    ctx.ellipse(0, 64, 38, 46, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  fill('#FFF3DF');
  ctx.beginPath();
  ctx.ellipse(-34, 122, 22, 15, 0, 0, Math.PI * 2);
  ctx.ellipse(34, 122, 22, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pointy perky cat ears
  fill('#E58D47');
  ctx.beginPath();
  ctx.moveTo(-64, -92);
  ctx.lineTo(-76, -158);
  ctx.lineTo(-18, -116);
  ctx.closePath();
  ctx.moveTo(64, -92);
  ctx.lineTo(76, -158);
  ctx.lineTo(18, -116);
  ctx.closePath();
  ctx.fill();
  if (!alphaMaskOnly) {
    ctx.fillStyle = '#F6B7A8';
    ctx.beginPath();
    ctx.moveTo(-56, -98);
    ctx.lineTo(-65, -140);
    ctx.lineTo(-28, -112);
    ctx.closePath();
    ctx.moveTo(56, -98);
    ctx.lineTo(65, -140);
    ctx.lineTo(28, -112);
    ctx.closePath();
    ctx.fill();
  }

  // Head
  if (alphaMaskOnly) {
    ctx.fillStyle = '#FFFFFF';
  } else {
    const hGrad = ctx.createRadialGradient(-20, -78, 14, 0, -64, 82);
    hGrad.addColorStop(0, '#FBC48A');
    hGrad.addColorStop(0.72, '#E58D47');
    hGrad.addColorStop(1, '#C96F2D');
    ctx.fillStyle = hGrad;
  }
  ctx.beginPath();
  ctx.ellipse(0, -62, 74, 62, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!alphaMaskOnly) {
    // Tabby forehead stripes
    ctx.fillStyle = '#B85D1F';
    drawRoundedPill(ctx, -6, -120, 12, 26, 6);
    ctx.fill();
    drawRoundedPill(ctx, -26, -114, 10, 20, 5);
    ctx.fill();
    drawRoundedPill(ctx, 16, -114, 10, 20, 5);
    ctx.fill();

    // Cream muzzle
    ctx.fillStyle = '#FFF7EA';
    ctx.beginPath();
    ctx.ellipse(-14, -44, 18, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(14, -44, 18, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes (happy laughing crescents when giggling!)
    if (isGiggle) {
      ctx.strokeStyle = '#3E2718';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      for (const ex of [-28, 28]) {
        ctx.beginPath();
        ctx.arc(ex, -68, 12, Math.PI + 0.3, -0.3);
        ctx.stroke();
      }
    } else {
      const eyeScaleY = Math.max(0.12, 1 - params.blinkFactor * 0.9);
      for (const ex of [-28, 28]) {
        ctx.save();
        ctx.translate(ex, -70);
        ctx.scale(1, eyeScaleY);
        ctx.fillStyle = '#4B7D59';
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2A1B12';
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(-4, -4, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Pink nose & playful grin
    ctx.fillStyle = '#E88388';
    ctx.beginPath();
    ctx.moveTo(-8, -54);
    ctx.lineTo(8, -54);
    ctx.lineTo(0, -45);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#4D301E';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, -44, 15, 0.2, Math.PI - 0.2);
    ctx.stroke();

    // Whiskers
    ctx.strokeStyle = 'rgba(77, 48, 30, 0.55)';
    ctx.lineWidth = 2.5;
    for (const dy of [-50, -42]) {
      ctx.beginPath();
      ctx.moveTo(-46, dy);
      ctx.lineTo(-76, dy - 4);
      ctx.moveTo(46, dy);
      ctx.lineTo(76, dy - 4);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Draws Buzzy the fuzzy golden bee with fluttering translucent wings.
 */
function drawBuzzyCharacter(
  ctx: CanvasRenderingContext2D,
  size: number,
  params: ProceduralCharacterFrameParams,
  alphaMaskOnly: boolean,
): void {
  const cx = size * 0.5;
  const cy = size * 0.52;
  const t = params.timeSeconds;
  const isAction = params.state === 'action';
  const hoverY = Math.sin(t * 5.2) * 14;
  const wingFlap = Math.sin(t * (isAction ? 32 : 22)) * 0.42;

  ctx.save();
  ctx.translate(cx, cy + hoverY);

  // Translucent fluttering wings
  ctx.save();
  ctx.translate(-22, -46);
  ctx.rotate(-0.45 + wingFlap);
  ctx.fillStyle = alphaMaskOnly ? '#C8C8C8' : 'rgba(232, 246, 252, 0.88)';
  ctx.beginPath();
  ctx.ellipse(-26, -24, 38, 24, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(22, -46);
  ctx.rotate(0.45 - wingFlap);
  ctx.fillStyle = alphaMaskOnly ? '#C8C8C8' : 'rgba(232, 246, 252, 0.88)';
  ctx.beginPath();
  ctx.ellipse(26, -24, 38, 24, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Antennae
  ctx.strokeStyle = alphaMaskOnly ? '#FFFFFF' : '#4A3322';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-20, -56);
  ctx.quadraticCurveTo(-36, -98, -50, -96);
  ctx.moveTo(20, -56);
  ctx.quadraticCurveTo(36, -98, 50, -96);
  ctx.stroke();

  ctx.fillStyle = alphaMaskOnly ? '#FFFFFF' : '#F4C54F';
  ctx.beginPath();
  ctx.arc(-52, -96, 9, 0, Math.PI * 2);
  ctx.arc(52, -96, 9, 0, Math.PI * 2);
  ctx.fill();

  // Round fuzzy honey body
  if (alphaMaskOnly) {
    ctx.fillStyle = '#FFFFFF';
  } else {
    const grad = ctx.createRadialGradient(-20, -18, 12, 0, 0, 82);
    grad.addColorStop(0, '#FFE488');
    grad.addColorStop(0.7, '#F3BE45');
    grad.addColorStop(1, '#D69524');
    ctx.fillStyle = grad;
  }
  ctx.beginPath();
  ctx.ellipse(0, 6, 76, 62, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!alphaMaskOnly) {
    // Cozy espresso stripes clipped to body
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 6, 76, 62, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#4B3423';
    ctx.fillRect(-10, -64, 24, 140);
    ctx.fillRect(30, -64, 22, 140);
    ctx.restore();

    // Cute face on left front
    const eyeScaleY = Math.max(0.15, 1 - params.blinkFactor * 0.9);
    for (const ex of [-44, -22]) {
      ctx.save();
      ctx.translate(ex, -6);
      ctx.scale(1, eyeScaleY);
      ctx.fillStyle = '#362315';
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-2.5, -2.5, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(235, 128, 110, 0.45)';
    ctx.beginPath();
    ctx.ellipse(-54, 12, 10, 7, 0, 0, Math.PI * 2);
    ctx.ellipse(-14, 12, 10, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#362315';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(-34, 12, 10, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCharacterHalf(
  ctx: CanvasRenderingContext2D,
  size: number,
  params: ProceduralCharacterFrameParams,
  alphaMaskOnly: boolean,
): void {
  switch (params.archetype) {
    case 'momo':
      drawMomoCharacter(ctx, size, params, alphaMaskOnly);
      break;
    case 'buzzy':
      drawBuzzyCharacter(ctx, size, params, alphaMaskOnly);
      break;
    case 'pip':
    default:
      drawPipCharacter(ctx, size, params, alphaMaskOnly);
      break;
  }
}

export interface ProceduralStackedCharacterSurface {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  renderFrame: (params: ProceduralCharacterFrameParams) => void;
  dispose: () => void;
}

/**
 * Creates a vertically-stacked RGB (top half) + Alpha (bottom half) animated CanvasTexture
 * that feeds directly into AlphaStackedVideoMaterial when MP4 assets are not yet rendered.
 */
export function createProceduralStackedCharacterSurface(
  frameSize = 384,
): ProceduralStackedCharacterSurface | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = frameSize;
  canvas.height = frameSize * 2;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace; // AlphaStackedVideoMaterial converts sRGB -> linear

  const renderFrame = (params: ProceduralCharacterFrameParams) => {
    if (!ctx) return;

    // 1) Top half: warm cream premul-safe RGB backdrop + character illustration
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, frameSize, frameSize);
    ctx.clip();
    ctx.fillStyle = '#F7EBD7';
    ctx.fillRect(0, 0, frameSize, frameSize);
    drawCharacterHalf(ctx, frameSize, params, false);
    ctx.restore();

    // 2) Bottom half: crisp grayscale alpha mask (black = transparent, white = opaque)
    ctx.save();
    ctx.translate(0, frameSize);
    ctx.beginPath();
    ctx.rect(0, 0, frameSize, frameSize);
    ctx.clip();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, frameSize, frameSize);
    drawCharacterHalf(ctx, frameSize, params, true);
    ctx.restore();

    texture.needsUpdate = true;
  };

  return {
    canvas,
    texture,
    renderFrame,
    dispose: () => {
      texture.dispose();
    },
  };
}
