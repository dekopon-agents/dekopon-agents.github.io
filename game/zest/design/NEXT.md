# What to do next

As of 26 December 2026. Main is live and healthy. The branches below are pushed as they were left: clean, and none of them merged.

| Branch | What's there | What's missing |
| --- | --- | --- |
| `zest/cedar-cove` | Cedar Cove as a three-lap slalom (every map has had a new, longer course since, so compare the two layouts first), its results screen, a night colour for every map | One full `npm test` on it. Unit tests passed |
| `zest/food-fight` | Crates, seven things to throw, models, buttons, friends throwing at each other | A race of four phones and a look at phone pictures on this very commit. `npm test` passed in full |
| `zest/hang-tangerine` | The surfable wave, finished. Its sky, rain and rainbow, never seen on screen | [Most of the map](maps/hang-tangerine.md) |
| `zest/phone-tools` | A better throttled-phone test tool | Nothing. Merge it when you like: players don't notice |

## The rules number

Only pages with the same `RULES` in `net/wire.js` race each other, so it goes up with every change to physics, courses or messages. Main says 9, since the wash, the shared slices and the longer courses. **Cedar Cove and the food fight both still say 6: whichever merges first takes 10, the other 11.** Ghosts have a number of their own in `ghost.js`. A course whose shape changes also raises its `revision`, which clears its best times and keeps its medals.

## In this order

1. **Cedar Cove.** Merge main into it, `npm test`, ship. An hour, and it proves you can ship.
2. **The food fight.** Slices are now the only power-up, on purpose, and a leaf shield and engine levels no longer exist. Decide first whether it is still wanted, and if so as a mode of its own. Merge main, rules number up. Then with a race server running (see [PLAYWRIGHT](PLAYWRIGHT.md)):
   - `node game/zest/design/tools/food-friends.mjs 4 sunset-zest 18080 _site-tests/food phone`: everybody must agree on every hit and on the result.
   - `node game/zest/design/tools/food-hud.mjs _site-tests/hud`: look at every picture. Nothing may cover the throw button, the warning or the way ahead.
   - Ship it. Afterwards: the tomato model still shows facets (its script is fixed, the model needs building again), and eight browsers at once.
3. **Hang Tangerine**, from its brief.
4. **Strait Squeeze.** It waits for nothing else, and it's the first really new toy: moving ships.
5. **Marsh Melon.** It builds the tide and the current. One-way runs exist: `open` on a course.
6. **Yangzest's falls.** The level river is built. One grey fall first. Then **Pulp Malebo**, which reuses all of it.
7. **Juice on the Loose**, after its prototype has frightened somebody. **Normandy** and **Rind de Janeiro** fit in anywhere.
8. **Menus for twelve.** Opening maps one at a time would be a slog, so they become three weekends of four. Finishing two maps opens the next weekend. Friends can race any map, as now.

The order is a recommendation. One rule isn't: water that falls is proven in grey before anything is modelled.

## The food fight, as designed

One slot, one button. A crate gives you something, and you see what it is before you throw it.

| Item | What it does |
| --- | --- |
| Watermelon slice | Deke chews, then spits three bursts of seeds. A hit wobbles you and costs an engine level |
| Thrown fruit | Lobbed ahead. Splat and a shove |
| Banana | Dropped behind. Spins out whoever hits it |
| Net | Half speed for 2 s. Mash hop to get out sooner |
| Lemon mine | Dropped. Its magnet pulls hulls in, then it bursts |
| Reamer | Hunts the rider ahead after a 2 s warning. Only the back half of the field gets it |
| Hand juicer | Stands at one narrow spot on each map. Hit its lever and it squeezes the next rider through |

A leaf shield stops any one hit, and nobody is hit twice within 3 s. On in Quick Race, Free Ride and with friends, where the host can switch it off. Never in Time Attack or Stunt Session. Whoever is thrown at decides whether it hit, as with bumps. The live race server already passes these messages on.

In simulation, items leave eight friends 97 to 103 m apart from first to last, against 98 m without, and a rider is hit about 1.9 times in 80 seconds.

## Still open

- **The iPhone freeze.** One player saw pauses of 10 to 30 seconds on an iPhone 17. Never reproduced. Several smaller stalls were found and fixed since, and picture memory was more than halved. Memory and heat are the suspects left. If it happens again: Settings, **Copy ride report**, and read that first.
- **Nobody has tried the current build on a real iPhone.**
- Six races in a row on each new map, at phone speed, for pauses and memory: `tools/phone-rounds.sh`. Only the old first map has had it.
- The new music and sounds play without errors, but nobody has listened to them critically.
- **To fix:** `tools/live-look.mjs` can only open Sunny Side Up. It starts as a new player, for whom the other courses are shut, and times out on their buttons. Give it a save with medals before the page loads.
- `tools/phone-rounds.sh`, `food-friends.mjs`, `food-hud.mjs` and the three `wave` tools were tidied for this folder and not run since.
- **Asked for:** buying without confirming every item, once you're rich. Trying on is free and "Buy for 250" is the only thing that spends; an option to skip that button for people with thousands of points would do it.

## Shipping

1. Work on a branch. Merge main into it last thing.
2. `npm test` in full. It also runs in CI before every deploy and once a day for a release job, so **no test may depend on speed or a GPU**.
3. Push to main. **That publishes the whole Dekopon website, not only the game**, three to six minutes later. `src/` is the website: leave it alone unless the game's page needs it.
4. Watch the run for your exact commit: `gh run watch`. Then check that `main.js?v=` on the live page has changed. An old build looks fine and proves nothing.
5. `node game/zest/design/tools/live-friends.mjs`: two browsers race on the live page, switch maps in the middle and race again.
6. If it's broken, revert first and find out why afterwards.

The race server is a separate repository, [zest-coast-server](https://github.com/dekopon-agents/zest-coast-server). Nothing on this list needs a change to it. If something does, ask the owner, because it runs on their hardware, and the server goes out before the page that needs it.
