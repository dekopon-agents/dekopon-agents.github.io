# Marsh Melon

Ride the tide out to sea while the creek drains.

![Marsh Melon](marsh-melon.webp)

**Status: designed, not started.** The first one-way run, so it builds what Juice on the Loose and both rivers need: see [ENGINE](../ENGINE.md), sections 1 and 3.

## What you play

You start level with the grass tips and finish between walls of mud. The water carries you faster all the way, the shortcut closes behind the leaders, and the shrimp boats' masts grow on the horizon until you burst out past them.

## Engine

- **One-way runs:** `open: true` in the course, as its own branch in `sim/route.js` so that loops can't change. A long rectangle of land cut into chunks. Test it first with one straight grey course.
- **Tide:** the table from Normandy, falling 2.2 m between seconds 5 and 95.
- **Current:** 0.5 rising to 3 m/s, always seaward. In `sim/craft.js` take the flow off the velocity before it's split into forward and sideways, and add it back afterwards. With no flow the numbers must be exactly what they are today.
- **Fair for whoever is last:** level and current depend on the race clock alone. Later riders get faster water.

## Decided

- Pale October morning, dead flat tea-brown water, gold grass. Mist no higher than your knees.
- No plantation houses, and no Gullah culture used as decoration.

## Watch for

- **At low tide the banks could hide the next bend.** The painter noticed it. Check the camera at the last minute of the race before modelling any grass.
- Real clumps only along the creek, painted grass beyond.

## Research

Written before the twelve maps were tuned as a set. Where it disagrees with anything above, or with the colours in [PALETTES](../PALETTES.md), it loses. Nothing in it has been tried in the game. Its section numbers skip the names and the old palette.

**1. Idea.** Ride the tide out to sea while the creek drains, starting level with the grass tips and finishing between mud walls. The thumbnail shows gold grass to the horizon, a chocolate creek, white oysters and a shrimp boat's arms.

**4. Light.** A windless late-October morning, when the grass is gold and glasswort turns orange-red. The sun is 18° up, with knee-high mist and clear views to 400 m.

**5. Water**
- **Surface:** opaque tea-brown and mirror-flat, with only wakes and current lines.
- **Depth:** 2.5 m in the channel at the start.
- **Bed:** hidden until it surfaces as shiny, rippled mud.
- **Current:** always seaward, growing from 0.5 to 3 m/s. Real local ebbs run about 0.8–1.7 m/s.

**6. Backdrop**
- **Back:** a flat, blue-grey pine line with one water tower.
- **Middle:** hammock islands with round, moss-hung live oaks and a few palmettos.
- **Front:** a ruled edge of gold grass, with shrimp-boat masts above it that grow all race.

**7. New models**
1. Grass clump (tall and short)
2. Oyster cluster
3. Shrimp boat with lowered outriggers
4. Dock on tall piles with a floating end
5. Live oak with moss
6. Tide post with painted bands
7. Heron
8. Fiddler crab

**8. Course.** One-way, 1.7 km, about 90 seconds. It is 40 m wide at first and never under 14 m.
1. **Flooded meadow:** weave through grass tips.
2. **The Noodle:** three tight bends as the banks appear.
3. **Dock Row:** jump the floats early, or pass under the decks later.
4. **Oyster Alley:** the narrowest and fastest water.
5. **The Mouth:** walls fall away to open sound.

*Shortcut:* straight across the first Noodle bend, over flooded grass. Gates stop riders cutting anywhere else.

**9. The mechanic**
- **Tide:** falls 2.2 m between seconds 5 and 95, near Beaufort's real 7.4 ft average.
- **Shared clock:** level and current depend only on the race clock, so all eight screens agree.
- **Fair for last:** the shortcut closes at about 34 seconds, and a 16 m/s rider arrives at about 21. Later riders also get faster water, worth about 2 seconds to someone 15 seconds back.
- **Mud:** slows riders but never traps them.
- **Finish:** three dolphins rush the bank every six seconds, pushing up a 1.2 m wave. Ride it over the slick point and under the outrigger for the bonus.
- **Secret:** *The Lost Sole*, a side creek holding every shoe the mud has kept.

*How it differs from the sandbar map*

| | Sandbar | Marsh |
|---|---|---|
| Tide | One 0.55 m drop, last lap | 2.2 m, all race |
| Effect | Opens a shortcut | Closes one and narrows the road |
| Water | Clear turquoise, rippled | Opaque brown, flat |
| Ground | Packed sand, open view | Slow mud, high walls |
| Course | Loop | One-way with current |

**10. Life**
- **Leapers:** mullet for tricks, and a dolphin for big ones.
- **Crowd:** watermelons, peaches and figs on docks. Fiddler crabs emerge as the mud bares and wave their claws.
- **No-see-ums:** anyone idle for three seconds starts scratching.
- **Sound:** popping mud, clicking oysters, rails, a distant boat diesel, porch guitar.

**11. Risks**
- **Drabness:** keep the grass bright and the mud glossy.
- **Grass cost:** real clumps only along the creek, painted texture beyond.
- **Blocked view:** check the camera against the grass at low tide.
- **History:** no plantation houses, and no Gullah culture used as decoration.
- **Precedent:** *Wave Race 64*'s Southern Island also drops its tide.

**12. Sources**
- [Marsh and mud, SCDNR](https://www.dnr.sc.gov/marine/pub/seascience/dynamic.html)
- [Glasswort, Edisto](https://edisto.org/saltworts/)
- [Oysters, 95% intertidal](https://www.scseagrant.org/lowcountry-living-shorelines-restoring-carolinas-reefs/)
- [Strand feeding](https://tos.org/oceanography/article/high-stakes-mudbank-chase-at-low-tide-us-southeast-dolphins-beach-their-prey)

Seen only as search summaries:
- [Grass colours](https://www.dnr.sc.gov/marine/NERR/pdf/SpartinaPoster.pdf)
- [Tide range](https://activecaptain.garmin.com/ja-JP/pois/30586)
- [Creek current](https://tidesnear.me/current_stations/1221)
- [Harbor current](https://icce-ojs-tamu.tdl.org/icce/index.php/icce/article/download/1551/831)
- [Fiddler crabs](https://www.southcarolinapublicradio.org/show/into-the-wild/2026-08-31/into-the-wild-fiddler-crabs-at-low-tide)
- [Southern Island](https://marcoagj.wordpress.com/2023/05/07/wave-race-64-2/)

## The painting's prompt

What the picture above was asked for. The frame every prompt shares is in [ART](../ART.md).

```text
A salt marsh creek in the American southeast, a windless pale October morning, while the tide drains out.
SKY: very pale, powdery washed-out blue fading to warm cream; enormous and empty. Weather: a thin layer of KNEE-HIGH white mist lying on the grass and the edges of the creek only.
WATER: opaque TEA-BROWN creek, DEAD FLAT like polished chocolate-brown glass, no waves at all, only V-shaped wakes and faint current lines.
BACKDROP: endless flat GOLD GRASS to a ruler-straight horizon; round spreading live oaks draped with grey moss on low islands; two white shrimp boats whose masts and long outrigger arms with hanging nets stand up above the grass.
ONLY HERE: THE CREEK IS DRAINING. On both sides shiny wet chocolate MUD WALLS taller than Deke have been uncovered, with clusters of white oysters, a wet high-water line, small water trickles running down, and gold grass standing on top. The creek snakes away in S-bends. A tall wooden dock stands stranded high on long barnacled piles, its floating end sagging down.
CROWD: whole round watermelons, peaches and cantaloupes on that dock with fishing rods and lemonade; along the mud, little fiddler crabs each waving one big claw.
LEAPING ANIMAL: a pair of slim silver mullet leaping from the brown water.
NO palms, no sand, no sea horizon, no mountains, no plantation houses, no people.

COLOURS: the open sky goes from #B4D2E2 high up to #FCE8B8 at the horizon. The open water is mostly #3B2A1E, with #8A6B3F where it is thin, shallow or lit. Follow the colour guide image. Even a narrow strip of just sky and water must be unmistakably this place.
```
