# Juice on the Loose

A 12 metre wall of pink lemonade chases everybody down a white valley.

![Juice on the Loose](juice-on-the-loose.webp)

**Status: designed, not started.** Needs one-way runs from Marsh Melon.

## Prototype this before modelling anything

**The wave is behind you.** If side views, sound and the distance bar don't make it frightening, the map has no point. Build it in grey: a straight-ish run, the wave, the bar, the rumble. Then watch somebody play it. If it isn't scary, stop and say so.

## What you play

The jug bursts during the countdown. From then on the wave gains slowly. Being caught never puts you out: the crest lifts you and carries you along at its own speed. Riding within 15 m of the face fills your boost.

## Engine

- **The wave** is the roller in `sim/waves.js` with a timetable: only `rollerAt` needs it, because the graphics card is told just where the front is. It starts 150 m back and reaches the finish at 105 seconds. The surfable wave on the Hang Tangerine branch is worth reading first.
- **It depends on the race clock only, never on who leads,** so all eight face the same wave.
- Waves shrink over shallow beds in the code. Turn that off for this one.
- **Seeing it:** a pink distance bar, spray blowing past, rumble, a prompt to look back. The painter's warning: the wave stands beside Deke only on bends that run sideways to it, so lay several.

## Decided

- The word "tsunami" isn't in the game. No sirens, wrecked homes or fleeing crowds.
- The juice is pale, fizzy and full of ice. Red would look like blood among fruit, brown like the Boston flood.
- Never on one map with ships.

## Research

Written before the twelve maps were tuned as a set. Where it disagrees with anything above, or with the colours in [PALETTES](../PALETTES.md), it loses. Nothing in it has been tried in the game. Its section numbers skip the names and the old palette.

**1. Idea.** The world's biggest lemonade stand bursts, and everyone races a 12 m wall of pink fizz down a white valley. The thumbnail looks backward at tiny Deke under a hot-pink wave carrying ice cubes and paper umbrellas, against a mint sky.

**4. Light.** Bright, even candy light with no haze. The wave's pink glow and shadow creep up on riders before it does.

**5. Water**
- **Ahead of the wave:** thin, clear and calm, 0.8–1.5 m deep.
- **Bed:** white pith, with pips and stranded spoons.
- **The wave:** a foaming front, then four smooth rollers. Real bores can trail waves like this, called whelps.
- **Current:** only in the countdown, when the lemonade slides back toward the stand. That copies a real drawback.

**6. Backdrop**
- **Back:** a giant glass jug and striped awning behind the start, and a huge punch bowl ahead.
- **Middle:** rounded sugar hills like scoops.
- **Front:** scalloped white terraces with mint-leaf trees.

**7. New models**
1. Burst lemonade stand and jug
2. Punch-bowl finish
3. Striped straw tunnel
4. Ice cube
5. Paper umbrella
6. Pith terrace piece
7. Giant spoon ramp
8. Crowd balloon

**8. Course.** One-way, 1.8 km, 26 m wide, narrowing to 16 m. Every stretch stays within 50° of the wave's direction, so one straight wave front works throughout.
1. **The Pop:** the countdown looks back as the jug bursts.
2. **Sugar Bends:** wide swings bring the wave into the side of the view.
3. **Ice Tray:** dodge sliding cubes.
4. **The Squeeze:** the narrows, where the wave closes in.
5. **The Lip:** jump into the punch bowl.

*Shortcut:* a 5 m wide half-buried straw that cuts one bend and saves about 2 seconds.

**9. The mechanic**
- **Timing:** the wave starts 150 m back and reaches the finish at 105 seconds. It speeds up from about 13.5 to 17 m/s, slightly above real near-shore speeds of 9–13 m/s.
- **Who escapes:** a clean run with no buoy bonuses beats it by about 3 seconds.
- **Fair for last:** being caught never eliminates anyone. The crest lifts you and carries you at its own speed, with steering, so nobody finishes long after it. A crash there bobs you back up on the crest.
- **Risk and reward:** riding within 15 m of the face fills the boost meter.
- **Eight screens:** the wave's position comes only from the shared race clock, never from who is leading.
- **Seeing it:** the chase camera faces forward, so add a pink distance bar, spray blowing past, rising rumble and a prompt for Look back.
- **Finish:** leaders jump into the bowl, then the wave throws the stragglers in from higher up. Finishing order still decides places, but last gets the best jump.
- **Secret:** a still pool behind a sugar hill, where a lime waits with a waxed surfboard: "Finally."

**10. Life**
- **Leapers:** gummy fish from the wave face, and rubber ducks.
- **Crowd:** berries and cherries in balloons and on high terraces, never in the wave's path.
- **Sound:** fizz, clinking ice, a brass band that speeds up as the wave nears.

**11. Risks**
- **Real disasters:** no sirens, wrecked homes, fleeing crowds or real place names.
- **Molasses:** Boston's 1919 flood killed 21 people, so avoid brown syrup and city streets.
- **Gore:** red juice among fruit people could look like blood. Keep it pale, fizzy and full of ice.
- **Too much candy:** keep the props to drinks.

**12. Sources**
- [Tsunami speeds, NOAA](https://www.noaa.gov/jetstream/tsunamis/tsunami-propagation)
- [Bores and whelps](https://en.wikipedia.org/wiki/Tidal_bore)
- [Molasses flood](https://en.wikipedia.org/wiki/Great_Molasses_Flood)

Seen only as search summaries:
- [Drawback, tsunami.gov](https://www.tsunami.gov/?page=tsunamiFAQ)
- [Bore types, Chanson](https://staff.civil.uq.edu.au/h.chanson/reprints/apd_k2_2010_final.pdf)

## The painting's prompt

What the picture above was asked for. The frame every prompt shares is in [ART](../ART.md).

```text
A dream landscape made of a giant lemonade stand. The great jug has tipped over and the lemonade is loose: a joyful, silly chase.
SKY: fresh pale MINT GREEN fading to soft cream-yellow at the horizon, bright even light. Weather: rising bubbles and a sparkle of fizz.
WATER: pale PINK LEMONADE, only knee deep, calm, thin and translucent over a clean WHITE bed; a few lemon pips and a stranded silver spoon visible in it.
ONLY HERE: a colossal WALL OF PINK LEMONADE, taller than a house and with a hot-pink glowing face, foam and fizz along its curling top, chases the field. The course swings sideways here so the wave fills the whole LEFT third of the picture, towering over everything and sweeping in towards the racers, carrying big ice cubes, lemon slices and little paper cocktail umbrellas. Deke, in front of it, races away towards the right, his pink spray flying, glancing at it.
BACKDROP: behind the wave at far left the top of a GIANT tipped glass JUG and a striped awning; across the horizon smooth white rounded SUGAR HILLS like scoops with sparkling grains; at right, the goal, an enormous cut-glass PUNCH BOWL. White scalloped terraces with mint-sprig trees.
CROWD: cherries, raspberries and strawberries, safe and delighted, waving from striped hot-air balloons high above the hills.
LEAPING ANIMAL: translucent gummy fish in lime and yellow leaping out of the wave's face.
Keep the liquid clearly pale-to-hot pink, fizzy and full of ice; never red, never brown. Everybody is having fun; nobody is frightened, hurt or swept away. NO houses, towns, wreckage, brown water, sirens.

COLOURS: the open sky goes from #A6EBD0 high up to #FFF8D6 at the horizon. The open water is mostly #F0699F, with #FFC9D8 where it is thin, shallow or lit. Follow the colour guide image. Even a narrow strip of just sky and water must be unmistakably this place.
```
