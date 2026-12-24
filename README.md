# PaperStage

PaperStage is a 3D interactive pop-up picture book web application designed for 5–7 year-old English learners and iPad landscape parent-child co-reading, featuring a warm healing cream aesthetic, real 3D curved page turns, parametric pop-up mechanisms, and an AI-ready book manifest contract.

## Workspace Layout

```text
PaperStage/
├── packages/
│   ├── schema/       # @paperstage/schema — Strict Zod BookManifest contract & types
│   └── pipeline/     # @paperstage/pipeline — 5-Stage AI Book Production Pipeline & Local CLI
├── skills/           # 5 Standardized Agent Skills (SKILL.md) for each pipeline stage
├── apps/
│   └── web/          # @paperstage/web — Vite + React 19 + R3F 3D pop-up book player
└── .github/
    └── workflows/
        └── ci.yml    # Typecheck, Vitest unit tests, and production Vite build
```

## AI Book Production Pipeline (Local CLI)

Generate a complete 9-spread pop-up picture book locally (writing `apps/web/public/books/<slug>/book.json` and updating `apps/web/public/books/index.json`):

```bash
# Deterministic offline mode (zero API keys required)
npm run generate:book -- --theme "Pip's Honey Picnic" --level "ort-stage-1-plus" --spreads 9 --slug "pips-honey-picnic-ai" --offline

# Online mode with OpenAI Speech, SFX & Music models (copy .env.example to .env.local first)
cp .env.example .env.local
npm run generate:book -- --theme "Lumi's Lantern Walk" --level "ort-stage-2" --spreads 9
```

> **Note:** Book generation is strictly a local CLI workflow (no GitHub Actions generation workflow). Never commit `.env.local` or real API keys.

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
