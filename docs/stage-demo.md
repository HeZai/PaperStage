# 立体书开发示例

以下功能属于最初的 WebGL 可行性验证。现版入口为 `/stage/`，运行和测试见[机关书说明](pop-up.md)。另建开发样书时请使用与正式书库不同的标识。

## *Pip's Honey Picnic* (9 Pop-Up Spreads)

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

- **Auto-Read** combines synchronized narration, word highlighting, a repeat-after-me pause and automatic curved page turns.
- **Point & Read** lets readers tap words, 3D hotspots and characters to hear pronunciations and dialogue.
- **Play & Explore** includes listening tasks with flaps, pull tabs, wheels, interactive characters and hints.

## Generating a New Book Locally

PaperStage includes a 5-stage AI book production pipeline (`packages/pipeline`) and 5 standardized Agent Skills (`skills/`) that generate schema-validated 3D pop-up books into `apps/web/public/books/<slug>/` and automatically register them in the stage catalog.

```bash
npm run generate:book -- --theme "Lumi's Lantern Walk" --level "ort-stage-1-plus"
```

## Optional OpenAI Audio & Story Generation

Create a gitignored `.env.local` in the repository root with your OpenAI API key to enable live OpenAI TTS narration, sound effects, and story generation.

```bash
OPENAI_API_KEY=sk-...
```

When `OPENAI_API_KEY` is omitted (or `--offline` is passed), the pipeline uses its offline synthesis and SVG stage assets. The curated library is built separately from the checked-in assets.
