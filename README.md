# PaperStage

PaperStage is a 3D interactive pop-up picture book web application designed for 5–7 year-old English learners and iPad landscape parent-child co-reading, featuring a warm healing cream aesthetic, real 3D curved page turns, parametric pop-up mechanisms, and an AI-ready book manifest contract.

## Workspace Layout

```text
PaperStage/
├── packages/
│   └── schema/       # @paperstage/schema — Strict Zod BookManifest contract & types
├── apps/
│   └── web/          # @paperstage/web — Vite + React 19 + R3F 3D pop-up book player
└── .github/
    └── workflows/
        └── ci.yml    # Typecheck, Vitest unit tests, and production Vite build
```

## Key Features (PR-1)

- **Core Data Contract (`@paperstage/schema`)**: Strict Zod schemas and TypeScript types for `BookManifest`, `SpreadSpec`, `MechanismSpec` (discriminated union of `v-fold`, `parallel-box`, `flap`, `pull-tab`, `wheel`, `accordion-bridge`), `CharacterSpec` (supporting `idle`, `action`, `story-sequence` states with RGB+Alpha stacked H.264 MP4 assets), `TimelineSpec`, and `InteractiveTaskSpec`.
- **Real 3D Curved Page-Turn Prototype**: Subdivided cardstock `CurvedPageMesh` deformed along a smooth 3D arc driven by `turnProgress ∈ [0, 1]` with physical thickness, front/back textures, pointer/touch drag turning, keyboard/button navigation, and parametric pop-up fold/unfold synchronization.
- **iPad Landscape Co-Reading Layout**: Optimized for 4:3 (`1024×768`) and 16:10 (`1180×820`) viewports with safe-area insets, child-friendly touch targets, Cover "Open Book" gesture (unlocking Web Audio API on iPad Safari), reading mode switcher shell, and English sentence word pills.
- **3-Spread Sliding Window Memory Management**: Deterministic `[current - 1, current, current + 1]` window that mounts only active spreads and explicitly invokes `.dispose()` on geometries, materials, and textures when spreads leave the window.

## Development Commands

```bash
npm install
npm run dev        # Start Vite dev server for @paperstage/web
npm run typecheck  # Strict tsc --noEmit across all workspaces
npm test           # Run Vitest unit tests across all workspaces
npm run build      # Build production bundle
```
