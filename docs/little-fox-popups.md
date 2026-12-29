# How the 50 books fold

Open [Bear Borrows the Moon](https://little-fox-books.yhwyym364156.chatgpt.site/#read/bear-borrows-the-moon). On the second page, touch the moon. Now tap Bear. The two cuts respond in different ways. Dragging the red tab controls the first part of the motion. Let go and the hinge settles. Change the view to see the same two pieces against the full painting.

The original books use the main reader. The ten additional narrated adaptations and *Pip’s Honey Picnic* have their own [stage reader](pop-up.md).

## Author a page

Each file in [the pop-up sources](../content/popups/) has an English jacket description, an interior page selected for its cover, a quiz and a `pages` array in story order. The manuscript supplies the original English passage, illustration description and focus word. The publisher reads only the required fields. It validates the existing recording index before writing `book.json`.

| Field | How to choose it |
| --- | --- |
| `cut`, `motion` | Trace the part that answers the question and choose its action. Follow ears, fingers, knots and openings that define the object. |
| `layer`, `partner`, `partnerLabel` | Give a second subject a separate action and an accessible name. A tap on it should be interesting even before the main discovery. |
| `foreground` | Trace part of the near scenery, such as the bank of the river, the blanket or a branch. Keep both grips in view at the extremes of travel. |
| `question`, `hint`, `feedback`, `gloss` | Write a short invitation, a more specific clue, an observation that rewards the discovery and a definition suited to this story. |
| `effect`, `at` | Choose a detail from the scene and its point of origin. Steam rises, splashes arc back down and circles spread across water. |

Contours are lists of alternating x and y positions in thousandths of the picture, starting at the upper left. The last point joins back to the first. Keep each outline simple, without crossings or duplicate consecutive vertices. The renderer finds a grip inside each shape. It projects this point through the live camera for keyboard focus, hints and the touch target.

Three examples of how the same mechanisms tell different stories follow.

| Story | First interaction | Second interaction |
| --- | --- | --- |
| *The Last Ferry*, page 1 | Guide the boat toward the bridge and watch the ripples | Stir the pink flowers on the dock |
| *An Indigo Garden*, page 1 | Roll the ball of thread | Lift the waiting hand |
| *When the Lanterns Swim*, page 2 | Tug the knot | Tilt Grandma’s head as she watches |

## Decisions behind the scene

| Problem | Choice in this edition | Alternative and where it would help |
| --- | --- | --- |
| Redrawing a figure can change its expression or brushwork | Share the original painting between a recessed backing and three individually outlined pieces. Add cut edges, hinges and shadows. | A separately drawn reverse or hidden object is worthwhile on a flap that tells a new part of the story, provided the artist supplies the missing art. |
| Lifting a subject can leave a duplicate behind | Fill the recess from nearby colors, retain the line of the cut and adjust travel near the edge of the print. | A hand-painted clean background would help a large figure with a long journey. A full replacement painting for every spread would increase both storage and review work. |
| The binding can compete with the painting | Pick the binding color from the book, the endpaper wash from the page and the small margin ornament from the effect. Keep a common red tab. | A different case design per series would work where original covers share a visual identity. |
| A short phone viewport can obscure the lower mechanism | Put controls beside the picture in landscape, keep the text scrollable and provide a close-up view. | A full-screen stage is useful for projection. It would separate early readers from the sentence and word card on phones. |
| A foreground object can cover its neighbor during a gesture | Sample moving geometry from five viewing directions. Move the paper, project the grip and raycast the visible cards. Keep 44 CSS pixel controls. | A fixed rectangular hotspot is simple for a still illustration but can miss a tilted or crescent-shaped piece. |
| Repeated taps can jerk the paper back to its starting position | Resume from the held fraction and blend from an interrupted pose. Let the other card respond slightly later. | A full physics solver adds variability. Explicit springs keep the end pose reproducible for a paper hinge. |
| Turning while the next scan loads can flash a flat image | Keep the last composited frame and decode just the next page in advance. Fold the current print down before the leaf turns. | Keeping every page in GPU memory could make random jumps faster in a short demo. For long reading sessions, reuse the binding and dispose of previous geometry. |
| A reader can pull the tab before the new scene is visible | Check the visibility of the incoming paper for taps, keys and pulls. A press that began during the fold cannot grant a star on release. | A fixed delay can work for a timed demo. A visibility check also covers slow image loads, interrupted turns and reduced motion. |
| A shader can fail to link while the controls still appear to work | Handle the shader error directly in both readers and keep the book playable in picture mode. | A fresh context might help after a temporary driver failure. Try it on the next book opening to avoid a loop of failed compilations. |
| Graphics availability differs between browsers | Use one WebGL renderer. Reduce the drawing buffer and stop idle rendering on software drivers. On loss of WebGL, keep the existing picture and controls and give a clear notice. | A second animated renderer would require duplicate artwork, behavior and tests. The still picture is sufficient for reading and recovery. |
| Legacy jackets contain lettering | Use a characteristic interior image with an English title set separately. The small sign on page six of *An Indigo Garden* gets the same gilt inlay in every view. | New hand-lettered English covers would be appropriate for a later print run. Keeping title text live helps search, screen readers and scaling. |

## Runtime

- [PictureSearch](../apps/web/src/library/PictureSearch.tsx) owns one context per open book, pointer capture, the original image, the keyboard buttons, hints and zoom.
- [Theatre](../apps/web/src/library/popup/theatre.ts) handles projection, picking and frame scheduling. On software drivers, the buffer uses up to 120,000 pixels during a turn or action and returns to 225,000 at rest. Hardware acceleration keeps the 1,600,000-pixel limit throughout. The renderer requests no frames while hidden. Idle motion fades away on hardware and stays off on software.
- [PopUp](../apps/web/src/library/popup/popUp.ts) reuses the bound [volume](../apps/web/src/engine/paper/volume.ts). Its panel rises from the crease. Each sheet uses the incoming scan’s aspect ratio.
- [Paper](../apps/web/src/library/popup/paper.ts), [motion](../apps/web/src/library/popup/motion.ts) and [accents](../apps/web/src/library/popup/accents.ts) assemble the three cut pieces, apply rigid motion and draw one batch of small paper accents. The library shares 17 motion types and 19 effects across 360 individual compositions.

## Visual regression

Run `npm run build`, then `npm run test:scenes`. This drives the production bundle in Chromium with a fixed clock and reads the WebGL buffer. Each row of a [reference sheet](../e2e/__screenshots__/library/bear-borrows-the-moon.png) is one page. From left to right the six columns show the bound book at rest, the primary action, the second action, then the same three poses in close-up.

The test observes real touch input, drawing commands, the two distinct responses, return to the original pose, idle rendering, texture and geometry counts and context release. A failed comparison saves the changed frame in `dist/scene-failures`. A complete comparison writes `dist/scene-checks.json` with per-page metrics, book hashes and the service worker hash.

Each run turns all 50 volumes both ways. During every turn it samples the outgoing fold, the curved leaf and the rising print at 75, 285 and 650 ms. It presses the tab during the fold, checks that the incoming page has received no action and compares each returning picture with the original resting frame. A separate regression skips from 145 to 680 ms to check that a slow driver still draws the curved leaf once and finishes on time. These checks cover the raised book in addition to the separate sheet tests for the flat layout.

For an intentional art change, regenerate and review only the affected books. The update command captures references. A separate comparison checks them.

```sh
npm run test:scenes -- --sample=the-last-ferry --update
npm run test:scenes -- --sample=the-last-ferry
npm run test:scenes
npm run build:offline
npm run test:scenes -- --offline=dist/offline/index.html
```

In CI the offline scene test opens the file directly in Chrome with networking disabled. For managed browsers that block file navigation, local tests feed the same HTML directly to the parser on an empty origin. The test verifies the original image blobs and compares the same poses with the web references. Its report includes the digest of the standalone file. The separate live timing test in `e2e/prints.spec.ts` samples animation frame callbacks without the fixed clock or trace screenshots.

The geometry tests in [popup.test.ts](../apps/web/src/library/__tests__/popup.test.ts) also follow both grips through 49 phases, two actions and five camera positions per page. The [two-viewport reading checks](regression.md) deliberately exercise the no-WebGL path. Other suites cover interrupted turns, software rendering, reduced motion, chapter navigation, audio, installation and offline use. See [the full list](../README.md#build-and-verify).
