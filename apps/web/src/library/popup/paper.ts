import * as THREE from 'three/src/Three.Core.js';
import type { Discovery } from '@paperstage/schema';
import { context, pigment, surface } from '../../engine/paper/art.ts';
import { dieCut, paperGeometry, paperInk } from '../../engine/paper/dieCut.ts';
import { flowerSign } from '../flowerSign.ts';
import { extent, grip } from '../discovery.ts';
import { cameraDistance, pose, response, type Motion } from './motion.ts';

const paperWidth = 1000;
const V = THREE.Vector3;

// A subject touching the original crop can move a little farther through
// that edge. A small prop still has most of its width and height in view.
function bleed(move: number, span: number, gap: number) {
  return Math.min(Math.max(11, span * .06), Math.max(0, move) * (gap <= 7 ? .48 : .32));
}

// A single corner cut softens the hand-traced boundary without smoothing over
// notches like ears and fingers. Keep the two edges on the original UV plane.
export function outline(path: number[]) {
  const loop: THREE.Vector2[] = [];
  for (let i = 0; i < path.length; i += 2) {
    const x = path[i]!, y = path[i + 1]!;
    for (const j of [(i + path.length - 2) % path.length, (i + 2) % path.length]) {
      const dx = path[j]! - x, dy = path[j + 1]! - y;
      const k = Math.min(.22, 8 / Math.hypot(dx, dy));
      loop.push(new THREE.Vector2((x + dx * k) / 1000, 1 - (y + dy * k) / 1000));
    }
  }
  return loop;
}

function stamp(loop: THREE.Vector2[], width: number, height: number) {
  const path = new Path2D();
  loop.forEach((p, i) => {
    const x = p.x * width, y = (1 - p.y) * height;
    if (!i) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  path.closePath();
  return path;
}

/** The printed card and the recess are separate pieces. Remove the original
 * subject from the recess so lifting the hinge never reveals a second face. */
export function printSheet(image: HTMLImageElement, clue: Discovery) {
  const w = image.naturalWidth, h = image.naturalHeight;
  const height = h / w * paperWidth;
  const back = surface(w, h), front = surface(w, h);
  const base = context(back), ink = context(front);
  base.drawImage(image, 0, 0);
  ink.drawImage(image, 0, 0);
  if (image.parentElement?.querySelector('.flower-sign')) {
    for (const c of [base, ink]) flowerSign(c, .88125 * w, .0992 * h, .0645 * w, .0374 * h);
  }
  const loops = [outline(clue.cut), outline(clue.layer)] as const;
  // A tinted lining belongs to this painting, even inside a moving cut.
  // Downsample once so a lifted figure cannot reveal another visible face.
  const wash = surface(10, 8);
  const tint = context(wash);
  tint.imageSmoothingQuality = 'high';
  tint.drawImage(front, 0, 0, 10, 8);
  const near = outline(clue.foreground);
  for (const loop of [...loops, near]) {
    const path = stamp(loop, w, h);
    base.save();
    if (loop !== near) {
      base.shadowOffsetX = 2;
      base.shadowOffsetY = 4;
      base.shadowBlur = 7;
      base.shadowColor = 'rgba(32, 14, 4, .68)';
      const board = base.createLinearGradient(0, 0, w * .45, h);
      board.addColorStop(0, '#695342');
      board.addColorStop(.45, '#a47c50');
      board.addColorStop(1, '#dbb789');
      base.fillStyle = board;
      base.fill(path);
      base.restore();
      base.save();
      base.clip(path);
      base.globalAlpha = .76;
      base.drawImage(wash, 0, 0, w, h);
      base.globalAlpha = 1;
      base.strokeStyle = '#311e16a6';
      base.lineWidth = 5;
      base.stroke(path);
      base.strokeStyle = '#fff3c630';
      base.setLineDash([3, 4]);
      base.lineWidth = 1;
      for (let y = 1; y < h; y += 6) {
        base.beginPath();
        base.moveTo(0, y);
        base.lineTo(w, y - 26);
        base.stroke();
      }
    } else {
      // The foreground is scenery printed over the matching landscape.
      // Leave continuous pigment beneath the hinge, darkened by the fold.
      base.shadowColor = '#241304ba';
      base.shadowBlur = 8;
      base.shadowOffsetY = 3;
      base.fillStyle = '#251c1166';
      base.fill(path);
    }
    base.restore();
    // Ink ends just before the knife edge, leaving a narrow fibre border.
    ink.save();
    ink.clip(path);
    ink.lineJoin = 'round';
    ink.strokeStyle = '#fff0cfde';
    ink.lineWidth = loop === near ? 3.25 : 3.5;
    ink.stroke(path);
    ink.restore();
  }
  const painting = pigment(front);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(paperWidth, height),
    new THREE.MeshBasicMaterial({ map: pigment(back) }),
  );
  const parts = [
    new Cut(loops[0], clue.cut, clue.motion, height, painting, true),
    new Cut(loops[1], clue.layer, clue.partner, height, painting, false),
  ] as const;
  const foreground = new Foreground(near, extent(clue.foreground), height, painting);
  return { plate, parts, foreground, height, painting };
}

// A ridge, branch or low prop follows a separate fold. Bottom edges can
// travel along the leaves. Side pieces hinge closer to the backdrop.
export class Foreground {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private readonly foot: number;
  private readonly onPage: boolean;
  private readonly span: number;
  readonly reach: number;

  constructor(loop: THREE.Vector2[], box: ReturnType<typeof extent>, height: number, ink: THREE.Texture) {
    const g = paperGeometry(dieCut(loop, false));
    this.foot = height * (.5 - box.bottom / 1000);
    this.onPage = box.bottom > 968;
    this.span = height * box.height / 1000;
    this.reach = this.onPage ? Math.min(175, this.span * .56) : 0;
    g.translate(0, -.5 - this.foot / height, 0).scale(1000, height, 4.5);
    this.mesh = new THREE.Mesh(g, paperInk(ink));
  }

  update(raised: boolean, open: number, progress: number) {
    const responseDepth = response(progress).amount * open;
    const ridge = raised && this.onPage;
    const depth = 7 + (ridge ? this.reach : raised ? 90 : 40) * open + 24 * responseDepth;
    const scale = 1 - depth / (raised ? 2750 : cameraDistance);
    const offset = ridge ? -.027 * depth : raised ? .25 * depth : 0;
    this.mesh.position.set(0, this.foot * (ridge ? 1 : scale) + offset, depth);
    // The lower edge slides out across the book. Cut a little extra stock
    // below the artwork to keep its skyline registered in the resting view.
    const allowance = ridge ? .335 * this.reach * open / this.span : 0;
    this.mesh.scale.set(scale, scale + allowance, 1);
    this.mesh.rotation.x = ridge ? Math.min(.33, 55 / this.span) *
      (Math.sin(Math.PI * open) + .63 * responseDepth) : 0;
  }
}

/** A sliding paper tab with a mountain fold between its two ends. */
class Pleat {
  readonly root = new THREE.Group();
  private readonly halves: THREE.Mesh[] = [];
  private readonly base: THREE.Vector3;
  private readonly knee = new V();
  private readonly delta = new V();
  private readonly axis = new V(0, 1, 0);
  private readonly fold: number;

  constructor(x: number, y: number, width: number) {
    this.base = new V(x, y, 1);
    this.fold = width * .45;
    for (const color of ['#ad7c49', '#f5d097']) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(width, 1, 2), new THREE.MeshBasicMaterial({ color }));
      this.halves.push(strap);
      this.root.add(strap);
    }
  }

  update(tip: THREE.Vector3) {
    const d = this.delta.subVectors(tip, this.base);
    // Keep the knee on the same side even when the tab passes its rest
    // position. A shallow fold stays between the board and the moving card.
    const bow = Math.min(this.fold, Math.max(0, .4 * d.z));
    this.knee.lerpVectors(this.base, tip, .5);
    this.knee.addScaledVector(d.set(0, -d.z, d.y).normalize(), bow);
    for (let i = 0; i < 2; i++) {
      const a = i ? this.knee : this.base, b = i ? tip : this.knee;
      const piece = this.halves[i]!;
      piece.position.lerpVectors(a, b, .5);
      piece.scale.y = d.subVectors(b, a).length();
      piece.quaternion.setFromUnitVectors(this.axis, d.normalize());
    }
  }
}

export class Cut {
  readonly root = new THREE.Group();
  readonly card: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private readonly shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly pleat: Pleat;
  readonly tip = new V();
  private readonly pivot = new V();
  private readonly attach = new V();
  private readonly bounds: ReturnType<typeof extent>;
  private readonly depthCorrection: number;
  private readonly width: number;
  private readonly height: number;
  private readonly elevation: number;
  private readonly motion: Motion;
  private readonly sign: number;
  private readonly paperHeight: number;
  private current?: ReturnType<typeof pose>;
  private previous?: ReturnType<typeof pose>;

  constructor(loop: THREE.Vector2[], path: number[], motion: Motion,
    height: number, ink: THREE.Texture, main: boolean) {
    this.motion = motion;
    this.paperHeight = height;
    const dims = this.bounds = extent(path);
    this.width = dims.width;
    this.height = dims.height * height / paperWidth;
    // Counteract part of the perspective enlargement on wide pieces.
    this.depthCorrection = .5 * Math.min(1, Math.max(0, (Math.max(this.width, this.height) - 340) / 360));
    const { x, y } = grip(path);
    this.sign = x < 500 ? 1 : -1;
    const top = motion === 'swing';
    const side = motion === 'flutter';
    const base = ['sway', 'nod', 'unfold', 'hop', 'rock'].includes(motion);
    const px = (side ? (this.sign === 1 ? dims.right : dims.left) : x) - 500;
    const py = height * (.5 - (top ? dims.top : base ? dims.bottom : y) / 1000);
    this.pivot.set(px, py, 0);
    this.attach.set(x - 500 - px, height * (.5 - y / 1000) - py, -4);
    this.elevation = main ? 78 : 45;
    const g = paperGeometry(dieCut(loop, false));
    g.translate(-px / 1000, -py / height - .5, 0).scale(1000, height, 4);
    this.card = new THREE.Mesh(g, paperInk(ink));
    this.pleat = new Pleat(x - 500, height * (.5 - y / 1000), Math.min(52, this.width * .27, this.height * .50));

    // A small filtered silhouette gives a soft, directional contact shadow
    // without rerendering the whole scene from a light on every frame.
    const mask = surface(400, Math.round(height * .4));
    const c = context(mask);
    const shape = stamp(loop, mask.width, mask.height);
    c.shadowBlur = 5;
    c.shadowColor = '#21150b';
    c.fillStyle = '#201008';
    c.fill(shape);
    const plane = new THREE.PlaneGeometry(1000, height);
    plane.translate(-px, -py, 0);
    this.shadow = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({
      transparent: true, map: pigment(mask), depthWrite: false,
    }));
    this.root.add(this.shadow, this.pleat.root, this.card);
  }

  interrupt() {
    this.previous = this.current;
  }

  update(open: number, progress: number, amplitude: number, idle: number, blend: number, raised = false) {
    const p = pose(this.motion, this.width, this.height, progress, amplitude * open);
    if (this.previous && blend < 1) {
      // Interpolate the motion before projecting the fold and contact shadow.
      // A second tap can then start from any point on the first trajectory.
      for (const key of Object.keys(p) as (keyof typeof p)[]) {
        const from = this.previous[key];
        p[key] = from + blend * (p[key] - from);
      }
    } else this.previous = undefined;
    this.current = p;
    const opening = Math.sin(open * Math.PI);
    const lift = this.elevation * (open + opening * .42);
    const { x, y } = this.pivot;
    // At the reading angle the lens is above the book. Register the raised
    // ink to the image along the resting sightline, leaving some parallax.
    const distance = raised ? 2750 : cameraDistance;
    const registration = 1 - (lift + this.depthCorrection * p.z) / distance;
    const baseAngle = Math.min(.094, 24 / this.height) * open + Math.min(.49, 60 / this.height) * opening;
    const card = this.card;
    const attached = 1 - (5 + lift + p.z) / distance;
    card.position.set(x * attached + p.x, y * attached + p.y + idle, 5 + lift + p.z);
    card.scale.set(registration, registration, 1);
    const pitch = (this.motion === 'swing' ? -1 : 1) * baseAngle + p.pitch;
    const yaw = p.yaw * this.sign + .028 * open * this.sign;
    card.rotation.set(pitch, yaw, p.turn, 'ZXY');
    card.material.emissive.setRGB(.10, .065, .024).multiplyScalar(p.energy * (this.motion === 'pulse' ? 1.6 : .42));
    card.updateMatrix();
    // Keep the unwarped faces in front of the printed floor. Compensate for
    // foreshortening at the four edges by sliding the whole mount inward.
    const vertices = card.geometry.attributes.position!;
    const m = card.matrix.elements;
    let left = -Infinity, right = Infinity, top = Infinity, bottom = -Infinity, lowest = Infinity;
    for (let i = 0; i < vertices.count / 6; ++i) {
      const u = vertices.getX(i), v = vertices.getY(i);
      const cx = m[0] * u + m[4] * v + m[12];
      const cy = m[1] * u + m[5] * v + m[13];
      const z = m[2] * u + m[6] * v + m[14];
      lowest = Math.min(lowest, z);
      const r = 1 - z / distance;
      left = Math.max(left, -500 * r - cx);
      right = Math.min(right, 500 * r - cx);
      bottom = Math.max(bottom, -.5 * this.paperHeight * r - cy);
      top = Math.min(top, .5 * this.paperHeight * r - cy);
    }
    left -= bleed(-p.x, this.width, this.bounds.left);
    right += bleed(p.x, this.width, 1000 - this.bounds.right);
    top += bleed(p.y, this.height, this.bounds.top);
    bottom -= bleed(-p.y, this.height, 1000 - this.bounds.bottom);
    const dx = left > right ? (left + right) / 2 : Math.min(right, Math.max(left, 0));
    const dy = bottom > top ? (bottom + top) / 2 : Math.min(top, Math.max(bottom, 0));
    card.position.x += dx;
    card.position.y += dy + (raised ? (lift + .85 * p.z) * .238 : 0);
    card.position.z += Math.max(0, 6 - lowest);
    card.updateMatrix();
    this.tip.copy(this.attach).applyMatrix4(card.matrix);
    this.pleat.root.visible = this.tip.z > 4;
    this.pleat.update(this.tip);

    const shadow = this.shadow;
    shadow.position.set(x + p.x + dx + .11 * (lift + p.z), y + p.y + dy - .14 * (lift + p.z), 1);
    shadow.rotation.z = p.turn;
    shadow.scale.set(Math.cos(yaw), Math.cos(pitch), 1);
    shadow.material.opacity = (.42 - p.energy * .15) * open;
  }
}
