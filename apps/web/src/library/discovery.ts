/** Coordinates stay in the illustrator’s 1000 × 1000 reference frame. */
export function extent(path: number[]) {
  let left = 1000, top = 1000, right = 0, bottom = 0;
  for (let i = 0; i < path.length; i += 2) {
    const x = path[i]!, y = path[i + 1]!;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** Positive on the paper, negative in the cut-away area. Squared distance
 * avoids a square root per edge when looking for an accessible tap point. */
export function distanceToCut(path: number[], x: number, y: number) {
  let inside = false, distance = Infinity;
  for (let i = 0, j = path.length - 2; i < path.length; j = i, i += 2) {
    const ax = path[j]!, ay = path[j + 1]!, bx = path[i]!, by = path[i + 1]!;
    const dx = bx - ax, dy = by - ay;
    if ((ay > y) !== (by > y) && x < ax + dx * (y - ay) / dy) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    distance = Math.min(distance, (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2);
  }
  return inside ? distance : -distance;
}

/** A crescent, scarf or outstretched arm can have its centre outside
 * the material. Find a generous point fully inside each silhouette. */
export function grip(path: number[]) {
  const { left, top, width, height } = extent(path);
  let best = -Infinity, x = left, y = top;
  function consider(a: number, b: number) {
    const d = distanceToCut(path, a, b);
    if (d > best) { best = d; x = a; y = b }
  }
  let dx = width / 13, dy = height / 13;
  for (let i = 0; i < 13; i++) {
    for (let j = 0; j < 13; j++) consider(left + dx * (i + .5), top + dy * (j + .5));
  }
  for (let i = 0; i < 4; i++) {
    const cx = x, cy = y;
    dx /= 2;
    dy /= 2;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) consider(cx + a * dx, cy + b * dy);
  }
  return { x, y };
}
