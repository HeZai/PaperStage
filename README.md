# PaperStage

**PaperStage** is a 3D interactive pop-up picture book web application designed for 5–7 year-old English learners (ORT Stage 1+/2) and iPad landscape parent-child co-reading, featuring a warm healing cream aesthetic, real 3D curved page turns, 6 parametric pop-up mechanisms, living animated characters, and a 5-stage local AI book production pipeline.

## Quick Start

```bash
npm install
npm run dev
```

Open the local Vite URL in your browser (optimized for iPad landscape `1180×820` and `1024×768`) to immediately experience the complete 9-spread flagship book ***Pip's Honey Picnic***.

## Flagship Book: *Pip's Honey Picnic* (9 Pop-Up Spreads)

1. **Wake Up** *(Warm Bear Bedroom)* — Flap sunny window + V-Fold cozy bed · *"Good morning, Pip! Look at the sun."*
2. **Pack the Basket** *(Cream Wood Kitchen)* — Parallel Box cabinets + Flap peek-a-boo fridge · *"I have an apple. I have some bread."*
3. **Uh-Oh! Empty Jar** *(Snack Pantry)* — Wheel expression dial + V-Fold tilted pantry shelf · *"Oh no! Where is the honey?"*
4. **Follow the Bee** *(Flower Garden Gate)* — Pull-Tab garden path + Parallel Box floral arch · *"Look! A little bee. Follow the bee!"*
5. **Across the Stream** *(Babbling Brook)* — Accordion Bridge + Parallel Box stream banks · *"Jump, Pip, jump! Hop, Momo, hop!"*
6. **Hide & Seek** *(Giant Cream Flower Field)* — Flap blooming flower petals + V-Fold meadow blooms · *"Where is the bee? Is it in the flower?"*
7. **Too High!** *(Towering Honey Tree)* — V-Fold towering honey tree + Pull-Tab vertical climb slider · *"Look up! Honey in the tree! Uh-oh, too high!"*
8. **Picnic Feast** *(Sunny Picnic Meadow)* — Parallel Box feast table + V-Fold festive bunting arch · *"Thank you, bee! Let's share the honey!"*
9. **Sweet Good Night** *(Golden Sunset Hillside)* — Wheel sunset dial + Parallel Box layered sunset hills + twilight fireflies · *"Yum, yum! Happy Pip! Good night, sun."*

## 3 Reading Modes

- **Auto-Read**: Smooth camera push-ins, synchronized narration & word-level golden karaoke highlighting, 1.5s repeat-after-me pause, and automatic curved page turns.
- **Point & Read**: Tap any English word pill, 3D hotspot, or character (with alpha-pixel hit-testing) to hear clear pronunciation, warm character dialogue, and playful animations.
- **Play & Explore** *(Interactive Task)*: Hands-on English listening tasks (open flaps, pull tabs, spin wheels, tap characters/objects) with zero-frustration golden hints and celebration stars.

## Generating a New Book Locally

PaperStage includes a 5-stage AI book production pipeline (`packages/pipeline`) and 5 standardized Agent Skills (`skills/`) that generate schema-validated 3D pop-up books into `apps/web/public/books/<slug>/` and automatically register them on the bookshelf:

```bash
npm run generate:book -- --theme "Lumi's Lantern Walk" --level "ort-stage-1-plus"
```

### Optional OpenAI Audio & Story Generation

Create a gitignored `.env.local` in the repository root with your OpenAI API key to enable live OpenAI TTS narration, sound effects, and story generation:

```bash
OPENAI_API_KEY=sk-...
```

When `OPENAI_API_KEY` is omitted (or `--offline` is passed), the pipeline automatically falls back to deterministic offline synthesis (valid PCM WAV narration/SFX/BGM and warm cardstock SVG layers), passing all 5 stage QA gates and staying well under the 250 MB 3-spread sliding window GPU budget.

## Development & Verification Commands

```bash
npm run typecheck  # Strict tsc --noEmit across @paperstage/schema, @paperstage/pipeline, @paperstage/web
npm test           # Run all Vitest unit & integration tests
npm run build      # Production Vite build
```
