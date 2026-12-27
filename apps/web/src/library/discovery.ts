import type { Discovery } from '@paperstage/schema';

/**
 * Keep the outline on the original detail. Enlarge only the hit area, with
 * extra leeway for fingers, without moving the outline off the picture.
 */
export function targetGeometry([l, t, r, b]: Discovery['bounds']) {
  const midX = (l + r) / 20;
  const midY = (t + b) / 20;
  const width = (r - l) / 10;
  const height = (b - t) / 10;
  function axis(mid: number, size: number) {
    const dimension = 'min(100%, max(44px, calc(' + size + '% + 12px)))';
    return { dimension, position: 'clamp(0px, calc(' + mid + '% - ' + dimension + ' / 2), 100% - ' + dimension + ')' };
  }
  const x = axis(midX, width);
  const y = axis(midY, height);
  return {
    tap: { left: x.position, top: y.position, width: x.dimension, height: y.dimension },
    marker: { left: l / 10 + '%', top: t / 10 + '%', width: width + '%', height: height + '%' },
  };
}
