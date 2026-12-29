import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ShapeUtils, Texture } from 'three/src/Three.Core.js';
import { describe, expect, it, vi } from 'vitest';
import type { BookManifest, Discovery } from '@paperstage/schema';
import index from '../../../public/books/index.json';
import { dieCut } from '../../engine/paper/dieCut.ts';
import { distanceToCut, extent, grip } from '../discovery.ts';
import { cameraDistance, pose, pullPeak } from '../popup/motion.ts';
import { Cut, outline } from '../popup/paper.ts';

const library = index.books.filter((book) => book.summary).map(({ slug }) => {
  const manifest: BookManifest = JSON.parse(readFileSync(join('public/books', slug, 'book.json'), 'utf8'));
  return { slug, scenes: manifest.guide!.discoveries };
});

function checkDie(path: number[], other: number[], motion: Discovery['motion']) {
  const point = grip(path);
  expect(distanceToCut(path, point.x, point.y)).toBeGreaterThan(0);
  expect(distanceToCut(other, point.x, point.y)).toBeLessThan(0);
  const loop = outline(path);
  const { index, faceLength } = dieCut(loop, false);
  expect(faceLength).toBe(loop.length);
  let area = 0;
  // The die stores alternating front/back triangles, then the side wall.
  for (let i = 0; i < index.length - 6 * faceLength; i += 6) {
    area += Math.abs(ShapeUtils.area([loop[index[i]!]!, loop[index[i + 1]!]!, loop[index[i + 2]!]!]));
  }
  expect(area).toBeCloseTo(Math.abs(ShapeUtils.area(loop)), 8);
  const { width, height } = extent(path);
  const sample = (t: number) => pose(motion, width, height * .75, t);
  const rest = sample(0);
  expect(sample(pullPeak).z).toBeGreaterThan(rest.z + 30);
  for (const [key, value] of Object.entries(sample(1))) {
    expect(value).toBeCloseTo(rest[key as keyof typeof rest], 8);
  }
  let previous = rest;
  for (let i = 1; i <= 60; ++i) {
    const p = sample(i / 60);
    if (!Object.values(p).every(Number.isFinite)) throw Error('Invalid transform for ' + motion);
    const distance = Math.hypot(p.x - previous.x, p.y - previous.y, p.z - previous.z);
    if (distance > 18) throw Error(motion + ' jumped ' + distance + ' print units');
    previous = p;
  }
}

describe('cut paper library', () => {
  it('has a different pair of silhouettes and a different invitation in each scene', () => {
    expect(library).toHaveLength(50);
    const pages = library.flatMap(({ scenes }) => scenes);
    expect(pages).toHaveLength(360);
    expect(new Set(pages.map((s) => s.question)).size).toBe(360);
    expect(pages.every((p) => p.partnerLabel && p.partnerLabel !== p.question)).toBe(true);
    expect(new Set(pages.flatMap((s) => [s.cut.join(), s.layer.join()])).size).toBe(720);
    expect(new Set(pages.flatMap((s) => [s.motion, s.partner])).size).toBe(17);
    expect(new Set(pages.map((s) => s.effect)).size).toBe(19);
  });

  it('keeps jumps and slides moving in the intended direction after edge correction', () => {
    // Only the blurred shadow needs Canvas. Exercise the same Three.js
    // geometry, pivot, projection and travel limits as the reader.
    vi.stubGlobal('OffscreenCanvas', class { getContext() { return { fill() {} } } });
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} closePath() {} });
    const ink = new Texture();
    const directions = { rise: 1, hop: 1, bounce: 1, sink: -1, left: -1, right: 1 };
    try {
      for (const { slug, scenes } of library) {
        for (const [i, s] of scenes.entries()) {
          for (const [motion, path] of [[s.motion, s.cut], [s.partner, s.layer]] as const) {
            if (!(motion in directions) && motion !== 'glide') continue;
            const cut = new Cut(outline(path), path, motion, 745, ink, path === s.cut);
            function projected(t: number) {
              cut.update(1, t, 1, 0, 1);
              return cut.tip.clone().multiplyScalar(cameraDistance / (cameraDistance - cut.tip.z));
            }
            const rest = projected(0);
            let best = 0;
            for (let frame = 1; frame <= 36; ++frame) {
              const delta = projected(frame / 36).sub(rest);
              const travel = motion === 'glide' ? Math.max(delta.x, delta.y)
                : (motion === 'left' || motion === 'right' ? delta.x : delta.y) *
                  directions[motion as keyof typeof directions];
              best = Math.max(best, travel);
            }
            expect(best, slug + ' p' + (i + 1) + ' ' + motion).toBeGreaterThan(8);
            expect(projected(1).distanceTo(rest)).toBeLessThan(.001);
          }
        }
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(library)('$slug places both grips on solid paper, triangulates without holes and returns to rest', ({ scenes }) => {
    for (const page of scenes) {
      checkDie(page.cut, page.layer, page.motion);
      checkDie(page.layer, page.cut, page.partner);
    }
  });
});
