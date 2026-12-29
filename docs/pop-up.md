# The PaperStage editions

[The main library](../README.md) has 50 English pop-ups. This guide covers the extra reader served at `/stage/`. Choose **Bookshelf** on its cover to open one of the ten narrated First stories adaptations or return to the main library. A library link without a separate stage adaptation opens the original pop-up.

The stage reader opens on *Pip’s Honey Picnic*, a nine-scene story about a bear, a kitten and a honeybee. The repository also contains an earlier export of the same story. Both editions have their own browser tests and share one bookshelf entry.

## Run the reader

Use Node.js 22.18 or later and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open `/stage/` at the local URL printed by Vite. The reader uses local artwork, fonts, sound effects and English recordings. Reading the included story requires no API key.

| Action | Result |
| --- | --- |
| Tap a moving piece or use Tab and Enter or Space | Operate an insert, hear a character or discover a hidden object |
| Drag a flap, pull a tab or trace a circle around a dial | Control the travel directly, then release to settle |
| Swipe across bare paper, use the arrows or press ← and → | Turn a sheet, with the option to pull it back before release |
| Tap a page dot | Go directly to a scene |
| Tap the book icon in the upper left | Return to the cover and keep your place in this session |
| Finish the last page and reopen | Begin a fresh playthrough |

**Play & Explore** starts with a spoken task. Look for a gold ring, and tap the prompt to hear it again. **Point & Read** lets you hear individual words and characters. **Auto-Read** highlights the words, performs the paper actions, pauses for a repetition and turns the page. Use the replay button to repeat a scene. Leaving Auto-Read restores the pieces you positioned by hand. The reader honours reduced motion and pauses narration while the tab is hidden.

## Scenes

| Spread | Try this |
| --- | --- |
| Wake Up | Open the shutters, wake Pip and find the sun. |
| Pack the Basket | Open the refrigerator and watch the apple land in the basket. |
| Uh-Oh! Empty Jar | Tip the shelf and spin the six-stop expression dial. |
| Follow the Bee | Slide the tab to guide the friends through the flower arch. |
| Across the Stream | Tap the stone to unfold the bridge. Watch the landing and splash. |
| Hide & Seek | Lift the two flowers to uncover Buzzy and a ladybug. |
| Too High! | Lift Pip towards the hive and watch the honey drip. |
| Picnic Feast | Raise the picnic table and unfurl the flags. |
| Sweet Good Night | Turn the sun behind the hills to reveal the moon and fireflies. |

## Builds

```sh
npm run build
npm run preview
```

The web build lives in `apps/web/dist/`. Serve its contents at the root of a static site. The same build writes `dist/PaperStage.html`, a standalone reader containing the printing worker, book data, images, fonts, recordings and third-party notices. Open it in a browser that allows local scripts and blob workers. To rebuild only this file, use `npm run build:stage:offline`.

## Graphics and recovery

If hardware acceleration is off or unavailable, a dismissible notice explains what the reader is using. Choose **How to enable** for browser instructions. Browsers do not expose a universal settings flag. The reader checks for a WebGL performance caveat and known software renderer names when the browser supplies them.

When WebGL 2 cannot start or its context is lost, the current spread opens in picture mode. The supplied book uses a pair of stills for each task. Tap the picture, use the word and narration buttons or turn the page. This mode keeps reading progress without running a second 3D engine. Reload after enabling graphics acceleration to restore 3D.

## Scene construction

- `apps/web/src/engine/paper/scenes.ts` selects a scene by chapter and cast. The individual builders in `indoors.ts`, `outdoors.ts`, `celebration.ts` and `adventure.ts` place the hinges, cutouts, moving props and interaction anchors.
- `printRun.ts` and `press.worker.ts` prepare trimmed faces and die-cut meshes. `diorama.ts` and `volume.ts` animate them with Three.js groups, separate front and back surfaces, curved leaves and a cloth binding.
- `display.ts` starts one Three.js WebGL 2 renderer. Software WebGL uses the same scenes with a smaller drawing buffer and painted contact shadows. It stops drawing after interactions settle.
- `theatre.ts` keeps at most three assembled scenes. The stage exposes the selected renderer, worker mode, resident count, draw count, triangles and estimated artwork bytes as data attributes. The byte estimate covers geometry, textures and mipmaps. Browser caches, framebuffers, raw source images and driver allocations are outside this estimate.
- `engine/timeline/` coordinates recorded lines, word timings and motion cues. `data/voiceClips.json` indexes the short utterances. For a generated story without matching recordings, local browser speech support determines the available voice.

## Check the pop-up editions

```sh
npx playwright install --with-deps chromium
npm run test:all
```

This check runs strict TypeScript checks, Vitest, the production builds, Playwright, size checks and the library scene and reading suites. For the complete offline and interaction matrix see [CI](../.github/workflows/ci.yml). The browser tests serve the built reader on port 4174 by default. Use `E2E_PORT` to change it or `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to choose a specific Chromium build.

| Command | Coverage |
| --- | --- |
| `npm test` | Schema, book generation, paper geometry, gestures, timing, reading modes and audio |
| `npm run test:e2e` | Build, run through the catalog and test interaction, narration, offline playback, responsive layout and rendering |
| `npm run test:regression` | Run Vitest and the browser cases tagged `@regression` |
| `npx playwright test e2e/animation.spec.ts` | Check timed poses against an existing web build |
| `npx playwright test e2e/rendering.spec.ts` | Check WebGL pixels, resource limits, recovery, slow artwork and frame intervals |

`e2e/library.ts` checks the bundled pop-up, its legacy export and each non-library entry in `apps/web/public/books/index.json`. The tests also assemble a separate woodland story in memory. Visual tests control which quality setting the browser reports while still drawing in WebGL. The frame timing check uses the actual renderer reported by the host. The baselines under `e2e/__screenshots__/` include both states of each task, held page turns, mechanism travel and timed action beats. On failure, inspect the image diffs and the Playwright trace in `test-results/`. Review the art and changes in the target browser before accepting new baselines.

```sh
npx playwright test e2e/library.spec.ts e2e/motion.spec.ts e2e/animation.spec.ts e2e/rendering.spec.ts --update-snapshots all
```

## Add a book

```sh
npm run generate:book -- --theme "Lumi's Little Treasures" --spreads 9 --offline --dry-run
```

The dry run checks the five pipeline stages without writing a book. Omit `--dry-run` to create a new edition under `apps/web/public/books/<slug>/` and register it on the shelf. Use a unique `--slug` to keep previous editions. The offline pipeline generates deterministic story data and placeholder assets. The reader pairs known chapters with their illustrated stage directions and provides a shared layout for other chapters. Add a scene builder and atlas entries for new bespoke artwork, then run the full checks and review the new book’s screenshots.
