# Little Fox Library · PaperStage

[Open the library](https://little-fox-books.yhwyym364156.chatgpt.site/) · [Inside a pop-up](docs/little-fox-popups.md) · [Per-book checks](docs/regression.md) · [Pip’s Honey Picnic](docs/pop-up.md)

Each of the 50 original books opens as a Three.js pop-up. Across 360 story pages, touch a character, tap a second object or pull the red tab. Watch the layers fold into the binding as the next scene opens. All reading controls, stories, clues, definitions and quizzes are in English.

| Shelf | Suggested ages | Books | Pages per book |
| --- | --- | ---: | ---: |
| First stories | 2–3 | 10 | 6 |
| Read together | 4–5 | 10 | 6 |
| Beginning readers | 6–7 | 10 | 6 |
| Growing readers | 8–9 | 10 | 9 |
| Independent readers | 10–12 | 10 | 9 |

## Read and play

- Press `/` to search by title, topic, age, grade or vocabulary. Combine the five levels and seven topics. Copy the current URL to share a filter or a book, for example [The Last Ferry](https://little-fox-books.yhwyym364156.chatgpt.site/#read/the-last-ferry).
- Read the prompt below the illustration. Try **Hint**, then **Show me** to locate a moving part. Tap it or pull the tab down to earn a star. The second piece has its own action. Use Tab and Enter or Space to play from a keyboard.
- **Close-up** brings the painting closer and keeps both interactions. The magnifier opens the full illustration. Swipe, select a page dot or use the left and right arrows to turn a page. Press Escape to return to the shelf.
- Play a line, tap a voiced word or choose **Read aloud**. Open the word card for its meaning and try the word game. Each story ends with a question.
- Favorites, reading position, stars, shelf layout and sound preferences stay in this browser. Music is opt-in. Existing progress survives the upgrade. Reading works when local storage is unavailable.

The main edition contains **354 narrated pages**. The six pages of *Grumpy Little Train* use timed shared reading with **Auto turn**. Its [other stage edition](https://little-fox-books.yhwyym364156.chatgpt.site/stage/?book=grumpy-little-train) includes recorded narration. Of 6,837 word positions in the original texts, 6,562 have separate pronunciation clips. The other 275 positions, including 13 focus words, remain readable without a play control. Highlight timing and pronunciation of names may vary slightly.

The additional stage shelf at `/stage/` includes *Pip’s Honey Picnic* and ten separately voiced adaptations of First stories. Links such as `/stage/?book=the-last-ferry` resolve to the regular library edition when there is no separate stage edition. The 50 originals are all directly accessible at `/#read/<slug>`.

## Run locally

Use Node.js 22.18+ on the 22.x line or Node.js 24+, with npm. The build reads TypeScript files directly.

```sh
npm ci
npm run build
npm run preview
```

Visit the URL printed by Vite. For development use `npm run dev`. For the production HTTP server use `npm start` after building. No account, API key or external generation service is needed to read the books. The repository includes the published data.

## Graphics and offline reading

The reader raises three cut layers from each original painting. A perspective camera, a curved sheet, a cloth binding and movable paper hinges share the same WebGL 2 renderer. The book stays visible while the next image decodes. Devices using software WebGL receive a smaller buffer and stop drawing after motion settles. If WebGL cannot start or is lost, the page retains its picture, touch targets, pull control, audio and navigation. A dismissible notice describes the detected mode and how to enable acceleration. The reader respects reduced motion.

The web edition lives in `apps/web/dist/`. Serve that directory at the root of an HTTPS origin, or on localhost. Keep the `/stage/`, `/manifest.webmanifest` and `/sw.js` paths and their correct MIME types. The 50-book library uses about 74.2 MB before browser storage overhead. The additional stage editions are served separately and are outside the library cache.

1. Open the offline panel and keep the library open until **50 / 50** are saved. A book opened while saving gets priority. Saving can resume after a pause or interruption.
2. Install through the browser menu if desired. On iOS, use Safari’s **Add to Home Screen**. Check the saved count from the installed app before disconnecting.
3. While offline, the shelf lists fully saved books. Updates verify the saved collection before activation. Close older windows to finish an update.

For a single-file copy of all 50, run `npm run build:offline` and open `dist/offline/index.html`. The separate file `dist/PaperStage.html` contains Pip’s story. For a local copy of the whole web edition, keep `LittleFox-Web.zip` beside `LittleFox-Start.py` (a copy of [the local server](scripts/serve_library.py)), run `python3 LittleFox-Start.py` and open [127.0.0.1:58250](http://127.0.0.1:58250/). The server reads the archive without extracting it and listens only on loopback. Use Ctrl+C to stop it. On Windows use `py -3` in place of `python3`.

## Build and verify

Changes to story inputs, audio indexes or cut paths require `npm run library:publish` before building. The publisher checks sources, produces the English catalog and packs repeated fields. The build verifies every manifest, writes integrity hashes and copies only the required media. The shelf loads the reader and the WebGL module on demand.

Use a current Chromium or Google Chrome installation. For a nonstandard executable set both `CHROMIUM_PATH` and `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. The Playwright runner also supports its own `npx playwright install --with-deps chromium`. Let performance tests run without other graphics workloads.

```sh
npm run typecheck
npm test
npm run test:pwa:worker
npm run build
npm run test:size
npx playwright test
npm run test:scenes
npm run test:shelf
npm run test:books -- --report
npm run test:words
npm run test:sound
npm run test:landscape
npm run test:autoplay
npm run test:keyboard
npm run test:pwa
npm run test:pwa:updates
npm run test:three
npm run test:three:library
npm run build:offline
npm run test:scenes -- --offline=dist/offline/index.html
npm run test:three -- --offline=dist/offline/index.html
npm run test:books -- --offline=dist/offline/index.html
```

| Evidence | What it checks |
| --- | --- |
| `test:scenes` | Real WebGL pixels for 360 pages × two views × three poses. Touch both pieces in each view, check return to rest, draw and texture counts and release on exit. Exercise 620 bound turns, tap early and compare each returning picture to its first appearance. Both editions use the same references and write `dist/scene-checks.json` or `dist/scene-offline-checks.json`. |
| `test:books` | Run each story on tablet and phone without WebGL. Check reading, clues, pull controls, pictures, audio, cards, games, quizzes and recovery. Only the full production run with `--report` writes [the ledger](docs/regression.md) and per-book reports. |
| `test:three`, `test:three:library` | Check the close-up sheet mesh, its two faces and interruptions. Exercise 620 manual turns in both directions across the full saved collection. |
| Playwright specs | Cover pop-up opening, drag and cancel, reduced motion, loss of context and narrow screens. Measure live frame intervals for two interactions and a turn on phone and tablet. Also exercise the voiced stage adaptations and Pip’s individual mechanisms. |
| PWA, offline and interaction suites | Check saving and updating with interrupted connections, cold starts, the standalone file, shelf filters, keyboard access, landscape reading, continuous playback, word audio and sound controls. |

See [CI](.github/workflows/ci.yml) for the independent jobs and [the visual reference guide](docs/little-fox-popups.md#visual-regression) before approving a changed frame.

## Source material

The original artwork and audio stay local. The published books use one interior illustration as the jacket, 360 page illustrations, English recordings and the existing music and sound effects. The 18 shared pronunciation banks avoid duplicate recordings. [Third-party notices](THIRD_PARTY_NOTICES.txt) include the Latin fonts Nunito and Caprasimo.

The original editorial manuscripts, covers and pronunciation references remain available to the archival print and e-book tools. These inputs are outside the published English editions. See [archival export commands](docs/archival-editions.md).
