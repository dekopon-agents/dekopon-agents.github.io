"""Buoys, pickups and everything on the beach.

One file per group in assets/props, one named node per prop, each with its own origin. Every file
has one atlas and one material per kind. A node called <name>-far is the same prop thinned for
the distance. Metres; fronts face -y here, +z in glTF.

file      nodes                                              origin
course    buoy-red, buoy-yellow, buoy-nowake, edge-pin,
          turn-left, turn-right, turn-back                   waterline
          start-banner, checkpoint-left, checkpoint-right    waterline, middle of the gate or float
beach     palm-1, palm-2, umbrella-coral, umbrella-teal      ground
          rope-fence, rope-fence-end                         ground at the first post; next post at x = 2
          bunting                                            left end of the cord; right end at x = 5
          bunting-pole                                       ground
land      boulder-grey-1..3, boulder-pink-1..3               ground, a little of each below it
          tree-clump-1..3                                    ground
greens    bush, grass-tuft, flower-bush                      ground
          citrus-branch                                      lowest leaves
pickups   zest-segment, golden-dekopon, leaf-shield,
          rubber-duck, bucket-spade, bucket-yellow,
          bucket-red, spade, token-mustache,
          token-sunglasses, token-boot, trophy, trophy-cup   lowest point
          trophy-stump                                       ground, top at 0.72
          beach-ball, crate                                  waterline, floating a little under
garage    turntable                                          middle of the top surface
dusk      slice-ramp                                         waterline, lip toward the front
          lighthouse, string-pole                            ground
          string-lights                                      left end of the cord; right end at x = 5
food      item-seeds, seed, item-fruit, item-net, item-mine,
          item-reamer, worn-fruit                            where it is held
          item-banana, item-crate, juicer, juicer-base       waterline
          juicer-cup (its rim), juicer-arm (its pivot)
salad     item-tomato, worn-tomato                           where it is held
cove      cedar-arch, buoy-cedar                             waterline
          vault, vault-door (origin on its hinge), coral-pink, coral-gold, coral-plum,
          coral-rust                                         ground
wild      sea-stack, cliff-segment                           waterline
          cedar-tree-1, cedar-tree-2                         ground
basalt    boulder-basalt-1..3                                ground, a little of each below it
          basalt-arch                                        waterline, middle of the opening
          lantern-boat                                       waterline, bow toward +x
camp      pier                                               waterline, deck 0.72 above it
          beach-chair, towel, surfboard-rack, surfboard-sun,
          surfboard-sea, sandcastle, scallop, starfish,
          driftwood, lifeguard-chair, beach-hut              ground
"""
import os

from propkit import *
import basalt
import beach
import camp
import course
import cove
import dusk
import food
import garage
import greens
import land
import lodge
import paddling
import pickups
import prom
import salad
import wild

GROUPS = {"basalt": (basalt, 2048), "prom": (prom, 2048), "lodge": (lodge, 2048), "paddling": (paddling, 2048), "course": (course, 2048), "beach": (beach, 2048), "land": (land, 1536), "pickups": (pickups, 2048), "food": (food, 2048), "salad": (salad, 768), "camp": (camp, 2048), "cove": (cove, 2048), "wild": (wild, 2048), "dusk": (dusk, 1536), "greens": (greens, 1024), "garage": (garage, 1024)}

SETTINGS = {"basalt": dict(quality=74), "prom": dict(quality=78), "lodge": dict(quality=78), "paddling": dict(quality=78), "land": dict(quality=72), "cove": dict(quality=78), "wild": dict(quality=72), "pickups": dict(relief=2048, quality=82, fine=2), "food": dict(relief=1024, quality=80, fine=2), "salad": dict(quality=82, fine=2), "garage": dict(quality=88), "greens": dict(quality=74)}


def build(name, size=None, samples=32, only=None):
    module, full = GROUPS[name]
    makers = [module.MAKERS[key] for key in only or module.MAKERS]
    atlas = Atlas(name, size or full, **SETTINGS.get(name, {}))
    for parts in getattr(module, "ALWAYS", []):
        parts(atlas)
    for parts, _ in makers:
        parts(atlas)
    atlas.bake(samples)
    for _, assemble in makers:
        if assemble:
            assemble(atlas)
    atlas.assemble()
    return atlas


def show(atlas, out, what, layout, camera, size=(1200, 800)):
    """Render baked props in beach light, so what is judged is what the game gets."""
    if "ground" not in bpy.data.objects:
        for image in bpy.data.images:
            if image.name.endswith(("-color", "-normal", "-orm")):
                image.filepath_raw, image.file_format = str(out / f"{what}{image.name[len(atlas.name):]}.png"), "PNG"
                image.save()
        for prop in bpy.data.objects:
            prop.hide_render = prop.type == "MESH"
        daylight()
    copies = []
    for i, (key, x, y, z, turn, scale) in enumerate(layout):
        copy = low_of(atlas.props[key], f"show-{i}")
        copy.hide_render = False
        copy.location, copy.rotation_euler, copy.scale = (x, y, z), (0, 0, math.radians(turn)), (scale,) * 3
        copies.append(copy)
    for i, view in enumerate(camera):
        shoot(out / f"{what}-{i}.png", size=size, samples=24, **view)
    for copy in copies:
        bpy.data.objects.remove(copy)


LOOKS, PREVIEWS = {}, {}


def preview(what, group, only, layout, camera, **settings):
    LOOKS[what] = (group, lambda atlas, out: show(atlas, out, what, layout, camera, **settings))

    def alone(out):
        reset()
        LOOKS[what][1](build(group, 1024, 12, only), out)
    PREVIEWS[what] = alone


preview("buoys", "course", ["buoys", "banner", "signs"], [("buoy-red", -4.6, 0, 0, 0, 1), ("buoy-yellow", -2.9, 0, 0, 0, 1), ("edge-pin", -1.6, 0, 0, 0, 1), ("turn-left", 1.0, 0, 0, 0, 1), ("turn-back", 4.2, 0, 0, 0, 1), ("turn-right", 1.0, 5, 0, 0, 1)],
        [dict(target=(0, 0, 2.0), distance=15, height=1.0, lens=45), dict(target=(-3.4, 0, 2.0), distance=9, height=0.8, lens=60), dict(target=(1.0, 0, 2.0), distance=14, height=1.0, yaw=165, lens=50)])
preview("palm", "beach", ["palm"], [("palm-1", -2.4, 0, 0, 0, 1), ("palm-2", 2.6, 0, 0, 0, 1)], [dict(target=(0, 0, 3.0), distance=13, height=-1.2, lens=50), dict(target=(-0.6, 0, 4.2), distance=7, height=-1.2, lens=50)])
preview("umbrella", "beach", ["umbrella"], [("umbrella-coral", -1.5, 0, 0, 0, 1), ("umbrella-teal", 1.5, 0, 0, 0, 1)], [dict(target=(0, 0, 1.6), distance=9, height=0.2, lens=60)])
preview("fence", "beach", ["fence", "bunting"], [*[("rope-fence", -4 + 2 * i, -1.0, 0, 0, 1) for i in range(4)], ("rope-fence-end", 4, -1.0, 0, 0, 1), ("bunting-pole", -2.5, 1, 0, 0, 1), ("bunting-pole", 2.5, 1, 0, 0, 1), ("bunting", -2.5, 1, 3.0, 0, 1)],
        [dict(target=(0, 0, 1.6), distance=9, height=0.5, lens=45), dict(target=(-1.0, -1, 0.6), distance=4.5, height=0.7, lens=50)])
preview("boulder", "land", ["boulder"], [*[(f"boulder-grey-{i}", -5.6 + i * 2.7, -3, 0, i * 40, 1) for i in (1, 2, 3)], *[(f"boulder-pink-{i}", -7.2 + i * 3.6, 0.5, 0, 0, 1) for i in (1, 2, 3)]],
        [dict(target=(0, -1, 0.9), distance=11, height=2, lens=45), dict(target=(-1.6, -3, 0.5), distance=6, height=1.2, lens=50)])
preview("clump", "land", ["clump"], [(f"tree-clump-{i}", -13 + i * 6.5, 6.5, 0, 0, 1) for i in (1, 2, 3)], [dict(target=(0, 6, 1.7), distance=20, height=2.5, lens=50), dict(target=(-3, 6, 1.7), distance=11, height=1.5, lens=50)])
preview("far-land", "land", ["clump", "boulder"], [*[(f"tree-clump-{i}{far}", -13 + i * 6.5, y, 0, 0, 1) for i in (1, 2, 3) for y, far in ((6.5, ""), (0, "-far"))], *[(f"boulder-{c}-{i}{far}", x + i * 3.2, y, 0, 0, 1) for c, x in (("grey", -15.5), ("pink", -4)) for i in (1, 2, 3) for y, far in ((-4, ""), (-7, "-far"))]], [dict(target=(0, 0, 1.0), distance=26, height=7, lens=45)])
preview("far-beach", "beach", ["palm", "umbrella", "fence"], [(f"{name}{far}", x, y, 0, 0, 1) for name, x in (("palm-1", -6), ("palm-2", -1), ("umbrella-coral", 3), ("umbrella-teal", 6), ("rope-fence", 7.5)) for y, far in ((2, ""), (-4, "-far"))], [dict(target=(0, 0, 2.2), distance=24, height=3, lens=45)])

preview("prom", "prom", None, [("pier-bay", 0, -10, 0, 0, 1), ("pier-bay", 0, 0, 0, 0, 1), ("pier-bay", 0, 10, 0, 0, 1), ("pavilion", 14, 8, 0, 0, 1), ("helter-skelter", 30, 8, 0, 0, 1), ("wheel-stand", -18, 12, 0, 0, 1), ("wheel-rim", -18, 12, 13.5, 0, 1), *[("wheel-car", -18 + 11 * math.cos(a), 12, 13.5 + 11 * math.sin(a), 0, 1) for a in np.arange(12) * math.pi / 6], *[("prom-hut-" + c, 12 + i * 3.4, -8, 0, 0, 1) for i, c in enumerate(("pink", "blue", "sun"))], *[("kite-" + c, 14 + i * 3.4, -8, 8, 0, 1) for i, c in enumerate(("pink", "blue", "sun"))]],
        [dict(target=(5, 5, 8), distance=62, height=4, lens=45), dict(target=(0, 0, 4), distance=26, height=1.5, yaw=30, lens=40), dict(target=(15.4, -8, 4.2), distance=20, height=1, lens=50), dict(target=(22, 8, 7), distance=36, height=3, lens=50)])
preview("lodge", "lodge", None, [("cabin", 0, 4, 1.0, 0, 1), *[("snow-jetty", 7, -8 + i * 4, 0, 0, 1) for i in range(3)], ("lantern-post", 5.2, -8, 1.0, 0, 1), ("log-boom", -5, -7, 0, 70, 1)],
        [dict(target=(1, 0, 2.4), distance=30, height=3, lens=45), dict(target=(0, 1, 3), distance=17, height=1.5, yaw=-25, lens=45), dict(target=(6, -6, 1), distance=13, height=1.5, yaw=30, lens=45)])
preview("paddling", "paddling", None, [("flip-flop", 0, 0, 0, 60, 1), ("sprinkler", 12, 6, 0, 0, 1), ("lawn-1", 22, 8, 0, 0, 1), ("lawn-2", 30, 8, 0, 0, 1), ("sunflower", 17, 14, 0, 0, 1), ("cat", -20, 6, 0, 0, 1)],
        [dict(target=(4, 4, 5), distance=64, height=6, lens=45), dict(target=(-20, 6, 3), distance=34, height=5, lens=45), dict(target=(0, 0, 1), distance=24, height=7, lens=45), dict(target=(20, 9, 6), distance=30, height=1, lens=42)])

STAND = [("zest-segment", -2.4, 0), ("golden-dekopon", -0.8, 0), ("leaf-shield", 0.8, 0), ("trophy", 2.4, 0), ("rubber-duck", -2.4, -2), ("bucket-spade", -0.8, -2), ("beach-ball", 0.8, -2), ("crate", 2.4, -2)]
preview("pickups", "pickups", [name for name, *_ in STAND], [(name, x, y, 0.15, 0, 1) for name, x, y in STAND], [dict(target=(0, -1, 0.5), distance=13, height=5, lens=70)])
preview("tokens", "pickups", ["token-mustache", "token-sunglasses", "token-boot"], [("token-mustache", -1.4, 0, 0, 0, 1), ("token-sunglasses", 0, 0, 0, 0, 1), ("token-boot", 1.5, 0, 0, -55, 1)], [dict(target=(0, 0, 0.4), distance=8, height=1.2, lens=70)])
preview("podium", "pickups", ["trophy", "trophy-stump"], [("trophy-stump", 0, 0, 0, 0, 1), ("trophy", 0, 0, 0.72, 0, 1)], [dict(target=(0, 0, 0.85), distance=8, height=1.6, lens=85), dict(target=(0, 0, 0.6), distance=5, height=2.6, yaw=30, lens=85)])
preview("turntable", "garage", ["turntable"], [("turntable", 0, 0, 0.165, 0, 1)], [dict(target=(0, 0, 0.1), distance=7, height=2.1, lens=95)])
preview("marks", "course", ["nowake", "flags", "banner"], [("buoy-nowake", -1.2, -4, 0.1, 0, 1), ("checkpoint-left", -3.6, -4, 0.1, 0, 1), ("checkpoint-right", 1.4, -4, 0.1, 0, 1), ("start-banner", 0, 3, 0, 0, 1)], [dict(target=(0, 0, 2.0), distance=16, height=1.5, lens=50), dict(target=(-1.0, -4, 1.4), distance=8, height=0.8, lens=50)])
preview("dusk", "dusk", ["lighthouse", "ramp", "lights"], [("lighthouse", -7, 6, 0, 20, 1), ("slice-ramp", 3, 2, 0, -30, 1), ("string-lights", -2.5, -4, 3.4, 0, 1), ("string-pole", -2.5, -4, 0, 0, 1), ("string-pole", 2.5, -4, 0, 0, 1)], [dict(target=(0, 1, 4.2), distance=26, height=3, lens=45), dict(target=(3, 2, 0.8), distance=14, height=4, yaw=200, lens=45), dict(target=(0, -4, 3.0), distance=6, height=0.0, lens=45)])
preview("arch", "cove", ["arch", "buoy", "vault"], [("cedar-arch", 0, 0, 0, 0, 1), ("buoy-cedar", -1.2, -3, 0.2, 0, 1), ("vault", 9, 8, 0, 0, 1)], [dict(target=(0, 0, 2.8), distance=17, height=1.2, lens=50), dict(target=(-1.2, -3, 0.5), distance=5, height=1.0, lens=60), dict(target=(9, 8, 2.2), distance=12, height=1.0, yaw=24, lens=50)])
preview("vault", "cove", ["vault"], [("vault", -4.5, 0, 1.2, 0, 1), ("vault-door", -6.0, -1.62, 1.2, 0, 1), ("vault", 4.5, 0, 1.2, 0, 1), ("vault-door", 3.0, -1.62, 1.2, -125, 1)], [dict(target=(0, 0, 2.6), distance=19, height=1.0, yaw=14, lens=50), dict(target=(4.5, 0, 2.6), distance=10, height=0.4, lens=45)])
preview("reef", "cove", ["coral"], [(f"coral-{c}", -2.4 + 1.6 * i, 0, 0, 0, 1) for i, c in enumerate(("pink", "gold", "plum", "rust"))], [dict(target=(0, 0, 0.35), distance=8, height=3, lens=55)])
preview("wild", "wild", ["cedars", "stack", "cliff"], [("cedar-tree-1", -6, -3, 0, 0, 1), ("cedar-tree-2", 0, -3, 0, 0, 1), ("sea-stack", 6.5, -2, 0, 0, 1), ("cliff-segment", 0, 8, 0, 0, 1)], [dict(target=(0, 0, 3.0), distance=26, height=3, lens=45), dict(target=(-3, -3, 3.0), distance=13, height=1.0, lens=45)])
preview("basalt", "basalt", ["boulders", "arch", "boat"], [("boulder-basalt-1", -4, -8, 0, 0, 2.2), ("boulder-basalt-2", 0.5, -8, 0, 30, 2.2), ("boulder-basalt-3", 5, -8, 0, 60, 2.2), ("basalt-arch", 0, 22, 0, 0, 1), ("lantern-boat", 0, 4, 0, 0, 1)],
        [dict(target=(0, 10, 6.0), distance=52, height=4, lens=45), dict(target=(0, -8, 1.8), distance=16, height=2, lens=45), dict(target=(0, 4, 1.7), distance=11, height=2, lens=50)])
preview("camp", "camp", ["chair", "towel", "surfboards", "driftwood", "pier", "lifeguard", "hut"], [("beach-hut", -5, 3, 0, 15, 1), ("lifeguard-chair", 0.2, 2, 0, -12, 1), ("surfboard-rack", 4, 1.6, 0, 0, 1), ("beach-chair", -1.8, -2, 0, 35, 1), ("towel", 0.6, -2.4, 0, 20, 1), ("driftwood", 3.4, -2, 0, 10, 1), ("pier", 8, 2, 0, 0, 1)], [dict(target=(0, 0, 1.6), distance=17, height=3, lens=40), dict(target=(-4.6, 2, 1.7), distance=9, height=1.0, lens=45), dict(target=(1.0, -1, 0.9), distance=8, height=1.8, lens=45)])
preview("castle", "camp", ["sandcastle"], [("sandcastle", 0, 0, 0, 0, 1)], [dict(target=(0, 0, 1.15), distance=8, height=1.5, yaw=-12, lens=70)])
preview("greens", "greens", ["flowers", "citrus", "bush", "grass"], [("flower-bush", -1.6, -1, 0, 0, 1), ("citrus-branch", 0, -1, 0.15, 0, 1), ("bush", 1.8, 0, 0, 0, 1), ("grass-tuft", 0.9, -1.6, 0, 0, 1)], [dict(target=(0, -0.7, 0.45), distance=8, height=2.0, lens=65)])
FOOD = [("item-seeds", -3.0, 0.3), ("item-fruit", -1.8, 0.35), ("item-banana", -0.6, 0), ("item-net", 1.0, 0.2), ("item-mine", 2.6, 0.4), ("item-reamer", 3.9, 0.5), ("worn-fruit", -3.0, 1.5), ("seed", -2.4, 0.2), ("item-crate", 5.4, 0)]
preview("food", "food", list(food.MAKERS)[:-1], [*[(name, x, -2, z, 0, 1) for name, x, z in FOOD], *[(name, x, 1.5, z, 150, 1) for name, x, z in FOOD]], [dict(target=(-0.6, -2, 0.5), distance=12, height=1.6, lens=70), dict(target=(3.9, -2, 0.55), distance=8, height=1.6, lens=80)])
preview("salad", "salad", ["item-tomato"], [("item-tomato", -0.45, 0, 0.3, 0, 1), ("item-tomato", 0.35, 0, 0.3, 150, 1), ("worn-tomato", 1.0, 0, 0.1, 0, 1)], [dict(target=(0.2, 0, 0.3), distance=5, height=1.5, lens=80)])
preview("juicer", "food", ["juicer"], [("juicer", 0, 0, 0, 0, 1), ("juicer-cup", 0, 0, 3.9, 0, 1), ("juicer-base", 3.3, -1.6, 0, 0, 1), ("juicer-arm", 3.3, -1.6, 0.6, 0, 1)], [dict(target=(0, 0, 3.6), distance=21, height=-1.0, lens=45), dict(target=(0, 0, 4.4), distance=12, height=-2.6, yaw=30, lens=45)])
for item in pickups.CARDS:
    preview(item, "pickups", [item], [(item, 0, 0, 0, 0, 1)], [dict(target=(0, 0, 0.48), distance=5, height=1.3, yaw=28, lens=100)], size=(800, 800))


def publish(name):
    atlas = build(name)
    atlas.export()
    module = GROUPS[name][0]
    for item in getattr(module, "CARDS", ()):
        card(item, [atlas.props[item]], yaw=module.CARD_TURNS.get(item, 24))
    # One bake serves both the asset and the pictures it is judged by.
    if folder := os.environ.get("PROPS_LOOK"):
        for what, (group, render) in LOOKS.items():
            if group == name and what not in pickups.CARDS:
                render(atlas, Path(folder))


TARGETS = {f"props-{name}": (lambda name=name: publish(name)) for name in GROUPS}
