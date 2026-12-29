# The big engine jobs

A study made before round three, with nothing changed in the code at the time. **Done since:** a look per map (section 5), night (6) switching maps at once (7) and one-way runs (1, as `open` on a course), so read those as background. **Still to build:** water that isn't level (2), tide and chasing wave (3) and ships (4). Line numbers are from then and have moved: search for the names.

Paths are relative to `game/zest/`. "The server" is [zest-coast-server](https://github.com/dekopon-agents/zest-coast-server).

## Measured (Node 26, Apple M5 Max; expect a base M5 or a phone to be slower)

| Course | `new World`, cold | Terrain part | Land mesh | Triangles |
|---|---|---|---|---|
| sunny-side-up | 136 ms | 58 ms | 110 ms | 324k |
| cedar-cove | 167 ms | 198 ms* | 150 ms | 603k |
| sandbox-shoals | 401 ms | 346 ms | 223 ms | 681k |
| sunset-zest | 162 ms | 188 ms* | 93 ms | 283k |

*Separate warm runs, so noise can put the part above the whole.

- **Long map (2.8 times the cells):** terrain takes 197–922 ms. Cedar-cove's land takes 432 ms and 1.54M triangles.
- **Rules:** 0.021–0.027 ms per tick with four riders. One `world.surface` call takes about 0.22 µs.
- **Lap speed:** 18–21 m/s, so 1.8 km takes about 95 s.
- **Riding over a stepped sea** (rules patched in memory, 18 m/s):
  - Down 1.5–6 m works already: 0.45–1.1 s of air and a clean landing.
  - Up 3–6 m is broken: he passes through the face, is lifted up to 1.4 m in one tick, then flies for 2.4 s.
- **Bed texture:** it is up to 0.62 m out of step with the rules' grid at the map edge (computed).

I only read the rest. GPU costs are estimates; check them with `tests/soak.mjs --sweep`.

## 1. One-way runs: medium

**Design.** Add `course.open: true` as a branch inside `Route`:
- `at` runs straight on past both ends, with at least 150 m of run-out.
- `nearest` clamps, and `ahead` is `b - a`.
- Laps are forced to 1. Gates, `travelled` and sectors then work as they are, and loops never take the branch.

**What assumes a loop:**
- **Rules:** `sim/route.js` 6–68, `sim/signs.js` 31–106, `sim/garden.js` 85, `net/guests.js` 44.
- **Recovery:** `sim/world.js` 93–97. `safe` must avoid falls, ships and the wave.
- **Surprise:** `sim/finale.js` 283 and 310. With one lap it is open from the start, so trigger it by distance.
- **Picture:** `render/markers.js` 87 (finish at `at(0)`), `render/view.js` 133, `ui/hud.js` 102–133 (closed minimap, "Lap x/y").
- **Menus:** `ui/crew.js` 147, `sim/progress.js` 8. Twelve maps would unlock one after another.

AI, resume, pickups and results need no redesign. The server needs nothing: with laps 1, `last_lap` is set at the start (the server's `room.rs` 583) and the fastest-lap check is 10 s.

**World size.**
- Allow a rectangular terrain, about 1,440 × 512 cells. `render/view.js` 31 and 123 fix the bed at 512².
- Cut the land mesh into chunks. It is one mesh today, so nothing is culled.
- Split the crowd per stretch.
- Shadows (20 m round the player), fog and water rings don't depend on world size.
- Keep the run within ±800 m of the origin. Ghosts stop at ±819 m (`ghost.js`) and the wire at ±1,024 m (`net/wire.js` 95).

**Risk:** a missed `%`. Test with one straight open course.

## 2. Water that isn't flat: large

**Design.** Turn the bed texture into a chart: bed, still-water level, flow x, flow z. The shader already samples it, so there is no extra texture read. Memory goes from 0.5 to 2 MB, or 5.6 MB on a long map. `Terrain` holds the same grids, baked from `course.river`. `sea.level` stays as the tide.

- **Current:** in `sim/craft.js`, take the flow off the velocity before the forward/sideways split and add it back after. Zero flow must give the same numbers as today. Floats and AI need it too.
- **Falls:** each gets its own sheet mesh, like `render/breaker.js`, because the water mesh is about 4 m coarse at 100 m. Add foam and a few sprites at the foot. From above, the lip needs a foam line and a sign.
- **Going up:** put a one-way wall at each fall.
- **Plunge:** works from `room`, so give each fall a deep pool.
- **Wake:** heights are relative, so it survives; fade it across a lip.
- **Reflections:** they use the sky formula, so they are unaffected.
- **Ripples:** moving them with the flow needs two extra lookups, behind a uniform branch.
- **Agreement test** (`tests/zest.spec.js` 206–252): it uses no bed at all. Fix the texture mapping first, then add a bed, a step and a tide. Allow a looser tolerance on the fall face only.

**The hidden job:** many places take height 0 as sea level: `sim/race.js` 264, 339 and 409–414; `sim/world.js` 38 and 63; `sim/garden.js` 123–151; `sim/signs.js` 74–112; `render/land.js` 73–92 and 118; `render/view.js` 161 and 341. Add one helper, `terrain.over(x, z)`, and use it everywhere.

## 3. Tide and chasing wave

**Tide: small.** `course.tide` is a table of seconds and metres. `Race.step` sets `sea.level` from `race.time`. The tide surprise overwrites the level (`sim/finale.js` 191), so make it add. Reset the level on every new race, because worlds are cached. Check that the route floats a hull at every minute, not only at the start.

**Wave: medium.** Reuse the roller. The GPU only receives its `front` (`render/water.js` 83–95), so only `rollerAt` (`sim/waves.js` 61–71) needs a schedule.
- **Fairness:** speed depends only on ticks since Go, never on the leader. All eight then face the same wave.
- **Being caught:** a wipeout, then back in ahead of the wave with a fixed time loss.
- **Visibility:** the camera looks forward, so show the gap on the HUD, with sound and a look-back.
- **Risk:** shoal damping flattens waves over shallow beds. Keep this map deep.

## 4. Tankers: medium

**Design.** New `sim/ships.js`: position is a function of `race.time` along a lane, with a box hull and round bow. It follows the surprise's `touch` pattern (`sim/finale.js` 70–92).
- `crash` (`sim/race.js` 445–459) must take the hull's speed.
- AI steers round points along the hull.
- `safe` looks several seconds ahead.
- The bow wave is a hump and two arms added to `Sea.height` and to `SeaNodes`. Allow three ships at most, with an early exit. The foam trail is a strip mesh.

**Risk:** the bow wave runs in every water vertex and pixel. In friends games ships agree because they use the shared tick; late joiners need no message.

## 5. A look per map: medium

**Can be set today:** full sky object, water, waves, depth, ground tints, garden, kits, props, fans, rocks, arches.

**Fixed for all:** water haze (`render/water.js` 284), foam and spray colour, seabed tint (`render/land.js` 69–78), buoys (`render/view.js` 141), crowd model, umbrellas. Only two cloud sheets exist. Songs are keyed by course id (`audio.js` 282–295), so a new map is silent. There is no rain or mist.

**Backdrop:** add it in `render/sky.js` beside `placeClouds`. Merge two or three curved cards at 1,100–1,400 m into one mesh, with one 2048 × 512 atlas per map. Blend the foot into the horizon colour, and follow the camera with slight parallax.
- **Cost:** one draw call, a band of overdraw, roughly 150–250 KB to download and 5 MB of GPU memory.

**Rain:** one instanced mesh of about 600 streaks. **Mist:** fog values only, never large soft sprites.

## 6. Night on every map: medium

**Design.** `night(look, water)` derives a palette from the map's own look, so each stays recognisable.
- **Moon:** uses the existing sun values. Stars go in the background only.
- **Unlit colours:** one shared `daylight` uniform dims those in `render/water.js` 240–252, `render/sheet.js`, `render/spray.js`, `render/froth.js` and `render/breaker.js`.
- **Headlight:** a cone term in water and land for his own craft, sprites for others. Use no real point lights: they recompile every lit material and cost per pixel.
- **Buoys and props:** raise the emissive rows in the paint tables. The wake glows from its existing foam value.
- **Shadows and environment bake:** same path and cost as by day.

**Readability:** low quality has no bloom, so buoys, arches and rocks must read without it.

**Friends:** send the course as `waikiki-night`. The server already accepts that name; records use the base id.

## 7. Switching maps at once: medium

**What takes time.** `new World`, the land mesh, kits (225–1,020 KB each), clouds, the environment bake and shader compiles. Land and clouds bake their tints in as constants (`render/land.js` 62–72, `render/sky.js` 104–113), so every map builds a new shader. Nothing calls `compileAsync`.

**Design.**
- Make the tints uniforms, reuse one land material and reuse the PMREM generator.
- Build the next `World` and land arrays in a worker; `sim/` has no three.js.
- Load kits and textures as soon as the host highlights a map.
- Keep at most two worlds; `main.js` 41 keeps all of them today.

**Server.** `setup` is only heard in the lobby (the server's `room.rs` 352–361). Let the host's `setup` with a new course, during loading or racing:
1. call the race off without points;
2. raise the load number;
3. return to `Loading`, then the usual countdown.

Add this as a field on `setup`. An unknown message type disconnects the player; an unknown field is ignored. Deploy the server first, and update PROTOCOL.md line 44 and `room_tests.rs`. The client already follows a course change in any phase (`net/friends.js` 152–233), but the host needs a button.

## 8. Cost per frame (estimates)

| Item | Adds |
|---|---|
| One-way, tide | Almost nothing once land is in chunks |
| Chart | No extra lookup; more memory |
| Flow ripples | 2 lookups per water pixel |
| Falls | 1–2 draws each, plus sprites |
| Ships | Extra maths per water vertex and pixel; 2 draws each |
| Chasing wave | About the present roller |
| Backdrop | 1 draw, 2–3 layers on a band |
| Rain | 1 draw |
| Night | One cone term; some bloom |

On the CPU, eight riders are cheap: height calls are about 35 per tick with four.

**Never together:**
- Ships with falls or flow ripples.
- Chasing wave with ships.
- Rain with falls spray.
- Rain or night headlight with SSAO on a base machine.
- Two full worlds on the GPU on a phone.

## Build order

1. Uniform tints, shared land material, preparing the next map; server mid-race setup.
2. Backdrop, per-map look, night. This makes the four existing maps distinct first.
3. Open routes, rectangular world, land chunks.
4. Bed mapping fix, stronger agreement test, tide (salt marsh).
5. Chasing wave.
6. Ships (Hormuz).
7. Still level, falls, current (Congo, Yangtze).

Waikiki, Rio and Normandy need only steps 1–2 if they are loops.

**Side by side, one owner each:**
- **Server:** the server's `room.rs`, `protocol.rs`, `PROTOCOL.md`.
- **Route:** `sim/route.js`, `sim/signs.js`, `render/markers.js`, `ui/hud.js`, `ghost.js`, `net/`.
- **Look:** `render/sky.js`, `render/land.js`, `render/stage.js`, spray, froth, audio. Land chunks go here too.
- **Water:** `sim/waves.js`, `sim/terrain.js`, `sim/craft.js`, `render/water.js`. Tide, wave, ships and falls all meet here, so do them in sequence. This owner also adds the night terms to `render/water.js`.
- **Maps:** one JSON file each.

`sim/race.js`, `sim/world.js` and `render/view.js` are touched by several jobs; let the water owner merge those. Raise `RULES` in `net/wire.js` and `ghost.js` whenever physics or courses change.

## Most likely to go wrong

1. **Drawn and ridden water disagree at a fall.** The mapping error is harmless on gentle beds but metres of height on a fall face, and no test covers it.
2. **"Height 0 is the sea" survives somewhere.** Riders get beached, trees stand in rivers or signs vanish, only upstream.
3. **Heat and stalls.** Each water term runs over most of the screen, and each new shader stalls a switch. Measure on the base M5 and a phone after every step.

## Night, as designed

Built, and described in [LOOKS](../courses/LOOKS.md). Kept here for the light each coming map should own.

**Rule.** Make it deep blue, never black. Each map keeps its own tint and one signature light.

| Part | Hex |
|---|---|
| Sky zenith / middle / horizon | `#0B1640` / `#1D3470` / `#4A6FA5` |
| Moon and its glow | `#DCE8FF` |
| Water deep / body / crest | `#0A2148` / `#17457A` / `#5FA8D0` |
| Plankton | `#35C8FF`, core `#C8F6FF` |
| Lanterns | `#FFB45A` |

**Keeping it fast**
- **Moon:** reuse the one directional light, turned cold, and raise the blue fill. One three.js racer did this and measured no added cost.
- **Moon road:** put the moon about 16° up and the existing low-sun light road appears. Its fixed orange tint must change.
- **Wakes:** the wake map already stores churned air, so add blue glow from that. Real plankton flashes at about 475 nm when disturbed.
- **Lamps:** the water ignores scene lights, so paint glowing pools under buoys and a soft headlight fan ahead of each craft.
- **Low quality:** it has no bloom, so use halo sprites.

**What must stay visible**
- The next two buoys, still told apart by colour and by shape or blink.
- Rocks, banks and ramp edges, using pale foam or rim light.
- Every rider's outline, plus a coloured tail light.
- The horizon.

**What each map gains**

| Map | Night signature |
|---|---|
| Sunny beach | Bonfires and sparklers |
| Cedar cove | Paper lanterns and fireflies |
| Sandbars | Glowing shallows, lit sandcastles |
| Party beach | The full fireworks show |
| Marsh | Strongest plankton, dock lamps, shrimp-boat lights |
| Wave | Wave lit from inside, glowing ice |
| Waikiki | Torches and hotel windows |
| Rio | Hillside lights |
| Normandy | Moonlight and shaded lamps only |
| Hormuz | Tanker deck lights and channel markers |
| Congo | Fireflies and canoe lanterns |
| Yangtze | Red lanterns and lit bridges |

**Limits**
- No fireworks at Normandy or Hormuz, where they would look like shelling.
- Keep all flashing to three a second or fewer.

**Sources**
- [Night without extra lights](https://dev.to/shootshootbang/sunset-and-night-on-ten-threejs-race-tracks-without-a-single-extra-light-452f)
- [Flash limit, W3C](https://www.w3.org/WAI/WCAG21/Understanding/three-flashes-or-below-threshold.html)
- [Plankton light](https://pmc.ncbi.nlm.nih.gov/articles/PMC5029497/) (search summary only)

I found little solid writing on how other games light night water.
