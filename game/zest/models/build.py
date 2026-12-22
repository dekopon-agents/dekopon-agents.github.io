"""Rebuild game assets from their Blender sources.

uv run --no-project --python 3.13 --with bpy==5.3.1 --with scikit-image python game/zest/models/build.py deke
"""
import sys

from kit import *
import craft
import deke
import wardrobe

GROUPS = {
    "leaf": ["leaf1", "leaf2", "leaf3"],
    "head": ["head"],
    "torso": ["hips", "chest", "armL", "armR", "foreL", "foreR"],
    "shorts": ["hips", "thighL", "thighR"],
}


def body():
    """Bare Deke: peel, leaf and every face he can pull."""
    parts = deke.body_parts()
    budget = {"head": 7000, "armL": 2600, "armR": 2600, "legL": 700, "legR": 700}
    pairs, bones = [], []
    for name, high in parts.items():
        pairs.append((high, reduce(high, budget[name])))
        side = name[-1]
        bones.append(["head"] if name == "head" else [f"arm{side}", f"fore{side}", f"hand{side}"] if name.startswith("arm") else [f"thigh{side}", f"shin{side}"])
    for high in deke.leaf_parts():
        pairs.append((high, reduce(high, 1300 if high.name.startswith("leaf") else 300)))
        bones.append(["head"] if high.name.startswith("stem") else GROUPS["leaf"])
    lows = bake("body", pairs, 2048)
    armature = rig("deke", deke.BONES)
    for low, allowed in zip(lows, bones):
        skin(low, armature, deke.BONES, allowed)
    skin_mesh = join("body", lows)
    face = deke.face_parts()
    pieces = [skin_mesh]
    for side in "LR":
        pieces += [face[f"eye{side}"], join(f"brow{side}", [face[f"brow{side}"]])]
    pieces.append(join("rims", [face["rimL"], face["rimR"]]))
    pieces.append(deke.smile())
    pieces.append(join("laugh", deke.laugh()))
    pieces.append(join("oh", deke.laugh(0.042, 1.015, 0.915, "oh")))
    for piece in pieces[1:]:
        skin(piece, armature, deke.BONES, ["head"])
    export("deke", [armature, *pieces])


def wear(name, solid, cords, faces, bones, size=512):
    """One garment, skinned to Deke's rig so the game can bind it to him."""
    pairs = [(solid, reduce(solid, faces))] + [(c, reduce(c, 100000)) for c in cords]
    lows = bake(name, pairs, size)
    armature = rig("deke", deke.BONES)
    for low in lows:
        skin(low, armature, deke.BONES, bones, limit=deke.sleeve_limit)
    export(f"wear/{name}", [armature, join(name, lows)])


def rash_guard():
    wear("rash-guard", *deke.rash_guard(), 4200, GROUPS["torso"], 1024)


def board_shorts():
    wear("board-shorts", *deke.shorts(), 3000, GROUPS["shorts"])


def water_shoes():
    pairs, bones = [], []
    for side in "LR":
        for part, faces in zip(deke.shoe(side), (1800, 2200, 400)):
            pairs.append((part, reduce(part, faces)))
            bones.append([f"foot{side}"])
    lows = bake("water-shoes", pairs, 512)
    armature = rig("deke", deke.BONES)
    for low, allowed in zip(lows, bones):
        skin(low, armature, deke.BONES, allowed)
    export("wear/water-shoes", [armature, join("water-shoes", lows)])


def garment(name):
    """A wardrobe entry. A budget is a triangle count, or the light mesh itself in a tuple."""
    maker, size = wardrobe.WEAR[name]
    pieces = maker()
    lows = bake(name, [(high, budget[0] if isinstance(budget, tuple) else reduce(high, budget)) for high, budget, _ in pieces], size)
    armature = rig("deke", deke.BONES)
    for low, (_, _, bones) in zip(lows, pieces):
        skin(low, armature, deke.BONES, bones, limit=wardrobe.LIMITS.get(name))
    export(f"wear/{name}", [armature, join(name, lows)])


def watercraft(name):
    pairs = [(high, reduce(high, faces)) for high, faces in craft.CRAFT[name]()]
    export(f"craft/{name}", [join(name, bake(name, pairs, 1024, samples=64))])


TARGETS = {name: (lambda name=name: watercraft(name)) for name in craft.CRAFT} | {name: (lambda name=name: garment(name)) for name in wardrobe.WEAR} | {"deke": body, "rash-guard": rash_guard, "board-shorts": board_shorts, "water-shoes": water_shoes}

for target in sys.argv[1:] or TARGETS:
    reset()
    TARGETS[target]()
