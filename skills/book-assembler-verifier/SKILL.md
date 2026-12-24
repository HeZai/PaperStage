---
name: book-assembler-verifier
description: Stage 5 of the PaperStage AI book production pipeline. Assembles the final BookManifest into apps/web/public/books/<slug>/book.json, updates apps/web/public/books/index.json, validates strictly via parseBookManifest from @paperstage/schema, verifies all assets, and exports an iPad landscape (1180x820) verification-report.json.
---

# Stage 5 — Book Assembler & Verifier (`book-assembler-verifier`)

## Purpose
Compile outputs from Stages 1–4 into a production-ready PaperStage book bundle, validate it strictly against `@paperstage/schema`, update the local bookshelf catalog, and emit an iPad landscape verification report.

## Entry Points
- **Programmatic**: `runBookAssemblerVerifier(input)`, `assembleBookManifest(...)`, & `buildIpadLandscapeVerificationReport(...)` in `packages/pipeline/src/stages/bookAssemblerVerifier.ts`
- **End-to-End Local CLI**:
  ```bash
  npm run generate:book -- --theme "Pip's Honey Picnic" --level "ort-stage-1-plus" --spreads 9 --slug "pips-honey-picnic" --offline
  ```

## Output Artifacts (`apps/web/public/books/<slug>/`)
- `book.json`: Strictly validated `BookManifest` (`schemaVersion: "1.0.0"`).
- `story-bible.json`: Stage 1 pedagogical blueprint.
- `verification-report.json`: Full 5-stage QA summary + iPad landscape (`1180×820`) viewport verification checklist.
- `assets/visuals/*.svg`: Layered backdrop and cover assets.
- `assets/audio/*.wav`: Narration, vocabulary, prompt, Foley SFX, and BGM audio files.
- `apps/web/public/books/index.json`: Upserted bookshelf catalog consumed dynamically by `@paperstage/web`.

## Automated QA Gate
1. **Strict Schema Validation**: Passes `parseBookManifest(rawManifest)` from `@paperstage/schema` with zero Zod errors.
2. **Asset Integrity**: Verifies every referenced cover, scene layer, and audio track exists on disk (or carries a valid procedural fallback for stacked MP4 character videos / GLB props).
3. **iPad Landscape (`1180×820`) Readiness**: Confirms safe-area compliance, `>= 44px` touch targets, cover CTA readiness, 3-spread sliding window GPU budget `< 250 MB`, and all 5 stage QA gates passing.

## Local Workflow Constraint
Book generation is strictly a **local CLI workflow**. Do **not** add GitHub Actions workflows for automated book generation; commit and push verified `apps/web/public/books/<slug>/` outputs normally.
