import * as THREE from 'three/src/Three.Core.js';
import { BOOK_PAGE_WIDTH as W, BOOK_PAGE_HEIGHT as H, evaluateCurvedPagePoint } from '../pageCurve.ts';
import { paint, pigment } from './art.ts';
import type { BookBindingTheme } from './bookTypes.ts';

/** Height of the gathered sheets, measured from the binding. */
export function pageY(x: number) {
  const u = Math.min(1, Math.abs(x) / W);
  return 0.09 * (1 - Math.exp(-20 * u)) + 0.07 * Math.sin(u * Math.PI) - 0.054 * u;
}

type Corner = [number, number, number];

function addQuad(
  positions: number[],
  colors: number[],
  a: Corner,
  b: Corner,
  c: Corner,
  d: Corner,
  color: THREE.Color,
) {
  positions.push(...a, ...b, ...c, ...c, ...d, ...a);
  for (let k = 0; k < 6; k++) colors.push(color.r, color.g, color.b);
}

/** Rounded cloth-covered boards and the fanned, individually shaded edges of the leaves. */
function binding(theme?: BookBindingTheme) {
  const boardDark = theme?.boardDark ?? '#315e53';
  const boardMid = theme?.boardMid ?? '#528875';
  const boardLight = theme?.boardLight ?? '#679781';
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  for (const side of [-1, 1]) {
    for (let layer = -2; layer <= 9; ++layer) {
      const board = layer < 0;
      const w = W + (board ? 0.105 : -0.045 + Math.sin(layer * 1.86) * 0.012 + layer * 0.005);
      const h = H / 2 + (board ? 0.095 : -0.035 + layer * 0.004);
      const radius = board ? 0.11 : 0.065;
      const edge: [number, number][] = [];
      for (let i = 0; i <= 32; ++i) edge.push([(i * (w - radius)) / 32, h]);
      for (let i = 1; i <= 8; ++i) {
        const angle = ((i / 8) * Math.PI) / 2;
        edge.push([w - radius + Math.sin(angle) * radius, h - radius + Math.cos(angle) * radius]);
      }
      edge.push(
        ...edge
          .slice()
          .reverse()
          .map(([x, z]) => [x, -z] as [number, number]),
      );
      const y = (x: number, t: number) =>
        board
          ? -0.215 + (layer + 2 + t) * 0.04 - Math.exp(-Math.abs(x) * 8) * 0.04
          : -0.135 + (pageY(x) + 0.134) * ((layer + t) / 10);
      const pt = (x: number, z: number, t: number): Corner => [side * x, y(x, t), z];
      const bands = board ? 1 : 2;
      for (let band = 0; band < bands; ++band) {
        const low = band === 1 ? 0.77 : 0;
        const high = !board && band === 0 ? 0.77 : 1;
        for (let i = 1; i < edge.length; ++i) {
          const [x0, z0] = edge[i - 1]!;
          const [x1, z1] = edge[i]!;
          const shade =
            0.9 + ((side === 1 ? 0.06 : -0.14) * Math.abs(z1 - z0)) / Math.hypot(x1 - x0, z1 - z0);
          if (board) color.set(layer === -2 ? boardDark : boardMid).multiplyScalar(shade);
          else if (band === 0)
            color.set(layer % 3 === 0 ? '#f6deb5' : '#fff0d5').multiplyScalar(shade * (0.73 + 0.03 * layer));
          else color.set('#cda269').multiplyScalar(shade);
          addQuad(
            positions,
            colors,
            pt(x0, z0, low),
            pt(x1, z1, low),
            pt(x1, z1, high),
            pt(x0, z0, high),
            color,
          );
        }
      }
      if (layer === -1 || layer === 9) {
        color.set(board ? boardLight : '#f5d9a4');
        for (let i = 1; i < edge.length; ++i) {
          const [x0, z0] = edge[i - 1]!;
          const [x1, z1] = edge[i]!;
          addQuad(positions, colors, pt(x0, z0, 1), pt(x1, z1, 1), pt(x1, 0, 1), pt(x0, 0, 1), color);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }));
}

/** A woven fishtail bends over the page block, with a narrow stitched hem. */
function ribbon(tint?: string) {
  const cloth = paint(108, 256, (c) => {
    if (tint) {
      // 按书定制丝带配色：自动叠加明暗织纹与高光
      c.fillStyle = tint;
      c.fillRect(0, 0, 108, 256);
      const sheen = c.createLinearGradient(0, 0, 108, 0);
      sheen.addColorStop(0, '#00000042');
      sheen.addColorStop(0.36, '#ffffff38');
      sheen.addColorStop(0.84, '#00000018');
      sheen.addColorStop(1, '#00000048');
      c.fillStyle = sheen;
      c.fillRect(0, 0, 108, 256);
    } else {
      const weft = c.createLinearGradient(0, 0, 108, 0);
      weft.addColorStop(0, '#953924');
      weft.addColorStop(0.07, '#c74830');
      weft.addColorStop(0.36, '#ef7553');
      weft.addColorStop(0.83, '#da4934');
      weft.addColorStop(1, '#9d321e');
      c.fillStyle = weft;
      c.fillRect(0, 0, 108, 256);
    }
    const shadow = c.createLinearGradient(0, 0, 0, 256);
    shadow.addColorStop(0, '#4e0e0270');
    shadow.addColorStop(0.24, '#ffcf8c35');
    shadow.addColorStop(0.46, '#5b190345');
    shadow.addColorStop(0.88, '#ffcc700c');
    c.fillStyle = shadow;
    c.fillRect(0, 0, 108, 256);
    for (let i = 0; i < 256; i += 3) {
      c.fillStyle = i % 2 ? '#ffc69439' : '#48110027';
      c.fillRect(0, i, 108, 1);
    }
    c.fillStyle = '#ffdda6cb';
    for (const x of [10, 95]) for (let j = 0; j < 256; j += 15) c.fillRect(x, j, 3, 8);
  });
  const geo = new THREE.PlaneGeometry(1, 1, 8, 14);
  const pos = geo.attributes.position!,
    uv = geo.attributes.uv!;
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i),
      v = 1 - uv.getY(i);
    const notch = (1 - Math.abs(2 * u - 1)) * 0.155;
    const d = v * (0.675 - notch);
    const drop = 0.316 / (1 + Math.exp(-12.7 * (d - 0.357)));
    pos.setXYZ(i, u * 0.26 + 0.116 * d, 0.104 - drop + 0.008 * Math.sin(u * 6.28), d);
    uv.setY(i, 1 - d / 0.675);
  }
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ map: pigment(cloth.image), side: THREE.DoubleSide }),
  );
  mesh.position.set(1.84, 0, 1.91);
  return mesh;
}

function tableShadow() {
  const { image } = paint(640, 450, (c) => {
    for (const [blur, opacity, x, y] of [
      [29, 0.24, -14, 12],
      [10, 0.35, -4, 3],
      [3, 0.15, 0, 0],
    ] as const) {
      c.save();
      c.shadowBlur = blur;
      c.shadowColor = `rgba(93,45,11,${opacity})`;
      c.shadowOffsetX = x + 800;
      c.shadowOffsetY = y;
      c.fillRect(-730, 57, 500, 336);
      c.restore();
    }
  });
  const map = pigment(image);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(8.23, 5.8),
    new THREE.MeshBasicMaterial({ transparent: true, map, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.243;
  return mesh;
}

const nx = 52;
const nz = 12;
const depth = 0.012;

function leaf(side: -1 | 1) {
  const geo = new THREE.PlaneGeometry(1, 1, nx, nz);
  const uv = geo.attributes.uv!;
  for (let i = 0; i < uv.count; ++i) {
    uv.setX(i, uv.getX(i) * 0.5 + (side === 1 ? 0.5 : 0));
  }
  const material = new THREE.MeshLambertMaterial({ color: '#fff7de' });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  setRestingLeaf(mesh, side);
  return mesh;
}

type Leaf = ReturnType<typeof leaf>;

const columns = Array.from({ length: nx + 1 }, (_, i) => {
  const u = i / nx;
  const x = u * W;
  const corner = Math.max(0, x - W + 0.067);
  return { u, x, y: pageY(x), height: H - 2 * (0.067 - Math.sqrt(Math.max(0, 0.067 ** 2 - corner ** 2))) };
});

function setRestingLeaf(mesh: THREE.Mesh<THREE.PlaneGeometry>, side: -1 | 1) {
  const pos = mesh.geometry.attributes.position!;
  for (let j = 0; j <= nz; j++) {
    const v = j / nz - 0.5;
    for (let i = 0; i <= nx; i++) {
      const { x, y, height } = columns[side === 1 ? i : nx - i]!;
      pos.setXYZ(j * (nx + 1) + i, side * x, y + 0.003, v * height);
    }
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

/** Both faces follow one neutral sheet. Opposite indexing gives the back
 * its outward normal and keeps each print in its own reading direction. */
function bendLeaf(front: Leaf, back: Leaf, progress: number) {
  const a = front.geometry.attributes.position!;
  const b = back.geometry.attributes.position!;
  const settle = 1 - Math.sin(progress * Math.PI);
  for (let j = 0; j <= nz; j++) {
    const row = j * (nx + 1);
    const v = j / nz - 0.5;
    for (let i = 0; i <= nx; i++) {
      const column = columns[i]!;
      const pt = evaluateCurvedPagePoint(column.u, v, progress, W, column.height);
      const y = pt.y + column.y * settle + 0.018;
      const dx = pt.nx * depth,
        dy = pt.ny * depth,
        dz = pt.nz * depth;
      a.setXYZ(row + i, pt.x + dx, y + dy, pt.z + dz);
      b.setXYZ(row + nx - i, pt.x - dx, y - dy, pt.z - dz);
    }
  }
  a.needsUpdate = b.needsUpdate = true;
  front.geometry.computeVertexNormals();
  back.geometry.computeVertexNormals();
}

export class Volume {
  readonly root = new THREE.Group();
  readonly left = leaf(-1);
  readonly right = leaf(1);
  readonly recto = leaf(1);
  readonly verso = leaf(-1);
  readonly shadow = tableShadow();
  readonly block: ReturnType<typeof binding>;
  readonly bookmark: ReturnType<typeof ribbon>;
  private progress = -1;
  readonly rim = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ color: '#deb788', side: THREE.DoubleSide }),
  );
  readonly edge: number[] = [];
  constructor(theme?: BookBindingTheme) {
    this.block = binding(theme);
    this.bookmark = ribbon(theme?.ribbon);
    this.root.add(this.shadow, this.block, this.bookmark, this.left, this.right, this.recto, this.verso);
    for (const face of [this.recto, this.verso]) {
      face.castShadow = true;
      for (const key of ['position', 'normal']) {
        const buffer = face.geometry.getAttribute(key);
        if (buffer instanceof THREE.BufferAttribute) buffer.setUsage(THREE.DynamicDrawUsage);
      }
    }
    this.recto.visible = this.verso.visible = this.rim.visible = false;
    // Walk around the three free sides of the leaf. At a shallow viewing
    // angle the thin cut edge is visible between the two printed faces.
    for (let i = 0; i <= nx; i++) this.edge.push(i);
    for (let j = 1; j <= nz; j++) this.edge.push(j * (nx + 1) + nx);
    for (let i = nx - 1; i >= 0; i--) this.edge.push(nz * (nx + 1) + i);
    const positions = new THREE.BufferAttribute(new Float32Array(this.edge.length * 6), 3);
    positions.setUsage(THREE.DynamicDrawUsage);
    const faces: number[] = [];
    for (let i = 0; i < this.edge.length - 1; i++) {
      const k = i * 2;
      faces.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    this.rim.geometry.setAttribute('position', positions);
    this.rim.geometry.setIndex(faces);
    this.rim.frustumCulled = false;
    this.root.add(this.rim);
  }
  show(from: THREE.Texture, to?: THREE.Texture, progress = 0, forward = true) {
    const set = (leaf: Leaf, map: THREE.Texture) => {
      if (leaf.material.map === map) return;
      if (!leaf.material.map) leaf.material.needsUpdate = true;
      leaf.material.map = map;
      leaf.material.color.set('#ffffff');
    };
    const left = (forward ? from : to) ?? from;
    const right = (forward ? to : from) ?? from;
    set(this.left, left);
    set(this.right, right);
    this.recto.visible = this.verso.visible = this.rim.visible = !!to;
    if (!to) {
      // Drop references to the previous spread before returning it to the pool.
      if (this.recto.material.map) {
        set(this.recto, from);
        set(this.verso, from);
      }
      return;
    }
    set(this.recto, left);
    set(this.verso, right);
    if (progress !== this.progress) {
      bendLeaf(this.recto, this.verso, progress);
      const edge = this.rim.geometry.attributes.position!;
      const front = this.recto.geometry.attributes.position!;
      const back = this.verso.geometry.attributes.position!;
      for (let k = 0; k < this.edge.length; k++) {
        const i = this.edge[k]!;
        const j = i + nx - 2 * (i % (nx + 1));
        edge.setXYZ(k * 2, front.getX(i), front.getY(i), front.getZ(i));
        edge.setXYZ(k * 2 + 1, back.getX(j), back.getY(j), back.getZ(j));
      }
      edge.needsUpdate = true;
      this.progress = progress;
    }
  }
  dispose() {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    this.shadow.material.map?.dispose();
    this.bookmark.material.map?.dispose();
  }
}
