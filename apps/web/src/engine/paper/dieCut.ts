import * as THREE from 'three/src/Three.Core.js';
import { context, surface, type Print } from './art.ts';

type Loop = THREE.Vector2[];

/** Trace the boundary of a dilated alpha mask. Only connected cardstock is retained. */
export function traceOutline(alpha: Uint8ClampedArray, w: number, h: number, rim: number): Loop {
  const stride = w + rim * 2 + 2;
  const mask = new Uint8Array(stride * (h + rim * 2 + 2));
  // A small round die leaves a continuous cream rim around fine brush strokes.
  const runs: number[] = [];
  for (let y = -rim; y <= rim; ++y) runs.push(Math.round(Math.sqrt(rim * rim - y * y)));
  for (let y = 0; y < h; ++y) {
    let x = 0;
    while (x < w) {
      if (alpha[(y * w + x) * 4 + 3]! < 106) {
        ++x;
        continue;
      }
      const start = x++;
      while (x < w && alpha[(y * w + x) * 4 + 3]! >= 106) ++x;
      for (let i = 0; i < runs.length; ++i) {
        const k = (y + i + 1) * stride + rim + 1;
        mask.fill(1, k + start - runs[i]!, k + x + runs[i]!);
      }
    }
  }
  // A corner shared by two diagonal pixels has TWO outgoing edges. Record both.
  // Choosing the right turn keeps a thin whisker or leaf from cutting a path
  // halfway across a larger silhouette.
  const steps = [1, stride, -1, -stride];
  const edges = new Uint8Array(mask.length);
  const edge = (i: number, d: number) => {
    edges[i] = edges[i]! | (1 << d);
  };
  for (let i = stride; i < mask.length - stride; ++i) {
    if (!mask[i]) continue;
    if (!mask[i - stride]) edge(i, 0);
    if (!mask[i + 1]) edge(i + 1, 1);
    if (!mask[i + stride]) edge(i + stride + 1, 2);
    if (!mask[i - 1]) edge(i + stride, 3);
  }
  let best: Loop = [];
  let area = 0;
  for (let start = 0; start < edges.length; ++start) {
    if (!edges[start]) continue;
    const loop: Loop = [];
    let i = start;
    let direction = 0;
    do {
      loop.push(new THREE.Vector2((i % stride) - rim - 1, Math.floor(i / stride) - rim - 1));
      const flags = edges[i]!;
      direction = (direction + 1) & 3;
      while (!(flags & (1 << direction))) direction = (direction + 3) & 3;
      edges[i] = flags & ~(1 << direction);
      i += steps[direction]!;
    } while (i !== start && edges[i]);
    const candidate = THREE.ShapeUtils.area(loop);
    if (candidate > area) {
      best = loop;
      area = candidate;
    }
  }
  if (best.length < 3)
    return [new THREE.Vector2(), new THREE.Vector2(w, 0), new THREE.Vector2(w, h), new THREE.Vector2(0, h)];

  // Round the 1-pixel staircase without rounding away the tips of leaves and ears.
  for (let iteration = 0; iteration < 5; ++iteration) {
    const n = best.length;
    best = best.map((p, i) =>
      p
        .clone()
        .multiplyScalar(0.4)
        .addScaledVector(best[(i + n - 1) % n]!, 0.3)
        .addScaledVector(best[(i + 1) % n]!, 0.3),
    );
  }
  const result: Loop = [];
  let previous = best.at(-1)!;
  // Coalesce almost-collinear runs. Curves keep their resolution.
  for (let i = 0; i < best.length; ++i) {
    const p = best[i]!,
      next = best[(i + 2) % best.length]!;
    const dx = next.x - previous.x,
      dy = next.y - previous.y;
    const diff = (p.x - previous.x) * dy - (p.y - previous.y) * dx;
    if (diff * diff < 0.09 * (dx * dx + dy * dy) && previous.distanceToSquared(p) < 36) continue;
    previous = p;
    result.push(p);
  }
  return result.length < 3 ? best : result;
}

export function silhouette({ image, bounds: [x, y, x1, y1] }: Print, rim: number) {
  const downsample = Math.min(1, 185 / Math.max(x1 - x, y1 - y));
  const w = Math.max(4, Math.round((x1 - x) * downsample));
  const h = Math.max(4, Math.round((y1 - y) * downsample));
  const c = surface(w, h);
  const ctx = context(c);
  ctx.drawImage(image, x, y, x1 - x, y1 - y, 0, 0, w, h);
  const points = traceOutline(ctx.getImageData(0, 0, w, h).data, w, h, rim);
  return points.map((p) => new THREE.Vector2(p.x / w, 1 - p.y / h));
}

/** Fully triangulated during printing. The renderer adopts the transferred
 * buffers directly, with no additional copies, triangulation or normal pass. */
export interface Die {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  color: Float32Array;
  index: Uint16Array | Uint32Array;
  faceLength: number;
}

export function dieCut(path: Loop, duplex: boolean): Die {
  if (THREE.ShapeUtils.isClockWise(path)) path.reverse();
  const tris = THREE.ShapeUtils.triangulateShape(path, []);
  const n = path.length;
  // Front and reverse share a contour. Each cut edge has four vertices with
  // a common outward normal, so the narrow rim catches light independently.
  const position = new Float32Array(n * 18);
  const normal = new Float32Array(n * 18);
  const color = new Float32Array(n * 18);
  const uv = new Float32Array(n * 12);
  const index = new (n * 6 > 65535 ? Uint32Array : Uint16Array)((tris.length + n) * 6);
  const edge = new THREE.Color('#dbb581');
  const back = new THREE.Color('#ffefcf');
  const paper = new THREE.Color(0xffffff);
  const push = (
    i: number,
    v: THREE.Vector2,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    ink?: THREE.Color,
  ) => {
    position[3 * i] = v.x - 0.5;
    position[3 * i + 1] = v.y;
    position[3 * i + 2] = z;
    normal[3 * i] = nx;
    normal[3 * i + 1] = ny;
    normal[3 * i + 2] = nz;
    (ink ?? paper).toArray(color, 3 * i);
    uv[2 * i] = ink ? -1 : v.x;
    uv[2 * i + 1] = ink ? -1 : v.y;
  };
  let k = 0;
  for (const tri of tris) {
    const [a, b, c] = tri as [number, number, number];
    index.set([a, b, c, a + n, c + n, b + n], k);
    k += 6;
  }
  for (let i = 0; i < n; i++) {
    const a = path[i]!,
      b = path[(i + 1) % n]!;
    push(i, a, 0, 0, 0, 1);
    push(i + n, a, -1, 0, 0, -1, duplex ? undefined : back);
    const j = 2 * n + i * 4;
    const length = a.distanceTo(b) || 1;
    const nx = (b.y - a.y) / length,
      ny = (a.x - b.x) / length;
    push(j, a, 0, nx, ny, 0, edge);
    push(j + 1, a, -1, nx, ny, 0, edge);
    push(j + 2, b, -1, nx, ny, 0, edge);
    push(j + 3, b, 0, nx, ny, 0, edge);
    index.set([j, j + 1, j + 2, j, j + 2, j + 3], k);
    k += 6;
  }
  return { position, normal, color, uv, index, faceLength: n };
}

export function paperGeometry(die: Die) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color'] as const) {
    g.setAttribute(name, new THREE.BufferAttribute(die[name], name === 'uv' ? 2 : 3));
  }
  g.setIndex(new THREE.BufferAttribute(die.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, -0.5), Math.sqrt(0.75));
  return g;
}

export function paperInk(map: THREE.Texture) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true });
  // Composite the translucent paint over ivory stock, keeping neighbouring atlas cells out of the rim.
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `if (vMapUv.x > -0.5) {
         vec4 paint = texture2D(map, vMapUv);
         diffuseColor.rgb *= mix(vec3(1., .93, .775), paint.rgb, paint.a);
       }`,
    );
  };
  return m;
}
