# The first hour

Written for an Apple silicon Mac. An M5 Max draws every map at High without trying, so **measure on slower settings too**: most players have less.

## Install

```sh
brew install node uv ffmpeg gh
git clone git@github.com:dekopon-agents/dekopon-agents.github.io.git && cd dekopon-agents.github.io
npm ci
npx playwright install chromium
npm run build
npm test                       # about two minutes; everything should pass before you change anything
npm run serve                  # the site on your own machine, rebuilt as you type
```

- Node 24.8 or newer. `uv` fetches Python and Blender by itself when a model is built, so there is no Blender to install.
- Friends races on your own machine need the server: clone [zest-coast-server](https://github.com/dekopon-agents/zest-coast-server) and `ORIGINS=http://localhost cargo run --release`. The browser tools take its port or its program, and `?server=localhost:8080` on the page's address points a game at it. With `VOICE=on` as well, friends can talk. `?voice=relay` sends all of that through the relay.
- GitHub needs two-factor sign-in on your account, and the invitation accepted, before `git push` works.

## Several agents at once

One git worktree for each branch, each with its own `npm ci`:

```sh
git worktree add ../zest-food zest/food-fight
```

- Heavy jobs starve each other, and a starved browser test fails for no reason. `tools/turn.sh <label> <command>` queues them: bakes in one line, `--screen` for anything that draws and `--measure` for tests and timings in another. Its log says what each job took.
- Browser tests listen on port 8314. Give each tree its own: `PLAY_PORT=8431 npm test`.
- `git stash` is shared between worktrees. Commit instead.

## Leaving it to work overnight

```sh
caffeinate -isu                 # in a terminal of its own; Ctrl-C ends it
```

Keeps the Mac awake and still lets the screen go to sleep. `-i` stops it sleeping when idle, `-s` stops it sleeping at all, which only works on mains power, and `-u` counts as a touch of the keyboard, for five seconds, so the screen wakes once and then goes dark as usual. Leave out `-d`: that one keeps the screen on. Stay plugged in with the lid open.

## Which model

Opus 5.6 at high effort or above for engine, water and maps. The game was built with it. Contained fixes and measuring can go to something smaller. What worked:

- Give an agent one map or one mechanism, its own worktree, and the brief from `maps/`. Name the outcome and the hard limits, not the steps.
- **Make it show you the new mechanic in grey before it dresses anything.** The surfable wave was ridden on screen before the sky was painted, and it changed twice.
- Have a second agent with fresh eyes attack every big piece. The review of the phone work found seven real faults out of seven.
- Look at the pictures yourself. Agents call things finished that no person would.

## Where things are

`sim/` holds the rules, runs without three.js at a fixed 60 steps a second, and is where whole races are tested in Node. `render/` draws, `net/` is friends, `ui/` is menus and the race display, `courses/` one file for each map, `models/` the Blender scripts whose output is committed in `assets/`.

| Guide | For |
| --- | --- |
| [LOOKS](../courses/LOOKS.md) | Every field that changes how a map looks: sky, water, ground, backdrop, weather, crowd, night, results |
| [ANIMALS](../courses/ANIMALS.md) | The leaping animal of a map, and making a new one |
| `courses/WAVES.md` on `zest/hang-tangerine` | Laying a wave to surf |

## A new map, step by step

1. `courses/<id>.json`, listed in `courses/index.js`: route, land, waves, buoys. No dressing yet.
2. `node game/zest/design/tools/lap.mjs <id> v`: does an AI rider get round in 75 to 105 s, and what does he hit?
3. Its new mechanic, in grey, on screen: a moment in `tests/strip.mjs`, then a film.
4. Look: sky and water from [PALETTES](PALETTES.md), then backdrop, ground, weather. Compare with the painting.
5. Models, pickups (three golden ones), signs, rocks, crowd, animal, music.
6. Last lap in `sim/finale.js`, the secret, the results screen, the night.
7. Menu picture: `shots.mjs` with the shots that say `into`.
8. Cost against the live maps, then a fresh pair of eyes, then ship.
