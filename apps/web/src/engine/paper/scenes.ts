import { chapterKey, repairEdition } from '../../data/chapter.ts';
import type { BookManifest, MechanismSpec } from '@paperstage/schema';
import type { Floor } from './paint.ts';
import { adventure, adapted, woodlandCover, encore } from './adventure.ts';
import { art, type Illustration, type Sheet } from './art.ts';
import { getBookStageModule, type BookSceneRecipe } from './bookRegistry.ts';
import { Diorama } from './diorama.ts';
import { actor, bloom, environment } from './cast.ts';
import { garden, stream, meadow } from './outdoors.ts';
import { climb, picnic, evening } from './celebration.ts';
import { bedroom, kitchen, pantry } from './indoors.ts';

function cover(set: Diorama) {
  set.card('appleTree', { x: -2.11, z: -0.71, w: 1.82, h: 2.5, tilt: 0.043, contact: 0.91 });
  set.card('oak', { x: 1.81, z: -0.84, w: 2.68, h: 2.58, contact: 1.62 });
  const hive = set.card('hive', { x: 1.72, z: -0.58, y: 0.78, w: 0.445, h: 0.49, tilt: -0.08 });
  set.bind(hive, 'hive', 'Honey hive');
  set.update(({ time, wave }) => {
    const rot = Math.sin(time * 1.98) * 0.061 + wave('hive') * 0.53;
    hive.rotation.z = rot;
    hive.position.x = Math.sin(rot) * 0.49;
    hive.position.y = 0.49 * (1 - Math.cos(rot));
  });
  bloom(set, 'poppies', -2.24, -0.08, 1.26);
  bloom(set, 'buttercups', 2.31, -0.03, 1.07);
  actor(set, 'pip', { x: -0.51, z: 0.24, w: 1.62, h: 2.18, yaw: -0.03 });
  actor(set, 'momo', { x: 0.85, z: 0.46, w: 1.23, h: 1.4, yaw: -0.09 });
  actor(set, 'buzzy', { x: 0.6, z: -0.32, y: 1.74, w: 0.59, h: 0.54 });
  const basket = set.card('basket', { x: -1.47, z: 0.92, w: 1, h: 0.99, contact: 1.34, yaw: 0.15 });
  const honey = set.card('honey', { x: 0.027, z: 1.34, w: 0.58, h: 0.68, contact: 0.74, yaw: -0.07 });
  const apple = set.card('apple', { x: -0.95, z: 1.28, w: 0.29, h: 0.31, contact: 0.39, tilt: -0.29 });
  set.bind(basket, 'basket', 'Picnic basket');
  set.bind(honey, 'honey', 'Honey jar');
  set.bind(apple, 'apple', 'Red apple');
  set.update(({ wave }) => {
    basket.rotation.z = -wave('basket') * 0.095;
    honey.rotation.z = wave('honey') * 0.24;
    honey.position.y = wave('honey') * 0.25;
    apple.position.y = Math.max(wave('basket'), wave('apple')) * 0.68;
    apple.rotation.z = -0.29 + wave('apple');
  });
  bloom(set, 'mushrooms', -2.54, 0.72, 0.8);
  bloom(set, 'daisies', -2.03, 1.42, 0.88);
  bloom(set, 'daisies', 2.13, 0.74, 1.39, true);
  bloom(set, 'poppies', 2.53, 1.39, 0.78, true);
  bloom(set, 'buttercups', 1.83, 1.51, 0.69, true);
}

type Recipe = BookSceneRecipe;
type Kind = MechanismSpec['type'];
const outdoor: Sheet[] = ['pipArt', 'grove', 'flowers', 'land'];
const picnicSheets: Sheet[] = [...outdoor, 'picnic'];
const adventureSheets: Sheet[] = ['woodland', 'objects', 'grove', 'flowers', 'land', 'garden', 'blossoms'];
const kitchenSheets: Sheet[] = ['bedroom', 'kitchen', 'pipArt', 'picnic'];
const pipsScenes: Record<string, Recipe & { requires: Kind[] }> = {
  'wake-up': {
    build: bedroom,
    floor: 'home',
    sheets: ['bedroom', 'blossoms', 'poses', 'pipArt'],
    requires: ['v-fold', 'flap'],
  },
  'pack-the-basket': {
    build: kitchen,
    floor: 'home',
    sheets: kitchenSheets,
    requires: ['flap', 'parallel-box'],
  },
  'empty-jar': {
    build: pantry,
    floor: 'home',
    sheets: [...kitchenSheets, 'poses', 'friends'],
    requires: ['wheel', 'v-fold'],
  },
  'follow-the-bee': {
    build: garden,
    floor: 'path',
    sheets: [...outdoor, 'garden', 'poses', 'friends'],
    requires: ['pull-tab', 'parallel-box'],
  },
  'across-the-stream': {
    build: stream,
    floor: 'brook',
    sheets: [...outdoor, 'garden', 'poses', 'friends', 'blossoms'],
    requires: ['accordion-bridge', 'parallel-box'],
  },
  'hide-and-seek': {
    build: meadow,
    floor: 'lawn',
    sheets: ['pipArt', 'land', 'flowers', 'blossoms'],
    requires: ['v-fold', 'flap'],
  },
  'too-high': {
    build: climb,
    floor: 'lawn',
    sheets: [...picnicSheets, 'friends'],
    requires: ['v-fold', 'pull-tab'],
  },
  'picnic-feast': {
    build: picnic,
    floor: 'banquet',
    sheets: [...picnicSheets, 'poses', 'friends'],
    requires: ['v-fold', 'parallel-box'],
  },
  'sweet-good-night': {
    build: evening,
    floor: 'evening',
    sheets: ['pipArt', 'land', 'garden', 'blossoms', 'poses', 'friends', 'picnic', 'flowers'],
    requires: ['wheel', 'parallel-box'],
  },
  encore: {
    build: encore,
    floor: 'evening',
    sheets: [...outdoor, 'garden', 'blossoms'],
    requires: ['flap', 'v-fold'],
  },
};

/** 优先匹配 bookRegistry 注册的定制 3D 机关书，未命中时回退至原有 Pip / Lumi / 通用场景规划 */
export function plan(manifest: BookManifest, index: number): Recipe {
  const registered = getBookStageModule(manifest.id);
  if (registered) {
    const custom = registered.planSpread(manifest, index);
    return {
      ...custom,
      sheetUrls: custom.sheetUrls ?? registered.sheets,
      atlas: custom.atlas ?? registered.atlas,
      joints: custom.joints ?? registered.joints,
    };
  }
  const spread = manifest.spreads[index];
  const cast = (spread ?? manifest.spreads[0]!).characters;
  const fox = cast.some((c) => c.id.startsWith('char-lumi'));
  if (!spread)
    return fox
      ? { build: woodlandCover, floor: 'path', sheets: adventureSheets }
      : { build: cover, floor: 'cover', sheets: picnicSheets };
  const chapter = chapterKey(spread);
  const spec = pipsScenes[chapter];
  if (
    spec &&
    spread.hotspots.length >= (chapter === 'encore' ? 1 : 2) &&
    cast.some((c) => c.id.includes('pip')) &&
    spec.requires.every((kind) => spread.mechanisms.some((m) => kind === m.type))
  ) {
    const version = repairEdition(spread, chapter);
    if (chapter !== 'hide-and-seek' || version.mechanisms.filter((m) => m.type === 'flap').length === 2)
      return { ...spec, spread: version };
  }
  const noun = spread.hotspots[0]?.spokenWord.toLowerCase();
  if (
    fox &&
    noun &&
    ['map', 'key', 'leaf', 'wheel', 'bridge', 'kite', 'bell', 'cake', 'star'].includes(noun) &&
    spread.mechanisms.length > 0
  ) {
    const floors: Record<string, Floor> = {
      map: 'path',
      key: 'path',
      bridge: 'brook',
      cake: 'banquet',
      star: 'evening',
    };
    return { build: adventure, spread, floor: floors[noun] ?? 'lawn', sheets: adventureSheets };
  }
  const sheets = new Set<Sheet>(['grove', 'flowers', 'land', 'woodland', 'objects', 'pipArt']);
  for (const hotspot of spread.hotspots) {
    const word = hotspot.spokenWord.toLowerCase();
    if (Object.hasOwn(art, word)) sheets.add(art[word as Illustration][0]);
  }
  return {
    build: adapted,
    spread,
    floor: spread.lightingMood === 'sunset' ? 'evening' : 'lawn',
    sheets: [...sheets],
  };
}

export function compose(set: Diorama, recipe: Recipe) {
  if (!recipe.customEnvironment) environment(set);
  recipe.build(set);
}
