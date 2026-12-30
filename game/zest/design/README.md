# Zest Coast: start here

**Taking over?** Accept the GitHub invitation, do [SETUP](SETUP.md), ship Cedar Cove from [NEXT](NEXT.md), and you know the whole loop.

Everything needed to pick this game up on another machine: what's live, what's half built, what's designed, and how to build, look at and ship it. Playing it takes one minute: https://dekopon-agents.github.io/play/zest-coast/

| Read | For |
| --- | --- |
| [NEXT](NEXT.md) | What to do, in order, with the state of every branch |
| [SETUP](SETUP.md) | First hour on a new Mac |
| [PLAYWRIGHT](PLAYWRIGHT.md) | Driving the game from a script: pictures, films, phones, bad lines, friends, speed |
| [ENGINE](ENGINE.md) | The big jobs: one-way runs, water that isn't level, tide, ships, chasing wave |
| [PALETTES](PALETTES.md) | Twelve sets of colours, tuned together |
| [ART](ART.md) | Style, how the paintings were made, how models are built |
| [maps/](maps) | A brief for each map, with its painting. [The first four](maps/first-four.md) and [Yangzest](maps/yangzest.md) are live |

![Twelve maps](twelve-maps.webp)

## The idea

**No two maps can be mistaken for each other,** even from a patch of sky and water. Each owns its light, its weather, its water, its silhouette and one thing you can do nowhere else. If a new map borrows from another's list, change the new map.

| Map | Light | Water | Only here | State |
| --- | --- | --- | --- | --- |
| Sunny Side Up | Clear blue morning | Cobalt chop | Weaving between pier legs | Live |
| Cedar Cove | Steel blue, snow | Black-green mirror | Tight turns between snowy islands | Look live, new shape on a branch |
| Sandbox Shoals | Hot white afternoon | Glass clear pool | Being toy-sized | Live |
| Sunset Zest | The only sunset | Purple-black swell | Chaining swells into the mega ramp | Live |
| [Hang Tangerine](maps/hang-tangerine.md) | Slate cloud, gold rain, rainbow | Jade over ochre reef | Surfing one long wave | Half built |
| [Rind de Janeiro](maps/rind-de-janeiro.md) | Blue hour | Dark, peaks that jump on the spot | A ring round one rock, under cable cars | Designed |
| [Normandy](maps/normandy.md) | Pewter, one gold gap | Grey-green chop | A tide that rises | Designed |
| [Marsh Melon](maps/marsh-melon.md) | Pale October morning | Tea-brown, dead flat | The creek drains as you race | Designed |
| [Juice on the Loose](maps/juice-on-the-loose.md) | Mint | Pale pink, thin | A 12 m wave chases you | Designed |
| [Strait Squeeze](maps/strait-squeeze.md) | Orange dust storm | Dark petrol green | Jumping the wakes of moving ships | Designed |
| [Yangzest](maps/yangzest.md) | Pearl white, mist | Milky jade, level | A river between cliffs, and a lock that opens | Level version live, falls designed |
| [Pulp Malebo](maps/pulp-malebo.md) | Green-black storm | Cola brown, standing waves | Boils that throw you | Designed |

Each also gets its own crowd, leaping animal, music, last-lap surprise, far-off secret, results screen and night.

## What must stay true

1. **Drawn water is ridden water.** `sim/waves.js` and `render/water.js` do the same sums. Change one, change both, and run the browser test that compares them.
2. **Eight screens agree.** Anything that moves by itself follows from the race clock, never from who is leading. Chance is seeded.
3. **Never break a player's save.** Best times, medals, what they own. Golden dekopons are saved by their place in the course's list: new pickups go at the end.
4. **A phone has to run it.** No map may cost more than a tenth above the dearest live one. Measure with `soak.mjs` by day and after dark.
5. **Every buoy to pass is red, and looks the same everywhere.** The arrow over the next one says which side.
6. **Nothing that flashes more than three times a second.**
7. AI riders finish three laps of a loop in two to three and a half minutes, and a one-way run in 80 to 120 seconds. A test holds you to it.
8. **Slices are the only power-up.** Boost is worth something because it is scarce: count the slices and strips on a map before you add one.
9. The repository is public: no names of players, no local paths, no secrets.
