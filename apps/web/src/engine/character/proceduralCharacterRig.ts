import * as THREE from 'three';
import type {
  CharacterPropKind,
  CharacterRigSpec,
  CharacterRigTemplate,
} from '@paperstage/schema';
import {
  acquirePbrTextureSet,
  releasePbrTextureSet,
  type PbrTextureSet,
} from '../renderer/proceduralPbrTextures.ts';

export type { CharacterRigTemplate, CharacterPropKind };

export interface CharacterRigBones {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  leftEar: THREE.Group;
  rightEar: THREE.Group;
  snout: THREE.Group;
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  leftEyelid: THREE.Group;
  rightEyelid: THREE.Group;
  mouth: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  scarf?: THREE.Group;
  scarfTail?: THREE.Group;
  tail?: THREE.Group;
  tailMid?: THREE.Group;
  tailTip?: THREE.Group;
  leftWing?: THREE.Group;
  rightWing?: THREE.Group;
  antennae?: THREE.Group;
  propMount?: THREE.Group;
}

export interface ProceduralCharacterRig {
  template: CharacterRigTemplate;
  root: THREE.Group;
  bones: CharacterRigBones;
  /** Initial resting local positions/rotations captured at build time */
  restPose: Map<string, { position: [number, number, number]; rotation: [number, number, number] }>;
  /** All geometries created exclusively for this rig */
  geometries: THREE.BufferGeometry[];
  /** All materials created exclusively for this rig */
  materials: THREE.Material[];
  /** Disposes all GPU geometries, materials, and releases shared plush PBR textures */
  dispose: () => void;
  isDisposed: () => boolean;
}

export interface BuildCharacterRigOptions {
  idOrName?: string;
  rigSpec?: CharacterRigSpec;
  /** Optional override for PBR texture resolution (defaults to 128) */
  pbrTextureSize?: number;
}

/**
 * Resolves a character's 3D rig template from an explicit rigSpec.template or
 * from character id / name / species keywords.
 */
export function resolveCharacterRigTemplate(
  idOrName: string,
  explicitTemplate?: CharacterRigTemplate,
): CharacterRigTemplate {
  if (explicitTemplate) return explicitTemplate;
  const lower = idOrName.toLowerCase();
  if (lower.includes('pip')) return 'pip';
  if (lower.includes('momo')) return 'momo';
  if (lower.includes('buzzy')) return 'buzzy';
  if (lower.includes('bear') || lower.includes('cub') || lower.includes('panda')) return 'bear';
  if (lower.includes('cat') || lower.includes('kitten') || lower.includes('kitty') || lower.includes('tabby')) return 'cat';
  if (lower.includes('bee') || lower.includes('bumble') || lower.includes('wasp')) return 'bee';
  if (lower.includes('bunny') || lower.includes('rabbit') || lower.includes('hare')) return 'bunny';
  if (lower.includes('fox') || lower.includes('lumi') || lower.includes('wolf') || lower.includes('dog') || lower.includes('pup')) return 'fox';
  return 'critter';
}

interface RigPalette {
  primary: string;
  secondary: string;
  accent: string;
  innerEar: string;
  nose: string;
  stripe: string;
}

function getDefaultPalette(template: CharacterRigTemplate): RigPalette {
  switch (template) {
    case 'pip':
    case 'bear':
      return {
        primary: '#ECCAA0',
        secondary: '#FFF5E3',
        accent: '#78B79E',
        innerEar: '#E9AE95',
        nose: '#573B2A',
        stripe: '#CFA272',
      };
    case 'momo':
    case 'cat':
      return {
        primary: '#F0A45C',
        secondary: '#FFF4E2',
        accent: '#E87B5A',
        innerEar: '#F4B6AE',
        nose: '#D97B72',
        stripe: '#C96F32',
      };
    case 'buzzy':
    case 'bee':
      return {
        primary: '#F7CE4E',
        secondary: '#FFF8DC',
        accent: '#DDF3FF',
        innerEar: '#F2B84B',
        nose: '#4A3628',
        stripe: '#433126',
      };
    case 'bunny':
      return {
        primary: '#F6EDE1',
        secondary: '#FFFFFF',
        accent: '#E8A298',
        innerEar: '#F4B9B2',
        nose: '#DF8B86',
        stripe: '#E3D4C2',
      };
    case 'fox':
      return {
        primary: '#E58349',
        secondary: '#FFF5E6',
        accent: '#6F9679',
        innerEar: '#F3C0A2',
        nose: '#473124',
        stripe: '#5B3E2E',
      };
    case 'critter':
    default:
      return {
        primary: '#DDB992',
        secondary: '#FFF5E6',
        accent: '#82A88B',
        innerEar: '#EBB4A2',
        nose: '#5A3E2D',
        stripe: '#B68C63',
      };
  }
}

class RigBuilderContext {
  geometries: THREE.BufferGeometry[] = [];
  materials: THREE.Material[] = [];
  plushPbr: PbrTextureSet;

  constructor(pbrTextureSize: number) {
    this.plushPbr = acquirePbrTextureSet('plush', pbrTextureSize);
  }

  trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  /** Soft rounded clay/plush PBR material with warm rim sheen */
  plushMat(color: string, roughness = 0.68, sheen = 0.5): THREE.MeshPhysicalMaterial {
    return this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color,
        roughness,
        metalness: 0.0,
        normalMap: this.plushPbr.normal,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: this.plushPbr.roughness,
        sheen,
        sheenRoughness: 0.62,
        sheenColor: new THREE.Color('#FFF4DF'),
        clearcoat: 0.05,
        clearcoatRoughness: 0.65,
      }),
    );
  }

  /** Glossy ceramic/clay accent material for eyes, noses, honey jar */
  glossMat(color: string, roughness = 0.22, clearcoat = 0.85): THREE.MeshPhysicalMaterial {
    return this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color,
        roughness,
        metalness: 0.02,
        clearcoat,
        clearcoatRoughness: 0.14,
      }),
    );
  }

  /** Translucent shimmering wing material for Buzzy Bee */
  wingMat(color = '#EAF7FF'): THREE.MeshPhysicalMaterial {
    return this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.14,
        metalness: 0.05,
        transparent: true,
        opacity: 0.64,
        clearcoat: 0.9,
        clearcoatRoughness: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
  }

  mesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    opts?: {
      pos?: [number, number, number];
      rot?: [number, number, number];
      scale?: [number, number, number];
      castShadow?: boolean;
      receiveShadow?: boolean;
      name?: string;
    },
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    if (opts?.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (opts?.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    if (opts?.scale) m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    m.castShadow = opts?.castShadow ?? true;
    m.receiveShadow = opts?.receiveShadow ?? true;
    if (opts?.name) m.name = opts.name;
    return m;
  }
}

function createGroup(name: string, pos?: [number, number, number], rot?: [number, number, number]): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  if (pos) g.position.set(pos[0], pos[1], pos[2]);
  if (rot) g.rotation.set(rot[0], rot[1], rot[2]);
  return g;
}

/**
 * Adds expressive 3D eyes with glossy pupils, white catchlights, rosy cheeks,
 * and articulated 3D curved eyelid shells that rotate closed during blinking.
 */
function populateFaceFeatures(
  ctx: RigBuilderContext,
  head: THREE.Group,
  eyelidMat: THREE.Material,
  opts: {
    eyeOffsetX: number;
    eyeY: number;
    eyeZ: number;
    eyeRadius: number;
    cheekY: number;
    cheekZ: number;
    mouthY: number;
    mouthZ: number;
  },
): {
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  leftEyelid: THREE.Group;
  rightEyelid: THREE.Group;
  mouth: THREE.Group;
} {
  const eyeBallGeo = ctx.trackGeo(new THREE.SphereGeometry(opts.eyeRadius, 14, 12));
  const catchlightGeo = ctx.trackGeo(new THREE.SphereGeometry(opts.eyeRadius * 0.34, 8, 8));
  const lidGeo = ctx.trackGeo(
    new THREE.SphereGeometry(opts.eyeRadius * 1.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
  );
  const cheekGeo = ctx.trackGeo(new THREE.SphereGeometry(opts.eyeRadius * 1.15, 10, 8));
  const mouthGeo = ctx.trackGeo(new THREE.TorusGeometry(opts.eyeRadius * 0.72, opts.eyeRadius * 0.2, 8, 14, Math.PI));

  const eyeMat = ctx.glossMat('#2D1E17', 0.14, 0.95);
  const catchMat = ctx.glossMat('#FFFFFF', 0.08, 1.0);
  const cheekMat = ctx.plushMat('#F3A79B', 0.78, 0.25);
  const mouthMat = ctx.glossMat('#5A3828', 0.35, 0.2);

  const makeEye = (sideSign: -1 | 1) => {
    const prefix = sideSign < 0 ? 'left' : 'right';
    const eyeGrp = createGroup(`bone-${prefix}-eye`, [
      sideSign * opts.eyeOffsetX,
      opts.eyeY,
      opts.eyeZ,
    ]);
    eyeGrp.add(ctx.mesh(eyeBallGeo, eyeMat, { castShadow: false, receiveShadow: false }));
    eyeGrp.add(
      ctx.mesh(catchlightGeo, catchMat, {
        pos: [opts.eyeRadius * 0.28, opts.eyeRadius * 0.32, opts.eyeRadius * 0.82],
        castShadow: false,
        receiveShadow: false,
      }),
    );

    // Curved 3D eyelid shell pivoting around the eye center:
    // rotation.x = -1.48 (wide open, tucked cleanly above eye) -> +0.18 (closed over eye)
    const lidGrp = createGroup(
      `bone-${prefix}-eyelid`,
      [sideSign * opts.eyeOffsetX, opts.eyeY, opts.eyeZ],
      [-1.48, 0, 0],
    );
    lidGrp.add(
      ctx.mesh(lidGeo, eyelidMat, {
        rot: [0.15, 0, 0],
        castShadow: false,
      }),
    );

    head.add(eyeGrp);
    head.add(lidGrp);

    // Rosy cheek blush
    head.add(
      ctx.mesh(cheekGeo, cheekMat, {
        pos: [sideSign * (opts.eyeOffsetX * 1.48), opts.cheekY, opts.cheekZ],
        scale: [1.15, 0.65, 0.55],
        castShadow: false,
      }),
    );

    return { eyeGrp, lidGrp };
  };

  const left = makeEye(-1);
  const right = makeEye(1);

  const mouth = createGroup('bone-mouth', [0, opts.mouthY, opts.mouthZ]);
  mouth.add(
    ctx.mesh(mouthGeo, mouthMat, {
      rot: [0, 0, Math.PI],
      castShadow: false,
      receiveShadow: false,
    }),
  );
  head.add(mouth);

  return {
    leftEye: left.eyeGrp,
    rightEye: right.eyeGrp,
    leftEyelid: left.lidGrp,
    rightEyelid: right.lidGrp,
    mouth,
  };
}

/**
 * Attaches an optional 3D storybook prop onto the character's right forearm propMount.
 */
function attachCharacterProp(
  ctx: RigBuilderContext,
  propMount: THREE.Group,
  propKind: CharacterPropKind,
): void {
  if (propKind === 'none') return;

  if (propKind === 'honey-jar') {
    const potGeo = ctx.trackGeo(new THREE.SphereGeometry(0.115, 16, 12));
    const rimGeo = ctx.trackGeo(new THREE.TorusGeometry(0.072, 0.022, 8, 16));
    const honeyTopGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.068, 0.072, 0.03, 14));
    const labelGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.118, 0.116, 0.065, 16, 1, true));
    const stickGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.011, 0.013, 0.22, 8));
    const dipperGeo = ctx.trackGeo(new THREE.SphereGeometry(0.03, 10, 8));

    const potMat = ctx.glossMat('#E2983E', 0.28, 0.72);
    const honeyMat = ctx.glossMat('#F8C948', 0.12, 0.95);
    const labelMat = ctx.plushMat('#FFF6E3', 0.85, 0.1);
    const woodMat = ctx.plushMat('#B97E49', 0.65, 0.15);

    const jar = createGroup('prop-honey-jar', [0.02, -0.06, 0.09], [0.15, 0, -0.1]);
    jar.add(ctx.mesh(potGeo, potMat, { scale: [1, 1.06, 1] }));
    jar.add(ctx.mesh(labelGeo, labelMat, { pos: [0, -0.01, 0] }));
    jar.add(ctx.mesh(rimGeo, potMat, { pos: [0, 0.095, 0], rot: [Math.PI / 2, 0, 0] }));
    jar.add(ctx.mesh(honeyTopGeo, honeyMat, { pos: [0, 0.105, 0] }));
    // Wooden honey dipper sticking out at a playful angle
    jar.add(ctx.mesh(stickGeo, woodMat, { pos: [0.03, 0.17, 0.01], rot: [0.12, 0, -0.35] }));
    jar.add(ctx.mesh(dipperGeo, honeyMat, { pos: [0.065, 0.255, 0.02], scale: [1, 1.25, 1] }));
    propMount.add(jar);
  } else if (propKind === 'spoon') {
    const handleGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.012, 0.014, 0.26, 8));
    const bowlGeo = ctx.trackGeo(new THREE.SphereGeometry(0.042, 10, 8));
    const dropGeo = ctx.trackGeo(new THREE.SphereGeometry(0.026, 8, 8));
    const woodMat = ctx.plushMat('#C68B53', 0.6, 0.15);
    const honeyMat = ctx.glossMat('#F7C644', 0.12, 0.95);

    const spoon = createGroup('prop-spoon', [0.02, -0.02, 0.08], [0.35, 0, -0.25]);
    spoon.add(ctx.mesh(handleGeo, woodMat, { pos: [0, 0.08, 0] }));
    spoon.add(ctx.mesh(bowlGeo, woodMat, { pos: [0, 0.22, 0.01], scale: [1, 1.2, 0.45] }));
    spoon.add(ctx.mesh(dropGeo, honeyMat, { pos: [0, 0.225, 0.025] }));
    propMount.add(spoon);
  } else if (propKind === 'lantern') {
    const bodyGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.075, 0.065, 0.14, 12));
    const capGeo = ctx.trackGeo(new THREE.ConeGeometry(0.095, 0.055, 12));
    const glowMat = ctx.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FFE592',
        emissive: '#FFB940',
        emissiveIntensity: 0.9,
        roughness: 0.25,
      }),
    );
    const frameMat = ctx.glossMat('#6B4A34', 0.45, 0.35);

    const lantern = createGroup('prop-lantern', [0.02, -0.1, 0.08]);
    lantern.add(ctx.mesh(bodyGeo, glowMat));
    lantern.add(ctx.mesh(capGeo, frameMat, { pos: [0, 0.09, 0] }));
    propMount.add(lantern);
  } else if (propKind === 'basket') {
    const basketGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.11, 0.085, 0.11, 14));
    const handleGeo = ctx.trackGeo(new THREE.TorusGeometry(0.095, 0.014, 8, 16, Math.PI));
    const wickerMat = ctx.plushMat('#CFA066', 0.82, 0.15);

    const basket = createGroup('prop-basket', [0.02, -0.1, 0.08]);
    basket.add(ctx.mesh(basketGeo, wickerMat));
    basket.add(ctx.mesh(handleGeo, wickerMat, { pos: [0, 0.05, 0] }));
    propMount.add(basket);
  }
}

/**
 * Builds an articulated 3-segment tail (Momo cat, fox, critter).
 */
function buildArticulatedTail(
  ctx: RigBuilderContext,
  hips: THREE.Group,
  baseMat: THREE.Material,
  tipMat: THREE.Material,
  opts: {
    baseRadius: number;
    segLen: number;
    pos: [number, number, number];
    bushy?: boolean;
  },
): { tail: THREE.Group; tailMid: THREE.Group; tailTip: THREE.Group } {
  const r = opts.baseRadius;
  const len = opts.segLen;
  const segGeo = ctx.trackGeo(new THREE.CapsuleGeometry(r, len, 6, 10));
  const midGeo = ctx.trackGeo(
    new THREE.CapsuleGeometry(opts.bushy ? r * 1.25 : r * 0.92, len * 0.95, 6, 10),
  );
  const tipGeo = ctx.trackGeo(
    new THREE.SphereGeometry(opts.bushy ? r * 1.3 : r * 0.95, 10, 8),
  );

  const tail = createGroup('bone-tail', opts.pos, [-0.55, 0, 0]);
  tail.add(ctx.mesh(segGeo, baseMat, { pos: [0, len * 0.5, -len * 0.25], rot: [-0.45, 0, 0] }));

  const tailMid = createGroup('bone-tail-mid', [0, len * 0.92, -len * 0.45], [0.25, 0, 0]);
  tailMid.add(ctx.mesh(midGeo, baseMat, { pos: [0, len * 0.48, -len * 0.12], rot: [-0.2, 0, 0] }));
  tail.add(tailMid);

  const tailTip = createGroup('bone-tail-tip', [0, len * 0.95, -len * 0.22], [0.3, 0, 0]);
  tailTip.add(ctx.mesh(tipGeo, tipMat, { pos: [0, r * 0.8, 0], scale: [1, 1.35, 1] }));
  tailMid.add(tailTip);

  hips.add(tail);
  return { tail, tailMid, tailTip };
}

/**
 * Builds a complete hierarchical 3D articulated character rig for Pip, Momo, Buzzy,
 * or any generic theme template (bear, cat, bee, bunny, fox, critter).
 */
export function buildProceduralCharacterRig(
  options: BuildCharacterRigOptions = {},
): ProceduralCharacterRig {
  const template = resolveCharacterRigTemplate(
    options.idOrName ?? 'pip',
    options.rigSpec?.template,
  );
  const pbrTextureSize = options.pbrTextureSize ?? 128;
  const ctx = new RigBuilderContext(pbrTextureSize);
  const defaults = getDefaultPalette(template);
  const palette: RigPalette = {
    primary: options.rigSpec?.primaryColor ?? defaults.primary,
    secondary: options.rigSpec?.secondaryColor ?? defaults.secondary,
    accent: options.rigSpec?.accentColor ?? defaults.accent,
    innerEar: defaults.innerEar,
    nose: defaults.nose,
    stripe: defaults.stripe,
  };

  const primaryMat = ctx.plushMat(palette.primary, 0.68, 0.55);
  const secondaryMat = ctx.plushMat(palette.secondary, 0.72, 0.45);
  const accentMat = ctx.plushMat(palette.accent, 0.74, 0.4);
  const innerEarMat = ctx.plushMat(palette.innerEar, 0.74, 0.3);
  const noseMat = ctx.glossMat(palette.nose, 0.24, 0.75);
  const stripeMat = ctx.plushMat(palette.stripe, 0.72, 0.35);

  const isBee = template === 'buzzy' || template === 'bee';
  const isCat = template === 'momo' || template === 'cat';
  const isBear = template === 'pip' || template === 'bear';
  const isBunny = template === 'bunny';
  const isFox = template === 'fox';

  // Core skeletal hierarchy: root -> hips -> spine -> chest -> head
  const root = createGroup('bone-root');
  const hips = createGroup('bone-hips', [0, isBee ? 0.24 : 0.24, 0]);
  const spine = createGroup('bone-spine', [0, isBee ? 0.06 : 0.14, 0]);
  const chest = createGroup('bone-chest', [0, isBee ? 0.08 : 0.16, 0]);
  const head = createGroup('bone-head', [0, isBee ? 0.15 : 0.24, isBee ? 0.12 : 0.02]);

  root.add(hips);
  hips.add(spine);
  spine.add(chest);
  chest.add(head);

  let leftEar: THREE.Group;
  let rightEar: THREE.Group;
  let snout: THREE.Group;
  let leftEye: THREE.Group;
  let rightEye: THREE.Group;
  let leftEyelid: THREE.Group;
  let rightEyelid: THREE.Group;
  let mouth: THREE.Group;
  let leftArm: THREE.Group;
  let leftForearm: THREE.Group;
  let rightArm: THREE.Group;
  let rightForearm: THREE.Group;
  let leftLeg: THREE.Group;
  let rightLeg: THREE.Group;
  let scarf: THREE.Group | undefined;
  let scarfTail: THREE.Group | undefined;
  let tail: THREE.Group | undefined;
  let tailMid: THREE.Group | undefined;
  let tailTip: THREE.Group | undefined;
  let leftWing: THREE.Group | undefined;
  let rightWing: THREE.Group | undefined;
  let antennae: THREE.Group | undefined;
  let propMount: THREE.Group | undefined;

  if (isBee) {
    // =========================================================================
    // BUZZY BEE — Plump fuzzy striped bumblebee with translucent fluttering wings
    // =========================================================================
    const bodyGeo = ctx.trackGeo(new THREE.SphereGeometry(0.22, 20, 16));
    const stripeGeo = ctx.trackGeo(new THREE.TorusGeometry(0.205, 0.032, 10, 24));
    const stingerGeo = ctx.trackGeo(new THREE.ConeGeometry(0.038, 0.095, 10));
    const headGeo = ctx.trackGeo(new THREE.SphereGeometry(0.165, 18, 14));
    const wingGeo = ctx.trackGeo(new THREE.SphereGeometry(0.16, 14, 10));
    const antennaStemGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.009, 0.011, 0.14, 8));
    const antennaTipGeo = ctx.trackGeo(new THREE.SphereGeometry(0.024, 10, 8));
    const tinyLimbGeo = ctx.trackGeo(new THREE.CapsuleGeometry(0.024, 0.055, 4, 8));
    const wingMaterial = ctx.wingMat(palette.accent);

    // Striped plump bee body on chest
    chest.add(ctx.mesh(bodyGeo, primaryMat, { pos: [0, 0.02, -0.05], scale: [1.0, 0.94, 1.24] }));
    chest.add(ctx.mesh(stripeGeo, stripeMat, { pos: [0, 0.02, -0.02], scale: [1.0, 0.94, 1.0] }));
    chest.add(ctx.mesh(stripeGeo, stripeMat, { pos: [0, 0.015, -0.13], scale: [0.92, 0.88, 1.0] }));
    chest.add(ctx.mesh(stingerGeo, stripeMat, { pos: [0, -0.01, -0.34], rot: [-Math.PI / 2, 0, 0] }));

    // Cute round bee head
    head.add(ctx.mesh(headGeo, primaryMat, { scale: [1.05, 0.98, 1.0] }));

    snout = createGroup('bone-snout', [0, -0.03, 0.15]);
    head.add(snout);

    const face = populateFaceFeatures(ctx, head, primaryMat, {
      eyeOffsetX: 0.062,
      eyeY: 0.022,
      eyeZ: 0.138,
      eyeRadius: 0.03,
      cheekY: -0.028,
      cheekZ: 0.132,
      mouthY: -0.052,
      mouthZ: 0.152,
    });
    leftEye = face.leftEye;
    rightEye = face.rightEye;
    leftEyelid = face.leftEyelid;
    rightEyelid = face.rightEyelid;
    mouth = face.mouth;

    // Ears act as antennae mounts for consistent hierarchy
    leftEar = createGroup('bone-left-ear', [-0.055, 0.14, 0.03], [0.22, 0, 0.28]);
    rightEar = createGroup('bone-right-ear', [0.055, 0.14, 0.03], [0.22, 0, -0.28]);
    leftEar.add(ctx.mesh(antennaStemGeo, stripeMat, { pos: [0, 0.065, 0] }));
    leftEar.add(ctx.mesh(antennaTipGeo, primaryMat, { pos: [0, 0.14, 0] }));
    rightEar.add(ctx.mesh(antennaStemGeo, stripeMat, { pos: [0, 0.065, 0] }));
    rightEar.add(ctx.mesh(antennaTipGeo, primaryMat, { pos: [0, 0.14, 0] }));
    antennae = createGroup('bone-antennae');
    antennae.add(leftEar);
    antennae.add(rightEar);
    head.add(antennae);

    // Translucent fluttering 3D wings
    leftWing = createGroup('bone-left-wing', [-0.12, 0.17, -0.04], [0.18, 0.15, 0.45]);
    leftWing.add(
      ctx.mesh(wingGeo, wingMaterial, {
        pos: [-0.14, 0.04, -0.03],
        scale: [1.35, 0.18, 0.85],
        castShadow: false,
      }),
    );
    rightWing = createGroup('bone-right-wing', [0.12, 0.17, -0.04], [0.18, -0.15, -0.45]);
    rightWing.add(
      ctx.mesh(wingGeo, wingMaterial, {
        pos: [0.14, 0.04, -0.03],
        scale: [1.35, 0.18, 0.85],
        castShadow: false,
      }),
    );
    chest.add(leftWing);
    chest.add(rightWing);

    // Tiny tucked arms & legs
    leftArm = createGroup('bone-left-arm', [-0.16, -0.05, 0.04], [0.3, 0, 0.4]);
    leftForearm = createGroup('bone-left-forearm', [0, -0.05, 0]);
    leftArm.add(ctx.mesh(tinyLimbGeo, stripeMat, { pos: [0, -0.03, 0] }));
    leftArm.add(leftForearm);

    rightArm = createGroup('bone-right-arm', [0.16, -0.05, 0.04], [0.3, 0, -0.4]);
    rightForearm = createGroup('bone-right-forearm', [0, -0.05, 0]);
    rightArm.add(ctx.mesh(tinyLimbGeo, stripeMat, { pos: [0, -0.03, 0] }));
    rightArm.add(rightForearm);
    propMount = createGroup('bone-prop-mount', [0, -0.04, 0.02]);
    rightForearm.add(propMount);

    leftLeg = createGroup('bone-left-leg', [-0.08, -0.06, -0.04], [0.35, 0, 0.15]);
    leftLeg.add(ctx.mesh(tinyLimbGeo, stripeMat, { pos: [0, -0.04, 0] }));
    rightLeg = createGroup('bone-right-leg', [0.08, -0.06, -0.04], [0.35, 0, -0.15]);
    rightLeg.add(ctx.mesh(tinyLimbGeo, stripeMat, { pos: [0, -0.04, 0] }));

    chest.add(leftArm);
    chest.add(rightArm);
    hips.add(leftLeg);
    hips.add(rightLeg);
  } else {
    // =========================================================================
    // BIPEDAL STORYBOOK CHARACTERS: Pip (Bear), Momo (Cat), Bunny, Fox, Critter
    // =========================================================================
    const torsoRadius = isCat || isFox ? 0.205 : 0.245;
    const headRadius = isCat ? 0.21 : isBear ? 0.235 : 0.215;

    const hipGeo = ctx.trackGeo(new THREE.SphereGeometry(torsoRadius * 0.96, 18, 14));
    const chestGeo = ctx.trackGeo(new THREE.SphereGeometry(torsoRadius * 0.88, 18, 14));
    const bellyGeo = ctx.trackGeo(new THREE.SphereGeometry(torsoRadius * 0.72, 16, 12));
    const headGeo = ctx.trackGeo(new THREE.SphereGeometry(headRadius, 22, 18));
    const snoutGeo = ctx.trackGeo(new THREE.SphereGeometry(headRadius * 0.42, 14, 12));
    const noseGeo = ctx.trackGeo(new THREE.SphereGeometry(headRadius * 0.16, 12, 10));
    const upperArmGeo = ctx.trackGeo(new THREE.CapsuleGeometry(0.062, 0.11, 6, 10));
    const lowerArmGeo = ctx.trackGeo(new THREE.CapsuleGeometry(0.056, 0.095, 6, 10));
    const pawGeo = ctx.trackGeo(new THREE.SphereGeometry(0.062, 10, 8));
    const legGeo = ctx.trackGeo(new THREE.CapsuleGeometry(0.068, 0.11, 6, 10));
    const footGeo = ctx.trackGeo(new THREE.SphereGeometry(0.082, 12, 10));

    // Plump hips + spine/chest + soft cream belly patch
    hips.add(ctx.mesh(hipGeo, primaryMat, { pos: [0, 0.05, 0], scale: [1.06, 0.92, 0.96] }));
    chest.add(ctx.mesh(chestGeo, primaryMat, { pos: [0, 0.02, 0], scale: [1.0, 1.05, 0.94] }));
    spine.add(
      ctx.mesh(bellyGeo, secondaryMat, {
        pos: [0, 0.07, torsoRadius * 0.42],
        scale: [0.92, 1.05, 0.65],
      }),
    );

    // Tabby back stripes for Momo the Cat
    if (isCat) {
      const backStripeGeo = ctx.trackGeo(new THREE.CapsuleGeometry(0.022, 0.11, 4, 8));
      chest.add(ctx.mesh(backStripeGeo, stripeMat, { pos: [0, 0.08, -torsoRadius * 0.8], rot: [0, 0, Math.PI / 2] }));
      chest.add(ctx.mesh(backStripeGeo, stripeMat, { pos: [0, 0.0, -torsoRadius * 0.84], rot: [0, 0, Math.PI / 2] }));
    }

    // Rounded storybook head
    head.add(
      ctx.mesh(headGeo, primaryMat, {
        scale: isCat ? [1.08, 0.96, 0.98] : isFox ? [1.06, 0.95, 1.04] : [1.06, 1.0, 0.98],
      }),
    );

    // Tabby forehead stripes for Momo
    if (isCat) {
      const fStripeGeo = ctx.trackGeo(new THREE.CapsuleGeometry(0.014, 0.065, 4, 8));
      head.add(ctx.mesh(fStripeGeo, stripeMat, { pos: [0, headRadius * 0.72, headRadius * 0.65], rot: [0.55, 0, 0] }));
      head.add(ctx.mesh(fStripeGeo, stripeMat, { pos: [-0.048, headRadius * 0.68, headRadius * 0.62], rot: [0.52, 0, 0.25] }));
      head.add(ctx.mesh(fStripeGeo, stripeMat, { pos: [0.048, headRadius * 0.68, headRadius * 0.62], rot: [0.52, 0, -0.25] }));
    }

    // Fox cream cheek tufts
    if (isFox) {
      const tuftGeo = ctx.trackGeo(new THREE.ConeGeometry(0.075, 0.12, 8));
      head.add(ctx.mesh(tuftGeo, secondaryMat, { pos: [-headRadius * 0.86, -0.04, 0.06], rot: [0, 0, 1.25] }));
      head.add(ctx.mesh(tuftGeo, secondaryMat, { pos: [headRadius * 0.86, -0.04, 0.06], rot: [0, 0, -1.25] }));
    }

    // Snout + nose
    snout = createGroup('bone-snout', [0, -0.042, headRadius * 0.82]);
    snout.add(
      ctx.mesh(snoutGeo, secondaryMat, {
        scale: isFox ? [0.85, 0.72, 1.25] : [1.15, 0.82, 0.78],
      }),
    );
    snout.add(
      ctx.mesh(noseGeo, noseMat, {
        pos: [0, 0.025, isFox ? 0.095 : 0.068],
        scale: [1.25, 0.88, 0.9],
      }),
    );

    // Delicate 3D whiskers for Momo / cat
    if (isCat) {
      const whiskerGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.11, 6));
      for (const side of [-1, 1] as const) {
        snout.add(
          ctx.mesh(whiskerGeo, stripeMat, {
            pos: [side * 0.11, 0.01, 0.02],
            rot: [0, 0, Math.PI / 2 - side * 0.12],
            castShadow: false,
          }),
        );
        snout.add(
          ctx.mesh(whiskerGeo, stripeMat, {
            pos: [side * 0.11, -0.018, 0.02],
            rot: [0, 0, Math.PI / 2 + side * 0.12],
            castShadow: false,
          }),
        );
      }
    }
    head.add(snout);

    // Expressive eyes, 3D blinking eyelids, cheeks, mouth
    const face = populateFaceFeatures(ctx, head, primaryMat, {
      eyeOffsetX: headRadius * 0.36,
      eyeY: headRadius * 0.14,
      eyeZ: headRadius * 0.84,
      eyeRadius: headRadius * 0.155,
      cheekY: -headRadius * 0.12,
      cheekZ: headRadius * 0.78,
      mouthY: -headRadius * 0.3,
      mouthZ: headRadius * 0.96,
    });
    leftEye = face.leftEye;
    rightEye = face.rightEye;
    leftEyelid = face.leftEyelid;
    rightEyelid = face.rightEyelid;
    mouth = face.mouth;

    // Ears customized per species
    if (isBear) {
      const earGeo = ctx.trackGeo(new THREE.SphereGeometry(0.088, 14, 12));
      const innerGeo = ctx.trackGeo(new THREE.SphereGeometry(0.056, 12, 10));
      leftEar = createGroup('bone-left-ear', [-headRadius * 0.76, headRadius * 0.78, -0.01]);
      leftEar.add(ctx.mesh(earGeo, primaryMat, { scale: [1, 1, 0.58] }));
      leftEar.add(ctx.mesh(innerGeo, innerEarMat, { pos: [0, -0.005, 0.028], scale: [1, 1, 0.45] }));

      rightEar = createGroup('bone-right-ear', [headRadius * 0.76, headRadius * 0.78, -0.01]);
      rightEar.add(ctx.mesh(earGeo, primaryMat, { scale: [1, 1, 0.58] }));
      rightEar.add(ctx.mesh(innerGeo, innerEarMat, { pos: [0, -0.005, 0.028], scale: [1, 1, 0.45] }));
    } else if (isBunny) {
      const longEarGeo = ctx.trackGeo(new THREE.CapsuleGeometry(0.056, 0.24, 6, 12));
      const longInnerGeo = ctx.trackGeo(new THREE.CapsuleGeometry(0.032, 0.19, 6, 10));
      leftEar = createGroup('bone-left-ear', [-headRadius * 0.46, headRadius * 0.88, -0.02], [0.06, 0, 0.16]);
      leftEar.add(ctx.mesh(longEarGeo, primaryMat, { pos: [0, 0.14, 0], scale: [1, 1, 0.58] }));
      leftEar.add(ctx.mesh(longInnerGeo, innerEarMat, { pos: [0, 0.14, 0.022], scale: [1, 1, 0.4] }));

      rightEar = createGroup('bone-right-ear', [headRadius * 0.46, headRadius * 0.88, -0.02], [0.06, 0, -0.16]);
      rightEar.add(ctx.mesh(longEarGeo, primaryMat, { pos: [0, 0.14, 0], scale: [1, 1, 0.58] }));
      rightEar.add(ctx.mesh(longInnerGeo, innerEarMat, { pos: [0, 0.14, 0.022], scale: [1, 1, 0.4] }));
    } else {
      // Pointy rounded ears (Momo cat, Fox, Critter)
      const coneEarGeo = ctx.trackGeo(new THREE.ConeGeometry(0.088, 0.185, 12));
      const coneInnerGeo = ctx.trackGeo(new THREE.ConeGeometry(0.054, 0.125, 10));
      const earTipMat = isFox ? stripeMat : primaryMat;

      leftEar = createGroup('bone-left-ear', [-headRadius * 0.64, headRadius * 0.78, 0.0], [0.06, 0, 0.26]);
      leftEar.add(ctx.mesh(coneEarGeo, earTipMat, { pos: [0, 0.06, 0], scale: [1, 1, 0.68] }));
      leftEar.add(ctx.mesh(coneInnerGeo, innerEarMat, { pos: [0, 0.048, 0.026], scale: [1, 1, 0.45] }));

      rightEar = createGroup('bone-right-ear', [headRadius * 0.64, headRadius * 0.78, 0.0], [0.06, 0, -0.26]);
      rightEar.add(ctx.mesh(coneEarGeo, earTipMat, { pos: [0, 0.06, 0], scale: [1, 1, 0.68] }));
      rightEar.add(ctx.mesh(coneInnerGeo, innerEarMat, { pos: [0, 0.048, 0.026], scale: [1, 1, 0.45] }));
    }
    head.add(leftEar);
    head.add(rightEar);

    // Knitted mint-green scarf for Pip / Bear (and cozy accent collar)
    if (isBear) {
      const collarGeo = ctx.trackGeo(new THREE.TorusGeometry(torsoRadius * 0.76, 0.056, 12, 22));
      const scarfTailGeo = ctx.trackGeo(new THREE.CapsuleGeometry(0.048, 0.14, 6, 10));
      const stripeBandGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.025, 10));

      scarf = createGroup('bone-scarf', [0, 0.16, 0.02]);
      scarf.add(ctx.mesh(collarGeo, accentMat, { rot: [Math.PI / 2 + 0.1, 0, 0] }));

      scarfTail = createGroup('bone-scarf-tail', [0.11, -0.02, 0.16], [0.18, 0, -0.18]);
      scarfTail.add(ctx.mesh(scarfTailGeo, accentMat, { pos: [0, -0.09, 0], scale: [1.1, 1, 0.55] }));
      scarfTail.add(ctx.mesh(stripeBandGeo, secondaryMat, { pos: [0, -0.145, 0], scale: [1.12, 1, 0.58] }));
      scarf.add(scarfTail);
      chest.add(scarf);
    }

    // Articulated Arms (upper + forearm + paw) resting naturally outward at sides
    leftArm = createGroup('bone-left-arm', [-torsoRadius * 0.94, 0.08, 0.02], [0.08, 0, -0.26]);
    leftArm.add(ctx.mesh(upperArmGeo, primaryMat, { pos: [0, -0.08, 0] }));
    leftForearm = createGroup('bone-left-forearm', [0, -0.15, 0], [-0.22, 0, 0]);
    leftForearm.add(ctx.mesh(lowerArmGeo, primaryMat, { pos: [0, -0.06, 0] }));
    leftForearm.add(ctx.mesh(pawGeo, isCat || isFox ? secondaryMat : primaryMat, { pos: [0, -0.12, 0.015] }));
    leftArm.add(leftForearm);

    rightArm = createGroup('bone-right-arm', [torsoRadius * 0.94, 0.08, 0.02], [0.08, 0, 0.26]);
    rightArm.add(ctx.mesh(upperArmGeo, primaryMat, { pos: [0, -0.08, 0] }));
    rightForearm = createGroup('bone-right-forearm', [0, -0.15, 0], [-0.25, 0, 0]);
    rightForearm.add(ctx.mesh(lowerArmGeo, primaryMat, { pos: [0, -0.06, 0] }));
    rightForearm.add(ctx.mesh(pawGeo, isCat || isFox ? secondaryMat : primaryMat, { pos: [0, -0.12, 0.015] }));
    propMount = createGroup('bone-prop-mount', [0, -0.12, 0.04]);
    rightForearm.add(propMount);
    rightArm.add(rightForearm);

    chest.add(leftArm);
    chest.add(rightArm);

    // Legs + rounded feet grounded at y = 0
    leftLeg = createGroup('bone-left-leg', [-torsoRadius * 0.48, -0.04, 0.02]);
    leftLeg.add(ctx.mesh(legGeo, primaryMat, { pos: [0, -0.09, 0] }));
    leftLeg.add(ctx.mesh(footGeo, isCat ? secondaryMat : stripeMat, { pos: [0, -0.16, 0.04], scale: [0.95, 0.62, 1.25] }));

    rightLeg = createGroup('bone-right-leg', [torsoRadius * 0.48, -0.04, 0.02]);
    rightLeg.add(ctx.mesh(legGeo, primaryMat, { pos: [0, -0.09, 0] }));
    rightLeg.add(ctx.mesh(footGeo, isCat ? secondaryMat : stripeMat, { pos: [0, -0.16, 0.04], scale: [0.95, 0.62, 1.25] }));

    hips.add(leftLeg);
    hips.add(rightLeg);

    // Character-specific tails
    if (isCat || isFox || template === 'critter') {
      const builtTail = buildArticulatedTail(
        ctx,
        hips,
        primaryMat,
        secondaryMat,
        {
          baseRadius: isFox ? 0.062 : 0.04,
          segLen: isFox ? 0.16 : 0.14,
          pos: [0, 0.02, -torsoRadius * 0.85],
          bushy: isFox,
        },
      );
      tail = builtTail.tail;
      tailMid = builtTail.tailMid;
      tailTip = builtTail.tailTip;
    } else if (isBear || isBunny) {
      // Adorable round puff tail
      const puffGeo = ctx.trackGeo(new THREE.SphereGeometry(isBunny ? 0.085 : 0.062, 12, 10));
      tail = createGroup('bone-tail', [0, 0.02, -torsoRadius * 0.92]);
      tail.add(ctx.mesh(puffGeo, isBunny ? secondaryMat : primaryMat));
      hips.add(tail);
    }
  }

  // Attach optional 3D prop (honey jar, spoon, lantern, basket)
  if (propMount && options.rigSpec?.prop && options.rigSpec.prop !== 'none') {
    attachCharacterProp(ctx, propMount, options.rigSpec.prop);
  }

  const bones: CharacterRigBones = {
    root,
    hips,
    spine,
    chest,
    head,
    leftEar,
    rightEar,
    snout,
    leftEye,
    rightEye,
    leftEyelid,
    rightEyelid,
    mouth,
    leftArm,
    leftForearm,
    rightArm,
    rightForearm,
    leftLeg,
    rightLeg,
    scarf,
    scarfTail,
    tail,
    tailMid,
    tailTip,
    leftWing,
    rightWing,
    antennae,
    propMount,
  };

  // Capture rest poses for GC-friendly additive/blended keyframe evaluation
  const restPose = new Map<
    string,
    { position: [number, number, number]; rotation: [number, number, number] }
  >();
  for (const [key, grp] of Object.entries(bones)) {
    if (grp instanceof THREE.Group) {
      restPose.set(key, {
        position: [grp.position.x, grp.position.y, grp.position.z],
        rotation: [grp.rotation.x, grp.rotation.y, grp.rotation.z],
      });
    }
  }

  let disposed = false;

  return {
    template,
    root,
    bones,
    restPose,
    geometries: ctx.geometries,
    materials: ctx.materials,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const geo of ctx.geometries) {
        geo.dispose();
      }
      for (const mat of ctx.materials) {
        mat.dispose();
      }
      releasePbrTextureSet('plush', pbrTextureSize);
    },
    isDisposed() {
      return disposed;
    },
  };
}
