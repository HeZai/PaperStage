import { describe, expect, it } from 'vitest';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Texture,
  ShapeUtils,
  Vector2,
} from 'three/src/Three.Core.js';
import { PaperStock } from '../stock.ts';
import { traceOutline, dieCut } from '../dieCut.ts';
import { Motion, TurnTravel, arc, hop } from '../motion.ts';

describe('Cardstock cutting', () => {
  it('retains the principal contour including a thin ear and rejects diagonal scraps', () => {
    const w = 61,
      h = 52;
    const ink = new Uint8ClampedArray(w * h * 4);
    function mark(x: number, y: number) {
      ink[4 * (y * w + x) + 3] = 255;
    }
    for (let y = 16; y < 45; y++) for (let x = 10; x < 55; x++) mark(x, y);
    for (let y = 3; y < 16; y++) mark(17, y);
    for (let i = 1; i < 9; i++) mark(10 - i, 16 - i);
    const outline = traceOutline(ink, w, h, 0);
    const area = ShapeUtils.area(outline);
    expect(area).toBeGreaterThan(1280);
    expect(area).toBeLessThan(1320);
    expect(Math.min(...outline.map((p) => p.x))).toBeGreaterThanOrEqual(10);
    expect(Math.min(...outline.map((p) => p.y))).toBeLessThan(6);
    const withRim = traceOutline(ink, w, h, 2);
    expect(ShapeUtils.area(withRim)).toBeGreaterThan(area);
    expect(Math.max(...withRim.map((p) => p.x))).toBe(57);
  });

  it.each([true, false])(
    'gives the two faces and the edge of a concave cut outward normals (duplex %s)',
    (duplex) => {
      const path = [
        [0, 1],
        [0.5, 0.6],
        [1, 1],
        [1, 0],
        [0, 0],
      ].map(([x, y]) => new Vector2(x, y));
      const die = dieCut(path, duplex);
      const { position, normal, index, uv, faceLength: n } = die;
      expect(n).toBe(5);
      expect(index.length).toBe(3 * (2 * (n - 2) + 2 * n));
      expect(uv[n * 2]).toBe(duplex ? path[0]!.x : -1);
      for (let i = 0; i < index.length; i += 3) {
        const a = 3 * index[i]!,
          b = 3 * index[i + 1]!,
          c = 3 * index[i + 2]!;
        const u = [0, 1, 2].map((j) => position[b + j]! - position[a + j]!);
        const v = [0, 1, 2].map((j) => position[c + j]! - position[a + j]!);
        const outward = [0, 1, 2].reduce((sum, j) => {
          const p = (j + 1) % 3,
            q = (j + 2) % 3;
          return sum + (u[p]! * v[q]! - u[q]! * v[p]!) * normal[a + j]!;
        }, 0);
        expect(outward).toBeGreaterThan(0.01);
      }
    },
  );
});

describe('Time-based paper motion', () => {
  it.each([24, 30, 60, 90, 120, 144])(
    'follows the same spring path at %i Hz, including a reversal',
    (fps) => {
      const model = new Motion(0.15);
      const expected = new Motion(0.15);
      for (const target of [1, 0, 1]) {
        for (let i = 0; i < fps / 2; i++) model.step(target, 1 / fps, 5.2, 0.84);
        expected.step(target, 0.5, 5.2, 0.84);
        expect(model.position).toBeCloseTo(expected.position, 10);
        expect(model.velocity).toBeCloseTo(expected.velocity, 10);
      }
      model.snap(0.5);
      expect(model.velocity).toBe(0);
      expect(model.step(0.5, 0.1)).toBe(0.5);
    },
  );
  it('settles at rest after a small preparatory dip, the main hop and a rebound', () => {
    expect([hop(-1), hop(0), hop(1), hop(60)]).toEqual([0, 0, 0, 0]);
    expect(hop(0.06)).toBeLessThan(0);
    expect(hop(0.445)).toBeCloseTo(1);
    expect(hop(0.885)).toBeCloseTo(0.1);
    expect([arc(-2), arc(0.5), arc(1), arc(4)]).toEqual([0, 1, 0, 0]);
  });
});

describe('Art residency', () => {
  it('counts mip levels, indexed geometry and hidden pieces exactly once', () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geometry.setIndex([0, 1, 2]);
    const map = new Texture();
    map.image = { width: 9, height: 4 };
    const material = new MeshBasicMaterial({ map });
    const root = new Group();
    root.add(new Mesh(geometry, material), new Mesh(geometry, material));
    root.visible = false;
    const stock = PaperStock.measure(root, map);
    expect(stock.bytes).toBe(9 * 4 + 3 * 2 + (9 * 4 + 4 * 2 + 2 * 1 + 1 * 1) * 4);
    expect(stock.textures).toEqual([map]);
    map.generateMipmaps = false;
    expect(PaperStock.measure(root).bytes).toBe(9 * 4 + 3 * 2 + 9 * 4 * 4);
    map.dispose();
    material.dispose();
    geometry.dispose();
  });
});

describe('Recovering a held leaf after a delayed illustration', () => {
  it.each([24, 60, 120])('catches the finger without skipping the fold at %i Hz', (hz) => {
    const leaf = new TurnTravel();
    expect(leaf.follow(0.61, 1 / hz, true)).toBe(0.61);
    leaf.wait();
    let t = 0;
    for (let i = 0; i < hz; i++) {
      const next = leaf.follow(0.84, 1 / hz, true);
      expect(next).toBeGreaterThanOrEqual(t);
      expect(next - t).toBeLessThanOrEqual(1.9 / hz + 1e-6);
      t = next;
    }
    expect(t).toBe(0.84);
    expect(leaf.follow(0.32, 1 / hz, true)).toBe(0.32);
  });
  it('reverses on a change of direction and passes the actual pose to the release animation', () => {
    const leaf = new TurnTravel();
    leaf.wait();
    const start = leaf.follow(0.76, 5, true);
    expect(start).toBeLessThan(0.07);
    const reverse = leaf.follow(0.01, 1 / 60, true);
    expect(reverse).toBeLessThan(start);
    expect(leaf.follow(0.64, 1 / 60, false)).toBe(reverse);
    expect(leaf.follow(0.5, 1 / 60, false)).toBe(0.5);
    leaf.wait();
    expect(leaf.follow(0.94, 1 / 60, false)).toBe(0);
    leaf.wait();
    leaf.reset();
    expect(leaf.follow(0.7, 0, true)).toBe(0.7);
  });
});
