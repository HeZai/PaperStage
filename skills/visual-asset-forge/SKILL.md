---
name: visual-asset-forge
description: Stage 2 of the PaperStage AI book production pipeline. Generates Style Bible metadata, layered background/midground/foreground spread art manifests, character art specs, lightweight GLB prop metadata (<15k tris), and runs the VLM visual consistency QA gate with up to 3 retries.
---

# Stage 2 — Visual Asset Forge (`visual-asset-forge`)

## Purpose
Convert `story-bible.json` into a cohesive, warm-healing-cream visual asset package ready for 3D pop-up staging and offline static preview.

## Entry Points
- **Programmatic**: `runVisualAssetForge(storyBible, options)` & `runVisualConsistencyGate(pkg, storyBible, options)` in `packages/pipeline/src/stages/visualAssetForge.ts`

## Input Contract
- `storyBible`: Validated Stage 1 `StoryBible`
- `options`: `{ maxRetries?: number (default 3), offline?: boolean, vlmEvaluator?: VlmConsistencyEvaluator }`

## Output Contract (`VisualAssetPackage`)
- `styleBible`: Inherited and locked visual style specification.
- `coverArtSrc`: Relative public path `/books/<slug>/assets/visuals/cover.svg`.
- `characterArtSpecs[]`: One character sheet spec per `CharacterAnchor` with consistent `signatureColors` and `visualPrompt`.
- `spreads[]`:
  - `leftPageColor`, `rightPageColor`: Warm cream cardstock hex tones.
  - `sceneLayers[]`: Strictly ordered `background` (`depthOrder: 0, zOffset: -0.9`), `midground` (`depthOrder: 1, zOffset: -0.35`), and `foreground` (`depthOrder: 2, zOffset: 0.25`) layers with `fallbackColor` and SVG/art `asset` refs.
  - `propGlbs[]`: Optional lightweight 3D prop metadata strictly under `15,000` triangles.
  - `consistencyScore` & `attemptsUsed`.

## Automated QA Gate (`runVisualConsistencyGate`)
1. **Character coverage**: Every character anchor in `StoryBible` has a corresponding `CharacterArtSpec`.
2. **Depth layer ordering**: Every spread has `>= 3` layers with strictly increasing `depthOrder` and `zOffset`.
3. **GLB triangle budget**: Every `.glb` prop has `triangleCount < 15,000`.
4. **VLM Consistency Score & Retry Budget**: Evaluates each spread up to `maxRetries = 3` attempts, requiring `score >= 0.85` (using pluggable VLM evaluator or deterministic offline checker). Fails stage if any spread cannot pass within 3 attempts.
