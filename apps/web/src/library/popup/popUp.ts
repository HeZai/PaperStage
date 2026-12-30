import * as THREE from 'three/src/Three.Core.js';
import { smoothstep } from '../../engine/pageCurve.ts';
import { context, pigment, surface, type PaperImage } from '../../engine/paper/art.ts';
import { grain } from '../../engine/paper/paint.ts';
import type { Discovery } from '@paperstage/schema';
import { extent } from '../discovery.ts';
import { Volume } from '../../engine/paper/volume.ts';
import { dieCut, paperGeometry, paperInk } from '../../engine/paper/dieCut.ts';

/** The endpaper carries a wash of the colours along the foot of this
 * particular painting. Sampling the cleaned print keeps any lettering out. */
function endpaper(print: PaperImage, { effect, foreground }: Discovery, reach: number) {
  const swatch = surface(4, 3);
  const wash = context(swatch);
  wash.imageSmoothingQuality = 'high';
  wash.drawImage(print, 0, 0, 4, 3);
  const page = surface(768, 512);
  const c = context(page);
  c.fillStyle = '#fff3d9';
  c.fillRect(0, 0, 768, 512);
  c.strokeStyle = '#b788515a';
  c.lineWidth = 1.5;
  for (const x of [10, 389]) {
    c.beginPath();
    c.roundRect(x, 9, 369, 494, 12);
    c.stroke();
  }
  c.beginPath();
  c.roundRect(20, 19, 728, 474, 10);
  c.clip();
  c.globalAlpha = .78;
  c.drawImage(swatch, 0, 0, 768, 512);
  c.globalAlpha = 1;
  const shade = c.createLinearGradient(0, 0, 0, 512);
  shade.addColorStop(0, '#2c160f3b');
  shade.addColorStop(.29, '#2b1a10ae');
  shade.addColorStop(.33, '#3821115c');
  shade.addColorStop(.82, '#ffe5ac18');
  shade.addColorStop(1, '#ffebbc59');
  c.fillStyle = shade;
  c.fillRect(0, 0, 768, 512);
  if (reach) {
    const { left, right } = extent(foreground);
    c.save();
    c.translate(384 + (left + right - 1000) * .34, 174 + reach * .7);
    c.scale((right - left) * .39, 14 + .14 * reach);
    const shadow = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, '#2b140bc2');
    shadow.addColorStop(1, '#2b140b00');
    c.fillStyle = shadow;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  grain(c, .075);
  // A small pair of letterpress ornaments in the page margins.
  const waves = ['splash', 'rain', 'ripple', 'bubble', 'wind'].includes(effect);
  const leaves = ['leaf', 'petal', 'feather', 'dust', 'seed', 'steam'].includes(effect);
  for (const x of [94, 674]) {
    c.save();
    c.translate(x, 417);
    c.scale(x < 384 ? 1 : -1, 1);
    c.fillStyle = c.strokeStyle = '#ffe5a4d1';
    c.lineWidth = 3;
    if (waves) {
      for (const y of [-18, 0, 18]) {
        c.beginPath();
        for (let i = -36; i < 42; i += 3) c.lineTo(i, y + 5 * Math.sin(i / 6));
        c.stroke();
      }
    } else if (leaves) {
      c.beginPath();
      c.moveTo(-35, 29);
      c.quadraticCurveTo(-8, -12, 40, -18);
      c.stroke();
      for (let i = 0; i < 3; i++) for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(i * 21 - 24, 5 - i * 11 + side * 16, 15, 6, side * .82, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      for (const [dx, dy, r] of [[-26, 13, 11], [0, -9, 23], [29, 9, 8]] as const) {
        c.beginPath();
        for (let i = 0; i < 8; i++) {
          const size = i % 2 ? r * .29 : r;
          c.lineTo(dx + Math.cos(i * Math.PI / 4) * size, dy + Math.sin(i * Math.PI / 4) * size * 1.4);
        }
        c.fill();
      }
    }
    c.restore();
  }
  const gutter = c.createLinearGradient(342, 0, 426, 0);
  for (const [k, opacity] of [[0, '00'], [.5, '7a'], [1, '00']] as const) gutter.addColorStop(k, '#3d271c' + opacity);
  c.fillStyle = gutter;
  c.fillRect(342, 0, 84, 512);
  c.strokeStyle = '#fff0c38a';
  c.lineWidth = 2;
  c.setLineDash([5, 5]);
  c.beginPath();
  c.roundRect(30, 30, 708, 451, 9);
  c.stroke();
  const paper = pigment(page);
  paper.anisotropy = 2;
  return paper;
}

// Leave the whole lower edge for the score line. The two shallow lobes
// above it meet at the fold. Subjects are cut separately all the way to the rim.
function arch() {
  const edge = new THREE.Shape();
  edge.moveTo(0, 0);
  edge.lineTo(0, .79);
  edge.bezierCurveTo(0, .92, .055, .98, .145, .975);
  edge.bezierCurveTo(.19, 1.006, .399, 1.008, .5, .974);
  edge.bezierCurveTo(.601, 1.008, .81, 1.006, .855, .975);
  edge.bezierCurveTo(.945, .98, 1, .92, 1, .79);
  edge.lineTo(1, 0);
  const g = paperGeometry(dieCut(edge.getPoints(16), false));
  g.translate(0, -.5, 0).scale(1000, 1, 7);
  return g;
}

export function placePanel(camera: THREE.PerspectiveCamera, root: THREE.Group, height: number, t: number, x: number, y: number) {
  const scale = .0056;
  const half = scale * height * .5;
  const angle = (1 - t) * -1.47 - .046 + .074 * Math.sin(t * Math.PI);
  root.scale.setScalar(scale);
  root.rotation.x = angle;
  root.position.set(0, .135 + half * Math.cos(angle), 1.93 - 2.61 * t + half * Math.sin(angle));
  camera.aspect = 1000 / height;
  camera.position.set(2.85 * x, 6.67 - y * .96, 14.68);
  camera.lookAt(0, 1.66, 0);
  camera.updateProjectionMatrix();
}

/** The existing bound volume, with a sliding paper hinge. In a closed
 * spread the print lies on the leaves. The foot slides back as it rises. */
export class PopUp {
  readonly volume: Volume;
  readonly camera = new THREE.PerspectiveCamera(22, 1, .1, 40);
  readonly panel: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private paper?: THREE.Texture;
  private turning?: THREE.Texture;
  private backwards = false;
  private flat?: THREE.Texture;
  private lastFlat?: THREE.Texture;
  private raisedBack?: THREE.Texture;
  private delay = 0;
  private lastTurn = 0;
  private height = 1;

  constructor(cover: string, map: THREE.Texture) {
    const color = new THREE.Color(cover);
    const cloth = (k: number) => '#' + color.clone().multiplyScalar(k).getHexString();
    this.volume = new Volume({
      boardDark: cloth(.14), boardMid: cloth(.32), boardLight: cloth(.53), ribbon: '#c94f32',
    });
    this.panel = new THREE.Mesh(arch(), paperInk(map));
  }

  setPage(map: THREE.Texture, flat: THREE.Texture, backwards: boolean, clue: Discovery, reach: number) {
    // The scans vary by a few pixels, even within the same book.
    const { width, height } = map.image as PaperImage;
    this.height = this.panel.scale.y = height / width * 1000;
    this.raisedBack = map;
    this.lastFlat?.dispose();
    this.lastFlat = this.flat;
    this.flat = flat;
    this.turning?.dispose();
    this.turning = this.paper;
    this.backwards = backwards;
    this.delay = this.turning ? 475 : 0;
    this.lastTurn = 0;
    this.paper = endpaper(flat.image as PaperImage, clue, reach);
    this.panel.material.map = map;
    this.volume.show(this.paper);
  }

  private finishTurn() {
    this.volume.show(this.paper!);
    this.panel.material.map = this.raisedBack!;
    this.lastFlat?.dispose();
    this.lastFlat = undefined;
    this.turning?.dispose();
    this.turning = undefined;
  }

  settle() {
    if (this.turning) this.finishTurn();
    this.delay = 0;
  }

  update(root: THREE.Group, elapsed: number, x: number, y: number) {
    // If a slow frame skipped the middle of the curl, show the arched
    // leaf once. Keep the original end time and skip completed turns.
    if (this.turning && this.lastTurn < 240 && elapsed > 375 && elapsed < this.delay + 500) elapsed = 300;
    this.lastTurn = elapsed;
    const turn = this.delay ? smoothstep(140, this.delay, elapsed) : 1;
    const folding = !!this.turning && elapsed < 140;
    if (this.turning) {
      if (folding) {
        this.volume.show(this.turning);
        this.panel.material.map = this.lastFlat!;
      } else if (turn < 1) {
        this.volume.show(this.turning, this.paper, this.backwards ? 1 - turn : turn, !this.backwards);
      } else this.finishTurn();
    }
    const active = elapsed - this.delay;
    const t = folding ? 1 - smoothstep(0, 145, elapsed) : smoothstep(0, this.delay ? 495 : 685, active);
    root.visible = folding || active >= 0;
    placePanel(this.camera, root, this.height, t, x, y);
    return this.delay ? active * 1.6 : active;
  }

  dispose() {
    this.volume.dispose();
    this.flat?.dispose();
    this.lastFlat?.dispose();
    this.paper?.dispose();
    this.turning?.dispose();
    this.panel.geometry.dispose();
    this.panel.material.dispose();
  }
}
