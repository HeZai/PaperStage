import type { CharacterSpec, MechanismSpec } from '@paperstage/schema';
import { clamp01, smoothstep } from '../pageCurve.ts';
import { actor, bloom } from './cast.ts';
import { type Illustration, art, paint } from './art.ts';
import { door, heart, pivot, pull, sparkle, stem } from './craft.ts';
import type { Diorama } from './diorama.ts';
import { grain } from './paint.ts';
import { arc } from './motion.ts';
import { landing, makeBridge } from './outdoors.ts';

export function woodlandCover(set: Diorama) {
  set.card('appleTree', { x: -2.17, z: -0.63, w: 1.57, h: 2.5 });
  set.card('cottage', { x: 1.83, z: -0.74, w: 2.13, h: 1.73 });
  actor(set, 'lumi', { x: -0.63, z: 0.6, w: 1.96, h: 2.15 });
  actor(set, 'koko', { x: 0.91, z: 0.22, w: 1.33, h: 1.16, y: 0.74, contact: 0 }, 'flying');
  const map = set.card('map', { x: 0.14, z: 1.37, w: 1.36, h: 0.79, contact: 1.49, tilt: 0.06 });
  set.bind(map, 'map', 'Map');
  set.update(({ wave }) => {
    map.rotation.z = 0.06 + wave('map') * 0.14;
    map.position.y = wave('map') * 0.28;
  });
  bloom(set, 'poppies', -2.28, 0.41, 1.29);
  bloom(set, 'daisies', 2.14, 0.28, 1.48, true);
  bloom(set, 'mushrooms', -1.97, 1.24, 0.92);
  bloom(set, 'buttercups', 1.67, 1.13, 1.17);
}

export function encore(set: Diorama) {
  const fold = set.mech('v-fold'),
    flap = set.mech('flap');
  const moon = set.spread!.hotspots[0]!;
  const hill = set.card('hills', { x: 0, z: -1.28, w: 5.81, h: 1.35 });
  const house = set.card('cottage', { x: -1.4, z: -0.76, w: 2.43, h: 2.02 });
  set.bind(house, fold.id, 'The cottage');
  const moonlight = set.card('moon', { x: 1.11, z: -0.85, y: 1.32, w: 0.87, h: 0.91 });
  set.bind(moonlight, moon.id, moon.label);
  const curtain = door(set, set.hinge(2.14, -0.61), 'oak', { x: 0, z: 0, w: 1.59, h: 1.78, side: 1 });
  set.bind(curtain.panel, flap.id, 'Oak tree');
  const pip = actor(set, 'pip', { x: -0.5, z: 0.69, w: 1.19, h: 1.65 });
  actor(set, 'momo', { x: 0.83, z: 0.92, w: 0.95, h: 1.13 });
  bloom(set, 'daisies', -2.04, 0.73, 1.32);
  bloom(set, 'mushrooms', 1.98, 0.63, 1.27);
  set.update(({ time, wave, value }) => {
    moonlight.rotation.z = Math.sin(time * 1.3) * 0.07 + wave(moon.id) * 0.37;
    moonlight.position.y = 0.15 * wave(moon.id);
    curtain.hinge.rotation.y = value(flap.id) * 1.37;
    house.rotation.x = -0.11 - 0.35 * value(fold.id);
    hill.position.y = 0.15 * value(fold.id);
    pip.rotation.z += 0.09 * wave(moon.id);
  });
}

function orbit(
  set: Diorama,
  print: Illustration,
  m: MechanismSpec,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
) {
  const centre = set.hinge(x, z, 0.07, y);
  const spinner = pivot(centre, 0, 0, 0);
  set.card(print, { parent: spinner, x: 0, y: -h / 2, z: 0, w, h, lean: 0, duplex: true });
  set.bind(centre, m.id, print === 'wheel' ? 'Wheel' : m.label, [0, 0, 0]);
  set.update(({ value, time }) => {
    const stop = value(m.id);
    const full = m.type === 'wheel';
    spinner.rotation.z = full ? -Math.PI * 2 * stop : Math.sin(time * 1.72) * 0.07;
    spinner.position.y = full
      ? 0.36 * (set.handles.get(m.id)?.halfTurn ? stop : Math.sin(Math.PI * stop) ** 2)
      : 0;
    if (print === 'bell') {
      spinner.rotation.z = arc(stop) * 0.85 * Math.sin(stop * 18.84) + 0.17 * stop;
      spinner.position.x = -0.32 * Math.sin(spinner.rotation.z);
      spinner.position.y = 0.13 * stop;
    } else if (print === 'map') {
      spinner.rotation.x = 0.04 - stop * 0.71;
      spinner.position.y = -0.37 * stop;
      spinner.position.z = 0.3 * stop;
      spinner.rotation.z = stop * 0.18;
    } else if (print === 'key') {
      spinner.rotation.z = -stop * 1.59;
      spinner.position.x = 0.24 * stop;
      spinner.position.y = 0.31 * stop;
    } else if (print === 'cake') {
      spinner.position.y = 0.35 * stop + 0.16 * arc(stop);
      spinner.rotation.z = arc(stop) * 0.07;
    }
  });
  return spinner;
}

/** Each adjacent crease alternates toward and away from the reader. */
function partyGarland(set: Diorama, fold: MechanismSpec) {
  const strip = set.hinge(0, -0.34, 0.1, 1.74);
  const pieces = 10,
    width = 0.35;
  const leaves = Array.from({ length: pieces }, (_, i) => {
    const print = paint(154, 193, (c) => {
      c.fillStyle = ['#e5825f', '#f0b842', '#6ea99e', '#e15d42', '#8eae51'][i % 5]!;
      c.fillRect(0, 0, 154, 193);
      c.fillStyle = '#fff3c3';
      c.fillRect(0, 8, 154, 7);
      c.fillRect(0, 178, 154, 7);
      heart(c, 77, 96, 6.1, '#ffefcb');
      grain(c, 0.069);
    });
    return set.card(print, { x: 0, z: 0, w: width, h: 0.43, parent: strip, duplex: true, rim: 1, lean: 0 });
  });
  set.bind(strip, fold.id, 'Flags', [0, 0.23, 0.07]);
  set.update(({ value, time }) => {
    const p = value(fold.id);
    const angle = 1.17 - 0.86 * p;
    const span = width * Math.cos(angle);
    const depth = width * Math.sin(angle);
    leaves.forEach((leaf, i) => {
      leaf.rotation.y = (i % 2 ? 1 : -1) * angle;
      leaf.position.set((i - (pieces - 1) / 2) * span, 0.18 * p + 0.037 * Math.sin(time * 1.4), depth * 0.5);
    });
  });
}

function orchard(set: Diorama, treasure: string, m?: MechanismSpec) {
  if (treasure === 'key') {
    set.card('cottage', { x: -1.54, z: -1.28, w: 2.42, h: 2.13, contact: 2.33 });
  } else if (treasure === 'star') {
    set.card('hills', { x: 0, z: -1.31, w: 5.79, h: 1.3 });
    set.card('cottage', { x: -1.78, z: -0.83, w: 2.17, h: 1.76, contact: 2.04 });
  } else if (treasure === 'bell') {
    set.card('oak', { x: -1.28, z: -0.82, w: 3.15, h: 2.66 });
  } else {
    set.card(treasure === 'map' ? 'cottage' : 'appleTree', {
      x: -2.03,
      z: -0.93,
      w: treasure === 'map' ? 1.91 : 1.49,
      h: treasure === 'map' ? 1.63 : 2.32,
    });
  }
  if (m?.type === 'flap') {
    const art = treasure === 'key' ? 'pink' : 'appleTree';
    const frame = set.hinge(2.08, -0.64);
    if (art === 'pink') set.card(stem(), { parent: frame, x: 0, z: -0.17, w: 1.02, h: 1.26 });
    set.card('star', { parent: frame, x: 0, z: -0.07, y: 1.24, w: 0.64, h: 0.6 });
    const panel = door(set, frame, art, {
      x: 0,
      y: art === 'pink' ? 0.63 : 0,
      z: 0,
      w: 1.36,
      h: art === 'pink' ? 1.38 : 2.16,
      side: 1,
    });
    set.bind(panel.panel, m.id, art === 'pink' ? 'Pink flower' : 'Apple tree', [0, 0.77, 0]);
    set.update(({ value }) => {
      panel.hinge.rotation.y = 1.96 * value(m.id);
    });
  } else if (m?.type === 'wheel') {
    orbit(set, 'wheel', m, 1.82, 1.46, -0.49, 1.24, 1.34);
  } else {
    const prop = set.card(treasure === 'leaf' ? 'arch' : 'oak', { x: 1.98, z: -0.76, w: 1.91, h: 2.11 });
    if (m?.type === 'accordion-bridge') partyGarland(set, m);
    else if (m) {
      set.bind(prop, m.id, treasure === 'leaf' ? 'Garden gate' : 'Oak tree', [0.18, 0.76, 0]);
      set.update(({ value }) => {
        const u = value(m.id);
        prop.rotation.x = -0.08 - u * 0.42;
        prop.position.x = -u * 0.26;
        prop.position.z = 0.36 * u;
      });
    }
  }
  bloom(set, 'daisies', 2.25, 0.18, 1.24, true);
  bloom(set, 'poppies', -2.28, 0.35, 1.21);
  bloom(set, 'mushrooms', -2.23, 1.29, 0.88);
}

const sizes: Partial<Record<Illustration, readonly [number, number, number]>> = {
  map: [1.75, 1.17, 1.04],
  key: [1.08, 1.16, 0.91],
  bell: [1.14, 1.16, 1.42],
  cake: [1.46, 1.14, 0.73],
  star: [1.18, 1.13, 1.24],
  wheel: [1.51, 1.57, 1.04],
};

/** The CLI story beats have stable nouns even if the book is shortened or the cycle repeats. */
export function adventure(set: Diorama) {
  const s = set.spread!;
  const [primary, additional] = s.mechanisms;
  if (!primary) return adapted(set);
  const noun = s.hotspots[0]!.spokenWord.toLowerCase() as Illustration;
  const soaring = noun === 'kite' || noun === 'leaf';
  const crossing = noun === 'bridge';
  const night = noun === 'star';
  const busy = crossing || soaring;
  orchard(set, noun, additional);
  const fox = actor(
    set,
    'lumi',
    { x: -1.28, z: 0.77, w: busy ? 1.63 : 1.49, h: busy ? 1.37 : 1.63 },
    busy ? 'bounding' : 'lumi',
  );
  const settle = busy ? landing(set, fox, 'lumi') : undefined;
  const owl = actor(
    set,
    'koko',
    { x: 1.33, z: 0.74, w: 1.13, h: 1.02, y: busy ? 0.74 : undefined, contact: busy ? 0 : 1.13 },
    busy ? 'flying' : 'koko',
  );
  if (crossing) {
    makeBridge(set, primary.id, primary.label);
    set.card('stone', { x: 0, z: 1.41, w: 1.36, h: 0.68, lean: -0.43 });
    set.card('lily', { x: 0.94, z: 1.54, w: 0.91, h: 0.54, lean: -0.23 });
  } else if (soaring && primary.type === 'pull-tab') {
    pull(set, primary.id, 1.49, 1.51);
    const kite = set.card(noun, { x: -0.29, z: -0.13, w: 1.09, h: noun === 'kite' ? 0.95 : 0.73, y: 1.06 });
    kite.userData.handle = primary.id;
    set.update(({ value, time }) => {
      const p = value(primary.id);
      kite.position.set(0.81 * p, 0.61 * p + 0.13 * arc(p) + 0.04 * Math.sin(time * 2.1), -0.05 * p);
      kite.rotation.z = 0.16 * Math.sin(time * 1.9) + arc(p) * (noun === 'leaf' ? 1.04 : -0.5);
    });
  } else {
    const [w, h, y] = sizes[noun] ?? [1.21, 1.2, 1.22];
    orbit(set, noun, primary, 0, y, 0.94, w, h);
    bloom(set, 'buttercups', 1.98, 1.25, 1.01, true);
  }
  const glint = set.card(sparkle(), { x: -0.69, z: 1.01, y: 1.69, w: 0.19, h: 0.22 });
  set.update(({ value, time }) => {
    const p = clamp01(value(primary.id));
    if (night) set.dusk = 0.12 + 0.88 * p;
    fox.position.x = (crossing ? 1.31 : soaring ? 0.69 : 0.22) * p;
    fox.position.y += (crossing ? 0.28 : 0) * p + arc(p) * (busy ? 0.74 : 0.24);
    if (crossing) fox.position.z = 0.61 * p;
    fox.rotation.z += 0.13 * Math.sin(p * Math.PI * 2);
    settle?.(p);
    owl.position.y += arc(p) * 0.29;
    owl.rotation.z -= p * 0.121;
    const size = 0.17 * (night ? 0.82 : 1) * (0.87 + 0.13 * Math.sin(time * 4)) * smoothstep(0.17, 0.98, p);
    glint.visible = size > 0.02;
    glint.scale.set(size, size * 1.19, 0.016);
  });
}

function portrait(c: CharacterSpec): Illustration {
  const name = c.name.toLowerCase();
  if (name.includes('owl')) return 'koko';
  if (name.includes('cat')) return 'momo';
  if (name.includes('bear')) return 'pip';
  if (name.includes('bee')) return 'buzzy';
  return 'lumi';
}

function emblem(word: string): Illustration {
  const name = word.toLowerCase();
  return Object.hasOwn(art, name) ? (name as Illustration) : 'star';
}

/** Independent parts for custom spreads with an unfamiliar title or order. */
export function adapted(set: Diorama) {
  const s = set.spread!;
  if (set.floor === 'evening') set.card('hills', { x: 0, z: -1.14, w: 5.78, h: 1.18 });
  const scenery = set.card('oak', { x: -1.86, z: -0.85, w: 2.1, h: 2.18, contact: 1.68 });
  bloom(set, 'buttercups', -2.17, 0.93, 1.14);
  bloom(set, 'daisies', 2.21, 0.89, 1.16, true);
  s.characters.forEach((c, i) => {
    const x = Math.min(2.39, Math.max(-2.39, c.position[0]));
    const h = Math.min(1.81, c.scale * (i ? 1.24 : 1.61));
    const piece = set.card(portrait(c), { x, z: 0.52 + c.position[2] * 0.32, w: h * 0.89, h, contact: h });
    set.bind(piece, c.id, c.name, [0, 0.6, 0], c.attachedMechanismId);
    set.update(({ time, wave, value }) => {
      piece.position.y = wave(c.id) * 0.45;
      piece.position.x = c.attachedMechanismId ? value(c.attachedMechanismId) * 0.29 : 0;
      piece.rotation.z = 0.038 * Math.sin(time * 2 + i) + 0.18 * wave(c.id);
    });
  });
  s.mechanisms.forEach((m, i) => {
    const word = s.hotspots.find((h) => h.linkedMechanismId === m.id)?.spokenWord;
    const print = word ? emblem(word) : m.type === 'wheel' ? 'wheel' : 'leaf';
    const x = [0.02, 1.86, -1.94, 0.86, -0.92][i % 5]!;
    if (m.type === 'pull-tab') {
      const vertical = m.direction === 'up' || m.direction === 'down';
      pull(set, m.id, vertical ? 2.42 : 1.45, vertical ? 0.92 : 1.55, vertical);
    } else if (m.type === 'accordion-bridge') makeBridge(set, m.id, m.label);
    else if (m.type === 'flap') {
      const hinge = door(set, set.hinge(x, 0.21), print, {
        x: 0,
        y: 0.82,
        z: 0,
        w: 1.02,
        h: 1.11,
        side: x < 0 ? -1 : 1,
      });
      set.bind(hinge.panel, m.id, m.label);
      set.update(({ value }) => {
        hinge.hinge.rotation.y = Math.sign(x) * value(m.id) * 2.16;
      });
    } else {
      const wheel = orbit(set, print, m, x, i ? 1.71 : 1.08, i ? -0.22 : 0.79, 1.06, 1.05);
      if (m.type !== 'wheel')
        set.update(({ value }) => {
          wheel.rotation.x = -0.53 * value(m.id);
          wheel.position.y = 0.34 * value(m.id);
        });
    }
  });
  s.hotspots.forEach((h, i) => {
    if ([...set.handles.values()].some((o) => o.hotspot?.id === h.id)) return;
    const x = Math.min(2.48, Math.max(-2.48, h.position[0]));
    const prop = set.card(emblem(h.spokenWord), { x, z: 1.47, w: 0.63, h: 0.62, contact: 0.75 });
    set.bind(prop, h.id, h.label);
    set.update(({ wave }) => {
      prop.position.y = wave(h.id) * (0.29 + 0.06 * i);
      prop.rotation.z = -wave(h.id) * 0.19;
    });
  });
  if (!set.handles.size) {
    set.bind(scenery, 'oak', 'Tree');
    set.update(({ wave }) => {
      scenery.rotation.z = 0.19 * wave('oak');
    });
  }
}
