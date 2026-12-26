# Normandy

A fruit army lands on a garden beach to turn off the sprinklers.

![Normandy](normandy.webp)

**Status: designed, not started.** A loop. The rising tide is the only new engine work, and it's small.

## What you play

Short, steep grey chop, giant toy jacks in the shallows, and an unmanned garden defending itself with lawn sprinklers. **The tide rises:** what was a wall on lap one is under water on lap two, so the racing line straightens.

## Engine

- **Tide:** a table of seconds and metres in the course file. `Race.step` sets `sea.level` from the race clock. The surprise in `sim/finale.js` overwrites the level today, so make it add. Reset the level on every new race, because worlds are kept and used again.
- Check that the line floats a hull at every minute, not only at the start. Small flags mark drowned jacks.
- Marsh Melon uses the same table the other way. Build it once.

## Decided

- The name is Normandy. The research below argued for an invented name; the owner chose the real one.
- That makes the tone a hard limit. **No blood, flags, insignia, real units, beach names, dates, guns, gunfire, sirens or aircraft. Nobody falls or is carried.** Juice is orange or mulberry, never red.
- Don't launch or promote it around 6 June.
- By night only moonlight and shaded lamps. No fireworks: they would look like shelling.
- The water rises only here. Everywhere else a tide falls.
- If the sprinklers' sideways push annoys, cut it. It's the weakest idea on the map.

## Research

Written before the twelve maps were tuned as a set. Where it disagrees with anything above, or with the colours in [PALETTES](../PALETTES.md), it loses. Nothing in it has been tried in the game. Its section numbers skip the names and the old palette.

**1. Idea.** A fruit army lands on a garden beach to switch off the sprinklers, while the tide rises under the race. The thumbnail shows a pewter sea, giant toy jacks in the shallows and a sky full of tethered lemon-shaped balloons.

**4. Light.** Early morning under broken cloud, with one pale gold gap raking in from the side. Shadows are soft. Visibility is long, about 8 miles on the real day, so the horizon stays busy. No rain.

**5. Water.** Murky green-grey; you can't see the bottom beyond knee depth. The waves are short, steep, wind-driven chop: 0.9 m high, about 15 m apart, blowing onshore. The real waves averaged about 3 ft near the beaches. The bed is rippled sand with long runnels. Depth on the inshore half is 0.5 to 1.5 m on lap one and about 2.5 m more on lap two.

**6. Backdrop**
- **Back:** an unbroken line of flat violet-grey ship silhouettes: boxy hulls, single funnels, stick masts. No guns.
- **Middle:** 15 to 18 fat balloons with three tail fins, at mixed heights, each on one thin cable.
- **Front, landward:** a 35 m bluff with a limestone band, turf, hedgerows, round apple trees and one stubby steeple.

**7. New models**
1. Concrete breakwater box (the real ones were about 60 × 18 m; 30 × 9 m in game).
2. Floating roadway span on pontoons.
3. Pierhead on four tall legs.
4. Giant toy jack, standing in for the steel hedgehog.
5. Garden trellis gate, standing in for the Belgian gate.
6. Landing tray with a drop ramp.
7. Lemon balloon and winch.
8. House-sized lawn sprinkler.

**8. Course.** A 750 m loop, 18 m wide, narrowing to 9 m.
1. Start between landing trays, into the chop.
2. Slalom through the jack field.
3. Duck under the swaying roadway.
4. Sprint across flat, sheltered water behind the breakwater.
5. Burst through the gap into open sea and surf home.

**Shortcut:** a 5 m lane through the trellis gates, tight on lap one.

**9. Only here: the rising tide.** Jacks that were walls on lap one are under water on lap two, so the racing line straightens. Small flags mark the submerged tips. Sprinkler arcs sweep on a fixed beat and push you sideways.
- **Last lap:** every sprinkler fires at once and makes a rainbow. The floating roadway has risen, and a landing tray drops its ramp to launch you over the breakwater.
- **Secret:** a sandbank holding an entire inflatable decoy army, squeaky and bouncy, with one slowly deflating. Inflatable dummy tanks were real.

**10. Life and sound.** Grey seals and mackerel leap (plausible, but I found no source). The crowd is fruit in half-peel helmets with seltzer siphons, tea urns and deckchairs. You hear a slightly flat brass band, siphon fizz and the *tk-tk-tk* of sprinklers. No gunfire, sirens or aircraft engines.

**11. Risks**
- **Mocking the dead:** the opponent is an unmanned garden. Nobody falls or is carried, and nothing red is in the water; juice is orange or mulberry.
- **Real references:** no date, beach names, bunkers or crosses. Don't launch or promote it around 6 June.
- **Balloons:** a real all-Black battalion flew them on those beaches. Never make the balloon crew the joke.
- **Overlap:** Sandbox Shoals already ends with the tide going *out*, and so does the salt marsh. Keep rising water exclusive to this map. The game can already move sea level, but its existing tide finale only lowers it.

**12. Sources**
- Weather: [BAMS](https://journals.ametsoc.org/view/journals/bams/101/7/bamsD180311.xml), [WWII Museum](https://www.nationalww2museum.org/war/articles/pressure-d-day-weather-forecast-story), [Arcfield](https://arcfieldweather.com/blog/2015/06/03/600-am-the-most-important-weather-forecast-of-all-time-d-day-june-6th-1944)
- Tide and obstacles: [Sky & Telescope](https://skyandtelescope.org/astronomy-news/astronomy-d-day-sun-moon-tides/), [Omaha Beach](https://en.wikipedia.org/wiki/Omaha_Beach)
- Harbour: [Lepe](https://www.ddaylepe.org.uk/index.php/mulberry-harbours/), [Mulberry harbours](https://en.wikipedia.org/wiki/Mulberry_harbours)
- Balloons: [army.mil](https://www.army.mil/article/119639/320th_very_low_altitude_balloon_unit_served_with_distinction_on_d_day)
- Decoys: [IWM](https://www.iwm.org.uk/history/second-world-war/d-day/parachuting-dummies-and-inflatable-tanks)

**Weakest ideas:** the sprinkler push (it may just annoy), the seals, and the steeple.

## The painting's prompt

What the picture above was asked for. The frame every prompt shares is in [ART](../ART.md).

```text
A cheerful garden-army of fruit landing on a grey northern beach to switch off the lawn sprinklers. Dawn. Gentle, silly, bloodless toy comedy.
SKY: heavy PEWTER-GREY broken cloud across the whole sky with ONE single gap of pale gold dawn light low down, laying one gold path on the water. Weather: grey, windy, dry. No blue anywhere in the sky.
WATER: murky GREY-GREEN, opaque, short steep wind-driven chop in close rows with dirty-cream crests.
BACKDROP: along the horizon an unbroken row of flat violet-grey silhouettes of plain BOXY cargo ships, each with one funnel and stick masts, completely unarmed. Above them, a dozen fat LEMON-SHAPED yellow tethered balloons with three small rounded tail fins, at mixed heights, each on one thin cable. At right, a green-topped bluff with a pale limestone band, hedgerows, round apple trees and one stubby plain steeple.
ONLY HERE: the RISING TIDE. A field of GIANT TOY JACKS (the six-pointed knuckle-bone game piece, painted cream and mulberry, rounded ball tips) stands half drowned in the shallows, some with only their ball tips showing, and wooden garden trellis gates half under water. Deke slaloms between them. House-sized brass LAWN SPRINKLERS on the beach throw long sweeping arcs of water across the course.
CROWD: fruit volunteers (apples, pears, quinces) wearing half-orange-peel helmets, holding garden hoses, soda siphons and mugs of tea, grinning from flat landing trays with dropped ramps and from deckchairs on the sand.
LEAPING ANIMAL: a round grey seal leaping out of the chop.
STRICTLY NO flags, pennants, insignia, stars, crosses, emblems, uniforms, weapons, guns, cannons, tanks, bunkers, barbed wire, aircraft, explosions, smoke, fire, blood, red liquid. Everybody is upright, smiling and unhurt; nobody falls or lies down. Any juice splash is orange, never red.

COLOURS: the open sky goes from #80868B high up to #D8CFA6 at the horizon. The open water is mostly #3F524E, with #8C9A86 where it is thin, shallow or lit. Follow the colour guide image. Even a narrow strip of just sky and water must be unmistakably this place.
```
