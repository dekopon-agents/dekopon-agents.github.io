# A wave to surf

A course's `waves.roller` is a train of breakers. With `surf` it is one to ride: on its face a rider is faster than he could be anywhere else, behind it, on the flat before it or past its ends he isn't. It depends on nothing but the race clock, so it is the same on every screen and nothing about it goes over the line.

`sim/waves.js` is the only place its shape is worked out. `SeaNodes` in `render/water.js` does the same sums on the graphics card and `render/breaker.js` throws its lip. Change one and change them all: `tests/zest.spec.js` compares the first two, and `scripts/tests/zest-surf.test.mjs` rides every course that has one.

## Laying the line

- Let the line cross the crests at a small angle: the sine of it is `speed` over the pace on the face. 7.5 over 24 is 18 degrees. Then the place where the line meets the crest runs along with whoever rides it.
- `peel` is how far along itself the wave breaks for every metre it comes on. Make it 1 over the tangent of that angle, 3.05 for 18 degrees, and the tall part of the crest keeps up with him.
- `every` times `speed` is how far apart the crests are, and nobody is ever further than half of that from a face. At 30 metres a late rider has a second chance soon.
- Keep the ride free of buoys, and the water over it as deep as `shoal`, or the wave shrinks there.

## Fields of roller

| Field | What it does |
| --- | --- |
| `x`, `z`, `toward` | The middle of its run, and the compass degrees it travels toward |
| `run`, `rise` | How far it travels, and over how many metres it rises and dies at either end (24) |
| `every`, `speed` | Seconds from one crest to the next, metres a second |
| `width`, `full` | Length of the crest, and the share of it that stands at full height (0.6) |
| `height`, `crest`, `face`, `back` | How tall, how thick, and how sharply it falls away in front (9) and behind (0.22) |
| `peel` | See above (0) |
| `snake`, `bend`, `slither` | The crest line bends so many metres to each side, every so many metres, and the bends run along it at so many a second. This is what a rider has to carve round (0, 80, 6) |
| `late` | Seconds it runs behind the clock (0) |
| `curl`, `lip`, `throw` | How much of a lip it throws, from where on the face in crest lengths (0.3), and how far (1) |
| `surf` | `{}` to ride it, with any of the fields below |

## Fields of surf

| Field | What it does |
| --- | --- |
| `pace`, `more` | Top speed on the best of the face (24), and how much of what buoys and boost give comes on top (0.5) |
| `best`, `room` | Metres in front of the crest where it is best (3.4), and how far to either side it is as good (1.5) |
| `foot`, `plain` | Where the good of it ends (9.5), and how much of it there is on the rest of the face (0.55) |
| `push` | How hard it drives him along (10) |
| `hold`, `slip`, `loose` | How firmly it carries him on with it (6), holds him back from running off its foot (1), and lets go while he steers (0.5) |
| `reach` | Metres behind the crest from where it still pulls him over (2.5) |
| `trim`, `calm` | How strongly the bow comes round to run along the face when he lets go of the steering (1.2), and how much slower it answers there (0.5) |

`sea.lift` says how good a place is, `sea.ridden` where to go for the best of it, which is how the rivals find it, and `sea.beside` whether somebody is missing it. A wave never lurches whoever rides it well. In a race with friends the help for those behind is small beside a wave, or it would carry them past the ones on it.

The last lap may change `height` and `crest` while the race is on, like the level of the sea. Leave `every`, `speed` and `peel` alone there: they would move the wave from under everybody.
