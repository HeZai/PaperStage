import { clamp01, smoothstep } from '../pageCurve.ts';
import { arc } from './motion.ts';
import { paint } from './art.ts';
import type { Diorama } from './diorama.ts';
import { socket } from './flight.ts';
import { actor } from './cast.ts';
import { grain } from './paint.ts';
import { cabinetFront, coldShelf, door, shutter, sparkle, wheelFace, wood } from './craft.ts';

export function bedroom(set: Diorama) {
  const flap = set.mech('flap'),
    bed = set.mech('v-fold');
  const window = set.hinge(1.3, -1.15, 0.05, 0.38);
  window.rotation.order = 'YXZ';
  window.rotation.y = -0.085;
  const glass = set.card('window', { parent: window, x: 0, z: 0, w: 2.35, h: 1.98, lean: 0 });
  const left = door(set, window, shutter(false), {
    x: -0.336,
    y: 0.29,
    z: 0.105,
    w: 0.67,
    h: 1.23,
    side: -1,
  });
  const right = door(set, window, shutter(true), { x: 0.336, y: 0.29, z: 0.105, w: 0.67, h: 1.23, side: 1 });
  const latch = set.bind(window, flap.id, 'Open the shutters', [0, 0.88, 0.13]);
  const sun = set.card('sun', { parent: window, x: -0.04, y: 0.4, z: 0.056, w: 0.74, h: 0.74, lean: 0 });
  const shine = set.glow(sun, 0, 0.46, 1, 2.48);
  const dust = Array.from({ length: 5 }, (_, i) =>
    set.card(sparkle('#ffcc49'), {
      x: 1.27 - 0.29 * i,
      z: -0.56 + i * 0.23,
      y: 1.23 - i * 0.126,
      w: 0.08,
      h: 0.11,
      rim: 0,
      shadow: false,
    }),
  );
  const sunTap = set.spread!.hotspots[1]!;
  set.bind(sun, sunTap.id, sunTap.label).revealedBy = flap.id;
  const visitor = actor(set, 'buzzy', { x: 2.13, z: 0.14, y: 0.76, w: 0.55, h: 0.48 });
  const clock = set.card('clock', { x: -2.28, z: 0.28, w: 1.13, h: 1.2, yaw: 0.19, contact: 1.1 });
  // A ticking second hand riveted to the painted dial. Keep the axle
  // aligned with the printed hands while the alarm itself rocks.
  const axle = socket(clock, -0.206, 0.696, 0.4);
  const needle = set.card(
    paint(56, 220, (c) => {
      c.fillStyle = '#c24520';
      c.fill(new Path2D('M27 2 Q34 1 34 27 L39 180 H17 L22 28 Q22 2 27 2'));
      c.fillStyle = '#8f431d';
      c.beginPath();
      c.arc(28, 189, 26, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffcc61';
      c.beginPath();
      c.arc(28, 187, 19, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff7b9';
      c.beginPath();
      c.arc(34, 181, 7, 0, Math.PI * 2);
      c.fill();
    }),
    {
      parent: axle,
      x: 0,
      y: -0.02,
      z: 0,
      w: 0.043,
      h: 0.153,
      thickness: 0.007,
      rim: 0,
      shadow: false,
      lean: 0,
    },
  );
  needle.name = 'second-hand';
  set.bind(clock, 'clock', 'Alarm clock', [0, 0.74, 0], flap.id);
  const pot = set.card('vase', { x: 2.26, z: 0.93, w: 0.99, h: 0.98, contact: 0.8, yaw: -0.09 });
  set.bind(pot, 'flowers', 'Flowers');
  const base = set.card('bed', { x: -0.86, z: 0.64, w: 2.67, h: 1.46, contact: 2.76 });
  set.bind(base, bed.id, 'Bed', [0.17, 0.33, 0]);
  const pip = actor(
    set,
    'pip',
    { x: -0.83, z: 0.32, y: 0.69, w: 1.4, h: 1.66, contact: 0 },
    'sleepy',
    bed.id,
  );
  const awake = set.card('seated', { x: -0.83, z: 0.32, y: 0.69, w: 1.49, h: 1.67 });
  awake.userData.handle = pip.userData.handle;
  const handle = set.handles.get(pip.userData.handle)!;
  set.update(({ time, value, wave, since }) => {
    const w = clamp01(value(flap.id));
    const rise = smoothstep(0.21, 1, w);
    const lift = value(bed.id);
    left.hinge.rotation.y = -w * 2.38;
    right.hinge.rotation.y = w * 2.38;
    sun.position.y = 0.37 + rise * 0.55 + wave(sunTap.id) * 0.16;
    sun.rotation.z = 0.08 * Math.sin(time * 1.7) + wave(sunTap.id) * 0.25;
    sun.visible = w > 0.23;
    const flash = wave(sunTap.id, 1.16);
    shine.material.opacity = clamp01((0.33 + 0.56 * flash) * rise);
    dust.forEach((fleck, i) => {
      const size = rise * (0.8 + 0.7 * Math.sin(time * 2.7 - i * 1.63) + flash) * 0.066;
      fleck.position.y = 0.07 * Math.sin(time * 1.86 + i) + flash * 0.26;
      fleck.position.x = 0.12 * Math.cos(time * 1.68 + i) - flash * 0.11;
      fleck.rotation.z = 0.34 * Math.cos(time + i);
      fleck.visible = size > 0.015;
      fleck.scale.set(size, size * 1.27, 0.009);
    });
    latch.anchor.position.x = w * 0.97;
    latch.anchor.position.z = 0.13 + Math.sin(w * 2.38) * 0.37;
    glass.material.color.setRGB(0.84 + w * 0.16, 0.87 + w * 0.13, 0.86 + w * 0.14);
    visitor.position.x -= rise * 1.53;
    visitor.position.y += rise * 0.67 + 0.32 * arc(w);
    visitor.rotation.z -= arc(w) * 0.4;
    const ring = since('clock');
    const seconds = Math.floor(time) + smoothstep(0.855, 0.985, time % 1);
    axle.rotation.z = -2.7 - (seconds * Math.PI) / 30 - 0.17 * wave('clock') * Math.sin(ring * 18);
    clock.rotation.z = Math.sin(ring * 43) * Math.max(0, 1 - ring) * 0.095;
    pot.rotation.z = 0.045 * Math.sin(time * 1.3) + wave('flowers') * 0.14;
    base.rotation.x = -0.14 - lift * 0.44;
    base.position.y = lift * 0.06;
    // A reversible double-sided character insert turns over as the shutters open.
    const flip = smoothstep(0.26, 0.98, w);
    pip.visible = flip < 0.5;
    awake.visible = !pip.visible;
    pip.rotation.y += Math.PI * flip;
    pip.position.y += lift * 0.29;
    awake.rotation.copy(pip.rotation);
    awake.rotation.y -= Math.PI;
    awake.position.y = pip.position.y + arc(flip) * 0.16;
    const parent = pip.visible ? pip : awake;
    if (handle.anchor.parent !== parent) parent.add(handle.anchor);
  });
}

export function kitchen(set: Diorama) {
  const fridge = set.mech('flap'),
    cabinet = set.mech('parallel-box');
  set.card('dishes', { x: -0.72, z: -1.51, w: 2.65, h: 1.36, y: 0.99 });
  const unit = set.hinge(-0.72, -0.45);
  const front = set.card(cabinetFront(), { parent: unit, x: 0, z: 0, w: 3.13, h: 1, lean: 0, rim: 1 });
  const counter = set.card(
    paint(620, 180, (c) => wood(c, '#e9ae67', 620, 180)),
    { parent: unit, x: 0, y: 0.982, z: 0, w: 3.12, h: 0.81, lean: -Math.PI / 2, rim: 1 },
  );
  set.bind(unit, cabinet.id, 'Kitchen cupboards', [0.15, 0.54, 0.02]);
  set.card('vase', { x: -2.43, z: -0.75, w: 1.12, h: 1.09, contact: 0.91 });
  const bread = set.card('bread', { x: 0.11, z: -0.56, y: 1.13, w: 0.77, h: 0.59 });
  const toast = set.spread!.hotspots[1]!;
  set.bind(bread, toast.id, toast.label);
  const box = set.hinge(1.74, -0.54, 0.06);
  box.rotation.order = 'YXZ';
  box.rotation.y = -0.09;
  set.card(coldShelf(), { parent: box, x: 0, z: -0.048, w: 1.15, h: 2.22, lean: 0 });
  const leaf = door(set, box, 'fridge', { w: 1.19, h: 2.26, side: 1, z: 0.123 });
  set.card(coldShelf(), {
    parent: leaf.hinge,
    x: -0.595,
    y: 0.1,
    z: -0.032,
    w: 1.06,
    h: 2.05,
    lean: 0,
    yaw: Math.PI,
  });
  const apple = set.card('apple', { parent: box, x: -0.09, z: 0.013, y: 1.09, w: 0.47, h: 0.51, lean: 0 });
  set.bind(box, fridge.id, 'Fridge door', [-0.28, 1.24, 0.16]);
  const pip = actor(set, 'pip', { x: -1.41, z: 0.68, w: 1.31, h: 1.79 });
  const momo = actor(set, 'momo', { x: 1.02, z: 0.86, w: 0.94, h: 1.09 });
  const basket = set.card('basket', { x: -0.12, z: 1.11, w: 1.22, h: 1.23, contact: 1.44 });
  set.bind(basket, 'basket', 'Picnic basket', [0, 0.33, 0], toast.id);
  set.update(({ value, wave }) => {
    const p = clamp01(value(fridge.id));
    const fall = smoothstep(0.29, 1, p);
    leaf.hinge.rotation.y = p * 2.19;
    apple.position.set(-0.09 - 1.59 * fall, 1.09 + arc(fall) * 0.71 - 0.54 * fall, 0.03 + fall * 1.85);
    apple.rotation.z = fall * 2 * Math.PI - 0.23 * fall;
    const tuck = value(cabinet.id);
    counter.rotation.x = -Math.PI / 2 - 0.34 * tuck;
    front.rotation.x = -0.16 * tuck;
    front.position.z = 0.16 * tuck;
    bread.position.x = -0.19 * tuck;
    bread.position.y = wave(toast.id) * 0.5 + 0.07 * tuck;
    bread.rotation.z = wave(toast.id) * 0.31;
    basket.rotation.z = wave('basket') * 0.09 + Math.sin(3 * Math.PI * fall) * 0.036;
    pip.rotation.z -= fall * 0.051;
    momo.rotation.z += arc(p) * 0.15;
  });
}

export function pantry(set: Diorama) {
  const shelf = set.mech('v-fold'),
    dial = set.mech('wheel');
  const hs = set.spread!.hotspots[0]!;
  const cupboard = set.card('pantry', { x: -1.08, z: -1.19, w: 3.32, h: 1.84, contact: 3.21 });
  set.bind(cupboard, shelf.id, 'Shelf', [-0.27, 0.77, 0]);
  set.card('vase', { x: -2.44, z: 0.82, w: 0.92, h: 0.95, contact: 0.67 });
  const ledge = set.card(
    paint(460, 184, (c) => {
      c.beginPath();
      c.roundRect(2, 4, 456, 54, 11);
      for (const x of [30, 354]) c.roundRect(x, 46, 74, 136, 17);
      c.clip();
      wood(c, '#bd7139', 460, 184);
      c.fillStyle = '#f9c584';
      c.fillRect(4, 7, 450, 11);
      c.fillStyle = '#703b15';
      c.fillRect(4, 49, 450, 19);
    }),
    { x: -0.91, z: 0.52, w: 1.54, h: 0.54, rim: 2 },
  );
  ledge.userData.handle = shelf.id;
  const jar = set.card('empty', { x: -0.96, z: 0.49, w: 1.11, h: 1.19, y: 0.64, tilt: 0.03 });
  set.bind(jar, hs.id, hs.label, [0, 0.43, 0], shelf.id);
  const frame = set.hinge(1.47, -1.07, 0.09, 1.17);
  const dialWheel = set.card(wheelFace(), { x: 0, y: -0.85, z: 0, w: 1.7, h: 1.7, lean: 0, parent: frame });
  const pointer = set.card(
    paint(150, 175, (c) => {
      const brass = c.createLinearGradient(0, 0, 150, 0);
      brass.addColorStop(0, '#dd8423');
      brass.addColorStop(0.54, '#ffdd6d');
      brass.addColorStop(1, '#eca132');
      c.fillStyle = brass;
      c.lineWidth = 10;
      c.strokeStyle = '#804515';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(75, 165);
      c.lineTo(15, 83);
      c.arc(75, 69, 61, Math.PI - 0.2, 0.2);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = '#fff4b8';
      c.beginPath();
      c.arc(76, 63, 31, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#9b5929';
      c.beginPath();
      c.arc(76, 63, 25, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffdb80';
      c.beginPath();
      c.arc(83, 54, 9, 0, Math.PI * 2);
      c.fill();
      grain(c);
    }),
    { parent: frame, x: 0, y: 0.673, z: 0.072, w: 0.217, h: 0.265, lean: 0 },
  );
  set.bind(frame, dial.id, 'Expression wheel', [0, 0, 0.03]);
  const pip = actor(set, 'pip', { x: 0.25, z: 1.04, w: 1.2, h: 1.83 }, 'gasp');
  const cat = actor(set, 'momo', { x: 1.77, z: 1.06, w: 0.97, h: 1.06 }, 'giggle');
  const loaf = set.card('bread', { x: -1.69, z: 1.42, w: 0.72, h: 0.54, contact: 0.92 });
  set.bind(loaf, 'bread', 'Loaf of bread');
  set.update(({ value, wave, time }) => {
    const turn = value(dial.id) * Math.PI * 2;
    const tip = value(shelf.id);
    const wobble = wave(hs.id);
    dialWheel.rotation.z = -turn;
    // The dial pivots at its centre. The riveted pawl bends on each click.
    dialWheel.position.set(-0.85 * Math.sin(turn), -0.85 * Math.cos(turn), 0);
    const press = 0.24 * Math.sin(turn * 6);
    pointer.rotation.z = press;
    pointer.position.x = 0.17 * Math.sin(press);
    cupboard.rotation.x = -0.09 - tip * 0.21;
    ledge.rotation.z = tip * 0.089;
    ledge.position.y = 0.043 * tip;
    jar.rotation.z = 0.03 + 0.39 * tip + 0.38 * wobble;
    jar.position.y = 0.25 * wobble + 0.15 * tip;
    pip.rotation.z += Math.sin(turn) * 0.18 + 0.14 * tip;
    cat.rotation.z -= wobble * 0.11 * Math.sin(time * 30);
    loaf.position.y = wave('bread') * 0.38;
  });
}
