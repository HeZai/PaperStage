# Little Fox Library regression results

**50 / 50 books passed** · 360 scenes · 720 interactive paper pieces · 360 foreground outlines · 6562 playable word positions

Playwright tested the production build with Chromium 159.0.8154.58 on 2026-12-29T22:17:44.675Z. Touch emulation covered 1180 × 820 and 390 × 844 viewports, for 720 page visits. The phone used a Chinese browser locale to check that the interface stayed in English.

This run disabled WebGL and requested reduced motion. It checks the graphics notice, the original paintings, the two interactive subjects on each page and the pull tabs. Every page has its own foreground outline in the book data. The memory figures in the JSON reports are estimates for a three-page window.

The separate Three.js suite `npm run test:scenes` checks both the pop-up and close-up views of all 50 books. It compares 2,160 raster frames at rest and after 1,440 touches on the two interactive pieces. It also checks 620 forward and reverse turns of the bound book. Run `npm run test:three:library` to exercise the separate sheet renderer in the offline web app.

Each page included a touch on the supporting piece, a deliberate miss, two hints, a correct touch on the primary subject and a replay using the tab. Each book also included a keyboard retry. Tests checked the 44 CSS pixel minimum for reading and scene controls. Small screens allow vertical scrolling.

The run checked the original illustrations on the shelf, pages and quiz, plus story text, vocabulary, word games, zoom, pause and resume, page turns, quiz retries, favorites and saved reading progress. Every jacket reuses a painting from the book.

Recorded narration covers 354 pages. The other 6 pages use timed shared reading. 275 word positions show text only. The browser decoded and checked 4432 audio clips for audible content. A shared clip counts once per book that uses it.

Each SHA-256 digest covers the released manifest, the paintings in reading order, the book recording and its unique shared audio files sorted by path. The service worker identifies the release, including the app and its list of asset hashes.

Service worker SHA-256 `cf40c35f6ef66a103a6dfae6e5baa3477ea615d532a87e5f8fe56fc1b3b8455d`

Run `npm run build && npm run test:books` to repeat the checks. Append `-- --report` to write these results and the per-book JSON reports after the full run passes.

| # | Title and report | Level | Topic | Pages | Foregrounds | Narrated | Word buttons | Text only | Clips | Tablet | Phone |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | [Bear Borrows the Moon](../apps/web/public/books/bear-borrows-the-moon/verification-report.json) | First stories · 2–3 | Friendship | 6 | 6 | 6 | 35 | 0 | 33 | 6 passed | 6 passed |
| 2 | [The Cloud Bakery](../apps/web/public/books/cloud-bakery/verification-report.json) | First stories · 2–3 | Fantasy | 6 | 6 | 6 | 13 | 18 | 15 | 6 passed | 6 passed |
| 3 | [Snail Knows a Shortcut](../apps/web/public/books/snail-shortcut/verification-report.json) | Beginning readers · 6–7 | Friendship | 6 | 6 | 6 | 101 | 6 | 76 | 6 passed | 6 passed |
| 4 | [When the Lanterns Swim](../apps/web/public/books/fish-lantern-parade/verification-report.json) | Growing readers · 8–9 | Arts | 9 | 9 | 9 | 197 | 8 | 131 | 9 passed | 9 passed |
| 5 | [Little Whale Takes a Breath](../apps/web/public/books/whale-takes-a-breath/verification-report.json) | First stories · 2–3 | Nature | 6 | 6 | 6 | 37 | 0 | 32 | 6 passed | 6 passed |
| 6 | [The Star Mender](../apps/web/public/books/star-mender/verification-report.json) | Independent readers · 10–12 | Fantasy | 9 | 9 | 9 | 271 | 12 | 148 | 9 passed | 9 passed |
| 7 | [Fox and the Sea of Clouds](../apps/web/public/books/fox-above-the-clouds/verification-report.json) | Beginning readers · 6–7 | Adventure | 6 | 6 | 6 | 87 | 1 | 66 | 6 passed | 6 passed |
| 8 | [Two Tigers and a Dancing Lion](../apps/web/public/books/tiger-cubs-lion-dance/verification-report.json) | Read together · 4–5 | Arts | 6 | 6 | 6 | 59 | 4 | 54 | 6 passed | 6 passed |
| 9 | [All Aboard the Leaf Boat!](../apps/web/public/books/leaf-boat-ahoy/verification-report.json) | First stories · 2–3 | Adventure | 6 | 6 | 6 | 31 | 1 | 30 | 6 passed | 6 passed |
| 10 | [Grandma's Long Scarf](../apps/web/public/books/grandmas-long-scarf/verification-report.json) | Read together · 4–5 | Friendship | 6 | 6 | 6 | 59 | 1 | 50 | 6 passed | 6 passed |
| 11 | [The Sock Detective](../apps/web/public/books/sock-detective/verification-report.json) | Beginning readers · 6–7 | Everyday life | 6 | 6 | 6 | 87 | 7 | 71 | 6 passed | 6 passed |
| 12 | [A Wave of Anger](../apps/web/public/books/coral-grumbles/verification-report.json) | Beginning readers · 6–7 | Feelings | 6 | 6 | 6 | 94 | 4 | 73 | 6 passed | 6 passed |
| 13 | [A Seed Stretches](../apps/web/public/books/seed-stretches/verification-report.json) | First stories · 2–3 | Nature | 6 | 6 | 6 | 29 | 2 | 27 | 6 passed | 6 passed |
| 14 | [The Cloud Laundry](../apps/web/public/books/cloud-laundry/verification-report.json) | Growing readers · 8–9 | Fantasy | 9 | 9 | 9 | 175 | 8 | 111 | 9 passed | 9 passed |
| 15 | [Hedgehog Peeks Out](../apps/web/public/books/hedgehog-peeks-out/verification-report.json) | First stories · 2–3 | Feelings | 6 | 6 | 6 | 11 | 19 | 16 | 6 passed | 6 passed |
| 16 | [The Whistling Dune](../apps/web/public/books/dune-whistle/verification-report.json) | Beginning readers · 6–7 | Adventure | 6 | 6 | 6 | 96 | 4 | 69 | 6 passed | 6 passed |
| 17 | [Tracks in the Snow](../apps/web/public/books/tracks-in-the-snow/verification-report.json) | Read together · 4–5 | Adventure | 6 | 6 | 6 | 61 | 0 | 56 | 6 passed | 6 passed |
| 18 | [The Fish on My Umbrella](../apps/web/public/books/umbrella-fish/verification-report.json) | Beginning readers · 6–7 | Fantasy | 6 | 6 | 6 | 106 | 3 | 71 | 6 passed | 6 passed |
| 19 | [The Soy Milk Shop Wakes Up](../apps/web/public/books/first-cup-of-soy/verification-report.json) | Read together · 4–5 | Everyday life | 6 | 6 | 6 | 63 | 2 | 55 | 6 passed | 6 passed |
| 20 | [An Indigo Garden](../apps/web/public/books/indigo-garden/verification-report.json) | Beginning readers · 6–7 | Arts | 6 | 6 | 6 | 102 | 5 | 65 | 6 passed | 6 passed |
| 21 | [The Grumpy Little Train](../apps/web/public/books/grumpy-little-train/verification-report.json) | First stories · 2–3 | Feelings | 6 | 6 | 0 | 27 | 1 | 23 | 6 passed | 6 passed |
| 22 | [The Midnight Visitor](../apps/web/public/books/midnight-flower/verification-report.json) | Growing readers · 8–9 | Nature | 9 | 9 | 9 | 184 | 2 | 128 | 9 passed | 9 passed |
| 23 | [The Shadow Race](../apps/web/public/books/shadow-race/verification-report.json) | Beginning readers · 6–7 | Nature | 6 | 6 | 6 | 95 | 8 | 63 | 6 passed | 6 passed |
| 24 | [A Pocket for the Wind](../apps/web/public/books/pocket-for-the-wind/verification-report.json) | Read together · 4–5 | Fantasy | 6 | 6 | 6 | 61 | 0 | 50 | 6 passed | 6 passed |
| 25 | [Elephant's Rain Boots](../apps/web/public/books/elephant-boots/verification-report.json) | First stories · 2–3 | Everyday life | 6 | 6 | 6 | 31 | 0 | 33 | 6 passed | 6 passed |
| 26 | [A Bowl with a Beak](../apps/web/public/books/clay-duck/verification-report.json) | Beginning readers · 6–7 | Arts | 6 | 6 | 6 | 91 | 9 | 68 | 6 passed | 6 passed |
| 27 | [The Butterfly's Little House](../apps/web/public/books/home-of-a-butterfly/verification-report.json) | Read together · 4–5 | Nature | 6 | 6 | 6 | 56 | 6 | 52 | 6 passed | 6 passed |
| 28 | [The Longest Picture](../apps/web/public/books/the-longest-picture/verification-report.json) | Growing readers · 8–9 | Friendship | 9 | 9 | 9 | 192 | 6 | 128 | 9 passed | 9 passed |
| 29 | [Rabbit on the Wall](../apps/web/public/books/rabbit-on-the-wall/verification-report.json) | First stories · 2–3 | Arts | 6 | 6 | 6 | 34 | 0 | 27 | 6 passed | 6 passed |
| 30 | [The Snail's Silver Ribbon](../apps/web/public/books/silvery-snail-trail/verification-report.json) | Read together · 4–5 | Nature | 6 | 6 | 6 | 58 | 4 | 49 | 6 passed | 6 passed |
| 31 | [The Pea Pod Lift](../apps/web/public/books/pea-pod-lift/verification-report.json) | Beginning readers · 6–7 | Fantasy | 6 | 6 | 6 | 90 | 4 | 68 | 6 passed | 6 passed |
| 32 | [Oops! A Big Blue Drop!](../apps/web/public/books/blue-paint-splash/verification-report.json) | Read together · 4–5 | Feelings | 6 | 6 | 6 | 55 | 4 | 47 | 6 passed | 6 passed |
| 33 | [A Bath for Little Spoon](../apps/web/public/books/spoon-in-the-bath/verification-report.json) | First stories · 2–3 | Everyday life | 6 | 6 | 6 | 29 | 0 | 28 | 6 passed | 6 passed |
| 34 | [The Backward Tracks](../apps/web/public/books/backward-tracks/verification-report.json) | Growing readers · 8–9 | Adventure | 9 | 9 | 9 | 201 | 4 | 119 | 9 passed | 9 passed |
| 35 | [My Tiny Voice](../apps/web/public/books/tiny-song/verification-report.json) | Read together · 4–5 | Feelings | 6 | 6 | 6 | 61 | 1 | 54 | 6 passed | 6 passed |
| 36 | [A Bus Ride with Dad](../apps/web/public/books/bus-ride-with-dad/verification-report.json) | Read together · 4–5 | Everyday life | 6 | 6 | 6 | 58 | 1 | 47 | 6 passed | 6 passed |
| 37 | [The Coat That Climbed a Tree](../apps/web/public/books/cicada-coat/verification-report.json) | Growing readers · 8–9 | Nature | 9 | 9 | 9 | 192 | 13 | 127 | 9 passed | 9 passed |
| 38 | [The Shadow Tailor](../apps/web/public/books/shadow-tailor/verification-report.json) | Growing readers · 8–9 | Arts | 9 | 9 | 9 | 200 | 10 | 127 | 9 passed | 9 passed |
| 39 | [The Lighthouse in the Mist](../apps/web/public/books/puffin-beacon/verification-report.json) | Growing readers · 8–9 | Adventure | 9 | 9 | 9 | 201 | 7 | 123 | 9 passed | 9 passed |
| 40 | [The Last Tomato](../apps/web/public/books/last-tomato/verification-report.json) | Growing readers · 8–9 | Everyday life | 9 | 9 | 9 | 211 | 9 | 149 | 9 passed | 9 passed |
| 41 | [The Goodbye Orchestra](../apps/web/public/books/goodbye-orchestra/verification-report.json) | Growing readers · 8–9 | Feelings | 9 | 9 | 9 | 199 | 3 | 140 | 9 passed | 9 passed |
| 42 | [Spring in a Wooden Box](../apps/web/public/books/wooden-spring/verification-report.json) | Independent readers · 10–12 | Arts | 9 | 9 | 9 | 284 | 8 | 161 | 9 passed | 9 passed |
| 43 | [The Clock on the Rocks](../apps/web/public/books/reef-clock/verification-report.json) | Independent readers · 10–12 | Nature | 9 | 9 | 9 | 282 | 5 | 170 | 9 passed | 9 passed |
| 44 | [The Post Office in the Wind](../apps/web/public/books/wind-post/verification-report.json) | Independent readers · 10–12 | Adventure | 9 | 9 | 9 | 272 | 14 | 164 | 9 passed | 9 passed |
| 45 | [The Missing Note](../apps/web/public/books/missing-note/verification-report.json) | Independent readers · 10–12 | Feelings | 9 | 9 | 9 | 282 | 10 | 166 | 9 passed | 9 passed |
| 46 | [The Last Ferry](../apps/web/public/books/the-last-ferry/verification-report.json) | Independent readers · 10–12 | Friendship | 9 | 9 | 9 | 283 | 8 | 160 | 9 passed | 9 passed |
| 47 | [The Saturday Repair Shop](../apps/web/public/books/saturday-repairs/verification-report.json) | Independent readers · 10–12 | Everyday life | 9 | 9 | 9 | 270 | 7 | 175 | 9 passed | 9 passed |
| 48 | [The Singing Kite](../apps/web/public/books/singing-kite/verification-report.json) | Independent readers · 10–12 | Arts | 9 | 9 | 9 | 282 | 9 | 182 | 9 passed | 9 passed |
| 49 | [The Secret of Echo Cave](../apps/web/public/books/cave-of-echoes/verification-report.json) | Independent readers · 10–12 | Adventure | 9 | 9 | 9 | 275 | 9 | 178 | 9 passed | 9 passed |
| 50 | [A City for Swifts](../apps/web/public/books/city-of-swifts/verification-report.json) | Independent readers · 10–12 | Nature | 9 | 9 | 9 | 292 | 8 | 177 | 9 passed | 9 passed |
