import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three/src/math/Vector3.js';
import { paperMesh } from '../threeTurn.ts';

describe('perspective page mesh', () => {
  for (const [left, right] of [[488, 525], [579, 556]] as const) {
    const height = 457;
    const mesh = paperMesh(left, right, height);
    const position = mesh.geometry.getAttribute('position');
    const uv = mesh.geometry.getAttribute('uv');
    const normal = mesh.geometry.getAttribute('normal');
    const coords = (i: number) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.projection);
    it('fits both pages and keeps the spine at ' + left, () => {
      for (const p of [0, 1]) {
        mesh.bend(p);
        for (const i of [0, 3, position.count - 1]) {
          const { x, y } = coords(i);
          expect((x + 1) / 2 * (left + right)).toBeCloseTo(left + uv.getX(i) * (p ? -left : right), 3);
          expect(y * 1.24).toBeCloseTo(uv.getY(i) * 2 - 1, 3);
          expect(normal.getZ(i)).toBeCloseTo(p ? -1 : 1, 3);
        }
      }
    });
    it('projects inside the canvas throughout the turn with the spine fixed', () => {
      let overflow = 0, spineError = 0;
      for (let step = 0; step <= 100; step++) {
        mesh.bend(step / 100);
        for (let i = 0; i < position.count; i++) {
          const { x, y, z } = coords(i);
          overflow = Math.max(overflow, Math.abs(x) - 1, Math.abs(y) - 1, Math.abs(z) - 1, -position.getZ(i));
          if (!uv.getX(i)) spineError = Math.max(spineError, Math.abs((x + 1) / 2 * (left + right) - left));
        }
      }
      expect(overflow).toBeLessThan(.00001);
      expect(spineError).toBeLessThan(.00001);
    });
    it('curves in depth, shows both faces, and lifts one corner before the other', () => {
      mesh.bend(.5);
      const tip = position.count - 1;
      expect(position.getZ(tip)).toBeGreaterThan(.65 * right);
      expect(Math.abs(coords(tip).y)).toBeGreaterThan(1.1 / 1.24);
      expect(normal.getZ(0)).toBeGreaterThan(.5);
      expect(normal.getZ(tip)).toBeLessThan(-.5);
      expect(mesh.shadow(true)).toBeLessThan(mesh.shadow(false) - right * .2);
    });
  }
});
