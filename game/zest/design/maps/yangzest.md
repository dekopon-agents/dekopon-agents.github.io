# Yangzest

Down a staircase of jade pools and out through the biggest locks in the world.

![Yangzest](yangzest.webp)

**Status: the level version is live. The staircase is designed, not started.** The staircase needs one-way runs, current and water that isn't level: [ENGINE](../ENGINE.md), sections 1 and 2.

## What is built

The fallback below, as a guided ride: two laps of an 808 m river between sheer limestone walls, on level water.

- **You can't leave the river.** The walls do the guiding, so it is the opposite of an open bay. Graze one and it turns you back along the river. Ride straight at it and you still fall off. Water is 26 m wide at its narrowest and about 50 m at the start.
- **Only here:** a red lock beside the river, on every lap. Its gates open and shut by chance, about half the time each, and the way through cuts off a bend. The far gates shut six seconds after the near ones, so nobody who got in is shut in. The clock and the race's own number decide, so eight screens agree, and Time Attack has the same openings every try.
- **Orchard Falls:** a side canyon through the inner bank, on every lap, up a flume and over a waterfall back into the river. It cuts off the second bend, under a gold gate.
- **Free lines:** no slalom. The engine builds by riding fast, ten strips of fast water lie on more than one way round, and 27 dekopon seeds float out wide for whoever would rather collect than hurry.
- **Secret:** the Carp Pool, up a narrow creek between the terraces and the pagoda. Calm and unscored.
- **Its own models:** `models/gorge.py` has the limestone, lock, pagoda, footbridge, terrace and orange tree. The carp is the salmon in gold, with whiskers.
- **Far cliffs:** painted by a script in the game's style, not by the painter. A painted set would be better.
- **Not built:** falls, current, one-way runs, gates on a beat, the ship lift, white mist in separate bands.
- **Still to do:** a Chinese reader for the text, and pomelos and kumquats in the crowd.

## What you play

Twenty-nine metres of drop in two kilometres: white chutes, mirror-flat orchard terraces, a gorge in the mist, then five locks whose red gates swing open on a beat. Arrive on the beat and pour through at full speed. Every ledge is a jump: flat, a clean lip, a beat of air, a slap, flat again.

## Prove one fall first

Drawn and ridden water can disagree by metres at a fall. So:

1. One straight grey one-way course with two level pools and one 3 m fall between them.
2. The sea-bed picture becomes a chart: bed, still-water level and flow in both directions. The shader already reads it, so it costs memory and no extra lookup.
3. The fall is its own sheet, like `render/breaker.js`, and a wall to anybody coming up it.
4. Extend the browser test that compares drawn and ridden sea with a bed and a step. It covers neither today.
5. **If it can't be made to agree, stop.** The fallback is level pools joined by jumps. It would still be a good map.

Riding *down* 1.5 to 6 m already works with today's rules: half a second to a second in the air and a clean landing. Riding *up* is broken, hence the wall.

## The hidden job

Many places take height 0 for the sea: race, world, garden, signs, land and view. Add one helper that says how far something is over the water where it stands, and use it everywhere. Otherwise riders are beached and trees stand in the river, only upstream.

## Decided

- White mist in bands, milky jade water, tall angular cliffs, one red pagoda. No blue sky, no rain.
- **Bends, or a higher camera:** in a straight flight of steps you can't see the next pool over the lip. The painter had to cheat.
- Red and yellow buoys look the same as everywhere. The research suggests changing the red ones here: don't, they say which edge is which.
- No drowned roofs or ghost towns: people were moved from there. No dragons as filler, no conical hats, no mock-Chinese lettering. Have a Chinese reader check any text.
- Cut first if it drags: the ship lift, then 100 m of the lake.

## About ray tracing

It has been asked for. Browsers give WebGPU no ray tracing hardware, so it would be a tracer written in a compute shader, for the flat pools only, at high quality only. That's a guess at what could work and nobody has tried it. `mirror: 1` already reflects cliffs, craft and backdrop for a third of a millisecond, so compare against that before you spend a week.

## Research

Written before the twelve maps were tuned as a set. Where it disagrees with anything above, or with the colours in [PALETTES](../PALETTES.md), it loses. Nothing in it has been tried in the game. Its section numbers skip the names and the old palette.

**1. Idea.** Race down a giant's staircase through an ink painting, and leave by the biggest locks in the world. The thumbnail shows a jade ribbon between pale vertical cliffs, cut by white mist, with one red pagoda.

**4. Light and weather**
- Early December: the river runs green, the leaves are red and the navel oranges are ripe.
- **Leaping gorge:** cold, crisp, 600 m visibility.
- **Terraces:** soft sun.
- **Wu Gorge:** mist in flat bands, 120 m visibility.
- **Dam:** the mist lifts to pearl-white light.
- No rain and no blue sky.

**5. Water**

| Stretch | Depth | Current | Surface |
|---|---|---|---|
| Leaping gorge | 3–8 m | 6 m/s | white chutes |
| Terraces | 1.5–3 m | 2 m/s | mirror pools |
| Lake and gorges | reads as very deep | 1 m/s | glassy, ripples under 0.2 m |
| Locks | 5 m | surges as gates open | flat, then a pour |

- Clarity is about 2 m and milky, never lagoon-clear. The bed is pale cobbles, seen only in the terraces.
- Drops should feel like stepping off a kerb: flat, a clean lip, a beat of air, a slap, flat again.

**6. Backdrop, back to front**
- **Leaping gorge:** two jagged snow peaks; grey walls; pines.
- **Terraces:** faint ridges; contour-striped hillsides; orange trees.
- **Gorges:** three ever-paler layers of sharp vertical slabs, separated by mist. One peak carries a slim standing stone, Goddess Peak. Keep every top angular, because rounded domes belong to Rio.
- **Dam:** a dead-straight grey wall across the whole horizon.

**7. New models**
1. Limestone wall set
2. Lock chamber with gates
3. Red 12-storey pagoda on its rock (Shibaozhai)
4. Orchard terrace module
5. Dam face with spillway jets
6. Tiger rock
7. Ship-lift tub
8. Orange-laden sampan

**8. The run: 1,950 m, 29 m of drop**

| Stretch | Length | Width | Drop |
|---|---|---|---|
| Tiger Leaping Gorge | 300 m | 22–30 m | 8 m: 3, 2 and 3 |
| Orchard terraces | 400 m | 60 m | 6 m: four 1.5 m ledges |
| Pagoda lake | 250 m | 120 m | 0 |
| Qutang Gorge, through the Kuimen gate | 200 m | 28 m | 0 |
| Wu Gorge, in S-bends with thin wall waterfalls | 400 m | 40–70 m | 0 |
| Five locks, then the outrun | 400 m | 34 to 150 m | 15 m: five of 3 m |

- This follows the true downstream order. The river itself stepping through the terraces is invented†.
- **Shortcut:** the ship lift. Enter a giant bathtub and drop 15 m in one go. It leaves on a fixed cycle, so a bad arrival costs time.

**9. Only here**
- **Mechanic:** the lock ladder. Red gates swing on a visible rhythm. Arrive on the beat and pour through at full speed; arrive late and squeeze through a narrowing slot. Gates always reopen, so nobody is stuck.
- **Finish:** the last gate opens under arches of white spillway water.
- **Secret:** a quiet inlet above the pagoda where carved stone carp glow below the surface. It nods to Baiheliang, whose fish carvings recorded low water.

**10. Life**
- **Leapers:** carp in the upper stretches. Finless porpoises appear only below the dam, where they really live.
- **Crowd:** navel oranges from Zigui and Fengjie, real orange country, with pomelos and kumquats on the terraces.
- **Sound:** plucked zither†, gongs on the gates, long echoes in Qutang, near-silence in the mist.

**11. Risks**
- About 1.3 million people were moved for the reservoir, and old towns including Wushan and Fengjie were flooded. Show no drowned roofs, no ghost-town joke and no collectibles there. Keep the carp inlet calm and unscored.
- Don't present the dam as a triumph or a villain; it is simply a huge machine.
- No conical-hat gags, dragons as filler, mock-Chinese lettering or "chop" fonts. Have a Chinese reader check any text.
- The famous Longji and Yuanyang terraces are, I believe, outside the Yangtze basin†. Use orchards, or Ziquejie in Hunan, as reference.

**12. Sources**
- [Three Gorges](https://en.wikipedia.org/wiki/Three_Gorges), [Tiger Leaping Gorge](https://en.wikipedia.org/wiki/Tiger_Leaping_Gorge), [dam and locks](https://en.wikipedia.org/wiki/Three_Gorges_Dam)
- [Shibaozhai](https://en.wikipedia.org/wiki/Shibaozhai), [Baiheliang](https://en.wikipedia.org/wiki/Baiheliang_Underwater_Museum)
- [Zigui oranges](http://english.scio.gov.cn/in-depth/2026-09/20/content_118705038.html), [Fengjie oranges](https://baike.baidu.com/en/item/Fengjie%20Navel%20Orange/30458)
- [Winter river colour](https://www.tripadvisor.com/Attraction_Review-g670561-d1801227-Reviews-Yangtze_River_First_Bend-Shangri_La_County_Diqing_Tibetan_Autonomous_Prefecture_Y.html), [autumn leaves](https://www.umetravel.com/china-travel-guide/china-fall-foliage-guide.html), [Ziquejie](https://openknowledge.fao.org/server/api/core/bitstreams/7f1a8281-82e3-422d-a0ea-8775474e3ee8/content)
- [Relocation](https://www.npr.org/2009/11/21/120291176/setbacks-stall-finish-of-chinas-massive-dam-project), [porpoise](https://www.wwf.org.uk/sites/default/files/publications/Nov17/171113_Yangtze_Finless-porpoise_CS_Final.pdf)

## The painting's prompt

What the picture above was asked for. The frame every prompt shares is in [ART](../ART.md).

```text
A ride down a giant's staircase of green pools through an ink-painting gorge, in soft early winter light.
SKY: pearl WHITE, almost no colour. Weather: flat horizontal BANDS OF WHITE MIST that cut the cliffs into floating layers. No blue sky, no rain.
WATER: MILKY JADE GREEN, opaque like jade stone, each pool mirror-flat, falling over CLEAN STRAIT-EDGED STONE LEDGES to the next pool below in thin even white curtains: a staircase of four or five terraces stepping DOWN and away from us, so we look down the flight.
BACKDROP: TALL, narrow, vertical pale-grey limestone cliffs with sharp angular tops on both sides, repeating in three ever-paler layers, small pines and a few rust-red autumn leaves. High on its own dry rock crag well above the water, one bright CINNABAR-RED many-storeyed timber PAGODA. The picture feels tall, pale and vertical.
ONLY HERE: the staircase and the LOCK GATES. At the bottom of the flight, a pair of colossal red timber lock gates is swinging open on the beat, with a line of white light and water between them. Deke is just dropping off the lip of the nearest ledge, craft level in mid-air, a clean slap of white below.
CROWD: on contour-curved orchard terraces with small orange trees at one side: navel oranges, big pale green pomelos and little kumquats cheering.
LEAPING ANIMAL: a big golden carp leaping UP the little waterfall.
STRICTLY NO drowned or flooded buildings, no roofs in the water, no dragons, no conical hats, no writing, no lanterns with characters, no people, no masks.

COLOURS: the open sky goes from #E1E8E4 high up to #F6F3EA at the horizon. The open water is mostly #149A78, with #A2E8C8 where it is thin, shallow or lit. Follow the colour guide image. Even a narrow strip of just sky and water must be unmistakably this place.
```
