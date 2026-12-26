# Strait Squeeze

Weave between juice carriers that loom out of a dust storm.

![Strait Squeeze](strait-squeeze.webp)

**Status: designed, not started. A good first big one:** it's a loop, so it doesn't wait for one-way runs, and it brings the best jumps outside the rivers.

## What you play

Up one shipping lane and down the other. Black hulls come out of orange dust. Jump their wakes, or cross ahead of a bow for points if you dare. On the last lap the giant *Extra Pulp* opens its bow doors and you race through its lit hold.

## Engine

- **New `sim/ships.js`.** A ship's place is a function of the race clock along a fixed lane, so eight screens agree and nothing goes over the network. Ships never turn, speed up or react.
- **Hull:** a box with a round bow. `crash` in `sim/race.js` must take the hull's own speed. A touch is a slide and about a second lost. You can't be run over.
- **Bow wave and wake:** a hump and two arms, 19.5° to each side, added to `Sea.height` in `sim/waves.js` **and** to `SeaNodes` in `render/water.js`. The two must do the same sums, and the browser test that compares them needs a ship in it.
- **Three ships at most**, with an early way out of the sum: it runs in every water vertex and pixel, so it's the cost of this map.
- **Rivals** steer round points along the hull. `safe` looks several seconds ahead, so nobody is put back in front of a bow.
- **The marked line always passes astern.** Leave 14 m beside a hull. A horn sounds three seconds before any crossing.

## Decided

- The strait is made up. No real name, place, flag, toll, patrol boat, oil, flame, mine or drone, and no stuck ships: crews are at risk in the real one.
- **Daytime dust storm, orange over petrol green.** The research below describes a night map: take its lanes, ships and wakes, not its light. After dark it does become that map, with glowing wakes under black hulls.
- The ships carry juice. The funnel is a striped straw.
- Cut the salt arch and the telegraph joke if time is short.

## Research

Written before the twelve maps were tuned as a set. Where it disagrees with anything above, or with the colours in [PALETTES](../PALETTES.md), it loses. Nothing in it has been tried in the game. Its section numbers skip the names and the old palette.

**1. Idea.** Thread a moonlit strait between moving juice carriers, where everything that touches the water makes it glow. The thumbnail shows a black hull towering over a tiny jet ski, with electric-blue V-shaped wakes.

**4. Light.** A warm, still night with a low, oversized moon. Humid haze puts a halo on every lamp. Ships show as light strings first and hulls at about 250 m. Riders need a headlamp and rim light.

**5. Water.** The deepest map: no visible bed in the lanes, ink-black and glassy. Almost all the waves come from ships. Only the salt island has a pale, visible shelf. There is no current.

**6. Backdrop**
- **Back:** three stacked ridges of bare, folded limestone, each paler with haze. Knife-edged, no trees, no buildings.
- **Middle:** a row of tiny anchored lamp strings.
- **Front:** two wedge-shaped islets, one with a skeletal light tower.

**7. New models**
1. Juice carrier (330 × 60 m for a real supertanker; 110 × 20 m in game), with a giant straw for a funnel.
2. Bulbous bow, shown on an unladen ship.
3. Wooden cargo boat with lanterns.
4. Lit lane buoy.
5. Skeletal light tower.
6. Pink salt arch.
7. Pilot boat.
8. Telegraph hut.

**8. Course.** A long, thin 750 m loop, 24 m wide: up one shipping lane, down the other, with a calm strip between. The real lanes are laid out this way.
1. Start beside a moving hull and overtake it.
2. Cross behind its stern, hopping the wake.
3. Weave through the lantern boats.
4. Run through the salt arch.
5. Come home head-on to the inbound ship.

**Shortcut:** cross *ahead* of a bow instead of behind the stern.

I chose a loop because routes in the code currently wrap around; a one-way run needs extra work.

**9. Only here: moving ships**
- **Timetable:** ships run on fixed rails at 4 m/s (riders do about 19), driven by the race clock and identical for everyone. They never turn, speed up or react.
- **Safe line:** the marked route always passes astern. Crossing the bow is optional and pays points.
- **Bow wave:** a glowing 1.5 m hump about 10 m ahead that shoves riders outward. You can't be run over; a hull touch is a slide and about a second lost.
- **Wake:** a V about 19.5° each side (the real figure), with 0.8 m crests about 10 m apart, fading by 120 m. Good for jumps. Directly astern is a smooth, fast slick.
- **Warning:** lane buoys pulse and a horn sounds three seconds before any crossing. Always leave at least 14 m beside a hull.
- **Last lap:** the giant *Extra Pulp* opens its bow doors, and you race through its lit hold. The way round takes equal time.
- **Secret:** a rock where a lonely fig works a telegraph, "round the bend". A real telegraph islet inspired it.

**10. Life and sound.** Humpback dolphins leap, outlined in blue, and a whale shark glides below as glowing spots. The crowd is ships' crews in work overalls at the rails, waving torches. You hear horns tuned to one chord, a slow engine thump and near silence between ships.

**11. Risks**
- **Real events:** no oil, slicks, flames, flashes, mines, drones, patrol boats, stuck ships, flags, tolls or closures.
- **Recognition:** I left out the red-soil island because it identifies the real place. Avoid stereotyped costumes or music.
- **Cost:** I found no moving-ship obstacle in the code. Ship waves must be added to both the physics and the water shader.
- **If night goes to another map:** use white-hot noon haze over petrol-green water. It is weaker, and too close to Normandarin's pale sky.

**12. Sources**
- Current situation: [IMO](https://www.imo.org/en/mediacentre/hottopics/pages/middle-east-highlighted-incidents.aspx), [tracker, 22 Dec (advocacy group)](https://www.unitedagainstnucleariran.com/analysis/iran-shipping-update-december-22-2026)
- Lanes: [Strait of Hormuz](https://en.wikipedia.org/wiki/Strait_of_Hormuz)
- Haze: [Strauss Center](https://www.strausscenter.org/strait-of-hormuz-geography/)
- Ship size: [MOL](https://www.mol-service.com/blog/how-large-is-the-very-large-crude-carrier)
- Wakes: [arXiv](https://arxiv.org/html/1405.2500v2)
- Glow: [Oman Observer](https://www.omanobserver.om/article/1152612/features/travel/the-astonishing-milky-sea-of-bassa-beach-in-musandam)
- Salt and red soil: [NASA](https://www.naturalhazards.nasa.gov/images/147428/irans-rainbow-island)
- Islets: [IALA](https://heritage.iala.int/lighthouses/didmar-little-quoin-i-lighthouse/)
- Sea life: [CNN](https://www.cnn.com/2026/04/17/science/strait-of-hormuz-marine-animals)
- Juice carriers: [Riviera](https://www.rivieramm.com/news-content-hub/news-content-hub/bulk-carrier-is-transformed-into-an-orange-juice-carrier-43632)
- Telegraph islet: [Wikipedia](https://en.wikipedia.org/wiki/Telegraph_Island)

**Weakest ideas:** the bow doors (tankers have none, so it is pure cartoon), the salt arch (it could belong to another map), and the telegraph joke (few will get it).

## The painting's prompt

What the picture above was asked for. The frame every prompt shares is in [ART](../ART.md).

```text
A made-up sea strait in an orange dust storm, by day.
SKY: everything is thick OCHRE-ORANGE blowing dust, a flat amber glow with no sun disc, no blue, no purple, no cloud shapes; soft streaks of dust blow sideways. Far things fade to pale amber.
WATER: DARK PETROL GREEN, very deep, heavy, smooth and oily-glossy like bottle glass (but perfectly clean), cut by long clean diagonal V-shaped ship wakes with pale jade crests.
BACKDROP: bare, treeless, knife-edged FOLDED rock ridges in layers, half lost in the dust, no buildings.
ONLY HERE: enormous JUICE CARRIER ships loom out of the dust. One gigantic dark hull with a rust-red band at the waterline and a rounded bulbous bow towers over the racers at right, filling a third of the picture from water to the top, its deck carrying a row of huge round orange-like juice tanks, and its funnel is a GIANT STRIPED BENDY DRINKING STRAW. A second carrier is a pale ghost shape in the dust ahead. Deke is airborne off the crest of its wake, tiny next to it.
CROWD: the ship's crew at the rail high above: dates, pomegranates and limes in plain blue overalls and dust goggles, waving torches.
LEAPING ANIMAL: a SAILFISH with its tall blue sail raised, leaping clear.
STRICTLY NO flags, lettering, weapons, warships, patrol boats, flames, smoke, explosions, oil slicks, mines, drones, headscarves, costumes, camels, domes or minarets on land. Clean drinking-juice comedy only.

COLOURS: the open sky goes from #D08F45 high up to #EDBE78 at the horizon. The open water is mostly #0B4A40, with #2FA58C where it is thin, shallow or lit. Follow the colour guide image. Even a narrow strip of just sky and water must be unmistakably this place.
```
