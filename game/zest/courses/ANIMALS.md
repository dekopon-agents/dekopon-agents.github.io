# A course's animal

A big combo brings sparklers, and the course's own animal leaps out of the water beside whoever landed it. A course names it in one line:

```json
"animal": "salmon"
```

| Name | Leaps as |
| --- | --- |
| `flying-fish` | a school of five |
| `salmon` | three, one after another |
| `frog` | one, in armbands, waving |
| `manta` | one, standing up to show its belly and its smile |
| `sailfish` | one, walking on its tail |

Leave the line out and there are only the sparklers. The very best combos get fireworks as well.

## Making another

1. Write a maker in `models/animals.py` and add it to `ANIMALS` there. Its face looks along -y, its back is up and its middle is at the origin. It returns its pieces and a function that moves them for the shape keys `beat` (one stroke of its wings, legs or tail) and `bend` (its whole body curved to its left), both played from -1 to 1.
2. Look at it: `python models/preview.py <name> <folder>` draws it at rest and at the end of each shape key. A rider sees it for a second and a half from five metres, so the eyes and the mouth have to be big.
3. Build it with `python models/build.py <name>`, then `python models/thin.py assets/life/<name>.glb`. Aim for under 2,500 triangles for all that leap together, and one atlas.
4. Give it a row in `ANIMALS` in `sim/leap.js`, where each number is explained, and a voice in `say` in `audio.js` if none of those there suits it.
5. Name it in the course, and watch it: `node game/zest/tests/strip.mjs` takes a moment frame by frame.

`sim/leap.js` keeps it out of his way: it waits for deep, clear water on one side of him, and doesn't leap where it would hide a buoy, a ramp or an arch. If there is no such place for a few seconds, there is no leap. Nothing is sent to friends: where an animal is follows from the clock and the rider they see.

## Crabs

There is nothing to do for them. `sim/crabs.js` finds the sand by the water on any map, closest together where riders pass.
