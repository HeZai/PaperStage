import type { Diorama, Placement } from './diorama.ts';
import { pivot } from './craft.ts';

/** The torso is a scaled die-cut mesh. Cancel that scale at the wing roots
 * to preserve their physical thickness through the complete rotation. */
export function socket(body: ReturnType<Diorama['card']>, x: number, y: number, z: number) {
  const group = pivot(body, x, y, z);
  group.scale.set(1 / body.scale.x, 1 / body.scale.y, 1 / body.scale.z);
  return pivot(group, 0, 0, 0);
}

export function honeybee(set: Diorama, id: string, p: Placement) {
  const body = set.card('beeBody', { ...p, w: p.w * 0.89, h: p.h * 0.89, thickness: 0.017 });
  const far = socket(body, 0.056, 0.762, -1.09);
  const near = socket(body, 0.11, 0.709, 0.74);
  set.card('beeBack', {
    x: p.w * 0.102,
    y: -p.h * 0.074,
    z: 0,
    w: p.w * 0.344,
    h: p.h * 0.392,
    lean: 0,
    parent: far,
    duplex: true,
    thickness: 0.011,
  });
  set.card('beeFront', {
    x: p.w * 0.207,
    y: -p.h * 0.078,
    z: 0,
    w: p.w * 0.477,
    h: p.h * 0.384,
    lean: 0,
    parent: near,
    duplex: true,
    thickness: 0.012,
  });
  set.update(({ time, wave }) => {
    const lift = wave(id);
    const swing = time * 20 + 0.46 * Math.sin(time * 3.5);
    // A short delay and a slightly wider stroke separate the near wing.
    far.rotation.x = -0.35 - 0.45 * Math.sin(swing - 0.54);
    far.rotation.z = 0.08 + 0.16 * Math.sin(swing - 0.29);
    near.rotation.x = 0.37 + 0.43 * Math.sin(swing) + 0.11 * lift;
    near.rotation.z = 0.07 + (0.22 + 0.09 * lift) * Math.sin(swing + 0.64);
    near.rotation.y = -0.14 - 0.19 * lift;
  });
  return body;
}

export function blueButterfly(set: Diorama, p: Placement) {
  const body = set.card('thorax', { ...p, w: p.w * 0.27, h: p.h * 0.715, thickness: 0.019, rim: 3 });
  const pair = ([-1, 1] as const).map((side) => {
    const hinge = socket(body, 0.032 * side, 0.424, -0.64);
    set.card(side === -1 ? 'leftWing' : 'rightWing', {
      parent: hinge,
      x: p.w * 0.232 * side,
      y: -p.h * 0.497,
      z: 0,
      w: p.w * 0.49,
      h: p.h,
      lean: 0,
      duplex: true,
      thickness: 0.013,
    });
    return hinge;
  });
  set.update(({ time, wave }) => {
    const dart = wave('butterfly', 1.42);
    const stroke = 0.5 - 0.5 * Math.cos(time * 10.6 + Math.sin(time * 1.24) + dart);
    const glide = 0.77 + 0.23 * Math.cos(time * 2.1);
    pair[0]!.rotation.y = 0.1 + stroke * (glide + 0.19 * dart);
    pair[1]!.rotation.y = -0.11 - stroke * (glide + 0.17 * dart);
    pair[0]!.rotation.z = -0.075 * stroke;
    pair[1]!.rotation.z = 0.075 * stroke;
  });
  return body;
}

/** Koko's paper wings meet behind his satchel. The downstroke is shorter
 * than the upstroke and the owl glides between groups of wing beats. */
export function owl(set: Diorama, id: string, p: Placement) {
  const body = set.card('owlBody', { ...p, w: p.w * 0.594 });
  const left = socket(body, -0.175, 0.465, -1.08);
  const right = socket(body, 0.358, 0.49, -1.11);
  set.card('owlLeft', {
    parent: left,
    x: -0.155 * p.w,
    y: -0.158 * p.h,
    z: 0,
    w: 0.489 * p.w,
    h: 0.58 * p.h,
    lean: 0,
    duplex: true,
    thickness: 0.016,
  });
  set.card('owlRight', {
    parent: right,
    x: 0.145 * p.w,
    y: -0.19 * p.h,
    z: 0,
    w: 0.347 * p.w,
    h: 0.593 * p.h,
    lean: 0,
    duplex: true,
    thickness: 0.016,
  });
  set.update(({ time, wave }) => {
    const hop = wave(id);
    const beat = time * 8.14;
    const force = 0.23 + 0.08 * Math.sin(time * 2.1) + hop * 0.19;
    const stroke = 0.12 + force * Math.sin(beat - 0.32 * Math.sin(beat));
    left.rotation.z = stroke;
    right.rotation.z = -stroke * 1.15;
    left.rotation.y = -0.18 - 0.13 * Math.cos(beat);
    right.rotation.y = 0.18 + 0.13 * Math.cos(beat);
  });
  return body;
}
