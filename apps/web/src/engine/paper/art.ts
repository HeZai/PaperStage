import { resource } from '../../data/stageResource.ts';
import * as THREE from 'three/src/Three.Core.js';

// The atlas rectangles are in source pixels, including transparent gutters.
// The outside contour is calculated once per piece, independently of screen DPR.
export const art = {
  lumi: ['woodland', 0, 0, 768, 488],
  koko: ['woodland', 768, 0, 1536, 488],
  bounding: ['woodland', 0, 488, 768, 1024],
  flying: ['woodland', 768, 488, 1536, 1024],
  owlBody: ['woodland', 768, 488, 1536, 1024],
  owlLeft: ['woodland', 768, 488, 1536, 1024],
  owlRight: ['woodland', 768, 488, 1536, 1024],
  map: ['objects', 0, 0, 504, 327],
  key: ['objects', 510, 0, 1024, 350],
  leaf: ['objects', 1024, 0, 1536, 324],
  wheel: ['objects', 0, 327, 506, 682],
  bridge: ['objects', 509, 353, 1024, 670],
  kite: ['objects', 1024, 330, 1536, 679],
  bell: ['objects', 0, 682, 507, 1024],
  cake: ['objects', 511, 674, 1024, 1024],
  star: ['objects', 1024, 679, 1536, 1024],
  arch: ['garden', 0, 0, 780, 576],
  cottage: ['garden', 787, 0, 1536, 565],
  stone: ['garden', 0, 577, 780, 1024],
  lily: ['garden', 787, 566, 1536, 1024],
  yellow: ['blossoms', 0, 0, 505, 500],
  pink: ['blossoms', 505, 0, 1025, 500],
  sun: ['blossoms', 1025, 0, 1536, 500],
  ladybug: ['blossoms', 0, 500, 480, 1024],
  butterfly: ['blossoms', 480, 500, 1040, 1024],
  thorax: ['blossoms', 480, 500, 1040, 1024],
  leftWing: ['blossoms', 480, 500, 1040, 1024],
  rightWing: ['blossoms', 480, 500, 1040, 1024],
  moon: ['blossoms', 1040, 500, 1536, 1024],
  pip: ['pipArt', 0, 0, 830, 1024],
  waving: ['pipArt', 0, 0, 830, 1024],
  paw: ['pipArt', 0, 0, 830, 1024],
  momo: ['pipArt', 830, 309, 1536, 1024],
  kitten: ['pipArt', 830, 309, 1536, 1024],
  tail: ['pipArt', 830, 309, 1536, 1024],
  buzzy: ['pipArt', 880, 0, 1536, 308],
  beeBody: ['pipArt', 971, 0, 1352, 306],
  beeFront: ['pipArt', 971, 0, 1352, 306],
  beeBack: ['pipArt', 971, 0, 1352, 306],
  sleepy: ['poses', 0, 0, 768, 502],
  gasp: ['poses', 768, 0, 1536, 498],
  leap: ['poses', 0, 503, 768, 1024],
  seated: ['poses', 768, 500, 1536, 1024],
  kittenLeap: ['friends', 0, 0, 768, 452],
  giggle: ['friends', 768, 0, 1536, 465],
  reach: ['friends', 0, 453, 768, 1024],
  sleeping: ['friends', 768, 466, 1536, 1024],
  bed: ['bedroom', 0, 0, 789, 510],
  window: ['bedroom', 800, 0, 1536, 510],
  clock: ['bedroom', 0, 510, 789, 1024],
  vase: ['bedroom', 800, 510, 1536, 1024],
  dishes: ['kitchen', 0, 0, 1000, 508],
  pantry: ['kitchen', 0, 508, 1000, 1024],
  fridge: ['kitchen', 1000, 0, 1536, 1024],
  basket: ['picnic', 0, 0, 542, 514],
  honey: ['picnic', 543, 0, 1026, 514],
  hive: ['picnic', 1030, 0, 1536, 514],
  apple: ['picnic', 0, 517, 471, 1024],
  bread: ['picnic', 472, 517, 1065, 1024],
  empty: ['picnic', 1066, 517, 1536, 1024],
  appleTree: ['grove', 0, 150, 538, 1024],
  oak: ['grove', 538, 0, 1536, 1024],
  daisies: ['flowers', 0, 0, 747, 498],
  mushrooms: ['flowers', 750, 0, 1536, 498],
  poppies: ['flowers', 0, 498, 738, 1024],
  buttercups: ['flowers', 739, 498, 1536, 1024],
  hills: ['land', 0, 0, 1536, 342],
  hedge: ['land', 0, 343, 1536, 670],
  fence: ['land', 0, 671, 1536, 1024],
  fenceLeft: ['land', 0, 671, 782, 1024],
  fenceRight: ['land', 1065, 671, 1536, 1024],
} as const;

export type Illustration = keyof typeof art;
export type Sheet = (typeof art)[Illustration][0];
/** 单张精灵裁切矩形：[图集键, 左, 上, 右, 下] */
export type AtlasEntry = readonly [sheet: string, left: number, top: number, right: number, bottom: number];
export type AtlasMap = Record<string, AtlasEntry>;
export type JointsMap = Record<string, string>;
export type SheetUrlMap = Record<string, string>;

/** 解析图集资源路径：优先使用按书声明的 sheetUrls，否则回退到全局 /paper/<sheet>.webp */
export const sheetPath = (sheet: string, sheetUrls?: SheetUrlMap) =>
  resource(sheetUrls?.[sheet] ?? `/paper/${sheet}.webp`);

export type PaperImage = HTMLCanvasElement | HTMLImageElement | ImageBitmap | OffscreenCanvas;
export type PaperContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function surface(width: number, height: number) {
  if (typeof document === 'undefined') return new OffscreenCanvas(width, height);
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  return image;
}

export function context(canvas: HTMLCanvasElement | OffscreenCanvas): PaperContext {
  return canvas.getContext('2d', { willReadFrequently: true }) as PaperContext;
}

export function release(image: PaperImage) {
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close();
}

export interface Print {
  readonly image: PaperImage;
  readonly bounds: readonly [number, number, number, number];
}

/** Procedural prints stay lazy. Only the press needs the pixels, never the animation pass. */
export function paint(width: number, height: number, draw: (ctx: PaperContext) => void): Print {
  let image: HTMLCanvasElement | OffscreenCanvas;
  return {
    bounds: [0, 0, width, height],
    get image() {
      if (!image) {
        image = surface(width, height);
        draw(context(image));
      }
      return image;
    },
  };
}

// Each line follows a painted seam in the original atlas. Overlap at the
// shoulder leaves stock beneath the rivet even at the top of a wing stroke.
const joints: Partial<Record<Illustration, string>> = {
  waving:
    'M0 0H830V1024H0V495L157 520L238 542Q281 508 337 498L345 483Q314 453 305 426Q239 367 211 315L182 283H0Z',
  paw: 'M0 278H178Q197 296 209 311Q241 367 305 425Q313 451 347 483Q354 536 269 559L226 540L133 500H0Z',
  kitten: 'M0 0H519V258L446 357L452 434L477 503Q503 569 472 640L470 715H0Z',
  tail: 'M520 240H706V651H469Q440 579 456 501L469 491L436 370Z',
  owlBody:
    'M155 0H561L547 194Q528 236 490 253Q525 278 525 350L514 536H131L173 381L291 373Q258 351 308 303Q330 292 360 271Q336 267 248 198L244 158L195 149Z',
  owlLeft: 'M0 42H143L241 184Q315 244 367 266L328 364H0Z',
  owlRight: 'M490 250Q527 237 545 190L623 33H768V351H524Z',
  beeBody: 'M0 0H147L159 94Q237 123 273 142H381V306H0Z',
  beeBack: 'M146 0H268V42Q220 62 198 119L158 94Z',
  beeFront: 'M197 126Q211 57 269 30L352 14V145L268 143Q230 145 197 126Z',
  thorax: 'M200 85H380L303 207L302 330L302 400H277L277 329L275 207Z',
  leftWing: 'M0 30H200L282 228L278 333L260 485H0Z',
  rightWing: 'M560 30H380L296 228L300 333L320 485H560Z',
};

/** 从本地按书图集或全局图集中裁切指定精灵（若声明关节路径则应用 Path2D 遮罩） */
export function printOf(
  name: string,
  images: ReadonlyMap<string, PaperImage>,
  customAtlas?: AtlasMap,
  customJoints?: JointsMap,
): Print {
  const custom = customAtlas?.[name];
  const entry: AtlasEntry | undefined =
    custom ?? (Object.hasOwn(art, name) ? art[name as Illustration] : undefined);
  if (!entry) throw new Error(`Missing illustration entry: ${name}`);
  const [sheet, x, y, r, b] = entry;
  const image = images.get(sheet);
  if (!image) throw new Error(`Missing illustration sheet: ${sheet}`);
  const seam = custom ? customJoints?.[name] : joints[name as Illustration];
  if (seam) {
    return paint(r - x, b - y, (c) => {
      c.clip(new Path2D(seam));
      c.drawImage(image, x, y, r - x, b - y, 0, 0, r - x, b - y);
    });
  }
  return { image, bounds: [x, y, r, b] };
}

export function pigment(image: PaperImage) {
  const texture = new THREE.Texture(image);
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
    // WebGL ignores UNPACK_FLIP_Y on ImageBitmap uploads.
    texture.repeat.y = -1;
    texture.offset.y = 1;
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
