import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Group, PerspectiveCamera, Raycaster, ShapeUtils, Texture, Vector2 } from 'three/src/Three.Core.js';
import { describe, expect, it, vi } from 'vitest';
import type { BookManifest, Discovery } from '@paperstage/schema';
import index from '../../../public/books/index.json';
import { dieCut } from '../../engine/paper/dieCut.ts';
import { distanceToCut, extent, grip } from '../discovery.ts';
import { cameraDistance, pose, pullPeak, responseMs } from '../popup/motion.ts';
import { placePanel } from '../popup/popUp.ts';
import { Cut, Foreground, outline } from '../popup/paper.ts';

const library = index.books.filter((book) => book.summary).map(({ slug }) => {
  const manifest: BookManifest = JSON.parse(readFileSync(join('public/books', slug, 'book.json'), 'utf8'));
  return { slug, scenes: manifest.guide!.discoveries };
});

function checkArea(path: number[]) {
  const loop = outline(path);
  const { index, faceLength } = dieCut(loop, false);
  expect(faceLength).toBe(loop.length);
  let area = 0;
  // The die stores alternating front/back triangles, then the side wall.
  for (let i = 0; i < index.length - 6 * faceLength; i += 6) {
    area += Math.abs(ShapeUtils.area([loop[index[i]!]!, loop[index[i + 1]!]!, loop[index[i + 2]!]!]));
  }
  expect(area).toBeCloseTo(Math.abs(ShapeUtils.area(loop)), 8);
}

function checkDie(path: number[], other: number[], motion: Discovery['motion']) {
  const point = grip(path);
  expect(distanceToCut(path, point.x, point.y)).toBeGreaterThan(0);
  expect(distanceToCut(other, point.x, point.y)).toBeLessThan(0);
  checkArea(path);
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
  it('has three distinct silhouettes and a different invitation in each scene', () => {
    expect(library).toHaveLength(50);
    const pages = library.flatMap(({ scenes }) => scenes);
    expect(pages).toHaveLength(360);
    expect(new Set(pages.map((s) => s.question)).size).toBe(360);
    expect(pages.every((p) => p.partnerLabel && p.partnerLabel !== p.question)).toBe(true);
    expect(new Set(pages.flatMap((s) => [s.cut.join(), s.layer.join(), s.foreground.join()])).size).toBe(1080);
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

  it.each(library)('$slug keeps both moving subjects in front of their paper grips', ({ slug, scenes }) => {
    // Only raster shadows need Canvas. Test real meshes and the same camera
    // as the reader, including the four extreme pointer positions.
    vi.stubGlobal('OffscreenCanvas', class { getContext() { return { fill() {} } } });
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} closePath() {} });
    try {
      const camera = new PerspectiveCamera(22, 1, .1, 40);
      const ink = new Texture(), ray = new Raycaster(), screen = new Vector2();
      for (const [i, s] of scenes.entries()) {
        const image = readFileSync(join('public/books', slug, 'page-' + (i + 1) + '.webp'));
        // All library paintings are lossy VP8 key frames.
        expect(image.toString('ascii', 12, 16)).toBe('VP8 ');
        const height = 1000 * (image.readUInt16LE(28) & 0x3fff) / (image.readUInt16LE(26) & 0x3fff);
        const root = new Group();
        const front = new Foreground(outline(s.foreground), extent(s.foreground), height, ink);
        const pieces = [
          new Cut(outline(s.cut), s.cut, s.motion, height, ink, true),
          new Cut(outline(s.layer), s.layer, s.partner, height, ink, false),
        ];
        root.add(front.mesh, ...pieces.map((piece) => piece.root));
        const targets = [...pieces.map((piece) => piece.card), front.mesh];
        for (const [x, y] of [[0, 0], [-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]] as const) {
          placePanel(camera, root, height, 1, x, y);
          camera.updateMatrixWorld();
          for (const tapped of [0, 1]) for (let frame = 0; frame <= 48; frame++) {
            const t = frame / 42;
            front.update(true, 1, t);
            for (const [j, p] of pieces.entries()) {
              p.update(1, j === tapped ? t : t - 135 / responseMs, j === tapped ? 1 : .53,
                1.4 * Math.sin(j * 1.8 + t * 2.4), 1, true);
            }
            root.updateMatrixWorld();
            for (const p of pieces) {
              const point = p.tip.clone().applyMatrix4(root.matrixWorld).project(camera);
              ray.setFromCamera(screen.set(point.x, point.y), camera);
              const hit = ray.intersectObjects(targets, false)[0];
              if (hit?.object !== p.card) throw Error(slug + ' p' + (i + 1) + ' hidden grip at ' + [x, y, frame, tapped]);
            }
          }
        }
      }
    } finally {
      vi.unstubAllGlobals();
    }
  }, 15_000);

  it.each(library)('$slug places both grips on solid paper, triangulates without holes and returns to rest', ({ scenes }) => {
    for (const page of scenes) {
      for (const path of [page.cut, page.layer]) {
        const p = grip(path);
        expect(distanceToCut(page.foreground, p.x, p.y)).toBeLessThan(0);
      }
      checkArea(page.foreground);
      checkDie(page.cut, page.layer, page.motion);
      checkDie(page.layer, page.cut, page.partner);
    }
  });
});
