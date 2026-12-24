---
name: popup-motion-director
description: Stage 3 of the PaperStage AI book production pipeline. Assigns diverse parametric pop-up mechanisms (v-fold, parallel-box, flap, pull-tab, wheel, accordion-bridge) with safe 3D coordinates, RGB+Alpha stacked H.264 MP4 character state specs, ambient motion, and enforces the <250 MB 3-spread sliding window GPU memory budget.
---

# Stage 3 — Popup & Motion Director (`popup-motion-director`)

## Purpose
Choreograph each spread's physical paper engineering mechanisms, character animation state machines, and ambient environmental motion while respecting iPad Safari GPU memory limits.

## Entry Points
- **Programmatic**: `runPopupMotionDirector(storyBible, visualAssets)` & `validatePopupMotion(pkg)` in `packages/pipeline/src/stages/popupMotionDirector.ts`

## Input Contract
- `storyBible`: Validated Stage 1 `StoryBible`
- `visualAssets`: Validated Stage 2 `VisualAssetPackage`

## Output Contract (`PopupMotionPackage`)
- `spreads[]`:
  - `mechanisms[]`: Parametric `MechanismSpec` discriminated union entries (`v-fold`, `parallel-box`, `flap`, `pull-tab`, `wheel`, `accordion-bridge`) with valid `unfoldStart < unfoldEnd` and 3D stage coordinates.
  - `characters[]`: `CharacterSpec` entries with `idle`, `action`, and `story-sequence` states using `format: "rgb-alpha-stacked-mp4"`, `codec: "h264"`, `alphaLayout: "top-bottom"`, `fps: 24`.
  - `hotspots[]`: Linked to mechanisms and/or characters on the spread.
  - `ambientMotion`: Gentle sway amplitude, period, paper breathing scale, and particle style.
  - `estimatedGpuMemoryMb`: Per-spread GPU memory estimate.
- `distinctMechanismTypes[]` & `maxSlidingWindowGpuMb`.

## Automated QA Gate (`validatePopupMotion`)
1. **Mechanism diversity**: Books with `>= 6` spreads must showcase all 6 mechanism types; books with `3–5` spreads must include at least 3 distinct types.
2. **3D Coordinate bounds**: Every mechanism and character lies within `x ∈ [-2.5, 2.5]`, `y ∈ [-0.25, 2.2]`, `z ∈ [-1.5, 1.5]`.
3. **Unfold monotonicity**: Every mechanism satisfies `0 <= unfoldStart < unfoldEnd <= 1`.
4. **3-Spread Sliding Window GPU Budget**: For every spread index `i`, the combined GPU footprint of `[i - 1, i, i + 1]` must be strictly `< 250 MB`.
