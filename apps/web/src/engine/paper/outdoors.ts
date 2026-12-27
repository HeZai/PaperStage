import { blueButterfly } from './flight.ts';
import { clamp01, smoothstep } from '../pageCurve.ts';
import { actor, bloom } from './cast.ts';
import { door, pickets, pivot, pull, sparkle, stem, wood } from './craft.ts';
import { arc } from './motion.ts';
import { type Diorama } from './diorama.ts';
import { paint } from './art.ts';
import { grain, randomSource } from './paint.ts';
import { pageY } from './volume.ts';

/** A two-sided paper jumper turns on its last bound. Share its moving
 * foot and interaction anchor so a drag can also reverse midway through. */
export function landing(set: Diorama, moving: ReturnType<typeof actor>, name: 'pip' | 'momo' | 'lumi') {
  const parent = moving.parent!;
  const sizes = { pip: [-1.15, 1.55], momo: [-0.89, 1], lumi: [1.28, 1.44] } as const;
  const [w, h] = sizes[name];
  const rest = set.card(name, {
    x: parent.position.x,
    z: parent.position.z,
    w,
    h,
    contact: Math.abs(w) * 1.1,
  });
  rest.userData.handle = moving.userData.handle;
  const handle = set.handles.get(moving.userData.handle)!;
  return (progress: number) => {
    const turn = smoothstep(0.54, 0.977, progress);
    moving.visible = turn < 0.5;
    rest.visible = !moving.visible;
    moving.rotation.y += Math.PI * turn;
    rest.rotation.copy(moving.rotation);
    rest.rotation.y -= Math.PI;
    rest.position.copy(moving.position);
    // A small lean absorbs the weight at touchdown. The paper never stretches.
    rest.rotation.x -= 0.14 * arc(smoothstep(0.84, 1, progress));
    const active = moving.visible ? moving : rest;
    if (handle.anchor.parent !== active) active.add(handle.anchor);
  };
}

export function garden(set: Diorama) {
  const tab = set.mech('pull-tab'),
    gate = set.mech('parallel-box');
  set.card('cottage', { x: -1.83, z: -1.25, w: 2.22, h: 1.86 });
  set.card('appleTree', { x: 2.22, z: -0.95, w: 1.42, h: 2.28, contact: 1.38 });
  set.card('fenceLeft', { x: -1.68, z: -0.62, w: 2.53, h: 0.74 });
  set.card('fenceRight', { x: 2.15, z: -0.62, w: 1.63, h: 0.74 });
  const arch = set.card('arch', { x: 0.44, z: -0.44, w: 3.23, h: 2.61, contact: 2.42 });
  set.bind(arch, gate.id, 'Garden gate', [-0.015, 0.91, 0]);
  const posts = set.hinge(0.44, -0.29);
  const left = door(set, posts, pickets(), { x: -0.42, z: 0.01, w: 0.83, h: 0.91, side: -1 });
  const right = door(set, posts, pickets(), { x: 0.42, z: 0.01, w: 0.83, h: 0.91, side: 1 });
  right.panel.scale.x *= -1;
  posts.userData.handle = gate.id;
  bloom(set, 'poppies', -2.21, 0.12, 1.38);
  bloom(set, 'buttercups', 2.31, 0.12, 1.26);
  const pip = actor(set, 'pip', { x: -1.35, z: 0.18, w: 1.54, h: 1.31 }, 'leap');
  const cat = actor(set, 'momo', { x: -0.24, z: 1.28, w: 1.24, h: 0.81 }, 'kittenLeap');
  const bee = actor(set, 'buzzy', { x: 0.57, z: -0.06, y: 1.35, w: 0.62, h: 0.53 });
  const settlePip = landing(set, pip, 'pip');
  const settleMomo = landing(set, cat, 'momo');
  pull(set, tab.id, 1.38, 1.54, false, 'Garden path');
  bloom(set, 'daisies', -2.37, 1.21, 1.02);
  bloom(set, 'mushrooms', -1.72, 1.48, 0.55);
  set.update(({ value }) => {
    const p = clamp01(value(tab.id));
    const swing = Math.max(value(gate.id), smoothstep(0, 0.48, p));
    left.hinge.rotation.y = -swing * 2.36;
    right.hinge.rotation.y = swing * 2.36;
    arch.rotation.x = -0.12 - 0.13 * swing;
    const step = smoothstep(0.05, 0.87, p),
      hop = smoothstep(0.29, 0.99, p);
    pip.position.x = step * 3.02;
    pip.position.y += arc(step) * 0.66;
    // The gate opens towards the reader. Land a stride in front of its free edge.
    pip.position.z = 0.56 * step + 0.22 * arc(step);
    pip.rotation.z += 0.17 * Math.sin(step * Math.PI * 2);
    cat.position.x = hop * 0.69;
    cat.position.y += 0.44 * arc(hop);
    cat.position.z = -0.16 * hop;
    cat.rotation.z += 0.16 * Math.sin(hop * Math.PI * 2);
    settlePip(step);
    settleMomo(hop);
    bee.position.x += 1.53 * p;
    bee.position.y += 0.36 * p + 0.38 * arc(p);
    bee.rotation.z += 0.33 * arc(p);
  });
}

export function makeBridge(set: Diorama, id: string, label: string) {
  const base = set.hinge(-1.14, -0.18, 0.083, 0.51);
  const count = 8,
    length = 0.341;
  const boards = Array.from({ length: count }, (_, i) => {
    const hinge = pivot(base, 0, 0, 0);
    const deck = paint(133, 294, (c) => {
      wood(c, i % 2 === 0 ? '#f5c56d' : '#d68e3a', 133, 294, i + 181);
      c.strokeStyle = '#a45e24';
      c.lineWidth = 9;
      c.strokeRect(3, 3, 127, 288);
      for (const y of [32, 263]) {
        c.beginPath();
        c.fillStyle = '#774826';
        c.arc(66, y, 12, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.fillStyle = '#ffecba';
        c.arc(67, y - 3, 7, 0, Math.PI * 2);
        c.fill();
      }
    });
    set.card(deck, {
      parent: hinge,
      x: length / 2,
      z: 0,
      w: length,
      h: 0.69,
      lean: -Math.PI / 2,
      rim: 0,
      duplex: true,
      thickness: 0.071,
    });
    set.card(
      paint(112, 39, (c) => wood(c, i % 2 ? '#a35624' : '#c87837', 112, 39, i + 12)),
      { parent: hinge, x: length / 2, y: -0.103, z: 0.024, w: length, h: 0.104, lean: 0, rim: 0 },
    );
    return hinge;
  });
  const handle = set.bind(base, id, label, [0.78, 0.14, -0.26]);
  const posts = [-1.14, 1.14].map((x) => {
    const post = set.card(
      paint(98, 270, (c) => {
        c.beginPath();
        c.roundRect(3, 3, 92, 264, 19);
        c.clip();
        wood(c, '#bc7137', 98, 270);
        c.fillStyle = '#efbf70';
        c.fillRect(13, 4, 16, 253);
        for (let i = 0; i < 3; i++) {
          c.fillStyle = '#8f5c23';
          c.fillRect(0, 40 + i * 23, 98, 23);
          c.fillStyle = '#f8de93';
          c.fillRect(0, 40 + i * 23, 98, 16);
        }
      }),
      { x, z: -0.112, w: 0.22, h: 0.77, contact: 0.38 },
    );
    post.userData.handle = id;
    return post;
  });
  // Each plank starts exactly at the previous plank's moving end. Folding
  // modifies the span, never the length of the individual pieces.
  set.update(({ value }) => {
    const p = value(id);
    let x = 0,
      y = 0;
    boards.forEach((hinge, i) => {
      const angle = (1 - p) * (i % 2 === 0 ? 1 : -1) * 0.72 + 0.39 * (1 - (2 * i) / (count - 1));
      hinge.position.set(x, y, 0);
      hinge.rotation.z = angle;
      x += length * Math.cos(angle);
      y += length * Math.sin(angle);
      if (i === 1) handle.anchor.position.set(x, y, -0.26);
    });
    posts[1]!.position.x = x - 2.28;
  });
}

export function stream(set: Diorama) {
  const bridge = set.mech('accordion-bridge'),
    banks = set.mech('parallel-box');
  const spot = set.spread!.hotspots[0]!;
  set.card('appleTree', { x: -2.15, z: -1.16, w: 1.5, h: 2.36 });
  set.card('oak', { x: 2.19, z: -1.17, w: 1.89, h: 1.95 });
  const left = bloom(set, 'poppies', -1.98, -0.43, 1.84);
  const right = bloom(set, 'daisies', 2.04, -0.44, 1.79);
  set.bind(right, banks.id, 'Stream', [0.33, 0.59, 0]);
  left.userData.handle = banks.id;
  makeBridge(set, bridge.id, 'Bridge');
  const stone = set.card('stone', { x: 0.04, z: 1.46, w: 1.53, h: 0.76, lean: -0.45, contact: 1.86 });
  set.bind(stone, spot.id, spot.label, [0, 0.48, 0], bridge.id);
  const pip = actor(set, 'pip', { x: -1.61, z: 0.53, w: 1.49, h: 1.38 }, 'leap');
  const momo = actor(set, 'momo', { x: -1.42, z: 1.52, w: 1.18, h: 0.78 }, 'kittenLeap');
  const settlePip = landing(set, pip, 'pip');
  const settleMomo = landing(set, momo, 'momo');
  const lily = set.card('lily', { x: 1.18, z: 1.44, w: 1.03, h: 0.58, lean: -0.39, contact: 0.9 });
  set.bind(lily, 'lily', 'Water lily');
  const butterfly = blueButterfly(set, { x: 0.88, z: -0.42, y: 1.45, w: 0.66, h: 0.52 });
  set.bind(butterfly, 'butterfly', 'Blue butterfly');
  bloom(set, 'buttercups', 2.31, 0.87, 1.06, true);
  bloom(set, 'mushrooms', -2.51, 1.49, 0.67);
  const splash = Array.from({ length: 8 }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const leaf = set.card(sparkle(i % 3 ? '#6ee5ef' : '#fbffff'), {
      x: side * 0.36,
      z: 1.38,
      w: 0.129,
      h: 0.19,
      y: 0.32,
      shadow: false,
      rim: 1,
    });
    leaf.name = 'water-drop';
    return { side, leaf };
  });
  let landed = false;
  set.update(({ value, wave, since, time, open, instant }) => {
    const t = clamp01(value(bridge.id)),
      rise = value(banks.id);
    left.rotation.x = -0.17 - rise * 0.4;
    right.rotation.x = -0.21 - rise * 0.36;
    left.position.x = -rise * 0.33;
    right.position.x = rise * 0.29;

    const jump = smoothstep(0.04, 0.91, t);
    pip.position.x = 3.29 * jump;
    pip.position.y += arc(jump) * 0.86;
    pip.rotation.z += 0.22 * Math.sin(jump * Math.PI * 2);
    const hop = smoothstep(0.32, 0.997, t);
    momo.position.x = 1.53 * hop;
    momo.position.y += 0.81 * arc(hop) + 0.4 * hop;
    momo.rotation.z += 0.21 * Math.sin(hop * Math.PI * 2);
    settlePip(jump);
    settleMomo(hop);
    // A small spring under the stone compresses as the kitten touches down.
    // Use the real crossing point for taps, slow pulls and narrated turns.
    if (hop > 0.86 && !landed) {
      landed = true;
      if (open === 1 && !instant) {
        set.kick('touchdown');
        set.onEffect?.('splash');
      }
    } else if (hop < 0.52) landed = false;
    const bounce = wave('touchdown', 0.59);
    stone.rotation.z = -0.05 * bounce;
    stone.position.y = -0.056 * bounce;
    lily.position.y = 0.023 * Math.cos(time * 1.8) + wave('lily') * 0.16 + 0.061 * wave('touchdown', 1.08);
    lily.rotation.z = 0.079 * Math.sin(time * 1.51) + wave('lily') * 0.22;
    butterfly.position.x = 0.19 * Math.sin(time * 1.9) - 1.37 * wave('butterfly', 1.42);
    butterfly.position.y = 0.13 * Math.cos(time * 1.86) + 0.35 * wave('butterfly', 1.42);
    butterfly.rotation.y = 0.17 * Math.sin(time * 3.7);
    butterfly.rotation.z = -0.15 * Math.cos(time * 2.1);
    splash.forEach(({ leaf, side }, i) => {
      const u = clamp01((since('touchdown') - i * 0.028) / 0.64);
      leaf.visible = u > 0 && u < 1;
      leaf.position.x = side * (0.25 + i * 0.049) * u;
      leaf.position.y = (0.39 + i * 0.081) * arc(u);
      leaf.scale.set(0.129 * arc(u), 0.18 * arc(u), 0.015);
      leaf.rotation.z = side * (u - 0.5);
    });
  });
}

/** A small seed head is fixed to the stem behind the movable petals. */
function pollen() {
  return paint(290, 270, (c) => {
    c.save();
    c.translate(145, 138);
    for (let i = 0; i < 9; i++) {
      c.rotate((2 * Math.PI) / 9);
      c.fillStyle = i % 2 ? '#8eac46' : '#67943d';
      c.beginPath();
      c.moveTo(6, -56);
      c.quadraticCurveTo(-45, -80, 4, -129);
      c.quadraticCurveTo(38, -92, 6, -56);
      c.fill();
      c.strokeStyle = '#c2d267';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(2, -70);
      c.lineTo(3, -113);
      c.stroke();
    }
    const honey = c.createRadialGradient(27, -38, 4, 0, 0, 91);
    honey.addColorStop(0, '#ffec90');
    honey.addColorStop(0.61, '#ffc03a');
    honey.addColorStop(1, '#d77922');
    c.fillStyle = honey;
    c.beginPath();
    c.arc(0, 0, 91, 0, Math.PI * 2);
    c.fill();
    const rand = randomSource(24);
    for (let i = 0; i < 136; i++) {
      const a = 2.4 * i,
        r = Math.sqrt(i) * 7.24,
        x = r * Math.cos(a),
        y = r * Math.sin(a);
      c.fillStyle = '#aa4e1aa0';
      c.beginPath();
      c.arc(x, y, 4, 0, 2 * Math.PI);
      c.fill();
      c.fillStyle = rand() > 0.6 ? '#ffe97e' : '#ffce60';
      c.beginPath();
      c.arc(x + 1, y - 2, 3, 0, 2 * Math.PI);
      c.fill();
    }
    c.restore();
    grain(c, 0.09);
  });
}

export function meadow(set: Diorama) {
  const lawn = set.mech('v-fold');
  const wind = bloom(set, 'poppies', -0.24, -0.59, 2.34);
  const foreground = bloom(set, 'buttercups', -0.16, 1.52, 0.9);
  set.bind(foreground, lawn.id, 'Meadow');
  wind.userData.handle = lawn.id;
  const pip = actor(set, 'pip', { x: -0.6, z: 0.48, w: 1.27, h: 1.79 });
  const cat = actor(set, 'momo', { x: 0.77, z: 0.89, w: 1.08, h: 1.23 });
  const bee = actor(set, 'buzzy', { x: 1.84, z: 0.04, y: 1.35, w: 0.63, h: 0.55 });
  const beetle = set.card('ladybug', { x: -1.91, z: 0.04, w: 0.57, h: 0.45, y: 1.51 });
  set.bind(beetle, 'ladybug', 'Ladybug');
  for (const side of [-1, 1] as const) {
    const x = side * 1.84;
    const yellow = side === 1;
    const mech = set.mech('flap', yellow ? 0 : 1);
    const hiddenFriend = yellow ? bee.userData.handle : 'ladybug';
    set.handles.get(hiddenFriend)!.revealedBy = mech.id;
    const base = set.hinge(x, 0.18, 0.12, pageY(x));
    set.card(stem(), { parent: base, x: 0, z: -0.39, w: 1.1, h: 1.69, lean: 0 });
    set.card(pollen(), { parent: base, x: 0, y: 1.28, z: -0.24, w: 0.88, h: 0.81 });
    const hinge = pivot(base, 0, 0.94, 0.12);
    const petal = set.card(yellow ? 'yellow' : 'pink', {
      x: 0,
      z: 0,
      w: 1.49,
      h: 1.5,
      duplex: true,
      parent: hinge,
      lean: 0,
    });
    set.bind(petal, mech.id, yellow ? 'Yellow flower' : 'Pink flower');
    base.userData.handle = mech.id;
    const bud = bloom(set, yellow ? 'daisies' : 'buttercups', x, 0.78, 1.49, yellow);
    const sprig = bloom(set, yellow ? 'poppies' : 'mushrooms', side * 2.47, 1.34, 0.8, !yellow);
    set.update(({ value, wave, time }) => {
      const t = clamp01(value(mech.id));
      const u = value(lawn.id);
      bud.rotation.x = -0.16 - u * 0.55;
      sprig.rotation.z += side * u * 0.23;
      wind.rotation.z = u * 0.1;
      wind.position.y = 0.22 * u;
      hinge.rotation.y = -side * t * 0.62;
      hinge.rotation.z = -side * t * 1.4;
      base.rotation.z = side * (0.041 * Math.sin(time * 1.6 + side) + 0.064 * u);
      if (yellow) {
        bee.visible = t > 0.21;
        bee.position.x += -0.97 * t;
        bee.position.y += 0.58 * t + 0.33 * arc(t);
        bee.position.z += t * 0.65;
        bee.rotation.z += 0.43 * arc(t);
        cat.rotation.z -= 0.11 * t;
      } else {
        beetle.visible = t > 0.2;
        beetle.position.x = t * 0.16;
        beetle.position.y = t * 0.037 + 0.23 * arc(t) + wave('ladybug') * 0.38;
        beetle.position.z = t * 0.52;
        beetle.rotation.z = 0.1 * Math.sin(time * 2.4) + 0.32 * wave('ladybug');
        pip.rotation.z += 0.075 * t;
      }
    });
  }
}
