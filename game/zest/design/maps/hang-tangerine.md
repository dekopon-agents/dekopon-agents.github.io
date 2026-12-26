# Hang Tangerine

Waikīkī in a sun shower.

![Hang Tangerine](hang-tangerine.webp)

**Status: half built, on the branch `zest/hang-tangerine`.** The wave is finished and approved: keep its height, pace and camera. The dressing has been written but nobody has seen it on screen. Start there, not from scratch.

## What you play

Surf one long wave with your friends beside you. Staying on its face is faster than any other way round the map. The course lets you catch it small first, so a late thumb isn't thrown over the back.

![The wave as it stands, ridden by a simulated clumsy thumb. Sky and water are placeholders here](hang-tangerine-wave.webp)

## What there is on the branch

- `courses/hang-tangerine.json`, the surfable roller in `sim/waves.js`, `courses/WAVES.md` on how to lay such a wave, six tests in `scripts/tests/zest-surf.test.mjs`.
- Slate sky, jade water over ochre, gold rain slanting with the wind, a full rainbow in `render/rainbow.js` that turns silver at night, backdrops that can be turned to face a chosen way.
- The wave starts at 42% of its height where riders meet it and grows to full over 75 m. Its crest breaks unevenly, for the eye only.
- Measured in simulation: a clumsy thumb spends 86% of the stretch on the wave, a rider who ignores the wave 72%.

## What to do, in order

1. `node game/zest/tests/strip.mjs surf-hang,surf-hang-high _site-tests/hang` and compare the frames with the painting. The face must still read clearly against the flat sea in jade.
2. Run the browser test that compares ridden and drawn sea: both sides of it changed after it last ran.
3. Pack the painted ridge, crater and shore with [pack-backdrop.py](../tools/pack-backdrop.py) into `assets/tex/far/hang-tangerine.webp` and give the course its `backdrop`. They are in [art/hang-tangerine](../art/hang-tangerine). **The reef tile there is too busy to use as it is.**
4. Models: pink hotel, canoe with its crew, longboards, crowd, reef triggerfish.
5. Pickups, signs and rocks. Four course tests fail until these are there.
6. Music, the last lap (the rainbow's foot lands on the water: ride through it for a striped wake and a boost), the secret, the results screen.

## Decided

- This is the only map with a rainbow.
- No temples, tiki gods, grass skirts or comic hula. Fruit steer the canoe as experts, never as servants.
- It opens after Sunset Zest until the menus change.
- The last lap may change the wave's height, never its timing: that would move it from under everybody.

## Research

Written before the twelve maps were tuned as a set. Where it disagrees with anything above, or with the colours in [PALETTES](../PALETTES.md), it loses. Nothing in it has been tried in the game. Its section numbers skip the names and the old palette.

**1. Idea.** Sunshine and rain at once: surf one long wave towards the end of a rainbow.
- Thumbnail: a full rainbow against slate rain cloud, over a pink hotel and a crater, with five parallel white wave lines in front.

**4. Light, weather, visibility.**
- Late afternoon, sun 22° up behind riders surfing in. A rainbow sits opposite the sun, so its top stands about 20° up.
- Thin gold rain falls through sunlight. Very clear air, except the rain curtain inland.

**5. Water**
- **Depth:** 1.5 m over reef, 2 m over sand holes, 6 m in the channel. The real reef crest lies near the one-fathom line, and about 36% of the bed inside it is sand.
- **Look:** a patchwork of jade sand and ochre reef. The real central beach is often cloudy, so this clarity is flattery.
- **Waves:** long, soft, spilling and evenly spaced.
- **Current:** a gentle seaward pull in the channel.

**6. Backdrop**
- **Back:** fluted green Koʻolau ridge, its top cut off by flat slate cloud.
- **Middle:** pale, plain hotel blocks of uneven height.
- **Front:** pink hotel with small bell towers among coconut palms. At right is Lēʻahi (Diamond Head): a long, low rim rising to one blunt peak, then dropping to the sea.

**7. Models**
1. Rainbow arc
2. Pink hotel
3. Six-seat outrigger canoe, float on the left
4. Beach catamaran, red and yellow sail
5. Longboard with seated fruit
6. Concrete sea wall with walkway
7. Surfboard rack
8. Shave Iceberg

**8. Course.** Loop, about 760 m, 18 to 34 m wide.
1. **The Channel** (170 m): flat, dark, straight out, with waves breaking on both sides.
2. **The Line-up** (86 m): thread between fruit waiting on longboards.
3. **The Long Ride** (240 m): diagonal, down the face of one wave, towards Lēʻahi.
4. **The Wall:** hard turn beside the concrete pier, under a cheering crowd.
5. **Hotel Row** (264 m): shallow slalom around canoes and catamarans.

*Shortcut:* the Puka, a sandy gap in the reef that is deep enough only as a crest passes.

**9. Only here: the Party Wave.**
- Stay on the face and speed builds. Fall off the back and you wait for the next one.
- **The sums work:** at 18 m/s, 48° off the wave's direction, a rider keeps pace with a 12 m/s wave.
- **Settings:** the existing `roller` can do it with `speed: 12, every: 4`, giving crests 48 m apart. `shoal` must drop to about 1.5, or the reef flattens the waves.
- **Last lap:** the shower crosses the course, the rainbow doubles, and its foot lands on the water. Ride through it for a striped wake and a boost.
- **Secret:** the Shave Iceberg, a giant paper cone of shave ice with penguins who are lost.

**10. Life and sound**
- **Leaps:** spinner dolphins, always well away. Humuhumunukunukuāpuaʻa (reef triggerfish) pop up nearby. White terns pass in pairs. Turtles only watch.
- **Crowd:** papayas, mangoes, lilikoʻi and coconuts on boards and the wall.
- **Sound:** long wave hiss, ʻukulele and steel guitar, paddle calls, rain on the hull.

**11. Risks**
- Leave out the Kapaemahu healer stones, heiau (temples), Duke Kahanamoku's statue, tiki gods, grass skirts and comic hula.
- The hotel's land, Helumoa, has royal history, so keep it scenery and unbranded.
- Fruit steer the canoe as experts, not as servants.
- US rules bar approaching spinner dolphins within 50 yards.
- Spell it Waikīkī and Lēʻahi in text, and have a Hawaiian reader check it.
- I believe "Waikiwi" is also a New Zealand place name, another reason to prefer *Hang Tangerine*.

**12. Sources**
- [Rainbow science](https://www.soest.hawaii.edu/soestwp/announce/news/qa-hawaii-worlds-rainbow-capital/)
- [Reef and sand history](https://dlnr.hawaii.gov/occl/files/2013/08/Wiegel-2008-ShoreAndBeach-Waikiki-history.pdf)
- [Wave mechanics](https://piermonkey.com/spot/waikiki-oahu/how-it-works)
- [Pink hotel](https://imagesofoldhawaii.com/royal-hawaiian-hotel-waikiki/)
- [White terns](https://www.whiteterns.org/manuoku.html)
- [Healer stones](https://www.bishopmuseum.org/kapaemahu/)
- [Dolphin rule](https://www.fisheries.noaa.gov/action/final-rule-prohibit-swimming-and-approaching-hawaiian-spinner-dolphins)
- [Canoe parts](https://archive.hokulea.com/ike/kalai_waa/parts.html)

## The painting's prompt

What the picture above was asked for. The frame every prompt shares is in [ART](../ART.md).

```text
A tropical bay with sunshine and rain at the same time. Late afternoon sun comes from BEHIND the viewer, so the scene ahead is lit gold against dark cloud.
SKY: heavy flat SLATE violet-grey rain cloud filling the sky, warm peach-gold light along the horizon. Weather: fine golden streaks of sunlit rain, and a FULL, bright, complete semicircular RAINBOW arching right across the picture. The rainbow is the biggest shape.
WATER: shallow, clear JADE green over a patchwork of yellow-OCHRE reef and pale sand, seen through the water. Long, clean, evenly spaced lines of soft white-topped surf, one behind another.
BACKDROP: at right, a long low volcanic crater rim rising to one blunt peak and dropping to the sea; in the middle, a grand old PINK hotel with small plain bell towers among coconut palms, with a few plain pale blocks; behind, a steep fluted green ridge with its top lost in the cloud.
ONLY HERE: surfing ONE LONG WAVE. Deke is riding diagonally along the smooth open jade face of a single very long shoulder-high wave that runs from one side of the picture to the other, its lip curling white behind him, his wake cutting a line across the face.
CROWD: mangoes, coconuts and passion fruit sitting on longboards in the water, cheering, and a six-seat outrigger canoe expertly paddled by fruit.
LEAPING ANIMAL: a reef triggerfish (humuhumu: angular tan body, black diagonal band, blue lips, yellow lines) popping up out of the wave.
STRICTLY NO temples, tiki figures, carved gods, masks, grass skirts, leis, statues, torches, hula.

COLOURS: the open sky goes from #69718F high up to #FFD59A at the horizon. The open water is mostly #1C9C86, with #D8DE86 where it is thin, shallow or lit. Follow the colour guide image. Even a narrow strip of just sky and water must be unmistakably this place.
```
