---
name: story-pedagogy-author
description: Stage 1 of the PaperStage AI book production pipeline. Authors an ORT-graded StoryBible (character visual anchors, style bible, 1-2 sentences/spread, 3-7 words/sentence, repeated core patterns, hotspots, and interactive tasks) for 5-7 year-old English learners.
---

# Stage 1 — Story & Pedagogy Author (`story-pedagogy-author`)

## Purpose
Transform a story theme and English proficiency target into a pedagogically sound `story-bible.json` tailored for 5–7 year-old English learners and iPad landscape parent-child co-reading.

## Entry Points
- **Programmatic**: `runStoryPedagogyAuthor(input)` & `validateStoryBible(bible)` in `packages/pipeline/src/stages/storyPedagogyAuthor.ts`
- **Local CLI**: `npm run generate:book -- --theme "Pip's Honey Picnic" --level "ort-stage-1-plus" --spreads 9 --offline`

## Input Contract
```json
{
  "theme": "Pip's Honey Picnic",
  "englishLevel": "ort-stage-1-plus",
  "targetAge": "5-7",
  "spreadCount": 9,
  "slug": "pips-honey-picnic",
  "offline": false
}
```

## Output Contract (`story-bible.json`)
- `schemaVersion`: `"1.0.0"`
- `slug`, `title`, `subtitle`, `author`, `illustrator`
- `englishLevel`: `{ ortStage: 1..9, cefr: "Pre-A1" | "A1" | "A2", lexileRange }`
- `targetAge`: `{ min: 5, max: 7 }`
- `corePattern`: Reusable syntactic pattern repeated across spreads (e.g., `"Pip sees"`).
- `styleBible`: Warm healing cream aesthetic (`#FAF5EB` / `#FBF5E8`, `#E5954E`, `#6F9272`, `#4A382B`), paper grain, lighting direction, line style, camera framing.
- `characters[]`: Visual anchors (`id`, `name`, `species`, `visualTraits`, `signatureColors`, `voicePersona`, `defaultScale`).
- `spreads[]`: Ordered spreads containing `arcPhase` (`opening` | `rising-action` | `climax` | `resolution`), `sentences[]` with `targetVocabulary[]`, `characterIds[]`, `hotspots[]`, `interactiveTask`, `suggestedMechanismTypes[]`, and soundscape metadata.

## Automated QA Gate (`validateStoryBible`)
1. **Sentence count per spread**: Strictly `1–2` sentences per spread.
2. **Word count per sentence**: Strictly `3–7` words per sentence.
3. **Core pattern repetition**: Core pattern appears `>= 4` times across the book (for books with `>= 4` spreads).
4. **Story arc completeness**: Covers `opening`, `rising-action`, `climax`, and `resolution`.
5. **Interactive completeness**: Every spread includes at least one hotspot and a non-empty interactive task prompt.

## Online & Offline Fallback Policy
- When `OPENAI_API_KEY` is configured in `.env.local` or local environment variables (and `--offline` / `--dry-run` is not set), optionally invokes `OPENAI_STORY_MODEL` (default `gpt-4o-mini`) and validates the response with `validateStoryBible`.
- When offline or when `OPENAI_API_KEY` is unset, deterministically generates a rich 9-spread *Pip's Honey Picnic* StoryBible or a generic theme template with zero network calls.
- Never hardcode, commit, or log API keys.
