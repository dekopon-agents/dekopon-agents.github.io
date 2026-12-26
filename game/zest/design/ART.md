# Art

**It has to look at least as good as the concept art.** Put your picture beside it every time and look.

| Sheet | Shows |
| --- | --- |
| [Key art](art/concept/key-art.webp) | The finish: glossy, bright, painted 3D cartoon |
| [Deke](art/concept/deke-turnaround.webp), [from behind](art/deke-from-behind.webp) | The hero, and how the game sees him |
| [Courses](art/concept/courses.webp) | The first four maps as first imagined. The [twelve paintings](maps) replace it |
| [Buoys](art/buoys.webp) | The only two kinds there are |
| [Wardrobe](art/concept/wardrobe.webp), [craft](art/concept/craft.webp), [props](art/concept/props.webp), [customizer](art/concept/customizer.webp), [storyboard](art/concept/storyboard.webp) | Everything else |

## Paintings

Made with an image model that takes reference pictures. Each time it was given five: the courses sheet and the key art for the style, Deke from behind, the buoys, and a flat card with the map's four colours, sky above and water below. The colour card did more than any words. Every prompt was this frame with the place from the map's brief in the middle:

```text
Widescreen 16:9 concept painting (landscape, 1792x1008 or the closest 16:9 size) for a cheerful cartoon watercraft racing game, seen exactly as the player sees it in the middle of a race: chase camera a little behind and above the hero. The horizon is level and sits at about the middle of the picture. The water fills the whole lower half. The painted backdrop stands on the horizon.

HERO, the same in every picture of this series: DEKE, a round bumpy orange dekopon citrus with a knobbly crown and one green leaf on a stem. Seen from BEHIND and clearly from above, in the lower-middle, a little off centre. He is SMALL in the frame so the place is the star: Deke and his craft together, leaf to hull, are only about ONE THIRD of the picture's height, with plenty of open water all round them. He wears an orange-peel jacket with a green lining and one orange-slice patch on the back, coral-red shorts and white shoes, and sits alone on the Zest Runner, a cream and teal personal watercraft with orange-slice decals and a teal seat. Two arms, each with one simple mitten hand gripping one handlebar grip. His craft is banked and turned at a lively angle, his body leaning into the turn, never stiff or square-on, with spray off one side and a clean curved wake.

RIVALS: ahead of him, smaller, exactly two other fruit racers, one pineapple on a purple craft and one lime on a green craft, each ALONE on its own craft, also seen from behind, racing away from us.
BUOYS: one tall red-and-cream striped cone buoy at left and one yellow lemon-on-a-teal-post buoy at right, both clearly visible at medium distance and shaped exactly like the buoy reference, with a second smaller pair further off. No flags on the buoys.

PLACE:
(from the brief of the map, with its COLOURS)

The picture must read at thumbnail size: one dominant silhouette, strong light and dark, uncluttered water. Fun, fast, inviting. Compose it asymmetrically with a sense of speed, never as a symmetrical line-up. All fruit characters are happy, clean cartoon characters with simple well-formed hands.
No lettering, numbers, logos, watermarks, signs, flags, borders, interface or arrows anywhere. No human beings. One rider per craft.
```

What went wrong most: Deke too large, invented buoys, flags on them, letters on signs, and colours drifting to blue and cyan. Correct one thing at a time and keep the best so far.

## Backdrops

Two or three painted cut-outs, furthest first: genuinely transparent ground, no sky and no water in them, solid down to one level bottom line, seen dead level. [pack-backdrop.py](tools/pack-backdrop.py) packs three into one picture for `assets/tex/far/` and prints how high each stands for its width, which is what `high` in the course file needs:

```sh
uv run --no-project --with pillow --with numpy --with scipy python3 game/zest/design/tools/pack-backdrop.py out.webp 1536 82 far.png middle.png near.png
```

## Models

Blender scripts in `models/`, run without Blender installed. Their output in `assets/` is committed; CI never builds a model.

```sh
uv run --no-project --python 3.13 --with bpy==5.3.1 --with scikit-image python game/zest/models/preview.py <name> <folder>   # look first, without baking
uv run --no-project --python 3.13 --with bpy==5.3.1 --with scikit-image python game/zest/models/build.py <target>
(cd game/zest && uv run --no-project --python 3.13 --with pillow python models/thin.py assets/props/<kit>.glb)
node game/zest/tests/shapes.mjs                                                                                      # after any change to a prop: what looks solid must be solid
```

- `kit.py` is the toolkit: sculpting with distance fields, cords and seams, painted materials, baking, export. Read `deke.py`, `craft.py` and `headwear.py` before writing your own: they show the quality and the method.
- Blender's axes: z up, models face -y, his left is +x, one unit is a metre. Deke is 1.5 m tall.
- Material names are `kind:role`. Kinds the game knows: `peel leaf cloth gloss glow lens eye metal rubber wood stone sand ink mouth`. The roles `primary secondary accent decal` are recoloured by the player, so use them only where that makes sense.
- One baked picture for each file: colour, normals, shade. Detail belongs in the bake; the mesh stays light.
- Small props take a minute or two, a rival three, the pickups kit up to 25. `bpy` is a big download the first time.
- After a change to Deke, his clothes or a course, take the menu pictures again: the shots in `shot-list.mjs` that say `into`.
