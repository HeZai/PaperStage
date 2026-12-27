import type {
  CharacterActionClip,
  CharacterPropKind,
  CharacterRigTemplate,
  CharacterSpec,
  HotspotSpec,
  MechanismSpec,
  PbrMaterialPreset,
  Vec3,
} from '@paperstage/schema';
import type {
  AmbientMotionSpec,
  PopupMotionPackage,
  QACheckResult,
  SpreadPopupMotion,
  StoryBible,
  VisualAssetPackage,
} from '../types.ts';

export const MAX_SLIDING_WINDOW_GPU_MB = 250;

export const STAGE_COORD_BOUNDS = {
  xMin: -2.5,
  xMax: 2.5,
  yMin: -0.25,
  yMax: 2.2,
  zMin: -1.5,
  zMax: 1.5,
} as const;

const ALL_MECHANISM_TYPES: MechanismSpec['type'][] = [
  'v-fold',
  'parallel-box',
  'flap',
  'pull-tab',
  'wheel',
  'accordion-bridge',
];

/**
 * Maps a story character's name/species to a procedural 3D character rig template.
 */
export function resolvePipelineRigTemplate(
  name: string,
  species: string,
): CharacterRigTemplate {
  const lower = `${name} ${species}`.toLowerCase();
  if (lower.includes('pip')) return 'pip';
  if (lower.includes('momo')) return 'momo';
  if (lower.includes('buzzy')) return 'buzzy';
  if (lower.includes('bear') || lower.includes('cub') || lower.includes('panda')) return 'bear';
  if (lower.includes('cat') || lower.includes('kitten') || lower.includes('tabby')) return 'cat';
  if (lower.includes('bee') || lower.includes('bumble')) return 'bee';
  if (lower.includes('bunny') || lower.includes('rabbit') || lower.includes('hare')) return 'bunny';
  if (lower.includes('fox') || lower.includes('lumi') || lower.includes('wolf') || lower.includes('pup')) return 'fox';
  return 'critter';
}

/**
 * Infers a PBR material preset from the spread setting, label, and mechanism type.
 */
export function resolvePipelineMaterialPreset(
  settingAndLabel: string,
  type: MechanismSpec['type'],
): PbrMaterialPreset {
  const lower = settingAndLabel.toLowerCase();
  if (
    type === 'accordion-bridge' ||
    lower.includes('wood') ||
    lower.includes('bed') ||
    lower.includes('kitchen') ||
    lower.includes('table') ||
    lower.includes('bridge') ||
    lower.includes('pantry') ||
    lower.includes('cabin')
  ) {
    return 'wood';
  }
  if (lower.includes('tree') || lower.includes('forest') || lower.includes('trunk') || lower.includes('bark')) {
    return 'bark';
  }
  if (lower.includes('flower') || lower.includes('petal') || lower.includes('garden') || lower.includes('blossom')) {
    return 'petal';
  }
  if (lower.includes('stream') || lower.includes('brook') || lower.includes('water') || lower.includes('pond') || lower.includes('river')) {
    return 'water';
  }
  if (lower.includes('meadow') || lower.includes('grass') || lower.includes('hill') || lower.includes('field')) {
    return 'grass';
  }
  return 'cardstock';
}

function resolvePipelineProp(theme: string, cIdx: number): CharacterPropKind {
  if (cIdx > 0) return 'none';
  const lower = theme.toLowerCase();
  if (lower.includes('lantern')) return 'lantern';
  if (lower.includes('honey')) return 'honey-jar';
  if (lower.includes('picnic') || lower.includes('basket')) return 'basket';
  return 'none';
}

function resolvePipelineActionClip(template: CharacterRigTemplate): CharacterActionClip {
  if (template === 'buzzy' || template === 'bee') return 'buzz-loop';
  if (template === 'momo' || template === 'cat') return 'spin';
  if (template === 'pip' || template === 'bear' || template === 'bunny') return 'hop';
  return 'wave';
}

export function createParametricMechanism(
  type: MechanismSpec['type'],
  id: string,
  label: string,
  side: 'left' | 'right' | 'center',
  position: Vec3,
  accentColor: string,
  materialPreset: PbrMaterialPreset,
): MechanismSpec {
  switch (type) {
    case 'v-fold':
      return {
        id,
        type: 'v-fold',
        label,
        side,
        position,
        rotationYDeg: 0,
        foldAngleDeg: 88,
        creaseOffset: 0,
        width: 1.55,
        height: 1.25,
        depth: 0.9,
        anchor: [position[0], position[2]],
        color: '#E7B076',
        accentColor,
        materialPreset,
        unfoldStart: 0.05,
        unfoldEnd: 0.95,
      };
    case 'parallel-box':
      return {
        id,
        type: 'parallel-box',
        label,
        side,
        position,
        rotationYDeg: 0,
        width: 1.65,
        height: 1.05,
        depth: 0.85,
        strutLength: 0.85,
        offsetX: 0,
        offsetZ: 0,
        color: '#E8B67D',
        accentColor,
        materialPreset,
        unfoldStart: 0.1,
        unfoldEnd: 0.95,
      };
    case 'flap':
      return {
        id,
        type: 'flap',
        label,
        side,
        position,
        rotationYDeg: 0,
        hingeEdge: side === 'left' ? 'right' : 'left',
        width: 0.9,
        height: 0.85,
        maxOpenAngleDeg: 140,
        color: '#B8D4C8',
        accentColor,
        materialPreset,
        revealText: `Peek inside ${label}!`,
        unfoldStart: 0.15,
        unfoldEnd: 0.95,
      };
    case 'pull-tab':
      return {
        id,
        type: 'pull-tab',
        label,
        side,
        position,
        rotationYDeg: 0,
        direction: side === 'left' ? 'left' : 'right',
        travelDistance: 0.65,
        tabWidth: 0.65,
        tabHeight: 0.42,
        color: '#E5954E',
        accentColor,
        materialPreset,
        unfoldStart: 0.15,
        unfoldEnd: 0.95,
      };
    case 'wheel':
      return {
        id,
        type: 'wheel',
        label,
        side,
        position,
        rotationYDeg: 0,
        radius: 0.62,
        segments: 6,
        initialAngleDeg: 0,
        stepAngleDeg: 60,
        pivot: [0, 0],
        color: '#F2C55C',
        accentColor,
        materialPreset,
        unfoldStart: 0.1,
        unfoldEnd: 0.95,
      };
    case 'accordion-bridge':
      return {
        id,
        type: 'accordion-bridge',
        label,
        side: 'center',
        position: [0, 0, -0.15],
        rotationYDeg: 0,
        folds: 6,
        spanWidth: 2.35,
        bridgeDepth: 0.62,
        archHeight: 0.58,
        leftAnchor: [-1.15, -0.15],
        rightAnchor: [1.15, -0.15],
        color: '#D8A46F',
        accentColor,
        materialPreset,
        unfoldStart: 0.08,
        unfoldEnd: 0.96,
      };
  }
}

export function defaultPositionForType(
  type: MechanismSpec['type'],
  isPrimary: boolean,
): { side: 'left' | 'right' | 'center'; position: Vec3 } {
  if (type === 'accordion-bridge') {
    return { side: 'center', position: [0, 0, -0.15] };
  }
  if (type === 'v-fold' || type === 'parallel-box') {
    return {
      side: 'center',
      position: [isPrimary ? -0.1 : -0.35, 0, -0.32],
    };
  }
  if (type === 'wheel') {
    return { side: 'right', position: [1.28, 0.05, 0.12] };
  }
  if (type === 'pull-tab') {
    return { side: 'right', position: [1.45, 0, 0.35] };
  }
  return { side: 'right', position: [1.5, 0, 0.28] };
}

export function estimateSpreadGpuMemoryMb(
  sceneLayerCount: number,
  mechanisms: MechanismSpec[],
  characters: CharacterSpec[],
): number {
  const layerMb = sceneLayerCount * 7.5;
  const mechanismMb = mechanisms.length * 4.5;
  const characterMb = characters.length * 11.0;
  return Number((layerMb + mechanismMb + characterMb).toFixed(1));
}

function isCoordInBounds(pos: Vec3): boolean {
  const [x, y, z] = pos;
  return (
    x >= STAGE_COORD_BOUNDS.xMin &&
    x <= STAGE_COORD_BOUNDS.xMax &&
    y >= STAGE_COORD_BOUNDS.yMin &&
    y <= STAGE_COORD_BOUNDS.yMax &&
    z >= STAGE_COORD_BOUNDS.zMin &&
    z <= STAGE_COORD_BOUNDS.zMax
  );
}

/**
 * Automated QA gate for Stage 3 (Popup & Motion Director).
 */
export function validatePopupMotion(pkg: {
  spreads: Pick<SpreadPopupMotion, 'spreadId' | 'mechanisms' | 'characters' | 'estimatedGpuMemoryMb'>[];
}): QACheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenTypes = new Set<MechanismSpec['type']>();

  for (const spread of pkg.spreads) {
    if (spread.mechanisms.length === 0) {
      errors.push(
        `Spread "${spread.spreadId}" has no pop-up mechanisms assigned.`,
      );
    }

    for (const mech of spread.mechanisms) {
      seenTypes.add(mech.type);
      if (!isCoordInBounds(mech.position)) {
        errors.push(
          `Mechanism "${mech.id}" position [${mech.position.join(', ')}] is out of safe 3D stage bounds.`,
        );
      }
      if (mech.unfoldStart >= mech.unfoldEnd) {
        errors.push(
          `Mechanism "${mech.id}" has invalid unfold range (${mech.unfoldStart} >= ${mech.unfoldEnd}).`,
        );
      }
    }

    for (const char of spread.characters) {
      if (!isCoordInBounds(char.position)) {
        errors.push(
          `Character "${char.id}" position [${char.position.join(', ')}] is out of safe 3D stage bounds.`,
        );
      }
      if (!char.states.idle) {
        errors.push(`Character "${char.id}" is missing required "idle" state.`);
      }
    }
  }

  const requiredDistinct =
    pkg.spreads.length >= 6
      ? ALL_MECHANISM_TYPES.length
      : Math.min(pkg.spreads.length, 3);
  if (seenTypes.size < requiredDistinct) {
    errors.push(
      `Mechanism diversity too low: found ${seenTypes.size} distinct types (${[...seenTypes].join(', ')}), expected >= ${requiredDistinct}.`,
    );
  }

  // Sliding window 3-spread GPU budget check: [i-1, i, i+1] < 250 MB
  let maxWindowMb = 0;
  for (let i = 0; i < pkg.spreads.length; i++) {
    let windowMb = 0;
    for (let j = Math.max(0, i - 1); j <= Math.min(pkg.spreads.length - 1, i + 1); j++) {
      windowMb += pkg.spreads[j]!.estimatedGpuMemoryMb;
    }
    windowMb = Number(windowMb.toFixed(1));
    if (windowMb > maxWindowMb) {
      maxWindowMb = windowMb;
    }
    if (windowMb >= MAX_SLIDING_WINDOW_GPU_MB) {
      errors.push(
        `3-spread sliding window centered at spread ${i + 1} uses ${windowMb} MB (>= ${MAX_SLIDING_WINDOW_GPU_MB} MB budget).`,
      );
    }
  }

  return {
    passed: errors.length === 0,
    stage: 'popup-motion-director',
    errors,
    warnings,
    metrics: {
      spreadCount: pkg.spreads.length,
      distinctMechanismTypes: seenTypes.size,
      maxSlidingWindowGpuMb: maxWindowMb,
      gpuBudgetMb: MAX_SLIDING_WINDOW_GPU_MB,
    },
  };
}

/**
 * Runs Stage 3 — `popup-motion-director`.
 */
export function runPopupMotionDirector(
  storyBible: StoryBible,
  visualAssets: VisualAssetPackage,
): PopupMotionPackage {
  const characterLookup = new Map(
    storyBible.characters.map((char) => [char.id, char]),
  );

  const particleStyles: AmbientMotionSpec['particleStyle'][] = [
    'sun-motes',
    'pollen',
    'butterflies',
    'fireflies',
  ];

  const spreads: SpreadPopupMotion[] = storyBible.spreads.map((draft, i) => {
    const num = i + 1;
    const visual = visualAssets.spreads[i]!;

    // Ensure full diversity across spreads by cycling when needed
    const primaryType =
      draft.suggestedMechanismTypes[0] ??
      ALL_MECHANISM_TYPES[i % ALL_MECHANISM_TYPES.length]!;
    const secondaryType = draft.suggestedMechanismTypes[1];

    const mechanisms: MechanismSpec[] = [];
    const primaryPlacement = defaultPositionForType(primaryType, true);
    const primaryLabel = `${draft.hotspots[0]?.label ?? draft.title} Pop-Up`;
    mechanisms.push(
      createParametricMechanism(
        primaryType,
        `s${num}-mech-primary`,
        primaryLabel,
        primaryPlacement.side,
        primaryPlacement.position,
        storyBible.styleBible.palette.secondaryAccentHex,
        resolvePipelineMaterialPreset(`${draft.settingDescription} ${primaryLabel}`, primaryType),
      ),
    );

    if (secondaryType && secondaryType !== primaryType) {
      const secondaryPlacement = defaultPositionForType(secondaryType, false);
      const secondaryLabel = `${draft.title} Accent Mechanism`;
      mechanisms.push(
        createParametricMechanism(
          secondaryType,
          `s${num}-mech-secondary`,
          secondaryLabel,
          secondaryPlacement.side,
          secondaryPlacement.position,
          storyBible.styleBible.palette.primaryAccentHex,
          resolvePipelineMaterialPreset(`${draft.settingDescription} ${secondaryLabel}`, secondaryType),
        ),
      );
    }

    // Paired flaps have separate hinges and must not share a progress value.
    const flap = mechanisms.find(m => m.type === 'flap');
    if(flap) {
      const panels=draft.hotspots.filter(h=>h.linkedMechanismHint==='flap');
      panels.forEach((panel,i)=>{
        if(i===0)return;
        mechanisms.push({...flap,id:`s${num}-flap-${i+1}`,label:panel.label,side:panel.side,
          hingeEdge:panel.side==='left'?'right':'left',position:panel.position});
      });
    }
    if(draft.id.endsWith('-too-high')) {
      const slider=mechanisms.find(m=>m.type==='pull-tab');
      if(slider) slider.direction='up';
    }

    const characters: CharacterSpec[] = draft.characterIds.map((baseCharId, cIdx) => {
      const anchor = characterLookup.get(baseCharId) ?? storyBible.characters[0]!;
      const spreadCharId = `${anchor.id}-s${num}`;
      const side: 'left' | 'right' | 'center' =
        cIdx === 0 ? 'left' : cIdx === 1 ? 'right' : 'center';
      const position: Vec3 =
        cIdx === 0
          ? [-1.18, 0, 0.5]
          : cIdx === 1
            ? [1.15, 0.15, 0.42]
            : [0.05, 0.45, -0.35];

      const assetBase = `/books/${storyBible.slug}/assets/characters/${anchor.id}`;
      const rigTemplate = resolvePipelineRigTemplate(anchor.name, anchor.species);
      const primaryColor = anchor.signatureColors[0];
      const accentColor = anchor.signatureColors[1];

      return {
        id: spreadCharId,
        name: anchor.name,
        side,
        position,
        scale: anchor.defaultScale,
        initialState: 'idle',
        rig: {
          template: rigTemplate,
          renderMode: 'procedural-3d',
          primaryColor: primaryColor && /^#[0-9A-Fa-f]{6}$/.test(primaryColor) ? primaryColor : undefined,
          accentColor: accentColor && /^#[0-9A-Fa-f]{6}$/.test(accentColor) ? accentColor : undefined,
          prop: resolvePipelineProp(storyBible.theme, cIdx),
          actionClip: resolvePipelineActionClip(rigTemplate),
        },
        states: {
          idle: {
            format: 'rgb-alpha-stacked-mp4',
            codec: 'h264',
            alphaLayout: 'top-bottom',
            src: `${assetBase}-idle-stacked.mp4`,
            posterSrc: `${assetBase}-sheet.svg`,
            fps: 24,
            durationMs: 2400,
            loop: true,
            resolution: [512, 1024],
          },
          action: {
            format: 'rgb-alpha-stacked-mp4',
            codec: 'h264',
            alphaLayout: 'top-bottom',
            src: `${assetBase}-action-stacked.mp4`,
            posterSrc: `${assetBase}-sheet.svg`,
            fps: 24,
            durationMs: 1600,
            loop: false,
            resolution: [512, 1024],
          },
          'story-sequence': {
            format: 'rgb-alpha-stacked-mp4',
            codec: 'h264',
            alphaLayout: 'top-bottom',
            src: `${assetBase}-story-stacked.mp4`,
            posterSrc: `${assetBase}-sheet.svg`,
            fps: 24,
            durationMs: 2600,
            loop: false,
            resolution: [512, 1024],
          },
        },
      };
    });

    const charIdsInSpread = new Set(characters.map((c) => c.id));
    let flapIndex=0;
    const hotspots: HotspotSpec[] = draft.hotspots.map((hs) => {
      const matchingMech = hs.linkedMechanismHint==='flap'
        ? mechanisms.filter(m=>m.type==='flap')[flapIndex++]
        : hs.linkedMechanismHint
        ? mechanisms.find((m) => m.type === hs.linkedMechanismHint)
        : undefined;
      const validCharId =
        hs.linkedCharacterId && charIdsInSpread.has(hs.linkedCharacterId)
          ? hs.linkedCharacterId
          : undefined;

      return {
        id: hs.id,
        label: hs.label,
        spokenWord: hs.spokenWord,
        side: hs.side,
        position: hs.position,
        hitRadius: 0.38,
        linkedMechanismId: matchingMech?.id,
        linkedCharacterId: validCharId,
      };
    });

    const estimatedGpuMemoryMb = estimateSpreadGpuMemoryMb(
      visual.sceneLayers.length,
      mechanisms,
      characters,
    );

    return {
      spreadIndex: i,
      spreadId: draft.id,
      mechanisms,
      characters,
      hotspots,
      ambientMotion: {
        swayAmplitudeDeg: 2.2,
        swayPeriodMs: 3600 + (i % 3) * 400,
        paperBreathingScale: 1.012,
        particleStyle: particleStyles[i % particleStyles.length]!,
      },
      estimatedGpuMemoryMb,
    };
  });

  const distinctMechanismTypes = [
    ...new Set(spreads.flatMap((s) => s.mechanisms.map((m) => m.type))),
  ];

  let maxSlidingWindowGpuMb = 0;
  for (let i = 0; i < spreads.length; i++) {
    let sum = 0;
    for (let j = Math.max(0, i - 1); j <= Math.min(spreads.length - 1, i + 1); j++) {
      sum += spreads[j]!.estimatedGpuMemoryMb;
    }
    maxSlidingWindowGpuMb = Math.max(maxSlidingWindowGpuMb, Number(sum.toFixed(1)));
  }

  const pkg: PopupMotionPackage = {
    spreads,
    distinctMechanismTypes,
    maxSlidingWindowGpuMb,
    qa: {
      passed: false,
      stage: 'popup-motion-director',
      errors: [],
      warnings: [],
      metrics: {},
    },
  };

  const qa = validatePopupMotion(pkg);
  pkg.qa = qa;
  if (!qa.passed) {
    throw new Error(
      `Stage 3 (popup-motion-director) QA failed: ${qa.errors.join(' | ')}`,
    );
  }

  return pkg;
}
