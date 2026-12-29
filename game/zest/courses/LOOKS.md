# How a course looks

A course file can say all of this about itself. Leave a field out and it stays as it is on a plain sunny day. Nothing here touches the rules: the route, land, waves, buoys and garden decide what a craft meets, and these only decide what it looks like. `render/look.js` holds the named looks and the defaults, and `node game/zest/tests/shots.mjs cedar-cove-25,course-cedar-cove out dark` takes pictures (drop `dark` for daytime). `node --test scripts/tests/zest-looks.test.mjs` says so when a picture or model a course asks for isn't there.

Colours are `"#rrggbb"`. A tone curve deepens shade, so pick skies and water a little lighter than you want them.

## sky

The name of a look (`DAY`, `GOLDEN`, `DUSK`), or an object. `like` names the look an object starts from, `DAY` if left out.

| Field | What it does |
| --- | --- |
| `zenith`, `middle`, `horizon` | The sky from top to bottom |
| `glow`, `warmth` | Colour round the sun, and how far it spreads along the horizon (0 to 1) |
| `toward`, `up` | Where the sun stands, in degrees. Under about 15 up it lays a road of light on the sea |
| `light` | `{ toward, up }` when shadows should fall another way than the sun you see |
| `disc`, `big`, `core` | How bright the sun's disc is, its size (0.0002 to 0.001, or 0.012 for one that fills a quarter of the view) and its colour |
| `sun`, `sunPower`, `ambient`, `ground` | Sunlight's colour and strength, how strong light from the sky is, and what the ground throws back up |
| `clouds` | The painted sheet: `day` or `dusk` |
| `cloudTint`, `cover` | The clouds' colour and how solid they are |
| `banks`, `drifts`, `wisps` | How many clouds stand low (26), stretch high up (0) and float in between (0) |
| `haze`, `mist` | How soon far land fades (0.0016), and a colour for it to fade to instead of the sky's |
| `far` | A tint laid over the backdrop |

## water

The name of a look (`bright`, `gold`, `lagoon`, `dusk`), or an object with `like`, `bright` if left out.

| Field | What it does |
| --- | --- |
| `deep`, `body`, `crest` | Faces turned to you, in between, and turned to the light |
| `off`, `dab` | Open water far away, and patches of plain sky on ripples |
| `shallow`, `clear` | The tint over the bed, and how soon it hides the bed: 0.03 is glass, 0.3 the sea, 1 is murky |
| `foam`, `white`, `spray` | Foam, spray in the light and spray in the shade |
| `chop` | How broken the surface is, 0 to 1 |
| `still` | How much calmer it looks than its waves are, 0 to 1 |
| `mirror` | 1 reflects arches, trees, craft and backdrop, not only the sky. It costs the most of anything here: about a third of a millisecond a frame on a fast laptop |
| `light` | How strongly the sun draws nets on the bed (0.95) |
| `haze`, `melt` | How soon far water fades into the sky, and how much of it does |
| `road` | Colour of the road under a low sun or moon |
| `glow`, `glowColor` | Light in stirred water and shallows after dark |

## ground

| Field | What it does |
| --- | --- |
| `green`, `rock`, `sand`, `bed` | Tints for grass, bare rock, beach and seabed |
| `shore`, `floor` | Pictures for beach and seabed, by their name in `assets/tex`: `sand`, `seabed`, `shingle`, `pool-floor` |
| `tile` | Metres of seabed one floor picture covers |
| `leaf`, `stone` | A colour to turn all plants or boulders to |
| `snow`, `snowColor` | How much snow lies on land, plants, boulders and arches, 0 to 1 |
| `instead` | Draw one model where the garden has another, by the start of its name: `{ "tree-clump": "conifers", "coral": null }`. `null` draws nothing. The other model has to be in one of the course's `kits`. Use it for soft things only: what looks solid has to be solid |

## backdrop

Painted land behind the map: `{ picture, cards }`. The picture is `assets/tex/far/<picture>.webp`, 1536 wide, one to three cards of the same height one above the other with the furthest on top. Each is a cut-out on a clear ground whose foot is solid from edge to edge. `cards` says for each, furthest first:

| Field | What it does |
| --- | --- |
| `round` | How many copies make the full circle. Even: every other one is mirrored, so the edges always meet |
| `high` | How high it stands. 0.1 is about six degrees. To keep the painting's shape: 6.28 / `round` x its height / its width |
| `lift` | How far its foot is above the water, for a card whose lower part a nearer one covers |
| `air` | How much sky colour lies over it, 0 to 1 |
| `away` | How much it slides as you ride, as if it stood this many metres off: 500 slides a lot, 2400 hardly. It changes neither the size nor what stands in front (900) |
| `still` | How much of that slide is taken: 0 keeps it fixed to the sky, 1 is all of it (0.7) |
| `toward`, `within`, `ease` | For a card that doesn't go all the way round: the compass direction it stands in, how many degrees to either side of that, and over how many more it sinks behind the horizon |

## weather

`{ "snow": 0.5 }`, `rain` or `dust`, one of them, from 0 to 1, with `wind: [x, z]` in metres a second and a `color` if the usual one won't do. `mist`, 0 to 1, goes with any of them or alone: it thickens the haze and hides the backdrop's foot.

## crowd

`fans` are stretches of beach with a fence, umbrellas and bunting. A stretch with `up` is a line of fans standing that high on something built there instead, with nothing else round them, and `size` makes them bigger. `boats` moors `{ name, s, offset, turn }` beside the line with some of the crowd in each. They are solid, as is everything in `POSTS` in `sim/garden.js`.

## school

`{ x, z, r, many }`: that many of the course's animal swim round and round just under the surface there. Only for show.

## rides

What moves by itself: `{ kind: "wheel", x, y, z, yaw, size }`, `{ kind: "kites", model, look, at: [[x, y, z, size], …] }`, which face `look` and `{ kind: "jets", x, y, z, reach, high }` for a sprinkler.

## rim

The blown-up edge of a paddling pool: `{ path, r, y, stripe, colors }`. The land under it does the stopping.

## results

A course's own look for the results, by day. `sky` and `water` change fields of the day's. `look` is the direction from the water toward land there, and `set` lists what stands round him: `[name, right, near, { yaw, size, up }]` as the camera sees it. After dark it stays dark.

## night

Any course can be raced after dark. Its night is worked out from its day and keeps some of its tint. `night` changes that:

| Field | What it does |
| --- | --- |
| `lights` | `{ kind, color, flies, on }`. `kind` is the course's own light: `lanterns` in the trees and arches, `bonfires` on the beaches, `fireworks` over the sea, or `glow` for none of these, where the water shines by itself: that takes `glow` in `water` below, 1.1 on Sandbox Shoals. `flies` adds that many fireflies along the shore, and `on` hangs a light on every model and moored boat whose name starts with one of its words. A map shows 360 lights at most |
| `sky`, `water` | Any sky or water field, for the night only. `water.glow` is 0.35 at night unless it says otherwise |

Buoys, signs and pickups light themselves on every map. To the rest of the game night is one setting: `game.dark`, read when a course is entered. A course keeps one set of records, day and night.

## A river

Not a look but land, and new with Yangzest. One of `land.islands` can be a river, with walls on both sides, instead of an island:

| Field | What it does |
| --- | --- |
| `river` | `{ path, creeks }`. `path` is a closed loop of `[x, z, half as wide as the water]`. Give it the same points as `route`: both are smoothed the same way. `creeks` are open lines of the same points: side channels and hidden arms |
| `thick` | How far the land goes on behind each bank (34). Beyond that it is sea again, which nobody sees |
| `benches` | Lower ground in the walls, `[x, z, how far round it, how high]`, to build on |

`height`, `beach`, `shelf` and the rest work as on an island. `guides: true` on the course itself makes its rock walls turn back whoever grazes them, along the river and still going; riding straight at one still throws him off. In `garden`, `reach` plants nothing further from the line than that, `also` names other places that are seen from close by, `lane` keeps the line that clear of rocks (6.5), `tall` stretches the columns on cliffs and `sheer` checks the foot of every tree twice, for ground as broken as a gorge.

## The slalom

Buoys show the way, as in Wave Race 64. They are all red. An arrow over the next one says which side to pass, and it always means the inside of the bend. How he gets from one to the next is up to him.

- `buoys` is the list: `s`, `side` (1: he passes on its right, -1: on its left) and `gap`, metres from the line (4.5). One at each real bend, and one wherever a rider would otherwise see 130 m of water without any. A river needs fewer, because its walls show the way.
- Riding into one knocks every slice out of him. They float where they fell, for anybody. A missed one makes his engine cough. Five clean ones in a row give a slice.
- None stands at the mouth or the end of a shortcut, and those it goes round don't count as missed.
- Pins mark the edge of the course only on wide open water (`sim/signs.js`). Where a shore is near, the shore does that.
- A board with arrows comes up at the outside of a bend wherever no buoy says which way it goes.
- `strips` are fast water: `s` and `offset`, or `x`, `z` and `yaw`, with `long` (14), `wide` (5) and `turn`. Two on a loop are enough, on its straightest water. They push only whoever goes their way with the throttle open.
- `zest-segment` in `pickups` is a slice: a fifth of the boost meter, and the only power-up. Put 10 to 25 on a course. Whoever takes one takes it from everybody, and it grows back after 20 seconds.
- `laps` is 3 for a loop. `open: true` makes the course run one way from its first point to its last, once, with no laps.

## Shortcuts

`ways` on a course are ways of their own, open on every lap, left open by the buoys and dashed on the map (`sim/ways.js`): `name`, `s` where it leaves the line, `to` where it comes back, `path` between them as `[x, z]`, and `wide`, half its width (7).

- His place in the race runs along it from `s` to `to`, so gates and positions count as on the line.
- `falls` puts a flume and a waterfall on it: `at` metres along, `long` (20), `high` (3.6) and `wide` (16). It needs rock on both sides, and 40 m of clear water after the edge to land in.
- `channels` in `land` cut water through islands: `path` as `[x, z, half the width]`, and `deep` (5).
- Strips and ramps on one take `x`, `z` and `yaw`.
- Aim for one to four seconds saved a lap. The test checks that a rider can take every one, comes out at the far end and is faster for it.
