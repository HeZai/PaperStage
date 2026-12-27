import { clamp01, smoothstep } from '../pageCurve.ts';
import { paint } from './art.ts';
import { actor, bloom } from './cast.ts';
import { heart, pivot, pull, sparkle, wood } from './craft.ts';
import type { Diorama } from './diorama.ts';
import { arc } from './motion.ts';
import { gingham, grain, randomSource } from './paint.ts';

export function climb(set: Diorama) {
  const tree = set.mech('v-fold'),
    tab = set.mech('pull-tab');
  const oak = set.card('oak', { x: 1.31, z: -0.38, w: 3.48, h: 2.73, contact: 1.65 });
  const hive = set.card('hive', { x: 0.58, z: -0.16, y: 1.59, w: 0.69, h: 0.74, tilt: 0.02 });
  set.bind(hive, tree.id, 'Honey tree');
  oak.userData.handle = tree.id;
  set.card('appleTree', { x: -2.21, z: -0.86, w: 1.32, h: 1.94 });
  const bee = actor(set, 'buzzy', { x: -0.59, z: 0.08, y: 1.76, w: 0.56, h: 0.48 });
  const pip = actor(set, 'pip', { x: -1.02, z: 0.63, w: 1.52, h: 1.46 }, 'reach', tab.id);
  const momo = actor(set, 'momo', { x: 0.66, z: 0.78, w: 0.99, h: 1.06 }, 'momo', tab.id);
  bloom(set, 'poppies', -2.33, 0.45, 1.2);
  bloom(set, 'mushrooms', -1.97, 1.12, 0.86);
  bloom(set, 'daisies', 1.73, 0.57, 1.35, true);
  bloom(set, 'buttercups', 1.56, 1.27, 0.83);
  pull(set, tab.id, 2.43, 1.03, true, 'Climb');
  const jar = set.card('empty', { x: -1.26, z: 1.53, w: 0.53, h: 0.55, contact: 0.81 });
  set.bind(jar, 'jar', 'Empty honey jar', [0, 0.56, 0], tree.id);
  const drop = set.card(
    paint(130, 180, (c) => {
      c.fillStyle = '#efa118';
      c.fill(new Path2D('M65 6 Q96 63 112 95 A55 55 0 1 1 18 95 Z'));
      c.fillStyle = '#ffffbe';
      c.beginPath();
      c.ellipse(83, 103, 9, 22, -0.46, 0, Math.PI * 2);
      c.fill();
      grain(c);
    }),
    { x: 0.49, z: 0.95, y: 1.72, w: 0.13, h: 0.17 },
  );
  const stars = Array.from({ length: 4 }, (_, i) =>
    set.card(sparkle(), { x: 0.27 + i * 0.14, z: 0.82, y: 1.9, w: 0.12, h: 0.12, shadow: false }),
  );
  set.update(({ value, time, wave }) => {
    const t = value(tab.id);
    const u = smoothstep(0.06, 0.86, t);
    const v = smoothstep(0.22, 0.98, t);
    const tilt = value(tree.id);
    const angle = Math.sin(time * 2.1) * 0.039 - 0.14 * tilt + 0.39 * wave(tree.id) + 0.15 * arc(t);
    oak.rotation.z = -0.029 * tilt;
    oak.rotation.x = -0.09 - tilt * 0.123;
    hive.rotation.z = angle;
    hive.position.set(
      0.71 * Math.sin(angle) + 0.089 * tilt,
      0.71 * (1 - Math.cos(angle)) - 0.12 * tilt,
      -0.23 * tilt,
    );

    momo.position.x = -0.91 * u;
    momo.position.y += 0.14 * arc(u);
    momo.position.z = -0.36 * u;
    momo.rotation.z -= 0.14 * Math.sin(u * Math.PI);
    pip.position.x = 0.67 * v;
    pip.position.y += 1.045 * v + 0.3 * arc(v);
    pip.position.z = 0.05 * v;
    pip.rotation.z += 0.12 * arc(v) + 0.018 * Math.sin(time * 2.4) * v;
    bee.position.x -= 0.91 * u;
    bee.position.y += 0.32 * arc(u);
    jar.rotation.z = 0.16 * wave('jar');
    jar.position.y = wave('jar') * 0.13;
    const drip = smoothstep(0.24, 1, tilt);
    drop.visible = drip > 0 && drip < 1;
    drop.position.set(-1.72 * drip, -1.16 * drip * drip, 0.62 * drip);
    const glow = smoothstep(0.43, 0.997, t);
    stars.forEach((star, i) => {
      star.visible = glow > 0.01;
      const size = 0.16 * glow * (0.76 + 0.24 * Math.sin(time * 3.8 + i));
      const phi = (i - 1.5) * 1.34;
      star.position.set(Math.sin(phi) * glow * 0.33, Math.cos(phi) * glow * 0.41, 0.13 * glow);
      star.rotation.z = Math.sin(time * 1.9 + i) * 0.29;
      star.scale.set(size, size, 0.011);
    });
  });
}

function bunting(set: Diorama) {
  const bunting = set.mech('v-fold');
  const poles = [-1, 1].map((i) =>
    set.card(
      paint(40, 720, (c) => {
        wood(c, '#b67431', 40, 720);
        c.fillStyle = '#f2c786';
        c.fillRect(6, 0, 9, 720);
      }),
      { x: i * 2.39, z: -0.76, w: 0.078, h: 2.43, rim: 1 },
    ),
  );
  set.card('appleTree', { x: -2.37, z: -0.91, w: 1.23, h: 2.02 });
  set.card('oak', { x: 2.26, z: -0.93, w: 1.64, h: 1.82 });
  const rope = set.hinge(0, -0.55, 0.08, 2.08);
  // A garland sags between two poles. Each flag has its own pivot on the string.
  set.card(
    paint(1280, 90, (c) => {
      c.lineWidth = 8;
      c.strokeStyle = '#86432a';
      c.beginPath();
      c.moveTo(4, 8);
      c.quadraticCurveTo(640, 158, 1276, 8);
      c.stroke();
    }),
    { parent: rope, x: 0, z: 0, w: 4.86, h: 0.34, lean: 0, rim: 1 },
  );
  set.bind(rope, bunting.id, 'Flags', [-0.97, -0.06, 0.06]);
  const colors = ['#cb573a', '#ffc348', '#68ac99', '#df7c68', '#749348', '#ffb336'];
  const flags = Array.from({ length: 11 }, (_, i) => {
    const u = (i - 5) / 5.53;
    const anchor = pivot(rope, 2.39 * u, 0.309 * u * u + 0.024, 0.034);
    const print = paint(157, 187, (c) => {
      c.beginPath();
      c.moveTo(5, 5);
      c.lineTo(152, 6);
      c.lineTo(77, 182);
      c.closePath();
      c.fillStyle = colors[i % colors.length]!;
      c.fill();
      c.clip();
      c.strokeStyle = '#fdf2bb';
      c.lineWidth = 4;
      c.setLineDash([8, 6]);
      c.beginPath();
      c.moveTo(18, 18);
      c.lineTo(139, 18);
      c.lineTo(77, 158);
      c.closePath();
      c.stroke();
      if (i % 3 === 0) heart(c, 78, 64, 3.3, '#fff0ac');
      else {
        c.fillStyle = '#fff1c793';
        for (let k = 0; k < 7; k++) {
          c.beginPath();
          c.arc([52, 108, 80, 56, 104, 95, 66][k]!, 38 + k * 13, 8, 0, Math.PI * 2);
          c.fill();
        }
      }
      grain(c);
    });
    set.card(print, { x: 0, y: -0.46, z: 0, w: 0.389, h: 0.47, parent: anchor, lean: 0, duplex: true });
    anchor.rotation.z = u * 0.24;
    return anchor;
  });
  set.update(({ value, time }) => {
    const p = value(bunting.id);
    poles.forEach((pole, i) => (pole.rotation.z = (i ? 1 : -1) * p * 0.037));
    rope.position.y += 0.09 * p * rope.scale.y;
    flags.forEach((anchor, i) => {
      const beat = p * 2 * Math.PI - i * 0.5;
      anchor.rotation.x =
        0.18 + 0.12 * Math.sin(time * 2.6 + i * 0.65) + p * 0.46 + Math.sin(beat) * arc(p) * 1.34;
      anchor.rotation.y = 0.094 * Math.sin(time * 2.1 + i * 0.4) + arc(p) * Math.sin(beat);
    });
  });
}

function tableTop() {
  return paint(650, 290, (c) => {
    gingham(c, 0, 0, 650, 290, 41);
    grain(c);
  });
}

export function picnic(set: Diorama) {
  bunting(set);
  const feast = set.mech('parallel-box'),
    basketSpot = set.spread!.hotspots[1]!;
  const base = set.hinge(0.04, 1.16, 0.17, 0.13);
  const leg = paint(788, 174, (c) => {
    c.beginPath();
    c.roundRect(3, 3, 782, 70, 8);
    for (const x of [43, 634]) c.roundRect(x, 25, 112, 146, 10);
    c.clip();
    wood(c, '#b76a2f', 788, 174);
    c.fillStyle = '#76471e';
    c.fillRect(0, 63, 788, 24);
  });
  const front = set.card(leg, { parent: base, x: 0, z: 0, w: 2.38, h: 0.44, lean: 0 });
  const board = set.card(tableTop(), {
    parent: base,
    x: 0,
    y: 0.43,
    z: 0,
    w: 2.53,
    h: 0.95,
    rim: 1,
    lean: -Math.PI / 2,
  });
  const cloth = set.card(
    paint(760, 95, (c) => {
      gingham(c, 0, 0, 760, 95, 39);
      grain(c);
    }),
    { parent: base, x: 0, y: 0.155, z: 0.028, w: 2.49, h: 0.279, rim: 1, lean: 0 },
  );
  base.userData.handle = feast.id;
  const pip = actor(set, 'pip', { x: 1.31, z: 0.45, w: -1.53, h: 1.74, contact: 1.44 }, 'seated', feast.id);
  const cat = actor(set, 'momo', { x: -1.33, z: 0.33, w: 1.18, h: 1.36 }, 'giggle');
  const bee = actor(set, 'buzzy', { x: -0.27, z: -0.19, y: 1.26, w: 0.57, h: 0.51 });
  const honey = set.card('honey', { x: 0.19, z: 0.89, y: 0.59, w: 0.64, h: 0.741 });
  const jar = set.bind(honey, feast.id, 'Honey pot');
  set.handles.get(pip.userData.handle)!.anchor.position.set(-0.19, 0.76, 0);
  const loaf = set.card('bread', { x: -0.65, z: 0.93, w: 0.76, h: 0.52, y: 0.57 });
  set.bind(loaf, 'bread', 'Fresh bread');
  const apple = set.card('apple', { x: 0.83, z: 1.07, w: 0.36, h: 0.37, y: 0.58 });
  set.bind(apple, 'apple', 'Apple', [0.05, 0.31, 0]);
  const basket = set.card('basket', { x: -2.05, z: 1.18, w: 1.06, h: 1.1, yaw: 0.1, contact: 1.26 });
  set.bind(basket, basketSpot.id, basketSpot.label);
  bloom(set, 'poppies', -2.49, 0.23, 0.97);
  bloom(set, 'daisies', 2.36, 0.23, 1.14);
  bloom(set, 'buttercups', 2.11, 0.99, 0.92);
  bloom(set, 'mushrooms', 2.43, 1.43, 0.63);
  const love = paint(205, 195, (c) => {
    heart(c, 101, 99, 11.6, '#ec5c45');
    grain(c);
  });
  const thanks = set.card(love, { x: 1.01, z: 0.86, y: 1.92, w: 0.29, h: 0.26, shadow: false });
  set.update(({ time, wave, value }) => {
    const t = value(feast.id);
    const u = clamp01(t);
    // Rotate the two equal legs of a parallel-box fold. The tabletop stays horizontal.
    const angle = -0.55 * (1 - t),
      lift = 0.43 * Math.cos(angle),
      slide = 0.43 * Math.sin(angle);
    front.rotation.x = angle;
    board.position.set(0, lift, slide);
    cloth.position.set(0, lift - 0.268, slide + 0.032);
    cloth.rotation.x = angle * 0.3;
    honey.position.set(0.55 * u, lift - 0.401 + 0.52 * arc(u) + 0.29 * u, slide + 0.23 * u);
    honey.rotation.z = -0.39 * t - 0.36 * arc(u);
    jar.anchor.position.set(-0.19 * u, 0.5 + 0.15 * u, 0);
    loaf.position.y = lift - 0.402 + 0.28 * wave('bread');
    loaf.position.z = slide;
    loaf.rotation.z = 0.17 * wave('bread');
    // The fruit rolls into the space left by the lifted pot.
    const roll = smoothstep(0.18, 0.93, u);
    apple.position.set(-0.58 * roll, lift - 0.414 + 0.45 * wave('apple') + 0.048 * arc(roll), slide);
    apple.rotation.z = wave('apple') * 0.56 + 0.37 * Math.sin(roll * Math.PI * 2);
    basket.rotation.z = 0.12 * wave(basketSpot.id);
    basket.position.y = 0.15 * wave(basketSpot.id);
    pip.rotation.z += 0.097 * t;
    cat.rotation.z += 0.078 * arc(t) * Math.sin(t * 15.71);
    bee.position.y += 0.25 * arc(u);
    bee.position.x += 0.43 * t;
    const size = smoothstep(0.47, 1, u) * (0.95 + 0.05 * Math.sin(time * 3.3));
    thanks.visible = size > 0.01;
    thanks.position.y = size * 0.206;
    thanks.scale.set(0.27 * size, 0.245 * size, 0.012);
    thanks.rotation.z = -0.18 + 0.12 * Math.sin(time * 2.4);
  });
}

/** Two half skies, printed on the same wheel. Its lower half stays behind the hills. */
export function sunsetDial() {
  return paint(650, 650, (c) => {
    const gradient = c.createLinearGradient(0, 0, 0, 650);
    for (const [p, ink] of [
      [0, '#f3895d'],
      [0.18, '#ffb664'],
      [0.47, '#ffe59a'],
      [0.6, '#a4a7bb'],
      [0.82, '#494c86'],
      [1, '#303968'],
    ] as const)
      gradient.addColorStop(p, ink);
    c.beginPath();
    c.arc(325, 325, 317, 0, Math.PI * 2);
    c.fillStyle = gradient;
    c.fill();
    c.strokeStyle = '#af6d34';
    c.lineWidth = 9;
    c.stroke();
    c.lineWidth = 4;
    c.strokeStyle = '#fff7c5';
    c.setLineDash([11, 8]);
    c.beginPath();
    c.arc(325, 325, 301, 0, Math.PI * 2);
    c.stroke();
    const rand = randomSource(33);
    c.save();
    c.clip();
    for (let j = 0; j < 67; j++) {
      const x = rand() * 650,
        y = 351 + rand() * 290;
      c.fillStyle = j % 2 ? '#fff5dc' : '#ffdf8e';
      c.beginPath();
      c.arc(x, y, rand() * 4 + 1, 0, Math.PI * 2);
      c.fill();
      if (j % 3 === 0) {
        c.fillRect(x - 8, y - 1, 16, 2);
        c.fillRect(x - 1, y - 8, 2, 16);
      }
    }
    c.translate(325, 178);
    c.fillStyle = '#fff9ce61';
    for (let i = 0; i < 24; i++) {
      c.rotate(Math.PI / 12);
      c.fillRect(-3, 121, 6, i % 2 ? 27 : 15);
    }
    c.restore();
    for (const [r, color] of [
      [28, '#884b1d'],
      [23, '#fff2b5'],
      [16, '#d98f24'],
    ] as const) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(325, 325, r, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, 0.075);
  });
}

function dial(set: Diorama) {
  const wheel = set.mech('wheel');
  const pivotPoint = set.hinge(1.32, -1.43, 0.04, 1.03);
  const hub = pivot(pivotPoint, 0, 0, 0);
  set.card(sunsetDial(), { x: 0, z: 0, w: 2.38, h: 2.38, y: -1.19, parent: hub, lean: 0 });
  set.card('sun', { x: 0, z: 0.033, y: 0.22, w: 0.704, h: 0.706, parent: hub, lean: 0 });
  const moon = set.card('moon', {
    x: 0,
    z: 0.033,
    y: -0.22,
    w: 0.6,
    h: 0.65,
    parent: hub,
    tilt: Math.PI,
    lean: 0,
  });
  const halo = set.glow(moon, 0, 0.5, 1.04, 2.15);
  set.bind(pivotPoint, wheel.id, 'Sunset wheel', [0, 0.561, 0.06]);
  const hills = set.mech('parallel-box');
  const back = set.card('hills', { x: 0, z: -1.18, w: 5.91, h: 1.55, y: 0.13, rim: 1 });
  const hedge = set.card('hedge', { x: 0, z: -0.61, w: 5.94, h: 1.01, rim: 1 });
  set.bind(back, hills.id, 'Hills', [0.379, 0.57, 0]);
  hedge.userData.handle = hills.id;
  set.update(({ value }) => {
    hub.rotation.z = -Math.PI * value(wheel.id);
    halo.material.opacity = 0.36 * smoothstep(0.56, 0.96, value(wheel.id));
    const t = value(hills.id);
    hedge.position.x = -t * 0.13;
    back.position.x = 0.12 * t;
    back.position.y = 0.23 * t;
    hedge.rotation.x = -0.1 - 0.21 * t;
  });
}

function firefly() {
  return paint(190, 160, (c) => {
    const aura = c.createRadialGradient(94, 85, 22, 94, 85, 74);
    aura.addColorStop(0, '#ffda5d');
    aura.addColorStop(0.46, '#ffda5d80');
    aura.addColorStop(1, '#ffdb7700');
    c.fillStyle = aura;
    c.fillRect(0, 0, 190, 160);
    c.fillStyle = '#fff6a3';
    c.beginPath();
    c.arc(93, 100, 32, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#754828';
    c.beginPath();
    c.arc(93, 61, 19, 0, Math.PI * 2);
    c.fill();
    for (const side of [-1, 1]) {
      c.fillStyle = '#e9f8e4';
      c.beginPath();
      c.ellipse(93 + side * 45, 57, 18, 40, -side * 0.9, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#efae58';
      c.lineWidth = 4;
      c.stroke();
    }
    grain(c);
  });
}

export function evening(set: Diorama) {
  dial(set);
  const wheel = set.mech('wheel');
  const insect = set.spread!.hotspots[1]!;
  const house = set.card('cottage', { x: -1.75, z: -0.54, w: 2.28, h: 1.91, contact: 1.83 });
  set.bind(house, 'cottage', 'The cottage');
  const windows = [
    [-0.028, 0.69],
    [-0.315, 0.355],
    [0.3, 0.363],
  ].map(([x, y]) => set.glow(house, x!, y!, 1.05, 0.46));
  const pip = actor(set, 'pip', { x: -0.59, z: 0.89, w: 1.44, h: 1.62 }, 'seated');
  const cat = actor(set, 'momo', { x: 0.67, z: 1.02, w: 0.99, h: 1.13 });
  const cuddle = set.card('sleeping', { x: -0.17, z: 1, w: 1.87, h: 1.98, contact: 2 });
  cuddle.userData.handle = pip.userData.handle;
  const pipHandle = set.handles.get(pip.userData.handle)!;
  const catHandle = set.handles.get(cat.userData.handle)!;
  const lantern = set.card(firefly(), { x: -0.54, z: -0.09, y: 2.09, w: 0.33, h: 0.29, rim: 0 });
  const flame = set.glow(lantern, 0, 0.31, 1, 3.1);
  set.bind(lantern, insect.id, insect.label);
  bloom(set, 'mushrooms', -2.41, 0.54, 0.95);
  bloom(set, 'buttercups', -1.89, 1.24, 0.85);
  bloom(set, 'daisies', 2.19, 0.47, 1.36, true);
  bloom(set, 'poppies', 2.39, 1.29, 0.78);
  const basket = set.card('basket', { x: 1.46, z: 1.19, w: 0.92, h: 0.91, contact: 1.14 });
  set.bind(basket, 'basket', 'Picnic basket', [0.12, 0.54, 0]);
  const honeypot = set.card('honey', { x: 0.98, z: 1.52, w: 0.49, h: 0.54, contact: 0.63 });
  set.bind(honeypot, 'honey', 'Honey pot', [-0.08, 0.45, 0]);
  const stars = [
    [-2.43, 1.47],
    [-1.04, 1.87],
    [-0.79, 1.47],
    [-0.08, 2.11],
    [0.47, 1.54],
    [1.98, 1.53],
    [2.37, 1.85],
    [2.61, 1.47],
  ].map(([x, y]) =>
    set.card(sparkle('#ffdb63'), { x: x!, y, z: -1.23, w: 0.16, h: 0.16, rim: 1, shadow: false }),
  );
  set.update(({ time, value, wave }) => {
    const t = clamp01(value(wheel.id));
    const turn = smoothstep(0.13, 0.93, t);
    set.dusk = turn;
    const angle = turn * Math.PI;
    const sleeping = turn >= 0.5;
    pip.visible = cat.visible = !sleeping;
    cuddle.visible = sleeping;
    pip.position.x = 0.41 * turn;
    cat.position.x = -0.53 * turn;
    pip.rotation.y += angle;
    cat.rotation.y -= angle;
    cuddle.rotation.y = angle - Math.PI + 0.035 * Math.sin(time * 1.5);
    cuddle.rotation.z = Math.sin(time * 1.65) * 0.014;
    cuddle.position.y = 0.15 * Math.max(wave(pipHandle.id), wave(catHandle.id));
    if (pipHandle.anchor.parent !== (sleeping ? cuddle : pip)) {
      (sleeping ? cuddle : pip).add(pipHandle.anchor);
      (sleeping ? cuddle : cat).add(catHandle.anchor);
      pipHandle.anchor.position.set(sleeping ? -0.1 : 0, sleeping ? 0.72 : 0.59, 0);
      catHandle.anchor.position.set(sleeping ? 0.15 : 0, sleeping ? 0.32 : 0.59, 0);
    }
    const fly = wave(insect.id, 1.36);
    lantern.position.x = 0.24 * Math.sin(time * 1.52) - fly * 0.67;
    lantern.position.y = 0.17 * Math.cos(time * 1.71) + fly * 0.52;
    lantern.rotation.z = -Math.cos(time * 2) * 0.29;
    flame.material.opacity = Math.min(
      1,
      (0.27 + 0.51 * turn + 0.28 * fly) * (0.88 + 0.12 * Math.sin(time * 5)),
    );
    const warmth = wave('cottage');
    house.rotation.x = -0.07 - 0.22 * warmth;
    windows.forEach((window, i) => {
      window.material.opacity =
        clamp01(turn * 0.77 + warmth * 0.69) * (0.94 + 0.06 * Math.sin(time * 3.7 + i));
    });
    basket.rotation.z = -wave('basket') * 0.167;
    honeypot.position.y = wave('honey') * 0.24;
    stars.forEach((star, i) => {
      const size = (0.09 + 0.07 * Math.sin(time * 2.94 + i)) * (t + fly);
      star.visible = size > 0.015;
      star.scale.set(size, size, 0.012);
      star.rotation.z = 0.26 * Math.sin(time * 1.35 + i);
    });
  });
}
