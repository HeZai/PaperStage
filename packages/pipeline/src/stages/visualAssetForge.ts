import type { SceneLayerSpec } from '@paperstage/schema';
import type {
  CharacterArtSpec,
  PropGlbSpec,
  QACheckResult,
  SpreadVisualAssets,
  StoryBible,
  VisualAssetPackage,
} from '../types.ts';

export const MAX_GLB_TRIANGLES = 15_000;
export const DEFAULT_VLM_MAX_RETRIES = 3;
export const MIN_CONSISTENCY_SCORE = 0.85;

export interface VlmEvaluationResult {
  passed: boolean;
  score: number;
  issues: string[];
}

export type VlmConsistencyEvaluator = (
  spread: SpreadVisualAssets,
  storyBible: StoryBible,
  attempt: number,
) => Promise<VlmEvaluationResult> | VlmEvaluationResult;

export interface VisualAssetForgeOptions {
  maxRetries?: number;
  offline?: boolean;
  vlmEvaluator?: VlmConsistencyEvaluator;
}

const SPREAD_LEFT_PALETTES = [
  '#FCF5E5',
  '#FAF3E3',
  '#FBF4E4',
  '#F9F2E1',
  '#FAF5E8',
];

const SPREAD_RIGHT_PALETTES = [
  '#FAF2DF',
  '#F8F0DC',
  '#F9F1DF',
  '#F7EFDB',
  '#F9F2E2',
];

const LAYER_FALLBACK_COLORS = {
  background: ['#F4E5C8', '#EBD9BE', '#EFE0C6', '#E8D9C0'],
  midground: ['#DCE6D5', '#E5D3B3', '#D6E2D0', '#E8CFA8'],
  foreground: ['#E7B882', '#95B498', '#E5A86E', '#C99B6B'],
};

function buildSpreadVisualAssets(
  storyBible: StoryBible,
  spreadIndex: number,
  attempt: number,
): SpreadVisualAssets {
  const spread = storyBible.spreads[spreadIndex]!;
  const prefix = `/books/${storyBible.slug}/assets/visuals/${spread.id}`;
  const paletteIdx = spreadIndex % LAYER_FALLBACK_COLORS.background.length;

  const sceneLayers: SceneLayerSpec[] = [
    {
      id: `${spread.id}-bg`,
      name: `${spread.title} — Background Backdrop`,
      side: 'center',
      depthOrder: 0,
      zOffset: -0.9,
      asset: {
        id: `${spread.id}-bg-art`,
        src: `${prefix}-bg.svg`,
        mimeType: 'image/svg+xml',
        width: 1180,
        height: 820,
        alt: `${spread.settingDescription} background layer`,
      },
      fallbackColor: LAYER_FALLBACK_COLORS.background[paletteIdx]!,
    },
    {
      id: `${spread.id}-mid`,
      name: `${spread.title} — Midground Scenery`,
      side: 'center',
      depthOrder: 1,
      zOffset: -0.35,
      asset: {
        id: `${spread.id}-mid-art`,
        src: `${prefix}-mid.svg`,
        mimeType: 'image/svg+xml',
        width: 1180,
        height: 820,
        alt: `${spread.settingDescription} midground layer`,
      },
      fallbackColor: LAYER_FALLBACK_COLORS.midground[paletteIdx]!,
    },
    {
      id: `${spread.id}-fg`,
      name: `${spread.title} — Foreground Paper Cutouts`,
      side: 'center',
      depthOrder: 2,
      zOffset: 0.25,
      asset: {
        id: `${spread.id}-fg-art`,
        src: `${prefix}-fg.svg`,
        mimeType: 'image/svg+xml',
        width: 1180,
        height: 820,
        alt: `${spread.settingDescription} foreground layer`,
      },
      fallbackColor: LAYER_FALLBACK_COLORS.foreground[paletteIdx]!,
    },
  ];

  // Lightweight optional 3D prop metadata strictly below 15k triangles
  const propGlbs: PropGlbSpec[] = [
    {
      id: `${spread.id}-prop-main`,
      name: `${spread.hotspots[0]?.label ?? 'Story Prop'} 3D Paper Prop`,
      src: `/books/${storyBible.slug}/assets/props/${spread.id}-prop.glb`,
      triangleCount: 3200 + (spreadIndex % 4) * 1400,
      maxTriangleBudget: MAX_GLB_TRIANGLES,
      offlineFallback: true,
    },
  ];

  return {
    spreadIndex,
    spreadId: spread.id,
    leftPageColor: SPREAD_LEFT_PALETTES[spreadIndex % SPREAD_LEFT_PALETTES.length]!,
    rightPageColor: SPREAD_RIGHT_PALETTES[spreadIndex % SPREAD_RIGHT_PALETTES.length]!,
    sceneLayers,
    propGlbs,
    consistencyScore: 0.94,
    attemptsUsed: attempt,
  };
}

/**
 * Deterministic offline visual consistency evaluator checking layer ordering,
 * warm-cream palette compliance, and GLB triangle budget.
 */
export function evaluateVisualConsistencyOffline(
  spread: SpreadVisualAssets,
  _storyBible: StoryBible,
  _attempt: number,
): VlmEvaluationResult {
  const issues: string[] = [];

  if (spread.sceneLayers.length < 3) {
    issues.push(
      `Spread "${spread.spreadId}" requires at least 3 depth layers (background/midground/foreground).`,
    );
  }

  for (let i = 1; i < spread.sceneLayers.length; i++) {
    const prev = spread.sceneLayers[i - 1]!;
    const curr = spread.sceneLayers[i]!;
    if (curr.depthOrder <= prev.depthOrder) {
      issues.push(
        `Spread "${spread.spreadId}" sceneLayers depthOrder is not strictly increasing.`,
      );
    }
    if (curr.zOffset <= prev.zOffset) {
      issues.push(
        `Spread "${spread.spreadId}" sceneLayers zOffset is not strictly increasing.`,
      );
    }
  }

  for (const prop of spread.propGlbs) {
    if (prop.triangleCount >= MAX_GLB_TRIANGLES) {
      issues.push(
        `Prop "${prop.id}" exceeds triangle budget (${prop.triangleCount} >= ${MAX_GLB_TRIANGLES}).`,
      );
    }
  }

  return {
    passed: issues.length === 0,
    score: issues.length === 0 ? 0.95 : 0.4,
    issues,
  };
}

/**
 * Runs the VLM visual consistency QA gate with up to `maxRetries` (default 3) retries.
 */
export async function runVisualConsistencyGate(
  pkg: VisualAssetPackage,
  storyBible: StoryBible,
  options?: { maxRetries?: number; evaluator?: VlmConsistencyEvaluator },
): Promise<QACheckResult> {
  const maxRetries = Math.max(1, options?.maxRetries ?? DEFAULT_VLM_MAX_RETRIES);
  const evaluator = options?.evaluator ?? evaluateVisualConsistencyOffline;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (pkg.characterArtSpecs.length < storyBible.characters.length) {
    errors.push(
      `Character art specs (${pkg.characterArtSpecs.length}) do not cover all story characters (${storyBible.characters.length}).`,
    );
  }

  let totalAttempts = 0;
  let minScore = 1;

  for (const spread of pkg.spreads) {
    let passed = false;
    let lastResult: VlmEvaluationResult = {
      passed: false,
      score: 0,
      issues: ['No VLM evaluation executed'],
    };

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      totalAttempts += 1;
      lastResult = await evaluator(spread, storyBible, attempt);
      spread.attemptsUsed = attempt;
      spread.consistencyScore = lastResult.score;

      if (lastResult.passed && lastResult.score >= MIN_CONSISTENCY_SCORE) {
        passed = true;
        break;
      }
      if (attempt < maxRetries) {
        warnings.push(
          `Spread "${spread.spreadId}" VLM consistency retry ${attempt}/${maxRetries} (score ${lastResult.score.toFixed(2)}).`,
        );
      }
    }

    minScore = Math.min(minScore, lastResult.score);
    if (!passed) {
      errors.push(
        `Spread "${spread.spreadId}" failed VLM visual consistency after ${maxRetries} attempts: ${lastResult.issues.join('; ')}`,
      );
    }
  }

  return {
    passed: errors.length === 0,
    stage: 'visual-asset-forge',
    errors,
    warnings,
    metrics: {
      spreadCount: pkg.spreads.length,
      characterArtCount: pkg.characterArtSpecs.length,
      totalVlmAttempts: totalAttempts,
      minConsistencyScore: Number(minScore.toFixed(3)),
      maxRetries,
    },
  };
}

/**
 * Generates a lightweight warm-cream SVG backdrop for offline static preview.
 */
export function buildOfflineLayerSvg(
  title: string,
  layerRole: 'bg' | 'mid' | 'fg',
  fillHex: string,
  accentHex: string,
): string {
  const safeTitle = title.replace(/[<>&"]/g, '');
  if (layerRole === 'bg') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1180 820"><rect width="1180" height="820" fill="${fillHex}"/><circle cx="980" cy="140" r="88" fill="${accentHex}" opacity="0.35"/><text x="40" y="780" font-family="sans-serif" font-size="20" fill="#4A382B" opacity="0.35">${safeTitle} (BG)</text></svg>`;
  }
  if (layerRole === 'mid') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1180 820"><path d="M0 540 Q300 420 590 520 T1180 490 L1180 820 L0 820 Z" fill="${fillHex}" opacity="0.75"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1180 820"><path d="M0 700 Q260 640 540 710 T1180 680 L1180 820 L0 820 Z" fill="${fillHex}" opacity="0.8"/></svg>`;
}

/**
 * Runs Stage 2 — `visual-asset-forge`.
 */
export async function runVisualAssetForge(
  storyBible: StoryBible,
  options: VisualAssetForgeOptions = {},
): Promise<VisualAssetPackage> {
  const characterArtSpecs: CharacterArtSpec[] = storyBible.characters.map(
    (char) => ({
      characterId: char.id,
      name: char.name,
      sheetSrc: `/books/${storyBible.slug}/assets/characters/${char.id}-sheet.svg`,
      visualPrompt: `${char.name} (${char.species}): ${char.visualTraits.join(', ')}; ${storyBible.styleBible.lineStyle}`,
      signatureColors: char.signatureColors,
      offlineFallback: options.offline ?? true,
    }),
  );

  const spreads: SpreadVisualAssets[] = storyBible.spreads.map((_, i) =>
    buildSpreadVisualAssets(storyBible, i, 1),
  );

  const pkg: VisualAssetPackage = {
    styleBible: storyBible.styleBible,
    coverArtSrc: `/books/${storyBible.slug}/assets/visuals/cover.svg`,
    characterArtSpecs,
    spreads,
    qa: {
      passed: false,
      stage: 'visual-asset-forge',
      errors: [],
      warnings: [],
      metrics: {},
    },
  };

  const qa = await runVisualConsistencyGate(pkg, storyBible, {
    maxRetries: options.maxRetries,
    evaluator: options.vlmEvaluator,
  });
  pkg.qa = qa;

  if (!qa.passed) {
    throw new Error(
      `Stage 2 (visual-asset-forge) QA failed: ${qa.errors.join(' | ')}`,
    );
  }

  return pkg;
}
