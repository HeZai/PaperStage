import * as THREE from 'three/src/Three.Core.js';
import type { Discovery } from '@paperstage/schema';
import { smoothstep } from '../../engine/pageCurve.ts';
import { randomSource } from '../../engine/paper/paint.ts';
import { cameraDistance } from './motion.ts';

type Effect = Discovery['effect'];

// Motifs are local to the story. A few cut facets along a raised spine catch
// the light as each loose piece turns in depth.
function motif(effect: Effect) {
  const shape = new THREE.Shape();
  const circle = (r: number) => shape.absarc(0, 0, r, 0, Math.PI * 2, false);
  if (['bubble', 'ripple', 'light'].includes(effect)) {
    circle(1);
    const hole = new THREE.Path();
    hole.absarc(0, 0, effect === 'bubble' ? .83 : .90, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  } else if (effect === 'splash' || effect === 'rain') {
    shape.moveTo(0, -1.15);
    shape.bezierCurveTo(-.08, -.49, -.56, .06, -.56, .4);
    shape.bezierCurveTo(-.56, 1.24, .56, 1.24, .56, .4);
    shape.bezierCurveTo(.56, .08, .09, -.46, 0, -1.15);
  } else if (effect === 'heart') {
    shape.moveTo(0, -1);
    shape.bezierCurveTo(-2.04, .5, -.58, 1.6, 0, .59);
    shape.bezierCurveTo(.58, 1.6, 2.04, .5, 0, -1);
  } else if (effect === 'note') {
    shape.moveTo(-.4, -.27);
    shape.bezierCurveTo(-1.38, -.31, -.84, -1.39, -.12, -.83);
    shape.lineTo(-.12, .55);
    shape.quadraticCurveTo(.56, .5, .61, .1);
    shape.quadraticCurveTo(1, .93, -.4, 1.16);
  } else if (effect === 'petal') {
    shape.moveTo(0, -1);
    shape.bezierCurveTo(-1.35, -.12, -.67, 1.39, 0, .72);
    shape.bezierCurveTo(.76, 1.4, 1.16, -.16, 0, -1);
  } else if (effect === 'leaf' || effect === 'feather') {
    shape.moveTo(0, -1.24);
    shape.quadraticCurveTo(-1.25, -.12, .26, 1.33);
    shape.quadraticCurveTo(.86, .57, .53, .06);
    shape.lineTo(.17, -.18);
    shape.lineTo(.55, -.09);
    shape.quadraticCurveTo(.46, -.68, 0, -1.24);
  } else if (effect === 'wind' || effect === 'steam') {
    shape.moveTo(.08, -1.6);
    shape.bezierCurveTo(-1.17, -.26, .93, .21, -.14, 1.74);
    shape.bezierCurveTo(1.41, .34, -.67, -.48, .08, -1.6);
  } else if (effect === 'seed' || effect === 'firefly' || effect === 'dust') {
    circle(.7);
  } else if (effect === 'confetti') {
    shape.moveTo(-.66, -.85);
    shape.lineTo(.38, -.9);
    shape.lineTo(.6, .91);
    shape.lineTo(-.51, .85);
  } else {
    const n = effect === 'star' ? 5 : effect === 'snow' ? 6 : 4;
    for (let i = 0; i < 2 * n; i++) {
      const a = Math.PI * i / n;
      const r = i % 2 === 0 ? 1.1 : n === 5 ? .52 : .28;
      const x = Math.sin(a) * r, y = Math.cos(a) * r;
      if (i) shape.lineTo(x, y);
      else shape.moveTo(x, y);
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: .10, bevelEnabled: false, curveSegments: 6 });
  const pos = geo.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, pos.getZ(i) - Math.abs(pos.getX(i)) * .23);
  }
  geo.computeVertexNormals();
  return geo;
}

const palette: Record<Effect, string[]> = {
  bubble: ['#c8fdff', '#fffbee'], splash: ['#c8fbff', '#98e5ff', '#f7fffa'],
  rain: ['#ace4f5', '#c8faff'], ripple: ['#bcefff', '#fffef4'],
  snow: ['#ffffff', '#d2eeff'], star: ['#ffd367', '#fff4b7', '#ffbd58'],
  firefly: ['#fffda3', '#ffde57'], light: ['#fffbaf', '#ffd66a'],
  heart: ['#ed694e', '#ffa597', '#ff754b'], note: ['#ffd44a', '#fff5cd', '#ff8e62'],
  wind: ['#defff3', '#fffdf6'], steam: ['#fff4d9', '#ffffff'],
  leaf: ['#bcd866', '#f3bf53', '#75bb71'], petal: ['#ffbab3', '#ffdfcc', '#fff1d6'],
  seed: ['#fff4c0', '#fed484'], dust: ['#ffefb1', '#ffffff'], spark: ['#ffe572', '#ffffcf'],
  feather: ['#ecf5ff', '#fff1cd'], confetti: ['#feca5e', '#e9625e', '#8fd8ce', '#e68eae'],
};

export class Accents {
  readonly mesh: THREE.InstancedMesh<THREE.ExtrudeGeometry, THREE.MeshLambertMaterial>;
  private readonly stamp = new THREE.Object3D();
  private readonly pieces: { delay: number; size: number; a: number; reach: number; spin: number }[];
  private readonly x: number;
  private readonly y: number;
  private readonly kind: Effect;

  constructor({ at: [x, y], effect }: Discovery, height: number) {
    this.kind = effect;
    this.x = x - 500;
    this.y = (.5 - y / 1000) * height;
    const rand = randomSource(31 * x + y);
    const colors = palette[effect];
    const ring = effect === 'ripple' || effect === 'light';
    const count = ring || effect === 'steam' || effect === 'wind' ? 4 : 10;
    const material = new THREE.MeshLambertMaterial({
      transparent: true, depthWrite: false, emissive: '#39220e',
    });
    this.mesh = new THREE.InstancedMesh(motif(effect), material, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.pieces = Array.from({ length: count }, (_, i) => {
      this.mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
      return {
        delay: .28 * i / count,
        size: (8 + rand() * 9) * (effect === 'dust' ? .36 : effect === 'firefly' ? .67 : 1),
        a: Math.PI * 2 * (i + rand() * .55) / count,
        reach: 87 + rand() * 130, spin: rand() * 3.3 - 1.65,
      };
    });
  }

  update(progress: number) {
    const { mesh, stamp: piece, kind } = this;
    mesh.visible = progress > .05 && progress < .99;
    if (!mesh.visible) return;
    mesh.material.opacity = (1 - smoothstep(.70, 1, progress)) * (kind === 'steam' ? .56 : .98);
    for (let i = 0; i < this.pieces.length; i++) {
      const { delay, size, a, reach, spin } = this.pieces[i]!;
      const t = Math.max(0, Math.min(1, (progress - .05 - delay) / .66));
      const alive = Math.sin(Math.PI * t);
      const distance = (1 - (1 - t) ** 2) * reach;
      const z = 245 + 62 * alive;
      const ratio = 1 - z / cameraDistance;
      const edgeX = Math.max(-422, Math.min(422, this.x));
      const edgeY = Math.max(-305, Math.min(305, this.y));
      let x = Math.cos(a) * distance, y = Math.sin(a) * distance;
      let sx = 1, sy = 1, yaw = spin * t, angle = spin * t;
      switch (kind) {
        case 'ripple': case 'light':
          sx = (.4 + t) * 5; sy = sx * (kind === 'ripple' ? .28 : 1);
          x = y = yaw = angle = 0; break;
        case 'splash':
          y = reach * (3.8 * t * (1 - t) - t * .3);
          angle = -Math.cos(a) * t * 1.26; break;
        case 'rain': case 'snow': case 'leaf': case 'petal': case 'feather':
          x = Math.cos(a) * reach * .69 + 30 * Math.sin(t * 5 + a);
          y = (.32 - t) * reach * 1.55;
          if (kind === 'rain') { angle = -.2; sy = 1.65; sx = .6 }
          else { angle += a; yaw += Math.sin(a + t * 5) * .74 }
          break;
        case 'wind': case 'steam':
          x = (i - 1.5) * 31 + Math.sin(t * 6 + a) * 12;
          y = distance * .85; angle = .1 * Math.sin(t * 5); sy = 1.6;
          if (kind === 'wind') { [x, y] = [y, x]; angle -= Math.PI / 2 }
          break;
        case 'seed': case 'note': case 'firefly': case 'bubble': case 'heart':
          x = x * .69 + 16 * Math.sin(a + t * 6);
          y = distance * (1 + Math.sin(a) * .33);
          angle *= .33;
          if (kind === 'bubble') yaw = 0;
          if (kind === 'seed') sy = 1.7;
          break;
        default: y -= t * t * 96;
      }
      piece.scale.set(sx, sy, 1).multiplyScalar(size * alive ** .67);
      piece.position.set((edgeX + x) * ratio, (edgeY + y) * ratio, z);
      piece.rotation.set(.12 * Math.cos(a + t), yaw, angle);
      piece.updateMatrix();
      mesh.setMatrixAt(i, piece.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}
