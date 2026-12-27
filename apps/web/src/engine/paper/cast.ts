import { honeybee, owl, socket } from './flight.ts';
import type { Illustration } from './art.ts';
import type { Diorama, Placement } from './diorama.ts';
import { cloud, sky } from './paint.ts';

export function environment(set: Diorama) {
  const room = set.floor === 'home';
  set.card(sky(set.floor === 'evening', room), { x: 0, z: -1.82, w: 5.78, h: 2.3, rim: 1, shadow: false });
  if (room || set.floor === 'evening') return;
  const far = set.card(cloud(), { x: -1.15, z: -1.68, y: 1.47, w: 1.03, h: 0.43, shadow: false });
  const near = set.card(cloud(), { x: 0.71, z: -1.6, y: 1.33, w: 0.8, h: 0.33, shadow: false });
  set.update(({ time }) => {
    far.position.x = 0.14 * Math.sin(time * 0.34);
    near.position.x = 0.18 * Math.cos(time * 0.28);
  });
  set.card('hills', { x: 0, z: -1.43, w: 5.86, h: 1.12, rim: 1 });
  set.card('hedge', { x: 0, z: -0.99, w: 5.95, h: 1.0, rim: 1 });
}

export function bloom(set: Diorama, art: Illustration, x: number, z: number, w: number, flip = false) {
  const plant = set.card(art, {
    x,
    z,
    w: flip ? -w : w,
    h: w * 0.64,
    contact: w * 1.1,
    rim: 3,
    yaw: -x * 0.045,
  });
  set.update(({ time }) => {
    plant.rotation.z = Math.sin(time * 1.45 + z + x) * 0.018 + Math.sin(time * 2.29 + z) * 0.009;
  });
  return plant;
}

/** A pin tucked behind the scarf carries the paw. Both pieces are cut
 * from the same painting. The sockets use unscaled paper coordinates. */
function bear(set: Diorama, id: string, p: Placement) {
  const body = set.card('waving', p);
  const pin = socket(body, -0.165, 0.515, -1.08);
  set.card('paw', {
    parent: pin,
    x: -0.087 * p.w,
    y: -0.068 * p.h,
    z: 0,
    w: 0.388 * p.w,
    h: 0.287 * p.h,
    lean: 0,
    thickness: 0.016,
  });
  set.update(({ time, since }) => {
    // An occasional two-beat greeting. Tapping gives the bear a bigger wave.
    const age = since(id);
    const hello = Math.min(1, (time % 7.6) / 1.85);
    const response = Math.min(1, age / 1.12);
    const greet = Math.sin(hello * Math.PI) ** 2 * (0.17 - 0.22 * Math.cos(hello * 5 * Math.PI));
    const wave = Math.sin(response * Math.PI) ** 2 * (0.22 - 0.31 * Math.cos(response * 6 * Math.PI));
    pin.rotation.z = wave + greet * (1 - Math.sin(Math.PI * response) ** 2) + 0.022 * Math.sin(time * 2.7);
  });
  return body;
}

function kitten(set: Diorama, id: string, p: Placement) {
  const body = set.card('kitten', { ...p, w: p.w * 0.746 });
  const pin = socket(body, 0.395, 0.18, -1.08);
  set.card('tail', {
    parent: pin,
    x: 0.165 * p.w,
    y: -0.106 * p.h,
    z: 0,
    w: 0.348 * p.w,
    h: 0.576 * p.h,
    lean: 0,
    thickness: 0.016,
  });
  set.update(({ time, since }) => {
    const u = Math.min(1, since(id) / 1.25);
    const flick = Math.sin(Math.PI * u) * Math.sin(5 * Math.PI * u);
    pin.rotation.z = 0.083 * Math.sin(time * 2.47 + p.z) + 0.037 * Math.sin(time * 4.34) + 0.185 * flick;
  });
  return body;
}

export function actor(
  set: Diorama,
  name: 'pip' | 'momo' | 'buzzy' | 'lumi' | 'koko',
  p: Placement,
  picture: Illustration = name,
  link?: string,
) {
  const cast = set.spread?.characters.find((c) => c.id.includes(name));
  const id = cast?.id ?? name;
  const feet = { contact: p.w * 1.15, ...p };
  const card =
    picture === 'buzzy'
      ? honeybee(set, id, p)
      : picture === 'flying'
        ? owl(set, id, feet)
        : picture === 'pip'
          ? bear(set, id, feet)
          : picture === 'momo'
            ? kitten(set, id, feet)
            : set.card(picture, feet);
  set.bind(
    card,
    id,
    cast?.name ??
      {
        pip: 'Pip the Bear',
        momo: 'Momo the Cat',
        buzzy: 'Buzzy Bee',
        lumi: 'Lumi the Fox',
        koko: 'Koko the Owl',
      }[name],
    [0, 0.59, 0],
    link,
  );
  set.update(({ time, wave, since }) => {
    const jumping = wave(id);
    const t = Math.min(1, since(id) / 1.08);
    const wiggle = Math.sin(t * 4 * Math.PI) * (1 - t);
    if (name === 'buzzy' || picture === 'flying') {
      card.position.set(
        0.085 * Math.sin(time * 1.51) + Math.sin(2 * Math.PI * t) * 0.49,
        0.062 * Math.cos(time * 2.5) + Math.sin(Math.PI * t) * 0.38,
        0.08 * Math.sin(time * 1.6) + jumping * 0.35,
      );
      card.rotation.z = 0.08 * Math.sin(time * 3.1) + wiggle * 0.68;
      card.rotation.y = 0.18 * Math.sin(time * 2.1);
    } else {
      card.position.set(0, jumping * p.h * 0.21, 0);
      card.rotation.y = (p.yaw ?? 0) + Math.cos(time * 1.37 + p.x) * 0.038 + wiggle * 0.43;
      card.rotation.z = (p.tilt ?? 0) + Math.sin(time * 1.82 + p.x) * 0.019 + wiggle * 0.19;
      card.rotation.x = (p.lean ?? -0.09) + Math.sin(time * 2.04 + p.z) * 0.014 - jumping * 0.145;
    }
  });
  return card;
}
