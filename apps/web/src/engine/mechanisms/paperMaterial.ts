import * as THREE from 'three';
import type { PbrTextureSet } from '../renderer/proceduralPbrTextures.ts';

/**
 * Generates a subtle procedural cream cardstock fiber bump/grain texture.
 * Safe to call in non-DOM test environments (returns a tiny DataTexture fallback).
 */
export function createPaperGrainTexture(size = 128): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i += 1) {
      const n = 235 + ((i * 29) % 20);
      data[i * 4] = n;
      data[i * 4 + 1] = n;
      data[i * 4 + 2] = n;
      data[i * 4 + 3] = 255;
    }
    const fallback = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    fallback.wrapS = THREE.RepeatWrapping;
    fallback.wrapT = THREE.RepeatWrapping;
    fallback.needsUpdate = true;
    return fallback;
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#EAE4D8';
    ctx.fillRect(0, 0, size, size);

    // Deterministic warm cardstock fiber speckles
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 650; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 2 + rand() * 7;
      const angle = rand() * Math.PI * 2;
      const bright = rand() > 0.5;
      ctx.strokeStyle = bright
        ? 'rgba(255, 252, 245, 0.35)'
        : 'rgba(155, 134, 108, 0.16)';
      ctx.lineWidth = 0.8 + rand() * 0.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Builds a rounded-rectangle 2D shape centered at (0, 0).
 */
export function createRoundedRectShape(
  width: number,
  height: number,
  radius: number,
): THREE.Shape {
  const w = Math.max(0.02, width);
  const h = Math.max(0.02, height);
  const r = Math.min(radius, w * 0.45, h * 0.45);
  const hw = w / 2;
  const hh = h / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

/**
 * Builds a beveled cardstock ExtrudeGeometry centered in Z so paper thickness and
 * soft rounded edges catch studio rim lights cleanly.
 */
export function createCardstockPanelGeometry(
  width: number,
  height: number,
  thickness = 0.042,
  cornerRadius = 0.08,
): THREE.ExtrudeGeometry {
  const shape = createRoundedRectShape(width, height, cornerRadius);
  const bevel = Math.min(0.012, thickness * 0.3);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, thickness - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.center();
  return geo;
}

/**
 * Builds an arched storybook cardstock cutout (e.g., cozy window, archway, bed headboard).
 */
export function createArchCardstockGeometry(
  width: number,
  height: number,
  thickness = 0.044,
): THREE.ExtrudeGeometry {
  const w = Math.max(0.04, width);
  const h = Math.max(0.06, height);
  const hw = w / 2;
  const archR = Math.min(hw, h * 0.48);
  const rectH = Math.max(0.01, h - archR);

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -h / 2);
  shape.lineTo(hw, -h / 2);
  shape.lineTo(hw, -h / 2 + rectH);
  shape.absarc(0, -h / 2 + rectH, archR, 0, Math.PI, false);
  shape.closePath();

  const bevel = Math.min(0.012, thickness * 0.28);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, thickness - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.center();
  return geo;
}

/**
 * Creates a pair of cardstock materials: colored matte paper face + warm cream paper core edge.
 */
export function createCardstockMaterialPair(
  faceColor: string,
  grainTexture: THREE.Texture | null,
  coreColor = '#F7EEDB',
): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
  const faceMat = new THREE.MeshStandardMaterial({
    color: faceColor,
    roughness: 0.82,
    metalness: 0.01,
    bumpMap: grainTexture,
    bumpScale: 0.008,
    side: THREE.DoubleSide,
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    color: coreColor,
    roughness: 0.92,
    metalness: 0.0,
    bumpMap: grainTexture,
    bumpScale: 0.005,
  });
  return [faceMat, edgeMat];
}

/**
 * Creates a PBR cardstock/material pair backed by procedural Albedo + Normal + Roughness
 * maps so pop-up mechanisms (wood, bark, grass, petal, water, cardstock) catch warm key
 * and rim lighting with realistic tactile depth.
 */
export function createPbrCardstockMaterialPair(
  faceColor: string,
  pbrSet: PbrTextureSet | null,
  coreColor = '#F7EEDB',
): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
  const isWater = pbrSet?.preset === 'water';
  const isPetal = pbrSet?.preset === 'petal';
  const isWood = pbrSet?.preset === 'wood';

  const faceMat = new THREE.MeshStandardMaterial({
    color: faceColor,
    map: pbrSet?.albedo ?? null,
    normalMap: pbrSet?.normal ?? null,
    normalScale: new THREE.Vector2(isWater ? 0.55 : isWood ? 0.45 : 0.35, isWater ? 0.55 : isWood ? 0.45 : 0.35),
    roughnessMap: pbrSet?.roughness ?? null,
    roughness: isWater ? 0.35 : isPetal ? 0.72 : 0.92,
    metalness: isWater ? 0.08 : 0.01,
    side: THREE.DoubleSide,
  });

  const edgeMat = new THREE.MeshStandardMaterial({
    color: coreColor,
    roughness: 0.9,
    metalness: 0.0,
    normalMap: pbrSet?.normal ?? null,
    normalScale: new THREE.Vector2(0.18, 0.18),
  });

  return [faceMat, edgeMat];
}
